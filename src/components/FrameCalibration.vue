<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { NSpace } from 'naive-ui'
import { api } from '@/api/client'
import { useOverlayMount } from '@/composables/useOverlayMount'
import { t } from '@/i18n/runtime'
import { captureRawConsoleFrame } from '@/lib/console-frame'
import { centeredFrameArea, detectFrameArea, isCroppedFrame, sameFrameArea, scaledFrameArea, type CropAxis, type FrameArea } from '@/lib/frame-area'

const props = defineProps<{ current?: FrameArea | null }>()
const emit = defineEmits<{ close: []; saved: [area: FrameArea | null, automatic: boolean] }>()
const overlayTo = useOverlayMount()
const preview = ref('')
const width = ref(0)
const height = ref(0)
const area = ref<FrameArea | null>(null)
const loading = ref(true)
const saving = ref(false)
const captureFailed = ref(false)
const saveFailed = ref(false)
const automatic = ref(false)
let alive = true
let drag: { id: number; x: number; y: number } | null = null

const selection = computed(() => {
  const rect = area.value
  if (!rect) return undefined
  return {
    left: `${rect.x / rect.frame_width * 100}%`,
    top: `${rect.y / rect.frame_height * 100}%`,
    width: `${rect.width / rect.frame_width * 100}%`,
    height: `${rect.height / rect.frame_height * 100}%`,
  }
})

type Mode = CropAxis | '4:3' | '16:9' | '3:4' | '9:16'
const mode = ref<Mode>('horizontal')
const uncertain = ref(false)
const manual = computed(() => mode.value === 'horizontal' || mode.value === 'vertical')
const modes = computed(() => [
  { value: 'horizontal', label: t('mouse.sideBars', 'Left and right edges') },
  { value: 'vertical', label: t('mouse.topBars', 'Top and bottom edges') },
  ...(['4:3', '16:9', '3:4', '9:16'] as const).map(value => ({ value, label: value })),
])
function changeMode(value: Mode) {
  mode.value = value
  uncertain.value = false
  automatic.value = false
  saveFailed.value = false
  drag = null
  if (value === 'horizontal' || value === 'vertical') area.value = null
  else {
    const [w, h] = value.split(':').map(Number)
    area.value = centeredFrameArea(width.value, height.value, w / h)
  }
}
async function load() {
  loading.value = true
  captureFailed.value = false
  try {
    const frame = await captureRawConsoleFrame()
    if (!alive) return
    uncertain.value = false
    preview.value = URL.createObjectURL(frame.blob)
    width.value = frame.width
    height.value = frame.height
    area.value = scaledFrameArea(props.current, frame.width, frame.height)
    if (area.value && area.value.height < frame.height) mode.value = 'vertical'
  } catch { if (alive) captureFailed.value = true }
  finally { if (alive) loading.value = false }
}
async function detect() {
  const axis = mode.value
  if (axis !== 'horizontal' && axis !== 'vertical') return
  if (loading.value || saving.value) return
  drag = null
  area.value = null
  automatic.value = false
  captureFailed.value = false
  saveFailed.value = false
  loading.value = true
  uncertain.value = true
  try {
    const canvas = document.createElement('canvas')
    canvas.width = Math.min(480, width.value)
    canvas.height = Math.max(2, Math.round(height.value * canvas.width / width.value))
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('CONSOLE_FRAME_UNAVAILABLE')
    let first: FrameArea | null = null
    for (let n = 0; n < 3; n++) {
      if (n) await new Promise(resolve => setTimeout(resolve, 160))
      if (!alive) return
      const frame = await captureRawConsoleFrame()
      if (frame.width !== width.value || frame.height !== height.value) {
        URL.revokeObjectURL(preview.value)
        preview.value = ''
        throw new Error('CONSOLE_FRAME_UNAVAILABLE')
      }
      const image = await createImageBitmap(frame.blob)
      try { ctx.drawImage(image, 0, 0, canvas.width, canvas.height) }
      finally { image.close() }
      const found = detectFrameArea(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, axis)
      if (!found || (first && (['x', 'y', 'width', 'height'] as const).some(key => Math.abs(first![key] - found[key]) > 2))) return
      first ??= found
    }
    if (!first || !alive) return
    const edgeX = (x: number) => Math.round(x * width.value / canvas.width)
    const edgeY = (y: number) => Math.round(y * height.value / canvas.height)
    area.value = {
      frame_width: width.value,
      frame_height: height.value,
      x: edgeX(first.x),
      y: edgeY(first.y),
      width: edgeX(first.x + first.width) - edgeX(first.x),
      height: edgeY(first.y + first.height) - edgeY(first.y),
    }
    automatic.value = true
    uncertain.value = false
  } catch {
    if (!alive) return
    captureFailed.value = true
    uncertain.value = false
  }
  finally { if (alive) loading.value = false }
}

