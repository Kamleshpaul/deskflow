use laravel::inertia::{self, Page, props};
use laravel::model::{create, update};
use laravel::prelude::*;
use serde_json::json;

use crate::http::handlers::admin::scope::{self, Removal};
use crate::http::middleware::CurrentCompany;
use crate::models::{Building, Floor, Location, Seat};

pub mod buildings;

#[laravel::input(fills = Location)]
#[validate(authenticated)]
pub struct LocationInput {
    #[validate(required, max_length(255))]
    pub name: String,
    #[validate(max_length(255))]
    pub address: Option<String>,
}

impl LocationInput {
    fn address(&self) -> Option<&str> {
        self.address
            .as_deref()
            .map(str::trim)
            .filter(|address| !address.is_empty())
    }
}

pub async fn index(current: CurrentCompany) -> laravel::Result<Page> {
    let locations = Location::query()
        .filter(Location::company_id.eq(current.company.id) & Location::archived_at.is_null())
        .order_by(Location::name)
        .get()
        .await?;

    let buildings = Building::query()
        .filter(Building::location_id.is_in(locations.keys()) & Building::archived_at.is_null())
        .with_count(Building::floors.query(|floors| floors.filter(Floor::archived_at.is_null())))
        .order_by(Building::name)
        .get()
        .await?;

    let floors = Floor::query()
        .filter(Floor::building_id.is_in(buildings.keys()) & Floor::archived_at.is_null())
        .with_count(Floor::seats.query(|seats| seats.filter(Seat::archived_at.is_null())))
        .order_by(Floor::level)
        .get()
        .await?;

    let locations: Vec<_> = locations
        .iter()
        .map(|location| {
            let buildings: Vec<_> = buildings
                .iter()
                .filter(|building| building.location_id == location.id)
                .map(|building| {
                    let floors: Vec<_> = floors
                        .iter()
                        .filter(|floor| floor.building_id == building.id)
                        .map(|floor| {
                            json!({
                                "id": floor.id,
                                "name": floor.name,
                                "level": floor.level,
                                "seatCount": floor.seats.count(),
                                "hasPlan": floor.plan_path.is_some(),
                            })
                        })
                        .collect();

                    json!({
                        "id": building.id,
                        "name": building.name,
                        "address": building.address,
                        "timezone": building.timezone,
                        "floors": floors,
                    })
                })
                .collect();

            json!({
                "id": location.id,
                "name": location.name,
                "address": location.address,
                "buildings": buildings,
            })
        })
        .collect();

    Ok(inertia::render("Admin/Locations/Index", props! { locations }))
}

pub async fn create() -> Page {
    inertia::render("Admin/Locations/Form", props! { location => json!(null) })
}

pub async fn store(current: CurrentCompany, Valid(form): Valid<LocationInput>) -> laravel::Result<Redirect> {
    let location = create!(Location {
        company: &current.company,
        name: &form.name,
        address: form.address(),
    })
    .await?;

    // Walk the admin through setup: an office needs a building next.
    inertia::flash("success", "Location created. Now add its first building.")?;

    Ok(Redirect::to(format!(
        "/admin/locations/{}/buildings/create",
        location.id
    )))
}

pub async fn edit(current: CurrentCompany, location: Location) -> laravel::Result<Page> {
    scope::ensure_location(&current, &location)?;

    Ok(inertia::render(
        "Admin/Locations/Form",
        props! {
            location => json!({
                "id": location.id,
                "name": location.name,
                "address": location.address,
            }),
        },
    ))
}

pub async fn update(
    current: CurrentCompany,
    mut location: Location,
    Valid(form): Valid<LocationInput>,
) -> laravel::Result<Redirect> {
    scope::ensure_location(&current, &location)?;

    update!(location {
        name: &form.name,
        address: form.address(),
    })
    .await?;

    inertia::flash("success", "Location updated.")?;

    Ok(redirect!(index))
}

pub async fn destroy(current: CurrentCompany, mut location: Location) -> laravel::Result<Redirect> {
    scope::ensure_location(&current, &location)?;

    let building_ids = Building::query()
        .filter(Building::location_id.eq(location.id))
        .pluck(Building::id)
        .await?;
    let floor_ids = scope::floor_ids_in_buildings(&building_ids).await?;
    let removal = scope::removal_for_floors(&floor_ids).await?;

    match removal {
        Removal::Blocked => {
            inertia::flash("error", removal.message("This location"))?;
            return Ok(redirect!(index));
        }
        Removal::Archived => {
            scope::archive_buildings(&building_ids).await?;
            update!(location {
                archived_at: laravel::now()
            })
            .await?;
        }
        Removal::Deleted => location.delete().await?,
    }

    inertia::flash("success", removal.message("Location"))?;

    Ok(redirect!(index))
}
