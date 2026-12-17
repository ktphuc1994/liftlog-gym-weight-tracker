# syntax=docker/dockerfile:1
#
# Lift Log API image. Build context is the REPO ROOT (needs pnpm-lock.yaml and
# pnpm-workspace.yaml):
#   docker build -f apps/api/Dockerfile -t liftlog-api:local .
#
# The image is public on GHCR: it must hold no secrets. All config comes from env at runtime.

# ---- base: Node 24 + pnpm 12.29.0 -------------------------------------------------------------
FROM node:24-slim AS base
# pnpm 12 is a native binary. The pnpm Docker docs (pnpm.io/docker) recommend copying it from the
# official image instead of corepack. Keep the tag equal to "packageManager" in the root package.json.
COPY --from=ghcr.io/pnpm/pnpm:12.29.0 /opt/pnpm /opt/pnpm
RUN for bin in pnpm pn pnpx pnx; do ln -s "/opt/pnpm/$bin" "/usr/local/bin/$bin"; done
WORKDIR /app

# ---- build: install workspace deps, compile, create a production-only deploy folder -------------
FROM base AS build
# Manifests first so the install layer is cached until dependencies change. apps/mobile is not in
# the context (.dockerignore); pnpm tolerates the extra importer in the lockfile with --filter.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
# Install the root (TypeScript is a root devDependency) and the API with its dependencies.
# The store lives in a BuildKit cache mount, outside the image layers.
RUN --mount=type=cache,id=pnpm,target=/var/cache/pnpm \
    pnpm install --store-dir /var/cache/pnpm --frozen-lockfile --filter . --filter "@liftlog/api..."

COPY tsconfig.base.json ./
COPY apps/api apps/api
# Since pnpm 12.2 "pnpm deploy" needs neither injectWorkspacePackages nor --legacy: it builds a
# deploy lockfile from the shared one. --prod leaves out devDependencies (jest, swc, pino-pretty, tsx).
RUN --mount=type=cache,id=pnpm,target=/var/cache/pnpm \
    pnpm --filter @liftlog/api build \
    && pnpm --filter @liftlog/api deploy --prod --store-dir /var/cache/pnpm /prod/api

# ---- runtime: production dependencies + compiled output only ------------------------------------
FROM node:24-slim AS runtime
ENV NODE_ENV=production \
    PORT=3000
WORKDIR /app
# "pnpm deploy" copies sources by "pack" rules, which skip the gitignored dist/, so dist is copied
# from the build stage directly.
COPY --from=build --chown=node:node /prod/api/node_modules ./node_modules
COPY --from=build --chown=node:node /prod/api/package.json ./package.json
COPY --from=build --chown=node:node /app/apps/api/dist ./dist

USER node
EXPOSE 3000

# Slim images have no curl, so the check uses Node's built-in fetch.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

# Exec form: Node is PID 1 and receives SIGTERM for graceful shutdown.
CMD ["node", "dist/server.js"]
