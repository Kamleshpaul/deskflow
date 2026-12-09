use std::collections::HashMap;

use laravel::auth::Authenticated;
use laravel::model::create;
use laravel::prelude::*;
use laravel::time::civil::Date;
use laravel::validation::invalid;
use serde_json::{Value, json};

use crate::http::handlers::company_scope::{self, CompanyOffice};
use crate::http::middleware::CurrentCompany;
use crate::models::{Booking, BookingStatus, FavoriteSeat, Seat, User};

/// Stars a seat. Repeating the request is a no-op, and a friendly error stops the list at
/// [`FavoriteSeat::LIMIT`].
pub async fn store(
    current: CurrentCompany,
    Authenticated(user): Authenticated<User>,
    seat: Seat,
) -> laravel::Result<Redirect> {
    company_scope::ensure_seat(&current, &seat).await?;

    if FavoriteSeat::is_favorite(user.id, seat.id).await? {
        return Ok(Redirect::back());
    }

    if FavoriteSeat::count_for_user(user.id).await? >= FavoriteSeat::LIMIT {
        invalid!(seat_id => format!(
            "You can keep up to {} favorite seats. Remove one before adding another.",
            FavoriteSeat::LIMIT
        ));
    }

    create!(FavoriteSeat {
        user: &user,
        seat: &seat,
    })
    .await?;

    Ok(Redirect::back())
}

/// Unstars a seat. Removing one that is not starred is a no-op.
pub async fn destroy(
    current: CurrentCompany,
    Authenticated(user): Authenticated<User>,
    seat: Seat,
) -> laravel::Result<Redirect> {
    company_scope::ensure_seat(&current, &seat).await?;

    FavoriteSeat::query()
        .filter(FavoriteSeat::user_id.eq(user.id) & FavoriteSeat::seat_id.eq(seat.id))
        .delete()
        .await?;

    Ok(Redirect::back())
}

/// The user's favorites with their availability on one day, for the book page and dashboard.
/// Seats outside the company (or already deleted) are skipped, and inactive seats stay listed
/// as unavailable so the star never silently disappears.
pub async fn summaries(
    company_id: u64,
    user_id: u64,
    date: Date,
    office: &CompanyOffice,
) -> laravel::Result<Vec<Value>> {
    let favorites = FavoriteSeat::query()
        .filter(FavoriteSeat::user_id.eq(user_id))
        .order_by(FavoriteSeat::created_at)
        .order_by(FavoriteSeat::id)
        .get()
        .await?;

    if favorites.is_empty() {
        return Ok(Vec::new());
    }

    let seat_ids: Vec<u64> = favorites.iter().map(|favorite| favorite.seat_id).collect();
    let bookings = Booking::query()
        .filter(
            Booking::company_id.eq(company_id)
                & Booking::date.eq(date)
                & Booking::status.eq(BookingStatus::Booked)
                & Booking::seat_id.is_in(&seat_ids),
        )
        .get()
        .await?;
    let booked: HashMap<u64, Booking> = bookings.into_iter().map(|booking| (booking.seat_id, booking)).collect();

    Ok(favorites
        .iter()
        .filter_map(|favorite| {
            let seat = office.seat(favorite.seat_id)?;
            let floor = office.floor(seat.floor_id)?;
            let building = office.building(floor.building_id)?;
            let location = office.location(building.location_id)?;
            let booking = booked.get(&seat.id);

            let status = if !seat.is_active {
                "inactive"
            } else if let Some(booking) = booking {
                if booking.user_id == user_id { "yours" } else { "taken" }
            } else {
                "free"
            };

            Some(json!({
                "id": favorite.id,
                "seatId": seat.id,
                "seatLabel": seat.label,
                "floorId": floor.id,
                "floorName": floor.name,
                "buildingName": building.name,
                "locationName": location.name,
                "status": status,
                "bookingId": booking.map(|booking| booking.id),
                "isActive": seat.is_active,
            }))
        })
        .collect())
}
