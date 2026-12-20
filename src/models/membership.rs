use laravel::Enum;
use laravel::model::{BelongsTo, Faker, IntoCreate, create, factory, model};
use laravel::time::Timestamp;
use serde::{Deserialize, Serialize};

use crate::models::{Company, User};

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
