<script setup lang="ts">
import { t } from '@/i18n/runtime'

defineProps<{
  status: 'not-applied' | 'unknown'
  busy: boolean
}>()
defineEmits<{ check: [] }>()
</script>

<template>
  <n-alert type="warning" :bordered="false">
    <div role="status">
      {{ status === 'unknown'
        ? t('settings.advancedSettings.displayPage.saveUnknown', 'Could not check whether the display changes were applied.')
        : t('settings.advancedSettings.displayPage.saveNotApplied', 'The device is not using all the requested display settings.') }}
    </div>
    <n-button class="display-config-check" size="small" :loading="busy" @click="$emit('check')">
      {{ t('settings.advancedSettings.displayPage.checkAgain', 'Check again') }}
    </n-button>
  </n-alert>
</template>

<style scoped>
.display-config-check { margin-top: 8px; }
</style>
