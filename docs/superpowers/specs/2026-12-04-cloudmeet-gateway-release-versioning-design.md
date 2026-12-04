# CloudMeet Gateway Release Versioning Design

## Intent

Add a repository-local numeric version ledger and an agent skill for CloudMeet Gateway release operations, modeled on `cloudmeet-app-web` where appropriate, while preserving Caddy's signed-tag and maintainer-approval release policy.

## Goals

- Add `deploy/version-ledger.cjs`, its JSON ledger initialized at `2.11.9`, and focused Node.js tests for parsing, incrementing, validation, and idempotent allocation.
- Add `skills/cloudmeet-gateway-help/SKILL.md` describing version allocation and the existing release proposal workflow without automatically creating tags or GitHub Releases.
- Change the release proposal workflow's PR base from the removed `master` branch to `main`.
- Add/extend tests to ensure the proposal targets `main` and the Caddy signing/approval gates remain respected.

## Non-goals / safety boundaries

- Do not alter Caddy's release verification, signatures, required maintainer approvals, GoReleaser configuration, or release assets.
- Do not create or push tags, create Releases, dispatch release proposals, or make remote changes as part of implementation.
- Do not add dependencies unless the existing repository already supplies them.

## Approaches considered

1. Copy the App Web workflow that automatically allocates, builds, and publishes a GitHub Release. Rejected: conflicts with `AGENTS.md` and Caddy's signed-tag/approval process.
2. Add only a ledger and skill, leaving the proposal workflow untouched. Rejected: proposal PR creation still targets the deleted `master` branch.
3. Add a standalone, tested ledger and a policy-aware skill, and minimally correct the proposal workflow base to `main`. Selected: supplies version allocation while preserving the existing approval and signed-tag controls.

## Design details

- Ledger schema follows the reference's schema version and allocation metadata. Initial `lastVersion` is `2.11.9`; allocation is idempotent by workflow/run ID and increments patch with safe integer overflow handling.
- Tests use Node's built-in test runner and temporary directories; no production dependency is added.
- The Gateway skill documents the repository path `stevenzxs/cloudmeet-gateway`, the `release-proposal.yml` inputs (`version`, `commit_hash`), the manual signed-tag requirement, maintainer approval gate, and prohibition on direct release/tag creation.
- On an explicit release request, the skill may dispatch `release-proposal.yml` exactly once to create a proposal PR, then stops for maintainer review. A status-only request never dispatches.
- The ledger returns numeric `X.Y.Z`; as a proposal input the skill formats it as `vX.Y.Z` and verifies the candidate commit and unused version before dispatch. The ledger does not override existing Caddy release/version history.
- Only the workflow's proposal PR base changes to `main`; no release trigger or behavior changes.

## Builder choices

- Exact script API and CLI output format, following the reference implementation unless Gateway conventions require a small adjustment.
- Skill instructions should default to inspection and proposal preparation; actual workflow dispatch requires an explicit release request and must still follow repository policy.
