# 01 — System Architecture

---

## 1. Runtime topology

```
                          ┌──────────────────────────────┐
                          │        Cloudflare / DNS      │
                          └──────────────┬───────────────┘
                                         │ TLS
                          ┌──────────────▼───────────────┐
                          │   Nginx  (reverse proxy +    │
                          │   load balancer + rate limit)│
                          └───┬──────────────────────┬───┘
              /  , /_next ────┘                      └──── /api/*  , /socket.io
                    │                                        │
        ┌───────────▼────────────┐                ┌──────────▼───────────┐
        │  web-1 .. web-N        │                │  api-1 .. api-N      │
        │  Next.js 15 (node)     │  ── HTTP ───▶  │  NestJS 11 (Fastify) │
        │  SSR + RSC + BFF route │                │  stateless           │
        └────────────────────────┘                └──┬───┬───┬───┬───┬───┘
                                                     │   │   │   │   │
                    ┌────────────────────────────────┘   │   │   │   └────────────┐
                    │                ┌───────────────────┘   │   └──────┐         │
            ┌───────▼──────┐  ┌──────▼──────┐        ┌───────▼──────┐ ┌─▼───────┐ │
            │ PostgreSQL16 │  │  Redis 7    │        │ MinIO / S3   │ │ SMTP    │ │
            │ primary +    │  │ cache ·     │        │ objects +    │ │ Resend/ │ │
            │ read replica │  │ BullMQ ·    │        │ presigned URL│ │ SES     │ │
            └──────────────┘  │ socket adptr│        └──────────────┘ └─────────┘ │
                              │ rate-limit  │                                     │
                              └──────┬──────┘                                     │
                                     │                              ┌─────────────▼──┐
                              ┌──────▼───────┐                      │ worker-1..N    │
                              │  BullMQ      │◀─────────────────────│ NestJS standalone│
                              │  queues      │                      │ (mail, thumbs,  │
                              └──────────────┘                      │  reports, cron) │
                                                                    └─────────────────┘
```

**Why each piece exists**

| Component | Reason |
|---|---|
| Nginx | TLS termination, `least_conn` load balancing across API replicas, static caching for `/_next/static`, connection-level rate limiting, sticky routing for WebSockets. |
| Multiple API replicas | Horizontal scale. Requires the API to be **stateless** — hence Redis for sessions/cache and the Redis Socket.IO adapter so a WS event published on `api-1` reaches a client connected to `api-2`. |
| Redis | (a) response + aggregate cache, (b) BullMQ job broker, (c) refresh-token/session store + denylist, (d) distributed rate limiter, (e) Socket.IO pub/sub adapter, (f) idempotency keys. |
| Separate worker process | Email, PDF generation, image thumbnails, nightly digests and report exports must not block request threads. Same codebase, started with `NestFactory.createApplicationContext`. |
| MinIO in dev / S3 in prod | Identical S3 API, so upload code never changes between environments. |
| Read replica | Dashboard aggregates and report exports read from the replica; all writes go to primary. |

---

## 2. Monorepo layout

Use **pnpm workspaces + Turborepo**. One repo, two deployable apps, shared contracts.

```
nexusbuild/
├── apps/
│   ├── api/                          # NestJS
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   ├── migrations/
│   │   │   └── seed/
│   │   │       ├── bootstrap.ts      # idempotent super-admin + permissions
│   │   │       └── demo.ts           # optional demo dataset
│   │   ├── src/
│   │   │   ├── main.ts
│   │   │   ├── worker.ts             # standalone job processor entrypoint
│   │   │   ├── app.module.ts
│   │   │   ├── config/               # zod env schema, typed ConfigService
│   │   │   ├── common/
│   │   │   │   ├── decorators/       # @CurrentUser @Permissions @Public @ProjectScoped
│   │   │   │   ├── guards/           # JwtAuthGuard PermissionsGuard ProjectScopeGuard ThrottlerGuard
│   │   │   │   ├── interceptors/     # Transform, Timeout, AuditLog, Idempotency
│   │   │   │   ├── filters/          # AllExceptionsFilter, PrismaExceptionFilter
│   │   │   │   ├── pipes/            # ZodValidationPipe
│   │   │   │   ├── dto/              # PaginationQueryDto, ApiResponse
│   │   │   │   └── utils/
│   │   │   ├── infra/
│   │   │   │   ├── prisma/           # PrismaService (+ soft-delete middleware)
│   │   │   │   ├── redis/
│   │   │   │   ├── storage/          # S3Service, presign, thumbnailer
│   │   │   │   ├── mail/             # MailService + MJML templates
│   │   │   │   ├── queue/            # BullMQ registration
│   │   │   │   └── events/           # EventEmitter2 domain events
│   │   │   └── modules/              # one folder per feature (see 03-BACKEND)
│   │   └── test/
│   │
│   └── web/                          # Next.js 15 App Router
│       ├── src/
│       │   ├── app/                  # routes (see 04-FRONTEND)
│       │   ├── components/
│       │   │   ├── ui/               # shadcn primitives, restyled to NEXUS theme
│       │   │   ├── layout/           # Sidebar, Topbar, PageHeader, EmptyState
│       │   │   ├── data/             # DataTable, Filters, Pagination, KpiTile
│       │   │   ├── charts/           # Recharts wrappers matching the theme
│       │   │   └── domain/           # ProjectCard, PhaseRow, MaterialRequestRow…
│       │   ├── lib/
│       │   │   ├── api/              # generated OpenAPI client + fetch wrapper
│       │   │   ├── auth/             # session helpers, server-side guard
│       │   │   ├── rbac/             # can() mirror of backend permission check
│       │   │   ├── hooks/            # TanStack Query hooks per resource
│       │   │   └── utils/
│       │   ├── styles/globals.css
│       │   └── middleware.ts         # route protection + role redirect
│       └── public/
│
├── packages/
│   ├── contracts/                    # zod schemas + TS types shared by both apps
│   ├── permissions/                  # the permission string catalogue (single source of truth)
│   ├── config-eslint/
│   └── config-tsconfig/
│
├── infra/
│   ├── docker/
│   │   ├── Dockerfile.api
│   │   ├── Dockerfile.web
│   │   └── nginx/nginx.conf
│   ├── docker-compose.yml            # dev
│   ├── docker-compose.prod.yml
│   └── k8s/                          # optional, later
├── .github/workflows/ci.yml
├── turbo.json
└── pnpm-workspace.yaml
```

