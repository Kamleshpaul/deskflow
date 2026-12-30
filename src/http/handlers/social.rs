use laravel::auth::Auth;
use laravel::auth::social;
use laravel::model::{create, update};
use laravel::prelude::*;

use crate::config::services::{Microsoft, SignIn};
use crate::http::handlers::companies;
use crate::http::middleware::ensure_signup::INVITATION_ONLY;
use crate::models::{Invitation, Membership, User};
use crate::social::{GOOGLE, MICROSOFT};

/// The providers the login and register pages offer.
pub fn enabled_providers() -> Vec<&'static str> {
    [GOOGLE, MICROSOFT]
        .into_iter()
        .filter(|provider| is_enabled(provider))
        .collect()
}

fn is_enabled(provider: &str) -> bool {
    let config = laravel::config();
    let offered = provider == GOOGLE || (provider == MICROSOFT && config.section::<Microsoft>().own_tenant().is_some());

    offered && config.social.client(provider).is_some()
}

pub async fn redirect(Params(provider): Params<String>) -> laravel::Result<Redirect> {
    laravel::abort_unless(is_enabled(&provider), 404)?;

    // Without the chooser, someone refused for their email domain would be sent straight back
    // with the same account.
    social::provider(provider)
        .with([("prompt", "select_account")])
        .redirect()
}

pub async fn callback(Params(provider): Params<String>, auth: Auth<User>) -> laravel::Result<Redirect> {
    laravel::abort_unless(is_enabled(&provider), 404)?;

    let profile = match social::user(provider.clone()).await {
        Ok(profile) => profile,
        Err(social::Error::Denied) => return Ok(Redirect::to("/login")),
        Err(social::Error::InvalidState) => {
            return Ok(back_to_login("That sign-in has expired. Please try again."));
        }
        Err(error) => {
            tracing::error!(provider, %error, "social login failed");
            return Ok(back_to_login(
                "We couldn't sign you in with that account. Please try again.",
            ));
        }
    };

    let user = match find_or_create_user(&profile).await? {
        Ok(user) => user,
        Err(refusal) => return Ok(back_to_login(refusal)),
    };

    if let Some(company) = Membership::company_refusing(&user).await? {
        return Ok(back_to_login(company.domain_refusal()));
    }

    auth.login(&user).await?;

    Ok(Redirect::intended(companies::show, ()))
}

fn back_to_login(message: impl Into<String>) -> Redirect {
    Redirect::to("/login").with("error", message.into())
}

/// The user behind a provider's account, or what to tell someone who can't have one.
async fn find_or_create_user(profile: &social::User) -> laravel::Result<Result<User, &'static str>> {
    let provider = profile.provider.as_str();
    let linked = User::first_where(User::provider.eq(provider) & User::provider_id.eq(&profile.id)).await?;

    if let Some(user) = linked {
        return Ok(Ok(user));
    }

    let Some(email) = trusted_email(profile) else {
        return Ok(Err(
            "We couldn't confirm that account's email address. Use your work account or your password.",
        ));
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

        return Ok(Ok(user));
    }

    if !laravel::config().section::<SignIn>().signup && !Invitation::is_open_for(&email).await? {
        return Ok(Err(INVITATION_ONLY));
    }

    let user = create!(User {
        name: profile.name.as_deref().unwrap_or(&email),
        email: &email,
        email_verified_at: laravel::now(),
        provider,
        provider_id: &profile.id,
    })
    .await?;

    Ok(Ok(user))
}

/// The profile's email address, when the provider is an authority on who owns it.
///
/// Google is for Gmail and Workspace (`hd`) accounts only: a personal Google account made with a
/// work address stays "verified" after its owner leaves the company.
fn trusted_email(profile: &social::User) -> Option<String> {
    let email = profile.verified_email()?.to_lowercase();
    let trusted = profile.provider != GOOGLE || email.ends_with("@gmail.com") || profile.raw["hd"].is_string();

    trusted.then_some(email)
}
