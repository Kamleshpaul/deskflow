use app::events::BookingCreated;
use app::models::{
    Booking, BookingError, BookingStatus, Building, Company, CompanySettings, Location, Role, Room, Seat, User,
};
use laravel::event;
use laravel::model::{create, update};
use laravel::testing::prelude::*;
use laravel::time::{Dates, ToSpan};

mod support;

#[laravel::test]
async fn members_can_book_a_free_seat(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let date = support::next_weekday(1);
    let seat_id = demo.seats[0].id.to_string();
    let date_value = date.to_string();
    let events = event::fake();

    app.post("/bookings")
        .acting_as(&demo.member)
        .form([("seat_id", seat_id.as_str()), ("date", date_value.as_str())])
        .await
        .assert_redirect();

    app.assert_database_has(
        "bookings",
        json!({
            "seat_id": demo.seats[0].id,
            "user_id": demo.member.id,
            "company_id": demo.company.id,
            "date": date_value,
            "status": "booked",
        }),
    )
    .await;

    events.assert_dispatched_where::<BookingCreated>(|event| {
        event.seat_id == demo.seats[0].id && event.company_id == demo.company.id && event.date == date
    });

    Ok(())
}

#[laravel::test]
async fn booking_a_taken_seat_is_rejected_with_an_error_flash(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let date = support::next_weekday(1);
    Booking::book(&demo.member, &demo.seats[0], date).await?;

    let seat_id = demo.seats[0].id.to_string();
    let date_value = date.to_string();

    app.post("/bookings")
        .acting_as(&demo.admin)
        .form([("seat_id", seat_id.as_str()), ("date", date_value.as_str())])
        .from("/")
        .follow_redirects()
        .await
        .assert_ok()
        .assert_inertia()
        .has_flash("error");

    app.assert_database_count("bookings", 1).await;

    Ok(())
}

#[laravel::test]
async fn booking_a_second_seat_on_the_same_day_is_rejected(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let date = support::next_weekday(1);
    Booking::book(&demo.member, &demo.seats[0], date).await?;

    let seat_id = demo.seats[1].id.to_string();
    let date_value = date.to_string();

    app.post("/bookings")
        .acting_as(&demo.member)
        .form([("seat_id", seat_id.as_str()), ("date", date_value.as_str())])
        .from("/")
        .follow_redirects()
        .await
        .assert_ok()
        .assert_inertia()
        .has_flash("error");

    app.assert_database_count("bookings", 1).await;

    Ok(())
}

#[laravel::test]
async fn booking_a_past_date_is_rejected(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let yesterday = laravel::time::today().minus(1.day());
    let seat_id = demo.seats[0].id.to_string();
    let date_value = yesterday.to_string();

    app.post("/bookings")
        .acting_as(&demo.member)
        .form([("seat_id", seat_id.as_str()), ("date", date_value.as_str())])
        .from("/")
        .follow_redirects()
        .await
        .assert_ok()
        .assert_inertia()
        .has_flash("error");

    app.assert_database_count("bookings", 0).await;

    Ok(())
}

#[laravel::test]
async fn booking_a_disallowed_weekday_is_rejected(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let mut settings = CompanySettings::for_company(demo.company.id).await?.expect("settings");
    settings.update().allowed_weekdays(0).await?;

    let date = support::next_weekday(1);
    let seat_id = demo.seats[0].id.to_string();
    let date_value = date.to_string();

    app.post("/bookings")
        .acting_as(&demo.member)
        .form([("seat_id", seat_id.as_str()), ("date", date_value.as_str())])
        .from("/")
        .follow_redirects()
        .await
        .assert_ok()
        .assert_inertia()
        .has_flash("error");

    app.assert_database_count("bookings", 0).await;

    Ok(())
}

#[laravel::test]
async fn users_cannot_cancel_someone_elses_booking_but_admins_can(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let other = User::factory().create().await?;
    support::join(&demo.company, &other, Role::User).await?;

    let date = support::next_weekday(1);
    let booking = Booking::book(&demo.member, &demo.seats[0], date).await?;

    app.delete(format!("/bookings/{}", booking.id))
        .acting_as(&other)
        .await
        .assert_forbidden();

    assert_eq!(Booking::find_or_fail(booking.id).await?.status, BookingStatus::Booked);

    app.delete(format!("/bookings/{}", booking.id))
        .acting_as(&demo.admin)
        .await
        .assert_redirect();

    assert_eq!(
        Booking::find_or_fail(booking.id).await?.status,
        BookingStatus::Cancelled
    );

    Ok(())
}

