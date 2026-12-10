use app::models::{Building, Company, Floor, Location, Membership, Seat, SeatKind};
use laravel::db::Json;
use laravel::model::create;
use laravel::testing::prelude::*;
use serde_json::json;

mod support;

/// A second location for the demo company, with one floor and one desk.
async fn munich(company: &Company) -> laravel::Result<(Location, Floor)> {
    let location = create!(Location {
        company: company,
        name: "Munich",
        timezone: "UTC",
    })
    .await?;
    let building = create!(Building {
        location: &location,
        name: "Werk",
    })
    .await?;
    let floor = create!(Floor {
        building: &building,
        name: "First floor",
        level: 1,
        plan_width: 100.0,
        plan_height: 100.0,
    })
    .await?;
    create!(Seat {
        floor: &floor,
        label: "M-01",
        kind: SeatKind::Desk,
        x: 10.0,
        y: 10.0,
        w: 5.0,
        h: 5.0,
        amenities: Json(Vec::new()),
    })
    .await?;

    Ok((location, floor))
}

#[laravel::test]
async fn the_dashboard_opens_the_booking_map_of_the_first_location(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    munich(&demo.company).await?;

    app.get("/dashboard")
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Dashboard")
        .equals("location.name", "Berlin")
        .equals("floorMap.floor.id", demo.floor.id)
        .has_count("floorMap.seats", demo.seats.len())
        .has_count("mapFloors", 1)
        .has_count("locations", 2);

    Ok(())
}

#[laravel::test]
async fn a_member_picks_the_location_they_book_in(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let (location, floor) = munich(&demo.company).await?;

    app.put("/location")
        .acting_as(&demo.member)
        .from("/dashboard")
        .json(json!({ "location_id": location.id }))
        .await
        .assert_redirect_back();

    let membership = Membership::find_for(demo.member.id, demo.company.id)
        .await?
        .expect("membership");
    assert_eq!(membership.location_id, Some(location.id));

    app.get("/dashboard")
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("currentLocationId", location.id)
        .equals("location.name", "Munich")
        .equals("floorMap.floor.id", floor.id);

    app.get("/book")
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .has_count("locations", 1)
        .equals("locations.0.name", "Munich");

    // Someone else's pick is their own.
    app.get("/dashboard")
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("location.name", "Berlin");

    Ok(())
}

#[laravel::test]
async fn another_companys_location_cannot_be_picked(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let other = create!(Company {
        name: "Globex",
        slug: "globex",
        invite_code: "GLOBEX-1",
        timezone: "UTC",
    })
    .await?;
    let (foreign, _) = munich(&other).await?;

    app.put("/location")
        .acting_as(&demo.member)
        .from("/dashboard")
        .json(json!({ "location_id": foreign.id }))
        .await
        .assert_invalid(&["location_id"]);

    let membership = Membership::find_for(demo.member.id, demo.company.id)
        .await?
        .expect("membership");
    assert_eq!(membership.location_id, None);

    Ok(())
}

#[laravel::test]
async fn the_dashboard_ignores_a_floor_outside_your_location(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let (_, munich_floor) = munich(&demo.company).await?;

    app.get(format!("/dashboard?floor={}", munich_floor.id))
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("floorMap.floor.id", demo.floor.id);

    Ok(())
}

#[laravel::test]
async fn admins_get_the_overview_without_a_booking_map(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    app.get("/dashboard")
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Dashboard")
        .equals("floorMap", serde_json::Value::Null)
        .has_count("mapFloors", 1)
        .equals("location.name", "Berlin");

    Ok(())
}
