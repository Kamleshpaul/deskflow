use laravel::Application;
use laravel::foundation::ApplicationBuilder;

/// Create a fresh application for tests, reading `.env.testing` or `.env` with the overrides below.
pub fn create() -> Application {
    configure().create()
}

pub fn configure() -> ApplicationBuilder {
    crate::configure()
        .for_testing(env!("CARGO_MANIFEST_DIR"))
        .with_envs([
            ("APP_ENV", "testing"),
            ("APP_DEBUG", "true"),
            ("BCRYPT_ROUNDS", "4"),
            ("BROADCAST_CONNECTION", "discard"),
            ("CACHE_STORE", "memory"),
            ("FEATURE_STORE", "memory"),
            ("INERTIA_SSR", "false"),
            ("MAIL_MAILER", "log"),
            ("OTEL_SDK_DISABLED", "true"),
            ("PASSWORD_LOGIN", "true"),
            ("QUEUE_CONNECTION", "sync"),
            // Fixed Reverb credentials so channel authorization works without a `.env` (CI).
            ("REVERB_APP_ID", "deskflow-test"),
            ("REVERB_APP_KEY", "deskflow-test-key"),
            ("REVERB_APP_SECRET", "deskflow-test-secret"),
            ("SEARCH_ENGINE", "database"),
            ("SESSION_DRIVER", "memory"),
            ("SIGNUP", "true"),
            ("SMS_SENDER", "log"),
            ("TRUSTED_PROXIES", ""),
            ("WORKFLOW_STORE", "memory"),
        ])
        .refresh_database()
}
