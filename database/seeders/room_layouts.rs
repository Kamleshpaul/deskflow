use laravel::db::Json;
use laravel::model::{row, update};
use laravel::storage;
use serde::Deserialize;

use crate::models::{Room, Seat, SeatKind};

/// The architectural room plans that ship with the demo data. Each one is a PNG
/// drawn by `scripts/room-plans/generate.py` plus a JSON seat layout whose
/// coordinates are percentages of that image.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Layout {
    LShape,
    Horizontal,
    UShape,
    OpenCore,
    Vertical,
    /// A 1:4 strip used to check how very long rooms scroll and zoom.
    Tall,
}

impl Layout {
    /// The layouts the demo data seeds, one room each.
    pub const ALL: [Layout; 6] = [
        Layout::LShape,
        Layout::Horizontal,
        Layout::UShape,
        Layout::OpenCore,
        Layout::Vertical,
        Layout::Tall,
    ];

    pub fn name(self) -> &'static str {
        match self {
            Layout::LShape => "l-shape",
            Layout::Horizontal => "horizontal",
            Layout::UShape => "u-shape",
            Layout::OpenCore => "open-core",
            Layout::Vertical => "vertical",
            Layout::Tall => "tall",
        }
    }

    fn png(self) -> &'static [u8] {
        match self {
            Layout::LShape => include_bytes!("room_plans/l-shape.png"),
            Layout::Horizontal => include_bytes!("room_plans/horizontal.png"),
            Layout::UShape => include_bytes!("room_plans/u-shape.png"),
            Layout::OpenCore => include_bytes!("room_plans/open-core.png"),
            Layout::Vertical => include_bytes!("room_plans/vertical.png"),
            Layout::Tall => include_bytes!("room_plans/tall.png"),
        }
    }

    fn json(self) -> &'static str {
        match self {
            Layout::LShape => include_str!("room_plans/l-shape.json"),
            Layout::Horizontal => include_str!("room_plans/horizontal.json"),
            Layout::UShape => include_str!("room_plans/u-shape.json"),
            Layout::OpenCore => include_str!("room_plans/open-core.json"),
            Layout::Vertical => include_str!("room_plans/vertical.json"),
            Layout::Tall => include_str!("room_plans/tall.json"),
        }
    }
}

#[derive(Clone, Debug, Deserialize)]
pub struct RoomPlan {
    pub width: u32,
    pub height: u32,
    pub seats: Vec<PlanSeat>,
}

#[derive(Clone, Debug, Deserialize)]
pub struct PlanSeat {
    pub label: String,
    pub kind: SeatKind,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    #[serde(default)]
    pub rotation: f64,
    #[serde(default)]
    pub amenities: Vec<String>,
    #[serde(default = "default_active")]
    pub is_active: bool,
}

fn default_active() -> bool {
    true
}

/// Parse the bundled layout for one plan. The JSON is generated and validated by
/// `scripts/room-plans/generate.py`, so a failure here is a broken build input.
pub fn plan(layout: Layout) -> RoomPlan {
    serde_json::from_str(layout.json()).expect("bundled room plan JSON is valid")
}

/// Store the plan image on the public disk, point the room at it, and insert the
/// seats drawn on it. Call it before creating bookings so they reference these seats.
pub async fn seed(room: &mut Room, layout: Layout) -> laravel::Result<()> {
    let plan = plan(layout);
    let path = format!("room-plans/{}.png", layout.name());

    storage::disk("public")?.put(&path, layout.png()).await?;

    update!(room {
        plan_path: &path,
        plan_width: plan.width as f64,
        plan_height: plan.height as f64,
    })
    .await?;

    Seat::insert(plan.seats.iter().map(|seat| {
        row!(Seat {
            room_id: room.id,
            label: seat.label.clone(),
            kind: seat.kind,
            x: seat.x,
            y: seat.y,
            w: seat.w,
            h: seat.h,
            rotation: seat.rotation,
            amenities: Json(seat.amenities.clone()),
            is_active: seat.is_active,
        })
    }))
    .await?;

    Ok(())
}
