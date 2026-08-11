# 04 — Frontend (Next.js 15 + Tailwind)

---

## 1. Design system — extracted from your prototype

The theme is already good. Codify it rather than redesign it.

### 1.1 Colour tokens

```css
/* src/styles/globals.css */
@layer base {
  :root {
    /* Brand — the amber that runs through the whole app */
    --brand-50:  #FFF7EB;
    --brand-100: #FFEDD1;
    --brand-200: #FFD79E;
    --brand-300: #FFBE66;
    --brand-400: #FFA733;
    --brand-500: #F59300;   /* primary — sidebar active, buttons, progress bars */
    --brand-600: #D97A00;
    --brand-700: #B36100;

    /* Sidebar / dark surfaces */
    --sidebar:        #161B22;   /* near-black navy */
    --sidebar-hover:  #21262D;
    --sidebar-border: #2D333B;
    --sidebar-fg:     #C9D1D9;
    --sidebar-fg-dim: #8B949E;

    /* App surfaces */
    --bg:        #F5F6F7;
    --surface:   #FFFFFF;
    --border:    #E5E7EB;
    --border-strong: #D1D5DB;

    /* Text */
    --fg:        #14181F;
    --fg-muted:  #5B6472;
    --fg-subtle: #8A93A0;

    /* Status palette — reuse these everywhere, never ad-hoc colours */
    --status-planning:   #A855F7;   /* purple  */
    --status-progress:   #3B82F6;   /* blue    */
    --status-hold:       #F59300;   /* amber   */
    --status-completed:  #22C55E;   /* green   */
    --status-cancelled:  #94A3B8;   /* slate   */
    --status-pending:    #EAB308;   /* yellow  */
    --status-approved:   #22C55E;
    --status-ordered:    #3B82F6;
    --status-delivered:  #F59300;
    --status-rejected:   #EF4444;
    --status-blocked:    #EF4444;

    --priority-low:      #94A3B8;
    --priority-medium:   #64748B;
    --priority-high:     #F59300;
    --priority-urgent:   #EF4444;

    --radius: 0.5rem;
  }
  .dark { /* full dark mode: invert bg/surface, keep brand + status identical */ }
}
```

### 1.2 Typography

Two families, exactly as the prototype uses them:

| Role | Font | Usage |
|---|---|---|
| Display / headings / labels / data | **JetBrains Mono** (or IBM Plex Mono) `700`, `tracking-wide`, often `uppercase` | Page titles (`PROJECTS`, `MATERIAL REQUESTS`), table column headers, field labels, KPI captions, status chips, buttons, numbers, dates, currency |
| Body / prose | **Plus Jakarta Sans** (or Inter) `400/500/600` | Descriptions, card titles, names, paragraph text, form inputs |

```ts
// app/layout.tsx
import { JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
const mono = JetBrains_Mono({ subsets:['latin'], variable:'--font-mono', weight:['400','500','700'] });
const sans = Plus_Jakarta_Sans({ subsets:['latin'], variable:'--font-sans', weight:['400','500','600','700','800'] });
```

Scale: page title `text-3xl font-mono font-bold uppercase tracking-wider` · section title `text-lg font-mono uppercase tracking-wide` · card title `text-lg font-sans font-bold` · label `text-xs font-mono uppercase tracking-widest text-[--fg-muted]` · body `text-sm font-sans`.

### 1.3 Component conventions

