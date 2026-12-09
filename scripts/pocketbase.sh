#!/usr/bin/env bash
set -euo pipefail

PB_VERSION="${PB_VERSION:-0.37.1}"
PB_DIR="${PB_DIR:-.pocketbase}"
PB_DATA_DIR="${PB_DATA_DIR:-$PB_DIR/pb_data}"
PB_HOOKS_DIR="${PB_HOOKS_DIR:-$PB_DIR/pb_hooks}"
# Migrations are source code: they live in the repo and ship with the image.
PB_MIGRATIONS_DIR="${PB_MIGRATIONS_DIR:-pb_migrations}"
PB_BIN="$PB_DIR/pocketbase"
PB_PORT="${PB_PORT:-8090}"

mkdir -p "$PB_DIR" "$PB_DATA_DIR" "$PB_HOOKS_DIR"

os="$(uname -s | tr '[:upper:]' '[:lower:]')"
arch="$(uname -m)"

case "$arch" in
  x86_64|amd64) arch="amd64" ;;
  aarch64|arm64) arch="arm64" ;;
  *)
    echo "Unsupported architecture: $arch"
    exit 1
    ;;
esac

case "$os" in
  linux) os="linux" ;;
  darwin) os="darwin" ;;
  *)
    echo "Unsupported operating system: $os"
    exit 1
    ;;
esac

zip_name="pocketbase_${PB_VERSION}_${os}_${arch}.zip"

command="${1:-start}"

download_with_version() {
  local version="$1"
  local zip_name="pocketbase_${version}_${os}_${arch}.zip"
  local url="https://github.com/pocketbase/pocketbase/releases/download/v${version}/${zip_name}"
  local tmp_zip="$PB_DIR/$zip_name"

  if curl -fsSL "$url" -o "$tmp_zip"; then
    unzip -o "$tmp_zip" -d "$PB_DIR" >/dev/null
    rm -f "$tmp_zip"
    chmod +x "$PB_BIN"
    echo "$version"
    return 0
  fi

  rm -f "$tmp_zip"
  return 1
}

ensure_binary() {
  if [[ -x "$PB_BIN" ]]; then
    return 0
  fi

  echo "Downloading PocketBase (${os}/${arch})..."

  declare -a candidates=()
  candidates+=("$PB_VERSION")

  local installed_version=""
  for version in "${candidates[@]}"; do
    [[ -z "$version" ]] && continue
    [[ "$installed_version" == "$version" ]] && continue
    echo "Trying PocketBase v${version}"
    if installed_version="$(download_with_version "$version")"; then
      echo "PocketBase v${installed_version} installed at $PB_BIN"
      return 0
    fi
  done

  echo "Failed to download PocketBase binary for ${os}/${arch}."
  echo "Set PB_VERSION to a valid release and retry, e.g.: PB_VERSION=0.31.0 pnpm run pb:download"
  exit 1
}

case "$command" in
  download)
    ensure_binary
    ;;
  start)
    ensure_binary
    echo "Starting PocketBase on http://127.0.0.1:${PB_PORT}"
    exec "$PB_BIN" serve --http="127.0.0.1:${PB_PORT}" --dir="$PB_DATA_DIR" --hooksDir="$PB_HOOKS_DIR" --migrationsDir="$PB_MIGRATIONS_DIR"
    ;;
  reset)
    echo "Resetting local PocketBase data at $PB_DATA_DIR"
    rm -rf "$PB_DATA_DIR"
    mkdir -p "$PB_DATA_DIR"
    ;;
  superuser)
    ensure_binary
    exec "$PB_BIN" superuser upsert
    ;;
  *)
    echo "Unknown command: $command"
    echo "Usage: bash scripts/pocketbase.sh [download|start|reset|superuser]"
    exit 1
    ;;
esac
