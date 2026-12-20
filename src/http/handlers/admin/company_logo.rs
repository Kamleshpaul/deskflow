use laravel::http::UploadedFile;
use laravel::inertia;
use laravel::model::update;
use laravel::prelude::*;
use laravel::storage;

use crate::http::middleware::CurrentCompany;

#[laravel::input]
#[validate(authenticated)]
pub struct UpdateCompanyLogo {
    #[validate(required, image, mimes("png", "jpg", "jpeg", "webp"), max_kilobytes(2048))]
    pub logo: UploadedFile,
}

pub async fn update(current: CurrentCompany, Valid(form): Valid<UpdateCompanyLogo>) -> laravel::Result<Redirect> {
    let mut company = current.company;
    let path = form.logo.store("company-logos").disk("public").await?;
    let previous = company.logo_path.clone();

    update!(company { logo_path: Some(path) }).await?;

    if let Some(previous) = previous {
        storage::disk("public")?.delete(&previous).await?;
    }

    inertia::flash("success", "Company logo updated.")?;

    Ok(Redirect::back())
}

pub async fn destroy(current: CurrentCompany) -> laravel::Result<Redirect> {
    let mut company = current.company;

    if let Some(previous) = company.logo_path.clone() {
        update!(company { logo_path: None }).await?;
        storage::disk("public")?.delete(&previous).await?;
    }

    inertia::flash("success", "Company logo removed.")?;

    Ok(Redirect::back())
}