- **Card:** `bg-white border border-[--border] rounded-lg` — flat, no heavy shadow. KPI tiles get a subtle amber triangle in the top-right corner (`::after` with a rotated gradient).
- **Chip/badge:** `px-2 py-0.5 text-[11px] font-mono uppercase tracking-wider rounded`. Two variants: *soft* (10% tinted bg + coloured text) for most statuses, *solid* (full colour bg) for the currently-active state such as `DELIVERED` or the `ADMIN` role.
- **Button primary:** `bg-[--brand-500] text-black font-mono font-bold uppercase tracking-wide hover:bg-[--brand-600]`. Note the **black** label on amber — that's what the prototype does and it's the right contrast choice.
- **Button secondary:** `bg-[--bg] border border-[--border] text-[--fg] font-mono uppercase`.
- **Table:** header row `bg-[--bg] text-xs font-mono uppercase tracking-widest text-[--fg-muted]`, body rows separated by `divide-y divide-[--border]`, row hover `bg-[--brand-50]`.
- **Progress bar:** 6px track `bg-[--border]`, fill `bg-[--brand-500]`, percentage right-aligned above it in mono.
- **Sidebar item:** inactive `text-[--sidebar-fg] hover:bg-[--sidebar-hover]`; active `bg-[--brand-500] text-black font-semibold rounded-md`.
- **Empty state:** centred mono uppercase headline, one-line sans description, one primary action.

### 1.4 `tailwind.config.ts`

```ts
export default {
  content: ['./src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        brand:   { 50:'var(--brand-50)', 100:'var(--brand-100)', 200:'var(--brand-200)',
                   300:'var(--brand-300)', 400:'var(--brand-400)', 500:'var(--brand-500)',
                   600:'var(--brand-600)', 700:'var(--brand-700)', DEFAULT:'var(--brand-500)' },
        sidebar: { DEFAULT:'var(--sidebar)', hover:'var(--sidebar-hover)',
                   border:'var(--sidebar-border)', fg:'var(--sidebar-fg)', dim:'var(--sidebar-fg-dim)' },
        surface: 'var(--surface)', border: 'var(--border)',
        fg:      { DEFAULT:'var(--fg)', muted:'var(--fg-muted)', subtle:'var(--fg-subtle)' },
      },
      fontFamily: { mono:['var(--font-mono)','monospace'], sans:['var(--font-sans)','system-ui'] },
      borderRadius: { lg:'var(--radius)' },
    },
  },
  plugins: [require('tailwindcss-animate'), require('@tailwindcss/typography')],
};
```

Build on **shadcn/ui** primitives but restyle them into these tokens once, in `components/ui/`. Never import a shadcn component and override colours at the call site.

---

## 2. Complete route map

`(auth)`, `(app)`, `(portal)` are route groups — they don't appear in URLs.

