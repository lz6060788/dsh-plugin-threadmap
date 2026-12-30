import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planRelease } from '../scripts/registry.mjs'
import { checkEntry, StaleInstall } from '../scripts/verify-install.mjs'

const integrity = 'sha512-' + 'a'.repeat(86) + '=='
const info = { name: 'dsh-plugin-threadmap', 'dist-tags': { latest: '0.1.9' },
  versions: { '0.1.9': { dist: { integrity } } } }

test('first publication and forward releases are allowed', () => {
  assert.equal(planRelease(null, '0.1.0', integrity), 'publish')
  assert.equal(planRelease(info, '0.1.10', integrity), 'publish')
  assert.equal(planRelease(info, '1.0.0', integrity), 'publish')
})

test('retry only a stale installation, never an integrity error or a missing entry', () => {
  for (const version of ['0.0.0-stage', '0.1.8']) {
    assert.throws(() => checkEntry({ version }, '0.1.9', integrity), StaleInstall)
  }
  assert.throws(() => checkEntry({ version: '0.1.9', integrity: 'other' }, '0.1.9', integrity), assert.AssertionError)
  assert.throws(() => checkEntry(undefined, '0.1.9', integrity), assert.AssertionError)
  checkEntry({ version: '0.1.9', integrity }, '0.1.9', integrity)
})

test('repeating the exact current release is safe, changing its content is not', () => {
  assert.equal(planRelease(info, '0.1.9', integrity), 'skip')
  assert.throws(() => planRelease(info, '0.1.9', 'sha512-' + 'b'.repeat(86) + '=='))
})

test('reject rollback, prerelease, invalid integrity and unexpected package', () => {
  for (const version of ['0.1.8', '0.0.99', '0.2.0-rc.1', '01.2.3']) {
    assert.throws(() => planRelease(info, version, integrity))
  }
  assert.throws(() => planRelease(info, '1.0.0', ''))
  assert.throws(() => planRelease({ ...info, name: 'other' }, '1.0.0', integrity))
})
