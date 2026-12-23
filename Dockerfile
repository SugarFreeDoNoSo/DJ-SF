# syntax=docker/dockerfile:1
FROM oven/bun:1.5.0-slim@sha256:87bb0c95059d336a4f0eeb75385e4035a6027e7323ac0d91587c2fa83e44123d AS base
WORKDIR /app

FROM base AS dependencies
COPY package.json bun.lock ./
RUN --mount=type=cache,target=/root/.bun/install/cache \
    bun install --frozen-lockfile --production --ignore-scripts

FROM dependencies AS compiler
COPY src ./src
RUN --network=none bun compile src/docker.ts --outfile /app/dj-sf.aot \
    --no-compile-runtime --no-compile-autoload-dotenv \
    --packages external --aot-allow-code-from-disk

FROM denoland/deno:bin-2.9.10@sha256:dcadea25f8b10026c9242f00d966e51563ef3adaee5d25cc9d2ae416835980c6 AS deno
FROM mwader/static-ffmpeg:9.1-1@sha256:52d9dd0ea1d6521e6205634f27bb187860b1c5a4bb8f7f1279aded27184ae138 AS ffmpeg

FROM base AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends python3 ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY --from=ffmpeg /ffmpeg /usr/local/bin/ffmpeg
# Deno solo ejecuta el componente EJS incluido por yt-dlp.
COPY --from=deno /deno /usr/local/bin/deno
ADD --chmod=0755 --checksum=sha256:64dc23fcd1838b1c085d20b4e60c63add7d8847f93348f58f28dc91ddf9a07cf https://github.com/yt-dlp/yt-dlp/releases/download/2026.12.12/yt-dlp /usr/local/bin/yt-dlp
COPY --from=dependencies /app/node_modules ./node_modules
COPY package.json ./
ENV NODE_ENV=production DENO_DIR=/tmp/deno DENO_NO_UPDATE_CHECK=1 PYTHONDONTWRITEBYTECODE=1
USER bun
RUN bun --version && yt-dlp --version && deno --version && ffmpeg -version >/dev/null

FROM runtime AS test
COPY --from=dependencies /app/bun.lock ./
COPY tsconfig.json ./
COPY src ./src
COPY test ./test
CMD ["bun", "test"]

FROM runtime AS bot
COPY src ./src
COPY --from=compiler /app/dj-sf.aot ./
ENV NODE_PATH=/app/node_modules
RUN --network=none bun --aot-program-file /app/dj-sf.aot diagnose
CMD ["bun", "--aot-program-file", "/app/dj-sf.aot"]
