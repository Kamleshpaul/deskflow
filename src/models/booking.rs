use laravel::Enum;
use laravel::auth::{Access, policy};
use laravel::db;
use laravel::db::Condition;
use laravel::errors::Status;
use laravel::model::{BelongsTo, Changes, Draft, Faker, Hooks, IntoCreate, create, factory, model, update};
use laravel::time::{Timestamp, ToSpan, civil::Date};
use serde::{Deserialize, Serialize};

use crate::events::{BookingCancelled, BookingCreated};
use crate::models::company::{BookingRules, weekdays};
use crate::models::{BookingSeries, Building, Company, CompanySettings, Location, Membership, Room, Seat, User, zone};

#[model(hooks)]
pub struct Booking {
    pub id: u64,
    pub seat_id: u64,
    pub user_id: u64,
    pub company_id: u64,
    pub date: Date,
    #[default]
    pub status: BookingStatus,
    #[default]
    pub slot: BookingSlot,
    pub series_id: Option<u64>,
    /// The exact UTC moment the booking starts: its date and slot in the building's timezone.
    pub starts_at: Timestamp,
    /// The exact UTC moment the booking ends. A booking is upcoming while this is in the future.
    pub ends_at: Timestamp,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub seat: BelongsTo<Seat>,
    #[belongs_to]
    pub user: BelongsTo<User>,
    #[belongs_to]
    pub company: BelongsTo<Company>,
    #[belongs_to]
    pub series: BelongsTo<Option<BookingSeries>>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Enum)]
#[serde(rename_all = "snake_case")]
pub enum BookingStatus {
    Booked,
    Cancelled,
}

/// How much of a day a booking reserves. A half day counts as half a seat-day in
/// occupancy numbers, and a seat or user can hold one morning plus one afternoon.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Enum)]
#[serde(rename_all = "snake_case")]
pub enum BookingSlot {
    FullDay,
    Morning,
    Afternoon,
}

impl BookingSlot {
    /// Seat-days this slot occupies, used by occupancy stats.
    pub fn weight(self) -> f64 {
        match self {
            BookingSlot::FullDay => 1.0,
            BookingSlot::Morning | BookingSlot::Afternoon => 0.5,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            BookingSlot::FullDay => "Full day",
            BookingSlot::Morning => "Morning",
            BookingSlot::Afternoon => "Afternoon",
        }
    }

    /// A stable display order: whole day first, then the halves in chronological order.
    pub fn rank(self) -> i64 {
        match self {
            BookingSlot::FullDay => 0,
            BookingSlot::Morning => 1,
            BookingSlot::Afternoon => 2,
        }
    }

    /// The hours of the local day this slot covers, end exclusive.
    pub fn hours(self) -> (i8, i8) {
        match self {
            BookingSlot::FullDay => (0, 24),
            BookingSlot::Morning => (0, 12),
            BookingSlot::Afternoon => (12, 24),
        }
    }

    /// The exact UTC start and end of this slot on `date` in the named timezone. A day that
    /// gains or loses an hour for daylight saving keeps its real length.
    pub fn window(self, date: Date, timezone: &str) -> laravel::Result<(Timestamp, Timestamp)> {
        let timezone = if zone(timezone) == laravel::time::tz::TimeZone::UTC {
            "UTC"
        } else {
            timezone
        };
        let (start, end) = self.hours();
        let at = |hour: i8| -> laravel::Result<Timestamp> {
            let (day, hour) = if hour == 24 {
                (date.tomorrow()?, 0)
            } else {
                (date, hour)
            };

            Ok(day.at(hour, 0, 0, 0).in_tz(timezone)?.timestamp())
        };

        Ok((at(start)?, at(end)?))
    }

    /// Whether this slot has already ended on `date` in the named timezone.
    pub fn is_over(self, date: Date, timezone: &str) -> laravel::Result<bool> {
        Ok(self.window(date, timezone)?.1 <= laravel::now().timestamp())
    }
}

#[derive(Debug, thiserror::Error, Status)]
pub enum BookingError {
    #[error("You cannot book a seat on a past date.")]
    #[status(422)]
    PastDate,
    #[error("That part of the day is already over.")]
    #[status(422)]
    SlotOver,
    #[error("Bookings are not allowed on {weekday}.")]
    #[status(422)]
    WeekdayNotAllowed { weekday: String },
    #[error("Bookings can only be made up to {max_days_ahead} days ahead.")]
    #[status(422)]
    TooFarAhead { max_days_ahead: i64 },
    #[error("This seat is not active.")]
    #[status(422)]
    SeatInactive,
    #[error("Half-day bookings are turned off for this company.")]
    #[status(422)]
    HalfDayDisabled,
    #[error("This seat is already booked on {date}.")]
    #[status(409)]
    SeatTaken { date: Date },
    #[error("You already have a booking on {date}.")]
    #[status(409)]
    AlreadyBooked { date: Date },
}

