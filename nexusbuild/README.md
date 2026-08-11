# NEXUS BUILD

Construction Project Management Platform — rebuild of the `construction-manager-pro` prototype per the plan in `../Implementations/`.

**Current status: Sprints 1–12 implemented.** Identity and RBAC, projects/phases/tasks, site operations and realtime, the full procurement chain (vendors → catalog → material requests → approvals → RFQ → quotations → award → purchase order → goods receipt → inventory), finance (budgets/BOQ, costs, variations, invoices, payments), quality and safety (inspections, snags, incidents, equipment), and the platform layer (documents, search, reports, role-aware dashboards) are all built end to end, backend and frontend.

Sprints 13–14 (hardening, load testing, production deploy) are **partially** done — see "What's not built" below.

## Stack

Next.js 15 (App Router) + Tailwind · NestJS 11 (Fastify) + PostgreSQL 16 + Prisma · Redis · BullMQ · MinIO/S3 · pnpm + Turborepo.

## Running it locally

### Option A — Docker (matches production topology)

```bash
pnpm install
docker compose -f infra/docker-compose.yml up -d postgres redis minio mailpit
pnpm gen:keys                      # prints JWT_PRIVATE_KEY_BASE64 / JWT_PUBLIC_KEY_BASE64 — paste into apps/api/.env
cp apps/api/.env.example apps/api/.env      # fill in the keys above
cp apps/web/.env.example apps/web/.env
pnpm --filter api prisma:migrate
pnpm dev                           # turbo runs api:4000, worker, web:3000
```

### Option B — no Docker

Run Postgres 14+ and Redis locally (Homebrew: `brew install postgresql redis`), point `DATABASE_URL` / `REDIS_URL` in `apps/api/.env` at them, then:

```bash
pnpm install
pnpm --filter api prisma:generate
pnpm --filter api exec prisma migrate deploy
pnpm --filter @nexusbuild/contracts build
pnpm --filter @nexusbuild/permissions build
pnpm dev
```

On first boot, `BootstrapService` creates the organisation, the 8 system roles with their full permission grants, and a super-admin user from `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD` in `apps/api/.env`. It's idempotent — safe to restart any number of times.

### Demo data

```bash
pnpm seed:demo
```

Adds ~40 users across all 8 roles, 15 vendors, ~300 catalog materials, 5 projects with phases and 200 tasks, budgets and costs, a fully worked procurement chain (request → RFQ → 3 competing quotations → award → PO → goods receipt → inventory → invoice), attendance and daily reports, inspections, snags, incidents and equipment.

It is idempotent (a marker row in `SystemSetting`); `pnpm seed:demo -- --force` wipes the previous demo content and regenerates it. Every seeded user's password is `Demo!2345` — sign in as `demo.project_manager1@nexusbuild.test`, `demo.procurement1@nexusbuild.test`, `demo.site_engineer1@nexusbuild.test` or `demo.labour1@nexusbuild.test` to see how differently the same system presents per role.

## What's deliberately simplified

These are conscious deviations from `07-ROADMAP-BACKLOG.md`, not oversights:

- **PDF generation (10.5).** The purchase order is served as a print-optimised HTML document (`GET /purchase-orders/:id/document`) rather than rendered to PDF by Puppeteer in the worker — headless Chromium is ~300MB of image for one document, and the browser's own print-to-PDF produces the same file. A renderer can be dropped in later against the same HTML.
- **Exports (12.6).** CSV only. XLSX (exceljs) and PDF export are not wired.
- **Full-text search (12.1).** `GET /search` matches with `ILIKE` rather than tsvector columns and GIN indexes. Results and permission scoping are identical; the index work needs a schema migration Prisma would then treat as drift. Swapping it is a change to one function.
- **Mail templates** are plain HTML, not MJML-compiled — same `MailService.send()` contract, so the renderer can change without touching call sites.
- **`MailLog` persistence** isn't in the Prisma schema (`02-DATA-MODEL.md` never defines that model), so mail jobs are logged via Pino instead.
- **The "every controller method needs `@Permissions()` or `@Public()`" lint rule** is not implemented as a custom ESLint rule; it's enforced by review, and the RBAC test suite covers the permission catalogue itself.

## What's not built

- **RBAC e2e sweep against a live database (13.1).** `src/bootstrap/rbac-matrix.spec.ts` proves the invariants that can be checked from the role definitions — no role grants a permission that doesn't exist, LABOUR can't approve or pay for anything, procurement can't award its own market, the sidebar never references a dead permission. The 8-roles × 60-endpoints HTTP sweep still needs a test database.
- **Playwright e2e (13.5), k6 load test (13.6), N+1 audit (13.7), axe pass (13.9).**
- **Sprint 14 deployment work** beyond the existing `infra/` compose files and Nginx config: TLS automation, Prometheus/Grafana, Sentry, backup and restore rehearsal, CD pipeline.
- Deferred by the plan itself: offline mode, push notifications, Gantt editing, client portal polish, multi-currency, i18n.

## Repo layout

See `01-ARCHITECTURE.md` in `../Implementations/` for the full design — the monorepo mirrors it (`apps/api`, `apps/web`, `packages/contracts`, `packages/permissions`, `infra/`).

Two shared packages carry the contract between the apps:

- `packages/permissions` — the ~100-key permission catalogue, the 8 system roles and their grants, and the declarative sidebar. `BootstrapService` mirrors this into the database on every boot, so a permission is added in exactly one place.
- `packages/contracts` — zod schemas and response types shared by both apps, so the API's validation and the frontend's types cannot drift.

## Checks

```bash
pnpm lint && pnpm typecheck && pnpm test:unit && pnpm build
```
