use std::collections::HashMap;

use laravel::auth::Authenticated;
use laravel::model::create;
use laravel::prelude::*;
use laravel::time::civil::Date;
use laravel::validation::invalid;
use serde_json::{Value, json};

use crate::http::handlers::company_scope::{self, CompanyOffice};
use crate::http::middleware::CurrentCompany;
use crate::models::{Booking, BookingRules, BookingSlot, BookingStatus, FavoriteSeat, Seat, User};

/// Stars a seat. Repeating the request is a no-op, and a friendly error stops the list at
/// [`FavoriteSeat::LIMIT`].
pub async fn store(
    current: CurrentCompany,
    Authenticated(user): Authenticated<User>,
    seat: Seat,
) -> laravel::Result<Redirect> {
    company_scope::ensure_seat(&current, &seat).await?;

    if FavoriteSeat::is_favorite(user.id, seat.id).await? {
        return Ok(Redirect::back());
    }

    // An inactive seat can still be unstarred (the request above is a no-op), but not
    // newly starred: it is not bookable, so there is nothing useful to favorite.
    if !seat.is_active {
        invalid!(seat_id => "Inactive seats can't be added to favorites.");
    }

    if FavoriteSeat::count_for_user(user.id).await? >= FavoriteSeat::LIMIT {
        invalid!(seat_id => format!(
            "You can keep up to {} favorite seats. Remove one before adding another.",
            FavoriteSeat::LIMIT
        ));
    }

    create!(FavoriteSeat {
        user: &user,
        seat: &seat,
    })
    .await?;

    Ok(Redirect::back())
}

/// Unstars a seat. Removing one that is not starred is a no-op.
pub async fn destroy(
    current: CurrentCompany,
    Authenticated(user): Authenticated<User>,
    seat: Seat,
) -> laravel::Result<Redirect> {
    company_scope::ensure_seat(&current, &seat).await?;

    FavoriteSeat::query()
        .filter(FavoriteSeat::user_id.eq(user.id) & FavoriteSeat::seat_id.eq(seat.id))
        .delete()
        .await?;

    Ok(Redirect::back())
}

