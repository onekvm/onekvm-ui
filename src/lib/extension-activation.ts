import {
  api, extensionLocalizedText, extensionPagePath, request,
  type ExtensionStatus, type ExtensionSummary,
} from '@/api/client'
import { currentLanguage, t } from '@/i18n/runtime'
import { activationWarning, loadServiceAccess } from './extension-service-access'

export async function serviceAccessFor(detail: ExtensionStatus) {
  try {
    return await loadServiceAccess(detail, path => {
      const url = extensionPagePath(detail, path)
      if (!url) throw new Error('Missing plugin version')
      return request(url, { cache: 'no-store' })
    })
  } catch {
    throw new Error('localized-error: ' + t(
      'settings.plugins.accessCheckFailed',
      'Could not check the service access settings. Reload the page and try again.',
    ))
  }
}

// Catalog summaries omit contributions. Only request the current settings on an
// explicit activation, never while rendering the list or stopping a service.
export async function checkExtensionActivation(
  plugin: ExtensionSummary | ExtensionStatus,
  action: 'enable' | 'start' | 'restart',
) {
  if (plugin.system) return
  if ('settings_schema' in plugin) {
    if (!plugin.contributions?.some(item => item.point === 'web.service-access')) return
  } else if (!plugin.has_page || !plugin.has_settings) return
  const detail = await api.getExtension(plugin.id)
  const policy = await serviceAccessFor(detail)
  const warning = activationWarning(policy, detail, action)
  if (warning) return extensionLocalizedText(warning, currentLanguage.value, warning.default)
}
