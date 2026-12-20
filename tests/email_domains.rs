mod support;

use app::models::{Company, Membership, Role, User};
use laravel::testing::prelude::*;
use serde_json::{Value, json};

async fn user_with_email(email: &str) -> laravel::Result<User> {
    let email = email.to_owned();

    User::factory()
        .state(move |user, _| user.email(email.clone()))
        .create()
        .await
}

/// Acme, with an admin on acme.com.
async fn acme() -> laravel::Result<(Company, User)> {
    let demo = support::demo().await?;
    let admin = user_with_email("boss@acme.com").await?;
    support::join(&demo.company, &admin, Role::Admin).await?;

    Ok((demo.company, admin))
}

fn settings(domains: Value) -> Value {
    json!({
        "name": "Acme",
        "timezone": "UTC",
        "max_days_ahead": 30,
        "monday": true,
        "allowed_email_domains": domains,
    })
}

async fn saved_domains(company: &Company) -> laravel::Result<Vec<String>> {
    Ok(Company::find_or_fail(company.id).await?.allowed_email_domains.0)
}

#[laravel::test]
async fn admins_can_set_and_clear_the_allowed_domains(app: Application) -> laravel::Result<()> {
    let (company, admin) = acme().await?;

    app.patch("/admin/settings")
        .acting_as(&admin)
        .json(settings(json!(["Acme.com", "acme.co.uk"])))
        .await
        .assert_redirect();
    assert_eq!(saved_domains(&company).await?, ["acme.com", "acme.co.uk"]);

    app.get("/admin/settings")
        .acting_as(&admin)
        .await
        .assert_inertia()
        .equals("company.allowedEmailDomains", json!(["acme.com", "acme.co.uk"]));

    app.patch("/admin/settings")
        .acting_as(&admin)
        .json(settings(json!([])))
        .await
        .assert_redirect();
    assert!(saved_domains(&company).await?.is_empty());

    Ok(())
}

#[laravel::test]
async fn settings_saved_without_the_domains_keep_the_restriction(app: Application) -> laravel::Result<()> {
    let (mut company, admin) = acme().await?;
    support::allow_domains(&mut company, &["acme.com"]).await?;

    app.patch("/admin/settings")
        .acting_as(&admin)
        .form([
            ("name", "Acme"),
            ("timezone", "UTC"),
            ("max_days_ahead", "30"),
            ("monday", "1"),
        ])
        .await
        .assert_redirect();

    assert_eq!(saved_domains(&company).await?, ["acme.com"]);

    Ok(())
}

#[laravel::test]
async fn admins_cannot_save_malformed_domains_or_lock_themselves_out(app: Application) -> laravel::Result<()> {
    let (company, admin) = acme().await?;

    for domain in ["https://acme.com", "@acme.com", "acme", "acme..com"] {
        app.patch("/admin/settings")
            .acting_as(&admin)
            .json(settings(json!(["acme.com", domain])))
            .await
            .assert_invalid(&["allowed_email_domains.1"]);
    }

    app.patch("/admin/settings")
        .acting_as(&admin)
        .json(settings(json!(["globex.com"])))
        .await
        .assert_invalid(&["allowed_email_domains"]);

    assert!(saved_domains(&company).await?.is_empty());

    Ok(())
}

#[laravel::test]
async fn only_allowed_domains_can_join_with_the_invite_code(app: Application) -> laravel::Result<()> {
    let (mut company, _) = acme().await?;
    support::allow_domains(&mut company, &["acme.com"]).await?;

    for email in ["sam@gmail.com", "sam@mail.acme.com", "sam@notacme.com"] {
        let user = user_with_email(email).await?;

        app.post("/onboarding/join")
            .acting_as(&user)
            .form([("invite_code", "ACME-DEMO")])
            .await
            .assert_invalid(&["invite_code"]);
        assert!(Membership::of_user(user.id).await?.is_none());
    }

    let colleague = user_with_email("sam@acme.com").await?;

    app.post("/onboarding/join")
        .acting_as(&colleague)
        .form([("invite_code", "ACME-DEMO")])
        .await
        .assert_redirect_to("/dashboard");
    assert!(Membership::of_user(colleague.id).await?.is_some());

    Ok(())
}

#[laravel::test]
async fn members_outside_the_allowed_domains_cannot_log_in(app: Application) -> laravel::Result<()> {
    let (mut company, admin) = acme().await?;
    let outsider = user_with_email("sam@gmail.com").await?;
    support::join(&company, &outsider, Role::User).await?;
    support::allow_domains(&mut company, &["acme.com"]).await?;

    app.post("/login")
        .form([("email", "sam@gmail.com"), ("password", "password")])
        .await
        .assert_invalid(&["email"])
        .assert_guest();

    app.post("/login")
        .form([("email", "boss@acme.com"), ("password", "password")])
        .await
        .assert_redirect_to("/dashboard")
        .assert_authenticated_as(&admin);

    Ok(())
}

#[laravel::test]
async fn members_outside_the_allowed_domains_are_signed_out(app: Application) -> laravel::Result<()> {
    let (mut company, _) = acme().await?;
    let outsider = user_with_email("sam@gmail.com").await?;
    support::join(&company, &outsider, Role::User).await?;

    app.get("/dashboard").acting_as(&outsider).await.assert_ok();

    support::allow_domains(&mut company, &["acme.com"]).await?;

    let response = app.get("/dashboard").acting_as(&outsider).await;
    response.assert_redirect_to("/login").assert_guest();

    app.get("/login")
        .with_cookies_from(&response)
        .await
        .assert_inertia()
        .component("Auth/Login")
        .equals("flash.error", company.domain_refusal());

    Ok(())
}