#[laravel::test]
async fn another_companys_room_seat_and_booking_are_not_found(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    let globex = create!(Company {
        name: "Globex",
        slug: "globex",
        invite_code: "GLOBEX-DEMO",
        timezone: "UTC",
    })
    .await?;
    let location = create!(Location {
        company: &globex,
        name: "NY",
    })
    .await?;
    let building = create!(Building {
        location: &location,
        name: "HQ"
    })
    .await?;
    let room = create!(Room {
        building: &building,
        name: "Ground",
        level: 0,
        plan_width: 100.0,
        plan_height: 100.0,
    })
    .await?;
    let seat = Seat::factory().for_(Seat::room, &room).create().await?;
    let booking = Booking::factory()
        .for_(Booking::seat, &seat)
        .for_(Booking::user, &demo.member)
        .for_(Booking::company, &globex)
        .create()
        .await?;

    app.get(format!("/rooms/{}", room.id))
        .acting_as(&demo.member)
        .await
        .assert_not_found();

    let seat_id = seat.id.to_string();
    let date_value = support::next_weekday(1).to_string();

    app.post("/bookings")
        .acting_as(&demo.member)
        .form([("seat_id", seat_id.as_str()), ("date", date_value.as_str())])
        .await
        .assert_not_found();

    app.delete(format!("/bookings/{}", booking.id))
        .acting_as(&demo.member)
        .await
        .assert_not_found();

    Ok(())
}

#[laravel::test]
async fn my_bookings_only_lists_my_own(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let date = support::next_weekday(1);

    Booking::book(&demo.member, &demo.seats[0], date).await?;
    Booking::book(&demo.admin, &demo.seats[1], date).await?;

    let page = app.get("/my-bookings").acting_as(&demo.member).await;

    page.assert_ok()
        .assert_inertia()
        .component("MyBookings")
        .equals("tab", "upcoming")
        .has_count("bookings.data", 1)
        .equals("bookings.data.0.seatLabel", "A-01");

    Ok(())
}

#[laravel::test]
async fn the_dashboard_shares_today_occupancy_and_activity(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    create!(Booking {
        seat: &demo.seats[0],
        user: &demo.member,
        company: &demo.company,
        date: laravel::time::today(),
    })
    .await?;

    app.get("/dashboard")
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Dashboard")
        .equals("today.booked", 1.0)
        .equals("today.myBooking.seatLabel", "A-01")
        .has("today.occupancy")
        .has_count("occupancy", 14)
        .has_count("rooms", 1)
        .equals("rooms.0.total", 3)
        .has("activity");

    Ok(())
}

#[laravel::test]
async fn the_book_page_lists_rooms_with_availability(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let date = support::next_weekday(1);
    let date_value = date.to_string();

    app.get(format!("/book?date={date_value}"))
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Book/Index")
        .equals("date", date_value)
        .equals("canBook", true)
        .equals("locations.0.name", "Berlin")
        .equals("locations.0.buildings.0.rooms.0.free", 3);

    Ok(())
}

#[laravel::test]
async fn the_room_map_marks_booked_seats(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let date = support::next_weekday(1);
    let booking = Booking::book(&demo.member, &demo.seats[0], date).await?;
    let date_value = date.to_string();

    let seat_key = demo.seats[0].id.to_string();

    app.get(format!("/rooms/{}?date={date_value}", demo.room.id))
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Rooms/Show")
        .equals("date", date_value)
        .equals("currentUserId", demo.member.id)
        .equals(&format!("bookings.{seat_key}.userName"), demo.member.name.as_str())
        .equals("myBooking.id", booking.id)
        .has_count("seats", 3);

    Ok(())
}

#[laravel::test]
async fn admins_see_every_booking_and_can_filter_by_person(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let date = support::next_weekday(1);

    Booking::book(&demo.member, &demo.seats[0], date).await?;
    Booking::book(&demo.admin, &demo.seats[1], date).await?;

    app.get("/admin/bookings")
        .acting_as(&demo.member)
        .await
        .assert_forbidden();

    app.get("/admin/bookings")
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Admin/Bookings")
        .equals("bookings.total", 2)
        .has_count("locations", 1)
        .has_count("rooms", 1);

    app.get(format!("/admin/bookings?user={}", demo.member.email))
        .acting_as(&demo.admin)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("bookings.total", 1)
        .equals("bookings.data.0.user.id", demo.member.id);

    Ok(())
}

