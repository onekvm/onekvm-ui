import assert from 'node:assert/strict'
import { captureConsoleFrame, captureRawConsoleFrame, registerConsoleFrameProvider, encodeConsoleFrame, captureConsoleSelectionFrame } from '../src/lib/console-frame.ts'
import { centeredFrameArea, detectFrameArea } from '../src/lib/frame-area.ts'

await assert.rejects(captureConsoleFrame, /CONSOLE_FRAME_UNAVAILABLE/)
const frame = { blob: new Blob(['png']), width: 1920, height: 1080 }
const old = registerConsoleFrameProvider(async () => frame)
const remove = registerConsoleFrameProvider(async () => frame)
old()
assert.equal(await captureConsoleFrame(), frame, 'old unmount must preserve a newer console')
remove()
await assert.rejects(captureConsoleFrame, /CONSOLE_FRAME_UNAVAILABLE/)
let resolve!: (value: typeof frame) => void
const unregister = registerConsoleFrameProvider(() => new Promise(r => { resolve = r }))
const pending = captureConsoleFrame()
unregister()
resolve(frame)
await assert.rejects(pending, /CONSOLE_FRAME_UNAVAILABLE/, 'do not expose frames from a removed console')

class Video { videoWidth = 1920; videoHeight = 1080; readyState = 1 }
Object.assign(globalThis, { HTMLVideoElement: Video })
await assert.rejects(encodeConsoleFrame(new Video() as unknown as HTMLVideoElement), /CONSOLE_FRAME_UNAVAILABLE/)
console.log('console frame lifetime and no-frame handling: passed')

const target = { isConnected: true } as HTMLElement
const otherTarget = { isConnected: true } as HTMLElement
let currentTarget = target
const clearSelection = registerConsoleFrameProvider(async () => frame, () => currentTarget)
assert.deepEqual(await captureConsoleSelectionFrame(), { frame, target })
currentTarget = otherTarget
assert.equal((await captureConsoleSelectionFrame()).target, otherTarget)
// Detached targets must never receive a selection overlay.
Object.defineProperty(otherTarget, 'isConnected', { value: false })
await assert.rejects(captureConsoleSelectionFrame, /CONSOLE_FRAME_UNAVAILABLE/)
clearSelection()
const release = registerConsoleFrameProvider(() => new Promise(r => { resolve = r }), () => target)
const selecting = captureConsoleSelectionFrame()
release()
resolve(frame)
await assert.rejects(selecting, /CONSOLE_FRAME_UNAVAILABLE/)
console.log('console selection target ownership and lifetime: passed')

const crop = centeredFrameArea(1920, 1080, 4 / 3)
const calls: number[][] = []
Object.assign(globalThis, { document: { createElement: () => ({
  getContext: () => ({drawImage: (_source: unknown, ...args: number[]) => calls.push(args)}),
  toBlob: (done: (b: Blob) => void) => done(new Blob()),
}) } })
const source = Object.assign(new Video(), { readyState: 4 }) as unknown as HTMLVideoElement
const detach = registerConsoleFrameProvider(raw => encodeConsoleFrame(source, raw ? null : crop))
assert.equal((await captureConsoleFrame()).width, 1440)
assert.equal((await captureRawConsoleFrame()).width, 1920)
assert.deepEqual(calls[0], [240, 0, 1440, 1080, 0, 0, 1440, 1080])
detach()

const pixels = new Uint8ClampedArray(96 * 72 * 4)
assert.equal(detectFrameArea(pixels, 96, 72, 'vertical'), null)
for (let y = 12; y < 60; y++) pixels.fill(180, y * 96 * 4, (y + 1) * 96 * 4)
assert.deepEqual(detectFrameArea(pixels, 96, 72, 'vertical'), { frame_width: 96, frame_height: 72, x: 0, y: 12, width: 96, height: 48 })
assert.equal(detectFrameArea(pixels, 96, 72, 'horizontal'), null)
