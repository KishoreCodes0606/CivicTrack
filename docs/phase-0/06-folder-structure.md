# 6. Folder structure

```text
civictrack/
├─ apps/
│  ├─ api/
│  │  ├─ src/
│  │  │  ├─ config/          env validation, db, cloudinary, mail
│  │  │  ├─ middleware/      authenticate, authorize, validate, rateLimit, upload, error
│  │  │  ├─ modules/
│  │  │  │  └─ complaints/   routes, controller, service, model, mapper, tests
│  │  │  ├─ events/          domain event bus and listeners
│  │  │  ├─ jobs/            SLA and auto-close sweep
│  │  │  ├─ utils/
│  │  │  ├─ seed/
│  │  │  ├─ app.ts
│  │  │  └─ server.ts
│  │  └─ .env.example
│  └─ web/
│     ├─ src/
│     │  ├─ app/             store, router, providers
│     │  ├─ components/ui/   design system
│     │  ├─ components/shared/  StatusBadge, Timeline, MapView
│     │  ├─ features/        auth, complaints, assignments, admin, ...
│     │  ├─ layouts/         public, citizen, admin, department, staff
│     │  ├─ pages/
│     │  ├─ lib/
│     │  └─ styles/          design tokens
│     └─ .env.example
├─ packages/
│  └─ shared/                enums, Zod schemas, API types
├─ docs/
│  ├─ phase-0/
│  └─ PROGRESS.md
├─ package.json              workspaces
└─ tsconfig.base.json
```

Each API module follows the `complaints/` layout. Features do not import from each other's internals.

## Testing tools

Vitest in all workspaces, Supertest for the API against an in-memory MongoDB replica set, React Testing Library for components, Playwright for end-to-end flows. Tests are written in the same phase as the feature.
