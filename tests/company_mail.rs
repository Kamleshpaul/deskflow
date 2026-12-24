use app::jobs::SendBookingConfirmation;
use app::mail::SmtpFailure;
use app::models::{Booking, Company, CompanyMailSettings, Invitation, MailEncryption};
use laravel::mail::{self, Message};
use laravel::model::{create, update};
use laravel::testing::prelude::*;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::TcpListener;
use tokio::sync::mpsc::{UnboundedReceiver, unbounded_channel};

mod support;

const FORM: [(&str, &str); 7] = [
    ("host", "smtp.acme.com"),
    ("port", "587"),
    ("encryption", "starttls"),
    ("username", "desks"),
    ("password", "s3cret-pass"),
    ("from_address", "desks@acme.com"),
    ("from_name", "Acme Desks"),
];

fn form_with(changes: &[(&'static str, &'static str)]) -> Vec<(&'static str, &'static str)> {
    FORM.into_iter()
        .map(|(field, value)| {
            let changed = changes.iter().find(|(name, _)| *name == field);
            (field, changed.map_or(value, |(_, value)| *value))
        })
        .collect()
}

async fn connect_company(company: &Company, port: u16) -> laravel::Result<CompanyMailSettings> {
    create!(CompanyMailSettings {
        company,
        host: "127.0.0.1",
        port,
        encryption: MailEncryption::None,
        from_address: "desks@acme.com",
        from_name: "Acme Desks",
    })
    .await
}

/// A mail server that hands over what it receives, and refuses a command when given its reply.
async fn smtp_server(refusal: Option<(&'static str, &'static str)>) -> (u16, UnboundedReceiver<String>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("a free port");
    let port = listener.local_addr().expect("a bound address").port();
    let (received, inbox) = unbounded_channel();

    tokio::spawn(async move {
        while let Ok((stream, _)) = listener.accept().await {
            let received = received.clone();

            tokio::spawn(async move {
                let (reader, mut writer) = stream.into_split();
                let mut lines = BufReader::new(reader).lines();
                let mut session = String::new();
                let mut in_body = false;
                let _ = writer.write_all(b"220 test\r\n").await;

                while let Ok(Some(line)) = lines.next_line().await {
                    session.push_str(&line);
                    session.push('\n');

                    let reply = match line.as_str() {
                        "." if in_body => {
                            in_body = false;
                            let _ = received.send(std::mem::take(&mut session));
                            "250 queued"
                        }
                        _ if in_body => continue,
                        "DATA" => {
                            in_body = true;
                            "354 go ahead"
                        }
                        "QUIT" => "221 bye",
                        line if refusal.is_some_and(|(command, _)| line.starts_with(command)) => {
                            refusal.map_or("", |(_, reply)| reply)
                        }
                        line if line.starts_with("EHLO") => "250-test\r\n250 AUTH PLAIN",
                        line if line.starts_with("AUTH") => "235 welcome",
                        _ => "250 ok",
                    };
                    let _ = writer.write_all(format!("{reply}\r\n").as_bytes()).await;
                }
            });
        }
    });

    (port, inbox)
}

#[laravel::test]
async fn admins_can_save_a_mail_server_without_seeing_its_password_again(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    app.put("/admin/email")
        .acting_as(&demo.admin)
        .form(FORM)
        .await
        .assert_redirect()
        .assert_valid(&[]);

    let stored: String = laravel::db::table("company_mail_settings")
        .value("password")
        .await?
        .expect("a stored password");
    assert!(!stored.contains("s3cret-pass"));

    let page = app.get("/admin/email").acting_as(&demo.admin).await;
    assert!(!page.text().contains("s3cret-pass"));
    page.assert_ok()
        .assert_inertia()
        .equals("mail.host", "smtp.acme.com")
        .equals("mail.hasPassword", true);

    // Blank keeps the password for the same server and account.
    app.put("/admin/email")
        .acting_as(&demo.admin)
        .form(form_with(&[("password", ""), ("from_name", "Front desk")]))
        .await
        .assert_valid(&[]);
    let settings = CompanyMailSettings::for_company(demo.company.id)
        .await?
        .expect("settings");
    assert_eq!(settings.from_name, "Front desk");
    assert_eq!(settings.password.expect("a password").as_str(), "s3cret-pass");

    // It never goes to another one.
    for change in [("host", "smtp.elsewhere.com"), ("username", "someone")] {
        app.put("/admin/email")
            .acting_as(&demo.admin)
            .form(form_with(&[("password", ""), change]))
            .await
            .assert_invalid(&["password"]);
    }

    app.delete("/admin/email")
        .acting_as(&demo.admin)
        .await
        .assert_redirect();
    assert!(CompanyMailSettings::for_company(demo.company.id).await?.is_none());

    Ok(())
}

