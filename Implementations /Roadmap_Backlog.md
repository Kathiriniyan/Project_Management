# 07 — Roadmap & Backlog

14 one-week sprints, solo-developer pace, ~25–30 focused hours per week. Each sprint ends with something demonstrable.

---

## Sprint 1 — Foundation

| # | Ticket | Done when |
|---|---|---|
| 1.1 | pnpm + Turborepo monorepo, shared eslint/tsconfig packages | `pnpm dev` starts both apps |
| 1.2 | docker-compose: postgres, redis, minio, mailpit | `docker compose up` healthy |
| 1.3 | NestJS scaffold: Fastify, config module with zod env validation, Pino logger | app refuses to boot on a missing env var |
| 1.4 | Prisma init + `Organisation`, `User`, `Role`, `Permission` models, first migration | `prisma migrate dev` clean |
| 1.5 | Global pipes/filters/interceptors, response envelope, error codes | `GET /health` returns the standard envelope |
| 1.6 | Next.js scaffold, Tailwind config with the NEXUS tokens, fonts, `AppShell`, `Sidebar` | the shell renders and matches the prototype screenshots |
| 1.7 | shadcn primitives restyled: Button, Input, Card, Badge, Table, Dialog | Storybook (or a `/kitchen-sink` route) shows them |
| 1.8 | GitHub Actions: lint, typecheck, unit | CI green on the first PR |

---

## Sprint 2 — Identity part 1

| # | Ticket | Done when |
|---|---|---|
| 2.1 | Permission catalogue in `packages/permissions` (~140 keys) | exported and typed |
| 2.2 | `BootstrapService`: sync permissions, sync 8 system roles, create org, create super-admin, Redis lock | empty DB + `pnpm start` → admin exists; run twice → still one admin |
| 2.3 | RS256 keypair generation script + docs | `pnpm gen:keys` writes base64 PEMs |
| 2.4 | `POST /auth/login` with bcrypt, lockout, audit | wrong password 5× → locked |
| 2.5 | Access token issue + `JwtAuthGuard` + `@CurrentUser` | `GET /auth/me` works |
| 2.6 | Refresh tokens: family, rotation, reuse detection, 30s grace | reuse test revokes the whole family |
| 2.7 | Sessions: create on login, list, revoke one, revoke all | `/auth/sessions` returns devices |
| 2.8 | `PermissionsGuard` + `@Permissions()` + the lint rule requiring a decorator | an unguarded endpoint fails lint |

**Demo:** log in as the bootstrapped admin from curl; token refreshes; reuse is detected.

---

## Sprint 3 — Identity part 2 + mail

| # | Ticket | Done when |
|---|---|---|
| 3.1 | BullMQ setup + worker entrypoint | a test job runs in the worker process |
| 3.2 | `MailService` with MJML templates, driver abstraction, `MailLog` | mail lands in Mailpit |
| 3.3 | Forgot/reset password (hashed single-use token, 1h) | reset flow end to end |
| 3.4 | Email verification + change-email flow | ✓ |
| 3.5 | Invitations: create, email, accept (sets password + name), expiry, revoke | invited user can log in |
| 3.6 | Force-password-change flow for the bootstrapped admin | first login redirects, other routes blocked |
| 3.7 | TOTP MFA: setup, enable, verify, backup codes, disable | authenticator app works |
| 3.8 | `AuditLog` + `AuditInterceptor` | every mutation writes a row |
| 3.9 | **Frontend:** login, forgot, reset, accept-invite, MFA, force-change pages + BFF cookie proxy + middleware | can log in through the UI, cookies httpOnly |

**Demo:** invite a user by email, they accept, set a password, log in, enable MFA.

---

## Sprint 4 — Users, roles, organisation