#[laravel::test]
async fn admin_bookings_rejects_another_companys_location_filter(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let globex = Company::factory().create().await?;
    let location = create!(Location {
        company: &globex,
        name: "NY",
    })
    .await?;

    app.get(format!("/admin/bookings?location_id={}", location.id))
        .acting_as(&demo.admin)
        .await
        .assert_not_found();

    Ok(())
}

#[laravel::test]
async fn a_user_without_a_company_is_sent_to_onboarding_from_admin_bookings(app: Application) -> laravel::Result<()> {
    let _demo = support::demo().await?;
    let outsider = User::factory().create().await?;

    app.get("/admin/bookings")
        .acting_as(&outsider)
        .await
        .assert_redirect_to("/onboarding");

    Ok(())
}

#[laravel::test]
async fn the_company_dashboard_requires_a_membership(app: Application) -> laravel::Result<()> {
    let _demo = support::demo().await?;
    let outsider = User::factory().create().await?;

    app.get("/dashboard")
        .acting_as(&outsider)
        .await
        .assert_redirect_to("/onboarding");

    Ok(())
}

#[laravel::test]
async fn a_far_future_date_is_rejected_with_a_flash(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let seat_id = demo.seats[0].id.to_string();

    app.post("/bookings")
        .acting_as(&demo.member)
        .form([("seat_id", seat_id.as_str()), ("date", "9999-12-31")])
        .from("/")
        .follow_redirects()
        .await
        .assert_ok()
        .assert_inertia()
        .has_flash("error");

    app.assert_database_count("bookings", 0).await;

    Ok(())
}

#[laravel::test]
async fn members_can_move_their_booking_to_another_seat(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let date = support::next_weekday(1);
    let old = Booking::book(&demo.member, &demo.seats[0], date).await?;

    let seat_id = demo.seats[1].id.to_string();
    let date_value = date.to_string();
    let replaces = old.id.to_string();

    app.post("/bookings")
        .acting_as(&demo.member)
        .form([
            ("seat_id", seat_id.as_str()),
            ("date", date_value.as_str()),
            ("replaces", replaces.as_str()),
        ])
        .from("/")
        .follow_redirects()
        .await
        .assert_ok()
        .assert_inertia()
        .has_flash("success");

    app.assert_database_has("bookings", json!({ "id": old.id, "status": "cancelled" }))
        .await;
    app.assert_database_has(
        "bookings",
        json!({ "seat_id": demo.seats[1].id, "user_id": demo.member.id, "date": date_value, "status": "booked" }),
    )
    .await;

    Ok(())
}

#[laravel::test]
async fn moving_onto_a_taken_seat_keeps_your_seat(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let date = support::next_weekday(1);
    let old = Booking::book(&demo.member, &demo.seats[0], date).await?;
    Booking::book(&demo.admin, &demo.seats[1], date).await?;

    let seat_id = demo.seats[1].id.to_string();
    let date_value = date.to_string();
    let replaces = old.id.to_string();

    app.post("/bookings")
        .acting_as(&demo.member)
        .form([
            ("seat_id", seat_id.as_str()),
            ("date", date_value.as_str()),
            ("replaces", replaces.as_str()),
        ])
        .from("/")
        .follow_redirects()
        .await
        .assert_ok()
        .assert_inertia()
        .has_flash("error");

    app.assert_database_has(
        "bookings",
        json!({ "seat_id": demo.seats[0].id, "user_id": demo.member.id, "date": date_value, "status": "booked" }),
    )
    .await;

    // The move ran in one transaction and rolled back: the very same booking is still live,
    // never cancelled and booked again.
    let kept = Booking::find_or_fail(old.id).await?;
    assert_eq!(kept.status, BookingStatus::Booked);
    app.assert_database_count("bookings", 2).await;

    Ok(())
}

