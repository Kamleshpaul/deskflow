use app::models::Booking;
use laravel::testing::prelude::*;
use laravel::time::civil::date;

mod support;

#[laravel::test]
async fn the_dashboard_uses_the_companys_timezone(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    demo.company.clone().update().timezone("Pacific/Kiritimati").await?;

    // 23:30 UTC is already the next day in Kiritimati (UTC+14).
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
async fn booking_rules_use_the_companys_today(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    demo.company.clone().update().timezone("America/New_York").await?;

    // 02:00 UTC on January 16 is still January 15 in New York.
    _app.travel_to(date(2026, 1, 16).at(2, 0, 0, 0).in_tz("UTC")?.timestamp());

    let booking = Booking::book(&demo.member, &demo.seats[0], date(2026, 1, 15)).await?;

    assert_eq!(booking.date, date(2026, 1, 15));

    Ok(())
}
