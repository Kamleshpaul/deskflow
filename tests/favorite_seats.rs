use app::models::{
    Booking, BookingSlot, Building, Company, CompanySettings, FavoriteSeat, Floor, Location, Role, Seat, User, weekdays,
};
use laravel::model::create;
use laravel::testing::prelude::*;
use laravel::time::ToSpan;
use serde_json::json;

mod support;

async fn favorites_of(user: &User, seat: &Seat) -> laravel::Result<u64> {
    FavoriteSeat::query()
        .filter(FavoriteSeat::user_id.eq(user.id) & FavoriteSeat::seat_id.eq(seat.id))
        .count()
        .await
}

/// Half-day slots are opt-in, so slot-aware tests flip the setting first.
async fn enable_half_days(demo: &support::Demo) -> laravel::Result<()> {
    let mut settings = CompanySettings::for_company(demo.company.id).await?.expect("settings");
    settings.update().half_day_slots(true).await?;
    Ok(())
}

#[laravel::test]
async fn members_can_star_and_unstar_a_seat(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let seat = &demo.seats[0];
    let url = format!("/favorites/{}", seat.id);

    app.post(url.as_str())
        .acting_as(&demo.member)
        .from("/book")
        .await
        .assert_redirect_back();

    assert_eq!(favorites_of(&demo.member, seat).await?, 1);

    // Repeating the request keeps a single row.
    app.post(url.as_str())
        .acting_as(&demo.member)
        .from("/book")
        .await
        .assert_redirect_back();

    assert_eq!(favorites_of(&demo.member, seat).await?, 1);

    app.delete(url.as_str())
        .acting_as(&demo.member)
        .from("/book")
        .await
        .assert_redirect_back();

    assert_eq!(favorites_of(&demo.member, seat).await?, 0);

    // Removing a favorite that is already gone is a no-op.
    app.delete(url.as_str())
        .acting_as(&demo.member)
        .from("/book")
        .await
        .assert_redirect_back();

    assert_eq!(favorites_of(&demo.member, seat).await?, 0);

    Ok(())
}

#[laravel::test]
async fn a_taken_seat_can_still_be_starred(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let date = support::next_weekday(1);
    Booking::book(&demo.admin, &demo.seats[0], date).await?;
    let url = format!("/favorites/{}", demo.seats[0].id);
    let from = format!("/floors/{}?date={date}", demo.floor.id);

    app.post(url.as_str())
        .acting_as(&demo.member)
        .from(from.as_str())
        .await
        .assert_redirect_back();

    assert_eq!(favorites_of(&demo.member, &demo.seats[0]).await?, 1);

    // The star comes off again even though the seat stays booked.
    app.delete(url.as_str())
        .acting_as(&demo.member)
        .from(from.as_str())
        .await
        .assert_redirect_back();

    assert_eq!(favorites_of(&demo.member, &demo.seats[0]).await?, 0);

    Ok(())
}

#[laravel::test]
async fn inactive_seats_can_only_be_unstarred(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let mut seat = Seat::find_or_fail(demo.seats[0].id).await?;
    let url = format!("/favorites/{}", seat.id);

    // Star it while it is active, then deactivate it.
    app.post(url.as_str())
        .acting_as(&demo.member)
        .from("/book")
        .await
        .assert_redirect_back();
    seat.update().is_active(false).await?;

    // The existing star can still be removed...
    app.delete(url.as_str())
        .acting_as(&demo.member)
        .from("/book")
        .await
        .assert_redirect_back();
    assert_eq!(favorites_of(&demo.member, &seat).await?, 0);

    // ...but an inactive seat cannot be starred again.
    app.post(url.as_str())
        .acting_as(&demo.member)
        .from("/book")
        .await
        .assert_redirect_back_with_errors(&["seat_id"]);
    assert_eq!(favorites_of(&demo.member, &seat).await?, 0);

    Ok(())
}

