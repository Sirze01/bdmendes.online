# Kubernetes

Helm chart: `deploy/helm/bdmendes-online`. It runs one PocketBase pod
(`Recreate` strategy: SQLite must never have two writers) with a single PVC that
holds `pb_data` and `pb_hooks`. Migrations, including the first-run setup, ship in
the image.

The Ingress (enabled by default) uses Traefik's `tunnel` entrypoint
(`traefik.ingress.kubernetes.io/router.entrypoints: tunnel`) for host
`bdmendes.online`. For LAN/VPN access the Service can also be a `LoadBalancer`.

## 1. Build and push the image

The cluster needs to pull the image from a registry. `NAME` is baked in at build
time. Leave `PUBLIC_POCKETBASE_URL` unset so the frontend uses the page's origin.

```bash
docker buildx build --platform linux/amd64,linux/arm64 \
  --build-arg NAME="Bruno" \
  -t ghcr.io/<you>/bdmendes-online:1 --push .
```

For a private registry, add an `imagePullSecret` and list it in `imagePullSecrets`.

Single-node k3s without a registry: import the image directly and set
`image.repository: bdmendes-online`, `image.pullPolicy: Never`:

```bash
docker build --build-arg NAME="Bruno" -t bdmendes-online:1 .
docker save bdmendes-online:1 | ssh <node> sudo k3s ctr images import -
```

## 2. Secrets

```bash
kubectl create namespace bdmendes
# App env (OAuth/SMTP secrets, superuser). Only used on a first start with an
# empty volume; restored data keeps its own settings.
kubectl -n bdmendes create secret generic bdmendes-env \
  --from-literal=PB_SUPERUSER_EMAIL=... --from-literal=PB_SUPERUSER_PASSWORD=...
```

Don't use `--from-env-file` with the old `.env` directly. kubectl keeps quotes
literally, and the old `PB_APP_URL` points at `127.0.0.1`.

## 3. Install

`my-values.yaml`:

```yaml
image:
  repository: ghcr.io/<you>/bdmendes-online
  tag: "1"
secret:
  existingSecret: bdmendes-env
persistence:
  storageClass: ""   # your cluster's default, or e.g. longhorn / local-path
  size: 2Gi
# Optional: direct LAN/VPN access at http://<ip>:8090
service:
  type: LoadBalancer
  annotations:
    metallb.io/loadBalancerIPs: 192.168.1.241   # MetalLB; omit for ServiceLB
```

```bash
helm upgrade --install bdmendes-online deploy/helm/bdmendes-online \
  -n bdmendes -f my-values.yaml
```

The LoadBalancer address is plain HTTP. Use it for admin access on the LAN;
GitHub login won't work there, since a GitHub OAuth app allows only one callback
URL (`https://bdmendes.online/api/oauth2-redirect`).

## 4. Restore the old data

Install with `--set replicas=0` so the app never starts on an empty volume (it
would seed example data). Then restore and start it:

```bash
SCALE_UP=0 deploy/k8s-restore.sh backup-bdonline/volumes bdmendes-online bdmendes
helm upgrade bdmendes-online deploy/helm/bdmendes-online -n bdmendes \
  -f my-values.yaml --set replicas=1
```

Without `SCALE_UP=0` the script scales the app to 1 itself; still set
`replicas: 1` in your values so the next `helm upgrade` doesn't stop it.

The script scales the app to 0, mounts the PVC in a busybox pod, copies the three
folders in with `kubectl cp`, and scales the app back up.

## Backups

The PVC is kept on `helm uninstall` (`persistence.keep: true`). For a consistent
copy, scale to 0 and copy the PVC out, or use `pocketbase`'s built-in backups
(admin UI → Settings → Backups, can upload to S3).
