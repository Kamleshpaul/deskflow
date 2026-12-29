use laravel::http::{Next, middleware};
use laravel::prelude::*;

use crate::config::services::SignIn;

/// Refuses requests that sign in with, create or change a password while `PASSWORD_LOGIN` is off.
#[middleware]
pub async fn ensure_password_login(request: Request, next: Next) -> laravel::Result<Response> {
    if !laravel::config().section::<SignIn>().password_login {
        return Ok(Redirect::back()
            .with(
                "error",
                "Passwords are turned off here. Use one of the sign-in buttons.",
            )
            .into_response());
    }

    Ok(next.run(request).await)
}
