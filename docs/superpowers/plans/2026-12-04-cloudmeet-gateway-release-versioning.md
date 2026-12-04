# CloudMeet Gateway Release Versioning Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a tested numeric release-version ledger and policy-aware CloudMeet Gateway release skill, and make release proposals target `main`.

**Architecture:** Keep version allocation as a dependency-free Node.js utility under `deploy/`, following the App Web ledger's schema and idempotent run-ID semantics. Preserve Caddy's signed-tag and maintainer-approval release flow; only update the proposal workflow PR base and document the safe interaction in the new skill.

**Tech Stack:** Node.js built-in modules and `node:test`; GitHub Actions YAML; Markdown skill documentation.

**Spec:** `docs/superpowers/specs/2026-12-04-cloudmeet-gateway-release-versioning-design.md`

## Global Constraints

- Initial ledger `lastVersion` is `2.11.9`; next allocation is `2.11.10`.
- Allocation is idempotent by run ID and increments patch with safe integer overflow handling.
- Do not create or push tags, create GitHub Releases, dispatch workflows, or make remote changes during implementation.
- At runtime, the skill may dispatch one release-proposal workflow only for an explicit release request; status-only is read-only, and the skill stops after proposal creation.
- Preserve Caddy's signed-tag and maintainer-approval gates; do not modify GoReleaser or release verification.
- Do not add production dependencies.

## Review Focus

- Malformed versions, leading zeros, and unsafe numeric components must be rejected; pin with parser tests.
- Exhausted patch/minor/major integers must fail safely; pin with rollover/overflow tests.
- Repeated allocation for the same run ID, including after a later allocation, must not consume another version; pin with idempotency tests.
- Invalid or unsupported ledger JSON/schema must not mutate ledger bytes; pin with malformed-ledger tests.
- The proposal workflow must target `main` while retaining the manual signed-tag and approval language; pin with workflow contract tests and review the skill text.

---

### Task 1: Add tested Gateway version ledger

**Files:**
- Create: `deploy/version-ledger.cjs`
- Create: `deploy/version-ledger.json`
- Create: `deploy/version-ledger.test.cjs`

**Interfaces:**
- Produces `parseVersion(version: string): [number, number, number]`.
- Produces `nextVersion(version: string): string`.
- Produces `allocate({ ledgerPath: string, runId: string, now: string }): Promise<{ version: string, ledger: object }>`.
- CLI: `node deploy/version-ledger.cjs --ledger=PATH --run-id=ID --output=PATH`; writes result JSON to `--output` and prints JSON to stdout.

- [ ] **Step 1: Write tests for valid version parsing and increments**

Cover patch increment, patch-to-minor rollover, minor-to-major rollover, malformed versions, leading zeros, unsafe components, and exhausted safe-integer range.

- [ ] **Step 2: Run the focused tests and verify they fail**

Run: `node --test deploy/version-ledger.test.cjs`
Expected: FAIL because the ledger module does not exist yet.

- [ ] **Step 3: Implement parsing and increment helpers**

Use the reference implementation's strict `MAJOR.MINOR.PATCH` syntax and safe-integer rollover semantics.

- [ ] **Step 4: Add allocation tests**

Verify schema version `1`, initial version `2.11.9`, allocation to `2.11.10`, run metadata persistence, same-run idempotence after a later allocation, and unchanged ledger bytes for malformed/unsupported ledgers.

- [ ] **Step 5: Run focused tests and verify they fail for allocation behavior**

Run: `node --test deploy/version-ledger.test.cjs`
Expected: allocation-related tests fail until `allocate` is implemented.

- [ ] **Step 6: Implement safe, atomic, idempotent allocation and CLI**

Use a unique temporary file plus rename for ledger replacement; remove the temporary file on failure. Initialize `deploy/version-ledger.json` with `schemaVersion: 1`, `lastVersion: "2.11.9"`, and `lastAllocation: null`.

- [ ] **Step 7: Run the focused tests**

Run: `node --test deploy/version-ledger.test.cjs`
Expected: all ledger tests pass.

---

### Task 2: Retarget release proposal to main

**Files:**
- Modify: `.github/workflows/release-proposal.yml` (`pulls.create.base`)
- Create: `deploy/workflow.test.cjs`

**Interfaces:**
- Consumes: `deploy/version-ledger.cjs` contract from Task 1 is independent; no coupling required.
- Workflow continues to accept required `version` and `commit_hash` inputs and retains all existing validation and approval behavior.

- [ ] **Step 1: Add workflow contract assertions**

Assert the proposal workflow uses `base: 'main'`, retains required `workflow_dispatch` inputs `version` and `commit_hash`, and still describes the signed-tag/manual-maintainer approval gate.

- [ ] **Step 2: Run the focused workflow test and verify the base assertion fails**

Run: `node --test deploy/workflow.test.cjs`
Expected: FAIL because workflow currently targets `master`.

- [ ] **Step 3: Change only the proposal PR base to main**

Replace `base: 'master'` with `base: 'main'`; leave all tag verification, approval, and release behavior unchanged.

- [ ] **Step 4: Run workflow contract test**

Run: `node --test deploy/workflow.test.cjs`
Expected: all workflow contract assertions pass.

---

### Task 3: Add policy-aware CloudMeet Gateway help skill

**Files:**
- Create: `skills/cloudmeet-gateway-help/SKILL.md`

**Interfaces:**
- Skill ID/name: `cloudmeet-gateway-help`.
- Repository: `stevenzxs/cloudmeet-gateway`.
- Proposal workflow: `.github/workflows/release-proposal.yml` on `main`.
- Workflow inputs: `version` (`vX.Y.Z` or supported prerelease) and `commit_hash` (candidate commit SHA).

- [ ] **Step 1: Write the skill with scope, invocation behavior, and safety rules**

Document ledger allocation starting at `2.11.9`; for explicit release requests, allocate once, validate current Caddy release history and candidate commit, format numeric version as `vX.Y.Z`, verify workflow availability, and dispatch `release-proposal.yml` once with version and full commit SHA. Status-only requests are read-only. After successful proposal creation, stop for maintainers. Preserve signed tags and required maintainer approvals; prohibit direct tag push or direct Release creation. State clearly that the skill's existence alone does not authorize a release.

- [ ] **Step 2: Review the skill against `AGENTS.md`**

Confirm the skill never directs an agent to create/push a release tag or create a GitHub Release directly, and instructs maintainers to use the existing proposal/approval process.

---

### Task 4: Full verification

**Files:**
- Verify: `deploy/*.test.cjs`
- Verify: `.github/workflows/release-proposal.yml`
- Verify: `skills/cloudmeet-gateway-help/SKILL.md`

- [ ] **Step 1: Run all deploy tests**

Run: `node --test deploy/*.test.cjs`
Expected: all tests pass.

- [ ] **Step 2: Validate diff formatting and inspect scope**

Run: `git diff --check` and inspect `git diff --stat` plus the full diff.
Expected: only the designed ledger, tests, skill, and proposal-base change are present; no workflow was dispatched and no tag or Release was created.
