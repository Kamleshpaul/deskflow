mod support;

use app::models::{Invitation, Role, User};
use laravel::auth::social::{self, FakeUser, Provider};
use laravel::http::client;
use laravel::model::update;
use laravel::testing::prelude::*;
use serde_json::json;

fn app_with_tenant(tenant: &str) -> Application {
    app::testing::configure()
        .with_envs([
            ("APP_URL", "http://localhost:8000"),
            ("GOOGLE_CLIENT_ID", "google-client"),
            ("GOOGLE_CLIENT_SECRET", "google-secret"),
            ("AZURE_CLIENT_ID", "azure-client"),
            ("AZURE_CLIENT_SECRET", "azure-secret"),
            ("AZURE_TENANT", tenant),
        ])
        .create()
}

fn configured() -> Application {
    app_with_tenant("acme.onmicrosoft.com")
}

fn any_tenant() -> Application {
    app_with_tenant("common")
}

fn unconfigured() -> Application {
    app::testing::configure()
        .with_envs([("GOOGLE_CLIENT_ID", ""), ("AZURE_CLIENT_ID", "")])
        .create()
}

fn social_only() -> Application {
    app::testing::configure()
        .with_envs([
            ("GOOGLE_CLIENT_ID", "google-client"),
            ("GOOGLE_CLIENT_SECRET", "google-secret"),
            ("PASSWORD_LOGIN", "false"),
        ])
        .create()
}

fn query_value(url: &str, name: &str) -> String {
    url.split(['?', '&'])
        .find_map(|pair| pair.strip_prefix(&format!("{name}=")))
        .unwrap_or_else(|| panic!("{url} has no {name}"))
        .to_owned()
}

async fn sign_in_with_google(app: &Application, profile: FakeUser) -> laravel::testing::TestResponse {
    let _social = social::fake().with(Provider::GOOGLE, profile);

    app.get("/login/service/google/callback").await
}

fn workspace(id: &str, email: &str) -> FakeUser {
    social::User::fake(id)
        .name("Taylor Otwell")
        .verified_email(email)
        .raw(json!({ "hd": "example.com" }))
}

async fn user_with_email(email: &str) -> laravel::Result<User> {
    let email = email.to_owned();

    User::factory()
        .state(move |user, _| user.email(email.clone()))
        .create()
        .await
}

#[laravel::test(app = configured)]
async fn auth_pages_offer_the_configured_providers(app: Application) {
    for page in ["/login", "/register"] {
        app.get(page)
            .await
            .assert_inertia()
            .equals("socialProviders", json!(["google", "azure"]));
    }
}

#[laravel::test(app = unconfigured)]
async fn unconfigured_providers_are_not_offered(app: Application) {
    app.get("/login")
        .await
        .assert_inertia()
        .equals("socialProviders", json!([]));
    app.get("/login/service/google").await.assert_not_found();
    app.get("/login/service/github").await.assert_not_found();
}

#[laravel::test(app = any_tenant)]
async fn microsoft_is_not_offered_without_a_tenant_of_your_own(app: Application) {
    app.get("/login")
        .await
        .assert_inertia()
        .equals("socialProviders", json!(["google"]));
    app.get("/login/service/azure").await.assert_not_found();
    app.get("/login/service/azure/callback?code=code&state=state")
        .await
        .assert_not_found();
}

#[laravel::test(app = configured)]
async fn people_can_sign_up_with_google(app: Application) -> laravel::Result<()> {
    let response = sign_in_with_google(&app, workspace("google-123", "Taylor@Example.com")).await;
    let user = User::first_where(User::email.eq("taylor@example.com"))
        .await?
        .expect("the user was created");

    assert_eq!(user.name, "Taylor Otwell");
    assert_eq!(user.provider.as_deref(), Some("google"));
    assert_eq!(user.provider_id.as_deref(), Some("google-123"));
    assert!(user.password.is_none());
    response.assert_redirect_to("/dashboard").assert_authenticated_as(&user);

    Ok(())
}

