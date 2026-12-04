const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const { parseVersion, nextVersion, allocate } = require('./version-ledger.cjs')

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
  const ledgerPath = await withLedger(t, JSON.stringify({ schemaVersion: 1, lastVersion: '2.11.9', lastAllocation: null }))
  const result = await allocate({ ledgerPath, runId: 'run-1', now: '2026-12-04T00:00:00.000Z' })
  assert.equal(result.version, '2.11.10')
  assert.equal(result.ledger.lastVersion, '2.11.10')
  assert.deepEqual(result.ledger.lastAllocation, { runId: 'run-1', allocatedAt: '2026-12-04T00:00:00.000Z' })
  assert.equal(JSON.parse(await fs.readFile(ledgerPath, 'utf8')).lastVersion, '2.11.10')
})

test('allocate is idempotent for a prior run after a later run allocated', async t => {
  const ledgerPath = await withLedger(t, JSON.stringify({ schemaVersion: 1, lastVersion: '2.11.9', lastAllocation: null }))
  const first = await allocate({ ledgerPath, runId: 'run-1', now: '2026-12-04T00:00:00.000Z' })
  const second = await allocate({ ledgerPath, runId: 'run-2', now: '2026-12-04T00:01:00.000Z' })
  const retry = await allocate({ ledgerPath, runId: 'run-1', now: '2026-12-04T00:02:00.000Z' })
  assert.equal(first.version, '2.11.10')
  assert.equal(second.version, '2.11.11')
  assert.equal(retry.version, '2.11.10')
  assert.equal(retry.ledger.lastVersion, '2.11.11')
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
  const ledgerPath = await withLedger(t, JSON.stringify({ schemaVersion: 1, lastVersion: '2.11.9', lastAllocation: null }))
  const outputPath = path.join(path.dirname(ledgerPath), 'nested', 'result.json')
  const script = path.join(__dirname, 'version-ledger.cjs')
  const run = spawnSync(process.execPath, [script, `--ledger=${ledgerPath}`, '--run-id=cli-run', `--output=${outputPath}`], { encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr)
  assert.equal(JSON.parse(await fs.readFile(outputPath, 'utf8')).version, '2.11.10')
  assert.equal(JSON.parse(run.stdout).version, '2.11.10')
})
