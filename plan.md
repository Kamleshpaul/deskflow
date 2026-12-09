# DeskFlow — Plan

A desk-booking app modeled on [workplacify](https://github.com/igeligel/workplacify).
Companies model their offices as **Location → Building → Floor → Seats**. Admins lay out seats on a
floor plan with a visual builder, and users book seats by day.

## Stack

| Layer    | Choice                                                                          |
| -------- | ------------------------------------------------------------------------------- |
| Backend  | [Laravel for Rust](https://laravel.com/rust/docs/installation) 0.x (Axum/Tokio) |
| Database | SQLite (`database-sqlite` feature, `storage/app/database.sqlite`), WAL mode     |
| Frontend | Inertia + React 19 + TypeScript + Tailwind v4 + Vite Plus                       |
| UI kit   | shadcn/ui (Radix + Tailwind), lucide-react icons                                |
| Builder  | Plain SVG + pointer events on top of the floor-plan image (no canvas library)   |

> Laravel for Rust is in beta (0.x). Expect API changes. Migrations only run forward (no rollback),
> there is no `make:model` command, and login/register handlers must be written by hand.

### Already done

- `laravel new deskflow --rust`
- Switched to SQLite: `Cargo.toml` feature → `database-sqlite`; `.env` →
  `DB_CONNECTION=sqlite`, `DATABASE_URL=sqlite://storage/app/database.sqlite?mode=rwc`
- `laravel migrate` (users, sessions, cache, and jobs tables)

## Domain model

```
Company ─┬─ Membership (user_id, role: admin | user)
         └─ Location (e.g. "Berlin")
              └─ Building (e.g. "HQ Tower")
                   └─ Floor (floor_plan image, width/height)
                        └─ Seat (label, x, y, w, h, rotation, kind, amenities, is_active)
                             └─ Booking (user_id, date, status)
```

### Tables (migrations in `database/migrations/`)

| Table         | Key columns                                                                                                                                                         |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `companies`   | id, name, slug (unique), invite_code (unique), timezone, timestamps                                                                                                 |
| `memberships` | id, company_id FK, user_id FK (unique: one company per user), role (`admin`/`user`)                                              |
| `locations`   | id, company_id FK, name, address?, timezone, timestamps                                                                                                             |
| `buildings`   | id, location_id FK, name, address?, timestamps                                                                                                                      |
| `floors`      | id, building_id FK, name, level (int), plan_path?, plan_width, plan_height, timestamps                                                                              |
| `seats`       | id, floor_id FK, label, kind (`desk`/`standing`/`room`), x, y, w, h, rotation (all as **% of the plan**, so they scale), amenities (JSON text), is_active, timestamps |
| `bookings`    | id, seat_id FK, user_id FK, company_id FK, date (`YYYY-MM-DD`), status (`booked`/`cancelled`), timestamps                                                           |
| `company_settings` | company_id FK, max_days_ahead, allowed_weekdays (bitmask), allow_past (bool)                                                                                   |

All foreign keys `cascade_on_delete`. Booking integrity:

- Partial unique indexes on active bookings: `(seat_id, date)` (one person per seat per day) and
  `(user_id, date)` (one seat per person per day), both `WHERE status = 'booked'`. Write these as raw SQL
  in the migration if the schema builder can't express them.
- Check again inside a transaction before inserting. SQLite runs one writer at a time, so the check plus
  the index rules out double-booking.

**MVP is whole-day booking.** Time-slot booking (start/end plus an overlap check) is in Phase 6.

## Roles & authorization

Every user belongs to **exactly one company** (a unique index on `memberships.user_id` enforces
it), and their role is stored on that membership.

| Action                                       | Admin | User |
| -------------------------------------------- | :---: | :--: |
| Create/edit/delete locations, buildings, floors | ✅ | ❌ |
| Use the seat builder, upload floor plans     | ✅ | ❌ |
| Manage members, roles, invite code, settings | ✅ | ❌ |
| View all bookings / cancel anyone's booking  | ✅ | ❌ |
| Browse floors, see availability              | ✅ | ✅ |
| Book / cancel **own** booking                | ✅ | ✅ |

How it is enforced:

- Middleware `EnsureCompanyMember`: resolves the signed-in user's company from their membership
  (no route parameter) and redirects users without one to `/onboarding`.
- Middleware `EnsureCompanyAdmin`: wraps the whole `/admin` route group and returns 403 for non-admins.
- Policies (`#[policy]`, defined in the model files): `BookingPolicy::cancel` (owner or admin) and
  `CompanyPolicy::manage`.
- Booking rules (weekday, days ahead, no past dates, conflicts) live in `Booking`'s model file, not in a
  separate service layer.
- Every query is scoped by `company_id` (walk up the floor → building → location chain), so no data
  leaks between tenants.
- Shared Inertia props through `HandleInertiaRequests`: `auth.user` and `currentCompany`
  (`{id, name, slug, role}`). The frontend uses them only to hide UI. The server still enforces access.

## Routes (`src/routes/web.rs`)

```
Guest:     GET/POST /login, /register        POST /logout
Onboard:   GET /onboarding  → create company (creator becomes admin) | join via invite code
App (auth + member), no company prefix (GET / redirects to /dashboard):
  GET  /dashboard                 dashboard: my upcoming bookings + quick book
  GET  /book?date=                pick location → building → floor
  GET  /floors/{floor}?date=      interactive floor map with seat availability
  POST /bookings                  book seat {seat_id, date}
  DELETE /bookings/{booking}      cancel (policy)
  GET  /my-bookings
Admin (auth + admin), prefix /admin:
  resource!(locations)  resource!(buildings)  resource!(floors)
  GET  /floors/{floor}/seats      seat builder
  PUT  /floors/{floor}/seats      bulk save layout (create/update/delete, one transaction)
  POST /floors/{floor}/plan       upload floor-plan image → storage/app/public
  GET/PATCH/DELETE /members       roles, remove; POST /invite-code
  GET/PATCH /settings             booking rules
  GET  /bookings                  all bookings, filter by date/floor
```

## Seat interaction builder (the core feature)

Page `resources/js/pages/Admin/Floors/Builder.tsx`:

- **Canvas**: an `<svg viewBox="0 0 100 100" preserveAspectRatio>` placed over the floor-plan `<img>`.
  Seat coordinates are percentages, so the same layout renders at any screen size.
- **Tools** (shadcn `ToggleGroup`): Select · Add desk · Add room · Pan.
- **Interactions**: click to place; drag to move (pointer capture); corner handles to resize; `R` to
  rotate 90°; `Del` to delete; Shift-click for multi-select; arrow keys to nudge; snap to a 1% grid
  (toggle); `Ctrl+D` to duplicate; drag on empty space for marquee select; quick "add a row of N seats".
- **Inspector panel** (shadcn `Sheet`/`Card`): label, kind, amenities (monitor, dock, standing), active.
- **Auto-label** (`A-01`, `A-02`, …) and a duplicate-label warning.
- **State**: local reducer with undo/redo (history stack). "Save" sends the full layout to
  `PUT /seats`, and a dirty-state guard warns before leaving with unsaved changes.
- The **booking map** (user side) reuses the same `<FloorCanvas>` component in read-only mode. Seats
  are colored free/taken/mine/inactive, a tooltip shows who booked the seat, and clicking a free seat
  opens a confirm `Dialog`.

## Frontend structure

```
resources/js/
  components/ui/          shadcn components (button, card, dialog, sheet, table, form, input,
                          select, calendar, popover, badge, dropdown-menu, sidebar, sonner, toggle-group)
  components/floor/       FloorCanvas.tsx, SeatShape.tsx, BuilderToolbar.tsx, Inspector.tsx
  layouts/                AppLayout (sidebar + company header), AuthLayout
  pages/Auth/             Login, Register
  pages/Onboarding.tsx
  pages/Dashboard.tsx, Book/Index.tsx, Floors/Show.tsx, MyBookings.tsx
  pages/Admin/            Locations/*, Buildings/*, Floors/*, Floors/Builder.tsx, Members.tsx,
                          Settings.tsx, Bookings.tsx
  lib/utils.ts (cn), types/models.ts
```

## Backend structure

```
src/models/      company.rs membership.rs location.rs building.rs floor.rs seat.rs booking.rs
                 (each model's factory + #[policy] live in the same file, per AGENTS.md)
src/http/handlers/  auth.rs onboarding.rs dashboard.rs bookings.rs floor_map.rs
                    admin/{locations,buildings,floors,floor_seats,floor_plan,members,settings,bookings}.rs
                    (non-CRUD actions become sub-resources, e.g. floor_seats::{edit,update} = builder)
src/http/middleware/ ensure_company_member.rs ensure_company_admin.rs
database/seeders/ demo company, 1 location/building/2 floors, ~30 seats, admin@demo / user@demo
```

## Phases

1. **Foundation**: set up shadcn/ui (path alias `@/`, `components.json`, Tailwind v4 CSS variables),
   build AppLayout and AuthLayout, and add login/register/logout handlers using `Auth<User>`.
2. **Tenancy & roles**: migrations and models for companies and memberships; onboarding (create or join
   by invite code); member and admin middleware; shared Inertia props.
3. **Office hierarchy CRUD**: locations, buildings, and floors with shadcn tables and forms, validation
   (`Valid<T>`), and floor-plan upload.
4. **Seat builder**: `FloorCanvas`, builder interactions, undo/redo, bulk save endpoint.
5. **Booking**: date picker (shadcn `Calendar`), availability map, book and cancel, my-bookings list,
   booking rules from settings, conflict handling plus toasts; admin bookings view.
6. **Polish & extras**: time-slot booking, recurring bookings, favorite seats, email confirmations
   (queue), a simple utilization report, a seeder, and tests.

## Realtime & queues

- **Reverb** (`reverb` Cargo feature, `BROADCAST_CONNECTION=reverb`). `laravel dev` also starts
  `reverb:start`. The browser connects with Laravel Echo.
- Private channel `company.{company_id}`, authorized in `src/routes/channels.rs` (members only).
- Events: `BookingCreated`, `BookingCancelled`, `SeatLayoutUpdated`, `DashboardStatsUpdated`. These
  are dispatched after the database commit.
- **Queue** (database driver, `jobs` table). Broadcasts are delivered through the queue. Jobs:
  `RecalculateDailyStats` (debounced, so a burst of bookings triggers one recompute),
  `SendBookingConfirmation`, and `SimulateBooking`.
- `laravel simulate:bookings --company=acme --count=500` creates a load spike through the queue.
- The dashboard listens through `useCompanyChannel()`: occupancy, today's bookings and an activity feed
  update live. The floor map turns seats taken or free as soon as someone else books or cancels.
- Note: SQLite allows only one writer at a time. The queue spreads out load spikes, but for real scale,
  switch to Postgres or MySQL plus the Redis queue driver (the features are already compiled in).

## Seed data

`laravel migrate:fresh --seed` creates:

- **Acme** (invite `ACME-DEMO`): Berlin + London, about 120 seats, about 40 members,
  about 600 bookings from 14 days ago to 14 days ahead. Logins: `admin@demo.test`, `user@demo.test`.
- **Globex**: a small second tenant for isolation checks. Login: `admin@globex.test`.
- Every user belongs to exactly one company, so the two tenants have separate users.
- All passwords are `password`.

## Testing

- `cargo test`: tests for each role (a user gets 403 on admin routes, users can't see another
  tenant's data), booking conflicts (same seat or same user on the same day), and booking rules.
- `npm run check` and `npm run types:check` for the frontend.

## Dev commands

```bash
laravel dev                 # app + queue + vite  → http://127.0.0.1:8000
laravel make:migration create_companies_table
laravel migrate             # migrate:fresh --seed to reset
laravel route:list -v
npx shadcn@latest init      # Phase 1; then: npx shadcn@latest add button card dialog ...
```

## Open questions

- Login: email + password only, or add Google/Microsoft SSO later (as workplacify has)?
- Booking granularity: is whole-day enough for the MVP, or are half-day/time slots needed now?

Decided: a user belongs to exactly one company (unique index on `memberships.user_id`); there is no
company switcher, and all app URLs are company-less (`/dashboard`, `/book`, `/admin/...`).
