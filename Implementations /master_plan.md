# NEXUS BUILD — Construction Project Management Platform
## Master Implementation Plan (v1.0)

**Author's context:** Rebuild of the Replit prototype (`construction-manager-pro`) as a production-grade system.
**Target stack:** Next.js 15 (App Router) + Tailwind CSS · NestJS 11 + PostgreSQL 16 + Prisma · Redis · BullMQ · MinIO/S3 · Nginx load balancer · Docker.

---

## 0. Document set

| File | What it covers |
|---|---|
| `00-MASTER-PLAN.md` | This file — scope, gap analysis, module map, roadmap |
| `01-ARCHITECTURE.md` | System topology, monorepo layout, infra, env vars |
| `02-DATA-MODEL.md` | Complete Prisma schema, enums, indexes, ERD notes |
| `03-BACKEND-NESTJS.md` | Every module, endpoint, DTO, auth flow, jobs, mail |
| `04-FRONTEND-NEXTJS.md` | Every route/page, design tokens, component inventory |
| `05-RBAC-MATRIX.md` | Permission catalogue, role matrix, per-role dashboards |
| `06-DEVOPS-SECURITY.md` | Docker, Nginx LB, CI/CD, backups, security checklist |
| `07-ROADMAP-BACKLOG.md` | Sprint-by-sprint backlog with acceptance criteria |

---

## 1. Analysis of the existing prototype

Reconstructed from the eight page-groups you captured (`login`, `dashboard`, `projects`, `projects/new`, `projects/:id`, `tasks`, `tasks/:id`, `material-requests`, `materials`, `materials/new`, `vendors`, `vendors/:id`, `vendors/new`, `users`, `users/new`).

### 1.1 What the prototype already does

| Area | Present behaviour |
|---|---|
| Auth | Single email/password login form ("Command Center"). No refresh tokens, no registration, no password reset, no MFA, no session list. |
| Dashboard | 4 KPI tiles (Active Projects, Total Budget, Pending Requests, Task Status), a project-portfolio bar chart by status, a material-pipeline donut, and a flat "Recent Activity" feed. Identical for every role. |
| Projects | Card grid with cover image, status chip, location, date range, progress bar, manager. Detail page with `PHASES / TASKS / MATERIAL REQUESTS / TEAM / GALLERY` tabs. |
| Phases | Name, status (`not_started / in_progress / completed`), date range, estimated cost, "Details" link. |
| Tasks | Title, status (`pending / in_progress / completed`), priority (`low / medium / high`), assignee, due date. |
| Material Requests | Material, quantity + unit, est. total, requester, date, status (`pending / approved / ordered / delivered`) with inline approve/reject and status-advance buttons. |
| Materials Catalog | Name, category, unit price per unit, stock count, image slot, owned by a vendor. |
| Vendors | Company, contact person, phone, email, address, website, notes, category chip, active flag, star rating, total orders, catalog item count. |
| Users | Name, role chip (`ADMIN / PROJECT MANAGER / ENGINEER / LABOUR`), email, phone, joined date, active toggle. |

### 1.2 Gaps that make it a prototype rather than a product

These are the things the rebuild must add. Each maps to a module in `03-BACKEND-NESTJS.md`.

**Security & identity**
1. No refresh-token rotation, no logout, no session/device management, no token revocation.
2. No password reset, no email verification, no invitation flow, no forced-password-change on first login.
3. No MFA, no rate limiting, no lockout after failed attempts, no audit log.
4. No RBAC beyond a single `role` string — no permissions, no project-scoped access. An engineer can see every project.
5. No admin bootstrap — you asked for this explicitly: a seeded super-admin created idempotently on boot.

