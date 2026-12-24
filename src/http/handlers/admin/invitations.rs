use laravel::auth::Authenticated;
use laravel::inertia;
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::validation::{ValidRequest, invalid};

use crate::http::handlers::invitations;
use crate::http::middleware::CurrentCompany;
use crate::jobs::SendInvitation;
use crate::models::{Invitation, Membership, Role, User};

#[laravel::input]
#[validate(authenticated)]
pub struct Invite {
    #[transform(lowercase)]
    #[validate(required, email, max_length(255))]
    pub email: String,
    #[validate(required, one_of(["admin", "user"]))]
    pub role: Role,
}

pub async fn store(
    current: CurrentCompany,
    Authenticated(user): Authenticated<User>,
    form: ValidRequest<Invite>,
) -> laravel::Result<Redirect> {
    let company = &current.company;

    if !company.allows_email(&form.email) {
        invalid!(email => format!(
            "Only addresses at {} can join. Add the domain in Settings first.",
            company.allowed_email_domains.join(", ")
        ));
    }

    if let Some(invitee) = User::first_where(User::email.eq(&form.email)).await?
        && Membership::find_for(invitee.id, company.id).await?.is_some()
    {
        invalid!(email => "This person is already a member.");
    }

    // Inviting someone again renews the invitation they have.
    let pending = Invitation::company_id.eq(company.id) & Invitation::email.eq(&form.email);
    let invitation = match Invitation::first_where(pending).await? {
        Some(mut invitation) => {
            update!(invitation {
                role: form.role,
                expires_at: Invitation::new_expiry(),
                sent_at: None,
                send_error: None,
            })
            .await?;
            invitation
        }
        None => {
            create!(Invitation {
                company,
                email: &form.email,
                role: form.role,
                token: Invitation::new_token(),
                expires_at: Invitation::new_expiry(),
            })
            .await?
        }
    };

    send(&current, &user, invitation, form.request()).await
}

/// Renews an invitation and emails it again.
pub async fn update(
    current: CurrentCompany,
    Authenticated(user): Authenticated<User>,
    mut invitation: Invitation,
    request: Request,
) -> laravel::Result<Redirect> {
    laravel::abort_unless(invitation.company_id == current.company.id, 404)?;

    update!(invitation {
        expires_at: Invitation::new_expiry(),
        sent_at: None,
        send_error: None,
    })
    .await?;

    send(&current, &user, invitation, &request).await
}

pub async fn destroy(current: CurrentCompany, invitation: Invitation) -> laravel::Result<Redirect> {
    laravel::abort_unless(invitation.company_id == current.company.id, 404)?;

    invitation.delete().await?;

    inertia::flash("success", "Invitation revoked. Its link no longer works.")?;

    Ok(Redirect::back())
}

async fn send(
    current: &CurrentCompany,
    inviter: &User,
    invitation: Invitation,
    request: &Request,
) -> laravel::Result<Redirect> {
    let message = if crate::mail::delivers_for(current.company.id).await? {
        format!("Inviting {} by email.", invitation.email)
    } else {
        format!(
            "Invitation for {} created. Copy its link to share it.",
            invitation.email
        )
    };

    SendInvitation {
        invitation_id: invitation.id,
        inviter: inviter.name.clone(),
        url: invitations::link(&invitation, request),
    }
    .dispatch()
    .await?;

    inertia::flash("success", message)?;

    Ok(Redirect::back())
}
