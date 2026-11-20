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
| PATCH | `/workspace` | owner | Update name/ownerName/email |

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
| POST | `/domains/check-all` | owner/staff | Bulk checks (up to 500, rate limited) |
| GET | `/domains/:id/checks` | JWT | Monitoring history |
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
| PUT | `/notifications/:id/read` | JWT | Mark one read |
| PUT | `/notifications/read-all` | JWT | Mark all read |
| DELETE | `/notifications/:id` | JWT | Delete one |

Types: `expiry_30d`, `expiry_7d`, `expired`, `monitoring_failure`, `system`.

Email state per notification: `pending`, `sent`, `failed`, `not_configured`. Duplicate keys prevent repeat alerts for the same domain/threshold/day.

## Reports

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/reports/domains` | JWT | All domains |
| GET | `/reports/expiring` | JWT | Expiring in next 30 days |
| GET | `/reports/expired` | JWT | Expired |
| GET | `/reports/unknown` | JWT | Unknown expiry |
| GET | `/reports/renewals` | JWT | Renewal status report + latest records |
| GET | `/reports/export/domains` | JWT | CSV all domains |
| GET | `/reports/export/expiring` | JWT | CSV expiring |
| GET | `/reports/export/expired` | JWT | CSV expired |
| GET | `/reports/export/unknown` | JWT | CSV unknown |
| GET | `/reports/export/renewals` | JWT | CSV renewal report |

Report rows include domain, client/company/email, registrar, expiration date, days remaining, statuses, confidence and last check. CSV is generated with RFC-style escaping.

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
| GET | `/admin/system-health` | DB ping, uptime, collection counts, job status, email configuration |
| GET | `/admin/reports` | Platform report by workspace + totals |
| GET | `/admin/workspaces` | Paginated workspaces + counts |
| GET | `/admin/workspaces/:id` | Workspace details |
| PATCH | `/admin/workspaces/:id/status` | Active / Suspended |
| GET | `/admin/users` | Paginated users |
| GET | `/admin/domains` | Paginated domains across workspaces |
| PATCH | `/admin/users/:id/status` | Active / Inactive |
| POST | `/admin/jobs/monitoring` | Run monitoring job (`limit` optional) |
| POST | `/admin/jobs/notifications` | Run notification sweep |

## Error codes

`NOT_AUTHENTICATED`, `INVALID_TOKEN`, `INACTIVE_ACCOUNT`, `NO_WORKSPACE`, `WORKSPACE_MISSING`, `WORKSPACE_SUSPENDED`, `WORKSPACE_REQUIRED`, `FORBIDDEN`, `VALIDATION_ERROR`, `INVALID_IDENTIFIER`, `DUPLICATE_VALUE`, `EMAIL_ALREADY_REGISTERED`, `INVALID_CREDENTIALS`, `CURRENT_PASSWORD_INCORRECT`, `PASSWORD_UNCHANGED`, `CLIENT_HAS_DOMAINS`, `INVALID_RENEWAL_TRANSITION`, `NEW_EXPIRY_REQUIRED`, `INVALID_NEW_EXPIRY`, `RATE_LIMITED`, `AUTH_RATE_LIMITED`, `MONITORING_RATE_LIMITED`, RDAP codes above, `INTERNAL_ERROR`.

## OpenAPI and Postman

- `GET /api/docs/openapi.json`
- `server/docs/openapi.json`
- `server/docs/DomainGuard.postman_collection.json`
- `server/docs/postman_environment.json`
