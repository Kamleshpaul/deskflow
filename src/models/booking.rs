use laravel::Enum;
use laravel::auth::{Access, policy};
use laravel::db;
use laravel::errors::Status;
use laravel::model::{BelongsTo, Faker, IntoCreate, create, factory, model, update};
use laravel::time::{Timestamp, ToSpan, civil::Date};
use serde::{Deserialize, Serialize};

use crate::events::{BookingCancelled, BookingCreated};
use crate::models::company::{BookingRules, weekdays};
use crate::models::{Company, CompanySettings, Floor, Membership, Seat, User};

#[model]
pub struct Booking {
    pub id: u64,
    pub seat_id: u64,
    pub user_id: u64,
    pub company_id: u64,
    pub date: Date,
    #[default]
    pub status: BookingStatus,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub seat: BelongsTo<Seat>,
    #[belongs_to]
    pub user: BelongsTo<User>,
    #[belongs_to]
    pub company: BelongsTo<Company>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Enum)]
#[serde(rename_all = "snake_case")]
pub enum BookingStatus {
    Booked,
    Cancelled,
}

#[derive(Debug, thiserror::Error, Status)]
pub enum BookingError {
    #[error("You cannot book a seat on a past date.")]
    #[status(422)]
    PastDate,
    #[error("Bookings are not allowed on {weekday}.")]
    #[status(422)]
    WeekdayNotAllowed { weekday: String },
    #[error("Bookings can only be made up to {max_days_ahead} days ahead.")]
    #[status(422)]
    TooFarAhead { max_days_ahead: i64 },
    #[error("This seat is not active.")]
    #[status(422)]
    SeatInactive,
    #[error("This seat is already booked on {date}.")]
    #[status(409)]
    SeatTaken { date: Date },
    #[error("You already have a booking on {date}.")]
    #[status(409)]
    AlreadyBooked { date: Date },
}

impl Booking {
    /// Books a seat for a whole day, checking the company's rules and both conflicts inside a
    /// transaction so the check and the insert cannot interleave with another writer. A busy
    /// database retries the transaction, so the second attempt sees the first writer's booking.
    pub async fn book(user: &User, seat: &Seat, date: Date) -> laravel::Result<Booking> {
        db::transaction_with_attempts(3, async |_| {
            let company_id = seat.company_id().await?;
            let company = Company::find_or_fail(company_id).await?;
            let rules = CompanySettings::rules_for(company_id).await?;

            Booking::validate_date(date, company.today(), &rules)?;

            if !seat.is_active {
                return Err(BookingError::SeatInactive.into());
            }

            if Booking::seat_taken(seat.id, date).await? {
                return Err(BookingError::SeatTaken { date }.into());
            }

            if Booking::user_busy(user.id, date).await? {
                return Err(BookingError::AlreadyBooked { date }.into());
            }

            let booking = create!(Booking {
                user,
                seat,
                company_id,
                date,
            })
            .await?;

            let floor = Floor::find_or_fail(seat.floor_id).await?;

            // Dispatched inside the transaction, so listeners and broadcasts run only after it
            // commits (and a rollback discards them).
            BookingCreated {
                booking_id: booking.id,
                seat_id: seat.id,
                seat_label: seat.label.clone(),
                floor_id: floor.id,
                floor_name: floor.name.clone(),
                user_name: user.name.clone(),
                date,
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
            let floor = Floor::find_or_fail(seat.floor_id).await?;
            let user = User::find_or_fail(self.user_id).await?;

            BookingCancelled {
                booking_id: self.id,
                seat_id: seat.id,
                seat_label: seat.label.clone(),
                floor_id: floor.id,
                floor_name: floor.name.clone(),
                user_name: user.name.clone(),
                date: self.date,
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

    async fn seat_taken(seat_id: u64, date: Date) -> laravel::Result<bool> {
        Booking::query()
            .filter(Booking::seat_id.eq(seat_id) & Booking::date.eq(date) & Booking::status.eq(BookingStatus::Booked))
            .exists()
            .await
    }

    async fn user_busy(user_id: u64, date: Date) -> laravel::Result<bool> {
        Booking::query()
            .filter(Booking::user_id.eq(user_id) & Booking::date.eq(date) & Booking::status.eq(BookingStatus::Booked))
            .exists()
            .await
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
