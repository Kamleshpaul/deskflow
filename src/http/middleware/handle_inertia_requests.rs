use laravel::inertia::{self, Props, props};
use laravel::prelude::*;
use laravel::storage;
use serde_json::{Value, json};

use crate::config::realtime::Realtime;
use crate::config::services::SignIn;
use crate::http::middleware::CurrentCompany;
use crate::models::{Company, Location, Membership, Role, User};

pub struct HandleInertiaRequests;

async fn company_prop(company: &Company, role: Role) -> laravel::Result<Value> {
    let logo_url = match &company.logo_path {
        Some(path) => Some(storage::disk("public")?.url(path).await?),
        None => None,
    };

    Ok(json!({
        "id": company.id,
        "name": company.name,
        "slug": company.slug,
        "role": role,
        "logoUrl": logo_url,
        "theme": company.theme,
    }))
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

        // Shared props run before the route's member middleware, so fall back to the user's membership.
        let membership = match request.extension::<CurrentCompany>() {
            Some(current) => Some(current.membership.clone()),
            None => match &user {
                Some(user) => Membership::of_user(user.id).await?,
                None => None,
            },
        };

        let current_company = match &membership {
            Some(membership) => Some(company_prop(&membership.company, membership.role).await?),
            None => None,
        };

        // The location picker in the top bar: every location of the member's company and the one
        // they book in (their pick, else the first by name, matching `CompanyOffice::current_location`).
        let (locations, current_location_id) = match &membership {
            Some(membership) => {
                let locations = Location::query()
                    .filter(Location::company_id.eq(membership.company_id) & Location::archived_at.is_null())
                    .order_by(Location::name)
                    .get()
                    .await?;
                let current_id = membership
                    .location_id
                    .filter(|id| locations.iter().any(|location| location.id == *id))
                    .or_else(|| locations.first().map(|location| location.id));
                let list: Vec<Value> = locations
                    .iter()
                    .map(|location| json!({ "id": location.id, "name": location.name }))
                    .collect();

                (list, current_id)
            }
            None => (Vec::new(), None),
        };

        Ok(props! {
            name => laravel::config().app.name.clone(),
            status => session.and_then(|session| session.get::<String>("status")),
            flash => json!({
                "success": session.and_then(|session| session.get::<String>("success")),
                "error": session.and_then(|session| session.get::<String>("error")),
            }),
            "currentCompany" => current_company,
            locations,
            "currentLocationId" => current_location_id,
            "passwordLogin" => laravel::config().section::<SignIn>().password_login,
            signup => laravel::config().section::<SignIn>().signup,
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
