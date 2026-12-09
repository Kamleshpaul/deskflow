use laravel::queue::{Queueable, job};
use laravel::time::civil::Date;

use crate::events::DashboardStatsUpdated;
use crate::models::{Booking, BookingStatus, Seat};

/// Recomputes one company's occupancy for a day and broadcasts it to the company channel.
///
/// Debounced so a burst of bookings (a simulation run, a busy morning) coalesces into one
/// recompute per company and day instead of one per booking.
#[derive(Queueable)]
pub struct RecalculateDailyStats {
    pub company_id: u64,
    pub date: Date,
}

#[job(
    queue = "bookings",
    tries = 3,
    backoff = [5.seconds(), 30.seconds()],
    debounce_for = 2.seconds(),
    max_wait = 30.seconds(),
)]
impl RecalculateDailyStats {
    fn debounce_id(&self) -> String {
        format!("{}:{}", self.company_id, self.date)
    }

    async fn handle(self) -> laravel::Result<()> {
        let bookings = Booking::query()
            .filter(
                Booking::company_id.eq(self.company_id)
                    & Booking::date.eq(self.date)
                    & Booking::status.eq(BookingStatus::Booked),
            )
            .get()
            .await?;

        // Occupancy is measured in seat-days: a morning or afternoon booking only
        // occupies half of a seat for the day, so two halves fill one seat.
        let booked: f64 = bookings.iter().map(|booking| booking.slot.weight()).sum();

        let total_active_seats = Seat::active_for_company(self.company_id).await?.len() as u64;

        let occupancy = if total_active_seats == 0 {
            0.0
        } else {
            (booked / total_active_seats as f64 * 1000.0).round() / 10.0
        };

        DashboardStatsUpdated {
            company_id: self.company_id,
            date: self.date,
            booked,
            total_active_seats,
            occupancy,
        }
        .dispatch()
        .await?;

        Ok(())
    }
}
