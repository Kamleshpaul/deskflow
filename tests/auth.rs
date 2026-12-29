use std::net::IpAddr;

use app::models::User;
use laravel::testing::prelude::*;

#[laravel::test]
async fn registering_creates_a_user_and_logs_them_in(app: Application) -> laravel::Result<()> {
    let response = app
        .post("/register")
        .form([
            ("name", "Taylor Otwell"),
            ("email", "Taylor@Example.com"),
            ("password", "password"),
            ("password_confirmation", "password"),
        ])
        .await;

    let user = User::first_where(User::email.eq("taylor@example.com"))
        .await?
        .expect("the registered user exists");

    assert_eq!(user.name, "Taylor Otwell");

    response.assert_redirect_to("/dashboard").assert_authenticated_as(&user);

    Ok(())
}

#[laravel::test]
async fn registering_requires_a_unique_email(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.post("/register")
        .form([
            ("name", "Taylor Otwell"),
            ("email", user.email.as_str()),
            ("password", "password"),
            ("password_confirmation", "password"),
        ])
        .await
        .assert_redirect()
        .assert_invalid(&["email"])
        .assert_guest();

    Ok(())
}

#[laravel::test]
async fn users_can_log_in(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.post("/login")
        .form([("email", user.email.as_str()), ("password", "password")])
        .await
        .assert_redirect_to("/dashboard")
        .assert_authenticated_as(&user);

    Ok(())
}

#[laravel::test]
async fn users_cannot_log_in_with_a_wrong_password(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.post("/login")
        .form([("email", user.email.as_str()), ("password", "not-the-password")])
        .await
        .assert_redirect()
        .assert_invalid(&["email"])
        .assert_guest();

    Ok(())
}

#[laravel::test]
async fn guests_are_redirected_from_the_dashboard(app: Application) {
    app.get("/dashboard").await.assert_redirect_to("/login");
}

#[laravel::test]
async fn authenticated_users_are_redirected_away_from_the_login_page(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.get("/login")
        .acting_as(&user)
        .await
        .assert_redirect_to("/dashboard");

    Ok(())
}

#[laravel::test]
async fn users_can_log_out(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.post("/logout")
        .acting_as(&user)
        .await
        .assert_redirect_to("/login")
        .assert_guest();

    Ok(())
}

#[laravel::test]
async fn failed_logins_are_rate_limited(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    for _ in 0..5 {
        app.post("/login")
            .form([("email", user.email.as_str()), ("password", "not-the-password")])
            .await
            .assert_redirect();
    }

    app.post("/login")
        .form([("email", user.email.as_str()), ("password", "password")])
        .await
        .assert_invalid(&["email"])
        .assert_guest();

    app.travel(1.minutes());

    app.post("/login")
        .form([("email", user.email.as_str()), ("password", "password")])
        .await
        .assert_redirect_to("/dashboard")
        .assert_authenticated_as(&user);

    Ok(())
}

#[laravel::test]
async fn changing_ipv6_address_does_not_reset_the_login_limit(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let attempt = async |ip: String, password: &str| {
        app.post("/login")
            .with_ip(ip.parse::<IpAddr>().unwrap())
            .form([("email", user.email.as_str()), ("password", password)])
            .await
    };

    for host in 1..=5 {
        attempt(format!("2001:db8::{host}"), "not-the-password")
            .await
            .assert_guest();
    }

    attempt("2001:db8::6".to_owned(), "password").await.assert_guest();
    attempt("2001:db8:0:1::1".to_owned(), "password")
        .await
        .assert_authenticated_as(&user);

    Ok(())
}

#[laravel::test]
async fn registration_is_rate_limited(app: Application) {
    for index in 0..10 {
        let email = format!("person{index}@example.com");

        app.post("/register")
            .form([
                ("name", "Person"),
                ("email", email.as_str()),
                ("password", "password"),
                ("password_confirmation", "password"),
            ])
            .await
            .assert_redirect();
    }

    app.post("/register")
        .form([
            ("name", "Person"),
            ("email", "person10@example.com"),
            ("password", "password"),
            ("password_confirmation", "password"),
        ])
        .await
        .assert_status(429);
}
