import { NAV, PERMISSION_CATALOGUE, PERMISSION_KEYS, SYSTEM_ROLES, resolveRolePermissions } from "@nexusbuild/permissions";

/**
 * The access model asserted rather than described (07-ROADMAP-BACKLOG.md 13.1).
 *
 * A full 8-roles × 60-endpoints e2e sweep needs a live database; these are the
 * invariants that can be proven from the definitions alone, and they catch the
 * class of bug where a role or nav entry references a permission that no longer
 * exists.
 */
describe("permission catalogue", () => {
  it("has no duplicate keys", () => {
    expect(new Set(PERMISSION_KEYS).size).toBe(PERMISSION_KEYS.length);
  });

  it("uses resource:action consistently", () => {
    for (const permission of PERMISSION_CATALOGUE) {
      expect(permission.key).toBe(`${permission.resource}:${permission.action}`);
      expect(permission.key).toMatch(/^[a-z_]+:[a-z_]+$/);
      expect(permission.description.length).toBeGreaterThan(0);
    }
  });
});

describe("system roles", () => {
  it("defines the eight roles the plan calls for", () => {
    expect(SYSTEM_ROLES.map((role) => role.key).sort()).toEqual(
      ["ADMIN", "CLIENT", "LABOUR", "PROCUREMENT", "PROJECT_MANAGER", "SITE_ENGINEER", "SUPERVISOR", "SUPER_ADMIN"].sort(),
    );
  });

  it("only ever grants permissions that exist", () => {
    for (const role of SYSTEM_ROLES) {
      const unknown = resolveRolePermissions(role).filter((key) => !PERMISSION_KEYS.includes(key));
      expect({ role: role.key, unknown }).toEqual({ role: role.key, unknown: [] });
    }
  });

  it("grants every permission to SUPER_ADMIN and nothing beyond it to anyone else", () => {
    const superAdmin = SYSTEM_ROLES.find((role) => role.key === "SUPER_ADMIN")!;
    expect(resolveRolePermissions(superAdmin).sort()).toEqual([...PERMISSION_KEYS].sort());

    for (const role of SYSTEM_ROLES) {
      expect(resolveRolePermissions(role).length).toBeLessThanOrEqual(PERMISSION_KEYS.length);
    }
  });

  it("scopes exactly the three global roles", () => {
    expect(SYSTEM_ROLES.filter((role) => role.isGlobal).map((role) => role.key).sort()).toEqual(["ADMIN", "PROCUREMENT", "SUPER_ADMIN"]);
  });

  it("orders roles by seniority without ties", () => {
    const levels = SYSTEM_ROLES.map((role) => role.level);
    expect(new Set(levels).size).toBe(levels.length);
  });
});

describe("separation of duties", () => {
  const permissionsFor = (key: string) => resolveRolePermissions(SYSTEM_ROLES.find((role) => role.key === key)!);

  it("keeps ADMIN out of role management and impersonation", () => {
    const admin = permissionsFor("ADMIN");
    expect(admin).not.toContain("role:manage");
    expect(admin).not.toContain("user:impersonate");
  });

  it("does not let LABOUR approve, order or pay for anything", () => {
    const labour = permissionsFor("LABOUR");
    for (const forbidden of ["material_request:approve", "purchase_order:issue", "quotation:award", "payment:record", "user:read", "audit:read"]) {
      expect(labour).not.toContain(forbidden);
    }
  });

  it("restricts LABOUR to updating progress on its own work", () => {
    const labour = permissionsFor("LABOUR");
    expect(labour).toContain("task:update_own_progress");
    expect(labour).not.toContain("task:update");
    expect(labour).not.toContain("task:create");
  });

  it("keeps CLIENT read-only apart from commenting", () => {
    const client = permissionsFor("CLIENT");
    // Posting a comment is the one write a client portal user has — it is how
    // they raise a query against their own project.
    const writeish = client.filter((key) => /:(create|update|delete|approve|issue|award|manage|record|deactivate|blacklist)$/.test(key));
    expect(writeish).toEqual(["comment:create"]);
  });

  it("separates raising a request from awarding the work", () => {
    // Procurement runs the market; only a PM (or admin) may award and approve.
    const procurement = permissionsFor("PROCUREMENT");
    expect(procurement).toContain("rfq:send");
    expect(procurement).not.toContain("quotation:award");
    expect(procurement).not.toContain("material_request:approve");
  });

  it("does not let a site engineer approve the requests they raise", () => {
    const engineer = permissionsFor("SITE_ENGINEER");
    expect(engineer).toContain("material_request:create");
    expect(engineer).not.toContain("material_request:approve");
  });

  it("gives only SUPER_ADMIN and ADMIN the ability to record payments", () => {
    const canPay = SYSTEM_ROLES.filter((role) => resolveRolePermissions(role).includes("payment:record")).map((role) => role.key);
    expect(canPay.sort()).toEqual(["ADMIN", "SUPER_ADMIN"]);
  });
});

describe("navigation", () => {
  it("never references a permission that does not exist", () => {
    const unknown = NAV.filter((item) => item.perm !== null && !PERMISSION_KEYS.includes(item.perm)).map((item) => item.perm);
    expect(unknown).toEqual([]);
  });

  it("routes every entry to an absolute path", () => {
    for (const item of NAV) expect(item.href).toMatch(/^\//);
  });

  it("shows SUPER_ADMIN everything", () => {
    const superAdmin = SYSTEM_ROLES.find((role) => role.key === "SUPER_ADMIN")!;
    const granted = resolveRolePermissions(superAdmin);
    const visible = NAV.filter((item) => (!item.perm || granted.includes(item.perm)) && (!item.roles || item.roles.includes("SUPER_ADMIN")));
    // Only the role-restricted "My Tasks" entry is hidden from a super admin.
    expect(NAV.length - visible.length).toBe(1);
  });

  it("shows LABOUR only its own work, and never procurement or admin screens", () => {
    const labour = SYSTEM_ROLES.find((role) => role.key === "LABOUR")!;
    const granted = resolveRolePermissions(labour);
    const visible = NAV.filter((item) => (!item.perm || granted.includes(item.perm)) && (!item.roles || item.roles.includes("LABOUR"))).map((item) => item.href);

    expect(visible).toContain("/my-tasks");
    for (const forbidden of ["/vendors", "/purchase-orders", "/rfqs", "/quotations", "/users", "/roles", "/audit-log", "/reports", "/invoices"]) {
      expect(visible).not.toContain(forbidden);
    }
  });
});
