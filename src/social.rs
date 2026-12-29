use laravel::auth::social::{Driver, Email, Error, Profile, Tokens};
use laravel::config::social::Social;

pub const GOOGLE: &str = "google";

/// Named `azure` rather than `microsoft` because installs already have `AZURE_*` settings, a
/// registered `/login/service/azure/callback` and users linked under that name.
pub const MICROSOFT: &str = "azure";

/// Signs people in from your own Microsoft Entra tenant.
///
/// The framework's Microsoft driver only trusts an email address when the app registration adds an
/// optional claim. Inside your own tenant the sign-in name needs no such setup: it is always on a
/// domain the tenant has proven it owns.
pub struct Microsoft {
    pub tenant: String,
}

impl Microsoft {
    fn endpoint(&self, name: &str) -> String {
        format!("https://login.microsoftonline.com/{}/oauth2/v2.0/{name}", self.tenant)
    }
}

impl Driver for Microsoft {
    fn authorize_url(&self) -> String {
        self.endpoint("authorize")
    }

    fn token_url(&self) -> String {
        self.endpoint("token")
    }

    fn scopes(&self) -> &[&str] {
        &["User.Read"]
    }

    async fn user(&self, tokens: &Tokens<'_>) -> Result<Profile, Error> {
        let raw = tokens.user_info("https://graph.microsoft.com/v1.0/me").await?.raw;
        let text = |name: &str| raw[name].as_str().map(str::to_owned);

        Ok(Profile {
            id: text("id").unwrap_or_default(),
            name: text("displayName"),
            email: text("userPrincipalName").map(|address| Email {
                address,
                verified: true,
            }),
            raw,
            ..Profile::default()
        })
    }
}

/// Points the providers at DeskFlow's callback route, unless `*_REDIRECT_URI` says otherwise.
pub fn set_callback_urls(social: &mut Social, app_url: &str) {
    for (provider, client) in &mut social.clients {
        client
            .redirect
            .get_or_insert_with(|| format!("{}/login/service/{provider}/callback", app_url.trim_end_matches('/')));
    }
}
