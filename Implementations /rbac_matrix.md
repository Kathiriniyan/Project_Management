# 05 — RBAC: Roles, Permissions, Privileges

---

## 1. Role definitions (seeded by `BootstrapService`)

```ts
export const SYSTEM_ROLES = [
  { key:'SUPER_ADMIN',     name:'Super Admin',      level:100, isGlobal:true,  colorHex:'#EF4444' },
  { key:'ADMIN',           name:'Admin',            level:90,  isGlobal:true,  colorHex:'#F59300' },
  { key:'PROCUREMENT',     name:'Procurement',      level:75,  isGlobal:true,  colorHex:'#8B5CF6' },
  { key:'PROJECT_MANAGER', name:'Project Manager',  level:70,  isGlobal:false, colorHex:'#3B82F6' },
  { key:'SITE_ENGINEER',   name:'Site Engineer',    level:50,  isGlobal:false, colorHex:'#0EA5E9' },
  { key:'SUPERVISOR',      name:'Supervisor',       level:40,  isGlobal:false, colorHex:'#14B8A6' },
  { key:'LABOUR',          name:'Labour',           level:20,  isGlobal:false, colorHex:'#64748B' },
  { key:'CLIENT',          name:'Client',           level:10,  isGlobal:false, colorHex:'#94A3B8' },
];
```

`isGlobal: true` means the `ProjectScopeGuard` is bypassed — the role sees the whole organisation. Everyone else is confined to projects where a `ProjectMember` row exists.

**Two-layer model, stated once more because it's the thing prototypes always get wrong:**

```
Layer 1  ORG ROLE   — what kind of actions this person can ever perform
Layer 2  PROJECT ROLE — which projects, and what they can do inside each

Access = Layer1.permissions ∩ (Layer2 membership OR Layer1.isGlobal)
```

A user can be `SITE_ENGINEER` org-wide but `SUPERVISOR` on one specific project — the project role can only *narrow or reshape within* what the org role already allows, never grant a permission the org role lacks.

---

## 2. Permission matrix

Legend: **✔** full · **◐** own/assigned records only · **▣** projects they're a member of · **✘** none

