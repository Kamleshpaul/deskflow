<div align="center">

<h1>DeskFlow</h1>

<p><strong>Desk booking for modern teams.</strong><br />
Model your offices as locations, buildings, rooms and seats, then let people book a desk in seconds.</p>

<p>
  <a href="https://github.com/Kamleshpaul/deskflow/actions/workflows/ci.yml"><img src="https://github.com/Kamleshpaul/deskflow/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE.md"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT" /></a>
  <a href="https://www.rust-lang.org"><img src="https://img.shields.io/badge/rust-1.99%2B-orange.svg" alt="Rust 1.99+" /></a>
  <a href="https://react.dev"><img src="https://img.shields.io/badge/React-19-61dafb.svg" alt="React 19" /></a>
  <a href="https://sqlite.org"><img src="https://img.shields.io/badge/SQLite-WAL-003b57.svg" alt="SQLite in WAL mode" /></a>
  <a href="CONTRIBUTING.md"><img src="https://img.shields.io/badge/PRs-welcome-brightgreen.svg" alt="PRs welcome" /></a>
</p>

<p>
  <a href="https://deskflow.kamleshpaul.com/">Website</a> ·
  <a href="#features">Features</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

</div>

![DeskFlow dashboard](docs/screenshots/dashboard.png)

## Table of contents

