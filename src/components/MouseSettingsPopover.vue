<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Mouse } from '@/icons'

import { api, type OneKVMStatus } from '@/api/client'
import { hasPermission } from '@/build'
import { type MouseMode } from '@/composables/useMouse'
import { mouseModesFor, primaryTouchDevice, supportsIpadTrackpad, usbTouchMode, type UsbTouchMode } from '@/lib/touchscreen'
import { useAuth } from '@/composables/useAuth'
import { useOverlayMount } from '@/composables/useOverlayMount'
import { t } from '@/i18n/runtime'
import { DISMISS_CONTROL_OVERLAY_EVENT } from '@/lib/overlay-target'
import ControlOverlay from './ControlOverlay.vue'
import ControlPopoverHeading from './ControlPopoverHeading.vue'
import HidHostAlert from './HidHostAlert.vue'

const props = defineProps<{
  mouseMode: MouseMode
  ipadPageSwipe?: boolean
  scrollInterval: number
  mouseReportRate: number
  hideLocalCursor?: boolean
  hid?: OneKVMStatus['hid'] | null
  placement?: 'top-end' | 'bottom-end' | 'right-start' | 'left-start'
  sheet?: boolean
  trackpad?: boolean
}>()

const emit = defineEmits<{
  'update:show': [show: boolean]
  'update:mouseMode': [mode: MouseMode]
  'update:ipadPageSwipe': [enabled: boolean]
  'update:scrollInterval': [interval: number]
  'update:mouseReportRate': [rate: number]
  'update:hideLocalCursor': [hidden: boolean]
  'update:trackpad': [open: boolean]
  calibrate: []
}>()

const overlayTo = useOverlayMount()
const { auth } = useAuth()
const canChangeUsb = computed(() => hasPermission(auth, 'settings.manage'))
const touchDevice = primaryTouchDevice()
const popoverOpen = ref(false)
const menuOpen = ref(false)
const savingUsb = ref(false)
const usbError = ref(false)
const touchMode = computed(() => usbTouchMode(props.hid))
const ipadTrackpad = computed(() => touchMode.value === 'ipad_trackpad')
const usbInputOptions = computed(() => {
  const labels: Record<UsbTouchMode, string> = {
    touchscreen: t('mouse.usbTouchscreen', 'Standard touchscreen'),
    ipad: t('mouse.usbIpadTouch', 'iPad touch'),
    ipad_pointer: t('mouse.ipadPointer', 'iPad pointer compatibility'),
    ipad_trackpad: t('mouse.usbIpadTrackpad', 'iPad trackpad'),
  }
  return (props.hid?.touch_modes ?? [])
    .filter((mode) => Object.prototype.hasOwnProperty.call(labels, mode))
    .map((value) => ({ label: labels[value], value }))
})

async function setUsbInput(mode: UsbTouchMode, legacy = false) {
  savingUsb.value = true
  usbError.value = false
  try {
    if (legacy) await api.patchConfig('input.mouse.ipad_pointer', String(mode === 'ipad_pointer'))
    else await api.patchConfig('input.mouse.touch_mode', mode)
    if (mode === 'ipad' && touchDevice) emit('update:mouseMode', 'touchscreen')
  } catch {
    usbError.value = true
  } finally {
    savingUsb.value = false
  }
}

function updateUsbInput(value: string | number | null) {
  const mode = usbInputOptions.value.find((option) => option.value === value)?.value
  if (!mode || mode === touchMode.value || !canChangeUsb.value || savingUsb.value) return
  void setUsbInput(mode)
}

const mouseModeLabels = computed<Record<MouseMode, string>>(() => ({
  absolute: t('mouse.absolute', 'Absolute'),
  relative: t('mouse.relative', 'Relative'),
  touchscreen: t('mouse.touchscreen', 'Touchscreen mode'),
}))
const mouseModes = mouseModesFor(touchDevice)
const mouseModeOptions = computed(() =>
  mouseModes.map((value) => ({ label: mouseModeLabels.value[value], value })))
