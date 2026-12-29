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
| 10 | Feedback and public explorer | Not started |
| 11 | Testing and deployment | Not started |

## Order change (27 Dec 2026)

At the owner's request the whole frontend was built ahead of the backend. It runs on demo data stored in the browser (`apps/web/src/domain`), which follows the Phase 0 workflow rules. Phase 10 is **not** complete: complaints stop at Resolved (no closing, feedback or reopening). Citizens see the status of the work only, not notes or photos.

Still to do on the frontend when the API arrives: replace the demo store with API calls, and code splitting (the bundle is about 1.26 MB).

## Before deployment

- Render's free plan blocks SMTP, so hosting there needs an email API service instead.
- Confirm that the live connection works through the frontend host's `/api` rewrite.
- Set Express `trust proxy` to match the host, or everyone behind it shares one rate limit.
- Run an upload and download against a real Cloudinary account. PDF delivery may need to be allowed in its security settings.
- Decide whether successful log-ins should count towards the limit of 5 per 15 minutes. People behind one address share it.
