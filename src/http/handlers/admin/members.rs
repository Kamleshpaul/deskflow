use laravel::db;
use laravel::inertia::{self, Page, props};
use laravel::model::update;
use laravel::prelude::*;
use serde_json::json;

use crate::http::handlers::invitations;
use crate::http::middleware::CurrentCompany;
use crate::models::{Invitation, Membership, Role};

#[laravel::input]
#[validate(authenticated)]
pub struct UpdateMember {
    #[validate(required, one_of(["admin", "user"]))]
    pub role: Role,
}

pub async fn index(current: CurrentCompany, request: Request) -> laravel::Result<Page> {
    let memberships = Membership::query()
        .filter(Membership::company_id.eq(current.company.id))
        .with(Membership::user)
        .order_by(Membership::id)
        .get()
        .await?;

    let members: Vec<_> = memberships
        .iter()
        .map(|membership| {
            json!({
                "id": membership.id,
                "userId": membership.user.id,
                "name": membership.user.name,
                "email": membership.user.email,
                "role": membership.role,
                "joinedAt": membership.created_at,
            })
        })
        .collect();

    let invitations: Vec<_> = Invitation::query()
        .filter(Invitation::company_id.eq(current.company.id))
        .order_by(Invitation::id.desc())
        .get()
        .await?
        .iter()
        .map(|invitation| {
            json!({
                "id": invitation.id,
                "email": invitation.email,
                "role": invitation.role,
                "url": invitations::link(invitation, &request),
                "expiresAt": invitation.expires_at,
                "isExpired": invitation.expires_at <= laravel::now().timestamp(),
                "sentAt": invitation.sent_at,
                "sendError": invitation.send_error,
            })
        })
        .collect();

    Ok(inertia::render(
        "Admin/Members",
        props! {
            members,
            invitations,
            deliversEmail => crate::mail::delivers_for(current.company.id).await?,
            inviteCode => current.company.invite_code.clone(),
            currentMembershipId => current.membership.id,
        },
    ))
}

pub async fn update(
    current: CurrentCompany,
    mut membership: Membership,
    Valid(form): Valid<UpdateMember>,
) -> laravel::Result<Redirect> {
    laravel::abort_unless(membership.company_id == current.company.id, 404)?;

    let changed = db::transaction(async |_| -> laravel::Result<bool> {
        if !form.role.is_admin() && !membership.leaves_an_admin().await? {
            return Ok(false);
        }
        update!(membership { role: form.role }).await?;

        Ok(true)
    })
    .await?;

    if !changed {
        inertia::flash("error", "You're the only admin. Make someone else an admin first.")?;
        return Ok(Redirect::back());
    }

    // Stepping down yourself ends your access to the admin pages, so leave them.
    let demoted_self = membership.user_id == current.membership.user_id && !form.role.is_admin();

    if demoted_self {
        inertia::flash("success", "You're now a member of this company.")?;
        return Ok(Redirect::to("/dashboard"));
    }

    inertia::flash("success", "Member role updated.")?;

    Ok(Redirect::back())
}

pub async fn destroy(current: CurrentCompany, membership: Membership) -> laravel::Result<Redirect> {
    laravel::abort_unless(membership.company_id == current.company.id, 404)?;

    let removed_self = membership.user_id == current.membership.user_id;

    let Some(cancelled) = membership.remove().await? else {
        inertia::flash("error", "You're the only admin. Make someone else an admin first.")?;
        return Ok(Redirect::back());
    };

    if removed_self {
        // The company is gone for you now; onboarding lets you join or create another.
        return Ok(Redirect::to("/dashboard"));
    }

    inertia::flash(
        "success",
        match cancelled {
            0 => "Member removed.".to_owned(),
            1 => "Member removed and their upcoming booking cancelled.".to_owned(),
            count => format!("Member removed and their {count} upcoming bookings cancelled."),
        },
    )?;

    Ok(Redirect::back())
}
