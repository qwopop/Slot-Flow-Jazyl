# syntax=docker/dockerfile:1
# SlotFlow images (#32): one multi-stage build, two targets.
#   docker build --target web    -t slotflow-web .
#   docker build --target worker -t slotflow-worker .   (also runs migrations: node dist/migrate.mjs)
# Configuration comes only from environment variables; no .env file is ever copied in (.dockerignore).

# Node 22.24.0 on Alpine, pinned by digest so rebuilds are reproducible. Bump with: docker buildx imagetools inspect node:22-alpine
ARG NODE_IMAGE=node:22-alpine@sha256:2dcba0c1231f6aeb65339ab6c76a46f4c1e5f697de5a48243abdcbf50edbc498

# ---- all dependencies (needed to build) ----
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# ---- production dependencies only (for the worker image) ----
FROM ${NODE_IMAGE} AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
# The worker bundle never imports Next.js or React (scripts/build-worker.mjs fails the build if it does), so their
# ~450 MB (next, @next/*, react, and Playwright pulled in as Next's optional peer) stay out of the worker image.
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force \
 && rm -rf node_modules/next node_modules/@next node_modules/react node_modules/react-dom \
           node_modules/playwright node_modules/playwright-core node_modules/@playwright

# ---- build: Next.js standalone output + bundled worker and migration runner ----
FROM ${NODE_IMAGE} AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
# Public values are inlined into the browser bundle at build time; never pass secrets here.
ARG NEXT_PUBLIC_COMPANY_NAME=SlotFlow
ARG NEXT_PUBLIC_COMPANY_DETAILS=
ARG NEXT_PUBLIC_SUPPORT_TELEGRAM=
ARG NEXT_PUBLIC_SUPPORT_EMAIL=
ARG NEXT_PUBLIC_TURNSTILE_SITE_KEY=
ENV NEXT_PUBLIC_COMPANY_NAME=${NEXT_PUBLIC_COMPANY_NAME} \
    NEXT_PUBLIC_COMPANY_DETAILS=${NEXT_PUBLIC_COMPANY_DETAILS} \
    NEXT_PUBLIC_SUPPORT_TELEGRAM=${NEXT_PUBLIC_SUPPORT_TELEGRAM} \
    NEXT_PUBLIC_SUPPORT_EMAIL=${NEXT_PUBLIC_SUPPORT_EMAIL} \
    NEXT_PUBLIC_TURNSTILE_SITE_KEY=${NEXT_PUBLIC_TURNSTILE_SITE_KEY}
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build && npm run build:worker \
 && rm -f .next/standalone/.env .next/standalone/.env.production

# ---- loadtest: k6 generator and the test-bot seeder (#55), used only by .github/workflows/load-test.yml ----
#   docker build --target loadtest -t slotflow-loadtest .
# Full dev dependencies and sources (the seeder runs the app's own bot-creation code through tsx), k6 and Chromium for
# k6/browser. Never deployed as a service; the Helm chart starts it as a one-off Job when loadTest.enabled is set.
FROM ${NODE_IMAGE} AS loadtest
ARG K6_VERSION=2.4.0
WORKDIR /app
RUN apk add --no-cache chromium \
 && wget -qO- "https://github.com/grafana/k6/releases/download/v${K6_VERSION}/k6-v${K6_VERSION}-linux-amd64.tar.gz" \
    | tar -xz -C /usr/local/bin --strip-components=1 "k6-v${K6_VERSION}-linux-amd64/k6" \
 && k6 version
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN chown -R node:node /app
USER node

# ---- web: Next.js standalone server ----
FROM ${NODE_IMAGE} AS web
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
# Application files stay owned by root and read-only for the runtime user; only the Next.js cache is writable.
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
RUN mkdir -p .next/cache && chown node:node .next/cache
# The runtime starts node directly; npm, npx and corepack are build tools and carry their own dependencies (Trivy flagged
# a critical cross-spawn inside the base image's npm).
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/live').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "server.js"]

# ---- worker: background jobs, channel polling, migrations ----
FROM ${NODE_IMAGE} AS worker
WORKDIR /app
ENV NODE_ENV=production WORKER_HEALTH_PORT=8081
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/db/migrations ./db/migrations
COPY package.json ./
# The runtime starts node directly; npm, npx and corepack are build tools and carry their own dependencies (Trivy flagged
# a critical cross-spawn inside the base image's npm).
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
USER node
EXPOSE 8081
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s CMD ["node", "-e", "fetch('http://127.0.0.1:8081/live').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "dist/worker.mjs"]
