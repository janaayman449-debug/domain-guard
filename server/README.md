# DomainGuard API

Production-oriented Node.js/Express backend for DomainGuard — multi-tenant domain expiry monitoring, real RDAP checks, renewals, notifications, scheduled jobs and reports.

This is **not** a mock API. Application data is stored in MongoDB, passwords are hashed with bcrypt, JWTs protect endpoints, domain expiry dates come from live RDAP registry responses, and all dashboard/report values are calculated from database records.

## Stack

- Node.js 18.17+ / Express 4
- MongoDB + Mongoose
- JWT authentication + bcryptjs
- Live RDAP via the IANA bootstrap registry (`data.iana.org/rdap/dns.json`)
- Node-Cron scheduled monitoring and alert sweeps
- Nodemailer SMTP email notifications
- Helmet, CORS, rate limiting, validation, input sanitization
- Node test runner + Supertest + MongoDB Memory Server (tests execute a real `mongod`)

## Features

- Real registration/login, JWT access tokens, bcrypt password hashing
- Super Admin, Agency Owner and Staff roles
- Hard tenant isolation by `workspaceId`; forged workspace IDs are ignored for tenant users
- Workspaces, users, clients, domains, monitoring checks, notifications and renewal records in MongoDB
- Domain CRUD, search, filters, sorting, pagination, client linking and manual expiry entry
- **Real RDAP monitoring:** expiry extraction, registrar, registry status, timeout/rate-limit/unsupported-TLD handling, confidence tracking and complete check history
- Dashboard statistics computed from current MongoDB records
- Real renewal workflow with enforced transitions, notes, status history and expiry updates
- In-app notifications with duplicate prevention and read/unread state
- SMTP email alerts for 30-day, 7-day and expired domains
- Cron jobs for monitoring and notification sweeps
- Database-backed CSV reports
- OpenAPI specification, Postman collection and automated integration tests

## Architecture

```text
server/
  src/
    config/        environment + MongoDB connection
    controllers/   HTTP-only request/response layer
    middleware/    auth, tenant scoping, validation, errors, rate limiting
    models/        User, Workspace, Client, Domain, MonitoringCheck,
                   Notification, RenewalRecord
    routes/        versionable route modules
    services/      business logic (auth, RDAP, monitoring, renewals, email,
                   notifications, dashboards, reports, admin)
    jobs/          Node-Cron jobs and job status tracking
    scripts/       secure seed script
    utils/         errors, pagination, serialization, status derivation, tokens
  docs/            OpenAPI + Postman collection + API reference
  tests/           integration and RDAP unit tests
```

## Prerequisites

- Node.js 18.17 or newer
- MongoDB 6/7/8 running locally, or a MongoDB Atlas connection string
- SMTP credentials only if you want email delivery. Email is never simulated; without SMTP the in-app notification persists and `emailStatus` is `not_configured`.

## Quick start

```powershell
cd D:\DomainGuard
npm install
Copy-Item server\.env.example server\.env
```

Edit `server/.env`:

- `MONGODB_URI` — local MongoDB or Atlas
- `JWT_SECRET` — at least 32 random characters
- `SUPER_ADMIN_EMAIL` / `SUPER_ADMIN_PASSWORD` — required by the seed script
- `CORS_ORIGINS` — Angular dev URL (`http://localhost:4200`) or production URL
- SMTP values if email delivery is required

Generate a strong JWT secret:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Seed the super admin and optional demo workspace data:

```powershell
npm run seed
# Destructive variant: keeps the super admin, replaces all tenant data
npm run seed:reset
```

Start the API:

```powershell
npm run dev:api
# or: npm run start:api
```

- API: `http://localhost:5000/api`
- Health: `http://localhost:5000/api/health`
- Docs: `http://localhost:5000/api/docs`
- OpenAPI JSON: `http://localhost:5000/api/docs/openapi.json`
- Postman collection: `docs/DomainGuard.postman_collection.json`
- Postman environment: `docs/postman_environment.json`

To use Postman, import both files, select the **DomainGuard Local** environment, and run **Auth > Login Owner** first. Its test script stores the JWT and workspace ID for the rest of the collection. Run **Create Client** before **Create Domain**; their test scripts store the returned IDs. Admin requests use the **Login Super Admin** token.

The current development `server/.env` uses:

