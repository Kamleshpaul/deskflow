use laravel::auth::Auth;
use laravel::container::Inject;
use laravel::inertia::{self, HttpResponse};
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel_rust_socialite_providers::{Error as SocialError, SocialUser, SocialiteConfig, SocialiteManager};
use serde::{Deserialize, Serialize};

use crate::http::handlers::companies;
use crate::models::{Membership, User};

const GOOGLE: &str = "google";
const MICROSOFT: &str = "azure";

/// What the callback needs to prove it answers a login this session started.
#[derive(Serialize, Deserialize)]
struct PendingLogin {
    state: String,
    verifier: String,
}

#[laravel::query]
pub struct Callback {
    pub code: Option<String>,
    pub state: Option<String>,
    pub error: Option<String>,
}

/// The providers the login and register pages offer.
pub fn enabled_providers() -> Vec<&'static str> {
    [GOOGLE, MICROSOFT]
        .into_iter()
        .filter(|provider| is_enabled(provider))
        .collect()
}

/// Microsoft also needs your own tenant: an account from any other organization carries an email
/// address that only that organization's admins vouch for.
fn is_enabled(provider: &str) -> bool {
    let config = laravel::config();
    let Some(driver) = config.section::<SocialiteConfig>().driver(provider) else {
        return false;
    };

    match provider {
        GOOGLE => true,
        MICROSOFT => driver.option("tenant").is_some_and(|tenant| {
            !["common", "organizations", "consumers"].contains(&tenant.to_ascii_lowercase().as_str())
        }),
        _ => false,
    }
}

pub async fn redirect(
    Params(provider): Params<String>,
    socialite: Inject<SocialiteManager>,
    session: Session,
) -> laravel::Result<HttpResponse> {
    laravel::abort_unless(is_enabled(&provider), 404)?;

    // Without the chooser, someone refused for their email domain would be sent straight back
    // with the same account.
    let login = socialite
        .oauth2(&provider)?
        .with_param("prompt", "select_account")?
        .authorization_request()?;

    session.put(
        &session_key(&provider),
        PendingLogin {
            state: login.state.map(|state| state.expose().to_owned()).unwrap_or_default(),
            verifier: login
                .pkce_verifier
                .map(|verifier| verifier.expose().to_owned())
                .unwrap_or_default(),
        },
    );

    inertia::location(login.url)
}

pub async fn callback(
    Params(provider): Params<String>,
    Query(callback): Query<Callback>,
    socialite: Inject<SocialiteManager>,
    session: Session,
    auth: Auth<User>,
) -> laravel::Result<Redirect> {
    laravel::abort_unless(is_enabled(&provider), 404)?;

    // Taken out before anything else, so a callback URL never works twice.
    let pending: Option<PendingLogin> = session.pull(&session_key(&provider));

    if callback.error.as_deref() == Some("access_denied") {
        return Ok(Redirect::to("/login"));
    }

    let (Some(pending), Some(code)) = (pending, callback.code) else {
        return Ok(back_to_login("That sign-in has expired. Please try again."));
    };

    let profile = match socialite
        .oauth2(&provider)?
        .exchange_code(
            &code,
            callback.state.as_deref(),
            Some(&pending.state),
            Some(&pending.verifier),
        )
        .await
    {
        Ok(profile) => profile,
        Err(SocialError::StateMismatch) => {
            return Ok(back_to_login("That sign-in has expired. Please try again."));
        }
        Err(error) => {
            tracing::error!(provider, %error, "social login failed");
            return Ok(back_to_login(
                "We couldn't sign you in with that account. Please try again.",
            ));
        }
    };

    let Some(user) = find_or_create_user(&provider, &profile).await? else {
        return Ok(back_to_login(
            "We couldn't confirm that account's email address. Use your work account or your password.",
        ));
    };

    if let Some(company) = Membership::company_refusing(&user).await? {
        return Ok(back_to_login(company.domain_refusal()));
    }

    auth.login(&user).await?;

    Ok(Redirect::intended(companies::show, ()))
}

fn session_key(provider: &str) -> String {
    format!("social_login.{provider}")
}

fn back_to_login(message: impl Into<String>) -> Redirect {
    Redirect::to("/login").with("error", message.into())
}

/// Returns `None` when the account is new here and its email address can't be trusted.
async fn find_or_create_user(provider: &str, profile: &SocialUser) -> laravel::Result<Option<User>> {
    let linked = User::first_where(User::provider.eq(provider) & User::provider_id.eq(&profile.id)).await?;

    if linked.is_some() {
        return Ok(linked);
    }

    let Some(email) = trusted_email(provider, profile) else {
        return Ok(None);
    };

    if let Some(mut user) = User::first_where(User::email.eq(&email)).await? {
        if user.email_verified_at.is_none() {
            // Whoever took this address never proved they own it, so neither their password nor
            // their linked account may keep working on the real owner's account.
            update!(user {
                password: None,
                email_verified_at: laravel::now(),
                provider,
                provider_id: &profile.id,
            })
            .await?;
        } else if user.provider.is_none() {
            update!(user {
                provider,
                provider_id: &profile.id
            })
            .await?;
        }

        return Ok(Some(user));
    }

    let user = create!(User {
        name: profile.name.as_deref().unwrap_or(&email),
        email: &email,
        email_verified_at: laravel::now(),
        provider,
        provider_id: &profile.id,
    })
    .await?;

    Ok(Some(user))
}

/// The profile's email address, when the provider is an authority on who owns it.
///
/// Google is for Gmail and Workspace (`hd`) accounts only: a personal Google account made with a
/// work address stays "verified" after its owner leaves the company. Microsoft never flags an
/// address as verified, but [`is_enabled`] limits it to your own tenant, where the sign-in name is
/// always on a domain the tenant has proven it owns.
fn trusted_email(provider: &str, profile: &SocialUser) -> Option<String> {
    let email = profile.email.as_deref()?.to_lowercase();
    let trusted = match provider {
        GOOGLE => {
            profile.email_verified == Some(true)
                && (email.ends_with("@gmail.com") || profile.raw.get("hd").is_some_and(|domain| domain.is_string()))
        }
        MICROSOFT => true,
        _ => false,
    };

    trusted.then_some(email)
}
