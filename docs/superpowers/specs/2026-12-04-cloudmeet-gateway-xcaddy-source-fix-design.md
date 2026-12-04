# Gateway xcaddy Source Fix Design

## Intent

Make Gateway release builds generate Windows resource files from the checked-out Caddy source instead of interpreting the Gateway release tag as an upstream Caddy module version. The failed attempt left `v0.0.1` pointing at commit `467bc47b`; keep that tag unchanged and let the next allocation advance to `v0.0.2`.

## Goals

- Remove the invalid assumption that `TAG` is a Caddy module version in the xcaddy hook.
- Preserve Windows amd64 and arm64 resource generation and the existing local-source replacement used by GoReleaser.
- Add a regression check for the hook contract and verify that the version selector advances from `v0.0.1` to `v0.0.2`.

## Non-goals and boundaries

- Do not delete, move, or rewrite the existing `v0.0.1` tag.
- Do not create another tag or GitHub Release, dispatch Actions, deploy, commit, or push.
- Do not alter release allocation or recovery policy beyond confirming its existing behavior with the orphaned tag.

## Approaches

1. **Use the checked-out Caddy source with xcaddy's local replacement option (recommended).** Keeps the current xcaddy resource-generation path while preventing an upstream fetch of the unrelated Gateway tag.
2. **Pass an explicit upstream Caddy version.** Avoids the invalid tag but duplicates version selection and can drift from the source commit being released.

The selected approach is the first: the user chose local source, with the existing `v0.0.1` retained so the next version is `v0.0.2`.

## Verification

- A regression test must fail if the xcaddy command again receives the Gateway tag as its positional Caddy version.
- The version-ledger regression test must show `v0.0.2` selected after the existing unpublished `v0.0.1` tag.
- Run the focused tests, the full deploy test suite, and `git diff --check`.

## Implementation call

Use xcaddy's `--with` local replacement for `github.com/caddyserver/caddy/v2` (or the equivalent supported local-source form confirmed against the installed xcaddy CLI documentation) while retaining `XCADDY_SKIP_BUILD=1` and both Windows architecture iterations. Do not change the user's selected version/tag policy.
