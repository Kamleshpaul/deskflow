use laravel::inertia::{self, Page, props};
use laravel::model::{create, update};
use laravel::prelude::*;
use serde_json::json;

use crate::http::handlers::admin::scope;
use crate::http::middleware::CurrentCompany;
use crate::models::{Building, Floor, Location};

pub mod floors;

#[laravel::input(fills = Building)]
#[validate(authenticated)]
pub struct BuildingInput {
    #[validate(required, max_length(255))]
    pub name: String,
    #[validate(max_length(255))]
    pub address: Option<String>,
}

impl BuildingInput {
    fn address(&self) -> Option<&str> {
        self.address
            .as_deref()
            .map(str::trim)
            .filter(|address| !address.is_empty())
    }
}

pub async fn index(current: CurrentCompany, location: Location) -> laravel::Result<Page> {
    scope::ensure_location(&current, &location)?;

    let buildings = Building::query()
        .filter(Building::location_id.eq(location.id))
        .with_count(Building::floors)
        .order_by(Building::name)
        .get()
        .await?;

    let buildings: Vec<_> = buildings
        .iter()
        .map(|building| {
            json!({
                "id": building.id,
                "name": building.name,
                "address": building.address,
                "floorCount": building.floors.count(),
            })
        })
        .collect();

    Ok(inertia::render(
        "Admin/Locations/Buildings/Index",
        props! {
            location => json!({ "id": location.id, "name": location.name }),
            buildings,
        },
    ))
}

pub async fn create(current: CurrentCompany, location: Location) -> laravel::Result<Page> {
    scope::ensure_location(&current, &location)?;

    Ok(inertia::render(
        "Admin/Locations/Buildings/Form",
        props! {
            location => json!({ "id": location.id, "name": location.name }),
            building => json!(null),
        },
    ))
}

pub async fn store(
    current: CurrentCompany,
    location: Location,
    Valid(form): Valid<BuildingInput>,
) -> laravel::Result<Redirect> {
    scope::ensure_location(&current, &location)?;

    let building = create!(Building {
        location: &location,
        name: &form.name,
        address: form.address(),
    })
    .await?;

    // A building needs a floor before anyone can book in it.
    inertia::flash("success", "Building created. Now add its first floor.")?;

    Ok(Redirect::to(format!(
        "/admin/locations/{}/buildings/{}/floors/create",
        location.id, building.id
    )))
}

pub async fn edit(current: CurrentCompany, location: Location, building: Building) -> laravel::Result<Page> {
    scope::ensure_location(&current, &location)?;
    scope::ensure_building(&location, &building)?;

    Ok(inertia::render(
        "Admin/Locations/Buildings/Form",
        props! {
            location => json!({ "id": location.id, "name": location.name }),
            building => json!({
                "id": building.id,
                "name": building.name,
                "address": building.address,
            }),
        },
    ))
}

pub async fn update(
    current: CurrentCompany,
    location: Location,
    mut building: Building,
    Valid(form): Valid<BuildingInput>,
) -> laravel::Result<Redirect> {
    scope::ensure_location(&current, &location)?;
    scope::ensure_building(&location, &building)?;

    update!(building {
        name: &form.name,
        address: form.address(),
    })
    .await?;

    inertia::flash("success", "Building updated.")?;

    Ok(redirect!(index, location = &location))
}

pub async fn destroy(current: CurrentCompany, location: Location, building: Building) -> laravel::Result<Redirect> {
    scope::ensure_location(&current, &location)?;
    scope::ensure_building(&location, &building)?;

    let floor_ids = Floor::query()
        .filter(Floor::building_id.eq(building.id))
        .pluck(Floor::id)
        .await?;

    if scope::floors_have_upcoming_bookings(&floor_ids, current.today()).await? {
        inertia::flash(
            "error",
            "This building still has upcoming bookings. Cancel them before deleting it.",
        )?;

        return Ok(redirect!(index, location = &location));
    }

    building.delete().await?;

    inertia::flash("success", "Building deleted.")?;

    Ok(redirect!(index, location = &location))
}
