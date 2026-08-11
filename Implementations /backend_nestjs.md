# 03 — Backend (NestJS)

---

## 1. Module tree

```
src/modules/
├── auth/                 login, refresh, logout, reset, verify, MFA, sessions
├── users/                CRUD, invite, activate, avatar, profile
├── roles/                roles + permission matrix editing
├── organisation/         org profile, settings, departments
├── projects/             CRUD, status machine, members, stats
├── phases/               CRUD, reorder, progress recalculation
├── milestones/
├── tasks/                CRUD, assign, status, progress, dependencies, board view
├── time-logs/
├── attendance/
├── daily-reports/
├── vendors/              CRUD, rating, performance
├── materials/            catalog + categories
├── special-items/        project-specific products
├── material-requests/    CRUD, submit, approval chain, status machine
├── rfq/                  issue, invite vendors, close, award
├── quotations/           CRUD, submit, compare, award
├── purchase-orders/      issue, acknowledge, close
├── goods-receipt/        receive, partial receipt, reject
├── inventory/            stock, movements, transfers
├── budgets/              budget + BOQ lines
├── costs/                cost entries, variance report
├── variations/
├── invoices/             + payments
├── inspections/          + checklist items
├── snags/
├── safety-incidents/
├── equipment/            + allocations
├── documents/            + versions
├── files/                presign, complete, delete, serve
├── comments/             + mentions
├── notifications/        centre, preferences, gateway
├── activity/             feed
├── audit/                query audit log
├── search/               global full-text
├── reports/              aggregates, exports (CSV/PDF/XLSX)
├── dashboard/            role-specific aggregate endpoints
└── health/               liveness, readiness, metrics
```

Each module folder:
```
projects/
├── projects.module.ts
├── projects.controller.ts
├── projects.service.ts
├── projects.repository.ts     # all Prisma access lives here
├── dto/
│   ├── create-project.dto.ts
│   ├── update-project.dto.ts
│   ├── query-projects.dto.ts
│   └── project-response.dto.ts
├── events/
│   └── project-created.event.ts
├── listeners/
│   └── project.listener.ts
└── projects.service.spec.ts
```

---

## 2. Authentication design

### 2.1 Token scheme

| Token | Algorithm | TTL | Storage | Claims |
|---|---|---|---|---|
| **Access** | RS256 | 15 min | in-memory on client + httpOnly cookie for SSR | `sub, orgId, roleKey, perms[], sid, jti, iat, exp, iss, aud` |
| **Refresh** | opaque 256-bit random, sha256-hashed in DB | 14 days | httpOnly, Secure, SameSite=Strict cookie, path=`/auth` | none — it's a DB lookup |

Why an opaque refresh token rather than a JWT: it must be revocable instantly and support **reuse detection**, which a self-contained JWT can't do without a denylist anyway.

Access tokens carry the permission array so the guard doesn't hit the DB on every request. Cache invalidation: when a role's permissions change, bump `Role.updatedAt` and store `role:{id}:v` in Redis; the guard compares the token's `rv` claim against the current version and forces a refresh if stale.

### 2.2 Refresh rotation with reuse detection

```
POST /auth/refresh  (refresh cookie)
  1. hash the presented token → look up RefreshToken by tokenHash
  2. not found                       → 401, log AUDIT LOGIN_FAILED
  3. revokedAt != null OR usedAt != null
        → TOKEN REUSE DETECTED
        → revoke the ENTIRE family (all tokens with same `family`)
        → revoke the Session
        → send "suspicious activity" email
        → 401
  4. expiresAt < now                 → 401
  5. mark usedAt = now
  6. issue new refresh token, same `family`, set replacedById
  7. issue new access token
  8. touch Session.lastSeenAt
  9. return { accessToken, expiresIn } + Set-Cookie new refresh
```

A 30-second grace window on `usedAt` prevents false positives when two browser tabs refresh simultaneously — compare `usedAt` against `now - 30s` before treating it as reuse.

### 2.3 Endpoints

