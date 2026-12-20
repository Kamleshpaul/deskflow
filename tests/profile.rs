use app::models::User;
use laravel::model::update;
use laravel::testing::prelude::*;
use serde_json::json;

async fn without_password() -> laravel::Result<User> {
    let mut user = User::factory().create().await?;
    update!(user {
        password: None,
        provider: "google",
        provider_id: "google-1"
    })
    .await?;

    Ok(user)
}

#[laravel::test]
async fn guests_cannot_open_or_change_a_profile(app: Application) {
    app.get("/profile").await.assert_redirect_to("/login");
    app.patch("/profile").await.assert_redirect_to("/login");
    app.put("/profile/password").await.assert_redirect_to("/login");
}

#[laravel::test]
async fn the_profile_shows_whether_there_is_a_password(app: Application) -> laravel::Result<()> {
    for (user, has_password) in [
        (User::factory().create().await?, true),
        (without_password().await?, false),
    ] {
        app.get("/profile")
            .acting_as(&user)
            .await
            .assert_inertia()
            .component("Profile")
            .equals("profile.email", &user.email)
            .equals("profile.hasPassword", json!(has_password));
    }

    Ok(())
}

#[laravel::test]
async fn changing_the_password_needs_the_current_one(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    for (current, confirmation, invalid) in [
        ("", "brand-new-password", "current_password"),
        ("not-the-password", "brand-new-password", "current_password"),
        ("password", "different", "password"),
    ] {
        app.put("/profile/password")
            .acting_as(&user)
            .form([
                ("current_password", current),
                ("password", "brand-new-password"),
                ("password_confirmation", confirmation),
            ])
            .await
            .assert_invalid(&[invalid]);
    }

    app.put("/profile/password")
        .acting_as(&user)
        .form([
            ("current_password", "password"),
            ("password", "brand-new-password"),
            ("password_confirmation", "brand-new-password"),
        ])
        .await
        .assert_valid(&["name", "email", "current_password", "password"]);

    app.post("/login")
        .form([("email", user.email.as_str()), ("password", "password")])
        .await
        .assert_invalid(&["email"])
        .assert_guest();
    app.post("/login")
        .form([("email", user.email.as_str()), ("password", "brand-new-password")])
        .await
        .assert_authenticated_as(&user);

    Ok(())
}

#[laravel::test]
async fn people_can_change_their_name_but_not_their_email(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.patch("/profile")
        .acting_as(&user)
        .form([("name", "New Name"), ("email", "new@example.com")])
        .await
        .assert_redirect();

    let saved = User::find_or_fail(user.id).await?;
    assert_eq!(saved.name, "New Name");
    assert_eq!(saved.email, user.email);

    Ok(())
}

#[laravel::test]
async fn people_without_a_password_can_set_one(app: Application) -> laravel::Result<()> {
    let user = without_password().await?;

    app.put("/profile/password")
        .acting_as(&user)
        .form([
            ("password", "brand-new-password"),
            ("password_confirmation", "brand-new-password"),
        ])
        .await
        .assert_redirect();

    app.post("/login")
        .form([("email", user.email.as_str()), ("password", "brand-new-password")])
        .await
        .assert_authenticated_as(&user);

    Ok(())
}
