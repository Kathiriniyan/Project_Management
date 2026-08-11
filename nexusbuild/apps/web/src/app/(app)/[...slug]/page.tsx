import Link from "next/link";

/**
 * Catch-all for sidebar destinations that don't have a route yet. Reached only
 * for screens still on the roadmap — everything the sidebar links to today
 * resolves to a real page.
 */
export default async function ComingSoonPage({ params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  const title = slug[slug.length - 1]?.replace(/-/g, " ") ?? "This section";

  return (
    <div className="mx-auto flex max-w-lg flex-col items-center justify-center py-24 text-center">
      <h1 className="font-mono text-lg font-bold uppercase tracking-wide text-fg-muted">{title}</h1>
      <p className="mt-2 font-sans text-sm text-fg-subtle">
        There&apos;s no screen at this address. It may be a deferred item on the roadmap — offline mode, Gantt editing, the client portal and
        multi-currency are all explicitly out of scope for this build.
      </p>
      <Link href="/dashboard" className="mt-4 font-mono text-xs font-semibold uppercase text-brand-600 hover:underline">
        ← Back to dashboard
      </Link>
    </div>
  );
}
