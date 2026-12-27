# 1. Architecture

## System diagram

```mermaid
flowchart LR
  subgraph Clients["Browsers (responsive web app)"]
    C[Citizen]
    A[Super Admin]
    O[Department Officer]
    S[Field Staff]
    P[Public visitor]
  end

  subgraph Web["apps/web on Vercel"]
    SPA[React + Vite SPA]
  end

  subgraph API["apps/api on Render"]
    MW["Middleware: rate limit, auth, role, scope, validation"]
    CTR[Controllers]
    SVC["Services: complaint, assignment, SLA, notification"]
    MOD[Mongoose models]
    SOCK[Socket.IO]
    JOB[SLA and auto-close sweep]
  end

  DB[(MongoDB Atlas)]
  CLD[Cloudinary]
  MAIL[Email provider]
  NOM[Nominatim]
  OSM[OpenStreetMap tiles]

  C & A & O & S & P --> SPA
  SPA -->|"/api/v1 (rewrite, same origin)"| MW
  SPA <-->|WebSocket + access token| SOCK
  SPA --> OSM
  MW --> CTR --> SVC --> MOD --> DB
  JOB --> SVC
  SVC --> SOCK
  SVC --> CLD
  SVC --> MAIL
  SVC --> NOM
```

## Layers

| Layer | Responsibility | Rule |
|-------|----------------|------|
| Route | URL and middleware chain | No logic |
| Controller | Read the request, call a service, shape the response | No database access |
| Service | Business rules, transactions, events | The only place a complaint's status changes |
| Model | Schema and indexes | No business rules |

## Modules

| Module (spec section 5) | API module | Phase |
|-------------------------|------------|-------|
| Authentication and authorization | `auth` | 2 |
| Citizen complaint management | `complaints` | 3 |
| Status tracking | `complaints` (history) | 3 |
| System configuration, categories | `settings`, `categories` | 3 seed, 4 UI |
| Department, employee, area management | `departments`, `users`, `areas` | 3 seed, 4 UI |
| Complaint assignment | `assignments` | 5, 6 |
| Geographic mapping | `geo` | 3 basic, 7 |
| Notifications | `notifications` | 3 store, 8 delivery |
| Analytics and reporting | `analytics` | 9 |
| Priority and escalation | `sla` | 5 priority, 9 sweep |
| Feedback and reopening | `feedback` | 10 |
| Public issue explorer | `public` | 10 |

## Technical decisions

| Area | Choice | Why |
|------|--------|-----|
| Repository | npm workspaces: `web`, `api`, `shared` | Enums, types and Zod schemas are written once, so client and server cannot drift. |
| API | Express 5, REST under `/api/v1` | Async errors reach the error handler without wrappers. |
| Client state | Redux Toolkit with RTK Query | Spec preference; RTK Query handles server caching and invalidation. |
| Access token | JWT, 15 minutes, held in memory | Not readable from storage by injected scripts. |
| Refresh token | Random, rotating, `httpOnly` cookie, hashed in `sessions` | Can be revoked; reuse of an old token ends the session. |
| Account checks | Role and account status read from the database on each request | Deactivation takes effect immediately. |
| Uploads | Multer in memory, check type and size by file content, then Cloudinary | No files on the server disk. |
| Attachments access | Authenticated Cloudinary delivery with signed URLs | A leaked link expires. |
| Concurrency | Conditional update on `status` + `version`, inside a transaction with history | Two officers cannot assign the same complaint. |
| Events | Services emit domain events; a notification listener handles them | Phase 8 adds delivery channels without touching business code. |
| Geocoding | Through the API, cached, 1 request per second, no autocomplete | Follows the Nominatim usage policy. |

## Room to grow

The API keeps no session state in memory, so it can run as several instances. Doing so would need a Socket.IO adapter and a single runner for the sweep; neither is built now.
