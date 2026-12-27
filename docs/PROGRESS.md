# Progress

| Phase | Name | Status |
|-------|------|--------|
| 0 | Planning and architecture | Approved |
| 1 | Initialization and design system | Built; database connection not yet verified |
| 2 | Public website and authentication | Not started |
| 3 | Citizen portal | Not started |
| 4 | Super Admin | Not started |
| 5 | Department administration | Not started |
| 6 | Field staff portal | Not started |
| 7 | Maps | Not started |
| 8 | Notifications and real-time | Not started |
| 9 | Analytics, SLA, escalation | Not started |
| 10 | Feedback and public explorer | Not started |
| 11 | Testing and deployment | Not started |

## Order change (27 Dec 2026)

At the owner's request the whole frontend was built ahead of the backend. It runs on demo data stored in the browser (`apps/web/src/domain`), which follows the Phase 0 workflow rules. Phases 2 to 10 are **not** complete: no API, authentication, database storage, email or real-time delivery exists yet.

Still to do on the frontend when the API arrives: replace the demo store with API calls, real password and email flows, file uploads, address search, audit log view, and code splitting (the bundle is about 1.26 MB).
