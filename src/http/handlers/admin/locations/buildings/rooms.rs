use laravel::db;
use laravel::inertia::{self, Page, props};
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::storage;
use serde_json::json;

use crate::http::handlers::admin::scope::{self, Removal};
use crate::http::middleware::CurrentCompany;
use crate::models::{Building, Location, Room, Seat};

#[laravel::input(fills = Room)]
#[validate(authenticated)]
pub struct RoomInput {
    #[validate(required, max_length(255))]
    pub name: String,
    #[validate(required, min_value(-100), max_value(1000))]
    pub level: i64,
}

pub async fn index(current: CurrentCompany, location: Location, building: Building) -> laravel::Result<Page> {
    scope::ensure_location(&current, &location)?;
    scope::ensure_building(&location, &building)?;

    let rooms = Room::query()
        .filter(Room::building_id.eq(building.id) & Room::archived_at.is_null())
        .with_count(Room::seats.query(|seats| seats.filter(Seat::archived_at.is_null())))
        .order_by(Room::level)
        .order_by(Room::id)
        .get()
        .await?;

    let rooms: Vec<_> = rooms
        .iter()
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

    Ok(inertia::render(
        "Admin/Locations/Buildings/Rooms/Index",
        props! {
            location => json!({ "id": location.id, "name": location.name }),
            building => json!({ "id": building.id, "name": building.name }),
            rooms,
        },
    ))
}

pub async fn create(current: CurrentCompany, location: Location, building: Building) -> laravel::Result<Page> {
    scope::ensure_location(&current, &location)?;
    scope::ensure_building(&location, &building)?;

    Ok(inertia::render(
        "Admin/Locations/Buildings/Rooms/Form",
        props! {
            location => json!({ "id": location.id, "name": location.name }),
            building => json!({ "id": building.id, "name": building.name }),
            room => json!(null),
            planUrl => json!(null),
        },
    ))
}

pub async fn store(
    current: CurrentCompany,
    location: Location,
    building: Building,
    Valid(form): Valid<RoomInput>,
) -> laravel::Result<Redirect> {
    scope::ensure_location(&current, &location)?;
    scope::ensure_building(&location, &building)?;

    let room = create!(Room {
        building: &building,
        name: &form.name,
        level: form.level,
    })
    .await?;

    // Seats are what people book, so go straight to laying them out.
    inertia::flash("success", "Room created. Now place its seats.")?;

    Ok(Redirect::to(format!("/admin/rooms/{}/seats", room.id)))
}

pub async fn edit(
    current: CurrentCompany,
    location: Location,
    building: Building,
    room: Room,
) -> laravel::Result<Page> {
    scope::ensure_location(&current, &location)?;
    scope::ensure_building(&location, &building)?;
    scope::ensure_room(&building, &room)?;

    let plan_url = match &room.plan_path {
        Some(path) => Some(storage::disk("public")?.url(path).await?),
        None => None,
    };

    Ok(inertia::render(
        "Admin/Locations/Buildings/Rooms/Form",
        props! {
            location => json!({ "id": location.id, "name": location.name }),
            building => json!({ "id": building.id, "name": building.name }),
            room => json!({
                "id": room.id,
                "name": room.name,
                "level": room.level,
                "planWidth": room.plan_width,
                "planHeight": room.plan_height,
                "hasPlan": room.plan_path.is_some(),
            }),
            planUrl => plan_url,
        },
    ))
}

pub async fn update(
    current: CurrentCompany,
    location: Location,
    building: Building,
    mut room: Room,
    Valid(form): Valid<RoomInput>,
) -> laravel::Result<Redirect> {
    scope::ensure_location(&current, &location)?;
    scope::ensure_building(&location, &building)?;
    scope::ensure_room(&building, &room)?;

    update!(room {
        name: &form.name,
        level: form.level,
    })
    .await?;

    inertia::flash("success", "Room updated.")?;

    Ok(redirect!(index, location = &location, building = &building))
}

pub async fn destroy(
    current: CurrentCompany,
    location: Location,
    building: Building,
    room: Room,
) -> laravel::Result<Redirect> {
    scope::ensure_location(&current, &location)?;
    scope::ensure_building(&location, &building)?;
    scope::ensure_room(&building, &room)?;

    let removal = db::transaction(async |_| -> laravel::Result<_> {
        let removal = scope::removal_for_rooms(&[room.id]).await?;

        match removal {
            Removal::Blocked => {}
            Removal::Archived => scope::archive_rooms(&[room.id]).await?,
            Removal::Deleted => room.clone().delete().await?,
        }

        Ok(removal)
    })
    .await?;

    if removal == Removal::Blocked {
        inertia::flash("error", removal.message("This room"))?;
        return Ok(redirect!(index, location = &location, building = &building));
    }

    // The plan image stays with an archived room; only a deleted one gives it up.
    if removal == Removal::Deleted
        && let Some(path) = &room.plan_path
    {
        storage::disk("public")?.delete(path).await?;
    }

    inertia::flash("success", removal.message("Room"))?;

    Ok(redirect!(index, location = &location, building = &building))
}
