<script setup lang="ts">
import { useAsyncDialog } from '@/composables/useAsyncDialog'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { Cable, Monitor, Pencil, PictureInPicture2, RotateCcw, SlidersHorizontal, Waypoints } from '@/icons'
import { useMessage, type SelectOption } from 'naive-ui'

import { api, APIError, type ConfigSchema, type EDIDStatus, type OneKVMConfig } from '@/api/client'
import { useOverlayMount } from '@/composables/useOverlayMount'
import { suspendMjpegStreams } from '@/composables/useMJPEGStream'
import { useVideoCodecSupport } from '@/composables/useVideoCodecSupport'
import { t } from '@/i18n/runtime'
import {
  edidWriteMode,
  edidRequiresRestart,
  supportsHdmiReset,
} from '@/lib/edid'
import {
  checkDisplayConfigEntries,
  normalizeDisplayVideo,
  patchDisplayConfig,
  type CheckDisplayConfig,
  type DisplayConfigCheck,
  type DisplayConfigEntry,
} from '@/lib/display-config'
import { DISMISS_CONTROL_OVERLAY_EVENT } from '@/lib/overlay-target'
import { onekvm, type TransportState } from '@/lib/onekvm'
import type { VideoFit, VideoRotation } from '@/lib/video-fit'
import { connectionVideoCodec, parseVideoTransport, supportsWebRTCClient, VIDEO_TRANSPORT_KEY, type EncodedVideoTransport } from '@/lib/video-transport'
import { supportsWebSocketVideo } from '@/lib/websocket-video-support'
import { qualityTier } from '@/lib/video-quality'
import { videoProtectionOptions, type ProtectionKey } from '@/lib/video-protection'
import { isVideoResolutionValue, videoResolutionOptions } from '@/lib/video-resolution'
import {
  clearQpOverride,
  hasQpOverride,
  matchingQpPreset,
  qpPresets,
  setQpPreset,
  type QpPresetKey,
} from '@/lib/video-qp'
import ControlOverlay from './ControlOverlay.vue'
import ControlPopoverHeading from './ControlPopoverHeading.vue'
import DisplayConfigStatus from './DisplayConfigStatus.vue'
import DisplaySettingHelp from './DisplaySettingHelp.vue'
import DisplaySettingsGroup from './DisplaySettingsGroup.vue'
import EdidIdentitySummary from './EdidIdentitySummary.vue'
import EdidApplyModal from './EdidApplyModal.vue'
import VideoBitrateControl from './VideoBitrateControl.vue'

const props = defineProps<{
  state: TransportState
  pipActive: boolean
  pipBusy: boolean
  pipSupported: boolean
  videoCodec: string
  videoResolution: number
  targetFps: number
  videoFit: VideoFit
  videoRotation: VideoRotation
  canChangeVideo: boolean
  placement?: 'top-end' | 'bottom-end' | 'right-start' | 'left-start'
  sheet?: boolean
}>()

const emit = defineEmits<{
  'update:show': [show: boolean]
  'update:videoFit': [fit: VideoFit]
  'update:videoRotation': [rotation: VideoRotation]
  'picture-in-picture': []
}>()

const message = useMessage()
const dialog = useAsyncDialog()
const overlayTo = useOverlayMount()
const popoverOpen = ref(false)
const menuOpen = ref(false)
const saving = ref(false)
const pendingConfigCheck = shallowRef<{ status: 'not-applied' | 'unknown'; check: CheckDisplayConfig }>()
const switchingProtocol = shallowRef<EncodedVideoTransport | ''>('')
const resolution = ref(props.videoResolution)
const fps = ref(props.targetFps)
const video = ref<OneKVMConfig['video'] | null>(null)
const schema = ref<ConfigSchema | null>(null)
const edid = ref<EDIDStatus | null>(null)
const edidModalOpen = shallowRef(false)
const triggerRef = useTemplateRef<HTMLElement>('trigger')
const edidBusy = ref(false)
const resettingHdmi = shallowRef(false)
const codecTransport = computed(() => switchingProtocol.value || (props.state.videoMode === 'mjpeg'
  ? parseVideoTransport(localStorage.getItem(VIDEO_TRANSPORT_KEY))
  : props.state.videoMode))