#[laravel::test]
async fn members_cannot_move_someone_elses_booking(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let date = support::next_weekday(1);
    let theirs = Booking::book(&demo.admin, &demo.seats[0], date).await?;

    let seat_id = demo.seats[1].id.to_string();
    let date_value = date.to_string();
    let replaces = theirs.id.to_string();

    app.post("/bookings")
        .acting_as(&demo.member)
        .form([
            ("seat_id", seat_id.as_str()),
            ("date", date_value.as_str()),
            ("replaces", replaces.as_str()),
        ])
        .from("/")
        .follow_redirects()
        .await
        .assert_ok()
        .assert_inertia()
        .has_flash("error");

    app.assert_database_has("bookings", json!({ "id": theirs.id, "status": "booked" }))
        .await;
    app.assert_database_count("bookings", 1).await;

    Ok(())
}

#[laravel::test]
async fn a_finished_booking_cannot_be_cancelled(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let booking = create!(Booking {
        seat: &demo.seats[0],
        user: &demo.member,
        company: &demo.company,
        date: support::next_weekday(1).minus(30.days()),
    })
    .await?;

    let cancel = async || {
        app.delete(format!("/bookings/{}", booking.id))
            .acting_as(&demo.member)
            .from("/my-bookings")
            .follow_redirects()
            .await
            .assert_ok()
            .assert_inertia()
    };

    cancel().await.has_flash("error");
    assert_eq!(Booking::find_or_fail(booking.id).await?.status, BookingStatus::Booked);

    // Companies that let people book past days let them take a mistake back.
    let mut settings = CompanySettings::first_where(CompanySettings::company_id.eq(demo.company.id))
        .await?
        .expect("settings");
    update!(settings { allow_past: true }).await?;
    cancel().await.has_flash("success");
    assert_eq!(
        Booking::find_or_fail(booking.id).await?.status,
        BookingStatus::Cancelled
    );

    Ok(())
}

#[laravel::test]
async fn a_page_past_the_end_shows_the_last_page_of_bookings(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let first = support::next_weekday(1);
    for day in 0..11 {
        create!(Booking {
            seat: &demo.seats[0],
            user: &demo.member,
            company: &demo.company,
            date: first.plus(day.days()),
        })
        .await?;
    }
    let last = Booking::query()
        .order_by(Booking::date.desc())
        .first()
        .await?
        .expect("a booking");

    app.delete(format!("/bookings/{}", last.id))
        .acting_as(&demo.member)
        .from("/my-bookings?tab=upcoming&page=2")
        .follow_redirects()
        .await
        .assert_ok()
        .assert_inertia()
        .has_count("bookings.data", 10)
        .equals("bookings.current_page", 1);

    Ok(())
}

#[laravel::test]
async fn a_seat_switched_off_after_the_page_loaded_cannot_be_booked(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let mut saved = demo.seats[0].clone();
    update!(saved { is_active: false }).await?;

    let error = Booking::book(&demo.member, &demo.seats[0], support::next_weekday(1))
        .await
        .expect_err("the seat is off");
    assert!(matches!(
        error.downcast_ref::<BookingError>(),
        Some(BookingError::SeatInactive)
    ));

    Ok(())
}

#[laravel::test]
async fn hand_edited_filters_never_break_a_page(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let room = format!("/rooms/{}", demo.room.id);
    let requests = [
        (&demo.member, "/dashboard?room=18446744073709551615".to_owned()),
        (&demo.member, "/dashboard?date=9999-12-31".to_owned()),
        (&demo.member, "/dashboard?date=-009999-01-01".to_owned()),
        (&demo.member, "/book?date=9999-12-31".to_owned()),
        (&demo.member, "/book?date=-009999-01-01".to_owned()),
        (&demo.member, format!("{room}?date=9999-12-31")),
        (&demo.member, format!("{room}?date=-009999-01-01")),
        (&demo.member, "/my-bookings?page=18446744073709551615".to_owned()),
        (&demo.admin, "/admin/reports?to=-009999-01-01".to_owned()),
        (
            &demo.admin,
            "/admin/reports?from=-009999-01-01&to=9999-12-31".to_owned(),
        ),
        (&demo.admin, "/admin/reports?from=9999-12-31".to_owned()),
        (&demo.admin, "/admin/bookings?room_id=18446744073709551615".to_owned()),
        (&demo.admin, "/admin/bookings?user=%25%27%22".to_owned()),
    ];

    let mut broken = Vec::new();
    for (user, path) in requests {
        let status = app.get(&path).acting_as(user).await.status().as_u16();
        if status >= 500 {
            broken.push((path, status));
        }
    }
    assert!(broken.is_empty(), "{broken:?}");

    Ok(())
}
