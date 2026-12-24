use app::models::{Company, Invitation, Membership, Role, User};
use laravel::mail::{self, Message};
use laravel::model::{create, update};
use laravel::testing::prelude::*;
use laravel::time::ToSpan;

mod support;

async fn invite(company: &Company, email: &str, role: Role) -> laravel::Result<Invitation> {
    create!(Invitation {
        company,
        email,
        role,
        token: Invitation::new_token(),
        expires_at: Invitation::new_expiry(),
    })
    .await
}

#[laravel::test]
async fn admins_can_invite_someone_by_email(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let mail = mail::fake();

    app.post("/admin/invitations")
        .acting_as(&demo.admin)
        .form([("email", "New.Person@example.com"), ("role", "admin")])
        .await
        .assert_redirect()
        .assert_valid(&[]);

    let invitation = Invitation::first_where(Invitation::email.eq("new.person@example.com"))
        .await?
        .expect("the invitation exists");

    assert_eq!(invitation.company_id, demo.company.id);
    assert_eq!(invitation.role, Role::Admin);
    assert!(invitation.sent_at.is_some());
    mail.assert_sent_where::<Message>(|sent| {
        sent.has_to("new.person@example.com")
            && sent.subject().contains("invited you to Acme")
            && sent
                .text()
                .is_some_and(|text| text.contains(&format!("/invitations/{}", invitation.token)))
    });

    app.get("/admin/members")
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("invitations.0.email", "new.person@example.com")
        .equals("deliversEmail", false);

    Ok(())
}

#[laravel::test]
async fn inviting_someone_again_renews_their_invitation(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let mail = mail::fake();
    let mut first = invite(&demo.company, "new@example.com", Role::User).await?;
    update!(first {
        expires_at: (laravel::now() - 1.days()).timestamp()
    })
    .await?;

    app.get(format!("/invitations/{}", first.token))
        .await
        .assert_ok()
        .assert_inertia()
        .equals("invitation", None::<()>);

    app.post("/admin/invitations")
        .acting_as(&demo.admin)
        .form([("email", "new@example.com"), ("role", "admin")])
        .await
        .assert_valid(&[]);
    app.put(format!("/admin/invitations/{}", first.id))
        .acting_as(&demo.admin)
        .await
        .assert_redirect();

    let renewed = Invitation::find_or_fail(first.id).await?;
    assert_eq!(Invitation::query().count().await?, 1);
    assert_eq!(renewed.role, Role::Admin);
    assert!(renewed.expires_at > laravel::now().timestamp());
    mail.assert_sent_times::<Message>(2);

    Ok(())
}

#[laravel::test]
async fn members_and_disallowed_domains_cannot_be_invited(app: Application) -> laravel::Result<()> {
    let mut demo = support::demo().await?;
    let mail = mail::fake();
    let admin_domain = demo.admin.email.rsplit('@').next().unwrap().to_owned();
    support::allow_domains(&mut demo.company, &[&admin_domain, "acme.com"]).await?;

    for email in [demo.member.email.as_str(), "someone@elsewhere.com", "not-an-email"] {
        app.post("/admin/invitations")
            .acting_as(&demo.admin)
            .form([("email", email), ("role", "user")])
            .await
            .assert_invalid(&["email"]);
    }

    assert_eq!(Invitation::query().count().await?, 0);
    mail.assert_nothing_sent();

    Ok(())
}

#[laravel::test]
async fn only_the_companys_admins_manage_its_invitations(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let other = Company::factory().create().await?;
    let theirs = invite(&other, "new@example.com", Role::User).await?;

    app.post("/admin/invitations")
        .acting_as(&demo.member)
        .form([("email", "new@example.com"), ("role", "user")])
        .await
        .assert_forbidden();

    let path = format!("/admin/invitations/{}", theirs.id);
    app.put(&path).acting_as(&demo.admin).await.assert_not_found();
    app.delete(&path).acting_as(&demo.admin).await.assert_not_found();
    assert_eq!(Invitation::query().count().await?, 1);

    let ours = invite(&demo.company, "new@example.com", Role::User).await?;
    app.delete(format!("/admin/invitations/{}", ours.id))
        .acting_as(&demo.admin)
        .await
        .assert_redirect();
    assert!(Invitation::open(&ours.token).await?.is_none());

    Ok(())
}

#[laravel::test]
async fn an_invited_person_can_create_an_account_and_join(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let invitation = invite(&demo.company, "new@example.com", Role::Admin).await?;
    let path = format!("/invitations/{}", invitation.token);

    app.get(&path)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("invitation.companyName", "Acme")
        .equals("invitation.hasAccount", false);

    let response = app
        .post(&path)
        .form([
            ("name", "New Person"),
            ("email", "someone.else@example.com"),
            ("password", "password"),
            ("password_confirmation", "password"),
        ])
        .await;

    let user = User::first_where(User::email.eq("new@example.com"))
        .await?
        .expect("the account uses the invited address");
    response.assert_redirect_to("/dashboard").assert_authenticated_as(&user);

    assert!(user.email_verified_at.is_none());
    assert_eq!(Membership::role_for(user.id, demo.company.id).await?, Some(Role::Admin));
    assert_eq!(Invitation::query().count().await?, 0);

    Ok(())
}

#[laravel::test]
async fn someone_with_an_account_logs_in_to_accept(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let user = User::factory().create().await?;
    let invitation = invite(&demo.company, &user.email, Role::User).await?;
    let path = format!("/invitations/{}", invitation.token);

    // The link alone doesn't open an account that already exists.
    app.post(&path)
        .form([
            ("name", "Intruder"),
            ("password", "new-password"),
            ("password_confirmation", "new-password"),
        ])
        .await
        .assert_invalid(&["name"])
        .assert_guest();
    app.put(&path).await.assert_redirect_to("/login");

    app.put(&path).acting_as(&user).await.assert_redirect_to("/dashboard");
    assert_eq!(Membership::role_for(user.id, demo.company.id).await?, Some(Role::User));
    assert_eq!(Invitation::query().count().await?, 0);

    Ok(())
}

#[laravel::test]
async fn an_invitation_only_works_for_its_own_email_and_people_without_a_company(
    app: Application,
) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let company = Company::factory().create().await?;
    let stranger = User::factory().create().await?;
    let invitation = invite(&company, &demo.member.email, Role::Admin).await?;
    let path = format!("/invitations/{}", invitation.token);

    for user in [&stranger, &demo.member] {
        app.put(&path).acting_as(user).await.assert_redirect();
        assert!(Membership::find_for(user.id, company.id).await?.is_none());
    }

    assert_eq!(Invitation::query().count().await?, 1);

    Ok(())
}

#[laravel::test]
async fn joining_with_the_invite_code_uses_up_the_invitation(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let user = User::factory().create().await?;
    invite(&demo.company, &user.email, Role::Admin).await?;

    app.post("/onboarding/join")
        .acting_as(&user)
        .form([("invite_code", "ACME-DEMO")])
        .await
        .assert_redirect_to("/dashboard");

    assert_eq!(Membership::role_for(user.id, demo.company.id).await?, Some(Role::User));
    assert_eq!(Invitation::query().count().await?, 0);

    Ok(())
}
