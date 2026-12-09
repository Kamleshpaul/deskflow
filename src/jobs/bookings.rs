use laravel::mail::{self, Message};
use laravel::queue::{Queueable, job};
use laravel::time::civil::Date;

use crate::models::{Booking, BookingError, Floor, Seat, User};

/// Emails the person who booked a seat a confirmation. The log mailer keeps local development
/// quiet while still exercising the real mailable pipeline.
#[derive(Queueable)]
pub struct SendBookingConfirmation {
    pub booking: Booking,
}

#[job(queue = "bookings", tries = 3, backoff = [10.seconds(), 1.minutes()])]
impl SendBookingConfirmation {
    async fn handle(self) -> laravel::Result<()> {
        let user = User::find_or_fail(self.booking.user_id).await?;
        let seat = Seat::find_or_fail(self.booking.seat_id).await?;
        let floor = Floor::find_or_fail(seat.floor_id).await?;

        tracing::info!(
            booking_id = self.booking.id,
            email = %user.email,
            "sending booking confirmation",
        );

        mail::to(&user)
            .send(
                Message::new()
                    .subject(format!(
                        "Your desk is booked for {} ({})",
                        self.booking.date,
                        self.booking.slot.label()
                    ))
                    .text(format!(
                        "Hi {},\n\nYour seat {} on {} is booked for {} ({}).\n\nSee you there!",
                        user.name,
                        seat.label,
                        floor.name,
                        self.booking.date,
                        self.booking.slot.label(),
                    )),
            )
            .await?;

        Ok(())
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
