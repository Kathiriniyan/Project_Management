"use client";

import { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { api } from "@/lib/api/client";
import { useNotificationSocket } from "@/lib/realtime/use-notification-socket";
import type { NotificationDto } from "@nexusbuild/contracts";

export function NotificationBell() {
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationDto[]>([]);
  const ref = useRef<HTMLDivElement>(null);

  function refreshCount() {
    api.get<number>("/notifications/unread-count").then(setCount).catch(() => undefined);
  }

  useEffect(() => {
    refreshCount();
    const interval = setInterval(refreshCount, 30_000);
    return () => clearInterval(interval);
  }, []);

  useNotificationSocket(() => {
    setCount((c) => c + 1);
  });

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  async function onOpen() {
    setOpen((o) => !o);
    if (!open) {
      const list = await api.get<NotificationDto[]>("/notifications?unread=false");
      setItems(list.slice(0, 10));
    }
  }

  async function onMarkAllRead() {
    await api.post("/notifications/read-all");
    setCount(0);
    setItems((prev) => prev.map((n) => ({ ...n, readAt: new Date().toISOString() })));
  }

  return (
    <div className="relative" ref={ref}>
      <button onClick={onOpen} aria-label="Notifications" className="relative rounded-md p-2 text-fg-muted transition-colors hover:bg-brand-50 hover:text-brand-600">
        <Bell size={18} />
        {count > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-status-rejected px-1 font-mono text-[10px] font-bold text-white">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-20 mt-2 w-80 rounded-lg border border-border bg-surface shadow-lg">
          <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
            <span className="font-mono text-xs font-semibold uppercase tracking-wide text-fg-muted">Notifications</span>
            <button onClick={onMarkAllRead} className="font-mono text-[11px] font-semibold uppercase text-brand-600 hover:underline">
              Mark all read
            </button>
          </div>
          <div className="max-h-96 overflow-y-auto">
            {items.length === 0 ? (
              <p className="px-4 py-6 text-center font-sans text-sm text-fg-subtle">You&apos;re all caught up.</p>
            ) : (
              items.map((n) => (
                <div key={n.id} className={`border-b border-border px-4 py-3 last:border-0 ${n.readAt ? "" : "bg-brand-50/40"}`}>
                  <p className="font-sans text-sm font-semibold text-fg">{n.title}</p>
                  <p className="font-sans text-xs text-fg-muted">{n.body}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
