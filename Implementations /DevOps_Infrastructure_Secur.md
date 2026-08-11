# 06 — DevOps, Infrastructure & Security

---

## 1. `infra/docker-compose.yml` (development)

```yaml
services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: nexus
      POSTGRES_PASSWORD: nexus
      POSTGRES_DB: nexusbuild
    ports: ["5432:5432"]
    volumes: ["pgdata:/var/lib/postgresql/data"]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U nexus -d nexusbuild"]
      interval: 5s
      retries: 10

  redis:
    image: redis:7-alpine
    command: redis-server --appendonly yes --maxmemory 512mb --maxmemory-policy allkeys-lru
    ports: ["6379:6379"]
    volumes: ["redisdata:/data"]
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s

  minio:
    image: minio/minio
    command: server /data --console-address ":9001"
    environment:
      MINIO_ROOT_USER: minioadmin
      MINIO_ROOT_PASSWORD: minioadmin
    ports: ["9000:9000", "9001:9001"]
    volumes: ["miniodata:/data"]

  minio-init:
    image: minio/mc
    depends_on: [minio]
    entrypoint: >
      /bin/sh -c "
      mc alias set local http://minio:9000 minioadmin minioadmin &&
      mc mb -p local/nexusbuild &&
      mc anonymous set none local/nexusbuild"

  mailpit:
    image: axllent/mailpit
    ports: ["1025:1025", "8025:8025"]     # SMTP + web UI

  api:
    build: { context: ../, dockerfile: infra/docker/Dockerfile.api, target: dev }
    env_file: ../apps/api/.env
    ports: ["4000:4000"]
    depends_on:
      postgres:  { condition: service_healthy }
      redis:     { condition: service_healthy }
    volumes: ["../apps/api:/app/apps/api", "/app/node_modules"]
    command: pnpm --filter api start:dev

  worker:
    build: { context: ../, dockerfile: infra/docker/Dockerfile.api, target: dev }
    env_file: ../apps/api/.env
    depends_on: [postgres, redis]
    command: pnpm --filter api start:worker

  web:
    build: { context: ../, dockerfile: infra/docker/Dockerfile.web, target: dev }
    env_file: ../apps/web/.env
    ports: ["3000:3000"]
    depends_on: [api]
    command: pnpm --filter web dev

volumes: { pgdata: {}, redisdata: {}, miniodata: {} }
```

**Production compose** adds `deploy.replicas: 3` on `api`, `replicas: 2` on `web` and `worker`, removes bind mounts, uses the `prod` build target, and puts `nginx` in front.

---

## 2. Nginx load balancer — `infra/docker/nginx/nginx.conf`

```nginx
worker_processes auto;
events { worker_connections 4096; }

http {
  include mime.types;
  sendfile on; tcp_nopush on; keepalive_timeout 65;
  server_tokens off;
  client_max_body_size 110M;                 # matches the 100MB document cap

  log_format json escape=json '{"time":"$time_iso8601","ip":"$remote_addr",'
    '"method":"$request_method","uri":"$uri","status":$status,'
    '"rt":$request_time,"upstream":"$upstream_addr","rid":"$http_x_request_id"}';
  access_log /var/log/nginx/access.log json;

  gzip on;
  gzip_types text/css application/javascript application/json image/svg+xml;
  gzip_min_length 1024;

  # ---- rate limiting ----
  limit_req_zone $binary_remote_addr zone=general:10m rate=30r/s;
  limit_req_zone $binary_remote_addr zone=login:10m   rate=5r/m;
  limit_conn_zone $binary_remote_addr zone=perip:10m;

  # ---- upstreams ----
  upstream api_backend {
    least_conn;
    server api-1:4000 max_fails=3 fail_timeout=15s;
    server api-2:4000 max_fails=3 fail_timeout=15s;
    server api-3:4000 max_fails=3 fail_timeout=15s;
    keepalive 64;
  }

  upstream web_backend {
    least_conn;
    server web-1:3000 max_fails=3 fail_timeout=15s;
    server web-2:3000 max_fails=3 fail_timeout=15s;
    keepalive 32;
  }

  # WebSockets need the same backend for the life of the connection.
  # ip_hash on a dedicated upstream, OR rely on the Redis Socket.IO adapter
  # (preferred) which makes stickiness unnecessary for broadcast correctness.
  upstream ws_backend { ip_hash; server api-1:4000; server api-2:4000; server api-3:4000; }

  map $http_upgrade $connection_upgrade { default upgrade; '' close; }

  server { listen 80; server_name _; return 301 https://$host$request_uri; }

  server {
    listen 443 ssl http2;
    server_name nexusbuild.example.com;

    ssl_certificate     /etc/letsencrypt/live/nexusbuild/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/nexusbuild/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers HIGH:!aNULL:!MD5;
    ssl_session_cache shared:SSL:10m;

    add_header Strict-Transport-Security "max-age=63072000; includeSubDomains; preload" always;
    add_header X-Content-Type-Options nosniff always;
    add_header X-Frame-Options SAMEORIGIN always;
    add_header Referrer-Policy strict-origin-when-cross-origin always;
    add_header Permissions-Policy "geolocation=(self), camera=(self), microphone=()" always;

    limit_conn perip 50;

    location /api/auth/login {
      limit_req zone=login burst=3 nodelay;
      proxy_pass http://api_backend;
      include /etc/nginx/proxy_params;
    }

    location /api/ {
      limit_req zone=general burst=60 nodelay;
      proxy_pass http://api_backend;
      include /etc/nginx/proxy_params;
      proxy_read_timeout 60s;
    }

    location /socket.io/ {
      proxy_pass http://ws_backend;
      proxy_http_version 1.1;
      proxy_set_header Upgrade $http_upgrade;
      proxy_set_header Connection $connection_upgrade;
      proxy_read_timeout 3600s;
      include /etc/nginx/proxy_params;
    }

    location /_next/static/ {
      proxy_pass http://web_backend;
      proxy_cache_valid 200 365d;
      add_header Cache-Control "public, max-age=31536000, immutable";
    }

    location / {
      proxy_pass http://web_backend;
      include /etc/nginx/proxy_params;
    }

    location /health { access_log off; proxy_pass http://api_backend/health; }
  }
}
```

