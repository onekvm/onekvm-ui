import { scaledFrameArea, type FrameArea } from './frame-area.ts'

export interface ConsoleFrame {
  readonly blob: Blob
  readonly width: number
  readonly height: number
}

type FrameProvider = (raw: boolean) => Promise<ConsoleFrame>
let provider: FrameProvider | undefined
let selectionTarget: (() => HTMLElement | null) | undefined

/** The mounted console owns its media elements; extensions never query the DOM. */
export function registerConsoleFrameProvider(value: FrameProvider, target?: () => HTMLElement | null): () => void {
  provider = value
  selectionTarget = target
  return () => { if (provider === value) { provider = undefined; selectionTarget = undefined } }
}

async function capture(raw: boolean): Promise<ConsoleFrame> {
  const current = provider
  if (!current) throw new Error('CONSOLE_FRAME_UNAVAILABLE')
  const frame = await current(raw)
  if (current !== provider) throw new Error('CONSOLE_FRAME_UNAVAILABLE')
  return frame
}

export const captureConsoleFrame = () => capture(false)
export const captureRawConsoleFrame = () => capture(true)

/** Capture native pixels, independent of the console's CSS fit, zoom or rotation. */
export function encodeConsoleFrame(source: HTMLVideoElement | HTMLCanvasElement, area?: FrameArea | null): Promise<ConsoleFrame> {
  const fullWidth = source instanceof HTMLVideoElement ? source.videoWidth : source.width
  const fullHeight = source instanceof HTMLVideoElement ? source.videoHeight : source.height
  if (!fullWidth || !fullHeight || (source instanceof HTMLVideoElement && source.readyState < 2)) {
    return Promise.reject(new Error('CONSOLE_FRAME_UNAVAILABLE'))
  }
  const rect = scaledFrameArea(area, fullWidth, fullHeight)
  const width = rect?.width ?? fullWidth
  const height = rect?.height ?? fullHeight
  const target = document.createElement('canvas')
  target.width = width
  target.height = height
  const context = target.getContext('2d', { alpha: false })
  if (!context) return Promise.reject(new Error('CONSOLE_FRAME_UNAVAILABLE'))
  context.drawImage(source, rect?.x ?? 0, rect?.y ?? 0, width, height, 0, 0, width, height)
  return new Promise((resolve, reject) => target.toBlob(blob => {
    if (blob) resolve({ blob, width, height })
    else reject(new Error('CONSOLE_FRAME_UNAVAILABLE'))
  }, 'image/png'))
}

/** A scoped overlay stays below the console toolbar, including in fullscreen. */
export async function captureConsoleSelectionFrame() {
  const current = provider
  const target = selectionTarget?.()
  if (!target?.isConnected) throw new Error('CONSOLE_FRAME_UNAVAILABLE')
  const frame = await captureConsoleFrame()
  if (current !== provider || target !== selectionTarget?.() || !target.isConnected) throw new Error('CONSOLE_FRAME_UNAVAILABLE')
  return { frame, target }
}
