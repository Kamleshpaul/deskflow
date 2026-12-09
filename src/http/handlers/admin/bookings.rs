use laravel::inertia::{self, Page, props};
use laravel::prelude::*;
use laravel::time::civil::Date;
use serde::Serialize;
use serde_json::json;

use crate::http::handlers::company_scope::CompanyOffice;
use crate::http::middleware::CurrentCompany;
use crate::models::{Booking, BookingSlot, User};

#[laravel::query]
#[derive(Serialize)]
pub struct BookingFilters {
    pub from: Option<Date>,
    pub to: Option<Date>,
    pub location_id: Option<u64>,
    pub floor_id: Option<u64>,
    pub slot: Option<BookingSlot>,
    #[validate(max_length(100))]
    pub user: Option<String>,
}

/// Every booking in the company, with the filters an admin needs to find one.
pub async fn index(current: CurrentCompany, Query(filters): Query<BookingFilters>) -> laravel::Result<Page> {
    let company_id = current.company.id;
    let office = CompanyOffice::load(company_id).await?;

    if let Some(location_id) = filters.location_id {
        laravel::abort_unless(office.location(location_id).is_some(), 404)?;
    }
    if let Some(floor_id) = filters.floor_id {
        laravel::abort_unless(office.floor(floor_id).is_some(), 404)?;
    }

    let mut query = Booking::query().filter(Booking::company_id.eq(company_id)).with((
        Booking::seat,
        Booking::user,
        Booking::series,
    ));

    if let Some(from) = filters.from {
        query = query.filter(Booking::date.ge(from));
    }
    if let Some(to) = filters.to {
        query = query.filter(Booking::date.le(to));
    }
    if let Some(slot) = filters.slot {
        query = query.filter(Booking::slot.eq(slot));
    }

    let floor_ids: Option<Vec<u64>> = match (filters.location_id, filters.floor_id) {
        (_, Some(floor_id)) => Some(vec![floor_id]),
        (Some(location_id), None) => Some(office.floor_ids_in_location(location_id)),
        (None, None) => None,
    };

    if let Some(floor_ids) = floor_ids {
        let seat_ids: Vec<u64> = office
            .seats
            .iter()
            .filter(|seat| floor_ids.contains(&seat.floor_id))
            .map(|seat| seat.id)
            .collect();

        query = query.filter(Booking::seat_id.is_in(&seat_ids));
    }

    if let Some(term) = filters.user.as_deref().map(str::trim).filter(|term| !term.is_empty()) {
        let user_ids: Vec<u64> = User::query()
            .filter(User::name.contains(term) | User::email.contains(term))
            .pluck(User::id)
            .await?;

        query = query.filter(Booking::user_id.is_in(&user_ids));
    }

    let bookings = query
        .order_by(Booking::date.desc())
        .order_by(Booking::id.desc())
        .paginate(20)
        .await?
        .appends(&filters)
        .map(|booking| {
            let seat = office.seat(booking.seat_id);
            let floor = seat.and_then(|seat| office.floor(seat.floor_id));

            json!({
                "id": booking.id,
                "date": booking.date,
                "status": booking.status,
                "slot": booking.slot,
                "seriesId": booking.series_id,
                "repeatsWeekly": booking.series.as_ref().is_some_and(|series| series.cancelled_at.is_none()),
                "createdAt": booking.created_at,
                "user": {
                    "id": booking.user.id,
                    "name": booking.user.name,
                    "email": booking.user.email,
                },
                "seat": {
                    "id": booking.seat.id,
                    "label": booking.seat.label,
                },
                "floor": floor.map(|floor| json!({ "id": floor.id, "name": floor.name })),
                "location": floor
                    .and_then(|floor| office.location_of_floor(floor.id))
                    .map(|location| json!({ "id": location.id, "name": location.name })),
            })
        });

    let locations: Vec<_> = office
        .locations
        .iter()
        .map(|location| json!({ "id": location.id, "name": location.name }))
        .collect();

    let floors: Vec<_> = office
        .floors
        .iter()
        .map(|floor| {
            json!({
                "id": floor.id,
                "name": floor.name,
                "locationId": office.building(floor.building_id).map(|building| building.location_id),
            })
        })
        .collect();

    Ok(inertia::render(
        "Admin/Bookings",
        props! {
            bookings,
            locations,
            floors,
            filters => json!({
                "from": filters.from,
                "to": filters.to,
                "locationId": filters.location_id,
                "floorId": filters.floor_id,
                "slot": filters.slot,
                "user": filters.user,
            }),
        },
    ))
}
