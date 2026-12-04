# The track server image: the dashboard (Next.js on Bun, so it can use bun:sqlite) which also serves the sync API.
# `bun /app/packages/server/src/serve.ts` as the command runs the API alone (used by docker-compose.token.yml).
FROM oven/bun:1.3 AS base
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends tzdata && rm -rf /var/lib/apt/lists/*

FROM base AS build
COPY . .
RUN --mount=type=cache,target=/root/.bun/install/cache,sharing=locked bun install --frozen-lockfile
RUN bun run --cwd apps/dashboard build \
 && rm -rf apps/dashboard/.next/cache

# Runtime dependencies only: no tailwind, typescript, biome, turbo, drizzle-kit, ...
FROM base AS deps
COPY . .
RUN --mount=type=cache,target=/root/.bun/install/cache,sharing=locked bun install --frozen-lockfile --production

FROM base
ARG VERSION=dev
LABEL org.opencontainers.image.title="track" \
      org.opencontainers.image.description="Time tracking server: dashboard and sync API" \
      org.opencontainers.image.source="https://github.com/jeslage/track" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.version="${VERSION}"
ENV NODE_ENV=production \
    TRACK_DB=/data/track.db \
    PORT=3000 \
    HOSTNAME=0.0.0.0
# Not as root: the app owns only the data volume. Only what runs is copied: the production dependencies, the internal
# packages (TypeScript source, run by Bun), and the dashboard's build; not the CLI, the menu bar app or the docs.
WORKDIR /app
COPY package.json bun.lock ./
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/packages/ ./packages/
COPY apps/dashboard/package.json apps/dashboard/next.config.ts apps/dashboard/tsconfig.json ./apps/dashboard/
COPY apps/dashboard/public ./apps/dashboard/public
COPY --from=deps /app/apps/dashboard/node_modules ./apps/dashboard/node_modules
COPY --from=build /app/apps/dashboard/.next ./apps/dashboard/.next
RUN mkdir /data && chown bun:bun /data /app/apps/dashboard/.next
USER bun
VOLUME /data
EXPOSE 3000
WORKDIR /app/apps/dashboard
# Any answer below 500 means it is up (without a login the API answers 401).
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD bun -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/v1/me').then(r=>process.exit(r.status<500?0:1)).catch(()=>process.exit(1))"
CMD ["bun", "--bun", "next", "start"]
