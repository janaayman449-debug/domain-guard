# DomainGuard API

Production-oriented Node.js/Express backend for DomainGuard — multi-tenant domain expiry monitoring, real RDAP checks, renewals, notifications, scheduled jobs and reports.

This is **not** a mock API. Application data is stored in MongoDB, passwords are hashed with bcrypt, JWTs protect endpoints, domain expiry dates come from live RDAP registry responses, and all dashboard/report values are calculated from database records.

## Stack

- Node.js `^22.22.3 || ^24.15.0 || >=26.0.0` / Express 4 (Angular CLI 22.2.6)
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
- **Real TLS certificate monitoring:** live handshakes on port 443, trust validation, expiry tracking, history, bulk scans and scheduled certificate sweeps
- **WhatsApp Cloud API alerts:** approved Meta templates, honest `not_configured`/`failed` delivery states and per-notification delivery records
- **Bulk CSV import:** quoted CSV parsing, existing-client matching, idempotent domain updates and per-row results
- **Read-only client share portal:** expiring and revocable 256-bit share links that expose only the client's domain portfolio and TLS/expiry states
- **Domain Intelligence:** bounded lookalike-domain generation, live RDAP/TLS verification, transparent risk evidence, persisted scan history, candidate filters/detail reports, previous-scan comparison and deduplicated notifications
- **Public domain tools:** anonymous RDAP domain search and ephemeral in-memory lookalike scans on the public landing page; rate limited, capped, SSRF-safe and never touching workspace data
- **Audit logging:** workspace-scoped and platform-wide activity trails for domain, client, renewal, team, sharing, import and system operations
- Cron jobs for monitoring, TLS and notification sweeps
- Database-backed CSV reports, including TLS risk reporting
- OpenAPI specification, Postman collection and automated integration tests

## Architecture

```text
server/
  src/
    config/        environment + MongoDB connection
    controllers/   HTTP-only request/response layer
    middleware/    auth, tenant scoping, validation, errors, rate limiting
    models/        User, Workspace, Client, Domain, MonitoringCheck, SslCheck,
                   Notification, RenewalRecord, ClientShare, AuditLog,
                   IntelligenceScan, IntelligenceCandidate
    routes/        versionable route modules
    services/      business logic (auth, RDAP, TLS, monitoring, renewals, email,
                   WhatsApp, notifications, import, sharing, audit, dashboards,
                   reports, admin, intelligence)
    jobs/          Node-Cron jobs and job status tracking
    scripts/       secure seed script
    utils/         errors, pagination, serialization, status derivation, tokens
  docs/            OpenAPI + Postman collection + API reference
  tests/           integration and RDAP unit tests
```

## Prerequisites

- Node.js `^22.22.3 || ^24.15.0 || >=26.0.0` (required by Angular CLI 22.2.6)
- MongoDB 6/7/8 running locally, or a MongoDB Atlas connection string
- SMTP credentials only if you want email delivery. Email is never simulated; without SMTP the in-app notification persists and `emailStatus` is `not_configured`.
- A Meta WhatsApp Cloud API access token, phone-number ID and approved template only if you want WhatsApp delivery. Without them, `whatsappStatus` is `not_configured`.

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
| `RATE_LIMIT_*`, `DELIVERY_RATE_LIMIT_MAX`, `INTELLIGENCE_RATE_LIMIT_MAX` | Global/auth/monitoring/test-delivery/intelligence limits |
| `INTELLIGENCE_MAX_CANDIDATES`, `INTELLIGENCE_HARD_CANDIDATE_LIMIT` | Candidate cap per scan and hard safety ceiling |
| `INTELLIGENCE_CONCURRENCY`, `INTELLIGENCE_TLS_CONCURRENCY` | RDAP and TLS lookup concurrency |
| `INTELLIGENCE_CACHE_TTL_MS`, `INTELLIGENCE_RDAP_TIMEOUT_MS`, `INTELLIGENCE_TLS_TIMEOUT_MS` | Caching and external lookup timeouts |
| `INTELLIGENCE_TLS_ENABLED`, `INTELLIGENCE_SCAN_STALE_MS` | TLS analysis toggle and stale-running-scan recovery |
| `INTELLIGENCE_TLDS`, `INTELLIGENCE_KEYWORDS` | Alternative TLD and suspicious keyword lists |
| `SSL_MONITORING_ENABLED`, `SSL_MONITORING_CRON`, `SSL_TIMEOUT_MS`, `SSL_MINIMUM_AGE_HOURS` | Real TLS certificate monitoring |
| `SSL_MONITORING_CONCURRENCY`, `SSL_MONITORING_BATCH_SIZE`, `SSL_RUN_ON_STARTUP` | TLS sweep sizing and startup behavior |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Email delivery |
| `WHATSAPP_ENABLED`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | Meta WhatsApp Cloud API delivery |
| `WHATSAPP_TEMPLATE_NAME`, `WHATSAPP_TEMPLATE_LANGUAGE`, `WHATSAPP_API_VERSION` | Approved WhatsApp template configuration |
| `APP_BASE_URL` | Frontend URL used in email links and generated client share links |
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

