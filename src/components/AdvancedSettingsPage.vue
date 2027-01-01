<script setup lang="ts">
import { systemUpdateErrorText } from '@/lib/system-update-error'
import SystemUpdateError from './SystemUpdateError.vue'
import { useAsyncDialog } from '@/composables/useAsyncDialog'
import { suspendMjpegStreams } from '@/composables/useMJPEGStream'
import { useTransport } from '@/composables/useTransport'
import { videoBitrateInRange } from '@/lib/video-bitrate'
import { normalizeDisplayVideo, saveDisplayConfig, type CheckDisplayConfig, type DisplayConfigCheck } from '@/lib/display-config'
import { onekvm } from '@/lib/onekvm'
import { usePanelRequest } from '@/composables/usePanelRequest'
import { computed, defineAsyncComponent, h, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch, type Component } from 'vue'
import {
  ArrowLeft,
  Activity,
  Bell,
  Box,
  Boxes,
  Cable,
  Check,
  ChevronDown,
  CircleUserRound,
  Cloud,
  Clock3,
  Download,
  ExternalLink,
  FileUp,
  BrickWallShield,
  FolderOpen,
  Keyboard,
  LaptopMinimalCheck,
  LifeBuoy,
  ListRestart,
  LoaderCircle,
  LogOut,
  Cpu,
  HardDrive,
  MonitorUp,
  Network,
  Palette,
  Plus,
  RadioTower,
  RefreshCw,
  RotateCcw,
  Save,
  ScrollText,
  ServerCog,
  ShieldCheck,
  Trash2,
  Upload,
	Usb,
  Volume2,
  Wifi,
} from '@/icons'
import { NAlert, NIcon, useMessage, type DropdownOption } from 'naive-ui'

import { useThemeMenu } from '@/composables/useThemeMenu'
import { oneKVMThemeCSSVariables } from '@/theme/model'

import {
  api,
  APIError,
  extensionAssetURL,
  extensionRouteURL,
  extensionTranslation,
  type ExtensionSummary,
  type ExtensionStatus,
  type ConfigSchema,
  type OneKVMConfig,
  type OneKVMStatus,
  type RecoveryNetworkSettings,
	type NetworkApplyStatus,
  type StoragePartitionStatus,
  type SystemTimeStatus,
  type SystemUpdateSlot,
  type SystemOnlineUpdate,
  type SystemUpdateSource,
} from '@/api/client'
import { hasPermission } from '@/build'
import { useAuth } from '@/composables/useAuth'
import { currentLanguage, languageOptions, setLanguage, t } from '@/i18n/runtime'
import { normalizeConsoleSubtitleParts } from '@/lib/console-title'
import { extensionHostErrorText } from '@/lib/extension-host-error'
import { normalizeToolbarIcons } from '@/lib/toolbar-icons'
import { audioConfigPatch, normalizeAudioConfig, type AudioConfig } from '@/lib/audio-settings'
import { machineDisplayName, machineIssueURL } from '@/lib/machine'
import { PLUGIN_MARKETPLACE_ID } from '@/lib/cloud-services'
import { loadMarketplaceInstallPackage } from '@/lib/marketplace-install-client'
import { fillMarketplaceTemplate, WIREGUARD_MARKETPLACE_ID, type MarketplaceInstallPackage } from '@/lib/marketplace-install'
import { IP_TUNNELS_MARKETPLACE_ID, networkEnvironmentAvailable, type NetworkEnvironmentId } from '@/lib/network-environment'
import { brandPluginIconUrl, namedPluginIcon } from '@/lib/plugin-icons'
import { DEFAULT_DISCOVERY_URL, configuredStaticAddresses, isNetworkConfigDirty, isNetworkConfigValid, networkConfigSnapshot, networkKindLabel, usesCustomDNS, usesCustomDiscoveryURL, validHostname } from '@/lib/network'
import {
  SETTINGS_APP_QUERY,
  SETTINGS_INDEX,
  cloudSettingsTarget,
  settingsSidebarActive,
  settingsSidebarGroupActive,
  groupSettingsSections,
  isSettingsIndex,
  settingsBackTarget,
  settingsGroupTone,
} from '@/lib/settings-nav'
import { uiProduct } from '@/product'
import { useStorageStatus } from '@/composables/useStorageStatus'
import { useSystemUpdateMonitor } from '@/composables/useSystemUpdateMonitor'
import type { SystemUpdatePreflightState } from '@/composables/useSystemUpdatePreflight'
import { useUploadProgress } from '@/composables/useUploadProgress'
import { statusEvents } from '@/lib/status-events'

import ExtensionLayoutPage from './ExtensionLayoutPage.vue'
import ExtensionServiceRecovery from './ExtensionServiceRecovery.vue'
import ConfigurationTransferPanel from './ConfigurationTransferPanel.vue'
import RecoveryEntryModal from './RecoveryEntryModal.vue'
import ExtensionVuePage from './ExtensionVuePage.vue'
import CloudProvidersPage from './CloudProvidersPage.vue'
import AccountDrawer from './AccountDrawer.vue'
import DNSSettingsForm from './DNSSettingsForm.vue'
import ActiveRoutesPanel from './ActiveRoutesPanel.vue'
import DisplayConfigStatus from './DisplayConfigStatus.vue'
import DisplaySettingsForm from './DisplaySettingsForm.vue'
import AudioSettingsForm from './AudioSettingsForm.vue'
import PersonalizationSettingsForm from './PersonalizationSettingsForm.vue'
import { setMessagePlacement } from '@/composables/useMessagePlacement'
import HostnameSettingsForm from './HostnameSettingsForm.vue'
import DiscoverySettingsForm from './DiscoverySettingsForm.vue'
import MarketplaceInstallDialog from './MarketplaceInstallDialog.vue'
import NetworkInterfaceManager from './NetworkInterfaceManager.vue'
import NetworkSharingSettings from './NetworkSharingSettings.vue'
import ProxySettingsForm from './ProxySettingsForm.vue'
import WebRtcIceSettingsForm from './WebRtcIceSettingsForm.vue'
import ExtensionManager from './ExtensionManager.vue'
import StaticRoutesForm from './StaticRoutesForm.vue'
import SystemUpdateSourceSelector, { type UpdateMethod } from './SystemUpdateSourceSelector.vue'
import SystemUpdatePreflight from './SystemUpdatePreflight.vue'
import SystemUpdateVersions from './SystemUpdateVersions.vue'
import { timezones } from '@/lib/timezones'
import KeyboardShortcutEditor from './KeyboardShortcutEditor.vue'
import USBSettingsForm from './USBSettingsForm.vue'
import AdvancedSettingsLoading from './AdvancedSettingsLoading.vue'
import MediaTransferIndicator from './MediaTransferIndicator.vue'
import { emptyMediaTransfer, type MediaTransferState } from '@/lib/media-transfer'
import DiagnosticsCollectModal from './DiagnosticsCollectModal.vue'
import { pendingDiagnostics } from '@/lib/diagnostics-pending'
import FileManagerPage from './file-manager/FileManagerPage.vue'
import SettingsAppList from './SettingsAppList.vue'
import SystemMemorySpec from './SystemMemorySpec.vue'
import SystemCertificateFingerprint from './SystemCertificateFingerprint.vue'
import SystemUSBADBDebug from './SystemUSBADBDebug.vue'
import SystemSpecBadge from './SystemSpecBadge.vue'

// Keep independent panels out of the initial system overview download.
function lazyPanel<T extends Component>(loader: () => Promise<{ default: T }>) {
  return defineAsyncComponent<T>({
    loader,
    loadingComponent: () => h(AdvancedSettingsLoading, { embedded: true }),
    errorComponent: () => h(NAlert, { type: 'error', showIcon: false }, {
      default: () => t('settings.advancedSettings.panelLoadFailed', 'Could not load these settings. Reload the page and try again.'),
    }),
  })
}

const FirewallSettingsPage = lazyPanel(() => import('./FirewallSettingsPage.vue'))
const ResourceMonitorPage = lazyPanel(() => import('./ResourceMonitorPage.vue'))
const OnlineSessionsPage = lazyPanel(() => import('./OnlineSessionsPage.vue'))
const LogsPage = lazyPanel(() => import('./LogsPage.vue'))
const ServicesPage = lazyPanel(() => import('./ServicesPage.vue'))
const SecuritySettingsPage = lazyPanel(() => import('./SecuritySettingsPage.vue'))
const NotificationSettingsPage = lazyPanel(() => import('./NotificationSettingsPage.vue'))
const TimezoneMap = lazyPanel(() => import('./TimezoneMap.vue'))
const UserManagement = lazyPanel(() => import('./UserManagement.vue'))

type Section = string
const recoveryEntryOpen = shallowRef(false)

type SystemAction = 'factory-reset' | 'reboot' | 'recovery'
type SystemActionStage = 'submitting' | 'waiting' | 'offline' | 'complete' | 'timeout'
type SidebarSection = {
  key: string
  label: string
  icon: Component
  iconURL?: string
  parent?: 'plugins'
  component?: Component
}

function sectionFromRoute(route: string): Section {
  const normalized = route.replace(/^\/+|\/+$/g, '')
  if (!normalized || normalized === SETTINGS_INDEX) return SETTINGS_INDEX
  if (normalized.startsWith('plugins/')) {
    try {
      return `extension:${decodeURIComponent(normalized.slice('plugins/'.length))}`
    } catch {
      return 'plugins'
    }
  }
  if (normalized.startsWith('cloud/')) {
    try {
      return `extension:${decodeURIComponent(normalized.slice('cloud/'.length))}`
    } catch {
      return 'cloud'
    }
  }
  if (uiProduct.settingsSections?.some((item) => item.key === normalized)) return normalized
  return ['display', 'audio', 'personalization', 'network', 'firewall', 'keyboard', 'usb', 'cloud', 'plugins', 'services', 'security', 'notifications', 'logs', 'resources', 'sessions', 'system', 'files', 'users', 'time', 'update'].includes(normalized) ? normalized : 'system'
}

function routeFromSection(value: Section) {
  if (isSettingsIndex(value)) return ''
  if (value.startsWith('extension:')) {
    const id = value.slice('extension:'.length)
    const prefix = extensions.value.find((extension) => extension.id === id)?.kind === 'cloud-provider'
      ? 'cloud'
      : 'plugins'
    return `${prefix}/${encodeURIComponent(id)}`
  }
  return value
}

const props = defineProps<{
  requestCatalog: () => Promise<ExtensionSummary[]>
  embedded?: boolean
  status: OneKVMStatus | null
  route: string
  canChangeVideo: boolean
  videoSessionId: string
  mediaTransfer: MediaTransferState
}>()
const { state: consoleState } = useTransport()
const emit = defineEmits<{ close: []; navigate: [route: string]; 'restore-media-transfer': [] }>()
const fileManagerPage = shallowRef<InstanceType<typeof FileManagerPage> | null>(null)
const fileTransfer = shallowRef(emptyMediaTransfer())

const storagePartitions = computed(() =>
  (storageStatus.value?.storage_partitions || props.status?.system?.storage_partitions || []).filter((partition) => partition.total_bytes > 0),
)
const storagePartitionBytes = computed(() => storagePartitions.value.reduce((total, partition) => total + partition.total_bytes, 0))
const storageCapacityBytes = computed(() =>
  storageStatus.value?.storage_device_bytes || props.status?.system?.storage_device_bytes
  || storagePartitionBytes.value || storageStatus.value?.storage_total_bytes || props.status?.system?.storage_total_bytes || 0,
)
const storageUnallocatedBytes = computed(() => Math.max(0, storageCapacityBytes.value - storagePartitionBytes.value))
const highlightedStoragePartition = ref('')

const dialog = useAsyncDialog()
const message = useMessage()
const { auth, logout, refresh: refreshAuth } = useAuth()
const canManageUsers = computed(() => hasPermission(auth, 'users.manage'))
const canManageSettings = computed(() => hasPermission(auth, 'settings.manage'))
const accountOpen = ref(false)
const section = ref<Section>(sectionFromRoute(props.route))
const lastDetailSection = ref<Section>(isSettingsIndex(section.value) ? 'system' : section.value)
const settingsRoot = shallowRef<HTMLElement | null>(null)
const settingsMain = shallowRef<HTMLElement | null>(null)
let settingsResizeObserver: ResizeObserver | null = null
const mobileSettings = shallowRef(props.embedded ? false : window.matchMedia(SETTINGS_APP_QUERY).matches)
const pageMounted = shallowRef(false)
let settingsAppQuery: MediaQueryList | null = null
const config = ref<OneKVMConfig | null>(null)
const schema = ref<ConfigSchema | null>(null)
const schemaLoaded = shallowRef(false)
const canEditVideo = computed(() => props.embedded
  ? props.canChangeVideo
  : schema.value?.video_settings_writable ?? props.canChangeVideo)
const canSaveDisplay = computed(() => canEditVideo.value && schemaLoaded.value && !!config.value
  && (config.value.video.codec === 'mjpeg'
    || videoBitrateInRange(config.value.video.h26x.bitrate_kbps, schema.value?.video_bitrate_kbps)))
const extensions = ref<ExtensionSummary[]>([])
const extensionDetails = ref<Record<string, ExtensionStatus>>({})
const extensionsLoaded = ref(false)
const extensionsLoading = ref(false)
const extensionLoading = ref(false)
const extensionError = ref('')
// Avoid mounting a second spinner over panels that load their own data.
const loading = ref(sectionNeedsConfig(lastDetailSection.value))
const saving = ref(false)
const pendingDisplayCheck = shallowRef<{ status: 'not-applied' | 'unknown'; check: CheckDisplayConfig }>()
watch(() => config.value?.video, () => {
  if (!saving.value) pendingDisplayCheck.value = undefined
}, { deep: true, flush: 'sync' })
const keyboardShortcutsValid = ref(true)
const usbSettingsValid = ref(true)
const audioSettingsValid = shallowRef(true)
const savedAudio = shallowRef<AudioConfig | null>(null)
const personalizationValid = ref(true)
const personalizationLocalSettings = ref(false)
const keyboardLayoutOptions = computed(() => [
	{ value: 'us', label: t('keyboard.layouts.us', 'English (US)') },
	{ value: 'uk', label: t('keyboard.layouts.uk', 'English (UK)') },
	{ value: 'de', label: t('keyboard.layouts.de', 'German') },
	{ value: 'fr', label: t('keyboard.layouts.fr', 'French') },
	{ value: 'es', label: t('keyboard.layouts.es', 'Spanish') },
	{ value: 'it', label: t('keyboard.layouts.it', 'Italian') },
	{ value: 'ru', label: t('keyboard.layouts.ru', 'Russian') },
	{ value: 'jp', label: t('keyboard.layouts.jp', 'Japanese') },
	{ value: 'ko', label: t('keyboard.layouts.ko', 'Korean') },
])
const networkEditorsValid = ref(true)
const automaticDNSServers = ref<string[]>([])
const savedNetworkSnapshot = shallowRef('')
const networkDirty = computed(() => {
  const network = config.value?.network
  return Boolean(network && isNetworkConfigDirty(network, savedNetworkSnapshot.value))
})
const networkApply = ref<NetworkApplyStatus | null>(null)
const networkApplyExpiresAt = ref(0)
const networkApplyConnectionLost = ref(false)
const networkConfirming = ref(false)
const resetting = ref(false)
const rebooting = ref(false)
const enteringRecovery = ref(false)
const diagnosticsOpen = ref(Boolean(pendingDiagnostics()))
const systemAction = ref<SystemAction | null>(null)
const systemActionStage = ref<SystemActionStage>('submitting')
const systemActionInitialUptime = ref(0)
const systemActionInitiallyAuthenticated = ref(false)
const systemActionSawOffline = ref(false)
const error = ref('')
const systemDetailsError = ref('')
const systemTime = ref<SystemTimeStatus | null>(null)
const onlineUpdate = ref<SystemOnlineUpdate | null>(null)
const updateMethod = shallowRef<UpdateMethod>('github')
const updatePreflightState = shallowRef<SystemUpdatePreflightState>('hidden')
const allowUntrustedFirmware = shallowRef(false)
const onlineUpdateError = ref('')
const onlineUpdateLoading = ref(false)
const bundleUpload = useUploadProgress()
const updateStatusSection = ref<HTMLElement | null>(null)
/** The bundle this browser is sending, or the server's own transfer. */
const updateTransfer = computed(() => {
  if (bundleUpload.uploading.value) {
    return { bytes: bundleUpload.transferred.value, total: bundleUpload.total.value, speed: bundleUpload.speed.value }
  }
  const progress = onlineUpdateProgress.value
  if (progress?.phase !== 'downloading' && progress?.phase !== 'uploading') return null
  return { bytes: progress.bytes, total: progress.total_bytes, speed: 0 }
})
const updateTransferPercent = computed(() => {
  const transfer = updateTransfer.value
  return transfer?.total ? Math.min(100, Math.round(transfer.bytes / transfer.total * 100)) : 0
})
const selectedTimezone = ref('UTC')
const selectedNTP = ref(true)
const selectedNTPServers = ref<string[]>([])
const selectedDeviceLanguage = ref('en')
const systemDetailsLoading = ref(false)
const timeSaving = ref(false)
const browserTimeSyncing = ref(false)
const slotSwitching = ref('')
const updateFile = ref<File | null>(null)
const updateFileInput = ref<HTMLInputElement | null>(null)
const updateFileDragging = ref(false)
const clockTick = ref(Date.now())
const pluginsExpanded = ref(true)
const sidebarNav = ref<HTMLElement | null>(null)
const pluginFrame = ref<HTMLIFrameElement | null>(null)
const pluginFrameHeight = ref<number | null>(null)
let pluginFrameObserver: ResizeObserver | null = null
let pluginFrameMutationObserver: MutationObserver | null = null
let pluginFrameAnimationFrame: number | null = null
let clockTimer: number | null = null
let systemActionRun = 0
let networkApplyPollInFlight = false
let networkApplyLastPoll = 0