const videoModeLabel = computed(() => {
  const codec = props.videoCodec.toUpperCase().replace(/^H(\d)/, 'H.$1')
  const protocol = { webrtc: 'WebRTC', websocket: 'WebSocket', mjpeg: 'HTTP' }[props.state.videoMode]
  return `${codec} / ${protocol}`
})
const { h265WebRTCSupported, h265WebSocketSupported, codecOptions } = useVideoCodecSupport(
  codecTransport,
  () => video.value?.codec ?? props.videoCodec,
  () => schema.value?.video_codecs ?? [],
)

watch(() => props.videoResolution, (value) => { resolution.value = value })
watch(() => props.targetFps, (value) => { fps.value = value })

const fitOptions = computed(() => [
  { label: t('screen.fitOriginal', 'Original'), value: 'original' as const },
  { label: t('screen.fitStretch', 'Stretch'), value: 'stretch' as const },
])
const rotationOptions = computed(() => [
  { label: t('screen.rotationNone', '0°'), value: 0 },
  { label: t('screen.rotation90', '90°'), value: 90 },
  { label: '180°', value: 180 },
  { label: t('screen.rotation270', '270°'), value: 270 },
])
const protocolOptions = computed(() => {
  const codec = video.value ? connectionVideoCodec(video.value) : ''
  const mjpeg = codec === 'mjpeg'
  return [
    { label: 'WebRTC', value: 'webrtc', disabled: !codec || mjpeg || !supportsWebRTCClient() || (codec === 'h265' && h265WebRTCSupported.value !== true) },
    { label: 'WebSocket', value: 'websocket', disabled: codec === 'h265' ? h265WebSocketSupported.value !== true : !supportsWebSocketVideo(codec) },
    { label: t('screen.protocolHttpMjpeg', 'HTTP (MJPEG only)'), value: 'mjpeg', disabled: !mjpeg },
  ]
})
const resolutionOptions = computed(() =>
  videoResolutionOptions(t('screen.auto', 'Automatic')),
)
const fpsOptions = computed(() => [
  { label: t('screen.auto', 'Automatic'), value: 0 },
  ...[10, 15, 24, 30, 45, 60, 120].map((value) => ({
    label: `${value} FPS`,
    value,
  })),
])
const videoDisabled = computed(() => !props.canChangeVideo || saving.value || edidBusy.value || !!switchingProtocol.value)
const edidDisabled = computed(() => saving.value || edidBusy.value || !!switchingProtocol.value || !edid.value?.writable)
const canResetHdmi = computed(() => supportsHdmiReset(edid.value))

function openEdidModal() {
  if (edidDisabled.value) return
  forceClose()
  edidModalOpen.value = true
}

async function focusTrigger() {
  await nextTick()
  const activeDialog = document.activeElement?.closest('[role="dialog"], [role="alertdialog"]')
  if (activeDialog && !activeDialog.classList.contains('edid-apply-modal')) return
  const trigger = triggerRef.value?.querySelector<HTMLElement>('button')
  if (trigger?.getClientRects().length && !trigger.closest('[inert]')) {
    trigger.focus({ preventScroll: true })
  } else {
    const root = overlayTo.value instanceof HTMLElement ? overlayTo.value : document
    root.querySelector<HTMLElement>('.toolbar-launcher')?.focus({ preventScroll: true })
  }
}

function qualityTierLabel(value: number) {
  const tier = qualityTier(value)
  return t(tier.key, tier.fallback)
}
const qualityPercent = computed({
  get: () => Math.round((video.value?.quality_factor ?? 1) * 100),
  set: (value: number) => {
    if (video.value) video.value.quality_factor = value / 100
  },
})
const qualityOptions = computed(() => {
  const options: Array<{ label: string; value: number | 'custom' }> = Array.from({ length: 10 }, (_, index) => {
    const value = (index + 1) * 10
    return { label: `${value}% · ${qualityTierLabel(value)}`, value }
  })
  options.push({ label: t('screen.qualityCustom', 'Custom'), value: 'custom' })
  return options
})
type QualityBudgetSelection = number | 'custom'
const qualityBudgetCustomEnabled = ref(false)
const qualityBudgetSelection = computed<QualityBudgetSelection>({
  get: () => qualityBudgetCustomEnabled.value ? 'custom' : qualityPercent.value,
  set: (selection) => {
    if (selection === 'custom') {
      qualityBudgetCustomEnabled.value = true
      return
    }
    qualityBudgetCustomEnabled.value = false
    qualityPercent.value = selection
  },
})
const qualityBudgetLabel = computed(() => video.value?.codec === 'mjpeg'
  ? t('settings.advancedSettings.displayPage.jpegQuality', 'JPEG quality')
  : t('screen.bitrateBudget', 'Bitrate ceiling'))
