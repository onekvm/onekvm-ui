import assert from 'node:assert/strict'
import { saveDisplayConfig } from '../src/lib/display-config.ts'

const saved = { video: { codec: 'mjpeg' }, network: { hostname: 'current' } }
const video = { codec: 'h264' }
const calls: string[] = []
const ops = {
  consoleMode: 'mjpeg',
  suspendMjpeg: () => {
    calls.push('suspend')
    return () => { calls.push('resume') }
  },
  load: async () => { calls.push('load'); return saved },
  save: async (config: typeof saved) => {
    calls.push('save')
    assert.equal(config.network, saved.network)
    return 200
  },
  reconnect: async () => { calls.push('reconnect') },
}

assert.equal((await saveDisplayConfig(video, ops)).response, 200)
assert.deepEqual(calls.splice(0), ['suspend', 'load', 'save', 'reconnect', 'resume'])

await assert.rejects(saveDisplayConfig(video, {
  ...ops,
  save: async () => { calls.push('save'); throw new Error('save failed') },
}), /save failed/)
assert.deepEqual(calls.splice(0), ['suspend', 'load', 'save', 'resume'])

await saveDisplayConfig(saved.video, ops)
assert.deepEqual(calls.splice(0), ['load', 'save'])

await saveDisplayConfig(video, { ...ops, consoleMode: undefined })
assert.deepEqual(calls, ['load', 'save'])