const networkApplySeconds = computed(() => {
	clockTick.value
	if (!networkApply.value?.pending) return 0
	return Math.max(0, Math.ceil((networkApplyExpiresAt.value - Date.now()) / 1000))
})

const networkApplyMessage = computed(() =>
	(networkApply.value?.ready === false
		? t('network.confirm.preparing', 'Applying network settings…')
		: t('network.confirm.message', 'Please confirm configuration within {{time}}'))
		.replace('{{time}}', `${networkApplySeconds.value}s`),
)

const networkApplyLinks = computed(() => {
	const network = config.value?.network
	if (!network) return []
	const protocol = network.tls_enabled ? 'https:' : 'http:'
	const port = network.tls_enabled ? network.https_port : network.http_port
	const defaultPort = (protocol === 'https:' && port === 443) || (protocol === 'http:' && port === 80)
	return (networkApply.value?.new_addresses || []).map((address) => {
		const host = address.includes(':') ? `[${address}]` : address
		const url = new URL(`${protocol}//${host}${defaultPort ? '' : `:${port}`}${window.location.pathname}`)
		if (networkApply.value?.confirm_token) {
			url.searchParams.set('network-confirm', networkApply.value.confirm_token)
		}
		url.hash = '/settings/advanced/network'
		return { address, label: url.origin, href: url.toString() }
	}).filter((link) => new URL(link.href).origin !== window.location.origin)
})

function pendingNetworkStatus(): NetworkApplyStatus {
	const network = config.value?.network
	const previous = savedNetworkSnapshot.value ? JSON.parse(savedNetworkSnapshot.value) as typeof network : null
	const existing = new Set(previous ? configuredStaticAddresses(previous) : [])
	const endpointChanged = Boolean(previous && network && (
		previous.tls_enabled !== network.tls_enabled ||
		previous.http_port !== network.http_port ||
		previous.https_port !== network.https_port
	))
	const addresses = network
		? configuredStaticAddresses(network).filter((address) => endpointChanged || !existing.has(address))
		: []
	return { pending: true, seconds_remaining: 60, new_addresses: addresses, applying: true }
}

function setNetworkApplyStatus(status: NetworkApplyStatus, connectionLost = false) {
	if (!status.pending) {
		networkApply.value = null
		networkApplyExpiresAt.value = 0
		networkApplyConnectionLost.value = false
		return
	}
	networkApply.value = status
	networkApplyExpiresAt.value = Date.now() + Math.max(0, status.seconds_remaining) * 1000
	networkApplyConnectionLost.value = connectionLost
}

async function refreshNetworkApplyStatus(showRollback = false) {
	if (networkApplyPollInFlight) return
	networkApplyPollInFlight = true
	try {
		const status = await api.getNetworkApplyStatus()
		const wasPending = Boolean(networkApply.value?.pending)
		setNetworkApplyStatus(status)
		if (wasPending && !status.pending) {
			if (showRollback) message.warning(t('network.confirm.autoRollback', 'Configuration automatically rolled back'))
			await load()
		}
	} catch {
		// A changed address or interface restart can make the old address
		// temporarily unreachable. The device still owns the rollback timer.
	} finally {
		networkApplyPollInFlight = false
	}
}

async function confirmNetworkConfiguration() {
	networkConfirming.value = true
	try {
		await api.confirmNetworkApply()
		setNetworkApplyStatus({ pending: false, seconds_remaining: 0 })
		message.success(t('network.confirm.confirmed', 'Network configuration confirmed'))
		await load()
	} catch (reason) {
		message.error(`${t('network.confirm.confirmError', 'Confirmation failed')}: ${reason instanceof Error ? reason.message : String(reason)}`)
	} finally {
		networkConfirming.value = false
	}
}

const systemActionSpinning = computed(() =>
  systemAction.value !== null && !['complete', 'timeout'].includes(systemActionStage.value),
)

const systemActionTitle = computed(() => {
  if (systemAction.value === 'factory-reset') {
    if (systemActionStage.value === 'complete') return t('settings.factoryReset.completeTitle', 'Factory settings restored')
    if (systemActionStage.value === 'timeout') return t('settings.factoryReset.timeoutTitle', 'Unable to reconnect')
    return t('settings.factoryReset.processingTitle', 'Restoring factory settings')
  }
  if (systemAction.value === 'recovery') {
    if (systemActionStage.value === 'complete') return t('settings.recoveryMode.completeTitle', 'Device entered Recovery')
    if (systemActionStage.value === 'timeout') return t('settings.recoveryMode.timeoutTitle', 'Recovery is taking longer than expected')
    return t('settings.recoveryMode.processingTitle', 'Entering Recovery')
  }
  if (systemActionStage.value === 'complete') return t('settings.rebootDevice.completeTitle', 'Device restarted')
  if (systemActionStage.value === 'timeout') return t('settings.rebootDevice.timeoutTitle', 'Device is still unavailable')
  return t('settings.rebootDevice.processingTitle', 'Restarting device')
})

const systemActionDescription = computed(() => {
  if (systemAction.value === 'factory-reset') {
    if (systemActionStage.value === 'complete') return t('settings.factoryReset.complete', 'Factory settings have been restored. Reopening OneKVM...')
    if (systemActionStage.value === 'timeout') return t('settings.factoryReset.timeout', 'The reset was submitted, but this address is not responding. The device may have obtained a new network address.')
    if (systemActionStage.value === 'offline') return t('settings.factoryReset.offline', 'The device connection was interrupted while applying defaults. Waiting for it to become available...')
    if (systemActionStage.value === 'waiting') return t('settings.factoryReset.waiting', 'The reset was submitted. Waiting for the initial setup service...')
    return t('settings.factoryReset.processing', 'Removing OneKVM settings and the login account. Do not disconnect power.')
  }
  if (systemAction.value === 'recovery') {
    if (systemActionStage.value === 'complete') return t('settings.recoveryMode.complete', 'The web connection has closed. Finish the recovery operation and return the device to normal mode before refreshing this page.')
    if (systemActionStage.value === 'timeout') return t('settings.recoveryMode.timeout', 'The device is still responding in normal mode. You can keep waiting without sending the Recovery command again.')
    return systemActionStage.value === 'waiting'
      ? t('settings.recoveryMode.waiting', 'Waiting for the device to leave normal mode. This web page will become unavailable in Recovery.')
      : t('settings.recoveryMode.processing', 'Sending the Recovery command. Do not disconnect power.')
  }
  if (systemActionStage.value === 'complete') return t('settings.rebootDevice.complete', 'The device is online again. Reloading OneKVM...')
  if (systemActionStage.value === 'timeout') return t('settings.rebootDevice.timeout', 'The device did not come back before the timeout. You can continue waiting without restarting it again.')
  if (systemActionStage.value === 'offline') return t('settings.rebootDevice.offline', 'The device is offline. Waiting for OneKVM to finish starting...')
  if (systemActionStage.value === 'waiting') return t('settings.rebootDevice.waiting', 'Waiting for the device to restart...')
  return t('settings.rebootDevice.processing', 'Sending the restart command. Do not disconnect power.')
})

const dropdownIcon = (component: typeof CircleUserRound) => () => h(NIcon, null, { default: () => h(component) })
const { themeChoices, selectedThemeChoice, selectThemeChoice, themeMenuProps } = useThemeMenu()
const accountOptions = computed<DropdownOption[]>(() => [
  {
    key: 'theme',
    label: t('settings.appearance.theme', 'Theme'),
    icon: dropdownIcon(Palette),
    children: themeChoices.value.map((choice) => ({
      key: `theme-${choice.key}`,
      label: () => h('span', { class: 'theme-menu-choice' }, [
        h('span', choice.label),
        selectedThemeChoice.value === choice.key ? h(Check, { size: 16, 'aria-hidden': true }) : null,
      ]),
      icon: dropdownIcon(choice.icon),
    })),
  },
  { type: 'divider', key: 'account-theme-divider' },
  { key: 'settings', label: t('settings.account.manage', 'Account settings'), icon: dropdownIcon(CircleUserRound) },
  { key: 'logout', label: t('settings.account.logoutBtn', 'Logout'), icon: dropdownIcon(LogOut) },
])

function selectAccount(key: string | number) {
  const value = String(key)
  if (value.startsWith('theme-')) {
    selectThemeChoice(value.slice('theme-'.length))
    return
  }
  if (key === 'settings') accountOpen.value = true
  if (key === 'logout') void logout()
}

const activeCloudProviderPage = computed(() => extensions.value.find(
  (extension) => extension.installed
    && extension.enabled
    && extension.version
    && extension.has_page
    && extension.kind === 'cloud-provider',
) || null)

const sections = computed<SidebarSection[]>(() => {
  const pluginPages = extensions.value
    .filter((extension) => extension.installed
      && extension.enabled
      && extension.version
      && extension.has_page
      && extension.kind !== 'cloud-provider')
    .map((extension): SidebarSection => {
      const icon = extension.icon
      return {
        key: `extension:${extension.id}`,
        label: extensionTranslation(extension, currentLanguage.value).name,
        icon: icon?.source === 'lucide' ? namedPluginIcon(icon.name) : Box,
        iconURL:
          icon?.source === 'custom' && extension.icon_data_url?.startsWith('data:image/')
            ? extension.icon_data_url
            : brandPluginIconUrl(extension.id) || undefined,
        parent: 'plugins',
      }
    })
  return [
    { key: 'system', label: t('settings.advancedSettings.system', 'System'), icon: ServerCog },
    { key: 'personalization', label: t('settings.advancedSettings.personalization', 'Personalization'), icon: Palette },
    ...(canManageSettings.value
      ? [{ key: 'files', label: t('settings.advancedSettings.files', 'Files'), icon: FolderOpen }]
      : []),
    { key: 'display', label: t('settings.advancedSettings.display', 'Display'), icon: MonitorUp },
    ...(schema.value?.capabilities.audio !== false
      ? [{ key: 'audio', label: t('settings.advancedSettings.audio', 'Audio'), icon: Volume2 }]
      : []),
		{ key: 'keyboard', label: t('settings.advancedSettings.keyboard', 'Keyboard'), icon: Keyboard },
		{ key: 'usb', label: t('settings.advancedSettings.usb', 'USB'), icon: Usb },
    { key: 'network', label: t('settings.advancedSettings.network', 'Network'), icon: Network },
    { key: 'firewall', label: t('settings.firewall.title', 'Firewall'), icon: BrickWallShield },
    { key: 'cloud', label: t('settings.advancedSettings.cloudProviders', 'Cloud services'), icon: Cloud },
    { key: 'plugins', label: t('settings.advancedSettings.plugins', 'Plugins'), icon: Box },
    ...pluginPages,
    { key: 'services', label: t('settings.advancedSettings.services', 'Services'), icon: ListRestart },
    { key: 'security', label: t('settings.advancedSettings.security', 'Security'), icon: ShieldCheck },
    { key: 'notifications', label: t('settings.advancedSettings.notifications', 'Notifications'), icon: Bell },
    { key: 'logs', label: t('settings.advancedSettings.logs', 'Logs'), icon: ScrollText },
    { key: 'resources', label: t('settings.advancedSettings.resources', 'Resource monitor'), icon: Activity },
    { key: 'sessions', label: t('settings.advancedSettings.sessions', 'Online sessions'), icon: RadioTower },
    ...(canManageUsers.value
      ? [{ key: 'users', label: t('settings.advancedSettings.users', 'Users'), icon: CircleUserRound }]
      : []),
    ...(uiProduct.settingsSections || [])
      .filter((item) => item.visible(auth))
      .map((item) => ({
        key: item.key,
        label: item.label(),
        icon: item.icon,
        component: item.component,
      })),
    { key: 'time', label: t('settings.advancedSettings.time', 'Region and time'), icon: Clock3 },
    { key: 'update', label: t('settings.advancedSettings.update', 'System update'), icon: Download },
  ]
})

const visibleSections = computed(() => sections.value.filter((item) => !item.parent || pluginsExpanded.value))
const paneSection = computed(() => (isSettingsIndex(section.value) ? lastDetailSection.value : section.value))
const requestServices = usePanelRequest(() => paneSection.value === 'services', api.getServices)
const deviceUptime = computed(() => {
  clockTick.value
  return statusEvents.currentUptime() ?? props.status?.uptime_seconds ?? 0
})
const mobileDetail = computed(() => mobileSettings.value && !isSettingsIndex(section.value))
const { status: storageStatus } = useStorageStatus(computed(() => pageMounted.value && paneSection.value === 'system' && (!mobileSettings.value || mobileDetail.value)))
const updateMonitor = useSystemUpdateMonitor(computed(() => pageMounted.value && paneSection.value === 'update'), (error) => {
  if (error) message.error(systemUpdateErrorText(error, t))
  else message.success(t('settings.advancedSettings.systemPage.updateComplete', 'System update installed'))
})
const {
  status: systemUpdate, progress: onlineUpdateProgress, busy: updateInstalling,
  started: updateStarted, unavailable: systemUpdateUnavailable, error: updateStatusError,
} = updateMonitor
/** The slot an update wrote during this boot, until it starts. */
const installedSlot = computed(() => {
  const progress = onlineUpdateProgress.value
  if (progress?.phase !== 'complete') return ''
  const name = progress.slot || systemUpdate.value?.primary_slot
  const slot = systemUpdate.value?.slots.find((item) => item.name === name)
  return slot && slot.state !== 'booted' ? slot.name : ''
})
/** The installed update starts only after a restart into its slot. */
const updateRestartPending = computed(() => {
  const update = systemUpdate.value
  return !!update && update.operation === 'idle' && !!installedSlot.value && update.primary_slot === installedSlot.value
})
// An installed update matters only while its slot is the next boot, and a
// pre-update check only while the server still has one.
const showUpdateStatus = computed(() => {
  if (updateRestartPending.value || (systemUpdate.value?.operation ?? 'idle') !== 'idle') return true
  const phase = onlineUpdateProgress.value?.phase
  if (phase === 'awaiting_packages' && !updateInstalling.value) return updatePreflightState.value !== 'hidden'
  return updateStarted.value && phase !== 'complete'
})
const updateUploading = computed(() => bundleUpload.uploading.value || onlineUpdateProgress.value?.phase === 'uploading')
// Once an update starts, its source is fixed: show only its progress, check or restart prompt.
const showUpdateSources = computed(() => !updateInstalling.value
  && (systemUpdate.value?.operation ?? 'idle') === 'idle'
  && updatePreflightState.value === 'hidden'
  && !updateRestartPending.value)

const activeExtensionParent = computed(() => {
  const sidebarParent = sections.value.find((item) => item.key === paneSection.value)?.parent
  if (sidebarParent) return sidebarParent
  if (!paneSection.value.startsWith('extension:')) return undefined
  const id = paneSection.value.slice('extension:'.length)
  return extensions.value.find((extension) => extension.id === id)?.kind === 'cloud-provider'
    ? 'cloud'
    : undefined
})
const settingsPageClass = computed(() => ({
  'is-embedded': props.embedded,
  'is-settings-app': mobileSettings.value,
  'is-settings-index': mobileSettings.value && isSettingsIndex(section.value),
  'is-settings-detail': mobileDetail.value,
}))

function sidebarItemLoading(item: SidebarSection) {
  if (item.key === 'cloud' || item.key === 'plugins') return extensionsLoading.value
  return item.key === paneSection.value && Boolean(item.parent) && extensionLoading.value
}

