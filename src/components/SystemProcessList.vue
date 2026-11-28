<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { NPagination, useMessage } from 'naive-ui'

import { APIError, api, type SystemProcess } from '@/api/client'
import { useOverlayMount } from '@/composables/useOverlayMount'
import { t } from '@/i18n/runtime'

const props = defineProps<{ canManage: boolean; formatMemory: (bytes: number) => string }>()
const overlayTo = useOverlayMount()
const message = useMessage()
const processes = ref<SystemProcess[]>([])
const query = ref('')
const loading = ref(false)
const loadError = ref(false)
const autoRefresh = ref(false)
const target = ref<SystemProcess | null>(null)
const terminating = ref(false)
const page = ref(1)
const pageSize = 15
const key = 'settings.advancedSettings.processesPage'
let refreshing = false

const matching = computed(() => {
  const text = query.value.trim().toLowerCase()
  return processes.value.filter(process => process.name.toLowerCase().includes(text)
    || String(process.pid).includes(text))
})
const visible = computed(() => matching.value.slice((page.value - 1) * pageSize, page.value * pageSize))
const confirmText = computed(() => {
  const process = target.value
  if (!process) return ''
  return t(`${key}.confirm`).replace(/\{(name|pid)\}/g, (_, field) => field === 'name' ? process.name : String(process.pid))
})

watch(query, () => { page.value = 1 })
watch(matching, rows => { page.value = Math.min(page.value, Math.max(1, Math.ceil(rows.length / pageSize))) })

async function refresh(quiet = false) {
  if (refreshing) return
  refreshing = true
  loading.value = !quiet
  try {
    processes.value = await api.getSystemProcesses(!quiet)
    loadError.value = false
  } catch {
    loadError.value = true
  } finally {
    refreshing = false
    loading.value = false
  }
}

async function terminate() {
  const process = target.value
  if (!process || terminating.value || !props.canManage) return false
  terminating.value = true
  try {
    await api.terminateSystemProcess(process)
    message.success(t(`${key}.terminationSent`))
  } catch (error) {
    const detail = error instanceof APIError && error.status === 409 ? 'processChanged'
      : error instanceof APIError && error.status === 403 ? 'terminationForbidden' : 'terminationFailed'
    message.error(t(`${key}.${detail}`))
  } finally {
    target.value = null
    await refresh()
    terminating.value = false
  }
  return true
}

onMounted(() => { void refresh() })
watch(autoRefresh, (enabled, _, onCleanup) => {
  if (!enabled) return
  const timer = window.setInterval(() => {
    if (!document.hidden && !terminating.value) void refresh(true)
  }, 2000)
  onCleanup(() => window.clearInterval(timer))
})
</script>

<template>
  <section class="resource-services-section process-section">
    <div class="process-tools">
      <n-input v-model:value="query" size="small" clearable :placeholder="t(`${key}.search`)" :input-props="{ 'aria-label': t(`${key}.search`) }" />
      <n-checkbox v-model:checked="autoRefresh" size="small" class="process-auto-refresh">{{ t(`${key}.autoRefresh`) }}</n-checkbox>
      <n-button size="small" :loading="loading" :disabled="terminating" @click="refresh()">{{ t('common.refresh', 'Refresh') }}</n-button>
    </div>
    <n-alert v-if="loadError" type="error" :bordered="false">{{ t(`${key}.loadError`) }}</n-alert>
    <n-empty v-else-if="visible.length === 0" class="resource-services-empty" :description="t(`${key}.${loading ? 'loading' : 'empty'}`)" />
    <table v-else class="process-table">
      <thead>
        <tr>
          <th scope="col">{{ t(`${key}.name`) }}</th>
          <th scope="col" :title="t(`${key}.cpuHint`)">CPU</th>
          <th scope="col">{{ t('settings.advancedSettings.resourcesPage.memory', 'Memory') }}</th>
          <th scope="col">{{ t(`${key}.action`) }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="process in visible" :key="`${process.pid}:${process.start_time}`">
          <td><strong>{{ process.name }}</strong><small>PID {{ process.pid }}</small></td>
          <td>{{ process.cpu_percent == null ? '—' : `${process.cpu_percent.toFixed(1)}%` }}</td>
          <td>{{ formatMemory(process.memory_bytes) }}</td>
          <td>
            <n-tooltip v-if="process.protection || !canManage" :to="overlayTo">
              <template #trigger>
                <span class="process-protection" tabindex="0" :aria-label="t(`${key}.protection.${process.protection || 'read_only'}`)">
                  {{ t(`${key}.${process.protection === 'exited' ? 'exited' : 'protected'}`) }}
                </span>
              </template>
              {{ t(`${key}.protection.${process.protection || 'read_only'}`) }}
            </n-tooltip>
            <n-button v-else size="tiny" type="error" secondary :disabled="terminating || loading" @click="target = process">
              {{ t(`${key}.terminate`) }}
            </n-button>
          </td>
        </tr>
      </tbody>
    </table>
    <footer v-if="!loadError && matching.length > pageSize">
      <n-pagination v-model:page="page" :page-size="pageSize" :item-count="matching.length" :page-slot="5" size="small" />
    </footer>

    <n-modal :show="!!target" :to="overlayTo" preset="dialog" type="warning"
      :title="t(`${key}.terminate`)" :positive-text="t(`${key}.terminate`)"
      :negative-text="t('common.cancel', 'Cancel')" :loading="terminating"
      :mask-closable="!terminating" :closable="!terminating" :close-on-esc="!terminating"
      @positive-click="terminate" @update:show="!$event && !terminating && (target = null)">
      <p>{{ confirmText }}</p>
    </n-modal>
  </section>
</template>

<style scoped>
.process-tools { display: flex; align-items: center; gap: 8px; padding: 10px 14px; border-bottom: 1px solid var(--border); }
.process-tools > .n-input { min-width: 0; }
.process-auto-refresh { white-space: nowrap; flex-shrink: 0; }
.process-table { table-layout: fixed; }
.process-table th:first-child { width: 40%; }
.process-table th:last-child { width: 98px; }
.process-table th:nth-child(2), .process-table td:nth-child(2) { text-align: right; }
.process-table strong { white-space: normal; overflow-wrap: anywhere; }
.process-protection { color: var(--muted-foreground); cursor: help; text-decoration: underline dotted; text-underline-offset: 3px; }
.process-section > footer { display: flex; justify-content: flex-end; padding: 10px 14px; border-top: 1px solid var(--border); }
@media (max-width: 640px) {
  .process-table th, .process-table td { padding-inline: 7px; }
  .process-table th:first-child { width: 35%; }
  .process-table th:last-child { width: 89px; }
  .process-table td:nth-child(3) { white-space: normal; }
}
</style>
