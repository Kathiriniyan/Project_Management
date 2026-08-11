import clsx from "clsx";

export function Badge({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={clsx(
        "inline-flex items-center rounded px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider",
        "bg-brand-50 text-brand-700",
        className,
      )}
      {...props}
    />
  );
}

const ROLE_COLORS: Record<string, string> = {
  SUPER_ADMIN: "#EF4444",
  ADMIN: "#F59300",
  PROCUREMENT: "#8B5CF6",
  PROJECT_MANAGER: "#3B82F6",
  SITE_ENGINEER: "#0EA5E9",
  SUPERVISOR: "#14B8A6",
  LABOUR: "#64748B",
  CLIENT: "#94A3B8",
};

export function RoleBadge({ roleKey, roleName }: { roleKey: string; roleName: string }) {
  const color = ROLE_COLORS[roleKey] ?? "#64748B";
  return (
    <span
      className="inline-flex items-center rounded px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider text-white"
      style={{ backgroundColor: color }}
      aria-label={`Role: ${roleName}`}
    >
      {roleName}
    </span>
  );
}