```
app/
├── (auth)/
│   ├── layout.tsx                          centred card on the light-grey field, logo above
│   ├── login/page.tsx                      ✔ exists — add "forgot password", MFA step, remember-me
│   ├── forgot-password/page.tsx            ✚ new
│   ├── reset-password/page.tsx             ✚ new   (?token=)
│   ├── verify-email/page.tsx               ✚ new
│   ├── accept-invitation/page.tsx          ✚ new   (?token= → set name + password)
│   ├── mfa/page.tsx                        ✚ new   6-digit code + backup code link
│   └── force-password-change/page.tsx      ✚ new   first login of the bootstrapped admin
│
├── (app)/
│   ├── layout.tsx                          sidebar + topbar + notification bell + command-K
│   ├── dashboard/page.tsx                  ✔ exists — becomes role-aware (see §4)
│   │
│   ├── projects/
│   │   ├── page.tsx                        ✔ card grid + filters + list/grid toggle + saved views
│   │   ├── new/page.tsx                    ✔ multi-step wizard (details → team → phases → budget)
│   │   └── [projectId]/
│   │       ├── layout.tsx                  ✚ project header + tab bar + breadcrumb
│   │       ├── page.tsx                    ✔ overview: progress, budget vs actual, health, next milestones
│   │       ├── edit/page.tsx               ✚
│   │       ├── phases/
│   │       │   ├── page.tsx                ✔ phase list with progress + cost
│   │       │   ├── new/page.tsx            ✚
│   │       │   └── [phaseId]/
│   │       │       ├── page.tsx            ✚ phase detail: tasks, BOQ, cost, inspections
│   │       │       └── boq/page.tsx        ✚ bill of quantities editor
│   │       ├── milestones/page.tsx         ✚
│   │       ├── tasks/
│   │       │   ├── page.tsx                ✔ list  (+ board / gantt / calendar view switch)
│   │       │   ├── board/page.tsx          ✚ kanban by status
│   │       │   ├── gantt/page.tsx          ✚ timeline with dependencies
│   │       │   ├── new/page.tsx            ✚
│   │       │   └── [taskId]/
│   │       │       ├── page.tsx            ✔ detail + comments + files + time logs + checklist
│   │       │       └── edit/page.tsx       ✚
│   │       ├── material-requests/
│   │       │   ├── page.tsx                ✔ project-scoped list
│   │       │   ├── new/page.tsx            ✚ line-item builder: catalog picker OR special item
│   │       │   └── [requestId]/page.tsx    ✚ detail + approval timeline + linked RFQ/PO
│   │       ├── special-items/
│   │       │   ├── page.tsx                ✚ project-only products
│   │       │   ├── new/page.tsx            ✚ spec + drawings upload
│   │       │   └── [itemId]/page.tsx       ✚
│   │       ├── quotations/
│   │       │   ├── page.tsx                ✚ all quotations for this project
│   │       │   ├── compare/page.tsx        ✚ side-by-side vendor comparison matrix
│   │       │   └── [quotationId]/page.tsx  ✚ line items, attachments, award action
│   │       ├── purchase-orders/
│   │       │   ├── page.tsx                ✚
│   │       │   └── [poId]/page.tsx         ✚ + goods-receipt sub-panel
│   │       ├── inventory/page.tsx          ✚ project store stock + movements
│   │       ├── budget/page.tsx             ✚ budget vs actual by phase & category, S-curve
│   │       ├── costs/page.tsx              ✚ cost entry ledger
│   │       ├── variations/page.tsx         ✚
│   │       ├── invoices/page.tsx           ✚
│   │       ├── team/page.tsx               ✔ members + roles + allocation + add/remove
│   │       ├── attendance/page.tsx         ✚ daily grid, mark present/absent, export
│   │       ├── daily-reports/
│   │       │   ├── page.tsx                ✚
│   │       │   ├── new/page.tsx            ✚
│   │       │   └── [reportId]/page.tsx     ✚
│   │       ├── inspections/page.tsx        ✚  + [inspectionId]
│   │       ├── snags/page.tsx              ✚  snag list + [snagId]
│   │       ├── safety/page.tsx             ✚  incidents + [incidentId]
│   │       ├── equipment/page.tsx          ✚  allocations
│   │       ├── documents/page.tsx          ✚  folder tree + versions
│   │       ├── gallery/page.tsx            ✔ progress photos, filter by phase/date, lightbox
│   │       ├── activity/page.tsx           ✚  project-scoped audit feed
│   │       └── settings/page.tsx           ✚  status, archive, client portal access
│   │
│   ├── tasks/page.tsx                      ✔ cross-project "all tasks"
│   ├── my-tasks/page.tsx                   ✚ personal queue (labour/engineer home)
│   ├── my-approvals/page.tsx               ✚ everything awaiting my decision
│   │
│   ├── material-requests/page.tsx          ✔ org-wide list with project filter
│   ├── materials/
│   │   ├── page.tsx                        ✔ catalog grid/table
│   │   ├── new/page.tsx                    ✔
│   │   ├── categories/page.tsx             ✚
│   │   ├── import/page.tsx                 ✚ CSV bulk upload with preview + validation
│   │   └── [materialId]/page.tsx           ✚ detail, price history, usage across projects
│   ├── vendors/
│   │   ├── page.tsx                        ✔
│   │   ├── new/page.tsx                    ✔
│   │   └── [vendorId]/
│   │       ├── page.tsx                    ✔ info + catalog + rating
│   │       ├── edit/page.tsx               ✚
│   │       ├── quotations/page.tsx         ✚
│   │       ├── orders/page.tsx             ✚
│   │       └── performance/page.tsx        ✚ on-time %, rejection rate, spend
│   ├── rfqs/
│   │   ├── page.tsx                        ✚
│   │   ├── new/page.tsx                    ✚
│   │   └── [rfqId]/page.tsx                ✚ invited vendors + received quotes + award
│   ├── quotations/page.tsx                 ✚ org-wide
│   ├── purchase-orders/page.tsx            ✚ org-wide
│   ├── inventory/page.tsx                  ✚ central store
│   │
│   ├── users/
│   │   ├── page.tsx                        ✔
│   │   ├── new/page.tsx                    ✔ (becomes "invite user")
│   │   └── [userId]/
│   │       ├── page.tsx                    ✚ profile, projects, workload, activity
│   │       └── edit/page.tsx               ✚
│   ├── roles/
│   │   ├── page.tsx                        ✚ role list with user counts
│   │   └── [roleId]/page.tsx               ✚ permission matrix (grouped checkboxes)
│   ├── equipment/page.tsx                  ✚
│   ├── reports/
│   │   ├── page.tsx                        ✚ report catalogue
│   │   ├── project-cost/page.tsx           ✚
│   │   ├── procurement-spend/page.tsx      ✚
│   │   ├── labour-utilisation/page.tsx     ✚
│   │   └── vendor-performance/page.tsx     ✚
│   ├── notifications/page.tsx              ✚ full notification centre
│   ├── search/page.tsx                     ✚ global results
│   ├── activity/page.tsx                   ✚ org-wide feed
│   ├── audit-log/page.tsx                  ✚ super-admin only
│   ├── settings/
│   │   ├── profile/page.tsx                ✚
│   │   ├── security/page.tsx               ✚ password, MFA, active sessions
│   │   ├── notifications/page.tsx          ✚ per-type channel preferences
│   │   ├── organisation/page.tsx           ✚ name, logo, currency, timezone, fiscal year
│   │   ├── departments/page.tsx            ✚
│   │   ├── approvals/page.tsx              ✚ approval chain + thresholds editor
│   │   └── integrations/page.tsx           ✚ SMTP test, webhooks
│   └── help/page.tsx                       ✚
│
├── (portal)/                               CLIENT role — stripped-down shell
│   ├── layout.tsx
│   ├── portal/page.tsx                     projects overview
│   ├── portal/[projectId]/page.tsx         progress, milestones, gallery
│   └── portal/[projectId]/invoices/page.tsx
│
├── api/bff/[...path]/route.ts              proxy that attaches the httpOnly token
├── error.tsx  ·  not-found.tsx  ·  loading.tsx  ·  global-error.tsx
└── middleware.ts
```

