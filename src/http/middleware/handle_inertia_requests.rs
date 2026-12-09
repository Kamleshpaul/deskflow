use laravel::inertia::{self, Props, props};
use laravel::prelude::*;
use serde_json::json;

use crate::models::{Membership, User};

pub struct HandleInertiaRequests;

impl inertia::Middleware for HandleInertiaRequests {
    async fn share(&self, request: &Request) -> laravel::Result<Props> {
        let user: Option<User> = request.user().await?;
        let session = request.session().ok();

        let current_company = match &user {
            Some(user) => Membership::of_user(user.id).await?.map(|membership| {
                json!({
                    "id": membership.company.id,
                    "name": membership.company.name,
                    "slug": membership.company.slug,
                    "role": membership.role,
                })
            }),
            None => None,
        };

        Ok(props! {
            name => laravel::config().app.name.clone(),
            status => session.and_then(|session| session.get::<String>("status")),
            flash => json!({
                "success": session.and_then(|session| session.get::<String>("success")),
                "error": session.and_then(|session| session.get::<String>("error")),
            }),
            "currentCompany" => current_company,
            auth => json!({
                "user": user.map(|user| json!({
                    "id": user.id,
                    "name": user.name,
                    "email": user.email,
                })),
            }),
        })
    }

    fn configure(&self, config: inertia::Config) -> inertia::Config {
        config.encrypt_history(true)
    }

    fn error_page(&self) -> Option<&str> {
        Some("Error")
    }
}
