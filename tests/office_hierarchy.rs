use app::models::{Booking, Building, Location, Room, Seat, SeatKind};
use laravel::http::client::Attachment;
use laravel::storage;
use laravel::testing::prelude::*;
use serde_json::{Value, json};

mod support;

use support::Demo;

async fn parents(demo: &Demo) -> laravel::Result<(Location, Building)> {
    let building = Building::find_or_fail(demo.room.building_id).await?;
    let location = Location::find_or_fail(building.location_id).await?;

    Ok((location, building))
}

fn seat_payload(id: Value, label: &str, x: f64) -> Value {
    json!({
        "id": id,
        "label": label,
        "kind": "desk",
        "x": x,
        "y": 10.0,
        "w": 8.0,
        "h": 6.0,
        "rotation": 0.0,
        "amenities": ["monitor"],
        "is_active": true,
    })
}

#[laravel::test]
async fn admins_can_manage_locations(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    app.get("/admin/locations")
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Admin/Locations/Index")
        .has("locations");

    app.get("/admin/locations/create")
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Admin/Locations/Form");

    let created = app
        .post("/admin/locations")
        .acting_as(&demo.admin)
        .form([
            ("name", "London"),
            ("address", "1 Main Street"),
            ("timezone", "Europe/London"),
        ])
        .await;

    let location = Location::first_where(Location::name.eq("London"))
        .await?
        .expect("location created");
    created.assert_redirect_to(format!("/admin/locations/{}/buildings/create", location.id));
    assert_eq!(location.company_id, demo.company.id);
    assert_eq!(location.address.as_deref(), Some("1 Main Street"));

    app.get(format!("/admin/locations/{}/edit", location.id))
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Admin/Locations/Form")
        .equals("location.name", "London");

    app.put(format!("/admin/locations/{}", location.id))
        .acting_as(&demo.admin)
        .form([("name", "London HQ"), ("address", ""), ("timezone", "Europe/London")])
        .await
        .assert_redirect_to("/admin/locations");

    let location = Location::find_or_fail(location.id).await?;
    assert_eq!(location.name, "London HQ");
    assert_eq!(location.address, None);

    app.delete(format!("/admin/locations/{}", location.id))
        .acting_as(&demo.admin)
        .await
        .assert_redirect_to("/admin/locations");

    assert!(Location::find(location.id).await?.is_none());

    Ok(())
}

#[laravel::test]
async fn admins_can_manage_buildings_and_rooms(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let (location, _) = parents(&demo).await?;

    let created = app
        .post(format!("/admin/locations/{}/buildings", location.id))
        .acting_as(&demo.admin)
        .form([("name", "Annex"), ("address", ""), ("timezone", "America/New_York")])
        .await;

    let annex = Building::first_where(Building::name.eq("Annex"))
        .await?
        .expect("building created");
    created.assert_redirect_to(format!(
        "/admin/locations/{}/buildings/{}/rooms/create",
        location.id, annex.id
    ));
    assert_eq!(annex.location_id, location.id);
    assert_eq!(annex.timezone, "America/New_York");

    app.get(format!("/admin/locations/{}/buildings", location.id))
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Admin/Locations/Buildings/Index")
        .has("buildings");

    app.get(format!("/admin/locations/{}/buildings/{}/edit", location.id, annex.id))
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Admin/Locations/Buildings/Form");

    let created = app
        .post(format!("/admin/locations/{}/buildings/{}/rooms", location.id, annex.id))
        .acting_as(&demo.admin)
        .form([("name", "Second room"), ("level", "2")])
        .await;

    let room = Room::first_where(Room::name.eq("Second room"))
        .await?
        .expect("room created");
    created.assert_redirect_to(format!("/admin/rooms/{}/seats", room.id));
    assert_eq!(room.building_id, annex.id);
    assert_eq!(room.level, 2);

    app.get(format!("/admin/locations/{}/buildings/{}/rooms", location.id, annex.id))
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Admin/Locations/Buildings/Rooms/Index")
        .has("rooms");

    app.get(format!(
        "/admin/locations/{}/buildings/{}/rooms/{}/edit",
        location.id, annex.id, room.id
    ))
    .acting_as(&demo.admin)
    .await
    .assert_ok()
    .assert_inertia()
    .component("Admin/Locations/Buildings/Rooms/Form");

    app.put(format!(
        "/admin/locations/{}/buildings/{}/rooms/{}",
        location.id, annex.id, room.id
    ))
    .acting_as(&demo.admin)
    .form([("name", "Level 2"), ("level", "2")])
    .await
    .assert_redirect();

    assert_eq!(Room::find_or_fail(room.id).await?.name, "Level 2");

    app.delete(format!(
        "/admin/locations/{}/buildings/{}/rooms/{}",
        location.id, annex.id, room.id
    ))
    .acting_as(&demo.admin)
    .await
    .assert_redirect();

    assert!(Room::find(room.id).await?.is_none());

    Ok(())
}