/// The user's favorites with their availability on one day, for the book page and dashboard.
/// Seats outside the company (or already deleted) are skipped, and inactive seats stay listed
/// as unavailable so the star never silently disappears.
pub async fn summaries(
    company_id: u64,
    user_id: u64,
    date: Date,
    office: &CompanyOffice,
    rules: &BookingRules,
) -> laravel::Result<Vec<Value>> {
    let favorites = FavoriteSeat::query()
        .filter(FavoriteSeat::user_id.eq(user_id))
        .order_by(FavoriteSeat::created_at)
        .order_by(FavoriteSeat::id)
        .get()
        .await?;

    if favorites.is_empty() {
        return Ok(Vec::new());
    }

    let seat_ids: Vec<u64> = favorites.iter().map(|favorite| favorite.seat_id).collect();
    let bookings = Booking::query()
        .filter(
            Booking::company_id.eq(company_id)
                & Booking::date.eq(date)
                & Booking::status.eq(BookingStatus::Booked)
                & Booking::seat_id.is_in(&seat_ids),
        )
        .get()
        .await?;
    let mut bookings = bookings;
    Booking::sort_by_day(&mut bookings);

    // One seat may hold a morning and an afternoon booking, so keep every entry per seat.
    let mut by_seat: HashMap<u64, Vec<Booking>> = HashMap::new();
    for booking in bookings {
        by_seat.entry(booking.seat_id).or_default().push(booking);
    }

    // What the viewer already holds that day: quick-book choices must stay legal for them too.
    let my_slots: Vec<BookingSlot> = Booking::query()
        .filter(
            Booking::company_id.eq(company_id)
                & Booking::user_id.eq(user_id)
                & Booking::date.eq(date)
                & Booking::status.eq(BookingStatus::Booked),
        )
        .pluck(Booking::slot)
        .await?;

    Ok(favorites
        .iter()
        .filter_map(|favorite| {
            // A removed (archived) seat can't be booked again, so its star drops out.
            let seat = office
                .seat(favorite.seat_id)
                .filter(|seat| seat.archived_at.is_none())?;
            let room = office.room(seat.room_id)?;
            let building = office.building(room.building_id)?;
            let location = office.location(building.location_id)?;
            let bookings = by_seat.get(&seat.id).map(Vec::as_slice).unwrap_or(&[]);
            let seat_slots: Vec<BookingSlot> = bookings.iter().map(|booking| booking.slot).collect();

            let available = if seat.is_active {
                available_slots(&seat_slots, &my_slots, rules.half_day_slots)
                    .into_iter()
                    .filter(|slot| rules.allow_past || !slot.is_over(date, &building.timezone).unwrap_or(true))
                    .collect()
            } else {
                Vec::new()
            };

            let status = if !seat.is_active {
                "inactive"
            } else {
                favorite_status(bookings, user_id, rules.half_day_slots)
            };

            Some(json!({
                "id": favorite.id,
                "seatId": seat.id,
                "seatLabel": seat.label,
                "roomId": room.id,
                "roomName": room.name,
                "buildingName": building.name,
                "locationName": location.name,
                "status": status,
                "bookingId": bookings
                    .iter()
                    .find(|booking| booking.user_id == user_id)
                    .or_else(|| bookings.first())
                    .map(|booking| booking.id),
                "isActive": seat.is_active,
                "slots": if rules.half_day_slots {
                    json!({
                        "morning": half_state(bookings, user_id, BookingSlot::Morning),
                        "afternoon": half_state(bookings, user_id, BookingSlot::Afternoon),
                    })
                } else {
                    Value::Null
                },
                "availableSlots": available,
            }))
        })
        .collect())
}

/// The slots a seat could still take for this viewer. Mirrors [`Booking::book_slot`]: the
/// seat's own bookings and the viewer's bookings that day both have to fit.
fn available_slots(seat_slots: &[BookingSlot], my_slots: &[BookingSlot], half_day_slots: bool) -> Vec<BookingSlot> {
    [BookingSlot::FullDay, BookingSlot::Morning, BookingSlot::Afternoon]
        .into_iter()
        .filter(|option| half_day_slots || *option == BookingSlot::FullDay)
        .filter(|option| {
            !Booking::conflicts(seat_slots.to_vec(), *option) && !Booking::conflicts(my_slots.to_vec(), *option)
        })
        .collect()
}

/// Who holds one half of the day: nobody, the viewer, or someone else.
fn half_state(bookings: &[Booking], user_id: u64, half: BookingSlot) -> &'static str {
    let holders: Vec<&Booking> = bookings
        .iter()
        .filter(|booking| booking.slot == BookingSlot::FullDay || booking.slot == half)
        .collect();

    if holders.is_empty() {
        "free"
    } else if holders.iter().all(|booking| booking.user_id == user_id) {
        "yours"
    } else {
        "taken"
    }
}

/// Availability of a whole seat-day. With half days on, one free half makes it "partly";
/// a seat with no free half is "yours" when the viewer holds any of it, else "taken".
fn favorite_status(bookings: &[Booking], user_id: u64, half_day_slots: bool) -> &'static str {
    if bookings.is_empty() {
        return "free";
    }

    if !half_day_slots {
        return if bookings[0].user_id == user_id {
            "yours"
        } else {
            "taken"
        };
    }

    let free_halves = [BookingSlot::Morning, BookingSlot::Afternoon]
        .into_iter()
        .filter(|half| half_state(bookings, user_id, *half) == "free")
        .count();

    if free_halves > 0 {
        "partly"
    } else if bookings.iter().any(|booking| booking.user_id == user_id) {
        "yours"
    } else {
        "taken"
    }
}
