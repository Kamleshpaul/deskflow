use app::jobs::SendBookingConfirmation;
use app::models::{Booking, BookingSeries, BookingSlot, BookingStatus, Company, CompanySettings, weekdays};
use laravel::mail::{self, Message};
use laravel::model::{create, update};
use laravel::testing::prelude::*;
use laravel::time::{Dates, ToSpan};

mod support;

#[laravel::test]
async fn a_weekly_series_books_free_dates_and_skips_conflicts(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let date = support::next_weekday(1);
    let end = date.plus(21.days());
    let mask = weekdays::bit(date.weekday());

    // Occupy the second occurrence so the series has to skip it.
    Booking::book(&demo.admin, &demo.seats[0], date.plus(7.days())).await?;

    let seat_id = demo.seats[0].id.to_string();
    let date_value = date.to_string();
    let end_value = end.to_string();
    let mask_value = mask.to_string();

    app.post("/bookings")
        .acting_as(&demo.member)
        .from("/")
        .form([
            ("seat_id", seat_id.as_str()),
            ("date", date_value.as_str()),
            ("slot", "full_day"),
            ("repeat_weekly", "1"),
            ("weekdays_mask", mask_value.as_str()),
            ("ends_on", end_value.as_str()),
        ])
        .follow_redirects()
        .await
        .assert_ok()
        .assert_inertia()
        .has_flash("success");

    let series = BookingSeries::query().first().await?.expect("a booking series");

    assert_eq!(series.weekdays, mask);
    assert_eq!(series.starts_on, date);
    assert_eq!(series.ends_on, end);
    assert!(series.cancelled_at.is_none());

    let series_bookings = Booking::query().filter(Booking::series_id.eq(series.id)).get().await?;

    assert_eq!(series_bookings.len(), 3);
    assert!(
        series_bookings
            .iter()
            .all(|booking| booking.date != date.plus(7.days()))
    );

    // The repeats are labelled in the user's own booking list.
    app.get("/my-bookings")
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .component("MyBookings")
        .equals("bookings.data.0.repeatsWeekly", true)
        .equals("bookings.data.0.seriesId", series.id);

    Ok(())
}

#[laravel::test]
async fn cancelling_a_series_only_touches_future_bookings(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let today = demo.company.today();
    let yesterday = today.minus(1.days());
    let tomorrow = today.plus(1.days());

    let series = create!(BookingSeries {
        company_id: demo.company.id,
        user_id: demo.member.id,
        seat_id: demo.seats[0].id,
        slot: BookingSlot::FullDay,
        weekdays: weekdays::WEEKDAYS,
        starts_on: yesterday,
        ends_on: tomorrow.plus(7.days()),
    })
    .await?;

    let past = create!(Booking {
        seat_id: demo.seats[0].id,
        user_id: demo.member.id,
        company_id: demo.company.id,
        date: yesterday,
        series_id: Some(series.id),
    })
    .await?;

    let future = create!(Booking {
        seat_id: demo.seats[1].id,
        user_id: demo.member.id,
        company_id: demo.company.id,
        date: tomorrow,
        series_id: Some(series.id),
    })
    .await?;

    app.delete(format!("/booking-series/{}", series.id))
        .acting_as(&demo.admin)
        .await
        .assert_redirect();

    assert_eq!(Booking::find_or_fail(past.id).await?.status, BookingStatus::Booked);
    assert_eq!(Booking::find_or_fail(future.id).await?.status, BookingStatus::Cancelled);
    assert!(BookingSeries::find_or_fail(series.id).await?.cancelled_at.is_some());

    Ok(())
}

#[laravel::test]
async fn another_companys_series_is_not_found(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let globex = Company::factory().create().await?;

    let series = create!(BookingSeries {
        company_id: globex.id,
        user_id: demo.member.id,
        seat_id: demo.seats[0].id,
        slot: BookingSlot::FullDay,
        weekdays: weekdays::WEEKDAYS,
        starts_on: demo.company.today(),
        ends_on: demo.company.today().plus(7.days()),
    })
    .await?;

    app.delete(format!("/booking-series/{}", series.id))
        .acting_as(&demo.member)
        .await
        .assert_not_found();

    assert!(BookingSeries::find_or_fail(series.id).await?.cancelled_at.is_none());

    Ok(())
}

