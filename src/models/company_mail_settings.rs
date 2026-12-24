use laravel::Enum;
use laravel::crypt::Encrypted;
use laravel::mail::Address;
use laravel::model::{BelongsTo, model};
use laravel::time::Timestamp;
use serde::{Deserialize, Serialize};

use crate::models::Company;

/// A company's own SMTP server. Without a row, its email goes through the server's default mailer.
#[model(table = "company_mail_settings")]
pub struct CompanyMailSettings {
    pub id: u64,
    pub company_id: u64,
    pub host: String,
    pub port: u16,
    pub encryption: MailEncryption,
    pub username: Option<String>,
    #[serde(skip)]
    pub password: Option<Encrypted<String>>,
    pub from_address: String,
    pub from_name: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub company: BelongsTo<Company>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Enum)]
#[serde(rename_all = "snake_case")]
pub enum MailEncryption {
    /// TLS from the first byte, usually on port 465.
    Tls,
    /// A plain connection that must upgrade to TLS, usually on port 587.
    Starttls,
    None,
}

impl CompanyMailSettings {
    pub async fn for_company(company_id: u64) -> laravel::Result<Option<CompanyMailSettings>> {
        CompanyMailSettings::first_where(CompanyMailSettings::company_id.eq(company_id)).await
    }

    pub fn sender(&self) -> Address {
        Address::new(&self.from_address).with_name(&self.from_name)
    }
}
