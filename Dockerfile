# ─── Stage 1: Build ───────────────────────────────────────────────────────────
# QNBS-v3: SHA-pinned to prevent supply-chain attacks (Scorecard Pinned-Dependencies); exact Node patch at or above the security floor in tests/unit/tooling/nodeRuntimePins.test.ts (#1245).
FROM node:22.24.0-alpine3.24@sha256:c61d3350ca158f233d0089b94230c2225bbad04cf25d7c7b9f7dd1a113ff8a75 AS builder
# QNBS-v3: the digest, not the tag, decides what runs; fail the build unless it is the tagged Node patch (#1245).
RUN test "$(node -p 'process.versions.node')" = "22.23.5"

# QNBS-v3: Corepack takes pnpm from package.json#packageManager only; a second pin here drifted silently (#1223).
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable

WORKDIR /app

# Install deps (cache layer — only invalidated when lock file changes)
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN corepack install
COPY packages/ ./packages/
COPY patches/ ./patches/
# QNBS-v3 (#1225): the build fails unless the active pnpm is the packageManager pin, however pnpm got onto the PATH.
RUN test "$(pnpm --version)" = "$(node -p "require('./package.json').packageManager.split('@')[1].split('+')[0]")" && pnpm install --frozen-lockfile

# Copy source and build
COPY . .
# QNBS-v3 (#1336): NGINX serves dist at /, so build with the root base like Vercel (plain `build` uses the Pages base and every script 404s), but without the Claude relay NGINX cannot run.
RUN VITE_SERVERLESS_PROXY=false pnpm run build:edge

# ─── Stage 2: Serve ───────────────────────────────────────────────────────────
# QNBS-v3 (#1313): SHA-pinned (Scorecard Pinned-Dependencies) stable NGINX outside every nginx.org advisory range; -slim drops the unused njs, xslt, image-filter and geoip modules with their libraries.
FROM nginx:1.30.8-alpine-slim@sha256:e9eaa7298465eab06d618c51556fdcf3fb5061f9ff40bd28ee898fbd7ee7f900 AS runner
# QNBS-v3 (#1313): the digest, not the tag, decides what runs; fail the build unless it runs the tag's NGINX version.
RUN test "$(nginx -v 2>&1)" = "nginx version: nginx/1.30.8"

# Remove default nginx site; replace with SPA config
RUN rm -rf /usr/share/nginx/html/*

COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

# QNBS-v3 (#1313): probe the IPv4 loopback NGINX listens on (`listen 80`); in CI `localhost` resolved to ::1 and the probe got Connection refused.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