function point(e: PointerEvent) {
  const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
  return {
    x: Math.max(0, Math.min(width.value, Math.round((e.clientX - box.left) / box.width * width.value))),
    y: Math.max(0, Math.min(height.value, Math.round((e.clientY - box.top) / box.height * height.value))),
  }
}
function down(e: PointerEvent) {
  if (!manual.value || loading.value || saving.value || drag || e.button !== 0) return
  const target = e.currentTarget as HTMLElement
  drag = { id: e.pointerId, ...point(e) }
  target.setPointerCapture(e.pointerId)
}
function move(e: PointerEvent) {
  if (!drag || drag.id !== e.pointerId) return
  const p = point(e)
  const w = Math.abs(p.x - drag.x)
  const h = Math.abs(p.y - drag.y)
  const horizontal = mode.value === 'horizontal'
  if ((horizontal ? w : h) < 2) return
  uncertain.value = false
  automatic.value = false
  saveFailed.value = false
  area.value = {
    frame_width: width.value,
    frame_height: height.value,
    x: horizontal ? Math.min(drag.x, p.x) : 0,
    y: horizontal ? 0 : Math.min(drag.y, p.y),
    width: horizontal ? w : width.value,
    height: horizontal ? height.value : h,
  }
}
async function save(value: FrameArea | null) {
  if (saving.value) return
  drag = null
  saving.value = true
  saveFailed.value = false
  const requested = isCroppedFrame(value) ? value : null
  const detected = value !== null && automatic.value
  try {
    const saved = await api.saveActiveArea(requested)
    emit('saved', saved, detected && sameFrameArea(requested, saved))
    emit('close')
  } catch { saveFailed.value = true }
  finally { saving.value = false }
}

function endDrag(event: PointerEvent) {
  if (drag?.id !== event.pointerId) return
  if (event.type === 'pointerup') move(event)
  drag = null
}
onMounted(load)
onBeforeUnmount(() => { alive = false; if (preview.value) URL.revokeObjectURL(preview.value) })
</script>

<template>
  <n-modal show preset="card" :to="overlayTo" class="frame-calibration" :segmented="{ footer: true }"
    :title="t('mouse.calibrate', 'Calibrate active area')" :mask-closable="!saving" :close-on-esc="!saving" :closable="!saving"
    @close="emit('close')" @update:show="(show: boolean) => !show && emit('close')">
    <n-space v-if="preview" align="center">
      <n-select :value="mode" :options="modes" :disabled="loading || saving" :consistent-menu-width="false"
        :to="overlayTo" :aria-label="t('mouse.calibrationMode', 'Crop mode')" style="min-width: 10em" @update:value="changeMode" />
      <n-button v-if="manual" :loading="loading" :disabled="saving" @click="detect">{{ t('mouse.detectEdges', 'Detect edges') }}</n-button>
    </n-space>
    <p v-if="automatic" role="status">{{ t('mouse.autoCropPreview', 'Preview of the detected crop. Select Save to apply it.') }}</p>
    <p v-else-if="uncertain && !loading" role="status">{{ t('mouse.darkEdges', 'Could not find stable edges. Brighten the picture and try again, drag to set the edges, or choose an aspect ratio.') }}</p>
    <p v-else-if="preview && manual && !loading">{{ t('mouse.selectArea', 'Drag across the part of the picture you want to display and control.') }}</p>
    <div v-if="preview" class="frame-preview" :style="{ aspectRatio: `${width}/${height}`, maxWidth: `min(100%, ${58 * width / height}dvh)` }"
      @pointerdown.prevent="down" @pointermove="move" @pointerup="endDrag" @pointercancel="endDrag" @lostpointercapture="endDrag">
      <img :src="preview" draggable="false" alt="" />
      <span v-if="selection" class="frame-selection" :style="selection" />
    </div>
    <n-spin v-else-if="loading" size="small" />
    <p v-if="captureFailed" role="alert">{{ t('mouse.calibrationFailed', 'Calibration unavailable. Check the video connection and try again.') }}</p>
    <n-button v-if="captureFailed && !preview" :disabled="saving" @click="load">{{ t('common.retry', 'Retry') }}</n-button>
    <p v-if="saveFailed" role="alert">{{ t('mouse.calibrationSaveFailed', 'Could not save the crop setting. Try again.') }}</p>
    <template #footer>
      <n-space justify="end">
        <n-button :disabled="saving || loading" @click="save(null)">{{ t('mouse.fullFrame', 'Use full frame') }}</n-button>
        <n-button type="primary" :disabled="!preview || loading || !area" :loading="saving" @click="save(area)">{{ t('common.save', 'Save') }}</n-button>
      </n-space>
    </template>
  </n-modal>
</template>

<style scoped>
.frame-calibration { width: min(850px, 94vw); max-height: calc(100dvh - 24px); overflow: auto; }
.frame-preview { position: relative; margin: auto; overflow: hidden; touch-action: none; user-select: none; cursor: crosshair; }
.frame-preview img { display: block; width: 100%; height: 100%; pointer-events: none; }
.frame-selection { position: absolute; box-sizing: border-box; outline: 2px solid white; outline-offset: -2px; box-shadow: 0 0 0 100vmax rgb(0 0 0 / 45%); border: 1px dashed #202020; pointer-events: none; }
</style>
