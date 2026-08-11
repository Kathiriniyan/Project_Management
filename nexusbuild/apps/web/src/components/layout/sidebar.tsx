"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import * as Icons from "lucide-react";
import clsx from "clsx";
import { NAV } from "@nexusbuild/permissions";
import type { AuthUserDto } from "@nexusbuild/contracts";

function iconFor(name: string) {
  const Icon = (Icons as unknown as Record<string, Icons.LucideIcon>)[name] ?? Icons.Circle;
  return Icon;
}

export function Sidebar({ user }: { user: AuthUserDto }) {
  const pathname = usePathname();
  const canSee = (perm: string | null) => !perm || user.permissions.includes(perm) || user.permissions.includes("*");
  const items = NAV.filter((item) => canSee(item.perm) && (!item.roles || item.roles.includes(user.roleKey)));

  return (
    <aside className="flex h-screen w-64 flex-shrink-0 flex-col border-r border-sidebar-border bg-sidebar">
      <div className="flex h-16 items-center border-b border-sidebar-border px-5">
        <span className="font-mono text-sm font-extrabold uppercase tracking-widest text-white">
          Nexus <span className="text-brand-500">Build</span>
        </span>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-4">
        {items.map((item) => {
          const Icon = iconFor(item.icon);
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={clsx(
                "flex items-center gap-2.5 rounded-md px-3 py-2 font-sans text-sm font-medium transition-colors",
                active ? "bg-brand-500 font-semibold text-black" : "text-sidebar-fg hover:bg-sidebar-hover",
              )}
            >
              <Icon size={16} strokeWidth={2} />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