#[laravel::test]
async fn favorites_are_slot_aware_when_half_days_are_on(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    enable_half_days(&demo).await?;
    let first = support::next_weekday(1);

    for seat in [&demo.seats[0], &demo.seats[1], &demo.seats[2]] {
        create!(FavoriteSeat {
            user: &demo.member,
            seat,
        })
        .await?;
    }

    // A morning held by someone else leaves the afternoon free.
    Booking::book_slot(&demo.admin, &demo.seats[0], first, BookingSlot::Morning).await?;

    app.get(format!("/book?date={first}"))
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Book/Index")
        .equals("favoriteSeats.0.status", "partly")
        .equals("favoriteSeats.0.slots.morning", "taken")
        .equals("favoriteSeats.0.slots.afternoon", "free")
        .equals("favoriteSeats.0.availableSlots", json!(["afternoon"]))
        .equals("favoriteSeats.1.status", "free")
        .equals(
            "favoriteSeats.1.availableSlots",
            json!(["full_day", "morning", "afternoon"]),
        );

    // Quick booking the free half is exactly what the server accepts.
    let seat_id = demo.seats[0].id.to_string();
    let date_value = first.to_string();

    app.post("/bookings")
        .acting_as(&demo.member)
        .form([
            ("seat_id", seat_id.as_str()),
            ("date", date_value.as_str()),
            ("slot", "afternoon"),
        ])
        .await
        .assert_redirect();

    app.assert_database_has(
        "bookings",
        json!({
            "seat_id": demo.seats[0].id,
            "user_id": demo.member.id,
            "date": date_value,
            "slot": "afternoon",
        }),
    )
    .await;

    // With both halves held (one yours) the seat is yours and nothing is left to book.
    app.get(format!("/book?date={first}"))
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Book/Index")
        .equals("favoriteSeats.0.status", "yours")
        .equals("favoriteSeats.0.slots.morning", "taken")
        .equals("favoriteSeats.0.slots.afternoon", "yours")
        .equals("favoriteSeats.0.availableSlots", json!([]));

    // Your own half still counts as partly while the other half is free.
    let second = first.plus(7.days());
    Booking::book_slot(&demo.member, &demo.seats[1], second, BookingSlot::Morning).await?;

    app.get(format!("/book?date={second}"))
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Book/Index")
        .equals("favoriteSeats.1.status", "partly")
        .equals("favoriteSeats.1.slots.morning", "yours")
        .equals("favoriteSeats.1.slots.afternoon", "free")
        .equals("favoriteSeats.1.availableSlots", json!(["afternoon"]));

    // A full day by someone else fills both halves.
    let third = second.plus(7.days());
    Booking::book_slot(&demo.admin, &demo.seats[2], third, BookingSlot::FullDay).await?;

    app.get(format!("/book?date={third}"))
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Book/Index")
        .equals("favoriteSeats.2.status", "taken")
        .equals("favoriteSeats.2.slots.morning", "taken")
        .equals("favoriteSeats.2.slots.afternoon", "taken")
        .equals("favoriteSeats.2.availableSlots", json!([]));

    Ok(())
}

#[laravel::test]
async fn a_seat_can_only_be_starred_once_per_user(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    create!(FavoriteSeat {
        user: &demo.member,
        seat: &demo.seats[0],
    })
    .await?;

    let duplicate = create!(FavoriteSeat {
        user: &demo.member,
        seat: &demo.seats[0],
    })
    .await;

    assert!(duplicate.is_err());

    Ok(())
}

#[laravel::test]
async fn another_companys_seat_cannot_be_starred(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    let globex = Company::factory().create().await?;
    let globex_admin = User::factory().create().await?;
    support::join(&globex, &globex_admin, Role::Admin).await?;

    let location = Location::factory().for_(Location::company, &globex).create().await?;
    let building = Building::factory().for_(Building::location, &location).create().await?;
    let floor = Floor::factory().for_(Floor::building, &building).create().await?;
    let globex_seat = Seat::factory().for_(Seat::floor, &floor).create().await?;

    app.post(format!("/favorites/{}", globex_seat.id))
        .acting_as(&demo.member)
        .await
        .assert_not_found();

    app.post(format!("/favorites/{}", demo.seats[0].id))
        .acting_as(&globex_admin)
        .await
        .assert_not_found();

    app.delete(format!("/favorites/{}", globex_seat.id))
        .acting_as(&demo.member)
        .await
        .assert_not_found();

    Ok(())
}

