use laravel::Enum;
use laravel::db::Json;
use laravel::model::{BelongsTo, Faker, HasMany, IntoCreate, create, factory, model};
use laravel::time::Timestamp;
use serde::{Deserialize, Serialize};

use crate::models::{Booking, Building, Floor, Location};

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
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub floor: BelongsTo<Floor>,
    #[has_many]
    pub bookings: HasMany<Booking>,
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
