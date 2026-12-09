use laravel::inertia::{self, Props, props};
use laravel::prelude::*;
use serde_json::{Value, json};

use crate::config::realtime::Realtime;
use crate::http::middleware::CurrentCompany;
use crate::models::{Company, Membership, Role, User};

pub struct HandleInertiaRequests;

fn company_prop(company: &Company, role: Role) -> Value {
    json!({
        "id": company.id,
        "name": company.name,
        "slug": company.slug,
        "role": role,
    })
}

impl inertia::Middleware for HandleInertiaRequests {
    async fn share(&self, request: &Request) -> laravel::Result<Props> {
        let user: Option<User> = request.user().await?;
        let session = request.session().ok();
        let (reverb_key, reverb_host, reverb_port, reverb_scheme) = {
            let config = laravel::config();
            let reverb = config.section::<Realtime>();

            (
                reverb.key.clone(),
                reverb.host.clone(),
                reverb.port,
                reverb.scheme.clone(),
            )
        };

        let current_company = match request.extension::<CurrentCompany>() {
            Some(current) => Some(company_prop(&current.company, current.membership.role)),
            None => match &user {
                Some(user) => Membership::of_user(user.id)
                    .await?
                    .map(|membership| company_prop(&membership.company, membership.role)),
                None => None,
            },
        };

        Ok(props! {
            name => laravel::config().app.name.clone(),
            status => session.and_then(|session| session.get::<String>("status")),
            flash => json!({
                "success": session.and_then(|session| session.get::<String>("success")),
                "error": session.and_then(|session| session.get::<String>("error")),
            }),
            "currentCompany" => current_company,
            reverb => json!({
                "key": reverb_key,
                "host": reverb_host,
                "port": reverb_port,
                "scheme": reverb_scheme,
            }),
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
