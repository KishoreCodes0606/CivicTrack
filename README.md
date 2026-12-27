# CivicTrack

Public grievance management and resolution tracking. MERN with TypeScript. An independent prototype, not affiliated with any government authority.

Design documents are in `docs/phase-0/`; progress is in `docs/PROGRESS.md`.

## Try the frontend

`npm install`, then `npm run dev` and open http://localhost:5173. It uses demo data kept in your browser, so no database is needed. On the log-in page, pick a demo role.

## Setup (API)

Requires Node 22 or later and a MongoDB database (for example a free Atlas cluster).

1. `npm install`
2. Copy `apps/api/.env.example` to `apps/api/.env` and set `MONGODB_URI`.
3. `npm run dev:api` (API on port 5000)
4. `npm run dev:web` (web on port 5173)

`npm test`, `npm run typecheck` and `npm run build` cover all workspaces.

## License

[MIT](LICENSE)
