# CloudMeet Gateway Automated Release Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `@cloudmeet-gateway-help` default to an automated version allocation, build, GitHub Release publication, completion monitoring, and deployment prompt.

**Architecture:** A single manually dispatched GitHub Actions workflow owns the privileged lifecycle: serialized version allocation, validation of the exact source commit, build, automatic version tag, and GitHub Release. The skill only dispatches and monitors that workflow; it never creates tags/releases directly or deploys. Existing tag-trigger behavior must be consolidated so the generated tag cannot cause a duplicate publication path.

**Tech Stack:** GitHub Actions YAML, Node.js built-in modules and `node:test`, Go/GoReleaser, Markdown skills.

**Spec:** `docs/superpowers/specs/2026-12-04-cloudmeet-gateway-release-versioning-design.md`

## Global Constraints

- Ledger baseline is `0.0.0`; first allocation is `0.0.1`.
- Each release workflow run allocates at most one version; retries of that same run must be idempotent. Durable allocation history is the workflow-created `v0.0.x` tag sequence, not a direct CI commit to protected `main`.
- Only the designated workflow may create a version tag and GitHub Release; skill-side/direct API or shell publication is forbidden.
- Publish only GitHub Release assets; do not publish to Gemfury or Cloudsmith.
- Bare `@cloudmeet-gateway-help` is authorization for one public release run; explicit status-only requests are read-only.
- After publication, verify the Release exists before reporting success, then ask whether the user wants deployment. Never deploy automatically.
- Preserve exact commit identity from dispatch through build and release; validate full SHA reachability and reject existing version collisions.
- No release proposal, maintainer approval, or manually signed tag in the new automated path.
- Avoid new production dependencies; use least-privilege GitHub Actions permissions.

## Review Focus

- Existing `release.yml` listens to version tags; a new automated tag must not start a duplicate build/publish run. Test/audit that only one release pipeline handles generated tags.
- Concurrent dispatches could allocate duplicate versions; test serialization/concurrency behavior or prove the workflow concurrency group serializes all allocations.
- A retry after allocation must reuse the allocation and must not publish a second Release; pin with run-id idempotency and existing-tag/release collision checks.
- Invalid, untrusted, unreachable, or changed source SHAs must fail before publishing; pin with workflow validation contract tests and commit identity checks.
- Failure after tag creation but before Release creation must be recoverable without silently consuming a new version or claiming success; document and test the retry path.
- Bare invocation and status-only invocation must take distinct paths; skill contract checks must assert dispatch vs no-dispatch behavior and deployment prompt only after verified success.

---

### Task 1: Define single publication path and workflow contract tests

**Files:**
- Create: `deploy/automated-release-workflow.test.cjs`
- Modify: `.github/workflows/release.yml` or `.github/workflows/gateway-release.yml` as selected after mapping current trigger responsibilities

**Interfaces:**
- New dispatch contract: required `commit_sha` (full 40-character SHA); optional `source_branch` default `main`.
- Workflow run summary contract: numeric version, `v`-prefixed tag, full commit SHA, and GitHub Release URL.

- [ ] **Step 1: Add failing contract tests for trigger ownership and inputs**

Assert the selected workflow is manually dispatchable with the required inputs; generated tags cannot invoke a second publication job; release job has only required `contents: write`; and the flow does not include Gemfury/Cloudsmith publishing.

- [ ] **Step 2: Run focused tests and verify trigger assertions fail**

Run: `node --test deploy/automated-release-workflow.test.cjs`
Expected: FAIL against the current tag-triggered-only workflow.

- [ ] **Step 3: Consolidate to one publication path**

Keep one release workflow as the source of build/publish. Remove or narrow the old tag trigger only after moving every required verification/build/asset step into the selected dispatch path. Do not leave two workflows that both publish on the generated tag.

- [ ] **Step 4: Run focused tests**

Run: `node --test deploy/automated-release-workflow.test.cjs`
Expected: trigger/input/permission/destination contract assertions pass.

---

### Task 2: Reset ledger and guarantee serialized idempotent allocation

**Files:**
- Modify: `deploy/version-ledger.json`
- Modify: `deploy/version-ledger.cjs`
- Modify: `deploy/version-ledger.test.cjs`
- Modify: `.github/workflows/gateway-release.yml` (or selected consolidated workflow)

**Interfaces:**
- Ledger baseline becomes `lastVersion: "0.0.0"`.
- Existing allocator API remains `allocate({ ledgerPath, runId, now }): Promise<{ version, ledger }>`.
- Workflow concurrency group serializes all allocation-and-publication runs; workflow run ID is the idempotency key.

- [ ] **Step 1: Add tests for `0.0.0 → 0.0.1` and tag-sequence allocation**

Assert the baseline allocates `0.0.1`, existing `v0.0.1` allocates `0.0.2`, unrelated historical tags such as `v2.11.9` do not change this selected `0.0.x` sequence, and the workflow declares a repository-wide non-canceling concurrency group covering allocation through publication. The created tag is durable allocation state; no workflow step writes the ledger file to `main`.

- [ ] **Step 2: Run focused tests and verify new baseline assertions fail**

Run: `node --test deploy/version-ledger.test.cjs deploy/automated-release-workflow.test.cjs`
Expected: FAIL because the ledger is currently based at `2.11.9` and workflow serialization is absent.

- [ ] **Step 3: Update the initial ledger baseline and workflow concurrency**

Set `lastVersion` to `0.0.0`. Ensure concurrency does not cancel an in-progress publisher and serializes the entire release lifecycle, not only the allocation step.