const qualityBudgetHelpTitle = computed(() => video.value?.codec === 'mjpeg'
  ? t('screen.jpegQualityHelpTitle', 'About JPEG quality')
  : t('screen.bitrateHelpTitle', 'About the bitrate ceiling'))
const qualityBudgetHelp = computed(() => video.value?.codec === 'mjpeg'
  ? t('settings.advancedSettings.displayPage.jpegQualityHint', 'Controls JPEG compression quality; higher values retain more detail and use more bandwidth.')
  : [t('screen.bitrateHelp'), !schema.value?.video_bitrate_kbps
    ? t('settings.advancedSettings.displayPage.customBitrateUnavailable', 'This device does not report a configurable bitrate range.') : ''].filter(Boolean).join('\n\n'))
type SimpleQpSelection = 'auto' | QpPresetKey | 'custom'
const simpleQpOptions = computed(() => [
  ...qpPresets.map((preset) => ({
    label: t(preset.labelKey, preset.labelFallback),
    value: preset.value,
  })),
  {
    label: t('settings.advancedSettings.displayPage.qpCustomAdvanced', 'Custom (Advanced settings)'),
    value: 'custom',
    disabled: true,
  },
])
const simpleQpSelection = computed<SimpleQpSelection>({
  get: () => {
    const current = video.value
    if (!current || !hasQpOverride(current.h26x)) return 'balanced'
    return matchingQpPreset(current.h26x)?.value ?? 'custom'
  },
  set: (selection) => {
    const current = video.value
    if (!current || selection === 'custom') return
    if (selection === 'auto') {
      clearQpOverride(current.h26x)
      return
    }
    current.h26x.bitrate_kbps = 0
    setQpPreset(current.h26x, selection)
  },
})
const qpPresetHelp = computed(() => {
  const overview = t('screen.qpPresetHelp')
  const preset = qpPresets.find((candidate) => candidate.value === simpleQpSelection.value)
  const description = preset
    ? t(preset.descriptionKey, preset.descriptionFallback)
    : t('settings.advancedSettings.displayPage.qpCustomSimpleHint', 'Custom picture parameters are active. Edit them in Advanced settings.')
  return `${overview}\n\n${description}`
})

const colorRangeLabel = computed(() => t('settings.advancedSettings.displayPage.colorRange', 'Color range'))
const colorRangeOptions = computed(() => [
  { label: t('screen.auto', 'Automatic'), value: 'auto' },
  { label: t('settings.advancedSettings.displayPage.colorRangeLimited', 'Limited range'), value: 'limited' },
  { label: t('settings.advancedSettings.displayPage.colorRangeFull', 'Full range'), value: 'full' },
])
const colorRangeUnavailable = computed(() => {
  if (schema.value && schema.value.capabilities?.video_color_range !== true) {
    return t('settings.advancedSettings.displayPage.colorRangeBackendUnsupported', 'The capture backend does not support changing the color range.')
  }
  if (video.value?.codec === 'mjpeg') {
    return t('settings.advancedSettings.displayPage.colorRangeMjpegUnsupported', 'MJPEG does not support changing the color range.')
  }
  return ''
})
const colorRangeDisabled = computed(() => videoDisabled.value || !video.value ||
  schema.value?.capabilities?.video_color_range !== true || !!colorRangeUnavailable.value ||
  !!schema.value?.read_only?.includes('video.color_range'))

const selectProps = computed(() => ({
  class: 'display-status-select',
  size: (props.sheet ? 'medium' : 'tiny') as 'medium' | 'tiny',
  menuSize: (props.sheet ? 'medium' : 'tiny') as 'medium' | 'tiny',
  consistentMenuWidth: false,
  showCheckmark: false,
  to: overlayTo.value,
  menuProps: { class: 'display-fit-select-menu' },
}))

function renderQualityLabel(option: SelectOption, selected: boolean) {
  if (option.value === 'custom') return t('screen.qualityCustom', 'Custom')
  if (typeof option.value !== 'number') return String(option.label ?? '')
  const name = qualityTierLabel(option.value)
  return selected ? name : `${option.value}% · ${name}`
}

