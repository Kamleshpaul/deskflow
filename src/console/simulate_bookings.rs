use laravel::console::{Console, command};
use laravel::queue;
use laravel::time::{Dates, ToSpan, civil::Date, today};

use crate::jobs::SimulateBooking;
use crate::models::{Company, Membership, Seat, User};

/// Dispatch simulated bookings to exercise the queue and realtime updates.
#[command("simulate:bookings")]
pub async fn simulate_bookings(
    /// The company slug, such as `acme`.
    #[arg(long)]
    company: String,
    /// How many bookings to dispatch.
    #[arg(long, default_value_t = 100)]
    count: usize,
    /// How many days ahead to spread the bookings over.
    #[arg(long, default_value_t = 14)]
    days: i64,
    console: &mut Console,
) -> laravel::Result<()> {
    let company = Company::first_where(Company::slug.eq(&company))
        .await?
        .ok_or_else(|| laravel::abort_with(404, format!("no company with slug `{company}`")))?;

    let user_ids = Membership::query()
        .filter(Membership::company_id.eq(company.id))
        .pluck(Membership::user_id)
        .await?;
    let users = User::query().filter(User::id.is_in(&user_ids)).get().await?;
    let seats = Seat::active_for_company(company.id).await?;

    if users.is_empty() || seats.is_empty() {
        console.warn(format!(
            "`{}` has no members or active seats to simulate bookings for.",
            company.name,
        ));

        return Ok(());
    }

    let dates = dates_ahead(days);
    let offset = laravel::now().timestamp().as_nanosecond() as usize;
    let jobs = (0..count).map(|index| SimulateBooking {
        company_id: company.id,
        user_id: users[(index + offset) % users.len()].id,
        seat_id: seats[(index * 7 + offset) % seats.len()].id,
        date: dates[(index * 3 + offset) % dates.len()],
    });

    let dispatched = queue::bulk(jobs).on_queue("bookings").await?.len();

    console.success(format!(
        "Dispatched {dispatched} simulated bookings for {}.",
        company.name
    ));

    Ok(())
}

/// The next `days` dates, keeping only weekdays since bookings default to Monday–Friday.
fn dates_ahead(days: i64) -> Vec<Date> {
    let dates: Vec<Date> = (0..days.max(1))
        .map(|offset| today().plus(offset.days()))
        .filter(|date| date.is_weekday())
        .collect();

    if dates.is_empty() { vec![today()] } else { dates }
}