#[laravel::test]
async fn members_cannot_manage_the_office_hierarchy(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    app.get("/admin/locations")
        .acting_as(&demo.member)
        .await
        .assert_forbidden();

    app.post("/admin/locations")
        .acting_as(&demo.member)
        .form([("name", "Nope"), ("timezone", "UTC")])
        .await
        .assert_forbidden();

    app.get(format!("/admin/rooms/{}/seats", demo.room.id))
        .acting_as(&demo.member)
        .await
        .assert_forbidden();

    Ok(())
}

#[laravel::test]
async fn another_companys_hierarchy_is_not_found(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let (location, building) = parents(&demo).await?;

    let other_location = Location::factory().create().await?;
    let other_building = Building::factory()
        .for_(Building::location, &other_location)
        .create()
        .await?;
    let other_room = Room::factory().for_(Room::building, &other_building).create().await?;

    app.get(format!("/admin/locations/{}/edit", other_location.id))
        .acting_as(&demo.admin)
        .await
        .assert_not_found();

    app.get(format!("/admin/locations/{}/buildings", other_location.id))
        .acting_as(&demo.admin)
        .await
        .assert_not_found();

    app.get(format!("/admin/rooms/{}/seats", other_room.id))
        .acting_as(&demo.admin)
        .await
        .assert_not_found();

    app.put(format!("/admin/rooms/{}/seats", other_room.id))
        .acting_as(&demo.admin)
        .json(json!({ "seats": [seat_payload(json!(null), "X-01", 10.0)] }))
        .await
        .assert_not_found();

    app.get(format!(
        "/admin/locations/{}/buildings/{}/rooms/{}/edit",
        location.id, building.id, other_room.id
    ))
    .acting_as(&demo.admin)
    .await
    .assert_not_found();

    Ok(())
}

#[laravel::test]
async fn saving_the_layout_creates_updates_and_deletes_seats(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let first = &demo.seats[0];
    let second = &demo.seats[1];
    let third = &demo.seats[2];

    app.put(format!("/admin/rooms/{}/seats", demo.room.id))
        .acting_as(&demo.admin)
        .json(json!({
            "seats": [
                seat_payload(json!(first.id), "A-01", 12.0),
                seat_payload(json!("local-new"), "B-01", 30.0),
            ],
        }))
        .await
        .assert_redirect();

    let first = Seat::find_or_fail(first.id).await?;
    assert!((first.x - 12.0).abs() < f64::EPSILON);

    let created = Seat::first_where(Seat::label.eq("B-01"))
        .await?
        .expect("new seat saved");
    assert_eq!(created.room_id, demo.room.id);
    assert_eq!(created.kind, SeatKind::Desk);

    assert!(Seat::find(second.id).await?.is_none());
    assert!(Seat::find(third.id).await?.is_none());
    assert_eq!(Seat::query().filter(Seat::room_id.eq(demo.room.id)).count().await?, 2);

    Ok(())
}