**Rule:** `packages/contracts` is imported by both apps. The backend derives DTOs from those zod schemas; the frontend derives form validation from the same schemas. One definition of "what a valid project looks like".

---

## 3. Request lifecycle (a mutation, end to end)

```
Browser
  └─ TanStack Query mutation
     └─ fetch → Next.js Route Handler /api/bff/*  (attaches httpOnly access token)
        └─ Nginx → api-N
           ├─ ThrottlerGuard          (Redis sliding window)
           ├─ JwtAuthGuard            (verify RS256 access token, load user+role from Redis cache)
           ├─ PermissionsGuard        (@Permissions('material_request:approve'))
           ├─ ProjectScopeGuard       (is user a member of req.params.projectId?)
           ├─ ZodValidationPipe       (body)
           ├─ IdempotencyInterceptor  (Idempotency-Key header for POST)
           ├─ Controller → Service
           │     ├─ Prisma transaction
           │     ├─ eventEmitter.emit('material_request.approved', payload)
           │     └─ audit.log(...)
           ├─ Event listeners (async)
           │     ├─ NotificationService.create(...)  → WebSocket push + in-app row
           │     ├─ mailQueue.add('material-request-approved', …)
           │     └─ cacheService.invalidate('dashboard:project:*')
           └─ TransformInterceptor → { success, data, meta }
```

---

## 4. Caching strategy

| Data | Where | TTL | Invalidated by |
|---|---|---|---|
| User + role + permissions | Redis `user:{id}:ctx` | 15 min | user/role update, logout |
| Project membership set | Redis `user:{id}:projects` | 15 min | membership change |
| Dashboard aggregates | Redis `dash:{role}:{userId}` | 60 s | project/task/request events |
| Materials catalog list | Redis `catalog:{hash(query)}` | 5 min | catalog write |
| Presigned upload URLs | not cached | 10 min expiry | — |
| Static assets | Nginx + CDN | 1 year (hashed) | build |

Cache keys are namespaced with a global version integer (`nb:v3:…`) so a deploy can flush everything by bumping one value.

---

## 5. Real-time

Socket.IO gateway on the API, `@nestjs/websockets`, Redis adapter for cross-replica broadcast.

**Rooms**
- `user:{userId}` — personal notifications
- `project:{projectId}` — task/phase/request changes for anyone viewing that project
- `role:{roleKey}` — org-wide announcements

**Events emitted**: `notification.new`, `task.updated`, `material_request.status_changed`, `quotation.received`, `project.progress_changed`, `comment.created`, `user.presence`.

Auth on connect: the client sends the access token in `handshake.auth.token`; the gateway verifies it and joins the appropriate rooms. Tokens expiring mid-connection trigger a `reauth` event rather than a disconnect.

---

## 6. File & image pipeline

```
Client asks API for presigned PUT  →  POST /files/presign
   { entityType:'project', entityId, filename, mime, size }
   API validates mime whitelist + size cap + permission, creates a `File` row (status=PENDING),
   returns { uploadUrl, fileId, fields }
Client PUTs the bytes directly to S3/MinIO (never through the API)
Client confirms  →  POST /files/:id/complete
   API verifies the object exists (HeadObject), sets status=READY, enqueues 'image:process'
Worker: sharp → webp 320/800/1600 variants + blurhash placeholder + strip EXIF
        (keep GPS only for site-progress photos, into File.metadata.geo)
```

