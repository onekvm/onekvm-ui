import assert from 'node:assert/strict'
import test from 'node:test'
import {
  accessWarning, activationWarning, isLoopback, loadServiceAccess,
} from '../src/lib/extension-service-access.ts'

const schema = {
  type: 'object', additionalProperties: false,
  properties: {
    service_enabled: { type: 'boolean', title: 'Run' },
    bind: { type: 'string', format: 'network-address', title: 'Interface' },
    verify: { type: 'boolean', title: 'Require passphrase' },
    phrase: { type: 'string', format: 'password', maxLength: 64, title: 'Passphrase' },
    broker: { type: 'string', title: 'Broker' },
    viaCloud: { type: 'boolean', title: 'Cloud' },
  },
} as const
const doc = {
  address: 'bind', remote: ['viaCloud', 'broker'], authentication: 'verify',
  password: 'phrase', minimumBytes: 6,
  requireAuthentication: { default: 'Require a passphrase' },
  requirePassword: { default: 'Enter a valid passphrase' },
}
const entry = { point: 'web.service-access', id: 'network', version: 1 }
const settings = { service_enabled: true, bind: '0.0.0.0', verify: false }
const plugin = { settings_schema: schema, settings, contributions: [entry] }
const policy = await loadServiceAccess(plugin, async path => {
  assert.equal(path, 'web/network.json')
  return doc
})
assert.ok(policy)
const auth = doc.requireAuthentication
const password = doc.requirePassword

test('a similar form without the contribution keeps its existing behavior', async () => {
  const absent = await loadServiceAccess({ ...plugin, contributions: [{ ...entry, point: 'other.point' }] },
    async () => assert.fail('should not fetch an asset'))
  assert.equal(absent, undefined)
  assert.equal(activationWarning(absent, plugin, 'start'), undefined)
  assert.equal(accessWarning(absent, settings), undefined)
})

test('invalid declarations, references, translations and lengths cannot produce an access policy', async () => {
  for (const contributions of [[{ ...entry, version: 2 }], [entry, entry], [{ ...entry, id: '../other' }]]) {
    let reads = 0
    await assert.rejects(loadServiceAccess({ ...plugin, contributions }, async () => { reads++; return doc }))
    assert.equal(reads, 0)
  }
  for (const update of [
    { address: 'broker' }, { password: 'missing' }, { authentication: 'service_enabled' },
    { remote: ['phrase'] }, { remote: ['unknown'] }, { remote: 'broker' },
    { minimumBytes: 0 }, { minimumBytes: 2.5 }, { minimumBytes: 65 },
    { requirePassword: {} }, { addressNotice: { default: ' ' } },
  ]) {
    await assert.rejects(loadServiceAccess(plugin, async () => ({ ...doc, ...update })))
  }
})

test('only direct loopback binds qualify for the opt-out', () => {
  for (const bind of ['0.0.0.0', '::', '192.0.2.1', '127.1', '127.0.0.999', 'localhost', '::ffff:127.0.0.1']) {
    assert.equal(isLoopback(bind), false)
    assert.equal(accessWarning(policy, { ...settings, bind }, ['/phrase']), auth)
  }
  for (const bind of ['127.0.0.1', '127.20.10.1', '::1', '0:0:0:0:0:0:0:1']) {
    const local = { ...settings, bind }
    assert.equal(accessWarning(policy, local), undefined)
    assert.equal(accessWarning(policy, { ...local, broker: '   ' }), undefined)
    assert.equal(accessWarning(policy, { ...local, broker: 'example.invalid' }), auth)
    assert.equal(accessWarning(policy, { ...local, viaCloud: true }), auth)
  }
})

test('a stopped service accepts an empty credential but still validates a replacement', () => {
  const idle = { ...settings, service_enabled: false }
  assert.equal(accessWarning(policy, idle), undefined)
  assert.equal(accessWarning(policy, { ...idle, phrase: '' }, ['/phrase'], { phrase: true }), undefined)
  for (const phrase of ['short', '      ', '字'.repeat(22)]) {
    assert.equal(accessWarning(policy, { ...idle, phrase }, ['/phrase'], { phrase: true }), password)
    assert.equal(accessWarning(policy, { ...idle, phrase, verify: true }), password)
  }
})

test('length is measured in UTF-8 bytes including a changed stored credential', async () => {
  const secured = { ...settings, verify: true }
  assert.equal(accessWarning(policy, secured, ['/phrase']), undefined)
  assert.equal(accessWarning(policy, { ...secured, verify: null, bind: '::1' }), password)
  for (const phrase of ['', '      ', '\u0085'.repeat(3), 'abcde', '字'.repeat(22), 'x'.repeat(65)]) {
    assert.equal(accessWarning(policy, { ...secured, phrase }, ['/phrase'], { phrase: true }), password)
  }
  for (const phrase of ['两字', 'a'.repeat(6), 'b'.repeat(64)]) {
    assert.equal(accessWarning(policy, { ...secured, phrase }), undefined)
  }
  const stricter = await loadServiceAccess(plugin, async () => ({ ...doc, minimumBytes: 8 }))
  assert.equal(accessWarning(stricter, { ...secured, phrase: '两字' }), password)
})

test('plugin activation preserves the switch, service actions check the running configuration', () => {
  const idle = { ...plugin, settings: { ...settings, service_enabled: false } }
  assert.equal(activationWarning(policy, idle, 'enable'), undefined)
  assert.equal(activationWarning(policy, plugin, 'enable'), auth)
  for (const action of ['start', 'restart'] as const) {
    assert.equal(activationWarning(policy, idle, action), auth)
    const secured = { ...idle, settings: { ...idle.settings, verify: true } }
    assert.equal(activationWarning(policy, secured, action), password)
    assert.equal(activationWarning(policy, { ...secured, secrets_configured: ['/phrase'] }, action), undefined)
  }
  assert.equal(idle.settings.service_enabled, false)
})