function updateShow(show: boolean) {
  if (!show && menuOpen.value) return
  popoverOpen.value = show
  emit('update:show', show)
}

function forceClose() {
  menuOpen.value = false
  if (!popoverOpen.value) return
  popoverOpen.value = false
  emit('update:show', false)
}

function applyVideoConfig(config: OneKVMConfig) {
  const loaded = normalizeDisplayVideo(config.video)
  qualityBudgetCustomEnabled.value = Math.round(loaded.quality_factor * 100) % 10 !== 0
  video.value = loaded
  resolution.value = loaded.resolution
  fps.value = loaded.fps
}

let videoLoadId = 0
async function loadVideo() {
  const loadId = ++videoLoadId
  try {
    const [loadedConfig, loadedSchema, loadedEdid] = await Promise.all([
      api.getConfig(),
      api.getConfigSchema(),
      api.getVideoEDID().catch((error) => {
        if (error instanceof APIError && error.status === 404) return null
        throw error
      }),
    ])
    if (loadId !== videoLoadId) return
    applyVideoConfig(loadedConfig)
    schema.value = loadedSchema
    edid.value = loadedEdid?.supported ? loadedEdid : null
  } catch (reason) {
    if (loadId === videoLoadId) message.error(reason instanceof Error ? reason.message : String(reason))
  }
}

async function confirmEdidApply(required: string) {
  if (required === 'power_cycle') {
    dialog.warning({
      title: t('settings.advancedSettings.displayPage.edidPowerCycleTitle', 'Power cycle required'),
      content: t('settings.advancedSettings.displayPage.edidPowerCycle', 'EDID saved. Disconnect and reconnect the device power to apply it. Restarting the system is insufficient.'),
      positiveText: t('common.confirm', 'OK'),
    })
    return
  }
  if (required === 'reboot') {
    dialog.warning({
      title: t('settings.advancedSettings.displayPage.edidRebootTitle', 'Restart required'),
      content: t('settings.advancedSettings.displayPage.edidReboot', 'Restart the device to advertise the new EDID to the host.'),
      positiveText: t('settings.advancedSettings.displayPage.edidRebootNow', 'Restart now'),
      negativeText: t('common.later', 'Later'),
      onPositiveClick: () => api.rebootSystem().catch((error: unknown) => {
        message.error(error instanceof APIError ? error.message : String(error))
        return false
      }),
    })
    return
  }
  message.success(t('settings.advancedSettings.displayPage.edidHotplug', 'Applied.'))
}

function confirmResetHdmi() {
  if (!canResetHdmi.value || edidDisabled.value) return
  forceClose()
  dialog.warning({
    title: t('screen.resetHdmi', 'Reset HDMI'),
    content: t('screen.resetHdmiConfirm', 'The HDMI input signal will be detected again, which may briefly interrupt video. Continue?'),
    positiveText: t('screen.resetHdmi', 'Reset HDMI'),
    negativeText: t('common.cancel', 'Cancel'),
    onPositiveClick: resetHdmi,
    onAfterLeave: focusTrigger,
  })
}

async function resetHdmi() {
  if (!canResetHdmi.value || edidDisabled.value) return
  edidBusy.value = true
  resettingHdmi.value = true
  try {
    // Reapply the freshly read EDID to trigger HDMI hotplug without replacing
    // it with the factory preset used by /api/video/edid/reset.
    const current = await api.getVideoEDID()
    edid.value = current.supported ? current : null
    if (!supportsHdmiReset(current) || !current.data_hex) {
      throw new Error(t('screen.resetHdmiUnavailable', 'Cannot reset HDMI with the current device settings.'))
    }
    const result = await api.applyVideoEDID({ data_hex: current.data_hex, mode: edidWriteMode(current, current.write_modes?.temporary ? 'temporary' : 'permanent') })
    if (edidRequiresRestart(result.apply_required)) {
      await confirmEdidApply(result.apply_required)
    } else {
      message.success(t('screen.resetHdmiSuccess', 'HDMI reset. Detecting the input signal again.'))
    }
    edid.value = await api.getVideoEDID()
  } catch (reason) {
    message.error(reason instanceof Error ? reason.message : String(reason))
    return false
  } finally {
    resettingHdmi.value = false
    edidBusy.value = false
  }
}

