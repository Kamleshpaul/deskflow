use std::collections::{HashMap, HashSet};

use laravel::auth::Authenticated;
use laravel::inertia::{self, Page, props};
use laravel::model::create;
use laravel::prelude::*;
use laravel::time::{Dates, ToSpan, civil::Date};
use laravel::validation::invalid;
use serde_json::json;

use crate::http::handlers::company_scope::{self, CompanyOffice};
use crate::http::handlers::{favorite_seats, floor_maps};
use crate::http::middleware::CurrentCompany;
use crate::models::{Booking, BookingSlot, BookingStatus, Company, CompanySettings, Membership, Role, User, today_in};

#[laravel::input]
#[validate(authenticated)]
pub struct NewCompany {
    #[validate(required, max_length(255))]
    pub name: String,
}

#[laravel::query]
pub struct DashboardFilters {
    /// The day and slot shown on the dashboard's booking map.
    pub date: Option<Date>,
    pub slot: Option<BookingSlot>,
    /// The floor shown on the map, when the location has more than one.
    pub floor: Option<u64>,
}

/// The home page: book a seat on the member's location straight from its floor map, with that
/// location's numbers for today below it.
#[laravel::auth::page(home)]
pub async fn show(
    current: CurrentCompany,
    Authenticated(user): Authenticated<User>,
    Query(filters): Query<DashboardFilters>,
) -> laravel::Result<Page> {
    let company_id = current.company.id;
    // Independent reads run side by side.
    let (office, rules) = tokio::try_join!(CompanyOffice::load(company_id), CompanySettings::rules_for(company_id))?;

    let location = office.current_location(&current.membership);
    // "Today" is the member's location's day, in its buildings' timezone.
    let today = location.map_or_else(
        || current.today(),
        |location| today_in(office.timezone_of_location(location.id, &current.company.timezone)),
    );
    let todays_bookings = Booking::query()
        .filter(
            Booking::company_id.eq(company_id) & Booking::date.eq(today) & Booking::status.eq(BookingStatus::Booked),
        )
        .order_by(Booking::id.desc())
        .get()
        .await?;

    let location_id = location.map(|location| location.id);
    let location_floors = location_id.map(|id| office.floors_in_location(id)).unwrap_or_default();
    let location_floor_ids: HashSet<u64> = location_floors.iter().map(|floor| floor.id).collect();
    let location_seat_ids: HashSet<u64> = location_id
        .map(|id| office.seat_ids_in_location(id))
        .unwrap_or_default()
        .into_iter()
        .collect();

    let active_by_floor = office.active_count_by_floor();
    let active_seats: u64 = active_by_floor
        .iter()
        .filter(|(floor_id, _)| location_floor_ids.contains(floor_id))
        .map(|(_, count)| count)
        .sum();

    let todays_here: Vec<&Booking> = todays_bookings
        .iter()
        .filter(|booking| location_seat_ids.contains(&booking.seat_id))
        .collect();

    let booked_by_floor = office.weighted_count_by_floor(
        todays_here
            .iter()
            .map(|booking| (booking.seat_id, booking.slot.weight())),
    );
    // Seat-days: a half-day booking occupies half a seat.
    let booked: f64 = todays_here.iter().map(|booking| booking.slot.weight()).sum();

    // Your seat today, wherever it is: a booking in another location still counts.
    let my_booking = todays_bookings
        .iter()
        .find(|booking| booking.user_id == user.id)
        .map(|booking| {
            let seat = office.seat(booking.seat_id);

            json!({
                "id": booking.id,
                "seatId": booking.seat_id,
                "seatLabel": seat.map(|seat| seat.label.clone()).unwrap_or_default(),
                "floorId": seat.map(|seat| seat.floor_id),
                "floorName": seat
                    .and_then(|seat| office.floor(seat.floor_id))
                    .map(|floor| floor.name.clone())
                    .unwrap_or_default(),
                "slot": booking.slot,
            })
        });

    let can_book_today = Booking::validate_date(today, today, &rules).is_ok();

    let floors: Vec<_> = location_floors
        .iter()
        .map(|floor| {
            let total = active_by_floor.get(&floor.id).copied().unwrap_or(0);
            let booked = booked_by_floor.get(&floor.id).copied().unwrap_or(0.0);

            json!({
                "id": floor.id,
                "name": floor.name,
                "buildingName": office
                    .building(floor.building_id)
                    .map(|building| building.name.clone())
                    .unwrap_or_default(),
                "locationName": location.map(|location| location.name.clone()).unwrap_or_default(),
                "booked": booked,
                "total": total,
                "occupancy": company_scope::percent(booked, total as f64),
            })
        })
        .collect();

    // Today's free seats per floor, so the map can open where there is room.
    let free_today: HashMap<u64, f64> = location_floors
        .iter()
        .map(|floor| {
            let total = active_by_floor.get(&floor.id).copied().unwrap_or(0) as f64;
            let booked = booked_by_floor.get(&floor.id).copied().unwrap_or(0.0);
            (floor.id, total - booked)
        })
        .collect();

    // The booking map, for members only: admins run the office and don't book. It opens on the
    // floor asked for, else the floor of your booking that day here, else (for today) the floor
    // with the most free seats, else the location's first floor.
    let floor_map = async {
        if current.is_admin() {
            return Ok(None);
        }

        let map_date = filters
            .date
            .unwrap_or_else(|| company_scope::next_bookable_date(&rules, today));
        let my_floor_that_day = Booking::query()
            .filter(
                Booking::company_id.eq(company_id)
                    & Booking::user_id.eq(user.id)
                    & Booking::date.eq(map_date)
                    & Booking::status.eq(BookingStatus::Booked),
            )
            .get()
            .await?
            .iter()
            .filter_map(|booking| office.seat(booking.seat_id).map(|seat| seat.floor_id))
            .find(|floor_id| location_floor_ids.contains(floor_id));
        let map_floor = filters
            .floor
            .filter(|id| location_floor_ids.contains(id))
            .or(my_floor_that_day)
            .and_then(|id| location_floors.iter().find(|floor| floor.id == id).copied())
            .or_else(|| {
                // Ties keep the location's own floor order.
                (map_date == today)
                    .then(|| {
                        location_floors.iter().copied().reduce(|best, floor| {
                            let free = |id| free_today.get(&id).copied().unwrap_or(0.0);
                            if free(floor.id) > free(best.id) { floor } else { best }
                        })
                    })
                    .flatten()
            })
            .or_else(|| location_floors.first().copied());
        match map_floor {
            Some(floor) => Ok(Some(
                floor_maps::floor_map(&current, &user, floor, Some(map_date), filters.slot).await?,
            )),
            None => Ok::<_, laravel::Error>(None),
        }
    };
    let (occupancy, upcoming, activity, favorites, floor_map) = tokio::try_join!(
        occupancy_history(company_id, &location_seat_ids, active_seats, today),
        upcoming_bookings(&user, company_id, &office),
        recent_activity(company_id, &office, &location_seat_ids),
        favorite_seats::summaries(company_id, user.id, today, &office, &rules),
        floor_map,
    )?;
    let map_floors: Vec<_> = location_floors
        .iter()
        .map(|floor| {
            json!({
                "id": floor.id,
                "name": floor.name,
                "buildingName": office
                    .building(floor.building_id)
                    .map(|building| building.name.clone())
                    .unwrap_or_default(),
            })
        })
        .collect();

    Ok(inertia::render(
        "Dashboard",
        props! {
            location => location.map(|location| json!({ "id": location.id, "name": location.name })),
            today => json!({
                "date": today,
                "booked": booked,
                "activeSeats": active_seats,
                "occupancy": company_scope::percent(booked, active_seats as f64),
                "canBook": can_book_today,
                "myBooking": my_booking,
            }),
            occupancy,
            upcoming,
            floors,
            activity,
            favoriteSeats => favorites,
            floorMap => floor_map,
            mapFloors => map_floors,
        },
    ))
}