#[laravel::test]
async fn removing_a_seat_with_a_future_booking_deactivates_it(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let date = support::next_weekday(1);

    Booking::book(&demo.member, &demo.seats[0], date).await?;

    app.put(format!("/admin/rooms/{}/seats", demo.room.id))
        .acting_as(&demo.admin)
        .json(json!({
            "seats": [
                seat_payload(json!(demo.seats[1].id), "A-02", 28.0),
                seat_payload(json!(demo.seats[2].id), "A-03", 46.0),
            ],
        }))
        .await
        .assert_redirect();

    let kept = Seat::find_or_fail(demo.seats[0].id).await?;
    assert!(
        !kept.is_active,
        "a seat with a future booking must be deactivated, not deleted"
    );

    Ok(())
}

#[laravel::test]
async fn invalid_seat_geometry_and_labels_are_rejected(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let first = &demo.seats[0];

    app.put(format!("/admin/rooms/{}/seats", demo.room.id))
        .acting_as(&demo.admin)
        .json(json!({
            "seats": [seat_payload(json!(first.id), "A-01", 120.0)],
        }))
        .await
        .assert_invalid(&["seats.0.x"]);

    app.put(format!("/admin/rooms/{}/seats", demo.room.id))
        .acting_as(&demo.admin)
        .json(json!({
            "seats": [
                seat_payload(json!(first.id), "Same", 10.0),
                seat_payload(json!("local-new"), "Same", 20.0),
            ],
        }))
        .await
        .assert_invalid(&["seats.1.label"]);

    app.put(format!("/admin/rooms/{}/seats", demo.room.id))
        .acting_as(&demo.admin)
        .json(json!({
            "seats": [{
                "id": json!(first.id),
                "label": "Z-01",
                "kind": "desk",
                "x": 10.0,
                "y": 10.0,
                "w": 0.0,
                "h": 6.0,
                "rotation": 0.0,
                "amenities": [],
                "is_active": true,
            }],
        }))
        .await
        .assert_invalid(&["seats.0.w"]);

    // A seat id that belongs to another room is rejected instead of being updated.
    let other_seat = Seat::factory().create().await?;
    app.put(format!("/admin/rooms/{}/seats", demo.room.id))
        .acting_as(&demo.admin)
        .json(json!({
            "seats": [seat_payload(json!(other_seat.id), "X-01", 10.0)],
        }))
        .await
        .assert_invalid(&["seats.0.id"]);

    assert!(Seat::find(first.id).await?.is_some());
    assert_eq!(Seat::find_or_fail(first.id).await?.label, "A-01");

    Ok(())
}

#[laravel::test]
async fn admins_can_upload_a_room_plan(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let disk = storage::fake("public")?;

    app.post(format!("/admin/rooms/{}/plan", demo.room.id))
        .acting_as(&demo.admin)
        .attach("plan", Attachment::fake_image("plan.png", 640, 480))
        .form([("plan_width", "640"), ("plan_height", "480")])
        .await
        .assert_redirect();

    let room = Room::find_or_fail(demo.room.id).await?;
    let path = room.plan_path.expect("plan path saved");
    assert_eq!(room.plan_width, 640.0);
    assert_eq!(room.plan_height, 480.0);
    disk.assert_exists(&path).await;

    app.get(format!("/admin/rooms/{}/seats", demo.room.id))
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Admin/Rooms/Seats")
        .has("planUrl")
        .has_count("seats", 3);

    Ok(())
}

