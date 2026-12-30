use app::models::{Booking, BookingError, BookingSlot, BookingStatus, Building, CompanySettings, Seat};
use laravel::model::update;
use laravel::testing::prelude::*;
use laravel::time::civil::date;
use serde_json::json;

mod support;

/// Moves the demo's only building to `timezone`.
async fn building_in(demo: &support::Demo, timezone: &str) -> laravel::Result<Building> {
    let mut building = Building::find_or_fail(demo.room.building_id).await?;
    update!(building { timezone }).await?;

    Ok(building)
}

fn utc(year: i16, month: i8, day: i8, hour: i8) -> laravel::Result<laravel::time::Timestamp> {
    Ok(date(year, month, day).at(hour, 0, 0, 0).in_tz("UTC")?.timestamp())
}

#[laravel::test]
async fn the_dashboard_uses_the_buildings_timezone(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    building_in(&demo, "Pacific/Kiritimati").await?;

    // 23:30 UTC is already the next day in Kiritimati (UTC+14), even though the company is UTC.
    app.travel_to(date(2026, 1, 15).at(23, 30, 0, 0).in_tz("UTC")?.timestamp());

    app.get("/dashboard")
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("today.date", "2026-01-16");

    Ok(())
}

#[laravel::test]
async fn booking_rules_use_the_buildings_today(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    building_in(&demo, "America/New_York").await?;

    // 02:00 UTC on January 16 is still January 15 in New York, so the 15th isn't in the past.
    app.travel_to(utc(2026, 1, 16, 2)?);

    let booking = Booking::book(&demo.member, &demo.seats[0], date(2026, 1, 15)).await?;

    assert_eq!(booking.date, date(2026, 1, 15));

    Ok(())
}

#[laravel::test]
async fn bookings_store_their_exact_utc_window(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    building_in(&demo, "America/New_York").await?;
    app.travel_to(utc(2026, 1, 12, 12)?);

    // A full day in New York (UTC-5 in January) runs 05:00 UTC to 05:00 UTC the next day.
    let full = Booking::book(&demo.member, &demo.seats[0], date(2026, 1, 15)).await?;
    assert_eq!(full.starts_at, utc(2026, 1, 15, 5)?);
    assert_eq!(full.ends_at, utc(2026, 1, 16, 5)?);

    // Halves split the local day at noon.
    let (starts_at, ends_at) = BookingSlot::Afternoon.window(date(2026, 1, 15), "America/New_York")?;
    assert_eq!(starts_at, utc(2026, 1, 15, 17)?);
    assert_eq!(ends_at, utc(2026, 1, 16, 5)?);

    Ok(())
}

#[laravel::test]
async fn a_day_that_changes_the_clocks_keeps_its_real_length(_app: Application) -> laravel::Result<()> {
    // Clocks spring forward in New York on March 8, 2026, so that day is 23 hours long.
    let (starts_at, ends_at) = BookingSlot::FullDay.window(date(2026, 3, 8), "America/New_York")?;

    assert_eq!((ends_at - starts_at).as_hours(), 23);

    Ok(())
}

#[laravel::test]
async fn moving_a_booking_to_another_seat_recomputes_its_window(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    app.travel_to(utc(2026, 1, 12, 12)?);
    let mut booking = Booking::book(&demo.member, &demo.seats[0], date(2026, 1, 15)).await?;
    assert_eq!(booking.starts_at, utc(2026, 1, 15, 0)?);

    // The same seat's building moves to Berlin (UTC+1), and the booking changes day.
    building_in(&demo, "Europe/Berlin").await?;
    update!(booking {
        date: date(2026, 1, 16)
    })
    .await?;

    let booking = Booking::find_or_fail(booking.id).await?;
    assert_eq!(booking.starts_at, utc(2026, 1, 15, 23)?);
    assert_eq!(booking.ends_at, utc(2026, 1, 16, 23)?);

    Ok(())
}

