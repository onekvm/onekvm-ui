<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, toRef, watch } from 'vue'
import { WifiOff } from '@/icons'

import { useMouse, type MouseMode } from '@/composables/useMouse'
import { isCroppedFrame, sameFrameArea, scaledFrameArea, type FrameArea } from '@/lib/frame-area'
import { primaryTouchDevice, type UsbTouchMode } from '@/lib/touchscreen'
import { consolePointerCursor } from '@/lib/console-pointer'
import { consoleConnectionProblem } from '@/lib/console-connection'
import { statusEvents } from '@/lib/status-events'
import { useViewportZoom } from '@/composables/useViewportZoom'
import { useZoomBadge } from '@/composables/useZoomBadge'
import { useVideoDisplayMotion } from '@/composables/useVideoDisplayMotion'
import { canvasDeviceSize, mapAbsoluteMouse, originalCssSize, paintedCssSize, rotatedVideoSize, unrotateMouseDelta, type VideoFit, type VideoRotation } from '@/lib/video-fit'
import { MOUSE_BUTTON_LEFT, sendRelativeMotion } from '@/lib/hid-mouse'
import { cursorToScreen, viewOverflows } from '@/lib/viewport-zoom'
import { useKeyboard } from '@/composables/useKeyboard'
import KeyboardMagicHint from './KeyboardMagicHint.vue'
import ConnectionTrace from './ConnectionTrace.vue'
import TrackpadOverlay from './TrackpadOverlay.vue'
import TouchMouseButtons from './TouchMouseButtons.vue'
import { useVideoFps } from '@/composables/useVideoFps'
import { useVideoPlaybackState } from '@/composables/useVideoPlaybackState'
import { useMJPEGStream } from '@/composables/useMJPEGStream'
import { api } from '@/api/client'
import { t } from '@/i18n/runtime'
import { onekvm, type BrowserAudioStats, type BrowserVideoLatencyUs, type TransportState } from '@/lib/onekvm'
import { emptyBrowserAudioStats, emptyBrowserVideoLatency } from '@/lib/webrtc-playback-stats'
import { encodeConsoleFrame, registerConsoleFrameProvider } from '@/lib/console-frame'

const props = defineProps<{
  state: TransportState
  signalConnected: boolean | null
  hdmiError?: string
  activeArea?: FrameArea | null
  inputWidth?: number
  inputHeight?: number
  serverUnavailable: boolean
  mouseMode: MouseMode
  touchMode: UsbTouchMode
  ipadPageSwipe?: boolean
  scrollInterval: number
  mouseReportRate: number
  hideLocalCursor?: boolean
  videoFit: VideoFit
  videoRotation: VideoRotation
  keyboardBlocked: boolean
  inputSuspended: boolean
  rightControlAsMeta: boolean
  swapCommandCtrl: boolean
  magicKey: string
  trackpad?: boolean
  usbConnected?: boolean
  connectionAnimation?: boolean
}>()

const emit = defineEmits<{
  'update:trackpad': [open: boolean]
  metadata: [width: number, height: number]
  'displayed-crop': [area: FrameArea | null]
  'canvas-size': [width: number, height: number]
  fps: [value: number]
  bitrate: [value: number]
  'browser-latency': [value: BrowserVideoLatencyUs & { presentUs: number }]
  'audio-stats': [value: BrowserAudioStats]
}>()

