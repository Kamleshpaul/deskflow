use laravel::auth::Authenticated;
use laravel::db::Json;
use laravel::inertia::{self, Page, props};
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::validation::invalid;
use serde_json::json;

use crate::http::middleware::CurrentCompany;
use crate::models::{Company, CompanySettings, Membership, User, domains_allow, weekdays};

#[laravel::input]
#[validate(authenticated)]
pub struct UpdateSettings {
    #[validate(required, max_length(255))]
    pub name: String,
    #[validate(required, timezone)]
    pub timezone: String,
    /// Left out, the saved domains stay as they are; an empty list removes the restriction.
    #[transform(lowercase)]
    #[validate(
        max_items(50),
        distinct,
        each(
            required,
            max_length(253),
            regex(r"\A[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+\z")
                .message("Enter domains like acme.com, without @ or https://."),
        )
        .label("domain")
    )]
    pub allowed_email_domains: Option<Vec<String>>,
    #[validate(required, min_value(1), max_value(365))]
    pub max_days_ahead: i64,
    #[serde(default)]
    pub allow_past: bool,
    #[serde(default)]
    pub half_day_slots: bool,
    #[serde(default)]
    pub monday: bool,
    #[serde(default)]
    pub tuesday: bool,
    #[serde(default)]
    pub wednesday: bool,
    #[serde(default)]
    pub thursday: bool,
    #[serde(default)]
    pub friday: bool,
    #[serde(default)]
    pub saturday: bool,
    #[serde(default)]
    pub sunday: bool,
}

impl UpdateSettings {
    fn allowed_weekdays(&self) -> i64 {
        let days = [
            (self.monday, weekdays::MONDAY),
            (self.tuesday, weekdays::TUESDAY),
            (self.wednesday, weekdays::WEDNESDAY),
            (self.thursday, weekdays::THURSDAY),
            (self.friday, weekdays::FRIDAY),
            (self.saturday, weekdays::SATURDAY),
            (self.sunday, weekdays::SUNDAY),
        ];

        days.into_iter()
            .filter(|(checked, _)| *checked)
            .fold(0, |mask, (_, bit)| mask | bit)
    }
}

pub async fn edit(current: CurrentCompany) -> laravel::Result<Page> {
    let rules = CompanySettings::rules_for(current.company.id).await?;

    Ok(inertia::render(
        "Admin/Settings",
        props! {
            company => json!({
                "name": current.company.name,
                "timezone": current.company.timezone,
                "allowedEmailDomains": current.company.allowed_email_domains,
            }),
            settings => json!({
                "maxDaysAhead": rules.max_days_ahead,
                "allowedWeekdays": rules.allowed_weekdays,
                "allowPast": rules.allow_past,
                "halfDaySlots": rules.half_day_slots,
            }),
        },
    ))
}

pub async fn update(
    current: CurrentCompany,
    Authenticated(user): Authenticated<User>,
    Valid(form): Valid<UpdateSettings>,
) -> laravel::Result<Redirect> {
    // With no weekday allowed nobody could book at all, so refuse it instead of saving it.
    if form.allowed_weekdays() == 0 {
        inertia::flash("error", "Pick at least one weekday people can book.")?;
        return Ok(Redirect::back());
    }

    let mut company = current.company;
    let domains = form
        .allowed_email_domains
        .clone()
        .unwrap_or_else(|| company.allowed_email_domains.0.clone());
    let domains_changed = domains != company.allowed_email_domains.0;

    if !domains_allow(&domains, &user.email) {
        let own_domain = user.email.rsplit('@').next().unwrap_or_default();
        invalid!(allowed_email_domains => format!(
            "You're signed in as {}. Add {own_domain} to the list too, or you would lock yourself out.",
            user.email
        ));
    }

    update!(company {
        name: &form.name,
        timezone: &form.timezone,
        allowed_email_domains: Json(domains),
    })
    .await?;

    let allowed_weekdays = form.allowed_weekdays();

    match CompanySettings::for_company(company.id).await? {
        Some(mut settings) => {
            update!(settings {
                max_days_ahead: form.max_days_ahead,
                allowed_weekdays,
                allow_past: form.allow_past,
                half_day_slots: form.half_day_slots,
            })
            .await?;
        }
        None => {
            create!(CompanySettings {
                company: &company,
                max_days_ahead: form.max_days_ahead,
                allowed_weekdays,
                allow_past: form.allow_past,
                half_day_slots: form.half_day_slots,
            })
            .await?;
        }
    }

    let refused = if domains_changed {
        refused_members(&company).await?
    } else {
        0
    };
    let message = match refused {
        0 => "Company settings saved.".to_owned(),
        1 => "Company settings saved. 1 member outside the allowed domains can no longer sign in.".to_owned(),
        count => format!("Company settings saved. {count} members outside the allowed domains can no longer sign in."),
    };
    inertia::flash("success", message)?;

    Ok(Redirect::back())
}

/// How many current members the company's allowed email domains keep out.
async fn refused_members(company: &Company) -> laravel::Result<usize> {
    let memberships = Membership::query()
        .filter(Membership::company_id.eq(company.id))
        .with(Membership::user)
        .get()
        .await?;

    Ok(memberships
        .iter()
        .filter(|membership| !company.allows_email(&membership.user.email))
        .count())
}
