# Multi-stage build for Astro + PocketBase application

# Stage 1: Build the Astro website
FROM node:22-alpine AS astro-builder

ARG NAME=the birthday person
# Leave empty so the browser talks to the same origin that served the page
# (window.location.origin). This keeps the image portable across hosts.
ARG PUBLIC_POCKETBASE_URL=
ENV NAME=${NAME}
ENV PUBLIC_POCKETBASE_URL=${PUBLIC_POCKETBASE_URL}

WORKDIR /app

# Copy package files
COPY ./package.json ./pnpm-lock.yaml ./

# Install pnpm and dependencies
RUN npm install -g pnpm@9.0.6 && \
    pnpm install --frozen-lockfile

# Copy source code
COPY . .

# Build the Astro site
RUN pnpm run build

# Stage 2: fetch PocketBase (TARGETARCH is set by buildx: amd64, arm64, ...)
FROM alpine:3.22 AS pocketbase
ARG TARGETARCH
# Keep PB_VERSION >= the version that created your existing pb_data.
ARG PB_VERSION=0.37.1
RUN wget -q -O /tmp/pb.zip \
      https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_${TARGETARCH:-amd64}.zip && \
    unzip -q /tmp/pb.zip pocketbase -d /out && \
    chmod +x /out/pocketbase

# Stage 3: runtime. Just PocketBase, the built site and the migrations.
# Alpine (not scratch) so the healthcheck has wget.
FROM alpine:3.22

RUN apk add --no-cache ca-certificates tzdata

WORKDIR /app/pocketbase
COPY --from=pocketbase /out/pocketbase ./pocketbase
COPY --from=astro-builder /app/dist ./pb_public
# Migrations ship with the image (including the first-run setup); schema
# changes are made in development and committed to pb_migrations/.
COPY pb_migrations ./pb_migrations
RUN mkdir -p pb_data pb_hooks

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
    CMD wget -q -O /dev/null http://127.0.0.1:8090/api/health || exit 1

EXPOSE 8090
ENTRYPOINT ["/app/pocketbase/pocketbase"]
CMD ["serve", "--http=0.0.0.0:8090", "--dir=/app/pocketbase/pb_data", \
     "--hooksDir=/app/pocketbase/pb_hooks", "--migrationsDir=/app/pocketbase/pb_migrations", \
     "--publicDir=/app/pocketbase/pb_public", "--automigrate=false"]