impl Booking {
    /// Books a seat for a whole day.
    pub async fn book(user: &User, seat: &Seat, date: Date) -> laravel::Result<Booking> {
        Booking::book_slot(user, seat, date, BookingSlot::FullDay).await
    }

    /// Books a seat for one slot, checking the company's rules and the seat and user
    /// conflicts inside a transaction so the check and the insert cannot interleave with
    /// another writer. A busy database retries the transaction, so the second attempt sees
    /// the first writer's booking.
    pub async fn book_slot(user: &User, seat: &Seat, date: Date, slot: BookingSlot) -> laravel::Result<Booking> {
        Booking::book_with_series(user, seat, date, slot, None).await
    }

    /// Books one date of a recurring series. `Booking::book_slot` with a series id attached.
    pub async fn book_with_series(
        user: &User,
        seat: &Seat,
        date: Date,
        slot: BookingSlot,
        series_id: Option<u64>,
    ) -> laravel::Result<Booking> {
        db::transaction_with_attempts(3, async |_| {
            // Read again: an admin may have switched it off or removed it since the page loaded.
            let Some(seat) = Seat::find(seat.id).await?.filter(|seat| seat.archived_at.is_none()) else {
                return Err(BookingError::SeatInactive.into());
            };
            let seat = &seat;
            let room = Room::find_or_fail(seat.room_id).await?;
            let building = Building::find_or_fail(room.building_id).await?;
            let location = Location::find_or_fail(building.location_id).await?;
            let company_id = location.company_id;
            let rules = CompanySettings::rules_for(company_id).await?;

            // The building's own today: a seat in New York and one in London can be a day apart.
            Booking::validate_date(date, building.today(), &rules)?;
            Booking::validate_slot(slot, &rules)?;
            if !rules.allow_past && slot.is_over(date, &building.timezone)? {
                return Err(BookingError::SlotOver.into());
            }

            if !seat.is_active {
                return Err(BookingError::SeatInactive.into());
            }

            if Booking::conflicts(Booking::slots_for(Booking::seat_id.eq(seat.id), date).await?, slot) {
                return Err(BookingError::SeatTaken { date }.into());
            }

            let own = Booking::user_id.eq(user.id) & Booking::company_id.eq(company_id);
            if Booking::conflicts(Booking::slots_for(own, date).await?, slot) {
                return Err(BookingError::AlreadyBooked { date }.into());
            }

            let booking = create!(Booking {
                user,
                seat,
                company_id,
                date,
                slot,
                series_id,
            })
            .await?;

            // Dispatched inside the transaction, so listeners and broadcasts run only after it
            // commits (and a rollback discards them).
            BookingCreated {
                booking_id: booking.id,
                seat_id: seat.id,
                seat_label: seat.label.clone(),
                room_id: room.id,
                room_name: room.name.clone(),
                user_id: user.id,
                user_name: user.name.clone(),
                date,
                slot,
                company_id,
            }
            .dispatch()
            .await?;

            Ok(booking)
        })
        .await
    }

    pub async fn cancel(&mut self) -> laravel::Result<()> {
        if self.status == BookingStatus::Cancelled {
            return Ok(());
        }

        db::transaction(async |_| {
            update!(self {
                status: BookingStatus::Cancelled
            })
            .await?;

            let seat = Seat::find_or_fail(self.seat_id).await?;
            let room = Room::find_or_fail(seat.room_id).await?;
            let user = User::find_or_fail(self.user_id).await?;

            BookingCancelled {
                booking_id: self.id,
                seat_id: seat.id,
                seat_label: seat.label.clone(),
                room_id: room.id,
                room_name: room.name.clone(),
                user_id: user.id,
                user_name: user.name.clone(),
                date: self.date,
                slot: self.slot,
                company_id: self.company_id,
            }
            .dispatch()
            .await?;

            Ok(())
        })
        .await
    }

    pub fn validate_date(date: Date, today: Date, rules: &BookingRules) -> Result<(), BookingError> {
        if date < today && !rules.allow_past {
            return Err(BookingError::PastDate);
        }

        if !weekdays::allows(rules.allowed_weekdays, date.weekday()) {
            return Err(BookingError::WeekdayNotAllowed {
                weekday: format!("{:?}", date.weekday()),
            });
        }

        if date >= today && i64::from((date - today).get_days()) > rules.max_days_ahead {
            return Err(BookingError::TooFarAhead {
                max_days_ahead: rules.max_days_ahead,
            });
        }

        Ok(())
    }

    /// Half-day slots only exist when the company turns them on.
    pub fn validate_slot(slot: BookingSlot, rules: &BookingRules) -> Result<(), BookingError> {
        if slot != BookingSlot::FullDay && !rules.half_day_slots {
            return Err(BookingError::HalfDayDisabled);
        }

        Ok(())
    }

