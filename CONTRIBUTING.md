# Contributing to DeskFlow

Thanks for helping improve DeskFlow. Bug reports, feature ideas, documentation fixes and pull
requests are all welcome.

By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md). Security issues should
go through [SECURITY.md](SECURITY.md), never a public issue.

## Development setup

The [README quick start](README.md#quick-start) has the full prerequisites. In short:

```bash
git clone https://github.com/Kamleshpaul/deskflow.git
cd deskflow
cp .env.example .env          # set APP_KEY and a local REVERB_APP_SECRET
npm install
laravel migrate:fresh --seed
npm run dev                  # app + queue + Vite + Reverb
```

[AGENTS.md](AGENTS.md) documents the project conventions in more depth (handler style, model layout,
Rust idioms and the bundled framework skills). When in doubt, read it and match the surrounding code.

## Branches and commits

- Branch off the default branch and use a descriptive name: `feat/time-slots`, `fix/wal-lock`,
  `docs/readme`, `chore/deps`.
- Keep pull requests focused. One logical change per PR is much easier to review than a mixed bag.
- Write commit messages in [Conventional Commits](https://www.conventionalcommits.org) style:

  ```
  feat: add recurring bookings
  fix: retry the booking transaction on SQLite lock
  docs: explain the queue worker in the README
  refactor: split floor plan upload from the seat handler
  test: cover cross-tenant floor access
  chore: bump laravel-rust
  ```

  Use the imperative mood ("add", not "added"), keep the subject under ~72 characters, and use the
  body to explain *why* when it is not obvious.

## Code style

**Rust**

- Format with `cargo fmt` (`rustfmt.toml` sets a 120-column width).
- Lint with `cargo clippy --all-targets -- -D warnings`; CI fails on warnings.
- Prefer expressive, direct, idiomatic Rust with clear domain names and shallow structure over
  speculative abstractions.
- Keep handlers lean and resource-oriented (`index`, `show`, `create`, `store`, `edit`, `update`,
  `destroy`). Put a non-CRUD operation in its own focused sub-resource module instead of adding a
  custom verb to an existing one.
- Keep a model's factory and policy in the same file as the model, and group small sets of events or
  listeners together.

**TypeScript / React**

- Format and lint with Vite Plus: `npm run check` to check, `npm run check:fix` to apply.
- Typecheck with `npm run types:check`.
- Use the `@/` path alias, the shadcn/ui primitives in `resources/js/components/ui`, and the existing
  layout/page patterns.

## Tests

Every behaviour change needs a test. The suite uses Laravel for Rust feature tests
(`#[laravel::test]`) in `tests/`, with factories, seeders and subsystem fakes (`queue::fake`,
`event::fake`, `broadcast::fake`, …).

```bash
cargo test
```

Frontend changes need `npm run types:check` and `npm run check` to pass. CI also runs
`npm run build`, so make sure the production bundle compiles.

## Adding a migration

Migrations are **forward-only**: there is no rollback. Never edit a migration that has been committed
or applied elsewhere; add a new one instead.

```bash
laravel make:migration create_something_table
# edit database/migrations/<timestamp>_create_something_table.rs
laravel migrate
```

Guidelines:

- Write the `migrate(tx)` function with the schema builder (`tx.schema().create(...)`, `.alter(...)`,
  `.index(...)`, `table.foreign_id(...).constrained().cascade_on_delete()`).
- SQLite does not index foreign keys automatically. Add an index for every column you filter or join
  through.
- For things the builder cannot express (for example partial unique indexes), run raw SQL with
  `tx.query("...").statement().await?` as the bookings migration does.
- Update the matching model, factory and seeder, and add a test in the same change.
- Reset your local database with `laravel migrate:fresh --seed` after editing migrations during
  development.

## Regenerating the demo floor plans

The PNGs and JSON seat layouts in `database/seeders/floor_plans/` are generated, not hand-edited. The
script validates labels, bounds, overlaps, walls and plan width before writing anything.

```bash
python3 -m pip install cairosvg Pillow
python3 scripts/floor-plans/generate.py
```

This rewrites every plan pair. The seeder embeds them at compile time (`include_bytes!` /
`include_str!`), so rebuild the app after regenerating. Describe any layout change in your PR.

## Pull request checklist

Before opening a PR, make sure:

- [ ] The PR links the issue it closes (if there is one) and explains the change and its motivation.
- [ ] `cargo fmt --check` passes.
- [ ] `cargo clippy --all-targets -- -D warnings` passes.
- [ ] `cargo test` passes and new behaviour is covered by a test.
- [ ] `npm run types:check` and `npm run check` pass (for frontend changes).
- [ ] `npm run build` succeeds (for frontend changes).
- [ ] Documentation is updated: README, `plan.md`, CHANGELOG for user-visible changes.
- [ ] Migrations are new files (not edits to applied ones) and are covered by tests.
- [ ] No secrets, generated databases or build output are committed.

The PR template repeats this list, so you can tick it off there.