| # | Ticket | Done when |
|---|---|---|
| 4.1 | Users CRUD + row-filtering + status toggle + role change | ✓ |
| 4.2 | Roles CRUD + permission matrix endpoint | custom role creatable |
| 4.3 | Organisation profile + departments + system settings | ✓ |
| 4.4 | Files module: presign, complete, delete, S3Service, image-process job (sharp variants + blurhash) | avatar upload works end to end |
| 4.5 | **Frontend:** `DataTable`, `FilterBar`, `Pagination`, `StatusChip`, `Avatar`, `FileDropzone` | reusable and themed |
| 4.6 | **Frontend:** users list, invite user, user detail, roles list, permission matrix editor | matches prototype styling |
| 4.7 | **Frontend:** settings — profile, security (sessions + MFA + password), organisation | ✓ |

**Demo:** admin invites a Project Manager, edits a role's permissions, sees the sidebar change for that role.

---

## Sprint 5 — Projects & phases

| # | Ticket | Done when |
|---|---|---|
| 5.1 | Projects CRUD, code generation (`PRJ-2026-001`), status state machine | invalid transition → 422 with a code |
| 5.2 | `ProjectScopeGuard` + `MembershipService` with Redis cache | non-member gets 403 |
| 5.3 | Project members CRUD with project roles | ✓ |
| 5.4 | Phases CRUD, reorder, weights | ✓ |
| 5.5 | Milestones CRUD | ✓ |
| 5.6 | `RecalculationService`: phase progress from tasks, project progress from phases | changing a task updates both numbers in one transaction |
| 5.7 | Project stats endpoint (budget vs actual, counts, health) | ✓ |
| 5.8 | **Frontend:** projects grid + filters, new-project wizard, project layout with tabs, overview, phases tab, team tab | matches prototype + new fields |
| 5.9 | **Frontend:** gallery tab with masonry + lightbox + upload | photos upload and render |

**Demo:** create a project, add 5 phases, add team members, upload cover + gallery photos.

---

## Sprint 6 — Tasks

| # | Ticket | Done when |
|---|---|---|
| 6.1 | Tasks CRUD, code generation, status machine, priority | ✓ |
| 6.2 | Multi-assignee, primary assignee, `task:update_own_progress` scoping for LABOUR | labour can update only their own |
| 6.3 | Subtasks + checklist items | ✓ |
| 6.4 | Dependencies with cycle detection | creating a cycle → 422 |
| 6.5 | Comments + @mentions + mention notifications | ✓ |
| 6.6 | Task attachments | ✓ |
| 6.7 | **Frontend:** task list, kanban board (dnd-kit), task detail with comments/files/checklist, new/edit forms | drag between columns persists |
| 6.8 | **Frontend:** `/my-tasks` mobile-first view | usable on a phone |

**Demo:** PM creates tasks, assigns an engineer and two labourers, labourer updates progress from a phone, phase progress moves.

---

## Sprint 7 — Site operations & realtime

| # | Ticket | Done when |
|---|---|---|
| 7.1 | Attendance: mark, self check-in with geo, monthly grid, export | ✓ |
| 7.2 | Time logs + approval | ✓ |
| 7.3 | Daily reports: create, submit, weather field, photos, manpower | ✓ |
| 7.4 | Notifications module: model, dispatch, preferences, dedupe | ✓ |
| 7.5 | Socket.IO gateway + Redis adapter + rooms + auth handshake | two browsers see live updates |
| 7.6 | Notification bell, dropdown, `/notifications` centre, preference settings page | unread count updates live |
| 7.7 | Activity feed (project + org scope) | matches the prototype's Recent Activity, now real |
| 7.8 | Reminder crons: due-soon, overdue, daily digest | digest email arrives at 18:00 local |

**Demo:** assign a task in one browser, see the notification appear instantly in another; receive the digest email.

---

## Sprint 8 — Vendors, catalog, special items

| # | Ticket | Done when |
|---|---|---|
| 8.1 | Vendors CRUD, contacts, categories, status, blacklist | ✓ |
| 8.2 | Material categories (tree) + materials CRUD + images | ✓ |
| 8.3 | CSV bulk import with preview + row-level validation errors | 500-row file imports with a clear error report |
| 8.4 | Special items: CRUD, spec files, promote-to-catalog | ✓ |
| 8.5 | Vendor performance aggregates (on-time %, rejection rate, spend) | nightly job populates them |
| 8.6 | **Frontend:** vendors list/detail/edit/performance, materials catalog + detail + import, special items pages | ✓ |

