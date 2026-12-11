import type { OneKVMConfig } from '../api/client'

type Video = OneKVMConfig['video']
export type DisplayConfigEntry = [key: string, value: string | number | boolean]
export type DisplayConfigCheck =
  | { status: 'applied' | 'not-applied'; config: OneKVMConfig }
  | { status: 'unknown'; config?: never }
export type CheckDisplayConfig = () => Promise<DisplayConfigCheck>
type LoadConfig = () => Promise<OneKVMConfig>

export function normalizeDisplayVideo(video: Video): Video {
  return {
    ...video,
    mjpeg: { ...video.mjpeg, frame_detect: video.mjpeg?.frame_detect ?? false },
    h26x: {
      ...video.h26x,
      gop: video.h26x?.gop ?? 0,
      bitrate_kbps: video.h26x?.bitrate_kbps ?? 0,
      initial_qp: video.h26x?.initial_qp ?? 0,
      min_qp: video.h26x?.min_qp ?? 0,
      max_qp: video.h26x?.max_qp ?? 0,
    },
  }
}

function isConfigTimeout(error: unknown) {
  return error instanceof DOMException && error.name === 'TimeoutError'
}

function matchesFields(actual: unknown, expected: unknown): boolean {
  if (expected !== null && typeof expected === 'object') {
    return actual !== null && typeof actual === 'object' &&
      Object.entries(expected).every(([key, value]) =>
        value === undefined || matchesFields((actual as Record<string, unknown>)[key], value))
  }
  return actual === expected
}

async function checkDisplayConfig(load: LoadConfig, matches: (video: Video) => boolean): Promise<DisplayConfigCheck> {
  try {
    const config = await load()
    if (typeof config?.video?.codec !== 'string') return { status: 'unknown' }
    const video = normalizeDisplayVideo(config.video)
    return {
      status: matches({ ...video, color_range: video.color_range ?? 'auto' }) ? 'applied' : 'not-applied',
      config: { ...config, video },
    }
  } catch {
    return { status: 'unknown' }
  }
}

function matchesEntry(video: Video, [key, expected]: DisplayConfigEntry) {
  const actual = key.split('.').reduce<unknown>((value, part) =>
    (value as Record<string, unknown> | undefined)?.[part], { video })
  return actual === expected
}

export function checkDisplayConfigEntries(load: LoadConfig, entries: DisplayConfigEntry[]) {
  return checkDisplayConfig(load, (video) => entries.every((entry) => matchesEntry(video, entry)))
}

export async function patchDisplayConfig(
  entries: DisplayConfigEntry[],
  patch: (key: string, value: string) => Promise<unknown>,
  load: LoadConfig,
): Promise<DisplayConfigCheck | undefined> {
  let checked: DisplayConfigCheck | undefined
  for (const entry of entries) {
    try {
      await patch(entry[0], String(entry[1]))
    } catch (error) {
      if (!isConfigTimeout(error)) throw error
      checked = await checkDisplayConfigEntries(load, entries)
      // Only continue the batch if the timed-out write is visible on the device.
      if (checked.status !== 'not-applied' || !matchesEntry(checked.config.video, entry)) return checked
    }
  }
  if (checked) return checkDisplayConfigEntries(load, entries)
}

export async function saveDisplayConfig<Response>(
  video: Video,
  ops: {
    load: LoadConfig
    save: (config: OneKVMConfig) => Promise<Response>
    consoleMode?: string
    suspendMjpeg: () => () => void
    reconnect: () => Promise<void>
  },
) {
  // The embedded window leaves the console mounted. Close its multipart
  // request while configuration requests could queue behind the stream.
  const suspend = () => ops.consoleMode === 'mjpeg' && video.codec !== 'mjpeg'
    ? ops.suspendMjpeg()
    : undefined
  async function withMjpegSuspended<T>(request: () => Promise<T>) {
    const resume = suspend()
    try {
      return await request()
    } finally {
      resume?.()
    }
  }

  let currentCodec: string
  async function reconnect(config?: OneKVMConfig) {
    const codec = config?.video.codec
    if (ops.consoleMode && codec && codec !== currentCodec) {
      currentCodec = codec
      await ops.reconnect()
    }
  }

  const result = await withMjpegSuspended(async () => {
    const current = await ops.load()
    currentCodec = current.video.codec
    const config = { ...current, video }
    try {
      return { status: 'saved' as const, config, response: await ops.save(config) }
    } catch (error) {
      if (!isConfigTimeout(error)) throw error
      const read = () => checkDisplayConfig(ops.load, (actual) => matchesFields(actual, video))
      const check = async () => {
        const result = await withMjpegSuspended(read)
        await reconnect(result.config)
        return result
      }
      return { ...await read(), check }
    }
  })
  await reconnect(result.config)
  return result
}
