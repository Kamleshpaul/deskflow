use std::collections::BTreeMap;

use laravel::auth::{Access, policy};
use laravel::db::{self, Json};
use laravel::model::{BelongsTo, Faker, HasMany, HasOne, IntoCreate, create, factory, model};
use laravel::str::Str;
use laravel::time::{Timestamp, civil::Date};
use serde::{Deserialize, Serialize};

use crate::models::{Booking, Location, Membership, User};

#[model]
pub struct Company {
    pub id: u64,
    pub name: String,
    pub slug: String,
    pub invite_code: String,
    #[default]
    pub timezone: String,
    /// The email domains whose users may join and sign in. Empty allows every domain.
    #[default]
    #[serde(skip)]
    pub allowed_email_domains: Json<Vec<String>>,
    /// The uploaded logo on the public disk.
    pub logo_path: Option<String>,
    /// The company's own colours, or none for DeskFlow's.
    pub theme: Option<Theme>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[has_many]
    pub memberships: HasMany<Membership>,
    #[has_many]
    pub locations: HasMany<Location>,
    #[has_many]
    pub bookings: HasMany<Booking>,
    #[has_one]
    pub settings: HasOne<Option<CompanySettings>>,
}

/// A shadcn-style theme: a colour per token for light and dark mode, and the corner radius in rem.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, db::Json)]
pub struct Theme {
    pub name: String,
    pub radius: f64,
    pub light: BTreeMap<String, String>,
    pub dark: BTreeMap<String, String>,
}

/// The colours a theme sets, matching `THEME_TOKENS` in `resources/js/lib/theme.ts`.
pub const THEME_TOKENS: [&str; 31] = [
    "background",
    "foreground",
    "card",
    "card-foreground",
    "popover",
    "popover-foreground",
    "primary",
    "primary-foreground",
    "secondary",
    "secondary-foreground",
    "muted",
    "muted-foreground",
    "accent",
    "accent-foreground",
    "destructive",
    "border",
    "input",
    "ring",
    "chart-1",
    "chart-2",
    "chart-3",
    "chart-4",
    "chart-5",
    "sidebar",
    "sidebar-foreground",
    "sidebar-primary",
    "sidebar-primary-foreground",
    "sidebar-accent",
    "sidebar-accent-foreground",
    "sidebar-border",
    "sidebar-ring",
];

pub struct CompanyPolicy;

impl Company {
    /// Today's date in the company's default timezone, falling back to UTC for an unknown one.
    /// Bookings use their building's timezone; this frames company-wide views such as reports.
    pub fn today(&self) -> Date {
        crate::models::building::today_in(&self.timezone)
    }

    /// Whether someone with this email address may join the company and sign in to it.
    pub fn allows_email(&self, email: &str) -> bool {
        domains_allow(&self.allowed_email_domains, email)
    }

    /// What someone outside the allowed email domains is told.
    pub fn domain_refusal(&self) -> String {
        format!(
            "{} only allows sign-in from approved email domains. Use your work email or ask an admin.",
            self.name
        )
    }

    /// A URL-safe slug for a company named `name`, with a counter when the slug is taken.
    pub async fn unique_slug(name: &str) -> laravel::Result<String> {
        let base = name.slug();
        let base = if base.is_empty() { "company".to_owned() } else { base };
        let mut slug = base.clone();
        let mut suffix = 1;

        while Company::query().filter(Company::slug.eq(&slug)).exists().await? {
            suffix += 1;
            slug = format!("{base}-{suffix}");
        }

        Ok(slug)
    }

    /// A random invite code that no company uses yet.
    pub async fn generate_invite_code() -> laravel::Result<String> {
        loop {
            let code = laravel::str::random(8).to_uppercase();

            if !Company::query().filter(Company::invite_code.eq(&code)).exists().await? {
                return Ok(code);
            }
        }
    }
}

/// Whether `email` is on one of `domains`, which must match exactly: `acme.com` doesn't cover
/// `mail.acme.com`. No domains means no restriction.
pub fn domains_allow(domains: &[String], email: &str) -> bool {
    domains.is_empty()
        || email
            .rsplit_once('@')
            .is_some_and(|(_, host)| domains.iter().any(|domain| domain.eq_ignore_ascii_case(host)))
}

