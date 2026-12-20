use laravel::auth::Authenticated;
use laravel::inertia::{self, Page, props};
use laravel::model::update;
use laravel::prelude::*;
use serde_json::json;

use crate::models::User;

#[laravel::input(fills = User)]
#[validate(authenticated)]
pub struct UpdateProfile {
    #[validate(required, max_length(255))]
    pub name: String,
}

pub async fn edit(Authenticated(user): Authenticated<User>) -> Page {
    inertia::render(
        "Profile",
        props! {
            profile => json!({
                "name": user.name,
                "email": user.email,
                "hasPassword": user.password.is_some(),
            }),
        },
    )
}

pub async fn update(
    Authenticated(mut user): Authenticated<User>,
    Valid(form): Valid<UpdateProfile>,
) -> laravel::Result<Redirect> {
    update!(user { ..form }).await?;

    inertia::flash("success", "Profile updated.")?;

    Ok(Redirect::back())
}
