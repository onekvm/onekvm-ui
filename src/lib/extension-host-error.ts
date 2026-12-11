const HOST_PREFIX = new RegExp(`^(?:(?:${[
  'onekvm-extension(?:-host|-helper|-manager)?',
  'extension host(?: unavailable)?',
  'write extension host request',
  'decode extension host response',
  'execute action',
  'run controller',
  'ensure process',
  'remove process',
  'remove all processes',
  'restart process',
  'list processes',
  'controller action [\\w-]+/[\\w.-]*',
].join('|')}):\\s*)+`)
const LOCALIZED_ERROR = 'localized-error: '
const ERROR_CODE_PREFIX = /^extension-error:\s*/
const HTTP_STATUS = /^HTTP ([1-5]\d{2})$/i

type Translate = (path: string, fallback: string) => string

export function hasExtensionHostErrorPrefix(error: unknown) {
  return error instanceof Error && error.message.split(/\r?\n/).some(line => {
    const text = line.trim()
    return HOST_PREFIX.test(text) || text.startsWith(LOCALIZED_ERROR) || ERROR_CODE_PREFIX.test(text)
  })
}

export function extensionHostErrorText(
  error: unknown,
  translate: Translate,
  pluginName: (id: string) => string = (id) => id,
): string {
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : ''
  const status = error && typeof error === 'object' && 'status' in error ? error.status : undefined
  const lines = raw.split(/\r?\n/).map(line => line.trim().replace(HOST_PREFIX, '')).filter(Boolean)
  const t = (key: string, fallback: string) => translate('settings.plugins.' + key, fallback)
  const withDetail = (summary: string, detail: string) =>
    fill(t('operationFailureDetails', '{summary} {detail}'), { summary, detail })

  for (const text of lines) {
    if (text.startsWith(LOCALIZED_ERROR)) {
      const message = text.slice(LOCALIZED_ERROR.length).trim().replace(HOST_PREFIX, '')
      if (message) return message
    }
    if (/^(?:extension-error: media-library-too-large|media_assets exceeds its maximum length|setting media_assets: exceeds maxLength \d+)$/.test(text))
      return t('mediaLibraryTooLarge', 'The media library is too large. Delete some media and save again.')
    if (/^(?:extension-error: invalid-media-settings|media_assets must be a string|setting media_assets: must be a string)$/.test(text))
      return t('invalidMediaSettings', 'The media settings are invalid. Reload the page and save again.')
  }

  if (status === 403 || lines.some(text => /^(?:permission denied|HTTP 403)$/i.test(text)))
    return t('operationForbidden', 'You do not have permission for this plugin operation. Use an account with permission or ask an administrator.')
  if (status === 413 || lines.some(text => /^(?:HTTP 413|extension request is too large|request body is too large)$/i.test(text)))
    return t('requestTooLarge', 'The request is too large. Reduce the amount of data or choose a smaller file and try again.')

  for (const text of lines) {
    const space = text.match(/extension installation requires (\d+) free bytes on \S+ \(available: (\d+)\)/)
    if (space) return fill(t('installationSpaceRequired', 'There is not enough free storage to install the plugin. Free up space and try again. Required: {required} bytes. Available: {available} bytes.'), {
      required: space[1], available: space[2],
    })
    if (/no space left on device|not enough free (?:disk )?space/i.test(text))
      return t('operationStorageFull', 'There is not enough free storage for this plugin operation. Free up space and try again.')
    if (text === 'runtime images require a publisher-signed IPKS or a signed feed')
      return t('runtimeImageNeedsSignature', 'This plugin needs a signed package. Choose a publisher-signed IPKS or install from a signed source.')

    const transient = text.match(/^StartTransientUnit failed \((-?\d+)\)$/)
    if (transient) {
      return fill(t('startRejected', 'The plugin could not be started. The system rejected the service setup (error {code}).'), { code: transient[1] })
    }
    const exited = text.match(/^extension ([a-z0-9][a-z0-9-]{1,62}) exited during startup$/)
    if (exited) {
      return fill(t('exitedDuringStartup', '{name} exited immediately after starting and is not running.'), { name: pluginName(exited[1]) })
    }

    const validation = validationReason(text, t)
    if (validation !== undefined) {
      const summary = t('operationInvalidSettings', 'The plugin settings are invalid. Check the settings and save again.')
      return validation ? withDetail(summary, validation) : summary
    }
  }

  const generic = t('operationFailed', 'The plugin could not complete the operation.')
  const reason = lines.filter(line => line !== LOCALIZED_ERROR.trim() && !HTTP_STATUS.test(line)).at(-1)
    ?.replace(ERROR_CODE_PREFIX, '')
  if (reason) return withDetail(generic, fill(t('operationFailureReason', 'Reason: {reason}'), { reason }))
  const code = lines.at(-1)?.match(HTTP_STATUS)?.[1] ??
    (typeof status === 'number' && HTTP_STATUS.test(`HTTP ${status}`) ? String(status) : undefined)
  return code
    ? fill(t('operationFailedWithStatus', 'The plugin could not complete the operation (HTTP {status}).'), { status: code })
    : generic
}

