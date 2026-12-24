use laravel::mail::Message;
use laravel::model::update;
use laravel::queue::{Queueable, job};
use laravel::view::{data, view};

use crate::mail::{self, SmtpFailure};
use crate::models::{Invitation, Role};

#[derive(Queueable)]
pub struct SendInvitation {
    pub invitation_id: u64,
    pub inviter: String,
    /// Built from the admin's request, since a worker only knows `APP_URL`.
    pub url: String,
}

#[job(tries = 3, backoff = [10.seconds(), 1.minutes()])]
impl SendInvitation {
    async fn handle(self) -> laravel::Result<()> {
        // Accepted or revoked before the worker got here.
        let Some(mut invitation) = Invitation::query()
            .filter(Invitation::id.eq(self.invitation_id))
            .with(Invitation::company)
            .first()
            .await?
        else {
            return Ok(());
        };

        let company = invitation.company.name.clone();
        let message = Message::new()
            .subject(format!("{} invited you to {company} on DeskFlow", self.inviter))
            .view(view(
                "mail.invitation",
                data! {
                    company,
                    inviter => self.inviter,
                    is_admin => invitation.role == Role::Admin,
                    email => invitation.email.clone(),
                    url => self.url,
                },
            ));

        let sent = mail::send_for_company(invitation.company_id, invitation.email.as_str(), message).await;

        // Kept on the invitation, so the admin sees why nothing arrived.
        match &sent {
            Ok(()) => {
                update!(invitation {
                    sent_at: laravel::now(),
                    send_error: None
                })
                .await?
            }
            Err(error) => {
                let reason = error
                    .downcast_ref::<SmtpFailure>()
                    .map_or_else(|| "The email couldn't be sent.".to_owned(), ToString::to_string);
                update!(invitation { send_error: reason }).await?;
            }
        }

        sent
    }
}
