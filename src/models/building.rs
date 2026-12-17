use laravel::model::{BelongsTo, Faker, HasMany, IntoCreate, create, factory, model};
use laravel::time::{Timestamp, civil::Date, tz::TimeZone};

use crate::models::{Floor, Location};

#[model]
pub struct Building {
    pub id: u64,
    pub location_id: u64,
    pub name: String,
    pub address: Option<String>,
    /// The IANA timezone the building sits in. Its "today" and every booking's start and end
    /// are worked out here.
    #[default]
    pub timezone: String,
    pub archived_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub location: BelongsTo<Location>,
    #[has_many]
    pub floors: HasMany<Floor>,
}

impl Building {
    /// The building's timezone, falling back to UTC for a name the database doesn't know.
    pub fn time_zone(&self) -> TimeZone {
        zone(&self.timezone)
    }

    /// Today's date in the building.
    pub fn today(&self) -> Date {
        today_in(&self.timezone)
    }
}

/// An IANA timezone by name, falling back to UTC for an unknown one.
pub fn zone(name: &str) -> TimeZone {
    TimeZone::get(name).unwrap_or(TimeZone::UTC)
}

/// Today's date in the named timezone.
pub fn today_in(name: &str) -> Date {
    laravel::now().with_time_zone(zone(name)).date()
}

#[factory(Building)]
pub struct BuildingFactory;

impl BuildingFactory {
    fn definition(fake: &mut Faker) -> impl IntoCreate<Building> {
        create!(Building {
            location: Location::factory(),
            name: fake.company(),
            address: Some(fake.street_address()),
            timezone: "UTC",
        })
    }
}
