# bdmendes.online

Astro static site served by PocketBase (API, admin UI at `/_/`, SQLite data) in a
single container. See [DOCKER_DEPLOYMENT.md](DOCKER_DEPLOYMENT.md) for details and
[deploy/README.md](deploy/README.md) for Kubernetes.

## Moving a docker compose deployment to a new host

A backup is the old host's `.env` plus the three volume folders
(`<project>_pocketbase_{data,hooks,migrations}/_data`, from `/var/lib/docker/volumes`).
`metadata.db` in that folder is Docker's own bookkeeping and is not needed.

1. Clone the repo on the new host and copy the backup next to it.
2. `cp backup-bdonline/.env .env`, then edit it:
   - delete `PUBLIC_POCKETBASE_URL` (or leave it empty): it is baked into the
     frontend at build time, and an empty value makes the browser call the same
     origin that served the page;
   - see `.env.example.docker` for the other options.
3. Restore the volumes (builds the image if needed):
   ```bash
   scripts/restore-compose-volumes.sh backup-bdonline/volumes
   ```
4. Start: `docker compose up -d --build`.

Things that live in the database, not in `.env` (first-run setup only runs on an
empty database): superuser accounts, the Application URL,
SMTP and OAuth provider settings. Change them in the admin UI at `/_/`. If the
domain changes, also update the OAuth redirect URL
(`https://<domain>/api/oauth2-redirect`) at GitHub/Discord.

The backup's `pocketbase_migrations` folder is not needed: migrations ship with
the image (see "Schema changes" below).

To make a new backup, stop the app first (`docker compose stop app`) so the
SQLite files are consistent, then copy the volume folders.

## Schema changes

Migrations are source code in `pb_migrations/` and ship inside the image.
`pb_migrations/1700000000_bootstrap.js` is the first-run setup (superuser, app
settings, collections, seeded schedule); it skips itself on a database that already
has the app's collections.

1. Run PocketBase locally (`pnpm pb:start`) and change collections in the admin UI.
   PocketBase writes a migration file for each change into `pb_migrations/`.
2. Commit the files, build and deploy the image. Each migration runs once on startup.

Production runs with `--automigrate=false`: don't change collections, fields or
rules there, or the repo and production drift apart. Records, users and settings
can be edited in production as usual.

## Upgrading production from `c6a45c1` (routines rework)

Written for whoever runs the update from the infrastructure repo. "Live" is the
Helm release `bdmendes-online` in namespace `bdmendes` (one pod, `Recreate`
strategy, image imported into k3s with `pullPolicy: Never`, currently tag `3`).
Its data dates from `c6a45c1` (the old docker compose deployment, restored onto the
PVC with `deploy/k8s-restore.sh`). The image tag `3` is a build with the Helm chart
and `1700000000_bootstrap.js`; both cases upgrade the same way.

### What changes

- **Frontend.** New tracker: routines can span several days and seasons, with
  minute precision. Clicking an activity or event opens a details modal (photo,
  notes, time) with previous/next navigation; the photo can be enlarged there.
  The home page card keeps its previous size.
- **Database migration `pb_migrations/1796800000_routines_multi_day.js`.** It runs
  once, automatically, when the new pod starts:
  - `tracker_activities`: `season`, `dayOfWeek`, `startHour`, `endHour` become
    `seasons` (multi-select), `days` (multi-select `sun`…`sat`), `startMinute`,
    `endMinute` (minutes since 00:00, end ≤ 1440).
  - Rows that differ only by season/weekday are merged into one record. Uploaded
    photos are compared by content, so rows only merge when their photos are the
    same image. Merged-away rows are **deleted, with their files**.
  - `tracker_events`: new `allDay` boolean.
  - Logs `[routines] merged <N> activity rows into <M> routines`.
- **The new frontend needs the new schema, and the old frontend breaks on it.**
  Image and migration go together; there is no mixed state.
- **No new environment variables, secrets or Helm chart changes.** Coming straight
  from a `c6a45c1` compose deployment instead: `docker-entrypoint.sh` and
  `scripts/pb-bootstrap.mjs` are gone (the image runs `pocketbase serve` directly),
  the `pocketbase_migrations` volume is no longer used, and
  `1700000000_bootstrap.js` skips itself on the existing data.