- [About](#about)
- [Features](#features)
- [Screenshots](#screenshots)
- [Tech stack](#tech-stack)
- [Quick start](#quick-start)
  - [Prerequisites](#prerequisites)
  - [Installation](#installation)
  - [Demo accounts](#demo-accounts)
  - [Troubleshooting](#troubleshooting)
- [Download a release](#download-a-release)
- [Configuration](#configuration)
  - [Social login](#social-login)
  - [Email](#email)
- [Usage](#usage)
  - [As an admin](#as-an-admin)
  - [As a user](#as-a-user)
- [Architecture](#architecture)
  - [Project layout](#project-layout)
  - [Request flow](#request-flow)
  - [Realtime and queue](#realtime-and-queue)
  - [Data model](#data-model)
- [Commands](#commands)
- [Testing & quality](#testing--quality)
- [Deployment](#deployment)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License](#license)
- [Acknowledgements](#acknowledgements)

## About

DeskFlow is an open-source desk-booking app for hybrid offices. Companies model their offices as
**Location → Building → Room → Seats**. Admins draw seats on a room-plan image with a visual
builder, members book a seat for a day, and availability updates live over WebSockets.

It is inspired by [workplacify](https://github.com/igeligel/workplacify), an open-source workplace
booking app, and built as a Rust application on
[Laravel for Rust](https://laravel.com/rust/docs) with an Inertia + React frontend.

The project is early (0.x) and actively developed.

## Features

### Booking

- **Full-day or half-day booking.** By default a seat and a person each get one booking per day.
  Admins can turn on **half-day slots** (morning / afternoon): a seat or a person can then hold one
  full day, or a morning plus an afternoon. Conflicts are re-checked inside the booking transaction
  and backed by partial unique indexes on `(seat, date, slot)` and `(company, user, date, slot)`.
- **Recurring bookings.** Repeat a booking weekly on chosen weekdays up to the booking window. Dates
  that clash or break a rule are skipped and listed, and one confirmation email lists every booked day.
  Cancel a single day or the rest of the series.
- **Favorite seats.** Star seats on the room map, then see them with today's availability on the
  dashboard and the Book page and book them in one click.
- **Company booking rules.** Admins set how many days ahead people can book, which weekdays are
  allowed, and whether past dates are allowed.
- **Your location, your dashboard.** Each member picks their office in the top bar. The dashboard
  opens on that location with a "Your next 7 days" strip (your seat, or a one-tap "Book a seat"),
  the room map for the chosen day, your upcoming bookings and your favorite seats.
- **Date-first flow.** Pick a day (arrows skip closed days), see availability per
  location/building/room, then open an interactive room map and tap a free seat. The map opens on
  the room with the most free seats.
- **Move a booking.** Already booked that day? Tap another free seat and choose "Move here". The
  move is atomic: if the new seat was taken in the meantime, you keep your old one. With only a
  morning or an afternoon booked, you can move it or book the other half as well.
- **Map or list.** Every room has a Map/List switch. Phones open on a list of full-width seat rows
  (free first, favorites starred, who holds the taken seats); the choice is remembered.
- **Building timezones.** Every building has its own IANA timezone. "Today" and booking-rule checks
  use the building's local day, and every booking also stores its exact start and end in UTC, so
  "upcoming" is correct in any timezone, even across daylight-saving changes. Changing a building's
  timezone works those times out again. My bookings shows the time in your own timezone when you are
  somewhere else.
- **My bookings.** Upcoming and past reservations, grouped by week and paginated; past days read
  "Done".
- **Cancel anywhere.** Cancel your own booking from the dashboard, room map or my-bookings page;
  admins can cancel anyone's booking from the admin bookings list. A finished booking stays in the
  records, unless the company allows booking past dates.

### Seat builder & room plans

- **Visual seat builder** on top of the room-plan image: place, move, resize and rotate seats,
  Shift-click or marquee to multi-select, duplicate, delete, nudge with the arrow keys, or add a row
  of N seats with a configurable gap, placed where the plan is still free.
- **Snap to a 1% grid**, auto labels (`A-01`, `A-02`, …), duplicate-label warnings, an inspector for
  label, kind (desk/standing/meeting room), amenities and active state, plus 100-step undo/redo.
- **Bulk save** of the whole layout in one transaction. Unsaved changes are guarded both when you
  close the tab and when you navigate elsewhere in the app, and an empty room shows how to start.
  If another admin changed the layout after you opened it, your save is refused instead of undoing theirs.
- **Room-plan upload** per room: PNG, JPG or WebP up to 5 MB, with the image's pixel width and
  height. Images are stored on the `public` disk and served from `/storage/room-plans/…`.
- **Percentage geometry.** Seat coordinates are stored as percentages of the plan, so a layout scales
  to any screen size.
- **Six demo room plans** ship with the seed data: L-shaped, wide strip, U around a courtyard,
  open core, tall tower and a very long 1:4 strip for scroll/zoom testing. They are drawn by
  [`scripts/room-plans/generate.py`](scripts/room-plans/generate.py).
- **Booking map** reuses the same canvas in read-only mode with free/taken/mine/inactive colours,
  hover tooltips showing who booked a seat, and zoom/pan/pinch. Scrolling moves the page; hold Ctrl or ⌘
  while scrolling to zoom.
- **Safe deletes.** Removing a seat that has upcoming bookings deactivates it instead of deleting it,
  and one with only past bookings is archived so history and reports stay intact. Locations,
  buildings and rooms with upcoming bookings cannot be removed, and ones with only past bookings
  are archived.

### Admin

- **Admins run the office, they don't book.** The admin dashboard is an office overview (stat tiles
  against the same day last week, occupancy around today, occupancy by room and live activity) with
  no booking map or personal booking links.
- **Guided setup.** Creating a location takes you straight to adding its first building, then its
  first room, then the seat builder.
- **Office hierarchy CRUD** for locations, buildings and rooms. Timezone fields suggest every IANA
  zone, and new buildings default to a sibling building's timezone (or the company default).
  Removing a seat, room, building or location with past bookings archives it, so booking history
  and reports stay intact; offices with upcoming bookings can't be removed.
- **Member management:** search by name or email, copy or regenerate the invite code (with a
  confirmation, since the old code stops working), promote/demote admins and remove members.
  Removing someone cancels their upcoming bookings, so their seats are free again. The last admin gets a clear message instead of an error page, and stepping down asks first.
- **Email invitations:** invite anyone by email as a member or an admin. The link works for 7 days and only
  for that address; new people set a name and password, existing accounts log in and accept. Pending
  invitations show whether the email went out, and can be copied, sent again or revoked.
- **Company mail server:** add your own SMTP server in **Admin → Email**, with a test button. It sends
  that company's invitations and booking confirmations and nobody else's. The password is stored
  encrypted and never shown again.
- **Company settings:** company name, logo, default timezone, allowed email domains and booking rules.
  Saving with no bookable weekday is blocked. The logo (PNG, JPG or WebP up to 2 MB) replaces
  DeskFlow's mark in the sidebar.
- **Company themes:** pick one of 42 presets from [tweakcn](https://tweakcn.com), change any colour for
  light and dark mode, or paste a theme's CSS. The page previews changes before you save and warns
  about text that is hard to read. A theme only recolours its own company.
- **All bookings:** filter by date range ("Today" and "Next 7 days" shortcuts), location, room,
  person or slot; paginated; cancel any upcoming booking or a whole recurring series. The cancel
  dialog names whose booking it is.
- **Utilization reports:** occupancy over time, weekday pattern, per-room breakdown, most- and
  least-used seats and top bookers for up to 366 days and any office, with CSV export. Half-day bookings
  count as half a seat-day. Removed rooms and seats stay in the periods they were used in.

### Realtime & queue

- **Laravel Reverb** WebSocket server and **Laravel Echo** in the browser.
- **Private company channel** (`company.{id}`), authorized so only members of that company can listen.
- **Events:** `BookingCreated`, `BookingCancelled`, `SeatLayoutUpdated` and `DashboardStatsUpdated`.
- **Database queue:** booking confirmation mail (one per booking or weekly repeat) and email invitations, debounced daily-stats
  recalculation (2 s debounce, 30 s max wait) and simulated bookings.
- **Live UI:** dashboard occupancy, activity feed, room maps and the admin bookings table update as
  other people book or cancel. A connection badge/dot shows the WebSocket state.
- **Load simulator:** `simulate:bookings` pushes hundreds of bookings through the queue.

### Multi-tenant & security

- **One company per user**, enforced by a unique index on `memberships.user_id`; all app URLs are
  company-less.
- **Two roles:** admin and user, enforced by middleware (`EnsureCompanyMember`,
  `EnsureCompanyAdmin`) and policies.
- **Invite codes** and email invitations to join a company; creating a company makes you its first admin.
- **Google and Microsoft sign-in**, with state and PKCE checks. Accounts are linked by email only when
  the provider is an authority on that address. See [Social login](#social-login).
- **Profile page** to change your name and password. Changing the password signs out your other devices.
- **Allowed email domains.** A company can limit joining and signing in to its own email domains, for
  password and social logins alike. Members outside them lose access on their next request.
- **Tenant-scoped queries.** Every resource is checked against the signed-in user's company, and
  cross-tenant IDs return 404 instead of leaking existence.
- **Session authentication**, CSRF protection, server-side validation with typed input structs, and
  rate limits on login (5/min per email + IP), registration (10/min) and joining a company (10/min).
  An IPv6 `/64` network counts as one address.

### UX

- **Dark mode:** light, dark or follow the system, persisted in `localStorage`.
- **Charts:** Recharts through shadcn's chart component: trend lines with a crosshair tooltip,
  sparklines, thin rounded columns and meter lists, each with an accessible data table.
- **Fast pages:** independent queries on the dashboard, room map, book page, my bookings and reports
  run in parallel.
- **Responsive:** collapsible sidebar with an icon rail on desktop and a sheet on mobile; room maps
  support pinch zoom on touch screens.
- **Accessibility:** skip-to-content link, ARIA labels and roles on controls, keyboard shortcuts in
  the seat builder, focus-visible rings, semantic tables and navigation landmarks.

## Screenshots

<table>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/dashboard.png"><img src="docs/screenshots/dashboard.png" alt="Dashboard with occupancy, upcoming bookings and live activity" /></a>
      <br />
      <sub><b>Dashboard</b> — your next 7 days, the room map for your location and today's occupancy.</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/dashboard-dark.png"><img src="docs/screenshots/dashboard-dark.png" alt="Admin dashboard in dark mode with occupancy charts" /></a>
      <br />
      <sub><b>Admin dashboard, dark mode</b> — office overview; light, dark or system per browser.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/book.png"><img src="docs/screenshots/book.png" alt="Book a seat page with a date picker and room availability" /></a>
      <br />
      <sub><b>Book a seat</b> — favorite seats first, then every room with free seats for the day.</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/room-map.png"><img src="docs/screenshots/room-map.png" alt="Interactive room map with seats coloured free, taken, mine or inactive" /></a>
      <br />
      <sub><b>Room map</b> — tap a free seat to book it, or to move the booking you already have.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/room-map-tall-mobile.png"><img src="docs/screenshots/room-map-tall-mobile.png" alt="A very long room plan on a mobile screen" /></a>
      <br />
      <sub><b>Long rooms on mobile</b> — the 1:4 tower plan with pinch zoom, or switch to the list.</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/my-bookings.png"><img src="docs/screenshots/my-bookings.png" alt="My bookings page grouped by week" /></a>
      <br />
      <sub><b>My bookings</b> — upcoming and past reservations, grouped by week.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/seat-builder.png"><img src="docs/screenshots/seat-builder.png" alt="Seat builder with seats placed over a room plan" /></a>
      <br />
      <sub><b>Seat builder</b> — place, move, resize, rotate and label seats on the plan.</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/admin-locations.png"><img src="docs/screenshots/admin-locations.png" alt="Admin locations page showing the office hierarchy" /></a>
      <br />
      <sub><b>Locations</b> — locations, buildings and rooms in one hierarchy.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/admin-members.png"><img src="docs/screenshots/admin-members.png" alt="Admin members page with invite code, email invitations and roles" /></a>
      <br />
      <sub><b>Members</b> — invite code, search, roles and last-admin protection.</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/admin-bookings.png"><img src="docs/screenshots/admin-bookings.png" alt="Admin bookings table with filters and an open date picker" /></a>
      <br />
      <sub><b>All bookings</b> — filters, quick date ranges, and cancel any upcoming booking.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/admin-settings.png"><img src="docs/screenshots/admin-settings.png" alt="Admin settings for company details and booking rules" /></a>
      <br />
      <sub><b>Settings</b> — company details, logo, allowed email domains and booking rules.</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/admin-reports.png"><img src="docs/screenshots/admin-reports.png" alt="Utilization reports with filters and summary tiles" /></a>
      <br />
      <sub><b>Reports</b> — occupancy, peak days, top seats and people, with CSV export.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/login.png"><img src="docs/screenshots/login.png" alt="Login page with Google, Microsoft and email sign-in" /></a>
      <br />
      <sub><b>Log in</b> — Google, Microsoft or email and password.</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/admin-theme.png"><img src="docs/screenshots/admin-theme.png" alt="Theme page previewing the Violet Bloom preset" /></a>
      <br />
      <sub><b>Theme</b> — start from a preset and adjust every colour, for your company only.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/admin-email.png"><img src="docs/screenshots/admin-email.png" alt="Email page with the company's SMTP server settings" /></a>
      <br />
      <sub><b>Email</b> — your company's own mail server for invitations and confirmations.</sub>
    </td>
    <td width="50%"></td>
  </tr>
</table>

## Tech stack

| Layer          | Choice                                                                      |
| -------------- | --------------------------------------------------------------------------- |
| Language       | Rust (edition 2024, rustc 1.99+)                                             |
| Backend        | [Laravel for Rust](https://laravel.com/rust/docs) 0.7 (Axum + Tokio)         |
| Database       | SQLite in WAL mode (`storage/app/database.sqlite`)                           |
| Frontend       | Inertia v3 · React 19 · TypeScript 5.9                                       |
| Styling        | Tailwind CSS v4 · shadcn/ui (Radix) · lucide-react                           |
| Charts         | Recharts 3 via the shadcn chart component                                    |
| Build tool     | Vite Plus (`vp`) 1.8                                                         |
| Realtime       | [Laravel Reverb](https://laravel.com/rust/docs/websockets) · Laravel Echo    |
| Queue          | Laravel queues, database driver (`jobs` table)                               |
| Auth           | Session authentication: email + password, Google and Microsoft               |
| Mail           | Log mailer in development                                                    |
| Tests          | `cargo test` (feature tests) · TypeScript typecheck · Vite Plus lint/format  |

## Quick start

### Prerequisites

- **Rust 1.99 or newer** (the crate uses edition 2024). Install with [rustup](https://rustup.rs).
- **Node.js** `^22.18.0`, `^24.11.0` or `>=26.0.0` and npm (see `engines` in `package.json`).
- **The Laravel for Rust CLI** (optional but convenient):
  ```bash
  curl -fsSL https://laravel.com/install.sh | sh
  ```
  Without it, run commands as `cargo run -- <command>` (for example `cargo run -- migrate:fresh --seed`).
- **Python 3 with `cairosvg` and Pillow** only if you want to regenerate the demo room plans.

### Installation

```bash
git clone https://github.com/Kamleshpaul/deskflow.git
cd deskflow

cp .env.example .env
# Set APP_KEY (for example: laravel key:generate) and a local REVERB_APP_SECRET.

npm install
laravel migrate:fresh --seed   # creates storage/app/database.sqlite with demo data
npm run dev                   # starts all four processes below
```

`npm run dev` runs four processes with `concurrently`:

| Name     | Command                                             | What it does                                                   |
| -------- | --------------------------------------------------- | -------------------------------------------------------------- |
| `server` | `cargo run` (watched by nodemon)                     | The Axum app on <http://127.0.0.1:8000>                         |
| `queue`  | `cargo run -- queue:work --queue=bookings,default`   | Processes queued jobs from the `jobs` table                     |
| `vite`   | `vp dev`                                            | Frontend dev server with hot reload                             |
| `reverb` | `cargo run -- reverb:start`                          | The WebSocket server on port 8080                               |

The server and queue processes restart when `src/`, `database/migrations`, `database/schema`,
`Cargo.toml`, `Cargo.lock` or `.env` change, and Vite hot-reloads the frontend. Reverb is not watched:
restart it yourself after changing its configuration. Open <http://127.0.0.1:8000>.

To run the pieces yourself instead:

```bash
cargo run                                   # app
cargo run -- queue:work --queue=bookings,default
cargo run -- reverb:start
vp dev
```

### Demo accounts

Seeding creates two companies. All demo passwords are `password`.

| Email               | Company | Role  |
| ------------------- | ------- | ----- |
| `admin@demo.test`   | Acme    | Admin |
| `user@demo.test`    | Acme    | User  |
| `admin@globex.test` | Globex  | Admin |

New users can join Acme with the invite code `ACME-DEMO` (Globex: `GLOBEX-DEMO`).

The seed is deterministic and takes about a second:

- **Acme:** Berlin and London, 4 rooms, 120 active seats plus 3 inactive, 42 members (3 admins) and
  about 590 bookings from two weeks ago to two weeks ahead (weekdays busier). Invite code `ACME-DEMO`.
- **Globex:** 2 rooms, 90 seats (87 active plus 3 inactive), 3 members and 31–33 bookings (depending
  on the day of the week). A second tenant for checking isolation. Invite code `GLOBEX-DEMO`.

It inserts rows directly, so it doesn't fill the queue with broadcasts.

The six demo rooms ship with architectural plan images and seat markers placed on exactly the desks
and meeting rooms drawn in them:

| Room                                 | Shape                             | Plan size (px) | Seats          |
| ------------------------------------ | --------------------------------- | -------------- | -------------- |
| Berlin · HQ · Main room              | L-shaped office                   | 2600 × 2000    | 18 (17 active) |
| Berlin · HQ · Project room           | Wide strip                        | 2600 × 1000    | 17 (17 active) |
| London · Canary Wharf · Main room    | U around a courtyard              | 2800 × 1866    | 44 (43 active) |
| London · Canary Wharf · Project room | Open plan with a central core     | 2700 × 2454    | 44 (43 active) |
| New York · Globex HQ · Main room     | Tall narrow tower                 | 2000 × 3334    | 20 (18 active) |
| New York · Globex HQ · Tower room    | Very long 1:4 strip (scroll test) | 2000 × 8000    | 70 (69 active) |

### Troubleshooting

**Port already in use.** DeskFlow uses 8000 (app), 8080 (Reverb) and Vite's dev port (5173 by
default). Find the process with `lsof -nP -iTCP:8000 -sTCP:LISTEN` (or `:8080`, `:5173`) and stop it,
or start the app on another port with `cargo run -- serve --port 8001` (and update `APP_URL`).

**Realtime never connects.** The dashboard badge and the room-map dot show the Echo connection state
(green when connected, red when disconnected, pulsing while connecting). Check that the Reverb
process is running (`npm run dev` includes it, or `cargo run -- reverb:start`), that `REVERB_*` is
set, and that port 8080 is free. Restart the app after changing `.env`, and check the browser
console for WebSocket errors.

**Reset the database.** Stop the dev processes, then run `laravel migrate:fresh --seed`. This drops
every table and reseeds the demo data.

**WAL files.** `storage/app/database.sqlite-wal` and `database.sqlite-shm` are normal while SQLite
runs in WAL mode; do not delete them while the app or queue worker is running. If the database looks
stale or locked, stop every process first, then remove `database.sqlite`, `database.sqlite-wal` and
`database.sqlite-shm` and run `laravel migrate:fresh --seed`. Only one writer is allowed at a time;
`busy_timeout=5000` makes a second writer wait up to five seconds instead of failing immediately.

**Room plans are missing.** Re-run `laravel migrate:fresh --seed`; the seeder copies the bundled
plan images onto the `public` disk (`storage/app/public/room-plans`).

## Download a release

Prebuilt packages for Linux (x86_64 and arm64), macOS (Intel and Apple silicon) and Windows are on
the [Releases page](https://github.com/Kamleshpaul/deskflow/releases). Each archive is
self-contained: extract it, run the launcher, and open <http://localhost:8000>.

```bash
tar xzf deskflow-<version>-<target>.tar.gz
cd deskflow-<version>-<target>
./start.sh --demo
```

On Windows, extract the `.zip` and double-click `start.bat` (or run `.\start.ps1 --demo`).

`start` creates `.env` on the first run, migrates the database, and runs the web app, queue worker
and Reverb together; `--demo` seeds the demo company and logins. See
[docs/RELEASE.md](docs/RELEASE.md) for per-OS notes (Gatekeeper, SmartScreen), ports, LAN access,
upgrades and running it as a service.

## Configuration

DeskFlow reads `.env` (see [`.env.example`](.env.example)). The variables that matter for local
development:

| Variable                | Default / example                                       | Purpose                                                        |
| ----------------------- | ------------------------------------------------------- | -------------------------------------------------------------- |
| `APP_NAME`              | `DeskFlow`                                              | Shown in Inertia props and the browser title                    |
| `APP_ENV`               | `local`                                                 | Environment name                                                |
| `APP_KEY`               | *(empty)*                                               | Application key; generate with `laravel key:generate`           |
| `APP_DEBUG`             | `true`                                                  | Debug pages in development; set `false` in production           |
| `APP_URL`               | `http://localhost:8000`                                  | Base URL used for links                                        |
| `DB_CONNECTION`         | `sqlite`                                                | Database driver                                                |
| `DATABASE_URL`          | `sqlite://storage/app/database.sqlite?mode=rwc&journal_mode=wal&synchronous=normal&busy_timeout=5000` | SQLite file and WAL/locking pragmas |
| `SESSION_DRIVER`        | `database`                                              | Sessions are stored in the `sessions` table                     |
| `SESSION_LIFETIME`      | `120`                                                   | Session lifetime in minutes                                    |
| `CACHE_STORE`           | `database`                                              | Cache driver                                                   |
| `QUEUE_CONNECTION`      | `database`                                              | Queue driver                                                   |
| `DB_QUEUE_TABLE`        | `jobs`                                                  | Queue table                                                    |
| `DB_QUEUE`              | `default`                                               | Default queue name (the app also uses `bookings`)               |
| `BROADCAST_CONNECTION`  | `reverb`                                                | Broadcasting driver                                            |
| `REVERB_APP_ID`         | `deskflow`                                              | Reverb application ID                                          |
| `REVERB_APP_KEY`        | `deskflow-key`                                          | Public Reverb key                                              |
| `REVERB_APP_SECRET`     | *(set locally)*                                         | Server-only Reverb secret; never expose it to the browser      |
| `REVERB_HOST`           | `localhost`                                             | Reverb host; `localhost` makes the browser use the page's host |
| `REVERB_PORT`           | `8080`                                                  | Reverb port                                                    |
| `REVERB_SCHEME`         | `http`                                                  | `http` locally, `https` behind TLS                              |
| `FILESYSTEM_DISK`       | `local`                                                 | Default disk; room plans use the `public` disk                |
| `MAIL_MAILER`           | `log`                                                   | Mailer for companies without their own SMTP server; `log` sends nothing |
| `PASSWORD_LOGIN`        | `true`                                                  | `false` allows only Google and Microsoft sign-in               |
| `SIGNUP`                | `true`                                                  | `false` allows new accounts by email invitation only           |
| `TRUSTED_PROXIES`       | *(empty)*                                               | Addresses or networks of your reverse proxy, separated by commas |
| `INERTIA_SSR`           | `false`                                                 | Server-side rendering toggle                                   |

The server shares `REVERB_APP_KEY`, `REVERB_HOST`, `REVERB_PORT` and `REVERB_SCHEME` with the
browser at runtime through the Inertia `reverb` prop; `REVERB_APP_SECRET` stays on the server.
There are no build-time `VITE_REVERB_*` variables to keep in sync.

`.env.example` also has placeholders for optional integrations (Redis, Resend, Telnyx, Slack,
AWS/SQS). They are not required to run the app.

### Social login

Create an OAuth client with each provider you want, register its callback URL, and set its values in
`.env`. A button appears on the login and register pages once a provider's values are all set.

| Provider  | Variables                                                  | Callback URL                              |
| --------- | ---------------------------------------------------------- | ----------------------------------------- |
| Google    | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                 | `{APP_URL}/login/service/google/callback` |
| Microsoft | `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`, `AZURE_TENANT`   | `{APP_URL}/login/service/azure/callback`  |

- `APP_URL` must be the address people open DeskFlow on, since the provider sends them back there.
- `AZURE_TENANT` must be your own Microsoft Entra tenant; `common`, `organizations` and `consumers`
  are not accepted, because other organizations' email addresses can't be trusted.
- New Google accounts must be Gmail or Google Workspace accounts.

Set `PASSWORD_LOGIN=false` and restart to allow only Google and Microsoft sign-in. It applies to every
company on the server: the email and password forms disappear from the login, register, invitation and
profile pages, and the server refuses passwords. Try the Google or Microsoft button first, because
nobody can sign in without one. Existing accounts are matched by email address, and anyone already
signed in stays signed in.

Password sign-ups don't verify the email address, so someone with your invite code could register an
address on an allowed domain that isn't theirs. Keep the invite code private.

### Turning off sign-up

Set `SIGNUP=false` and restart to stop strangers from creating accounts. Create your own account and
company first, because it applies to everyone:

- The register page closes, and Google or Microsoft only lets in people who already have an account.
- People an admin invites by email can still create their account, with a password or with a provider.
- Nobody can create another company. Existing accounts can still join one with its invite code.

### Email

Each company can add its own SMTP server in **Admin → Email**; its invitations and booking
confirmations then go through it. Companies without one use the server's `MAIL_MAILER`. The default,
`log`, only writes email to the log, so admins copy invitation links and share them instead.

- Set `APP_URL` to the address people open DeskFlow on, since invitation links use it. While it is still
  `localhost`, links use the address the admin has open.
- Ports are limited to 25, 465, 587, 1025, 2465 and 2525, and a username needs TLS or STARTTLS.
- SMTP passwords are encrypted with `APP_KEY`. If you change the key, keep the old one in
  `APP_PREVIOUS_KEYS` or enter the passwords again.

## Usage

### As an admin

1. **Register** at `/register`, then create a company on the onboarding page (you become its first
   admin) or join one with an invite code.
2. Open **Admin → Locations** and add a location (name, address). DeskFlow then walks you
   through its first building (with its timezone) and first room, where you can **upload a room plan** (PNG/JPG/WebP
   up to 5 MB plus its pixel dimensions), and lands you in the **seat builder** to place, move,
   resize, rotate and label seats. Save the layout.
3. Use **Admin → Members** to invite people by email, find people, copy or regenerate the invite code, promote/demote admins
   or remove members (which cancels their upcoming bookings). The last admin cannot be demoted or removed.
4. Use **Admin → Settings** to upload a company logo and set the default timezone, the allowed email
   domains and booking rules (days ahead, allowed weekdays, past dates, half-day slots).
5. Use **Admin → Email** to add your company's SMTP server and send yourself a test email.
6. Use **Admin → Theme** to pick a ready-made theme, build your own colours for light and dark mode, or
   paste a theme from [tweakcn](https://tweakcn.com). It applies to your company only.
7. Use **Admin → Bookings** to filter every booking in the company and cancel any of them.
8. Use **Admin → Reports** to see utilization for a date range and office, and export it as CSV.

### As a user

1. Open your invitation email, or **register** and join a company with an invite code.
2. Pick your office in the top bar. Book straight from the **dashboard**: choose a day in "Your next
   7 days" and tap a free seat on the map (or use **Book a seat** for every room). Pick full day,
   morning or afternoon if your company uses half-day slots, optionally repeat it weekly, and
   confirm. Star seats you like to find them again on the dashboard and Book page.
3. Changed your mind? Tap another free seat that day to move your booking. See your reservations on
   the **dashboard** or **My bookings** (upcoming/past tabs) and cancel from any of them, or from the
   room map.
4. Watch the dashboard activity feed and the room map update live as other people book and cancel.

## Architecture

### Project layout

```
src/
  app.rs                    Application wiring: migrations, auth, routes, Inertia middleware
  mail.rs                   Sends company email through its own SMTP server
  main.rs                   Binary entry point (mimalloc allocator)
  routes/
    web.rs                  Every web route, grouped by guest / auth / member / admin
    api.rs                  Small JSON API (currently /api/version)
    channels.rs             Broadcast channel authorization (private company.{id})
  http/
    handlers/               Resource handlers: auth, onboarding, dashboard, bookings, rooms, admin/*
    middleware/             Inertia shared props, company member/admin guards, CurrentCompany
  models/                   Company, Membership, Location, Building, Room, Seat, Booking
                            (models, factories and policies together)
  events/                   Broadcast events (booking created/cancelled, seat layout, stats)
  jobs/                     Queued jobs (stats recalculation, confirmation mail, simulator)
  listeners/                Event listeners that queue jobs
  console/                  start and simulate:bookings commands
  social.rs                 Microsoft sign-in for your own Entra tenant, and the sign-in callback URLs
  config/                   Database, CORS, realtime and service configuration sections
database/
  migrations/               Forward-only Rust migrations (tables, indexes, partial unique indexes)
  seeders/                  Demo data, two tenants, six architectural room plans + seat layouts
resources/js/
  app.tsx                   Inertia entry point
  pages/                    Inertia pages: Auth, Onboarding, Dashboard, Book, Rooms, MyBookings,
                            Profile, Error, Welcome, Admin/*
  layouts/                  AppLayout (sidebar + company header), AuthLayout
  components/room/          RoomBooker, RoomCanvas, SeatShape, SeatBuilder, Inspector,
                            BuilderToolbar, geometry, useBuilderState
  components/ui/            shadcn/ui primitives
  hooks/                    Echo channel subscription, appearance (dark mode), mobile detection
  lib/                      Echo setup, seat colours, booking helpers, company themes
  themes/                   Bundled tweakcn presets and their license
  types/                    Shared TypeScript types (models, realtime, room, pagination, auth)
resources/css/app.css       Tailwind v4 theme, light/dark tokens, seat colours
scripts/themes/             Refreshes the bundled tweakcn presets
scripts/room-plans/         Python generator for the demo room plans (PNG + JSON)
tests/                      cargo feature tests
public/                     Static assets and the built Vite bundle
storage/                    SQLite database, logs, public room-plan images and company logos
```

### Request flow

1. The browser sends an Inertia request to the Axum router in `src/routes/web.rs`.
2. `Authenticate` loads the session user; `ensure_company_member` resolves their single company and
   membership in `CurrentCompany` (redirecting to `/onboarding` when there is none), and
   `ensure_company_admin` guards the `/admin` group.
3. The handler validates typed input (`Valid<T>`, `Query<T>`), scopes the record to the company, and
   reads or writes through the models and their policies.
4. Writes happen in a database transaction. Events are dispatched inside it, so listeners and
   broadcasts only run after the commit.
5. The handler returns either an Inertia page (React component + props) or a redirect with a flash
   message; Inertia swaps the page without a full reload.

### Realtime and queue

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant A as Axum app
    participant DB as SQLite (WAL)
    participant Q as Queue worker
    participant R as Reverb
    participant B as Browser (Echo)

    U->>A: POST /bookings { seat_id, date }
    A->>DB: BEGIN · rules + conflict checks · INSERT booking
    A->>DB: COMMIT (BookingCreated dispatched)
    A->>DB: listeners queue jobs (stats recalculation, confirmation mail)
    A-->>U: Redirect back + flash message
    Q->>DB: claim queued jobs
    Q->>DB: recount booked seats for the day
    Q->>R: broadcast DashboardStatsUpdated on company.{id}
    R-->>B: WebSocket event
    B->>B: update dashboard, activity feed and room map
```

The `company.{id}` channel is private and authorized in `src/routes/channels.rs`: only members of
that company may subscribe. Bursts of bookings are coalesced into one stats recalculation per company
and day (2 s debounce, 30 s max wait).

### Data model

```mermaid
erDiagram
    users ||--o{ memberships : joins
    companies ||--o{ memberships : has
    companies ||--o{ locations : owns
    companies ||--o| company_settings : configures
    companies ||--o{ bookings : records
    users ||--o{ bookings : makes
    locations ||--o{ buildings : contains
    buildings ||--o{ rooms : contains
    rooms ||--o{ seats : holds
    seats ||--o{ bookings : reserved_in
    users ||--o{ booking_series : repeats
    booking_series ||--o{ bookings : generates
    users ||--o{ favorite_seats : stars
    seats ||--o{ favorite_seats : starred_in

    companies {
        int id PK
        string name
        string slug UK
        string invite_code UK
        string timezone
        json allowed_email_domains
        string logo_path "nullable"
        json theme "nullable"
    }
    users {
        int id PK
        string name
        string email UK
        string password "nullable"
        string provider "nullable"
        string provider_id "nullable"
    }
    memberships {
        int id PK
        int company_id FK
        int user_id FK "unique"
        int location_id FK "nullable"
        string role "admin | user"
    }
    locations {
        int id PK
        int company_id FK
        string name
        string address
        datetime archived_at "nullable"
    }
    buildings {
        int id PK
        int location_id FK
        string name
        string address
        string timezone
        datetime archived_at "nullable"
    }
    rooms {
        int id PK
        int building_id FK
        string name
        int level
        string plan_path
        float plan_width
        float plan_height
        datetime archived_at "nullable"
    }
    seats {
        int id PK
        int room_id FK
        string label
        string kind "desk | standing | room"
        float x
        float y
        float w
        float h
        float rotation
        json amenities
        bool is_active
        datetime archived_at "nullable"
    }
    bookings {
        int id PK
        int seat_id FK
        int user_id FK
        int company_id FK
        date date
        string slot "full_day | morning | afternoon"
        datetime starts_at "UTC"
        datetime ends_at "UTC"
        string status "booked | cancelled"
        int series_id FK "nullable"
    }
    booking_series {
        int id PK
        int company_id FK
        int user_id FK
        int seat_id FK
        string slot
        int weekdays "bitmask, Monday = bit 0"
        date starts_on
        date ends_on
        datetime cancelled_at "nullable"
    }
    favorite_seats {
        int id PK
        int user_id FK
        int seat_id FK
    }
    company_settings {
        int id PK
        int company_id FK "unique"
        int max_days_ahead
        int allowed_weekdays
        bool allow_past
        bool half_day_slots
    }
```

Booking integrity is enforced at two levels: a transaction that re-checks conflicts before
inserting (a full day blocks both halves), and two partial unique indexes on `bookings`
(`(seat_id, date, slot)` and `(company_id, user_id, date, slot)`, both `WHERE status = 'booked'`). Foreign keys
cascade on delete, except `bookings.series_id` and `memberships.location_id`, which use
`ON DELETE SET NULL`. Removing a seat, room, building or location with booking history sets
`archived_at` instead of deleting the row, so past bookings and reports are preserved.

The first level matters more on other databases: see [If you move off SQLite](#if-you-move-off-sqlite).

## Commands

Everything is run from the repository root.

| Task                       | Command                                                        |
| -------------------------- | -------------------------------------------------------------- |
| Run the full dev stack     | `npm run dev`                                                  |
| Start a release-like run   | `laravel start --demo`                                         |
| App only                   | `cargo run` (or `laravel serve`)                                |
| App command shorthand      | `laravel <command>` (or `cargo run -- <command>`)               |
| Queue worker               | `laravel queue:work --queue=bookings,default`                    |
| Reverb WebSocket server    | `laravel reverb:start`                                          |
| Vite dev server            | `vp dev`                                                       |
| Migrate                    | `laravel migrate`                                              |
| Reset + seed the database  | `laravel migrate:fresh --seed`                                  |
| Seed only                  | `laravel db:seed`                                              |
| New migration              | `laravel make:migration create_x_table`                         |
| List routes                | `laravel route:list -v`                                         |
| Generate APP_KEY           | `laravel key:generate`                                         |
| Dump the schema            | `laravel schema:dump`                                          |
| Simulate bookings          | `laravel simulate:bookings --company=acme --count=500 --days=14` |
| Rust tests                 | `cargo test`                                                   |
| Rust lint                  | `cargo clippy --all-targets -- -D warnings`                     |
| Rust format                | `cargo fmt` (`cargo fmt --check` in CI)                         |
| Frontend typecheck         | `npm run types:check`                                           |
| Frontend lint/format      | `npm run check` (`npm run check:fix` to apply)                  |
| Build frontend assets      | `npm run build` (or `npm run build:ssr`)                        |
| Production binary          | `cargo build --release`                                        |
| Regenerate demo room plans | `python3 scripts/room-plans/generate.py` (needs cairosvg + Pillow) |

## Testing & quality

The suite has 206 feature tests in 24 files under `tests/` plus 17 unit tests in `src/` (223 total),
covering authentication, social login, allowed email domains, profiles, company logos and themes, tenancy isolation and member roles, the location picker, the office
hierarchy and guided setup, the seat builder save path, booking rules and conflicts, the booking flow
(including moving a booking), the book page, half-day slots, recurring bookings, favorite seats,
room plans, realtime events/jobs, reports, timezones, the welcome redirect, the `/api/version`
endpoint and the models.

```bash
cargo test                             # Rust feature tests
cargo fmt --check                      # formatting
cargo clippy --all-targets -- -D warnings
npm run types:check                    # TypeScript
npm run check                          # Vite Plus format + lint (type-aware)
npm run build                          # production asset build
```

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs the same checks on every push and pull
request: Rust formatting, clippy with warnings denied, `cargo test`, then `npm ci`,
`npm run types:check`, `npm run check` and `npm run build`.

## Deployment

The app is a single Rust binary plus the built frontend assets.

1. **Build.**
   ```bash
   npm ci && npm run build
   cargo build --release
   ```
2. **Configure.** Set `APP_ENV=production`, `APP_DEBUG=false`, a strong `APP_KEY`, your public
   `APP_URL`, matching Reverb credentials, and a `DATABASE_URL` that points at a persistent SQLite file
   with the WAL parameters (`journal_mode=wal&synchronous=normal&busy_timeout=5000`).
3. **Run three services** (systemd, Supervisord, containers, …):
   - `./target/release/deskflow serve` behind a reverse proxy that terminates TLS. Set
     `TRUSTED_PROXIES` to the proxy's address (`127.0.0.1` on the same machine), and have the proxy set
     `X-Forwarded-For` and `X-Forwarded-Proto`. Without it, all visitors share one rate limit;
   - `./target/release/deskflow queue:work --queue=bookings,default` for the queue;
   - `./target/release/deskflow reverb:start` for WebSockets (or point Echo at a hosted
     Pusher-compatible service).
4. **Health check.** `GET /up` is registered as a health endpoint.
5. **Persist and back up** the SQLite database (including its WAL/SHM files while running) and
   `storage/app/public` with the uploaded room plans.

SQLite in WAL mode handles a small team well: readers keep working while the queue writes, and only
one writer runs at a time. Keep the database on local disk (not a network filesystem). For heavier
write traffic, switch to Postgres or MySQL (enable the matching `laravel-rust` Cargo feature) with
the Redis queue driver (the `redis` feature is already enabled).

### If you move off SQLite

The unique indexes on `bookings` can't catch a half-day booking clashing with a full day on the same
seat, or for the same person. That case relies on the conflict check inside the booking transaction
alone. It is safe on SQLite, which allows only one write at a time. On PostgreSQL or MySQL two
transactions can both pass the check, so first add a lock on the seat and the person (for example,
lock both rows before checking for conflicts). MySQL also has no partial indexes, so the two
`WHERE status = 'booked'` indexes would need another design there.

### Cutting a release

1. Bump `version` in `Cargo.toml` and add a `## [x.y.z]` section to `CHANGELOG.md`.
2. Tag and push it: `git tag v0.5.1 && git push origin v0.5.1`.
3. `.github/workflows/release.yml` builds the frontend once, builds the binary for each target,
   assembles and smoke-tests the archives, and publishes them with their `.sha256` checksums to
   GitHub Releases. The release notes are that version's `CHANGELOG.md` section, followed by
   GitHub's generated list of changes. A manual `workflow_dispatch` run builds the same artifacts without publishing.

## Roadmap

- [x] Scaffold, SQLite, shadcn/ui, email + password auth
- [x] Data model, booking rules, policies
- [x] Seat builder components
- [x] Tenancy: companies, onboarding, roles, members, settings
- [x] Realtime (Reverb), queued jobs, load simulator, dummy data seed, SQLite WAL
- [x] Admin CRUD for locations, buildings and rooms, plus room-plan upload and builder save
- [x] Booking flow, live dashboard, live room map, my bookings, admin bookings view
- [x] Google and Microsoft sign-in, allowed email domains, profile page
- [x] Company logo and themes
- [x] Email invitations and a mail server per company
- [x] Time slots, recurring bookings, favorite seats, utilization reports
- [x] Location picker, personal dashboard, moving bookings, seat list view, Recharts charts
- [x] Admin polish: guided setup, member search, safer settings and member changes

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for the development setup, branch
and commit conventions, code style, the migration workflow and the pull-request checklist.

Please also read the [Code of Conduct](CODE_OF_CONDUCT.md). Security issues should be reported
privately as described in [SECURITY.md](SECURITY.md), not in a public issue.

## License

DeskFlow is released under the [MIT License](LICENSE.md).

## Acknowledgements

- Inspired by [workplacify](https://github.com/igeligel/workplacify) by igeligel.
- Built on [Laravel for Rust](https://laravel.com/rust/docs) and its conventions.
- Frontend powered by [Inertia](https://inertiajs.com), [React](https://react.dev),
  [Tailwind CSS](https://tailwindcss.com), [Vite Plus](https://www.npmjs.com/package/vite-plus) and
  [shadcn/ui](https://ui.shadcn.com), with icons from [lucide](https://lucide.dev).
- Realtime by [Laravel Reverb](https://laravel.com/rust/docs/websockets) and
  [Laravel Echo](https://laravel.com/docs/broadcasting).
- Theme presets from [tweakcn](https://tweakcn.com) by jnsahaj, under the Apache License 2.0
  ([copy](resources/js/themes/LICENSE-tweakcn)). DeskFlow keeps their colours and corner radius.
- Demo room plans drawn by the Python generator in [`scripts/room-plans/`](scripts/room-plans).
