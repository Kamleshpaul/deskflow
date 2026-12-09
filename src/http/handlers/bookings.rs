use laravel::auth::Authenticated;
use laravel::inertia;
use laravel::prelude::*;
use laravel::time::civil::Date;

use crate::http::handlers::company_scope;
use crate::http::middleware::CurrentCompany;
use crate::models::{Booking, BookingError, BookingPolicy, Seat, User};

#[laravel::input]
#[validate(authenticated)]
pub struct NewBooking {
    #[validate(required, exists(Seat::id))]
    pub seat_id: u64,
    #[validate(required)]
    pub date: Date,
}

pub async fn store(
    current: CurrentCompany,
    Authenticated(user): Authenticated<User>,
    Valid(form): Valid<NewBooking>,
) -> laravel::Result<Redirect> {
    let seat = Seat::find_or_fail(form.seat_id).await?;
    company_scope::ensure_seat(&current, &seat).await?;

    match Booking::book(&user, &seat, form.date).await {
        Ok(booking) => {
            inertia::flash("success", format!("Seat {} booked for {}.", seat.label, booking.date))?;
        }
        Err(error) => match error.downcast_ref::<BookingError>() {
            Some(_) => {
                inertia::flash("error", error.to_string())?;
            }
            None => return Err(error),
        },
    }

    Ok(Redirect::back())
}

pub async fn destroy(
    current: CurrentCompany,
    Authenticated(user): Authenticated<User>,
    booking: Booking,
) -> laravel::Result<Redirect> {
    company_scope::ensure_booking(&current, &booking)?;
    user.authorize(BookingPolicy::cancel, &booking).await?;

    let mut booking = booking;
    booking.cancel().await?;

    inertia::flash("success", "Booking cancelled.")?;

    Ok(Redirect::back())
}
