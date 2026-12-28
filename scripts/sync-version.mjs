#!/usr/bin/env node
/**
 * Version sync helper — the single source of truth is
 * `nioh3-soul-core-reroll/package.json` → "version".
 *
 * Two places still need a literal copy of that version:
 *   - `package.json` (repo-root install entry) → "version"
 *   - `nioh3-soul-core-reroll/client.js` → `const VERSION = '...'`
 *
 * Usage:
 *   node scripts/sync-version.mjs          # write the derived copies (normal flow)
 *   node scripts/sync-version.mjs --check  # verify only; exit 1 when out of sync
 *
 * Typical flow: edit `nioh3-soul-core-reroll/package.json` version, then
 * `npm run version:sync`; CI / `npm run check` runs `--check` and fails when
 * the three places drift apart.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const CANONICAL_PATH = path.join(ROOT, 'nioh3-soul-core-reroll', 'package.json')
export const ROOT_PACKAGE_PATH = path.join(ROOT, 'package.json')
export const CLIENT_PATH = path.join(ROOT, 'nioh3-soul-core-reroll', 'client.js')

const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/u
const CLIENT_RE = /^([ \t]*const VERSION = ')([^']*)(')/mu
const ROOT_VERSION_RE = /("version"\s*:\s*")([^"]*)(")/u

/** Read the canonical version from nioh3-soul-core-reroll/package.json. */
export function readCanonicalVersion() {
  const pkg = JSON.parse(fs.readFileSync(CANONICAL_PATH, 'utf8'))
  const version = String(pkg.version || '')
  if (!SEMVER_RE.test(version)) {
    throw new Error(`canonical version in ${CANONICAL_PATH} is not semver: ${JSON.stringify(pkg.version)}`)
  }
  return version
}

/** Inspect all three code-level version copies without modifying anything. */
export function inspectVersions() {
  const canonical = readCanonicalVersion()
  const rootPkg = JSON.parse(fs.readFileSync(ROOT_PACKAGE_PATH, 'utf8'))
  const rootVersion = String(rootPkg.version || '')
  const clientText = fs.readFileSync(CLIENT_PATH, 'utf8')
  const match = clientText.match(CLIENT_RE)
  if (!match) throw new Error(`cannot find "const VERSION = '...'" in ${CLIENT_PATH}`)
  const clientVersion = match[2]
  const inSync = rootVersion === canonical && clientVersion === canonical
  return { canonical, rootVersion, clientVersion, inSync }
}

/** Compare only: returns true when every copy equals the canonical version. */
export function checkVersions() {
  const state = inspectVersions()
  if (state.inSync) {
    console.log(`version OK: ${state.canonical} (nioh3-soul-core-reroll/package.json = package.json = client.js)`)
    return true
  }
  console.error('version OUT OF SYNC — canonical is nioh3-soul-core-reroll/package.json:')
  if (state.rootVersion !== state.canonical) console.error(`  package.json version: ${state.rootVersion} (expected ${state.canonical})`)
  if (state.clientVersion !== state.canonical) console.error(`  client.js VERSION: ${state.clientVersion} (expected ${state.canonical})`)
  console.error('Run `npm run version:sync` to update the derived copies.')
  return false
}

/** Write the derived copies of the canonical version. */
export function syncVersions({ quiet = false } = {}) {
  const canonical = readCanonicalVersion()
  const state = inspectVersions()
  const changed = []

  if (state.rootVersion !== canonical) {
    const text = fs.readFileSync(ROOT_PACKAGE_PATH, 'utf8')
    if (!ROOT_VERSION_RE.test(text)) throw new Error(`cannot find "version" field in ${ROOT_PACKAGE_PATH}`)
    fs.writeFileSync(ROOT_PACKAGE_PATH, text.replace(ROOT_VERSION_RE, `$1${canonical}$3`), 'utf8')
    changed.push(`package.json: ${state.rootVersion} -> ${canonical}`)
  }

  if (state.clientVersion !== canonical) {
    const text = fs.readFileSync(CLIENT_PATH, 'utf8')
    fs.writeFileSync(CLIENT_PATH, text.replace(CLIENT_RE, `$1${canonical}$3`), 'utf8')
    changed.push(`client.js VERSION: ${state.clientVersion} -> ${canonical}`)
  }

  if (!quiet) {
    if (changed.length === 0) console.log(`version already in sync: ${canonical}`)
    else { console.log(`synced from nioh3-soul-core-reroll/package.json -> ${canonical}`); changed.forEach((c) => console.log('  ' + c)) }
  }
  return { canonical, changed }
}

function main() {
  const check = process.argv.includes('--check')
  try {
    if (check) process.exitCode = checkVersions() ? 0 : 1
    else syncVersions()
  } catch (error) {
    console.error(error?.message || error)
    process.exitCode = 1
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
