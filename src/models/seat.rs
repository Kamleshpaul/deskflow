use laravel::Enum;
use laravel::db::Json;
use laravel::model::{BelongsTo, Faker, HasMany, IntoCreate, create, factory, model};
use laravel::time::Timestamp;
use serde::{Deserialize, Serialize};

use crate::models::{Booking, Building, FavoriteSeat, Floor, Location};

#[model]
pub struct Seat {
    pub id: u64,
    pub floor_id: u64,
    pub label: String,
    #[default]
    pub kind: SeatKind,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    #[default]
    pub rotation: f64,
    #[default]
    pub amenities: Json<Vec<String>>,
    #[default]
    pub is_active: bool,
    pub archived_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub floor: BelongsTo<Floor>,
    #[has_many]
    pub bookings: HasMany<Booking>,
    #[has_many]
    pub favorite_seats: HasMany<FavoriteSeat>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Enum)]
#[serde(rename_all = "snake_case")]
pub enum SeatKind {
    Desk,
    Standing,
    Room,
}

impl Seat {
    /// The company that owns this seat, walking up floor → building → location.
    pub async fn company_id(&self) -> laravel::Result<u64> {
        let floor = Floor::find_or_fail(self.floor_id).await?;
        let building = Building::find_or_fail(floor.building_id).await?;
        let location = Location::find_or_fail(building.location_id).await?;

        Ok(location.company_id)
    }

    /// The IANA timezone of the building this seat is in.
    pub async fn timezone(&self) -> laravel::Result<String> {
        let floor = Floor::find_or_fail(self.floor_id).await?;
        let building = Building::find_or_fail(floor.building_id).await?;

        Ok(building.timezone)
    }

    /// Every active seat in the company, walking location → building → floor.
    pub async fn active_for_company(company_id: u64) -> laravel::Result<Vec<Seat>> {
        let location_ids = Location::query()
            .filter(Location::company_id.eq(company_id) & Location::archived_at.is_null())
            .pluck(Location::id)
            .await?;

        let building_ids = Building::query()
            .filter(Building::location_id.is_in(&location_ids) & Building::archived_at.is_null())
            .pluck(Building::id)
            .await?;

        let floor_ids = Floor::query()
            .filter(Floor::building_id.is_in(&building_ids) & Floor::archived_at.is_null())
            .pluck(Floor::id)
            .await?;

        Seat::query()
            .filter(Seat::floor_id.is_in(&floor_ids) & Seat::is_active.eq(true) & Seat::archived_at.is_null())
            .get()
            .await
    }
}

#[factory(Seat)]
pub struct SeatFactory;

impl SeatFactory {
    fn definition(fake: &mut Faker) -> impl IntoCreate<Seat> {
        create!(Seat {
            floor: Floor::factory(),
            label: format!("S-{}", fake.unique().alphanumeric(4)),
            kind: SeatKind::Desk,
            x: fake.float(0.0..90.0),
            y: fake.float(0.0..90.0),
            w: 8.0,
            h: 6.0,
            rotation: 0.0,
            amenities: Json(Vec::new()),
            is_active: true,
        })
    }

    pub fn inactive(self) -> Self {
        self.state(|seat, _| seat.is_active(false))
    }
}
