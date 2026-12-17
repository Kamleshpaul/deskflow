use std::collections::HashMap;

use laravel::auth::Authenticated;
use laravel::inertia::{self, Page, props};
use laravel::prelude::*;
use laravel::time::civil::Date;
use serde_json::json;

use crate::http::handlers::company_scope::{self, CompanyOffice};
use crate::http::handlers::favorite_seats;
use crate::http::middleware::CurrentCompany;
use crate::models::{Booking, BookingStatus, CompanySettings, User, today_in};

#[laravel::query]
pub struct BookFilters {
    pub date: Option<Date>,
}

/// Picks a date and then a floor: the booking entry point from the sidebar and "Book a seat".
pub async fn index(
    current: CurrentCompany,
    Authenticated(user): Authenticated<User>,
    Query(filters): Query<BookFilters>,
) -> laravel::Result<Page> {
    let company_id = current.company.id;
    let (rules, office) = tokio::try_join!(CompanySettings::rules_for(company_id), CompanyOffice::load(company_id))?;
    // The day runs on the member's location: its buildings' timezone, not the server's.
    let current_location = office.current_location(&current.membership).map(|location| location.id);
    let today = current_location.map_or_else(
        || current.today(),
        |id| today_in(office.timezone_of_location(id, &current.company.timezone)),
    );
    let date = filters
        .date
        .unwrap_or_else(|| company_scope::next_bookable_date(&rules, today));
    let can_book = Booking::validate_date(date, today, &rules).is_ok();

    let (bookings, my_bookings, favorites) = tokio::try_join!(
        Booking::query()
            .filter(
                Booking::company_id.eq(company_id) & Booking::date.eq(date) & Booking::status.eq(BookingStatus::Booked)
            )
            .get(),
        Booking::query()
            .filter(
                Booking::company_id.eq(company_id)
                    & Booking::user_id.eq(user.id)
                    & Booking::date.eq(date)
                    & Booking::status.eq(BookingStatus::Booked),
            )
            .get(),
        favorite_seats::summaries(company_id, user.id, date, &office, &rules),
    )?;

    // Seat-days per seat: a half-day booking occupies half a seat, so two halves fill one.
    let mut booked_by_seat: HashMap<u64, f64> = HashMap::new();
    for booking in &bookings {
        *booked_by_seat.entry(booking.seat_id).or_insert(0.0) += booking.slot.weight();
    }

    let mut my_bookings = my_bookings;
    Booking::sort_by_day(&mut my_bookings);
    let my_bookings: Vec<_> = my_bookings
        .into_iter()
        .filter_map(|booking| {
            let seat = office.seat(booking.seat_id)?;
            let floor = office.floor(seat.floor_id)?;
            let building = office.building(floor.building_id)?;
            let location = office.location(building.location_id)?;

            Some(json!({
                "id": booking.id,
                "seatId": seat.id,
                "seatLabel": seat.label,
                "floorId": floor.id,
                "floorName": floor.name,
                "buildingName": building.name,
                "locationName": location.name,
                "slot": booking.slot,
                "startsAt": booking.starts_at,
                "endsAt": booking.ends_at,
                "timezone": building.timezone,
            }))
        })
        .collect();
    let my_booking = my_bookings.first().cloned();

    // Only the location the member books in; the top bar's picker switches it.
    let locations: Vec<_> = office
        .locations
        .iter()
        .filter(|location| Some(location.id) == current_location)
        .map(|location| {
            let buildings: Vec<_> = office
                .buildings
                .iter()
                .filter(|building| building.location_id == location.id)
                .map(|building| {
                    let floors: Vec<_> = office
                        .floors
                        .iter()
                        .filter(|floor| floor.building_id == building.id)
                        .map(|floor| {
                            let seats: Vec<_> = office
                                .seats
                                .iter()
                                .filter(|seat| seat.floor_id == floor.id && seat.is_active)
                                .collect();
                            let total = seats.len() as u64;
                            let booked: f64 = seats
                                .iter()
                                .map(|seat| booked_by_seat.get(&seat.id).copied().unwrap_or(0.0))
                                .sum();
                            // Seats with one half taken: used by the "partly booked" hint.
                            let partly = seats
                                .iter()
                                .filter(|seat| {
                                    let weight = booked_by_seat.get(&seat.id).copied().unwrap_or(0.0);
                                    weight > 0.0 && weight < 1.0
                                })
                                .count() as u64;
                            let free = seats
                                .iter()
                                .filter(|seat| !booked_by_seat.contains_key(&seat.id))
                                .count() as u64;

                            json!({
                                "id": floor.id,
                                "name": floor.name,
                                "level": floor.level,
                                "booked": booked,
                                "total": total,
                                "free": free,
                                "partly": partly,
                            })
                        })
                        .collect();

                    json!({
                        "id": building.id,
                        "name": building.name,
                        "address": building.address,
                        "timezone": building.timezone,
                        "floors": floors,
                    })
                })
                .collect();

            json!({
                "id": location.id,
                "name": location.name,
                "address": location.address,
                "timezone": office.timezone_of_location(location.id, &current.company.timezone),
                "buildings": buildings,
            })
        })
        .collect();

    Ok(inertia::render(
        "Book/Index",
        props! {
            date,
            today => today,
            canBook => can_book,
            rules => json!({
                "maxDaysAhead": rules.max_days_ahead,
                "allowedWeekdays": rules.allowed_weekdays,
                "allowPast": rules.allow_past,
                "halfDaySlots": rules.half_day_slots,
            }),
            locations,
            myBooking => my_booking,
            myBookings => my_bookings,
            favoriteSeats => favorites,
        },
    ))
}
