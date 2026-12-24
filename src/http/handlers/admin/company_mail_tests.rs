use laravel::auth::Authenticated;
use laravel::inertia;
use laravel::mail::Message;
use laravel::prelude::*;

use crate::http::middleware::CurrentCompany;
use crate::mail::{self, SmtpFailure};
use crate::models::{CompanyMailSettings, User};

/// Emails the signed-in admin through the saved mail server, and waits so they see what went wrong.
pub async fn store(current: CurrentCompany, Authenticated(user): Authenticated<User>) -> laravel::Result<Redirect> {
    let company = &current.company;

    if CompanyMailSettings::for_company(company.id).await?.is_none() {
        inertia::flash("error", "Save a mail server first.")?;
        return Ok(Redirect::back());
    }

    let message = Message::new().subject("DeskFlow test email").text(format!(
        "It works! DeskFlow sends email for {} through this mail server.",
        company.name
    ));

    match mail::send_for_company(company.id, &user, message).await {
        Ok(()) => inertia::flash("success", format!("Test email sent to {}.", user.email))?,
        Err(error) => match error.downcast_ref::<SmtpFailure>() {
            Some(reason) => inertia::flash("error", reason.to_string())?,
            None => return Err(error),
        },
    }

    Ok(Redirect::back())
}