```
POST   /auth/login                 { email, password, rememberMe? }      → { user, accessToken, expiresIn }
POST   /auth/refresh                                                     → { accessToken, expiresIn }
POST   /auth/logout                                                      → revoke current session
POST   /auth/logout-all                                                  → revoke every session for the user
GET    /auth/me                                                          → user + role + permissions + projects
PATCH  /auth/me                    { firstName, lastName, phone, locale, timezone }
POST   /auth/change-password       { currentPassword, newPassword }      → revokes all other sessions
POST   /auth/forgot-password       { email }                             → always 204 (no user enumeration)
POST   /auth/reset-password        { token, newPassword }
POST   /auth/verify-email          { token }
POST   /auth/resend-verification
GET    /auth/sessions                                                    → device list
DELETE /auth/sessions/:id                                                → revoke one device
POST   /auth/mfa/setup                                                   → { secret, qrDataUrl }
POST   /auth/mfa/enable            { code }                              → { backupCodes[] }
POST   /auth/mfa/disable           { password }
POST   /auth/mfa/verify            { mfaToken, code }                    → completes login
POST   /auth/accept-invitation     { token, password, firstName, lastName }
POST   /auth/impersonate/:userId                                         → SUPER_ADMIN only, audited
```

### 2.4 Login hardening

- bcrypt cost 12; compare against a dummy hash when the user doesn't exist so response time doesn't leak existence.
- `failedLoginCount` increments; at `LOGIN_MAX_ATTEMPTS` set `lockedUntil = now + 15min` and email the user.
- Throttle `/auth/login` to 5 req/min per IP **and** 10/hour per email, in Redis.
- On success: reset counters, create `Session`, write `AuditLog(LOGIN)`, emit `user.logged_in`.
- If `mustChangePassword` → return `{ requiresPasswordChange: true }` and issue a short-lived scoped token that only permits `/auth/change-password`.
- If `mfaEnabled` → return `{ requiresMfa: true, mfaToken }` (5-min TTL) instead of an access token.

---

## 3. Admin bootstrap (your explicit requirement)

Runs on **every application boot**, before the HTTP server starts listening. Idempotent — safe to run a hundred times, safe to run concurrently on N replicas.

`src/bootstrap/bootstrap.service.ts`:

