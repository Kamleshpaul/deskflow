mod support;

use app::models::{Booking, BookingSlot, BookingStatus, Building, Company, Location, Room, Seat, SeatKind, User};
use laravel::db::Json;
use laravel::model::create;
use laravel::testing::prelude::*;
use laravel::time::civil::Date;
use serde_json::json;

fn date(value: &str) -> Date {
    value.parse().expect("a valid date")
}

async fn book_in(
    company: &Company,
    seat: &Seat,
    user: &User,
    day: &str,
    slot: BookingSlot,
) -> laravel::Result<Booking> {
    create!(Booking {
        seat,
        user,
        company,
        date: date(day),
        slot,
    })
    .await
}

async fn book(
    demo: &support::Demo,
    seat: &Seat,
    user: &User,
    day: &str,
    slot: BookingSlot,
) -> laravel::Result<Booking> {
    book_in(&demo.company, seat, user, day, slot).await
}

/// Three active seats and four booked rows (three seat-days) across Mon 7 – Wed 9 Dec 2026,
/// plus one cancelled row that must never count as occupancy.
async fn office_with_bookings() -> laravel::Result<support::Demo> {
    let demo = support::demo().await?;

    book(&demo, &demo.seats[0], &demo.member, "2026-12-07", BookingSlot::FullDay).await?;
    book(&demo, &demo.seats[1], &demo.admin, "2026-12-07", BookingSlot::Morning).await?;
    book(&demo, &demo.seats[0], &demo.member, "2026-12-08", BookingSlot::FullDay).await?;
    book(
        &demo,
        &demo.seats[1],
        &demo.member,
        "2026-12-09",
        BookingSlot::Afternoon,
    )
    .await?;

    create!(Booking {
        seat: &demo.seats[2],
        user: &demo.admin,
        company: &demo.company,
        date: date("2026-12-08"),
        slot: BookingSlot::FullDay,
        status: BookingStatus::Cancelled,
    })
    .await?;

    Ok(demo)
}

/// A second location, building, room and active seat in the same company.
async fn add_london_office(demo: &support::Demo) -> laravel::Result<(Location, Room, Seat)> {
    let location = create!(Location {
        company: &demo.company,
        name: "London",
    })
    .await?;
    let building = create!(Building {
        location: &location,
        name: "London HQ",
    })
    .await?;
    let room = create!(Room {
        building: &building,
        name: "Project room",
        level: 1,
        plan_width: 100.0,
        plan_height: 100.0,
    })
    .await?;
    let seat = create!(Seat {
        room: &room,
        label: "L-01",
        kind: SeatKind::Desk,
        x: 10.0,
        y: 10.0,
        w: 8.0,
        h: 6.0,
        amenities: Json(Vec::new()),
    })
    .await?;

    Ok((location, room, seat))
}

#[laravel::test]
async fn guests_are_redirected_from_reports(app: Application) -> laravel::Result<()> {
    support::demo().await?;

    app.get("/admin/reports").await.assert_redirect_to("/login");
    app.get("/admin/reports/export?type=daily")
        .await
        .assert_redirect_to("/login");

    Ok(())
}

#[laravel::test]
async fn members_cannot_open_reports(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    app.get("/admin/reports")
        .acting_as(&demo.member)
        .await
        .assert_forbidden();
    app.get("/admin/reports/export?type=daily")
        .acting_as(&demo.member)
        .await
        .assert_forbidden();

    Ok(())
}

#[laravel::test]
async fn admins_see_the_reports_page(app: Application) -> laravel::Result<()> {
    let demo = office_with_bookings().await?;

    app.get("/admin/reports?from=2026-12-07&to=2026-12-09")
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Admin/Reports")
        .has("report.summary")
        .has("report.daily")
        .has("report.weekdayPattern")
        .has("options.locations")
        .equals("filters.from", json!("2026-12-07"))
        .equals("filters.to", json!("2026-12-09"))
        .equals("filters.weekdaysOnly", json!(false))
        .equals("report.bucket", json!("day"));

    Ok(())
}

#[laravel::test]
async fn totals_and_occupancy_math_are_correct(app: Application) -> laravel::Result<()> {
    let demo = office_with_bookings().await?;

    app.get("/admin/reports?from=2026-12-07&to=2026-12-09")
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("report.summary.seatDays", json!(3.0))
        .equals("report.summary.bookings", json!(4))
        .equals("report.summary.uniquePeople", json!(2))
        .equals("report.summary.activeSeats", json!(3))
        .equals("report.summary.includedDays", json!(3))
        .equals("report.summary.averageOccupancy", json!(33.3))
        .equals("report.summary.averageBookingsPerPerson", json!(2.0))
        // Cancelled rows are reported separately, never as occupancy.
        .equals("report.summary.cancellations", json!(1))
        .equals("report.summary.cancellationRate", json!(20.0))
        .equals("report.summary.peak.date", json!("2026-12-07"))
        .equals("report.summary.peak.occupancy", json!(50.0))
        .equals("report.daily.0.date", json!("2026-12-07"))
        .equals("report.daily.0.seatDays", json!(1.5))
        .equals("report.daily.0.occupancy", json!(50.0))
        .equals("report.daily.1.seatDays", json!(1.0))
        .equals("report.daily.2.seatDays", json!(0.5))
        // Monday's average: 1.5 seat-days over 3 seats.
        .equals("report.weekdayPattern.0.label", json!("Mon"))
        .equals("report.weekdayPattern.0.occupancy", json!(50.0));

    Ok(())
}