const activeTitle = computed(() => {
  const sidebarTitle = sections.value.find((item) => item.key === paneSection.value)?.label
  if (sidebarTitle) return sidebarTitle
  if (!paneSection.value.startsWith('extension:')) return ''
  const id = paneSection.value.slice('extension:'.length)
  const extension = extensions.value.find((item) => item.id === id)
  return extension ? extensionTranslation(extension, currentLanguage.value).name : ''
})
const settingsBackLabel = computed(() => {
  if (!mobileDetail.value) return t('settings.advancedSettings.console', 'Console')
  const current = sections.value.find((item) => item.key === section.value)
  const target = settingsBackTarget(section.value, current?.parent)
  if (target === 'cloud') {
    return sections.value.find((item) => item.key === target)?.label
      || t('settings.advancedSettings.cloudProviders', 'Cloud services')
  }
  return t('settings.advancedSettings.title', 'Advanced settings')
})
const settingsHeaderTitle = computed(() =>
  mobileDetail.value ? activeTitle.value : t('settings.advancedSettings.title', 'Advanced settings'),
)
const settingsListGroups = computed(() => {
  const labels: Record<string, string> = {
    device: t('settings.advancedSettings.groups.device', 'Device'),
    network: t('settings.advancedSettings.groups.network', 'Network'),
    extensions: t('settings.advancedSettings.groups.extensions', 'Extensions'),
    admin: t('settings.advancedSettings.groups.administration', 'Administration'),
  }
  return groupSettingsSections(sections.value).map((group) => ({
    id: group.id,
    label: labels[group.id] || '',
    items: group.items.map((item) => ({
      key: item.key,
      label: item.label,
      icon: item.icon,
      iconURL: item.iconURL,
      tone: settingsGroupTone(group.id),
      loading: sidebarItemLoading(item),
    })),
  }))
})
const activeProductSection = computed(() =>
  sections.value.find((item) => item.key === paneSection.value && item.component),
)
const activeExtensionSummary = computed(() => {
  if (!paneSection.value.startsWith('extension:')) return null
  const id = paneSection.value.slice('extension:'.length)
  return extensions.value.find((extension) => extension.id === id && extension.enabled && extension.has_page) || null
})
const activeExtension = computed(() => {
  const summary = activeExtensionSummary.value
  return summary ? extensionDetails.value[summary.id] || null : null
})
const extensionPageLoading = computed(() => paneSection.value.startsWith('extension:')
  && !activeExtension.value && (extensionsLoading.value || extensionLoading.value))
const contentLoading = computed(() => loading.value || systemDetailsLoading.value || extensionPageLoading.value)
const activeExtensionURL = computed(() => {
  const extension = activeExtension.value
  if (!extension?.version || !extension.page) return ''
  return extensionAssetURL(extension, extension.page.entrypoint)
})
const activeExtensionStandaloneURL = computed(() => {
  const extension = activeExtension.value
  if (!extension?.page || extension.page.renderer !== 'html') return ''
  const fileRoute = extension.routes?.find((route) => route.backend === 'file' && route.path === '')
  return fileRoute ? extensionRouteURL(extension, fileRoute) : activeExtensionURL.value
})
const deviceVariant = computed(() => machineDisplayName({
  vendor: props.status?.vendor || schema.value?.vendor,
  name: props.status?.name || schema.value?.name,
  machine: props.status?.machine || schema.value?.machine,
  variant: props.status?.variant || schema.value?.variant,
  variant_label: props.status?.variant_label || schema.value?.variant_label,
}))
const systemDNS = computed({
  get: () => config.value?.network.dns || [],
  set: (dns: string[]) => { if (config.value) config.value.network.dns = dns },
})
const systemCustomDNS = computed({
  get: () => config.value ? usesCustomDNS(config.value.network) : false,
  set: (value: boolean) => { if (config.value) config.value.network.use_custom_dns = value },
})

const routeInterfaceNames = computed(() => {
	if (!config.value) return []
	return [
		...(config.value.network.interfaces || []).map(({ name }) => name),
	].filter((name, index, values) => name && values.indexOf(name) === index)
})
const timezoneOptions = computed(() => {
  const currentTimezone = systemTime.value?.timezone
  const availableTimezones = currentTimezone && !timezones.includes(currentTimezone)
    ? [currentTimezone, ...timezones]
    : timezones
  return availableTimezones.map((timezone) => ({
  label: timezone.split('_').join(' '),
  value: timezone,
  }))
})

function addNTPServer() {
  if (selectedNTPServers.value.length < 8) selectedNTPServers.value.push('')
}

function removeNTPServer(index: number) {
  if (index >= 0 && index < selectedNTPServers.value.length) selectedNTPServers.value.splice(index, 1)
}

const currentDateTime = computed(() => {
  clockTick.value
  try {
    return new Intl.DateTimeFormat(currentLanguage.value.replace('_', '-'), {
      dateStyle: 'medium',
      timeStyle: 'medium',
      timeZone: selectedTimezone.value,
    }).format(new Date())
  } catch {
    return new Date().toLocaleString()
  }
})

function formatUptime(totalSeconds: number) {
  const minutes = Math.floor(Math.max(0, totalSeconds) / 60)
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const remainingMinutes = minutes % 60
  const parts = []
  if (days) parts.push(`${days}${t('settings.advancedSettings.systemPage.dayShort', 'd')}`)
  if (hours || days) parts.push(`${hours}${t('settings.advancedSettings.systemPage.hourShort', 'h')}`)
  parts.push(`${remainingMinutes}${t('settings.advancedSettings.systemPage.minuteShort', 'min')}`)
  return parts.join(' ')
}

function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '-'
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB']
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const value = bytes / 1024 ** index
  return `${value.toFixed(index === 0 || value >= 10 ? 0 : 1)} ${units[index]}`
}

function formatStorageCapacity(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '-'
  const value = bytes / 1_000_000_000
  return `${value.toFixed(value >= 100 ? 0 : 1)} GB`
}

function formatStorageBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes < 0) return '-'
  if (bytes < 1024) return `${bytes} B`
  const units = ['KiB', 'MiB', 'GiB', 'TiB']
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)) - 1, units.length - 1)
  const value = bytes / 1024 ** (index + 1)
  const digits = value >= 100 ? 0 : value >= 10 ? 1 : 2
  return `${Number(value.toFixed(digits))} ${units[index]}`
}

function partitionUsedPercent(partition: StoragePartitionStatus) {
  if (partition.total_bytes <= 0) return 0
  return Math.min(100, Math.max(0, partition.used_bytes / partition.total_bytes * 100))
}

function formatPartitionPercent(partition: StoragePartitionStatus) {
  const percent = partitionUsedPercent(partition)
  if (percent <= 0) return '0%'
  if (percent < 1) return '<1%'
  return `${Math.round(percent)}%`
}

function partitionRoleLabel(role: StoragePartitionStatus['role']) {
  const labels: Record<StoragePartitionStatus['role'], string> = {
    boot: t('settings.advancedSettings.systemPage.partitionBoot', 'Boot'),
    boot_a: t('settings.advancedSettings.systemPage.partitionBootA', 'Boot A'),
    boot_b: t('settings.advancedSettings.systemPage.partitionBootB', 'Boot B'),
    rootfs: t('settings.advancedSettings.systemPage.partitionRootFS', 'Root filesystem'),
    rootfs_a: t('settings.advancedSettings.systemPage.partitionRootFSA', 'RootFS A'),
    rootfs_b: t('settings.advancedSettings.systemPage.partitionRootFSB', 'RootFS B'),
    userdata: t('settings.advancedSettings.systemPage.partitionUserData', 'User data'),
    config: t('settings.advancedSettings.systemPage.partitionConfig', 'Configuration'),
    partition: t('settings.advancedSettings.systemPage.partitionOther', 'Partition'),
  }
  return labels[role]
}

function connectionLabel(connected: boolean, available = true) {
  if (!available) return t('settings.advancedSettings.systemPage.unavailable', 'Unavailable')
  return connected
    ? t('settings.advancedSettings.systemPage.connected', 'Connected')
    : t('settings.advancedSettings.systemPage.disconnected', 'Disconnected')
}

function updateOperationLabel(operation: string) {
  if (operation === 'idle') {
    if (bundleUpload.uploading.value || onlineUpdateProgress.value?.phase === 'uploading') return t('settings.advancedSettings.systemPage.updateUploading', 'Uploading update bundle…')
    if (onlineUpdateProgress.value?.phase === 'error') return t('settings.advancedSettings.systemPage.updateFailed', 'System update failed')
    if (onlineUpdateProgress.value?.phase === 'complete' || updateRestartPending.value) return t('settings.advancedSettings.systemPage.updateComplete', 'System update installed')
    if (onlineUpdateProgress.value?.phase === 'checking') return t('settings.advancedSettings.systemPage.updateChecking', 'Checking kernel versions and plugin dependencies…')
    if (onlineUpdateProgress.value?.phase === 'arming') return t('settings.advancedSettings.systemPage.updateArming', 'Saving plugin data and preparing to install…')
    if (onlineUpdateProgress.value?.phase === 'awaiting_packages') {
      if (updateInstalling.value) return t('settings.advancedSettings.systemPage.updateArming', 'Saving plugin data and preparing to install…')
      if (updatePreflightState.value === 'ready' || updatePreflightState.value === 'unavailable') return t('settings.advancedSettings.systemPage.updateAwaitingConfirmation', 'Waiting to continue the update')
      if (updatePreflightState.value === 'blocked') return t('settings.advancedSettings.systemPage.updateBlocked', 'This update cannot continue')
      if (updatePreflightState.value === 'missing') return t('settings.advancedSettings.systemPage.updateAwaitingPackages', 'Upload the missing packages to continue')
      return t('settings.advancedSettings.systemPage.updateChecking', 'Checking kernel versions and plugin dependencies…')
    }
    if (onlineUpdateProgress.value?.phase === 'downloading') return t('settings.advancedSettings.systemPage.updateDownloading', 'Downloading update bundle')
    if (onlineUpdateProgress.value?.phase === 'installing' || updateInstalling.value) return t('settings.advancedSettings.systemPage.updateInstalling', 'Installing')
    return updateFile.value
      ? t('settings.advancedSettings.systemPage.bundleReady', 'Bundle selected')
      : t('settings.advancedSettings.systemPage.updateIdle', 'Waiting for bundle')
  }
  return t('settings.advancedSettings.systemPage.updateInstalling', 'Installing')
}

/** RAUC reports English steps; it verifies the bundle before it updates the slots. */
function installStepLabel(message: string) {
  return /^(updating slot|checking slot|copying|running|installing done)/i.test(message)
    ? t('settings.advancedSettings.systemPage.installWriting', 'Writing the new system')
    : t('settings.advancedSettings.systemPage.installVerifying', 'Verifying the update bundle')
}

function onlineUpdateLabel(update: SystemOnlineUpdate) {
  if (update.available) return t('settings.advancedSettings.systemPage.onlineAvailable', 'A new system update is available')
  if (update.reason === 'unsupported') return t('settings.advancedSettings.systemPage.updateErrors.unsupported', 'This device does not support system updates. To update, flash new firmware to its storage.')
  if (update.reason === 'source_not_configured') return t('settings.advancedSettings.systemPage.onlineNoSource', 'No online update source is configured for this model')
  if (update.reason === 'bundle_missing') return t('settings.advancedSettings.systemPage.onlineNoBundle', 'The latest release has no compatible .fwup update bundle')
  return t('settings.advancedSettings.systemPage.onlineUpToDate', 'No newer system update is available')
}

async function loadSystemDetails() {
  if (section.value !== 'time') return
  systemDetailsLoading.value = true
  systemDetailsError.value = ''
  systemUpdateUnavailable.value = false
  try {
    const value = await api.getSystemTime()
    systemTime.value = value
    selectedTimezone.value = value.timezone
    selectedNTP.value = value.ntp
    selectedNTPServers.value = [...value.ntp_servers]
    selectedDeviceLanguage.value = value.language
  } catch (reason) {
    systemDetailsError.value = reason instanceof Error ? reason.message : String(reason)
  } finally {
    systemDetailsLoading.value = false
  }
}

async function applySystemTime() {
  if (!selectedTimezone.value) return
  timeSaving.value = true
  try {
    systemTime.value = await api.updateSystemTime(
      selectedTimezone.value,
      selectedNTP.value,
      selectedNTPServers.value.map((server) => server.trim()).filter(Boolean),
      selectedDeviceLanguage.value,
    )
    selectedNTPServers.value = [...systemTime.value.ntp_servers]
    await setLanguage(selectedDeviceLanguage.value)
    message.success(t('settings.advancedSettings.systemPage.timeSaved', 'Region and time updated'))
  } catch (reason) {
    message.error(reason instanceof Error ? reason.message : String(reason))
  } finally {
    timeSaving.value = false
  }
}

async function syncBrowserTime() {
  browserTimeSyncing.value = true
  try {
    systemTime.value = await api.syncBrowserTime()
    selectedNTP.value = false
    message.success(t('settings.advancedSettings.systemPage.browserTimeSynced', 'Time synchronized from browser'))
  } catch (reason) {
    message.error(reason instanceof Error ? reason.message : String(reason))
  } finally {
    browserTimeSyncing.value = false
  }
}

function confirmSlotSwitch(slot: SystemUpdateSlot) {
  const marked = slot.boot_status === 'bad'
  // The slot an update just wrote stays marked bad only until it starts.
  const bad = marked && slot.name !== installedSlot.value
  // Choosing the running slot again discards an installed update that has not started.
  const discard = slot.state === 'booted' && !!installedSlot.value
  dialog.warning({
    title: t('settings.advancedSettings.systemPage.switchSlot', 'Switch boot slot'),
    content: discard
      ? bad
        ? t('settings.advancedSettings.systemPage.switchBadSlotDiscardUpdate', 'The installed update will be discarded. To use it, update again. This slot is marked bad. Use it for the next boot anyway?')
        : t('settings.advancedSettings.systemPage.switchSlotDiscardUpdate', 'The installed update will be discarded. To use it, update again. Use this slot on the next boot?')
      : bad
        ? t('settings.advancedSettings.systemPage.switchBadSlotConfirm', 'This slot is marked bad. Use it for the next boot anyway?')
        : t('settings.advancedSettings.systemPage.switchSlotConfirm', 'Use this slot on the next boot?'),
    positiveText: t('settings.advancedSettings.systemPage.useNextBoot', 'Use for next boot'),
    negativeText: t('common.cancel', 'Cancel'),
    positiveButtonProps: bad ? { type: 'error' } : discard ? { type: 'warning' } : { type: 'primary' },
    onPositiveClick: async () => {
      slotSwitching.value = slot.name
      try {
        systemUpdate.value = await api.setSystemUpdateSlot(slot.name, marked)
        message.success(t('settings.advancedSettings.systemPage.slotSwitched', 'Next boot slot updated'))
        if (discard) {
          updateStarted.value = false
          void updateMonitor.refresh()
        }
      } catch (reason) {
        message.error(reason instanceof Error ? reason.message : String(reason))
        return false
      } finally {
        slotSwitching.value = ''
      }
    },
  })
}

function selectUpdateFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) setUpdateFile(file)
}

function setUpdateFile(file: File) {
  if (!file.name.toLowerCase().endsWith('.fwup')) {
    message.error(t('settings.advancedSettings.systemPage.invalidBundle', 'Select a .fwup update package'))
    if (updateFileInput.value) updateFileInput.value.value = ''
    return
  }
  updateFile.value = file
}

function clearUpdateFile() {
  updateFile.value = null
  if (updateFileInput.value) updateFileInput.value.value = ''
}

function dropUpdateFile(event: DragEvent) {
  updateFileDragging.value = false
  const file = event.dataTransfer?.files[0]
  if (file) setUpdateFile(file)
}

async function loadOnlineUpdate() {
  onlineUpdateLoading.value = true
  onlineUpdateError.value = ''
  try {
    onlineUpdate.value = await api.getSystemOnlineUpdate()
  } catch (reason) {
    onlineUpdate.value = null
    onlineUpdateError.value = reason instanceof Error ? reason.message : String(reason)
  } finally {
    onlineUpdateLoading.value = false
  }
}

