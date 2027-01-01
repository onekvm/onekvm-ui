<script setup lang="ts">
import { useAsyncDialog } from '@/composables/useAsyncDialog'
import { computed, defineAsyncComponent, h, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { NButton, NSpace, useMessage } from 'naive-ui'
import AdvancedSettingsWindow from './AdvancedSettingsWindow.vue'
import ConsoleWindowTransition from './ConsoleWindowTransition.vue'

import { api, type KeyboardLayout, type KeyboardShortcut, type MSDStatus, type OneKVMStatus } from '@/api/client'
import ToolboxWorkspace from './toolbox/ToolboxWorkspace.vue'
import IndependentExtensionWindows from './toolbox/IndependentExtensionWindows.vue'
import MacroRunBanner from './toolbox/MacroRunBanner.vue'
import { useWindowTaskbarInset } from '@/composables/useWindowTaskbar'
import { useToolbox } from '@/composables/useToolbox'
import { providePerformanceDock } from '@/composables/usePerformanceDock'
import { useAuth } from '@/composables/useAuth'
import { setMessagePlacement } from '@/composables/useMessagePlacement'
import { useDeviceInputSettings } from '@/composables/useDeviceInputSettings'
import { useKeyboardLockOverlay } from '@/composables/useKeyboardLockOverlay'
import { hasPermission } from '@/build'
import { type MouseMode } from '@/composables/useMouse'
import { parseMouseMode, primaryTouchDevice, usbTouchMode } from '@/lib/touchscreen'
import { parseVideoFit, parseVideoRotation, VIDEO_FIT_KEY, VIDEO_ROTATION_KEY, type VideoFit, type VideoRotation } from '@/lib/video-fit'
import {
  parseToolbarDock,
  toolbarLauncherActive,
  toolbarStageDuration,
  toolbarStageEase,
  toolbarWorkspaceClass,
  TOOLBAR_DOCK_KEY,
  type ToolbarDock,
} from '@/lib/toolbar-dock'
import {
  advancedSettingsHash,
  advancedSettingsRouteFromHash,
  isAdvancedSettingsHash,
  settingsAppActive,
} from '@/lib/settings-nav'
import { storedHideLocalCursor } from '@/lib/console-pointer'
import type { FrameArea } from '@/lib/frame-area'
import { sanitizeMagicKey } from '@/lib/keyboard-magic'
import { resolveConsoleTitle } from '@/lib/console-title'
import { consumeConsoleBack, lockConsoleHistory } from '@/lib/history-lock'
import { consoleFullscreenOptions, scheduleConsoleKeyboardLock, type ConsoleKeyboardLock } from '@/lib/console-keyboard-lock'
import { fullscreenTopInsetPx, isIpadLikeUserAgent, readSafeAreaTop } from '@/lib/fullscreen-inset'
import { useTransport } from '@/composables/useTransport'
import { usePictureInPicture } from '@/composables/usePictureInPicture'
import type { WebRTCConnectionStats } from '@/lib/webrtc-connection-stats'
import { onekvm, type BrowserAudioStats, type BrowserVideoLatencyUs } from '@/lib/onekvm'
import { audioPlaybackAvailable } from '@/lib/audio-settings'
import { effectiveVideoCodec } from '@/lib/video-transport'
import { loadLocalShortcuts, saveLocalShortcuts } from '@/lib/keyboard-shortcuts'
import { statusEvents } from '@/lib/status-events'
import { usePanelRequest } from '@/composables/usePanelRequest'
import { t } from '@/i18n/runtime'
import { loadExtensionShells, loadExtensionToolbars } from '@/extensions/pluginUi'
import { clearExtensionConsoles, syncExtensionConsoles } from '@/extensions/consoleRuntime'
import { uiProduct } from '@/product'

import ControlToolbar from './ControlToolbar.vue'
import VirtualMediaPopover from './VirtualMediaPopover.vue'
import type { BrowserISOProgress } from '@/lib/browser-iso'
import { emptyMediaTransfer } from '@/lib/media-transfer'
import RemoteConsole from './RemoteConsole.vue'
import VideoPerformanceOverlay from './VideoPerformanceOverlay.vue'
import AdvancedSettingsLoading from './AdvancedSettingsLoading.vue'
import VideoFallbackModal from './VideoFallbackModal.vue'
import ConsoleProblemWindow from './ConsoleProblemWindow.vue'
import { CONSOLE_PROBLEMS } from '@/lib/console-problem-registry'
import KeyboardLockOverlay from './KeyboardLockOverlay.vue'

const AccountDrawer = defineAsyncComponent(() => import('./AccountDrawer.vue'))
let settingsPageLoad: Promise<typeof import('./AdvancedSettingsPage.vue')> | undefined
function loadSettingsPage() {
  if (!settingsPageLoad) {
    settingsPageLoad = import('./AdvancedSettingsPage.vue')
    // Let mounting retry if the early request failed during navigation.
    void settingsPageLoad.catch(() => { settingsPageLoad = undefined })
  }
  return settingsPageLoad
}
const AdvancedSettingsPage = defineAsyncComponent({
  loader: loadSettingsPage,
  loadingComponent: AdvancedSettingsLoading,
  delay: 0,
})
const KeyboardShortcutDrawer = defineAsyncComponent(() => import('./KeyboardShortcutDrawer.vue'))
const VirtualKeyboard = defineAsyncComponent(() => import('./VirtualKeyboard.vue'))

const MOUSE_MODE_KEY = 'nano-kvm-mouse-mode'
const IPAD_PAGE_SWIPE_KEY = 'onekvm-ipad-page-swipe'
const HIDE_LOCAL_CURSOR_KEY = 'onekvm-hide-local-cursor'
const RIGHT_CONTROL_AS_META_KEY = 'onekvm-right-control-as-meta'
const SWAP_COMMAND_CTRL_KEY = 'onekvm-swap-command-ctrl'
const MAGIC_KEY_STORAGE = 'onekvm-keyboard-magic'
const PERFORMANCE_OVERLAY_KEY = 'onekvm-performance-overlay'

function isAdvancedSettingsRoute(hash: string) {
  return isAdvancedSettingsHash(hash)
}

function phoneSettingsActive() {
  return settingsAppActive(window.innerWidth, window.innerHeight)
}

function advancedRouteFromHash(hash: string) {
  return advancedSettingsRouteFromHash(hash, phoneSettingsActive())
}

const { state } = useTransport()
const pictureInPicture = usePictureInPicture(() => state.value.videoMode)
const { active: pipActive, busy: pipBusy, supported: pipSupported } = pictureInPicture
const { auth, logout, refresh } = useAuth()
const toolbox = useToolbox()
const taskbarInset = useWindowTaskbarInset()
providePerformanceDock()
const dialog = useAsyncDialog()
const message = useMessage()
const keyboardLockOverlay = useKeyboardLockOverlay()
const keyboardLockChanges = keyboardLockOverlay.changes
const canSettings = computed(() => hasPermission(auth, 'settings.view'))
const canChangeVideo = computed(() =>
  canSettings.value && (state.value.videoMode !== 'webrtc' || state.value.videoPrimary),
)
const canPower = computed(() => hasPermission(auth, 'power.control'))
const brandBadge = computed(() => uiProduct.badge(auth))
const accountOpen = ref(false)
const virtualKeyboardOpen = ref(false)
const virtualKeyboardMounted = shallowRef(false)
watch(virtualKeyboardOpen, (open) => {
  if (open) virtualKeyboardMounted.value = true
  focusConsole()
})
const shortcutDialogOpen = ref(false)
const toolbarOverlayOpen = ref(false)
const mediaTransfer = shallowRef(emptyMediaTransfer())
const virtualMediaPopover = useTemplateRef<InstanceType<typeof VirtualMediaPopover>>('virtualMediaPopover')
const toolbarDock = ref<ToolbarDock>(
  toolbarLauncherActive(window.innerWidth, window.innerHeight)
    ? 'float'
    : parseToolbarDock(localStorage.getItem(TOOLBAR_DOCK_KEY)).dock,
)
const toolbarStageStyle = computed(() => ({
  '--toolbar-stage-ms': `${toolbarStageDuration(toolbarDock.value)}ms`,
  '--toolbar-stage-ease': toolbarStageEase(toolbarDock.value),
}))
const settingsWindowOpen = shallowRef(false)
const settingsWindow = useTemplateRef<InstanceType<typeof AdvancedSettingsWindow>>('settingsWindow')
const advancedSettingsOpen = ref(isAdvancedSettingsRoute(window.location.hash))
const requestSettingsCatalog = usePanelRequest(
  () => canSettings.value && (advancedSettingsOpen.value || settingsWindowOpen.value),
  api.getExtensions,
)
const advancedSettingsRoute = ref(advancedRouteFromHash(window.location.hash))
const consoleWorkspace = ref<HTMLElement | null>(null)
const controlToolbar = ref<{ dismissOverlays: () => void } | null>(null)
const remoteConsole = ref<InstanceType<typeof RemoteConsole> | null>(null)
watch(() => toolbox.recording, activity => {
  if (!activity) return
  controlToolbar.value?.dismissOverlays()
  focusConsole()
})
const fullscreen = ref(false)
const performancePreference = ref(localStorage.getItem(PERFORMANCE_OVERLAY_KEY))
const performanceOrigin = ref<{ x: number, y: number } | null>(null)
const rightControlAsMeta = ref(localStorage.getItem(RIGHT_CONTROL_AS_META_KEY) === 'true')
const swapCommandCtrl = ref(localStorage.getItem(SWAP_COMMAND_CTRL_KEY) === 'true')
const magicKey = ref(sanitizeMagicKey(localStorage.getItem(MAGIC_KEY_STORAGE)))
const userShortcuts = ref<KeyboardShortcut[]>(loadLocalShortcuts())
const deviceShortcuts = ref<KeyboardShortcut[]>([])
const keyboardLayout = ref<KeyboardLayout>('us')
const touchDevice = primaryTouchDevice()
const status = ref<OneKVMStatus | null>(null)
const touchMode = computed(() => usbTouchMode(status.value?.hid))
const mouseModePreference = ref(localStorage.getItem(MOUSE_MODE_KEY))
const mouseMode = computed({
  get: () => parseMouseMode(mouseModePreference.value ?? (touchMode.value === 'ipad' ? 'touchscreen' : null), touchDevice),
  set: (mode: MouseMode) => {
    mouseModePreference.value = mode
    localStorage.setItem(MOUSE_MODE_KEY, mode)
  },
})
const ipadPageSwipe = ref(localStorage.getItem(IPAD_PAGE_SWIPE_KEY) === 'true')
const performanceOpen = computed({
  get: () => performancePreference.value === 'true',
  set: (open: boolean) => {
    performancePreference.value = String(open)
    localStorage.setItem(PERFORMANCE_OVERLAY_KEY, String(open))
  },
})
const videoFit = ref<VideoFit>(parseVideoFit(localStorage.getItem(VIDEO_FIT_KEY)))
const videoRotation = shallowRef<VideoRotation>(parseVideoRotation(localStorage.getItem(VIDEO_ROTATION_KEY)))
const {
  mouseReportRate,
  scrollInterval,
  updateMouseReportRate,
  updateScrollInterval,
} = useDeviceInputSettings({
  onError: () => message.error(t('settings.mouse.saveFailed', 'Failed to save mouse settings')),
})
const trackpadOpen = ref(false)
watch(touchMode, (mode, _previous, onCleanup) => {
  if (mode === 'ipad_trackpad') trackpadOpen.value = false
  if (mode === 'ipad') {
    const hint = message.info(
      () => t('mouse.ipadZoomNotice', 'To use iPad multi-touch, turn on Zoom on the iPad you are controlling.'),
      { duration: 8000, closable: true },
    )
    onCleanup(() => hint.destroy())
  }
})
const hideLocalCursor = ref(storedHideLocalCursor(localStorage.getItem(HIDE_LOCAL_CURSOR_KEY)))
const displayedCrop = shallowRef<FrameArea | null>(null)
watch(() => status.value?.identity?.message_placement, setMessagePlacement, { immediate: true })
const msdStatus = ref<MSDStatus | null>(null)
const browserISOProgress = shallowRef<BrowserISOProgress | null>(null)
const serverUnavailable = ref(false)
const videoWidth = ref(0)
const videoHeight = ref(0)
const canvasWidth = ref(0)
const canvasHeight = ref(0)
const videoFps = ref(0)
const videoBitrate = ref(0)
const webrtcConnection = shallowRef<WebRTCConnectionStats | null>(null)
const iceRttUs = ref(0)
const jitterBufferUs = ref(0)
const decodeUs = ref(0)
const presentUs = ref(0)
const transportUs = shallowRef<number | null>(null)
const transportErrorUs = shallowRef<number | null>(null)
const audioBitrate = ref(0)
const browserAudioCodec = shallowRef<'opus' | 'pcm' | undefined>()
const audioPacketsPerSecond = ref(0)
const audioJitterBufferUs = ref(0)
const switchingTransport = shallowRef<'websocket' | 'webrtc' | 'h264' | ''>('')
const fallbackActionError = shallowRef('')
let unsubscribeKeyboardLED: (() => void) | undefined
let unsubscribeWebRTCConnection: (() => void) | undefined
let unsubscribeStatus: (() => void) | undefined

const consoleTitle = computed(() => resolveConsoleTitle(
  status.value?.identity,
  status.value?.network.hostname,
  auth.hostname,
))
const audioOverlayChannels = computed(() => {
  const stream = status.value?.audio.stream_channels || 0
  if (stream > 0) return stream
  if (status.value?.audio.channels === 'mono') return 1
  if (status.value?.audio.channels === 'stereo') return 2
  return 0
})
const macroInputReset = ref(false)
watch(() => status.value?.hid.macro_generation, async (generation, previous) => {
  if (generation === previous || previous === undefined) return
  macroInputReset.value = true
  await nextTick()
  macroInputReset.value = false
})
const keyboardBlocked = computed(
  () => pipActive.value || macroInputReset.value || Boolean(status.value?.hid.macro_owner) || toolbox.inputBlocked || advancedSettingsOpen.value || accountOpen.value || shortcutDialogOpen.value || toolbarOverlayOpen.value || videoFallbackShown.value,
)
watch(ipadPageSwipe, (value) => localStorage.setItem(IPAD_PAGE_SWIPE_KEY, String(value)))
watch(videoFit, (value) => localStorage.setItem(VIDEO_FIT_KEY, value))
watch(videoRotation, (value) => localStorage.setItem(VIDEO_ROTATION_KEY, String(value)))
watch(hideLocalCursor, (value) => localStorage.setItem(HIDE_LOCAL_CURSOR_KEY, String(value)))
watch(rightControlAsMeta, (value) => localStorage.setItem(RIGHT_CONTROL_AS_META_KEY, String(value)))
watch(swapCommandCtrl, (value) => localStorage.setItem(SWAP_COMMAND_CTRL_KEY, String(value)))
watch(magicKey, (value) => localStorage.setItem(MAGIC_KEY_STORAGE, value))
// Without a video backend, transport fallbacks cannot help; keep the console
// status visible and leave keyboard and mouse input available.
const videoFallbackShown = computed(
  () => Boolean(state.value.fallbackPrompt) && status.value?.video.hdmi_error !== 'video_unavailable',
)
watch(
  () => state.value.fallbackPrompt,
  () => { fallbackActionError.value = '' },
)
watch(
  () => `${auth.authenticated}:${auth.username}:${auth.permissions.join(',')}`,
  () => {
    void refreshExtensionContributions()
    if (auth.authenticated) return
    void onekvm.close()
  },
)
watch(
  () => state.value.connection,
  (connection) => {
    if (connection !== 'failed' && connection !== 'disconnected') return
    void refresh()
  },
)

function setPerformanceOpen(open: boolean, event?: MouseEvent) {
  if (open && event) performanceOrigin.value = { x: event.clientX, y: event.clientY }
  performanceOpen.value = open
}
watch(
  consoleTitle,
  (title) => {
    document.title = title === 'OneKVM' ? title : `${title} - OneKVM`
  },
  { immediate: true },
)

let contributionGeneration = 0
let consoleDocumentActive = true
async function refreshExtensionContributions() {
  const generation = ++contributionGeneration
  if (!consoleDocumentActive || !auth.authenticated || !hasPermission(auth, 'settings.view')) {
    clearExtensionConsoles()
    await Promise.all([loadExtensionToolbars([]), loadExtensionShells([])])
    return
  }
  try {
    const extensions = await api.getConsoleExtensions()
    if (generation !== contributionGeneration) return
    toolbox.acceptCatalog(extensions)
    await Promise.all([loadExtensionToolbars(extensions), loadExtensionShells(extensions), syncExtensionConsoles(advancedSettingsOpen.value ? [] : extensions)])
  } catch {
    if (generation !== contributionGeneration) return
    clearExtensionConsoles()
    await Promise.all([loadExtensionToolbars([]), loadExtensionShells([])])
  }
}

async function refreshMSDStatus() {
  try {
    msdStatus.value = await api.getMSDStatus()
  } catch {
    msdStatus.value = null
  }
}

async function refreshDeviceShortcuts() {
  const keyboard = await api.getKeyboardConfig().catch(() => null)
	if (keyboard) {
		deviceShortcuts.value = keyboard.shortcuts || []
		keyboardLayout.value = keyboard.layout || 'us'
	}
}

function updateUserShortcuts(shortcuts: KeyboardShortcut[]) {
  userShortcuts.value = shortcuts
  saveLocalShortcuts(shortcuts)
}

function closeSession() {
  remoteConsole.value?.cancelIpadTrackpad()
  contributionGeneration += 1
  clearExtensionConsoles()
  return onekvm.close()
}

function onPageHide() {
  consoleDocumentActive = false
  void closeSession()
}
function onPageShow() {
  consoleDocumentActive = true
  void refreshExtensionContributions()
}

function setMetadata(width: number, height: number) {
  videoWidth.value = width
  videoHeight.value = height
}

function setCanvasSize(width: number, height: number) {
  canvasWidth.value = width
  canvasHeight.value = height
}

function setBrowserLatency(latency: BrowserVideoLatencyUs & { presentUs: number }) {
  iceRttUs.value = latency.iceRttUs
  jitterBufferUs.value = latency.jitterBufferUs
  decodeUs.value = latency.decodeUs
  presentUs.value = latency.presentUs
  transportUs.value = latency.transportUs ?? null
  transportErrorUs.value = latency.transportErrorUs ?? null
}

function setAudioStats(stats: BrowserAudioStats) {
  audioBitrate.value = stats.bitrateKbps
  browserAudioCodec.value = stats.codec
  audioPacketsPerSecond.value = stats.packetsPerSecond
  audioJitterBufferUs.value = stats.jitterBufferUs
}

async function useWebSocketFallback() {
  if (switchingTransport.value) return
  switchingTransport.value = 'websocket'
  try {
    await onekvm.connectWebSocketFallback()
  } catch {
    // The transport state opens the ordinary connection error modal.
  } finally {
    switchingTransport.value = ''
  }
}

async function retryWebRTC() {
  if (switchingTransport.value) return
  switchingTransport.value = 'webrtc'
  try {
    await onekvm.retryWebRTC()
  } catch {
    // A failed retry offers the fallback again when it remains available.
  } finally {
    switchingTransport.value = ''
  }
}

async function switchToH264() {
  if (switchingTransport.value) return
  switchingTransport.value = 'h264'
  fallbackActionError.value = ''
  try {
    await onekvm.switchToH264Fallback()
  } catch {
    fallbackActionError.value = t(
      'screen.h264FallbackFailed',
      'Could not switch to H.264. Please try again.',
    )
  } finally {
    switchingTransport.value = ''
  }
}

function browserKeyboard(): ConsoleKeyboardLock | undefined {
  const keyboard = (navigator as Navigator & { keyboard?: ConsoleKeyboardLock }).keyboard
  return keyboard?.lock ? keyboard : undefined
}

let stopKeyboardLock: (() => void) | undefined

function consoleKeyboardLockActive() {
  const workspace = consoleWorkspace.value
  return Boolean(workspace && document.fullscreenElement === workspace)
}

async function toggleFullscreen() {
  if (document.fullscreenElement) {
    await document.exitFullscreen().catch(() => undefined)
    return
  }

  const workspace = consoleWorkspace.value
  if (!workspace || !document.fullscreenEnabled) return
  try {
    await workspace.requestFullscreen(consoleFullscreenOptions())
  } catch {
    return
  }
  await nextTick()
  applyFullscreenInset()
  remoteConsole.value?.focusVideo()
}

function applyFullscreenInset() {
  const workspace = consoleWorkspace.value
  if (!workspace) return
  const inset = fullscreenTopInsetPx({
    fullscreen: document.fullscreenElement === workspace,
    safeTop: readSafeAreaTop(),
    visualOffsetTop: window.visualViewport?.offsetTop ?? 0,
    ipad: isIpadLikeUserAgent(navigator.userAgent, navigator.platform, navigator.maxTouchPoints),
  })
  workspace.style.setProperty('--onekvm-fullscreen-top', `${inset}px`)
}

function syncFullscreen() {
  fullscreen.value = consoleKeyboardLockActive()
  stopKeyboardLock?.()
  stopKeyboardLock = fullscreen.value
    ? scheduleConsoleKeyboardLock(consoleKeyboardLockActive, browserKeyboard())
    : undefined
  applyFullscreenInset()
}

function onPopState() {
  const action = consumeConsoleBack(
    isAdvancedSettingsRoute(window.location.hash),
    {
      trackpad: trackpadOpen.value,
      account: accountOpen.value,
      keyboard: virtualKeyboardOpen.value,
      shortcuts: shortcutDialogOpen.value,
      toolbar: toolbarOverlayOpen.value,
    },
  )
  if (action.type === 'navigate-settings') return
  if (action.type === 'close') {
    if (action.overlay === 'trackpad') trackpadOpen.value = false
    else if (action.overlay === 'keyboard') virtualKeyboardOpen.value = false
    else if (action.overlay === 'account') accountOpen.value = false
    else if (action.overlay === 'shortcuts') shortcutDialogOpen.value = false
    else controlToolbar.value?.dismissOverlays()
  }
  lockConsoleHistory()
}

async function syncRoute() {
  const hash = window.location.hash
  const advanced = isAdvancedSettingsRoute(window.location.hash)
  if (advanced && !canSettings.value) {
    window.location.hash = ''
    advancedSettingsOpen.value = false
    return
  }
  if (advanced && !advancedSettingsOpen.value) {
    // Fetch the page while the console disconnects. Mount only after release.
    const closing = closeSession()
    void loadSettingsPage()
    await closing
    if (window.location.hash !== hash) return
  }
  advancedSettingsOpen.value = advanced
  if (advanced) {
    advancedSettingsRoute.value = advancedRouteFromHash(window.location.hash)
  }
}

function openAdvancedSettings() {
  if (advancedSettingsOpen.value || !canSettings.value) return
  settingsWindowOpen.value = false
  window.location.hash = advancedSettingsHash(phoneSettingsActive() ? '' : 'system')
}

function openMedia() {
  virtualMediaPopover.value?.updateShow(true)
}

function confirmAdvancedSettings() {
  if (advancedSettingsOpen.value || !canSettings.value) return
  if (settingsWindowOpen.value) { settingsWindow.value?.focus(); return }
  const prompt = dialog.warning({
    title: t('settings.advancedSettings.confirmTitle'),
    content: t('settings.advancedSettings.windowWarning'),
    action: () => h(NSpace, { justify: 'end', wrap: true }, { default: () => [
      h(NButton, { onClick: () => prompt.destroy() }, { default: () => t('common.cancel') }),
      h(NButton, { onClick: () => { settingsWindowOpen.value = true; prompt.destroy() } }, { default: () => t('settings.advancedSettings.openWindow') }),
      h(NButton, { type: 'primary', onClick: () => { openAdvancedSettings(); prompt.destroy() } }, { default: () => t('settings.advancedSettings.openPage') }),
    ] }),
  })
}

function focusSettingsWindow() {
  toolbox.cancelFrameSelection(false)
  toolbox.localFocus = true
}

function closeSettingsWindow() {
  settingsWindowOpen.value = false
}

function afterSettingsWindowLeave() {
  if (settingsWindowOpen.value || advancedSettingsOpen.value) return
  toolbox.localFocus = false
  focusConsole()
}

function closeAdvancedSettings() {
  accountOpen.value = false
  virtualKeyboardOpen.value = false
  shortcutDialogOpen.value = false
  toolbarOverlayOpen.value = false
  advancedSettingsOpen.value = false
  advancedSettingsRoute.value = phoneSettingsActive() ? '' : 'system'
  const url = new URL(window.location.href)
  url.hash = ''
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}`)
  void refreshDeviceShortcuts()
}

function focusConsole() {
  void nextTick(() => remoteConsole.value?.focusVideo())
}

async function togglePictureInPicture() {
  try {
    await pictureInPicture.toggle()
    controlToolbar.value?.dismissOverlays()
  } catch {
    message.error(t('screen.pictureInPictureFailed', 'Could not open picture-in-picture. Make sure the stream is playing.'))
  }
}

function navigateAdvancedSettings(route: string) {
  window.location.hash = advancedSettingsHash(route)
}

watch(advancedSettingsOpen, (open) => {
  if (open) {
    clearExtensionConsoles()
    settingsWindowOpen.value = false
    toolbox.closeAll()
    return
  }
  void refreshExtensionContributions()
  void nextTick(applyFullscreenInset)
})

onMounted(() => {
  unsubscribeWebRTCConnection = onekvm.subscribeWebRTCConnectionStats(stats => { webrtcConnection.value = stats })
	unsubscribeStatus = statusEvents.subscribe(
		(next) => {
			status.value = { ...next, hid: keyboardLockOverlay.applyStatus(next.hid) }
			onekvm.setDeviceSpeakerEnabled(audioPlaybackAvailable(next.audio))
			serverUnavailable.value = false
		},
		() => {
			serverUnavailable.value = true
			void refresh()
		},
	)
	unsubscribeKeyboardLED = onekvm.subscribeKeyboardLED((led) => {
		const locks = keyboardLockOverlay.applyLED(led)
		if (!status.value?.hid) return
		status.value = {
			...status.value,
			hid: {
				...status.value.hid,
				...locks,
			},
		}
	})
	void refreshMSDStatus()
  void refreshDeviceShortcuts()
  void refreshExtensionContributions()
  window.addEventListener('onekvm:extensions-changed', refreshExtensionContributions)
  window.addEventListener('pagehide', onPageHide)
  window.addEventListener('pageshow', onPageShow)
  window.addEventListener('hashchange', syncRoute)
  window.addEventListener('popstate', onPopState)
  document.addEventListener('fullscreenchange', syncFullscreen)
  window.visualViewport?.addEventListener('resize', applyFullscreenInset)
  window.visualViewport?.addEventListener('scroll', applyFullscreenInset)
  lockConsoleHistory()
  syncRoute()
  applyFullscreenInset()
})

onBeforeUnmount(() => {
	document.title = 'OneKVM'
  unsubscribeWebRTCConnection?.()
	unsubscribeStatus?.()
	unsubscribeKeyboardLED?.()
  window.removeEventListener('onekvm:extensions-changed', refreshExtensionContributions)
  window.removeEventListener('pagehide', onPageHide)
  window.removeEventListener('pageshow', onPageShow)
  window.removeEventListener('hashchange', syncRoute)
  window.removeEventListener('popstate', onPopState)
  document.removeEventListener('fullscreenchange', syncFullscreen)
  window.visualViewport?.removeEventListener('resize', applyFullscreenInset)
  window.visualViewport?.removeEventListener('scroll', applyFullscreenInset)
  stopKeyboardLock?.()
  stopKeyboardLock = undefined
  closeSession()
})
</script>

<template>
  <div class="app-shell" :data-dim-windows-on-kvm-focus="status?.identity?.dim_windows_on_kvm_focus !== false" :style="{ '--onekvm-taskbar-height': `${taskbarInset}px` }">
    <IndependentExtensionWindows />
    <KeyboardLockOverlay :changes="keyboardLockChanges" />
    <ConsoleWindowTransition :show="settingsWindowOpen && canSettings && !advancedSettingsOpen" @after-leave="afterSettingsWindowLeave">
      <AdvancedSettingsWindow ref="settingsWindow"
      :request-catalog="requestSettingsCatalog"
      :status="status" :can-change-video="canChangeVideo" :video-session-id="state.webRTCSessionId" :media-transfer="mediaTransfer"
      @close="closeSettingsWindow" @focus="focusSettingsWindow"
      @restore-media-transfer="virtualMediaPopover?.restoreUploadDialog()" />
    </ConsoleWindowTransition>
    <VirtualMediaPopover
      ref="virtualMediaPopover"
      :console-active="!advancedSettingsOpen"
      :cached-status="msdStatus"
      @status="msdStatus = $event"
      @browser-progress="browserISOProgress = $event"
      @upload-state="mediaTransfer = $event"
    />
    <Transition name="onekvm-page-loading" @after-leave="focusConsole">
      <div v-if="advancedSettingsOpen" class="advanced-settings-layer">
        <AdvancedSettingsPage
          :request-catalog="requestSettingsCatalog"
          :status="status"
          :route="advancedSettingsRoute"
          :can-change-video="canChangeVideo"
          :video-session-id="state.webRTCSessionId"
          :media-transfer="mediaTransfer"
          @restore-media-transfer="virtualMediaPopover?.restoreUploadDialog()"
          @close="closeAdvancedSettings"
          @navigate="navigateAdvancedSettings"
        />
      </div>
    </Transition>

    <div
      v-if="!advancedSettingsOpen"
      ref="consoleWorkspace"
      class="console-workspace"
      :class="toolbarWorkspaceClass(toolbarDock)"
      :style="toolbarStageStyle"
      @pointerdown.capture="onekvm.unlockAudio()"
    >
        <div class="console-connection-overlays" />
        <ConsoleProblemWindow
          :problems="CONSOLE_PROBLEMS"
          :status="status"
          :enabled="auth.authenticated && !videoFallbackShown"
        />
        <ControlToolbar
          ref="controlToolbar"
          :state="state"
          :pip-active="pipActive"
          :pip-busy="pipBusy"
          :pip-supported="pipSupported"
          :can-settings="canSettings"
          :can-change-video="canChangeVideo"
          :can-power="canPower"
          :brand-badge="brandBadge"
          :console-title="consoleTitle"
          :username="auth.username"
          :mouse-mode="mouseMode"
          :ipad-page-swipe="ipadPageSwipe"
          :scroll-interval="scrollInterval"
          :mouse-report-rate="mouseReportRate"
          :hide-local-cursor="hideLocalCursor"
          :trackpad="trackpadOpen"
          :video-fit="videoFit"
          :video-rotation="videoRotation"
          :status="status"
          :displayed-crop="displayedCrop"
          :msd-status="msdStatus"
          :browser-iso-progress="browserISOProgress"
          :media-transfer="mediaTransfer"
          :canvas-width="canvasWidth"
          :canvas-height="canvasHeight"
          :video-fps="videoFps"
          :video-bitrate="videoBitrate"
          :fullscreen="fullscreen"
          :performance-open="performanceOpen"
          :right-control-as-meta="rightControlAsMeta"
          :swap-command-ctrl="swapCommandCtrl"
          :magic-key="magicKey"
          :keyboard-layout="keyboardLayout"
          :user-shortcuts="userShortcuts"
          :device-shortcuts="deviceShortcuts"
          :conceal-launcher="virtualKeyboardOpen"
          @settings="confirmAdvancedSettings"
          @account="accountOpen = true"
          @logout="logout"
          @keyboard="virtualKeyboardOpen = true"
          @media="openMedia"
          @restore-media-transfer="virtualMediaPopover?.restoreUploadDialog()"
          @edit-user-shortcuts="shortcutDialogOpen = true"
          @fullscreen="toggleFullscreen"
          @picture-in-picture="togglePictureInPicture"
          @update:performance-open="setPerformanceOpen"
          @update:right-control-as-meta="rightControlAsMeta = $event"
          @update:swap-command-ctrl="swapCommandCtrl = $event"
          @update:magic-key="magicKey = $event"
          @overlay="toolbarOverlayOpen = $event"
          @dock="toolbarDock = $event"
          @update:video-fit="videoFit = $event"
          @update:video-rotation="videoRotation = $event"
          @update:mouse-mode="mouseMode = $event"
          @update:ipad-page-swipe="ipadPageSwipe = $event"
          @update:scroll-interval="updateScrollInterval"
          @update:mouse-report-rate="updateMouseReportRate"
          @update:hide-local-cursor="hideLocalCursor = $event"
          @update:trackpad="trackpadOpen = $event"
        />

        <MacroRunBanner :owner="status?.hid.macro_owner" :recording="toolbox.recording" />
    <ToolboxWorkspace />

        <RemoteConsole
          ref="remoteConsole"
          :state="state"
          :signal-connected="status?.video.hdmi_connected ?? null"
          :hdmi-error="status?.video.hdmi_error ?? ''"
          :active-area="status?.hid.active_area"
          :input-width="status?.video.input_width ?? 0"
          :input-height="status?.video.input_height ?? 0"
          :server-unavailable="serverUnavailable"
          :mouse-mode="mouseMode"
          :touch-mode="touchMode"
          :ipad-page-swipe="ipadPageSwipe"
          :scroll-interval="scrollInterval"
          :mouse-report-rate="mouseReportRate"
          :hide-local-cursor="hideLocalCursor"
          :video-fit="videoFit"
          :video-rotation="videoRotation"
          :keyboard-blocked="keyboardBlocked"
          :input-suspended="pipActive"
          :right-control-as-meta="rightControlAsMeta"
          :swap-command-ctrl="swapCommandCtrl"
          :magic-key="magicKey"
          :trackpad="trackpadOpen"
          :usb-connected="Boolean(status?.hid.connected)"
          :connection-animation="Boolean(status) && status?.identity?.connection_animation !== false"
          @metadata="setMetadata"
          @displayed-crop="displayedCrop = $event"
          @canvas-size="setCanvasSize"
          @fps="videoFps = $event"
          @bitrate="videoBitrate = $event"
          @browser-latency="setBrowserLatency"
          @audio-stats="setAudioStats"
          @update:trackpad="trackpadOpen = $event"
        />

        <VideoPerformanceOverlay
          :visible="performanceOpen"
          :origin-x="performanceOrigin?.x"
          :origin-y="performanceOrigin?.y"
          :canvas-width="canvasWidth"
          :canvas-height="canvasHeight"
          :video-fps="videoFps"
          :video-bitrate="videoBitrate"
          :bitrate-limit-kbps="status?.video.bitrate_limit_kbps"
          :target-fps="status?.video.fps ?? 0"
          :codec="status ? effectiveVideoCodec(status.video).toUpperCase() : ''"
          :bit-depth="state.videoMode !== 'mjpeg' || status?.video.actual_codec === 'mjpeg' ? status?.video.bit_depth : null"
          :color-range="state.videoMode !== 'mjpeg' || status?.video.actual_codec === 'mjpeg' ? status?.video.color_range : undefined"
          :transport="state.videoMode"
          :webrtc-connection="webrtcConnection"
          :active-area="status?.hid.active_area"
          :input-width="status?.video.input_width ?? 0"
          :input-height="status?.video.input_height ?? 0"
          :capture-latency-us="status?.video.capture_latency_us ?? 0"
          :encode-latency-us="status?.video.encode_latency_us ?? 0"
          :ice-rtt-us="iceRttUs"
          :jitter-buffer-us="jitterBufferUs"
          :decode-us="decodeUs"
          :present-us="presentUs"
          :transport-us="transportUs"
          :transport-error-us="transportErrorUs"
          :audio-enabled="audioPlaybackAvailable(status?.audio ?? {})"
          :audio-encoder="browserAudioCodec ?? status?.audio.encoder ?? ''"
          :audio-quality="status?.audio.quality ?? ''"
          :audio-sample-rate="status?.audio.sample_rate ?? 0"
          :audio-channels="audioOverlayChannels"
          :audio-fps="audioPacketsPerSecond || status?.audio.actual_fps || 0"
          :audio-bitrate="audioBitrate || status?.audio.bitrate_kbps || 0"
          :audio-capture-latency-us="status?.audio.capture_latency_us ?? 0"
          :audio-encode-latency-us="browserAudioCodec === 'pcm' ? 0 : status?.audio.encode_latency_us ?? 0"
          :audio-jitter-buffer-us="audioJitterBufferUs"
          @close="performanceOpen = false"
        />

        <VideoFallbackModal
          :show="videoFallbackShown && auth.authenticated"
          :prompt="state.fallbackPrompt"
          :loading="switchingTransport"
          :error="fallbackActionError"
          @retry-webrtc="retryWebRTC"
          @use-websocket="useWebSocketFallback"
          @switch-h264="switchToH264"
        />

        <AccountDrawer v-model:show="accountOpen" />
        <VirtualKeyboard v-if="virtualKeyboardMounted" v-model:show="virtualKeyboardOpen" :layout="keyboardLayout" :blocked="keyboardBlocked" :caps-lock="status?.hid.caps_lock" :num-lock="status?.hid.num_lock" :scroll-lock="status?.hid.scroll_lock" @focus-console="focusConsole" />
        <KeyboardShortcutDrawer
          v-model:show="shortcutDialogOpen"
          :shortcuts="userShortcuts"
          @save="updateUserShortcuts"
        />
    </div>
  </div>
</template>
