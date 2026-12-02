# SecuBuzz submission runtime: Next.js production frontend + DATA/Socket.IO backend,
# with Caddy as the single same-origin front door and a persistent SQLite/attachment volume.
# syntax=docker/dockerfile:1

FROM node:24.20.0-bookworm-slim AS build
WORKDIR /workspace
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

COPY server/package.json server/package-lock.json ./server/
COPY DATA/package.json DATA/package-lock.json ./DATA/
COPY client/package.json client/package-lock.json ./client/
COPY docker/npm-install.conf /root/.npmrc
RUN npm --prefix server ci --include=dev --no-audit --no-fund \
    && npm --prefix DATA ci --include=dev --no-audit --no-fund \
    && npm --prefix client ci --include=dev --no-audit --no-fund

COPY server/ ./server/
COPY DATA/ ./DATA/
COPY client/ ./client/
COPY shared/ ./shared/

# Non-secret public settings are baked into the Next.js bundle at build time.
ARG NEXT_PUBLIC_AUTH_MODE=api
ARG NEXT_PUBLIC_AUTH_API_READY=true
ARG NEXT_PUBLIC_AUTH_API_BASE_PATH=/api/auth
ARG NEXT_PUBLIC_SECURE_CONTEXT_REQUIRED=true
ARG NEXT_PUBLIC_REALTIME_CONTRACT_READY=false
ARG NEXT_PUBLIC_ATTACHMENT_API_READY=false
ARG NEXT_PUBLIC_LIVEKIT_ENABLED=false
ARG NEXT_PUBLIC_DIRECT_CALLS_ENABLED=false
ARG NEXT_PUBLIC_VOICE_ROOMS_ENABLED=false
ARG NEXT_PUBLIC_LEGACY_VOICE_ROOMS_ENABLED=false
ARG NEXT_PUBLIC_LIVEKIT_URL=
ARG NEXT_PUBLIC_AI_REMOTE_READY=false
ARG NEXT_PUBLIC_AI_COMPETITION_PREVIEW=false
ENV NEXT_PUBLIC_AUTH_MODE=$NEXT_PUBLIC_AUTH_MODE \
    NEXT_PUBLIC_AUTH_API_READY=$NEXT_PUBLIC_AUTH_API_READY \
    NEXT_PUBLIC_AUTH_API_BASE_PATH=$NEXT_PUBLIC_AUTH_API_BASE_PATH \
    NEXT_PUBLIC_SECURE_CONTEXT_REQUIRED=$NEXT_PUBLIC_SECURE_CONTEXT_REQUIRED \
    NEXT_PUBLIC_REALTIME_CONTRACT_READY=$NEXT_PUBLIC_REALTIME_CONTRACT_READY \
    NEXT_PUBLIC_ATTACHMENT_API_READY=$NEXT_PUBLIC_ATTACHMENT_API_READY \
    NEXT_PUBLIC_LIVEKIT_ENABLED=$NEXT_PUBLIC_LIVEKIT_ENABLED \
    NEXT_PUBLIC_DIRECT_CALLS_ENABLED=$NEXT_PUBLIC_DIRECT_CALLS_ENABLED \
    NEXT_PUBLIC_VOICE_ROOMS_ENABLED=$NEXT_PUBLIC_VOICE_ROOMS_ENABLED \
    NEXT_PUBLIC_LEGACY_VOICE_ROOMS_ENABLED=$NEXT_PUBLIC_LEGACY_VOICE_ROOMS_ENABLED \
    NEXT_PUBLIC_LIVEKIT_URL=$NEXT_PUBLIC_LIVEKIT_URL \
    NEXT_PUBLIC_AI_REMOTE_READY=$NEXT_PUBLIC_AI_REMOTE_READY \
    NEXT_PUBLIC_AI_COMPETITION_PREVIEW=$NEXT_PUBLIC_AI_COMPETITION_PREVIEW
RUN npm --prefix client run build

FROM caddy:2.8-alpine AS caddy

FROM node:24.20.0-bookworm-slim AS runtime
WORKDIR /workspace
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 DATA_ROOT=/workspace/DATA
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates gosu \
    && rm -rf /var/lib/apt/lists/*
COPY --from=caddy /usr/bin/caddy /usr/bin/caddy
COPY --from=build /workspace /workspace
COPY docker/Caddyfile /etc/caddy/Caddyfile
COPY docker/production-entrypoint.sh /usr/local/bin/production-entrypoint
COPY docker/competition-provision.cjs docker/competition-backup.cjs /workspace/docker/
RUN chmod +x /usr/local/bin/production-entrypoint \
    && mkdir -p /data/sqlite /data/attachments \
    && chown node:node /data /data/sqlite /data/attachments
ENV DB_PATH=/data/sqlite/database.sqlite ATTACHMENT_STORAGE_DIR=/data/attachments LEGACY_VOICE_ROOMS_ENABLED=false
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/production-entrypoint"]
