const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const workflowPath = path.join(__dirname, '..', '.github', 'workflows', 'release-proposal.yml')
const workflowText = fs.readFileSync(workflowPath, 'utf8')

test('release proposal targets main and keeps required dispatch inputs', () => {
  assert.match(workflowText, /const pr = await github\.rest\.pulls\.create\(\{[\s\S]*?base: 'main',/)
  assert.match(workflowText, /^  workflow_dispatch:\n    inputs:/m)
  assert.match(workflowText, /^      version:\n        description:.*\n        required: true\n        type: string/m)
  assert.match(workflowText, /^      commit_hash:\n        description:.*\n        required: true\n        type: string/m)
})

test('release proposal retains signed tag and maintainer approval controls', () => {
  assert.match(workflowText, /manually creates and pushes the signed tag/)
  assert.match(workflowText, /requires \*\*approval from \$\{REQUIRED_APPROVALS\}\+ maintain[\s\S]*?\*\* before the tag can be created/)
})
