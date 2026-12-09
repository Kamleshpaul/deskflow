use laravel::config::Section;

/// The Reverb settings the browser needs to open a WebSocket connection.
///
/// The application key is public; the secret stays on the server and is never shared with
/// Inertia props.
#[derive(Clone, Debug, Section)]
pub struct Realtime {
    #[env("REVERB_APP_KEY", default = "")]
    pub key: String,
    #[env("REVERB_HOST", default = "localhost")]
    pub host: String,
    #[env("REVERB_PORT", default = 8080)]
    pub port: u16,
    #[env("REVERB_SCHEME", default = "http")]
    pub scheme: String,
}