Tested on a copy of the Dec 8 backup with the live site's routines and photos
loaded into it: 192 rows became 68 routines covering the same 192 weekday/season
slots, and all 69 photos (68 routines + 1 event) load.

### Steps

1. **Freeze edits.** Don't edit routines or events in the admin UI from the backup
   until the upgrade is verified.
2. **Back up the PVC.** The migration deletes records and files. Scale to 0 so
   SQLite is consistent, copy the volume out, then scale back up:
   The folder layout below is what `deploy/k8s-restore.sh` reads for a rollback.
   ```bash
   B=backup-$(date +%Y%m%d)/volumes
   mkdir -p $B/app_pocketbase_data $B/app_pocketbase_hooks
   kubectl -n bdmendes scale deploy/bdmendes-online --replicas=0
   kubectl -n bdmendes wait --for=delete pod -l app.kubernetes.io/name=bdmendes-online --timeout=120s
   kubectl -n bdmendes run pvc-backup --image=busybox:1.37 --restart=Never \
     --overrides='{"spec":{"containers":[{"name":"b","image":"busybox:1.37","command":["sleep","3600"],"volumeMounts":[{"name":"d","mountPath":"/data"}]}],"volumes":[{"name":"d","persistentVolumeClaim":{"claimName":"bdmendes-online-data"}}]}}'
   kubectl -n bdmendes wait --for=condition=Ready pod/pvc-backup --timeout=180s
   kubectl -n bdmendes cp pvc-backup:/data/pb_data  $B/app_pocketbase_data/_data
   kubectl -n bdmendes cp pvc-backup:/data/pb_hooks $B/app_pocketbase_hooks/_data
   kubectl -n bdmendes delete pod pvc-backup
   ls -la $B/app_pocketbase_data/_data   # data.db, auxiliary.db, storage/
   ```
   Keep it scaled to 0 and go on to step 3; step 4 starts the new version.
3. **Build the image from this commit**, with a new tag. Don't pass
   `PUBLIC_POCKETBASE_URL`: it is baked into the frontend and must stay empty, so
   the page calls the origin that served it. A value from an old `.env` (e.g.
   `https://bdmendes.online`) makes local test builds talk to production.
   ```bash
   docker build --build-arg NAME="Bruno" -t bdmendes-online:4 .
   docker save bdmendes-online:4 | ssh <node> sudo k3s ctr images import -
   ```
4. **Deploy:**
   ```bash
   helm upgrade bdmendes-online <path-to-chart> -n bdmendes \
     -f <values> --set image.tag=4 --set replicas=1
   ```
   The app was scaled to 0 in step 2, so the migration never runs next to the old
   version (`Recreate` guarantees the same on later upgrades).
5. **Verify:**
   ```bash
   kubectl -n bdmendes logs deploy/bdmendes-online | grep -E 'routines|bootstrap'
   # expect: [routines] merged 192 activity rows into 68 routines
   #   (other numbers if routines were edited after Dec 9)
   curl -s 'https://bdmendes.online/api/collections/tracker_activities/records?perPage=1&sort=%2BstartMinute' \
     | head -c 300   # 200 with "days", "seasons", "startMinute", not an error
   ```
   Open https://bdmendes.online: "What is he doing right now?" shows a routine with
   its photo; clicking a timeline item opens the details modal and Previous/Next
   move between items.

### Rollback

The old image does not understand the new schema. Roll back by restoring the PVC
backup from step 2 **and** going back to the old tag:
```bash
SCALE_UP=0 deploy/k8s-restore.sh <backup>/volumes bdmendes-online bdmendes
helm upgrade bdmendes-online <path-to-chart> -n bdmendes -f <values> \
  --set image.tag=3 --set replicas=1
```
`k8s-restore.sh` expects the backup laid out as `<backup>/volumes/*_pocketbase_data/_data`
and `*_pocketbase_hooks/_data`. The migration's `down` step (`pocketbase migrate down 1`)
re-expands routines into one row per season and weekday, but the re-created rows have
no uploaded photos, so prefer the backup.