| Role | Email | Password |
| --- | --- | --- |
| Super Admin | `super@domainguard.demo` | value of `SUPER_ADMIN_PASSWORD` |
| Agency Owner | `owner@northstar.demo` | value of `SEED_DEMO_PASSWORD` |
| Staff | `staff@northstar.demo` | value of `SEED_DEMO_PASSWORD` |
| Agency Owner (workspace 2) | `owner@cipherwave.demo` | value of `SEED_DEMO_PASSWORD` |

Demo domain expiry dates are intentionally stored as **manual/unverified** until a real RDAP check runs. Seed data is persisted in MongoDB; it is not used to hardcode API responses.

## Environment variables

See `server/.env.example` for the full production template.

| Variable | Purpose |
| --- | --- |
| `NODE_ENV`, `PORT`, `MONGODB_URI` | Server/database configuration |
| `JWT_SECRET`, `JWT_EXPIRES_IN`, `JWT_ISSUER`, `JWT_AUDIENCE` | JWT signing and verification |
| `CORS_ORIGINS` | Comma-separated allowed browser origins |
| `SUPER_ADMIN_*` | Secure seed credentials. Public registration cannot create super admins |
| `SEED_DEMO_DATA`, `SEED_DEMO_PASSWORD` | Optional demo records |
| `RDAP_BOOTSTRAP_URL`, `RDAP_FALLBACK_BASE_URL`, `RDAP_TIMEOUT_MS` | Live RDAP resolution |
| `MONITORING_CRON` | Monitoring schedule, default every 6 hours |
| `NOTIFICATIONS_CRON` | Alert sweep, default daily at 08:00 |
| `CRON_TIMEZONE`, `CRON_ENABLED` | Scheduler configuration |
| `MONITORING_BATCH_SIZE`, `MONITORING_CONCURRENCY` | Registry-friendly batching |
| `RATE_LIMIT_*` | Global/auth/monitoring limits |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Email delivery |
| `APP_BASE_URL` | Link used in email templates |
| `TRUST_PROXY` | Set `1` behind one reverse proxy, otherwise adjust |

## Authentication and roles

Send:

```http
Authorization: Bearer <jwt>
```

Roles:

- `super_admin` — platform administration, workspaces, all users, system health, platform reports, manual job runs
- `agency_owner` — full workspace administration, workspace settings, team management, destructive client/domain deletion
- `staff` — workspace client/domain/monitoring/renewal operations; cannot manage team, workspace settings or delete clients/domains

Public registration creates a new workspace and its `agency_owner`. Staff accounts are created by an agency owner (or super admin) through the team API. Super admins can only be created by the seed script.

### Super admin tenant access

Super admins do not have an implicit workspace. For tenant endpoints they must send:

```http
X-Workspace-Id: <workspace Mongo id>
```

A super admin without that header receives `400 WORKSPACE_REQUIRED`. Agency users cannot change workspace scope with query parameters or request bodies; their workspace is resolved from the authenticated user record.

## API response format

Success:

```json
{
  "success": true,
  "data": {},
  "meta": {
    "total": 42,
    "page": 1,
    "limit": 20,
    "pages": 3,
    "hasNextPage": true,
    "hasPreviousPage": false
  }
}
```

