# MediCycle API Reference

## Base URL and authentication

All routes are under `/api`. The API returns JSON unless a route downloads a verification document or accepts an image upload.

Protected requests use the short-lived access token:

```http
Authorization: Bearer <accessToken>
```

Registration and login return an access token and a refresh token. Send refresh tokens only to `POST /api/auth/refresh` or `POST /api/auth/logout`; never use one as a bearer access token. The frontend automatically sends access tokens for requests made through its authenticated API helper.

Unknown routes and validation failures return an `error` message with an appropriate HTTP status. In production, unexpected server errors return a generic message and a `requestId`; use that ID when reporting a failure. Authenticated and sensitive endpoints set `Cache-Control: no-store`.

## Health

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Liveness and API/database status. |
| `GET` | `/api/health/ready` | Readiness; returns `503` until MongoDB is connected. |

## Authentication

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/auth/register` | Register a user. |
| `POST` | `/api/auth/login` | Authenticate and create a refresh session. |
| `POST` | `/api/auth/refresh` | Rotate the refresh token and issue a new access token. |
| `POST` | `/api/auth/logout` | Revoke the supplied refresh session. |
| `GET` / `PUT` | `/api/auth/profile` | Read or update the authenticated profile. |
| `POST` | `/api/auth/change-password` | Change the password and revoke active sessions. |

## Inventory, scanning, and expiry

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/medicines` | List the authenticated user's inventory. |
| `GET` | `/api/medicines/stats` | Inventory counts. |
| `GET` | `/api/medicines/activities` | Recent inventory activity. |
| `GET` | `/api/medicines/:id` | Read one owned medicine and its current safety assessment. |
| `POST` / `PUT` / `DELETE` | `/api/medicines` and `/api/medicines/:id` | Create, update, or delete inventory. |
| `PATCH` | `/api/medicines/:id/quantity` | Update quantity. |

New medicines must have a quantity greater than zero. Existing inventory may be updated to zero when it runs out.
| `POST` | `/api/scanner/upload` | Upload an image for OCR/assisted extraction (`multipart/form-data`, field `image`). |
| `GET` | `/api/scanner/history` and `/api/scanner/:scannerId` | Read the authenticated user's scan history/result. |
| `PUT` / `DELETE` | `/api/scanner/:scannerId` | Update or remove a scan result. |
| `GET` | `/api/expiry` | Read expiry reminders and current classifications. |
| `PATCH` | `/api/expiry/reminders/:id/read` | Mark a reminder read. |
| `GET` | `/api/insights` | Read inventory insights. |
| `POST` | `/api/insights/generate` | Generate updated insights. |

OCR and AI output is untrusted assistance. Users must confirm details; server-side validation and safety rules remain authoritative.

