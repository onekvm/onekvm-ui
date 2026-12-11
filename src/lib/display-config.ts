export async function saveDisplayConfig<Config extends { video: { codec: string } }, Response>(
  video: Config['video'],
  ops: {
    load: () => Promise<Config>
    save: (config: Config) => Promise<Response>
    consoleMode?: string
    suspendMjpeg: () => () => void
    reconnect: () => Promise<void>
  },
) {
  // The embedded window leaves the console mounted. Close its multipart
  // request before either configuration request can queue behind the stream.
  const resume = ops.consoleMode === 'mjpeg' && video.codec !== 'mjpeg'
    ? ops.suspendMjpeg()
    : undefined
  try {
    const current = await ops.load()
    const config = { ...current, video }
    const response = await ops.save(config)
    if (ops.consoleMode && current.video.codec !== video.codec) await ops.reconnect()
    return { config, response }
  } finally {
    resume?.()
  }
}