#[laravel::test]
async fn favorites_are_capped_per_user(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    Seat::factory()
        .count(18)
        .for_(Seat::floor, &demo.floor)
        .create()
        .await?;

    let seats = Seat::query()
        .filter(Seat::floor_id.eq(demo.floor.id))
        .order_by(Seat::id)
        .get()
        .await?;

    for seat in seats.iter().take(FavoriteSeat::LIMIT as usize) {
        create!(FavoriteSeat {
            user: &demo.member,
            seat,
        })
        .await?;
    }

    app.post(format!("/favorites/{}", seats[FavoriteSeat::LIMIT as usize].id))
        .acting_as(&demo.member)
        .from("/book")
        .await
        .assert_redirect_back_with_errors(&["seat_id"]);

    assert_eq!(FavoriteSeat::count_for_user(demo.member.id).await?, FavoriteSeat::LIMIT);

    Ok(())
}

#[laravel::test]
async fn the_book_page_lists_favorites_with_their_status(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let date = support::next_weekday(1);
    let mut extra = Seat::factory().for_(Seat::floor, &demo.floor).create().await?;

    create!(FavoriteSeat {
        user: &demo.member,
        seat: &demo.seats[0],
    })
    .await?;
    create!(FavoriteSeat {
        user: &demo.member,
        seat: &demo.seats[1],
    })
    .await?;
    create!(FavoriteSeat {
        user: &demo.member,
        seat: &demo.seats[2],
    })
    .await?;
    create!(FavoriteSeat {
        user: &demo.member,
        seat: &extra,
    })
    .await?;
    // Another person's stars never leak into your list.
    create!(FavoriteSeat {
        user: &demo.admin,
        seat: &demo.seats[0],
    })
    .await?;

    Booking::book(&demo.admin, &demo.seats[1], date).await?;
    Booking::book(&demo.member, &demo.seats[2], date).await?;
    extra.update().is_active(false).await?;

    app.get(format!("/book?date={date}"))
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Book/Index")
        .has_count("favoriteSeats", 4)
        .equals("favoriteSeats.0.seatLabel", demo.seats[0].label.as_str())
        .equals("favoriteSeats.0.status", "free")
        .equals("favoriteSeats.0.slots", json!(null))
        .equals("favoriteSeats.0.locationName", "Berlin")
        .equals("favoriteSeats.0.buildingName", "HQ")
        .equals("favoriteSeats.0.floorName", "Ground floor")
        .equals("favoriteSeats.1.status", "taken")
        .equals("favoriteSeats.2.status", "yours")
        .equals("favoriteSeats.3.status", "inactive");

    Ok(())
}

#[laravel::test]
async fn the_dashboard_lists_favorites_for_today(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let today = laravel::time::today();

    let mut settings = CompanySettings::for_company(demo.company.id).await?.expect("settings");
    settings.update().allowed_weekdays(weekdays::ALL).await?;

    create!(FavoriteSeat {
        user: &demo.member,
        seat: &demo.seats[0],
    })
    .await?;
    create!(FavoriteSeat {
        user: &demo.member,
        seat: &demo.seats[1],
    })
    .await?;
    create!(FavoriteSeat {
        user: &demo.member,
        seat: &demo.seats[2],
    })
    .await?;

    Booking::book(&demo.admin, &demo.seats[1], today).await?;
    Booking::book(&demo.member, &demo.seats[2], today).await?;

    app.get("/dashboard")
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Dashboard")
        .equals("favoriteSeats.0.status", "free")
        .equals("favoriteSeats.1.status", "taken")
        .equals("favoriteSeats.2.status", "yours");

    Ok(())
}

#[laravel::test]
async fn the_floor_map_marks_your_favorites(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    create!(FavoriteSeat {
        user: &demo.member,
        seat: &demo.seats[1],
    })
    .await?;

    app.get(format!("/floors/{}", demo.floor.id))
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Floors/Show")
        .equals("favoriteSeatIds", json!([demo.seats[1].id]));

    Ok(())
}

#[laravel::test]
async fn deleting_a_seat_removes_its_favorites(_app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let seat = Seat::find_or_fail(demo.seats[0].id).await?;

    create!(FavoriteSeat {
        user: &demo.member,
        seat: &seat,
    })
    .await?;

    seat.delete().await?;

    assert_eq!(
        FavoriteSeat::query()
            .filter(FavoriteSeat::user_id.eq(demo.member.id))
            .count()
            .await?,
        0
    );

    Ok(())
}

#[laravel::test]
async fn guests_cannot_star_seats(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let url = format!("/favorites/{}", demo.seats[0].id);

    app.post(url.as_str()).await.assert_redirect_to("/login");
    app.delete(url.as_str()).await.assert_redirect_to("/login");

    Ok(())
}
