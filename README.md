# CivicTrack

Public grievance management and resolution tracking. MERN with TypeScript. An independent prototype, not affiliated with any government authority.

Design documents are in `docs/phase-0/`; progress is in `docs/PROGRESS.md`.

## Try the frontend

`npm install`, then `npm run dev` and open http://localhost:5173. The demo mode uses data kept in your browser, so no database is needed: on the log-in page, pick a demo role. Real accounts need the API running (see below).

## Setup (API)

Requires Node 22 or later and a MongoDB database that supports transactions: a free Atlas cluster works, a single local `mongod` does not.

1. `npm install`
2. Copy `apps/api/.env.example` to `apps/api/.env` and set `MONGODB_URI`.
3. To create the wards, departments, categories and first Super Admin, set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` in that file, run `npm run seed -w apps/api`, then remove the two values.
4. `npm run dev:api` (API on port 5000)
5. `npm run dev:web` (web on port 5173)

Uploaded photos and documents are saved in `apps/api/uploads` unless `CLOUDINARY_URL` is set, in which case they go to private Cloudinary storage.

The Super Admin invites officers and field staff under **Manage** → **Users**.

Address search uses OpenStreetMap's Nominatim service and stays off until `GEOCODER_CONTACT` is set to a contact address or website, which the service asks for.

The API checks for overdue complaints at start and every five minutes. Where the host sleeps when idle, set `SWEEP_SECRET` and have a scheduler call `POST /api/v1/internal/sweep` with that value in the `x-sweep-secret` header.

To send real email, set the `SMTP_*` values and `MAIL_FROM` in `apps/api/.env`. For Gmail use `smtp.gmail.com`, port 587, your address and an app password. Without them, verification, password reset and invite links are printed in the API console. In production the API also requires `CLOUDINARY_URL`.

`npm test`, `npm run typecheck` and `npm run build` cover all workspaces. The API tests use a temporary in-memory MongoDB, which is downloaded on the first run.

## License

[MIT](LICENSE)
