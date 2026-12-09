use laravel::inertia;
use laravel::model::update;
use laravel::prelude::*;

use crate::http::middleware::CurrentCompany;
use crate::models::Company;

pub async fn update(current: CurrentCompany) -> laravel::Result<Redirect> {
    let mut company = current.company;
    let invite_code = Company::generate_invite_code().await?;

    update!(company {
        invite_code: &invite_code
    })
    .await?;

    inertia::flash("success", "Invite code regenerated.")?;

    Ok(Redirect::back())
}
