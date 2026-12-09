use laravel::auth::Authenticated;
use laravel::inertia::{self, props};
use laravel::prelude::*;

use crate::models::{Membership, User};

pub async fn show(Authenticated(user): Authenticated<User>) -> laravel::Result<Response> {
    if Membership::of_user(user.id).await?.is_some() {
        return Ok(Redirect::to("/dashboard").into_response());
    }

    Ok(inertia::render("Onboarding", props! {}).into_response())
}
