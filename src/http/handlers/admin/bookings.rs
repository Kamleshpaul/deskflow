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
    pub room_id: Option<u64>,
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
    if let Some(room_id) = filters.room_id {
        laravel::abort_unless(office.room(room_id).is_some(), 404)?;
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

    let room_ids: Option<Vec<u64>> = match (filters.location_id, filters.room_id) {
        (_, Some(room_id)) => Some(vec![room_id]),
        (Some(location_id), None) => Some(office.room_ids_in_location(location_id)),
        (None, None) => None,
    };

    if let Some(room_ids) = room_ids {
        let seat_ids: Vec<u64> = office
            .seats
            .iter()
            .filter(|seat| room_ids.contains(&seat.room_id))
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
            let room = seat.and_then(|seat| office.room(seat.room_id));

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
                "room": room.map(|room| json!({ "id": room.id, "name": room.name })),
                "location": room
                    .and_then(|room| office.location_of_room(room.id))
                    .map(|location| json!({ "id": location.id, "name": location.name })),
            })
        });

    let locations: Vec<_> = office
        .locations
        .iter()
        .map(|location| json!({ "id": location.id, "name": location.name }))
        .collect();

    let rooms: Vec<_> = office
        .rooms
        .iter()
        .map(|room| {
            json!({
                "id": room.id,
                "name": room.name,
                "locationId": office.building(room.building_id).map(|building| building.location_id),
            })
        })
        .collect();

    Ok(inertia::render(
        "Admin/Bookings",
        props! {
            bookings,
            locations,
            rooms,
            filters => json!({
                "from": filters.from,
                "to": filters.to,
                "locationId": filters.location_id,
                "roomId": filters.room_id,
                "slot": filters.slot,
                "user": filters.user,
            }),
        },
    ))
}
