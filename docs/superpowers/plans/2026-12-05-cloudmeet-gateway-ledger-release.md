# Gateway Ledger-Based Release Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Change CloudMeet Gateway releases to allocate versions from a committed ledger, build assets, and publish them to this repository with GitHub Release, without manually creating or pushing Git tags.

**Architecture:** Keep the existing single `workflow_dispatch` publisher and source SHA/branch validation. Allocate and persist one version per workflow run in `deploy/version-ledger.json`, commit that ledger update to `main`, build the explicitly selected source in GoReleaser snapshot mode, and attach the generated assets to a GitHub Release targeting that source commit. Seed the ledger at `0.0.1` to avoid reusing the existing orphaned tag, so the next release is `0.0.2`. GitHub automatically creates the release tag; no workflow step will manually create or push it.

**Tech Stack:** GitHub Actions, Node.js built-in test runner, GoReleaser, GitHub CLI (`gh`), local OpenCode skill Markdown.

**Spec:** `docs/superpowers/specs/2026-12-05-cloudmeet-gateway-ledger-release-design.md`

## Global Constraints

- Repository is `stevenzxs/cloudmeet-gateway`; only `.github/workflows/gateway-release.yml` may publish.
- Use an explicitly selected full lowercase 40-character SHA reachable from `main` or a supported numeric maintenance branch.
- Never manually create or push release tags; GitHub may automatically create a tag when the Release is created.
- Do not delete, move, or rewrite existing tags/releases.
- Do not deploy or publish to another registry as part of the release workflow.
- A same-run retry must reuse its allocated version; a failed release run must not silently allocate a new version on retry.
- Verify the Release, generated tag, target commit, and uploaded assets before reporting success.
- Do not dispatch a workflow or perform a release/deployment during implementation.

## Review Focus

- Concurrent allocations or retries must not assign duplicate/different versions — pin with ledger unit tests and retain workflow-wide non-canceling concurrency.
- A failed build after allocation must preserve a recoverable run-to-version mapping — pin with retry tests and ensure ledger is committed before build.
- A user-selected source commit must not be replaced by the ledger commit — assert workflow checks out and targets the exact selected SHA while separately committing ledger state.
- `gh release create` must publish only to this repository and include intended assets — static workflow test asserts repo context, target SHA, and asset glob.
- Existing malformed/orphaned tags must not affect allocation — allocation tests use no tag input and workflow tests reject tag enumeration/manual tag commands.

---

### Task 1: Make version ledger allocation idempotent and concurrency-safe

**Files:**
- Modify: `deploy/version-ledger.cjs`
- Modify: `deploy/version-ledger.test.cjs`
- Modify: `deploy/version-ledger.json`

**Interfaces:**
- Produces: `allocateNextVersion({ ledgerPath, runId, now }) -> Promise<{ version, ledger }>`; retains CLI flags `--ledger`, `--run-id`, and `--output` for workflow use.
- Ledger schema remains `schemaVersion: 1`, `lastVersion`, and allocation history sufficient to map each workflow run ID to its version and timestamp.

- [ ] **Step 1: Add failing tests** for first allocation from `0.0.0`, incrementing, retry of an earlier run returning its original version after a later run allocated, allocation history persistence, malformed/unsupported ledger rejection without mutation, and concurrent distinct-run allocations producing unique sequential versions.
- [ ] **Step 2: Run `node --test deploy/version-ledger.test.cjs`** and verify new behavior tests fail for the current single-allocation implementation.
- [ ] **Step 3: Implement locked ledger allocation** with per-run allocation history and stale-lock handling consistent with the API project pattern; maintain atomic temp-file rename and existing validation guarantees.
- [ ] **Step 4: Update initial ledger** to the new compatible schema state while preserving the `0.0.0` baseline.
- [ ] **Step 5: Run `node --test deploy/version-ledger.test.cjs`** and verify all tests pass.

