---
name: cloudmeet-gateway-help
description: Use when the user asks to prepare or start a CloudMeet Gateway / Caddy release, allocate a Gateway release version, create a Caddy release proposal, or check an existing Gateway release/proposal. Explicit release requests may dispatch the approved release-proposal workflow once; status-only requests are read-only. Never create or push release tags or GitHub Releases directly.
---

# CloudMeet Gateway Release Help

## Scope and repository policy

- Repository: `stevenzxs/cloudmeet-gateway` (local directory: `cloudmeet-gateway`).
- Default branch and release proposal base: `main`.
- Version ledger: `deploy/version-ledger.json`; allocator: `deploy/version-ledger.cjs`.
- Proposal workflow: `.github/workflows/release-proposal.yml`; required inputs are `version` and `commit_hash`.
- Caddy release policy in `AGENTS.md` is authoritative: releases require an approved proposal and a maintainer-created signed tag. The tag push triggers the existing release workflow, which rechecks approvals before building/publishing.

This skill does not authorize a release merely by being installed or invoked. An explicit user request to release authorizes creating a release proposal only; it does not authorize tag creation or direct Release creation.

## Status-only requests

For requests limited to checking status:

1. Inspect the named existing workflow run, proposal PR, or release without dispatching any workflow.
2. Report its current state and links. Do not allocate a version or create a proposal.

## Explicit release requests

For an explicit request to prepare/start a release:

1. Confirm the local repository is `stevenzxs/cloudmeet-gateway`, the selected candidate commit is on the intended release line, and the proposal workflow is active. Do not assume `main` is the right source commit if the user names a maintenance branch.
2. Inspect published releases, existing tags, and open release proposals to establish the next valid Caddy version. The ledger is an allocation record, not authority over Caddy's release history. Stop and report any conflict; do not silently reuse a published, tagged, or proposed version.
3. Allocate exactly once with a stable run identifier using:

   ```powershell
   node deploy/version-ledger.cjs --ledger=deploy/version-ledger.json --run-id=<stable-run-id> --output=<temp-result-path>
   ```

   The ledger starts at numeric `2.11.9`; the next numeric allocation is `2.11.10`. A retry must reuse the same run ID so it returns the same allocation. Never allocate repeatedly to hunt for a suitable version.
4. Format a stable numeric allocation `X.Y.Z` as workflow input `vX.Y.Z`. For a prerelease or maintenance release, use the exact user-approved Caddy semver instead; do not invent prerelease identifiers. Confirm the chosen version is valid, not already tagged/published/proposed, and consistent with release history. If the ledger allocation conflicts with that history, stop rather than modifying ledger history or dispatching.
5. Resolve the selected candidate to a full commit SHA and verify it exists locally and is the intended release target.
6. Dispatch exactly once with GitHub Actions MCP, using the verified repository and `main` ref unless a supported, explicitly selected maintenance ref is required:

   ```js
   await tools["github-actions"].trigger_workflow({
     owner: "stevenzxs",
     repo: "cloudmeet-gateway",
     workflow_id: "release-proposal.yml",
     ref: "main",
     inputs: { version: "vX.Y.Z", commit_hash: "<full-commit-sha>" }
   })
   ```

7. Identify and monitor the exact workflow run. Report whether it created the release proposal PR and provide its URL. If it fails after allocation, report that the version may have been consumed and do not dispatch a second run with a new run ID.
8. Stop after proposal creation. Maintainers must review and provide the configured approvals. A maintainer manually creates and pushes the signed tag; the existing workflow verifies it and performs publication. Do not do either of those actions yourself.

## Hard safety boundaries

- Never create or push a release tag, signed or otherwise.
- Never call `gh release create`, create a GitHub Release directly, or bypass the release proposal workflow.
- Never treat a successful proposal dispatch as a published release.
- Never dispatch on a status-only request, duplicate a dispatch, or silently change the target commit/version.
- Never bypass maintainer approvals or alter the Caddy release verification workflow.