const stage = ref<HTMLElement | null>(null)
const picture = ref<HTMLElement | null>(null)
const video = ref<HTMLVideoElement | null>(null)
const remoteAudio = ref<HTMLAudioElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const inputSurface = ref<HTMLElement | null>(null)
const ipadTrackpad = computed(() => props.touchMode === 'ipad_trackpad')
const trackpadOn = computed(() => Boolean(props.trackpad) && !ipadTrackpad.value)
const hidEnabled = computed(() => !trackpadOn.value && !props.keyboardBlocked && !displayMotion.rotating.value)
const hidCursor = ref<string | undefined>(undefined)
let lastPointer: { x: number; y: number } | null = null
const trackpadChrome = shallowRef(0)
const trackpadButtons = shallowRef(0)
const stageStyle = computed(() => (
  trackpadOn.value && trackpadChrome.value > 0
    ? { '--trackpad-overlay-span': `${trackpadChrome.value}px` }
    : undefined
))
let canvasObserver: ResizeObserver | undefined
let trackpadFramed = false
const { playing, hasFrame, onPlaying, onWaiting: onVideoWaiting, reset: resetPlayback } = useVideoPlaybackState(
  video,
  () => props.signalConnected,
)
const mediaError = ref(false)
const reconnecting = ref(false)
const mjpegReload = ref(0)
let detachVideo: (() => void) | undefined
const detachFrameProvider = registerConsoleFrameProvider(async raw => {
  const source = isMJPEG.value ? canvas.value : video.value
  if (!source || !hasFrame.value || mediaError.value || transportFailed.value || connectionProblem.value ||
      props.signalConnected !== true || props.hdmiError) throw new Error('CONSOLE_FRAME_UNAVAILABLE')
  return encodeConsoleFrame(source, raw ? null : props.activeArea)
}, () => stage.value)
let detachAudio: (() => void) | undefined
let unsubscribeBitrate: (() => void) | undefined
let unsubscribeBrowserLatency: (() => void) | undefined
let unsubscribeAudioStats: (() => void) | undefined
let webrtcLatency = emptyBrowserVideoLatency()
let presentUs = 0

function publishBrowserLatency() {
  emit('browser-latency', { ...webrtcLatency, presentUs })
}

const isMJPEG = computed(() => props.state.videoMode === 'mjpeg')
const unsupportedInput = computed(() => props.hdmiError === 'out_of_range')
const videoUnavailable = computed(() => props.hdmiError === 'video_unavailable')
const unsupportedSize = computed(() => {
  const width = props.inputWidth ?? 0
  const height = props.inputHeight ?? 0
  if (width <= 0 || height <= 0) return ''
  return `${width} × ${height}`
})
const inputTarget = computed<HTMLVideoElement | HTMLCanvasElement | null>(
  () => isMJPEG.value ? canvas.value : video.value,
)
const mjpegURL = computed(() => `${api.getMJPEGStreamURL()}?session=${mjpegReload.value}`)
useMJPEGStream(isMJPEG, mjpegURL, {
  frame: updateMJPEGFrame,
  fps: (value) => emit('fps', value),
  bitrate: (value) => emit('bitrate', value),
  error: handleMJPEGError,
})

const transportFailed = computed(
  () => ['failed', 'disconnected'].includes(props.state.connection),
)
const connectionProblem = computed(
  () => !videoUnavailable.value && consoleConnectionProblem({
    state: props.state,
    serverUnavailable: props.serverUnavailable,
    mediaError: mediaError.value,
    signalConnected: props.signalConnected,
  }),
)

const {
  view: zoomView,
  cursor: zoomCursor,
  interacting: zooming,
  style: viewportStyle,
  reset: resetZoom,
  followLook,
  zoomToOneToOne,
} = useViewportZoom(inputSurface, stage, trackpadOn)
const { shown: zoomBadgeShown } = useZoomBadge(() => zoomView.scale, zooming)
useKeyboard(
  toRef(props, 'keyboardBlocked'),
  inputSurface,
  toRef(props, 'rightControlAsMeta'),
  toRef(props, 'swapCommandCtrl'),
  toRef(props, 'magicKey'),
)
const webrtcPresent = computed(() => props.state.videoMode === 'webrtc')
useVideoFps(video, (fps) => {
  if (!isMJPEG.value) emit('fps', fps)
}, (value) => {
  presentUs = webrtcPresent.value ? value : 0
  publishBrowserLatency()
}, webrtcPresent, metadata => { if (webrtcPresent.value) onekvm.observeVideoFrame(metadata) })

