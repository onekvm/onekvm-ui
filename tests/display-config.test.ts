import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { patchDisplayConfig, saveDisplayConfig } from '../src/lib/display-config.ts'

const advancedSettings = readFileSync(new URL('../src/components/AdvancedSettingsPage.vue', import.meta.url), 'utf8')
assert.match(advancedSettings, /const\s+\{\s*state:\s*consoleState\s*\}\s*=\s*useTransport\(\)/)
assert.match(
  advancedSettings,
  /saveDisplayConfig\([^,]+,\s*\{[^}]*\bconsoleMode:\s*props\.embedded\s*\?\s*consoleState\.value\.videoMode\s*:\s*undefined\s*,/,
  'The advanced display save must pass the live console mode when embedded',
)

const saved = {
  video: {
    codec: 'mjpeg', resolution: 0, fps: 30, quality_factor: 0.8, source_device: '',
    h26x: { gop: 0, bitrate_kbps: 0 }, mjpeg: { frame_detect: false },
  },
  network: {},
}
const video = { ...saved.video, codec: 'h264', color_range: 'auto' }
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

const timeoutError = new DOMException('test deadline', 'TimeoutError')
const written = { ...saved, video: { ...saved.video, codec: video.codec } }
let reads = 0
let current: typeof saved | undefined = written
const timeoutOps = {
  ...ops,
  load: async () => {
    calls.push('load')
    if (reads++ === 0) return saved
    if (!current) throw new Error('read failed')
    return current
  },
  save: async () => { calls.push('save'); throw timeoutError },
}

const applied = await saveDisplayConfig(video, timeoutOps)
assert.equal(applied.status, 'applied')
assert.equal(applied.config?.video.codec, 'h264')
assert.deepEqual(calls.splice(0), ['suspend', 'load', 'save', 'load', 'resume', 'reconnect'])

reads = 0
current = { ...written, video: { ...written.video, codec: 'mjpeg', fps: 15 } }
const notApplied = await saveDisplayConfig(video, timeoutOps)
assert.equal(notApplied.status, 'not-applied')
assert.equal(notApplied.config?.video.fps, 15)
assert.deepEqual(calls.splice(0), ['suspend', 'load', 'save', 'load', 'resume'])

reads = 0
current = undefined
const unknown = await saveDisplayConfig(video, timeoutOps)
assert.equal(unknown.status, 'unknown')
assert.deepEqual(calls.splice(0), ['suspend', 'load', 'save', 'load', 'resume'])
current = written
assert.equal((await unknown.check()).status, 'applied')
assert.deepEqual(calls.splice(0), ['suspend', 'load', 'resume', 'reconnect'])

const entries: Parameters<typeof patchDisplayConfig>[0] = [
  ['video.h26x.initial_qp', 0],
  ['video.h26x.bitrate_kbps', 1200],
]
const batch = structuredClone(written)
const patch = async (key: string, value: string) => {
  calls.push(key)
  if (key === 'video.h26x.initial_qp') throw timeoutError
  batch.video.h26x.bitrate_kbps = Number(value)
}
assert.equal((await patchDisplayConfig(entries, patch, async () => batch))?.status, 'applied')
assert.deepEqual(calls.splice(0), ['video.h26x.initial_qp', 'video.h26x.bitrate_kbps'])

assert.equal((await patchDisplayConfig(entries, patch, async () => ({
  ...written, video: { ...written.video, h26x: { gop: 0, initial_qp: 27 } },
})))?.status, 'not-applied')
assert.deepEqual(calls.splice(0), ['video.h26x.initial_qp'])

const timeout = AbortSignal.timeout
AbortSignal.timeout = (milliseconds) => {
  assert.equal(milliseconds, 10_000)
  return timeout(5)
}
Object.assign(globalThis, {
  document: { querySelector: () => null, createElement: () => ({}) },
  window: { location: new URL('https://device.test/') },
  fetch: async (url: string, options: RequestInit) => {
    assert.equal(new URL(url).pathname, '/api/config')
    calls.push(options.method ?? 'GET')
    const signal = options.signal
    assert.ok(signal, 'Configuration requests must carry an abort signal')
    if (!options.method) assert.equal(options.cache, 'no-store')
    // Fetch can return headers before the deadline and abort during body parsing.
    return {
      ok: true,
      json: () => new Promise((_, reject) => {
        signal.addEventListener('abort', () => reject(new DOMException('body aborted', 'AbortError')), { once: true })
      }),
    }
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

  const result = await saveDisplayConfig(video, { ...ops, save: api.saveConfig })
  assert.equal(result.status, 'not-applied')
  assert.deepEqual(calls.splice(0), ['suspend', 'load', 'PUT', 'load', 'resume'])

  await assert.rejects(api.patchConfig('video.codec', video.codec), timedOut)
  assert.deepEqual(calls.splice(0), ['PATCH'])
} finally {
  AbortSignal.timeout = timeout
  await server.close()
}
