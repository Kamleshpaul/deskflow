use laravel::model::{Faker, create, row};
use laravel::time::{Dates, ToSpan};

use super::floor_layouts::{self, Layout};
use crate::models::{
    Booking, BookingSlot, BookingStatus, Building, Company, CompanySettings, FavoriteSeat, Floor, Location, Membership,
    Role, Seat, User, weekdays,
};

/// Adds the data the realtime demo needs on top of the base Acme company: extra members, a
/// second office, enough seats for a busy floor plan, and two weeks of bookings on either side
/// of today. Rows go in through factories and bulk inserts, never `Booking::book`, so seeding
/// dispatches no events or broadcasts.
pub async fn seed_extras(acme: &Company, admin: &User, member: &User) -> laravel::Result<()> {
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
    })
    .await?;

    let canary_wharf = create!(Building {
        location: &london,
        name: "Canary Wharf",
        address: Some("1 Canada Square, London".to_string()),
        timezone: "Europe/London",
    })
    .await?;

    let mut london_ground = create!(Floor {
        building: &canary_wharf,
        name: "Ground floor",
        level: 0,
        plan_width: 100.0,
        plan_height: 100.0,
    })
    .await?;

    let mut london_upper = create!(Floor {
        building: &canary_wharf,
        name: "First floor",
        level: 1,
        plan_width: 100.0,
        plan_height: 100.0,
    })
    .await?;

    floor_layouts::seed(&mut london_ground, Layout::UShape).await?;
    floor_layouts::seed(&mut london_upper, Layout::OpenCore).await?;

    let users: Vec<User> = std::iter::once(admin.clone())
        .chain(std::iter::once(member.clone()))
        .chain(extra_users)
        .collect();
    let seats = Seat::active_for_company(acme.id).await?;

    seed_bookings(acme, &users, &seats, 14, 22, 4).await?;
    seed_favorites(admin, member, &seats).await?;
    seed_globex().await?;

    Ok(())
}

/// Three starred seats each for the demo logins, so the favorites sections have content.
async fn seed_favorites(admin: &User, member: &User, seats: &[Seat]) -> laravel::Result<()> {
    if seats.len() < 6 {
        return Ok(());
    }

    create!([
        FavoriteSeat {
            user: admin,
            seat: &seats[0],
        },
        FavoriteSeat {
            user: admin,
            seat: &seats[1],
        },
        FavoriteSeat {
            user: admin,
            seat: &seats[2],
        },
        FavoriteSeat {
            user: member,
            seat: &seats[3],
        },
        FavoriteSeat {
            user: member,
            seat: &seats[4],
        },
        FavoriteSeat {
            user: member,
            seat: &seats[5],
        },
    ])
    .await?;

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
        half_day_slots: true,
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
    })
    .await?;

    let building = create!(Building {
        location: &location,
        name: "Globex HQ",
        address: Some("200 Park Avenue, New York".to_string()),
        timezone: "America/New_York",
    })
    .await?;

    let mut floor = create!(Floor {
        building: &building,
        name: "Ground floor",
        level: 0,
        plan_width: 100.0,
        plan_height: 100.0,
    })
    .await?;

    floor_layouts::seed(&mut floor, Layout::Vertical).await?;

    // A very long 1:4 floor, kept in the demo to check how long plans scroll and zoom.
    let mut tower = create!(Floor {
        building: &building,
        name: "Tower floor",
        level: 1,
        plan_width: 100.0,
        plan_height: 100.0,
    })
    .await?;

    floor_layouts::seed(&mut tower, Layout::Tall).await?;

    let users: Vec<User> = std::iter::once(admin).chain(members).collect();
    let seats = Seat::active_for_company(company.id).await?;

    // Keep the full-day seed light: the half-day pairs below need two free members and a
    // free seat on each weekday.
    seed_bookings(&company, &users[..1], &seats, 10, 2, 1).await?;
    // Globex has half-day booking on, so show shared seats with a morning and an afternoon.
    seed_half_days(&company, &users, &seats, 7).await?;

    Ok(())
}

