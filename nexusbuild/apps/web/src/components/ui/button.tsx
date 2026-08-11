import { ButtonHTMLAttributes, forwardRef } from "react";
import clsx from "clsx";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost";
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant = "primary", ...props }, ref) => {
  return (
    <button
      ref={ref}
      className={clsx(
        "inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-wide transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        variant === "primary" && "bg-brand-500 text-black hover:bg-brand-600",
        variant === "secondary" && "border border-border bg-bg text-fg hover:bg-brand-50",
        variant === "ghost" && "text-fg-muted hover:bg-brand-50",
        className,
      )}
      {...props}
    />
  );
});
Button.displayName = "Button";
