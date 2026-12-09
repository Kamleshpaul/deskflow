# DeskFlow

An open-source desk-booking app for hybrid offices, modeled on
[workplacify](https://github.com/igeligel/workplacify).

Companies model their offices as **Location → Building → Floor → Seats**. Admins draw seats on a floor
plan with a visual builder. Members book a seat for a day and watch availability update live.

> **Status: work in progress.** See [plan.md](plan.md) for the full design and the phase checklist.

## Features

- **Multi-tenant companies.** Users create a company or join one with an invite code. Each user
  belongs to exactly one company, and every app URL is company-less (`/dashboard`, `/book`, `/admin/...`).
- **Two roles.**
  - **Admin:** manages locations, buildings, floors, seats, members, booking rules, and all bookings.
  - **User:** browses floors and books or cancels their own seat.
- **Seat interaction builder.** Drag-and-drop seats over a floor-plan image: place, move, resize,
  rotate, multi-select, box-select, duplicate, add a row of seats, snap to grid, and undo/redo.
- **Whole-day booking.** One person per seat per day and one seat per person per day, enforced in a
  transaction and by unique indexes. Company rules cover allowed weekdays, how far ahead people can
  book, and whether past dates are allowed.
- **Realtime.** The dashboard and floor maps update live through Laravel Reverb WebSockets.
- **Queues.** Stats recalculation, confirmations, and broadcasts run as background jobs. A load
  simulator pushes hundreds of bookings through the queue.

## Tech stack

| Layer     | Choice                                                                                   |
| --------- | ---------------------------------------------------------------------------------------- |
| Backend   | [Laravel for Rust](https://laravel.com/rust/docs) (beta, Axum + Tokio)                   |
| Database  | SQLite                                                                                   |
| Frontend  | Inertia v3 · React 19 · TypeScript · Tailwind CSS v4 · Vite Plus                         |
| UI        | [shadcn/ui](https://ui.shadcn.com) · lucide-react                                        |
| Realtime  | [Laravel Reverb](https://laravel.com/rust/docs/websockets) + Laravel Echo                |
| Queue     | Laravel queues (database driver, `jobs` table)                                           |

## Requirements

- Rust 1.99+
- Node.js LTS (22.18+)
- The [Laravel CLI](https://laravel.com/rust/docs/installation): `curl -fsSL https://laravel.com/install.sh | sh`

## Getting started

```bash
git clone <repo-url> deskflow && cd deskflow
cp .env.example .env            # then set APP_KEY and REVERB_APP_SECRET
npm install
laravel migrate:fresh --seed    # creates storage/app/database.sqlite with demo data
npm run dev                     # app + queue worker (bookings,default) + Vite + Reverb
```

`npm run dev` starts all four processes. If you use `laravel dev` instead (app + queue + Vite), run
`laravel reverb:start` in a second terminal.

Open <http://127.0.0.1:8000>.

### Demo accounts

All passwords are `password`.

| Email               | Company | Role  |
| ------------------- | ------- | ----- |
| `admin@demo.test`   | Acme    | Admin |
| `user@demo.test`    | Acme    | User  |
| `admin@globex.test` | Globex  | Admin |

New users can join Acme with the invite code `ACME-DEMO`.

The seed creates the following:

- **Acme:** Berlin and London, 4 floors, 120 active seats plus 3 inactive, 42 members (3 admins), and
  about 590 bookings from two weeks ago to two weeks ahead (weekdays busier).
- **Globex:** 2 floors, 90 seats (87 active plus 3 inactive), 3 members, and about 55 bookings. A second
  tenant for checking isolation.

The seed is deterministic and takes about a second. It inserts rows directly, so it doesn't fill the
queue with broadcasts.

### Floor plans

The demo floors are not blank grids: each one ships with an architectural plan image, drawn by
[`scripts/floor-plans/generate.py`](scripts/floor-plans/generate.py), and the seeder places seat
markers on exactly the desks and rooms drawn in it.

| Floor                        | Shape                         | Plan size (px) | Seats             |
| ---------------------------- | ----------------------------- | -------------- | ----------------- |
| Berlin · HQ · Ground floor   | L-shaped office               | 2600 × 2000    | 18 (17 active)    |
| Berlin · HQ · First floor    | Wide strip                    | 2600 × 1000    | 17 (17 active)    |
| London · Canary Wharf · Ground | U around a courtyard        | 2800 × 1866    | 44 (43 active)    |
| London · Canary Wharf · First  | Open plan with a central core | 2700 × 2454   | 44 (43 active)    |
| Globex HQ · Ground floor     | Tall narrow tower             | 2000 × 3334    | 20 (18 active)    |
| Globex HQ · Tower floor      | Very long 1:4 strip (scroll test) | 2000 × 8000 | 70 (69 active)    |

The generator writes a PNG plus a JSON seat layout (positions as percentages of the image) to
`database/seeders/floor_plans/`. Regenerate them with:

```bash
python3 scripts/floor-plans/generate.py   # needs cairosvg and Pillow
```

The seeder copies each PNG onto the `public` disk (`storage/app/public/floor-plans`) and stores the
path on the floor. Laravel for Rust serves the `public` disk at `/storage`, so the image is available
at `/storage/floor-plans/<name>.png` with no `storage:link` step.

Admins can bring their own plan: upload an image on a floor (`POST /admin/floors/{floor}/plan`,
PNG/JPG/WebP up to 5 MB, with its pixel width and height), then place, move, resize and rotate seats
over it in the seat builder at `/admin/floors/{floor}/seats`.

### Realtime and load testing

`npm run dev` starts the Reverb WebSocket server (port 8080) alongside the app and the queue worker. To watch the
dashboard update under load, open `/dashboard` in a browser and run:

```bash
laravel simulate:bookings --company=acme --count=500 --days=14
```

Each simulated booking runs as a queued job. Bursts of bookings are debounced into one stats
recalculation, and the result is broadcast on the private `company.{id}` channel.

> SQLite runs in **WAL mode** (`journal_mode=wal`), so reads (page loads, dashboard queries) continue
> while the queue worker writes. `busy_timeout=5000` makes a writer wait up to 5 seconds for the lock
> instead of failing at once with `database is locked`. `synchronous=normal` is the safe, faster setting
> for WAL.
>
> SQLite still allows only one writer at a time. The queue smooths out spikes, but for production-scale
> traffic switch to Postgres or MySQL with the Redis queue driver. Both are Cargo features of
> `laravel-rust`.

### Environment

The keys that matter in `.env`:

```ini
DB_CONNECTION=sqlite
DATABASE_URL=sqlite://storage/app/database.sqlite?mode=rwc&journal_mode=wal&synchronous=normal&busy_timeout=5000
QUEUE_CONNECTION=database
BROADCAST_CONNECTION=reverb
REVERB_APP_ID=deskflow
REVERB_APP_KEY=deskflow-key
REVERB_APP_SECRET=...      # server only, never exposed to the browser
REVERB_HOST=localhost
REVERB_PORT=8080
REVERB_SCHEME=http
VITE_REVERB_APP_KEY="${REVERB_APP_KEY}"   # plus VITE_REVERB_HOST/PORT/SCHEME
```

## Project layout

```
src/
  app.rs                 application config: migrations, auth, routing, middleware
  routes/                web.rs, api.rs, channels.rs (broadcast channel authorization)
  http/handlers/         resource handlers (auth, dashboard, admin/*, bookings, ...)
  http/middleware/       Inertia shared props, company member/admin guards
  models/                Company, Membership, Location, Building, Floor, Seat, Booking
                         (each with its factory and policy)
  events/  jobs/         broadcast events and queued jobs
  console/               simulate:bookings and other commands
database/
  migrations/            forward-only Rust migrations
  seeders/               demo + dummy data
resources/js/
  pages/                 Inertia pages (Auth, Onboarding, Dashboard, Admin/*, ...)
  layouts/               AppLayout (sidebar + company header), AuthLayout
  components/ui/         shadcn/ui
  components/floor/      FloorCanvas, SeatBuilder, Inspector, BuilderToolbar
  hooks/                 useCompanyChannel (Echo), ...
tests/                   cargo feature tests
```

## Development

| Task                | Command                                  |
| ------------------- | ---------------------------------------- |
| Run everything      | `npm run dev`                            |
| WebSocket server    | `laravel reverb:start`                   |
| Queue worker        | `laravel queue:work --queue=bookings,default` |
| Reset database      | `laravel migrate:fresh --seed`           |
| New migration       | `laravel make:migration create_x_table`  |
| List routes         | `laravel route:list -v`                  |
| Rust tests          | `cargo test`                             |
| Rust lint / format  | `cargo clippy --all-targets` · `cargo fmt` |
| Frontend typecheck  | `npm run types:check`                    |
| Frontend lint/format| `npm run check` · `npm run check:fix`    |
| Production build    | `npm run build && cargo run --release`   |


## Roadmap

- [x] Scaffold, SQLite, shadcn/ui, email + password auth
- [x] Data model, booking rules, policies
- [x] Seat builder components
- [x] Tenancy: companies, onboarding, roles, members, settings
- [x] Realtime (Reverb), queued jobs, load simulator, dummy data seed, SQLite WAL
- [ ] Admin CRUD for locations, buildings, and floors, plus floor-plan upload and builder save *(in progress)*
- [ ] Booking flow, live dashboard, live floor map, my bookings, admin bookings view *(in progress)*
- [ ] Time slots, recurring bookings, favorite seats, utilization reports

## License

MIT
