use laravel::auth::Authenticated;
use laravel::inertia;
use laravel::model::create;
use laravel::prelude::*;
use laravel::validation::invalid;

use crate::models::{Company, Invitation, Membership, Role, User};

#[laravel::input]
#[validate(authenticated)]
pub struct JoinCompany {
    #[transform(uppercase)]
    #[validate(required, max_length(64))]
    pub invite_code: String,
}

pub async fn store(
    Authenticated(user): Authenticated<User>,
    Valid(form): Valid<JoinCompany>,
) -> laravel::Result<Redirect> {
    if Membership::of_user(user.id).await?.is_some() {
        invalid!(invite_code => "You already belong to a company.");
    }

    let Some(company) = Company::query()
        .filter(Company::invite_code.eq(&form.invite_code))
        .first()
        .await?
    else {
        invalid!(invite_code => "This invite code is not valid.");
    };

    if !company.allows_email(&user.email) {
        invalid!(invite_code => company.domain_refusal());
    }

    create!(Membership {
        company: &company,
        user: &user,
        role: Role::User,
    })
    .await?;

    // They're in, so an invitation still waiting for them has done its job.
    Invitation::query()
        .filter(Invitation::company_id.eq(company.id) & Invitation::email.eq(&user.email))
        .delete()
        .await?;

    inertia::flash("success", format!("You joined {}.", company.name))?;

    Ok(Redirect::to("/dashboard"))
}
