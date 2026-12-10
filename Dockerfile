# SIMATIC LAD Studio Mobile — Dockerfile for Koyeb (free tier)
#
# FIXED version of the repo-root Dockerfile (Arvan version, 2026-12-09).
# Replace the repo-root Dockerfile with this file before deploying to Koyeb.
# Two bugs in the old version break a Koyeb deploy — both verified locally
# on 2026-12-10 by running the runtime image contents with Node 24:
#
#  FIX 1 (critical — container crashed on boot): the old runtime stage
#  copied only server.ts and dist/. server.ts imports ./server/app.ts,
#  which imports ./store.ts and reads server/admin.html from disk — none
#  of them were in the image, so `node server.ts` died immediately with
#  ERR_MODULE_NOT_FOUND (Cannot find module '.../server/app.ts'). The
#  image had built and pushed fine (a build never runs the server) and
#  Arvan never actually ran it (RBAC blocked app creation), so nobody
#  noticed. Fixed below: COPY server ./server.
#
#  FIX 2 (Navid's decision, 2026-12-10 — web app NOT live): the old
#  runtime served the full Vite SPA from dist/. The site must serve ONLY
#  the placeholder page (public-api/index.html) plus /api/* and /admin.
#  Fixed below: the runtime serves public-api/ as dist/ instead of the
#  built SPA. The vite build still runs in the build stage (it validates
#  that the SPA compiles); it can be dropped to save build time.
#
# Build (Koyeb does this from the GitHub repo):
#   docker build -t simatic-lad-studio:koyeb .
# Run (local test):
#   docker run --rm -p 8000:8000 -e NODE_ENV=production \
#     -e SUPABASE_URL=... -e SUPABASE_SERVICE_ROLE_KEY=... <image>
#   curl http://127.0.0.1:8000/api/health   -> {"ok":true,"store":"supabase",...}
#
# Notes:
# - Koyeb sets the PORT env var at runtime to the service port (8000).
#   The ENV below is only the default; the service env in koyeb.yaml /
#   the dashboard also sets PORT=8000 explicitly.
# - npm install needs --legacy-peer-deps: vite 8.4.2 wants
#   esbuild ^0.27/0.28 while package.json pins esbuild ^0.25.0.
# - The container runs as root so it can bind low ports if needed;
#   on Koyeb it listens on 8000.
# - No GEMINI_API_KEY is needed at runtime (no code path calls Gemini).
# - The HEALTHCHECK below uses $PORT and /api/health (the old one
#   hardcoded port 80 and path /). Koyeb ignores Dockerfile HEALTHCHECK
#   and uses its own health check (see koyeb.yaml), so this only matters
#   for local/docker runs.

# ---------- Build stage ----------
FROM node:24-alpine AS build
WORKDIR /app

# Install dependencies first (better layer caching)
COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps --no-audit --no-fund

# Copy the rest of the source and build the SPA (validates it compiles;
# the SPA itself is NOT served on Koyeb — see FIX 2 above).
COPY . .
RUN npm run build

# ---------- Runtime stage ----------
FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8000

# Production dependencies only (express, dotenv, @google/genai, ...).
# server.ts runs on Node 24's built-in TypeScript type stripping,
# so no tsx / build step is needed at runtime.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --legacy-peer-deps --no-audit --no-fund \
    && npm cache clean --force

# App code: the Express server launcher + the server/ sources.
# FIX 1: server/ MUST be copied — server.ts imports ./server/app.ts.
COPY server.ts ./
COPY server ./server

# FIX 2: serve the placeholder page (public-api/) as dist/ instead of
# the built SPA, so the web app stays NOT live — only /api/* and /admin
# are real. server.ts serves dist/ statically in production plus an SPA
# fallback, so every non-/api path returns this placeholder index.html.
COPY --from=build /app/public-api ./dist

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.ts"]