const mouseModeLabel = computed(() => mouseModeOptions.value.find((option) => option.value === props.mouseMode)?.label || '')
const scrollOptions = Array.from({ length: 16 }, (_, index) => {
  const value = index * 10
  return { label: `${value} ms`, value }
})
type MouseReportRateSelection = 60 | 100 | 125 | 'custom'
const mouseReportRateOptions = computed(() => [
  { label: '60 Hz', value: 60 },
  { label: '100 Hz', value: 100 },
  { label: '125 Hz', value: 125 },
  { label: t('settings.mouse.reportRateCustom', 'Custom'), value: 'custom' },
])
const reportRateCustom = ref(![60, 100, 125].includes(props.mouseReportRate))
const mouseReportRateSelection = computed<MouseReportRateSelection>(() =>
  reportRateCustom.value || ![60, 100, 125].includes(props.mouseReportRate)
    ? 'custom'
    : props.mouseReportRate as 60 | 100 | 125,
)
const selectProps = computed(() => ({
  class: 'display-status-select',
  size: (props.sheet ? 'medium' : 'tiny') as 'medium' | 'tiny',
  menuSize: (props.sheet ? 'medium' : 'tiny') as 'medium' | 'tiny',
  consistentMenuWidth: false,
  showCheckmark: false,
  to: overlayTo.value,
  menuProps: { class: 'display-fit-select-menu' },
}))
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

function updateMode(value: string | number | null) {
  const mode = mouseModes.find((option) => option === value)
  if (!mode || mode === props.mouseMode) return
  emit('update:mouseMode', mode)
}

function updateScroll(value: string | number | null) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return
  const next = Math.max(0, Math.min(150, Math.round(value)))
  if (next === props.scrollInterval) return
  emit('update:scrollInterval', next)
}

function updateReportRateSelection(value: string | number | null) {
  if (value === 'custom') {
    reportRateCustom.value = true
    return
  }
  if (value !== 60 && value !== 100 && value !== 125) return
  reportRateCustom.value = false
  if (value === props.mouseReportRate) return
  emit('update:mouseReportRate', value)
}

function updateCustomReportRate(value: number | null) {
  if (value === null || !Number.isFinite(value)) return
  const next = Math.max(1, Math.min(1000, Math.round(value)))
  if (next === props.mouseReportRate) return
  emit('update:mouseReportRate', next)
}

function updateTrackpad(value: boolean) {
  if (value === Boolean(props.trackpad)) return
  emit('update:trackpad', value)
  if (value) updateShow(false)
}

onMounted(() => window.addEventListener(DISMISS_CONTROL_OVERLAY_EVENT, forceClose))
onBeforeUnmount(() => window.removeEventListener(DISMISS_CONTROL_OVERLAY_EVENT, forceClose))
</script>

