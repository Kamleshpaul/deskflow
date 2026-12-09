use std::ffi::OsString;
use std::io::Write as _;
use std::path::{Path, PathBuf};
use std::time::Duration;

use laravel::console::{Console, command};
use laravel::crypt::{Cipher, Encrypter};
use laravel::process::{Output, OutputKind, Process, RunningProcess};
use laravel::task;

use crate::models::Company;

/// The directories the application writes to while it runs, relative to `storage/`.
const STORAGE_DIRS: [&str; 6] = [
    "app",
    "app/public",
    "framework/cache/data",
    "framework/sessions",
    "framework/views",
    "logs",
];

/// The SQLite connection a fresh install uses: WAL mode for concurrent reads from the
/// server and the queue worker.
const DEFAULT_DATABASE_URL: &str =
    "sqlite://storage/app/database.sqlite?mode=rwc&journal_mode=wal&synchronous=normal&busy_timeout=5000";

/// A minimal `.env` for packages that ship without `.env.example`.
const FALLBACK_ENV: &str = "\
APP_NAME=DeskFlow
APP_ENV=local
APP_KEY=
APP_DEBUG=true
APP_URL=http://localhost:8000

LOG_CHANNEL=stderr
LOG_LEVEL=info

DB_CONNECTION=sqlite
DATABASE_URL=sqlite://storage/app/database.sqlite?mode=rwc&journal_mode=wal&synchronous=normal&busy_timeout=5000

SESSION_DRIVER=database
CACHE_STORE=database
QUEUE_CONNECTION=database

BROADCAST_CONNECTION=reverb
REVERB_APP_ID=deskflow
REVERB_APP_KEY=deskflow-key
REVERB_APP_SECRET=replace-with-a-local-secret
REVERB_HOST=localhost
REVERB_PORT=8080
REVERB_SCHEME=http
";

/// Whether a first run has already written `.env`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EnvStatus {
    Created,
    Existing,
}

/// Resolve the application directory and, for `start`, prepare `.env` and `storage/`
/// before the application boots, so the configuration it reads is the one a first run
/// just wrote.
///
/// Called from `main` before `configure().run()`.
pub fn prepare_runtime() -> std::io::Result<()> {
    let cwd = std::env::current_dir()?;
    let exe_dir = std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(Path::to_path_buf));
    let base_path = std::env::var_os("APP_BASE_PATH")
        .filter(|value| !value.is_empty())
        .map(PathBuf::from);

    let dir = resolve_app_dir(&cwd, exe_dir.as_deref(), base_path.as_deref());
    if absolute(&dir, &cwd) != cwd {
        std::env::set_current_dir(&dir)?;
    }

    // `APP_BASE_PATH` belongs to the process environment, never `.env`: the configuration
    // resolves `public/`, `storage/` and `resources/` against it, and `.env` itself is read
    // from the directory the application starts in.
    //
    // SAFETY: `main` calls this before the async runtime or any other thread starts, so no
    // other thread can read the environment while it changes.
    unsafe { std::env::set_var("APP_BASE_PATH", &dir) };

    let args: Vec<String> = std::env::args().collect();
    if prepares_start(&args) {
        let dir = std::env::current_dir()?;
        let (host, port) = requested_address(&args);
        bootstrap_env(&dir, &app_url(host.as_deref(), port))?;
        ensure_storage_dirs(&dir)?;
    }

    Ok(())
}

/// The `--host` and `--port` a `start` invocation asks for, before clap parses them, so the
/// generated `.env` can hold the matching `APP_URL`. Falls back to `SERVER_HOST`,
/// `SERVER_PORT` and the server defaults.
fn requested_address(args: &[String]) -> (Option<String>, u16) {
    let mut host = std::env::var("SERVER_HOST").ok().filter(|host| !host.is_empty());
    let mut port = std::env::var("SERVER_PORT")
        .ok()
        .and_then(|port| port.parse().ok())
        .unwrap_or(8000);

    let mut args = args.iter().skip(1);
    while let Some(arg) = args.next() {
        if let Some(value) = arg.strip_prefix("--host=") {
            host = Some(value.to_owned());
        } else if arg == "--host" {
            if let Some(value) = args.next() {
                host = Some(value.clone());
            }
        } else if let Some(value) = arg.strip_prefix("--port=") {
            if let Ok(value) = value.parse() {
                port = value;
            }
        } else if arg == "--port"
            && let Some(value) = args.next().and_then(|value| value.parse::<u16>().ok())
        {
            port = value;
        }
    }

    (host, port)
}