```ts
@Injectable()
export class BootstrapService implements OnApplicationBootstrap {
  private readonly logger = new Logger(BootstrapService.name);

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private redis: RedisService,
  ) {}

  async onApplicationBootstrap() {
    // Distributed lock so only one replica seeds
    const lock = await this.redis.acquireLock('bootstrap', 30_000);
    if (!lock) return this.logger.log('Bootstrap held by another replica, skipping');

    try {
      await this.prisma.$transaction(async (tx) => {
        await this.syncPermissions(tx);   // 1. upsert the permission catalogue
        await this.syncSystemRoles(tx);   // 2. upsert 8 system roles + their permissions
        const org = await this.ensureOrganisation(tx);  // 3. default org
        await this.ensureSuperAdmin(tx, org.id);        // 4. the bootstrapped admin
        await this.ensureDefaultSettings(tx, org.id);
      });
    } finally {
      await this.redis.releaseLock('bootstrap');
    }
  }

  /** Permission catalogue is code-owned; DB is a mirror of it. */
  private async syncPermissions(tx: Prisma.TransactionClient) {
    for (const p of PERMISSION_CATALOGUE) {            // from packages/permissions
      await tx.permission.upsert({
        where:  { key: p.key },
        update: { description: p.description, group: p.group, resource: p.resource, action: p.action },
        create: p,
      });
    }
    // remove permissions that no longer exist in code
    await tx.permission.deleteMany({
      where: { key: { notIn: PERMISSION_CATALOGUE.map(p => p.key) } },
    });
  }

  private async syncSystemRoles(tx: Prisma.TransactionClient) {
    for (const def of SYSTEM_ROLES) {                  // SUPER_ADMIN … CLIENT
      const role = await tx.role.upsert({
        where:  { orgId_key: { orgId: null, key: def.key } },
        update: { name: def.name, description: def.description, isGlobal: def.isGlobal, level: def.level },
        create: { ...def, isSystem: true, orgId: null },
      });
      const perms = await tx.permission.findMany({
        where: { key: { in: resolveRolePermissions(def) } },   // '*' expands to all
      });
      // replace the mapping wholesale so code stays the source of truth
      await tx.rolePermission.deleteMany({ where: { roleId: role.id } });
      await tx.rolePermission.createMany({
        data: perms.map(p => ({ roleId: role.id, permissionId: p.id })),
        skipDuplicates: true,
      });
    }
  }

  private async ensureSuperAdmin(tx: Prisma.TransactionClient, orgId: string) {
    const email = this.config.get('BOOTSTRAP_ADMIN_EMAIL').toLowerCase();
    const existing = await tx.user.findUnique({ where: { orgId_email: { orgId, email } } });
    if (existing) {
      this.logger.log(`Bootstrap admin already present (${email}) — no action`);
      return existing;
    }

    const rawPassword = this.config.get('BOOTSTRAP_ADMIN_PASSWORD');
    if (!rawPassword || rawPassword.length < 12) {
      throw new Error('BOOTSTRAP_ADMIN_PASSWORD must be set and at least 12 characters');
    }

    const role = await tx.role.findFirstOrThrow({ where: { key: 'SUPER_ADMIN', isSystem: true } });
    const user = await tx.user.create({
      data: {
        orgId, email, roleId: role.id,
        firstName: this.config.get('BOOTSTRAP_ADMIN_NAME')?.split(' ')[0] ?? 'System',
        lastName:  'Administrator',
        passwordHash: await bcrypt.hash(rawPassword, this.config.get('BCRYPT_ROUNDS')),
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
        mustChangePassword: this.config.get('BOOTSTRAP_FORCE_PASSWORD_CHANGE') === 'true',
        employeeCode: 'BC-0001',
        designation: 'System Administrator',
      },
    });

    await tx.auditLog.create({
      data: { orgId, action: 'CREATE', entityType: 'User', entityId: user.id,
              summary: `Bootstrap super admin ${email} created on first boot` },
    });
    this.logger.warn(`★ Bootstrap super admin created: ${email} — change this password immediately`);
    return user;
  }
}
```

**Behaviour you asked for:** the admin does not exist in any migration or SQL dump. Start the app against a completely empty database and it appears. Start it again and nothing duplicates, because `ensureSuperAdmin` short-circuits on the unique `(orgId, email)` lookup. If `BOOTSTRAP_FORCE_PASSWORD_CHANGE=true`, the first login redirects to a forced password-change screen before anything else is reachable.

---

## 4. RBAC implementation

### 4.1 Permission catalogue (`packages/permissions/index.ts`)

Format `resource:action`. ~140 permissions. Excerpt:

```ts
export const PERMISSION_CATALOGUE = [
  // Projects
  { key: 'project:create',   resource: 'project', action: 'create',  group: 'Projects',   description: 'Create projects' },
  { key: 'project:read',     resource: 'project', action: 'read',    group: 'Projects',   description: 'View projects they are a member of' },
  { key: 'project:read_all', resource: 'project', action: 'read_all',group: 'Projects',   description: 'View every project in the organisation' },
  { key: 'project:update',   resource: 'project', action: 'update',  group: 'Projects',   description: 'Edit project details' },
  { key: 'project:delete',   resource: 'project', action: 'delete',  group: 'Projects',   description: 'Archive or delete projects' },
  { key: 'project:manage_members', ... },
  { key: 'project:change_status',  ... },
  // Tasks
  'task:create','task:read','task:update','task:delete','task:assign','task:update_own_progress',
  // Material requests
  'material_request:create','material_request:read','material_request:update','material_request:submit',
  'material_request:approve','material_request:reject','material_request:cancel',
  // Procurement
  'vendor:*','material:*','special_item:*','rfq:*','quotation:read','quotation:create','quotation:award',
  'purchase_order:create','purchase_order:issue','goods_receipt:create','inventory:read','inventory:adjust',
  // Finance
  'budget:read','budget:manage','cost:read','cost:create','invoice:*','payment:*',
  // Quality & safety
  'inspection:*','snag:create','snag:read','snag:assign','snag:resolve','snag:verify','incident:*',
  // Admin
  'user:create','user:read','user:update','user:deactivate','user:invite',
  'role:read','role:manage','audit:read','settings:manage','report:export','user:impersonate',
] as const;
```

