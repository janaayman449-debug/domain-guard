# DomainGuard API Reference

Base URL: `http://localhost:5000/api`

All authenticated requests use:

```http
Authorization: Bearer <jwt>
```

Tenant users are automatically scoped to their own workspace. Super admins must add `X-Workspace-Id: <workspaceId>` for tenant endpoints.

## Response conventions

- Success: `{ "success": true, "data": ..., "meta": ... }`
- Error: `{ "success": false, "error": { "code", "message", "details?" }, "requestId" }`
- List endpoints support `page` and `limit`; `meta` contains total/page/limit/pages/hasNextPage/hasPreviousPage.
- Dates are ISO 8601 strings in JSON.
- Mongo IDs are returned as `id`.

## Health

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/health` | none | MongoDB ping, latency, uptime |
| GET | `/health/live` | none | Process liveness only |

## Authentication

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| POST | `/auth/register` | none | Creates a workspace and its agency owner |
| POST | `/auth/login` | none | Returns JWT, user and workspace |
| GET | `/auth/me` | JWT | Current user + workspace |
| PUT | `/auth/me` | JWT | Update own name/email |
| PUT | `/auth/password` | JWT | Change password with current-password verification |

### Register

```json
{
  "name": "Avery Cole",
  "email": "owner@agency.example",
  "password": "StrongPass123!",
  "workspaceName": "Northstar Digital",
  "companyEmail": "ops@agency.example"
}
```

Response `201`:

```json
{
  "success": true,
  "data": {
    "token": "eyJ...",
    "user": { "id": "...", "name": "Avery Cole", "role": "agency_owner", "workspaceId": "..." },
    "workspace": { "id": "...", "name": "Northstar Digital", "status": "Active" }
  }
}
```

Public registration never accepts a role or super-admin flag. Staff accounts are created by an owner through `/team`; super admins are created only by the seed script.

### Login

```json
{ "email": "owner@agency.example", "password": "StrongPass123!" }
```

Errors: `401 INVALID_CREDENTIALS`, `403 INACTIVE_ACCOUNT`, `403 WORKSPACE_SUSPENDED`.

## Workspace

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/workspace` | JWT | Current workspace + domain/client counts |
| PATCH | `/workspace` | owner | Update name/ownerName/email, `whatsappNumber`, `emailNotificationsEnabled`, `whatsappNotificationsEnabled` |

## Clients

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/clients` | JWT | Paginated list; `q` searches name/company/email/phone |
| POST | `/clients` | owner/staff | Create client |
| GET | `/clients/:id` | JWT | Client + its domains |
| PUT | `/clients/:id` | owner/staff | Update fields |
| DELETE | `/clients/:id` | owner | Delete empty client. Returns `409 CLIENT_HAS_DOMAINS` if linked; `?cascade=true` deletes linked records |

Create:

```json
{
  "name": "Lena Ortiz",
  "company": "Ortiz Commerce",
  "email": "lena@ortiz.example",
  "phone": "+1 415 555 0142",
  "notes": "Priority renewals"
}
```

## Domains

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/domains` | JWT | Paginated list with search/filter/sort |
| POST | `/domains` | owner/staff | Create and link to a client |
| GET | `/domains/:id` | JWT | Domain + 10 recent checks + renewal history |
| PUT | `/domains/:id` | owner/staff | Update fields |
| PATCH | `/domains/:id/expiry` | owner/staff | Manual expiry entry |
| POST | `/domains/:id/check` | owner/staff | Run one real RDAP check |
| POST | `/domains/check-all` | owner/staff | Bulk RDAP checks (up to 500, rate limited) |
| GET | `/domains/:id/checks` | JWT | Monitoring history |
| POST | `/domains/:id/ssl-check` | owner/staff | Run one real TLS handshake |
| POST | `/domains/check-ssl-all` | owner/staff | Bulk TLS sweep (up to 500, rate limited) |
| GET | `/domains/:id/ssl-checks` | JWT | TLS certificate history |
| POST | `/domains/import` | owner/staff | Bulk CSV/row import |
| DELETE | `/domains/:id` | owner | Delete domain and related checks/notifications/renewal records |

List query parameters:

