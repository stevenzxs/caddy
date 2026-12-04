# CloudMeet Gateway Release Versioning Design

## Intent

Replace the manual Gateway release proposal/tag path with a controlled automatic GitHub Release workflow. OpenCode should allocate an incrementing version, build the selected commit, publish a GitHub Release, monitor completion, and then prompt the user about deployment.

## Goals

- Reset the local ledger baseline to `0.0.0`; the first new allocation is `0.0.1`.
- Add a single controlled workflow that serializes allocations, validates the source commit, builds, creates the `vX.Y.Z` tag internally, and publishes only GitHub Release assets. The `v0.0.x` tag sequence is the durable allocation record; CI must not commit directly to protected `main` just to mutate a ledger file.
- Keep GoReleaser artifact generation; do not publish to Gemfury or Cloudsmith in this automated release path.
- Update repository release governance and the skill so explicit release requests and bare `@cloudmeet-gateway-help` invocation start one release; explicit status checks remain read-only.
- Monitor the exact workflow run and verify Release existence before reporting success and prompting whether to deploy. Deployment itself remains a separate, explicit action.
- Add tests for allocation serialization/idempotency, workflow inputs/permissions/gates, release-only destination, and status-vs-release skill behavior.

## Non-goals / safety boundaries

- Only the approved GitHub Actions release workflow may create the version tag and GitHub Release; no direct release API or shell tag push from the skill.
- No maintainer-signed tag or proposal approval is required for this new workflow; workflow permissions must be least-privilege and only cover required tag/Release creation.
- Publish only GitHub Release assets; do not publish Gemfury/Cloudsmith packages.
- Do not deploy to a server automatically; after confirmed publication, ask whether the user wants deployment.
- Never dispatch on explicit status-only queries. Bare skill invocation is authorization for one public release run, as approved by the user.
- Do not add dependencies unless the existing repository already supplies them.

## Approaches considered

1. Keep manual proposal approval and maintainer signed tags. Rejected: conflicts with the user-approved automatic release requirement.
2. Upload Actions artifacts without GitHub Release. Rejected: user selected GitHub Releases.
3. Add one serial, manually dispatched GitHub Actions workflow that owns allocation, build, automatic tag and GitHub Release, while the skill only dispatches/monitors it. Selected: centralizes privileged operations in CI, prevents local workflow races, and preserves a clear user-visible completion gate.

## Design details

- The ledger baseline is `0.0.0`. Under a concurrency group, the workflow allocates the next numeric `v0.0.x` after the highest existing `v0.0.x` tag; if none exists it allocates `v0.0.1`. The generated tag is the durable allocation record and same-run retries must be idempotent.
- The workflow validates that the requested commit is a full SHA reachable from the selected allowed branch and refuses an existing tag/release collision.
- The workflow builds from that exact commit/version using GoReleaser snapshot mode with the allocated version supplied explicitly (avoids inferring a version from upstream Caddy tags), creates the version tag with its `GITHUB_TOKEN`, and creates a non-draft GitHub Release with generated assets and notes. It does not invoke Gemfury/Cloudsmith publishing steps; package-manager `.deb` files are not uploaded.
- The skill dispatches `gateway-release.yml` at most once per user request, identifies the exact run, monitors it to a terminal state, then verifies the release URL exists before claiming success.
- Bare `@cloudmeet-gateway-help` starts a release. Explicit status-only requests only inspect existing runs/releases. After success, the skill asks whether to deploy; it never deploys without a separate user confirmation.
- Update `AGENTS.md` release rules to authorize only this workflow for automated tag/Release creation and prohibit direct/manual skill-side publication.
- Update both repository skill and `C:\Users\ZL\.config\opencode\skills\cloudmeet-gateway-help\SKILL.md` so runtime behavior matches the shipped workflow.

## Builder choices

- Workflow name: `.github/workflows/gateway-release.yml`; `workflow_dispatch` accepts required `commit_sha` and optional `source_branch` defaulting to `main`.
- Workflow output summary exposes numeric version, tag, commit SHA, and Release URL; run URL is obtained from the Actions API.
- Workflow's `contents: write` and `id-token: write` permissions are scoped to the release job only (the latter supports Cosign keyless signing). Build steps use pinned actions consistent with repository policy. CI never writes `main` to persist an allocation.
- Existing `release.yml` tag-triggered publishing behavior must be reviewed for duplicate execution; workflow architecture must ensure one build/publish path per generated tag, not two competing pipelines.
