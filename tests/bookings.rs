use app::models::{Booking, BookingStatus};
use laravel::testing::prelude::*;

mod support;

use support::next_weekday;

#[laravel::test]
async fn the_same_seat_cannot_be_booked_twice_on_one_day(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let date = next_weekday(1);

    Booking::book(&demo.member, &demo.seats[0], date).await?;

    let error = Booking::book(&demo.admin, &demo.seats[0], date).await.unwrap_err();

    assert!(error.to_string().contains("already booked"), "{error}");
    assert_eq!(
        Booking::query()
            .filter(Booking::seat_id.eq(demo.seats[0].id))
            .count()
            .await?,
        1
    );

    Ok(())
}

#[laravel::test]
async fn the_same_user_cannot_book_twice_on_one_day(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let date = next_weekday(1);

    Booking::book(&demo.member, &demo.seats[0], date).await?;

    let error = Booking::book(&demo.member, &demo.seats[1], date).await.unwrap_err();

    assert!(error.to_string().contains("already have a booking"), "{error}");

    Ok(())
}

#[laravel::test]
async fn cancelling_a_booking_frees_the_seat(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let date = next_weekday(1);

    let mut booking = Booking::book(&demo.member, &demo.seats[0], date).await?;
    booking.cancel().await?;

    assert_eq!(booking.status, BookingStatus::Cancelled);

    let rebooked = Booking::book(&demo.admin, &demo.seats[0], date).await?;

    assert_eq!(rebooked.status, BookingStatus::Booked);
    assert_eq!(rebooked.seat_id, demo.seats[0].id);

    Ok(())
}

#[laravel::test]
async fn a_past_date_is_rejected(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let yesterday = laravel::time::today().minus(1.day());

    let error = Booking::book(&demo.member, &demo.seats[0], yesterday)
        .await
        .unwrap_err();

    assert!(error.to_string().contains("past date"), "{error}");

    Ok(())
}

#[laravel::test]
async fn a_disallowed_weekday_is_rejected(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let date = next_weekday(1);

    let mut settings = app::models::CompanySettings::for_company(demo.company.id)
        .await?
        .expect("settings");
    settings.update().allowed_weekdays(0).await?;

    let error = Booking::book(&demo.member, &demo.seats[0], date).await.unwrap_err();

    assert!(error.to_string().contains("not allowed"), "{error}");

    Ok(())
}

#[laravel::test]
async fn a_date_beyond_the_company_limit_is_rejected(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let mut settings = app::models::CompanySettings::for_company(demo.company.id)
        .await?
        .expect("settings");
    settings.update().max_days_ahead(0).await?;

    let date = next_weekday(1);

    let error = Booking::book(&demo.member, &demo.seats[0], date).await.unwrap_err();

    assert!(error.to_string().contains("days ahead"), "{error}");

    Ok(())
}

#[laravel::test]
async fn an_inactive_seat_cannot_be_booked(_app: Application) -> laravel::Result<()> {
    let mut demo = support::demo().await?;
    let date = next_weekday(1);

    demo.seats[0].update().is_active(false).await?;

    let error = Booking::book(&demo.member, &demo.seats[0], date).await.unwrap_err();

    assert!(error.to_string().contains("not active"), "{error}");

    Ok(())
}

#[laravel::test]
async fn the_max_days_ahead_boundary_is_inclusive(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let today = laravel::time::today();
    let mut settings = app::models::CompanySettings::for_company(demo.company.id)
        .await?
        .expect("settings");
    settings
        .update()
        .allowed_weekdays(app::models::weekdays::ALL)
        .max_days_ahead(7)
        .await?;

    Booking::book(&demo.member, &demo.seats[0], today.plus(7.days())).await?;

    let error = Booking::book(&demo.admin, &demo.seats[1], today.plus(8.days()))
        .await
        .unwrap_err();

    assert!(error.to_string().contains("days ahead"), "{error}");

    Ok(())
}

#[laravel::test]
async fn cancelling_an_already_cancelled_booking_is_idempotent(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let mut booking = Booking::book(&demo.member, &demo.seats[0], next_weekday(1)).await?;

    booking.cancel().await?;
    let updated_at = booking.updated_at;

    booking.cancel().await?;

    assert_eq!(booking.status, BookingStatus::Cancelled);
    assert_eq!(booking.updated_at, updated_at);

    Ok(())
}