- `q`
- `domainStatus` (comma-separated)
- `monitoringStatus`
- `renewalStatus`
- `clientId`
- `expiringWithinDays`
- `expired=true`
- `unknownExpiry=true`
- `hasExpiry=true|false`
- `sslStatus` (comma-separated)
- `sslExpiringWithinDays`
- `sortBy`, `sortOrder`
- `page`, `limit`

Create:

```json
{
  "name": "example.com",
  "clientId": "66...",
  "registrar": "Manual registrar",
  "expirationDate": "2027-08-13T04:00:00.000Z",
  "renewalStatus": "Upcoming",
  "renewalNotes": "Initial record"
}
```

A domain can be created without an expiry; it remains `Unknown` until RDAP verifies it or a user manually enters a date.

Manual expiry:

```json
{ "expirationDate": "2027-08-13T04:00:00.000Z" }
```

Manual entries are stored with `expirationSource: "manual"`, `expiryConfidence: "unverified"` and `verificationStatus: "Unverified"`. The API does not represent manual dates as RDAP-verified.

### Monitoring check response

Success (`200`):

```json
{
  "success": true,
  "data": {
    "domain": {
      "id": "...",
      "name": "example.com",
      "expirationDate": "2027-08-13T04:00:00.000Z",
      "expirationSource": "rdap",
      "expiryConfidence": "verified",
      "domainStatus": "Active",
      "monitoringStatus": "Healthy",
      "lastCheckedAt": "...",
      "registrar": "RESERVED-Internet Assigned Numbers Authority"
    },
    "check": {
      "outcome": "success",
      "source": "rdap",
      "httpStatus": 200,
      "rdapUrl": "https://rdap.verisign.com/com/v1/domain/example.com",
      "durationMs": 120
    },
    "outcome": "success",
    "message": "RDAP check completed and expiration date was verified."
  }
}
```

Failure (`502` / `503`):

```json
{
  "success": false,
  "error": {
    "code": "RDAP_RATE_LIMITED",
    "message": "RDAP server rate limit reached. The domain was not checked."
  },
  "data": {
    "outcome": "failed",
    "check": { "outcome": "failed", "errorCode": "RDAP_RATE_LIMITED" },
    "domain": { "expirationDate": null }
  }
}
```

Possible codes: `RDAP_TIMEOUT`, `RDAP_UNREACHABLE`, `RDAP_RATE_LIMITED`, `RDAP_UPSTREAM_ERROR`, `RDAP_HTTP_ERROR`, `DOMAIN_NOT_FOUND`, `UNSUPPORTED_TLD`, `INVALID_RDAP_RESPONSE`, `NO_EXPIRATION_EVENT` (outcome `no_expiry`).

### TLS certificate check

`POST /domains/:id/ssl-check` performs a real `tls.connect()` handshake against port 443. It returns `200` even when the certificate is expired, untrusted or the host is unreachable; the individual TLS state carries the result:

```json
{
  "success": true,
  "data": {
    "domain": {
      "sslStatus": "Expiring Soon",
      "sslExpirationDate": "2026-12-20T00:00:00.000Z",
      "sslIssuer": "Example CA",
      "lastSslCheckedAt": "...",
      "lastSslMessage": "TLS certificate expires in 24 day(s)."
    },
    "check": {
      "status": "Expiring Soon",
      "outcome": "expiring",
      "authorized": true,
      "protocol": "TLSv1.3",
      "daysRemaining": 24
    },
    "status": "Expiring Soon",
    "outcome": "expiring",
    "message": "..."
  }
}
```

Statuses: `Valid`, `Expiring Soon` (≤30 days), `Expired`, `Invalid` (current but untrusted), `Unreachable`, `Unknown`. Expiry always takes precedence over trust state. Error codes include `SSL_EXPIRED`, `SSL_UNTRUSTED`, `SSL_EXPIRING_SOON`, `SSL_TIMEOUT`, `SSL_CONNECTION_FAILED`, `SSL_CONNECTION_CLOSED`, `SSL_NO_CERTIFICATE`, `SSL_INVALID_DOMAIN` and `SSL_CERTIFICATE_PARSE_FAILED`. The API never invents a certificate date.

`POST /domains/check-ssl-all` response:

