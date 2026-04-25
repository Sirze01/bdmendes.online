# Multi-stage build for Astro + PocketBase application

# Stage 1: Build the Astro website
FROM node:22.12.0-alpine AS astro-builder

ARG NAME=the birthday person
ARG PUBLIC_POCKETBASE_URL=http://localhost:8090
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

# Stage 2: Runtime environment with PocketBase
FROM node:22.12.0-alpine

# Install required packages
RUN apk add --no-cache \
    ca-certificates \
    tzdata \
    curl \
    bash

# Set working directory
WORKDIR /app

# Install pnpm
RUN npm install -g pnpm@9.0.6

# Set up PocketBase directories
RUN mkdir -p /app/pocketbase/pb_data /app/pocketbase/pb_hooks /app/pocketbase/pb_migrations /app/pocketbase/pb_public

# Download and setup PocketBase
ENV PB_VERSION=0.37.1
RUN cd /tmp && \
    wget -q https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_amd64.zip && \
    unzip -q pocketbase_${PB_VERSION}_linux_amd64.zip -d /app/pocketbase && \
    rm -f pocketbase_${PB_VERSION}_linux_amd64.zip && \
    chmod +x /app/pocketbase/pocketbase

# Copy built Astro site to PocketBase public directory
COPY --from=astro-builder /app/dist /app/pocketbase/pb_public

# Copy bootstrap script and dependencies
COPY scripts/pb-bootstrap.mjs /app/scripts/
COPY ./package.json ./pnpm-lock.yaml /app/
RUN cd /app && pnpm install --frozen-lockfile

# Copy startup script
COPY docker-entrypoint.sh /app/
RUN chmod +x /app/docker-entrypoint.sh

# Health check for PocketBase
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
    CMD curl -f http://localhost:${PB_PORT:-8090}/api/health || exit 1

# Expose port: 8090 for PocketBase (serves both API and static files)
EXPOSE 8090

ENTRYPOINT ["/app/docker-entrypoint.sh"]
