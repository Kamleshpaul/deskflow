use laravel::mail::Message;
use laravel::queue::{Queueable, job};
use laravel::time::civil::Date;

use crate::mail;
use crate::models::{Booking, BookingError, BookingSeries, BookingStatus, Room, Seat, User};

/// Emails the person who booked a seat a confirmation, through their company's mail server if it has one.
#[derive(Queueable)]
pub struct SendBookingConfirmation {
    pub booking: Booking,
}

#[job(queue = "bookings", tries = 3, backoff = [10.seconds(), 1.minutes()])]
impl SendBookingConfirmation {
    async fn handle(self) -> laravel::Result<()> {
        // Cancelled again before the email went out.
        if self.booking.status == BookingStatus::Cancelled {
            return Ok(());
        }

        let user = User::find_or_fail(self.booking.user_id).await?;
        let seat = Seat::find_or_fail(self.booking.seat_id).await?;
        let room = Room::find_or_fail(seat.room_id).await?;

        tracing::info!(
            booking_id = self.booking.id,
            email = %user.email,
            "sending booking confirmation",
        );

        mail::send_for_company(
            self.booking.company_id,
            &user,
            Message::new()
                .subject(format!(
                    "Your desk is booked for {} ({})",
                    self.booking.date,
                    self.booking.slot.label()
                ))
                .text(format!(
                    "Hi {},\n\nYour seat {} in {} is booked for {} ({}).\n\nSee you there!",
                    user.name,
                    seat.label,
                    room.name,
                    self.booking.date,
                    self.booking.slot.label(),
                )),
        )
        .await
    }
}

/// Emails one confirmation for a whole weekly repeat, listing the days that were booked.
#[derive(Queueable)]
pub struct SendSeriesConfirmation {
    pub series: BookingSeries,
}

#[job(queue = "bookings", tries = 3, backoff = [10.seconds(), 1.minutes()])]
impl SendSeriesConfirmation {
    async fn handle(self) -> laravel::Result<()> {
        let dates = Booking::query()
            .filter(Booking::series_id.eq(self.series.id) & Booking::status.eq(BookingStatus::Booked))
            .order_by(Booking::date)
            .pluck(Booking::date)
            .await?;
        // Cancelled again before the email went out.
        if dates.is_empty() {
            return Ok(());
        }

        let user = User::find_or_fail(self.series.user_id).await?;
        let seat = Seat::find_or_fail(self.series.seat_id).await?;
        let room = Room::find_or_fail(seat.room_id).await?;
        let slot = self.series.slot.label();
        let days = if dates.len() == 1 {
            "1 day".to_owned()
        } else {
            format!("{} days", dates.len())
        };
        let list: String = dates
            .iter()
            .map(|date| format!("- {}\n", date.strftime("%a %-d %b %Y")))
            .collect();

        mail::send_for_company(
            self.series.company_id,
            &user,
            Message::new()
                .subject(format!("Your desk is booked for {days} ({slot})"))
                .text(format!(
                    "Hi {},\n\nYour seat {} in {} is booked for {days} ({slot}):\n\n{list}\nSee you there!",
                    user.name, seat.label, room.name,
                )),
        )
        .await
    }
}

/// One simulated booking, dispatched in bulk by `simulate:bookings`.
#[derive(Queueable)]
pub struct SimulateBooking {
    pub company_id: u64,
    pub user_id: u64,
    pub seat_id: u64,
    pub date: Date,
}

#[job(queue = "bookings", tries = 1)]
impl SimulateBooking {
    async fn handle(self) -> laravel::Result<()> {
        let user = User::find_or_fail(self.user_id).await?;
        let seat = Seat::find_or_fail(self.seat_id).await?;

        match Booking::book(&user, &seat, self.date).await {
            Ok(booking) => {
                tracing::debug!(booking_id = booking.id, "simulated booking created");
                Ok(())
            }
            Err(error) if is_booking_conflict(&error) => {
                tracing::debug!(%error, "simulated booking skipped a conflict");
                Ok(())
            }
            Err(error) => Err(error),
        }
    }
}

fn is_booking_conflict(error: &laravel::Error) -> bool {
    matches!(
        error.downcast_ref::<BookingError>(),
        Some(BookingError::SeatTaken { .. } | BookingError::AlreadyBooked { .. })
    )
}