```json
{
  "success": true,
  "data": {
    "checked": 12,
    "valid": 8,
    "expiring": 2,
    "expired": 0,
    "invalid": 1,
    "unreachable": 1,
    "unknown": 0,
    "results": [
      { "domainId": "...", "name": "example.com", "status": "Valid", "outcome": "valid" }
    ]
  }
}
```

### Bulk import

`POST /domains/import` with either `{ "csv": "..." }` or `{ "rows": [{ "domain": "...", ... }] }`.

Accepted headers: `domain` (or `name`), `clientId`, `clientName` (or `client`), `clientCompany` (or `company`), `clientEmail` (or `email`), `registrar`, `expirationDate` (or `expiry`/`expiryDate`), `renewalStatus`, `notes` (or `renewalNotes`).

Response `201`:

```json
{
  "success": true,
  "data": {
    "summary": { "total": 2, "created": 1, "updated": 1, "failed": 0, "createdClients": 1 },
    "results": [
      { "row": 2, "name": "example.com", "status": "created", "message": "Domain created." }
    ]
  }
}
```

Limits: 1000 rows and 900 KB CSV text. Existing domains are matched by workspace + normalized name; existing clients by ID, email, then name/company. Imported manual dates are `manual`/`unverified`.

## Domain Intelligence

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| POST | `/intelligence/scan` | owner/staff | Queue a lookalike-domain scan (returns `202`) |
| GET | `/intelligence/scans` | JWT | Paginated scan history; filters `status`, `domain`, `q` |
| GET | `/intelligence/scans/:id` | JWT | Scan + original-domain report |
| POST | `/intelligence/scans/:id/rescan` | owner/staff | Queue a fresh scan from a previous one |
| GET | `/intelligence/scans/:id/candidates` | JWT | Paginated candidate report; `filter`, `q`, `page`, `limit` |
| GET | `/intelligence/candidates/:id` | JWT | Candidate detection, RDAP, TLS and risk evidence |

Start a scan:

```json
{
  "domain": "example.com",
  "maxCandidates": 30,
  "includeTls": true
}
```

Response `202`:

```json
{
  "success": true,
  "data": {
    "scan": {
      "id": "...",
      "domain": "example.com",
      "status": "queued",
      "progress": { "total": 31, "completed": 0, "rdapCompleted": 0, "tlsCompleted": 0 },
      "counts": { "candidates": 30, "registered": 0, "unregistered": 0, "highRisk": 0, "suspicious": 0, "unknown": 0 },
      "options": { "maxCandidates": 30, "includeTls": true }
    },
    "duplicate": false
  }
}
```

If the same workspace already has a queued/running scan for the same domain, the API returns `200` with the existing scan and `"duplicate": true` instead of starting another. Stale running scans are marked failed after `INTELLIGENCE_SCAN_STALE_MS`.

Scan statuses: `queued`, `running`, `completed`, `partial`, `failed`. Poll `GET /intelligence/scans/:id` until a terminal status, then load candidates. `progress.completed` and `progress.total` include the original-domain lookup; `rdapCompleted` and `tlsCompleted` expose the verification phases.

Candidate filters: `registered`, `unregistered`, `high-similarity`, `high-risk`, `suspicious`.

Candidate records include:

- `domain` (ASCII/Punycode) and `unicodeDomain` for display
- `similarityScore` and `similarityBand` (`High`/`Medium`/`Low`)
- `techniques` and `detectionReasons`
- `registrationStatus`: `Registered`, `Unregistered`, `Unknown`, `Unsupported TLD`, `Rate Limited` or `Lookup Failed`
- RDAP `registrar`, `creationDate`, `expirationDate`, `daysRemaining`, raw `rdap.status`, `rdap.errorCode`, `rdap.message`
- TLS `tls.status`, issuer, expiry, authorization and error evidence
- `risk.level` (`Low`/`Medium`/`High`/`Unknown`), `risk.score`, `risk.reasons`, `risk.evidence` and `risk.classification`

Creation and expiration dates come from RDAP `registration` and `expiration` events. If the registry does not publish an event, the field stays `null`; it is never inferred.

TLS checks resolve the target hostname and reject loopback, private, link-local, CGNAT, multicast and cloud metadata addresses before connecting (`SSL_BLOCKED_ADDRESS`). A scan can never reach internal services through DNS rebinding.