HTTP codes are meaningful: `201` create, `202` accepted for asynchronous intelligence scans, `400` bad request, `401` unauthenticated, `403` forbidden/suspended, `404` not found or hidden by tenant isolation, `409` conflict/duplicate, `422` validation, `429` rate limited, `502/503` upstream RDAP failure, `500` unexpected.

## Endpoint summary

Full request/response details are in [`docs/API.md`](docs/API.md) and the OpenAPI file.

| Area | Endpoints |
| --- | --- |
| Health | `GET /api/health`, `GET /api/health/live` |
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `GET/PUT /api/auth/me`, `PUT /api/auth/password` |
| Workspace | `GET /api/workspace`, `PATCH /api/workspace` |
| Clients | `GET/POST /api/clients`, `GET/PUT/DELETE /api/clients/:id` |
| Domains | `GET/POST /api/domains`, `GET/PUT/DELETE /api/domains/:id`, `PATCH /api/domains/:id/expiry`, `POST /api/domains/:id/check`, `POST /api/domains/check-all`, `GET /api/domains/:id/checks` |
| TLS | `POST /api/domains/:id/ssl-check`, `POST /api/domains/check-ssl-all`, `GET /api/domains/:id/ssl-checks` |
| Import | `POST /api/domains/import` with `{ "csv": "..." }` or `{ "rows": [...] }` |
| Monitoring | `GET /api/monitoring/checks`, `POST /api/monitoring/check/:domainId` |
| Dashboard | `GET /api/dashboard/summary` |
| Renewals | `GET /api/renewals`, `PUT /api/renewals/:domainId`, `GET /api/renewals/:domainId/history`, `PATCH /api/renewals/:domainId/note` |
| Notifications | `GET /api/notifications`, `PUT /api/notifications/:id/read`, `PUT /api/notifications/read-all`, `DELETE /api/notifications/:id` |
| Client sharing | `GET/POST /api/shares/clients/:clientId`, `DELETE /api/shares/:id`, public `GET /api/public/shares/:token` |
| Audit | `GET /api/audit-logs`, `GET /api/audit-logs/actions`, admin `GET /api/admin/audit-logs` |
| Reports | `GET /api/reports/domains`, `/expiring`, `/expired`, `/unknown`, `/ssl`, `/renewals`, `/export/:type` |
| Team | `GET/POST /api/team`, `PUT/DELETE /api/team/:id` |
| Intelligence | `POST /api/intelligence/scan`, `GET /api/intelligence/scans`, `GET /api/intelligence/scans/:id`, `POST /api/intelligence/scans/:id/rescan`, `GET /api/intelligence/scans/:id/candidates`, `GET /api/intelligence/candidates/:id` |
| Admin intelligence | `GET /api/admin/intelligence/scans`, `GET /api/admin/intelligence/scans/:id` |
| Admin | overview, system health, platform reports, workspaces, users, audit logs, manual monitoring/TLS/notification job execution |

### Search, filters, sorting, pagination

Most list endpoints accept `page` and `limit` (max 100). Domain/client/team lists support `q` search.

Domains additionally support:

- `domainStatus=Active|Expiring Soon|Expired|Unknown` (comma-separated allowed)
- `monitoringStatus`, `renewalStatus`
- `clientId`
- `expiringWithinDays=30`
- `expired=true`, `unknownExpiry=true`, `hasExpiry=true|false`
- `sslStatus=Valid|Expiring Soon|Expired|Invalid|Unreachable|Unknown` (comma-separated allowed)
- `sslExpiringWithinDays=30`
- `sortBy=name|expirationDate|createdAt|updatedAt|lastCheckedAt|domainStatus|renewalStatus|registrar|sslStatus|sslExpirationDate|lastSslCheckedAt`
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
- `POST /api/admin/jobs/ssl` body `{ "limit": 50 }`
- `POST /api/admin/jobs/notifications`

## Real TLS certificate monitoring

`services/ssl.service.js` performs a real `tls.connect()` handshake against port 443 for each domain. `rejectUnauthorized` is deliberately disabled so expired, self-signed, hostname-mismatched and otherwise untrusted certificates are still captured with their real certificate data instead of being hidden behind a generic connection error.

Every check stores an `SslCheck` record and updates the domain:

- `sslStatus`: `Valid`, `Expiring Soon`, `Expired`, `Invalid`, `Unreachable` or `Unknown`
- `sslExpirationDate`, issuer, subject, protocol and SHA-256 fingerprint
- `lastSslCheckedAt`, `lastSslMessage` and `lastSslErrorCode`

