"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import clsx from "clsx";

/**
 * Modal built on the native <dialog> element, so focus trapping, Escape
 * handling and the top layer come from the platform rather than from a
 * dependency and a pile of keydown handlers.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  width = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: "sm" | "md" | "lg" | "xl";
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        // Clicking the backdrop (the dialog element itself) dismisses.
        if (event.target === ref.current) onClose();
      }}
      className={clsx(
        "w-[calc(100vw-2rem)] rounded-lg border border-border bg-surface p-0 text-fg backdrop:bg-black/50",
        width === "sm" && "max-w-md",
        width === "md" && "max-w-xl",
        width === "lg" && "max-w-3xl",
        width === "xl" && "max-w-5xl",
      )}
    >
      <div className="flex items-start justify-between border-b border-border px-6 py-4">
        <div>
          <h2 className="font-sans text-lg font-bold text-fg">{title}</h2>
          {description && <p className="mt-0.5 font-sans text-sm text-fg-muted">{description}</p>}
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-1 text-fg-muted transition-colors hover:bg-brand-50 hover:text-brand-600">
          <X size={18} />
        </button>
      </div>
      <div className="max-h-[65vh] overflow-y-auto px-6 py-4">{children}</div>
      {footer && <div className="flex justify-end gap-2 border-t border-border bg-bg px-6 py-3">{footer}</div>}
    </dialog>
  );
}
