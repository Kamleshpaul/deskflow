use std::collections::HashMap;

use laravel::auth::Authenticated;
use laravel::inertia::{self, Page};
use laravel::model::ModelList;
use laravel::prelude::*;
use laravel::storage;
use laravel::time::civil::Date;
use serde_json::{Map, Value, json};

use crate::http::handlers::company_scope;
use crate::http::middleware::CurrentCompany;
use crate::models::{
    Booking, BookingSlot, BookingStatus, Building, CompanySettings, FavoriteSeat, Floor, Location, Seat, User,
};

#[laravel::query]
pub struct FloorMapFilters {
    pub date: Option<Date>,
    pub slot: Option<BookingSlot>,
}

/// The interactive floor map for one day and slot: seats, who holds them, and what the viewer may book.
pub async fn show(
    current: CurrentCompany,
    Authenticated(user): Authenticated<User>,
    floor: Floor,
    Query(filters): Query<FloorMapFilters>,
) -> laravel::Result<Page> {
    company_scope::ensure_floor(&current, &floor).await?;

    let map = floor_map(&current, &user, &floor, filters.date, filters.slot).await?;

    Ok(inertia::render("Floors/Show", map))
}

/// Everything the booking map needs for one floor on one day and slot. The floor page renders
/// it as its props, and the dashboard embeds it as `floorMap` so people book without leaving it.
pub async fn floor_map(
    current: &CurrentCompany,
    user: &User,
    floor: &Floor,
    date: Option<Date>,
    slot: Option<BookingSlot>,
) -> laravel::Result<Value> {
    let company_id = current.company.id;
    // Independent reads run side by side; only the bookings below wait on the date and seats.
    let (rules, (building, location), plan_url, seats, favorite_seat_ids) = tokio::try_join!(
        CompanySettings::rules_for(company_id),
        async {
            let building = Building::find_or_fail(floor.building_id).await?;
            let location = Location::find_or_fail(building.location_id).await?;
            Ok::<_, laravel::Error>((building, location))
        },
        async {
            match &floor.plan_path {
                Some(path) => Ok::<_, laravel::Error>(Some(storage::disk("public")?.url(path).await?)),
                None => Ok(None),
            }
        },
        Seat::query()
            .filter(Seat::floor_id.eq(floor.id) & Seat::archived_at.is_null())
            .order_by(Seat::label)
            .get(),
        FavoriteSeat::ids_for_user(user.id),
    )?;
    // The floor's day runs on its building's timezone.
    let today = building.today();
    let date = date.unwrap_or_else(|| company_scope::next_bookable_date(&rules, today));
    let slot = if rules.half_day_slots {
        slot.unwrap_or(BookingSlot::FullDay)
    } else {
        BookingSlot::FullDay
    };
    let can_book = Booking::validate_date(date, today, &rules).is_ok();

    let (bookings, my_bookings) = tokio::try_join!(
        Booking::query()
            .filter(
                Booking::company_id.eq(company_id)
                    & Booking::date.eq(date)
                    & Booking::status.eq(BookingStatus::Booked)
                    & Booking::seat_id.is_in(seats.keys()),
            )
            .with(Booking::user)
            .get(),
        company_scope::MyBooking::all(company_id, user.id, date),
    )?;

    // One seat may hold a morning and an afternoon booking, so group them per seat. The
    // top-level fields mirror the first entry to keep the existing map contract, and
    // `entries` carries every slot for the slot-aware frontend.
    let mut grouped: HashMap<u64, Vec<&Booking>> = HashMap::new();
    for booking in &bookings {
        grouped.entry(booking.seat_id).or_default().push(booking);
    }

    let mut by_seat = Map::new();
    for (seat_id, mut entries) in grouped {
        entries.sort_by_key(|booking| booking.slot.rank());
        let first = entries[0];

        by_seat.insert(
            seat_id.to_string(),
            json!({
                "bookingId": first.id,
                "userId": first.user_id,
                "userName": first.user.name,
                "slot": first.slot,
                "entries": entries
                    .iter()
                    .map(|booking| json!({
                        "bookingId": booking.id,
                        "userId": booking.user_id,
                        "userName": booking.user.name,
                        "slot": booking.slot,
                    }))
                    .collect::<Vec<_>>(),
            }),
        );
    }

    let my_booking = my_bookings.first().map(|mine| mine.prop());
    let my_bookings: Vec<Value> = my_bookings.iter().map(|mine| mine.prop()).collect();

    let seats: Vec<Value> = seats
        .iter()
        .map(|seat| {
            json!({
                "id": seat.id,
                "label": seat.label,
                "kind": seat.kind,
                "x": seat.x,
                "y": seat.y,
                "w": seat.w,
                "h": seat.h,
                "rotation": seat.rotation,
                "amenities": seat.amenities.0,
                "is_active": seat.is_active,
            })
        })
        .collect();

    Ok(json!({
        "location": { "id": location.id, "name": location.name },
        "building": { "id": building.id, "name": building.name, "timezone": building.timezone },
        "floor": {
            "id": floor.id,
            "name": floor.name,
            "level": floor.level,
            "planUrl": plan_url,
            "planWidth": floor.plan_width,
            "planHeight": floor.plan_height,
        },
        "date": date,
        "slot": slot,
        "today": today,
        "canBook": can_book,
        "rules": {
            "maxDaysAhead": rules.max_days_ahead,
            "allowedWeekdays": rules.allowed_weekdays,
            "allowPast": rules.allow_past,
            "halfDaySlots": rules.half_day_slots,
        },
        "prevDate": company_scope::day_before(date),
        "nextDate": company_scope::day_after(date),
        "currentUserId": user.id,
        "favoriteSeatIds": favorite_seat_ids,
        "seats": seats,
        "bookings": by_seat,
        "myBooking": my_booking,
        "myBookings": my_bookings,
    }))
}