**Domain gaps**
6. **Quotations exist only in the activity feed** — there is no quotation entity, no RFQ→quote→compare→award flow, and no link from quotation to purchase order.
7. No purchase orders, goods-receipt notes, or invoice/payment tracking, so "ordered → delivered" has no financial trail.
8. No project-specific / special-order product entity distinct from catalog materials (your "if some product want specially for this project").
9. No budget vs. actual cost tracking, no cost line items, no variation orders / change requests.
10. No labour management: attendance, daily site reports, timesheets, crews, equipment.
11. No document management (drawings, permits, contracts) with versioning.
12. No inspections / QA checklists / snag list / safety incidents.
13. No BOQ (bill of quantities) per phase.
14. Project progress (42%) is a stored number, not derived from task/phase completion.
15. No comments, mentions, or per-entity discussion threads.
16. No notification system at all (in-app, email, or push).
17. No file/image pipeline — gallery is a placeholder; no thumbnails, no EXIF/geo capture for site photos.
18. No search, no filtering, no pagination, no sorting, no export (CSV/PDF).
19. No multi-tenancy / organisation scoping.
20. No soft delete, no optimistic concurrency, no created/updated-by tracking.

---

## 2. Target scope

### 2.1 Roles (expanded from 4 → 8)

| Role | Purpose |
|---|---|
| `SUPER_ADMIN` | Bootstrapped on boot. Owns org settings, role definitions, can impersonate, sees audit log. |
| `ADMIN` | Full operational access; user management, vendors, catalog, finance approvals. |
| `PROJECT_MANAGER` | Full control **within projects they are assigned to**. Approves material requests, awards quotations, manages phases/tasks/team. |
| `SITE_ENGINEER` | Creates tasks, raises material requests, uploads progress photos, records daily reports, runs inspections — scoped to assigned projects. |
| `SUPERVISOR` (foreman) | Assigns labour to tasks, marks attendance, updates task progress. |
| `LABOUR` | Mobile-first: sees only own tasks, clocks in/out, uploads photos, marks task progress. |
| `PROCUREMENT` | Manages vendors, catalog, RFQs, quotations, purchase orders, goods receipt. |
| `CLIENT` | Read-only portal: their own projects' progress, gallery, milestone/invoice summary. |

Roles are **not hardcoded in code paths** — they are rows in a `roles` table mapping to a `permissions` set, so an admin can create custom roles later. See `05-RBAC-MATRIX.md`.

### 2.2 Two-dimensional access control

Every authorisation decision is `(global permission) AND (project membership scope)`:

```
canUserDo(user, "material_request:approve", request)
  = user.role.permissions.includes("material_request:approve")
    AND ( user.role.isGlobal                      // ADMIN, SUPER_ADMIN, PROCUREMENT
          OR user.projectMemberships.some(m =>
               m.projectId === request.projectId
               && m.projectRole in ["MANAGER","ENGINEER"] ) )
```

This is the single most important structural fix over the prototype.

### 2.3 Feature modules (25)

```
IDENTITY          auth · users · roles-permissions · sessions · invitations · audit
ORG               organisation · departments · settings · holidays
PROJECT           projects · phases · milestones · project-members · project-settings
WORK              tasks · subtasks · dependencies · daily-reports · attendance · timesheets
PROCUREMENT       vendors · materials-catalog · special-items · rfq · quotations
                  · material-requests · purchase-orders · goods-receipt · inventory
FINANCE           budgets · cost-lines · variations · invoices · payments
QUALITY           inspections · checklists · snags · safety-incidents
ASSETS            equipment · equipment-allocation
CONTENT           documents (versioned) · media/gallery · comments
PLATFORM          notifications · mail · files/storage · search · reports/export
                  · dashboard-aggregates · activity-feed · webhooks · health
```

---

## 3. Core domain flows to implement

### 3.1 Project lifecycle
```
DRAFT → PLANNING → IN_PROGRESS → ON_HOLD ⇄ IN_PROGRESS → COMPLETED → CLOSED
                                    ↘ CANCELLED
```
Transitions are guarded by a state machine in `ProjectService.transition()`; each transition emits an audit entry + notifications and may require a permission (`project:close` is admin-only).

### 3.2 Phase → BOQ → task
A phase owns a **BOQ (bill of quantities)**. Each BOQ line has a material or work item, quantity, rate, and amount. Tasks are created against a phase and can consume BOQ lines. Phase progress = weighted mean of task progress by task weight; project progress = weighted mean of phase progress by phase estimated cost. **Progress becomes computed, not typed in.**