const loading = computed(
  () => !unsupportedInput.value && !videoUnavailable.value && !connectionProblem.value && !playing.value && ['idle', 'connecting', 'connected'].includes(props.state.connection),
)
const loadingMessage = computed(() => hasFrame.value
  ? t('screen.bufferingVideo', 'Buffering video…')
  : t('screen.connectingVideo', 'Connecting to video…'))
const frameWidth = ref(0)
const frameHeight = ref(0)
const crop = computed<FrameArea | null>((previous) => {
  const next = scaledFrameArea(props.activeArea, frameWidth.value, frameHeight.value)
  if (!isCroppedFrame(next)) return null
  return previous && sameFrameArea(next, previous) ? previous : next
})
watch(() => hasFrame.value && !connectionProblem.value && !transportFailed.value && !props.hdmiError &&
  props.signalConnected === true ? crop.value : null, area => emit('displayed-crop', area), { flush: 'post' })
const visibleSize = computed(() => ({ width: crop.value?.width ?? frameWidth.value, height: crop.value?.height ?? frameHeight.value }))
const displayPixelRatio = ref(1)
const stageWidth = shallowRef(0)
const stageHeight = shallowRef(0)
let pixelRatioQuery: MediaQueryList | undefined

function onPixelRatioChange() {
  syncDisplayPixelRatio()
}

function syncDisplayPixelRatio() {
  displayPixelRatio.value = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1
  pixelRatioQuery?.removeEventListener('change', onPixelRatioChange)
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
  pixelRatioQuery = window.matchMedia(`(resolution: ${displayPixelRatio.value}dppx)`)
  pixelRatioQuery.addEventListener('change', onPixelRatioChange)
}

const pictureSize = computed(() => {
  if (frameWidth.value <= 0 || frameHeight.value <= 0)
    return undefined
  const source = rotatedVideoSize(visibleSize.value.width, visibleSize.value.height, props.videoRotation)
  return !trackpadOn.value && props.videoFit === 'original'
    ? originalCssSize(source.width, source.height, displayPixelRatio.value)
    : paintedCssSize(stageWidth.value, stageHeight.value, source.width, source.height, 'stretch')
})
const pictureStyle = computed(() => pictureSize.value
  ? { width: `${pictureSize.value.width}px`, height: `${pictureSize.value.height}px` }
  : undefined)
const mediaStyle = computed(() => {
  const size = pictureSize.value
  if (!size) return undefined
  const media = rotatedVideoSize(size.width, size.height, props.videoRotation)
  const area = crop.value
  const scaleX = media.width / visibleSize.value.width
  const scaleY = media.height / visibleSize.value.height
  const dx = area ? (area.frame_width / 2 - area.x - area.width / 2) * scaleX : 0
  const dy = area ? (area.frame_height / 2 - area.y - area.height / 2) * scaleY : 0
  const angle = props.videoRotation * Math.PI / 180
  return {
    position: 'absolute' as const,
    inset: 'auto',
    left: `calc(50% + ${dx*Math.cos(angle)-dy*Math.sin(angle)}px)`,
    top: `calc(50% + ${dx*Math.sin(angle)+dy*Math.cos(angle)}px)`,
    margin: '0',
    width: `${frameWidth.value * scaleX}px`,
    height: `${frameHeight.value * scaleY}px`,
    maxWidth: 'none',
    maxHeight: 'none',
    objectFit: 'fill' as const,
    transform: `translate(-50%, -50%) rotate(${props.videoRotation}deg)`,
  }
})

const displayMotion = useVideoDisplayMotion({
  target: inputTarget,
  fit: () => props.videoFit,
  rotation: () => props.videoRotation,
  ready: () => hasFrame.value,
  settle: () => {
    stageWidth.value = stage.value?.clientWidth ?? 0
    stageHeight.value = stage.value?.clientHeight ?? 0
  },
  settled: () => { publishCanvasSize(); refreshHidCursor() },
})