**Count: 15 existing pages → ~95 pages.** The `✔` pages already exist in your prototype and mostly need extending rather than rebuilding.

---

## 3. Auth on the client

### 3.1 Token handling

Do **not** put the access token in `localStorage`. Pattern:

1. `POST /auth/login` from a Next.js **Route Handler** (`app/api/bff/auth/login/route.ts`), not from the browser directly.
2. The route handler receives `{ accessToken, refreshCookie }` from Nest, and sets two httpOnly cookies: `nb_at` (access, 15 min) and `nb_rt` (refresh, path `/api/bff/auth`, 14 days).
3. All client fetches go to `/api/bff/*`; the handler reads `nb_at` and forwards it as `Authorization: Bearer`.
4. On a 401 with `code: TOKEN_EXPIRED`, the BFF transparently calls `/auth/refresh`, rewrites the cookies, and replays the original request once. The browser never manages tokens.
5. Server Components read the cookie directly and call the API server-side over the container network (`API_INTERNAL_URL`) — no extra hop.

This kills the entire XSS-token-theft class of bug and makes SSR trivial.

### 3.2 `middleware.ts`

```ts
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const token = req.cookies.get('nb_at')?.value;
  const isAuthRoute = pathname.startsWith('/login') || pathname.startsWith('/reset-password') /* … */;

  if (!token && !isAuthRoute) return redirect('/login?next=' + encodeURIComponent(pathname));
  if (token && isAuthRoute)   return redirect('/dashboard');

  const claims = decodeJwt(token);                       // no verify — the API verifies
  if (claims?.mustChangePassword && pathname !== '/force-password-change')
    return redirect('/force-password-change');
  if (claims?.roleKey === 'CLIENT' && !pathname.startsWith('/portal'))
    return redirect('/portal');
  if (claims?.roleKey === 'LABOUR' && pathname === '/dashboard')
    return redirect('/my-tasks');
  return NextResponse.next();
}
export const config = { matcher: ['/((?!_next|favicon|images|api/bff).*)'] };
```

