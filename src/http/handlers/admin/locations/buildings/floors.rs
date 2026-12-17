use laravel::inertia::{self, Page, props};
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::storage;
use serde_json::json;

use crate::http::handlers::admin::scope::{self, Removal};
use crate::http::middleware::CurrentCompany;
use crate::models::{Building, Floor, Location, Seat};

#[laravel::input(fills = Floor)]
#[validate(authenticated)]
pub struct FloorInput {
    #[validate(required, max_length(255))]
    pub name: String,
    #[validate(required, min_value(-100), max_value(1000))]
    pub level: i64,
}

pub async fn index(current: CurrentCompany, location: Location, building: Building) -> laravel::Result<Page> {
    scope::ensure_location(&current, &location)?;
    scope::ensure_building(&location, &building)?;

    let floors = Floor::query()
        .filter(Floor::building_id.eq(building.id) & Floor::archived_at.is_null())
        .with_count(Floor::seats.query(|seats| seats.filter(Seat::archived_at.is_null())))
        .order_by(Floor::level)
        .order_by(Floor::id)
        .get()
        .await?;

    let floors: Vec<_> = floors
        .iter()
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

    Ok(inertia::render(
        "Admin/Locations/Buildings/Floors/Index",
        props! {
            location => json!({ "id": location.id, "name": location.name }),
            building => json!({ "id": building.id, "name": building.name }),
            floors,
        },
    ))
}

pub async fn create(current: CurrentCompany, location: Location, building: Building) -> laravel::Result<Page> {
    scope::ensure_location(&current, &location)?;
    scope::ensure_building(&location, &building)?;

    Ok(inertia::render(
        "Admin/Locations/Buildings/Floors/Form",
        props! {
            location => json!({ "id": location.id, "name": location.name }),
            building => json!({ "id": building.id, "name": building.name }),
            floor => json!(null),
            planUrl => json!(null),
        },
    ))
}

pub async fn store(
    current: CurrentCompany,
    location: Location,
    building: Building,
    Valid(form): Valid<FloorInput>,
) -> laravel::Result<Redirect> {
    scope::ensure_location(&current, &location)?;
    scope::ensure_building(&location, &building)?;

    let floor = create!(Floor {
        building: &building,
        name: &form.name,
        level: form.level,
    })
    .await?;

    // Seats are what people book, so go straight to laying them out.
    inertia::flash("success", "Floor created. Now place its seats.")?;

    Ok(Redirect::to(format!("/admin/floors/{}/seats", floor.id)))
}

pub async fn edit(
    current: CurrentCompany,
    location: Location,
    building: Building,
    floor: Floor,
) -> laravel::Result<Page> {
    scope::ensure_location(&current, &location)?;
    scope::ensure_building(&location, &building)?;
    scope::ensure_floor(&building, &floor)?;

    let plan_url = match &floor.plan_path {
        Some(path) => Some(storage::disk("public")?.url(path).await?),
        None => None,
    };

    Ok(inertia::render(
        "Admin/Locations/Buildings/Floors/Form",
        props! {
            location => json!({ "id": location.id, "name": location.name }),
            building => json!({ "id": building.id, "name": building.name }),
            floor => json!({
                "id": floor.id,
                "name": floor.name,
                "level": floor.level,
                "planWidth": floor.plan_width,
                "planHeight": floor.plan_height,
                "hasPlan": floor.plan_path.is_some(),
            }),
            planUrl => plan_url,
        },
    ))
}

pub async fn update(
    current: CurrentCompany,
    location: Location,
    building: Building,
    mut floor: Floor,
    Valid(form): Valid<FloorInput>,
) -> laravel::Result<Redirect> {
    scope::ensure_location(&current, &location)?;
    scope::ensure_building(&location, &building)?;
    scope::ensure_floor(&building, &floor)?;

    update!(floor {
        name: &form.name,
        level: form.level,
    })
    .await?;

    inertia::flash("success", "Floor updated.")?;

    Ok(redirect!(index, location = &location, building = &building))
}

pub async fn destroy(
    current: CurrentCompany,
    location: Location,
    building: Building,
    floor: Floor,
) -> laravel::Result<Redirect> {
    scope::ensure_location(&current, &location)?;
    scope::ensure_building(&location, &building)?;
    scope::ensure_floor(&building, &floor)?;

    let removal = scope::removal_for_floors(&[floor.id]).await?;

    match removal {
        Removal::Blocked => {
            inertia::flash("error", removal.message("This floor"))?;
            return Ok(redirect!(index, location = &location, building = &building));
        }
        // The plan image stays with an archived floor; only a deleted one gives it up.
        Removal::Archived => scope::archive_floors(&[floor.id]).await?,
        Removal::Deleted => {
            let plan_path = floor.plan_path.clone();

            floor.delete().await?;

            if let Some(path) = plan_path {
                storage::disk("public")?.delete(&path).await?;
            }
        }
    }

    inertia::flash("success", removal.message("Floor"))?;

    Ok(redirect!(index, location = &location, building = &building))
}
