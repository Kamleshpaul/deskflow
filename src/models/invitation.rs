use laravel::model::{BelongsTo, Faker, IntoCreate, create, factory, model};
use laravel::time::{Timestamp, ToSpan};

use crate::models::{Company, Role};

/// An emailed invitation to join a company. It is deleted once it is accepted or revoked.
#[model]
pub struct Invitation {
    pub id: u64,
    pub company_id: u64,
    pub email: String,
    pub role: Role,
    #[serde(skip)]
    pub token: String,
    pub expires_at: Timestamp,
    pub sent_at: Option<Timestamp>,
    /// Why the last attempt to email it failed.
    pub send_error: Option<String>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub company: BelongsTo<Company>,
}

impl Invitation {
    pub fn new_token() -> String {
        laravel::str::random(40)
    }

    pub fn new_expiry() -> Timestamp {
        (laravel::now() + 7.days()).timestamp()
    }

    /// The invitation behind a link, with its company loaded, unless it has expired.
    pub async fn open(token: &str) -> laravel::Result<Option<Invitation>> {
        Invitation::query()
            .filter(Invitation::token.eq(token) & Invitation::expires_at.gt(laravel::now()))
            .with(Invitation::company)
            .first()
            .await
    }

    /// Whether anyone's invitation for this email address can still be accepted.
    pub async fn is_open_for(email: &str) -> laravel::Result<bool> {
        Invitation::query()
            .filter(Invitation::email.eq(email) & Invitation::expires_at.gt(laravel::now()))
            .exists()
            .await
    }

    pub fn is_for(&self, email: &str) -> bool {
        self.email.eq_ignore_ascii_case(email)
    }
}

#[factory(Invitation)]
pub struct InvitationFactory;

impl InvitationFactory {
    fn definition(fake: &mut Faker) -> impl IntoCreate<Invitation> {
        create!(Invitation {
            company: Company::factory(),
            email: fake.unique().email(),
            role: Role::User,
            token: Invitation::new_token(),
            expires_at: Invitation::new_expiry(),
        })
    }
}
