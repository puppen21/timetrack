# Timetrack

An offline-first, multi-user time tracking Progressive Web App (PWA) for organizing study or project hours by term and topic. Built with **Express 5**, **PostgreSQL**, and **zero-framework vanilla JavaScript** — requiring only two runtime dependencies (`express` and `pg`) and zero build steps.

> **Live Demo:** https://timetrack.wasmer.app/

![Timetrack Dashboard](docs/dashboard.png)
![Timetrack History](docs/history.png)


---

## Features

- **Real-time session tracking** — Start/stop timers per topic with live totals for today, current semester, and lifetime, plus 100-hour milestone banners.
- **Forgotten-timer guard** — Detects sessions running longer than 4 hours and lets users retroactively stop at a preset offset or exact time.
- **Inline session editing** — Edit topic, date, start/end times, or trim forgotten trailing time with live validation.
- **History & trends** — Daily (14-day) and weekly (12-week) bar charts, streaks, daily averages, best day, longest session, and per-topic breakdown.
- **Offline-first multi-device sync** — Works offline via `localStorage` and a Service Worker; automatically syncs changes across devices using cursor-based incremental diffs.
- **Installable PWA** — Web App Manifest, Service Worker caching, and responsive light/dark adaptive UI.
- **Portable JSON backups** — Export, inspect, merge, or restore full tracking history at any time.
- **Self-contained authentication** — Username/password accounts with one-time recovery codes (no email service required).

---

## Architecture & Security Highlights

- **Password security**: Uses Node's built-in `crypto.scrypt` (`N=32768, r=8, p=1`) with per-password random salts, NFKC normalization, `crypto.timingSafeEqual`, and a precomputed dummy hash to prevent username-enumeration timing attacks.
- **Session management**: Cryptographically random 256-bit session tokens stored only as SHA-256 hashes in PostgreSQL, delivered via `HttpOnly`, `Secure`, `SameSite=Lax` cookies with sliding 30-day expiry. Password changes and account recovery automatically revoke other active sessions.
- **Defense in depth**: Strict Content Security Policy (`script-src 'self'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, HSTS, custom-header + `Origin`/`Host` CSRF validation, and input validation with prototype-pollution guards.
- **Stateless horizontal scaling**: Rate-limiting counters and session state live in PostgreSQL rather than in-memory maps, surviving restarts and working cleanly across multiple app instances.
- **Atomic sync writes**: `PUT /api/sync` uses a single PostgreSQL CTE (`WITH ... jsonb_to_recordset ... ON CONFLICT DO UPDATE`) to atomically increment the user's sync version cursor, upsert session records/tombstones, and update topic metadata.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Backend | Node.js 20+, Express 5 |
| Database | PostgreSQL (`pg`) |
| Frontend | Vanilla HTML5, CSS3 (adaptive light/dark), ES2022 JavaScript |
| Offline / PWA | Service Worker API, Web App Manifest, `localStorage` |

---

## Project Structure

```text
timetrack/
├── docs/                      # README screenshots
├── public/
│   ├── icons/                 # App & PWA icons (180px, 192px, 512px, maskable)
│   ├── app.js                 # Client state, UI rendering, offline sync & auth
│   ├── index.html             # Semantic application shell
│   ├── manifest.webmanifest   # PWA manifest
│   ├── styles.css             # Responsive light/dark theme styles
│   └── sw.js                  # Service Worker (network-first navigation, cache-first assets)
├── .env.example               # Environment variable template
├── .gitignore
├── LICENSE
├── package.json
└── server.js                  # Express API, auth, rate limiting & PostgreSQL schema
```

---

## Local Setup

### Prerequisites

- **Node.js 20+**
- **PostgreSQL 14+** (local install or Docker)

### 1. Clone and install dependencies

```bash
git clone https://github.com/puppen21/timetrack.git
cd timetrack
npm install
```

### 2. Start PostgreSQL

If you have Docker installed, you can spin up a local database in one command:

```bash
docker run --name timetrack-db \
  -e POSTGRES_DB=timetrack \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=postgres \
  -p 5432:5432 -d postgres:16
```

### 3. Run the server

Database tables and indexes are created automatically on startup.

**macOS / Linux:**

```bash
DATABASE_URL=postgres://postgres:postgres@localhost:5432/timetrack INSECURE_COOKIES=1 npm start
```

**Windows (PowerShell):**

```powershell
$env:DATABASE_URL="postgres://postgres:postgres@localhost:5432/timetrack"
$env:INSECURE_COOKIES="1"
npm start
```

Open **http://127.0.0.1:3000** in your browser.

> `INSECURE_COOKIES=1` disables the `Secure` cookie flag for local plain-HTTP testing only. Never enable it in production.

### Admin CLI

Issue a one-time temporary password for a user who lost both password and recovery codes:

```bash
npm run set-password -- <username>
```

---

## API Overview

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Health check (verifies PostgreSQL connectivity) |
| `POST` | `/api/register` | Public | Create account and generate 8 one-time recovery codes |
| `POST` | `/api/login` | Public | Authenticate and set session cookie |
| `POST` | `/api/recover` | Public | Reset password using a one-time recovery code |
| `GET` | `/api/me` | Required | Return authenticated username |
| `POST` | `/api/logout` | Required | Revoke current session cookie |
| `POST` | `/api/password` | Required | Update password and revoke other sessions |
| `POST` | `/api/recovery-codes` | Required | Regenerate one-time recovery codes |
| `POST` | `/api/account/delete` | Required | Permanently delete account and all user data |
| `GET` | `/api/changes?since=<ver>` | Required | Fetch sessions and metadata changed after cursor |
| `PUT` | `/api/sync` | Required | Atomically push session batches, deletions, and metadata |

---

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `DATABASE_URL` | — | PostgreSQL connection URI (alternative: `DB_*` or `PG*` variables) |
| `PGSSL` | unset | Set to `1` to enable TLS for the PostgreSQL connection |
| `HOST` | `127.0.0.1` | Bind address (`0.0.0.0` in containers/cloud hosts) |
| `PORT` | `3000` | HTTP port |
| `TRUST_PROXY` | unset | Set to `1` behind a reverse proxy for accurate IP rate limiting |
| `INSECURE_COOKIES` | unset | Set to `1` for local plain-HTTP testing only |
| `REGISTRATION` | `open` | Set to `closed` to disable new account sign-ups |
| `MAX_USERS` | `10000` | Maximum registered accounts allowed |
| `DB_POOL` | `5` | Max PostgreSQL pool connections per server instance |

---

## License

[MIT](LICENSE)
