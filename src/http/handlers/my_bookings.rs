use laravel::auth::Authenticated;
use laravel::inertia::{self, Page, props};
use laravel::prelude::*;
use serde::Serialize;
use serde_json::json;

use crate::http::handlers::company_scope::CompanyOffice;
use crate::http::middleware::CurrentCompany;
use crate::models::{Booking, BookingStatus, CompanySettings, User};

#[laravel::query]
#[derive(Serialize)]
pub struct MyBookingFilters {
    pub tab: Option<String>,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Tab {
    Upcoming,
    Past,
}

impl Tab {
    fn from_query(tab: Option<&str>) -> Tab {
        match tab {
            Some("past") => Tab::Past,
            _ => Tab::Upcoming,
        }
    }

    fn as_str(self) -> &'static str {
        match self {
            Tab::Upcoming => "upcoming",
            Tab::Past => "past",
        }
    }
}

pub async fn index(
    current: CurrentCompany,
    Authenticated(user): Authenticated<User>,
    Query(filters): Query<MyBookingFilters>,
) -> laravel::Result<Page> {
    let tab = Tab::from_query(filters.tab.as_deref());
    // Upcoming means "hasn't ended yet", compared as exact moments: right in every timezone.
    let now = laravel::now().timestamp();
    let query = Booking::query()
        .filter(Booking::company_id.eq(current.company.id) & Booking::user_id.eq(user.id))
        .with(Booking::series);

    let query = match tab {
        Tab::Upcoming => query
            .filter(Booking::upcoming())
            .order_by(Booking::starts_at)
            .order_by(Booking::date)
            .order_by(Booking::id),
        Tab::Past => query
            .filter(Booking::ends_at.le(now) | Booking::status.eq(BookingStatus::Cancelled))
            .order_by(Booking::starts_at.desc())
            .order_by(Booking::date.desc())
            .order_by(Booking::id.desc()),
    };

    let filters = MyBookingFilters {
        tab: Some(tab.as_str().to_owned()),
    };

    let (office, rules, mut page) = tokio::try_join!(
        CompanyOffice::load(current.company.id),
        CompanySettings::rules_for(current.company.id),
        query.paginate(10),
    )?;
    // Cancelling the only booking on the last page leaves that page behind; show the new last one.
    if page.current_page() > page.last_page() {
        page = query.paginate(10).page(page.last_page()).await?;
    }
    let bookings = page.appends(&filters).map(|booking| {
        let seat = office.seat(booking.seat_id);
        let room = seat.and_then(|seat| office.room(seat.room_id));

        json!({
            "id": booking.id,
            "date": booking.date,
            "status": booking.status,
            "slot": booking.slot,
            "startsAt": booking.starts_at,
            "endsAt": booking.ends_at,
            "timezone": office.timezone_of_seat(booking.seat_id, &current.company.timezone),
            "seriesId": booking.series_id,
            "repeatsWeekly": booking.series.as_ref().is_some_and(|series| series.cancelled_at.is_none()),
            "seatLabel": seat.map(|seat| seat.label.clone()).unwrap_or_default(),
            // The map to open; a removed room has none.
            "roomId": room.filter(|room| room.archived_at.is_none()).map(|room| room.id),
            "roomName": room.map(|room| room.name.clone()).unwrap_or_default(),
            "locationName": seat
                .and_then(|seat| office.location_of_room(seat.room_id))
                .map(|location| location.name.clone())
                .unwrap_or_default(),
            "canCancel": booking.status == BookingStatus::Booked
                && (booking.ends_at > now || rules.allow_past),
        })
    });

    Ok(inertia::render(
        "MyBookings",
        props! {
            tab => tab.as_str(),
            bookings,
        },
    ))
}