`proxy_params`:
```nginx
proxy_set_header Host              $host;
proxy_set_header X-Real-IP         $remote_addr;
proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;
proxy_set_header X-Request-Id      $request_id;
proxy_http_version 1.1;
proxy_set_header Connection "";
```

**Because there are N API replicas, the API must be stateless.** Concretely: no in-memory rate-limit counters (use Redis), no in-memory job schedulers (use BullMQ repeatable jobs), no in-memory Socket.IO room registry (use `@socket.io/redis-adapter`), no local disk uploads (use S3), no in-process caches that must agree (use Redis).

---

## 3. Dockerfile (API, multi-stage)

```dockerfile
FROM node:22-alpine AS base
RUN corepack enable && apk add --no-cache libc6-compat openssl
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json ./
COPY apps/api/package.json apps/api/
COPY packages/ packages/
RUN pnpm install --frozen-lockfile

FROM deps AS dev
COPY . .
RUN pnpm --filter api prisma generate
EXPOSE 4000
CMD ["pnpm","--filter","api","start:dev"]

FROM deps AS build
COPY . .
RUN pnpm --filter api prisma generate && pnpm --filter api build

FROM base AS prod
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/api/prisma ./apps/api/prisma
RUN addgroup -S nodejs && adduser -S nestjs -G nodejs && chown -R nestjs:nodejs /app
USER nestjs
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s \
  CMD node -e "fetch('http://localhost:4000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","apps/api/dist/main.js"]
```

---

## 4. CI/CD (`.github/workflows/ci.yml`)

```yaml
jobs:
  quality:
    - pnpm install --frozen-lockfile
    - pnpm lint                      # eslint + prettier check
    - pnpm typecheck                 # tsc --noEmit both apps
    - pnpm test:unit --coverage      # fail under 75% on apps/api/src/modules

  integration:
    services: [postgres:16, redis:7]
    - pnpm --filter api prisma migrate deploy
    - pnpm --filter api test:integration      # includes the RBAC matrix suite

  contract:
    - pnpm --filter api build && pnpm --filter api openapi:generate
    - git diff --exit-code apps/web/src/lib/api/schema.d.ts    # fails if API changed without regenerating

  e2e:
    - docker compose -f infra/docker-compose.ci.yml up -d
    - pnpm --filter web test:e2e     # Playwright

  security:
    - pnpm audit --audit-level=high
    - trivy image nexusbuild-api:${{ github.sha }}
    - gitleaks detect

  deploy:                            # main branch only, after all green
    - build & push images tagged with the SHA
    - ssh: pnpm prisma migrate deploy   (runs once, before rolling the API)
    - rolling restart api replicas one at a time, waiting for /health/ready
    - restart web, then worker
    - smoke test: login + GET /projects
```

**Migration rule:** migrations must be backward-compatible with the previous release, because during a rolling deploy old and new code run against the same schema. Adding a NOT NULL column is a three-step dance: (1) add nullable + backfill, (2) deploy code that writes it, (3) add the constraint in the next release. Never squash this into one migration.

---

## 5. Observability

