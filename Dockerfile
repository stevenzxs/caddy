# CloudMeet Gateway container image.
#
# Build stage cross-compiles the caddy binary natively on the build platform
# for each requested target platform, so multi-arch builds do not need
# emulated Go toolchains.
FROM --platform=$BUILDPLATFORM golang:1.27-trixie AS build
ARG TARGETOS
ARG TARGETARCH
# Release version stamped into the binary (caddy.CustomVersion); the build
# context excludes .git, so VCS stamping is unavailable.
ARG CADDY_VERSION=dev
ENV GOTOOLCHAIN=local \
    CGO_ENABLED=0
WORKDIR /src
COPY go.mod go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod \
    go mod download && go mod verify
COPY . .
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    GOOS=$TARGETOS GOARCH=$TARGETARCH \
    go build -buildvcs=false -trimpath \
    -ldflags "-X github.com/caddyserver/caddy/v2.CustomVersion=$CADDY_VERSION" \
    -o /out/caddy ./cmd/caddy

# Runtime stage. This layout is the CloudMeet deployment contract
# (cloudmeet-deploy config/docker-compose.yml gateway service): the Caddyfile
# is mounted at /etc/caddy/Caddyfile, /data and /config are persistent
# volumes, and ports 80/tcp, 443/tcp and 443/udp are published.
FROM debian:trixie-slim@sha256:a72b4433de1cf7d6bae0c4cee74d0547f58601a643b3375f070c51600d63b6b2
ARG SOURCE_COMMIT
LABEL org.opencontainers.image.source="https://github.com/stevenzxs/cloudmeet-gateway" \
      org.opencontainers.image.revision="${SOURCE_COMMIT}"
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && rm -rf /var/lib/apt/lists/*
COPY --from=build /out/caddy /usr/bin/caddy
RUN chmod 0755 /usr/bin/caddy && caddy list-modules
ENV XDG_CONFIG_HOME=/config XDG_DATA_HOME=/data
WORKDIR /srv
EXPOSE 80 443 443/udp
ENTRYPOINT ["/usr/bin/caddy"]
CMD ["run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