A definitive RDAP `DOMAIN_NOT_FOUND` is the only path to `Unregistered`. Timeouts, rate limits, unsupported TLDs and upstream errors remain `Unknown`/`Rate Limited`/`Unsupported TLD`/`Lookup Failed`; they are never treated as proof that a domain is available, and no expiration date is invented.

Risk classification distinguishes `Potential Lookalike`, `Suspicious`, `Registered`, `Unregistered`, `Unknown` and `No Evidence of Malicious Activity` (low-risk evidence). Registration, similarity or a valid certificate alone cannot produce a `High` risk result.

Intelligence notifications use the existing notification store and delivery pipeline. Unique keys prevent duplicate alerts. If SMTP or WhatsApp is not configured, the delivery status remains `not_configured` and is never reported as sent.

Intelligence endpoints use a dedicated rate limit (`INTELLIGENCE_RATE_LIMIT_MAX`). Candidate generation, concurrency, timeouts, caching, TLD/keyword lists and TLS analysis are configurable through the `INTELLIGENCE_*` variables in `server/.env.example`.

Super admins can inspect platform scans through:

| Method | Path | Description |
| --- | --- | --- |
| GET | `/admin/intelligence/scans` | Paginated cross-workspace scans; optional `workspaceId` |
| GET | `/admin/intelligence/scans/:id` | Any scan by id |
| GET | `/admin/intelligence/scans/:id/candidates` | Candidate evidence for any scan; `filter`, `q`, `page`, `limit` |

## Public domain tools

These endpoints back the Domain Search and Lookalike Scanner panels on the public landing page. They require no authentication and never expose workspace, client or scan-history data.

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/public/domain-lookup?domain=example.com` | none | Live RDAP registration facts |
| POST | `/public/intelligence/scan` | none | Starts an ephemeral lookalike scan (`202`) |
| GET | `/public/intelligence/scans/:id` | none | Polls that scan; returns candidate evidence |

Domain Search reuses the same IANA-bootstrap RDAP verifier as the authenticated product. The response contains `domain`, `unicodeDomain`, `registrationStatus`, `verificationStatus`, `verified`, `registrar`, `creationDate`, `expirationDate`, `daysRemaining`, `domainStatuses` (raw RDAP status values), `rdapStatus`, `rdapMessage`, `checkedAt` and `rdapUrl`. When RDAP cannot confirm the registration, `verified` is `false`, `expirationDate` is `null` and the message states why. Nothing is inferred.

Lookalike scans reuse the existing candidate generator, RDAP verifier, TLS handshake and risk engine. Request body:

```json
{
  "domain": "example.com",
  "maxCandidates": 12,
  "includeTls": true
}
```

`maxCandidates` is clamped to `PUBLIC_INTELLIGENCE_MAX_CANDIDATES` (default 12, hard cap 20). The scan runs in the background and returns `202` with `data.scan.id`, a random UUID. Poll `GET /public/intelligence/scans/:id` until `status` is `completed`, `partial` or `failed`; the response includes `scan` plus a `candidates` array with detection reasons, RDAP registration/registrar/expiration, TLS status and expiry, and the transparent `risk` assessment. TLS checks for candidates are capped by `PUBLIC_INTELLIGENCE_TLS_CHECK_LIMIT` and always run through the SSRF-hardened resolver.

Public scans are **ephemeral**: they are held in memory for `PUBLIC_INTELLIGENCE_JOB_TTL_MS` (default 15 minutes), are not written to `IntelligenceScan`/`IntelligenceCandidate`, never appear in workspace history, and expire automatically. A random UUID is the only access path; unknown or expired ids return `404`. Up to `PUBLIC_INTELLIGENCE_MAX_ACTIVE_JOBS` scans may run at once; beyond that the API returns `503 PUBLIC_SCANNER_BUSY`.

Rate limits are separate from authenticated traffic: `PUBLIC_LOOKUP_RATE_LIMIT_MAX` (default 40 per window) for domain lookup and `PUBLIC_SCAN_RATE_LIMIT_MAX` (default 8 per window) for scans. Public scans never create notifications or audit entries and cannot read agency data.

## Monitoring

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/monitoring/checks` | JWT | Workspace checks; filters `domainId`, `outcome`, page/limit |
| POST | `/monitoring/check/:domainId` | JWT | Real RDAP check |