async function withMjpegSuspended<T>(updates: DisplayConfigEntry[], request: () => Promise<T>) {
  // A busy multipart response can delay configuration requests during a codec change.
  const switchingFromMjpeg = props.state.videoMode === 'mjpeg' &&
    updates.some(([key, next]) => key === 'video.codec' && next !== 'mjpeg')
  const resumeMjpeg = switchingFromMjpeg ? suspendMjpegStreams() : undefined
  try {
    return await request()
  } finally {
    resumeMjpeg?.()
  }
}

async function reconnectVideo() {
  try {
    await onekvm.reconnect()
  } catch (reason) {
    message.error(reason instanceof Error ? reason.message : String(reason))
  }
}

function showConfigCheck(result: DisplayConfigCheck, check: CheckDisplayConfig) {
  if (result.config) applyVideoConfig(result.config)
  if (result.status === 'applied') {
    pendingConfigCheck.value = undefined
    message.success(t('settings.success', 'Settings saved'))
  } else {
    pendingConfigCheck.value = { status: result.status, check }
  }
}

async function retryConfigCheck() {
  if (saving.value || !pendingConfigCheck.value) return
  const { check } = pendingConfigCheck.value
  saving.value = true
  try {
    showConfigCheck(await check(), check)
  } finally {
    saving.value = false
  }
}

async function patchVideo(
  entries: DisplayConfigEntry[] | string,
  value?: string | number | boolean,
  reconnect = false,
) {
  if (!props.canChangeVideo || saving.value || edidBusy.value || switchingProtocol.value) return
  const updates: DisplayConfigEntry[] = typeof entries === 'string'
    ? [[entries, value ?? '']]
    : entries
  videoLoadId++
  saving.value = true
  pendingConfigCheck.value = undefined
  try {
    const result = await withMjpegSuspended(updates, () => patchDisplayConfig(
      updates, (key, next) => api.patchConfig(key, next, onekvm.sessionID()), api.getConfig,
    ))
    if (result) {
      const check = async () => {
        const checked = await withMjpegSuspended(updates, () => checkDisplayConfigEntries(api.getConfig, updates))
        if (reconnect && checked.status === 'applied') await reconnectVideo()
        return checked
      }
      showConfigCheck(result, check)
    }
    if (reconnect && (!result || result.status === 'applied')) await reconnectVideo()
  } catch (reason) {
    resolution.value = props.videoResolution
    fps.value = props.targetFps
    await loadVideo()
    message.error(reason instanceof Error ? reason.message : String(reason))
  } finally {
    saving.value = false
  }
}

function updateFit(value: string | number | null) {
  if (value !== 'original' && value !== 'stretch') return
  emit('update:videoFit', value)
}

function updateRotation(value: string | number | null) {
  if (value !== 0 && value !== 90 && value !== 180 && value !== 270) return
  emit('update:videoRotation', value)
}

async function updateProtocol(value: string | number | null) {
  if (value !== 'webrtc' && value !== 'websocket') return
  if (value === props.state.videoMode || switchingProtocol.value || saving.value || edidBusy.value) return
  if (protocolOptions.value.find((option) => option.value === value)?.disabled !== false) return
  switchingProtocol.value = value
  try {
    await onekvm.setVideoTransport(value)
  } catch (reason) {
    message.error(reason instanceof Error ? reason.message : String(reason))
  } finally {
    switchingProtocol.value = ''
  }
}

function updateResolution(value: string | number | null) {
  if (typeof value !== 'number' || !isVideoResolutionValue(value)) return
  if (value === resolution.value) return
  resolution.value = value
  if (video.value) video.value.resolution = value
  void patchVideo('video.resolution', value, true)
}

function updateFps(value: string | number | null) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) return
  if (value === fps.value) return
  fps.value = value
  if (video.value) video.value.fps = value
  void patchVideo('video.fps', value)
}

function updateCodec(value: string | number | null) {
  if (!video.value || typeof value !== 'string' || value === video.value.codec) return
  const option = codecOptions.value.find((option) => option.value === value)
  if (!option || option.disabled) return
  video.value.codec = value
  void patchVideo('video.codec', value, true)
}

function updateQualityBudget(value: string | number | null) {
  if (value !== 'custom' && (typeof value !== 'number' || value < 1 || value > 100)) return
  const previous = qualityBudgetSelection.value
  qualityBudgetSelection.value = value
  if (value === 'custom' || value === previous) return
  void patchVideo('video.quality_factor', value / 100)
}

