use laravel::auth::Auth;
use laravel::axum::extract::FromRequestParts;
use laravel::axum::http::request::Parts;
use laravel::http::{Next, middleware};
use laravel::prelude::*;
use laravel::time::civil::Date;

use crate::models::{Company, Membership, Role, User};

/// The signed-in user's company and their membership in it.
///
/// [`ensure_company_member`] puts it on the request, and handlers take it as an argument:
///
/// ```ignore
/// pub async fn index(current: CurrentCompany) -> laravel::Result<Page> {
///     let company_id = current.company.id;
///     // ...
/// }
/// ```
#[derive(Clone, Debug)]
pub struct CurrentCompany {
    pub company: Company,
    pub membership: Membership,
}

impl CurrentCompany {
    pub fn role(&self) -> Role {
        self.membership.role
    }

    pub fn is_admin(&self) -> bool {
        self.membership.role.is_admin()
    }

    /// Today's date in the company's timezone.
    pub fn today(&self) -> Date {
        self.company.today()
    }
}

impl FromRequestParts<()> for CurrentCompany {
    type Rejection = laravel::Error;

    async fn from_request_parts(parts: &mut Parts, _state: &()) -> Result<Self, Self::Rejection> {
        parts
            .extensions
            .get::<CurrentCompany>()
            .cloned()
            .ok_or_else(|| laravel::abort(500))
    }
}

/// Resolves the signed-in user's single company from their membership and sends users without
/// one to onboarding. Someone the company's allowed email domains no longer cover is signed out.
#[middleware]
pub async fn ensure_company_member(auth: Auth<User>, mut request: Request, next: Next) -> laravel::Result<Response> {
    let Some(user) = auth.user().await? else {
        return Err(laravel::abort(403));
    };

    let Some(membership) = Membership::of_user(user.id).await? else {
        return Ok(Redirect::to("/onboarding").into_response());
    };

    let company = (*membership.company).clone();

    if !company.allows_email(&user.email) {
        auth.logout().await?;

        return Ok(Redirect::to("/login")
            .with("error", company.domain_refusal())
            .into_response());
    }

    request.extensions_mut().insert(CurrentCompany { company, membership });

    Ok(next.run(request).await)
}
