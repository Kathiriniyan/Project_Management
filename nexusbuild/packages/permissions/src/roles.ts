import { PERMISSION_KEYS } from "./catalogue";

export interface SystemRoleDef {
  key: string;
  name: string;
  description: string;
  level: number;
  isGlobal: boolean;
  colorHex: string;
}

/**
 * isGlobal:true bypasses ProjectScopeGuard — the role sees the whole
 * organisation rather than only projects it has a ProjectMember row for.
 */
export const SYSTEM_ROLES: SystemRoleDef[] = [
  { key: "SUPER_ADMIN", name: "Super Admin", description: "Full system access, org settings, impersonation, audit log.", level: 100, isGlobal: true, colorHex: "#EF4444" },
  { key: "ADMIN", name: "Admin", description: "Full operational access: users, vendors, catalog, finance approvals.", level: 90, isGlobal: true, colorHex: "#F59300" },
  { key: "PROCUREMENT", name: "Procurement", description: "Manages vendors, catalog, RFQs, quotations, purchase orders, goods receipt.", level: 75, isGlobal: true, colorHex: "#8B5CF6" },
  { key: "PROJECT_MANAGER", name: "Project Manager", description: "Full control within assigned projects.", level: 70, isGlobal: false, colorHex: "#3B82F6" },
  { key: "SITE_ENGINEER", name: "Site Engineer", description: "Creates tasks, raises requests, uploads progress photos, runs inspections.", level: 50, isGlobal: false, colorHex: "#0EA5E9" },
  { key: "SUPERVISOR", name: "Supervisor", description: "Assigns labour, marks attendance, updates task progress.", level: 40, isGlobal: false, colorHex: "#14B8A6" },
  { key: "LABOUR", name: "Labour", description: "Mobile-first: own tasks, clock in/out, upload photos.", level: 20, isGlobal: false, colorHex: "#64748B" },
  { key: "CLIENT", name: "Client", description: "Read-only portal: own projects' progress, gallery, invoices.", level: 10, isGlobal: false, colorHex: "#94A3B8" },
];

/**
 * Explicit grant list per role, transcribed from 05-RBAC-MATRIX.md.
 * A key present here means the role has the permission; whether the
 * *result set* is further narrowed to "own" or "project member" rows
 * is enforced by ProjectScopeGuard / repository row-filtering, not by
 * omitting the permission itself.
 */
const ROLE_PERMISSION_MATRIX: Record<string, string[]> = {
  SUPER_ADMIN: [...PERMISSION_KEYS],

  ADMIN: PERMISSION_KEYS.filter((k) => k !== "role:manage" && k !== "user:impersonate"),

  PROCUREMENT: [
    "project:read",
    "material_request:create", "material_request:read", "material_request:submit", "material_request:cancel",
    "special_item:create", "special_item:read", "special_item:update", "special_item:promote_to_catalog",
    "vendor:read", "vendor:create", "vendor:update", "vendor:rate",
    "material:read", "material:create", "material:update",
    "rfq:create", "rfq:send", "rfq:read",
    "quotation:read", "quotation:create",
    "purchase_order:create", "purchase_order:issue",
    "goods_receipt:create",
    "inventory:read", "inventory:adjust",
    "equipment:read", "equipment:manage",
    "budget:read", "cost:read", "cost:create",
    "invoice:read", "invoice:manage",
    "file:upload", "file:delete", "document:read", "document:manage", "comment:create",
    "user:read", "report:export",
  ],

  PROJECT_MANAGER: [
    "project:read", "project:update", "project:change_status", "project:manage_members",
    "phase:create", "phase:update", "phase:delete", "boq:manage", "milestone:manage",
    "task:create", "task:read", "task:update", "task:assign", "task:update_own_progress", "task:delete",
    "attendance:mark", "attendance:read", "attendance:self_checkin",
    "daily_report:create", "daily_report:read", "time_log:create", "time_log:approve",
    "material_request:create", "material_request:read", "material_request:update", "material_request:submit",
    "material_request:approve", "material_request:reject", "material_request:cancel",
    "special_item:create", "special_item:read", "special_item:update",
    "vendor:read", "vendor:rate", "material:read",
    "rfq:create", "rfq:send", "rfq:read", "quotation:read", "quotation:award",
    "goods_receipt:create", "inventory:read", "inventory:adjust",
    "budget:read", "budget:manage", "cost:read", "cost:create", "variation:manage",
    "invoice:read",
    "inspection:read", "inspection:create",
    "snag:read", "snag:create", "snag:assign", "snag:resolve", "snag:verify",
    "incident:read", "incident:report", "incident:manage",
    "equipment:read", "equipment:manage", "equipment:allocate",
    "file:upload", "file:delete", "document:read", "document:manage", "comment:create",
    "user:read", "report:export",
  ],

  SITE_ENGINEER: [
    "project:read",
    "phase:create", "phase:update",
    "task:create", "task:read", "task:update", "task:assign", "task:update_own_progress",
    "attendance:mark", "attendance:read", "attendance:self_checkin",
    "daily_report:create", "daily_report:read", "time_log:create",
    "material_request:create", "material_request:read", "material_request:submit", "material_request:cancel",
    "special_item:create", "special_item:read", "special_item:update",
    "vendor:read", "material:read",
    "goods_receipt:create", "inventory:read", "inventory:adjust",
    "inspection:read", "inspection:create",
    "snag:read", "snag:create", "snag:assign", "snag:resolve", "snag:verify",
    "incident:read", "incident:report",
    "equipment:read",
    "file:upload", "file:delete", "document:read", "document:manage", "comment:create",
    "user:read",
  ],

  SUPERVISOR: [
    "project:read",
    "task:create", "task:read", "task:update", "task:assign", "task:update_own_progress",
    "attendance:mark", "attendance:read", "attendance:self_checkin",
    "daily_report:create", "daily_report:read", "time_log:create", "time_log:approve",
    "material_request:create", "material_request:read", "material_request:submit",
    "goods_receipt:create", "inventory:read",
    "snag:read", "snag:create", "snag:resolve", "incident:read", "incident:report",
    "equipment:read",
    "file:upload", "file:delete", "document:read", "comment:create",
    "user:read",
  ],

  LABOUR: [
    "project:read",
    "task:read", "task:update_own_progress",
    "attendance:read", "attendance:self_checkin", "time_log:create",
    "snag:read", "snag:resolve", "incident:read", "incident:report",
    "file:upload", "comment:create",
  ],

  CLIENT: [
    "project:read",
    "invoice:read", "document:read", "comment:create",
  ],
};

export function resolveRolePermissions(def: SystemRoleDef): string[] {
  return ROLE_PERMISSION_MATRIX[def.key] ?? [];
}
