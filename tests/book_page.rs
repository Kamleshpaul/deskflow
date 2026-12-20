use app::models::Booking;
use laravel::testing::prelude::*;
use serde_json::Value;

mod support;

#[laravel::test]
async fn book_page_shows_your_booking_for_the_selected_day(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let date = support::next_weekday(1);
    let seat = &demo.seats[0];

    Booking::book(&demo.member, seat, date).await?;

    app.get(format!("/book?date={date}"))
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Book/Index")
        .equals("myBooking.seatLabel", seat.label.as_str())
        .equals("myBooking.roomId", demo.room.id)
        .equals("myBooking.roomName", demo.room.name.as_str());

    Ok(())
}

#[laravel::test]
async fn book_page_has_no_booking_for_other_people_or_days(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let date = support::next_weekday(1);

    Booking::book(&demo.member, &demo.seats[0], date).await?;

    app.get(format!("/book?date={date}"))
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("myBooking", Value::Null);

    let other_day = support::next_weekday(8);
    app.get(format!("/book?date={other_day}"))
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("myBooking", Value::Null);

    Ok(())
}

#[laravel::test]
async fn a_far_future_date_still_renders_the_room_map(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    app.get(format!("/rooms/{}?date=9999-12-31", demo.room.id))
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Rooms/Show")
        .has("prevDate")
        .has("nextDate");

    Ok(())
}
