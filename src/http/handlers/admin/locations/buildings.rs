use laravel::db;
use laravel::inertia::{self, Page, props};
use laravel::model::{create, update};
use laravel::prelude::*;
use serde_json::json;

use crate::http::handlers::admin::scope::{self, Removal};
use crate::http::middleware::CurrentCompany;
use crate::models::{Booking, Building, Location, Room};

pub mod rooms;

#[laravel::input(fills = Building)]
#[validate(authenticated)]
pub struct BuildingInput {
    #[validate(required, max_length(255))]
    pub name: String,
    #[validate(max_length(255))]
    pub address: Option<String>,
    #[validate(required, timezone)]
    pub timezone: String,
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
        .filter(Building::location_id.eq(location.id) & Building::archived_at.is_null())
        .with_count(Building::rooms.query(|rooms| rooms.filter(Room::archived_at.is_null())))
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
                "timezone": building.timezone,
                "roomCount": building.rooms.count(),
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
            defaultTimezone => default_timezone(&current, &location).await?,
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
        timezone: &form.timezone,
    })
    .await?;

    // A building needs a room before anyone can book in it.
    inertia::flash("success", "Building created. Now add its first room.")?;

    Ok(Redirect::to(format!(
        "/admin/locations/{}/buildings/{}/rooms/create",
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
                "timezone": building.timezone,
            }),
            defaultTimezone => building.timezone.clone(),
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

    let moved_timezone = building.timezone != form.timezone;

    db::transaction(async |_| {
        update!(building {
            name: &form.name,
            address: form.address(),
            timezone: &form.timezone,
        })
        .await?;

        if moved_timezone {
            Booking::recompute_windows(&building).await?;
        }

        Ok(())
    })
    .await?;

    inertia::flash("success", "Building updated.")?;

    Ok(redirect!(index, location = &location))
}

pub async fn destroy(current: CurrentCompany, location: Location, building: Building) -> laravel::Result<Redirect> {
    scope::ensure_location(&current, &location)?;
    scope::ensure_building(&location, &building)?;

    let (removal, plans) = db::transaction(async |_| -> laravel::Result<_> {
        let room_ids = scope::room_ids_in_buildings(&[building.id]).await?;
        let removal = scope::removal_for_rooms(&room_ids).await?;
        let mut plans = Vec::new();

        match removal {
            Removal::Blocked => {}
            Removal::Archived => scope::archive_buildings(&[building.id]).await?,
            Removal::Deleted => {
                plans = scope::plan_paths(&room_ids).await?;
                building.clone().delete().await?;
            }
        }

        Ok((removal, plans))
    })
    .await?;

    if removal == Removal::Blocked {
        inertia::flash("error", removal.message("This building"))?;
        return Ok(redirect!(index, location = &location));
    }

    scope::delete_plans(&plans).await?;

    inertia::flash("success", removal.message("Building"))?;

    Ok(redirect!(index, location = &location))
}

/// A new building most likely shares its location's timezone; the company's is the fallback.
async fn default_timezone(current: &CurrentCompany, location: &Location) -> laravel::Result<String> {
    let sibling = Building::query()
        .filter(Building::location_id.eq(location.id) & Building::archived_at.is_null())
        .order_by(Building::id)
        .first()
        .await?;

    Ok(sibling.map_or_else(|| current.company.timezone.clone(), |building| building.timezone))
}
