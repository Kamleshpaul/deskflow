use crate::http::middleware::CurrentCompany;
use crate::models::{Building, Floor, Location};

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