/// The browser-facing URL for a bind address. A wildcard or loopback address is not
/// something a browser can open from another machine, so it becomes `localhost`.
fn app_url(host: Option<&str>, port: u16) -> String {
    let host = match host {
        Some(host)
            if !matches!(
                host,
                "" | "0.0.0.0" | "127.0.0.1" | "localhost" | "::" | "[::]" | "::1" | "[::1]"
            ) =>
        {
            host
        }
        _ => "localhost",
    };
    let host = if host.contains(':') && !host.starts_with('[') {
        format!("[{host}]")
    } else {
        host.to_owned()
    };

    format!("http://{host}:{port}")
}

/// The directory DeskFlow should run from:
///
/// 1. `APP_BASE_PATH`, when the process manager set it.
/// 2. The executable's directory, when it holds `public/` and `resources/`, as an extracted
///    release does, so double-clicking the launcher works from any working directory.
/// 3. The current directory otherwise, as in `cargo run` from a checkout.
pub fn resolve_app_dir(cwd: &Path, exe_dir: Option<&Path>, base_path: Option<&Path>) -> PathBuf {
    if let Some(base) = base_path {
        return absolute(base, cwd);
    }

    match exe_dir {
        Some(dir) if looks_like_app(dir) => absolute(dir, cwd),
        _ => cwd.to_path_buf(),
    }
}

fn looks_like_app(dir: &Path) -> bool {
    dir.join("public").is_dir() && dir.join("resources").is_dir()
}

fn absolute(path: &Path, cwd: &Path) -> PathBuf {
    if path.is_absolute() {
        path.to_path_buf()
    } else {
        cwd.join(path)
    }
}

/// Whether the arguments invoke the `start` command.
fn runs_start(args: &[String]) -> bool {
    args.iter()
        .skip(1)
        .find(|arg| !arg.starts_with('-'))
        .map(String::as_str)
        == Some("start")
}

/// Whether `start` should prepare `.env` and `storage/` before the application boots.
/// `--help` and `--version` only print, so they leave the directory untouched.
fn prepares_start(args: &[String]) -> bool {
    runs_start(args)
        && !args
            .iter()
            .any(|arg| matches!(arg.as_str(), "--help" | "-h" | "--version" | "-V"))
}

/// Create `.env` from `.env.example` on the first run, with production-safe defaults and
/// fresh keys. An existing `.env` is never changed.
pub fn bootstrap_env(dir: &Path, app_url: &str) -> std::io::Result<EnvStatus> {
    let path = dir.join(".env");
    if path.exists() {
        return Ok(EnvStatus::Existing);
    }

    let template = match std::fs::read_to_string(dir.join(".env.example")) {
        Ok(contents) => contents,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => FALLBACK_ENV.to_owned(),
        Err(error) => return Err(error),
    };

    let app_key = Encrypter::generate_key(Cipher::Aes256Cbc);
    let reverb_key = random_token(16);
    let reverb_secret = random_token(32);

    let mut contents = template;
    for (name, value) in [
        ("APP_ENV", "production"),
        ("APP_DEBUG", "false"),
        ("APP_URL", app_url),
        ("APP_KEY", app_key.as_str()),
        ("REVERB_APP_KEY", reverb_key.as_str()),
        ("REVERB_APP_SECRET", reverb_secret.as_str()),
        ("BROADCAST_CONNECTION", "reverb"),
        ("QUEUE_CONNECTION", "database"),
        ("INERTIA_SSR", "false"),
        ("DATABASE_URL", DEFAULT_DATABASE_URL),
    ] {
        contents = set_env_value(&contents, name, value);
    }

    std::fs::write(&path, contents)?;

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt as _;

        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600))?;
    }

    Ok(EnvStatus::Created)
}

/// Create the directories under `storage/` that the server, queue worker and session
/// driver write to.
pub fn ensure_storage_dirs(dir: &Path) -> std::io::Result<()> {
    for subdirectory in STORAGE_DIRS {
        std::fs::create_dir_all(dir.join("storage").join(subdirectory))?;
    }

    Ok(())
}