### 4.2 Guards

```ts
// @Permissions('material_request:approve')
@Injectable()
export class PermissionsGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const required = this.reflector.getAllAndOverride<string[]>(PERMS_KEY, [
      ctx.getHandler(), ctx.getClass(),
    ]);
    if (!required?.length) return true;
    const { user } = ctx.switchToHttp().getRequest();
    const ok = required.every(p => user.permissions.includes(p) || user.permissions.includes('*'));
    if (!ok) throw new ForbiddenException({
      code: 'INSUFFICIENT_PERMISSIONS', required,
    });
    return true;
  }
}

// @ProjectScoped()  — resolves projectId from params, body, or the entity being touched
@Injectable()
export class ProjectScopeGuard implements CanActivate {
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const user = req.user;
    if (user.isGlobalRole) return true;                       // SUPER_ADMIN, ADMIN, PROCUREMENT

    const projectId = await this.resolveProjectId(req);       // param → body → lookup by entity id
    if (!projectId) return true;                              // non-project route

    const memberships = await this.membership.getForUser(user.sub);  // Redis-cached
    const m = memberships.find(x => x.projectId === projectId);
    if (!m) throw new ForbiddenException({ code: 'NOT_A_PROJECT_MEMBER' });

    req.projectRole = m.projectRole;                          // available to services
    return true;
  }
}
```

### 4.3 Row-level filtering

Guards protect single-resource routes. **List routes must also be filtered**, or an engineer requesting `GET /projects` would see everything. Every repository takes an `AccessContext`:

```ts
buildProjectWhere(ctx: AccessContext): Prisma.ProjectWhereInput {
  const base = { orgId: ctx.orgId, deletedAt: null };
  if (ctx.can('project:read_all')) return base;
  if (ctx.roleKey === 'CLIENT')    return { ...base, clientUserId: ctx.userId };
  return { ...base, members: { some: { userId: ctx.userId, leftAt: null } } };
}
```

Apply the same pattern to tasks (`assignees.some` for LABOUR), material requests, and documents. Write an integration test per resource that asserts a LABOUR user's list response contains only their own rows — this is the test suite that matters most.

---

## 5. Endpoint catalogue

Common query string on every list: `?page=1&limit=20&sort=createdAt&order=desc&q=&status=&from=&to=`.
Common response envelope: `{ success, data, meta: { page, limit, total, totalPages }, timestamp }`.

### Users & roles
```
GET    /users                       user:read
POST   /users                       user:create
GET    /users/:id                   user:read
PATCH  /users/:id                   user:update
PATCH  /users/:id/status            user:deactivate     { status }
PATCH  /users/:id/role              user:update         { roleId }
POST   /users/invite                user:invite         { email, roleId, departmentId?, projectIds[] }
POST   /users/:id/resend-invite     user:invite
DELETE /users/:id                   user:deactivate     (soft)
GET    /users/:id/projects
GET    /users/:id/activity
GET    /roles                       role:read
POST   /roles                       role:manage
PATCH  /roles/:id/permissions       role:manage         { permissionKeys[] }
GET    /permissions                 role:read           (grouped for the matrix UI)
```

### Projects
```
GET    /projects                    project:read        (row-filtered)
POST   /projects                    project:create
GET    /projects/:id                project:read + scope
PATCH  /projects/:id                project:update
PATCH  /projects/:id/status         project:change_status  { status, reason }
DELETE /projects/:id                project:delete
GET    /projects/:id/stats                              → budget vs actual, task counts, progress, health
GET    /projects/:id/members
POST   /projects/:id/members        project:manage_members { userId, projectRole, allocationPct }
PATCH  /projects/:id/members/:uid
DELETE /projects/:id/members/:uid
GET    /projects/:id/timeline                           → gantt payload (phases + tasks + deps)
GET    /projects/:id/gallery
POST   /projects/:id/cover
GET    /projects/:id/export?format=pdf|xlsx
```