- [ ] **Step 4: Run focused tests**

Run: `node --test deploy/version-ledger.test.cjs deploy/automated-release-workflow.test.cjs`
Expected: all ledger and concurrency contract tests pass.

---

### Task 3: Implement validated build, automatic tag, and GitHub Release

**Files:**
- Modify: `.github/workflows/gateway-release.yml` (or selected consolidated workflow)
- Modify: `deploy/automated-release-workflow.test.cjs`
- Inspect/modify: GoReleaser configuration and release-note scripts only as required for a workflow-dispatch source

**Interfaces:**
- Inputs: `commit_sha`, `source_branch`.
- Outputs: `version`, `tag`, `commit_sha`, `release_url` in job outputs and `$GITHUB_STEP_SUMMARY`.
- Version tag format: `vMAJOR.MINOR.PATCH`.

- [ ] **Step 1: Add failing tests for SHA, branch, collision, and destination requirements**

Require full SHA validation, reachability from the requested allowed branch, a clean collision check before allocation/publication, build from the exact SHA, automatic tag creation, GitHub Release creation, and absence of external package publishing.

- [ ] **Step 2: Run focused tests and confirm failures**

Run: `node --test deploy/automated-release-workflow.test.cjs`
Expected: FAIL until the workflow implements those contracts.

- [ ] **Step 3: Implement least-privilege automated release job**

Allocate once with `${{ github.run_id }}`, check tag/release collisions, checkout the verified SHA, run GoReleaser snapshot build/signing/asset generation with the allocated version explicitly set (do not infer version from upstream Caddy tags), create and push the tag using `GITHUB_TOKEN`, and upload generated non-package artifacts to this repository's GitHub Release. Exclude `.deb` package artifacts; do not run external registry publishers. Preserve pinned third-party action references.

- [ ] **Step 4: Define safe partial-failure recovery**

Ensure a retry of the same run reuses the version; if a tag exists for another SHA or a Release already exists, fail closed. If the same run's tag exists on the intended SHA but Release creation failed, permit idempotent completion without rebuilding from a different commit. Document that a new workflow run must not silently allocate around an orphan tag.

- [ ] **Step 5: Run focused tests and static workflow checks**

Run: `node --test deploy/automated-release-workflow.test.cjs`
Expected: all workflow contract tests pass; workflow YAML parses with an available repository/tooling parser, or parsing limitations are reported rather than silently skipped.

---

### Task 4: Update governance and repository skill

**Files:**
- Modify: `AGENTS.md` release policy section
- Modify: `skills/cloudmeet-gateway-help/SKILL.md`
- Modify: `deploy/automated-release-workflow.test.cjs` (skill contract assertions if practical)

**Interfaces:**
- Skill invokes `gateway-release.yml` once with a full commit SHA and source branch.
- Status query is read-only; successful completion requires terminal success plus a verified Release URL.

- [ ] **Step 1: Add skill contract checks**

Assert skill frontmatter triggers on bare invocation/release requests, specifies status-only read behavior, forbids direct tags/Releases and automatic deployment, and includes monitor → verify release → ask deployment sequence.

- [ ] **Step 2: Update governance to authorize workflow-only publication**

Replace the old blanket prohibition with a narrow rule allowing only the controlled Actions workflow to create the version tag/Release; prohibit direct agent-created publication and deployment.

- [ ] **Step 3: Rewrite repository skill instructions**

Bare `@cloudmeet-gateway-help` starts one release workflow using the selected commit (default `main` HEAD if user supplied none); explicit status-only requests inspect without dispatch. Monitor the exact run to completion. On success verify the GitHub Release exists and report URL/version, then ask whether to deploy. On failure report run URL and failing stage; do not claim success or dispatch a duplicate automatically.

- [ ] **Step 4: Run skill/workflow contract tests and review policy consistency**

Run: `node --test deploy/automated-release-workflow.test.cjs`; manually confirm `AGENTS.md`, workflow, and skill all describe the same privileges and lifecycle.

---

### Task 5: Update installed OpenCode skill and verify end-to-end contracts

**Files:**
- Copy: `skills/cloudmeet-gateway-help/SKILL.md` to `C:\Users\ZL\.config\opencode\skills\cloudmeet-gateway-help\SKILL.md`
- Verify: `deploy/*.test.cjs`, workflow files, repository skill, installed skill

- [ ] **Step 1: Sync installed skill from repository source**

Copy the completed repository skill to the OpenCode global skills directory and verify byte-for-byte equality. Do not modify the knowledgebase.

- [ ] **Step 2: Run all deploy tests and workflow validation**

Run: `node --test deploy/*.test.cjs`, `git diff --check`, and available YAML/workflow validation. Expected: all tests pass, no whitespace errors, and workflow validation passes.

- [ ] **Step 3: Review full diff and publication safety**

Confirm only one workflow can publish per release; no Gemfury/Cloudsmith step remains in the automatic path; secrets/permissions are least-privilege; default invocation/monitor/deploy prompt behavior matches requirements; no workflow is dispatched and no tag/Release/deployment is created during implementation.

---

### Task 6: Final independent review and delivery gate

- [ ] Review the complete diff against the approved spec, focusing on tag-trigger duplication, permission scope, commit/version identity, retries, and external publishing side effects.
- [ ] Resolve Critical/Important findings and rerun all tests.
- [ ] Report that no commit, push, workflow dispatch, tag, Release, or deployment was performed unless separately requested and authorized.