Status rules:

| Condition | Status |
| --- | --- |
| Certificate expiry is in the past | `Expired` (takes precedence over trust state) |
| Trust validation failed but the certificate is still current | `Invalid` |
| Expires within 30 days | `Expiring Soon` |
| Trusted with more than 30 days remaining | `Valid` |
| Handshake/connection failure | `Unreachable`, with an explicit error code |
| No certificate presented | `Unreachable`/`SSL_NO_CERTIFICATE` |

No expiry date is invented. The scheduler is controlled by `SSL_MONITORING_CRON` (default every 12 hours) and skips domains checked within `SSL_MINIMUM_AGE_HOURS`.

Endpoints:

- `POST /api/domains/:id/ssl-check` — one live handshake
- `POST /api/domains/check-ssl-all` — workspace bulk sweep (up to 500)
- `GET /api/domains/:id/ssl-checks` — certificate history
- `GET /api/domains/:id` — includes `recentSslChecks`

## Domain Intelligence

Domain Intelligence scans are asynchronous and tenant-scoped. `POST /api/intelligence/scan` accepts `{ "domain": "example.com", "maxCandidates": 30, "includeTls": true }`, persists the scan and candidates, starts background verification and returns `202` with the queued scan. A second request for the same workspace/domain while the first scan is queued or running returns the existing scan with `duplicate: true` instead of starting another. Stale running scans are marked failed after `INTELLIGENCE_SCAN_STALE_MS`.

Candidate generation is bounded and deterministic. It covers substitution, omission, addition, transposition, homoglyph/IDN, alternative TLDs and keyword/hyphenation variants. External checks reuse the existing RDAP and TLS services, are cached for `INTELLIGENCE_CACHE_TTL_MS`, run with controlled concurrency, and use explicit timeouts. The scanner never treats an RDAP failure as proof of availability and never invents an expiration date.

Risk assessment is transparent: the persisted record includes a score, reasons, evidence and a classification (`Potential Lookalike`, `Suspicious`, `Registered`, `Unregistered`, `Unknown`, `No Evidence of Malicious Activity`). Registration, similarity or a valid TLS certificate alone cannot produce a High risk result. Candidate reports include the raw RDAP status/message, TLS status/issuer/expiry and detection reasons.

The Angular page is `/app/intelligence`; the **System Overview** page also exposes a scanner. The page supports live progress polling, scan history, filters, pagination, candidate detail reports, previous-scan comparison and CSV export. Intelligence notifications use the existing notification and delivery pipeline with unique keys; missing SMTP/WhatsApp configuration remains `not_configured`.

## Bulk CSV import

`POST /api/domains/import` accepts either a CSV string or pre-parsed rows:

```json
{ "csv": "domain,clientName,clientCompany,clientEmail,registrar,expirationDate,renewalStatus,notes\nexample.com,Ada Lovelace,Analytical Engines,ada@example.com,Example Registrar,2027-12-31,Upcoming," }
```

The parser supports BOM, CRLF, quoted fields, escaped quotes and header aliases. Existing clients are matched by ID, email, then name/company; a missing client is created when enough fields are supplied. Domains are matched by `workspaceId + normalized domain name`, so a repeated import updates existing records instead of duplicating them. Manual expiry dates are stored as `manual`/`unverified` until a live RDAP check confirms them. Every row returns `created`, `updated` or `failed` with a message.

## Read-only client sharing

`POST /api/shares/clients/:clientId` creates a random 256-bit token with a 1–365 day expiry. The public page is `GET /api/public/shares/:token` and exposes only:

- workspace display name
- client name, company, email and phone
- the client's domain names, registrar, expiry state, verification state and TLS status

Internal notes, renewal workflow details, actor records and workspace settings are never returned. Owners/staff can list and revoke links with `GET /api/shares/clients/:clientId` and `DELETE /api/shares/:id`. Revoked or expired tokens return `404 SHARE_UNAVAILABLE`. The Angular public route is `/share/:token`.

## Audit logging

`services/audit.service.js` writes an `AuditLog` record for workspace, client, domain, import, renewal, team, sharing, job and report operations. Records include actor, role, action, entity, description, metadata, IP, user agent and timestamp.

- Tenant users see only their own workspace trail at `GET /api/audit-logs`.
- Platform admins can query every workspace at `GET /api/admin/audit-logs`.
- `GET /api/audit-logs/actions` returns the supported action list.
- Audit writes are best-effort: a logging failure is recorded in the server log and never breaks the audited operation.

## Notifications, email and WhatsApp

Alerts are stored in MongoDB for every workspace:

