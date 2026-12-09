#!/usr/bin/env bash
# Copy a docker-volume backup into the chart's PVC.
#
# Usage: deploy/k8s-restore.sh <backup>/volumes [release] [namespace]
#   release defaults to "bdmendes-online", namespace to the current one.
#   SCALE_UP=0 leaves the app stopped afterwards.
#
# Scales the app to 0, mounts the PVC in a temporary busybox pod, copies
# pb_data and pb_hooks in, then scales the app back to 1. Migrations ship in the
# image; the backup's pb_migrations folder is not needed.
set -euo pipefail

SRC="${1:?usage: $0 <backup>/volumes [release] [namespace]}"
RELEASE="${2:-bdmendes-online}"
NS_ARGS=(); [ -n "${3:-}" ] && NS_ARGS=(-n "$3")
k() { kubectl "${NS_ARGS[@]}" "$@"; }

case "$RELEASE" in *bdmendes-online*) NAME="$RELEASE" ;; *) NAME="$RELEASE-bdmendes-online" ;; esac
CLAIM="${CLAIM:-$NAME-data}"
POD="$NAME-restore"

find_dir() {
  local d; d=$(find "$SRC" -maxdepth 2 -type d -path "*_$1/_data" | head -n1)
  [ -n "$d" ] || { echo "missing *_$1/_data under $SRC" >&2; exit 1; }
  echo "$d"
}
DATA=$(find_dir pocketbase_data)
HOOKS=$(find_dir pocketbase_hooks)

k get pvc "$CLAIM" >/dev/null
echo "Scaling deployment/$NAME to 0..."
k scale deployment "$NAME" --replicas=0
k wait --for=delete pod -l "app.kubernetes.io/instance=$RELEASE,app.kubernetes.io/name=bdmendes-online" --timeout=120s 2>/dev/null || true

cleanup() { k delete pod "$POD" --ignore-not-found --wait=false >/dev/null; }
trap cleanup EXIT

k apply -f - <<YAML
apiVersion: v1
kind: Pod
metadata:
  name: $POD
spec:
  restartPolicy: Never
  containers:
    - name: restore
      image: busybox:1.37
      command: ["sleep", "3600"]
      volumeMounts:
        - { name: data, mountPath: /data }
  volumes:
    - name: data
      persistentVolumeClaim: { claimName: $CLAIM }
YAML
k wait --for=condition=Ready "pod/$POD" --timeout=180s

k exec "$POD" -- sh -c 'rm -rf /data/pb_data /data/pb_hooks'
k cp "$DATA" "$POD:/data/pb_data"
k cp "$HOOKS" "$POD:/data/pb_hooks"
k exec "$POD" -- sh -c 'mkdir -p /data/pb_hooks && ls -la /data/pb_data'

cleanup; trap - EXIT
k wait --for=delete "pod/$POD" --timeout=120s || true
if [ "${SCALE_UP:-1}" = "1" ]; then
  echo "Scaling deployment/$NAME back to 1..."
  k scale deployment "$NAME" --replicas=1
  k rollout status deployment "$NAME"
else
  echo "Left deployment/$NAME at 0 replicas (SCALE_UP=0)."
fi
