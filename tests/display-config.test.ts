import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { saveDisplayConfig } from '../src/lib/display-config.ts'

const advancedSettings = readFileSync(new URL('../src/components/AdvancedSettingsPage.vue', import.meta.url), 'utf8')
assert.match(advancedSettings, /const\s+\{\s*state:\s*consoleState\s*\}\s*=\s*useTransport\(\)/)
assert.match(
  advancedSettings,
  /saveDisplayConfig\([^,]+,\s*\{[^}]*\bconsoleMode:\s*props\.embedded\s*\?\s*consoleState\.value\.videoMode\s*:\s*undefined\s*,/,
  'The advanced display save must pass the live console mode when embedded',
)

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
assert.deepEqual(calls.splice(0), ['suspend', 'load', 'save', 'resume', 'reconnect'])

await assert.rejects(saveDisplayConfig(video, {
  ...ops,
  save: async () => { calls.push('save'); throw new Error('save failed') },
}), /save failed/)
assert.deepEqual(calls.splice(0), ['suspend', 'load', 'save', 'resume'])

await saveDisplayConfig(saved.video, ops)
assert.deepEqual(calls.splice(0), ['load', 'save'])

await saveDisplayConfig(video, { ...ops, consoleMode: undefined })
assert.deepEqual(calls.splice(0), ['load', 'save'])

const timeout = AbortSignal.timeout
AbortSignal.timeout = (milliseconds) => {
  assert.equal(milliseconds, 10_000)
  return timeout(5)
}
Object.assign(globalThis, {
  document: { querySelector: () => null, createElement: () => ({}) },
  window: { location: new URL('https://device.test/') },
  fetch: (url: string, options: RequestInit) => {
    assert.equal(new URL(url).pathname, '/api/config')
    calls.push(options.method ?? 'GET')
    const signal = options.signal
    assert.ok(signal, 'Configuration requests must carry an abort signal')
    return new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    })
  },
})

const server = await createServer({
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true, include: [] },
})
try {
  const { api } = await server.ssrLoadModule('/src/api/client.ts')
  const timedOut = { name: 'TimeoutError' }
  await assert.rejects(saveDisplayConfig(video, { ...ops, load: api.getConfig }), timedOut)
  assert.deepEqual(calls.splice(0), ['suspend', 'GET', 'resume'])

  await assert.rejects(saveDisplayConfig(video, { ...ops, save: api.saveConfig }), timedOut)
  assert.deepEqual(calls.splice(0), ['suspend', 'load', 'PUT', 'resume'])

  await assert.rejects(api.patchConfig('video.codec', video.codec), timedOut)
  assert.deepEqual(calls.splice(0), ['PATCH'])
} finally {
  AbortSignal.timeout = timeout
  await server.close()
}
