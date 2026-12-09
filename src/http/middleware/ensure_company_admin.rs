use laravel::http::{Next, middleware};
use laravel::prelude::*;

use super::ensure_company_member::CurrentCompany;

/// Rejects the request with a 403 unless the current company membership is an admin.
///
/// Runs inside a route group that already runs [`super::ensure_company_member`].
#[middleware]
pub async fn ensure_company_admin(request: Request, next: Next) -> laravel::Result<Response> {
    let is_admin = request
        .extension::<CurrentCompany>()
        .is_some_and(|current| current.is_admin());

    laravel::abort_unless(is_admin, 403)?;

    Ok(next.run(request).await)
}