#[laravel::test]
async fn half_day_bookings_count_half_a_seat_day(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    book(&demo, &demo.seats[0], &demo.member, "2026-12-07", BookingSlot::Morning).await?;
    book(&demo, &demo.seats[1], &demo.admin, "2026-12-07", BookingSlot::Afternoon).await?;

    app.get("/admin/reports?from=2026-12-07&to=2026-12-07")
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("report.summary.seatDays", json!(1.0))
        .equals("report.summary.bookings", json!(2))
        .equals("report.daily.0.occupancy", json!(33.3));

    Ok(())
}

#[laravel::test]
async fn the_date_range_filters_bookings(app: Application) -> laravel::Result<()> {
    let demo = office_with_bookings().await?;
    book(&demo, &demo.seats[2], &demo.member, "2026-11-30", BookingSlot::FullDay).await?;

    app.get("/admin/reports?from=2026-12-07&to=2026-12-09")
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("report.summary.seatDays", json!(3.0));

    app.get("/admin/reports?from=2026-11-30&to=2026-12-09")
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("report.summary.seatDays", json!(4.0));

    Ok(())
}

#[laravel::test]
async fn location_and_room_filters_scope_the_numbers(app: Application) -> laravel::Result<()> {
    let demo = office_with_bookings().await?;
    let (london, london_room, london_seat) = add_london_office(&demo).await?;
    let london_user = User::factory().create().await?;
    book_in(
        &demo.company,
        &london_seat,
        &london_user,
        "2026-12-07",
        BookingSlot::FullDay,
    )
    .await?;

    app.get("/admin/reports?from=2026-12-07&to=2026-12-09")
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("report.summary.seatDays", json!(4.0))
        .equals("report.summary.activeSeats", json!(4));

    app.get(format!(
        "/admin/reports?from=2026-12-07&to=2026-12-09&location_id={}",
        london.id
    ))
    .acting_as(&demo.admin)
    .await
    .assert_ok()
    .assert_inertia()
    .equals("report.summary.seatDays", json!(1.0))
    .equals("report.summary.activeSeats", json!(1));

    app.get(format!(
        "/admin/reports?from=2026-12-07&to=2026-12-09&room_id={}",
        london_room.id
    ))
    .acting_as(&demo.admin)
    .await
    .assert_ok()
    .assert_inertia()
    .equals("report.summary.seatDays", json!(1.0))
    .equals("report.summary.activeSeats", json!(1));

    Ok(())
}

#[laravel::test]
async fn weekdays_only_drops_weekend_days_and_bookings(app: Application) -> laravel::Result<()> {
    let demo = office_with_bookings().await?;
    // Saturday.
    book(&demo, &demo.seats[2], &demo.member, "2026-12-05", BookingSlot::FullDay).await?;

    app.get("/admin/reports?from=2026-12-05&to=2026-12-09")
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("report.summary.seatDays", json!(4.0))
        .equals("report.summary.includedDays", json!(5))
        .equals("report.summary.averageOccupancy", json!(26.7));

    app.get("/admin/reports?from=2026-12-05&to=2026-12-09&weekdays_only=1")
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("filters.weekdaysOnly", json!(true))
        .equals("report.summary.seatDays", json!(3.0))
        .equals("report.summary.includedDays", json!(3))
        .equals("report.summary.averageOccupancy", json!(33.3))
        .equals("report.weekdayPattern.5.days", json!(0));

    Ok(())
}

#[laravel::test]
async fn another_companys_data_never_reaches_a_report(app: Application) -> laravel::Result<()> {
    let demo = office_with_bookings().await?;

    let globex = Company::factory().create().await?;
    let globex_admin = User::factory().create().await?;
    support::join(&globex, &globex_admin, app::models::Role::Admin).await?;

    let globex_location = create!(Location {
        company: &globex,
        name: "Globex HQ",
    })
    .await?;
    let globex_building = create!(Building {
        location: &globex_location,
        name: "Tower",
    })
    .await?;
    let globex_room = create!(Room {
        building: &globex_building,
        name: "Room 1",
        level: 1,
        plan_width: 100.0,
        plan_height: 100.0,
    })
    .await?;
    let globex_seat = create!(Seat {
        room: &globex_room,
        label: "G-01",
        kind: SeatKind::Desk,
        x: 10.0,
        y: 10.0,
        w: 8.0,
        h: 6.0,
        amenities: Json(Vec::new()),
    })
    .await?;
    book_in(&globex, &globex_seat, &globex_admin, "2026-12-07", BookingSlot::FullDay).await?;

    // Acme's numbers never include Globex's booking or seats.
    app.get("/admin/reports?from=2026-12-07&to=2026-12-09")
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("report.summary.seatDays", json!(3.0))
        .equals("report.summary.uniquePeople", json!(2))
        .equals("report.summary.activeSeats", json!(3));

    // And another tenant's IDs are rejected like any other unknown record.
    app.get(format!("/admin/reports?room_id={}", globex_room.id))
        .acting_as(&demo.admin)
        .await
        .assert_not_found();
    app.get(format!("/admin/reports?location_id={}", globex_location.id))
        .acting_as(&demo.admin)
        .await
        .assert_not_found();

    Ok(())
}