/** Bring the status into view once an update the user started is under way. */
function revealUpdateStatus() {
  updateStarted.value = true
  void nextTick(() => updateStatusSection.value?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
}

function confirmOnlineUpdate() {
  if (onlineUpdateLoading.value || updateInstalling.value || systemUpdate.value?.operation !== 'idle' || !onlineUpdate.value?.available) return
  dialog.warning({
    title: t('settings.advancedSettings.systemPage.installUpdate', 'Install system update'),
    content: t('settings.advancedSettings.systemPage.onlineUpdateConfirm', 'Download the signed update from the official release and install it to the inactive slot?'),
    positiveText: t('settings.advancedSettings.systemPage.install', 'Install'),
    negativeText: t('common.cancel', 'Cancel'),
    onPositiveClick: async () => {
      updateInstalling.value = true
      onlineUpdateError.value = ''
      onlineUpdateProgress.value = null
      try {
        await api.startSystemOnlineUpdate()
        revealUpdateStatus()
        await updateMonitor.follow()
      } catch (reason) {
        updateInstalling.value = false
        onlineUpdateError.value = reason instanceof Error ? reason.message : String(reason)
        await updateMonitor.refresh()
        return false
      }
    },
  })
}

function confirmSourceUpdate(source: SystemUpdateSource) {
  if (updateInstalling.value || systemUpdate.value?.operation !== 'idle') return
  dialog.warning({
    title: t('settings.advancedSettings.systemPage.installUpdate', '安装系统升级'),
    content: allowUntrustedFirmware.value ? t('settings.advancedSettings.systemPage.untrustedFirmwareConfirm', 'Install firmware from an untrusted signer to the inactive slot? Firmware format, signature integrity, data integrity and model checks will still be required.') : t('settings.advancedSettings.systemPage.installUpdateConfirm', '将所选来源的已签名升级包安装到非活动分区？'),
    positiveText: t('settings.advancedSettings.systemPage.install', '安装'),
    negativeText: t('common.cancel', '取消'),
    onPositiveClick: async () => {
      updateInstalling.value = true
      onlineUpdateError.value = ''
      onlineUpdateProgress.value = null
      try {
        await api.startSystemUpdateSource(source, allowUntrustedFirmware.value)
        revealUpdateStatus()
        await updateMonitor.follow()
      } catch (reason) {
        updateInstalling.value = false
        onlineUpdateError.value = reason instanceof Error ? reason.message : String(reason)
        await updateMonitor.refresh()
        return false
      }
    },
  })
}

async function installPreparedUpdate() {
  updateInstalling.value = true
  updateStarted.value = true
  await updateMonitor.follow()
}

function cancelPreparedUpdate() {
  updateStarted.value = false
  onlineUpdateProgress.value = null
  onlineUpdateError.value = ''
}

function confirmSystemUpdate() {
  if (!updateFile.value) return
  dialog.warning({
    title: t('settings.advancedSettings.systemPage.installUpdate', 'Install system update'),
    content: allowUntrustedFirmware.value ? t('settings.advancedSettings.systemPage.untrustedFirmwareConfirm', 'Install firmware from an untrusted signer to the inactive slot? Firmware format, signature integrity, data integrity and model checks will still be required.') : t('settings.advancedSettings.systemPage.installUpdateConfirm', 'Install the selected signed update bundle to the inactive slot?'),
    positiveText: t('settings.advancedSettings.systemPage.install', 'Install'),
    negativeText: t('common.cancel', 'Cancel'),
    onPositiveClick: () => {
      if (updateFile.value) void uploadSystemUpdate(updateFile.value)
    },
  })
}

// The dialog closes at once; the status section shows the upload.
async function uploadSystemUpdate(file: File) {
  updateInstalling.value = true
  onlineUpdateProgress.value = null
  const upload = bundleUpload.begin(file.name, file.size)
  revealUpdateStatus()
  try {
    await api.installSystemUpdate(file, allowUntrustedFirmware.value, bundleUpload.progress)
    bundleUpload.finish(upload)
    await updateMonitor.follow()
  } catch (reason) {
    bundleUpload.finish(upload)
    updateInstalling.value = false
    updateStarted.value = false
    message.error(systemUpdateErrorText(reason instanceof Error ? reason.message : String(reason), t))
    await updateMonitor.refresh()
  }
}

let schemaRequest: Promise<void> | null = null
let configRequest: Promise<void> | null = null
let networkDNSRequest: Promise<void> | null = null
let extensionsRequest: Promise<void> | null = null

async function loadSchema(refresh = false) {
  if (schemaRequest) return schemaRequest
  if (!refresh && schemaLoaded.value && schema.value) return
  const request = (async () => {
    try {
      schema.value = await api.getConfigSchema(props.videoSessionId)
      schemaLoaded.value = true
    } catch (reason) {
      error.value = reason instanceof Error ? reason.message : String(reason)
    }
  })()
  schemaRequest = request
  void request.finally(() => {
    if (schemaRequest === request) schemaRequest = null
  })
  return request
}

// A viewer that closes abruptly can retain control until ICE times out.
// Recheck only the schema so unsaved changes stay in the form. Web status
// events intentionally omit viewer counts, so bound retries to startup.
let displayRetry: number | undefined
function stopDisplayRetry() {
  window.clearTimeout(displayRetry)
  displayRetry = undefined
}

function refreshDisplayAccess(attempt = 0) {
  stopDisplayRetry()
  void loadSchema(true).then(() => {
    const delay = [750, 3000, 8000][attempt]
    if (!props.embedded && delay !== undefined && pageMounted.value && paneSection.value === 'display'
      && schema.value?.video_settings_writable === false && displayRetry === undefined) {
      displayRetry = window.setTimeout(() => refreshDisplayAccess(attempt + 1), delay)
    }
  })
}

function reloadDisplay() {
  refreshDisplayAccess()
  void load()
}

async function loadConfigData() {
  error.value = ''
  try {
		const loadedConfig = await api.getConfig()
		loadedConfig.network.static_routes ||= []
		loadedConfig.network.interfaces ||= []
		loadedConfig.network.discovery_url ??= DEFAULT_DISCOVERY_URL
		loadedConfig.network.discovery_enabled ??= true
		loadedConfig.network.use_custom_discovery_url ??= usesCustomDiscoveryURL(loadedConfig.network)
		loadedConfig.network.webrtc ??= {}
		loadedConfig.keyboard ||= { layout: 'us', shortcuts: [] }
		loadedConfig.keyboard.layout ||= 'us'
    loadedConfig.keyboard.shortcuts ||= []
    loadedConfig.system ||= { language: 'en' }
    loadedConfig.system.zram_size_mb ??= 16
    loadedConfig.personalization ||= {
      device_name: 'OneKVM',
      console_title_source: 'hostname',
      custom_console_title: '',
      console_subtitle_parts: ['device_model'],
      custom_console_subtitle: '',
      dim_windows_on_kvm_focus: true,
      connection_animation: true,
    }
    const legacyPersonalization = loadedConfig.personalization as typeof loadedConfig.personalization & {
      show_device_model?: boolean
    }
    loadedConfig.personalization.console_subtitle_parts = normalizeConsoleSubtitleParts(legacyPersonalization)
    loadedConfig.personalization.custom_console_subtitle ??= ''
    loadedConfig.personalization.dim_windows_on_kvm_focus ??= true
    loadedConfig.personalization.connection_animation ??= true
    loadedConfig.personalization.toolbar_icons = normalizeToolbarIcons(loadedConfig.personalization.toolbar_icons)
    delete legacyPersonalization.show_device_model
    loadedConfig.video = normalizeDisplayVideo(loadedConfig.video)
    networkEditorsValid.value = true
    config.value = loadedConfig
    config.value.audio = normalizeAudioConfig(loadedConfig.audio)
    savedAudio.value = { ...config.value.audio }
    savedNetworkSnapshot.value = networkConfigSnapshot(loadedConfig.network)
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : String(reason)
  }
}

function load(showLoading = true) {
  if (showLoading) loading.value = true
  if (configRequest) return configRequest
  const request = loadConfigData()
  configRequest = request
  void request.finally(() => {
    if (configRequest === request) {
      configRequest = null
      loading.value = false
    }
  })
  return request
}

function loadNetworkDNS() {
  if (networkDNSRequest) return networkDNSRequest
  const request = api.getNetworkDNS().then((status) => {
    automaticDNSServers.value = status?.automatic_servers || []
  }).catch(() => {
    automaticDNSServers.value = []
  })
  networkDNSRequest = request
  void request.finally(() => {
    if (networkDNSRequest === request) networkDNSRequest = null
  })
  return request
}

async function loadExtensionsData() {
  extensionsLoading.value = true
  extensionError.value = ''
  try {
    updateExtensions(await props.requestCatalog())
  } catch (reason) {
    extensionError.value = extensionHostErrorText(reason, t)
    extensionsLoaded.value = true
  } finally {
    extensionsLoading.value = false
  }
}

function loadExtensions() {
  if (extensionsRequest) return extensionsRequest
  const request = loadExtensionsData()
  extensionsRequest = request
  void request.finally(() => {
    if (extensionsRequest === request) extensionsRequest = null
  })
  return request
}

function sectionNeedsConfig(value: Section) {
  return ['display', 'personalization', 'keyboard', 'usb', 'audio', 'network'].includes(value)
}

function sectionNeedsSchema(value: Section) {
  return ['display', 'audio', 'network', 'system'].includes(value)
}

function sectionNeedsExtensions(value: Section) {
  return value === 'firewall' || value === 'cloud' || value === 'plugins' || value.startsWith('extension:')
}

function ensureSectionData(value: Section) {
  if (!sectionNeedsConfig(value)) loading.value = false
  stopDisplayRetry()
  if (value === 'display' && !props.embedded) refreshDisplayAccess()
  else if (sectionNeedsSchema(value)) void loadSchema()
  if (sectionNeedsConfig(value)) void load()
  if (value === 'network') {
    void loadNetworkDNS()
    void refreshNetworkApplyStatus()
  }
  if (sectionNeedsExtensions(value) && !extensionsLoaded.value) void loadExtensions()
  if (value === 'time') void loadSystemDetails()
  // Online releases are checked only when the user asks.
  if (value === 'update') void updateMonitor.refresh()
}

function onExtensionsChanged() {
  if (!extensionsLoaded.value || !sectionNeedsExtensions(paneSection.value)) return
  void api.getExtensions().then(updateExtensions).catch((reason) => {
    extensionError.value = extensionHostErrorText(reason, t)
  })
}

function stopPluginFrameObserver() {
  pluginFrameObserver?.disconnect()
  pluginFrameObserver = null
  pluginFrameMutationObserver?.disconnect()
  pluginFrameMutationObserver = null
  if (pluginFrameAnimationFrame !== null) window.cancelAnimationFrame(pluginFrameAnimationFrame)
  pluginFrameAnimationFrame = null
}

function pluginFrameCap() {
  return Math.max(240, Math.round(Math.min(720, window.innerHeight - 150)))
}

function applyPluginFrameTheme() {
  try {
    const frameDocument = pluginFrame.value?.contentDocument
    if (!frameDocument?.documentElement) return
    const hostRoot = document.documentElement
    const appearance = hostRoot.dataset.theme || 'dark'
    const source = getComputedStyle(hostRoot)
    const target = frameDocument.documentElement
    target.dataset.theme = appearance
    target.style.colorScheme = appearance
    for (const variable of Object.values(oneKVMThemeCSSVariables)) {
      const value = source.getPropertyValue(variable).trim()
      if (value) target.style.setProperty(variable, value)
    }
  } catch {
    // Sandboxed or cross-origin plugin frames cannot be themed from the host.
  }
}

function syncPluginFrameHeight() {
  const frame = pluginFrame.value
  const document = frame?.contentDocument
  if (!frame || !document) return
  const height = Math.max(
    document.documentElement?.scrollHeight || 0,
    document.documentElement?.offsetHeight || 0,
    document.body?.scrollHeight || 0,
    document.body?.offsetHeight || 0,
  )
  if (height > 0) pluginFrameHeight.value = Math.min(Math.ceil(height), pluginFrameCap())
}

function schedulePluginFrameHeight() {
  if (pluginFrameAnimationFrame !== null) return
  pluginFrameAnimationFrame = window.requestAnimationFrame(() => {
    pluginFrameAnimationFrame = null
    syncPluginFrameHeight()
  })
}

function observePluginFrame() {
  stopPluginFrameObserver()
  pluginFrameHeight.value = null
  try {
    const document = pluginFrame.value?.contentDocument
    if (!document) return
    pluginFrameObserver = new ResizeObserver(schedulePluginFrameHeight)
    const observeResizeTargets = () => {
      pluginFrameObserver?.disconnect()
      pluginFrameObserver?.observe(document.documentElement)
      pluginFrameObserver?.observe(document.body)
      for (const child of document.body.children) pluginFrameObserver?.observe(child)
    }
    observeResizeTargets()
    pluginFrameMutationObserver = new MutationObserver(() => {
      observeResizeTargets()
      schedulePluginFrameHeight()
    })
    pluginFrameMutationObserver.observe(document.documentElement, {
      attributes: true,
      characterData: true,
      childList: true,
      subtree: true,
    })
    applyPluginFrameTheme()
    schedulePluginFrameHeight()
    void document.fonts?.ready.then(schedulePluginFrameHeight)
  } catch {
    // Sandboxed non-same-origin pages retain the fixed-height fallback.
  }
}

function updateExtensions(value: ExtensionSummary[]) {
  const next = new Map(value.map((extension) => [extension.id, extension]))
  const details: Record<string, ExtensionStatus> = {}
  for (const [id, detail] of Object.entries(extensionDetails.value)) {
    const summary = next.get(id)
    if (summary && summary.version === detail.version) details[id] = { ...detail, ...summary }
  }
  extensionDetails.value = details
  extensions.value = value
  extensionsLoaded.value = true
}

function updateExtensionDetail(value: ExtensionStatus) {
  extensionDetails.value = { ...extensionDetails.value, [value.id]: value }
}

let extensionLoadSequence = 0
async function loadExtensionDetail(summary: ExtensionSummary | null, force = false) {
  const sequence = ++extensionLoadSequence
  extensionError.value = ''
  if (!summary) {
    extensionLoading.value = false
    return
  }
  const cached = extensionDetails.value[summary.id]
  if (!force && cached?.version === summary.version) {
    extensionLoading.value = false
    return
  }
  extensionLoading.value = true
  try {
    const detail = await api.getExtension(summary.id)
    if (sequence === extensionLoadSequence) updateExtensionDetail(detail)
  } catch (reason) {
    if (sequence === extensionLoadSequence) {
      extensionError.value = extensionHostErrorText(reason, t, id =>
        id === summary.id ? extensionTranslation(summary, currentLanguage.value).name : id)
    }
  } finally {
    if (sequence === extensionLoadSequence) extensionLoading.value = false
  }
}

function selectSidebar(item: SidebarSection) {
  const targetKey = item.key === 'cloud'
    ? cloudSettingsTarget(activeCloudProviderPage.value?.id)
    : item.key
  if (item.key === 'plugins') {
    if (paneSection.value === 'plugins') pluginsExpanded.value = !pluginsExpanded.value
    else pluginsExpanded.value = true
  }
  lastDetailSection.value = targetKey
  section.value = targetKey
  emit('navigate', routeFromSection(targetKey))
}

function selectSettingsItem(key: string) {
  const targetKey = key === 'cloud'
    ? cloudSettingsTarget(activeCloudProviderPage.value?.id)
    : key
  const item = sections.value.find((entry) => entry.key === targetKey)
  const extension = targetKey.startsWith('extension:')
    ? extensions.value.find((entry) => `extension:${entry.id}` === targetKey && entry.enabled && entry.has_page)
    : null
  if (!item && !extension) return
  if (item?.parent === 'plugins') pluginsExpanded.value = true
  lastDetailSection.value = targetKey
  section.value = targetKey
  emit('navigate', routeFromSection(targetKey))
}

const pluginFocus = shallowRef('')

/** A plugin's own page when it has one, otherwise its details in Plugins. */
function openPluginSettings(id: string) {
  const extension = extensions.value.find((entry) => entry.id === id)
  if (extension?.enabled && extension.has_page) {
    selectSettingsItem(`extension:${id}`)
    return
  }
  pluginFocus.value = id
  selectSettingsItem('plugins')
}

function openCloudProvider(id: string) {
  selectSettingsItem(`extension:${id}`)
}

function manageCloudProvider() {
  selectSettingsItem('plugins')
}

const environmentInstallerOpen = ref(false)
const environmentInstallerPackage = ref<MarketplaceInstallPackage | null>(null)
const environmentInstallerId = ref<NetworkEnvironmentId | null>(null)
const environmentInstallerFailed = ref('')
const environmentInstallerTimedOut = ref('')
const environmentInstallerUnavailable = ref('')

function environmentInstallText(id: NetworkEnvironmentId) {
  if (id === IP_TUNNELS_MARKETPLACE_ID) {
    return {
      marketplaceMissing: t('network.tunnels.marketplaceMissing', 'Enable Plugin Marketplace to install the IP tunnel environment.'),
      packageUnavailable: t('network.tunnels.packageUnavailable', 'The IP tunnel environment is not available from Plugin Marketplace.'),
      failed: t('network.tunnels.installFailed', 'IP tunnel environment installation failed. Try again.'),
      timedOut: t('network.tunnels.installTimedOut', 'IP tunnel environment installation timed out. Try again.'),
      unavailable: t('network.tunnels.installEnvironmentUnavailable', 'IP tunnels are still unavailable after installation. Check that the modules match the device kernel, then try again.'),
    }
  }
  if (id === WIREGUARD_MARKETPLACE_ID) {
    return {
      marketplaceMissing: t('network.wireguard.marketplaceMissing', 'Plugin Marketplace is not enabled, so the WireGuard environment cannot be installed.'),
      packageUnavailable: t('network.wireguard.packageUnavailable', 'The WireGuard environment is not available from the Plugin Marketplace.'),
      failed: t('network.wireguard.installFailed', 'WireGuard environment installation failed. Try again.'),
      timedOut: t('network.wireguard.installTimedOut', 'WireGuard environment installation timed out. Try again.'),
      unavailable: t('network.wireguard.installEnvironmentUnavailable', 'WireGuard is still unavailable after installation. Check that the wg command and kernel module are installed, then try again.'),
    }
  }
  const name = networkKindLabel(id)
  const text = (key: string, fallback: string) => fillMarketplaceTemplate(t(key, fallback), { name })
  return {
    marketplaceMissing: text('network.vpnEnvironment.marketplaceMissing', 'Plugin Marketplace is not enabled, so the {name} environment cannot be installed.'),
    packageUnavailable: text('network.vpnEnvironment.packageUnavailable', 'The {name} environment is not available from the Plugin Marketplace.'),
    failed: text('network.vpnEnvironment.installFailed', '{name} environment installation failed. Try again.'),
    timedOut: text('network.vpnEnvironment.installTimedOut', '{name} environment installation timed out. Try again.'),
    unavailable: text('network.vpnEnvironment.installEnvironmentUnavailable', '{name} is still unavailable after installation. Check that the client and kernel module are installed, then try again.'),
  }
}

async function reloadEnvironmentAvailability() {
  const id = environmentInstallerId.value
  await Promise.all([loadExtensions(), load()])
  return id != null && networkEnvironmentAvailable(schema.value?.capabilities, id)
}

async function installNetworkEnvironment(id: NetworkEnvironmentId, done: (close: boolean) => void) {
  const copy = environmentInstallText(id)
  let close = false
  try {
    const marketplace = extensions.value.find((item) => item.id === PLUGIN_MARKETPLACE_ID && item.installed)
    if (!marketplace?.enabled || !marketplace.shell?.entrypoint) {
      message.error(copy.marketplaceMissing)
      return
    }
    const pkg = await loadMarketplaceInstallPackage(marketplace, id)
    if (!pkg) {
      message.error(copy.packageUnavailable)
      return
    }
    environmentInstallerId.value = id
    environmentInstallerFailed.value = copy.failed
    environmentInstallerTimedOut.value = copy.timedOut
    environmentInstallerUnavailable.value = copy.unavailable
    environmentInstallerPackage.value = pkg
    environmentInstallerOpen.value = true
    close = true
  } catch (reason) {
    message.error(extensionHostErrorText(reason, t))
  } finally {
    done(close)
  }
}

function onSettingsBack() {
  if (!mobileSettings.value) {
    emit('close')
    return
  }
  const current = sections.value.find((item) => item.key === section.value)
  const target = settingsBackTarget(section.value, current?.parent)
  if (!target) {
    emit('close')
    return
  }
  section.value = target
  emit('navigate', routeFromSection(target))
}

function navigateFromService(route: string) {
  section.value = sectionFromRoute(route)
  emit('navigate', route)
}

async function revealActiveSidebarItem() {
  await nextTick()
  const active = sidebarNav.value?.querySelector<HTMLElement>('button.active')
  active?.scrollIntoView({
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    block: 'nearest',
    inline: 'nearest',
  })
}

async function usbSaveConfig() {
  const current = await api.getConfig()
  const patch = savedAudio.value && config.value
    ? audioConfigPatch(savedAudio.value, config.value.audio) : {}
  return { ...current, usb: { ...config.value!.usb, network_sharing: Boolean(config.value!.usb.network_adapter && current.usb.network_sharing) }, audio: { ...current.audio, ...patch } }
}

function showDisplayCheck(result: DisplayConfigCheck, check: CheckDisplayConfig) {
  if (result.config && config.value) config.value.video = result.config.video
  if (result.status === 'applied') {
    pendingDisplayCheck.value = undefined
    message.success(t('settings.success', 'Settings saved'))
  } else {
    pendingDisplayCheck.value = { status: result.status, check }
  }
}

async function retryDisplayCheck() {
  if (saving.value || !pendingDisplayCheck.value) return
  const { check } = pendingDisplayCheck.value
  saving.value = true
  try {
    showDisplayCheck(await check(), check)
  } finally {
    saving.value = false
  }
}

async function saveDisplay() {
  if (!config.value || saving.value || !canSaveDisplay.value) return
  saving.value = true
  pendingDisplayCheck.value = undefined
  try {
    const result = await saveDisplayConfig(normalizeDisplayVideo(config.value.video), {
      load: api.getConfig,
      save: (draft) => api.saveConfig(draft, props.videoSessionId),
      consoleMode: props.embedded ? consoleState.value.videoMode : undefined,
      suspendMjpeg: suspendMjpegStreams,
      reconnect: async () => {
        try {
          await onekvm.reconnect()
        } catch (reason) {
          message.error(reason instanceof Error ? reason.message : String(reason))
        }
      },
    })
    if (result.status === 'saved') {
      savedNetworkSnapshot.value = networkConfigSnapshot(result.config.network)
      message.success(t('settings.success', 'Settings saved'))
    } else {
      showDisplayCheck(result, result.check)
    }
  } catch (reason) {
    message.error(reason instanceof Error ? reason.message : String(reason))
  } finally {
    saving.value = false
  }
}

async function save() {
  if (!config.value) return
  config.value.personalization.device_name = config.value.personalization.device_name.trim()
  config.value.personalization.custom_console_title = config.value.personalization.custom_console_title.trim()
  config.value.personalization.console_subtitle_parts = normalizeConsoleSubtitleParts(config.value.personalization)
  config.value.personalization.custom_console_subtitle = config.value.personalization.custom_console_subtitle.trim()
  config.value.personalization.toolbar_icons = normalizeToolbarIcons(config.value.personalization.toolbar_icons)
  delete (config.value.personalization as typeof config.value.personalization & {
    show_device_model?: boolean
  }).show_device_model
  saving.value = true
  try {
    const nextConfig = paneSection.value === 'usb' ? await usbSaveConfig() : config.value
    const response = await api.saveConfig(nextConfig, props.videoSessionId)
		if (response.network_apply?.pending) {
			setNetworkApplyStatus(response.network_apply)
		} else {
			message.success(t('settings.success', 'Settings saved'))
		}
		savedNetworkSnapshot.value = networkConfigSnapshot(nextConfig.network)
    if (paneSection.value === 'usb') {
      const audio = normalizeAudioConfig(await api.getAudioConfig())
      config.value.audio = audio
      savedAudio.value = { ...audio }
    }
	} catch (reason) {
		if (section.value === 'network' && !(reason instanceof APIError)) {
			const status = pendingNetworkStatus()
			setNetworkApplyStatus(status, true)
			message.warning(status.new_addresses?.length
				? t('network.confirm.connectionLost', 'The connection was interrupted. Open the device at its new address and confirm within 60 seconds; otherwise the old configuration will return automatically.')
				: t('network.confirm.connectionLostNoNewAddress', 'The connection was interrupted. Reconnect to the device and confirm within 60 seconds; otherwise the old configuration will return automatically.'))
		} else {
			message.error(reason instanceof Error ? reason.message : String(reason))
		}
  } finally {
    saving.value = false
  }
}

async function savePersonalization() {
  if (!config.value || !personalizationValid.value) return
  const personalization = config.value.personalization
  personalization.device_name = personalization.device_name.trim()
  personalization.custom_console_title = personalization.custom_console_title.trim()
  personalization.console_subtitle_parts = normalizeConsoleSubtitleParts(personalization)
  personalization.custom_console_subtitle = personalization.custom_console_subtitle.trim()
  personalization.toolbar_icons = normalizeToolbarIcons(personalization.toolbar_icons)
  delete (personalization as typeof personalization & { show_device_model?: boolean }).show_device_model
  saving.value = true
  try {
    config.value.personalization = await api.savePersonalizationConfig(personalization)
    setMessagePlacement(config.value.personalization.message_placement)
    await nextTick()
    message.success(t('settings.success', 'Settings saved'))
  } catch (reason) {
    message.error(reason instanceof Error ? reason.message : String(reason))
  } finally {
    saving.value = false
  }
}

async function saveAudio() {
  if (!config.value || !savedAudio.value || !audioSettingsValid.value) return
  saving.value = true
  try {
    const patch = audioConfigPatch(savedAudio.value, config.value.audio)
    if (Object.keys(patch).length) await api.patchAudioConfig(patch)
    const audio = normalizeAudioConfig(await api.getAudioConfig())
    config.value.audio = audio
    savedAudio.value = { ...audio }
    message.success(t('settings.success', 'Settings saved'))
  } catch (reason) {
    message.error(reason instanceof Error ? reason.message : String(reason))
  } finally {
    saving.value = false
  }
}

async function saveKeyboardShortcuts() {
  if (!config.value || !keyboardShortcutsValid.value) return
  saving.value = true
  try {
    config.value.keyboard = await api.saveKeyboardConfig(config.value.keyboard)
    message.success(t('keyboard.shortcuts.deviceSaved', 'Device shortcuts saved'))
  } catch (reason) {
    message.error(reason instanceof Error ? reason.message : String(reason))
  } finally {
    saving.value = false
  }
}

const SYSTEM_ACTION_REQUEST_GRACE_MS = 6_000
const SYSTEM_ACTION_POLL_INTERVAL_MS = 2_000

function sleep(milliseconds: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, milliseconds))
}

