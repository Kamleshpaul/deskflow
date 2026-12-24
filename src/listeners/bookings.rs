use laravel::event::{Event, listener};

use crate::events::{BookingCancelled, BookingCreated};
use crate::jobs::{RecalculateDailyStats, SendBookingConfirmation};
use crate::models::Booking;

#[listener]
pub async fn recalculate_stats_after_booking(event: Event<BookingCreated>) -> laravel::Result<()> {
    RecalculateDailyStats {
        company_id: event.company_id,
        date: event.date,
    }
    .dispatch()
    .await?;

    Ok(())
}

#[listener]
pub async fn recalculate_stats_after_cancellation(event: Event<BookingCancelled>) -> laravel::Result<()> {
    RecalculateDailyStats {
        company_id: event.company_id,
        date: event.date,
    }
    .dispatch()
    .await?;

    Ok(())
}

#[listener]
pub async fn email_booking_confirmation(event: Event<BookingCreated>) -> laravel::Result<()> {
    let booking = Booking::find_or_fail(event.booking_id).await?;

    // A weekly repeat sends one email for all its days.
    if booking.series_id.is_some() {
        return Ok(());
    }

    SendBookingConfirmation { booking }.dispatch().await?;

    Ok(())
}
