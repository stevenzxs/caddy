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

test('automated release serializes whole runs without canceling publishers', () => {
  assert.match(workflowText, /^concurrency:\n  group: gateway-release\n  cancel-in-progress: false/m)
})

test('same-run retry verifies an existing release and skips rebuilding when already published', () => {
  assert.match(workflowText, /gh release view "\$TAG" --json url,tagName/)
  assert.match(workflowText, /alreadyPublished/)
  assert.match(workflowText, /steps\.allocate\.outputs\.already_published == 'true'/)
  assert.match(workflowText, /\["api", "--paginate", "--slurp", `repos\/\$\{process\.env\.GITHUB_REPOSITORY\}\/releases\?per_page=100`\]/)
  assert.match(workflowText, /if \(!Array\.isArray\(pages\) \|\| pages\.some\(page => !Array\.isArray\(page\)\)\) throw/)
  assert.match(workflowText, /TAG_COMMIT=\$\(git rev-list -n 1 "\$TAG"\)/)
  assert.doesNotMatch(workflowText, /targetCommitish/)
})

test('automated release creates GitHub release assets without external package publishing', () => {
  assert.match(workflowText, /goreleaser-action/)
  assert.match(workflowText, /gh release create/)
  assert.match(workflowText, /--snapshot/)
  assert.match(workflowText, /! -name '\*\.deb'/)
  assert.match(workflowText, /GORELEASER_VERSION: \$\{\{ steps\.allocate\.outputs\.version \}\}/)
  assert.match(workflowText, /id-token: write/)
  const releaseNotesScript = fs.readFileSync(path.join(__dirname, '..', '.github', 'scripts', 'release-notes.sh'), 'utf8')
  assert.match(releaseNotesScript, /releases\/generate-notes/)
  const goreleaserConfig = fs.readFileSync(path.join(__dirname, '..', '.goreleaser.yml'), 'utf8')
  assert.match(goreleaserConfig, /-replace=github\.com\/caddyserver\/caddy\/v2=/)
  assert.match(goreleaserConfig, /snapshot:\n  version_template: "\{\{ \.Env\.GORELEASER_VERSION \}\}"/)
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
  const skill = fs.readFileSync(path.join(__dirname, '..', 'skills', 'cloudmeet-gateway-help', 'SKILL.md'), 'utf8')
  assert.match(skill, /A bare `@cloudmeet-gateway-help` is authorization for exactly one release workflow run/)
  assert.match(skill, /status-only requests are read-only/i)
  assert.match(skill, /gateway-release\.yml/)
  assert.match(skill, /verify that the GitHub Release exists/i)
  assert.match(skill, /ask whether the user wants deployment/)
  assert.match(skill, /Never create or push release tags directly/)
  assert.match(skill, /Never deploy automatically/)
})
