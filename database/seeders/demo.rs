use laravel::model::{Faker, create, row};
use laravel::time::{Dates, ToSpan, today};

use crate::models::{
    Booking, BookingStatus, Building, Company, CompanySettings, Floor, Location, Membership, Role, Seat, User, weekdays,
};

/// Adds the data the realtime demo needs on top of the base Acme company: extra members, a
/// second office, enough seats for a busy floor plan, and two weeks of bookings on either side
/// of today. Rows go in through factories and bulk inserts, never `Booking::book`, so seeding
/// dispatches no events or broadcasts.
pub async fn seed_extras(acme: &Company, admin: &User, member: &User, berlin_floors: &[Floor]) -> laravel::Result<()> {
    Faker::seed(20261208);

    let extra_users = User::factory().count(40).create().await?;

    Membership::insert(extra_users.iter().enumerate().map(|(index, user)| {
        row!(Membership {
            company_id: acme.id,
            user_id: user.id,
            role: if index < 2 { Role::Admin } else { Role::User },
        })
    }))
    .await?;

    let london = create!(Location {
        company: acme,
        name: "London",
        address: Some("1 Canada Square, London".to_string()),
        timezone: "Europe/London",
    })
    .await?;

    let canary_wharf = create!(Building {
        location: &london,
        name: "Canary Wharf",
        address: Some("1 Canada Square, London".to_string()),
    })
    .await?;

    let london_ground = create!(Floor {
        building: &canary_wharf,
        name: "Ground floor",
        level: 0,
        plan_width: 100.0,
        plan_height: 100.0,
    })
    .await?;

    let london_upper = create!(Floor {
        building: &canary_wharf,
        name: "First floor",
        level: 1,
        plan_width: 100.0,
        plan_height: 100.0,
    })
    .await?;

    for (floor, prefix) in [(&london_ground, "L0"), (&london_upper, "L1")] {
        Seat::factory()
            .count(45)
            .for_(Seat::floor, floor)
            .sequence(move |seat, _, index| seat.label(format!("{prefix}-{:02}", index + 1)))
            .insert()
            .await?;
    }

    // A few inactive seats so availability filters have something to exclude.
    Seat::factory()
        .inactive()
        .count(3)
        .for_(Seat::floor, &berlin_floors[0])
        .insert()
        .await?;

    let users: Vec<User> = std::iter::once(admin.clone())
        .chain(std::iter::once(member.clone()))
        .chain(extra_users)
        .collect();
    let seats = Seat::active_for_company(acme.id).await?;

    seed_bookings(acme, &users, &seats, 14, 22, 4).await?;
    seed_globex().await?;

    Ok(())
}

/// A second tenant, so isolation between companies can be exercised by hand.
async fn seed_globex() -> laravel::Result<()> {
    let admin = create!(User::factory() {
        name: "Globex Admin",
        email: "admin@globex.test",
    })
    .await?;
    let members = User::factory().count(2).create().await?;

    let company = create!(Company {
        name: "Globex",
        slug: "globex",
        invite_code: "GLOBEX-DEMO",
        timezone: "America/New_York",
    })
    .await?;

    create!(CompanySettings {
        company: &company,
        max_days_ahead: 30,
        allowed_weekdays: weekdays::WEEKDAYS,
        allow_past: false,
    })
    .await?;

    Membership::insert(
        std::iter::once(&admin)
            .chain(members.iter())
            .enumerate()
            .map(|(index, user)| {
                row!(Membership {
                    company_id: company.id,
                    user_id: user.id,
                    role: if index == 0 { Role::Admin } else { Role::User },
                })
            }),
    )
    .await?;

    let location = create!(Location {
        company: &company,
        name: "New York",
        address: Some("200 Park Avenue, New York".to_string()),
        timezone: "America/New_York",
    })
    .await?;

    let building = create!(Building {
        location: &location,
        name: "Globex HQ",
        address: Some("200 Park Avenue, New York".to_string()),
    })
    .await?;

    let floor = create!(Floor {
        building: &building,
        name: "Ground floor",
        level: 0,
        plan_width: 100.0,
        plan_height: 100.0,
    })
    .await?;

    Seat::factory()
        .count(20)
        .for_(Seat::floor, &floor)
        .sequence(|seat, _, index| seat.label(format!("GX-{:02}", index + 1)))
        .insert()
        .await?;

    let users: Vec<User> = std::iter::once(admin).chain(members).collect();
    let seats = Seat::active_for_company(company.id).await?;

    seed_bookings(&company, &users, &seats, 10, 2, 1).await?;

    Ok(())
}

/// Weekday-heavy bookings spread around today. Rotating unique users and seats per day keeps
/// the one-booking-per-seat-per-day and one-booking-per-user-per-day indexes satisfied.
async fn seed_bookings(
    company: &Company,
    users: &[User],
    seats: &[Seat],
    days: i64,
    weekday_base: usize,
    weekend_base: usize,
) -> laravel::Result<()> {
    let today = today();
    let mut rows = Vec::new();

    for offset in -days..=days {
        let date = today.plus(offset.days());
        let capacity = if date.is_weekday() {
            weekday_base + offset.rem_euclid(9) as usize
        } else {
            weekend_base + offset.rem_euclid(4) as usize
        };
        let count = capacity.min(users.len()).min(seats.len());
        let seat_offset = offset.rem_euclid(seats.len() as i64) as usize;
        let user_offset = offset.rem_euclid(users.len() as i64) as usize;

        for index in 0..count {
            rows.push(row!(Booking {
                seat_id: seats[(seat_offset + index) % seats.len()].id,
                user_id: users[(user_offset + index) % users.len()].id,
                company_id: company.id,
                date,
                status: BookingStatus::Booked,
            }));
        }
    }

    Booking::insert(rows).await?;

    Ok(())
}
