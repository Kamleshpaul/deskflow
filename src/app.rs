use laravel::config::mail::MailerConfig;
use laravel::foundation::ApplicationBuilder;
use laravel::{Application, inertia, model};

use crate::config::services;
use crate::http::middleware::HandleInertiaRequests;
use crate::mail::{COMPANY_MAILER, CompanySmtpTransport};
use crate::models::User;
use crate::{routes, social};

laravel::db::migrations!(fn migrations = "database/migrations");

pub fn configure() -> ApplicationBuilder {
    Application::configure()
        .with_config(|config, _| {
            config
                .mail
                .add_mailer(COMPANY_MAILER, MailerConfig::custom(COMPANY_MAILER));
            social::set_callback_urls(&mut config.social, &config.app.url);
        })
        .with_services(|app| {
            app.mail().extend(COMPANY_MAILER, async |_, _| Ok(CompanySmtpTransport));
            app.social().extend(social::MICROSOFT, |config| social::Microsoft {
                tenant: config
                    .section::<services::Microsoft>()
                    .own_tenant()
                    .unwrap_or_default()
                    .to_owned(),
            });
        })
        .with_migrations(migrations())
        .with_schema(laravel::db::schema!("database/schema"))
        .with_auth(|auth, _| {
            auth.session::<model::Users<User>>();
        })
        .with_routing(|routing, _| {
            routing
                .web(routes::web::routes)
                .api(routes::api::routes)
                .channels(routes::channels::routes)
                .health("/up");
        })
        .with_middleware(|middleware, config| {
            // Not the forwarded host: many proxies pass on whatever the client sent.
            middleware.trust_proxies(config.section::<services::Proxies>().addresses());
            middleware.trust_forwarded_headers(["X-Forwarded-For", "X-Forwarded-Proto"]);
            // DeskFlow is self-hosted: people open it on localhost, 127.0.0.1 or a LAN address,
            // so there is no single canonical host to pin. A release runs in production mode,
            // where the default (APP_URL only) would reject every address but localhost.
            middleware.trust_hosts(["*"]);
            middleware.web(|web| {
                web.append(inertia::middleware(HandleInertiaRequests));
            });
        })
}

pub fn create() -> Application {
    configure().create()
}