Failure:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Validation failed",
    "details": [{ "field": "email", "message": "A valid email is required" }]
  },
  "requestId": "..."
}
```

HTTP codes are meaningful: `201` create, `202` not used, `400` bad request, `401` unauthenticated, `403` forbidden/suspended, `404` not found or hidden by tenant isolation, `409` conflict/duplicate, `422` validation, `429` rate limited, `502/503` upstream RDAP failure, `500` unexpected.

## Endpoint summary

Full request/response details are in [`docs/API.md`](docs/API.md) and the OpenAPI file.

| Area | Endpoints |
| --- | --- |
| Health | `GET /api/health`, `GET /api/health/live` |
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `GET/PUT /api/auth/me`, `PUT /api/auth/password` |
| Workspace | `GET /api/workspace`, `PATCH /api/workspace` |
| Clients | `GET/POST /api/clients`, `GET/PUT/DELETE /api/clients/:id` |
| Domains | `GET/POST /api/domains`, `GET/PUT/DELETE /api/domains/:id`, `PATCH /api/domains/:id/expiry`, `POST /api/domains/:id/check`, `POST /api/domains/check-all`, `GET /api/domains/:id/checks` |
| Monitoring | `GET /api/monitoring/checks`, `POST /api/monitoring/check/:domainId` |
| Dashboard | `GET /api/dashboard/summary` |
| Renewals | `GET /api/renewals`, `PUT /api/renewals/:domainId`, `GET /api/renewals/:domainId/history`, `PATCH /api/renewals/:domainId/note` |
| Notifications | `GET /api/notifications`, `PUT /api/notifications/:id/read`, `PUT /api/notifications/read-all`, `DELETE /api/notifications/:id` |
| Reports | `GET /api/reports/domains`, `/expiring`, `/expired`, `/unknown`, `/renewals`, `/export/:type` |
| Team | `GET/POST /api/team`, `PUT/DELETE /api/team/:id` |
| Admin | overview, system health, platform reports, workspaces, users, manual job execution |

### Search, filters, sorting, pagination

Most list endpoints accept `page` and `limit` (max 100). Domain/client/team lists support `q` search.

Domains additionally support:

- `domainStatus=Active|Expiring Soon|Expired|Unknown` (comma-separated allowed)
- `monitoringStatus`, `renewalStatus`
- `clientId`
- `expiringWithinDays=30`
- `expired=true`, `unknownExpiry=true`, `hasExpiry=true|false`
- `sortBy=name|expirationDate|createdAt|updatedAt|lastCheckedAt|domainStatus|renewalStatus|registrar`
- `sortOrder=asc|desc`

## Real RDAP monitoring

`services/rdap.service.js` resolves the authoritative RDAP base URL from IANA's bootstrap registry and calls the registry over HTTPS. It extracts:

- expiration event date (only if the registry publishes a valid date)
- registrar name from vCard data
- registry domain status values
- HTTP status and RDAP URL

A check is persisted in `MonitoringCheck` with outcome `success`, `failed` or `no_expiry`, duration, source, confidence, error code, and HTTP status. `Domain.lastCheckedAt`, `lastCheckStatus`, `expirationDate`, `expirationSource` and `expiryConfidence` are updated.

Failure behavior:

| Condition | Result |
| --- | --- |
| RDAP timeout | `RDAP_TIMEOUT`, check failed, existing expiry preserved |
| Registry 429 | `RDAP_RATE_LIMITED`, check failed, no invented expiry |
| Unsupported TLD | `UNSUPPORTED_TLD`, check failed |
| Domain not found | `DOMAIN_NOT_FOUND`, check failed |
| Registry 5xx | `RDAP_UPSTREAM_ERROR` |
| No expiration event | outcome `no_expiry`, confidence `unknown` or `unverified` if a manual date exists |
| Manual date | source `manual`, confidence `unverified` until RDAP verifies it |
| Confirmed renewal | source `renewal`, confidence `verified` |

Single checks return `502` (or `503` for registry rate limiting) when the live check fails. The API does not return a fake `success: true` for a failed check; the persisted failure record is included in the error response.

### Scheduled monitoring

`MONITORING_CRON` defaults to `0 */6 * * *`. The job selects due domains, checks them with limited concurrency, persists every result and sends alerts. The notification job (`NOTIFICATIONS_CRON`) sweeps domains expiring within 30 days and creates threshold alerts. Both jobs are also exposed to super admins for operational verification:

- `POST /api/admin/jobs/monitoring` body `{ "limit": 50 }`
- `POST /api/admin/jobs/notifications`

## Notifications and email

Alerts are stored in MongoDB for every workspace:

- `expiry_30d` — 30 days before expiry
- `expiry_7d` — 7 days before expiry
- `expired` — after expiry
- `monitoring_failure` — RDAP failure or unavailable expiry data
- `system` — operational messages

A unique key (`workspace + type + domain + expiry date/day`) prevents duplicate notifications. Read/unread is stored with `readAt`.

Email uses Nodemailer. Configure:

```env
SMTP_HOST=smtp.your-provider.example
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=...
SMTP_PASS=...
EMAIL_FROM=DomainGuard <alerts@your-domain.example>
EMAIL_REPLY_TO=support@your-domain.example
APP_BASE_URL=https://your-frontend.example.com
```

If SMTP is not configured, notifications are still persisted and `emailStatus` is `not_configured`. The API **never claims an email was sent** when it was not. The only external credential needed for full email verification is an SMTP account; no provider-specific code is required because standard SMTP is used.

## Renewal workflow

Transitions are enforced server-side:

```text
Upcoming -> Client Notified -> Awaiting Approval -> Payment Pending -> Renewed
```

- No payments or domain purchases are faked.
- A `Renewed` transition requires `newExpirationDate`.
- The new date is saved to the domain only after confirmation.
- Every transition and note is written to `RenewalRecord` with the actor, note, old/new status and timestamp.
- `PATCH /api/renewals/:domainId/note` adds an operational note without changing status.

## Reports

Reports are generated from MongoDB with real filters and pagination:

- all domains
- expiring domains
- expired domains
- unknown expiry
- renewal status
- CSV download with escaped fields

`GET /api/reports/export/domains` and `/expiring`, `/expired`, `/unknown`, `/renewals` return `text/csv` with `Content-Disposition`.

## Security

- Helmet security headers
- Configurable CORS allowlist
- `express-rate-limit` global, auth and monitoring limits
- `express-validator` validation on writes and list parameters
- Deep input sanitization removes MongoDB operator/prototype keys
- bcrypt cost 12, password minimum length/complexity
- JWT issuer/audience verification
- Centralized error handling with request IDs
- Tenant scoping middleware on every workspace resource
- Super admin tenant access requires explicit verified workspace
- Secrets are read from environment variables; `.env` is ignored
- Body size limit 100kb
- Production startup requires a strong JWT secret and `MONGODB_URI`

## Testing

```powershell
npm run test:api
```

Current suite: **21 tests, 21 passing** (integration + RDAP unit tests).

It covers:

- registration, bcrypt storage, login, profile, password change, bad credentials
- client CRUD/search/update
- domain CRUD, normalization, status derivation, duplicate protection, manual expiry
- cross-workspace read/write isolation and forged workspace IDs
- role restrictions
- dashboard calculations against database records
- renewal transitions and expiry update
- duplicate-safe notifications/read state
- RDAP success, no-expiry, unsupported TLD, timeout, rate-limit and invalid-response handling
- admin jobs
- reports and CSV
- persistence after a database reconnect

The tests use `mongodb-memory-server`, which launches a real `mongod` binary. If you have a local MongoDB binary, the test helper auto-detects `server/.mongo/dist/**/mongod.exe`; otherwise MongoDB Memory Server downloads one. To point at a specific binary:

```powershell
$env:MONGOMS_SYSTEM_BINARY="C:\path\to\mongod.exe"
npm run test:api
```

### Live verification performed

Verified against a persistent MongoDB 7.0.14 process:

- server start and `/api/health` database connectivity
- seed reset with secure super admin
- all three role logins
- client create/read/update and domain create/read
- workspace isolation (cross-workspace 404, super-admin scoped access)
- dashboard counts matching MongoDB records
- real RDAP lookup for `example.com` (verified expiry from registry)
- monitoring history persisted
- notification sweep and in-app notifications (`emailStatus: not_configured` without SMTP)
- CSV export
- server restart followed by successful login and retrieval of the previously created records

Email delivery itself was **not** claimed as verified because no SMTP credentials were supplied. Add the SMTP environment variables and use `/api/admin/jobs/notifications` (or wait for the daily job) to verify delivery.

## Frontend integration

The Angular frontend calls the API through relative `/api` URLs. In development, `proxy.conf.json` forwards `/api` to `http://localhost:5000`, avoiding CORS and hardcoded hosts.

