use std::collections::HashMap;

use laravel::model::ModelList;
use laravel::time::{Dates, ToSpan, civil::Date};

use crate::http::middleware::CurrentCompany;
use crate::models::{Booking, BookingRules, BookingStatus, Building, Floor, Location, Membership, Seat};

/// The signed-in user's booking for one day, wherever it is in the company.
pub struct MyBooking {
    pub booking: Booking,
    pub seat: Seat,
    pub floor: Floor,
}

impl MyBooking {
    /// Every booking the user holds that day: a full day, or a morning and an afternoon.
    pub async fn all(company_id: u64, user_id: u64, date: Date) -> laravel::Result<Vec<MyBooking>> {
        let bookings = Booking::query()
            .filter(
                Booking::company_id.eq(company_id)
                    & Booking::user_id.eq(user_id)
                    & Booking::date.eq(date)
                    & Booking::status.eq(BookingStatus::Booked),
            )
            .get()
            .await?;
        let mut bookings = bookings;
        Booking::sort_by_day(&mut bookings);

        let mut mine = Vec::with_capacity(bookings.len());
        for booking in bookings {
            let seat = Seat::find_or_fail(booking.seat_id).await?;
            let floor = Floor::find_or_fail(seat.floor_id).await?;
            mine.push(MyBooking { booking, seat, floor });
        }

        Ok(mine)
    }

    pub fn prop(&self) -> serde_json::Value {
        serde_json::json!({
            "id": self.booking.id,
            "seatId": self.seat.id,
            "seatLabel": self.seat.label,
            "floorId": self.floor.id,
            "floorName": self.floor.name,
            "slot": self.booking.slot,
            "startsAt": self.booking.starts_at,
            "endsAt": self.booking.ends_at,
        })
    }
}

/// Every location, building, floor and seat of one company, loaded once so handlers can map
/// between them without re-querying or leaking another company's records.
///
/// The public lists hold only what is in use. Archived records (removed, but kept for their
/// booking history) are still found by id, so past bookings and reports keep their names.
pub struct CompanyOffice {
    pub locations: Vec<Location>,
    pub buildings: Vec<Building>,
    pub floors: Vec<Floor>,
    pub seats: Vec<Seat>,
    archived: Archived,
}

#[derive(Default)]
struct Archived {
    locations: Vec<Location>,
    buildings: Vec<Building>,
    floors: Vec<Floor>,
    seats: Vec<Seat>,
}

/// Splits records into the ones in use and the archived ones, keeping their order.
fn split<T>(records: Vec<T>, archived_at: impl Fn(&T) -> bool) -> (Vec<T>, Vec<T>) {
    records.into_iter().partition(|record| !archived_at(record))
}

impl CompanyOffice {
    pub async fn load(company_id: u64) -> laravel::Result<CompanyOffice> {
        let locations = Location::query()
            .filter(Location::company_id.eq(company_id))
            .order_by(Location::name)
            .get()
            .await?;

        let buildings = Building::query()
            .filter(Building::location_id.is_in(locations.keys()))
            .order_by(Building::name)
            .get()
            .await?;

        let floors = Floor::query()
            .filter(Floor::building_id.is_in(buildings.keys()))
            .order_by(Floor::level)
            .order_by(Floor::name)
            .get()
            .await?;

        let seats = Seat::query()
            .filter(Seat::floor_id.is_in(floors.keys()))
            .order_by(Seat::label)
            .get()
            .await?;

        let (locations, archived_locations) = split(locations, |location| location.archived_at.is_some());
        let (buildings, archived_buildings) = split(buildings, |building| building.archived_at.is_some());
        let (floors, archived_floors) = split(floors, |floor| floor.archived_at.is_some());
        let (seats, archived_seats) = split(seats, |seat| seat.archived_at.is_some());

        Ok(CompanyOffice {
            locations,
            buildings,
            floors,
            seats,
            archived: Archived {
                locations: archived_locations,
                buildings: archived_buildings,
                floors: archived_floors,
                seats: archived_seats,
            },
        })
    }

    /// A location by id, archived or not.
    pub fn location(&self, id: u64) -> Option<&Location> {
        self.locations
            .iter()
            .chain(&self.archived.locations)
            .find(|location| location.id == id)
    }

    /// A building by id, archived or not.
    pub fn building(&self, id: u64) -> Option<&Building> {
        self.buildings
            .iter()
            .chain(&self.archived.buildings)
            .find(|building| building.id == id)
    }

    /// A floor by id, archived or not.
    pub fn floor(&self, id: u64) -> Option<&Floor> {
        self.floors
            .iter()
            .chain(&self.archived.floors)
            .find(|floor| floor.id == id)
    }

    /// A seat by id, archived or not.
    pub fn seat(&self, id: u64) -> Option<&Seat> {
        self.seats.iter().chain(&self.archived.seats).find(|seat| seat.id == id)
    }

    /// The timezone of the building a seat is in, falling back to `fallback`.
    pub fn timezone_of_seat<'a>(&'a self, seat_id: u64, fallback: &'a str) -> &'a str {
        self.seat(seat_id)
            .and_then(|seat| self.floor(seat.floor_id))
            .and_then(|floor| self.building(floor.building_id))
            .map_or(fallback, |building| building.timezone.as_str())
    }

