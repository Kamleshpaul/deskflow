use laravel::auth::{Auth, Authenticated};
use laravel::hash::Password;
use laravel::inertia;
use laravel::prelude::*;
use laravel::validation::invalid;

use crate::models::User;

#[laravel::input]
#[validate(authenticated)]
pub struct UpdatePassword {
    /// Left out by people who signed up through a provider and have no password yet.
    pub current_password: Option<Password>,
    #[validate(required, password, confirmed)]
    pub password: Password,
}

pub async fn update(
    auth: Auth<User>,
    Authenticated(user): Authenticated<User>,
    Valid(form): Valid<UpdatePassword>,
) -> laravel::Result<Redirect> {
    if user.password.is_some() {
        let confirmed = match &form.current_password {
            Some(password) => auth.check_password(password).await?,
            None => false,
        };

        if !confirmed {
            invalid!(current_password => "The current password is incorrect.");
        }
    }

    auth.update_password(&form.password).await?;

    inertia::flash("success", "Password saved. Your other devices were signed out.")?;

    Ok(Redirect::back())
}
