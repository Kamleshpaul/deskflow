use laravel::model::update;
use laravel::storage;

use crate::http::middleware::CurrentCompany;
use crate::models::{Booking, Building, Location, Room, Seat};

/// Rejects a record from another company with a 404 so its existence never leaks.
pub fn ensure_location(current: &CurrentCompany, location: &Location) -> laravel::Result<()> {
    laravel::abort_unless(location.company_id == current.company.id, 404)?;
    ensure_not_archived(location.archived_at)
}

/// Rejects a building that the URL's location doesn't own.
pub fn ensure_building(location: &Location, building: &Building) -> laravel::Result<()> {
    laravel::abort_unless(building.location_id == location.id, 404)?;
    ensure_not_archived(building.archived_at)
}

/// Rejects a room that the URL's building doesn't own.
pub fn ensure_room(building: &Building, room: &Room) -> laravel::Result<()> {
    laravel::abort_unless(room.building_id == building.id, 404)?;
    ensure_not_archived(room.archived_at)
}

/// Checks the company that owns a room by walking room → building → location.
pub async fn ensure_room_company(current: &CurrentCompany, room: &Room) -> laravel::Result<()> {
    ensure_not_archived(room.archived_at)?;
    let building = Building::find_or_fail(room.building_id).await?;
    let location = Location::find_or_fail(building.location_id).await?;

    ensure_location(current, &location)
}

/// Rejects an archived record with a 404: it only lives on in booking history.
pub fn ensure_not_archived(archived_at: Option<laravel::time::Timestamp>) -> laravel::Result<()> {
    laravel::abort_if(archived_at.is_some(), 404)
}

async fn seat_ids_on(room_ids: &[u64]) -> laravel::Result<Vec<u64>> {
    if room_ids.is_empty() {
        return Ok(Vec::new());
    }

    Seat::query()
        .filter(Seat::room_id.is_in(room_ids))
        .pluck(Seat::id)
        .await
}

/// Whether any seat in the list has a booking that hasn't ended yet. It compares exact moments,
/// so it holds whatever timezone the server, the company or the buildings are in.
pub async fn seats_have_upcoming_bookings(seat_ids: &[u64]) -> laravel::Result<bool> {
    if seat_ids.is_empty() {
        return Ok(false);
    }

    Booking::query()
        .filter(Booking::seat_id.is_in(seat_ids) & Booking::upcoming())
        .exists()
        .await
}

/// Whether any seat in the list was ever booked, cancelled bookings included.
pub async fn seats_have_history(seat_ids: &[u64]) -> laravel::Result<bool> {
    if seat_ids.is_empty() {
        return Ok(false);
    }

    Booking::query().filter(Booking::seat_id.is_in(seat_ids)).exists().await
}

/// What removing part of the office did with it.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Removal {
    /// Bookings are still to come, so it stays until they are cancelled.
    Blocked,
    /// Nothing was ever booked there, so it is gone.
    Deleted,
    /// It has booking history, so it is hidden but kept for past bookings and reports.
    Archived,
}

impl Removal {
    pub fn message(self, what: &str) -> String {
        match self {
            Removal::Blocked => format!("{what} still has upcoming bookings. Cancel them before deleting it."),
            Removal::Deleted => format!("{what} deleted."),
            Removal::Archived => format!("{what} removed. Its past bookings stay in history and reports."),
        }
    }
}

/// Archives rooms and every seat in them: hidden everywhere, kept for history.
pub async fn archive_rooms(room_ids: &[u64]) -> laravel::Result<()> {
    if room_ids.is_empty() {
        return Ok(());
    }

    let now = laravel::now();

    update!(Seat::query().filter(Seat::room_id.is_in(room_ids) & Seat::archived_at.is_null()) {
        archived_at: now.clone(),
        is_active: false,
    })
    .await?;

    update!(Room::query().filter(Room::id.is_in(room_ids) & Room::archived_at.is_null()) {
        archived_at: now,
    })
    .await?;

    Ok(())
}

/// Archives buildings with their rooms and seats.
pub async fn archive_buildings(building_ids: &[u64]) -> laravel::Result<()> {
    if building_ids.is_empty() {
        return Ok(());
    }

    let room_ids = Room::query()
        .filter(Room::building_id.is_in(building_ids))
        .pluck(Room::id)
        .await?;
    archive_rooms(&room_ids).await?;

    update!(Building::query().filter(Building::id.is_in(building_ids) & Building::archived_at.is_null()) {
        archived_at: laravel::now(),
    })
    .await?;

    Ok(())
}

/// Rooms in these buildings, archived ones included: removal decisions need the whole history.
pub async fn room_ids_in_buildings(building_ids: &[u64]) -> laravel::Result<Vec<u64>> {
    if building_ids.is_empty() {
        return Ok(Vec::new());
    }

    Room::query()
        .filter(Room::building_id.is_in(building_ids))
        .pluck(Room::id)
        .await
}

/// The uploaded plan images of these rooms, read before the rooms are deleted.
pub async fn plan_paths(room_ids: &[u64]) -> laravel::Result<Vec<String>> {
    let paths: Vec<Option<String>> = Room::query()
        .filter(Room::id.is_in(room_ids))
        .pluck(Room::plan_path)
        .await?;

    Ok(paths.into_iter().flatten().collect())
}

pub async fn delete_plans(paths: &[String]) -> laravel::Result<()> {
    let disk = storage::disk("public")?;
    for path in paths {
        disk.delete(path).await?;
    }

    Ok(())
}

/// How these rooms may go. Call it in the transaction that removes them, so nobody can book a seat
/// in between: not while bookings are still to come, archived when they have
/// booking history, and deleted outright otherwise.
pub async fn removal_for_rooms(room_ids: &[u64]) -> laravel::Result<Removal> {
    let seat_ids = seat_ids_on(room_ids).await?;

    Ok(if seats_have_upcoming_bookings(&seat_ids).await? {
        Removal::Blocked
    } else if seats_have_history(&seat_ids).await? {
        Removal::Archived
    } else {
        Removal::Deleted
    })
}
