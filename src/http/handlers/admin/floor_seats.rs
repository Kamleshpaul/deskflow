use std::collections::{HashMap, HashSet};

use laravel::db::{self, Json};
use laravel::inertia::{self, Page, props};
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::storage;
use laravel::validation::InvalidInput;
use serde::{Deserialize, Deserializer};
use serde_json::json;

use crate::events::SeatLayoutUpdated;
use crate::http::handlers::admin::scope;
use crate::http::middleware::CurrentCompany;
use crate::models::{Building, Floor, Location, Seat, SeatKind};

#[laravel::input]
#[validate(authenticated)]
pub struct SaveSeats {
    #[validate(max_items(1000))]
    pub seats: Vec<SeatInput>,
}

#[laravel::input]
pub struct SeatInput {
    pub id: Option<SeatId>,
    #[validate(required, max_length(20))]
    pub label: String,
    #[validate(one_of("desk", "standing", "room"))]
    pub kind: SeatKind,
    #[validate(min_value(0), max_value(100))]
    pub x: f64,
    #[validate(min_value(0), max_value(100))]
    pub y: f64,
    #[validate(min_value(1), max_value(100))]
    pub w: f64,
    #[validate(min_value(1), max_value(100))]
    pub h: f64,
    #[validate(min_value(0), max_value(360))]
    pub rotation: f64,
    #[serde(default)]
    #[validate(max_items(10), each(one_of("monitor", "dock", "standing", "window")))]
    pub amenities: Vec<String>,
    #[serde(default = "default_active")]
    pub is_active: bool,
}

impl SeatInput {
    fn existing_id(&self) -> Option<u64> {
        self.id.as_ref().and_then(SeatId::existing)
    }
}

fn default_active() -> bool {
    true
}

/// A seat id from the builder: a database id for saved seats, or the client's temporary string id
/// for seats created in this session.
#[derive(Clone, Debug, Newtype)]
pub struct SeatId(String);

impl SeatId {
    fn existing(&self) -> Option<u64> {
        if self.0.chars().all(|character| character.is_ascii_digit()) {
            self.0.parse().ok()
        } else {
            None
        }
    }
}

impl<'de> Deserialize<'de> for SeatId {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        let value = serde_json::Value::deserialize(deserializer)?;

        Ok(SeatId(match value {
            serde_json::Value::String(text) => text,
            other => other.to_string(),
        }))
    }
}

pub async fn edit(current: CurrentCompany, floor: Floor) -> laravel::Result<Page> {
    scope::ensure_floor_company(&current, &floor).await?;

    let building = Building::find_or_fail(floor.building_id).await?;
    let location = Location::find_or_fail(building.location_id).await?;

    let seats = Seat::query()
        .filter(Seat::floor_id.eq(floor.id) & Seat::archived_at.is_null())
        .order_by(Seat::id)
        .get()
        .await?;

    let layout_version = format!(
        "{}-{}-{}",
        seats.len(),
        seats.iter().filter(|seat| seat.is_active).count(),
        seats.iter().map(|seat| seat.id).max().unwrap_or(0)
    );

    let seats: Vec<_> = seats
        .iter()
        .map(|seat| {
            json!({
                "id": seat.id,
                "label": seat.label,
                "kind": seat.kind,
                "x": seat.x,
                "y": seat.y,
                "w": seat.w,
                "h": seat.h,
                "rotation": seat.rotation,
                "amenities": seat.amenities.0,
                "is_active": seat.is_active,
            })
        })
        .collect();

    let plan_url = match &floor.plan_path {
        Some(path) => Some(storage::disk("public")?.url(path).await?),
        None => None,
    };

    Ok(inertia::render(
        "Admin/Floors/Seats",
        props! {
            location => json!({ "id": location.id, "name": location.name }),
            building => json!({ "id": building.id, "name": building.name }),
            floor => json!({
                "id": floor.id,
                "name": floor.name,
                "planWidth": floor.plan_width,
                "planHeight": floor.plan_height,
            }),
            planUrl => plan_url,
            seats,
            layoutVersion => layout_version,
        },
    ))
}