| Concern | Tool | What to watch |
|---|---|---|
| Logs | Pino → stdout → Loki/CloudWatch | error rate by route, 5xx spikes |
| Metrics | `prom-client` at `/metrics` → Prometheus | p95 latency per route, DB pool saturation, BullMQ queue depth & failed jobs, Redis hit ratio |
| Traces | OpenTelemetry → Tempo/Jaeger | slow procurement transactions |
| Errors | Sentry (both apps) | grouped by `errorCode` |
| Uptime | health checks + external pinger | `/health/ready` must verify Postgres + Redis + S3 reachability |

**Alerts that matter:** 5xx > 1% for 5 min · p95 > 1.5s · queue depth > 1000 · failed jobs > 10/hr · DB connections > 80% · disk > 85% · failed logins > 50/min (credential stuffing) · backup job failed.

---

## 6. Backup & recovery

- **Postgres:** nightly `pg_dump -Fc` to object storage, 30-day retention, plus continuous WAL archiving for point-in-time recovery. **Test the restore monthly** — an untested backup is a hope, not a backup.
- **Object storage:** bucket versioning + lifecycle rule moving non-current versions to cold storage after 90 days.
- **Redis:** AOF enabled, but treat Redis as disposable — everything in it is either a cache or reconstructible. Losing it should cost you a slow first minute, not data.
- **RPO 24h / RTO 4h** for v1; tighten with streaming replication later.
- Document the restore procedure in `RUNBOOK.md` and rehearse it once before go-live.

---

## 7. Security checklist

**Authentication**
- [ ] bcrypt cost ≥ 12; password policy min 10 chars, checked against the top-10k common-password list
- [ ] RS256 with a rotatable key pair; keys in a secret manager, never in the repo
- [ ] Access TTL 15 min, refresh 14 days, rotation with reuse detection
- [ ] Refresh cookie: `httpOnly; Secure; SameSite=Strict; Path=/api/bff/auth`
- [ ] Account lockout after 5 failures; unlock email
- [ ] Session list + per-device revocation; "log out everywhere" on password change
- [ ] Reset and invite tokens: 32 random bytes, stored hashed, single-use, short TTL
- [ ] No user enumeration on login, forgot-password, or invite
- [ ] TOTP MFA with encrypted secret and hashed backup codes

**Authorisation**
- [ ] Every controller method has an explicit `@Permissions()` or `@Public()` — a lint rule fails the build if neither is present
- [ ] Every list query is row-filtered by the access context
- [ ] IDOR test: fetch every entity type as a non-member and assert 403/404
- [ ] Client portal uses separate response DTOs, not filtered internal ones

**Input & output**
- [ ] zod validation on every body, query, and param
- [ ] Prisma parameterised queries only; `$queryRaw` uses tagged templates, never string concatenation
- [ ] Sanitise rich-text/comment HTML server-side (DOMPurify equivalent) before storage
- [ ] CSP: `default-src 'self'; img-src 'self' data: blob: <s3-domain>; script-src 'self' 'nonce-…'`
- [ ] Filenames sanitised; content type verified by magic bytes, not the client-supplied header
- [ ] Upload size caps enforced at Nginx, API, and presign policy
- [ ] SVG uploads rejected or sanitised (they execute script)

**Data**
- [ ] TLS everywhere, including between Nginx and upstreams if they cross a network boundary
- [ ] Postgres at-rest encryption; S3 SSE
- [ ] PII (phone, address, bank details) never in logs
- [ ] `deletedAt` soft delete; hard delete only via an audited admin endpoint
- [ ] Audit log immutable — no UPDATE/DELETE grants on that table for the app role

**Operational**
- [ ] Non-root containers, read-only root filesystem where possible
- [ ] Dependabot/Renovate weekly; `pnpm audit` gate in CI
- [ ] Secrets from the environment only; `gitleaks` in CI
- [ ] CORS allow-list, no `*`
- [ ] Swagger `/docs` disabled or auth-gated in production
- [ ] Rate limits at both Nginx and the app layer (defence in depth)
- [ ] Idempotency-Key required on POST endpoints that create financial records

---

## 8. Scaling path

**v1 (single VPS, ~8 GB RAM)** — Nginx + 2 API + 1 worker + 1 web + Postgres + Redis + MinIO in one compose stack. Comfortably handles a few hundred concurrent users.

**v2 (growth)** — Postgres to a managed instance with a read replica; point dashboard/report queries at the replica; move MinIO to S3 + CloudFront; scale API replicas to 4–6.

**v3 (multi-tenant SaaS)** — `orgId` is already on every table, so tenant isolation is a `WHERE` clause you already have. Add Postgres row-level security as a second layer, per-tenant rate limits, and per-tenant S3 prefixes. Consider a separate database per large tenant only when one tenant's load actually hurts the others.

The single decision that keeps this path open is the one already made in the data model: **`orgId` on every row from day one.** Retrofitting it later is a multi-week migration.