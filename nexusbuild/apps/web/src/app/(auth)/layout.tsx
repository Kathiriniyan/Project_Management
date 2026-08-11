export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-bg px-4">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <span className="font-mono text-2xl font-extrabold uppercase tracking-widest text-fg">
            Nexus <span className="text-brand-500">Build</span>
          </span>
          <p className="mt-1 font-mono text-xs uppercase tracking-widest text-fg-subtle">Command Center</p>
        </div>
        <div className="rounded-lg border border-border bg-surface p-8 shadow-sm">{children}</div>
      </div>
    </div>
  );
}