- Set CORS `CORS_ORIGINS=http://localhost:4200` when the frontend calls the API directly.
- Register/login and store the returned JWT; the frontend keeps only the session token in browser storage.
- Send `Authorization: Bearer <token>` on all protected requests.
- Agency users do not send a workspace scope; the server uses their JWT.
- Super admins calling tenant endpoints must send `X-Workspace-Id`. The admin UI uses the `/api/admin/*` platform endpoints instead.
- Application data is loaded from HTTP endpoints; there are no local mock repositories. The response envelope, pagination `meta`, domain `id`, `workspaceId`, `clientId`, status enums and monitoring fields are stable and documented.
- Customer-facing labels should continue to distinguish RDAP-verified dates from `expiryConfidence: unverified` manual dates.

## Production checklist

1. Use MongoDB Atlas or a secured MongoDB deployment with authentication and backups.
2. Set `NODE_ENV=production`, a 32+ character `JWT_SECRET`, and a restricted `CORS_ORIGINS`.
3. Run `npm run seed` once with a strong super-admin password, then set `SEED_DEMO_DATA=false`.
4. Configure SMTP and send a test notification.
5. Run behind HTTPS and set `TRUST_PROXY` correctly.
6. Keep `MONITORING_CONCURRENCY` modest to respect registry rate limits.
7. Monitor `/api/health` and the admin system-health endpoint.
8. Rotate JWT and SMTP secrets through your deployment secret manager.
