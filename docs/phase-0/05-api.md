# 5. API plan

Base path `/api/v1`. JSON, except uploads (`multipart/form-data`).

## Conventions

```json
{ "success": true, "data": {}, "meta": { "page": 1, "limit": 20, "total": 42 } }
{ "success": false, "error": { "code": "INVALID_TRANSITION", "message": "...", "details": [] } }
```

Status codes: 400 validation, 401 unauthenticated, 403 wrong role, 404 missing or out of scope, 409 conflict, 413 file too large, 429 rate limited.

Roles: **P** public, **C** citizen, **O** officer, **S** staff, **A** super admin, **\*** any signed-in user. Ownership and department scope always apply.

## Endpoints

| Method and path | Roles | Phase |
|-----------------|-------|-------|
| `POST /auth/register`, `/login`, `/refresh`, `/logout` | P | 2 |
| `POST /auth/verify-email`, `/resend-verification`, `/forgot-password`, `/reset-password` | P | 2 |
| `GET, PATCH /me`; `POST /me/change-password` | * | 2 |
| `GET /areas` (wards) | P | 2 |
| `GET /categories` | * | 3 |
| `POST /complaints` | C | 3 |
| `GET /complaints`, `GET /complaints/:id`, `GET /complaints/:id/timeline` | * | 3 |
| `GET /dashboard/summary` (shape depends on role) | * | 3-6 |
| `GET /complaints/:id/attachments/:attachmentId` | C | 3 |
| `GET /notifications`; `PATCH /notifications/:id/read`; `POST /notifications/read-all` | * | 3 |
| `GET /geo/reverse`, `/geo/search` (off without `GEOCODER_CONTACT`) | C | 7 |
| `GET, POST /admin/users`; `PATCH /admin/users/:id` | A | 4 |
| `GET, POST /admin/departments`, `/admin/categories`, `/admin/areas`; `PATCH` each by ID | A | 4 |
| `POST /admin/users/:id/invite`; `GET /admin/overview` | A | 4 |
| `POST /auth/accept-invite` | P | 4 |
| `GET, PATCH /settings` | A | 4 |
| `GET /audit-logs` | A | 4 |
| `POST /complaints/:id/review`, `/accept`, `/reject` | O, A | 5 |
| `PATCH /complaints/:id/priority`, `/deadline` | O, A | 5 |
| `POST /complaints/:id/assignments` (assign or reassign) | O, A | 5 |
| `POST /complaints/:id/transfer-request` | O | 5 |
| `POST /complaints/:id/transfer-request/decline` | A | 5 |
| `GET /departments` | O, A | 5 |
| `PATCH /complaints/:id/department` | A | 5 |
| `GET /departments/:id/workload` | O, A | 5 |
| `GET /assignments`, `/assignments/:id`, `/assignments/:id/attachments/:attachmentId` | S | 6 |
| `POST /assignments/:id/accept`, `/decline`, `/start`, `/updates`, `/resolve` | S | 6 |
| `GET /map/complaints` (bounding box, filters) | * | 7 |
| `GET /analytics/overview`, `/departments`, `/employees` (`days` = 30, 90, 365, all) | O, A | 9 |
| `GET /reports/:type` (CSV; PDF is the browser's print) | O, A | 9 |
| `GET /escalations`; `POST /complaints/:id/escalate` | O, A | 9 |
| `POST /internal/sweep` (shared secret) | scheduler | 9 |
| `POST /complaints/:id/close` | O, A | 10 |
| `POST /complaints/:id/feedback`, `/reopen` | C | 10 |
| `GET /feedback/mine` | C | 10 |
| `GET /public/complaints`, `/public/complaints/:complaintId`, `/public/stats`, `/public/map`, `/public/options` | P | 10 |
| `PATCH /complaints/:id/title-visibility` | O, A | 10 |

Status is never set with a generic `PATCH`. Each transition has its own endpoint, so rules and permissions are explicit.

## Uploads

Up to 5 images (JPEG, PNG, WebP; 5 MB each) and 2 PDFs (10 MB each). Location metadata is stripped from images.

## Rate limits (starting values)

Login and password reset 5 per 15 minutes; registration 5 per hour; complaint submission 10 per day per user; public endpoints 60 per minute.

## Real-time events (Phase 8)

Socket.IO at `/api/v1/socket`, connected with the access token. The server alone chooses the rooms (one per user and one per session), and clients cannot join rooms. Events: `notification` (no content) and `complaint` (tracking ID or nothing); the client refetches through REST. They are driven by database change streams, so they follow committed changes only.
