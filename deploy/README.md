# CloudMeet Gateway deployment materials

This directory holds the release version ledger (`version-ledger.json`,
`version-ledger.cjs`) and the workflow contract tests for
`.github/workflows/gateway-release.yml`.

## Container image

Each `gateway-release.yml` run publishes a multi-platform
(`linux/amd64`, `linux/arm64`) image built from the released commit:

- Registry: `ghcr.io/stevenzxs/cloudmeet-gateway`
- Tags: the allocated version, e.g. `0.0.8` and `v0.0.8`
- Immutable digest: recorded in the GitHub Release notes and the workflow
  summary as `ghcr.io/stevenzxs/cloudmeet-gateway@sha256:...`

Deployments must pin the immutable digest, never a floating tag. The CloudMeet
deployment repository consumes it through the `IMAGE_GATEWAY` variable, e.g.
`IMAGE_GATEWAY=ghcr.io/stevenzxs/cloudmeet-gateway@sha256:...`.

## Compose contract

The image layout matches the `gateway` service in the CloudMeet deployment
compose file:

| Contract item | Value |
|---|---|
| Binary | `/usr/bin/caddy` (entrypoint) |
| Default command | `run --config /etc/caddy/Caddyfile --adapter caddyfile` |
| Caddyfile mount | `./config/Caddyfile:/etc/caddy/Caddyfile:ro` |
| Persistent volumes | `/data` (`caddy-data`), `/config` (`caddy-config`) |
| Ports | `80:80/tcp`, `443:443/tcp`, `443:443/udp` |
| Environment | `PUBLIC_URL` consumed by the mounted Caddyfile; `XDG_CONFIG_HOME=/config`, `XDG_DATA_HOME=/data` baked in |

## Local build and smoke test

```sh
# Build for the local platform
docker build --build-arg CADDY_VERSION=dev -t cloudmeet-gateway:local .

# Or reproduce the release build for both platforms (no push)
docker buildx build --platform linux/amd64,linux/arm64 \
  --build-arg CADDY_VERSION=dev --build-arg SOURCE_COMMIT="$(git rev-parse HEAD)" \
  -t cloudmeet-gateway:local .

# Smoke test with a local Caddyfile
docker run --rm -p 8080:80 \
  -v "$PWD/Caddyfile:/etc/caddy/Caddyfile:ro" \
  cloudmeet-gateway:local
```

Only `.github/workflows/gateway-release.yml` may publish
`ghcr.io/stevenzxs/cloudmeet-gateway`; local builds are for development and
must not be pushed or deployed.