/// Replace every assignment of `name`, or append one when the file has none.
fn set_env_value(contents: &str, name: &str, value: &str) -> String {
    let mut found = false;
    let mut lines: Vec<String> = contents
        .lines()
        .map(|line| {
            if assigns(line, name) {
                found = true;
                format!("{name}={value}")
            } else {
                line.to_owned()
            }
        })
        .collect();

    if !found {
        lines.push(format!("{name}={value}"));
    }

    let mut contents = lines.join("\n");
    contents.push('\n');

    contents
}

/// The first value assigned to `name`, without surrounding quotes.
#[cfg(test)]
fn env_value<'a>(contents: &'a str, name: &str) -> Option<&'a str> {
    contents.lines().find(|line| assigns(line, name)).and_then(|line| {
        let (_, value) = line.split_once('=')?;
        let value = value.trim();

        Some(
            value
                .strip_prefix('"')
                .and_then(|value| value.strip_suffix('"'))
                .unwrap_or(value),
        )
    })
}

fn assigns(line: &str, name: &str) -> bool {
    let line = line.trim_start();
    if line.starts_with('#') {
        return false;
    }
    let line = line.strip_prefix("export ").unwrap_or(line);

    line.split_once('=').is_some_and(|(key, _)| key.trim() == name)
}

/// A random lowercase hex token of `bytes` bytes, for keys and secrets.
fn random_token(bytes: usize) -> String {
    use std::fmt::Write as _;

    (0..bytes).fold(String::with_capacity(bytes * 2), |mut token, _| {
        let _ = write!(token, "{:02x}", fastrand::u8(..));

        token
    })
}

