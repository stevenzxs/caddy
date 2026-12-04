const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const { parseVersion, nextVersion, allocate, selectReleaseVersion } = require('./version-ledger.cjs')

test('parseVersion accepts numeric versions without leading zeroes', () => {
  assert.deepEqual(parseVersion('2.11.9'), [2, 11, 9])
})

test('parseVersion rejects malformed, leading-zero, and unsafe versions', () => {
  for (const version of ['v2.11.9', '02.11.9', '2.011.9', '2.11', '2.11.9-beta', '9007199254740992.0.0']) {
    assert.throws(() => parseVersion(version), RangeError, version)
  }
})

test('nextVersion increments patch and carries into minor and major', () => {
  assert.equal(nextVersion('2.11.9'), '2.11.10')
  assert.equal(nextVersion('2.11.9007199254740991'), '2.12.0')
  assert.equal(nextVersion('2.9007199254740991.9007199254740991'), '3.0.0')
})

test('nextVersion rejects an exhausted version range', () => {
  assert.throws(() => nextVersion('9007199254740991.9007199254740991.9007199254740991'), /maximum/)
})

async function withLedger(t, content) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'gateway-version-ledger-'))
  t.after(() => fs.rm(directory, { recursive: true, force: true }))
  const ledgerPath = path.join(directory, 'version-ledger.json')
  await fs.writeFile(ledgerPath, content)
  return ledgerPath
}

test('allocate records run metadata and persists patch increment', async t => {
  const ledgerPath = await withLedger(t, JSON.stringify({ schemaVersion: 1, lastVersion: '0.0.0', lastAllocation: null }))
  const result = await allocate({ ledgerPath, runId: 'run-1', now: '2026-12-04T00:00:00.000Z' })
  assert.equal(result.version, '0.0.1')
  assert.equal(result.ledger.lastVersion, '0.0.1')
  assert.deepEqual(result.ledger.lastAllocation, { runId: 'run-1', allocatedAt: '2026-12-04T00:00:00.000Z' })
  assert.equal(JSON.parse(await fs.readFile(ledgerPath, 'utf8')).lastVersion, '0.0.1')
})

test('initial ledger allocates 0.0.1 from the 0.0.0 baseline', async t => {
  const initialLedger = JSON.parse(await fs.readFile(path.join(__dirname, 'version-ledger.json'), 'utf8'))
  const ledgerPath = await withLedger(t, JSON.stringify(initialLedger))
  const result = await allocate({ ledgerPath, runId: 'first-release', now: '2026-12-04T00:00:00.000Z' })
  assert.equal(initialLedger.lastVersion, '0.0.0')
  assert.equal(result.version, '0.0.1')
})

test('release tag sequence ignores prior upstream versions and allocates 0.0.1 initially', () => {
  assert.deepEqual(selectReleaseVersion({ tags: ['v2.11.9', 'v0.0.0'], runId: 'run-1', commitSha: 'a'.repeat(40) }), {
    version: '0.0.1', tag: 'v0.0.1', resumed: false
  })
})

test('release tag sequence increments the highest numeric v0.0 tag', () => {
  assert.deepEqual(selectReleaseVersion({ tags: ['v0.0.1', 'v0.0.9', 'v0.0.10', 'v1.0.0'], runId: 'run-2', commitSha: 'b'.repeat(40) }), {
    version: '0.0.11', tag: 'v0.0.11', resumed: false
  })
})

test('release tag sequence advances to 0.0.2 after the orphaned v0.0.1 tag', () => {
  const tags = [{ name: 'v0.0.1', commitSha: 'a'.repeat(40), message: 'Release v0.0.1', published: false }]
  assert.deepEqual(selectReleaseVersion({ tags, runId: 'retry-run', commitSha: 'b'.repeat(40) }), {
    version: '0.0.2', tag: 'v0.0.2', resumed: false
  })
})

test('release tag sequence resumes a same-run tag only for the same commit', () => {
  const commitSha = 'c'.repeat(40)
  const tags = [{ name: 'v0.0.4', commitSha, message: 'Release v0.0.4\n\nworkflow-run:42' }]
  assert.deepEqual(selectReleaseVersion({ tags, runId: '42', commitSha }), {
    version: '0.0.4', tag: 'v0.0.4', resumed: true
  })
  assert.throws(() => selectReleaseVersion({ tags, runId: '42', commitSha: 'd'.repeat(40) }), /different commit/)
})

