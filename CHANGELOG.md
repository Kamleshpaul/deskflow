# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.5.1] - 2026-12-30

Close sign-up on a public server, run safely behind a reverse proxy, and a set of booking and security
fixes. There is also a new [deployment and settings guide](https://deskflow.kamleshpaul.com/docs/).

### Upgrading from 0.5.0

- Stop DeskFlow and back up `.env` and `storage/` together, then extract this release over the old
  folder and start it again.
- If DeskFlow runs behind a reverse proxy, add `TRUSTED_PROXIES` to `.env` with the proxy's address, such
  as `127.0.0.1` when it is on the same machine.

### Added

- `SIGNUP=false` in `.env` stops new accounts and new companies on the server. People an admin invites by
  email can still join.
- `TRUSTED_PROXIES` in `.env` names the reverse proxy in front of DeskFlow. Set it if you use one.

### Changed

- "Past" in **My bookings** offers to cancel a booking when the company allows booking past days.

### Fixed

- A morning that is already over can no longer be booked, or given up by moving its booking.
- Two admins removing or demoting each other at the same moment could leave a company without an admin.
- A seat booked while an admin was switching it off or removing its room could end up with a booking.
- Leaving a company clears your starred seats, which used to count towards the limit in the next one.
- A booking cancelled right away no longer sends its confirmation email.
- A report whose end date is thousands of years ago no longer shows an error page.
- The Windows instructions named a `-demo` option that does not exist. It is `--demo`.

### Security

- Behind a reverse proxy, every visitor shared one rate limit, so one person could block sign-ups for
  everyone. Set `TRUSTED_PROXIES` to fix it.
- Where booking past days is allowed, a weekly repeat starting centuries ago could keep the server busy.
  A repeat now covers at most a year.
- Updated npm packages with known vulnerabilities.

## [0.5.0] - 2026-12-29

A release about running DeskFlow for a real company: invite people by email, send mail through your own
server, let people sign in with Google or Microsoft only, and a long list of booking and report fixes.

### Upgrading from 0.4.0

- Stop DeskFlow and back up `.env` and `storage/` together, then extract this release over the old
  folder and start it again. The migrations run on their own.
- The update cancels upcoming bookings still held by members who were removed earlier, so those seats
  are free again. Past bookings are kept.
- Google and Microsoft sign-in keep their settings, callback URLs and linked accounts.
- If your `.env` sets `ASSET_URL`, pages now load their CSS and JavaScript from it. Remove it unless you
  use a CDN.

### Added

- Invite people by email in **Admin → Members**, as a member or an admin. The link works for 7 days and
  only for the invited address.
- A mail server per company in **Admin → Email**. Its invitations and booking confirmations go through
  that SMTP server; other companies are not affected.
- `PASSWORD_LOGIN=false` in `.env` allows only Google and Microsoft sign-in, for every company on the
  server.

### Changed

- Upgraded to `laravel-rust` 0.7.
- Too many failed logins now show how long to wait on the login form, instead of an error page.
- The login and registration limits count an IPv6 `/64` network as one address, so switching addresses
  inside it no longer resets them.
- Scrolling over a room map moves the page. Hold Ctrl or ⌘ while scrolling to zoom, or pinch.
- A weekly repeat sends one confirmation email that lists its days, instead of one per day.
- With a morning or an afternoon booked, tapping another free seat offers to move that booking or to
  book the other half of the day.

### Fixed

- Two admins editing the same room no longer overwrite each other. The second save is refused, and
  their unsaved changes stay on screen.
- Removing a member cancels their upcoming bookings. Updating also releases seats still held by people
  who were removed earlier.
- Someone who changed company can book on days they had already booked at the old one.
- Changing a building's timezone corrects the start and end of its bookings.
- Reports and **Admin → Bookings** include rooms and seats that were removed, when filtered by location,
  building or room as well. Removed seats count towards capacity until the day they were removed.
- Report exports keep names that start with `=`, `+`, `-` or `@` as text, so a spreadsheet can't run
  them as formulas.
- A report range that is too long or the wrong way round shows a report instead of an error page.
- The live activity feed follows the location you switch to, and "Your next 7 days" updates on its own.
- Cancelling the last booking on a page of **My bookings** no longer shows an empty page, and bookings in
  removed rooms no longer link to a page that doesn't exist.
- The **Book a seat** page shows both bookings when you have a morning and an afternoon.
- A colleague with the same name no longer has their new booking shown as yours on the room map.
- Finished bookings can no longer be cancelled with a direct request.
- **Add row** in the seat builder places desks in free space instead of on top of each other.
- Moving a booking or picking a slot no longer offers half days while they are turned off.
- The delete dialogs for locations, buildings and rooms say what really happens to bookings.
- Deleting a building or a location deletes its uploaded room plans too.
- `start` creates the WebSocket secret with the operating system's secure random source.

## [0.4.0] - 2026-12-20

A release about fitting DeskFlow into your company: people sign in with the accounts they already
have, admins decide which email domains may join, and every screen can carry your own logo and
colours.

### Upgrading from 0.3.0

- Stop DeskFlow and back up `.env` and `storage/` together, then extract this release over the old
  folder and start it again. The migrations run on their own; floors, seats, plans and bookings are kept.
- Update any bookmark or script that uses a `/floors/…` URL, a `floor` filter or the `floors` export:
  they are now `/rooms/…`, `room` and `rooms`.
- To offer Google or Microsoft sign-in, add the credentials to your existing `.env` as described in
  the README. Without them the buttons stay hidden and nothing else changes.

### Added

- Sign in with Google or Microsoft, through `laravel-rust-socialite-providers`. Each button appears
  once its credentials are set. Microsoft needs `AZURE_TENANT` set to your own tenant.
- Allowed email domains in **Admin → Settings**. When set, only those addresses can join the company
  or sign in to it; members on other domains are signed out.
- A profile page (account menu → Profile) to change your name and password.
- A company logo, uploaded in **Admin → Settings** and shown in the sidebar.
- Company themes in **Admin → Theme**: 42 presets from tweakcn, your own light and dark colours, or CSS
  pasted from tweakcn. Other companies are not affected.
- A product website with working demos of booking, the seat builder, the admin screens and themes, in
  `website/`. It is published to GitHub Pages by `.github/workflows/pages.yml`.
- A README note on what moving off SQLite means for booking conflicts.

### Changed

- Floors are now rooms, so one storey can hold several of them. Each room records the floor it is on,
  and existing floors, seats, plans and bookings carry over. `/floors/…` URLs are now `/rooms/…`, the
  `floor` filters are `room`, and the `floors` report export is `rooms`.
- The "room" kind of seat is labelled "Meeting room".
- The booking window in **Admin → Settings** is typed in days instead of picked from a list.
- Buttons, checkboxes and their labels show a pointer cursor.
- Date fields use a calendar that follows the company theme instead of the browser's own.
- Upgraded to `laravel-rust` 0.4. Its new SQLite driver replaces `sqlx`, whose connection threads could
  crash. People who chose "remember me" sign in once more when their current session ends.
- `users.password` is nullable, for people who sign up through a provider.
- The first Google or Microsoft sign-in to an existing account whose email was never verified removes
  its password, so whoever registered the address can't keep access to the real owner's account.

### Fixed

- The dashboard's week strip called every day "Not bookable" when booking wasn't allowed today, such as
  on a weekend. Each day now follows the booking rules on its own.

## [0.3.0] - 2026-12-17

A release about time and history: every building runs on its own clock, bookings record their exact
moment in UTC, and removing an office no longer erases who sat there. Thanks to the LinkedIn
reviewers who reported these.

### Added

- Per-building timezones. Each building has an IANA timezone, chosen on the building form and shown
  in the admin office lists. "Today", the booking rules, the floor map, the dashboard and the Book
  page all use the building's local day.
- Bookings store their exact window as UTC `starts_at` / `ends_at`, worked out from the building's
  timezone on every insert and change (full day 00:00–24:00, morning 00:00–12:00, afternoon
  12:00–24:00 local). Daylight-saving days keep their real length.
- My bookings shows a booking's time in your own timezone when you are somewhere else, for example
  "Thu 15 Jan, 10:00 – Fri 16 Jan, 10:00 your time".
- Archiving for offices: removing a seat, floor, building or location that has past bookings archives
  it instead of deleting it. It disappears from every screen while past bookings and reports keep
  it. Offices that were never booked are still deleted.
- An index on `bookings (company_id, updated_at)` for the recent-activity feed, and one on
  `bookings (seat_id, ends_at)` for upcoming-booking checks.

### Changed

- The company timezone is now the "Default timezone": it is used for company-wide reports and as the
  starting timezone for new buildings. Locations no longer have a timezone; the migration copies
  each location's timezone onto its buildings.
- "Upcoming" means a booking that has not ended yet, compared as exact moments, everywhere: the
  dashboard, My bookings, series cancellation and the admin removal checks.
- Removing a location, building or floor with upcoming bookings is blocked with a clear message.

### Fixed

- Removing a seat in the seat builder compared booking dates with the UTC date, so for offices behind
  UTC a seat booked for today could be deleted (and its booking lost) late in the local day. It now
  checks real end times and deactivates seats that still have upcoming bookings.
- Deleting a seat, floor, building or location no longer cascades away its past bookings.
- Moving a booking is now one transaction: the cancel and the new booking commit together, and if
  the new seat was taken you keep your old seat with nothing changed.
- Morning bookings are listed before afternoon ones; slots were sorted alphabetically.

## [0.2.0] - 2026-12-16

A release about the people who use DeskFlow every day: members book from a personal dashboard for
their own office, and admins get a guided setup and safer management screens.

### Added

- Location picker in the top bar. Each member has a current location, saved on their membership;
  the dashboard, its stats and the Book page follow it.
- Personal member dashboard: a "Your next 7 days" strip (your seat, or a one-tap "Book a seat"), the
  booking floor map for your location, your upcoming bookings and your favorite seats, above the
  company stats.
- Move a booking: tap another free seat on a day you're already booked and choose "Move here". The
  move is atomic and keeps your old seat if the new one was taken in the meantime.
- Map/List switch on every floor. Phones open on a list of full-width seat rows (free first,
  favorites starred, who holds taken seats); the choice is remembered.
- Previous/next day buttons on the Book page that skip closed days.
- Modern charts with Recharts: trend lines with a crosshair tooltip, sparklines, rounded columns and
  meter lists on the dashboard and reports. Dashboard tiles compare with the same day last week.
- Guided admin setup: creating a location leads to its first building, then its first floor, then
  the seat builder.
- Member search by name or email on the admin Members page.
- Timezone fields suggest every IANA zone, and new locations default to the browser's timezone.
- "Today" and "Next 7 days" shortcuts on the admin Bookings filters.
- Empty-state help in the seat builder for floors without seats.

### Changed

- New look: a white and blue palette with Geist, new light and dark tokens, seat colours with "mine"
  in the accent, and cards that lift slightly when they link somewhere.
- Admins run the office and no longer book: the admin dashboard is an office overview without the
  booking map, personal booking cards, or Book a seat and My bookings links.
- The floor map opens on the floor with the most free seats instead of a full one.
- Cancel your booking from the booking banner or from your own seat, which now reads "Your seat".
- Past bookings in My bookings read "Done" instead of "Booked".
- The seat builder also warns about unsaved seats when you navigate within the app, not only when
  you close the tab.
- Members: stepping down as admin and regenerating the invite code ask for confirmation; removing
  yourself reads "Leave company".
- Settings has a single save bar that shows when there are unsaved changes.
- The admin cancel dialog names whose booking you are cancelling, and past bookings can no longer
  be cancelled from the admin table.
- Dashboard, floor map, Book page, My bookings and reports run their independent queries in
  parallel.
- Every README screenshot was retaken against the new interface.

### Fixed

- The last admin trying to demote or remove themselves now sees a clear message instead of a
  "403 Forbidden" page, and an admin who steps down lands on the dashboard instead of an error.
- Company settings can no longer be saved with no bookable weekday.
- Filter dropdowns on the admin Bookings and Reports pages are labelled for screen readers.
- The date and slot controls on the floor page no longer overflow at phone width.
- Readable dates in booking flash messages, and no duplicate client-side "booked" toast.
- The half-day hint is hidden when half days are turned off.
- macOS release packages clear the Gatekeeper quarantine flag in `start.sh`, so the unsigned binary
  is no longer killed on first run.

### Removed

- The static project website and its GitHub Pages workflow.

## [0.1.0] - 2026-12-09

First public snapshot: a working multi-tenant desk-booking app.

### Added

- Ready-to-run release packages for Linux, macOS and Windows: one archive with the binary, built
  frontend, views and launchers, plus a `start` command that bootstraps `.env`, migrates, seeds
  demo data on request, and runs the web app, queue worker and Reverb together.
- A GitHub Actions release workflow that builds, smoke-tests and publishes the archives and
  checksums on `v*` tags.
- Realtime settings are shared with the browser at runtime through Inertia props instead of
  `VITE_REVERB_*` build-time variables, so one prebuilt frontend connects to any host.
- Half-day time slots (morning / afternoon) behind a company setting, with slot-aware conflicts,
  a floor-map slot picker and partly-booked seats.
- Weekly recurring bookings that skip clashing dates, with cancel-one-day and cancel-series.
- Favorite seats: star seats on the floor map and book them in one click from the dashboard and the
  Book page.
- Admin utilization reports with date and office filters, charts, breakdowns and CSV export.
- Full documentation set: a rewritten README, CONTRIBUTING, SECURITY, CODE_OF_CONDUCT, this
  changelog and GitHub issue/PR templates.
- Laravel for Rust application scaffold (Axum + Tokio) with SQLite, session auth, cache and the
  database queue.
- Inertia v3 + React 19 + TypeScript + Tailwind CSS v4 + shadcn/ui frontend, with light/dark/system
  appearance and a responsive sidebar layout.
- Email + password registration, login with rate limiting, logout, and onboarding.
- Companies and memberships: one company per user, admin/user roles, invite codes, company
  timezones and booking settings.
- Office hierarchy: locations → buildings → floors → seats, with admin CRUD, floor-plan image
  upload and company-scoped authorization.
- Seat builder: place, move, resize, rotate, multi-select, marquee select, duplicate, delete, nudge,
  snap to grid, add a row of seats, auto labels, duplicate-label warnings, an inspector, undo/redo
  and a transactional bulk save.
- Booking flow: whole-day bookings with company rules (days ahead, weekdays, past dates),
  transaction-checked conflicts and partial unique indexes, plus the book page, interactive floor
  map, dashboard, my-bookings page and admin bookings table.
- Realtime with Laravel Reverb + Echo on a private company channel: booking created/cancelled, seat
  layout updates and dashboard stats events.
- Queued jobs: debounced daily-stats recalculation, booking confirmation mail and a
  `simulate:bookings` load simulator.
- SQLite tuned for concurrent reads with WAL mode, `synchronous=normal` and a 5 s busy timeout.
- Demo seeder with two tenants (Acme and Globex), 45 users, 213 seats (207 active) and roughly 640
  bookings, including six architectural floor plans generated by `scripts/floor-plans/generate.py`.
- Feature test suite covering auth, tenancy, office hierarchy, bookings, floor plans, realtime,
  timezones and models, plus a CI workflow for Rust and frontend checks.

[Unreleased]: https://github.com/Kamleshpaul/deskflow/compare/v0.5.1...HEAD
[0.5.1]: https://github.com/Kamleshpaul/deskflow/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/Kamleshpaul/deskflow/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/Kamleshpaul/deskflow/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/Kamleshpaul/deskflow/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/Kamleshpaul/deskflow/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/Kamleshpaul/deskflow/releases/tag/v0.1.0
