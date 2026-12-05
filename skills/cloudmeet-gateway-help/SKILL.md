---
name: cloudmeet-gateway-help
description: Use whenever the user asks to prepare, start, publish, or check a CloudMeet Gateway / Caddy release. A bare @cloudmeet-gateway-help starts one automated version-allocation, build, GHCR image, and GitHub Release workflow, monitors it to completion, verifies the Release and image, and asks whether to deploy. Explicit status-only requests are read-only. Never create tags/Releases/images directly or deploy automatically.
---

# CloudMeet Gateway Release Help

## Scope and authority

- Repository: `stevenzxs/cloudmeet-gateway`.
- Default source branch: `main`.
- The only authorized publisher is `.github/workflows/gateway-release.yml`.
- The workflow allocates the next `0.0.x` version from `deploy/version-ledger.json`, builds assets, and publishes a GitHub Release in this repository. It does not manually create or push Git tags; GitHub automatically creates a tag for the Release. It does not publish to Gemfury or Cloudsmith and does not deploy.
- The same workflow also builds and pushes the multi-platform (`linux/amd64`, `linux/arm64`) container image `ghcr.io/stevenzxs/cloudmeet-gateway`, tagged with the allocated version (`X.Y.Z` and `vX.Y.Z`). The Release notes and workflow summary record the immutable image digest (`ghcr.io/stevenzxs/cloudmeet-gateway@sha256:...`) that deployments pin via `IMAGE_GATEWAY`.
- A bare `@cloudmeet-gateway-help` is authorization for exactly one release workflow run. Do not ask whether to begin the release; ask only whether to deploy after verifying success.

## Status-only requests

When the user explicitly asks only for status, inspect the named run, existing release, or published image without dispatching any workflow, allocating a version, or changing state. Report its state and links.

## Release workflow

1. Confirm the current repository is `stevenzxs/cloudmeet-gateway`. Resolve the selected commit: use the full SHA of `main` HEAD if none was specified; otherwise use the user's selected commit. Select `main` by default or the explicitly requested supported maintenance branch.
2. Confirm the exact full lowercase 40-character commit SHA is reachable from the selected source branch. Do not silently switch branch or commit.
3. Dispatch `.github/workflows/gateway-release.yml` exactly once with `commit_sha` and `source_branch`. Do not dispatch the retired `release.yml` workflow. The workflow allocates and commits a version-ledger entry before building; on a failed run, retrying that same GitHub run reuses the same allocated version.
4. Identify the exact workflow run created by this dispatch and monitor that run to a terminal state. Do not dispatch a duplicate automatically if it fails.
5. On failure, report the run URL, failed stage, whether the version allocation was committed to the ledger, whether the GHCR image may have been pushed, and whether a GitHub Release may have been created. Do not claim publication success.
6. On success, independently verify that the GitHub Release exists, matches the reported version/tag and selected source commit, and includes release assets. Verify the container image tags and record the immutable digest from the release notes or workflow summary. Report the version, GitHub-generated tag, source commit, ledger commit, Release URL, image tags, and immutable digest.
7. After successful verification, ask whether the user wants deployment. Do not deploy unless the user explicitly requests it as a separate task.

## Hard boundaries

- Never create or push release tags directly, whether signed or unsigned.
- Do not use existing Git tags as the source of truth for version allocation; the committed version ledger is authoritative.
- Never call `gh release create` or create a GitHub Release outside the designated workflow.
- Never build-and-push or retag `ghcr.io/stevenzxs/cloudmeet-gateway` images outside the designated workflow.
- Never publish to Gemfury, Cloudsmith, or another package registry as part of this skill.
- Never dispatch on status-only requests, dispatch more than once for one request, or silently alter the selected commit/version.
- Never claim success until the workflow is successful and the GitHub Release has been independently verified.
- Be explicit that GitHub automatically creates a tag for a Release; "no manual tag push" does not mean "no tag exists".
- Never deploy automatically.