#[laravel::test]
async fn room_plan_uploads_are_validated(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    app.post(format!("/admin/rooms/{}/plan", demo.room.id))
        .acting_as(&demo.admin)
        .attach("plan", Attachment::fake("plan.txt", 4))
        .form([("plan_width", "640"), ("plan_height", "480")])
        .await
        .assert_redirect()
        .assert_invalid(&["plan"]);

    app.post(format!("/admin/rooms/{}/plan", demo.room.id))
        .acting_as(&demo.admin)
        .attach("plan", Attachment::fake_image("plan.png", 640, 480))
        .form([("plan_width", "50"), ("plan_height", "480")])
        .await
        .assert_redirect()
        .assert_invalid(&["plan_width"]);

    app.post(format!("/admin/rooms/{}/plan", demo.room.id))
        .acting_as(&demo.admin)
        .attach("plan", Attachment::fake_image("plan.png", 640, 480))
        .form([("plan_width", "640"), ("plan_height", "20000")])
        .await
        .assert_redirect()
        .assert_invalid(&["plan_height"]);

    Ok(())
}

#[laravel::test]
async fn rooms_and_locations_with_upcoming_bookings_cannot_be_deleted_and_history_is_archived(
    app: Application,
) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let (location, building) = parents(&demo).await?;
    let booking = Booking::book(&demo.member, &demo.seats[0], support::next_weekday(1)).await?;

    app.delete(format!(
        "/admin/locations/{}/buildings/{}/rooms/{}",
        location.id, building.id, demo.room.id
    ))
    .acting_as(&demo.admin)
    .follow_redirects()
    .await
    .assert_ok()
    .assert_inertia()
    .has_flash("error");
    assert!(Room::find(demo.room.id).await?.is_some());

    app.delete(format!("/admin/locations/{}", location.id))
        .acting_as(&demo.admin)
        .follow_redirects()
        .await
        .assert_ok()
        .assert_inertia()
        .has_flash("error");
    assert!(Location::find(location.id).await?.is_some());

    let mut booking = Booking::find_or_fail(booking.id).await?;
    booking.cancel().await?;

    app.delete(format!(
        "/admin/locations/{}/buildings/{}/rooms/{}",
        location.id, building.id, demo.room.id
    ))
    .acting_as(&demo.admin)
    .await
    .assert_redirect();

    // The room had a booking (now cancelled), so it is archived with its seats rather than
    // deleted: the booking keeps its seat for history and reports.
    let room = Room::find_or_fail(demo.room.id).await?;
    assert!(room.archived_at.is_some());
    let seat = Seat::find_or_fail(demo.seats[0].id).await?;
    assert!(seat.archived_at.is_some() && !seat.is_active);
    assert!(Booking::find(booking.id).await?.is_some());

    // An archived room is gone from the admin screens.
    app.get(format!("/admin/rooms/{}/seats", demo.room.id))
        .acting_as(&demo.admin)
        .await
        .assert_not_found();

    Ok(())
}

#[laravel::test]
async fn deleting_a_room_that_was_never_booked_removes_it(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let (location, building) = parents(&demo).await?;

    app.delete(format!(
        "/admin/locations/{}/buildings/{}/rooms/{}",
        location.id, building.id, demo.room.id
    ))
    .acting_as(&demo.admin)
    .await
    .assert_redirect();

    assert!(Room::find(demo.room.id).await?.is_none());

    Ok(())
}

#[laravel::test]
async fn deleting_a_location_with_past_bookings_keeps_its_history(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let (location, _) = parents(&demo).await?;
    let mut booking = Booking::book(&demo.member, &demo.seats[0], support::next_weekday(1)).await?;
    booking.cancel().await?;

    app.delete(format!("/admin/locations/{}", location.id))
        .acting_as(&demo.admin)
        .follow_redirects()
        .await
        .assert_ok()
        .assert_inertia()
        .has_flash("success");

    let location = Location::find_or_fail(location.id).await?;
    assert!(location.archived_at.is_some());
    assert!(
        Building::find_or_fail(demo.room.building_id)
            .await?
            .archived_at
            .is_some()
    );
    assert!(Booking::find(booking.id).await?.is_some());

    // The location drops out of the admin list and the member's picker.
    app.get("/admin/locations")
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .has_count("locations", 0);

    Ok(())
}

