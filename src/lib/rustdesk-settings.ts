import type { ExtensionSettingValue, ExtensionStatus } from '../api/client'

export function isLoopback(address: unknown): boolean {
  if (typeof address !== 'string') return false
  if (address.includes(':') && /^[0-9a-f:]+$/i.test(address)) {
    try {
      return new URL(`http://[${address}]/`).hostname === '[::1]'
    } catch {
      return false
    }
  }
  const octets = address.split('.')
  return octets.length === 4 && octets[0] === '127' &&
    octets.every(part => /^(0|[1-9][0-9]{0,2})$/.test(part) && Number(part) < 256)
}

export function rustdeskAccessError(
  draft: Record<string, ExtensionSettingValue>,
  keepStoredPassword: boolean,
): 'authentication' | 'password' | undefined {
  const requirePassword = draft.access_control_enabled !== false
  if (draft.service_enabled && !requirePassword &&
      (!isLoopback(draft.listen_address) || draft.use_official_id_server ||
        hasText(draft.rendezvous_server) || hasText(draft.relay_server))) {
    return 'authentication'
  }
  // A new password is redacted on the next read. Validate it before storing
  // it, even when the user is configuring access with the service stopped.
  const password = typeof draft.password === 'string' ? draft.password : ''
  if (keepStoredPassword) return
  if (!password) return draft.service_enabled && requirePassword ? 'password' : undefined
  const length = new TextEncoder().encode(password).length
  if (!hasText(password) || length < 6 || length > 64) return 'password'
}

// Match Rust str::trim, including the Unicode next-line character.
function hasText(value: ExtensionSettingValue | undefined): boolean {
  return /\P{White_Space}/u.test(String(value ?? ''))
}

export function rustdeskActivationError(
  status: Pick<ExtensionStatus, 'settings' | 'secrets_configured'>,
  action: 'start' | 'restart' | 'enable',
) {
  // Enabling the plugin alone preserves its service switch. Start turns it on.
  const settings = action === 'enable' ? status.settings : { ...status.settings, service_enabled: true }
  return rustdeskAccessError(settings, status.secrets_configured?.includes('/password') === true)
}

export function rustdeskAccessMessage(
  reason: ReturnType<typeof rustdeskAccessError>,
  t: (key: string, fallback: string) => string,
) {
  if (reason === 'authentication') return t('settings.plugins.rustdeskRequireAuth', 'Turn on Require password for remote RustDesk access.')
  if (reason === 'password') return t('settings.plugins.rustdeskPasswordLength', 'Enter a non-blank RustDesk password of 6–64 bytes.')
  return ''
}
