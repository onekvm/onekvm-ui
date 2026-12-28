import assert from 'node:assert/strict'
import test from 'node:test'
import { rustdeskAccessError, rustdeskActivationError } from '../src/lib/rustdesk-settings.ts'

const remote = { service_enabled: true, listen_address: '0.0.0.0', access_control_enabled: false }

test('RustDesk can stay off while the user configures access', () => {
  assert.equal(rustdeskAccessError({ ...remote, service_enabled: false }, false), undefined)
})

test('a stopped RustDesk service can clear a password but cannot store a bad replacement', () => {
  const idle = { ...remote, service_enabled: false, access_control_enabled: true }
  assert.equal(rustdeskAccessError(idle, true), undefined)
  for (const password of ['', '两字']) {
    assert.equal(rustdeskAccessError({ ...idle, password }, false), undefined)
  }
  for (const password of ['short', '      ', '字'.repeat(22)]) {
    assert.equal(rustdeskAccessError({ ...idle, password }, false), 'password')
    assert.equal(rustdeskAccessError({ ...idle, access_control_enabled: false, password }, false), 'password')
  }
})

test('password-free RustDesk is local direct access only', () => {
  for (const listen_address of ['0.0.0.0', '::', '192.0.2.1', '127.1', '127.0.0.999', 'localhost', '::ffff:127.0.0.1']) {
    assert.equal(rustdeskAccessError({ ...remote, listen_address }, true), 'authentication')
  }
  for (const listen_address of ['127.0.0.1', '127.20.10.1', '::1', '0:0:0:0:0:0:0:1']) {
    const local = { ...remote, listen_address }
    assert.equal(rustdeskAccessError(local, false), undefined)
    for (const route of [{ use_official_id_server: true }, { rendezvous_server: 'example.invalid' }, { relay_server: 'example.invalid' }]) {
      assert.equal(rustdeskAccessError({ ...local, ...route }, false), 'authentication')
    }
  }
})

test('credentials are checked in bytes unless an existing password is left untouched', () => {
  const secured = { ...remote, access_control_enabled: true }
  assert.equal(rustdeskAccessError(secured, true), undefined)
  assert.equal(rustdeskAccessError({ ...secured, listen_address: '::1', access_control_enabled: null }, false), 'password')
  for (const password of ['', '      ', '\u0085'.repeat(3), 'abcde', '字'.repeat(22), 'x'.repeat(65)]) {
    assert.equal(rustdeskAccessError({ ...secured, password }, false), 'password')
  }
  for (const password of ['两字', 'a'.repeat(6), 'b'.repeat(64)]) {
    assert.equal(rustdeskAccessError({ ...secured, password }, false), undefined)
  }
})

test('enabling RustDesk can keep its service off, but starting it checks the saved access settings', () => {
  const settings = { ...remote, service_enabled: false }
  assert.equal(rustdeskActivationError({ settings }, 'enable'), undefined)
  assert.equal(rustdeskActivationError({ settings: remote }, 'enable'), 'authentication')
  for (const action of ['start', 'restart'] as const) {
    assert.equal(rustdeskActivationError({ settings }, action), 'authentication')
    const secured = { settings: { ...settings, access_control_enabled: true } }
    assert.equal(rustdeskActivationError(secured, action), 'password')
    assert.equal(rustdeskActivationError({ ...secured, secrets_configured: ['/password'] }, action), undefined)
  }
  assert.equal(settings.service_enabled, false)
})
