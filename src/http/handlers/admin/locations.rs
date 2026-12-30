use laravel::db;
use laravel::inertia::{self, Page, props};
use laravel::model::{create, update};
use laravel::prelude::*;
use serde_json::json;

use crate::http::handlers::admin::scope::{self, Removal};
use crate::http::middleware::CurrentCompany;
use crate::models::{Building, Location, Room, Seat};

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
        .with_count(Building::rooms.query(|rooms| rooms.filter(Room::archived_at.is_null())))
        .order_by(Building::name)
        .get()
        .await?;

    let rooms = Room::query()
        .filter(Room::building_id.is_in(buildings.keys()) & Room::archived_at.is_null())
        .with_count(Room::seats.query(|seats| seats.filter(Seat::archived_at.is_null())))
        .order_by(Room::level)
        .get()
        .await?;

    let locations: Vec<_> = locations
        .iter()
        .map(|location| {
            let buildings: Vec<_> = buildings
                .iter()
                .filter(|building| building.location_id == location.id)
                .map(|building| {
                    let rooms: Vec<_> = rooms
                        .iter()
                        .filter(|room| room.building_id == building.id)
                        .map(|room| {
                            json!({
                                "id": room.id,
                                "name": room.name,
                                "level": room.level,
                                "seatCount": room.seats.count(),
                                "hasPlan": room.plan_path.is_some(),
                            })
                        })
                        .collect();

                    json!({
                        "id": building.id,
                        "name": building.name,
                        "address": building.address,
                        "timezone": building.timezone,
                        "rooms": rooms,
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

    let (removal, plans) = db::transaction(async |_| -> laravel::Result<_> {
        let building_ids = Building::query()
            .filter(Building::location_id.eq(location.id))
            .pluck(Building::id)
            .await?;
        let room_ids = scope::room_ids_in_buildings(&building_ids).await?;
        let removal = scope::removal_for_rooms(&room_ids).await?;
        let mut plans = Vec::new();

        match removal {
            Removal::Blocked => {}
            Removal::Archived => {
                scope::archive_buildings(&building_ids).await?;
                update!(location {
                    archived_at: laravel::now()
                })
                .await?;
            }
            Removal::Deleted => {
                plans = scope::plan_paths(&room_ids).await?;
                location.clone().delete().await?;
            }
        }

        Ok((removal, plans))
    })
    .await?;

    if removal == Removal::Blocked {
        inertia::flash("error", removal.message("This location"))?;
        return Ok(redirect!(index));
    }

    scope::delete_plans(&plans).await?;

    inertia::flash("success", removal.message("Location"))?;

    Ok(redirect!(index))
}
