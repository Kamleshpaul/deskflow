use std::collections::HashSet;

use laravel::console::{Console, command};
use laravel::queue;
use laravel::time::{Dates, ToSpan, civil::Date};

use crate::jobs::SimulateBooking;
use crate::models::{Booking, BookingRules, BookingStatus, Company, CompanySettings, Membership, Seat, User};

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

    let rules = CompanySettings::rules_for(company.id).await?;
    let dates = dates_ahead(company.today(), days, &rules);

    if dates.is_empty() {
        console.warn(format!(
            "`{}` has no bookable days in the next {} days.",
            company.name,
            days.clamp(1, 365),
        ));

        return Ok(());
    }

    let existing = Booking::query()
        .filter(
            Booking::company_id.eq(company.id)
                & Booking::status.eq(BookingStatus::Booked)
                & Booking::date.is_in(&dates),
        )
        .get()
        .await?;

    let mut taken_seats: HashSet<(u64, Date)> =
        existing.iter().map(|booking| (booking.seat_id, booking.date)).collect();
    let mut taken_users: HashSet<(u64, Date)> =
        existing.iter().map(|booking| (booking.user_id, booking.date)).collect();

    let mut jobs = Vec::with_capacity(count);
    let mut attempts = 0;
    let attempt_limit = count.saturating_mul(50).max(100);

    while jobs.len() < count && attempts < attempt_limit {
        attempts += 1;

        let date = dates[fastrand::usize(..dates.len())];
        let seat = &seats[fastrand::usize(..seats.len())];
        let user = &users[fastrand::usize(..users.len())];

        if taken_seats.contains(&(seat.id, date)) || taken_users.contains(&(user.id, date)) {
            continue;
        }

        taken_seats.insert((seat.id, date));
        taken_users.insert((user.id, date));
        jobs.push(SimulateBooking {
            company_id: company.id,
            user_id: user.id,
            seat_id: seat.id,
            date,
        });
    }

    // Random picks can miss the last few combinations on a nearly full floor, so fill the
    // remainder from the first free slots to keep the requested count.
    if jobs.len() < count {
        'fill: for date in &dates {
            for seat in &seats {
                for user in &users {
                    if taken_seats.contains(&(seat.id, *date)) || taken_users.contains(&(user.id, *date)) {
                        continue;
                    }

                    taken_seats.insert((seat.id, *date));
                    taken_users.insert((user.id, *date));
                    jobs.push(SimulateBooking {
                        company_id: company.id,
                        user_id: user.id,
                        seat_id: seat.id,
                        date: *date,
                    });

                    if jobs.len() == count {
                        break 'fill;
                    }
                }
            }
        }
    }

    if jobs.len() < count {
        console.warn(format!(
            "Only {} free seat/day combinations were available.",
            jobs.len(),
        ));
    }

    let dispatched = queue::bulk(jobs).on_queue("bookings").await?.len();

    console.success(format!(
        "Dispatched {dispatched} simulated bookings for {}.",
        company.name
    ));

    Ok(())
}

/// The next `days` dates the company's booking rules allow.
fn dates_ahead(today: Date, days: i64, rules: &BookingRules) -> Vec<Date> {
    (0..days.clamp(1, 365))
        .map(|offset| today.plus(offset.days()))
        .filter(|date| Booking::validate_date(*date, today, rules).is_ok())
        .collect()
}
