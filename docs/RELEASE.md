# Running a DeskFlow release

A release is one archive per platform on the [Releases page](https://github.com/Kamleshpaul/deskflow/releases).
It contains everything except a Rust toolchain: the `deskflow` binary, the built frontend
(`public/`), the views, an empty `storage/` tree, `.env.example` and launcher scripts.

Download the archive for your platform, extract it, and run one command. DeskFlow starts the web
app, a queue worker and the Reverb WebSocket server together.

| Platform | Archive | Launcher |
| --- | --- | --- |
| Ubuntu / Linux (x86_64 or arm64) | `deskflow-<version>-<target>.tar.gz` | `./start.sh` |
| macOS (Intel or Apple silicon) | `deskflow-<version>-<target>.tar.gz` | `./start.sh` |
| Windows (x86_64) | `deskflow-<version>-<target>.zip` | `start.bat` or `.\start.ps1` |

Each archive has a `.sha256` next to it. Check it before running:

```bash
# Linux
sha256sum -c deskflow-0.5.1-x86_64-unknown-linux-gnu.tar.gz.sha256
# macOS
shasum -a 256 -c deskflow-0.5.1-aarch64-apple-darwin.tar.gz.sha256
```

## Ubuntu / Linux

```bash
tar xzf deskflow-<version>-<target>.tar.gz
cd deskflow-<version>-<target>
./start.sh --demo
```

Then open <http://localhost:8000>.

The Linux builds are made on the GitHub runner matching each architecture: x86_64 on Ubuntu
22.04 (glibc 2.35) and arm64 on Ubuntu 24.04 (glibc 2.39). Use a distribution at least as new as
that, for example Ubuntu 22.04 / Debian 12 / Fedora 36 on x86_64 or Ubuntu 24.04 on arm64. There
is no OpenSSL dependency: TLS comes from rustls.

## macOS

```bash
tar xzf deskflow-<version>-<target>.tar.gz
cd deskflow-<version>-<target>
./start.sh --demo
```

Then open <http://localhost:8000>.

The binaries are unsigned and not notarized, so Gatekeeper quarantines the downloaded archive and
kills the binary ("deskflow" Not Opened, or `killed` in the terminal). `start.sh` clears that
quarantine flag from its own folder before it starts, so running `./start.sh` is enough. If you run
the `deskflow` binary directly, or you see the dialog anyway, clear the flag yourself:

```bash
xattr -dr com.apple.quarantine deskflow-<version>-<target>
```

## Windows

1. Extract the `.zip` (right-click → **Extract All**).
2. Double-click `start.bat`, or from PowerShell in that folder:

   ```powershell
   .\start.ps1 --demo
   ```

Then open <http://localhost:8000>.

SmartScreen may warn about an unrecognized app because the executable is unsigned. Choose
**More info → Run anyway**.

If PowerShell refuses to run the script (`running scripts is disabled on this system`), either use
`start.bat` or allow it for this one command:

```powershell
powershell -ExecutionPolicy Bypass -File start.ps1 --demo
```

## Ports

| Port | What |
| --- | --- |
| 8000 | The DeskFlow web app |
| 8080 | Reverb, the WebSocket server for realtime updates |

Both must be free. Change the app port with `./start.sh --port 8001` (Reverb stays on 8080 unless
you set `REVERB_PORT` and `REVERB_SERVER_PORT` in `.env`). Reverb binds `0.0.0.0:8080` by default.

## First run

On the first run, `start`:

1. Creates `.env` from `.env.example` if it is missing, with `APP_ENV=production`,
   `APP_DEBUG=false`, `APP_URL=http://localhost:8000` (following `--host`/`--port` when they name
   a real host), a freshly generated `APP_KEY` in the same `base64:...` format as
   `key:generate --show`, random Reverb keys, and SQLite in WAL mode at
   `storage/app/database.sqlite`. An existing `.env` is never overwritten.
2. Creates the `storage/` directories.
3. Runs the database migrations.
4. With `--demo`, seeds the demo companies, users, room plans and bookings, but only when the
   database has no company yet. Running it again does not duplicate or reseed anything.
5. Starts the web server, the queue worker (`queue:work --queue=bookings,default`) and Reverb.
   DeskFlow registers no scheduled tasks, so no scheduler process is started.

`start` passes `APP_BASE_PATH` (the package directory) and that directory as the working directory
to each child process. Set `APP_BASE_PATH` in the process environment only if you run the binary
from somewhere else; putting it in `.env` has no effect, because `.env` itself is read from the
start directory.

The health check is `GET /up`, which answers `200` once the app is up.

`start` options:

| Option | Effect |
| --- | --- |
| `--demo` | Seed the demo data on an empty database and print the logins |
| `--host <address>` | Listen on another address, such as `0.0.0.0` (default `127.0.0.1`) |
| `--port <port>` | Listen on another port (default `8000`) |
| `--no-queue` | Do not start the queue worker |
| `--no-reverb` | Do not start the Reverb WebSocket server |

Press Ctrl+C to stop all three processes; `start` forwards the shutdown to its children and
waits up to 25 seconds for them to finish (the app's own `SERVER_SHUTDOWN_TIMEOUT` defaults to 20
seconds), then force-kills anything still running.

### Demo logins

All demo passwords are `password`:

| Email | Company | Role |
| --- | --- | --- |
| `admin@demo.test` | Acme | Admin |
| `user@demo.test` | Acme | User |
| `admin@globex.test` | Globex | Admin |

The Acme invite code is `ACME-DEMO` (Globex: `GLOBEX-DEMO`). Without `--demo`, open
<http://localhost:8000> and register the first account.

## Exposing DeskFlow on your network

By default only the machine itself can connect. To let other devices on the LAN open it:

```bash
./start.sh --host 0.0.0.0
```

Then browse to `http://<this-machine's-ip>:8000` from the other device. The realtime client
connects back to the host it loaded the page from, so WebSockets work over the LAN too. Keep port
8080 reachable as well. `SERVER_HOST=0.0.0.0` in `.env` does the same as `--host 0.0.0.0`.

DeskFlow has no HTTPS of its own; put it behind a TLS reverse proxy (Caddy, nginx, Traefik) if you
expose it beyond a trusted network. Set `TRUSTED_PROXIES` in `.env` to the proxy's address, such as
`127.0.0.1` when it runs on the same machine, and `APP_URL` to the `https://` address. The proxy must
set `X-Forwarded-For` and `X-Forwarded-Proto`. Otherwise every visitor looks like the proxy and they
all share one rate limit.

On a public address, also set `SIGNUP=false` once your account and company exist, so only invited people
can create an account.

## Realtime: one machine or many

The bundled Reverb server (`reverb:start`) is the development-oriented server described in the
Laravel for Rust docs: one process, all channel state in memory. That is fine for this package,
which runs everything on one machine. For several app servers or heavy WebSocket traffic, use a
managed Pusher-compatible Reverb instead:

1. Set `REVERB_HOST`, `REVERB_PORT`, `REVERB_SCHEME`, `REVERB_APP_KEY` and `REVERB_APP_SECRET` to
   the managed server's values.
2. Run with `--no-reverb` so no local WebSocket server is started.
3. Set `BROADCAST_CONNECTION=reverb` (the default).

The browser still gets only the public key; the secret never leaves the server.

## Server-side rendering

Releases ship the client-side Inertia build only (`npm run build`, not `build:ssr`), with
`INERTIA_SSR=false` and no `bootstrap/ssr` directory. Pages render in the browser.

## Where your data lives

| Path | Contents |
| --- | --- |
| `storage/app/database.sqlite` | SQLite database (users, companies, bookings) |
| `storage/app/public/` | Uploaded room-plan images and company logos |
| `storage/logs/` | Log files |
| `.env` | Keys and settings, including `APP_KEY` and `REVERB_APP_SECRET` |

Back up `.env` and `storage/` together. Losing `APP_KEY` makes encrypted data unreadable.

## Upgrading

Replace the program files and keep your data:

1. Stop DeskFlow (Ctrl+C).
2. Keep `.env` and `storage/`.
3. Extract the new release over the old folder, or copy the new `deskflow` binary, `public/` and
   `resources/views/` next to them.
4. Run `./start.sh` again: migrations run automatically at startup.

Never copy a new `.env.example` over your `.env`.

## Running as a service

### Ubuntu (systemd)

```ini
# /etc/systemd/system/deskflow.service
[Unit]
Description=DeskFlow desk booking
After=network.target

[Service]
Type=simple
User=deskflow
# APP_BASE_PATH belongs in the process environment (or WorkingDirectory), never in .env.
WorkingDirectory=/opt/deskflow
# Environment=APP_BASE_PATH=/opt/deskflow
ExecStart=/opt/deskflow/deskflow start --host 0.0.0.0
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now deskflow
sudo journalctl -u deskflow -f
```

Run the first setup (and `--demo`) once as the service user before enabling it:
`cd /opt/deskflow && sudo -u deskflow ./start.sh --demo`.

### macOS (launchd)

Use a LaunchAgent (`~/Library/LaunchAgents/com.example.deskflow.plist`) with
`ProgramArguments` pointing at `/path/to/deskflow` and `start`, `WorkingDirectory` at the package
folder, and `KeepAlive` true. Then load it with
`launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.example.deskflow.plist`. Logs go where
the plist's `StandardOutPath` and `StandardErrorPath` point.

### Windows (NSSM or Task Scheduler)

- **NSSM:** `nssm install DeskFlow C:\DeskFlow\deskflow.exe start`, set *AppDirectory* to
  `C:\DeskFlow`, then `nssm start DeskFlow`.
- **Task Scheduler:** create a task with *Start a program* =
  `C:\DeskFlow\deskflow.exe`, arguments `start`, and *Start in* = `C:\DeskFlow`. Tick *Run whether
  user is logged on or not* to keep it running after logout.

For a public deployment, put the app behind a reverse proxy and run the queue worker and Reverb
under the same service manager. `start` is the simple all-in-one option.