/// Start the server, a queue worker and Reverb together, with first-run setup.
#[command("start")]
pub async fn start(
    /// The address to listen on. Defaults to `SERVER_HOST`, or `127.0.0.1`.
    #[arg(long)]
    host: Option<String>,
    /// The port to listen on. Defaults to `SERVER_PORT`, or `8000`.
    #[arg(long)]
    port: Option<u16>,
    /// Seed the demo company, logins and bookings when the database is empty.
    #[arg(long)]
    demo: bool,
    /// Run the web server without a queue worker.
    #[arg(long)]
    no_queue: bool,
    /// Run the web server without the Reverb WebSocket server.
    #[arg(long)]
    no_reverb: bool,
    console: &mut Console,
) -> laravel::Result<u8> {
    let dir = std::env::current_dir()?;
    ensure_storage_dirs(&dir)?;

    let (default_host, default_port, reverb_port) = {
        let config = laravel::config();

        (config.server.host.clone(), config.server.port, config.reverb.port)
    };
    let host = host.unwrap_or(default_host);
    let port = port.unwrap_or(default_port);
    let url = app_url(Some(&host), port);

    match bootstrap_env(&dir, &url)? {
        EnvStatus::Created => console.info("Created `.env` with production defaults and fresh keys."),
        EnvStatus::Existing => {}
    }

    console.step("Running database migrations...");
    run_once(&["migrate", "--force"], &dir, console).await?;
    console.success("Database is up to date.");

    if demo {
        seed_demo(console).await?;
    }

    let exe = std::env::current_exe()?;
    let mut children: Vec<(&'static str, Option<RunningProcess>)> = Vec::new();

    spawn(
        &mut children,
        "server",
        &dir,
        &exe,
        &[],
        &[("SERVER_HOST", host.as_str()), ("SERVER_PORT", &port.to_string())],
    )?;

    if !no_queue {
        spawn(
            &mut children,
            "queue",
            &dir,
            &exe,
            &["queue:work", "--queue=bookings,default"],
            &[],
        )?;
    }

    if !no_reverb {
        spawn(&mut children, "reverb", &dir, &exe, &["reverb:start"], &[])?;
    }

    let mut banner = format!("Open {url}\n");
    if !no_reverb {
        banner.push_str(&format!("Realtime (Reverb) on port {reverb_port}\n"));
    }
    banner.push_str("Press Ctrl+C to stop every process.");
    console.note("DeskFlow is running", banner);

    let shutdown = console.trap_shutdown()?;

    let exit_code = loop {
        if shutdown.is_requested() {
            console.info("Shutting down...");
            break 130;
        }

        if let Some((label, _)) = children
            .iter()
            .find(|(_, child)| child.as_ref().is_some_and(|child| !child.running()))
        {
            console.error(format!("The {label} process exited; stopping DeskFlow."));
            break 1;
        }

        task::sleep(Duration::from_millis(250)).await;
    };

    // One shared window for every child: the server's own shutdown timeout (20s by
    // default) plus a small margin, then force-kill whatever is left.
    let shutdown_timeout = Duration::from(laravel::config().server.shutdown_timeout);
    let deadline = std::time::Instant::now() + shutdown_timeout + Duration::from_secs(5);

    for (label, child) in &mut children {
        if let Some(child) = child.take() {
            console.info(format!("Stopping {label}..."));
            let remaining = deadline.saturating_duration_since(std::time::Instant::now());
            let _ = child.stop(remaining).await;
        }
    }

    Ok(exit_code)
}

/// Run one of this executable's subcommands to completion.
async fn run_once(args: &[&str], dir: &Path, console: &mut Console) -> laravel::Result<()> {
    let exe = std::env::current_exe()?;
    let command: Vec<OsString> = std::iter::once(exe.into_os_string())
        .chain(args.iter().map(OsString::from))
        .collect();
    let result = Process::new(command)
        .path(dir)
        .env("APP_BASE_PATH", dir.as_os_str().to_owned())
        .forever()
        .run()
        .await?;

    if result.failed() {
        if !result.output().is_empty() {
            console.line(result.output().trim_end());
        }
        if !result.error_output().is_empty() {
            console.error(result.error_output().trim_end());
        }
    }

    result.ensure_successful()?;

    Ok(())
}

/// Seed the demo data, but only into a database with no company yet, so a second run
/// never duplicates it.
async fn seed_demo(console: &mut Console) -> laravel::Result<()> {
    if Company::query().count().await? > 0 {
        console.info("Demo data is already seeded; leaving the database as it is.");
    } else {
        console.step("Seeding demo data...");
        crate::seeders::database().await?;
    }

    console.note(
        "Demo logins",
        "Admin: admin@demo.test / password\nUser:  user@demo.test / password\nAdmin: admin@globex.test / password\n\nInvite code: ACME-DEMO",
    );

    Ok(())
}

fn spawn(
    children: &mut Vec<(&'static str, Option<RunningProcess>)>,
    label: &'static str,
    dir: &Path,
    exe: &Path,
    args: &[&str],
    envs: &[(&str, &str)],
) -> laravel::Result<()> {
    let command: Vec<OsString> = std::iter::once(exe.as_os_str().to_owned())
        .chain(args.iter().map(OsString::from))
        .collect();

    let mut prefixed = Prefixed::new(label);
    let mut process = Process::new(command)
        .path(dir)
        .env("APP_BASE_PATH", dir.as_os_str().to_owned())
        .forever()
        .on_output(move |output: &Output| prefixed.push(output));

    for (name, value) in envs {
        process = process.env(*name, *value);
    }

    children.push((label, Some(process.start()?)));

    Ok(())
}

/// Writes a child process's output line by line with a `[label]` prefix, flushing a
/// partial line so output stays live.
struct Prefixed {
    label: &'static str,
    line_open: bool,
}

impl Prefixed {
    fn new(label: &'static str) -> Self {
        Self {
            label,
            line_open: false,
        }
    }

    fn push(&mut self, output: &Output) {
        let mut text = String::new();

        for ch in output.text().chars() {
            if !self.line_open {
                text.push_str(&format!("[{}] ", self.label));
                self.line_open = true;
            }

            text.push(ch);
            if ch == '\n' {
                self.line_open = false;
            }
        }

        match output.kind() {
            OutputKind::Stdout => {
                print!("{text}");
                let _ = std::io::stdout().flush();
            }
            OutputKind::Stderr => {
                eprint!("{text}");
                let _ = std::io::stderr().flush();
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct TempDir(PathBuf);

    impl TempDir {
        fn new() -> Self {
            let path =
                std::env::temp_dir().join(format!("deskflow-start-{}-{}", std::process::id(), fastrand::u64(..)));
            std::fs::create_dir_all(&path).expect("create the temporary directory");

            Self(path)
        }

        fn path(&self) -> &Path {
            &self.0
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn package(dir: &Path) {
        std::fs::create_dir_all(dir.join("public")).unwrap();
        std::fs::create_dir_all(dir.join("resources")).unwrap();
    }

    #[test]
    fn app_dir_prefers_the_base_path() {
        let cwd = Path::new("/work/checkout");
        let exe = Path::new("/srv/deskflow");

        assert_eq!(
            resolve_app_dir(cwd, Some(exe), Some(Path::new("/srv/app"))),
            PathBuf::from("/srv/app")
        );
        assert_eq!(
            resolve_app_dir(cwd, Some(exe), Some(Path::new("relative"))),
            PathBuf::from("/work/checkout/relative")
        );
    }

    #[test]
    fn app_dir_uses_the_executable_directory_when_it_is_a_package() {
        let temp = TempDir::new();
        let exe_dir = temp.path().join("deskflow-0.1.0");
        package(&exe_dir);
        let cwd = temp.path().join("elsewhere");
        std::fs::create_dir_all(&cwd).unwrap();

        assert_eq!(resolve_app_dir(&cwd, Some(&exe_dir), None), exe_dir);
    }

    #[test]
    fn app_dir_falls_back_to_the_current_directory() {
        let temp = TempDir::new();
        let exe_dir = temp.path().join("target/debug");
        std::fs::create_dir_all(&exe_dir).unwrap();

        assert_eq!(resolve_app_dir(temp.path(), Some(&exe_dir), None), temp.path());
        assert_eq!(resolve_app_dir(temp.path(), None, None), temp.path());
    }

    #[test]
    fn first_run_writes_a_production_env_with_fresh_keys() {
        let temp = TempDir::new();
        std::fs::write(
            temp.path().join(".env.example"),
            "APP_NAME=DeskFlow\nAPP_ENV=local\nAPP_KEY=\nAPP_DEBUG=true\n\
             DATABASE_URL=sqlite://storage/app/database.sqlite?mode=rwc\n\
             BROADCAST_CONNECTION=reverb\nREVERB_APP_KEY=deskflow-key\n\
             REVERB_APP_SECRET=replace-me\nQUEUE_CONNECTION=database\n",
        )
        .unwrap();

        assert_eq!(
            bootstrap_env(temp.path(), "http://localhost:8000").unwrap(),
            EnvStatus::Created
        );

        let contents = std::fs::read_to_string(temp.path().join(".env")).unwrap();
        assert!(contents.contains("APP_ENV=production"));
        assert!(contents.contains("APP_DEBUG=false"));
        assert!(contents.contains("APP_URL=http://localhost:8000"));
        assert!(contents.contains("BROADCAST_CONNECTION=reverb"));
        assert!(contents.contains("QUEUE_CONNECTION=database"));
        assert!(contents.contains("INERTIA_SSR=false"));
        assert!(contents.contains("journal_mode=wal"));

        let key = env_value(&contents, "APP_KEY").unwrap();
        assert!(key.starts_with("base64:"), "unexpected key: {key}");

        let secret = env_value(&contents, "REVERB_APP_SECRET").unwrap();
        assert_eq!(secret.len(), 64);
        assert_ne!(secret, "replace-me");
        assert_ne!(env_value(&contents, "REVERB_APP_KEY").unwrap(), "deskflow-key");
    }

    #[test]
    fn first_run_keeps_an_existing_env() {
        let temp = TempDir::new();
        std::fs::write(temp.path().join(".env"), "APP_KEY=keep-me\n").unwrap();

        assert_eq!(
            bootstrap_env(temp.path(), "http://localhost:8000").unwrap(),
            EnvStatus::Existing
        );
        assert_eq!(
            std::fs::read_to_string(temp.path().join(".env")).unwrap(),
            "APP_KEY=keep-me\n"
        );
    }

    #[test]
    fn first_run_fills_missing_keys_from_the_fallback() {
        let temp = TempDir::new();

        assert_eq!(
            bootstrap_env(temp.path(), "http://localhost:8000").unwrap(),
            EnvStatus::Created
        );

        let contents = std::fs::read_to_string(temp.path().join(".env")).unwrap();
        assert!(env_value(&contents, "APP_KEY").is_some_and(|key| key.starts_with("base64:")));
        assert!(contents.contains("APP_ENV=production"));
        assert!(contents.contains("DATABASE_URL=sqlite://storage/app/database.sqlite?"));
    }

    #[test]
    fn storage_directories_are_created() {
        let temp = TempDir::new();

        ensure_storage_dirs(temp.path()).unwrap();

        for subdirectory in STORAGE_DIRS {
            assert!(
                temp.path().join("storage").join(subdirectory).is_dir(),
                "{subdirectory}"
            );
        }
    }

    #[test]
    fn env_values_replace_every_assignment_and_ignore_comments() {
        let contents = "# APP_KEY=commented\nAPP_KEY=\nexport APP_KEY=old\nAPP_ENV=local\n";

        let contents = set_env_value(contents, "APP_KEY", "base64:new");
        let contents = set_env_value(&contents, "APP_ENV", "production");

        assert_eq!(
            contents,
            "# APP_KEY=commented\nAPP_KEY=base64:new\nAPP_KEY=base64:new\nAPP_ENV=production\n"
        );
        assert_eq!(env_value(&contents, "APP_KEY"), Some("base64:new"));
    }

    #[test]
    fn env_values_strip_double_quotes() {
        assert_eq!(env_value("APP_NAME=\"Desk Flow\"\n", "APP_NAME"), Some("Desk Flow"));
        assert_eq!(env_value("APP_NAME=DeskFlow\n", "APP_NAME"), Some("DeskFlow"));
        assert_eq!(env_value("APP_NAME=\n", "APP_NAME"), Some(""));
        assert_eq!(env_value("", "APP_NAME"), None);
    }

    #[test]
    fn start_is_detected_among_global_flags() {
        let args = |values: &[&str]| values.iter().map(|value| value.to_string()).collect::<Vec<_>>();

        assert!(runs_start(&args(&["deskflow", "start"])));
        assert!(runs_start(&args(&["deskflow", "-v", "start", "--demo"])));
        assert!(!runs_start(&args(&["deskflow", "serve"])));
        assert!(!runs_start(&args(&["deskflow", "help", "start"])));
        assert!(!runs_start(&args(&["deskflow"])));
    }

    #[test]
    fn help_and_version_do_not_prepare_the_runtime() {
        let args = |values: &[&str]| values.iter().map(|value| value.to_string()).collect::<Vec<_>>();

        assert!(prepares_start(&args(&["deskflow", "start"])));
        assert!(prepares_start(&args(&["deskflow", "start", "--demo"])));
        assert!(!prepares_start(&args(&["deskflow", "start", "--help"])));
        assert!(!prepares_start(&args(&["deskflow", "start", "-h"])));
        assert!(!prepares_start(&args(&["deskflow", "start", "--version"])));
        assert!(!prepares_start(&args(&["deskflow", "migrate"])));
    }

    #[test]
    fn requested_address_reads_the_long_flags() {
        let args = |values: &[&str]| values.iter().map(|value| value.to_string()).collect::<Vec<_>>();

        assert_eq!(
            requested_address(&args(&["deskflow", "start", "--host", "0.0.0.0", "--port", "9000"])),
            (Some("0.0.0.0".to_owned()), 9000)
        );
        assert_eq!(
            requested_address(&args(&["deskflow", "start", "--host=192.168.1.5", "--port=8001"])),
            (Some("192.168.1.5".to_owned()), 8001)
        );
    }

    #[test]
    fn app_url_is_browser_facing() {
        assert_eq!(app_url(None, 8000), "http://localhost:8000");
        assert_eq!(app_url(Some("0.0.0.0"), 8000), "http://localhost:8000");
        assert_eq!(app_url(Some("127.0.0.1"), 8000), "http://localhost:8000");
        assert_eq!(app_url(Some("::1"), 8000), "http://localhost:8000");
        assert_eq!(app_url(Some("192.168.1.5"), 9000), "http://192.168.1.5:9000");
        assert_eq!(app_url(Some("fd00::1"), 8000), "http://[fd00::1]:8000");
    }
}
