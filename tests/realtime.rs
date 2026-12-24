use app::events::{BookingCancelled, BookingCreated, DashboardStatsUpdated};
use app::jobs::{RecalculateDailyStats, SimulateBooking};
use app::models::{Booking, BookingStatus, User};
use laravel::broadcast;
use laravel::event;
use laravel::queue;
use laravel::testing::prelude::*;
use serde_json::json;

mod support;

#[laravel::test]
async fn company_channel_allows_members_and_denies_outsiders(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let outsider = User::factory().create().await?;
    let channel = format!("private-company.{}", demo.company.id);

    app.post("/broadcasting/auth")
        .acting_as(&demo.member)
        .json(json!({
            "socket_id": "1234.5678",
            "channel_name": channel,
            "connection": "reverb",
        }))
        .await
        .assert_ok();

    app.post("/broadcasting/auth")
        .acting_as(&outsider)
        .json(json!({
            "socket_id": "1234.5678",
            "channel_name": channel,
            "connection": "reverb",
        }))
        .await
        .assert_status(403);

    Ok(())
}

#[laravel::test]
async fn the_company_channel_denies_members_outside_the_allowed_domains(app: Application) -> laravel::Result<()> {
    let mut demo = support::demo().await?;
    support::allow_domains(&mut demo.company, &["only-this-domain.test"]).await?;

    app.post("/broadcasting/auth")
        .acting_as(&demo.member)
        .json(json!({
            "socket_id": "1234.5678",
            "channel_name": format!("private-company.{}", demo.company.id),
            "connection": "reverb",
        }))
        .await
        .assert_status(403);

    Ok(())
}

#[laravel::test]
async fn pages_share_the_public_reverb_settings_without_the_secret(app: Application) -> laravel::Result<()> {
    app.get("/login")
        .await
        .assert_inertia()
        .has("reverb")
        .has("reverb.key")
        .has("reverb.host")
        .has("reverb.port")
        .has("reverb.scheme")
        .missing("reverb.secret");

    Ok(())
}

#[laravel::test]
async fn booking_a_seat_dispatches_booking_created(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let date = support::next_weekday(1);
    let events = event::fake();

    let booking = Booking::book(&demo.member, &demo.seats[0], date).await?;

    events.assert_dispatched_where::<BookingCreated>(|event| {
        event.booking_id == booking.id
            && event.seat_id == demo.seats[0].id
            && event.seat_label == demo.seats[0].label
            && event.room_id == demo.room.id
            && event.user_id == demo.member.id
            && event.user_name == demo.member.name
            && event.date == date
            && event.company_id == demo.company.id
    });

    Ok(())
}

#[laravel::test]
async fn cancelling_a_booking_dispatches_booking_cancelled(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let date = support::next_weekday(1);

    let mut booking = Booking::book(&demo.member, &demo.seats[0], date).await?;
    let events = event::fake();

    booking.cancel().await?;

    events.assert_dispatched_where::<BookingCancelled>(|event| {
        event.booking_id == booking.id && event.company_id == demo.company.id && event.date == date
    });

    Ok(())
}

#[laravel::test]
async fn booking_events_queue_a_stats_recalculation(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let date = support::next_weekday(1);
    let queue = queue::fake();

    app.listener(
        app::listeners::recalculate_stats_after_booking,
        BookingCreated {
            booking_id: 1,
            seat_id: demo.seats[0].id,
            seat_label: demo.seats[0].label.clone(),
            room_id: demo.room.id,
            room_name: demo.room.name.clone(),
            user_id: demo.member.id,
            user_name: demo.member.name.clone(),
            date,
            slot: app::models::BookingSlot::FullDay,
            company_id: demo.company.id,
        },
    )
    .await?;

    queue.assert_pushed_where::<RecalculateDailyStats>(|job| job.company_id == demo.company.id && job.date == date);

    Ok(())
}

#[laravel::test]
async fn recalculating_daily_stats_broadcasts_the_occupancy(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let date = support::next_weekday(1);

    let events = event::fake();
    Booking::book(&demo.member, &demo.seats[0], date).await?;
    Booking::book(&demo.admin, &demo.seats[1], date).await?;
    drop(events);

    let broadcasts = broadcast::fake();

    _app.job(RecalculateDailyStats {
        company_id: demo.company.id,
        date,
    })
    .await
    .assert_succeeded();

    broadcasts.assert_broadcasted_where::<DashboardStatsUpdated>(|broadcast| {
        broadcast.channels == [format!("private-company.{}", demo.company.id)]
            && broadcast.payload["booked"] == 2.0
            && broadcast.payload["total_active_seats"] == 3
            && broadcast.payload["occupancy"] == 66.7
    });

    Ok(())
}

#[laravel::test]
async fn simulate_bookings_dispatches_the_requested_jobs(app: Application) -> laravel::Result<()> {
    support::demo().await?;
    let queue = queue::fake();

    app.command("simulate:bookings --company=acme --count=5 --days=7")
        .await
        .assert_successful();

    queue.assert_pushed_times::<SimulateBooking>(5);

    Ok(())
}

#[laravel::test]
async fn simulated_bookings_do_not_collide(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    app.command("simulate:bookings --company=acme --count=5 --days=7")
        .await
        .assert_successful();

    let booked = Booking::query()
        .filter(Booking::company_id.eq(demo.company.id) & Booking::status.eq(BookingStatus::Booked))
        .count()
        .await?;

    assert_eq!(booked, 5);

    Ok(())
}
