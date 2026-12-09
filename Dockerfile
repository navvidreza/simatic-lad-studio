# SIMATIC LAD Studio Mobile — Docker image for ArvanCloud
#
# Build:  docker build -t <registry>/<name>:<tag> .
# Run:    docker run --rm -p 80:80 -e NODE_ENV=production <image>
#
# Notes:
# - The app is a Vite React SPA served by an Express server (server.ts).
#   server.ts listens on process.env.PORT (default 3000) on 0.0.0.0 and,
#   with NODE_ENV=production and a dist/ build present, serves the static
#   build plus a SPA fallback. No GEMINI_API_KEY is needed at runtime
#   (no code path calls the Gemini API).
# - ArvanCloud expects the container to answer HTTP on port 80, so the
#   image sets PORT=80 and EXPOSEs 80.
# - npm install needs --legacy-peer-deps: vite 8.4.2 wants
#   esbuild ^0.27/0.28 while package.json pins esbuild ^0.25.0.
# - The container runs as root so it can bind port 80 (<1024).
#   ArvanCloud runs containers as root by default.

# ---------- Build stage ----------
FROM node:24-alpine AS build
WORKDIR /app

# Install dependencies first (better layer caching)
COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps --no-audit --no-fund

# Copy the rest of the source and build the SPA
COPY . .
RUN npm run build

# ---------- Runtime stage ----------
FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=80

# Production dependencies only (express, dotenv, @google/genai).
# server.ts runs on Node 24's built-in TypeScript type stripping,
# so no tsx / build step is needed at runtime.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --legacy-peer-deps --no-audit --no-fund \
    && npm cache clean --force

# App code: the Express server + the built SPA
COPY server.ts ./
COPY --from=build /app/dist ./dist

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:80/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.ts"]