pub async fn update(current: CurrentCompany, floor: Floor, Valid(form): Valid<SaveSeats>) -> laravel::Result<Redirect> {
    scope::ensure_floor_company(&current, &floor).await?;

    let deactivated = db::transaction_with_attempts(3, async |_| -> laravel::Result<usize> {
        let existing = Seat::query()
            .filter(Seat::floor_id.eq(floor.id) & Seat::archived_at.is_null())
            .get()
            .await?;
        let by_id: HashMap<u64, Seat> = existing.iter().map(|seat| (seat.id, seat.clone())).collect();

        let mut errors = InvalidInput::new();
        let mut payload_ids = HashSet::new();
        let mut labels = HashSet::new();

        for (position, seat) in form.seats.iter().enumerate() {
            if let Some(id) = seat.existing_id() {
                if !by_id.contains_key(&id) {
                    errors.add(
                        format!("seats.{position}.id"),
                        "This seat does not belong to this floor.",
                    );
                }
                if !payload_ids.insert(id) {
                    errors.add(format!("seats.{position}.id"), "This seat appears more than once.");
                }
            }

            if !labels.insert(seat.label.trim().to_lowercase()) {
                errors.add(
                    format!("seats.{position}.label"),
                    "Seat labels must be unique on a floor.",
                );
            }
        }

        let removed: Vec<Seat> = existing
            .into_iter()
            .filter(|seat| !payload_ids.contains(&seat.id))
            .collect();

        // A removed seat with a booking still to come stays, deactivated. One with only past
        // bookings is archived so history and reports keep it. "Still to come" compares exact
        // moments, so it is right in every timezone.
        let mut deactivate = HashSet::new();
        let mut archive = HashSet::new();
        for seat in &removed {
            if scope::seats_have_upcoming_bookings(&[seat.id]).await? {
                deactivate.insert(seat.id);
            } else if scope::seats_have_history(&[seat.id]).await? {
                archive.insert(seat.id);
            }
        }

        for seat in &removed {
            if deactivate.contains(&seat.id) && labels.contains(&seat.label.trim().to_lowercase()) {
                errors.add(
                    "seats",
                    format!(
                        "Seat {} has an upcoming booking and must be kept, so the new seat reusing its label needs another name.",
                        seat.label
                    ),
                );
            }
        }

        if !errors.is_empty() {
            return Err(errors.into());
        }

        for seat in &form.seats {
            let amenities = Json(seat.amenities.clone());

            match seat.existing_id() {
                Some(id) => {
                    let mut saved = by_id.get(&id).cloned().expect("existing ids are checked above");
                    update!(saved {
                        label: &seat.label,
                        kind: seat.kind,
                        x: seat.x,
                        y: seat.y,
                        w: seat.w,
                        h: seat.h,
                        rotation: seat.rotation,
                        amenities: amenities.clone(),
                        is_active: seat.is_active,
                    })
                    .await?;
                }
                None => {
                    create!(Seat {
                        floor: &floor,
                        label: &seat.label,
                        kind: seat.kind,
                        x: seat.x,
                        y: seat.y,
                        w: seat.w,
                        h: seat.h,
                        rotation: seat.rotation,
                        amenities: amenities.clone(),
                        is_active: seat.is_active,
                    })
                    .await?;
                }
            }
        }

        for mut seat in removed {
            if deactivate.contains(&seat.id) {
                update!(seat { is_active: false }).await?;
            } else if archive.contains(&seat.id) {
                update!(seat {
                    is_active: false,
                    archived_at: laravel::now(),
                })
                .await?;
            } else {
                seat.delete().await?;
            }
        }

        Ok(deactivate.len())
    })
    .await?;

    SeatLayoutUpdated {
        floor_id: floor.id,
        company_id: current.company.id,
    }
    .dispatch()
    .await?;

    let message = if deactivated > 0 {
        format!("Seat layout saved. {deactivated} seat(s) with upcoming bookings were deactivated instead of deleted.")
    } else {
        "Seat layout saved.".to_owned()
    };

    inertia::flash("success", message)?;

    Ok(Redirect::back())
}
