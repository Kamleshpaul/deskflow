use laravel::auth::{Auth, Authenticated};
use laravel::hash::Password;
use laravel::inertia::{self, props};
use laravel::model::create;
use laravel::prelude::*;
use laravel::validation::invalid;
use serde_json::json;

use crate::http::handlers::social;
use crate::models::{Invitation, Membership, User};

/// Where `Redirect::intended` goes after a login.
const INTENDED: &str = "url.intended";

#[laravel::input]
#[validate(anyone)]
pub struct RegisterInvited {
    #[validate(required, max_length(255))]
    pub name: String,
    #[validate(required, password, confirmed)]
    pub password: Password,
}

/// The invitation's address: `APP_URL`, or the one the admin is using when that was never set.
pub fn link(invitation: &Invitation, request: &Request) -> String {
    let path = format!("/invitations/{}", invitation.token);
    let app_url = laravel::config().app.url.to_string();
    let is_local = ["://localhost", "://127.0.0.1"]
        .iter()
        .any(|host| app_url.contains(host));

    if is_local {
        let url = request.url();
        let origin = url.strip_suffix(request.path()).unwrap_or(&url);
        format!("{}{path}", origin.trim_end_matches('/'))
    } else {
        format!("{}{path}", app_url.trim_end_matches('/'))
    }
}

pub async fn show(
    Params(token): Params<String>,
    auth: Auth<User>,
    session: Session,
    request: Request,
) -> laravel::Result<Response> {
    let user = auth.user().await?;
    let membership = match &user {
        Some(user) => Membership::of_user(user.id).await?,
        None => None,
    };

    let Some(invitation) = Invitation::open(&token).await? else {
        // Most likely the link they already accepted.
        if membership.is_some() {
            return Ok(Redirect::to("/dashboard").into_response());
        }

        return Ok(inertia::render("Invitation", props! { invitation => None::<()> }).into_response());
    };

    if user.is_none() {
        // Signing in, by password or provider, comes back here to accept.
        session.put(INTENDED, request.url());
    }

    let has_account = User::first_where(User::email.eq(&invitation.email)).await?.is_some();

    Ok(inertia::render(
        "Invitation",
        props! {
            invitation => json!({
                "token": token,
                "email": invitation.email,
                "role": invitation.role,
                "companyName": invitation.company.name,
                "hasAccount": has_account,
                "isForYou": user.as_ref().is_some_and(|user| invitation.is_for(&user.email)),
            }),
            memberOf => membership.map(|membership| membership.company.name.clone()),
            socialProviders => social::enabled_providers(),
        },
    )
    .into_response())
}

/// Accepts an invitation as the signed-in user.
pub async fn update(
    Params(token): Params<String>,
    Authenticated(user): Authenticated<User>,
    session: Session,
) -> laravel::Result<Redirect> {
    let Some(invitation) = Invitation::open(&token).await? else {
        return Ok(Redirect::back());
    };

    if !invitation.is_for(&user.email) {
        return Ok(Redirect::back().with("error", format!("This invitation is for {}.", invitation.email)));
    }
    if Membership::of_user(user.id).await?.is_some() {
        return Ok(Redirect::back().with("error", "You already belong to a company."));
    }
    if !invitation.company.allows_email(&user.email) {
        return Ok(Redirect::back().with("error", invitation.company.domain_refusal()));
    }

    laravel::db::transaction(async |_| join(&invitation, &user).await).await?;

    welcome(&invitation, &session)
}

/// Creates the invited person's account and accepts the invitation with it.
pub async fn store(
    Params(token): Params<String>,
    auth: Auth<User>,
    session: Session,
    Valid(form): Valid<RegisterInvited>,
) -> laravel::Result<Redirect> {
    let Some(invitation) = Invitation::open(&token).await? else {
        return Ok(Redirect::back());
    };

    if User::first_where(User::email.eq(&invitation.email)).await?.is_some() {
        invalid!(name => "You already have an account. Log in to accept the invitation.");
    }
    if !invitation.company.allows_email(&invitation.email) {
        invalid!(name => invitation.company.domain_refusal());
    }

    // The address stays unverified: whoever invited them can copy the link too.
    let user = laravel::db::transaction(async |_| -> laravel::Result<User> {
        let user = create!(User {
            name: &form.name,
            email: &invitation.email,
            password: &form.password,
        })
        .await?;
        join(&invitation, &user).await?;

        Ok(user)
    })
    .await?;

    auth.login(&user).await?;

    welcome(&invitation, &session)
}

async fn join(invitation: &Invitation, user: &User) -> laravel::Result<()> {
    create!(Membership {
        company_id: invitation.company_id,
        user,
        role: invitation.role,
    })
    .await?;

    Invitation::query()
        .filter(Invitation::id.eq(invitation.id))
        .delete()
        .await?;

    Ok(())
}

fn welcome(invitation: &Invitation, session: &Session) -> laravel::Result<Redirect> {
    session.forget(INTENDED);
    inertia::flash("success", format!("You joined {}.", invitation.company.name))?;

    Ok(Redirect::to("/dashboard"))
}
