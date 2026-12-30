use laravel::http::{Next, middleware};
use laravel::prelude::*;

use crate::config::services::SignIn;

pub const INVITATION_ONLY: &str = "New accounts are by invitation only here. Ask your admin to invite you.";

/// Sends people to the login page instead of the register page while `SIGNUP` is off.
#[middleware]
pub async fn ensure_signup(request: Request, next: Next) -> laravel::Result<Response> {
    if !laravel::config().section::<SignIn>().signup {
        return Ok(Redirect::to("/login").with("error", INVITATION_ONLY).into_response());
    }

    Ok(next.run(request).await)
}