#[laravel::test(app = configured)]
async fn google_opens_its_account_chooser_and_returns_to_our_callback(app: Application) {
    let redirect = app.get("/login/service/google").await;
    let url = redirect.header("location").expect("a redirect");

    assert!(url.starts_with("https://accounts.google.com/"));
    assert_eq!(query_value(url, "client_id"), "google-client");
    assert_eq!(query_value(url, "prompt"), "select_account");
    assert_eq!(
        query_value(url, "redirect_uri"),
        "http%3A%2F%2Flocalhost%3A8000%2Flogin%2Fservice%2Fgoogle%2Fcallback"
    );
}

/// Goes to Microsoft and back, as someone who approves the login does.
#[laravel::test(app = configured)]
async fn people_can_sign_up_with_microsoft(app: Application) -> laravel::Result<()> {
    let http = client::fake()
        .with(
            "login.microsoftonline.com/acme.onmicrosoft.com/oauth2/v2.0/token",
            json!({ "access_token": "access", "expires_in": 3600 }),
        )
        .with(
            "graph.microsoft.com/v1.0/me",
            json!({ "id": "ms-1", "displayName": "Sam", "userPrincipalName": "Sam@Acme.com" }),
        )
        .prevent_stray_requests();

    let redirect = app.get("/login/service/azure").await;
    let url = redirect.header("location").expect("a redirect");
    assert!(url.starts_with("https://login.microsoftonline.com/acme.onmicrosoft.com/oauth2/v2.0/authorize?"));
    assert_eq!(query_value(url, "client_id"), "azure-client");
    let callback = format!(
        "/login/service/azure/callback?code=code&state={}",
        query_value(url, "state")
    );

    app.get(&callback)
        .with_cookies_from(&redirect)
        .await
        .assert_redirect_to("/dashboard");

    let user = User::first_where(User::email.eq("sam@acme.com"))
        .await?
        .expect("the user was created");
    assert_eq!(user.name, "Sam");
    assert_eq!(user.provider.as_deref(), Some("azure"));
    assert_eq!(user.provider_id.as_deref(), Some("ms-1"));
    assert_eq!(
        http.sent()[0].data()["redirect_uri"],
        "http://localhost:8000/login/service/azure/callback"
    );

    Ok(())
}

#[laravel::test(app = configured)]
async fn a_provider_that_fails_returns_to_login(app: Application) {
    let _http = client::fake().with("login.microsoftonline.com/*", client::response().status(500));
    let redirect = app.get("/login/service/azure").await;
    let state = query_value(redirect.header("location").expect("a redirect"), "state");

    app.get(format!("/login/service/azure/callback?code=code&state={state}"))
        .with_cookies_from(&redirect)
        .await
        .assert_redirect_to("/login")
        .assert_guest();
}

#[laravel::test(app = configured)]
async fn a_callback_this_session_did_not_start_is_refused(app: Application) {
    let http = client::fake();

    app.get("/login/service/google/callback?code=code&state=forged")
        .await
        .assert_redirect_to("/login")
        .assert_guest();

    let redirect = app.get("/login/service/google").await;
    app.get("/login/service/google/callback?code=code&state=forged")
        .with_cookies_from(&redirect)
        .await
        .assert_redirect_to("/login")
        .assert_guest();

    http.assert_sent_count(0);
}

#[laravel::test(app = configured)]
async fn a_returning_user_is_found_by_provider_id_after_their_email_changes(app: Application) -> laravel::Result<()> {
    let mut user = User::factory().create().await?;
    update!(user {
        provider: "google",
        provider_id: "google-1"
    })
    .await?;

    sign_in_with_google(&app, workspace("google-1", "renamed@example.com"))
        .await
        .assert_redirect_to("/dashboard")
        .assert_authenticated_as(&user);

    Ok(())
}

#[laravel::test(app = configured)]
async fn linking_an_unverified_account_clears_its_password(app: Application) -> laravel::Result<()> {
    let user = User::factory().unverified().create().await?;

    sign_in_with_google(&app, workspace("google-1", &user.email))
        .await
        .assert_redirect_to("/dashboard")
        .assert_authenticated_as(&user);

    let linked = User::find_or_fail(user.id).await?;
    assert!(linked.password.is_none());
    assert_eq!(linked.provider_id.as_deref(), Some("google-1"));

    app.post("/login")
        .form([("email", user.email.as_str()), ("password", "password")])
        .await
        .assert_invalid(&["email"])
        .assert_guest();

    Ok(())
}