    /// The timezone a location's day runs on: its first building's, or `fallback` while it has
    /// none. Buildings of one location almost always share it.
    pub fn timezone_of_location<'a>(&'a self, location_id: u64, fallback: &'a str) -> &'a str {
        self.buildings
            .iter()
            .find(|building| building.location_id == location_id)
            .map_or(fallback, |building| building.timezone.as_str())
    }

    pub fn location_of_floor(&self, floor_id: u64) -> Option<&Location> {
        let floor = self.floor(floor_id)?;
        let building = self.building(floor.building_id)?;

        self.location(building.location_id)
    }

    pub fn active_count_by_floor(&self) -> HashMap<u64, u64> {
        let mut counts = HashMap::new();

        for seat in self.seats.iter().filter(|seat| seat.is_active) {
            *counts.entry(seat.floor_id).or_insert(0) += 1;
        }

        counts
    }

    /// How many seat-days the given bookings occupy on each floor. A half-day booking
    /// counts as half a seat, so two halves on one seat add up to one.
    pub fn weighted_count_by_floor(&self, bookings: impl IntoIterator<Item = (u64, f64)>) -> HashMap<u64, f64> {
        let mut counts = HashMap::new();

        for (seat_id, weight) in bookings {
            if let Some(seat) = self.seat(seat_id) {
                *counts.entry(seat.floor_id).or_insert(0.0) += weight;
            }
        }

        counts
    }

    /// The location a member books in: the one they picked, or the company's first location
    /// (by name) when they never picked one or it was deleted.
    pub fn current_location(&self, membership: &Membership) -> Option<&Location> {
        membership
            .location_id
            .and_then(|id| self.locations.iter().find(|location| location.id == id))
            .or_else(|| self.locations.first())
    }

    /// Floors of one location, ordered by building name and then level.
    pub fn floors_in_location(&self, location_id: u64) -> Vec<&Floor> {
        // `self.floors` holds only floors in use, so archived ones drop out here.
        let ids = self.floor_ids_in_location(location_id);
        let mut floors: Vec<&Floor> = self.floors.iter().filter(|floor| ids.contains(&floor.id)).collect();
        floors.sort_by(|a, b| {
            let building = |floor: &Floor| self.building(floor.building_id).map(|building| building.name.clone());
            building(a).cmp(&building(b)).then(a.level.cmp(&b.level))
        });

        floors
    }

    /// Every seat (active, inactive or archived) on the floors of one location.
    pub fn seat_ids_in_location(&self, location_id: u64) -> Vec<u64> {
        let floor_ids = self.floor_ids_in_location(location_id);

        self.seats
            .iter()
            .chain(&self.archived.seats)
            .filter(|seat| floor_ids.contains(&seat.floor_id))
            .map(|seat| seat.id)
            .collect()
    }

    /// Every floor of one location, archived ones included, so reports keep their history.
    pub fn floor_ids_in_location(&self, location_id: u64) -> Vec<u64> {
        let building_ids: Vec<u64> = self
            .buildings
            .iter()
            .chain(&self.archived.buildings)
            .filter(|building| building.location_id == location_id)
            .map(|building| building.id)
            .collect();

        self.floors
            .iter()
            .chain(&self.archived.floors)
            .filter(|floor| building_ids.contains(&floor.building_id))
            .map(|floor| floor.id)
            .collect()
    }
}

/// Rejects a floor from another company with a 404 so its existence never leaks.
pub async fn ensure_floor(current: &CurrentCompany, floor: &Floor) -> laravel::Result<()> {
    laravel::abort_if(floor.archived_at.is_some(), 404)?;
    let building = Building::find_or_fail(floor.building_id).await?;
    let location = Location::find_or_fail(building.location_id).await?;

    laravel::abort_unless(location.company_id == current.company.id, 404)
}

/// Rejects a seat from another company with a 404.
pub async fn ensure_seat(current: &CurrentCompany, seat: &Seat) -> laravel::Result<()> {
    laravel::abort_if(seat.archived_at.is_some(), 404)?;
    laravel::abort_unless(seat.company_id().await? == current.company.id, 404)
}

/// Rejects a booking from another company with a 404.
pub fn ensure_booking(current: &CurrentCompany, booking: &Booking) -> laravel::Result<()> {
    laravel::abort_unless(booking.company_id == current.company.id, 404)
}

/// The first date the company's rules allow, starting from the company's today.
pub fn next_bookable_date(rules: &BookingRules, today: Date) -> Date {
    (0..=rules.max_days_ahead)
        .map(|offset| today.plus(offset.days()))
        .find(|date| Booking::validate_date(*date, today, rules).is_ok())
        .unwrap_or(today)
}

/// One day before `date`, staying put at the first representable date.
pub fn day_before(date: Date) -> Date {
    date.checked_sub(1.days()).unwrap_or(date)
}

/// One day after `date`, staying put at the last representable date.
pub fn day_after(date: Date) -> Date {
    date.checked_add(1.days()).unwrap_or(date)
}

pub fn percent(part: f64, total: f64) -> f64 {
    if total == 0.0 {
        0.0
    } else {
        (part / total * 1000.0).round() / 10.0
    }
}
