"use client";

import Link from "next/link";
import clsx from "clsx";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { CardSkeleton } from "@/components/ui/skeleton";
import { useMutation, useResource } from "@/lib/api/use-resource";
import { formatDateTime } from "@/lib/forms";

interface NotificationRow {
  id: string;
  type: string;
  title: string;
  body: string;
  actionUrl: string | null;
  priority: string;
  readAt: string | null;
  createdAt: string;
}

export default function NotificationsPage() {
  const { data, loading, error, reload } = useResource<NotificationRow[]>("/notifications");
  const { run, pending, api } = useMutation();

  const unread = (data ?? []).filter((n) => !n.readAt);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader
        title="Notifications"
        subtitle={unread.length > 0 ? `${unread.length} unread` : "You're all caught up"}
        actions={
          unread.length > 0 ? (
            <Button
              variant="secondary"
              disabled={pending}
              onClick={async () => {
                await run(() => api.post("/notifications/read-all"));
                reload();
              }}
            >
              Mark all read
            </Button>
          ) : null
        }
      />

      <FormError message={error} />

      {loading ? (
        <CardSkeleton rows={5} />
      ) : (data ?? []).length === 0 ? (
        <Card>
          <CardContent className="py-16 text-center">
            <p className="font-mono text-sm uppercase tracking-wide text-fg-muted">No notifications</p>
            <p className="mt-2 font-sans text-sm text-fg-subtle">
              Task assignments, approvals, deliveries and safety incidents land here as they happen.
            </p>
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-2">
          {(data ?? []).map((notification) => (
            <li key={notification.id}>
              <Card className={clsx(!notification.readAt && "border-brand-500/40 bg-brand-50/30")}>
                <CardContent className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {!notification.readAt && <span aria-label="Unread" className="h-2 w-2 shrink-0 rounded-full bg-brand-500" />}
                      <p className="font-sans text-sm font-bold text-fg">{notification.title}</p>
                    </div>
                    <p className="mt-0.5 font-sans text-sm text-fg-muted">{notification.body}</p>
                    <p className="mt-1 font-mono text-[11px] uppercase tracking-wider text-fg-subtle">
                      {notification.type.replace(/_/g, " ")} · {formatDateTime(notification.createdAt)}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-1">
                    {notification.actionUrl && (
                      <Link
                        href={notification.actionUrl}
                        onClick={() => api.patch(`/notifications/${notification.id}/read`).catch(() => undefined)}
                        className="font-mono text-[11px] font-semibold uppercase text-brand-600 hover:underline"
                      >
                        Open →
                      </Link>
                    )}
                    {!notification.readAt && (
                      <button
                        type="button"
                        onClick={async () => {
                          await run(() => api.patch(`/notifications/${notification.id}/read`));
                          reload();
                        }}
                        className="font-mono text-[11px] uppercase text-fg-subtle hover:text-fg"
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