Middleware is a **UX redirect layer only**. Real enforcement is the API guards — never rely on the client for authorisation.

### 3.3 Client-side `can()`

Mirror the backend permission list so the UI can hide buttons the user can't use:

```tsx
const { can, inProject } = useAuth();
{can('material_request:approve') && inProject(projectId) && (
  <Button onClick={approve}>Approve</Button>
)}
```

`can()` reads the permission array from `/auth/me`, cached in a React context hydrated on the server. **Hiding a button is cosmetic**; the endpoint still 403s.

---

## 4. Role-specific dashboards

One route (`/dashboard`), one API call (`GET /dashboard/summary`), a different widget set per role.

| Role | KPI tiles | Widgets |
|---|---|---|
| **SUPER_ADMIN / ADMIN** | Active projects · Total portfolio budget · Budget utilisation % · Pending approvals · Overdue tasks · Active users | Portfolio status bar chart · Spend by project · Material pipeline donut · Approvals awaiting me · Recent activity · Safety incidents this month · System health strip |
| **PROJECT_MANAGER** | My projects · My budget vs actual · Tasks overdue in my projects · Requests awaiting my approval | Per-project progress cards with health badge · S-curve (planned vs actual) · Milestones due in 14 days · Team workload heatmap · Recent quotations · Open critical snags |
| **PROCUREMENT** | Open RFQs · Quotations awaiting review · POs in transit · Overdue deliveries | RFQ funnel · Vendor performance leaderboard · Spend by category · Low-stock alerts · Recent goods receipts |
| **SITE_ENGINEER** | My open tasks · Tasks due this week · My pending requests · Photos uploaded this week | Today's tasks · Quick actions (raise request, upload photo, file daily report) · Assigned inspections · Open snags assigned to me · Weather at site |
| **SUPERVISOR** | Crew present today · Tasks in progress · Attendance not yet marked | Attendance quick-mark grid · Crew task board · Equipment on site |
| **LABOUR** *(mobile-first; lands on `/my-tasks`)* | Today's tasks · Hours this week · Attendance status | Big clock-in/out button · Task list with photo-upload action · My attendance calendar · Announcements |
| **CLIENT** *(portal)* | Overall progress · Milestones achieved · Next milestone · Outstanding invoices | Progress timeline · Photo gallery · Milestone list · Invoice summary — **no costs, no vendors, no internal tasks** |

Implementation: `dashboard/page.tsx` is a Server Component that fetches the summary and renders `<DashboardFor role={user.roleKey} data={data} />`, which switches to a per-role component. Widgets are individually `<Suspense>`-wrapped so a slow report doesn't block the whole page.

---

## 5. Data layer

**TanStack Query v5** for all client-side reads and mutations, with a hook per resource:

```ts
// lib/hooks/use-material-requests.ts
export const materialRequestKeys = {
  all: ['material-requests'] as const,
  list: (f: Filters) => [...materialRequestKeys.all, 'list', f] as const,
  detail: (id: string) => [...materialRequestKeys.all, 'detail', id] as const,
};

export function useApproveMaterialRequest(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, comment }: ApproveInput) => api.post(`/material-requests/${id}/approve`, { comment }),
    onMutate: async ({ id }) => {                       // optimistic
      await qc.cancelQueries({ queryKey: materialRequestKeys.detail(id) });
      const prev = qc.getQueryData(materialRequestKeys.detail(id));
      qc.setQueryData(materialRequestKeys.detail(id), (o: any) => ({ ...o, status: 'APPROVED' }));
      return { prev };
    },
    onError: (_e, { id }, ctx) => qc.setQueryData(materialRequestKeys.detail(id), ctx?.prev),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: materialRequestKeys.all });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}
```