**Demo:** import 200 materials from CSV, create a vendor, attach catalog items, add a project-specific custom item with drawings.

---

## Sprint 9 — Material requests & approvals

| # | Ticket | Done when |
|---|---|---|
| 9.1 | Material requests CRUD with line items (catalog **or** special item) | ✓ |
| 9.2 | Generic `Approval` engine + configurable chain + thresholds + self-approval block | above-threshold request needs two approvals |
| 9.3 | Request state machine + transitions + notifications + emails | ✓ |
| 9.4 | `/my-approvals` endpoint + badge counts | ✓ |
| 9.5 | **Frontend:** request list (org + project), line-item builder with async material/special-item picker, detail with approval timeline, approve/reject dialogs | ✓ |
| 9.6 | **Frontend:** `/my-approvals` page + sidebar badge | ✓ |
| 9.7 | Approval-chain settings page | admin can edit steps and thresholds |

**Demo:** engineer raises a 900k request → PM approves → admin approval required → both emails land → status advances.

---

## Sprint 10 — RFQ → quotation → PO → receipt

| # | Ticket | Done when |
|---|---|---|
| 10.1 | RFQ: create from a request, invite vendors, send emails with PDF, close | vendors receive the RFQ |
| 10.2 | Quotations: record per vendor, line items, attachments, validity, status | ✓ |
| 10.3 | Comparison endpoint: normalise line items across quotations, flag the lowest per line and overall | ✓ |
| 10.4 | Award: sets quotation `AWARDED`, others `REJECTED`, creates a draft PO, notifies all vendors | ✓ |
| 10.5 | Purchase orders: draft, issue (PDF email to vendor), acknowledge, cancel | PDF generated in the worker |
| 10.6 | Goods receipt: partial receipts, accepted/rejected quantities, photos, auto-advance PO status | ✓ |
| 10.7 | Inventory: item + movements, auto `IN` on receipt, manual `OUT`/adjust/wastage | stock balance always equals the movement sum |
| 10.8 | **Frontend:** RFQ pages, quotation pages, comparison matrix, PO pages, receipt dialog, inventory page | comparison table is genuinely readable |

**Demo:** full chain — request → RFQ to 3 vendors → 3 quotes → compare → award → PO issued → partial delivery → stock updated.

---

## Sprint 11 — Finance, quality, safety

| # | Ticket | Done when |
|---|---|---|
| 11.1 | Budgets + BOQ lines per phase, versioning | ✓ |
| 11.2 | Cost entries, auto-created from POs and approved time logs | actual cost matches the sum |
| 11.3 | Budget vs actual report + S-curve data | ✓ |
| 11.4 | Variation orders with approval | ✓ |
| 11.5 | Invoices (payable + receivable) + payments + status automation | overdue flips automatically |
| 11.6 | Inspections + checklist items + result | ✓ |
| 11.7 | Snags: create (often from a failed inspection), assign, resolve, verify | ✓ |
| 11.8 | Safety incidents + severity + corrective actions | ✓ |
| 11.9 | Equipment + allocations | ✓ |
| 11.10 | **Frontend:** budget, costs, variations, invoices, inspections, snags, safety, equipment pages | ✓ |

---

## Sprint 12 — Search, reports, dashboards

| # | Ticket | Done when |
|---|---|---|
| 12.1 | Postgres tsvector columns + GIN indexes on 5 entities | ✓ |
| 12.2 | `GET /search` with type filters and permission-aware results | a labourer's search never returns another project |
| 12.3 | ⌘K command palette | navigates and searches |
| 12.4 | Documents module: folders, versions, expiry alerts | ✓ |
| 12.5 | Report endpoints: project cost, procurement spend, labour utilisation, vendor performance | ✓ |
| 12.6 | Export engine: CSV, XLSX (exceljs), PDF (Puppeteer in the worker) | exports queue and download |
| 12.7 | `GET /dashboard/summary` — role-aware payload | one endpoint, 7 shapes |
| 12.8 | **Frontend:** 7 role dashboards, chart components, reports pages | each role sees its own dashboard |

