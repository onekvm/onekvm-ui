import assert from 'node:assert/strict'

import { machineDisplayName, machineIssueURL } from '../src/lib/machine.ts'

assert.equal(machineDisplayName(null), '-')
assert.equal(machineDisplayName({ machine: 'picokvm' }), 'picokvm')
assert.equal(
  machineDisplayName({ vendor: 'Luckfox', name: 'PicoKVM' }),
  'Luckfox PicoKVM',
)
assert.equal(
  machineDisplayName({ vendor: 'Sipeed', name: 'NanoKVM', variant: 'pcie', variant_label: 'PCIe' }),
  'Sipeed NanoKVM PCIe',
)
assert.equal(
  machineDisplayName({ vendor: 'Sipeed', name: 'Sipeed NanoKVM', variant: 'cube', variant_label: 'Cube' }),
  'Sipeed NanoKVM Cube',
)
assert.equal(machineDisplayName({ machine: 'nanokvm', variant: 'pcie', variant_label: 'PCIe' }), 'nanokvm PCIe')

assert.equal(machineDisplayName({ variant: 'pcie' }), '- pcie')
assert.equal(machineDisplayName({ machine: 'new-board', variant: 'rev2', variant_label: 'Revision 2' }), 'new-board Revision 2')

assert.equal(machineIssueURL('nanokvm'), 'https://github.com/onekvm/onekvm-release-nanokvm/issues')
assert.equal(machineIssueURL('onekvm-nanokvm-go'), 'https://github.com/onekvm/onekvm-release-nanokvm-go/issues')
assert.equal(machineIssueURL('picokvm'), 'https://github.com/onekvm/onekvm-release-picokvm/issues')
assert.equal(machineIssueURL('nanokvm-pro'), 'https://github.com/onekvm/onekvm-release-nanokvm-pro/issues')
assert.equal(machineIssueURL('qemux86-64'), 'https://github.com/onekvm/onekvm/issues')
assert.equal(machineIssueURL(), 'https://github.com/onekvm/onekvm/issues')

console.log('machine tests passed')
