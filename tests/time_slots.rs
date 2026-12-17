use app::events::{BookingCancelled, BookingCreated, DashboardStatsUpdated};
use app::jobs::RecalculateDailyStats;
use app::models::{Booking, BookingSlot, CompanySettings};
use laravel::broadcast;
use laravel::testing::prelude::*;
use laravel::time::{Dates, ToSpan, civil::Date};

mod support;

/// Half-day slots are opt-in, so most tests flip the setting first.
async fn enable_half_days(demo: &support::Demo) -> laravel::Result<()> {
    let mut settings = CompanySettings::for_company(demo.company.id).await?.expect("settings");
    settings.update().half_day_slots(true).await?;
    Ok(())
}

/// A weekday far enough in each direction that every case gets its own week.
fn week(offset: i64) -> Date {
    support::next_weekday(1).plus((offset * 7).days())
}

#[laravel::test]
async fn seat_conflicts_follow_the_slot_matrix(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    enable_half_days(&demo).await?;
    let seat = &demo.seats[0];

    // A full day blocks either half.
    Booking::book_slot(&demo.member, seat, week(0), BookingSlot::FullDay).await?;
    let error = Booking::book_slot(&demo.admin, seat, week(0), BookingSlot::Morning)
        .await
        .unwrap_err();
    assert!(error.to_string().contains("already booked"), "{error}");

    // Morning and afternoon share a seat.
    Booking::book_slot(&demo.member, seat, week(1), BookingSlot::Morning).await?;
    Booking::book_slot(&demo.admin, seat, week(1), BookingSlot::Afternoon).await?;

    // A half blocks a later full day.
    Booking::book_slot(&demo.member, seat, week(2), BookingSlot::Morning).await?;
    let error = Booking::book_slot(&demo.admin, seat, week(2), BookingSlot::FullDay)
        .await
        .unwrap_err();
    assert!(error.to_string().contains("already booked"), "{error}");

    // Afternoon then morning also shares the seat.
    Booking::book_slot(&demo.member, seat, week(3), BookingSlot::Afternoon).await?;
    Booking::book_slot(&demo.admin, seat, week(3), BookingSlot::Morning).await?;

    Ok(())
}

#[laravel::test]
async fn user_conflicts_follow_the_slot_matrix(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    enable_half_days(&demo).await?;

    // A full day blocks either half on any seat.
    Booking::book_slot(&demo.member, &demo.seats[0], week(0), BookingSlot::FullDay).await?;
    let error = Booking::book_slot(&demo.member, &demo.seats[1], week(0), BookingSlot::Morning)
        .await
        .unwrap_err();
    assert!(error.to_string().contains("already have a booking"), "{error}");

    // A half blocks a later full day too.
    Booking::book_slot(&demo.member, &demo.seats[0], week(1), BookingSlot::Morning).await?;
    let error = Booking::book_slot(&demo.member, &demo.seats[1], week(1), BookingSlot::FullDay)
        .await
        .unwrap_err();
    assert!(error.to_string().contains("already have a booking"), "{error}");

    // Morning plus afternoon is allowed, even on different seats.
    Booking::book_slot(&demo.member, &demo.seats[0], week(2), BookingSlot::Morning).await?;
    Booking::book_slot(&demo.member, &demo.seats[1], week(2), BookingSlot::Afternoon).await?;

    Ok(())
}

#[laravel::test]
async fn half_day_slots_are_rejected_when_the_company_has_them_off(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    let error = Booking::book_slot(&demo.member, &demo.seats[0], week(0), BookingSlot::Morning)
        .await
        .unwrap_err();

    assert!(error.to_string().contains("Half-day"), "{error}");

    Ok(())
}

