# Production image of the answel web app (apps/web), deployed by Coolify on answel-prod.
# Build context: the repository root (Coolify: Base Directory "/", Dockerfile Location
# "/apps/web/Dockerfile"). Local build from the repository root:
#   docker build -f apps/web/Dockerfile \
#     --build-arg NEXT_PUBLIC_ANSWEL_DEFAULT_BACKEND_URL=https://<deployment>.convex.cloud \
#     -t answel-web .
# Environment variables: docs/production.md.

FROM node:22-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1 \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0
# pnpm comes from corepack, at the version pinned by "packageManager" in package.json.
RUN corepack enable

FROM base AS builder
WORKDIR /repo

# NEXT_PUBLIC_* values are inlined into the browser bundle at build time:
# they must be set when the image is built, not only when the container starts.
ARG NEXT_PUBLIC_ANSWEL_DEFAULT_BACKEND_URL
# Optional: public HTTP API origin used for backend discovery (e.g. https://api.answel.com).
# Without it, discovery derives the .convex.site address from NEXT_PUBLIC_ANSWEL_DEFAULT_BACKEND_URL.
ARG NEXT_PUBLIC_ANSWEL_PUBLIC_API_URL
ARG NEXT_PUBLIC_CONVEX_URL
ARG NEXT_PUBLIC_WIDGET_URL
# Public help center host, e.g. https://help.answel.com (#188). Without it, help centers are
# served under /hc/<identifier> on the app host.
ARG NEXT_PUBLIC_HELP_CENTER_URL
# Commit being built, given by Coolify ("Include Source Commit in Build"). It goes into the
# "Source code" link of the app (AGPL-3.0, section 13).
ARG SOURCE_COMMIT
ENV NEXT_PUBLIC_ANSWEL_SOURCE_COMMIT=$SOURCE_COMMIT
# Optional: DSN of the answel-web application in Better Stack Errors (#55)
ARG NEXT_PUBLIC_ANSWEL_ERRORS_DSN
# Optional: marketing analytics and conversion measurement public identifiers (#434).
# GA4 property "answel" and GTM container "answel"; X Pixel defaults point to the dedicated "Answel" X Ads account (18ce55zbwsy).
ARG NEXT_PUBLIC_GTM_ID=GTM-PH9V6PQK
ARG NEXT_PUBLIC_GA_MEASUREMENT_ID=G-ZZ33DH9ZHS
ARG NEXT_PUBLIC_X_PIXEL_ID=rnojf
ARG NEXT_PUBLIC_X_SIGNUP_EVENT_ID=tw-rnojf-rnojh
ARG NEXT_PUBLIC_X_PURCHASE_EVENT_ID=tw-rnojf-rnojk

COPY . .

RUN if [ -z "$NEXT_PUBLIC_ANSWEL_DEFAULT_BACKEND_URL" ]; then \
      echo "NEXT_PUBLIC_ANSWEL_DEFAULT_BACKEND_URL must be set at build time (see docs/production.md)" >&2; \
      exit 1; \
    fi

# Only the web app and the workspace packages it depends on.
RUN pnpm install --frozen-lockfile --filter "@answel/web..."

ENV NEXT_OUTPUT_STANDALONE=true
RUN pnpm --filter @answel/web build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

# The standalone output mirrors the monorepo layout: the server lives in apps/web.
COPY --from=builder --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=builder --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder --chown=node:node /repo/apps/web/public ./apps/web/public

USER node
EXPOSE 3000

# The slim image has neither curl nor wget: Node itself checks that the server answers.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["node", "apps/web/server.js"]