| Permission | SUPER | ADMIN | PROCURE | PM | ENGINEER | SUPER­VISOR | LABOUR | CLIENT |
|---|:--:|:--:|:--:|:--:|:--:|:--:|:--:|:--:|
| **Projects** |||||||||
| project:create | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ |
| project:read | ✔ | ✔ | ✔ | ▣ | ▣ | ▣ | ▣ | ◐ |
| project:read_all | ✔ | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ |
| project:update | ✔ | ✔ | ✘ | ▣ | ✘ | ✘ | ✘ | ✘ |
| project:change_status | ✔ | ✔ | ✘ | ▣ | ✘ | ✘ | ✘ | ✘ |
| project:delete / archive | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ |
| project:manage_members | ✔ | ✔ | ✘ | ▣ | ✘ | ✘ | ✘ | ✘ |
| **Phases & milestones** |||||||||
| phase:create / update | ✔ | ✔ | ✘ | ▣ | ▣ | ✘ | ✘ | ✘ |
| phase:delete | ✔ | ✔ | ✘ | ▣ | ✘ | ✘ | ✘ | ✘ |
| boq:manage | ✔ | ✔ | ✘ | ▣ | ✘ | ✘ | ✘ | ✘ |
| milestone:manage | ✔ | ✔ | ✘ | ▣ | ✘ | ✘ | ✘ | ✘ |
| **Tasks** |||||||||
| task:create | ✔ | ✔ | ✘ | ▣ | ▣ | ▣ | ✘ | ✘ |
| task:read | ✔ | ✔ | ✘ | ▣ | ▣ | ▣ | ◐ | ✘ |
| task:update | ✔ | ✔ | ✘ | ▣ | ▣ | ▣ | ✘ | ✘ |
| task:assign | ✔ | ✔ | ✘ | ▣ | ▣ | ▣ | ✘ | ✘ |
| task:update_own_progress | ✔ | ✔ | ✘ | ▣ | ▣ | ▣ | ◐ | ✘ |
| task:delete | ✔ | ✔ | ✘ | ▣ | ✘ | ✘ | ✘ | ✘ |
| **Site operations** |||||||||
| attendance:mark | ✔ | ✔ | ✘ | ▣ | ▣ | ▣ | ✘ | ✘ |
| attendance:read | ✔ | ✔ | ✘ | ▣ | ▣ | ▣ | ◐ | ✘ |
| attendance:self_checkin | ✘ | ✘ | ✘ | ✔ | ✔ | ✔ | ✔ | ✘ |
| daily_report:create | ✔ | ✔ | ✘ | ▣ | ▣ | ▣ | ✘ | ✘ |
| daily_report:read | ✔ | ✔ | ✘ | ▣ | ▣ | ▣ | ✘ | ✘ |
| time_log:create | ✔ | ✔ | ✘ | ▣ | ▣ | ▣ | ◐ | ✘ |
| time_log:approve | ✔ | ✔ | ✘ | ▣ | ✘ | ▣ | ✘ | ✘ |
| **Material requests** |||||||||
| material_request:create | ✔ | ✔ | ✔ | ▣ | ▣ | ▣ | ✘ | ✘ |
| material_request:read | ✔ | ✔ | ✔ | ▣ | ▣ | ◐ | ✘ | ✘ |
| material_request:submit | ✔ | ✔ | ✔ | ▣ | ▣ | ◐ | ✘ | ✘ |
| material_request:approve | ✔ | ✔ | ✘ | ▣ | ✘ | ✘ | ✘ | ✘ |
| material_request:reject | ✔ | ✔ | ✘ | ▣ | ✘ | ✘ | ✘ | ✘ |
| material_request:cancel | ✔ | ✔ | ✔ | ▣ | ◐ | ✘ | ✘ | ✘ |
| **Special items** |||||||||
| special_item:create | ✔ | ✔ | ✔ | ▣ | ▣ | ✘ | ✘ | ✘ |
| special_item:promote_to_catalog | ✔ | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ |
| **Vendors & catalog** |||||||||
| vendor:read | ✔ | ✔ | ✔ | ✔ | ✔ | ✘ | ✘ | ✘ |
| vendor:create / update | ✔ | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ |
| vendor:blacklist | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ |
| vendor:rate | ✔ | ✔ | ✔ | ▣ | ✘ | ✘ | ✘ | ✘ |
| material:read | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✘ | ✘ |
| material:create / update | ✔ | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ |
| material:delete | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ |
| **RFQ, quotations, POs** |||||||||
| rfq:create / send | ✔ | ✔ | ✔ | ▣ | ✘ | ✘ | ✘ | ✘ |
| rfq:read | ✔ | ✔ | ✔ | ▣ | ✘ | ✘ | ✘ | ✘ |
| quotation:read | ✔ | ✔ | ✔ | ▣ | ✘ | ✘ | ✘ | ✘ |
| quotation:create (record a quote) | ✔ | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ |
| quotation:award | ✔ | ✔ | ✘ | ▣ | ✘ | ✘ | ✘ | ✘ |
| purchase_order:create | ✔ | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ |
| purchase_order:issue | ✔ | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ |
| goods_receipt:create | ✔ | ✔ | ✔ | ▣ | ▣ | ▣ | ✘ | ✘ |
| inventory:read | ✔ | ✔ | ✔ | ▣ | ▣ | ▣ | ✘ | ✘ |
| inventory:adjust | ✔ | ✔ | ✔ | ▣ | ▣ | ✘ | ✘ | ✘ |
| **Finance** |||||||||
| budget:read | ✔ | ✔ | ✔ | ▣ | ✘ | ✘ | ✘ | ✘ |
| budget:manage | ✔ | ✔ | ✘ | ▣ | ✘ | ✘ | ✘ | ✘ |
| cost:read | ✔ | ✔ | ✔ | ▣ | ✘ | ✘ | ✘ | ✘ |
| cost:create | ✔ | ✔ | ✔ | ▣ | ✘ | ✘ | ✘ | ✘ |
| variation:manage | ✔ | ✔ | ✘ | ▣ | ✘ | ✘ | ✘ | ✘ |
| invoice:read | ✔ | ✔ | ✔ | ▣ | ✘ | ✘ | ✘ | ◐ |
| invoice:manage | ✔ | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ |
| payment:record | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ |
| **Quality & safety** |||||||||
| inspection:create / conduct | ✔ | ✔ | ✘ | ▣ | ▣ | ✘ | ✘ | ✘ |
| snag:create | ✔ | ✔ | ✘ | ▣ | ▣ | ▣ | ✘ | ✘ |
| snag:assign | ✔ | ✔ | ✘ | ▣ | ▣ | ✘ | ✘ | ✘ |
| snag:resolve | ✔ | ✔ | ✘ | ▣ | ▣ | ▣ | ◐ | ✘ |
| snag:verify | ✔ | ✔ | ✘ | ▣ | ▣ | ✘ | ✘ | ✘ |
| incident:report | ✔ | ✔ | ✘ | ▣ | ▣ | ▣ | ◐ | ✘ |
| incident:manage | ✔ | ✔ | ✘ | ▣ | ✘ | ✘ | ✘ | ✘ |
| **Content** |||||||||
| file:upload | ✔ | ✔ | ✔ | ▣ | ▣ | ▣ | ◐ | ✘ |
| file:delete | ✔ | ✔ | ✔ | ▣ | ◐ | ◐ | ✘ | ✘ |
| document:read | ✔ | ✔ | ✔ | ▣ | ▣ | ▣ | ✘ | ◐ |
| document:manage | ✔ | ✔ | ✔ | ▣ | ▣ | ✘ | ✘ | ✘ |
| comment:create | ✔ | ✔ | ✔ | ▣ | ▣ | ▣ | ◐ | ◐ |
| **Administration** |||||||||
| user:read | ✔ | ✔ | ✔ | ✔ | ✔ | ▣ | ✘ | ✘ |
| user:create / invite | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ |
| user:update | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ |
| user:deactivate | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ |
| role:read | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ |
| role:manage | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ |
| settings:manage | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ |
| audit:read | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ |
| report:export | ✔ | ✔ | ✔ | ▣ | ✘ | ✘ | ✘ | ✘ |
| user:impersonate | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ |

---

## 3. Special rules that the matrix alone doesn't express

1. **Self-approval is blocked.** A PM who raised a material request cannot approve it, even with `material_request:approve`. Enforced in `ApprovalService`: `if (approval.approverId === request.requestedById) → escalate to the next step`.
2. **Financial threshold escalation.** Above the configured amount, PM approval is necessary but not sufficient — an ADMIN step is appended. See `settings/approvals`.
3. **LABOUR sees only assigned rows.** `task:read` for LABOUR is filtered to `assignees.some({ userId })`. There is no "all tasks in project" view for them.
4. **CLIENT never sees money that isn't theirs.** The client portal serialiser strips `budget`, `actualCost`, vendor names, quotations, and internal comments. It's a **separate response DTO**, not a filtered version of the internal one — filtering by omission is how leaks happen.
5. **Blacklisted vendors** cannot be selected on new RFQs/POs regardless of permission; existing records remain readable.
6. **Closed projects are read-only** for everyone except SUPER_ADMIN, who can reopen with a reason (audited).
7. **Role changes are audited and take effect on next token refresh** (≤15 min) or immediately if the admin clicks "force re-auth", which revokes the user's sessions.
8. **SUPER_ADMIN cannot be deleted or demoted if it's the last one** — the service counts active SUPER_ADMIN users and refuses.
9. **Impersonation** writes an `IMPERSONATE` audit row, issues a token with `impersonatedBy` claim, is capped at 30 minutes, and cannot perform `payment:record`, `role:manage`, or `user:delete`.

---

## 4. Navigation visibility per role

The sidebar is generated from a declarative config, filtered by permission — never hard-coded per role.

