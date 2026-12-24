use laravel::inertia::{self, Page, props};
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::validation::invalid;
use serde_json::json;

use crate::http::middleware::CurrentCompany;
use crate::models::{CompanyMailSettings, MailEncryption};

/// The ports mail servers use. Any other would let an admin probe the server's own network.
const PORTS: [u16; 6] = [25, 465, 587, 1025, 2465, 2525];

#[laravel::input]
#[validate(authenticated)]
pub struct UpdateMail {
    #[transform(lowercase)]
    #[validate(
        required,
        max_length(253),
        regex(r"\A[a-z0-9]([a-z0-9.-]*[a-z0-9])?\z").message("Enter a host like smtp.acme.com, without https:// or a port.")
    )]
    pub host: String,
    #[validate(required)]
    pub port: u16,
    #[validate(required, one_of(["tls", "starttls", "none"]))]
    pub encryption: MailEncryption,
    #[validate(max_length(255))]
    pub username: Option<String>,
    /// Left blank, the saved password stays.
    #[validate(max_length(1000))]
    pub password: Option<String>,
    #[transform(lowercase)]
    #[validate(required, email, max_length(255))]
    pub from_address: String,
    #[validate(required, max_length(255))]
    pub from_name: String,
}

pub async fn edit(current: CurrentCompany) -> laravel::Result<Page> {
    let settings = CompanyMailSettings::for_company(current.company.id).await?;

    Ok(inertia::render(
        "Admin/Email",
        props! {
            mail => settings.map(|settings| json!({
                "host": settings.host,
                "port": settings.port,
                "encryption": settings.encryption,
                "username": settings.username,
                "hasPassword": settings.password.is_some(),
                "fromAddress": settings.from_address,
                "fromName": settings.from_name,
            })),
            serverDelivers => crate::mail::server_delivers(),
        },
    ))
}

pub async fn update(current: CurrentCompany, Valid(form): Valid<UpdateMail>) -> laravel::Result<Redirect> {
    if !PORTS.contains(&form.port) {
        invalid!(port => "Use a mail port: 25, 465, 587, 1025, 2465 or 2525.");
    }

    let username = form.username.filter(|username| !username.is_empty());
    let typed = form.password.filter(|password| !password.is_empty());
    let saved = CompanyMailSettings::for_company(current.company.id).await?;

    if username.is_some() && form.encryption == MailEncryption::None {
        invalid!(encryption => "Use TLS or STARTTLS, or the password would be sent unprotected.");
    }

    let password = match (&username, typed) {
        (None, _) => None,
        (Some(_), Some(password)) => Some(password),
        (Some(username), None) => {
            // The saved password only goes back to the server and account it was typed for.
            let kept = saved
                .as_ref()
                .filter(|saved| saved.host == form.host && saved.username.as_ref() == Some(username))
                .and_then(|saved| saved.password.as_ref());
            let Some(kept) = kept else {
                invalid!(password => "Enter the password for this server and username.");
            };

            Some(kept.to_string())
        }
    };

    match saved {
        Some(mut settings) => {
            update!(settings {
                host: form.host,
                port: form.port,
                encryption: form.encryption,
                username,
                password,
                from_address: form.from_address,
                from_name: form.from_name,
            })
            .await?;
        }
        None => {
            create!(CompanyMailSettings {
                company: &current.company,
                host: form.host,
                port: form.port,
                encryption: form.encryption,
                username,
                password,
                from_address: form.from_address,
                from_name: form.from_name,
            })
            .await?;
        }
    }

    inertia::flash("success", "Mail server saved. Send a test email to check it.")?;

    Ok(Redirect::back())
}

pub async fn destroy(current: CurrentCompany) -> laravel::Result<Redirect> {
    if let Some(settings) = CompanyMailSettings::for_company(current.company.id).await? {
        settings.delete().await?;
    }

    inertia::flash("success", "Mail server removed.")?;

    Ok(Redirect::back())
}
