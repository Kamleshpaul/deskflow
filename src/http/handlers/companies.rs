use std::collections::HashMap;

use laravel::auth::Authenticated;
use laravel::inertia::{self, Page, props};
use laravel::model::create;
use laravel::prelude::*;
use laravel::time::{Dates, ToSpan, civil::Date};
use laravel::validation::invalid;
use serde_json::json;

use crate::http::handlers::company_scope::{self, CompanyOffice};
use crate::http::handlers::favorite_seats;
use crate::http::middleware::CurrentCompany;
use crate::models::{Booking, BookingStatus, Company, CompanySettings, Membership, Role, User};

#[laravel::input]
#[validate(authenticated)]
pub struct NewCompany {
    #[validate(required, max_length(255))]
    pub name: String,
}

#[laravel::auth::page(home)]
pub async fn show(current: CurrentCompany, Authenticated(user): Authenticated<User>) -> laravel::Result<Page> {
    let company_id = current.company.id;
    let today = current.today();
    let office = CompanyOffice::load(company_id).await?;

    let active_by_floor = office.active_count_by_floor();
    let active_seats: u64 = active_by_floor.values().sum();

    let todays_bookings = Booking::query()
        .filter(
            Booking::company_id.eq(company_id) & Booking::date.eq(today) & Booking::status.eq(BookingStatus::Booked),
        )
        .order_by(Booking::id.desc())
        .get()
        .await?;

    let booked_by_floor = office.weighted_count_by_floor(
        todays_bookings
            .iter()
            .map(|booking| (booking.seat_id, booking.slot.weight())),
    );
    // Seat-days: a half-day booking occupies half a seat.
    let booked: f64 = todays_bookings.iter().map(|booking| booking.slot.weight()).sum();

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

    let occupancy = occupancy_history(company_id, active_seats, today).await?;
    let upcoming = upcoming_bookings(&user, company_id, &office, today).await?;
    let activity = recent_activity(company_id, &office).await?;
    let rules = CompanySettings::rules_for(company_id).await?;
    let can_book_today = Booking::validate_date(today, today, &rules).is_ok();
    let favorites = favorite_seats::summaries(company_id, user.id, today, &office, &rules).await?;

    let floors: Vec<_> = office
        .floors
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
                "locationName": office
                    .location_of_floor(floor.id)
                    .map(|location| location.name.clone())
                    .unwrap_or_default(),
                "booked": booked,
                "total": total,
                "occupancy": company_scope::percent(booked, total as f64),
            })
        })
        .collect();

    Ok(inertia::render(
        "Dashboard",
        props! {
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
        },
    ))
}

async fn occupancy_history(company_id: u64, active_seats: u64, today: Date) -> laravel::Result<Vec<serde_json::Value>> {
    let start = today.minus(6.days());
    let end = today.plus(7.days());

    let bookings = Booking::query()
        .filter(
            Booking::company_id.eq(company_id)
                & Booking::status.eq(BookingStatus::Booked)
                & Booking::date.between(start, end),
        )
        .get()
        .await?;

    let mut booked_by_date: HashMap<String, f64> = HashMap::new();
    for booking in &bookings {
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
    today: Date,
) -> laravel::Result<Vec<serde_json::Value>> {
    let bookings = Booking::query()
        .filter(
            Booking::user_id.eq(user.id)
                & Booking::company_id.eq(company_id)
                & Booking::date.ge(today)
                & Booking::status.eq(BookingStatus::Booked),
        )
        .order_by(Booking::date)
        .order_by(Booking::id)
        .limit(5)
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

async fn recent_activity(company_id: u64, office: &CompanyOffice) -> laravel::Result<Vec<serde_json::Value>> {
    let recent = Booking::query()
        .filter(Booking::company_id.eq(company_id))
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