Check fields: `outcome`, `source`, `rdapUrl`, `httpStatus`, `registrar`, `expirationDate`, `confidence`, `errorCode`, `message`, `durationMs`, `checkedBy`, `trigger`, `checkedAt`.

## Dashboard

`GET /dashboard/summary`

Returns values calculated from MongoDB:

- totalDomains, totalClients
- expiringDomains (next 30 days)
- expiredDomains
- unknownExpiry
- activeDomains, healthyDomains, monitoringFailed
- unreadNotifications
- renewals by status
- recentMonitoring (last 10 checks with domain names)
- upcomingExpirations with daysRemaining and client
- workspace

## Renewals

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/renewals` | JWT | Paginated domains + latest renewal record, actual status counts |
| PUT | `/renewals/:domainId` | JWT | Advance workflow status |
| GET | `/renewals/:domainId/history` | JWT | Domain + full status history |
| PATCH | `/renewals/:domainId/note` | JWT | Add a note without status change |

Transition:

```json
{
  "status": "Renewed",
  "note": "Payment confirmed by client",
  "newExpirationDate": "2027-08-13T04:00:00.000Z"
}
```

Allowed flow:

```text
Upcoming -> Client Notified -> Awaiting Approval -> Payment Pending -> Renewed
```

`newExpirationDate` is required for `Renewed` and must be later than the current expiry. No payment processing or domain purchase is performed.

## Notifications

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/notifications` | JWT | Paginated notifications; `unread=true` |
| POST | `/notifications/test` | agency owner | Create and attempt a real test alert through email and WhatsApp |
| PUT | `/notifications/:id/read` | JWT | Mark one read |
| PUT | `/notifications/read-all` | JWT | Mark all read |
| DELETE | `/notifications/:id` | JWT | Delete one |

Types: `expiry_30d`, `expiry_7d`, `expired`, `ssl_30d`, `ssl_7d`, `ssl_expired`, `ssl_invalid`, `ssl_unreachable`, `monitoring_failure`, `system`.

Delivery state per notification is stored independently for each channel:

- `emailStatus`, `emailSentAt`, `emailError`, `emailRecipients`
- `whatsappStatus`, `whatsappSentAt`, `whatsappError`, `whatsappRecipients`, `whatsappMessageId`

States: `pending`, `sent`, `failed`, `not_configured`. A missing SMTP or WhatsApp configuration produces `not_configured`; it never reports a simulated success. Duplicate keys prevent repeat alerts for the same domain/threshold/day.

`POST /notifications/test` stores a `system` notification in the Alerts Center and attempts both channels using the workspace's saved number and channel toggles. The response includes `emailStatus`, `whatsappStatus`, and the channel errors. With no provider credentials it returns `not_configured`; it does not simulate delivery. The endpoint is owner-only and rate-limited by `DELIVERY_RATE_LIMIT_MAX`.

## Client sharing

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/shares/clients/:clientId` | JWT | List recent share links for a client |
| POST | `/shares/clients/:clientId` | owner/staff | Create a read-only share link |
| DELETE | `/shares/:id` | owner/staff | Revoke a share link |
| GET | `/public/shares/:token` | none | Public read-only client portfolio |

Create:

```json
{ "expiresInDays": 30 }
```

Response `201`:

```json
{
  "success": true,
  "data": {
    "share": {
      "id": "...",
      "clientId": "...",
      "token": "64-hex-character-token",
      "url": "https://app.example.com/share/64-hex-character-token",
      "active": true,
      "expiresAt": "2026-12-26T00:00:00.000Z",
      "revokedAt": null,
      "lastViewedAt": null,
      "viewCount": 0
    }
  }
}
```

The public payload contains `workspace` (name/ownerName), `client` (name/company/email/phone), and safe domain rows (`name`, `registrar`, `expirationDate`, `daysRemaining`, statuses, verification label, TLS status/expiry). Internal notes, renewal workflow, actor records and workspace settings are excluded. Revoked/expired tokens return `404 SHARE_UNAVAILABLE`. Tokens expire after 1–365 days (default 30).

## Audit logs

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/audit-logs` | JWT | Workspace-scoped audit trail |
| GET | `/audit-logs/actions` | JWT | Supported action names |
| GET | `/admin/audit-logs` | super admin | Cross-workspace audit trail |

