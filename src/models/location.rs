use laravel::model::{BelongsTo, Faker, HasMany, IntoCreate, create, factory, model};
use laravel::time::Timestamp;

use crate::models::{Building, Company};

#[model]
pub struct Location {
    pub id: u64,
    pub company_id: u64,
    pub name: String,
    pub address: Option<String>,
    #[default]
    pub timezone: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub company: BelongsTo<Company>,
    #[has_many]
    pub buildings: HasMany<Building>,
}

#[factory(Location)]
pub struct LocationFactory;

impl LocationFactory {
    fn definition(fake: &mut Faker) -> impl IntoCreate<Location> {
        create!(Location {
            company: Company::factory(),
            name: fake.city(),
            address: Some(fake.street_address()),
            timezone: "UTC",
        })
    }
}