async fn occupancy_history(
    company_id: u64,
    seat_ids: &HashSet<u64>,
    active_seats: u64,
    today: Date,
) -> laravel::Result<Vec<serde_json::Value>> {
    // A week back (so the first day is the same weekday last week) and six days ahead.
    let start = today.minus(7.days());
    let end = today.plus(6.days());

    let bookings = Booking::query()
        .filter(
            Booking::company_id.eq(company_id)
                & Booking::status.eq(BookingStatus::Booked)
                & Booking::date.between(start, end),
        )
        .get()
        .await?;

    let mut booked_by_date: HashMap<String, f64> = HashMap::new();
    for booking in bookings.iter().filter(|booking| seat_ids.contains(&booking.seat_id)) {
        *booked_by_date.entry(booking.date.to_string()).or_insert(0.0) += booking.slot.weight();
    }

    Ok((0..14_i64)
        .map(|offset| {
            let date = start.plus(offset.days());
            let booked = booked_by_date.get(&date.to_string()).copied().unwrap_or(0.0);

            json!({
                "date": date,
                "booked": booked,
                "total": active_seats,
                "occupancy": company_scope::percent(booked, active_seats as f64),
                "isToday": date == today,
            })
        })
        .collect())
}

async fn upcoming_bookings(
    user: &User,
    company_id: u64,
    office: &CompanyOffice,
) -> laravel::Result<Vec<serde_json::Value>> {
    let bookings = Booking::query()
        .filter(Booking::user_id.eq(user.id) & Booking::company_id.eq(company_id) & Booking::upcoming())
        .order_by(Booking::starts_at)
        .order_by(Booking::date)
        .order_by(Booking::id)
        // Enough for "your week" on the dashboard: up to two half days on each of seven days.
        .limit(14)
        .get()
        .await?;

    Ok(bookings
        .iter()
        .map(|booking| {
            let seat = office.seat(booking.seat_id);

            json!({
                "id": booking.id,
                "date": booking.date,
                "slot": booking.slot,
                "startsAt": booking.starts_at,
                "endsAt": booking.ends_at,
                "timezone": office.timezone_of_seat(booking.seat_id, "UTC"),
                "seatId": booking.seat_id,
                "seatLabel": seat.map(|seat| seat.label.clone()).unwrap_or_default(),
                "floorId": seat.map(|seat| seat.floor_id),
                "floorName": seat
                    .and_then(|seat| office.floor(seat.floor_id))
                    .map(|floor| floor.name.clone())
                    .unwrap_or_default(),
                "locationName": seat
                    .and_then(|seat| office.location_of_floor(seat.floor_id))
                    .map(|location| location.name.clone())
                    .unwrap_or_default(),
            })
        })
        .collect())
}

