const fs = require('node:fs/promises')
const path = require('node:path')
const { randomUUID } = require('node:crypto')

function parseVersion(version) {
  if (typeof version !== 'string' || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
    throw new RangeError(`Invalid numeric version: ${version}`)
  }
  const parts = version.split('.').map(Number)
  if (parts.some(part => !Number.isSafeInteger(part))) {
    throw new RangeError('Version components must be safe non-negative integers')
  }
  return parts
}

function nextVersion(version) {
  const [major, minor, patch] = parseVersion(version)
  if (patch < Number.MAX_SAFE_INTEGER) return `${major}.${minor}.${patch + 1}`
  if (minor < Number.MAX_SAFE_INTEGER) return `${major}.${minor + 1}.0`
  if (major < Number.MAX_SAFE_INTEGER) return `${major + 1}.0.0`
  throw new RangeError('Version has reached the maximum supported value')
}

function selectReleaseVersion({ tags, runId, commitSha }) {
  if (!Array.isArray(tags) || typeof runId !== 'string' || !runId || !/^[0-9a-f]{40}$/.test(commitSha ?? '')) {
    throw new TypeError('tags, runId, and a full lowercase commit SHA are required')
  }
  const resumed = tags.filter(tag => typeof tag !== 'string' && tag &&
    typeof tag.message === 'string' &&
    tag.message.split(/\r?\n/).includes(`workflow-run:${runId}`))
  if (resumed.length > 1) throw new Error(`Multiple release tags were created by workflow run ${runId}`)
  if (resumed.length === 1) {
    const tag = resumed[0]
    if (tag.commitSha !== commitSha) throw new Error(`Existing release tag ${tag.name} points to a different commit`)
    const match = typeof tag.name === 'string' && tag.name.match(/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/)
    if (!match) throw new Error(`Existing release tag ${tag.name} is malformed`)
    if (tag.published) return { version: tag.name.slice(1), tag: tag.name, resumed: true, alreadyPublished: true }
    return { version: tag.name.slice(1), tag: tag.name, resumed: true }
  }
  const versions = []
  for (const tag of tags) {
    const name = typeof tag === 'string' ? tag : tag?.name
    if (typeof name !== 'string' || !name.startsWith('v0.0.')) continue
    const match = name.match(/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/)
    if (!match) throw new Error(`invalid v0.0 tag: ${name}`)
    versions.push(name.slice(1))
  }
  const latest = versions.sort((a, b) => {
    const left = parseVersion(a)
    const right = parseVersion(b)
    return left[2] - right[2]
  }).at(-1) ?? '0.0.0'
  const latestTag = tags.find(tag => (typeof tag === 'string' ? tag : tag?.name) === `v${latest}`)
  if (latestTag && typeof latestTag !== 'string' && latestTag.message.split(/\r?\n/).some(line => line.startsWith('workflow-run:')) && !latestTag.published) {
    throw new Error(`unrecovered release tag ${latestTag.name} belongs to another workflow run`)
  }
  const version = nextVersion(latest)
  return { version, tag: `v${version}`, resumed: false }
}

function validateLedger(ledger) {
  if (!ledger || ledger.schemaVersion !== 1) throw new Error('Unsupported or missing version ledger schemaVersion')
  parseVersion(ledger.lastVersion)
  if (ledger.lastAllocation != null && (typeof ledger.lastAllocation !== 'object'
    || typeof ledger.lastAllocation.runId !== 'string'
    || typeof ledger.lastAllocation.allocatedAt !== 'string')) {
    throw new Error('Invalid lastAllocation metadata in version ledger')
  }
  if (ledger.allocations != null && (!Array.isArray(ledger.allocations) || ledger.allocations.some(item =>
    !item || typeof item.runId !== 'string' || typeof item.allocatedAt !== 'string' || typeof item.version !== 'string' ||
    !Number.isFinite(Date.parse(item.allocatedAt)) || (item.commitSha != null && !/^[0-9a-f]{40}$/.test(item.commitSha))))) {
    throw new Error('Invalid allocations history in version ledger')
  }
  for (const allocation of ledger.allocations ?? []) parseVersion(allocation.version)
}