#[laravel::test]
async fn mail_servers_need_a_plain_host_a_mail_port_and_protected_passwords(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    for (field, value) in [
        ("host", "https://smtp.acme.com"),
        ("port", "6379"),
        ("encryption", "none"),
        ("from_address", "nobody"),
    ] {
        app.put("/admin/email")
            .acting_as(&demo.admin)
            .form(form_with(&[(field, value)]))
            .await
            .assert_invalid(&[field]);
    }

    app.put("/admin/email")
        .acting_as(&demo.member)
        .form(FORM)
        .await
        .assert_forbidden();
    assert_eq!(CompanyMailSettings::query().count().await?, 0);

    Ok(())
}

#[laravel::test]
async fn a_companys_email_goes_through_its_own_server(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let (port, mut inbox) = smtp_server(None).await;
    connect_company(&demo.company, port).await?;

    app.post("/admin/invitations")
        .acting_as(&demo.admin)
        .form([("email", "new@example.com"), ("role", "user")])
        .await
        .assert_valid(&[]);

    let received = inbox.try_recv().expect("the server received the invitation");
    let invitation = Invitation::first_where(Invitation::email.eq("new@example.com"))
        .await?
        .expect("the invitation exists");
    assert!(received.contains("MAIL FROM:<desks@acme.com>"));
    assert!(received.contains("RCPT TO:<new@example.com>"));
    assert!(received.contains("Acme Desks"));
    assert!(invitation.sent_at.is_some() && invitation.send_error.is_none());

    let booking = Booking::book(&demo.member, &demo.seats[0], support::next_weekday(1)).await?;
    while inbox.try_recv().is_ok() {}
    SendBookingConfirmation { booking }.dispatch().await?;
    let received = inbox.try_recv().expect("the server received the confirmation");
    assert!(received.contains(&format!("RCPT TO:<{}>", demo.member.email)));

    app.post("/admin/email/test")
        .acting_as(&demo.admin)
        .await
        .assert_redirect();
    let received = inbox.try_recv().expect("the server received the test");
    assert!(received.contains(&format!("RCPT TO:<{}>", demo.admin.email)));

    Ok(())
}

#[laravel::test]
async fn other_companies_do_not_use_it(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let other = Company::factory().create().await?;
    connect_company(&demo.company, 25).await?;
    let mail = mail::fake();

    for company in [&demo.company, &other] {
        let message = Message::new().subject(company.name.as_str()).text("Hello");
        app::mail::send_for_company(company.id, "someone@example.com", message).await?;
    }

    mail.assert_sent_where::<Message>(|sent| sent.subject() == "Acme" && sent.from().email() == "desks@acme.com");
    mail.assert_sent_where::<Message>(|sent| sent.subject() == other.name && sent.from().email() != "desks@acme.com");

    Ok(())
}

#[laravel::test]
async fn admins_see_why_an_email_was_not_sent(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let (port, _inbox) = smtp_server(Some(("RCPT", "550 no such mailbox"))).await;
    connect_company(&demo.company, port).await?;

    app.post("/admin/email/test")
        .acting_as(&demo.admin)
        .from("/admin/email")
        .follow_redirects()
        .await
        .assert_ok()
        .assert_inertia()
        .has_flash("error");

    app.post("/admin/invitations")
        .acting_as(&demo.admin)
        .form([("email", "new@example.com"), ("role", "user")])
        .await;
    let invitation = Invitation::first_where(Invitation::email.eq("new@example.com"))
        .await?
        .expect("the invitation exists");
    assert!(invitation.sent_at.is_none());
    assert!(
        invitation
            .send_error
            .is_some_and(|error| error.contains("no such mailbox"))
    );

    Ok(())
}

#[laravel::test]
async fn it_signs_in_to_the_mail_server(_app: Application) -> laravel::Result<()> {
    let message = || Message::new().subject("Hello").text("Hello");

    for (refusal, expected) in [
        (None, None),
        (Some(("AUTH", "535 bad credentials")), Some("username or password")),
    ] {
        let company = Company::factory().create().await?;
        let (port, mut inbox) = smtp_server(refusal).await;
        let mut settings = connect_company(&company, port).await?;
        update!(settings {
            username: "desks",
            password: "s3cret-pass"
        })
        .await?;

        let sent = app::mail::send_for_company(company.id, "someone@example.com", message()).await;

        match expected {
            None => {
                sent?;
                let received = inbox.try_recv().expect("the server received the email");
                // "\0desks\0s3cret-pass"
                assert!(received.contains("AUTH PLAIN AGRlc2tzAHMzY3JldC1wYXNz"));
            }
            Some(reason) => {
                let error = sent.expect_err("the login is refused");
                let failure = error.downcast_ref::<SmtpFailure>().expect("a reason for the admin");
                assert!(failure.to_string().contains(reason), "{failure}");
            }
        }
    }

    Ok(())
}
