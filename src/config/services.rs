use laravel::config::Section;

#[derive(Debug, Clone, Section)]
pub struct Sentry {
    #[env("SENTRY_DSN")]
    pub dsn: Option<String>,
}

/// How people may sign in, for every company on this server.
#[derive(Debug, Clone, Section)]
pub struct SignIn {
    /// Off leaves only the Google and Microsoft buttons.
    #[env("PASSWORD_LOGIN", default = true)]
    pub password_login: bool,
    /// Off leaves invitations as the only way to get a new account.
    #[env("SIGNUP", default = true)]
    pub signup: bool,
}

/// The reverse proxies whose `X-Forwarded-*` headers are believed, separated by commas.
#[derive(Debug, Clone, Section)]
pub struct Proxies {
    #[env("TRUSTED_PROXIES", default = "")]
    pub trusted: String,
}

impl Proxies {
    pub fn addresses(&self) -> impl Iterator<Item = &str> {
        self.trusted
            .split(',')
            .map(str::trim)
            .filter(|address| !address.is_empty())
    }
}

/// The Microsoft Entra tenant whose accounts may sign in.
#[derive(Debug, Clone, Section)]
pub struct Microsoft {
    #[env("AZURE_TENANT")]
    pub tenant: Option<String>,
}

impl Microsoft {
    /// Shared tenants don't count: an account from any other organization carries an email address
    /// that only that organization's admins vouch for.
    pub fn own_tenant(&self) -> Option<&str> {
        self.tenant.as_deref().map(str::trim).filter(|tenant| {
            !["", "common", "organizations", "consumers"].contains(&tenant.to_ascii_lowercase().as_str())
        })
    }
}