#[laravel::test]
async fn csv_exports_have_download_headers_and_escaped_fields(app: Application) -> laravel::Result<()> {
    let mut demo = office_with_bookings().await?;
    demo.member.update().name("Doe, Jane \"JJ\"").await?;

    let response = app
        .get("/admin/reports/export?from=2026-12-07&to=2026-12-09&type=people")
        .acting_as(&demo.admin)
        .await;

    response
        .assert_ok()
        .assert_header_contains("content-type", "text/csv")
        .assert_header_contains("content-disposition", "attachment")
        .assert_header_contains("content-disposition", "deskflow-people-2026-12-07-2026-12-09.csv");

    let body = response.text();
    assert!(body.starts_with("name,email,bookings,seat_days\n"), "{body}");
    assert!(body.contains("\"Doe, Jane \"\"JJ\"\"\""), "{body}");

    // The other export kinds render too.
    for kind in ["daily", "rooms", "seats"] {
        app.get(format!(
            "/admin/reports/export?from=2026-12-07&to=2026-12-09&type={kind}"
        ))
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_header_contains("content-type", "text/csv");
    }

    app.get("/admin/reports/export?from=2026-12-07&to=2026-12-09&type=nope")
        .acting_as(&demo.admin)
        .await
        .assert_status(422);

    Ok(())
}

#[laravel::test]
async fn impossible_ranges_still_show_a_report(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    // The wrong way round: swapped.
    app.get("/admin/reports?from=2026-12-09&to=2026-12-07")
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("filters.from", "2026-12-07")
        .equals("filters.to", "2026-12-09")
        .equals("rangeShortened", false);

    // Too long: the latest 366 days.
    app.get("/admin/reports?from=2025-01-01&to=2026-12-09")
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("filters.from", "2025-12-09")
        .equals("filters.to", "2026-12-09")
        .equals("rangeShortened", true);

    app.get("/admin/reports/export?from=2026-12-09&to=2026-12-07&type=daily")
        .acting_as(&demo.admin)
        .await
        .assert_ok();

    Ok(())
}

#[laravel::test]
async fn removed_seats_and_rooms_stay_in_reports(app: Application) -> laravel::Result<()> {
    let demo = office_with_bookings().await?;
    let building = Building::find_or_fail(demo.room.building_id).await?;
    let (_, london_room, _) = add_london_office(&demo).await?;
    app.travel_to(date("2026-12-10").at(12, 0, 0, 0).in_tz("UTC")?.timestamp());

    app.delete(format!(
        "/admin/locations/{}/buildings/{}/rooms/{}",
        building.location_id, building.id, demo.room.id
    ))
    .acting_as(&demo.admin)
    .await
    .assert_redirect();

    let range = "from=2026-12-07&to=2026-12-09";
    app.get(format!("/admin/reports?{range}&building_id={}", building.id))
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("report.summary.bookings", 4)
        // The room's three seats existed on those days: 3 seat-days of 9.
        .equals("report.summary.averageOccupancy", json!(33.3))
        .has_count("report.rooms", 1)
        .equals("report.rooms.0.id", demo.room.id)
        .equals("report.rooms.0.removed", true)
        .equals("report.rooms.0.seatDays", json!(3.0))
        .equals("report.rooms.0.occupancy", json!(33.3))
        .equals("report.topSeats.0.label", "A-01")
        .equals("report.topSeats.0.removed", true);

    app.get(format!("/admin/reports?{range}"))
        .acting_as(&demo.admin)
        .await
        .assert_inertia()
        .has_count("report.rooms", 2)
        .equals("report.rooms.0.id", london_room.id)
        .equals("report.daily.0.total", 4);

    // After the removal only London's seat counts, and the empty removed room isn't listed.
    app.get("/admin/reports?from=2026-12-14&to=2026-12-15")
        .acting_as(&demo.admin)
        .await
        .assert_inertia()
        .has_count("report.rooms", 1)
        .equals("report.daily.0.total", 1);

    // The admin booking list finds them by location too.
    app.get(format!("/admin/bookings?location_id={}", building.location_id))
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .has_count("bookings.data", 5);

    // Nothing to open for a room that is gone.
    app.get("/my-bookings?tab=past")
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("bookings.data.0.roomId", None::<()>)
        .equals("bookings.data.0.roomName", "Main room");

    Ok(())
}
