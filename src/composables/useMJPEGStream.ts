import { onBeforeUnmount, onMounted, shallowRef, watch, type Ref } from 'vue'

import { createMjpegMultipartParser } from '@/lib/mjpeg-multipart'

const streamSuspensions = shallowRef(0)

export function suspendMjpegStreams() {
  streamSuspensions.value++
  return () => { streamSuspensions.value-- }
}

interface MJPEGStreamCallbacks {
  frame: (source: CanvasImageSource, width: number, height: number) => void
  fps: (value: number) => void
  bitrate: (value: number) => void
  error: (error: Error) => void
}

// Fetching and parsing the multipart stream makes every decoded JPEG visible
// to the UI. A plain <img src="multipart-stream"> only fires load once, so it
// cannot provide a real presented-frame FPS measurement.
export function useMJPEGStream(
  enabled: Readonly<Ref<boolean>>,
  streamURL: Readonly<Ref<string>>,
  callbacks: MJPEGStreamCallbacks,
) {
  let controller: AbortController | undefined
  let queuedFrame: Uint8Array | undefined
  let decoding = false
  let generation = 0
  let mounted = false
  let presentedFrames = 0
  let previousFrames = 0
  let receivedBytes = 0
  let previousBytes = 0
  let previousSample = 0
  let lastFrame = 0
  let sampleTimer = 0

  const decodeFrame = async (frame: Uint8Array) => {
    const blob = new Blob([Uint8Array.from(frame)], { type: 'image/jpeg' })
    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(blob)
      return {
        source: bitmap as CanvasImageSource,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close(),
      }
    }

    const objectURL = URL.createObjectURL(blob)
    const image = new Image()
    try {
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve()
        image.onerror = () => reject(new Error('Unable to decode MJPEG frame'))
        image.src = objectURL
      })
      return {
        source: image as CanvasImageSource,
        width: image.naturalWidth,
        height: image.naturalHeight,
        release: () => URL.revokeObjectURL(objectURL),
      }
    } catch (error) {
      URL.revokeObjectURL(objectURL)
      throw error
    }
  }

  const showFrame = async (frame: Uint8Array, activeGeneration: number) => {
    decoding = true
    let decoded: Awaited<ReturnType<typeof decodeFrame>> | undefined
    try {
      decoded = await decodeFrame(frame)
      if (!mounted || !enabled.value || generation !== activeGeneration) return
      callbacks.frame(decoded.source, decoded.width, decoded.height)
      presentedFrames += 1
      lastFrame = performance.now()
    } catch (error) {
      if (generation === activeGeneration && !controller?.signal.aborted) {
        controller?.abort()
        callbacks.error(error instanceof Error ? error : new Error(String(error)))
      }
    } finally {
      decoded?.release()
      if (generation !== activeGeneration) return
      decoding = false
      const next = queuedFrame
      queuedFrame = undefined
      if (next && !controller?.signal.aborted) void showFrame(next, activeGeneration)
    }
  }

  const acceptFrame = (frame: Uint8Array) => {
    receivedBytes += frame.byteLength
    if (decoding) {
      // Keep latency bounded: when decoding is slower than the stream, retain
      // only the newest complete JPEG instead of building a stale frame queue.
      queuedFrame = frame
      return
    }
    void showFrame(frame, generation)
  }

  const stop = () => {
    generation += 1
    controller?.abort()
    controller = undefined
    queuedFrame = undefined
    decoding = false
  }

  const readStream = async (signal: AbortSignal) => {
    const response = await fetch(streamURL.value, {
      cache: 'no-store',
      credentials: 'same-origin',
      signal,
    })
    if (!response.ok || !response.body) {
      throw new Error(`MJPEG stream returned HTTP ${response.status}`)
    }
    const reader = response.body.getReader()
    const parse = createMjpegMultipartParser(acceptFrame)

    while (!signal.aborted) {
      const { done, value } = await reader.read()
      if (done) throw new Error('MJPEG stream closed')
      parse(value)
    }
  }

  const start = () => {
    stop()
    presentedFrames = 0
    previousFrames = 0
    receivedBytes = 0
    previousBytes = 0
    previousSample = performance.now()
    lastFrame = 0
    callbacks.fps(0)
    callbacks.bitrate(0)
    if (!mounted || !enabled.value || streamSuspensions.value) return
    const active = new AbortController()
    controller = active
    void readStream(active.signal).catch((error: unknown) => {
      if (active.signal.aborted || controller !== active) return
      callbacks.error(error instanceof Error ? error : new Error(String(error)))
    })
  }

  const sample = () => {
    if (!enabled.value) return
    const now = performance.now()
    const elapsed = now - previousSample
    const stalled = !lastFrame || now - lastFrame > 1_500
    const fps = elapsed > 0 && !stalled
      ? Math.max(0, Math.round(((presentedFrames - previousFrames) * 1_000) / elapsed))
      : 0
    const bitrate = elapsed > 0
      ? Math.max(0, Math.round(((receivedBytes - previousBytes) * 8) / elapsed))
      : 0
    previousFrames = presentedFrames
    previousBytes = receivedBytes
    previousSample = now
    callbacks.fps(fps)
    callbacks.bitrate(bitrate)
  }

  watch([enabled, streamURL], start, { flush: 'post' })
  watch(() => streamSuspensions.value > 0, (suspended) => {
    if (suspended) stop()
    else start()
  }, { flush: 'sync' })
  onMounted(() => {
    mounted = true
    sampleTimer = window.setInterval(sample, 1_000)
    start()
  })
  onBeforeUnmount(() => {
    mounted = false
    window.clearInterval(sampleTimer)
    stop()
  })

  return { restart: start }
}