const { floatingButton, floatingMove, cancelIpadTrackpad } = useMouse(
  inputTarget,
  toRef(props, 'mouseMode'),
  toRef(props, 'scrollInterval'),
  toRef(props, 'mouseReportRate'),
  toRef(props, 'videoFit'),
  inputSurface,
  hidEnabled,
  toRef(props, 'videoRotation'),
  picture, crop, toRef(props, 'touchMode'), toRef(props, 'ipadPageSwipe'),
)
// Relative mode on a phone or tablet: Left/Right buttons over the touchpad.
const touchDevice = primaryTouchDevice()
const touchButtonsShown = computed(() =>
  touchDevice && props.mouseMode === 'relative' && !ipadTrackpad.value && hidEnabled.value && !props.inputSuspended)

function updateMetadata() {
  if (!video.value) return
  frameWidth.value = video.value.videoWidth
  frameHeight.value = video.value.videoHeight
  emit('metadata', video.value.videoWidth, video.value.videoHeight)
}

function publishCanvasSize() {
  const target = picture.value ?? stage.value
  if (!target) return
  const painted = paintedCssSize(
    target.clientWidth,
    target.clientHeight,
    visibleSize.value.width,
    visibleSize.value.height,
    trackpadOn.value ? 'stretch' : props.videoFit,
  )
  const device = canvasDeviceSize(painted.width, painted.height, displayPixelRatio.value)
  if (device.width <= 0 || device.height <= 0) return
  emit('canvas-size', device.width, device.height)
}

function observeCanvas() {
  canvasObserver?.disconnect()
  const syncStageSize = () => {
    stageWidth.value = stage.value?.clientWidth ?? 0
    stageHeight.value = stage.value?.clientHeight ?? 0
    publishCanvasSize()
  }
  syncStageSize()
  canvasObserver = new ResizeObserver(syncStageSize)
  if (stage.value) canvasObserver.observe(stage.value)
  if (inputTarget.value) canvasObserver.observe(inputTarget.value)
  void nextTick(publishCanvasSize)
}

function updateMJPEGFrame(source: CanvasImageSource, width: number, height: number) {
  const target = canvas.value
  if (!target || width <= 0 || height <= 0) return
  if (target.width !== width || target.height !== height) {
    target.width = width
    target.height = height
  }
  const context = target.getContext('2d', { alpha: false })
  if (!context) throw new Error('Canvas 2D is unavailable')
  context.drawImage(source, 0, 0, width, height)
  onPlaying()
  mediaError.value = false
  frameWidth.value = width
  frameHeight.value = height
  emit('metadata', width, height)
}

function handleMJPEGError() {
  resetPlayback()
  mediaError.value = true
}

async function reconnect() {
  if (reconnecting.value) return
  reconnecting.value = true
  mediaError.value = false
  mjpegReload.value += 1
  try {
    statusEvents.reconnect()
    await onekvm.reconnect()
  } catch {
    // The transport publishes the localized modal state; keep it open.
  } finally {
    reconnecting.value = false
  }
}

function focusVideo() {
  if (props.inputSuspended) return
  inputSurface.value?.focus({ preventScroll: true })
}

function hidFit(): VideoFit {
  return trackpadOn.value ? 'stretch' : props.videoFit
}

function refreshHidCursor(clientX?: number, clientY?: number) {
  const x = clientX ?? lastPointer?.x
  const y = clientY ?? lastPointer?.y
  if (x == null || y == null || trackpadOn.value || props.inputSuspended) {
    hidCursor.value = undefined
    return
  }
  const target = inputTarget.value
  const source = sourceSize()
  const inside = Boolean(target && source.width > 0) && mapAbsoluteMouse(
    x,
    y,
    (picture.value ?? target!).getBoundingClientRect(),
    source.width,
    source.height,
    hidFit(),
    props.videoRotation,
  ).inside
  hidCursor.value = consolePointerCursor(
    Boolean(props.hideLocalCursor),
    props.mouseMode === 'relative',
    trackpadOn.value,
    inside,
  )
}

