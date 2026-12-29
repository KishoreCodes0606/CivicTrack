# Progress

| Phase | Name | Status |
|-------|------|--------|
| 0 | Planning and architecture | Approved |
| 1 | Initialization and design system | Built; database connection not yet verified |
| 2 | Public website and authentication | Built; not yet run against a real database |
| 3 | Citizen portal | Built; not yet run against Atlas or Cloudinary |
| 4 | Super Admin | Built; not yet run against Atlas |
| 5 | Department administration | Built; not yet run against Atlas |
| 6 | Field staff portal | Built; not yet run against Atlas |
| 7 | Maps | Built; not yet run against Atlas or the live address service |
| 8 | Notifications and real-time | Built; not yet run against Atlas or a real mail account |
| 9 | Analytics, SLA, escalation | Built; not yet run against Atlas or an outside scheduler |
| 10 | Feedback and public explorer | Built; not yet run against Atlas |
| 11 | Testing and deployment | Not started |

## Order change (27 Dec 2026)

At the owner's request the whole frontend was built ahead of the backend. It runs on demo data stored in the browser (`apps/web/src/domain`), which follows the Phase 0 workflow rules.

Phases 2 to 10 are built on the real API. Deployment (the next phase) is **not** done, and the product has not yet run against Atlas, Cloudinary or a real mail account.

The demo portals still use data kept in the browser, beside the real accounts; the public pages use the API. Still to do: decide whether to remove the demo, and split the frontend code (the bundle is large).

## Before deployment

- Render's free plan blocks SMTP, so hosting there needs an email API service instead.
- Confirm that the live connection works through the frontend host's `/api` rewrite.
- Set Express `trust proxy` to match the host, or everyone behind it shares one rate limit.
- Run an upload and download against a real Cloudinary account. PDF delivery may need to be allowed in its security settings.
- Decide whether successful log-ins should count towards the limit of 5 per 15 minutes. People behind one address share it.
