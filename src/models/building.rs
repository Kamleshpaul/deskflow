use laravel::model::{BelongsTo, Faker, HasMany, IntoCreate, create, factory, model};
use laravel::time::Timestamp;

use crate::models::{Floor, Location};

#[model]
pub struct Building {
    pub id: u64,
    pub location_id: u64,
    pub name: String,
    pub address: Option<String>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub location: BelongsTo<Location>,
    #[has_many]
    pub floors: HasMany<Floor>,
}

#[factory(Building)]
pub struct BuildingFactory;

impl BuildingFactory {
    fn definition(fake: &mut Faker) -> impl IntoCreate<Building> {
        create!(Building {
            location: Location::factory(),
            name: fake.company(),
            address: Some(fake.street_address()),
        })
    }
}