function onHidPointerMove(event: PointerEvent) {
  lastPointer = { x: event.clientX, y: event.clientY }
  refreshHidCursor(event.clientX, event.clientY)
}

function onHidPointerLeave() {
  lastPointer = null
  hidCursor.value = undefined
}

function sourceSize() {
  const element = inputTarget.value
  const width = visibleSize.value.width
    || (element instanceof HTMLVideoElement ? element.videoWidth : element instanceof HTMLCanvasElement ? element.width : 0)
  const height = visibleSize.value.height
    || (element instanceof HTMLVideoElement ? element.videoHeight : element instanceof HTMLCanvasElement ? element.height : 0)
  return { width, height }
}

function sendTrackpadAbsolute(buttons: number, releasing = false) {
  if (props.inputSuspended && !releasing) return
  const stageEl = stage.value
  const videoEl = inputTarget.value
  const source = sourceSize()
  if (!stageEl || !videoEl || source.width <= 0 || source.height <= 0) return
  const frame = inputSurface.value?.getBoundingClientRect() ?? stageEl.getBoundingClientRect()
  const point = viewOverflows(zoomView.scale)
    ? cursorToScreen(zoomView, zoomCursor)
    : { x: frame.width / 2, y: frame.height / 2 }
  const hid = mapAbsoluteMouse(
    frame.left + point.x,
    frame.top + point.y,
    (picture.value ?? videoEl).getBoundingClientRect(),
    source.width,
    source.height,
    'stretch',
    props.videoRotation,
  )
  onekvm.sendAbsoluteMouse(buttons, hid.x, hid.y)
}

function onTrackpadLook(dx: number, dy: number) {
  if (props.inputSuspended) return
  if (viewOverflows(zoomView.scale)) {
    followLook(dx, dy)
    sendTrackpadAbsolute(trackpadButtons.value)
    return
  }
  const movement = unrotateMouseDelta(dx, dy, props.videoRotation)
  sendRelativeMotion(trackpadButtons.value, movement.x, movement.y)
}

function onTrackpadTap() {
  if (props.inputSuspended) return
  const held = trackpadButtons.value
  if (viewOverflows(zoomView.scale)) {
    sendTrackpadAbsolute(held | MOUSE_BUTTON_LEFT)
    sendTrackpadAbsolute(held)
    return
  }
  onekvm.sendRelativeMouse(held | MOUSE_BUTTON_LEFT)
  onekvm.sendRelativeMouse(held)
}

function onTrackpadWheel(delta: number) {
  if (props.inputSuspended) return
  sendRelativeMotion(trackpadButtons.value, 0, 0, delta)
}

function onTrackpadButtons(next: number) {
  if (props.inputSuspended && (next !== 0 || trackpadButtons.value === 0)) return
  trackpadButtons.value = next
  if (viewOverflows(zoomView.scale)) sendTrackpadAbsolute(next, next === 0)
  else onekvm.sendRelativeMouse(next)
}

function onTrackpadChrome(height: number) {
  trackpadChrome.value = height
  void nextTick(() => {
    if (viewOverflows(zoomView.scale)) sendTrackpadAbsolute(trackpadButtons.value)
  })
}

async function prepareTrackpadView() {
  await nextTick()
  if (props.inputSuspended) return
  const source = sourceSize()
  if (source.width <= 0 || source.height <= 0) return
  const rotated = rotatedVideoSize(source.width, source.height, props.videoRotation)
  zoomToOneToOne(rotated.width, rotated.height)
  if (viewOverflows(zoomView.scale)) sendTrackpadAbsolute(trackpadButtons.value)
}

defineExpose({ focusVideo, cancelIpadTrackpad })

watch(trackpadOn, (open) => {
  trackpadFramed = false
  if (open) return
  trackpadChrome.value = 0
  trackpadButtons.value = 0
})

