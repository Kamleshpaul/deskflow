use laravel::auth::Authenticated;
use laravel::db;
use laravel::inertia;
use laravel::prelude::*;
use laravel::time::{ToSpan, civil::Date};
use laravel::validation::invalid;

use crate::http::handlers::company_scope;
use crate::http::middleware::CurrentCompany;
use crate::models::{
    Booking, BookingError, BookingPolicy, BookingRules, BookingSeries, BookingSlot, BookingStatus, CompanySettings,
    Seat, User, today_in, weekdays,
};

const MAX_REPEAT_DAYS: i64 = 366;

/// "Fri 18 Dec", the way the rest of the app writes a day.
fn human_date(date: Date) -> String {
    date.strftime("%a %-d %b").to_string()
}

#[laravel::input]
#[validate(authenticated)]
pub struct NewBooking {
    #[validate(required)]
    pub seat_id: u64,
    #[validate(required)]
    pub date: Date,
    #[serde(default)]
    pub slot: Option<BookingSlot>,
    #[serde(default)]
    pub repeat_weekly: bool,
    #[serde(default)]
    pub weekdays_mask: i64,
    #[serde(default)]
    pub ends_on: Option<Date>,
    /// Your booking on the same day to give up for this seat: moving instead of cancel-then-book.
    #[serde(default)]
    pub replaces: Option<u64>,
}

pub async fn store(
    current: CurrentCompany,
    Authenticated(user): Authenticated<User>,
    Valid(form): Valid<NewBooking>,
) -> laravel::Result<Redirect> {
    let seat = Seat::find_or_fail(form.seat_id).await?;
    company_scope::ensure_seat(&current, &seat).await?;

    let slot = form.slot.unwrap_or(BookingSlot::FullDay);
    let rules = CompanySettings::rules_for(current.company.id).await?;
    // The seat's building decides what "today" is.
    let today = today_in(&seat.timezone().await?);

    if form.repeat_weekly {
        return store_series(&current, &user, &seat, slot, &rules, today, form).await;
    }

    if let Some(old_id) = form.replaces {
        return move_booking(&current, &user, &seat, &rules, form.date, slot, old_id).await;
    }

    match Booking::book_slot(&user, &seat, form.date, slot).await {
        Ok(booking) => {
            inertia::flash(
                "success",
                format!(
                    "Seat {} booked for {} ({}).",
                    seat.label,
                    human_date(booking.date),
                    booking.slot.label()
                ),
            )?;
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

/// Moves your booking on a day to another seat in one transaction: the old booking is released
/// so the "one booking a day" rule lets the new one in, and if the new seat can't be booked the
/// whole move rolls back, so you keep your old seat and nobody can take it in between.
async fn move_booking(
    current: &CurrentCompany,
    user: &User,
    seat: &Seat,
    rules: &BookingRules,
    date: Date,
    slot: BookingSlot,
    old_id: u64,
) -> laravel::Result<Redirect> {
    let mut old = Booking::find_or_fail(old_id).await?;
    company_scope::ensure_booking(current, &old)?;

    let is_over = old.ends_at <= laravel::now().timestamp() && !rules.allow_past;

    if old.user_id != user.id || old.status != BookingStatus::Booked || old.date != date || is_over {
        inertia::flash("error", "That booking can't be moved.")?;
        return Ok(Redirect::back());
    }

    if old.seat_id == seat.id && old.slot == slot {
        return Ok(Redirect::back());
    }

    let old_seat = Seat::find_or_fail(old.seat_id).await?;

    let moved = db::transaction(async |_| {
        old.cancel().await?;
        Booking::book_slot(user, seat, date, slot).await
    })
    .await;

    match moved {
        Ok(_) => {
            inertia::flash(
                "success",
                format!(
                    "Moved to seat {} for {} ({}).",
                    seat.label,
                    human_date(date),
                    slot.label()
                ),
            )?;
        }
        Err(error) => match error.downcast_ref::<BookingError>() {
            Some(_) => {
                inertia::flash("error", format!("{error} You still have seat {}.", old_seat.label))?;
            }
            None => return Err(error),
        },
    }

    Ok(Redirect::back())
}

/// Books a weekly repeat. The series row records the intent; each date books on its own so a
/// taken seat or a closed day is skipped and reported instead of failing the whole request.
async fn store_series(
    current: &CurrentCompany,
    user: &User,
    seat: &Seat,
    slot: BookingSlot,
    rules: &BookingRules,
    today: Date,
    form: NewBooking,
) -> laravel::Result<Redirect> {
    if let Err(error) = Booking::validate_date(form.date, today, rules) {
        inertia::flash("error", error.to_string())?;
        return Ok(Redirect::back());
    }

    if let Err(error) = Booking::validate_slot(slot, rules) {
        inertia::flash("error", error.to_string())?;
        return Ok(Redirect::back());
    }

    if form.weekdays_mask == 0 {
        invalid!(weekdays_mask => "Pick at least one weekday.");
    }

    if form.weekdays_mask & !weekdays::ALL != 0 {
        invalid!(weekdays_mask => "Pick valid weekdays.");
    }

    if form.weekdays_mask & rules.allowed_weekdays != form.weekdays_mask {
        invalid!(weekdays_mask => "One of the chosen weekdays is not open for bookings.");
    }

    let mask = form.weekdays_mask;

    let Some(ends_on) = form.ends_on else {
        invalid!(ends_on => "Pick an end date for the repeat.");
    };

    if ends_on < form.date {
        invalid!(ends_on => "The repeat must end on or after the first day.");
    }

    // Where past days can be booked, nothing else stops a repeat from starting centuries ago.
    if i64::from((ends_on - form.date).get_days()) > MAX_REPEAT_DAYS {
        invalid!(ends_on => "A repeat can cover at most a year.");
    }

    if ends_on > today.plus(rules.max_days_ahead.days()) {
        invalid!(ends_on => "The repeat can't run beyond the booking window.");
    }

    let outcome = BookingSeries::create_weekly(current.company.id, user, seat, form.date, ends_on, slot, mask).await?;

    inertia::flash(if outcome.booked == 0 { "error" } else { "success" }, outcome.summary())?;

    Ok(Redirect::back())
}

pub async fn destroy(
    current: CurrentCompany,
    Authenticated(user): Authenticated<User>,
    booking: Booking,
) -> laravel::Result<Redirect> {
    company_scope::ensure_booking(&current, &booking)?;
    user.authorize(BookingPolicy::cancel, &booking).await?;

    // Someone may have been at that desk, so reports keep it. Companies that allow booking past
    // days can also take a mistaken one back.
    if booking.ends_at <= laravel::now().timestamp()
        && !CompanySettings::rules_for(current.company.id).await?.allow_past
    {
        inertia::flash("error", "This booking is already over, so it can't be cancelled.")?;
        return Ok(Redirect::back());
    }

    let mut booking = booking;
    booking.cancel().await?;

    inertia::flash("success", "Booking cancelled.")?;

    Ok(Redirect::back())
}
