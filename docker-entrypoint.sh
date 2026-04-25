#!/bin/bash
set -e

PB_PORT="${PB_PORT:-8090}"
PB_DATA_DIR="/app/pocketbase/pb_data"
INIT_MARKER="$PB_DATA_DIR/.initialized"

echo "[entrypoint] Starting PocketBase initialization..."

# Check if PocketBase is already initialized
if [ ! -f "$INIT_MARKER" ]; then
    echo "[entrypoint] First run detected - initializing PocketBase..."
    
    # Start PocketBase in background
    echo "[entrypoint] Starting PocketBase service..."
    cd /app/pocketbase
    ./pocketbase serve --http=0.0.0.0:$PB_PORT &
    PB_PID=$!
    
    # Wait for PocketBase to be ready
    echo "[entrypoint] Waiting for PocketBase to be ready..."
    for i in {1..30}; do
        if curl -f http://localhost:$PB_PORT/api/health >/dev/null 2>&1; then
            echo "[entrypoint] PocketBase is ready!"
            break
        fi
        if [ $i -eq 30 ]; then
            echo "[entrypoint] ERROR: PocketBase did not start within 30 seconds"
            kill $PB_PID 2>/dev/null || true
            exit 1
        fi
        echo "[entrypoint] Attempt $i/30 - waiting for PocketBase..."
        sleep 1
    done
    
    # Create superuser
    echo "[entrypoint] Creating superuser..."
    cd /app/pocketbase
    ./pocketbase superuser upsert \
        "${PB_SUPERUSER_EMAIL:-admin@example.com}" \
        "${PB_SUPERUSER_PASSWORD:-changeme123}" || true
    
    # Check if bootstrap should run
    if [ "${PB_SKIP_BOOTSTRAP:-false}" != "true" ]; then
        echo "[entrypoint] Running bootstrap script..."
        cd /app
        PUBLIC_POCKETBASE_URL="http://127.0.0.1:$PB_PORT" \
        timeout 60 pnpm run pb:bootstrap || echo "[entrypoint] WARNING: Bootstrap script failed or timed out"
    fi
    
    # Mark as initialized
    mkdir -p "$PB_DATA_DIR"
    touch "$INIT_MARKER"
    echo "[entrypoint] Initialization complete"
    
    # Kill background PocketBase
    echo "[entrypoint] Stopping background PocketBase process..."
    kill $PB_PID 2>/dev/null || true
    wait $PB_PID 2>/dev/null || true
else
    echo "[entrypoint] PocketBase already initialized, skipping setup..."
fi

# Start PocketBase in foreground
echo "[entrypoint] Starting PocketBase service (foreground)..."
cd /app/pocketbase
exec ./pocketbase serve --http=0.0.0.0:$PB_PORT