    /// Whether `wanted` overlaps any slot already booked: a full day blocks every half,
    /// and a half blocks the same half and any full day, but morning and afternoon coexist.
    pub fn conflicts(existing: Vec<BookingSlot>, wanted: BookingSlot) -> bool {
        existing.into_iter().any(|taken| match wanted {
            BookingSlot::FullDay => true,
            BookingSlot::Morning => taken != BookingSlot::Afternoon,
            BookingSlot::Afternoon => taken != BookingSlot::Morning,
        })
    }

    /// Bookings still to come or happening now: booked, and not yet ended. Because it compares
    /// exact moments, it holds in every timezone.
    pub fn upcoming() -> Condition {
        Booking::status.eq(BookingStatus::Booked) & Booking::ends_at.gt(laravel::now().timestamp())
    }

    /// Works out `starts_at` and `ends_at` again for every booking in a building, after its
    /// timezone changed. Plain SQL, so `updated_at` stays put and the bookings don't show up as
    /// recent activity.
    pub async fn recompute_windows(building: &Building) -> laravel::Result<()> {
        let building_id = building.id;
        let days = db::query!(
            "SELECT DISTINCT bookings.date, bookings.slot FROM bookings \
             JOIN seats ON seats.id = bookings.seat_id \
             JOIN rooms ON rooms.id = seats.room_id \
             WHERE rooms.building_id = {building_id}"
        )
        .select_as::<(Date, BookingSlot)>()
        .await?;

        for (date, slot) in days {
            let (starts_at, ends_at) = slot.window(date, &building.timezone)?;

            db::query!(
                "UPDATE bookings SET starts_at = {starts_at}, ends_at = {ends_at} \
                 WHERE date = {date} AND slot = {slot} AND seat_id IN ( \
                     SELECT seats.id FROM seats JOIN rooms ON rooms.id = seats.room_id \
                     WHERE rooms.building_id = {building_id})"
            )
            .update()
            .await?;
        }

        Ok(())
    }

    /// Sorts bookings the way people read a day: by date, then full day, morning, afternoon.
    pub fn sort_by_day(bookings: &mut [Booking]) {
        bookings.sort_by_key(|booking| (booking.date, booking.slot.rank(), booking.id));
    }

    async fn slots_for(filter: Condition, date: Date) -> laravel::Result<Vec<BookingSlot>> {
        Booking::query()
            .filter(filter & Booking::date.eq(date) & Booking::status.eq(BookingStatus::Booked))
            .pluck(Booking::slot)
            .await
    }
}

/// `starts_at` and `ends_at` always follow the date, slot and seat: every insert and every
/// change to one of them works the window out again in the seat's building timezone.
impl Hooks for Booking {
    async fn creating(booking: &mut Draft<Self>) -> laravel::Result<()> {
        let (Some(seat_id), Some(date)) = (
            booking.get(Booking::seat_id).copied(),
            booking.get(Booking::date).copied(),
        ) else {
            return Ok(());
        };
        let slot = booking.get(Booking::slot).copied().unwrap_or(BookingSlot::FullDay);
        let seat = Seat::find_or_fail(seat_id).await?;
        let (starts_at, ends_at) = slot.window(date, &seat.timezone().await?)?;

        booking.set(Booking::starts_at, starts_at);
        booking.set(Booking::ends_at, ends_at);

        Ok(())
    }

    async fn updating(&mut self, changes: &Changes<Self>) -> laravel::Result<()> {
        if changes.has(Booking::date) || changes.has(Booking::slot) || changes.has(Booking::seat_id) {
            let seat = Seat::find_or_fail(self.seat_id).await?;
            let (starts_at, ends_at) = self.slot.window(self.date, &seat.timezone().await?)?;
            self.starts_at = starts_at;
            self.ends_at = ends_at;
        }

        Ok(())
    }
}

pub struct BookingPolicy;

#[policy]
impl BookingPolicy {
    pub async fn cancel(user: &User, booking: &Booking) -> laravel::Result<Access> {
        if booking.user_id == user.id || Membership::is_admin(user.id, booking.company_id).await? {
            Ok(Access::allow())
        } else {
            Ok(Access::deny("You can only cancel your own bookings."))
        }
    }
}

#[factory(Booking)]
pub struct BookingFactory;

impl BookingFactory {
    fn definition(fake: &mut Faker) -> impl IntoCreate<Booking> {
        create!(Booking {
            seat: Seat::factory(),
            user: User::factory(),
            // Callers normally pass a seat, user, and company with `for_` so they agree.
            company: Company::factory(),
            date: fake.future_date(30.days()),
            status: BookingStatus::Booked,
        })
    }

    pub fn cancelled(self) -> Self {
        self.state(|booking, _| booking.status(BookingStatus::Cancelled))
    }
}
