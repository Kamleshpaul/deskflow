pub mod ensure_company_admin;
pub mod ensure_company_member;
mod handle_inertia_requests;

use laravel::http::{Next, middleware};
use laravel::prelude::*;

pub use ensure_company_member::CurrentCompany;
pub use handle_inertia_requests::HandleInertiaRequests;

#[middleware]
pub async fn example_middleware(request: Request, next: Next) -> Response {
    next.run(request).await
}
