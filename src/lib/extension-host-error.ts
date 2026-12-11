const HOST_PREFIX = /^(?:(?:onekvm-extension-host|onekvm-extension):\s*)+/
// The extension has already selected user-facing text in the page language.
const LOCALIZED_ERROR = 'localized-error: '

export function extensionHostErrorText(
  raw: string,
  translate: (path: string, fallback: string) => string,
  pluginName: (id: string) => string = (id) => id,
): string {
  for (const line of raw.split(/\r?\n/)) {
    const text = line.trim().replace(HOST_PREFIX, '')
    if (text.startsWith(LOCALIZED_ERROR)) {
      const message = text.slice(LOCALIZED_ERROR.length).trim().replace(HOST_PREFIX, '')
      if (message) return message
    }
    const transient = text.match(/^StartTransientUnit failed \((-?\d+)\)$/)
    if (transient) {
      return fill(translate(
        'settings.plugins.startRejected',
        'The plugin could not be started. The system rejected the service setup (error {code}).',
      ), { code: transient[1] })
    }
    const exited = text.match(/^extension ([a-z0-9][a-z0-9-]{1,62}) exited during startup$/)
    if (exited) {
      return fill(translate(
        'settings.plugins.exitedDuringStartup',
        '{name} exited immediately after starting and is not running.',
      ), { name: pluginName(exited[1]) })
    }
  }
  if (/^HTTP 413$/.test(raw.trim()))
    return translate('settings.plugins.requestTooLarge', 'The plugin could not save the changes. The request is too large.')
  return translate('settings.plugins.operationFailed', 'The plugin could not complete the operation. Please try again.')
}

function fill(template: string, values: Record<string, string>) {
  return Object.entries(values).reduce(
    (result, [name, value]) => result.split(`{${name}}`).join(value),
    template,
  )
}
