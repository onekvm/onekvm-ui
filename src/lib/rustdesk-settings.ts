import type { ExtensionSettingValue } from '../api/client'

function isLoopback(address: unknown): boolean {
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
  if (!draft.service_enabled) return
  if (!draft.access_control_enabled) {
    if (!isLoopback(draft.listen_address) || draft.use_official_id_server ||
        String(draft.rendezvous_server ?? '').trim() || String(draft.relay_server ?? '').trim()) {
      return 'authentication'
    }
    return
  }
  if (keepStoredPassword) return
  const password = typeof draft.password === 'string' ? draft.password : ''
  const length = new TextEncoder().encode(password).length
  if (!password.trim() || length < 6 || length > 64) return 'password'
}
