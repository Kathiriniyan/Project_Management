"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LogOut } from "lucide-react";
import { RoleBadge } from "@/components/ui/badge";
import { NotificationBell } from "./notification-bell";
import { CommandPalette } from "./command-palette";
import { api } from "@/lib/api/client";
import type { AuthUserDto } from "@nexusbuild/contracts";

export function Topbar({ user }: { user: AuthUserDto }) {
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  async function onLogout() {
    setLoggingOut(true);
    try {
      await api.post("/auth/logout");
    } finally {
      router.push("/login");
      router.refresh();
    }
  }

  return (
    <header className="flex h-16 items-center justify-between border-b border-border bg-surface px-6">
      <CommandPalette />
      <div className="flex items-center gap-4">
        <NotificationBell />
        <RoleBadge roleKey={user.roleKey} roleName={user.roleName} />
        <div className="text-right">
          <div className="font-sans text-sm font-semibold text-fg">
            {user.firstName} {user.lastName}
          </div>
          <div className="font-sans text-xs text-fg-subtle">{user.email}</div>
        </div>
        <button
          onClick={onLogout}
          disabled={loggingOut}
          aria-label="Log out"
          className="rounded-md p-2 text-fg-muted transition-colors hover:bg-brand-50 hover:text-brand-600 disabled:opacity-50"
        >
          <LogOut size={18} />
        </button>
      </div>
    </header>
  );
}