### Phases, milestones, tasks
```
GET/POST       /projects/:id/phases
PATCH/DELETE   /phases/:id
POST           /projects/:id/phases/reorder     { orderedIds[] }
GET            /phases/:id/boq
GET/POST       /projects/:id/milestones
PATCH          /milestones/:id/achieve

GET    /tasks                        (cross-project, filtered)
GET    /projects/:id/tasks
POST   /projects/:id/tasks
GET    /tasks/:id
PATCH  /tasks/:id
PATCH  /tasks/:id/status             { status, note }
PATCH  /tasks/:id/progress           { progressPct }   task:update_own_progress for LABOUR
POST   /tasks/:id/assignees          { userIds[] }
DELETE /tasks/:id/assignees/:uid
POST   /tasks/:id/dependencies       { dependsOnId, type, lagDays }
GET    /tasks/board?projectId=       → kanban columns
GET    /tasks/my                     → current user's tasks (mobile home screen)
```

### Procurement
```
GET/POST/PATCH/DELETE  /vendors, /vendors/:id
GET    /vendors/:id/performance
GET    /vendors/:id/materials
POST   /vendors/:id/rate                { score, comment }

GET/POST  /materials, /material-categories
PATCH/DELETE /materials/:id
POST   /materials/import                 (CSV bulk upload)
GET    /materials/low-stock

GET/POST /projects/:id/special-items
PATCH    /special-items/:id
POST     /special-items/:id/promote      material:create → copies into catalog

GET    /material-requests                 (filtered by scope)
POST   /projects/:id/material-requests
GET    /material-requests/:id
PATCH  /material-requests/:id
POST   /material-requests/:id/submit
POST   /material-requests/:id/approve     material_request:approve  { comment }
POST   /material-requests/:id/reject      material_request:reject   { reason }
POST   /material-requests/:id/cancel
GET    /material-requests/pending-my-approval
POST   /material-requests/:id/rfq         { vendorIds[], dueAt, terms }

GET/POST /rfqs, /rfqs/:id
POST   /rfqs/:id/close
POST   /rfqs/:id/award                    { quotationId }
GET    /rfqs/:id/comparison               → normalised line-by-line matrix across quotations

GET/POST /quotations
GET    /quotations/:id
PATCH  /quotations/:id
POST   /quotations/:id/submit
POST   /quotations/:id/shortlist
POST   /quotations/:id/award              quotation:award  → creates a draft PO
POST   /quotations/:id/reject             { reason }

GET/POST /purchase-orders
POST   /purchase-orders/:id/issue         → emails the vendor a PDF
POST   /purchase-orders/:id/cancel
GET    /purchase-orders/:id/pdf

GET/POST /purchase-orders/:id/receipts
POST   /goods-receipts/:id/accept
GET    /projects/:id/inventory
POST   /projects/:id/inventory/movements  { materialId, type, quantity, notes }
```

### Platform
```
GET    /notifications?unread=true
PATCH  /notifications/:id/read
POST   /notifications/read-all
GET/PUT /notifications/preferences
GET    /activity?projectId=&limit=
GET    /audit?entityType=&entityId=&userId=&from=&to=    audit:read
GET    /search?q=&types=project,task,material,vendor
POST   /files/presign
POST   /files/:id/complete
DELETE /files/:id
GET    /files/:id/url                     → short-lived presigned GET
GET    /dashboard/summary                 → role-aware payload
GET    /reports/project-cost?projectId=
GET    /reports/procurement-spend?from=&to=
GET    /reports/labour-utilisation?from=&to=
GET    /reports/:key/export?format=csv|xlsx|pdf
GET    /health  /health/ready  /metrics
```

---

## 6. State machines