Rules: max 25 MB per image, 100 MB per document; whitelist `image/jpeg|png|webp|heic`, `application/pdf`, CAD (`.dwg`, `.dxf`) stored raw; ClamAV scan step in the worker for documents; all reads served through short-lived presigned GET URLs so private project files are never publicly addressable.

---

## 7. Environment variables

### `apps/api/.env`
```bash
NODE_ENV=development
PORT=4000
APP_URL=http://localhost:3000
API_URL=http://localhost:4000

# Database
DATABASE_URL=postgresql://nexus:nexus@postgres:5432/nexusbuild?schema=public
DATABASE_REPLICA_URL=                       # optional read replica

# Redis
REDIS_URL=redis://redis:6379
REDIS_PREFIX=nb:v1

# JWT  (RS256 — generate with openssl, store PEM base64-encoded)
JWT_ALGORITHM=RS256
JWT_PRIVATE_KEY_BASE64=...
JWT_PUBLIC_KEY_BASE64=...
JWT_ACCESS_TTL=900                          # 15 minutes
JWT_REFRESH_TTL=1209600                     # 14 days
JWT_ISSUER=nexusbuild
JWT_AUDIENCE=nexusbuild-web

# Bootstrap admin  (created idempotently on boot)
BOOTSTRAP_ADMIN_EMAIL=admin@buildcorp.com
BOOTSTRAP_ADMIN_PASSWORD=ChangeMe!2026
BOOTSTRAP_ADMIN_NAME=System Administrator
BOOTSTRAP_FORCE_PASSWORD_CHANGE=true
BOOTSTRAP_ORG_NAME=BuildCorp
BOOTSTRAP_ORG_TIMEZONE=Asia/Colombo
BOOTSTRAP_ORG_CURRENCY=LKR

# Storage
S3_ENDPOINT=http://minio:9000
S3_REGION=us-east-1
S3_BUCKET=nexusbuild
S3_ACCESS_KEY=...
S3_SECRET_KEY=...
S3_FORCE_PATH_STYLE=true
S3_PRESIGN_TTL=600

# Mail
MAIL_DRIVER=smtp                            # smtp | resend | ses | log
MAIL_HOST=mailpit
MAIL_PORT=1025
MAIL_USER=
MAIL_PASSWORD=
MAIL_FROM="NEXUS BUILD <no-reply@buildcorp.com>"
MAIL_REPLY_TO=support@buildcorp.com

# Security
BCRYPT_ROUNDS=12
THROTTLE_TTL=60
THROTTLE_LIMIT=120
LOGIN_MAX_ATTEMPTS=5
LOGIN_LOCKOUT_MINUTES=15
CORS_ORIGINS=http://localhost:3000
COOKIE_DOMAIN=localhost
COOKIE_SECURE=false

# Observability
LOG_LEVEL=debug
SENTRY_DSN=
OTEL_EXPORTER_OTLP_ENDPOINT=
```

### `apps/web/.env`
```bash
NEXT_PUBLIC_APP_NAME="NEXUS BUILD"
NEXT_PUBLIC_API_URL=http://localhost:4000
NEXT_PUBLIC_WS_URL=ws://localhost:4000
API_INTERNAL_URL=http://api:4000          # server-side, container network
AUTH_COOKIE_NAME=nb_at
REFRESH_COOKIE_NAME=nb_rt
NEXT_PUBLIC_SENTRY_DSN=
```

Both apps validate env with zod at startup (`config/env.schema.ts`) and **refuse to boot** on a missing or malformed variable — no silent `undefined` in production.

---

## 8. Local development

```bash
pnpm install
docker compose up -d postgres redis minio mailpit
pnpm --filter api prisma migrate dev
pnpm --filter api prisma db seed        # bootstrap admin + permissions (+ demo data if SEED_DEMO=true)
pnpm dev                                # turbo runs api:4000, worker, web:3000
```

Dev services: Postgres `5432`, Redis `6379`, MinIO console `9001`, **Mailpit `8025`** (catches all outbound mail so you can click reset links locally), Prisma Studio `5555`.

---

## 9. Why NestJS + Prisma here (and the alternatives you'd reject)

- **Prisma over TypeORM** — migrations are deterministic files you can review, the generated client gives real end-to-end type-safety with the shared contracts package, and `prisma migrate diff` makes production deploys reviewable. Trade-off: complex reporting queries need `$queryRaw`; that's fine, put them in a dedicated `reporting/` module.
- **Fastify adapter over Express** — roughly 2× throughput and native schema-based serialisation. Only cost is a few Express-only middlewares; none you need.
- **BullMQ over an in-process cron** — because you're running multiple API replicas, an in-process `@Cron` would fire N times. BullMQ's repeatable jobs fire exactly once across the cluster.