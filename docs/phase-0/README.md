# CivicTrack: Phase 0, Project Planning and Architecture

Status: **awaiting review**. No application code is written until this is approved.

## Documents

| # | Document | Covers |
|---|----------|--------|
| 1 | [Architecture](01-architecture.md) | System diagram, modules, technical decisions |
| 2 | [Roles and permissions](02-roles-permissions.md) | Four roles, permission matrix, data scope |
| 3 | [Workflows](03-workflows.md) | Use cases, DFD 0 and 1, status rules, SLA |
| 4 | [Database](04-database.md) | ER diagram, collections, indexes |
| 5 | [API plan](05-api.md) | Endpoints, conventions, real-time events |
| 6 | [Folder structure](06-folder-structure.md) | Repository layout |

## Decisions to review

The specification left these open or in conflict. Each has a proposed answer, already applied in the documents.

### These change what gets built

| # | Question | Proposal |
|---|----------|----------|
| D1 | Who closes a complaint? | Citizen confirms by giving feedback, or the department officer closes it. It auto-closes 7 days after resolution. |
| D2 | When can a citizen reopen? | Within 7 days of resolution (also if already closed), at most 2 times, with a reason. |
| D3 | How does a complaint reach a department? | Automatically from its category. The officer can request a transfer; the Super Admin performs it. |
| D4 | Can field staff decline an assignment? | Yes, with a reason. It returns to the officer's queue. |
| D5 | What does the public see? | Category, title, status, ward, dates and an approximate location (about 100 m). No names, address, description or photos. From Phase 7, signed-in citizens see this for reports near them, with the title. From Phase 10 the public pages show the title too; officers and admins can hide one. |
| D6 | Is email verification required? | Required before submitting a complaint, not before logging in. |

### Conflicts in the specification

| # | Conflict | Resolution |
|---|----------|------------|
| C1 | `Escalated` is listed as a status (4.2), but 4.4 says escalation must not replace the status. | Not a status. It is an `isEscalated` flag plus escalation records. |
| C2 | Departments accept complaints, but there is no `Accepted` status. | Status stays `Under Review`; `acceptedAt` records acceptance, which unlocks assignment. |
| C3 | Categories have `defaultSLA` and priorities also have SLAs. | Priority SLA is the default; a category may override it per priority. |
| C4 | Phase 3 needs categories, areas and departments, but their management screens are Phase 4. | A seed script creates them in Phase 3. |
| C5 | Phase 3 needs notifications and a map picker, but those are Phases 8 and 7. | Phase 3 stores notifications and has a simple pin picker. Real-time, email and the full map come later. |
| C6 | Phase 2 needs email for verification, but email is listed in Phase 8. | The mail service is built in Phase 2. |
| C7 | `Departments.categories` duplicates `Categories.departmentId`. | Keep only `Categories.departmentId`. |

### Hosting limits that affect the design

| # | Limit | Design response |
|---|-------|-----------------|
| H1 | Render free services block SMTP ports 25, 465 and 587 ([Render changelog](https://render.com/changelog/free-web-services-will-no-longer-allow-outbound-traffic-to-smtp-ports)). | Mail adapter: Nodemailer over SMTP locally, an email provider's HTTPS API in production. |
| H2 | A frontend on Vercel and an API on Render are different sites, so browsers such as Safari may block the refresh cookie. | Vercel rewrites `/api/*` to Render, making REST same-origin. |
| H3 | Free hosts sleep when idle, so timers do not run reliably. | The SLA sweep is safe to repeat, runs on startup and on an interval, and can be triggered by an external scheduler. |

## What you need before Phase 1

- **MongoDB:** `mongod` is not installed on this machine. Proposal: a free MongoDB Atlas cluster (it also supports transactions). You create the account and put the connection string in `.env`.
- **Later:** a Cloudinary account (Phase 3) and an email provider account (Phase 2; local testing works without one).
- Node 24.12, npm 11.6 and Git 2.50 are already installed.
