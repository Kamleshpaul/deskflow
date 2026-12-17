use laravel::model::update;
use laravel::prelude::*;
use laravel::validation::invalid;

use crate::http::middleware::CurrentCompany;
use crate::models::Location;

#[laravel::input]
#[validate(authenticated)]
pub struct ChooseLocation {
    #[validate(required)]
    pub location_id: u64,
}

/// Saves the location the signed-in member books in. Every booking screen (the dashboard's map,
/// the book page) shows that location until they pick another one.
pub async fn update(current: CurrentCompany, Valid(form): Valid<ChooseLocation>) -> laravel::Result<Redirect> {
    let location = Location::find(form.location_id).await?;
    let Some(location) =
        location.filter(|location| location.company_id == current.company.id && location.archived_at.is_none())
    else {
        invalid!(location_id => "Pick one of your company's locations.");
    };

    let mut membership = current.membership.clone();
    update!(membership {
        location_id: Some(location.id)
    })
    .await?;

    Ok(Redirect::back())
}
