# Docker Deployment Guide

This project includes Docker configuration to deploy both the Astro website and PocketBase backend.

## Quick Start

### Prerequisites

- Docker & Docker Compose installed

### Build and Run

1. **Copy environment file:**

   ```bash
   cp .env.example.docker .env
   ```

2. **Update environment variables (optional):**
   Edit `.env` (read automatically by compose) to configure:
   - PocketBase superuser credentials (change in production!)

- OAuth providers (Google, GitHub, Discord)
- SMTP settings for email functionality
- Port numbers
- `PB_SKIP_BOOTSTRAP` - set to `true` to skip automatic database setup

3. **Build and start services:**

   ```bash
   docker-compose up --build
   ```

   **First Run:** The container will:
   - Initialize PocketBase database
   - Create superuser account
   - Run bootstrap script to set up collections and configurations
   - Start PocketBase service normally

4. **Access the application:**
   - Website & PocketBase Admin: `http://localhost:8090`
   - PocketBase Admin Dashboard: `http://localhost:8090/_/`
   - API: `http://localhost:8090/api/`

## Services

### app

- **Ports:**
  - `8090` - PocketBase API, Admin Dashboard & Static Website
- **Volumes:**
  - `pocketbase_data` - PocketBase database (SQLite)
  - `pocketbase_hooks` - Custom PocketBase hooks
- **Migrations:** baked into the image from `pb_migrations/` (not a volume)
- **Static Files:**
  - Astro build output is served from `pb_public` directory (built-in PocketBase static serving)

## Configuration

### Environment Variables

All configuration is done via `.env`:

- `PB_SUPERUSER_EMAIL` - Admin email (change in production!)
- `PB_SUPERUSER_PASSWORD` - Admin password (change in production!)
- `PUBLIC_POCKETBASE_URL` - PocketBase URL for frontend (default: http://localhost:8090)
- `PB_APP_NAME` - Application name
- `PB_APP_URL` - Frontend URL for email links (default: http://localhost:8090)
- `PB_SKIP_BOOTSTRAP` - On first run, only create the superuser (default: false)

## Initialization Process

The container runs `pocketbase serve` directly. On startup PocketBase applies any
migration from `pb_migrations/` it hasn't applied yet. The first one,
`1700000000_bootstrap.js`, sets up a new database:

1. **Creates the superuser** from `PB_SUPERUSER_EMAIL` / `PB_SUPERUSER_PASSWORD`
2. **Updates app settings** (name, URL, sender, SMTP) and OAuth providers
3. **Creates the collections** and seeds the weekly schedule
   (steps 2-3 are skipped with `PB_SKIP_BOOTSTRAP=true`)

On a database that already has the app's collections (e.g. restored data) it does
nothing. These environment variables only matter for that first run.

If you need to re-initialize:

```bash
# Stop the container and remove volumes
docker-compose down -v

# Start again (will re-initialize)
docker-compose up --build
```

If you want to skip bootstrap on first run:

```bash
# Set environment variable before starting
export PB_SKIP_BOOTSTRAP=true
docker-compose up --build
```

### Optional Features

#### SMTP Configuration

Enable email functionality by setting:

- `PB_SMTP_ENABLED=true`
- `PB_SMTP_HOST`, `PB_SMTP_PORT`, `PB_SMTP_USERNAME`, `PB_SMTP_PASSWORD`

#### OAuth Providers

Enable OAuth by setting `PB_[PROVIDER]_OAUTH_ENABLED=true` and providing client credentials.

## Common Commands

```bash
# Start services in detached mode
docker-compose up -d

# View logs
docker-compose logs -f

# Stop services
docker-compose down

# Remove volumes (WARNING: deletes all data)
docker-compose down -v

# Rebuild image
docker-compose build --no-cache

# Access PocketBase shell in running container
docker-compose exec app /app/pocketbase/pocketbase admin

# Check health
docker-compose ps
```

## Production Deployment

### Security Recommendations

1. **Change default credentials:**
   - Set `PB_SUPERUSER_PASSWORD` to a strong password
   - Consider using `PB_SUPERUSER_EMAIL` different from default

2. **Use environment file:**
   - Create a secure `.env.docker` file (not in git)
   - Use secrets management for sensitive data

3. **Enable HTTPS:**
   - Use a reverse proxy (nginx, Caddy, Traefik)
   - Obtain SSL certificates (Let's Encrypt)
   - Update `PUBLIC_POCKETBASE_URL` to use HTTPS

4. **Backup strategy:**
   - Mount `pocketbase_data` volume to persistent storage
   - Implement regular backup procedures

### Example with Reverse Proxy (Caddy)

For production, use a reverse proxy with HTTPS:

```yaml
# docker-compose.yml addition
services:
  caddy:
    image: caddy:alpine
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
    depends_on:
      - app
    restart: unless-stopped

volumes:
  caddy_data:
```

Example `Caddyfile`:

```
bdmendes.online {
  reverse_proxy localhost:8090
  encode gzip
  log {
    output file /var/log/caddy/access.log
  }
}
```

## Troubleshooting

### PocketBase fails to start

- Check logs: `docker-compose logs app`
- Verify ports aren't already in use
- Ensure volume permissions are correct

### Static site not loading

- Verify Astro build completed successfully
- Check that `dist/` folder exists and contains files
- Static files should be in `pb_public` directory inside the container
- View logs for build errors

### Port conflicts

- Change `APP_HOST_PORT` in `.env`
- Ensure no other services use port 8090

## Architecture

```
┌─────────────────────────────────────┐
│  Docker Container (bdmendes-app)    │
├─────────────────────────────────────┤
│                                     │
│  ┌──────────────────────────────┐  │
│  │   PocketBase (Port 8090)     │  │
│  │  - API & REST Endpoints      │  │
│  │  - Admin Dashboard /_/       │  │
│  │  - SQLite Database           │  │
│  │  - Authentication & Files    │  │
│  │  - Static Site Serving       │  │
│  │    (Astro build in pb_public)│  │
│  └──────────────────────────────┘  │
│                                     │
├─────────────────────────────────────┤
│  Persistent Volumes:                │
│  - pb_data (database)               │
│  - pb_hooks (custom hooks)          │
└─────────────────────────────────────┘
```

## Multi-Architecture Support

The Dockerfile picks the PocketBase binary from `TARGETARCH`, so it builds natively
on amd64 and arm64, and multi-platform builds work:

```bash
docker buildx build --platform linux/amd64,linux/arm64 -t your-registry/bdmendes:latest --push .
```
