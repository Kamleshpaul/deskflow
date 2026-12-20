mod support;

use std::sync::{Arc, Mutex};

use app::models::{Role, User};
use laravel::model::update;
use laravel::testing::prelude::*;
use laravel_rust_socialite_providers::{BoxFuture, Error, HttpRequest, HttpResponse, HttpTransport, SocialiteConfig};
use serde_json::{Value, json};

/// Plays the provider's token and profile endpoints.
struct StubProvider {
    profile: Value,
    requests: Mutex<Vec<HttpRequest>>,
}

impl HttpTransport for StubProvider {
    fn send<'a>(&'a self, request: HttpRequest) -> BoxFuture<'a, Result<HttpResponse, Error>> {
        let body = if request.url.ends_with("/token") {
            json!({ "access_token": "access", "expires_in": 3600 })
        } else {
            self.profile.clone()
        };
        self.requests.lock().unwrap().push(request);

        Box::pin(async move {
            Ok(HttpResponse {
                status: 200,
                body: body.to_string().into_bytes(),
            })
        })
    }
}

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

fn stub(app: &Application, profile: Value) -> Arc<StubProvider> {
    let provider = Arc::new(StubProvider {
        profile,
        requests: Mutex::default(),
    });
    let manager = laravel::config()
        .section::<SocialiteConfig>()
        .build_manager_with_transport(provider.clone());
    app.swap(manager);

    provider
}

fn query_value(url: &str, name: &str) -> String {
    url.split(['?', '&'])
        .find_map(|pair| pair.strip_prefix(&format!("{name}=")))
        .unwrap_or_else(|| panic!("{url} has no {name}"))
        .to_owned()
}

/// Goes to the provider and back, as someone who approves the login does.
async fn sign_in(app: &Application, provider: &str, profile: Value) -> laravel::testing::TestResponse {
    stub(app, profile);

    let redirect = app.get(format!("/login/service/{provider}")).await;
    let state = query_value(redirect.header("location").expect("a redirect"), "state");

    app.get(format!("/login/service/{provider}/callback?code=code&state={state}"))
        .with_cookies_from(&redirect)
        .await
}

fn workspace(id: &str, email: &str) -> Value {
    json!({ "sub": id, "name": "Taylor Otwell", "email": email, "email_verified": true, "hd": "example.com" })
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
    let response = sign_in(&app, "google", workspace("google-123", "Taylor@Example.com")).await;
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
async fn people_can_sign_up_with_microsoft(app: Application) -> laravel::Result<()> {
    let profile = json!({ "id": "ms-1", "displayName": "Sam", "userPrincipalName": "Sam@Acme.com" });

    sign_in(&app, "azure", profile).await.assert_redirect_to("/dashboard");

    let user = User::first_where(User::email.eq("sam@acme.com")).await?;
    assert_eq!(user.expect("the user was created").provider_id.as_deref(), Some("ms-1"));

    Ok(())
}

#[laravel::test(app = configured)]
async fn a_callback_this_session_did_not_start_is_refused(app: Application) {
    let provider = stub(&app, workspace("google-1", "taylor@example.com"));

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

    assert!(provider.requests.lock().unwrap().is_empty());
}

#[laravel::test(app = configured)]
async fn a_returning_user_is_found_by_provider_id_after_their_email_changes(app: Application) -> laravel::Result<()> {
    let mut user = User::factory().create().await?;
    update!(user {
        provider: "google",
        provider_id: "google-1"
    })
    .await?;

    sign_in(&app, "google", workspace("google-1", "renamed@example.com"))
        .await
        .assert_redirect_to("/dashboard")
        .assert_authenticated_as(&user);

    Ok(())
}

#[laravel::test(app = configured)]
async fn linking_an_unverified_account_clears_its_password(app: Application) -> laravel::Result<()> {
    let user = User::factory().unverified().create().await?;

    sign_in(&app, "google", workspace("google-1", &user.email))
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

    sign_in(&app, "google", workspace("owner", &user.email))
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

    sign_in(&app, "google", workspace("google-1", &user.email))
        .await
        .assert_authenticated_as(&user);

    assert!(User::find_or_fail(user.id).await?.password.is_some());

    Ok(())
}

#[laravel::test(app = configured)]
async fn an_email_google_is_no_authority_on_cannot_take_over_an_account(app: Application) -> laravel::Result<()> {
    let user = user_with_email("sam@acme.com").await?;

    for profile in [
        json!({ "sub": "unverified", "email": "sam@acme.com", "email_verified": false, "hd": "acme.com" }),
        json!({ "sub": "personal", "email": "sam@acme.com", "email_verified": true }),
    ] {
        sign_in(&app, "google", profile)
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

    sign_in(&app, "google", workspace("google-1", "sam@gmail.com"))
        .await
        .assert_redirect_to("/login")
        .assert_guest();
    sign_in(&app, "google", workspace("google-2", "sam@acme.com"))
        .await
        .assert_redirect_to("/dashboard")
        .assert_authenticated_as(&insider);

    Ok(())
}