### 3.3 Procurement (the biggest addition)
```
MaterialRequest (raised by engineer, scoped to project+phase)
   → approval chain (PM → Admin above threshold)
   → RFQ issued to N vendors
      → Quotation received per vendor (line items, validity, terms, attachment)
      → Comparison view → award
         → PurchaseOrder issued to winning vendor
            → GoodsReceiptNote (partial receipts allowed, with photos)
               → Inventory movement (project store)
                  → Invoice → Payment
```
Each arrow is an explicit status transition with notifications, an audit entry, and a permission check.

### 3.4 Special / project-specific items
A `SpecialItem` is a non-catalog product requested for one project only (e.g. "Custom Curtain Wall System – Atrium"). It carries a spec sheet, drawings, target date, and goes through the same RFQ→quotation→PO path, but never enters the shared catalog unless an admin promotes it.

### 3.5 Daily site cycle (labour/engineer)
```
Supervisor marks attendance → labour clock-in
  → tasks worked, progress % + photos uploaded
  → engineer files Daily Progress Report (weather, manpower count, equipment used, issues)
  → PM receives digest notification at 18:00 (BullMQ cron)
```

---

## 4. Delivery roadmap (14 weeks, solo-developer pace)

| Phase | Weeks | Deliverable |
|---|---|---|
| **P0 — Foundation** | 1 | Monorepo, Docker compose, Postgres+Redis, Nest bootstrap, Next bootstrap, design tokens, CI |
| **P1 — Identity** | 2–3 | Users, roles/permissions, JWT access+refresh with rotation, sessions, admin bootstrap, invitations, password reset, mail queue, audit log |
| **P2 — Core project** | 4–5 | Organisation, projects, phases, milestones, project members, file/media pipeline, gallery |
| **P3 — Work** | 6–7 | Tasks, subtasks, dependencies, comments, attendance, daily reports, computed progress |
| **P4 — Procurement** | 8–10 | Vendors, catalog, special items, material requests + approval chain, RFQ, quotations + comparison, purchase orders, goods receipt, inventory |
| **P5 — Finance & quality** | 11 | Budgets, cost lines, variations, invoices, payments, inspections, snags, safety incidents |
| **P6 — Platform polish** | 12 | Notification centre (in-app + email + WebSocket), global search, reports/exports (CSV+PDF), role dashboards |
| **P7 — Hardening** | 13 | Rate limiting, helmet, CSP, RBAC test suite, load test, seed data, e2e |
| **P8 — Deploy** | 14 | Nginx LB + 2 API replicas, Redis-backed sessions & cache, backups, monitoring, runbook |

Detailed tickets in `07-ROADMAP-BACKLOG.md`.

---

## 5. Non-negotiable engineering rules for this build

1. **Every table** has `id (uuid)`, `createdAt`, `updatedAt`, `deletedAt?`, `createdById?`, `updatedById?`.
2. **Every list endpoint** is paginated (`?page&limit&sort&order&q&filters`) and returns `{ data, meta }`.
3. **Every mutation** goes through a service, emits a domain event, and writes an audit row.
4. **No business logic in controllers.** Controllers only validate + delegate.
5. **One DTO per direction** (`CreateXDto`, `UpdateXDto`, `XResponseDto`) validated with `class-validator`; frontend types generated from OpenAPI so the contract cannot drift.
6. **All money is `Decimal(18,2)`**, never float. All money has a `currency` column.
7. **All dates stored UTC**, rendered in org timezone.
8. **No secrets in code.** Zod-validated env schema on both apps; boot fails loudly on a missing var.
9. **Soft delete by default**; hard delete only via an admin-only endpoint with audit.
10. **Idempotent seeds** — running the bootstrap twice must not duplicate the admin.

---

## 6. A note on the live prototype

I worked from the fifteen page screenshots on your Desktop rather than signing into the hosted Replit app — I don't enter passwords into sites on your behalf. The screenshots cover every route in the app, so nothing in this plan is missing because of it. If there's a screen you didn't capture (e.g. a phase-detail modal), drop the screenshot into that folder and I'll fold it in.