/// The bug reported on LinkedIn: in Los Angeles after 4pm it is already tomorrow in UTC, so a
/// check against the UTC date saw today's booking as past, deleted the seat, and the database
/// deleted the live booking with it.
#[laravel::test]
async fn removing_a_seat_booked_for_today_keeps_it_behind_utc(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    building_in(&demo, "America/Los_Angeles").await?;

    // Thursday January 15, 08:00 in Los Angeles: book today.
    app.travel_to(utc(2026, 1, 15, 16)?);
    let booking = Booking::book(&demo.member, &demo.seats[0], date(2026, 1, 15)).await?;

    // 17:00 in Los Angeles is 01:00 UTC on the 16th.
    app.travel_to(utc(2026, 1, 16, 1)?);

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

    let seat = Seat::find_or_fail(demo.seats[0].id).await?;
    assert!(!seat.is_active, "the seat is deactivated, not deleted");
    assert!(seat.archived_at.is_none());
    let booking = Booking::find_or_fail(booking.id).await?;
    assert_eq!(booking.status, BookingStatus::Booked, "today's booking survives");

    Ok(())
}

#[laravel::test]
async fn my_bookings_splits_upcoming_and_past_by_the_exact_end(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    building_in(&demo, "America/Los_Angeles").await?;
    app.travel_to(utc(2026, 1, 15, 16)?);
    Booking::book(&demo.member, &demo.seats[0], date(2026, 1, 15)).await?;

    // 01:00 UTC on the 16th is still the 15th in Los Angeles: the booking is upcoming.
    app.travel_to(utc(2026, 1, 16, 1)?);
    app.get("/my-bookings")
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .has_count("bookings.data", 1)
        .equals("bookings.data.0.canCancel", true)
        .equals("bookings.data.0.timezone", "America/Los_Angeles");

    // Midnight in Los Angeles is 08:00 UTC: now it's past.
    app.travel_to(utc(2026, 1, 16, 8)?);
    app.get("/my-bookings")
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .has_count("bookings.data", 0);

    Ok(())
}

fn seat_payload(id: serde_json::Value, label: &str, x: f64) -> serde_json::Value {
    json!({
        "id": id,
        "label": label,
        "kind": "desk",
        "x": x,
        "y": 10.0,
        "w": 8.0,
        "h": 6.0,
        "rotation": 0.0,
        "amenities": [],
        "is_active": true,
    })
}

#[laravel::test]
async fn correcting_a_buildings_timezone_moves_its_bookings(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let building = building_in(&demo, "UTC").await?;
    app.travel_to(utc(2026, 1, 12, 12)?);
    let booking = Booking::book(&demo.member, &demo.seats[0], date(2026, 1, 15)).await?;
    let half = Booking::book_slot(&demo.admin, &demo.seats[1], date(2026, 1, 15), BookingSlot::FullDay).await?;
    let touched = booking.updated_at;

    app.travel_to(utc(2026, 1, 13, 12)?);
    app.put(format!(
        "/admin/locations/{}/buildings/{}",
        building.location_id, building.id
    ))
    .acting_as(&demo.admin)
    .form([("name", "HQ"), ("timezone", "America/New_York")])
    .await
    .assert_redirect()
    .assert_valid(&[]);

    let booking = Booking::find_or_fail(booking.id).await?;
    assert_eq!(booking.starts_at, utc(2026, 1, 15, 5)?);
    assert_eq!(booking.ends_at, utc(2026, 1, 16, 5)?);
    assert_eq!(booking.updated_at, touched, "it isn't new activity");
    assert_eq!(Booking::find_or_fail(half.id).await?.starts_at, utc(2026, 1, 15, 5)?);

    Ok(())
}

#[laravel::test]
async fn a_half_day_that_is_over_cannot_be_booked_or_moved(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let mut settings = CompanySettings::for_company(demo.company.id).await?.expect("settings");
    update!(settings { half_day_slots: true }).await?;
    let day = date(2026, 1, 15);

    app.travel_to(utc(2026, 1, 15, 9)?);
    let morning = Booking::book_slot(&demo.member, &demo.seats[0], day, BookingSlot::Morning).await?;

    app.travel_to(utc(2026, 1, 15, 15)?);
    let error = Booking::book_slot(&demo.admin, &demo.seats[1], day, BookingSlot::Morning)
        .await
        .expect_err("the morning is over");
    assert!(matches!(
        error.downcast_ref::<BookingError>(),
        Some(BookingError::SlotOver)
    ));

    app.post("/bookings")
        .acting_as(&demo.member)
        .json(json!({
            "seat_id": demo.seats[1].id,
            "date": day,
            "slot": "afternoon",
            "replaces": morning.id,
        }))
        .await;
    assert_eq!(Booking::find_or_fail(morning.id).await?.status, BookingStatus::Booked);

    Booking::book_slot(&demo.admin, &demo.seats[1], day, BookingSlot::Afternoon).await?;

    Ok(())
}
