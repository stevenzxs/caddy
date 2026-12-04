# Gateway xcaddy Source Fix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Generate Windows resource files using the checked-out Caddy source and preserve the existing orphaned `v0.0.1` tag so the next version is `v0.0.2`.

**Architecture:** Keep the existing GoReleaser hook, but change the xcaddy invocation so Caddy source is resolved locally rather than fetching the Gateway release tag. Add a workflow/config regression assertion and exercise version selection against the real orphan-tag scenario.

**Tech Stack:** GoReleaser YAML, xcaddy CLI, Node.js built-in test runner, `deploy/version-ledger.cjs`.

**Spec:** `docs/superpowers/specs/2026-12-04-cloudmeet-gateway-xcaddy-source-fix-design.md`

## Global Constraints

- Preserve the existing remote `v0.0.1` tag; do not rewrite or delete it.
- Next version after `v0.0.1` must remain `v0.0.2`.
- No release dispatch, deployment, tag/Release creation, commit, or push.
- Keep Windows amd64 and arm64 resource generation and local checkout usage.

## Review Focus

- Gateway tag must not be treated as an upstream Caddy version — test the xcaddy hook has no `{{.Env.TAG}}` positional version.
- Both Windows architectures must still be processed — assert the amd64/arm64 loop remains.
- Existing orphan release tag must advance the allocation without being treated as another run's unfinished tag — test selection with `v0.0.1` and a different run ID yields `v0.0.2`.

---

### Task 1: Correct xcaddy local-source hook

**Files:**
- Modify: `.goreleaser.yml` (Windows resource preparation hook)
- Test: `deploy/automated-release-workflow.test.cjs`
- Test: `deploy/version-ledger.test.cjs`

**Interfaces:**
- Consumes: xcaddy CLI and `selectReleaseVersion({ tags, runId, commitSha })` from `deploy/version-ledger.cjs`.
- Produces: a GoReleaser hook using the local Caddy module source; no production API changes.

- [ ] **Step 1: Add failing hook regression assertion**

Add a test asserting the xcaddy hook retains `XCADDY_SKIP_BUILD=1`, iterates `amd64 arm64`, uses a local replacement for `github.com/caddyserver/caddy/v2`, and does not pass `{{.Env.TAG}}` as a positional version.

- [ ] **Step 2: Run the focused test and verify expected failure**

Run: `node --test deploy/automated-release-workflow.test.cjs`
Expected: the new hook assertion fails because the current hook passes the Gateway tag to xcaddy.

- [ ] **Step 3: Change the hook to xcaddy local source**

Consult the installed xcaddy CLI help or authoritative upstream docs to confirm local replacement syntax. Update only the xcaddy invocation in `.goreleaser.yml`; preserve architecture iteration and skip-build behavior. Do not modify the existing Go module local replacement or resource-file move.

- [ ] **Step 4: Add failed-release tag allocation regression**

Add a test using `{ name: 'v0.0.1', message: 'Release v0.0.1', commitSha: '<full sha>', published: false }` with a different run ID and assert the selector returns `{ version: '0.0.2', tag: 'v0.0.2', resumed: false }`.

- [ ] **Step 5: Run focused and full deploy tests**

Run: `node --test deploy/automated-release-workflow.test.cjs deploy/version-ledger.test.cjs`
Expected: PASS.

Run: `node --test deploy/*.test.cjs`
Expected: all tests pass.

- [ ] **Step 6: Check patch formatting and summarize without publishing**

Run: `git diff --check`
Expected: exit code 0 and no output. Confirm no release workflow was dispatched and no remote tag/Release was changed.