async function withLedgerLock(ledgerPath, operation) {
  const lockPath = `${ledgerPath}.lock`
  let lock
  while (!lock) {
    try {
      lock = await fs.open(lockPath, 'wx')
      await lock.writeFile(JSON.stringify({ pid: process.pid, createdAt: Date.now() }))
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
      const lockContent = await fs.readFile(lockPath, 'utf8').catch(statError => {
        if (statError.code === 'ENOENT') return null
        throw statError
      })
      if (lockContent === null) continue
      let lockData
      try {
        lockData = JSON.parse(lockContent)
      } catch (parseError) {
        if (!(parseError instanceof SyntaxError)) throw parseError
        await new Promise(resolve => setTimeout(resolve, 10))
        continue
      }
      const { pid, createdAt } = lockData
      if (!Number.isInteger(pid) || !Number.isFinite(createdAt)) throw new Error('Invalid version ledger lock file')
      let alive = true
      try {
        process.kill(pid, 0)
      } catch (processError) {
        if (processError.code === 'ESRCH') alive = false
        else throw processError
      }
      if (!alive && Date.now() - createdAt > 5000) {
        await fs.rm(lockPath, { force: true })
        continue
      }
      await new Promise(resolve => setTimeout(resolve, 10))
    }
  }
  try {
    return await operation()
  } finally {
    await lock.close()
    await fs.rm(lockPath, { force: true })
  }
}

async function allocateNextVersion({ ledgerPath, runId = 'local', commitSha, now = new Date().toISOString() }) {
  if (!ledgerPath || typeof runId !== 'string' || !runId || typeof now !== 'string' || !Number.isFinite(Date.parse(now))) {
    throw new TypeError('ledgerPath, runId, and a valid ISO timestamp are required')
  }
  if (commitSha != null && !/^[0-9a-f]{40}$/.test(commitSha)) throw new TypeError('commitSha must be a full lowercase 40-character SHA')
  return withLedgerLock(ledgerPath, async () => {
    const ledger = JSON.parse(await fs.readFile(ledgerPath, 'utf8'))
    validateLedger(ledger)
    const allocations = ledger.allocations ?? (ledger.lastAllocation
      ? [{ ...ledger.lastAllocation, version: ledger.lastVersion }]
      : [])
    const existing = allocations.find(allocation => allocation.runId === runId)
    if (existing) {
      if (existing.commitSha && commitSha && existing.commitSha !== commitSha) throw new Error(`Workflow run ${runId} is already allocated to a different commit`)
      if (!existing.commitSha && commitSha) {
        existing.commitSha = commitSha
        const updated = { ...ledger, allocations }
        await persistLedger(ledgerPath, updated)
        return { version: existing.version, ledger: updated }
      }
      return { version: existing.version, ledger: { ...ledger, allocations } }
    }
    const version = nextVersion(ledger.lastVersion)
    const lastAllocation = { runId, allocatedAt: now }
    const updated = { ...ledger, lastVersion: version, lastAllocation, allocations: [...allocations, { ...lastAllocation, version, ...(commitSha ? { commitSha } : {}) }] }
    await persistLedger(ledgerPath, updated)
    return { version, ledger: updated }
  })
}

async function persistLedger(ledgerPath, updated) {
  const temporary = `${ledgerPath}.${process.pid}.${randomUUID()}.tmp`
  try {
    await fs.writeFile(temporary, `${JSON.stringify(updated, null, 2)}\n`, { flag: 'wx' })
    await fs.rename(temporary, ledgerPath)
  } catch (error) {
    await fs.rm(temporary, { force: true }).catch(() => {})
    throw error
  }
}

async function main(args) {
  const options = Object.fromEntries(args.map(arg => {
    const match = arg.match(/^--([^=]+)=(.*)$/)
    if (!match) throw new Error(`Expected --name=value argument: ${arg}`)
    return [match[1], match[2]]
  }))
  if (!options.ledger || !options['run-id'] || !options.output) {
    throw new Error('Usage: node deploy/version-ledger.cjs --ledger=PATH --run-id=ID --output=PATH')
  }
  const result = await allocateNextVersion({ ledgerPath: options.ledger, runId: options['run-id'], commitSha: options['commit-sha'], now: new Date().toISOString() })
  await fs.mkdir(path.dirname(path.resolve(options.output)), { recursive: true })
  await fs.writeFile(options.output, `${JSON.stringify(result, null, 2)}\n`)
  console.log(JSON.stringify(result))
}

if (require.main === module) main(process.argv.slice(2)).catch(error => {
  console.error(error.message)
  process.exitCode = 1
})

module.exports = { allocateNextVersion, nextVersion, parseVersion }
