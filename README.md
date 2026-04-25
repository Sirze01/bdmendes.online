# bdmendes.online

## Docker with Cloudflare Tunnel

Set your Cloudflare tunnel token and start the tunnel profile:

```bash
export CLOUDFLARE_TUNNEL_TOKEN="<your-token>"
docker compose --profile tunnel up --build
```

The `cloudflared` container forwards traffic to the `app` service inside the compose network.