function updateCustomQuality(value: number | null) {
  if (value === null || !Number.isFinite(value)) return
  const percent = Math.max(1, Math.min(100, Math.round(value)))
  if (percent === qualityPercent.value) return
  qualityPercent.value = percent
  void patchVideo('video.quality_factor', percent / 100)
}

function updateBitrateBudget(value: number) {
  if (!video.value || value === (video.value.h26x.bitrate_kbps ?? 0)) return
  video.value.h26x.bitrate_kbps = value
  if (value > 0) {
    clearQpOverride(video.value.h26x)
    void patchVideo([
      ['video.h26x.initial_qp', 0],
      ['video.h26x.min_qp', 0],
      ['video.h26x.max_qp', 0],
      ['video.h26x.bitrate_kbps', value],
    ])
  } else {
    void patchVideo('video.h26x.bitrate_kbps', 0)
  }
}

function updateQpPreset(value: string | number | null) {
  if (!video.value) return
  if (value !== 'auto' && value !== 'custom' && !qpPresets.some((preset) => preset.value === value)) return
  if (value === simpleQpSelection.value) return
  simpleQpSelection.value = value as SimpleQpSelection
  void patchVideo([
    ['video.h26x.bitrate_kbps', video.value.h26x.bitrate_kbps ?? 0],
    ['video.h26x.initial_qp', video.value.h26x.initial_qp ?? 0],
    ['video.h26x.min_qp', video.value.h26x.min_qp ?? 0],
    ['video.h26x.max_qp', video.value.h26x.max_qp ?? 0],
  ])
}

function updateColorRange(value: string | number | null) {
  if (colorRangeDisabled.value || !video.value || (value !== 'auto' && value !== 'limited' && value !== 'full')) return
  if (value === (video.value.color_range ?? 'auto')) return
  video.value.color_range = value
  // Reconnect so the player picks up the new range from a fresh decoder.
  void patchVideo('video.color_range', value, true)
}

const protectionOptions = computed(() => videoProtectionOptions(video.value, schema.value?.capabilities))

function protectionDisabled(key: ProtectionKey) {
  return videoDisabled.value || !!schema.value?.read_only?.includes('video.h26x.' + key)
}

function updateProtection(key: ProtectionKey, value: boolean) {
  if (!video.value || protectionDisabled(key) || video.value.h26x[key] === value) return
  video.value.h26x[key] = value
  void patchVideo('video.h26x.' + key, value)
}

function updateFrameDetect(value: boolean) {
  if (!video.value || video.value.mjpeg.frame_detect === value) return
  video.value.mjpeg.frame_detect = value
  void patchVideo('video.mjpeg.frame_detect', value)
}

watch(popoverOpen, (open) => {
  if (open && !saving.value && !pendingConfigCheck.value) void loadVideo()
})

onMounted(() => window.addEventListener(DISMISS_CONTROL_OVERLAY_EVENT, forceClose))
onBeforeUnmount(() => window.removeEventListener(DISMISS_CONTROL_OVERLAY_EVENT, forceClose))
</script>