---

## Sprint 13 — Hardening

| # | Ticket | Done when |
|---|---|---|
| 13.1 | RBAC matrix e2e suite (8 roles × ~60 endpoints) | all rows pass |
| 13.2 | IDOR sweep across every entity type | non-member always 403/404 |
| 13.3 | Rate limiting (Redis) + Nginx limits + lockout tuning | verified with a load script |
| 13.4 | Helmet, CSP with nonces, CORS allow-list, cookie flags | securityheaders.com A rating |
| 13.5 | Playwright e2e: the full procurement happy path | green in CI |
| 13.6 | Load test (k6): 200 concurrent users | p95 < 800ms on list endpoints |
| 13.7 | N+1 audit: Prisma query logging under load, add `include`/`select` where needed | no endpoint issues >10 queries |
| 13.8 | Seed script: 5 projects, 25 phases, 200 tasks, 15 vendors, 300 materials, 40 users | `pnpm seed:demo` produces a convincing demo |
| 13.9 | Accessibility pass (axe) on the 15 highest-traffic pages | no critical violations |
| 13.10 | Empty states, error states, skeletons on every route | no blank screens |

---

## Sprint 14 — Deploy & documentation

| # | Ticket | Done when |
|---|---|---|
| 14.1 | Production compose: Nginx + 3 API + 2 web + 2 worker | ✓ |
| 14.2 | TLS via Let's Encrypt with auto-renew | ✓ |
| 14.3 | Prometheus + Grafana dashboards + alert rules | alerts fire in a drill |
| 14.4 | Sentry both apps, source maps uploaded | ✓ |
| 14.5 | Backup cron + **restore rehearsal** | restored to a scratch DB successfully |
| 14.6 | CD pipeline: migrate → rolling API restart → web → worker → smoke test | one-command deploy |
| 14.7 | `README`, `RUNBOOK.md`, `ARCHITECTURE.md`, ADR folder | a new developer is productive in a day |
| 14.8 | User guides per role (7 short docs) + in-app help page | ✓ |

---

## Estimation summary

| Area | Backend | Frontend | Total |
|---|---|---|---|
| Identity & RBAC | 55h | 35h | 90h |
| Projects, phases, tasks | 60h | 70h | 130h |
| Site operations | 30h | 35h | 65h |
| Procurement (the big one) | 85h | 80h | 165h |
| Finance, quality, safety | 55h | 55h | 110h |
| Platform (notify, search, reports, files) | 55h | 45h | 100h |
| DevOps, testing, hardening | 70h | 20h | 90h |
| **Total** | **410h** | **340h** | **~750h** |

At 30h/week that is 25 weeks for the complete build. **The 14-week plan above delivers a genuinely usable system** (through Sprint 12) by deferring: offline mode, push notifications, Gantt editing, client portal polish, multi-currency, and i18n translation. Cut Sprint 11 to invoices-only if you need to hit a deadline — quality/safety modules are the most deferrable.

---

## If this is your final-year project

Prioritise for the evaluation, not for feature count:

1. **Sprints 1–3 and 5, 6, 9, 10** are the demonstrable core: auth, RBAC, projects, tasks, and the full procurement chain. That chain is the most impressive thing here — a multi-step approval and RFQ→quote→award→PO→receipt workflow is a genuinely non-trivial piece of engineering, and it's what distinguishes this from a CRUD app.
2. **The RBAC matrix test suite (13.1)** is the single most persuasive artefact you can put in a report. It proves the access model works rather than asserting it.
3. **Write ADRs as you go** — one page each for: why NestJS, why opaque refresh tokens, why computed progress, why a generic approval engine, why `orgId` from day one. A supervisor reading five ADRs learns more about your engineering judgement than from any amount of screenshots.
4. Keep a decision log of what you deliberately did *not* build and why. Scoping discipline reads as maturity.