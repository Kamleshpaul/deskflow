use laravel::time::civil::Date;

use crate::http::middleware::CurrentCompany;
use crate::models::{Booking, BookingStatus, Building, Floor, Location, Seat};

/// Rejects a record from another company with a 404 so its existence never leaks.
pub fn ensure_location(current: &CurrentCompany, location: &Location) -> laravel::Result<()> {
    laravel::abort_unless(location.company_id == current.company.id, 404)
}

/// Rejects a building that the URL's location doesn't own.
pub fn ensure_building(location: &Location, building: &Building) -> laravel::Result<()> {
    laravel::abort_unless(building.location_id == location.id, 404)
}

/// Rejects a floor that the URL's building doesn't own.
pub fn ensure_floor(building: &Building, floor: &Floor) -> laravel::Result<()> {
    laravel::abort_unless(floor.building_id == building.id, 404)
}

/// Checks the company that owns a floor by walking floor → building → location.
pub async fn ensure_floor_company(current: &CurrentCompany, floor: &Floor) -> laravel::Result<()> {
    let building = Building::find_or_fail(floor.building_id).await?;
    let location = Location::find_or_fail(building.location_id).await?;

    ensure_location(current, &location)
}

/// Whether a floor, or any floor in the list, has a seat booked for today or later.
pub async fn floors_have_upcoming_bookings(floor_ids: &[u64], today: Date) -> laravel::Result<bool> {
    if floor_ids.is_empty() {
        return Ok(false);
    }

    let seat_ids = Seat::query()
        .filter(Seat::floor_id.is_in(floor_ids))
        .pluck(Seat::id)
        .await?;

    if seat_ids.is_empty() {
        return Ok(false);
    }

    Booking::query()
        .filter(Booking::seat_id.is_in(&seat_ids) & Booking::date.ge(today) & Booking::status.eq(BookingStatus::Booked))
        .exists()
        .await
}
