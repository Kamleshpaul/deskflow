mod support;

use std::net::IpAddr;

use app::models::{Company, Invitation, User};
use laravel::auth::social::{self, FakeUser, Provider};
use laravel::testing::prelude::*;
use serde_json::json;

fn invitation_only() -> Application {
    app::testing::configure()
        .with_envs([
            ("GOOGLE_CLIENT_ID", "google-client"),
            ("GOOGLE_CLIENT_SECRET", "google-secret"),
            ("SIGNUP", "false"),
        ])
        .create()
}

fn behind_a_proxy() -> Application {
    app::testing::configure()
        .with_envs([("TRUSTED_PROXIES", "127.0.0.1, 10.0.0.0/8")])
        .create()
}

fn google_account(email: &str) -> FakeUser {
    social::User::fake(email)
        .name("New Person")
        .verified_email(email)
        .raw(json!({ "hd": "example.com" }))
}

async fn invite(email: &'static str) -> laravel::Result<Invitation> {
    Invitation::factory()
        .state(move |invitation, _| invitation.email(email))
        .create()
        .await
}

async fn user_named(email: &str) -> laravel::Result<Option<User>> {
    User::first_where(User::email.eq(email)).await
}

async fn register(app: &Application, email: &str, client: &str) -> laravel::testing::TestResponse {
    app.post("/register")
        .with_ip("127.0.0.1".parse::<IpAddr>().unwrap())
        .header("X-Forwarded-For", client)
        .form([
            ("name", "New Person"),
            ("email", email),
            ("password", "password"),
            ("password_confirmation", "password"),
        ])
        .await
}

#[laravel::test(app = invitation_only)]
async fn nobody_can_register_when_signup_is_off(app: Application) -> laravel::Result<()> {
    app.get("/login").await.assert_inertia().equals("signup", false);
    app.get("/register").await.assert_redirect_to("/login");

    register(&app, "new@example.com", "203.0.113.1")
        .await
        .assert_redirect_to("/login")
        .assert_guest();
    assert!(user_named("new@example.com").await?.is_none());

    Ok(())
}

#[laravel::test(app = invitation_only)]
async fn a_new_google_account_needs_an_open_invitation_when_signup_is_off(app: Application) -> laravel::Result<()> {
    invite("invited@example.com").await?;
    let _social = social::fake().with(Provider::GOOGLE, google_account("stranger@example.com"));
    app.get("/login/service/google/callback")
        .await
        .assert_redirect_to("/login")
        .assert_guest();
    assert!(user_named("stranger@example.com").await?.is_none());

    let _social = social::fake().with(Provider::GOOGLE, google_account("invited@example.com"));
    let response = app.get("/login/service/google/callback").await;
    let user = user_named("invited@example.com").await?.expect("the invited user");
    response.assert_authenticated_as(&user);

    Ok(())
}

#[laravel::test(app = invitation_only)]
async fn invited_people_can_still_create_an_account_when_signup_is_off(app: Application) -> laravel::Result<()> {
    let invitation = invite("invited@example.com").await?;

    app.post(format!("/invitations/{}", invitation.token))
        .form([
            ("name", "New Person"),
            ("password", "password"),
            ("password_confirmation", "password"),
        ])
        .await
        .assert_redirect_to("/dashboard");
    assert!(user_named("invited@example.com").await?.is_some());

    Ok(())
}

#[laravel::test(app = invitation_only)]
async fn new_companies_cannot_be_created_when_signup_is_off(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.post("/onboarding/company")
        .acting_as(&user)
        .form([("name", "Side door")])
        .await
        .assert_invalid(&["name"]);
    assert_eq!(Company::query().count().await?, 0);

    Ok(())
}

#[laravel::test(app = behind_a_proxy)]
async fn visitors_behind_a_trusted_proxy_have_their_own_rate_limit(app: Application) {
    for index in 0..11 {
        register(
            &app,
            &format!("person{index}@example.com"),
            &format!("203.0.113.{index}"),
        )
        .await
        .assert_redirect_to("/dashboard");
        app.post("/logout").await;
    }
}

#[laravel::test]
async fn a_forged_client_address_does_not_reset_the_rate_limit(app: Application) {
    for index in 0..10 {
        register(&app, "not-an-email", &format!("203.0.113.{index}")).await;
    }

    register(&app, "not-an-email", "203.0.113.99").await.assert_status(429);
}