#[policy]
impl CompanyPolicy {
    pub async fn manage(user: &User, company: &Company) -> laravel::Result<Access> {
        if Membership::is_admin(user.id, company.id).await? {
            Ok(Access::allow())
        } else {
            Ok(Access::deny("Only company admins can manage this company."))
        }
    }
}

#[model(table = "company_settings")]
pub struct CompanySettings {
    pub id: u64,
    pub company_id: u64,
    #[default]
    pub max_days_ahead: i64,
    #[default]
    pub allowed_weekdays: i64,
    #[default]
    pub allow_past: bool,
    #[default]
    pub half_day_slots: bool,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub company: BelongsTo<Company>,
}

#[derive(Clone, Debug)]
pub struct BookingRules {
    pub max_days_ahead: i64,
    pub allowed_weekdays: i64,
    pub allow_past: bool,
    pub half_day_slots: bool,
}

impl Default for BookingRules {
    fn default() -> Self {
        BookingRules {
            max_days_ahead: 30,
            allowed_weekdays: weekdays::WEEKDAYS,
            allow_past: false,
            half_day_slots: false,
        }
    }
}

impl From<&CompanySettings> for BookingRules {
    fn from(settings: &CompanySettings) -> Self {
        BookingRules {
            max_days_ahead: settings.max_days_ahead,
            allowed_weekdays: settings.allowed_weekdays,
            allow_past: settings.allow_past,
            half_day_slots: settings.half_day_slots,
        }
    }
}

impl CompanySettings {
    pub async fn for_company(company_id: u64) -> laravel::Result<Option<CompanySettings>> {
        CompanySettings::query()
            .filter(CompanySettings::company_id.eq(company_id))
            .first()
            .await
    }

    /// The company's booking rules, falling back to the defaults when no settings row exists.
    pub async fn rules_for(company_id: u64) -> laravel::Result<BookingRules> {
        Ok(CompanySettings::for_company(company_id)
            .await?
            .as_ref()
            .map(BookingRules::from)
            .unwrap_or_default())
    }
}

/// The `allowed_weekdays` bitmask: Monday is bit 0, Sunday is bit 6.
pub mod weekdays {
    use laravel::time::Weekday;

    pub const MONDAY: i64 = 1 << 0;
    pub const TUESDAY: i64 = 1 << 1;
    pub const WEDNESDAY: i64 = 1 << 2;
    pub const THURSDAY: i64 = 1 << 3;
    pub const FRIDAY: i64 = 1 << 4;
    pub const SATURDAY: i64 = 1 << 5;
    pub const SUNDAY: i64 = 1 << 6;

    pub const WEEKDAYS: i64 = MONDAY | TUESDAY | WEDNESDAY | THURSDAY | FRIDAY;
    pub const ALL: i64 = WEEKDAYS | SATURDAY | SUNDAY;

    pub fn bit(weekday: Weekday) -> i64 {
        1 << (weekday as i64 - 1)
    }

    pub fn allows(mask: i64, weekday: Weekday) -> bool {
        mask & bit(weekday) != 0
    }
}

#[factory(Company)]
pub struct CompanyFactory;

impl CompanyFactory {
    fn definition(fake: &mut Faker) -> impl IntoCreate<Company> {
        create!(Company {
            name: fake.company(),
            slug: fake.unique().slug(),
            invite_code: fake.unique().alphanumeric(8).to_uppercase(),
            timezone: "UTC",
        })
    }
}

#[factory(CompanySettings)]
pub struct CompanySettingsFactory;

impl CompanySettingsFactory {
    fn definition(_fake: &mut Faker) -> impl IntoCreate<CompanySettings> {
        create!(CompanySettings {
            company: Company::factory(),
            max_days_ahead: 30,
            allowed_weekdays: weekdays::WEEKDAYS,
            allow_past: false,
            half_day_slots: false,
        })
    }
}
