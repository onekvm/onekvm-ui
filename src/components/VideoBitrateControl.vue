<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import type { SelectProps } from 'naive-ui'
import { t } from '@/i18n/runtime'
import { videoBitrateInRange, videoBitratePresets, type VideoBitrateRange } from '@/lib/video-bitrate'
import VideoBitrateInput from './VideoBitrateInput.vue'

const props = defineProps<{
  value?: number
  range?: VideoBitrateRange
  disabled?: boolean
  selectProps?: SelectProps
}>()
const emit = defineEmits<{
  'update:value': [value: number]
  'update:show': [show: boolean]
}>()
const custom = shallowRef(false)
const presets = computed(() => videoBitratePresets(props.range))
const invalid = computed(() => !videoBitrateInRange(props.value, props.range))
const selection = computed(() => {
  if (invalid.value) return null
  const value = props.value ?? 0
  return custom.value || (value > 0 && !presets.value.includes(value)) ? 'custom' : value
})
const options = computed(() => [
  { label: t('screen.auto', 'Automatic'), value: 0 },
  ...presets.value.map(value => ({ label: `${value / 1000} Mbps`, value })),
  { label: t('screen.qualityCustom', 'Custom'), value: 'custom' },
])

function updateSelection(value: string | number | null) {
  if (!props.range) return
  custom.value = value === 'custom'
  if (value === 'custom') {
    if (!props.value || invalid.value) {
      const fallback = props.range.default
      emit('update:value', fallback > 0 && videoBitrateInRange(fallback, props.range) ? fallback : props.range.maximum)
    }
  } else if (typeof value === 'number' && videoBitrateInRange(value, props.range)) {
    emit('update:value', value)
  }
}

function updateCustom(value: number | null) {
  if (value === null || !props.range) return
  emit('update:value', Math.max(props.range.minimum, Math.min(props.range.maximum, value)))
}

watch(() => props.value, value => { if (!value) custom.value = false })
</script>

<template>
  <div class="video-bitrate-control">
    <n-select
      v-bind="selectProps"
      :value="selection"
      :options="options"
      :status="invalid ? 'error' : undefined"
      :placeholder="invalid ? t('screen.bitrateOutOfRange', '{value} Mbps (out of range)').replace('{value}', String((value ?? 0) / 1000)) : undefined"
      :disabled="disabled || !range"
      @update:value="updateSelection"
      @update:show="emit('update:show', $event)"
    />
    <span v-if="invalid && range" class="bitrate-warning" role="alert">
      {{ t('screen.chooseBitrate', 'Choose Automatic or a value between {min} and {max} Mbps.')
        .replace('{min}', String(range.minimum / 1000)).replace('{max}', String(range.maximum / 1000)) }}
    </span>
    <VideoBitrateInput
      v-else-if="selection === 'custom' && range"
      :value="value"
      :min="range.minimum"
      :max="range.maximum"
      :step="range.step"
      :disabled="disabled"
      :aria-label="t('screen.bitrateBudget', 'Bitrate ceiling')"
      @update:value="updateCustom"
    />
  </div>
</template>

<style scoped>
.video-bitrate-control { display: grid; min-width: 0; gap: 6px; }
.bitrate-warning { color: var(--error-color, #d03050); font-size: 12px; line-height: 1.5; white-space: normal; }
</style>