#[laravel::test]
async fn repeat_requests_validate_weekdays_and_the_end_date(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let date = support::next_weekday(1);
    let seat_id = demo.seats[0].id.to_string();
    let date_value = date.to_string();

    // A weekday the company does not open.
    let closed = weekdays::SATURDAY.to_string();
    let end_value = date.plus(7.days()).to_string();

    app.post("/bookings")
        .acting_as(&demo.member)
        .from("/")
        .form([
            ("seat_id", seat_id.as_str()),
            ("date", date_value.as_str()),
            ("repeat_weekly", "1"),
            ("weekdays_mask", closed.as_str()),
            ("ends_on", end_value.as_str()),
        ])
        .await
        .assert_redirect_back_with_errors(&["weekdays_mask"]);

    // No weekday at all.
    app.post("/bookings")
        .acting_as(&demo.member)
        .from("/")
        .form([
            ("seat_id", seat_id.as_str()),
            ("date", date_value.as_str()),
            ("repeat_weekly", "1"),
            ("weekdays_mask", "0"),
            ("ends_on", end_value.as_str()),
        ])
        .await
        .assert_redirect_back_with_errors(&["weekdays_mask"]);

    // An end date past the booking window.
    let mask = weekdays::bit(date.weekday()).to_string();
    let too_far = demo.company.today().plus(31.days()).to_string();

    app.post("/bookings")
        .acting_as(&demo.member)
        .from("/")
        .form([
            ("seat_id", seat_id.as_str()),
            ("date", date_value.as_str()),
            ("repeat_weekly", "1"),
            ("weekdays_mask", mask.as_str()),
            ("ends_on", too_far.as_str()),
        ])
        .await
        .assert_redirect_back_with_errors(&["ends_on"]);

    assert_eq!(
        BookingSeries::query().count().await?,
        0,
        "no series should be created by an invalid request"
    );

    Ok(())
}

#[laravel::test]
async fn a_weekly_repeat_sends_one_email(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let mail = mail::fake();
    let day = support::next_weekday(1);
    let every_week = async |weeks: i64| {
        BookingSeries::create_weekly(
            demo.company.id,
            &demo.member,
            &demo.seats[0],
            day,
            day.plus((weeks * 7).days()),
            BookingSlot::FullDay,
            weekdays::bit(day.weekday()),
        )
        .await
    };

    every_week(2).await?;

    mail.assert_sent_times::<Message>(1);
    mail.assert_sent_where::<Message>(|sent| {
        sent.has_to(&demo.member.email)
            && sent.subject() == "Your desk is booked for 3 days (Full day)"
            && sent
                .text()
                .is_some_and(|text| text.contains(&day.plus(14.days()).strftime("%a %-d %b %Y").to_string()))
    });

    // Every day was taken, so there is nothing to confirm.
    assert_eq!(every_week(2).await?.booked, 0);
    mail.assert_sent_times::<Message>(1);

    Ok(())
}

#[laravel::test]
async fn a_repeat_cannot_start_centuries_ago(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let mut settings = CompanySettings::for_company(demo.company.id).await?.expect("settings");
    update!(settings { allow_past: true }).await?;

    app.post("/bookings")
        .acting_as(&demo.member)
        .form([
            ("seat_id", demo.seats[0].id.to_string()),
            ("date", "1500-01-01".to_owned()),
            ("repeat_weekly", "1".to_owned()),
            ("weekdays_mask", weekdays::MONDAY.to_string()),
            ("ends_on", support::next_weekday(1).to_string()),
        ])
        .await
        .assert_invalid(&["ends_on"]);
    assert_eq!(Booking::query().count().await?, 0);

    Ok(())
}

#[laravel::test]
async fn a_booking_cancelled_before_its_email_sends_none(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let mut booking = Booking::book(&demo.member, &demo.seats[0], support::next_weekday(1)).await?;
    booking.cancel().await?;
    let mail = mail::fake();

    app.job(SendBookingConfirmation { booking }).await.assert_succeeded();

    mail.assert_nothing_sent();

    Ok(())
}