## Safety, recall, and location

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/safety/reviews` | List safety reviews. |
| `PUT` | `/api/safety/reviews/:id` | Administer a safety review. |
| `GET` | `/api/recalls` and `/api/recalls/:id` | Search recalls and read one record. |
| `POST` / `PUT` | `/api/recalls` and `/api/recalls/:id` | Admin create/update a recall notice. |
| `GET` | `/api/recalls/:id/history` and `/api/recalls/:id/affected` | Admin audit history and affected inventory. |
| `GET` | `/api/recalls/notifications` | Read the user's recall alerts. |
| `PATCH` | `/api/recalls/notifications/:id/read` | Mark a recall alert read. |
| `GET` / `PUT` / `DELETE` | `/api/location` | Read, save, or delete the user's saved location. |
| `PATCH` | `/api/location/sharing` | Change location-sharing preference. |

Recall, restriction, expiry, ownership, and current safety verification are rechecked by the backend at transaction boundaries. Cached client data cannot authorize a donation or handover.

## Donations and handovers

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/donations` and `/api/donations/:id` | Browse or read donation listings. |
| `POST` | `/api/donations` | Publish an eligible inventory item. |
| `POST` | `/api/donations/nearby` | Find eligible nearby listings. |
| `PUT` / `PATCH` | `/api/donations/:id` and `/api/donations/:id/cancel` | Edit or cancel an owned listing. |
| `POST` | `/api/matches/interpret` and `/api/matches/search` | Interpret a search or find ranked listings. |
| `GET` / `POST` | `/api/requests` | List or submit donation requests. |
| `GET` | `/api/requests/:id` | Read an authorized request. |
| `PATCH` | `/api/requests/:id/approve`, `/api/requests/:id/reject`, `/api/requests/:id/cancel` | Transition an authorized request. |
| `GET` / `PATCH` | `/api/requests/notifications` and `/api/requests/notifications/:id/read` | Read or mark request notifications. |
| `GET` / `POST` | `/api/reservations` | List reservations or reserve an approved request. |
| `PATCH` | `/api/reservations/:id/cancel` | Cancel a reservation. |
| `GET` / `POST` | `/api/handovers` | List handovers or initiate one. |
| `POST` | `/api/handovers/:id/qr`, `/api/handovers/:id/scan`, `/api/handovers/:id/confirm`, `/api/handovers/:id/receive` | Generate, scan, and confirm the one-time handover flow. |

Reservation and handover operations enforce participant ownership, current inventory availability, expiry, recall, and safety requirements on the server. Repeated reservation submissions use an idempotency key.

## Organizations, notifications, trust, and moderation

| Method | Path | Purpose |
|---|---|---|
| `GET` / `POST` | `/api/organizations/me`, `/api/organizations`, `/api/organizations/me/dashboard` | Read organization status, register, or view its dashboard. |
| `PUT` | `/api/organizations/me` | Update organization details. |
| `POST` / `DELETE` | `/api/organizations/me/inventory` and `/api/organizations/me/inventory/:medicineId` | Manage organization inventory. |
| `POST` / `GET` / `DELETE` | `/api/organizations/me/documents` and `/api/organizations/me/documents/:documentId` | Upload, retrieve, or remove verification documents. |
| `GET` / `PATCH` | `/api/organizations/admin`, `/api/organizations/admin/:id/verification`, `/api/organizations/admin/:id/suspension` | Admin organization review. |
| `GET` | `/api/organizations/admin/:id/documents/:documentId` | Admin retrieval of an organization's verification document. |
| `GET` / `PATCH` | `/api/notifications` and `/api/notifications/:id/read` | Read or mark notifications. |
| `GET` / `PUT` | `/api/notifications/preferences` | Read or update notification preferences. |
| `PATCH` | `/api/notifications/read-all` | Mark all notifications read. |
| `GET` | `/api/trust/users/:id`, `/api/trust/organizations/:id`, `/api/trust/reviews/mine` | Read trust profiles or the current user's reviews. |
| `GET` | `/api/trust/reviews/eligibility/:handoverId` | Check whether a completed handover can be reviewed. |
| `POST` | `/api/trust/reviews` | Submit an eligible transaction-bound review. |
| `GET` / `PATCH` | `/api/trust/admin/reviews` and `/api/trust/admin/reviews/:id` | Administer reviews. |
| `GET` / `POST` | `/api/moderation/mine` and `/api/moderation` | Read or submit abuse reports. |
| `GET` / `PATCH` | `/api/moderation/admin/reports`, `/api/moderation/admin/events`, `/api/moderation/admin/users` | Admin moderation and account actions. |

## Impact and administration

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/impact/me`, `/api/impact/organization`, `/api/impact/platform` | Read scoped impact metrics; organization/platform views require appropriate access. |
| `GET` | `/api/admin/overview` | Admin platform overview. |
| `GET` | `/api/admin/audit` | Admin audit log search. |

Request bodies are strictly validated by the route handlers; unsupported fields are rejected. Consult the corresponding route and service implementation for field constraints and current role requirements.
