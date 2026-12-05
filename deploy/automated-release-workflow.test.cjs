const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const workflowPath = path.join(__dirname, '..', '.github', 'workflows', 'gateway-release.yml')
const workflowText = fs.readFileSync(workflowPath, 'utf8')

test('automated release workflow is manually dispatchable and not tag-triggered', () => {
  assert.match(workflowText, /^  workflow_dispatch:/m)
  assert.match(workflowText, /^      commit_sha:\n        description:.*\n        required: true\n        type: string/m)
  assert.match(workflowText, /^      source_branch:\n        description:.*\n        required: false\n        default: main\n        type: string/m)
})

test('version ledger is at or beyond the existing orphaned v0.0.1 tag', () => {
  const ledger = JSON.parse(fs.readFileSync(path.join(__dirname, 'version-ledger.json'), 'utf8'))
  const versionParts = ledger.lastVersion.split('.').map(Number)
  assert.ok(versionParts[0] > 0 || versionParts[1] > 0 || versionParts[2] >= 1)
})

test('automated release serializes whole runs without canceling publishers', () => {
  assert.match(workflowText, /^concurrency:\n  group: gateway-release\n  cancel-in-progress: false/m)
})

test('release allocates from the committed ledger and preserves run allocation on retry', () => {
  assert.match(workflowText, /version-ledger\.cjs --ledger=deploy\/version-ledger\.json --run-id=.*--commit-sha=/)
  assert.match(workflowText, /git add deploy\/version-ledger\.json/)
  assert.match(workflowText, /git push origin HEAD:main/)
  assert.match(workflowText, /permissions:[\s\S]*?contents: write/)
  assert.match(workflowText, /contents: write/)
  assert.match(workflowText, /name: Validate requested source before allocation[\s\S]*?name: Allocate release version/)
  assert.equal((workflowText.match(/git merge-base --is-ancestor \"\$COMMIT_SHA\" FETCH_HEAD/g) ?? []).length, 2)
  assert.doesNotMatch(workflowText, /git merge-base --is-ancestor \"\$COMMIT_SHA\" \"origin\/\$SOURCE_BRANCH\"/)
  assert.match(workflowText, /allocation_commit_sha: \$\{\{ steps\.commit\.outputs\.allocation_commit_sha \}\}/)
  assert.match(workflowText, /name: Commit allocated version[\s\S]*?git push origin HEAD:main[\s\S]*?build:/)
  assert.doesNotMatch(workflowText, /git fetch --tags|git tag -l|git rev-parse "\$TAG"/)
})

test('automated release builds a snapshot and publishes assets to this repository without manual tag commands', () => {
  assert.match(workflowText, /goreleaser-action/)
  assert.match(workflowText, /gh release create/)
  assert.match(workflowText, /--snapshot/)
  assert.match(workflowText, /! -name '\*\.deb'/)
  assert.match(workflowText, /GORELEASER_VERSION: \$\{\{ needs\.allocate\.outputs\.version \}\}/)
  assert.match(workflowText, /TAG: v\$\{\{ needs\.allocate\.outputs\.version \}\}/)
  assert.match(workflowText, /CADDY_MODULE_VERSION: \$\{\{ steps\.source\.outputs\.caddy_module_version \}\}/)
  assert.match(workflowText, /caddy_module_version=\$CADDY_MODULE_VERSION/)
  assert.match(workflowText, /CADDY_MODULE_VERSION=\$\(awk .*github\.com\/caddyserver\/caddy\/v2/)
  assert.match(workflowText, /--target "\$COMMIT_SHA"/)
  assert.match(workflowText, /RELEASE_REPOSITORY: stevenzxs\/cloudmeet-gateway/)
  assert.match(workflowText, /gh api "repos\/\$RELEASE_REPOSITORY\/releases\/tags\/\$TAG"/)
  assert.match(workflowText, /GitHub creates the tag automatically/)
  assert.doesNotMatch(workflowText, /git tag|refs\/tags/)
  assert.match(workflowText, /id-token: write/)
  const releaseNotesScript = fs.readFileSync(path.join(__dirname, '..', '.github', 'scripts', 'release-notes.sh'), 'utf8')
  assert.match(releaseNotesScript, /releases\/generate-notes/)
  const goreleaserConfig = fs.readFileSync(path.join(__dirname, '..', '.goreleaser.yml'), 'utf8')
  assert.match(goreleaserConfig, /-replace=github\.com\/caddyserver\/caddy\/v2=/)
  assert.match(goreleaserConfig, /-require=github\.com\/caddyserver\/caddy\/v2@\{\{\.Env\.CADDY_MODULE_VERSION\}\}/)
  assert.match(goreleaserConfig, /snapshot:\n  version_template: "\{\{ \.Env\.GORELEASER_VERSION \}\}"/)
  assert.doesNotMatch(goreleaserConfig, /release:\n  github:\n    owner: caddyserver/)
  const windowsResourceHook = goreleaserConfig.split('\n').find(line => line.includes('XCADDY_SKIP_BUILD=1'))
  assert.match(windowsResourceHook, /for a in amd64 arm64/)
  assert.match(windowsResourceHook, /xcaddy build --with github\.com\/caddyserver\/caddy\/v2=\./)
  assert.doesNotMatch(windowsResourceHook, /xcaddy build \{\{\.Env\.TAG\}\}/)
  assert.doesNotMatch(workflowText, /GEMFURY_PUSH_TOKEN|CLOUDSMITH_API_KEY/)
})

test('release workflow no longer requires a signed proposal or maintainer approval', () => {
  assert.doesNotMatch(workflowText, /SIGNING_KEYS|MAINTAINER_LOGINS|REQUIRED_APPROVALS/)
})

test('legacy tag workflow is disabled to prevent duplicate publication', () => {
  const legacy = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'release.yml'), 'utf8')
  assert.match(legacy, /^on: \{\}$/m)
  assert.doesNotMatch(legacy, /^  push:\n    tags:/m)
  assert.match(legacy, /Legacy Release \(Retired\)/)
  assert.doesNotMatch(legacy, /goreleaser-action|gh release create|GEMFURY_PUSH_TOKEN|CLOUDSMITH_API_KEY/)
})

test('fork releases do not trigger upstream downstream-release dispatches', () => {
  const published = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'release_published.yml'), 'utf8')
  assert.match(published, /github\.repository == 'caddyserver\/caddy'/)
})

test('repository skill authorizes only the workflow release path and asks before deployment', () => {
  const skill = fs.readFileSync(path.join(process.env.USERPROFILE, '.config', 'opencode', 'skills', 'cloudmeet-gateway-help', 'SKILL.md'), 'utf8')
  assert.match(skill, /A bare `@cloudmeet-gateway-help` is authorization for exactly one release workflow run/)
  assert.match(skill, /status-only requests are read-only/i)
  assert.match(skill, /gateway-release\.yml/)
  assert.match(skill, /verify that the GitHub Release exists/i)
  assert.match(skill, /ask whether the user wants deployment/)
  assert.match(skill, /Never create or push release tags directly/)
  assert.match(skill, /Never deploy automatically/)
  assert.match(skill, /version ledger/i)
  assert.match(skill, /GitHub automatically creates a tag/i)
  assert.match(skill, /retrying that same GitHub run reuses the same allocated version/i)
})