#[laravel::test]
async fn half_day_bookings_count_as_half_a_seat_day(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    enable_half_days(&demo).await?;
    let date = week(0);

    Booking::book_slot(&demo.member, &demo.seats[0], date, BookingSlot::Morning).await?;
    Booking::book_slot(&demo.admin, &demo.seats[0], date, BookingSlot::Afternoon).await?;

    let broadcasts = broadcast::fake();

    app.job(RecalculateDailyStats {
        company_id: demo.company.id,
        date,
    })
    .await
    .assert_succeeded();

    // Two halves fill one seat out of three active seats.
    broadcasts.assert_broadcasted_where::<DashboardStatsUpdated>(|broadcast| {
        broadcast.payload["booked"] == 1.0
            && broadcast.payload["total_active_seats"] == 3
            && broadcast.payload["occupancy"] == 33.3
    });

    Ok(())
}

#[laravel::test]
async fn the_book_page_counts_half_booked_seats(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    enable_half_days(&demo).await?;
    let date = week(0);

    // Seat 0 is filled by two halves, seat 1 is half booked, seat 2 stays free.
    Booking::book_slot(&demo.member, &demo.seats[0], date, BookingSlot::Morning).await?;
    Booking::book_slot(&demo.admin, &demo.seats[0], date, BookingSlot::Afternoon).await?;
    Booking::book_slot(&demo.member, &demo.seats[1], date, BookingSlot::Afternoon).await?;

    app.get(format!("/book?date={date}"))
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Book/Index")
        .equals("locations.0.buildings.0.floors.0.booked", 1.5)
        .equals("locations.0.buildings.0.floors.0.partly", 1)
        .equals("locations.0.buildings.0.floors.0.free", 1)
        .equals("locations.0.buildings.0.floors.0.total", 3);

    Ok(())
}

#[laravel::test]
async fn the_book_page_counts_whole_seats_when_half_days_are_off(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let date = week(0);

    Booking::book(&demo.member, &demo.seats[0], date).await?;

    app.get(format!("/book?date={date}"))
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Book/Index")
        .equals("locations.0.buildings.0.floors.0.booked", 1.0)
        .equals("locations.0.buildings.0.floors.0.partly", 0)
        .equals("locations.0.buildings.0.floors.0.free", 2)
        .equals("locations.0.buildings.0.floors.0.total", 3);

    Ok(())
}

#[laravel::test]
async fn booking_events_carry_the_slot(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    enable_half_days(&demo).await?;
    let broadcasts = broadcast::fake();

    let mut booking = Booking::book_slot(&demo.member, &demo.seats[0], week(0), BookingSlot::Morning).await?;

    broadcasts.assert_broadcasted_where::<BookingCreated>(|broadcast| {
        broadcast.payload["booking_id"] == booking.id && broadcast.payload["slot"] == "morning"
    });

    booking.cancel().await?;

    broadcasts.assert_broadcasted_where::<BookingCancelled>(|broadcast| {
        broadcast.payload["booking_id"] == booking.id && broadcast.payload["slot"] == "morning"
    });

    Ok(())
}

#[laravel::test]
async fn the_floor_map_groups_halves_by_seat(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    enable_half_days(&demo).await?;
    let date = week(0);

    Booking::book_slot(&demo.member, &demo.seats[0], date, BookingSlot::Morning).await?;
    Booking::book_slot(&demo.admin, &demo.seats[0], date, BookingSlot::Afternoon).await?;

    let seat_key = demo.seats[0].id.to_string();

    app.get(format!("/floors/{}?date={date}&slot=morning", demo.floor.id))
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Floors/Show")
        .equals("slot", "morning")
        .equals("rules.halfDaySlots", true)
        .has_count(&format!("bookings.{seat_key}.entries"), 2)
        .has_count("myBookings", 1)
        .equals("myBookings.0.slot", "morning");

    Ok(())
}

#[laravel::test]
async fn your_half_days_are_listed_morning_first(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    enable_half_days(&demo).await?;
    let date = week(0);

    // Booked afternoon first: sorting by the stored text would also put "afternoon" first.
    Booking::book_slot(&demo.member, &demo.seats[0], date, BookingSlot::Afternoon).await?;
    Booking::book_slot(&demo.member, &demo.seats[1], date, BookingSlot::Morning).await?;

    app.get(format!("/book?date={date}"))
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("myBookings.0.slot", "morning")
        .equals("myBookings.1.slot", "afternoon");

    Ok(())
}