#[laravel::test(app = configured)]
async fn the_real_owner_of_an_unverified_email_replaces_the_linked_account(app: Application) -> laravel::Result<()> {
    let mut user = User::factory().unverified().create().await?;
    update!(user {
        provider: "google",
        provider_id: "squatter"
    })
    .await?;

    sign_in_with_google(&app, workspace("owner", &user.email))
        .await
        .assert_authenticated_as(&user);

    let claimed = User::find_or_fail(user.id).await?;
    assert_eq!(claimed.provider_id.as_deref(), Some("owner"));
    assert!(claimed.password.is_none());

    Ok(())
}

#[laravel::test(app = configured)]
async fn linking_a_verified_account_keeps_its_password(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    sign_in_with_google(&app, workspace("google-1", &user.email))
        .await
        .assert_authenticated_as(&user);

    assert!(User::find_or_fail(user.id).await?.password.is_some());

    Ok(())
}

#[laravel::test(app = configured)]
async fn an_email_google_is_no_authority_on_cannot_take_over_an_account(app: Application) -> laravel::Result<()> {
    let user = user_with_email("sam@acme.com").await?;

    for profile in [
        social::User::fake("unverified")
            .unverified_email("sam@acme.com")
            .raw(json!({ "hd": "acme.com" })),
        social::User::fake("personal")
            .verified_email("sam@acme.com")
            .raw(json!({})),
    ] {
        sign_in_with_google(&app, profile)
            .await
            .assert_redirect_to("/login")
            .assert_guest();
    }

    assert!(User::find_or_fail(user.id).await?.provider_id.is_none());

    Ok(())
}

#[laravel::test(app = configured)]
async fn cancelling_at_the_provider_returns_to_login(app: Application) {
    app.get("/login/service/google/callback?error=access_denied")
        .await
        .assert_redirect_to("/login")
        .assert_guest();
}

#[laravel::test(app = configured)]
async fn social_login_respects_the_companys_email_domains(app: Application) -> laravel::Result<()> {
    let mut demo = support::demo().await?;
    let outsider = user_with_email("sam@gmail.com").await?;
    let insider = user_with_email("sam@acme.com").await?;
    support::join(&demo.company, &outsider, Role::User).await?;
    support::join(&demo.company, &insider, Role::User).await?;
    support::allow_domains(&mut demo.company, &["acme.com"]).await?;

    sign_in_with_google(&app, workspace("google-1", "sam@gmail.com"))
        .await
        .assert_redirect_to("/login")
        .assert_guest();
    sign_in_with_google(&app, workspace("google-2", "sam@acme.com"))
        .await
        .assert_redirect_to("/dashboard")
        .assert_authenticated_as(&insider);

    Ok(())
}

#[laravel::test(app = social_only)]
async fn passwords_can_be_turned_off_for_the_whole_server(app: Application) -> laravel::Result<()> {
    let user = user_with_email("sam@example.com").await?;
    let invitation = Invitation::factory()
        .state(|invitation, _| invitation.email("new@example.com"))
        .create()
        .await?;
    let new_password = [
        ("name", "New Person"),
        ("email", "new@example.com"),
        ("password", "new-password"),
        ("password_confirmation", "new-password"),
    ];

    app.get("/login").await.assert_inertia().equals("passwordLogin", false);

    app.post("/login")
        .form([("email", user.email.as_str()), ("password", "password")])
        .await
        .assert_redirect()
        .assert_guest();
    for path in ["/register".to_owned(), format!("/invitations/{}", invitation.token)] {
        app.post(path).form(new_password).await.assert_redirect().assert_guest();
    }
    assert!(User::first_where(User::email.eq("new@example.com")).await?.is_none());

    app.put("/profile/password")
        .acting_as(&user)
        .form([
            ("current_password", "password"),
            ("password", "new-password"),
            ("password_confirmation", "new-password"),
        ])
        .await
        .assert_redirect();
    assert_eq!(User::find_or_fail(user.id).await?.password, user.password);

    Ok(())
}

#[laravel::test(app = social_only)]
async fn an_existing_password_account_can_sign_in_with_google_when_passwords_are_off(
    app: Application,
) -> laravel::Result<()> {
    let user = user_with_email("sam@example.com").await?;

    sign_in_with_google(&app, workspace("google-1", &user.email))
        .await
        .assert_redirect_to("/dashboard")
        .assert_authenticated_as(&user);

    Ok(())
}