/// Weekday-heavy bookings spread around today. Rotating unique users and seats per day keeps
/// the per-slot unique indexes satisfied.
async fn seed_bookings(
    company: &Company,
    users: &[User],
    seats: &[Seat],
    days: i64,
    weekday_base: usize,
    weekend_base: usize,
) -> laravel::Result<()> {
    let timezone = seats_timezone(company, seats).await?;
    let today = crate::models::today_in(&timezone);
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
            let (starts_at, ends_at) = BookingSlot::FullDay.window(date, &timezone)?;
            rows.push(row!(Booking {
                seat_id: seats[(seat_offset + index) % seats.len()].id,
                user_id: users[(user_offset + index) % users.len()].id,
                company_id: company.id,
                date,
                status: BookingStatus::Booked,
                starts_at,
                ends_at,
            }));
        }
    }

    Booking::insert(rows).await?;

    Ok(())
}

/// Books a morning and an afternoon for two free users, sharing one seat on even days and
/// using two seats on odd days, so the half-day view shows full and partly booked seats. Skips a day when the base seed left no room.
async fn seed_half_days(company: &Company, users: &[User], seats: &[Seat], days: i64) -> laravel::Result<()> {
    let timezone = seats_timezone(company, seats).await?;
    let today = crate::models::today_in(&timezone);
    let mut rows = Vec::new();

    for offset in 0..=days {
        let date = today.plus(offset.days());
        if !date.is_weekday() {
            continue;
        }

        let taken_seats: std::collections::HashSet<u64> = Booking::query()
            .filter(Booking::company_id.eq(company.id) & Booking::date.eq(date))
            .pluck(Booking::seat_id)
            .await?
            .into_iter()
            .collect();
        let busy_users: std::collections::HashSet<u64> = Booking::query()
            .filter(Booking::company_id.eq(company.id) & Booking::date.eq(date))
            .pluck(Booking::user_id)
            .await?
            .into_iter()
            .collect();

        let mut free_seats = seats.iter().filter(|seat| !taken_seats.contains(&seat.id));
        let free_seat = free_seats.next();
        // Every other day the afternoon goes to a different seat, so both seats show as
        // partly booked instead of the pair filling one seat.
        let afternoon_seat = if offset % 2 == 1 { free_seats.next() } else { free_seat };
        let mut free_users = users.iter().filter(|user| !busy_users.contains(&user.id));

        if let (Some(seat), Some(afternoon_seat), Some(morning), Some(afternoon)) =
            (free_seat, afternoon_seat, free_users.next(), free_users.next())
        {
            let (morning_starts, morning_ends) = BookingSlot::Morning.window(date, &timezone)?;
            let (afternoon_starts, afternoon_ends) = BookingSlot::Afternoon.window(date, &timezone)?;
            rows.push(row!(Booking {
                seat_id: seat.id,
                user_id: morning.id,
                company_id: company.id,
                date,
                slot: BookingSlot::Morning,
                status: BookingStatus::Booked,
                starts_at: morning_starts,
                ends_at: morning_ends,
            }));
            rows.push(row!(Booking {
                seat_id: afternoon_seat.id,
                user_id: afternoon.id,
                company_id: company.id,
                date,
                slot: BookingSlot::Afternoon,
                status: BookingStatus::Booked,
                starts_at: afternoon_starts,
                ends_at: afternoon_ends,
            }));
        }
    }

    Booking::insert(rows).await?;

    Ok(())
}

/// The timezone the demo seats sit in: every demo company keeps its seats in one building
/// timezone, so the first seat speaks for all of them.
async fn seats_timezone(company: &Company, seats: &[Seat]) -> laravel::Result<String> {
    match seats.first() {
        Some(seat) => seat.timezone().await,
        None => Ok(company.timezone.clone()),
    }
}