Implement each as a plain object of allowed transitions plus a permission and a side-effect list. Never scatter `if (status === ...)` through services.

```ts
export const MATERIAL_REQUEST_TRANSITIONS: TransitionMap<RequestStatus> = {
  DRAFT:            { SUBMITTED: { perm: 'material_request:submit',  effects: ['notifyApprovers'] },
                      CANCELLED: { perm: 'material_request:cancel' } },
  SUBMITTED:        { PENDING_APPROVAL: { auto: true } },
  PENDING_APPROVAL: { APPROVED: { perm: 'material_request:approve', guard: 'allApprovalStepsDone',
                                  effects: ['notifyRequester','notifyProcurement'] },
                      REJECTED: { perm: 'material_request:reject',  effects: ['notifyRequester'] } },
  APPROVED:         { RFQ_ISSUED: { perm: 'rfq:create' },
                      ORDERED:    { perm: 'purchase_order:issue' } },
  RFQ_ISSUED:       { QUOTED: { auto: true } },
  QUOTED:           { ORDERED: { perm: 'quotation:award' } },
  ORDERED:          { PARTIALLY_DELIVERED: { auto: true }, DELIVERED: { auto: true },
                      CANCELLED: { perm: 'purchase_order:issue' } },
  PARTIALLY_DELIVERED: { DELIVERED: { auto: true } },
  DELIVERED: {}, REJECTED: {}, CANCELLED: {},
};
```

`TransitionService.apply(entity, to, actor)` checks the map, checks the permission, runs the guard, writes the row + audit entry + activity entry, and emits the domain event — one code path for every status change in the system.

### Approval chain

Configurable per organisation in `SystemSetting['approval.material_request']`:

```json
[
  { "step": 1, "roleKey": "PROJECT_MANAGER", "scope": "project", "thresholdAmount": 0 },
  { "step": 2, "roleKey": "ADMIN",           "scope": "global",  "thresholdAmount": 500000 },
  { "step": 3, "roleKey": "SUPER_ADMIN",     "scope": "global",  "thresholdAmount": 5000000 }
]
```

On submit, the service materialises `Approval` rows for the steps whose `thresholdAmount ≤ request.estimatedTotal`. The request only becomes `APPROVED` when every non-skipped step is `APPROVED`. Any single `REJECTED` short-circuits.

---

## 7. Mail

`MailService` renders MJML → HTML, queues via BullMQ (`mail` queue, 5 attempts, exponential backoff), and logs a `MailLog` row. Driver is swappable (`smtp` / `resend` / `ses` / `log`).

**Templates to build (18):**

| Template | Trigger |
|---|---|
| `welcome-invitation` | user invited — contains accept link, expires 7 days |
| `email-verification` | email change or self-signup |
| `password-reset` | forgot-password, 1-hour token |
| `password-changed` | after change — security notice |
| `suspicious-login` | refresh-token reuse detected or new-device login |
| `account-locked` | too many failed attempts |
| `project-assigned` | added to a project |
| `task-assigned` | task assigned to you |
| `task-due-reminder` | 24h before due (cron) |
| `task-overdue` | daily for overdue tasks |
| `material-request-submitted` | to each approver |
| `material-request-decision` | approved/rejected → requester |
| `rfq-invitation` | to vendor, with the RFQ PDF attached |
| `quotation-received` | to procurement + PM |
| `quotation-awarded` | to winning + losing vendors (different copy) |
| `purchase-order-issued` | to vendor, PO PDF attached |
| `goods-received` | to PM + procurement |
| `invoice-due-reminder` | 3 days before due (cron) |
| `daily-digest` | 18:00 per user — their tasks, approvals pending, overdue items |
| `weekly-project-report` | Monday 08:00 to PM + client |

All templates share a layout with the NEXUS BUILD amber header, a dark footer, and a plain-text alternative. Every mail respects `NotificationPreference` — if the user disabled `EMAIL` for that type, the job is dropped before send.

---

## 8. Notifications

