use laravel::auth::Authenticated;
use laravel::inertia::{self, Page, props};
use laravel::model::ModelList;
use laravel::prelude::*;
use laravel::storage;
use laravel::time::civil::Date;
use serde_json::{Map, Value, json};

use crate::http::handlers::company_scope;
use crate::http::middleware::CurrentCompany;
use crate::models::{Booking, BookingStatus, Building, CompanySettings, Floor, Location, Seat, User};

#[laravel::query]
pub struct FloorMapFilters {
    pub date: Option<Date>,
}

/// The interactive floor map for one day: seats, who holds them, and what the viewer may book.
pub async fn show(
    current: CurrentCompany,
    Authenticated(user): Authenticated<User>,
    floor: Floor,
    Query(filters): Query<FloorMapFilters>,
) -> laravel::Result<Page> {
    company_scope::ensure_floor(&current, &floor).await?;

    let company_id = current.company.id;
    let today = current.today();
    let rules = CompanySettings::rules_for(company_id).await?;
    let date = filters
        .date
        .unwrap_or_else(|| company_scope::next_bookable_date(&rules, today));
    let can_book = Booking::validate_date(date, today, &rules).is_ok();

    let building = Building::find_or_fail(floor.building_id).await?;
    let location = Location::find_or_fail(building.location_id).await?;

    let plan_url = match &floor.plan_path {
        Some(path) => Some(storage::disk("public")?.url(path).await?),
        None => None,
    };

    let seats = Seat::query()
        .filter(Seat::floor_id.eq(floor.id))
        .order_by(Seat::label)
        .get()
        .await?;

    let bookings = Booking::query()
        .filter(
            Booking::company_id.eq(company_id)
                & Booking::date.eq(date)
                & Booking::status.eq(BookingStatus::Booked)
                & Booking::seat_id.is_in(seats.keys()),
        )
        .with(Booking::user)
        .get()
        .await?;

    let mut by_seat = Map::new();
    for booking in &bookings {
        by_seat.insert(
            booking.seat_id.to_string(),
            json!({
                "bookingId": booking.id,
                "userId": booking.user_id,
                "userName": booking.user.name,
            }),
        );
    }

    let my_booking = company_scope::MyBooking::find(company_id, user.id, date)
        .await?
        .map(|mine| mine.prop());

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

    Ok(inertia::render(
        "Floors/Show",
        props! {
            location => json!({ "id": location.id, "name": location.name }),
            building => json!({ "id": building.id, "name": building.name }),
            floor => json!({
                "id": floor.id,
                "name": floor.name,
                "level": floor.level,
                "planUrl": plan_url,
                "planWidth": floor.plan_width,
                "planHeight": floor.plan_height,
            }),
            date,
            today => today,
            canBook => can_book,
            rules => json!({
                "maxDaysAhead": rules.max_days_ahead,
                "allowedWeekdays": rules.allowed_weekdays,
                "allowPast": rules.allow_past,
            }),
            prevDate => company_scope::day_before(date),
            nextDate => company_scope::day_after(date),
            currentUserId => user.id,
            seats,
            bookings => by_seat,
            myBooking => my_booking,
        },
    ))
}
