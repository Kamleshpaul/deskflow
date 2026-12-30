use laravel::Enum;
use laravel::db;
use laravel::model::{BelongsTo, Faker, IntoCreate, create, factory, model};
use laravel::time::Timestamp;
use serde::{Deserialize, Serialize};

use crate::models::{Booking, BookingSeries, Company, FavoriteSeat, User};

#[model]
pub struct Membership {
    pub id: u64,
    pub company_id: u64,
    pub user_id: u64,
    #[default]
    pub role: Role,
    /// The location this member books in; see `CompanyOffice::current_location`.
    pub location_id: Option<u64>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub company: BelongsTo<Company>,
    #[belongs_to]
    pub user: BelongsTo<User>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Enum)]
#[serde(rename_all = "snake_case")]
pub enum Role {
    Admin,
    User,
}

impl Role {
    pub fn is_admin(self) -> bool {
        matches!(self, Role::Admin)
    }
}

impl Membership {
    /// The user's single membership, with its company loaded.
    pub async fn of_user(user_id: u64) -> laravel::Result<Option<Membership>> {
        Membership::query()
            .filter(Membership::user_id.eq(user_id))
            .with(Membership::company)
            .first()
            .await
    }

    /// The user's company, when its allowed email domains keep them out.
    pub async fn company_refusing(user: &User) -> laravel::Result<Option<Company>> {
        Ok(Membership::of_user(user.id)
            .await?
            .map(|membership| (*membership.company).clone())
            .filter(|company| !company.allows_email(&user.email)))
    }

    pub async fn find_for(user_id: u64, company_id: u64) -> laravel::Result<Option<Membership>> {
        Membership::query()
            .filter(Membership::user_id.eq(user_id) & Membership::company_id.eq(company_id))
            .first()
            .await
    }

    pub async fn role_for(user_id: u64, company_id: u64) -> laravel::Result<Option<Role>> {
        Ok(Membership::find_for(user_id, company_id)
            .await?
            .map(|membership| membership.role))
    }

    pub async fn is_admin(user_id: u64, company_id: u64) -> laravel::Result<bool> {
        Ok(Membership::role_for(user_id, company_id)
            .await?
            .is_some_and(Role::is_admin))
    }

    /// Whether the company still has an admin without this member. Call it in the transaction that
    /// changes the member, so two admins removing each other can't leave the company without one.
    pub async fn leaves_an_admin(&self) -> laravel::Result<bool> {
        Membership::query()
            .filter(
                Membership::company_id.eq(self.company_id)
                    & Membership::role.eq(Role::Admin)
                    & Membership::id.ne(self.id),
            )
            .exists()
            .await
    }

    /// Takes the user out of the company and frees the seats they had booked. Past bookings stay
    /// for history and reports. Returns how many bookings were cancelled, or `None` when this is the
    /// only admin, who has to stay.
    pub async fn remove(self) -> laravel::Result<Option<u64>> {
        db::transaction(async |_| {
            if !self.leaves_an_admin().await? {
                return Ok(None);
            }

            let mut cancelled = 0;

            let repeats = BookingSeries::query()
                .filter(
                    BookingSeries::company_id.eq(self.company_id)
                        & BookingSeries::user_id.eq(self.user_id)
                        & BookingSeries::cancelled_at.is_null(),
                )
                .get()
                .await?;
            for mut series in repeats {
                cancelled += series.cancel().await?;
            }

            let bookings = Booking::query()
                .filter(
                    Booking::company_id.eq(self.company_id) & Booking::user_id.eq(self.user_id) & Booking::upcoming(),
                )
                .get()
                .await?;
            for mut booking in bookings {
                booking.cancel().await?;
                cancelled += 1;
            }

            // Stars on this company's seats would count towards the limit in their next one.
            FavoriteSeat::query()
                .filter(FavoriteSeat::user_id.eq(self.user_id))
                .delete()
                .await?;

            self.clone().delete().await?;

            Ok(Some(cancelled))
        })
        .await
    }
}

#[factory(Membership)]
pub struct MembershipFactory;

impl MembershipFactory {
    fn definition(_fake: &mut Faker) -> impl IntoCreate<Membership> {
        create!(Membership {
            company: Company::factory(),
            user: User::factory(),
            role: Role::User,
        })
    }

    pub fn admin(self) -> Self {
        self.state(|membership, _| membership.role(Role::Admin))
    }
}