test('same-run published tag is marked as already published', () => {
  const commitSha = 'c'.repeat(40)
  assert.deepEqual(selectReleaseVersion({
    tags: [{ name: 'v0.0.4', commitSha, message: 'Release v0.0.4\n\nworkflow-run:42', published: true }],
    runId: '42', commitSha
  }), { version: '0.0.4', tag: 'v0.0.4', resumed: true, alreadyPublished: true })
})

test('release tag sequence fails closed when the latest reserved tag belongs to another run', () => {
  const tags = [{ name: 'v0.0.8', commitSha: 'a'.repeat(40), message: 'Release v0.0.8\n\nworkflow-run:previous' }]
  assert.throws(() => selectReleaseVersion({ tags, runId: 'current', commitSha: 'b'.repeat(40) }), /unrecovered release tag v0\.0\.8/)
})

test('release tag sequence advances past a tag whose GitHub Release is published', () => {
  const tags = [{ name: 'v0.0.8', commitSha: 'a'.repeat(40), message: 'Release v0.0.8\n\nworkflow-run:previous', published: true }]
  assert.deepEqual(selectReleaseVersion({ tags, runId: 'current', commitSha: 'b'.repeat(40) }), {
    version: '0.0.9', tag: 'v0.0.9', resumed: false
  })
})

test('release tag sequence rejects malformed reserved v0.0 tags', () => {
  assert.throws(() => selectReleaseVersion({ tags: ['v0.0.bad'], runId: 'run-3', commitSha: 'e'.repeat(40) }), /invalid v0.0 tag/)
})

test('allocate is idempotent for a prior run after a later run allocated', async t => {
  const ledgerPath = await withLedger(t, JSON.stringify({ schemaVersion: 1, lastVersion: '0.0.0', lastAllocation: null }))
  const first = await allocate({ ledgerPath, runId: 'run-1', now: '2026-12-04T00:00:00.000Z' })
  const second = await allocate({ ledgerPath, runId: 'run-2', now: '2026-12-04T00:01:00.000Z' })
  const retry = await allocate({ ledgerPath, runId: 'run-1', now: '2026-12-04T00:02:00.000Z' })
  assert.equal(first.version, '0.0.1')
  assert.equal(second.version, '0.0.2')
  assert.equal(retry.version, '0.0.1')
  assert.equal(retry.ledger.lastVersion, '0.0.2')
})

test('allocate rejects unsupported schema without changing ledger bytes', async t => {
  const bytes = '{ "schemaVersion": 2, "lastVersion": "2.11.9" }\n'
  const ledgerPath = await withLedger(t, bytes)
  await assert.rejects(allocate({ ledgerPath, runId: 'run-1', now: '2026-12-04T00:00:00.000Z' }), /schemaVersion/)
  assert.equal(await fs.readFile(ledgerPath, 'utf8'), bytes)
})

test('allocate rejects malformed JSON without changing ledger bytes', async t => {
  const bytes = '{not json\n'
  const ledgerPath = await withLedger(t, bytes)
  await assert.rejects(allocate({ ledgerPath, runId: 'run-1', now: '2026-12-04T00:00:00.000Z' }))
  assert.equal(await fs.readFile(ledgerPath, 'utf8'), bytes)
})

test('CLI writes allocation result to the requested output file', async t => {
  const ledgerPath = await withLedger(t, JSON.stringify({ schemaVersion: 1, lastVersion: '0.0.0', lastAllocation: null }))
  const outputPath = path.join(path.dirname(ledgerPath), 'nested', 'result.json')
  const script = path.join(__dirname, 'version-ledger.cjs')
  const run = spawnSync(process.execPath, [script, `--ledger=${ledgerPath}`, '--run-id=cli-run', `--output=${outputPath}`], { encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr)
  assert.equal(JSON.parse(await fs.readFile(outputPath, 'utf8')).version, '0.0.1')
  assert.equal(JSON.parse(run.stdout).version, '0.0.1')
})