Query parameters: `page`, `limit` (max 200), `q`, `action`, `entityType`, `actorId`, `from`, `to`, and `workspaceId` for platform admins. Each entry contains actor name/email/role, action, entity type/id/label, description, metadata, IP, user agent and timestamp. Audit writes are best-effort and never fail the original operation.

## Reports

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/reports/domains` | JWT | All domains |
| GET | `/reports/expiring` | JWT | Expiring in next 30 days |
| GET | `/reports/expired` | JWT | Expired |
| GET | `/reports/unknown` | JWT | Unknown expiry |
| GET | `/reports/ssl` | JWT | TLS risk report |
| GET | `/reports/renewals` | JWT | Renewal status report + latest records |
| GET | `/reports/export/domains` | JWT | CSV all domains |
| GET | `/reports/export/expiring` | JWT | CSV expiring |
| GET | `/reports/export/expired` | JWT | CSV expired |
| GET | `/reports/export/unknown` | JWT | CSV unknown |
| GET | `/reports/export/ssl` | JWT | CSV TLS risk |
| GET | `/reports/export/renewals` | JWT | CSV renewal report |

Report rows include domain, client/company/email, registrar, expiration date, days remaining, statuses, confidence, last check and TLS status/expiry. CSV is generated with RFC-style escaping.

## Team

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/team` | JWT | Workspace users; `q`, role/status filters |
| POST | `/team` | owner/super admin | Create staff/owner account; sets mustChangePassword |
| PUT | `/team/:id` | owner/super admin | Update name/role/status |
| DELETE | `/team/:id` | owner/super admin | Deactivate member (preserves audit history) |

Super admins need `X-Workspace-Id`.

## Admin (Super Admin only)

| Method | Path | Description |
| --- | --- | --- |
| GET | `/admin/overview` | Platform counts from MongoDB |
| GET | `/admin/system-health` | DB ping, uptime, collection counts, TLS/email/WhatsApp configuration and job status |
| GET | `/admin/reports` | Platform report by workspace + totals |
| GET | `/admin/workspaces` | Paginated workspaces + counts |
| GET | `/admin/workspaces/:id` | Workspace details |
| PATCH | `/admin/workspaces/:id/status` | Active / Suspended |
| GET | `/admin/users` | Paginated users |
| GET | `/admin/domains` | Paginated domains across workspaces |
| PATCH | `/admin/users/:id/status` | Active / Inactive |
| GET | `/admin/audit-logs` | Cross-workspace audit trail |
| GET | `/admin/audit-actions` | Supported audit action names |
| POST | `/admin/jobs/monitoring` | Run monitoring job (`limit` optional) |
| POST | `/admin/jobs/ssl` | Run TLS certificate sweep (`limit` optional) |
| POST | `/admin/jobs/notifications` | Run notification sweep |

## Error codes

`NOT_AUTHENTICATED`, `INVALID_TOKEN`, `INACTIVE_ACCOUNT`, `NO_WORKSPACE`, `WORKSPACE_MISSING`, `WORKSPACE_SUSPENDED`, `WORKSPACE_REQUIRED`, `FORBIDDEN`, `VALIDATION_ERROR`, `INVALID_IDENTIFIER`, `DUPLICATE_VALUE`, `EMAIL_ALREADY_REGISTERED`, `INVALID_CREDENTIALS`, `CURRENT_PASSWORD_INCORRECT`, `PASSWORD_UNCHANGED`, `CLIENT_HAS_DOMAINS`, `INVALID_RENEWAL_TRANSITION`, `NEW_EXPIRY_REQUIRED`, `INVALID_NEW_EXPIRY`, `RATE_LIMITED`, `AUTH_RATE_LIMITED`, `MONITORING_RATE_LIMITED`, `INTELLIGENCE_RATE_LIMITED`, RDAP and SSL codes above, `EMPTY_IMPORT`, `IMPORT_TOO_LARGE`, `CLIENT_REQUIRED`, `SHARE_UNAVAILABLE`, `SHARE_NOT_FOUND`, `CLIENT_NOT_FOUND`, `INTERNAL_ERROR`.

## OpenAPI and Postman

- `GET /api/docs/openapi.json`
- `server/docs/openapi.json`
- `server/docs/DomainGuard.postman_collection.json`
- `server/docs/postman_environment.json`