async fn recent_activity(
    company_id: u64,
    office: &CompanyOffice,
    seat_ids: &HashSet<u64>,
) -> laravel::Result<Vec<serde_json::Value>> {
    let seat_ids: Vec<u64> = seat_ids.iter().copied().collect();
    let recent = Booking::query()
        .filter(Booking::company_id.eq(company_id) & Booking::seat_id.is_in(&seat_ids))
        .order_by(Booking::updated_at.desc())
        .order_by(Booking::id.desc())
        .limit(15)
        .get()
        .await?;

    let user_ids: Vec<u64> = recent.iter().map(|booking| booking.user_id).collect();
    let names: HashMap<u64, String> = User::query()
        .filter(User::id.is_in(&user_ids))
        .get()
        .await?
        .into_iter()
        .map(|user| (user.id, user.name))
        .collect();

    Ok(recent
        .iter()
        .map(|booking| {
            let seat = office.seat(booking.seat_id);
            let cancelled = booking.status == BookingStatus::Cancelled;

            json!({
                "id": format!("booking-{}-{}", booking.id, if cancelled { "cancelled" } else { "created" }),
                "type": if cancelled { "cancelled" } else { "created" },
                "userName": names.get(&booking.user_id).cloned().unwrap_or_default(),
                "seatLabel": seat.map(|seat| seat.label.clone()).unwrap_or_default(),
                "floorName": seat
                    .and_then(|seat| office.floor(seat.floor_id))
                    .map(|floor| floor.name.clone())
                    .unwrap_or_default(),
                "date": booking.date,
                "slot": booking.slot,
                "at": booking.updated_at,
            })
        })
        .collect())
}

pub async fn store(
    Authenticated(user): Authenticated<User>,
    Valid(form): Valid<NewCompany>,
) -> laravel::Result<Redirect> {
    if Membership::of_user(user.id).await?.is_some() {
        invalid!(name => "You already belong to a company.");
    }

    let company = laravel::db::transaction(async |_| -> laravel::Result<Company> {
        let company = create!(Company {
            name: &form.name,
            slug: Company::unique_slug(&form.name).await?,
            invite_code: Company::generate_invite_code().await?,
            timezone: "UTC",
        })
        .await?;

        create!(CompanySettings { company: &company }).await?;
        create!(Membership {
            company: &company,
            user: &user,
            role: Role::Admin,
        })
        .await?;

        Ok(company)
    })
    .await?;

    inertia::flash("success", format!("Welcome to {}!", company.name))?;

    Ok(Redirect::to("/dashboard"))
}