#[laravel::test]
async fn removing_a_seat_with_only_past_bookings_archives_it(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let mut booking = Booking::book(&demo.member, &demo.seats[0], support::next_weekday(1)).await?;
    booking.cancel().await?;

    app.put(format!("/admin/rooms/{}/seats", demo.room.id))
        .acting_as(&demo.admin)
        .json(json!({
            "seats": [
                seat_payload(json!(demo.seats[1].id), "A-02", 28.0),
                seat_payload(json!(demo.seats[2].id), "A-03", 46.0),
            ],
        }))
        .await
        .assert_redirect();

    let archived = Seat::find_or_fail(demo.seats[0].id).await?;
    assert!(archived.archived_at.is_some() && !archived.is_active);
    assert!(Booking::find(booking.id).await?.is_some(), "the booking keeps its seat");

    // The editor no longer shows it, and its label is free for a new seat.
    app.get(format!("/admin/rooms/{}/seats", demo.room.id))
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .has_count("seats", 2);

    Ok(())
}

#[laravel::test]
async fn a_layout_someone_else_changed_is_not_overwritten(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let url = format!("/admin/rooms/{}/seats", demo.room.id);
    let version = async || {
        let page = app.get(&url).acting_as(&demo.admin).await.assert_ok().assert_inertia();
        page.prop("layoutVersion").cloned().expect("a layout version")
    };
    let layout = |first_x: f64, version: &Value| {
        json!({
            "layout_version": version,
            "seats": [
                seat_payload(json!(demo.seats[0].id), "A-01", first_x),
                seat_payload(json!(demo.seats[1].id), "A-02", 28.0),
                seat_payload(json!(demo.seats[2].id), "A-03", 46.0),
            ],
        })
    };

    // Two admins open the same layout, and the first one moves a desk.
    let opened = version().await;
    app.put(&url)
        .acting_as(&demo.admin)
        .json(layout(20.0, &opened))
        .await
        .assert_redirect()
        .assert_valid(&[]);
    let latest = version().await;
    assert_ne!(latest, opened, "moving a desk makes a new version");

    app.put(&url)
        .acting_as(&demo.admin)
        .json(layout(60.0, &opened))
        .await
        .assert_invalid(&["layout_version"]);
    assert_eq!(Seat::find_or_fail(demo.seats[0].id).await?.x, 20.0);

    app.put(&url)
        .acting_as(&demo.admin)
        .json(layout(60.0, &latest))
        .await
        .assert_valid(&[]);
    assert_eq!(Seat::find_or_fail(demo.seats[0].id).await?.x, 60.0);

    Ok(())
}

async fn assert_deleting_removes_the_plan(
    app: &Application,
    url: impl Fn(&Location, &Building) -> String,
) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let (location, building) = parents(&demo).await?;
    let disk = storage::fake("public")?;

    app.post(format!("/admin/rooms/{}/plan", demo.room.id))
        .acting_as(&demo.admin)
        .attach("plan", Attachment::fake_image("plan.png", 640, 480))
        .form([("plan_width", "640"), ("plan_height", "480")])
        .await
        .assert_redirect();
    let path = Room::find_or_fail(demo.room.id).await?.plan_path.expect("a plan");
    disk.assert_exists(&path).await;

    app.delete(url(&location, &building))
        .acting_as(&demo.admin)
        .await
        .assert_redirect();

    assert!(Room::find(demo.room.id).await?.is_none());
    disk.assert_missing(&path).await;

    Ok(())
}

#[laravel::test]
async fn deleting_a_building_deletes_its_plan_images(app: Application) -> laravel::Result<()> {
    assert_deleting_removes_the_plan(&app, |location, building| {
        format!("/admin/locations/{}/buildings/{}", location.id, building.id)
    })
    .await
}

#[laravel::test]
async fn deleting_a_location_deletes_its_plan_images(app: Application) -> laravel::Result<()> {
    assert_deleting_removes_the_plan(&app, |location, _| format!("/admin/locations/{}", location.id)).await
}
