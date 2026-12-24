//! Sends a company's email through its own SMTP server, or the default mailer when it has none.

use std::time::Duration;

use laravel::mail::{self, Email, Message, Recipients, SentMessage, Transport, TransportOption};
use lettre::address::Envelope;
use lettre::transport::smtp::authentication::Credentials;
use lettre::transport::smtp::client::{Tls, TlsParameters};
use lettre::transport::smtp::extension::ClientId;
use lettre::{AsyncSmtpTransport, AsyncTransport, Tokio1Executor};
use serde::{Deserialize, Serialize};

use crate::models::{CompanyMailSettings, MailEncryption};

pub const COMPANY_MAILER: &str = "company";

pub async fn send_for_company(company_id: u64, to: impl Recipients, message: Message) -> laravel::Result<()> {
    match CompanyMailSettings::for_company(company_id).await? {
        Some(settings) => {
            mail::mailer(COMPANY_MAILER)
                .to(to)
                .send(message.from(settings.sender()).with(SendingCompany(company_id)))
                .await?
        }
        None => mail::to(to).send(message).await?,
    };

    Ok(())
}

/// Whether a company's email reaches people, rather than only the server's log.
pub async fn delivers_for(company_id: u64) -> laravel::Result<bool> {
    Ok(server_delivers() || CompanyMailSettings::for_company(company_id).await?.is_some())
}

/// Whether the server's default mailer sends email instead of logging it.
pub fn server_delivers() -> bool {
    laravel::config().mail.default != "log"
}

/// Names the company whose SMTP server sends an email.
#[derive(Serialize, Deserialize)]
struct SendingCompany(u64);

impl TransportOption for SendingCompany {
    const NAME: &'static str = "deskflow.company";
}

/// Why an email didn't go out, in words an admin can act on.
#[derive(Debug, thiserror::Error)]
#[error("{0}")]
pub struct SmtpFailure(String);

pub struct CompanySmtpTransport;

impl Transport for CompanySmtpTransport {
    async fn send(&self, email: &Email) -> laravel::Result<SentMessage> {
        let Some(SendingCompany(company_id)) = email.option()? else {
            return Err(failure("This email doesn't name the company that sends it."));
        };
        let Some(settings) = CompanyMailSettings::for_company(company_id).await? else {
            return Err(failure("The company's mail server was removed."));
        };

        let recipients = email.to().iter().chain(email.cc()).chain(email.bcc());
        let to = recipients
            .map(|address| smtp_address(address.email()))
            .collect::<laravel::Result<Vec<_>>>()?;
        let envelope = Envelope::new(Some(smtp_address(email.from().email())?), to).map_err(failure)?;

        connect(&settings)?
            .send_raw(&envelope, &email.to_mime().await?)
            .await
            .map_err(|error| failure(explain(&error, &settings)))?;

        Ok(SentMessage::new(email.id()))
    }
}

fn connect(settings: &CompanyMailSettings) -> laravel::Result<AsyncSmtpTransport<Tokio1Executor>> {
    let tls = || TlsParameters::new(settings.host.clone()).map_err(failure);
    let tls = match settings.encryption {
        MailEncryption::Tls => Tls::Wrapper(tls()?),
        MailEncryption::Starttls => Tls::Required(tls()?),
        MailEncryption::None => Tls::None,
    };

    let mut smtp = AsyncSmtpTransport::<Tokio1Executor>::builder_dangerous(&settings.host)
        .port(settings.port)
        .tls(tls)
        // Names the sender's domain rather than this machine.
        .hello_name(ClientId::Domain(
            settings.from_address.rsplit('@').next().unwrap_or_default().to_owned(),
        ))
        .timeout(Some(Duration::from_secs(15)));

    if let (Some(username), Some(password)) = (&settings.username, &settings.password) {
        smtp = smtp.credentials(Credentials::new(username.clone(), password.to_string()));
    }

    Ok(smtp.build())
}

fn smtp_address(email: &str) -> laravel::Result<lettre::Address> {
    email.parse().map_err(failure)
}

fn failure(reason: impl ToString) -> laravel::Error {
    laravel::Error::new(500, SmtpFailure(reason.to_string()))
}

fn explain(error: &lettre::transport::smtp::Error, settings: &CompanyMailSettings) -> String {
    let server = format!("{}:{}", settings.host, settings.port);

    if error.status().is_some_and(|code| code.to_string() == "535") {
        format!("{server} didn't accept the username or password.")
    } else if error.is_permanent() || error.is_transient() {
        format!("{server} refused the email: {error}")
    } else if error.is_timeout() {
        format!("{server} didn't answer in time. Check the host, port and encryption.")
    } else if error.is_tls() {
        format!("Couldn't open an encrypted connection to {server}. Check the encryption and the server's certificate.")
    } else {
        format!("Couldn't send through {server}. Check the host, port and encryption.")
    }
}