- `expiry_30d` — 30 days before expiry
- `expiry_7d` — 7 days before expiry
- `expired` — after expiry
- `ssl_30d` / `ssl_7d` — certificate expiry thresholds
- `ssl_expired` — expired certificate
- `ssl_invalid` — untrusted certificate
- `ssl_unreachable` — failed TLS handshake
- `monitoring_failure` — RDAP failure or unavailable expiry data
- `intelligence_registered` / `intelligence_high_risk` / `intelligence_registration_change` - lookalike findings
- `intelligence_expiry` - the scanned original domain is near expiry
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

WhatsApp uses the Meta WhatsApp Cloud API with an approved template. Configure:

```env
WHATSAPP_ENABLED=true
WHATSAPP_PROVIDER=meta
WHATSAPP_ACCESS_TOKEN=...
WHATSAPP_PHONE_NUMBER_ID=...
WHATSAPP_API_VERSION=v20.0
WHATSAPP_TEMPLATE_NAME=domainguard_alert
WHATSAPP_TEMPLATE_LANGUAGE=en_US
```

The template body must contain exactly four text parameters, in this order:

1. workspace name
2. alert title
3. domain name
4. alert message

Each notification stores `whatsappStatus`, `whatsappError`, `whatsappRecipients`, `whatsappSentAt` and `whatsappMessageId` independently from email delivery. A missing token, phone-number ID, template, or a workspace number that is not in international format produces `not_configured`; it never produces a fake success. Workspace alert channel preferences are managed through `PATCH /api/workspace` and are respected before any provider call is made.

Agency owners can verify both channels from Settings with **Send Test Alert** or directly through `POST /api/notifications/test`. The endpoint stores a real `system` notification in the Alerts Center, attempts email and WhatsApp using the saved workspace settings, and returns `emailStatus`, `whatsappStatus`, and any provider errors. Without credentials it reports `not_configured`; it never simulates delivery. The test endpoint is limited by `DELIVERY_RATE_LIMIT_MAX` (default 10 per `RATE_LIMIT_WINDOW_MS`).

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
- TLS risk status
- renewal status
- CSV download with escaped fields

`GET /api/reports/export/domains`, `/expiring`, `/expired`, `/unknown`, `/ssl`, `/renewals` and `/all` return `text/csv` with `Content-Disposition`.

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
- JSON/urlencoded body limit is 1 MB so CSV imports remain bounded; rows are capped at 1000 and CSV text at 900 KB
- Share links use random 256-bit tokens, can expire, can be revoked, expose only client-safe fields and are rate limited by the global API limiter
- Production startup requires a strong JWT secret and `MONGODB_URI`
- Intelligence scans/candidates are always read through the authenticated workspace; the frontend cannot supply a trusted workspace ID
- Candidate generation is capped, external lookups are cached/time-limited/concurrency-limited, and duplicate running scans are rejected
- TLS checks resolve hostnames and refuse loopback, private, link-local, CGNAT, multicast and cloud metadata addresses (`SSL_BLOCKED_ADDRESS`) to prevent SSRF

## Testing

```powershell
npm run test:api
```

Current suite: **75 tests, 75 passing** (integration, RDAP, TLS, intelligence, public tools, WhatsApp, CSV and audit tests).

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
- TLS status derivation, recent-expiry precedence, unreachable input and message accuracy
- WhatsApp number normalization and honest `not_configured` delivery states for WhatsApp and email
- CSV parsing with BOM, CRLF, quoted commas and escaped quotes
- bulk import idempotency, client creation, manual/unverified expiry storage and audit records
- secure client share creation, public read-only payload, tenant isolation and revocation
- tenant-scoped and platform-admin audit queries
- reports and CSV
- persistence after a database reconnect
- Domain Intelligence candidate generation, IDN normalization, risk transparency, duplicate protection, workspace isolation, partial RDAP failures and admin scan access

Domain Intelligence tests use injected RDAP fetch and TLS connector providers, so they never call live external networks. The remaining suite uses `mongodb-memory-server`, which launches a real `mongod` binary. If you have a local MongoDB binary, the test helper auto-detects `server/.mongo/dist/**/mongod.exe`; otherwise MongoDB Memory Server downloads one. To point at a specific binary:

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
- Domain Intelligence is available at `/app/intelligence` for agency owners and staff.
- The public landing page exposes anonymous **Domain Search** and **Lookalike Scanner** tools backed by `/api/public/*`. Public scans are ephemeral (in-memory, TTL, UUID-only access) and never appear in workspace scan history.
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
5. Configure the Meta WhatsApp token, phone-number ID and approved four-parameter template, then verify delivery against a real workspace number.
6. Run behind HTTPS and set `TRUST_PROXY` correctly.
7. Keep `MONITORING_CONCURRENCY` and `SSL_MONITORING_CONCURRENCY` modest to respect registry and target-server limits.
8. Monitor `/api/health` and the admin system-health endpoint, including TLS and WhatsApp configuration state.
9. Rotate JWT, SMTP and WhatsApp secrets through your deployment secret manager.
