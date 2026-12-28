import test from 'node:test'
import assert from 'node:assert/strict'

import { inspectVersions, readCanonicalVersion } from '../../scripts/sync-version.mjs'

test('version: nioh3-soul-core-reroll/package.json is the single source of truth and copies match', () => {
  const canonical = readCanonicalVersion()
  const state = inspectVersions()
  assert.match(canonical, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/)
  assert.equal(state.canonical, canonical)
  assert.equal(state.rootVersion, canonical, 'root package.json version must match the canonical version')
  assert.equal(state.clientVersion, canonical, 'client.js VERSION must match the canonical version')
  assert.equal(state.inSync, true)
})
