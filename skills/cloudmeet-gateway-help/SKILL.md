---
name: cloudmeet-gateway-help
description: Use whenever the user asks to prepare, start, publish, or check a CloudMeet Gateway / Caddy release. A bare @cloudmeet-gateway-help starts one automated version-allocation, build, and GitHub Release workflow, monitors it to completion, verifies the Release, and asks whether to deploy. Explicit status-only requests are read-only. Never create tags/Releases directly or deploy automatically.
---

# CloudMeet Gateway Release Help

## Scope and authority

- Repository: `stevenzxs/cloudmeet-gateway`.
- Default source branch: `main`.
- The only authorized publisher is `.github/workflows/gateway-release.yml`.
- The workflow allocates the next `0.0.x` version from the existing tag sequence, builds assets, creates the tag, and publishes a GitHub Release. It does not publish to Gemfury or Cloudsmith and does not deploy.
- A bare `@cloudmeet-gateway-help` is authorization for exactly one release workflow run. Do not ask whether to begin the release; ask only whether to deploy after verifying success.

## Status-only requests

When the user explicitly asks only for status, inspect the named run or existing release without dispatching any workflow, allocating a version, or changing state. Report its state and links.

## Release workflow

1. Confirm the current repository is `stevenzxs/cloudmeet-gateway`. Resolve the selected commit: use the full SHA of `main` HEAD if none was specified; otherwise use the user's selected commit. Select `main` by default or the explicitly requested supported maintenance branch.
2. Confirm the exact full lowercase 40-character commit SHA is reachable from the selected source branch. Do not silently switch branch or commit.
3. Dispatch `.github/workflows/gateway-release.yml` exactly once with `commit_sha` and `source_branch`. Do not dispatch the retired `release.yml` workflow.
4. Identify the exact workflow run created by this dispatch and monitor that run to a terminal state. Do not dispatch a duplicate automatically if it fails.
5. On failure, report the run URL, failed stage, and whether an allocation tag may have been created. Do not claim publication success.
6. On success, independently verify that the GitHub Release exists and matches the reported version/tag and commit. Report the version, tag, commit, and Release URL.
7. After successful verification, ask whether the user wants deployment. Do not deploy unless the user explicitly requests it as a separate task.

## Hard boundaries

- Never create or push release tags directly, whether signed or unsigned.
- Never call `gh release create` or create a GitHub Release outside the designated workflow.
- Never publish to Gemfury, Cloudsmith, or another package registry as part of this skill.
- Never dispatch on status-only requests, dispatch more than once for one request, or silently alter the selected commit/version.
- Never claim success until the workflow is successful and the GitHub Release has been independently verified.
- Never deploy automatically.
