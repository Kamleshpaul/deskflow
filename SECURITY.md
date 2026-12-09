# Security Policy

## Supported versions

DeskFlow is pre-1.0. Security fixes land on the latest release and on the default branch.

| Version       | Supported |
| ------------- | --------- |
| 0.1.x (latest)| ✅        |
| `main` branch | ✅        |
| Older versions| ❌        |

## Reporting a vulnerability

Please **do not open a public issue** for a security problem.

Use GitHub's private vulnerability reporting:

1. Go to the [Security tab](https://github.com/Kamleshpaul/deskflow/security) of the repository.
2. Click **Report a vulnerability** (this opens a private GitHub Security Advisory).
3. Describe the issue with enough detail to reproduce it.

If private reporting is unavailable, contact the maintainers through the repository without posting
details publicly.

### What to include

- A description of the issue and its impact (what an attacker could do).
- Steps to reproduce, or a proof-of-concept request/script.
- The affected version or commit, and your environment (OS, database driver, browser if relevant).
- Any suggested fix or mitigation you have in mind.

## What to expect

- We aim to acknowledge a report within **5 business days**.
- We will investigate, keep you updated on the assessment, and work on a fix.
- We coordinate disclosure with you and publish a GitHub Security Advisory once a fix is available.
  Please keep the report private until then.
- We are happy to credit you in the advisory unless you prefer otherwise. There is no bug bounty.

## Scope notes

In scope:

- Authentication, sessions and password handling (`src/http/handlers/auth.rs`).
- Tenant isolation: access to another company's data through any route, handler or broadcast
  channel.
- Authorization bypasses (admin routes, booking cancellation policies, member management).
- Booking integrity: double-booking, booking-rule bypasses, manipulating another user's bookings.
- File upload handling for floor plans.
- CSRF, XSS, SQL injection and WebSocket channel authorization.

Out of scope:

- Vulnerabilities in the Laravel for Rust framework itself or third-party crates and npm packages
  (report those upstream; tell us if DeskFlow needs a workaround).
- The demo credentials and seed data (`admin@demo.test` / `password`, fixed invite codes). They are
  intentional and only for local development.
- Local development defaults such as `APP_DEBUG=true` or the example Reverb key.
- Findings that require an already-compromised machine or access to the server's filesystem.
- Missing hardening headers or rate limits with no demonstrated impact.

Please act in good faith: don't access other people's data, don't run destructive tests against shared
instances, and give us reasonable time to fix the issue before any public disclosure.