function validationReason(text: string, t: Translate): string | undefined {
  if (/\btcp and udp proxies require remote_port\b/i.test(text))
    return t('proxyRemotePortRequired', 'Set a remote port for TCP and UDP proxies.')
  if (/\binvalid EasyTier peer URI\b/i.test(text))
    return t('invalidEasyTierPeer', 'Check the EasyTier peer address.')
  const missing = text.match(/^(?:([\w.-]+) is required|required setting "([\w.-]+)" is missing)$/)
  if (missing) return fill(t('validationRequired', 'Enter a value for {field}.'), { field: missing[1] ?? missing[2] })
  const conditional = text.match(/^setting ([\w.-]+) is required by ([\w.-]+)$/)
  if (conditional) return fill(t('validationRequiredBy', 'Enter a value for {field}, which is required by {dependency}.'), {
    field: conditional[1], dependency: conditional[2],
  })
  const unknown = text.match(/^unknown setting "?([\w.-]+)"?$/i)
  if (unknown) return fill(t('validationUnknown', 'The setting {field} is unavailable.'), { field: unknown[1] })
  const bound = text.match(/^setting ([\w.-]+): (exceeds maxLength|must be at least|must be at most) (-?\d+(?:\.\d+)?)$/)
  if (bound) {
    const messages = {
      'exceeds maxLength': ['validationLengthLimit', 'Shorten {field} to fit the length limit of {limit}.'],
      'must be at least': ['validationLowerLimit', 'Set {field} to {limit} or more.'],
      'must be at most': ['validationUpperLimit', 'Set {field} to {limit} or less.'],
    } as const
    const [key, fallback] = messages[bound[2] as keyof typeof messages]
    return fill(t(key, fallback), { field: bound[1], limit: bound[3] })
  }
  const rule = text.match(/^(?:setting ([\w.-]+):|([\w.-]+)) (is read-only|must be a boolean|must be a string|must be a number|must be an integer|must be one of the declared enum values|exceeds its maximum length|is too small|is too large)$/)
  if (rule) {
    const messages = {
      'is read-only': ['validationReadOnly', 'The setting {field} is read-only.'],
      'must be a boolean': ['validationBoolean', 'Choose on or off for {field}.'],
      'must be a string': ['validationString', 'Enter text for {field}.'],
      'must be a number': ['validationNumber', 'Enter a number for {field}.'],
      'must be an integer': ['validationInteger', 'Enter a whole number for {field}.'],
      'must be one of the declared enum values': ['validationChoice', 'Choose one of the available values for {field}.'],
      'exceeds its maximum length': ['validationMaximumLength', 'Shorten the value for {field}.'],
      'is too small': ['validationMinimum', 'Increase the value for {field}.'],
      'is too large': ['validationMaximum', 'Lower the value for {field}.'],
    } as const
    const [key, fallback] = messages[rule[3] as keyof typeof messages]
    return fill(t(key, fallback), { field: rule[1] ?? rule[2] })
  }
  if (text === 'settings must be an object') return ''
  const invalid = text.match(/^(?:invalid (?:legacy )?(?:extension )?(?:settings|configuration)(?: for [\w.-]+)?|(?:settings|configuration) validation failed)(?:\s*:\s*(.+))?$/i)
  if (invalid) {
    const detail = invalid[1]
    return detail ? validationReason(detail, t) ?? fill(t('operationFailureReason', 'Reason: {reason}'), { reason: detail }) : ''
  }
  return undefined
}

function fill(template: string, values: Record<string, string>) {
  return template.replace(/\{(\w+)\}/g, (placeholder, name) => values[name] ?? placeholder)
}
