/**
 * The permission string catalogue — single source of truth.
 * Format: "resource:action". BootstrapService mirrors this into the DB
 * on every boot (upsert + delete-orphans), so this file is the only
 * place a permission is ever added, renamed, or removed.
 */
export interface PermissionDef {
  key: string;
  resource: string;
  action: string;
  group: string;
  description: string;
}

function group(groupName: string, defs: Array<[string, string, string]>): PermissionDef[] {
  return defs.map(([resource, action, description]) => ({
    key: `${resource}:${action}`,
    resource,
    action,
    group: groupName,
    description,
  }));
}

export const PERMISSION_CATALOGUE: PermissionDef[] = [
  ...group("Projects", [
    ["project", "create", "Create projects"],
    ["project", "read", "View projects they are a member of"],
    ["project", "read_all", "View every project in the organisation"],
    ["project", "update", "Edit project details"],
    ["project", "change_status", "Change project lifecycle status"],
    ["project", "delete", "Archive or delete projects"],
    ["project", "manage_members", "Add or remove project members"],
  ]),
  ...group("Phases & milestones", [
    ["phase", "create", "Create phases"],
    ["phase", "update", "Edit phases"],
    ["phase", "delete", "Delete phases"],
    ["boq", "manage", "Manage bill-of-quantities lines"],
    ["milestone", "manage", "Manage milestones"],
  ]),
  ...group("Tasks", [
    ["task", "create", "Create tasks"],
    ["task", "read", "View tasks"],
    ["task", "update", "Edit tasks"],
    ["task", "assign", "Assign users to tasks"],
    ["task", "update_own_progress", "Update progress on own assigned tasks"],
    ["task", "delete", "Delete tasks"],
  ]),
  ...group("Site operations", [
    ["attendance", "mark", "Mark attendance for others"],
    ["attendance", "read", "View attendance records"],
    ["attendance", "self_checkin", "Self clock-in / clock-out"],
    ["daily_report", "create", "Create daily site reports"],
    ["daily_report", "read", "View daily site reports"],
    ["time_log", "create", "Log time"],
    ["time_log", "approve", "Approve logged time"],
  ]),
  ...group("Material requests", [
    ["material_request", "create", "Raise material requests"],
    ["material_request", "read", "View material requests"],
    ["material_request", "update", "Edit material requests"],
    ["material_request", "submit", "Submit a request for approval"],
    ["material_request", "approve", "Approve material requests"],
    ["material_request", "reject", "Reject material requests"],
    ["material_request", "cancel", "Cancel material requests"],
  ]),
  ...group("Special items", [
    ["special_item", "create", "Create project-specific items"],
    ["special_item", "read", "View project-specific items"],
    ["special_item", "update", "Edit project-specific items"],
    ["special_item", "promote_to_catalog", "Promote a special item into the shared catalog"],
  ]),
  ...group("Vendors & catalog", [
    ["vendor", "read", "View vendors"],
    ["vendor", "create", "Create vendors"],
    ["vendor", "update", "Edit vendors"],
    ["vendor", "blacklist", "Blacklist a vendor"],
    ["vendor", "rate", "Rate a vendor"],
    ["material", "read", "View the materials catalog"],
    ["material", "create", "Create catalog materials"],
    ["material", "update", "Edit catalog materials"],
    ["material", "delete", "Delete catalog materials"],
  ]),
  ...group("RFQ, quotations, POs", [
    ["rfq", "create", "Create RFQs"],
    ["rfq", "send", "Send RFQs to vendors"],
    ["rfq", "read", "View RFQs"],
    ["quotation", "read", "View quotations"],
    ["quotation", "create", "Record a vendor quotation"],
    ["quotation", "award", "Award a quotation"],
    ["purchase_order", "create", "Create purchase orders"],
    ["purchase_order", "issue", "Issue purchase orders"],
    ["goods_receipt", "create", "Record goods receipts"],
    ["inventory", "read", "View inventory"],
    ["inventory", "adjust", "Adjust inventory"],
  ]),
  ...group("Finance", [
    ["budget", "read", "View budgets"],
    ["budget", "manage", "Manage budgets and BOQ"],
    ["cost", "read", "View cost entries"],
    ["cost", "create", "Create cost entries"],
    ["variation", "manage", "Manage variation orders"],
    ["invoice", "read", "View invoices"],
    ["invoice", "manage", "Manage invoices"],
    ["payment", "record", "Record payments"],
  ]),
  ...group("Quality & safety", [
    ["inspection", "read", "View inspections"],
    ["inspection", "create", "Create and conduct inspections"],
    ["snag", "read", "View snags"],
    ["snag", "create", "Create snags"],
    ["snag", "assign", "Assign snags"],
    ["snag", "resolve", "Resolve snags"],
    ["snag", "verify", "Verify resolved snags"],
    ["incident", "read", "View safety incidents"],
    ["incident", "report", "Report a safety incident"],
    ["incident", "manage", "Manage safety incidents"],
  ]),
  ...group("Assets", [
    ["equipment", "read", "View equipment"],
    ["equipment", "manage", "Create and edit equipment"],
    ["equipment", "allocate", "Allocate equipment to projects"],
  ]),
  ...group("Content", [
    ["file", "upload", "Upload files"],
    ["file", "delete", "Delete files"],
    ["document", "read", "View documents"],
    ["document", "manage", "Manage documents"],
    ["comment", "create", "Post comments"],
  ]),
  ...group("Administration", [
    ["user", "read", "View users"],
    ["user", "create", "Create users"],
    ["user", "invite", "Invite users"],
    ["user", "update", "Edit users"],
    ["user", "deactivate", "Deactivate users"],
    ["user", "impersonate", "Impersonate another user"],
    ["role", "read", "View roles"],
    ["role", "manage", "Create or edit roles and their permissions"],
    ["settings", "manage", "Manage organisation settings"],
    ["audit", "read", "View the audit log"],
    ["report", "export", "Export reports"],
  ]),
];

export type PermissionKey = (typeof PERMISSION_CATALOGUE)[number]["key"];

export const PERMISSION_KEYS: string[] = PERMISSION_CATALOGUE.map((p) => p.key);