<template>
  <span ref="trigger" class="display-settings-trigger">
  <ControlOverlay
    :show="popoverOpen"
    :sheet="sheet"
    :placement="placement"
    popover-class="control-popover display-status-control-popover"
    to=".console-workspace"
    @update:show="updateShow"
  >
    <slot />
    <template #title>{{ t('settings.screen.title', 'Display') }}</template>
    <template #panel>
    <div class="display-status-popover">
      <header class="control-popover-header control-popover-header-with-heading">
        <ControlPopoverHeading
          :icon="Monitor"
          :title="t('settings.screen.title', 'Display')"
          :subtitle="`${t('screen.video', 'Video mode')} · ${videoModeLabel}`"
        />
      </header>
      <DisplayConfigStatus
        v-if="pendingConfigCheck"
        :status="pendingConfigCheck.status"
        :busy="saving"
        @check="retryConfigCheck"
      />
      <DisplaySettingsGroup
        :title="t('screen.groups.display', 'Display')"
        :icon="Monitor"
      >
        <div>
          <span>{{ t('screen.fitMode', 'Display mode') }}</span>
          <n-select
            v-bind="selectProps"
            :value="videoFit"
            :options="fitOptions"
            @update:value="updateFit"
            @update:show="menuOpen = $event"
          />
        </div>
        <div>
          <span>{{ t('screen.rotation', 'Screen rotation') }}</span>
          <n-select
            v-bind="selectProps"
            :aria-label="t('screen.rotation', 'Screen rotation')"
            :value="videoRotation"
            :options="rotationOptions"
            @update:value="updateRotation"
            @update:show="menuOpen = $event"
          />
        </div>
        <slot name="crop" />
      </DisplaySettingsGroup>
      <DisplaySettingsGroup :title="t('screen.groups.videoStream', 'Video stream')" :icon="Waypoints">
        <div>
          <span>{{ t('screen.protocol', 'Connection protocol') }}</span>
          <n-select
            v-bind="selectProps"
            :aria-label="t('screen.protocol', 'Connection protocol')"
            :value="switchingProtocol || state.videoMode"
            :options="protocolOptions"
            :loading="!!switchingProtocol"
            :disabled="!video || saving || edidBusy || !!switchingProtocol || state.connection === 'connecting'"
            @update:value="updateProtocol"
            @update:show="menuOpen = $event"
          />
        </div>
        <div>
          <span>{{ t('screen.codec', 'Codec') }}</span>
          <n-select
            v-bind="selectProps"
            :value="video?.codec"
            :options="codecOptions"
            :disabled="videoDisabled || !video"
            @update:value="updateCodec"
            @update:show="menuOpen = $event"
          />
        </div>
        <div>
          <span>{{ t('screen.targetResolution', 'Target resolution') }}</span>
          <n-select
            v-bind="selectProps"
            :value="resolution"
            :options="resolutionOptions"
            :disabled="videoDisabled"
            @update:value="updateResolution"
            @update:show="menuOpen = $event"
          />
        </div>
        <div>
          <span>{{ t('screen.targetFps', 'Target FPS') }}</span>
          <n-select
            v-bind="selectProps"
            :value="fps"
            :options="fpsOptions"
            :disabled="videoDisabled"
            @update:value="updateFps"
            @update:show="menuOpen = $event"
          />
        </div>
        <n-alert v-if="!canChangeVideo" type="info" :bordered="false" :show-icon="false">
          {{ t('screen.sharedStream', 'Another connection controls the video settings. They cannot be changed here.') }}
        </n-alert>
      </DisplaySettingsGroup>
      <DisplaySettingsGroup
        :title="t('screen.groups.quality', 'Picture quality')"
        :icon="SlidersHorizontal"
      >
        <div>
          <span class="display-setting-label">
            {{ qualityBudgetLabel }}
            <DisplaySettingHelp :active="popoverOpen" :label="qualityBudgetHelpTitle" :text="qualityBudgetHelp" />
          </span>
          <VideoBitrateControl
            v-if="video?.codec !== 'mjpeg'"
            class="display-status-select"
            :value="video?.h26x.bitrate_kbps"
            :range="schema?.video_bitrate_kbps"
            :select-props="selectProps"
            :disabled="videoDisabled || !video"
            @update:value="updateBitrateBudget"
            @update:show="menuOpen = $event"
          />
          <n-select
            v-else
            v-bind="selectProps"
            :value="qualityBudgetSelection"
            :options="qualityOptions"
            :disabled="videoDisabled || !video"
            :render-label="renderQualityLabel"
            @update:value="updateQualityBudget"
            @update:show="menuOpen = $event"
          />
        </div>
        <div v-if="video?.codec === 'mjpeg' && qualityBudgetCustomEnabled">
          <span>{{ t('screen.qualityCustom', 'Custom') }}</span>
          <n-input-number
            class="display-status-select"
            :size="sheet ? 'medium' : 'tiny'"
            :value="qualityPercent"
            :min="1"
            :max="100"
            :step="1"
            :disabled="videoDisabled || !video"
            @update:value="updateCustomQuality"
          >
            <template #suffix>%</template>
          </n-input-number>
        </div>
        <div v-if="video && video.codec !== 'mjpeg'">
          <span class="display-setting-label">
            {{ t('settings.advancedSettings.displayPage.qpPreset', 'Picture preset') }}
            <DisplaySettingHelp :active="popoverOpen" :label="t('screen.qpPresetHelpTitle', 'Picture preset')" :text="qpPresetHelp" />
          </span>
          <n-select
            v-bind="selectProps"
            :value="simpleQpSelection"
            :options="simpleQpOptions"
            :disabled="videoDisabled"
            @update:value="updateQpPreset"
            @update:show="menuOpen = $event"
          />
        </div>
        <div v-else-if="video">
          <span>{{ t('screen.frameDetect', 'Frame Detect') }}</span>
          <n-switch
            size="small"
            :value="video.mjpeg.frame_detect"
            :disabled="videoDisabled"
            @update:value="updateFrameDetect"
          />
        </div>
        <div v-for="option in protectionOptions" :key="option.key">
          <span class="display-setting-label">
            {{ option.label }}
            <DisplaySettingHelp :active="popoverOpen" :label="option.label" :text="option.hint" />
          </span>
          <n-switch
            size="small"
            :aria-label="option.label"
            :value="video?.h26x[option.key]"
            :disabled="protectionDisabled(option.key)"
            @update:value="(value: boolean) => updateProtection(option.key, value)"
          />
        </div>
        <div>
          <span class="display-setting-label">
            {{ colorRangeLabel }}
            <DisplaySettingHelp
              :active="popoverOpen"
              :label="colorRangeLabel"
              :text="colorRangeUnavailable || t('settings.advancedSettings.displayPage.colorRangeHint')"
            />
          </span>
          <n-select
            v-bind="selectProps"
            :aria-label="colorRangeLabel"
            :value="video?.color_range ?? 'auto'"
            :options="colorRangeOptions"
            :disabled="colorRangeDisabled"
            @update:value="updateColorRange"
            @update:show="menuOpen = $event"
          />
        </div>
      </DisplaySettingsGroup>
      <DisplaySettingsGroup
        v-if="edid"
        :title="t('screen.groups.hdmi', 'HDMI input')"
        :icon="Cable"
        collapsible
      >
        <EdidIdentitySummary :status="edid" compact />
        <n-button
          class="display-edid-open"
          :size="sheet ? 'medium' : 'small'"
          :disabled="edidDisabled"
          @click="openEdidModal"
        >
          <template #icon><Pencil :size="14" aria-hidden="true" /></template>
          {{ t('screen.changeEdid', 'Change EDID') }}
        </n-button>
        <n-button
          v-if="canResetHdmi"
          class="display-hdmi-reset"
          :size="sheet ? 'medium' : 'small'"
          :disabled="edidDisabled"
          :loading="resettingHdmi"
          @click="confirmResetHdmi"
        >
          <template #icon><RotateCcw :size="14" aria-hidden="true" /></template>
          {{ t('screen.resetHdmi', 'Reset HDMI') }}
        </n-button>
      </DisplaySettingsGroup>
      <hr class="display-pip-divider" />
      <footer class="display-pip-footer">
        <n-tooltip :to="overlayTo" :disabled="pipSupported">
          <template #trigger>
            <span class="display-pip-action">
              <n-button
                block
                secondary
                :size="sheet ? 'medium' : 'small'"
                :disabled="!pipSupported || (!pipActive && state.connection !== 'connected')"
                :loading="pipBusy"
                @click="emit('picture-in-picture')"
              >
                <template #icon><PictureInPicture2 :size="16" aria-hidden="true" /></template>
                {{ pipActive ? t('screen.exitPictureInPicture', 'Exit picture-in-picture') : t('screen.pictureInPicture', 'Picture-in-picture') }}
              </n-button>
            </span>
          </template>
          {{ t('screen.pictureInPictureUnavailable', 'Picture-in-picture is unavailable in this browser.') }}
        </n-tooltip>
      </footer>
    </div>
    </template>
  </ControlOverlay>
  </span>
  <EdidApplyModal
    v-model:show="edidModalOpen"
    :status="edid"
    :disabled="saving || resettingHdmi || !!switchingProtocol"
    @update:busy="edidBusy = $event"
    @applied="confirmEdidApply"
    @after-leave="focusTrigger"
  />
</template>

<style scoped>
.display-settings-trigger { display: inline-flex; }

.display-hdmi-reset {
  justify-self: stretch;
  margin-top: 4px;
}

.display-setting-label { display: inline-flex; align-items: center; gap: 4px; }
.display-pip-divider { margin: 12px 0; border: 0; border-top: 1px solid var(--border); }
.display-pip-action { display: block; }
</style>