<template>
  <ControlOverlay
    :show="popoverOpen"
    :sheet="sheet"
    :placement="placement"
    popover-class="control-popover mouse-control-popover"
    to=".console-workspace"
    @update:show="updateShow"
  >
    <slot />
    <template #title>{{ t('settings.mouse.title', 'Mouse') }}</template>
    <template #panel>
    <div class="display-status-popover">
      <header class="control-popover-header control-popover-header-with-heading">
        <ControlPopoverHeading
          :icon="Mouse"
          :title="t('settings.mouse.title', 'Mouse')"
          :subtitle="ipadTrackpad ? '' : `${t('mouse.mode', 'Mouse mode')} · ${mouseModeLabel}`"
        />
      </header>
      <HidHostAlert :hid="hid" anchor="mouse" />
      <div class="display-status-values">
        <div v-if="sheet && !ipadTrackpad">
          <span>{{ t('mouse.floatingTrackpad', 'Floating trackpad') }}</span>
          <n-switch
            :size="sheet ? 'medium' : 'small'"
            :value="Boolean(trackpad)"
            @update:value="updateTrackpad"
          />
        </div>
        <div>
          <span>{{ t('mouse.hideLocalCursor', 'Hide local cursor') }}</span>
          <n-switch
            :size="sheet ? 'medium' : 'small'"
            :value="Boolean(hideLocalCursor)"
            @update:value="emit('update:hideLocalCursor', $event)"
          />
        </div>
        <div v-if="!ipadTrackpad">
          <span>{{ t('mouse.mode', 'Mouse mode') }}</span>
          <n-select
            v-bind="selectProps"
            :value="mouseMode"
            :options="mouseModeOptions"
            @update:value="updateMode"
            @update:show="menuOpen = $event"
          />
        </div>
        <div v-if="usbInputOptions.length">
          <span>{{ t('mouse.usbInput', 'USB input') }}</span>
          <n-select
            v-bind="selectProps"
            class="usb-touch-mode-select"
            :value="touchMode"
            :options="usbInputOptions"
            :loading="savingUsb"
            :disabled="!canChangeUsb || savingUsb"
            @update:value="updateUsbInput"
            @update:show="menuOpen = $event"
          />
        </div>
        <div v-else-if="!hid?.touch_modes && hid?.ipad_pointer !== undefined">
          <span>{{ t('mouse.ipadPointer', 'iPad pointer compatibility') }}</span>
          <n-switch :value="hid.ipad_pointer" :loading="savingUsb" :disabled="!canChangeUsb" @update:value="setUsbInput($event ? 'ipad_pointer' : 'touchscreen', true)" />
        </div>
        <p v-if="usbError" role="alert">{{ t('mouse.usbInputSaveFailed', 'Could not change USB input.') }}</p>
        <details v-if="touchMode === 'ipad'" class="mouse-setup-guide">
          <summary>{{ t('mouse.ipadZoomGuide', 'Setup guide') }}</summary>
          <p class="mouse-touch-hint">
            {{ t('mouse.ipadZoomHint', 'On the iPad you are controlling, turn on Zoom under Settings → Accessibility → Zoom. The screen can stay at its normal size. You can also try this setting on an iPhone.') }}
          </p>
        </details>
        <p v-if="ipadTrackpad || (supportsIpadTrackpad(hid) && canChangeUsb)" class="mouse-touch-hint">
          {{ t('mouse.ipadTrackpadUsbHint', 'USB reconnects when you enter or leave iPad trackpad mode. While active, regular mouse input, USB audio, camera and gamepad are paused. To use the keyboard on the iPad, switch to iPad pointer compatibility.') }}
        </p>
        <p v-if="ipadTrackpad" class="mouse-touch-hint">
          {{ t('mouse.ipadTrackpadHint', 'Slide to move the iPad pointer or tap to click. To drag an item, move the pointer onto it, hold still for half a second, then slide and release. To pick up an image, hold for a full second before sliding. With a mouse, hold the left button to perform the same gestures. Use two fingers to scroll or pinch. The iPad’s Accessibility Zoom can stay off.') }}
        </p>
        <n-button v-if="hid && 'active_area' in hid" size="small" @click="emit('calibrate')">{{ t('mouse.calibrate', 'Calibrate active area') }}</n-button>
        <p v-if="!ipadTrackpad && touchDevice && mouseMode === 'relative'" class="mouse-touch-hint">
          {{ t('mouse.touchpadGestures', 'Tap to left-click, long-press to right-click, slide two fingers up or down to scroll. Long-press then slide, or hold a floating button and slide, to drag. Drag the handle to move the buttons.') }}
        </p>
        <template v-if="mouseMode === 'touchscreen' && touchMode === 'ipad_pointer'">
          <p class="mouse-touch-hint">
            {{ t('mouse.ipadTouchHint', 'On the iPad Lock Screen, swipe up from the bottom bar. If the passcode screen stays closed, press Space on the virtual keyboard. Only the first finger controls the iPad.') }}
          </p>
          <div>
            <span>{{ t('mouse.ipadPageSwipe', 'iPad one-finger paging') }}</span>
            <n-switch :value="Boolean(ipadPageSwipe)" @update:value="emit('update:ipadPageSwipe', $event)" />
          </div>
          <p class="mouse-touch-hint">
            {{ t('mouse.ipadPageSwipeHint', 'When enabled, swipe up or down to send Page Down or Page Up to the focused app. Hold briefly before sliding to drag.') }}
          </p>
        </template>
        <p v-else-if="mouseMode === 'touchscreen' && touchMode === 'touchscreen'" class="mouse-touch-hint">
          {{ t('mouse.touchscreenHint', 'Up to 10 fingers. If the controlled device ignores touch, use Absolute mode for single-finger mouse input.') }}
        </p>
        <div v-if="!ipadTrackpad">
          <span>{{ t('settings.mouse.scroll', 'Scroll interval') }}</span>
          <n-select
            v-bind="selectProps"
            :value="scrollInterval"
            :options="scrollOptions"
            @update:value="updateScroll"
            @update:show="menuOpen = $event"
          />
        </div>
        <div>
          <span>{{ t('settings.mouse.reportRate', 'Report rate') }}</span>
          <n-select
            v-bind="selectProps"
            :value="mouseReportRateSelection"
            :options="mouseReportRateOptions"
            @update:value="updateReportRateSelection"
            @update:show="menuOpen = $event"
          />
        </div>
        <div v-if="mouseReportRateSelection === 'custom'">
          <span>{{ t('settings.mouse.reportRateCustom', 'Custom') }}</span>
          <n-input-number
            class="display-status-select"
            size="tiny"
            :value="mouseReportRate"
            :min="1"
            :max="1000"
            :step="1"
            @update:value="updateCustomReportRate"
          >
            <template #suffix>Hz</template>
          </n-input-number>
        </div>
      </div>
    </div>
    </template>
  </ControlOverlay>
</template>
