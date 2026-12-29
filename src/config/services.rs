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
