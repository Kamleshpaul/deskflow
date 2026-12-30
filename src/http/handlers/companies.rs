use std::collections::{HashMap, HashSet};

use laravel::auth::Authenticated;
use laravel::inertia::{self, Page, props};
use laravel::model::create;
use laravel::prelude::*;
use laravel::time::{Dates, ToSpan, civil::Date};
use laravel::validation::invalid;
use serde_json::json;

use crate::config::services::SignIn;
use crate::http::handlers::company_scope::{self, CompanyOffice};
use crate::http::handlers::{favorite_seats, room_maps};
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
    /// The room shown on the map, when the location has more than one.
    pub room: Option<u64>,
}

/// The home page: book a seat on the member's location straight from its room map, with that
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
    let location_rooms = location_id.map(|id| office.rooms_in_location(id)).unwrap_or_default();
    let location_room_ids: HashSet<u64> = location_rooms.iter().map(|room| room.id).collect();
    let location_seat_ids: HashSet<u64> = location_id
        .map(|id| office.seat_ids_in_location(id))
        .unwrap_or_default()
        .into_iter()
        .collect();

    let active_by_room = office.active_count_by_room();
    let active_seats: u64 = active_by_room
        .iter()
        .filter(|(room_id, _)| location_room_ids.contains(room_id))
        .map(|(_, count)| count)
        .sum();

    let todays_here: Vec<&Booking> = todays_bookings
        .iter()
        .filter(|booking| location_seat_ids.contains(&booking.seat_id))
        .collect();

    let booked_by_room = office.weighted_count_by_room(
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
                "roomId": seat.map(|seat| seat.room_id),
                "roomName": seat
                    .and_then(|seat| office.room(seat.room_id))
                    .map(|room| room.name.clone())
                    .unwrap_or_default(),
                "slot": booking.slot,
            })
        });

    let can_book_today = Booking::validate_date(today, today, &rules).is_ok();

    let rooms: Vec<_> = location_rooms
        .iter()
        .map(|room| {
            let total = active_by_room.get(&room.id).copied().unwrap_or(0);
            let booked = booked_by_room.get(&room.id).copied().unwrap_or(0.0);

            json!({
                "id": room.id,
                "name": room.name,
                "buildingName": office
                    .building(room.building_id)
                    .map(|building| building.name.clone())
                    .unwrap_or_default(),
                "locationName": location.map(|location| location.name.clone()).unwrap_or_default(),
                "booked": booked,
                "total": total,
                "occupancy": company_scope::percent(booked, total as f64),
            })
        })
        .collect();

    // Today's free seats per room, so the map can open where the most seats are free.
    let free_today: HashMap<u64, f64> = location_rooms
        .iter()
        .map(|room| {
            let total = active_by_room.get(&room.id).copied().unwrap_or(0) as f64;
            let booked = booked_by_room.get(&room.id).copied().unwrap_or(0.0);
            (room.id, total - booked)
        })
        .collect();

    // The booking map, for members only: admins run the office and don't book. It opens on the
    // room asked for, else the room of your booking that day here, else (for today) the room
    // with the most free seats, else the location's first room.
    let room_map = async {
        if current.is_admin() {
            return Ok(None);
        }

        let map_date = filters
            .date
            .unwrap_or_else(|| company_scope::next_bookable_date(&rules, today));
        let my_room_that_day = Booking::query()
            .filter(
                Booking::company_id.eq(company_id)
                    & Booking::user_id.eq(user.id)
                    & Booking::date.eq(map_date)
                    & Booking::status.eq(BookingStatus::Booked),
            )
            .get()
            .await?
            .iter()
            .filter_map(|booking| office.seat(booking.seat_id).map(|seat| seat.room_id))
            .find(|room_id| location_room_ids.contains(room_id));
        let map_room = filters
            .room
            .filter(|id| location_room_ids.contains(id))
            .or(my_room_that_day)
            .and_then(|id| location_rooms.iter().find(|room| room.id == id).copied())
            .or_else(|| {
                // Ties keep the location's own room order.
                (map_date == today)
                    .then(|| {
                        location_rooms.iter().copied().reduce(|best, room| {
                            let free = |id| free_today.get(&id).copied().unwrap_or(0.0);
                            if free(room.id) > free(best.id) { room } else { best }
                        })
                    })
                    .flatten()
            })
            .or_else(|| location_rooms.first().copied());
        match map_room {
            Some(room) => Ok(Some(
                room_maps::room_map(&current, &user, room, Some(map_date), filters.slot).await?,
            )),
            None => Ok::<_, laravel::Error>(None),
        }
    };
    let (occupancy, upcoming, activity, favorites, room_map) = tokio::try_join!(
        occupancy_history(company_id, &location_seat_ids, active_seats, today),
        upcoming_bookings(&user, company_id, &office),
        recent_activity(company_id, &office, &location_seat_ids),
        favorite_seats::summaries(company_id, user.id, today, &office, &rules),
        room_map,
    )?;
    let map_rooms: Vec<_> = location_rooms
        .iter()
        .map(|room| {
            json!({
                "id": room.id,
                "name": room.name,
                "buildingName": office
                    .building(room.building_id)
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
            rooms,
            activity,
            favoriteSeats => favorites,
            roomMap => room_map,
            mapRooms => map_rooms,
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
                "roomId": seat.map(|seat| seat.room_id),
                "roomName": seat
                    .and_then(|seat| office.room(seat.room_id))
                    .map(|room| room.name.clone())
                    .unwrap_or_default(),
                "locationName": seat
                    .and_then(|seat| office.location_of_room(seat.room_id))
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
                "roomName": seat
                    .and_then(|seat| office.room(seat.room_id))
                    .map(|room| room.name.clone())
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
    if !laravel::config().section::<SignIn>().signup {
        invalid!(name => "New companies can't be created here. Join one with an invitation or an invite code.");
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
