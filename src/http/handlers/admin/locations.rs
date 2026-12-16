use laravel::inertia::{self, Page, props};
use laravel::model::{create, update};
use laravel::prelude::*;
use serde_json::json;

use crate::http::handlers::admin::scope;
use crate::http::middleware::CurrentCompany;
use crate::models::{Building, Floor, Location};

pub mod buildings;

#[laravel::input(fills = Location)]
#[validate(authenticated)]
pub struct LocationInput {
    #[validate(required, max_length(255))]
    pub name: String,
    #[validate(max_length(255))]
    pub address: Option<String>,
    #[validate(required, timezone)]
    pub timezone: String,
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
        .filter(Location::company_id.eq(current.company.id))
        .order_by(Location::name)
        .get()
        .await?;

    let buildings = Building::query()
        .filter(Building::location_id.is_in(locations.keys()))
        .with_count(Building::floors)
        .order_by(Building::name)
        .get()
        .await?;

    let floors = Floor::query()
        .filter(Floor::building_id.is_in(buildings.keys()))
        .with_count(Floor::seats)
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
                        "floors": floors,
                    })
                })
                .collect();

            json!({
                "id": location.id,
                "name": location.name,
                "address": location.address,
                "timezone": location.timezone,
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
        timezone: &form.timezone,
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
                "timezone": location.timezone,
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
        timezone: &form.timezone,
    })
    .await?;

    inertia::flash("success", "Location updated.")?;

    Ok(redirect!(index))
}

pub async fn destroy(current: CurrentCompany, location: Location) -> laravel::Result<Redirect> {
    scope::ensure_location(&current, &location)?;

    let building_ids = Building::query()
        .filter(Building::location_id.eq(location.id))
        .pluck(Building::id)
        .await?;
    let floor_ids = Floor::query()
        .filter(Floor::building_id.is_in(&building_ids))
        .pluck(Floor::id)
        .await?;

    if scope::floors_have_upcoming_bookings(&floor_ids, current.today()).await? {
        inertia::flash(
            "error",
            "This location still has upcoming bookings. Cancel them before deleting it.",
        )?;

        return Ok(redirect!(index));
    }

    location.delete().await?;

    inertia::flash("success", "Location deleted.")?;

    Ok(redirect!(index))
}
