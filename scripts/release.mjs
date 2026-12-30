import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { format } from 'prettier'

export function nextVersion(version, bump = 'patch') {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
    throw new Error(`Invalid version ${version}`)
  }
  const [major, minor, patch] = version.split('.').map(Number)
  if (bump === 'major') return `${major + 1}.0.0`
  if (bump === 'minor') return `${major}.${minor + 1}.0`
  if (bump === 'patch') return `${major}.${minor}.${patch + 1}`
  throw new Error('Choose patch, minor or major')
}

export function checkRelease(pkg, lock, releases, previous) {
  if (
    !releases.length ||
    [lock.version, lock.packages[''].version, releases[0].version].some((v) => v !== pkg.version)
  ) {
    throw new Error('Versions must match in package.json, package-lock.json and releases.json')
  }
  if (previous && releases[1]?.version !== previous) {
    throw new Error(
      `Expected one new release after ${previous}. Run npm run release with patch notes before publishing.`,
    )
  }
  for (const [index, { version, date, notes }] of releases.entries()) {
    const prior = releases[index + 1]
    if (prior && !['patch', 'minor', 'major'].some((bump) => nextVersion(prior.version, bump) === version)) {
      throw new Error(`Invalid version increment from ${prior.version} to ${version}`)
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(date).toISOString().slice(0, 10) !== date) {
      throw new Error(`Invalid date for ${version}`)
    }
    if (
      !Array.isArray(notes) ||
      !notes.length ||
      notes.some((note) => typeof note !== 'string' || !note.trim())
    ) {
      throw new Error(`Provide a player-facing note for ${version}`)
    }
  }
}

if (import.meta.main) {
  const read = (file) => JSON.parse(readFileSync(file, 'utf8'))
  const pkg = read('package.json')
  const lock = read('package-lock.json')
  const releases = read('releases.json')
  const args = process.argv.slice(2)
  const check = args[0] === '--check'
  const base = check ? args[1] || 'HEAD' : 'HEAD'
  const previous = JSON.parse(
    execFileSync('git', ['show', base + ':package.json'], { encoding: 'utf8' }),
  ).version

  if (!check) {
    checkRelease(pkg, lock, releases)
    if (pkg.version !== previous) throw new Error('This merge already has a version change')
    const bump = args[0]?.startsWith('--') ? args.shift().slice(2) : 'patch'
    const version = nextVersion(previous, bump)
    const date = new Date().toISOString().slice(0, 10)
    releases.unshift({ version, date, notes: args.map((note) => note.trim()) })
    pkg.version = lock.version = lock.packages[''].version = version
  }
  checkRelease(pkg, lock, releases, previous)
  if (!check) {
    const history = await format(JSON.stringify(releases), { parser: 'json', printWidth: 110 })
    writeFileSync('releases.json', history)
    writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n')
    writeFileSync('package-lock.json', JSON.stringify(lock, null, 2) + '\n')
  }
  console.log(`Manticore v${pkg.version} — ${releases[0].notes[0]}`)
}
