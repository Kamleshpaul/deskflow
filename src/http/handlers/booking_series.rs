use laravel::auth::Authenticated;
use laravel::inertia;
use laravel::prelude::*;

use crate::http::middleware::CurrentCompany;
use crate::models::{BookingSeries, BookingSeriesPolicy, User};

/// Cancels a whole recurring series from today on. Owners and admins may call it; another
/// company's series is a 404 before anything else happens.
pub async fn destroy(
    current: CurrentCompany,
    Authenticated(user): Authenticated<User>,
    mut series: BookingSeries,
) -> laravel::Result<Redirect> {
    laravel::abort_unless(series.company_id == current.company.id, 404)?;
    user.authorize(BookingSeriesPolicy::cancel, &series).await?;

    let cancelled = series.cancel(current.today()).await?;

    inertia::flash(
        "success",
        format!(
            "Recurring booking cancelled. {} upcoming {} released.",
            cancelled,
            if cancelled == 1 { "day" } else { "days" },
        ),
    )?;

    Ok(Redirect::back())
}