**Rules**
- Server Components fetch the first paint (fast, SEO-irrelevant but fast TTFB); TanStack Query takes over for interaction and revalidation, hydrated from the server payload.
- Forms: **React Hook Form + zodResolver**, with the zod schema imported from `packages/contracts` — the same object the API validates against.
- Realtime: a `SocketProvider` subscribes to `user:{id}` and, on a project page, `project:{id}`. Incoming events call `queryClient.invalidateQueries` for the affected key. No manual cache patching except for the notification bell counter.
- Tables: TanStack Table with server-side pagination/sort/filter; the filter state lives in the URL (`nuqs`) so views are shareable and back-button works.

---

## 6. Shared component inventory (build these first, in this order)

**Layout** — `AppShell`, `Sidebar` (collapsible, role-filtered nav), `Topbar` (search trigger, notification bell, user menu), `PageHeader` (title + breadcrumb + actions), `TabBar`, `EmptyState`, `ErrorState`, `LoadingSkeleton`.

**Data** — `DataTable` (sort/filter/paginate/select/column-visibility/export), `FilterBar`, `Pagination`, `KpiTile`, `StatusChip`, `PriorityChip`, `ProgressBar`, `Avatar`/`AvatarGroup`, `MoneyText` (currency-aware), `DateText` (timezone-aware, relative on hover), `UserCell`, `SearchCommand` (⌘K).

**Forms** — `Form` wrapper, `TextField`, `TextArea`, `Select`, `MultiSelect`, `DatePicker`, `DateRangePicker`, `NumberField`, `MoneyField`, `Combobox` (async: user picker, vendor picker, material picker), `FileDropzone` (presigned upload with per-file progress), `ImageUploader` (crop + preview), `LineItemEditor` (the reusable add/remove-rows grid used by material requests, quotations, POs, invoices, BOQ), `RichText` (comments, descriptions).

**Domain** — `ProjectCard`, `ProjectHeader`, `PhaseRow`, `TaskCard`, `TaskBoard`, `GanttChart`, `MaterialRequestRow`, `ApprovalTimeline`, `QuotationComparisonTable`, `VendorCard`, `MaterialCard`, `AttendanceGrid`, `PhotoGallery` (masonry + lightbox), `CommentThread` (with @mention autocomplete), `NotificationItem`, `ActivityFeed`, `AuditDiffViewer`.

**Charts** (Recharts, wrapped so colours come from tokens) — `StatusBarChart`, `StatusDonut`, `SCurveChart` (planned vs actual cost over time), `SpendByCategory`, `WorkloadHeatmap`, `TrendLine`.

---

## 7. Frontend quality bar

- **Accessibility:** every interactive element keyboard-reachable; chips carry `aria-label` with the full status name (the mono uppercase abbreviations aren't self-explanatory to a screen reader); focus ring is `ring-2 ring-brand-500 ring-offset-2`; colour is never the only status signal — always pair with text.
- **Mobile:** the LABOUR and SUPERVISOR flows are the mobile-critical ones. Sidebar collapses to a bottom tab bar under `md`. Photo upload uses `capture="environment"`. Clock-in is a single full-width button.
- **Performance:** target LCP < 2.0s. Server-render lists, lazy-load charts (`next/dynamic`, `ssr: false`), `next/image` with the blurhash placeholder from the file record, route-level `loading.tsx` skeletons everywhere.
- **Offline tolerance** (phase 2): queue task-progress updates and photo uploads in IndexedDB and flush on reconnect — site connectivity is unreliable, and this is the feature site staff will notice most.
- **i18n scaffold:** wrap strings in `next-intl` from day one even if English is the only locale. Retrofitting Sinhala/Tamil later is expensive; scaffolding now is nearly free.