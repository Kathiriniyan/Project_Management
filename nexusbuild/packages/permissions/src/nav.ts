export interface NavItem {
  label: string;
  href: string;
  icon: string;
  perm: string | null;
  roles?: string[];
  badge?: "pendingApprovals" | "pendingRequests";
}

/** The sidebar is generated from this, filtered by permission — never hard-coded per role. */
export const NAV: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: "LayoutGrid", perm: null },
  { label: "My Tasks", href: "/my-tasks", icon: "ListChecks", perm: "task:update_own_progress", roles: ["LABOUR", "SUPERVISOR", "SITE_ENGINEER"] },
  { label: "My Approvals", href: "/my-approvals", icon: "CheckSquare", perm: "material_request:approve", badge: "pendingApprovals" },
  { label: "Projects", href: "/projects", icon: "Building2", perm: "project:read" },
  { label: "Tasks", href: "/tasks", icon: "ListTodo", perm: "task:read" },
  { label: "Material Requests", href: "/material-requests", icon: "Package", perm: "material_request:read", badge: "pendingRequests" },
  { label: "RFQs", href: "/rfqs", icon: "FileSearch", perm: "rfq:read" },
  { label: "Quotations", href: "/quotations", icon: "FileText", perm: "quotation:read" },
  { label: "Purchase Orders", href: "/purchase-orders", icon: "ScrollText", perm: "purchase_order:create" },
  { label: "Materials Catalog", href: "/materials", icon: "Boxes", perm: "material:read" },
  { label: "Inventory", href: "/inventory", icon: "Warehouse", perm: "inventory:read" },
  { label: "Vendors", href: "/vendors", icon: "Truck", perm: "vendor:read" },
  { label: "Equipment", href: "/equipment", icon: "Forklift", perm: "equipment:read" },
  // Quality, safety and finance were not in the original sidebar sketch in
  // 05-RBAC-MATRIX.md §4 — added so those modules are reachable at all, still
  // permission-filtered rather than hard-coded per role.
  { label: "Inspections", href: "/inspections", icon: "ClipboardCheck", perm: "inspection:read" },
  { label: "Snags", href: "/snags", icon: "TriangleAlert", perm: "snag:read" },
  { label: "Safety", href: "/incidents", icon: "HardHat", perm: "incident:read" },
  { label: "Invoices", href: "/invoices", icon: "Receipt", perm: "invoice:read" },
  { label: "Documents", href: "/documents", icon: "FolderOpen", perm: "document:read" },
  { label: "Reports", href: "/reports", icon: "BarChart3", perm: "report:export" },
  { label: "Users", href: "/users", icon: "Users", perm: "user:read" },
  { label: "Roles", href: "/roles", icon: "ShieldCheck", perm: "role:read" },
  { label: "Audit Log", href: "/audit-log", icon: "History", perm: "audit:read" },
  { label: "Settings", href: "/settings/profile", icon: "Settings", perm: null },
];
