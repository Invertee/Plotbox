# syntax=docker/dockerfile:1

# Build the React client and Fastify server for the target add-on architecture.
FROM node:24-bookworm-slim AS build

WORKDIR /app

# better-sqlite3 builds a native module for the architecture being built.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ ca-certificates

COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/algorithms/package.json packages/algorithms/package.json
COPY packages/core/package.json packages/core/package.json
COPY packages/gcode/package.json packages/gcode/package.json
COPY packages/geometry/package.json packages/geometry/package.json
RUN npm ci

COPY . .
RUN npm run build && npm prune --omit=dev
RUN node -e "require('drawland'); require('deoverlap')"

FROM node:24-bookworm-slim

ARG BUILD_VERSION=0.1.0
ARG BUILD_ARCH
LABEL \
  io.hass.version="${BUILD_VERSION}" \
  io.hass.type="app" \
  io.hass.arch="${BUILD_ARCH}"

WORKDIR /app
ENV NODE_ENV=production \
    PORT=8787 \
    PLOTTER_DATABASE=/data/plotter.sqlite

# The map and overlap engines use glibc. Drawland downloads tiles over HTTPS.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/server/drawland ./apps/server/drawland
COPY --from=build /app/apps/server/dist ./apps/server/dist
COPY --from=build /app/apps/web/dist ./apps/web/dist
COPY docker-entrypoint.mjs ./docker-entrypoint.mjs

EXPOSE 8787
CMD ["node", "/app/docker-entrypoint.mjs"]