```ts
export const NAV: NavItem[] = [
  { label:'Dashboard',         href:'/dashboard',          icon:'LayoutGrid',  perm:null },
  { label:'My Tasks',          href:'/my-tasks',           icon:'ListChecks',  perm:'task:update_own_progress', roles:['LABOUR','SUPERVISOR','SITE_ENGINEER'] },
  { label:'My Approvals',      href:'/my-approvals',       icon:'CheckSquare', perm:'material_request:approve', badge:'pendingApprovals' },
  { label:'Projects',          href:'/projects',           icon:'Building2',   perm:'project:read' },
  { label:'Tasks',             href:'/tasks',              icon:'ListTodo',    perm:'task:read' },
  { label:'Material Requests', href:'/material-requests',  icon:'Package',     perm:'material_request:read', badge:'pendingRequests' },
  { label:'RFQs',              href:'/rfqs',               icon:'FileSearch',  perm:'rfq:read' },
  { label:'Quotations',        href:'/quotations',         icon:'FileText',    perm:'quotation:read' },
  { label:'Purchase Orders',   href:'/purchase-orders',    icon:'ScrollText',  perm:'purchase_order:create' },
  { label:'Materials Catalog', href:'/materials',          icon:'Boxes',       perm:'material:read' },
  { label:'Inventory',         href:'/inventory',          icon:'Warehouse',   perm:'inventory:read' },
  { label:'Vendors',           href:'/vendors',            icon:'Truck',       perm:'vendor:read' },
  { label:'Equipment',         href:'/equipment',          icon:'Forklift',    perm:'equipment:read' },
  { label:'Reports',           href:'/reports',            icon:'BarChart3',   perm:'report:export' },
  { label:'Users',             href:'/users',              icon:'Users',       perm:'user:read' },
  { label:'Roles',             href:'/roles',              icon:'ShieldCheck', perm:'role:read' },
  { label:'Audit Log',         href:'/audit-log',          icon:'History',     perm:'audit:read' },
  { label:'Settings',          href:'/settings/profile',   icon:'Settings',    perm:null },
];
```

Resulting sidebars:

- **SUPER_ADMIN / ADMIN** — everything.
- **PROCUREMENT** — Dashboard, Material Requests, RFQs, Quotations, POs, Catalog, Inventory, Vendors, Reports, Settings.
- **PROJECT_MANAGER** — Dashboard, My Approvals, Projects, Tasks, Material Requests, RFQs, Quotations, Catalog, Inventory, Vendors, Reports, Settings.
- **SITE_ENGINEER** — Dashboard, My Tasks, Projects, Tasks, Material Requests, Catalog, Vendors, Settings.
- **SUPERVISOR** — Dashboard, My Tasks, Projects, Tasks, Inventory, Settings.
- **LABOUR** — My Tasks, Attendance, Settings. (Mobile bottom tab bar: Tasks · Attendance · Photos · Profile.)
- **CLIENT** — separate portal shell: Overview, Progress, Gallery, Documents, Invoices.

---

## 5. RBAC test plan

`test/rbac.e2e-spec.ts` — a table-driven test that is the guard against every future regression:

```ts
const CASES = [
  { role:'LABOUR',        method:'GET',   path:'/projects',                     expect:200, assert:'onlyMemberProjects' },
  { role:'LABOUR',        method:'POST',  path:'/projects',                     expect:403 },
  { role:'LABOUR',        method:'GET',   path:'/material-requests',            expect:403 },
  { role:'LABOUR',        method:'PATCH', path:'/tasks/:otherUsersTask/progress', expect:403 },
  { role:'SITE_ENGINEER', method:'POST',  path:'/material-requests/:id/approve', expect:403 },
  { role:'PROJECT_MANAGER', method:'POST', path:'/material-requests/:ownRequest/approve', expect:403, why:'self-approval' },
  { role:'PROJECT_MANAGER', method:'GET', path:'/projects/:notAMember',         expect:403 },
  { role:'CLIENT',        method:'GET',   path:'/projects/:own',                expect:200, assert:'noBudgetField' },
  { role:'CLIENT',        method:'GET',   path:'/vendors',                      expect:403 },
  { role:'PROCUREMENT',   method:'POST',  path:'/quotations/:id/award',         expect:403 },
  { role:'ADMIN',         method:'PATCH', path:'/roles/:id/permissions',        expect:403, why:'role:manage is SUPER only' },
  // …one row per (role, sensitive endpoint)
];
```

Run it in CI on every PR. If someone adds an endpoint without a guard, a `403`-expecting row turns green-when-it-should-be-red and the reviewer sees it.