type SystemActionDispatchResult =
  | { kind: 'accepted' | 'connection-lost' | 'pending' }
  | { kind: 'rejected'; error: APIError }

async function dispatchSystemAction(request: Promise<unknown>): Promise<SystemActionDispatchResult> {
  const result: Promise<SystemActionDispatchResult> = request
    .then(() => ({ kind: 'accepted' as const }))
    .catch((reason: unknown): SystemActionDispatchResult => reason instanceof APIError
      ? { kind: 'rejected', error: reason }
      : { kind: 'connection-lost' })
  return Promise.race([
    result,
    sleep(SYSTEM_ACTION_REQUEST_GRACE_MS).then<SystemActionDispatchResult>(() => ({ kind: 'pending' })),
  ])
}

function beginSystemAction(action: SystemAction) {
  systemActionRun += 1
  systemAction.value = action
  systemActionStage.value = 'submitting'
  systemActionInitialUptime.value = props.status?.uptime_seconds || 0
  systemActionInitiallyAuthenticated.value = auth.authenticated
  systemActionSawOffline.value = false
  return systemActionRun
}

function failSystemAction(token: number, reason: unknown) {
  if (token !== systemActionRun) return
  systemActionRun += 1
  systemAction.value = null
  resetting.value = false
  rebooting.value = false
  enteringRecovery.value = false
  message.error(reason instanceof Error ? reason.message : String(reason))
}

