<script setup lang="ts">
import { Monitor, X } from '@/icons'
import { t } from '@/i18n/runtime'

defineProps<{ edges: string; absolute: boolean; restoring: boolean; restoreFailed: boolean }>()
const emit = defineEmits<{ adjust: []; dismiss: []; restore: [] }>()
</script>

<template>
  <aside class="control-popover-scroll crop-notice">
    <header class="control-popover-header">
      <Monitor :size="16" aria-hidden="true" />
      <strong>{{ t('mouse.autoCropApplied', 'Automatic crop applied') }}</strong>
      <div class="control-popover-header-actions">
        <n-button quaternary circle size="small" :aria-label="t('common.close', 'Close')" @click="emit('dismiss')">
          <template #icon><X /></template>
        </n-button>
      </div>
    </header>
    <p role="status">{{ edges }} {{ absolute
      ? t('mouse.autoCropClick', 'The picture is fitted to the remaining area, and clicks and taps line up with what you see.')
      : t('mouse.autoCropRelative', 'The picture is fitted to the remaining area. Your mouse still moves the remote pointer as usual.') }}</p>
    <div class="crop-notice-actions">
      <n-button size="small" :disabled="restoring" @click="emit('adjust')">{{ t('mouse.calibrate', 'Calibrate active area') }}</n-button>
      <n-button size="small" :loading="restoring" @click="emit('restore')">{{ t('mouse.fullFrame', 'Use full frame') }}</n-button>
    </div>
    <p v-if="restoreFailed" role="alert">{{ t('mouse.calibrationSaveFailed', 'Could not save the crop setting. Try again.') }}</p>
  </aside>
</template>

<style scoped>
.crop-notice { display: grid; gap: 8px; padding-bottom: 4px; }
.crop-notice p { margin: 0; }
.crop-notice-actions { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
