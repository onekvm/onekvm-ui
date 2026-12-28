import type { ExtensionLocalizedText, ExtensionSettingValue, ExtensionStatus } from '../api/client'

type Settings = Record<string, ExtensionSettingValue>
type Detail = Pick<ExtensionStatus, 'settings_schema' | 'settings' | 'secrets_configured' | 'contributions'>

// A web.service-access contribution refers to a data file in this plugin's web directory.
interface AccessDocument {
  address: string
  remote?: string[]
  authentication: string
  password: string
  minimumBytes: number
  addressNotice?: ExtensionLocalizedText
  requireAuthentication: ExtensionLocalizedText
  requirePassword: ExtensionLocalizedText
}

export type ServiceAccess = AccessDocument & { maximumBytes: number }

function translated(text: ExtensionLocalizedText) {
  return text && typeof text.default === 'string' && Object.values(text).every(
    value => typeof value === 'string' && value.trim() && value.length <= 512,
  )
}

export async function loadServiceAccess(
  detail: Detail,
  read: (path: string) => Promise<unknown>,
): Promise<ServiceAccess | undefined> {
  const declarations = detail.contributions?.filter(item => item.point === 'web.service-access') || []
  if (!declarations.length) return
  const [{ id, version }] = declarations
  if (declarations.length !== 1 || version !== 1 || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(id)) {
    throw new Error('Invalid service access contribution')
  }
  const doc = await read(`web/${id}.json`) as AccessDocument
  const fields = detail.settings_schema.properties
  const field = (key: string) => typeof key === 'string' && Object.prototype.hasOwnProperty.call(fields, key)
    ? fields[key] : undefined
  const secret = field(doc?.password)
  const max = secret?.maxLength
  if (fields.service_enabled?.type !== 'boolean' || fields.service_enabled.readOnly ||
      field(doc?.address)?.format !== 'network-address' ||
      field(doc.authentication)?.type !== 'boolean' || doc.authentication === 'service_enabled' ||
      secret?.format !== 'password' || !max || !Number.isInteger(max) ||
      !Number.isInteger(doc.minimumBytes) || doc.minimumBytes < 1 || doc.minimumBytes > max ||
      (doc.remote !== undefined && (!Array.isArray(doc.remote) || doc.remote.some(key => {
        const prop = field(key)
        return !prop || (prop.type !== 'boolean' && prop.type !== 'string') || prop.format === 'password'
      }))) ||
      !translated(doc.requireAuthentication) || !translated(doc.requirePassword) ||
      (doc.addressNotice !== undefined && !translated(doc.addressNotice))) {
    throw new Error('Invalid service access settings')
  }
  return { ...doc, maximumBytes: max }
}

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

function hasText(value: ExtensionSettingValue | undefined) {
  return typeof value === 'string' && /\P{White_Space}/u.test(value)
}

export function passwordRequired(policy: ServiceAccess, values: Settings) {
  return values.service_enabled === true && values[policy.authentication] !== false
}

export function accessWarning(
  policy: ServiceAccess | undefined,
  values: Settings,
  configured: string[] = [],
  touched: Record<string, boolean> = {},
): ExtensionLocalizedText | undefined {
  if (!policy) return
  if (values.service_enabled && values[policy.authentication] === false &&
      (!isLoopback(values[policy.address]) ||
       policy.remote?.some(key => values[key] === true || hasText(values[key])))) {
    return policy.requireAuthentication
  }
  const key = policy.password
  if (configured.includes(`/${key}`) && !touched[key]) return
  // A replacement will be redacted on the next read. Check it even when the service is off.
  const value = values[key]
  if (!value) return passwordRequired(policy, values) ? policy.requirePassword : undefined
  const length = new TextEncoder().encode(String(value)).length
  if (!hasText(value) || length < policy.minimumBytes || length > policy.maximumBytes) {
    return policy.requirePassword
  }
}

export function activationWarning(
  policy: ServiceAccess | undefined,
  detail: Detail,
  action: 'start' | 'restart' | 'enable',
) {
  // Only an explicit service start or restart turns on the host's service switch.
  const values = action === 'enable' ? detail.settings : { ...detail.settings, service_enabled: true }
  return accessWarning(policy, values, detail.secrets_configured)
}
