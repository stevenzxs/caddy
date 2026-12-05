# Gateway ledger-based release design

## Intent

Change future CloudMeet Gateway releases to follow the CloudMeet API release pattern: allocate a monotonically increasing `0.0.x` version from a committed version ledger, build release assets, and publish them with `gh release create`. The workflow must not manually create or push Git tags. GitHub will still automatically create the Release's tag because GitHub Releases require one.

## Goals

- Stop version allocation from depending on, or being blocked by, manually pushed release tags such as the orphaned `v0.0.1`.
- Preserve one authorized publisher: `.github/workflows/gateway-release.yml`.
- Preserve source-branch and full-commit-SHA validation.
- Publish the built Gateway deployment assets and release notes to the `stevenzxs/cloudmeet-gateway` GitHub Release.
- Update `cloudmeet-gateway-help` so its process and claims match the new behavior, including automatic GitHub tag creation.

## Non-goals and constraints

- Do not promise a tag-free repository: GitHub creates a tag when a Release is created.
- Do not deploy, publish to another registry, or run a release as part of this change.
- Do not delete, move, or rewrite existing tags/releases. Existing tags are historical and will no longer be the version allocator's source of truth.
- Keep the explicit commit/source-branch release inputs and do not silently substitute a commit.

## Approaches considered

1. **Ledger-backed GitHub Releases (selected):** follow `cloudmeet-api`: commit an allocation to a version ledger, build the requested source, then create the versioned GitHub Release and upload deployment assets. Do not run `git tag` or `git push refs/tags`. GitHub automatically creates the release tag. This preserves the Release download page and avoids orphaned-tag allocation failures.
2. **Actions artifacts only:** entirely avoid tags by publishing only workflow artifacts. Rejected because it loses the durable GitHub Release page and its attached assets.
3. **Keep tag-based allocation and repair the orphan:** smallest short-term change, but retains the exact failure mode and does not meet the requested API-project pattern.

## Design

- Add/use `deploy/version-ledger.json` and adapt the version-ledger utility/tests to allocate the next `0.0.x` idempotently per workflow run. Serialize allocations with the existing release concurrency group. Persist the allocation before building so a failed run can be retried without consuming a different version. Seed the ledger at `0.0.1` because the existing orphaned `v0.0.1` tag must not be reused; the first ledger-managed Release will be `0.0.2`.
- Preserve source SHA/branch validation. Ensure the allocation commit and selected source are handled explicitly so the build and Release identify the intended source commit; expose both the source SHA and ledger/allocation commit in workflow outputs or release notes where appropriate.
- Remove tag enumeration and tag-recovery logic from allocation, remove the manual tag creation/push step, and do not use `git fetch --tags` as an allocation prerequisite.
- Build the existing Gateway assets with the current GoReleaser configuration in snapshot mode, then attach the intended deployment assets and generated release notes to `gh release create "v${VERSION}" ... --target "$COMMIT_SHA"` in this repository. Validate that GoReleaser's current release configuration does not publish directly to the upstream Caddy repository.
- Update run summaries and failure handoff to report whether the version allocation was committed; after success, independently verify Release name, generated tag, asset presence, and target commit before reporting success.
- Revise the local `cloudmeet-gateway-help` skill to describe ledger allocation and GitHub's automatic Release tag, and retain its one-dispatch, no-automatic-deploy, and independent-verification boundaries.

## Acceptance checks

- Tests cover first allocation, incrementing, same-run idempotent retry, persisted allocation, and concurrent/retry safety as appropriate to the chosen ledger implementation.
- Workflow does not contain a manual `git tag` or tag push and does not use tags to choose the next version.
- A workflow test/static check confirms build artifacts are attached to a release in `stevenzxs/cloudmeet-gateway`, not `caddyserver/caddy`.
- No workflow is dispatched and no release/deployment is performed while implementing this change.
