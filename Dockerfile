# Dashboard image. Bun runs Next.js so the dashboard can use bun:sqlite.
FROM oven/bun:1.3 AS base
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends tzdata && rm -rf /var/lib/apt/lists/*

FROM base AS build
COPY . .
RUN bun install --frozen-lockfile
RUN bun run --cwd apps/dashboard build

FROM base
ENV NODE_ENV=production \
    TRACK_DB=/data/track.db \
    PORT=3000 \
    HOSTNAME=0.0.0.0
COPY --from=build /app /app
VOLUME /data
EXPOSE 3000
WORKDIR /app/apps/dashboard
CMD ["bun", "--bun", "next", "start"]