watch([trackpadChrome, frameWidth, frameHeight], () => {
  if (!trackpadOn.value || trackpadChrome.value <= 0 || trackpadFramed) return
  if (sourceSize().width <= 0 || sourceSize().height <= 0) return
  trackpadFramed = true
  void prepareTrackpadView()
})

onMounted(() => {
  syncDisplayPixelRatio()
  unsubscribeBitrate = onekvm.subscribeVideoBitrate((value) => emit('bitrate', value))
  unsubscribeBrowserLatency = onekvm.subscribeBrowserLatency((value) => {
    webrtcLatency = value
    publishBrowserLatency()
  })
  unsubscribeAudioStats = onekvm.subscribeAudioStats((value) => emit('audio-stats', value))
  if (video.value) {
    detachVideo = onekvm.attachVideo(video.value)
  }
  if (remoteAudio.value) detachAudio = onekvm.attachAudio(remoteAudio.value)
  observeCanvas()
  void onekvm.connect().then(() => {
    onekvm.sendRelativeMouse(0)
  }).catch(() => undefined)
})

onBeforeUnmount(() => {
  detachFrameProvider()
  pixelRatioQuery?.removeEventListener('change', onPixelRatioChange)
  pixelRatioQuery = undefined
  canvasObserver?.disconnect()
  detachVideo?.()
  detachAudio?.()
  unsubscribeBitrate?.()
  unsubscribeBrowserLatency?.()
  unsubscribeAudioStats?.()
})

watch(isMJPEG, () => {
  resetPlayback()
  mediaError.value = false
  emit('fps', 0)
  emit('bitrate', 0)
  webrtcLatency = emptyBrowserVideoLatency()
  presentUs = 0
  publishBrowserLatency()
  emit('audio-stats', emptyBrowserAudioStats())
  void nextTick(observeCanvas)
})

watch(() => props.state.videoMode, (mode) => {
  if (mode === 'webrtc') return
  webrtcLatency = emptyBrowserVideoLatency()
  presentUs = 0
  publishBrowserLatency()
})

watch([() => props.videoFit, mediaStyle, inputTarget, displayPixelRatio], () => {
  void nextTick(observeCanvas)
})

watch(() => props.videoRotation, () => {
  resetZoom()
  if (trackpadOn.value) void prepareTrackpadView()
})

watch(
  [() => props.hideLocalCursor, () => props.mouseMode, trackpadOn, () => props.videoFit, () => props.videoRotation, () => props.inputSuspended],
  () => refreshHidCursor(),
  { flush: 'post' },
)
</script>