```ts
await this.notifications.dispatch({
  type: 'MATERIAL_REQUEST_APPROVED',
  recipients: [request.requestedById, ...projectManagerIds],
  title: 'Material request approved',
  body: `${approver.firstName} approved ${request.code} — ${money(request.estimatedTotal)}`,
  entityType: 'MaterialRequest',
  entityId: request.id,
  actionUrl: `/projects/${request.projectId}/material-requests/${request.id}`,
  priority: 'HIGH',
});
```

`dispatch()` fans out:
1. Insert a `Notification` row per recipient (batched `createMany`).
2. Emit `notification.new` to `user:{id}` room over Socket.IO.
3. For each recipient whose preference includes `EMAIL`, queue a mail job.
4. For `PUSH`, queue a web-push job (VAPID) — phase 2.
5. Deduplicate: skip if an unread notification with the same `(userId, type, entityId)` was created in the last 5 minutes.

**Digest batching:** low-priority types (`TASK_COMPLETED`, `COMMENT_REPLY`) don't send an immediate email; they accumulate and go out in the 18:00 digest.

---

## 9. Background jobs (BullMQ)

| Queue | Jobs | Schedule |
|---|---|---|
| `mail` | send-email | on demand, 5 retries |
| `media` | image-process (sharp variants + blurhash), virus-scan, pdf-thumbnail | on demand |
| `reports` | generate-pdf, generate-xlsx, project-weekly-report | on demand + Mon 08:00 |
| `recalc` | project-progress, phase-progress, vendor-rating, project-health | on demand + nightly 02:00 |
| `reminders` | task-due-soon (daily 07:00), task-overdue (daily 07:30), invoice-due (daily 09:00), document-expiry (daily 09:00), daily-digest (18:00 per user timezone) | cron |
| `maintenance` | purge-expired-tokens (hourly), archive-audit-logs (monthly), cleanup-orphan-files (nightly), db-backup-verify (daily) | cron |

All cron jobs are BullMQ **repeatable jobs** keyed by name, so N replicas produce one execution. Every job is idempotent and logs start/finish with a correlation id.

---

## 10. Cross-cutting infrastructure

**Global pipes/filters/interceptors registered in `main.ts`:**
```ts
app.useGlobalPipes(new ZodValidationPipe());
app.useGlobalFilters(new AllExceptionsFilter(logger), new PrismaExceptionFilter());
app.useGlobalInterceptors(
  new RequestIdInterceptor(),      // x-request-id, propagated to logs & responses
  new TransformInterceptor(),      // { success, data, meta }
  new TimeoutInterceptor(30_000),
  new AuditInterceptor(auditService),
);
app.use(helmet());
app.enableCors({ origin: config.corsOrigins, credentials: true });
app.use(compression());
```

**Error shape (always):**
```json
{
  "success": false,
  "error": {
    "code": "MATERIAL_REQUEST_INVALID_TRANSITION",
    "message": "Cannot move a DELIVERED request back to APPROVED",
    "details": { "from": "DELIVERED", "to": "APPROVED" }
  },
  "requestId": "01J2...",
  "timestamp": "2026-08-06T09:14:22.331Z"
}
```
Error codes are a TypeScript union in `packages/contracts` so the frontend can switch on them and show a specific message instead of a generic toast.

**Logging:** Pino, JSON in production, with `requestId`, `userId`, `orgId`, `route`, `durationMs`. Never log tokens, password fields, or full request bodies for auth routes.

**OpenAPI:** `@nestjs/swagger` at `/docs`, and `openapi-typescript` generates `apps/web/src/lib/api/schema.d.ts` in CI. A contract change that breaks the frontend fails the build rather than production.

**Testing targets:**
- Unit: every service, mocked repository. ≥80% on services.
- Integration: Testcontainers Postgres + Redis, real Prisma. Cover every state machine transition (valid and invalid) and the full procurement happy path.
- RBAC suite: a parameterised test that, for each of the 8 roles × ~60 endpoints, asserts 200/403. This is the single highest-value test file in the repo.
- E2E: Playwright against a seeded stack — login → create project → add phase → create task → raise request → approve → RFQ → quote → award → PO → receive.