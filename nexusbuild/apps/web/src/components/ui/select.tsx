import { SelectHTMLAttributes, TextareaHTMLAttributes, forwardRef } from "react";
import clsx from "clsx";

const fieldClass =
  "w-full rounded-lg border border-border bg-surface px-3.5 py-2.5 font-sans text-sm text-fg placeholder:text-fg-subtle focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30";

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...props }, ref) => {
  return <select ref={ref} className={clsx(fieldClass, "appearance-none bg-[length:0]", className)} {...props} />;
});
Select.displayName = "Select";

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => {
  return <textarea ref={ref} rows={3} className={clsx(fieldClass, "resize-y", className)} {...props} />;
});
Textarea.displayName = "Textarea";

/** Wraps a labelled control so forms don't repeat the same three lines. */
export function Field({ label, hint, children, className }: { label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <span className="mb-1.5 block font-mono text-xs font-semibold uppercase tracking-widest text-fg-muted">{label}</span>
      {children}
      {hint && <p className="mt-1 font-sans text-xs text-fg-subtle">{hint}</p>}
    </div>
  );
}