<template>
  <main
    ref="stage"
    class="console-stage"
    :class="{
      'console-stage-original': videoFit === 'original' && !trackpadOn,
      'is-zoomable': trackpadOn,
      'has-trackpad': trackpadOn,
    }"
    :style="stageStyle"
    @pointerdown="onekvm.unlockAudio()"
  >
    <ConnectionTrace v-if="connectionAnimation !== false" :usb-connected="Boolean(usbConnected)" :video-connected="playing" />
    <audio ref="remoteAudio" class="console-remote-audio" autoplay playsinline />
    <div class="console-viewport" :style="viewportStyle">
    <div ref="picture" class="console-picture" :style="pictureStyle" :class="{ cropped: crop }">
    <video
      id="screen"
      ref="video"
      class="console-video"
      :class="{
        'console-video-ready': hasFrame && !isMJPEG,
        'console-video-original': videoFit === 'original' && !trackpadOn,
        'console-video-stretch': videoFit === 'stretch' || trackpadOn,
      }"
      autoplay
      playsinline
      muted
      disablepictureinpicture
      :style="mediaStyle"
      tabindex="-1"
      @playing="onPlaying"
      @waiting="onVideoWaiting"
      @emptied="resetPlayback"
      @loadedmetadata="updateMetadata"
      @resize="updateMetadata"
    />
    <canvas
      v-if="isMJPEG"
      id="screen-mjpeg"
      ref="canvas"
      class="console-video console-video-canvas"
      :class="{
        'console-video-ready': playing && isMJPEG,
        'console-video-original': videoFit === 'original' && !trackpadOn,
        'console-video-stretch': videoFit === 'stretch' || trackpadOn,
      }"
      :style="mediaStyle"
      tabindex="-1"
    />
    </div>
    </div>
    <KeyboardMagicHint />
    <div
      ref="inputSurface"
      class="console-hid-layer"
      :style="hidCursor ? { cursor: hidCursor } : undefined"
      :tabindex="inputSuspended ? -1 : 0"
      :aria-disabled="inputSuspended"
      @pointerenter="onHidPointerMove"
      @pointermove="onHidPointerMove"
      @pointerleave="onHidPointerLeave"
    />
    <TouchMouseButtons
      v-if="touchButtonsShown"
      @button="floatingButton"
      @move="floatingMove"
    />
    <Transition name="console-zoom-badge">
      <button
        v-if="zoomBadgeShown"
        type="button"
        class="console-zoom-badge"
        :aria-label="t('mouse.resetZoom', 'Reset zoom')"
        @click="resetZoom()"
      >
        {{ Math.round(zoomView.scale * 100) }}%
      </button>
    </Transition>
    <TrackpadOverlay
      v-if="trackpadOn && !inputSuspended"
      @close="emit('update:trackpad', false)"
      @look="onTrackpadLook"
      @tap="onTrackpadTap"
      @wheel="onTrackpadWheel"
      @buttons="onTrackpadButtons"
      @chrome="onTrackpadChrome"
    />

    <div
      v-if="unsupportedInput"
      class="console-state console-oor"
      role="status"
      aria-live="polite"
    >
      <strong>{{ t('screen.unsupportedResolution', 'Unsupported resolution') }}</strong>
      <span v-if="unsupportedSize">{{ unsupportedSize }}</span>
      <p>{{ t('screen.unsupportedResolutionHint', 'Set the controlled device\'s HDMI output to a resolution and refresh rate supported by this model.') }}</p>
    </div>

    <div
      v-if="videoUnavailable"
      class="console-state console-oor"
      role="status"
      aria-live="polite"
    >
      <strong>{{ t('screen.videoUnavailable', 'Video backend unavailable') }}</strong>
      <p>{{ t('screen.videoUnavailableHint', 'Other functions can still be used.') }}</p>
    </div>

    <Transition name="console-loading">
      <div v-if="loading" class="console-state console-loading-state" aria-live="polite" aria-busy="true">
        <div
          class="console-connect-progress"
          role="progressbar"
          :aria-label="loadingMessage"
        ><span /></div>
        <span>{{ loadingMessage }}</span>
      </div>
    </Transition>

    <n-modal
      :show="connectionProblem"
      to=".console-connection-overlays"
      preset="card"
      class="connection-problem-modal"
      :show-mask="false"
      :title="t('screen.connectionLostTitle', 'Connection interrupted')"
      :closable="false"
      :mask-closable="false"
      :close-on-esc="false"
      :auto-focus="false"
      :trap-focus="false"
    >
      <div class="connection-problem-content" aria-live="assertive">
        <WifiOff :size="42" />
        <p>{{ t('screen.connectionLostDetail', 'The browser can no longer reach OneKVM. Check the network connection or wait for the service to restart.') }}</p>
        <code v-if="state.error">{{ state.error }}</code>
      </div>
      <template #footer>
        <div class="connection-problem-actions">
          <n-button type="primary" :loading="reconnecting" @click="reconnect">
            {{ t('screen.reconnect', 'Reconnect') }}
          </n-button>
        </div>
      </template>
    </n-modal>
  </main>
</template>

<style scoped>
.console-stage-original {
  align-items: safe center;
  justify-content: safe center;
}

.console-picture {
  position: relative;
  flex: 0 0 auto;
  width: 100%;
  height: 100%;
}
.console-picture.cropped { overflow: hidden; }
</style>