### Task 2: Refactor workflow to allocate, build, and publish without manual tags

**Files:**
- Modify: `.github/workflows/gateway-release.yml`
- Modify: `.goreleaser.yml`
- Modify: `deploy/automated-release-workflow.test.cjs`

**Interfaces:**
- Consumes: Task 1 CLI allocation output containing the allocated version and updated ledger.
- Produces: workflow outputs for version, selected source SHA, ledger commit SHA, and Release URL.

- [ ] **Step 1: Add failing workflow assertions** that require ledger-based allocation, retry mapping, ledger commit before build, GoReleaser snapshot-only generation, `gh release create` in this repository targeting the selected source SHA, and forbid tag enumeration, manual `git tag`, tag pushes, and GoReleaser publishing directly to `caddyserver/caddy`.
- [ ] **Step 2: Run `node --test deploy/automated-release-workflow.test.cjs`** and confirm the new assertions fail against current workflow/config.
- [ ] **Step 3: Refactor allocation job** to check out `main`, call the ledger CLI with `github.run_id`, commit and push the changed ledger to `main`, and expose version plus ledger commit SHA. Keep existing concurrency protection and fail clearly if the ledger commit cannot be pushed.
- [ ] **Step 4: Keep source validation explicit** and ensure the build job checks out the requested full commit SHA, not the allocation commit; make both SHAs available for summary and release notes.
- [ ] **Step 5: Configure GoReleaser for snapshot-only asset generation** without any upstream Caddy release destination; preserve existing asset generation/signing/SBOM behavior and explicit `GORELEASER_VERSION` input.
- [ ] **Step 6: Replace tag-based publish/retry logic** with `gh release create "v${VERSION}" ... --target "$COMMIT_SHA"` in `stevenzxs/cloudmeet-gateway`; upload the intended non-deb assets (and any explicitly required deployment package), generated notes, and report generated tag, source SHA, ledger commit SHA, and URL.
- [ ] **Step 7: Add safe retry handling**: if this run's Release already exists, verify its name/tag target/asset presence against the same ledger allocation and selected source before treating it as success; otherwise fail without allocating another version.
- [ ] **Step 8: Run `node --test deploy/automated-release-workflow.test.cjs`** and verify the revised static checks pass.

### Task 3: Update release-help skill and repository workflow checks

**Files:**
- Modify: `C:\Users\ZL\.config\opencode\skills\cloudmeet-gateway-help\SKILL.md`
- Modify: `deploy/automated-release-workflow.test.cjs`

**Interfaces:**
- Consumes: final workflow behavior from Task 2.
- Produces: accurate operator guidance for ledger version allocation, one-run dispatch, GitHub's automatic tag, independent verification, and deployment handoff.

- [ ] **Step 1: Add/adjust static assertions** to require skill documentation of ledger allocation and GitHub auto-generated Release tags, and remove claims that version selection/recovery is based on existing tags.
- [ ] **Step 2: Update the skill instructions** to preserve exact SHA/branch checks, one dispatch, no duplicate reruns, failure reporting including whether ledger allocation was committed, verify release URL/tag/source/assets, and ask before any deployment.
- [ ] **Step 3: Run `node --test deploy/automated-release-workflow.test.cjs`** and confirm all workflow/skill assertions pass.

### Task 4: Full verification and change review

**Files:**
- Verify: all files above

- [ ] **Step 1: Run `node --test deploy/*.test.cjs`** and verify all tests pass.
- [ ] **Step 2: Validate workflow and GoReleaser YAML** with available repository tooling; confirm no publisher points to upstream Caddy and no manual tag commands remain in the Gateway release path.
- [ ] **Step 3: Review the complete diff** for unrelated changes, tag deletion/movement, accidental release dispatch, deployment, or leaked local skill content into the repository.
- [ ] **Step 4: Report changed files, verification evidence, the GitHub automatic-tag caveat, and that no release or deployment was run.**
