use laravel::auth::{Access, policy};
use laravel::db;
use laravel::model::{create, model, update};
use laravel::time::{Dates, Timestamp, ToSpan, civil::Date};

use crate::jobs::SendSeriesConfirmation;
use crate::models::{Booking, BookingError, BookingSlot, Membership, Seat, User, weekdays};

/// A weekly repeat: one seat and slot, booked on every selected weekday between two dates.
#[model]
pub struct BookingSeries {
    pub id: u64,
    pub company_id: u64,
    pub user_id: u64,
    pub seat_id: u64,
    #[default]
    pub slot: BookingSlot,
    pub weekdays: i64,
    pub starts_on: Date,
    pub ends_on: Date,
    pub cancelled_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

/// What a repeat request managed to book, so the handler can flash an honest summary.
#[derive(Debug)]
pub struct SeriesOutcome {
    pub series: Option<BookingSeries>,
    pub booked: usize,
    pub total: usize,
    pub skipped: Vec<(Date, &'static str)>,
}

impl SeriesOutcome {
    pub fn summary(&self) -> String {
        let mut summary = format!("Booked {} of {} days", self.booked, self.total);

        if !self.skipped.is_empty() {
            let details: Vec<String> = self
                .skipped
                .iter()
                .take(3)
                .map(|(date, reason)| format!("{} ({reason})", date.format("%a %-d %b")))
                .collect();

            summary.push_str("; skipped ");
            summary.push_str(&details.join(", "));
            if self.skipped.len() > 3 {
                summary.push_str(", …");
            }
        }

        summary.push('.');
        summary
    }
}

impl BookingSeries {
    /// Creates the series row and books every matching date. Dates that conflict or break a
    /// rule are skipped and reported, never fatal; each date books in its own transaction so
    /// the request stays safe under concurrency. A series that booked nothing is removed.
    pub async fn create_weekly(
        company_id: u64,
        user: &User,
        seat: &Seat,
        starts_on: Date,
        ends_on: Date,
        slot: BookingSlot,
        weekdays_mask: i64,
    ) -> laravel::Result<SeriesOutcome> {
        let series = create!(BookingSeries {
            company_id,
            user_id: user.id,
            seat_id: seat.id,
            slot,
            weekdays: weekdays_mask,
            starts_on,
            ends_on,
        })
        .await?;

        let mut booked = 0;
        let mut total = 0;
        let mut skipped = Vec::new();
        let mut date = starts_on;

        while date <= ends_on {
            if weekdays::allows(weekdays_mask, date.weekday()) {
                total += 1;

                match Booking::book_with_series(user, seat, date, slot, Some(series.id)).await {
                    Ok(_) => booked += 1,
                    Err(error) => match error.downcast_ref::<BookingError>() {
                        Some(booking_error) => skipped.push((date, skip_reason(booking_error))),
                        None => return Err(error),
                    },
                }
            }

            date = date.plus(1.days());
        }

        if booked == 0 {
            series.delete().await?;

            return Ok(SeriesOutcome {
                series: None,
                booked,
                total,
                skipped,
            });
        }

        SendSeriesConfirmation { series: series.clone() }.dispatch().await?;

        Ok(SeriesOutcome {
            series: Some(series),
            booked,
            total,
            skipped,
        })
    }

    /// Cancels every booking of the series that hasn't ended yet and marks the series cancelled.
    /// Past bookings stay as they were. Returns how many bookings were cancelled.
    pub async fn cancel(&mut self) -> laravel::Result<u64> {
        db::transaction(async |_| {
            if self.cancelled_at.is_none() {
                update!(self {
                    cancelled_at: laravel::now()
                })
                .await?;
            }

            let bookings = Booking::query()
                .filter(Booking::series_id.eq(self.id) & Booking::upcoming())
                .order_by(Booking::date)
                .get()
                .await?;

            let mut cancelled = 0;
            for mut booking in bookings {
                booking.cancel().await?;
                cancelled += 1;
            }

            Ok(cancelled)
        })
        .await
    }
}

fn skip_reason(error: &BookingError) -> &'static str {
    match error {
        BookingError::PastDate => "past date",
        BookingError::SlotOver => "already over",
        BookingError::WeekdayNotAllowed { .. } => "weekday not allowed",
        BookingError::TooFarAhead { .. } => "too far ahead",
        BookingError::SeatInactive => "seat inactive",
        BookingError::HalfDayDisabled => "half days are off",
        BookingError::SeatTaken { .. } => "seat taken",
        BookingError::AlreadyBooked { .. } => "already booked that day",
    }
}

pub struct BookingSeriesPolicy;

#[policy]
impl BookingSeriesPolicy {
    pub async fn cancel(user: &User, series: &BookingSeries) -> laravel::Result<Access> {
        if series.user_id == user.id || Membership::is_admin(user.id, series.company_id).await? {
            Ok(Access::allow())
        } else {
            Ok(Access::deny("You can only cancel your own recurring bookings."))
        }
    }
}