function reloadWithoutSettingsRoute() {
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`)
  window.location.reload()
}

function reloadCurrentPage() {
  window.location.reload()
}

async function waitForFactoryReset(token: number) {
  const deadline = Date.now() + 120_000
  systemActionStage.value = 'waiting'
  while (token === systemActionRun && Date.now() < deadline) {
    try {
      const status = await api.authStatus()
      if (!status.configured) {
        systemActionStage.value = 'complete'
        await refreshAuth()
        await sleep(700)
        if (token === systemActionRun) reloadWithoutSettingsRoute()
        return
      }
      systemActionStage.value = systemActionSawOffline.value ? 'offline' : 'waiting'
    } catch {
      systemActionSawOffline.value = true
      systemActionStage.value = 'offline'
    }
    await sleep(SYSTEM_ACTION_POLL_INTERVAL_MS)
  }
  if (token === systemActionRun) systemActionStage.value = 'timeout'
}

async function performFactoryReset() {
  if (systemAction.value) return
  resetting.value = true
  const token = beginSystemAction('factory-reset')
  const result = await dispatchSystemAction(api.factoryReset())
  if (token !== systemActionRun) return
  if (result.kind === 'rejected') {
    failSystemAction(token, result.error)
    return
  }
  await waitForFactoryReset(token)
}

async function waitForDeviceRestart(token: number) {
  const deadline = Date.now() + 180_000
  if (!systemActionSawOffline.value) systemActionStage.value = 'waiting'
  await sleep(1_000)
  while (token === systemActionRun && Date.now() < deadline) {
    if (systemActionSawOffline.value) {
      try {
        await api.authStatus()
        systemActionStage.value = 'complete'
        await sleep(900)
        if (token === systemActionRun) window.location.reload()
        return
      } catch {
        systemActionStage.value = 'offline'
        await sleep(SYSTEM_ACTION_POLL_INTERVAL_MS)
        continue
      }
    }
    try {
      const status = await api.getStatus()
      const uptimeReset = systemActionInitialUptime.value > status.uptime_seconds + 5
      if (uptimeReset) {
        systemActionStage.value = 'complete'
        await sleep(900)
        if (token === systemActionRun) window.location.reload()
        return
      }
      systemActionStage.value = 'waiting'
    } catch {
      try {
        const authStatus = await api.authStatus()
        if (systemActionInitiallyAuthenticated.value && !authStatus.authenticated) {
          systemActionStage.value = 'complete'
          await sleep(900)
          if (token === systemActionRun) window.location.reload()
          return
        }
        systemActionStage.value = 'waiting'
      } catch {
        systemActionSawOffline.value = true
        systemActionStage.value = 'offline'
      }
    }
    await sleep(SYSTEM_ACTION_POLL_INTERVAL_MS)
  }
  if (token === systemActionRun) systemActionStage.value = 'timeout'
}

async function performSystemReboot() {
  if (systemAction.value) return
  rebooting.value = true
  const token = beginSystemAction('reboot')
  const result = await dispatchSystemAction(api.rebootSystem())
  if (token !== systemActionRun) return
  if (result.kind === 'rejected') {
    failSystemAction(token, result.error)
    return
  }
  await waitForDeviceRestart(token)
}

async function waitForRecoveryDisconnect(token: number) {
  const deadline = Date.now() + 60_000
  systemActionStage.value = 'waiting'
  await sleep(1_000)
  while (token === systemActionRun && Date.now() < deadline) {
    try {
      await api.getStatus()
    } catch {
      systemActionSawOffline.value = true
      systemActionStage.value = 'complete'
      return
    }
    await sleep(SYSTEM_ACTION_POLL_INTERVAL_MS)
  }
  if (token === systemActionRun) systemActionStage.value = 'timeout'
}

async function performEnterRecovery(network: RecoveryNetworkSettings) {
  if (systemAction.value) return
  enteringRecovery.value = true
  const token = beginSystemAction('recovery')
  const result = await dispatchSystemAction(api.enterRecovery(network))
  if (token !== systemActionRun) return
  if (result.kind === 'rejected') {
    failSystemAction(token, result.error)
    return
  }
  await waitForRecoveryDisconnect(token)
}

function continueWaitingForSystemAction() {
  const action = systemAction.value
  if (!action) return
  const token = ++systemActionRun
  if (action === 'factory-reset') void waitForFactoryReset(token)
  else if (action === 'reboot') void waitForDeviceRestart(token)
  else void waitForRecoveryDisconnect(token)
}

function confirmFactoryReset() {
  dialog.warning({
    title: t('settings.factoryReset.title', 'Restore factory settings'),
    content: t('settings.factoryReset.confirm', 'All OneKVM settings and the login account will be removed. Continue?'),
    positiveText: t('settings.factoryReset.action', 'Restore'),
    negativeText: t('common.cancel', 'Cancel'),
    positiveButtonProps: { type: 'error' },
    onPositiveClick: () => {
      void performFactoryReset()
    },
  })
}

function confirmSystemReboot() {
  dialog.warning({
    title: t('settings.rebootDevice.title', 'Restart device'),
    content: t('settings.rebootDevice.confirm', 'The device will restart and the current session will end. Continue?'),
    positiveText: t('settings.rebootDevice.confirmAction', 'Restart'),
    negativeText: t('common.cancel', 'Cancel'),
    positiveButtonProps: { type: 'warning' },
    onPositiveClick: () => {
      void performSystemReboot()
    },
  })
}

function confirmEnterRecovery() {
  recoveryEntryOpen.value = true
}

function syncSettingsAppLayout(event?: MediaQueryListEvent) {
  // Window restore scales its visual bounds; responsive layout uses the unscaled content width.
  const width = settingsRoot.value?.clientWidth ?? window.innerWidth
  if (props.embedded && width <= 0) return
  mobileSettings.value = props.embedded ? width <= 760 : event?.matches ?? Boolean(settingsAppQuery?.matches)
}

onMounted(() => {
  pageMounted.value = true
  window.addEventListener('onekvm:extensions-changed', onExtensionsChanged)
  window.addEventListener('onekvm-themechange', applyPluginFrameTheme)
  settingsAppQuery = window.matchMedia(SETTINGS_APP_QUERY)
  syncSettingsAppLayout()
  if (props.embedded && settingsRoot.value) {
    settingsResizeObserver = new ResizeObserver(() => syncSettingsAppLayout())
    settingsResizeObserver.observe(settingsRoot.value)
  }
  settingsAppQuery.addEventListener('change', syncSettingsAppLayout)
	ensureSectionData(paneSection.value)
	// Fetch the shared configuration without showing a spinner over an
	// extension page. This keeps the first switch to a config-backed page from
	// replacing the current page with an empty loading frame.
	void load(false)
	// The extension catalog contributes pages to the sidebar. Load this small
	// summary when the settings shell opens so the navigation is complete before
	// the user enters the Plugins section; page-specific extension data remains
	// lazy-loaded by ensureSectionData().
	void loadExtensions()
	clockTimer = window.setInterval(() => {
		clockTick.value = Date.now()
		if (networkApply.value?.pending &&
			(networkApplySeconds.value === 0 || Date.now() - networkApplyLastPoll >= 3_000)) {
			networkApplyLastPoll = Date.now()
			void refreshNetworkApplyStatus(networkApplySeconds.value === 0)
		}
	}, 1000)
})
onBeforeUnmount(() => {
  pageMounted.value = false
  stopDisplayRetry()
  window.removeEventListener('onekvm:extensions-changed', onExtensionsChanged)
  window.removeEventListener('onekvm-themechange', applyPluginFrameTheme)
  settingsAppQuery?.removeEventListener('change', syncSettingsAppLayout)
  settingsAppQuery = null
  settingsResizeObserver?.disconnect()
  systemActionRun += 1
  stopPluginFrameObserver()
  if (clockTimer !== null) window.clearInterval(clockTimer)
})

watch([sections, section, () => auth.loading], ([available]) => {
  if (auth.loading) return
  if (isSettingsIndex(section.value)) return
  if (!extensionsLoaded.value && section.value.startsWith('extension:')) return
  if (section.value.startsWith('extension:') && activeExtensionSummary.value) return
  if (!available.some(({ key }) => key === section.value)) {
    const fallback = section.value === 'users'
      ? 'system'
      : props.route.replace(/^\/+/, '').startsWith('cloud/') ? 'cloud' : 'plugins'
    emit('navigate', fallback)
  }
})
watch(() => props.route, (route) => {
  section.value = sectionFromRoute(route)
  if (!isSettingsIndex(section.value)) lastDetailSection.value = section.value
})
watch(section, (value) => {
  if (!isSettingsIndex(value)) lastDetailSection.value = value
})
watch(activeExtensionSummary, (extension, previous) => {
  void loadExtensionDetail(extension, Boolean(extension && extension.id !== previous?.id))
}, { immediate: true })
watch(mobileSettings, (mobile) => {
  if (mobile || !isSettingsIndex(section.value)) return
  const fallback = lastDetailSection.value
  section.value = fallback
  emit('navigate', routeFromSection(fallback))
})
watch([section, visibleSections], () => {
  if (mobileSettings.value) return
  void revealActiveSidebarItem()
}, { flush: 'post', immediate: true })
watch(activeExtensionURL, () => {
  stopPluginFrameObserver()
  pluginFrameHeight.value = null
})
watch(paneSection, (value, previous) => {
  if (!pageMounted.value) return
  ensureSectionData(value)
  if (value === previous) return
  void nextTick(() => {
    // Every settings page owns its scroll position. Reset the shared scroll
    // container after navigation so a tall plugin page cannot leave the next
    // page clipped or make the browser clamp the scroll position mid-frame.
    settingsMain.value?.scrollTo({ top: 0, behavior: 'auto' })
  })
}, { immediate: true })

watch(() => [props.status?.audio.enabled, props.status?.audio.source, props.status?.audio.quality,
  props.status?.audio.channels, props.status?.audio.microphone_available] as const, () => {
  if (!config.value || !savedAudio.value || !props.status || saving.value) return
  const incoming = props.status.audio
  const latest: Partial<AudioConfig> = {
    enabled: incoming.enabled, source: incoming.source || 'usb', microphone: Boolean(incoming.microphone_available),
  }
  if (['low', 'medium', 'high', 'pcm'].includes(incoming.quality || '')) latest.quality = incoming.quality as AudioConfig['quality']
  if (incoming.channels === 'mono' || incoming.channels === 'stereo') latest.channels = incoming.channels
  const base = { ...savedAudio.value }
  const draft = { ...config.value.audio }
  for (const key of Object.keys(latest) as (keyof AudioConfig)[]) {
    if (draft[key] === base[key]) {
      Object.assign(draft, { [key]: latest[key] })
      Object.assign(base, { [key]: latest[key] })
    }
  }
  config.value.audio = draft
  savedAudio.value = base
})
</script>

<template>
  <div ref="settingsRoot" class="advanced-settings-root">
  <section class="advanced-settings-page" :class="settingsPageClass">
    <header v-if="!embedded" class="advanced-settings-header">
      <div v-if="fileTransfer.uploading || mediaTransfer.uploading" class="toolbar-temporary-actions" data-toolbar-temporary-tasks>
        <MediaTransferIndicator
          :state="fileTransfer"
          task-id="files"
          :tooltip-disabled="mobileSettings"
          always-visible
          @restore="fileManagerPage?.restoreUploadDialog()"
        />
        <MediaTransferIndicator
          :state="mediaTransfer"
          :tooltip-disabled="mobileSettings"
          always-visible
          @restore="emit('restore-media-transfer')"
        />
      </div>
      <div v-if="fileTransfer.uploading || mediaTransfer.uploading" class="toolbar-separator toolbar-temporary-separator" role="separator" aria-orientation="vertical" />
      <n-button
        quaternary
        size="small"
        class="advanced-settings-back"
        :aria-label="settingsBackLabel"
        @click="onSettingsBack"
      >
        <template #icon><ArrowLeft /></template>
        {{ settingsBackLabel }}
      </n-button>
      <img v-if="!mobileSettings" class="brand-mark" src="/brand/onekvm-app-icon.svg" alt="OneKVM" />
      <div v-if="!mobileSettings || mobileDetail" class="advanced-settings-heading">
        <strong>{{ settingsHeaderTitle }}</strong>
        <span v-if="!mobileDetail" class="advanced-settings-device">{{ deviceVariant }}</span>
      </div>
      <div class="advanced-settings-account">
        <n-dropdown trigger="click" placement="bottom-end" :options="accountOptions" :menu-props="themeMenuProps" @select="selectAccount">
          <n-tooltip>
            <template #trigger>
              <n-button
                quaternary
                size="small"
                class="account-button"
                :aria-label="t('settings.account.title', 'Account')"
              >
                <template #icon><CircleUserRound /></template>
                <span class="button-label account-name">{{ auth.username }}</span>
              </n-button>
            </template>
            {{ t('settings.account.title', 'Account') }}
          </n-tooltip>
        </n-dropdown>
      </div>
    </header>

    <div class="advanced-settings-layout">
      <aside class="advanced-settings-sidebar">
        <div class="advanced-settings-nav-heading" aria-hidden="true">{{ t('settings.advancedSettings.title', 'Advanced settings') }}</div>
        <nav ref="sidebarNav" :aria-label="t('settings.advancedSettings.title', 'Advanced settings')">
          <button
            v-for="item in visibleSections"
            :key="item.key"
            type="button"
            :class="{
              active: settingsSidebarActive(item.key, section, activeExtensionParent),
              'group-active': settingsSidebarGroupActive(item.key, section, activeExtensionParent),
              'plugin-child': Boolean(item.parent),
            }"
            :aria-current="settingsSidebarActive(item.key, section, activeExtensionParent) ? 'page' : undefined"
            :aria-busy="sidebarItemLoading(item)"
            :aria-expanded="item.key === 'plugins' ? pluginsExpanded : undefined"
            @click="selectSidebar(item)"
          >
            <LoaderCircle v-if="sidebarItemLoading(item)" class="sidebar-loading-icon spin" :size="17" />
            <img v-else-if="item.iconURL" class="sidebar-custom-icon" :src="item.iconURL" alt="" />
            <component v-else :is="item.icon" :size="17" />
            <span>{{ item.label }}</span>
            <ChevronDown
              v-if="item.key === 'plugins'"
              class="sidebar-group-chevron"
              :class="{ collapsed: !pluginsExpanded }"
              :size="14"
            />
          </button>
        </nav>
      </aside>

      <div class="advanced-settings-panes">
        <div v-if="mobileSettings" class="advanced-settings-index-pane">
          <SettingsAppList
            :title="t('settings.advancedSettings.title', 'Advanced settings')"
            :subtitle="deviceVariant"
            :groups="settingsListGroups"
            @select="selectSettingsItem"
          />
        </div>
        <main ref="settingsMain" class="advanced-settings-main">
        <div class="advanced-settings-view">
            <header class="advanced-settings-section-header">
              <n-button v-if="embedded && mobileDetail" quaternary size="small" :aria-label="settingsBackLabel" @click="onSettingsBack">
                <template #icon><ArrowLeft /></template>
              </n-button>
              <h1>{{ activeTitle }}</h1>
              <n-button
                v-if="activeExtensionStandaloneURL"
                tag="a"
                :href="activeExtensionStandaloneURL"
                target="_blank"
                rel="noopener noreferrer"
                secondary
                size="small"
              >
                <template #icon><ExternalLink /></template>
                {{ t('common.openInNewTab', 'Open in new tab') }}
              </n-button>
            </header>

            <n-alert v-if="error || extensionError || systemDetailsError" type="error" :bordered="false">{{ error || extensionError || systemDetailsError }}</n-alert>
            <n-spin
              class="advanced-settings-content"
              :class="{ 'extension-content-spin': extensionPageLoading }"
              :show="contentLoading"
              :aria-busy="contentLoading"
            >
              <section v-if="paneSection === 'display' && config" class="advanced-settings-section">
                <DisplayConfigStatus
                  v-if="pendingDisplayCheck"
                  :status="pendingDisplayCheck.status"
                  :busy="saving"
                  @check="retryDisplayCheck"
                />
                <n-alert v-if="!canEditVideo" type="info" :bordered="false">
                  {{ t('settings.advancedSettings.displaySecondary', 'Another connection controls the video settings. They cannot be changed here.') }}
                </n-alert>
                <DisplaySettingsForm
                  v-model="config.video"
                  :disabled="saving || !canEditVideo"
                  :read-only="schema?.read_only"
                  :capabilities="schema?.capabilities"
                  :video-codecs="schema?.video_codecs"
                  :video-bitrate-range="schema?.video_bitrate_kbps"
                  :supports-color-range="schema ? schema.capabilities?.video_color_range === true : undefined"
                />
                <footer class="advanced-settings-actions display-settings-actions">
                  <n-button :disabled="saving" @click="reloadDisplay">{{ t('common.refresh', 'Reload') }}</n-button>
                  <n-button type="primary" :loading="saving" :disabled="!canSaveDisplay" @click="saveDisplay">
                    <template #icon><Save /></template>
                    {{ t('common.save', 'Save') }}
                  </n-button>
                </footer>
              </section>

              <section v-else-if="paneSection === 'personalization' && config" class="advanced-settings-section">
                <PersonalizationSettingsForm
                  v-model="config.personalization"
                  :hostname="config.network.hostname || status?.network.hostname || ''"
                  :device-model="deviceVariant"
                  :disabled="saving"
                  @validity="personalizationValid = $event"
                  @local-settings="personalizationLocalSettings = $event"
                />
                <footer v-if="!personalizationLocalSettings" class="advanced-settings-actions">
                  <n-button :disabled="saving" @click="load">{{ t('common.refresh', 'Reload') }}</n-button>
                  <n-button type="primary" :loading="saving" :disabled="!personalizationValid" @click="savePersonalization">
                    <template #icon><Save /></template>
                    {{ t('common.save', 'Save') }}
                  </n-button>
                </footer>
              </section>

              <section v-else-if="paneSection === 'keyboard' && config" class="advanced-settings-section">
				<div class="system-control-list keyboard-layout-setting">
					<div>
						<dt>{{ t('keyboard.layout', 'Keyboard layout') }}</dt>
						<dd>
							<n-select
								v-model:value="config.keyboard.layout"
								:options="keyboardLayoutOptions"
								:disabled="saving"
							/>
							<small>{{ t('keyboard.layoutHint', 'Select the layout configured on the remote host.') }}</small>
						</dd>
					</div>
				</div>
                <KeyboardShortcutEditor
                  v-model="config.keyboard.shortcuts"
                  :disabled="saving"
                  @validity="keyboardShortcutsValid = $event"
                />
                <footer class="advanced-settings-actions">
                  <n-button :disabled="saving" @click="load">{{ t('common.refresh', 'Reload') }}</n-button>
                  <n-button
                    type="primary"
                    :loading="saving"
                    :disabled="!keyboardShortcutsValid"
                    @click="saveKeyboardShortcuts"
                  >
                    <template #icon><Save /></template>
                    {{ t('common.save', 'Save') }}
                  </n-button>
                </footer>
              </section>

              <section v-else-if="paneSection === 'audio' && config" class="advanced-settings-section">
                <AudioSettingsForm
                  v-model="config.audio"
                  :usb="config.usb"
                  :gadget="status?.hid?.gadget"
                  :sources="status?.audio.sources ?? schema?.audio_sources"
                  :disabled="saving || schema?.capabilities.audio === false"
                  @validity="audioSettingsValid = $event"
                />
                <footer class="advanced-settings-actions">
                  <n-button :disabled="saving" @click="load">{{ t('common.refresh', 'Reload') }}</n-button>
                  <n-button type="primary" :loading="saving" :disabled="!audioSettingsValid || schema?.capabilities.audio === false" @click="saveAudio">
                    <template #icon><Save /></template>
                    {{ t('common.save', 'Save') }}
                  </n-button>
                </footer>
              </section>

              <section v-else-if="paneSection === 'usb' && config" class="advanced-settings-section">
                <USBSettingsForm
                  v-model="config.usb"
                  v-model:audio="config.audio"
                  :gadget="status?.hid?.gadget"
                  :disabled="saving"
                  @validity="usbSettingsValid = $event"
                />
                <footer class="advanced-settings-actions">
                  <n-button :disabled="saving" @click="load">{{ t('common.refresh', 'Reload') }}</n-button>
                  <n-button type="primary" :loading="saving" :disabled="!usbSettingsValid" @click="save">
                    <template #icon><Save /></template>
                    {{ t('common.save', 'Save') }}
                  </n-button>
                </footer>
              </section>

              <section v-else-if="paneSection === 'network' && config" class="advanced-settings-section">
                <NetworkInterfaceManager
                  v-model="config.network"
                  :disabled="saving"
                  :wireguard-available="schema?.capabilities?.wireguard !== false"
                  :ip-tunnels-available="schema?.capabilities?.ip_tunnels !== false"
                  :openvpn-available="schema?.capabilities?.openvpn !== false"
                  :pppoe-available="schema?.capabilities?.pppoe !== false"
                  :pptp-available="schema?.capabilities?.pptp !== false"
                  :l2tp-available="schema?.capabilities?.l2tp !== false"
                  :wifi-available="status?.network?.wifi_available === true"
                  @validity="networkEditorsValid = $event"
                  @install-environment="installNetworkEnvironment"
                />
				<HostnameSettingsForm
				  v-model="config.network.hostname"
				  :mdns="config.network.mdns"
				  :disabled="saving"
				  @update:mdns="config.network.mdns = $event"
				/>
				<DiscoverySettingsForm
				  v-model="config.network.discovery_url"
				  :enabled="config.network.discovery_enabled"
				  :use-custom-url="config.network.use_custom_discovery_url"
				  :disabled="saving"
				  @update:enabled="config.network.discovery_enabled = $event"
				  @update:use-custom-url="config.network.use_custom_discovery_url = $event"
				/>
				<ProxySettingsForm
				  :model-value="config.network.proxy"
				  :disabled="saving"
				  @update:model-value="config.network.proxy = $event"
				/>
				<WebRtcIceSettingsForm
				  :model-value="config.network.webrtc"
				  :disabled="saving"
				  @update:model-value="config.network.webrtc = $event"
				/>
				<DNSSettingsForm
				  :model-value="systemDNS"
				  @update:model-value="systemDNS = $event"
				  :custom-dns-enabled="systemCustomDNS"
				  :automatic-servers="automaticDNSServers"
				  :dnssec="config.network.dnssec"
				  :disabled="saving"
				  @update:custom-dns-enabled="systemCustomDNS = $event"
				  @update:dnssec="config.network.dnssec = $event"
				/>
                <NetworkSharingSettings :config="config" :status="status" :video-session-id="videoSessionId" :disabled="saving || Boolean(networkApply?.pending)" @update:usb="config.usb = $event" />
				<ActiveRoutesPanel />
				<StaticRoutesForm
				  v-model="config.network.static_routes"
				  :interfaces="routeInterfaceNames"
				  :disabled="saving"
				/>
                <footer class="advanced-settings-actions">
                  <n-button @click="load">{{ t('common.refresh', 'Reload') }}</n-button>
                  <n-button
                    type="primary"
                    :loading="saving"
                    :disabled="!networkDirty || !networkEditorsValid || !validHostname(config.network.hostname) || !isNetworkConfigValid(config.network)"
                    @click="save"
                  >
                    <template #icon><Save /></template>
                    {{ t('settings.network.save', 'Apply') }}
                  </n-button>
                </footer>
              </section>

              <section v-else-if="paneSection === 'firewall'" class="advanced-settings-section">
                <FirewallSettingsPage :catalog="extensions" :catalog-loading="extensionsLoading" @catalog="updateExtensions" @open-plugins="selectSettingsItem('plugins')" />
              </section>

              <section v-else-if="paneSection === 'cloud'" class="advanced-settings-section">
                <CloudProvidersPage
                  :catalog="extensions"
                  :loading="extensionsLoading"
                  @catalog="updateExtensions"
                  @open="openCloudProvider"
                  @manage="manageCloudProvider"
                  @open-plugins="manageCloudProvider"
                />
              </section>

              <section v-else-if="paneSection === 'plugins'" class="advanced-settings-section">
                <ExtensionManager
                  :active="paneSection === 'plugins'"
                  :catalog="extensions"
                  :catalog-loading="extensionsLoading"
                  :focus="pluginFocus"
                  @catalog="updateExtensions"
                  @focused="pluginFocus = ''"
                />
              </section>

              <section v-else-if="activeExtension" class="advanced-settings-section plugin-page-section">
                <ExtensionServiceRecovery :extension="activeExtension" @updated="updateExtensionDetail" />
                <ExtensionVuePage
                  v-if="activeExtension.page?.renderer === 'vue' || activeExtension.page?.renderer === 'web-component'"
                  :extension="activeExtension"
                  @updated="updateExtensionDetail"
                />
                <ExtensionLayoutPage
                  v-else-if="activeExtension.page?.renderer === 'layout'"
                  :extension="activeExtension"
                  @updated="updateExtensionDetail"
                />
                <iframe
                  v-else
                  ref="pluginFrame"
                  class="plugin-page-frame"
                  :src="activeExtensionURL"
                  :title="activeExtension.page?.title || activeExtension.name"
                  :style="pluginFrameHeight ? { height: `${pluginFrameHeight}px` } : undefined"
                  sandbox="allow-forms allow-scripts allow-same-origin"
                  @load="observePluginFrame"
                />
              </section>

              <section v-else-if="paneSection === 'resources'" class="advanced-settings-section">
                <ResourceMonitorPage :extensions="extensions" :can-manage="canManageSettings" :gadget="status?.hid?.gadget" />
              </section>

              <section v-else-if="paneSection === 'sessions'" class="advanced-settings-section">
                <OnlineSessionsPage :actual-codec="status?.video.actual_codec" />
              </section>

              <section v-else-if="paneSection === 'services'" class="advanced-settings-section">
                <ServicesPage :extensions="extensions" :request-services="requestServices" @navigate="navigateFromService" />
              </section>

              <section v-else-if="paneSection === 'security'" class="advanced-settings-section">
                <SecuritySettingsPage />
              </section>

              <section v-else-if="paneSection === 'notifications'" class="advanced-settings-section">
                <NotificationSettingsPage
                  :catalog="extensions"
                  @open-plugins="selectSettingsItem('plugins')"
                  @open-plugin="openPluginSettings"
                />
              </section>

              <section v-else-if="paneSection === 'logs'" class="advanced-settings-section">
                <LogsPage />
              </section>

              <section v-else-if="paneSection === 'files' && canManageSettings" class="advanced-settings-section">
                <FileManagerPage ref="fileManagerPage" @upload-state="fileTransfer = $event" />
              </section>

              <section v-else-if="paneSection === 'users' && canManageUsers" class="advanced-settings-section">
                <UserManagement
                  :auth="auth"
                  :current-username="auth.username"
                  layout="list"
                />
              </section>

              <section v-else-if="activeProductSection" class="advanced-settings-section">
                <component :is="activeProductSection.component" />
              </section>

              <section v-else-if="paneSection === 'system'" class="advanced-settings-section">
                <template v-if="status">
                  <header class="system-device-overview">
                    <div class="system-device-icon"><ServerCog :size="30" /></div>
                    <div class="system-device-identity">
                      <h2>{{ status.identity?.device_name || status.network.hostname || 'OneKVM' }}</h2>
                      <p>{{ deviceVariant }}</p>
                    </div>
                    <span class="system-online-state">
                      <span />{{ t('settings.advancedSettings.systemPage.online', 'Online') }}
                    </span>
                  </header>

                  <section class="system-settings-group">
                    <h2>{{ t('settings.advancedSettings.systemPage.deviceSpecifications', 'Device specifications') }}</h2>
                    <dl class="system-spec-cards">
                      <div>
                        <dt>
                          <Cpu :size="17" />{{ t('settings.advancedSettings.systemPage.processor', 'Processor') }}
                          <SystemSpecBadge
                            v-if="status.system?.architecture"
                            :value="status.system.architecture"
                            :label="t('settings.advancedSettings.systemPage.processorArchitecture', 'Processor architecture')"
                            :description="t('settings.advancedSettings.systemPage.processorArchitectureHint', 'The processor instruction set, such as arm64 or riscv64.')"
                          />
                        </dt>
                        <dd>{{ status.system?.processor || '-' }}<small v-if="status.system?.soc_name" class="system-spec-detail">SoC: {{ status.system.soc_name }}</small></dd>
                      </div>
                      <SystemMemorySpec
                        :physical-bytes="status.system?.memory_physical_bytes"
                        :memory-type="status.system?.memory_type"
                        :managed-bytes="status.system?.memory_total_bytes"
                        :hardware-reserved-bytes="status.system?.memory_hardware_reserved_bytes"
                        :linux-reserved-bytes="status.system?.memory_linux_reserved_bytes"
                      />
                      <div>
                        <dt>
                          <HardDrive :size="17" />{{ t('settings.advancedSettings.systemPage.storage', 'Storage') }}
                          <SystemSpecBadge
                            v-if="status.system?.storage_type"
                            :value="status.system.storage_type"
                            :label="t('settings.advancedSettings.systemPage.storageType', 'Storage type')"
                            :description="t('settings.advancedSettings.systemPage.storageTypeHint', 'The storage medium used by the system, such as an SD card or eMMC.')"
                          />
                        </dt>
                        <dd>
                          {{ formatStorageCapacity(storageCapacityBytes) }}
                          <small v-if="storagePartitions.length && storageUnallocatedBytes > 1024 * 1024" class="system-spec-detail">
                            {{ t('settings.advancedSettings.systemPage.storagePartitioned', 'Partitioned') }} {{ formatStorageBytes(storagePartitionBytes) }}
                            · {{ t('settings.advancedSettings.systemPage.storageUnallocated', 'Unallocated') }} {{ formatStorageBytes(storageUnallocatedBytes) }}
                          </small>
                        </dd>
                      </div>
                      <div>
                        <dt><Boxes :size="17" />{{ t('screen.deviceVariant', 'Device variant') }}</dt>
                        <dd>{{ deviceVariant }}</dd>
                      </div>
                    </dl>

                    <div v-if="storagePartitions.length" class="storage-layout">
                      <h3>{{ t('settings.advancedSettings.systemPage.storageLayout', 'Storage layout') }}</h3>
                      <div class="storage-partition-bar" role="img" :aria-label="t('settings.advancedSettings.systemPage.storageLayout', 'Storage layout')">
                        <n-tooltip
                          v-for="partition in storagePartitions"
                          :key="partition.device"
                          trigger="hover"
                          placement="top"
                        >
                          <template #trigger>
                            <div
                              class="storage-partition-segment"
                              :class="[`role-${partition.role}`, { highlighted: highlightedStoragePartition === partition.device }]"
                              :style="{ flexGrow: partition.total_bytes }"
                              tabindex="0"
                              :aria-label="`${partitionRoleLabel(partition.role)}: ${formatStorageBytes(partition.used_bytes)} / ${formatStorageBytes(partition.total_bytes)}`"
                              @mouseenter="highlightedStoragePartition = partition.device"
                              @mouseleave="highlightedStoragePartition = ''"
                              @focus="highlightedStoragePartition = partition.device"
                              @blur="highlightedStoragePartition = ''"
                            >
                              <span :style="{ width: `${partitionUsedPercent(partition)}%` }" />
                            </div>
                          </template>
                          <div class="storage-partition-tooltip">
                            <div class="storage-partition-title">
                              <strong>{{ partitionRoleLabel(partition.role) }}</strong>
                              <n-tag v-if="partition.filesystem" size="tiny" round :bordered="false" class="storage-partition-filesystem-badge">{{ partition.filesystem }}</n-tag>
                              <n-tag v-if="partition.active" size="tiny" round type="success" :bordered="false" class="storage-partition-active-badge">
                                {{ t('settings.advancedSettings.systemPage.activePartition', 'Active') }}
                              </n-tag>
                            </div>
                            <span class="storage-partition-device">
                              <span class="storage-partition-device-name">{{ partition.device }}</span>
                            </span>
                            <span>
                              {{ t('settings.advancedSettings.systemPage.partitionUsed', 'Used') }}:
                              {{ formatStorageBytes(partition.used_bytes) }} / {{ formatStorageBytes(partition.total_bytes) }}
                            </span>
                          </div>
                        </n-tooltip>
                      </div>
                      <ul class="storage-partition-legend">
                        <li
                          v-for="partition in storagePartitions"
                          :key="`legend-${partition.device}`"
                          :class="[`role-${partition.role}`, { highlighted: highlightedStoragePartition === partition.device }]"
                          @mouseenter="highlightedStoragePartition = partition.device"
                          @mouseleave="highlightedStoragePartition = ''"
                        >
                          <i />
                          <div>
                            <div class="storage-partition-title">
                              <strong>{{ partitionRoleLabel(partition.role) }}</strong>
                              <n-tag v-if="partition.filesystem" size="tiny" round :bordered="false" class="storage-partition-filesystem-badge">{{ partition.filesystem }}</n-tag>
                              <n-tag v-if="partition.active" size="tiny" round type="success" :bordered="false" class="storage-partition-active-badge">
                                {{ t('settings.advancedSettings.systemPage.activePartition', 'Active') }}
                              </n-tag>
                            </div>
                            <small class="storage-partition-meta">
                              <span class="storage-partition-device-name">{{ partition.device }}</span>
                            </small>
                          </div>
                          <span>
                            {{ t('settings.advancedSettings.systemPage.partitionUsed', 'Used') }}
                            <strong>{{ formatStorageBytes(partition.used_bytes) }}</strong> / {{ formatStorageBytes(partition.total_bytes) }}
                            <em>{{ formatPartitionPercent(partition) }}</em>
                          </span>
                          <div
                            class="storage-partition-usage"
                            role="progressbar"
                            :aria-label="`${partitionRoleLabel(partition.role)} ${t('settings.advancedSettings.systemPage.partitionUsed', 'Used')}`"
                            :aria-valuenow="partitionUsedPercent(partition)"
                            aria-valuemin="0"
                            aria-valuemax="100"
                          >
                            <span
                              :class="{ visible: partition.used_bytes > 0 }"
                              :style="{ width: `${partitionUsedPercent(partition)}%` }"
                            />
                          </div>
                        </li>
                      </ul>
                    </div>
                  </section>

                  <section class="system-settings-group">
                    <div class="system-settings-group-header">
                      <h2>{{ t('settings.advancedSettings.systemPage.osSpecifications', 'OneKVM OS specifications') }}</h2>
                      <n-button size="small" secondary tag="a" :href="machineIssueURL(status.machine || schema?.machine)" target="_blank" rel="noopener noreferrer">
                        <template #icon><ExternalLink :size="14" aria-hidden="true" /></template>
                        {{ t('settings.advancedSettings.systemPage.reportBug', 'Report a bug') }}
                      </n-button>
                    </div>
                    <dl class="system-spec-list">
                      <div class="system-spec-edition">
                        <dt>{{ t('settings.advancedSettings.systemPage.edition', 'Edition') }}</dt>
                        <dd>OneKVM OS</dd>
                      </div>
                      <div>
                        <dt>{{ t('settings.advancedSettings.systemPage.version', 'Version') }}</dt>
                        <dd>{{ status.version || '-' }}</dd>
                      </div>
                      <div>
                        <dt>{{ t('settings.advancedSettings.systemPage.kernelVersion', 'Linux kernel') }}</dt>
                        <dd>{{ status.system?.kernel_version || '-' }}</dd>
                      </div>
                      <SystemCertificateFingerprint />
                      <div>
                        <dt>{{ t('settings.advancedSettings.systemPage.uptime', 'Uptime') }}</dt>
                        <dd>{{ formatUptime(deviceUptime) }}</dd>
                      </div>
                    </dl>
                  </section>

                  <section class="system-settings-group">
                    <h2>{{ t('settings.advancedSettings.systemPage.deviceStatus', 'Device status') }}</h2>
                    <ul class="system-status-list">
                      <li>
                        <MonitorUp :size="18" />
                        <span>{{ t('settings.advancedSettings.systemPage.hdmiInput', 'HDMI input') }}</span>
                        <strong class="system-state-value" :class="{ connected: status.video.hdmi_connected }">
                          <span />{{ connectionLabel(status.video.hdmi_connected) }}
                        </strong>
                      </li>
                      <li>
                        <Keyboard :size="18" />
                        <span>{{ t('settings.advancedSettings.systemPage.hid', 'Keyboard and mouse') }}</span>
                        <strong
                          class="system-state-value"
                          :class="{ connected: status.hid.connected, unavailable: !status.hid.available }"
                        >
                          <span />{{ connectionLabel(status.hid.connected, status.hid.available) }}
                        </strong>
                      </li>
                      <li>
                        <Cable :size="18" />
                        <span>{{ t('settings.advancedSettings.systemPage.ethernet', 'Ethernet') }}</span>
                        <strong class="system-state-value" :class="{ connected: status.network.ethernet_connected }">
                          <span />{{ connectionLabel(status.network.ethernet_connected) }}
                        </strong>
                      </li>
                      <li>
                        <Wifi :size="18" />
                        <span>{{ t('settings.advancedSettings.systemPage.wifi', 'Wi-Fi') }}</span>
                        <strong
                          class="system-state-value"
                          :class="{ connected: status.network.wifi_connected, unavailable: !status.network.wifi_available }"
                        >
                          <span />{{ connectionLabel(status.network.wifi_connected, status.network.wifi_available) }}
                        </strong>
                      </li>
                    </ul>
                  </section>

                  <ConfigurationTransferPanel
                    v-if="hasPermission(auth, 'settings.manage')"
                    :disabled="systemAction !== null || Boolean(networkApply?.pending)"
                    :video-session-id="props.videoSessionId"
                    @applied="(response) => { if (response.network_apply) setNetworkApplyStatus(response.network_apply); void load() }"
                  />

                  <section class="system-settings-group system-recovery-group">
                    <h2>{{ t('settings.advancedSettings.systemPage.recovery', 'Recovery') }}</h2>
                    <div class="system-recovery-row">
                      <strong>{{ t('settings.rebootDevice.title', 'Restart device') }}</strong>
                      <n-button type="warning" secondary :loading="rebooting" :disabled="systemAction !== null" @click="confirmSystemReboot">
                        <template #icon><RefreshCw /></template>
                        {{ t('settings.rebootDevice.action', 'Restart') }}
                      </n-button>
                    </div>
                    <div class="system-recovery-row">
                      <strong>{{ t('settings.factoryReset.title', 'Restore factory settings') }}</strong>
                      <n-button type="error" secondary :loading="resetting" :disabled="systemAction !== null" @click="confirmFactoryReset">
                        <template #icon><RotateCcw /></template>
                        {{ t('settings.factoryReset.action', 'Restore') }}
                      </n-button>
                    </div>
                    <n-collapse class="system-recovery-tools" :default-expanded-names="[]">
                      <n-collapse-item name="tools" :title="t('settings.advancedSettings.systemPage.recoveryTools', 'Debug and recovery tools')" display-directive="if">
                        <div class="system-settings-group">
                          <SystemUSBADBDebug :disabled="systemAction !== null || !canManageSettings" />
                          <div v-if="schema?.capabilities?.recovery === true" class="system-recovery-row">
                            <strong>{{ t('settings.recoveryMode.title', 'Recovery') }}</strong>
                            <n-button type="warning" secondary :loading="enteringRecovery" :disabled="systemAction !== null" @click="confirmEnterRecovery">
                              <template #icon><LifeBuoy /></template>
                              {{ t('settings.recoveryMode.action', 'Enter') }}
                            </n-button>
                          </div>
                          <div class="system-recovery-row">
                            <strong>{{ t('settings.diagnostics.title', 'Download diagnostic data') }}</strong>
                            <n-button secondary :disabled="systemAction !== null" @click="diagnosticsOpen = true">
                              <template #icon><Download /></template>
                              {{ t('settings.diagnostics.action', 'Download') }}
                            </n-button>
                          </div>
                        </div>
                      </n-collapse-item>
                    </n-collapse>
                  </section>
                </template>
              </section>

              <section v-else-if="paneSection === 'time'" class="advanced-settings-section">
                <template v-if="systemTime">
                  <dl class="system-control-list">
                    <div>
                      <dt>{{ t('settings.advancedSettings.systemPage.regionFormat', 'Regional format') }}</dt>
                      <dd>
                        <n-select
                          v-model:value="selectedDeviceLanguage"
                          :options="languageOptions"
                        />
                      </dd>
                    </div>
                    <div>
                      <dt>{{ t('settings.advancedSettings.systemPage.timezone', 'Time zone') }}</dt>
                      <dd>
                        <n-select
                          v-model:value="selectedTimezone"
                          :options="timezoneOptions"
                          filterable
                          virtual-scroll
                        />
                        <TimezoneMap v-model="selectedTimezone" />
                      </dd>
                    </div>
                    <div>
                      <dt>{{ t('settings.advancedSettings.systemPage.automaticTime', 'Set time automatically') }}</dt>
                      <dd><n-switch v-model:value="selectedNTP" :disabled="!systemTime.can_ntp" /></dd>
                    </div>
                    <div>
                      <dt>{{ t('settings.advancedSettings.systemPage.ntpServers', 'Custom NTP servers') }}</dt>
                      <dd class="ntp-server-editor">
                        <div
                          v-for="(_, index) in selectedNTPServers"
                          :key="index"
                          class="ntp-server-row"
                        >
                          <n-input
                            v-model:value="selectedNTPServers[index]"
                            placeholder="time.cloudflare.com"
                            :maxlength="253"
                          />
                          <n-button
                            quaternary
                            circle
                            :aria-label="t('common.delete', 'Delete')"
                            @click="removeNTPServer(index)"
                          >
                            <template #icon><Trash2 /></template>
                          </n-button>
                        </div>
                        <n-button
                          secondary
                          :disabled="selectedNTPServers.length >= 8"
                          @click="addNTPServer"
                        >
                          <template #icon><Plus /></template>
                          {{ t('common.add', 'Add') }}
                        </n-button>
                      </dd>
                    </div>
                    <div>
                      <dt>{{ t('settings.advancedSettings.systemPage.currentTime', 'Current date and time') }}</dt>
                      <dd class="system-time-value">
                        <span>{{ currentDateTime }}</span>
                        <n-button
                          secondary
                          :loading="browserTimeSyncing"
                          :disabled="timeSaving"
                          @click="syncBrowserTime"
                        >
                          <template #icon><LaptopMinimalCheck /></template>
                          {{ t('settings.advancedSettings.systemPage.syncBrowserTime', 'Sync from browser') }}
                        </n-button>
                      </dd>
                    </div>
                  </dl>
                  <footer class="system-group-actions">
                    <n-button
                      type="primary"
                      :loading="timeSaving"
                      :disabled="browserTimeSyncing"
                      @click="applySystemTime"
                    >
                      <template #icon><Save /></template>
                      {{ t('common.apply', 'Apply') }}
                    </n-button>
                  </footer>
                </template>
              </section>

              <section v-else-if="paneSection === 'update'" class="advanced-settings-section">
                <SystemUpdateVersions
                  :current-version="status?.system?.os_version || onlineUpdate?.current_version || status?.version"
                  :current-build-id="status?.system?.build_id"
                  :update="systemUpdate?.supported === false ? null : systemUpdate"
                  :switching-slot="slotSwitching"
                  :installed-slot="installedSlot"
                  @select-slot="confirmSlotSwitch"
                />
                <n-alert v-if="systemUpdate?.supported === false" type="info" :bordered="false">
                  {{ t('settings.advancedSettings.systemPage.updateErrors.unsupported', 'This device does not support system updates. To update, flash new firmware to its storage.') }}
                </n-alert>
                <n-alert v-if="systemUpdateUnavailable || updateStatusError" type="warning" :bordered="false">
                  {{ t('settings.advancedSettings.systemPage.updateReconnecting', 'Update status is temporarily unavailable. Reconnecting…') }}
                  <n-button text @click="updateMonitor.refresh()">{{ t('common.retry', 'Retry') }}</n-button>
                </n-alert>
                <template v-if="systemUpdate && systemUpdate.supported !== false">
                  <section v-if="showUpdateStatus" ref="updateStatusSection" class="system-settings-group">
                    <h2>{{ t('settings.advancedSettings.systemPage.updateStatus', '升级状态') }}</h2>
                    <p v-if="updateUploading">{{ t('settings.advancedSettings.systemPage.updateBackground', 'After upload, the update continues in the background. You can return to this page to view its progress.') }}</p>
                    <div class="system-update-panel">
                      <div class="system-update-status">
                        <Download :size="19" />
                        <div>
                          <strong>{{ updateOperationLabel(systemUpdate.operation) }}</strong>
                          <span>{{ systemUpdate.operation !== 'idle' ? installStepLabel(systemUpdate.progress.message) : systemUpdate.compatible }}</span>
                        </div>
                        <span v-if="systemUpdate.operation !== 'idle'">{{ systemUpdate.progress.percentage }}%</span>
                      </div>
                      <template v-if="updateTransfer">
                        <n-progress
                          type="line"
                          :percentage="updateTransferPercent"
                          :show-indicator="updateTransfer.total > 0"
                          :processing="updateTransfer.total === 0"
                        />
                        <span class="system-update-transfer">
                          {{ formatBytes(updateTransfer.bytes) }}<template v-if="updateTransfer.total"> / {{ formatBytes(updateTransfer.total) }}</template><template v-if="updateTransfer.speed > 0"> · {{ formatBytes(updateTransfer.speed) }}/s</template>
                        </span>
                      </template>
                      <n-progress
                        v-if="(systemUpdate.operation !== 'idle' || updateInstalling) && !updateTransfer"
                        type="line"
                        :percentage="systemUpdate.progress.percentage"
                        :show-indicator="false"
                        status="success"
                      />
                      <SystemUpdateError v-if="onlineUpdateProgress?.error || systemUpdate.last_error" class="system-update-error" :error="onlineUpdateProgress?.error || systemUpdate.last_error" />
                      <n-alert v-if="updateRestartPending" type="success" :bordered="false" class="system-update-restart">
                        <div class="system-update-restart-body">
                          <span>{{ t('settings.advancedSettings.systemPage.updateRestart', 'Restart the device to use the new system.') }}</span>
                          <n-button size="small" type="primary" :loading="rebooting" :disabled="systemAction !== null" @click="confirmSystemReboot">
                            {{ t('settings.rebootDevice.action', 'Restart') }}
                          </n-button>
                        </div>
                      </n-alert>

                    </div>
                  </section>

                  <section v-if="showUpdateSources" class="system-settings-group">
                    <h2>{{ t('settings.advancedSettings.systemPage.systemUpdate', 'System update') }}</h2>
                    <div class="system-update-panel">
                      <SystemUpdateSourceSelector
                        v-model:allow-untrusted="allowUntrustedFirmware"
                        v-model="updateMethod"
                        :disabled="updateInstalling || systemUpdate.operation !== 'idle'"
                        @install="confirmSourceUpdate"
                      >
                      <template #error>
                        <n-alert v-if="onlineUpdateError" type="error" :bordered="false"><SystemUpdateError :error="onlineUpdateError" /></n-alert>
                      </template>
                      <template #github>
                      <div v-if="onlineUpdateLoading || onlineUpdate" class="system-update-source-info">
                        <Download :size="20" />
                        <div>
                          <strong v-if="onlineUpdateLoading">{{ t('settings.advancedSettings.systemPage.checkingOnlineUpdate', 'Checking for updates…') }}</strong>
                          <template v-else-if="onlineUpdate">
                            <strong>{{ onlineUpdateLabel(onlineUpdate) }}</strong>
                            <span>{{ t('settings.advancedSettings.systemPage.currentVersion', '当前版本') }} {{ onlineUpdate.current_version }}<template v-if="onlineUpdate.latest_version"> · {{ t('settings.advancedSettings.systemPage.latestVersion', '最新版本') }} {{ onlineUpdate.latest_version }}</template></span>
                          </template>
                        </div>
                      </div>
                      <div v-else class="system-update-source-info">
                        <Download :size="20" />
                        <span>{{ t('settings.advancedSettings.systemPage.checkOnlineUpdateHint', '检查此设备可用的最新正式版本') }}</span>
                      </div>
                      <div class="system-update-actions system-online-update-actions">
                        <n-button secondary :loading="onlineUpdateLoading" :disabled="onlineUpdateLoading || updateInstalling" @click="loadOnlineUpdate">
                          {{ t('settings.advancedSettings.systemPage.checkOnlineUpdate', 'Check for updates') }}
                        </n-button>
                        <n-button v-if="onlineUpdate?.available && !onlineUpdateLoading" type="primary" :disabled="updateInstalling || systemUpdate.operation !== 'idle'" :loading="updateInstalling" @click="confirmOnlineUpdate">
                          {{ t('settings.advancedSettings.systemPage.downloadAndInstall', 'Download and install') }}
                        </n-button>
                      </div>
                      <a v-if="!onlineUpdateLoading && onlineUpdate?.repository" class="system-update-release-link" :href="onlineUpdate.repository" target="_blank" rel="noopener noreferrer">
                        {{ t('settings.advancedSettings.systemPage.releaseRepository', '查看发布仓库') }} <ExternalLink :size="13" />
                      </a>
                      </template>
                      <template #upload>
                      <div
                        class="system-update-upload"
                        :class="{ selected: updateFile, dragging: updateFileDragging }"
                        @dragenter.prevent="updateFileDragging = true"
                        @dragover.prevent="updateFileDragging = true"
                        @dragleave.self="updateFileDragging = false"
                        @drop.prevent="dropUpdateFile"
                      >
                        <input
                          ref="updateFileInput"
                          class="system-update-input"
                          type="file"
                          accept=".fwup,application/vnd.onekvm.firmware-update"
                          @change="selectUpdateFile"
                        />
                        <div class="system-update-file-icon"><FileUp :size="20" /></div>
                        <div class="system-update-file">
                          <strong>{{ updateFile?.name || t('settings.advancedSettings.systemPage.bundleFile', 'System update bundle') }}</strong>
                          <span v-if="updateFile">{{ formatBytes(updateFile.size) }}</span>
                          <span v-else>{{ t('settings.advancedSettings.systemPage.bundleFormat', 'Signed .fwup update package') }}</span>
                        </div>
                        <div class="system-update-actions">
                          <n-tooltip v-if="updateFile">
                            <template #trigger>
                              <n-button
                                quaternary
                                circle
                                :disabled="updateInstalling"
                                :aria-label="t('settings.advancedSettings.systemPage.removeBundle', 'Clear selected bundle')"
                                @click="clearUpdateFile"
                              >
                                <template #icon><Trash2 /></template>
                              </n-button>
                            </template>
                            {{ t('settings.advancedSettings.systemPage.removeBundle', 'Clear selected bundle') }}
                          </n-tooltip>
                          <n-button secondary :disabled="updateInstalling" @click="updateFileInput?.click()">
                            <template #icon><Upload /></template>
                            {{ updateFile
                              ? t('settings.advancedSettings.systemPage.replaceBundle', 'Change')
                              : t('settings.advancedSettings.systemPage.selectBundle', 'Select bundle') }}
                          </n-button>
                          <n-button
                            type="primary"
                            :loading="updateInstalling || bundleUpload.uploading.value"
                            :disabled="!updateFile || systemUpdate.operation !== 'idle'"
                            @click="confirmSystemUpdate"
                          >
                            {{ t('settings.advancedSettings.systemPage.install', 'Install') }}
                          </n-button>
                        </div>
                      </div>
                      </template>
                      </SystemUpdateSourceSelector>
                    </div>
                  </section>

                  <SystemUpdatePreflight v-model:state="updatePreflightState" :progress="onlineUpdateProgress" :disabled="updateInstalling || systemUpdate.operation !== 'idle'" @install="installPreparedUpdate" @cancel="cancelPreparedUpdate" />
                </template>
              </section>
            </n-spin>
        </div>
      </main>
      </div>
    </div>
    <AccountDrawer v-model:show="accountOpen" />
    <DiagnosticsCollectModal v-model:show="diagnosticsOpen" />
    <RecoveryEntryModal v-if="recoveryEntryOpen" v-model:show="recoveryEntryOpen" @enter="performEnterRecovery" />
    <MarketplaceInstallDialog
      v-model:show="environmentInstallerOpen"
      :entry="environmentInstallerPackage"
      :on-installed="reloadEnvironmentAvailability"
      :failed-text="environmentInstallerFailed"
      :timed-out-text="environmentInstallerTimedOut"
      :unavailable-text="environmentInstallerUnavailable"
    />
  </section>
  <Transition name="onekvm-page-loading">
    <AdvancedSettingsLoading v-if="!embedded && loading && !config" />
  </Transition>
  </div>

  <Teleport to="body">
	<Transition name="system-action-overlay">
		<div
			v-if="networkApply?.pending"
			class="system-action-modal-mask"
			role="dialog"
			aria-modal="true"
			aria-labelledby="network-apply-title"
			aria-describedby="network-apply-description"
		>
			<section class="system-action-modal-card network-apply-modal" aria-live="assertive">
				<div class="network-apply-countdown" :class="{ urgent: networkApplySeconds <= 10 }">
					<span>
						{{ networkApplySeconds }}
						<small>{{ t('common.secondsShort', 's') }}</small>
					</span>
				</div>
				<h2 id="network-apply-title">{{ t('network.confirm.title', 'Confirm Network Configuration') }}</h2>
				<p id="network-apply-description">{{ networkApplyMessage }}</p>
				<p>{{ t('network.confirm.description', 'If not confirmed, configuration will automatically rollback to previous state') }}</p>
				<p v-if="networkApplyConnectionLost" class="network-apply-warning">
					{{ networkApplyLinks.length
						? t('network.confirm.connectionLost', 'The connection was interrupted. Open the device at its new address and confirm within 60 seconds; otherwise the old configuration will return automatically.')
						: t('network.confirm.connectionLostNoNewAddress', 'The connection was interrupted. Reconnect to the device and confirm within 60 seconds; otherwise the old configuration will return automatically.') }}
				</p>
				<div v-if="networkApplyLinks.length" class="network-apply-addresses">
					<span>{{ t('network.confirm.openNewAddress', 'Open the new device address:') }}</span>
					<n-button
						v-for="link in networkApplyLinks"
						:key="link.href"
						tag="a"
						:href="link.href"
						target="_blank"
						type="primary"
						secondary
					>
						{{ link.label }}
					</n-button>
				</div>
				<p v-else-if="networkApplySeconds <= 10" class="network-apply-warning">
					{{ t('network.confirm.urgentWarning', 'Time is running out! Please confirm the configuration.') }}
				</p>
				<div class="system-action-modal-actions">
					<n-button
						type="primary"
						:loading="networkConfirming"
						:disabled="networkApply.ready === false"
						@click="confirmNetworkConfiguration"
					>
						{{ t('network.confirm.confirm', 'Confirm Configuration') }}
					</n-button>
				</div>
			</section>
		</div>
	</Transition>
  </Teleport>

  <Teleport to="body">
    <Transition name="system-action-overlay">
      <div
        v-if="systemAction"
        class="system-action-modal-mask"
        role="dialog"
        aria-modal="true"
        aria-labelledby="system-action-title"
        aria-describedby="system-action-description"
      >
        <section class="system-action-modal-card" aria-live="assertive" :aria-busy="systemActionSpinning">
          <div class="system-action-modal-icon" :class="{ complete: systemActionStage === 'complete', timeout: systemActionStage === 'timeout' }">
            <n-spin v-if="systemActionSpinning" size="large" />
            <RotateCcw v-else-if="systemAction === 'factory-reset'" :size="30" />
            <LifeBuoy v-else-if="systemAction === 'recovery'" :size="30" />
            <RefreshCw v-else :size="30" />
          </div>
          <h2 id="system-action-title">{{ systemActionTitle }}</h2>
          <p id="system-action-description">{{ systemActionDescription }}</p>
          <div v-if="systemActionStage === 'timeout' || (systemAction === 'recovery' && systemActionStage === 'complete')" class="system-action-modal-actions">
            <n-button v-if="systemActionStage === 'timeout'" secondary @click="continueWaitingForSystemAction">
              {{ t('settings.systemAction.continueWaiting', 'Continue waiting') }}
            </n-button>
            <n-button @click="reloadCurrentPage">
              {{ t('settings.systemAction.reload', 'Reload page') }}
            </n-button>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>
