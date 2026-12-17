use laravel::model::{BelongsTo, Faker, HasMany, IntoCreate, create, factory, model};
use laravel::time::Timestamp;

use crate::models::{Building, Seat};

#[model]
pub struct Floor {
    pub id: u64,
    pub building_id: u64,
    pub name: String,
    #[default]
    pub level: i64,
    pub plan_path: Option<String>,
    #[default]
    pub plan_width: f64,
    #[default]
    pub plan_height: f64,
    pub archived_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub building: BelongsTo<Building>,
    #[has_many]
    pub seats: HasMany<Seat>,
}

#[factory(Floor)]
pub struct FloorFactory;

impl FloorFactory {
    fn definition(fake: &mut Faker) -> impl IntoCreate<Floor> {
        create!(Floor {
            building: Building::factory(),
            name: fake.word(),
            level: fake.number(0..=5),
            plan_width: 100.0,
            plan_height: 100.0,
        })
    }
}
