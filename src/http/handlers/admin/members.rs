use laravel::inertia::{self, Page, props};
use laravel::model::update;
use laravel::prelude::*;
use serde_json::json;

use crate::http::middleware::CurrentCompany;
use crate::models::{Membership, Role};

#[laravel::input]
#[validate(authenticated)]
pub struct UpdateMember {
    #[validate(required, one_of("admin", "user"))]
    pub role: Role,
}

pub async fn index(current: CurrentCompany) -> laravel::Result<Page> {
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

    Ok(inertia::render(
        "Admin/Members",
        props! {
            members,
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
    ensure_not_last_admin(&current, &membership).await?;

    update!(membership { role: form.role }).await?;

    inertia::flash("success", "Member role updated.")?;

    Ok(Redirect::back())
}

pub async fn destroy(current: CurrentCompany, membership: Membership) -> laravel::Result<Redirect> {
    laravel::abort_unless(membership.company_id == current.company.id, 404)?;
    ensure_not_last_admin(&current, &membership).await?;

    membership.delete().await?;

    inertia::flash("success", "Member removed.")?;

    Ok(Redirect::back())
}

async fn ensure_not_last_admin(current: &CurrentCompany, target: &Membership) -> laravel::Result<()> {
    if target.user_id != current.membership.user_id || !target.role.is_admin() {
        return Ok(());
    }

    let admins = Membership::query()
        .filter(Membership::company_id.eq(current.company.id) & Membership::role.eq(Role::Admin))
        .count()
        .await?;

    laravel::abort_if(admins <= 1, 403)
}
