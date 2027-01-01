<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { NPagination, useMessage } from 'naive-ui'

import { APIError, api, type SystemProcess } from '@/api/client'
import { useOverlayMount } from '@/composables/useOverlayMount'
import { ChevronDown, ChevronRight } from '@/icons'
import { t } from '@/i18n/runtime'
import { matchesProcess, processKey, processTreeRows } from '@/lib/process-tree'

const props = defineProps<{ canManage: boolean; formatMemory: (bytes: number) => string }>()
const overlayTo = useOverlayMount()
const message = useMessage()
const processes = ref<SystemProcess[]>([])
const query = ref('')
const loading = ref(false)
const loadError = ref(false)
const autoRefresh = ref(false)
const view = ref<'list' | 'tree'>('list')
const collapsed = ref(new Set<string>())
const target = ref<SystemProcess | null>(null)
const terminating = ref(false)
const page = ref(1)
const pageSize = 15
const key = 'settings.advancedSettings.processesPage'
let refreshing = false

const search = computed(() => query.value.trim().toLowerCase())
const matching = computed(() => processes.value.filter(process => matchesProcess(process, search.value)))
const visible = computed(() => view.value === 'tree'
  ? processTreeRows(processes.value, search.value, collapsed.value)
  : matching.value.slice((page.value - 1) * pageSize, page.value * pageSize)
    .map(process => ({ process, depth: 0, hasChildren: false, expanded: false })))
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
    if (collapsed.value.size) {
      const current = new Set(processes.value.map(processKey))
      for (const key of collapsed.value) if (!current.has(key)) collapsed.value.delete(key)
    }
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
      <n-radio-group v-model:value="view" size="small" :aria-label="t(`${key}.view`)" class="process-view">
        <n-radio-button value="list">{{ t(`${key}.listView`) }}</n-radio-button>
        <n-radio-button value="tree">{{ t(`${key}.treeView`) }}</n-radio-button>
      </n-radio-group>
      <n-checkbox v-model:checked="autoRefresh" size="small" class="process-auto-refresh">{{ t(`${key}.autoRefresh`) }}</n-checkbox>
      <n-button size="small" :loading="loading" :disabled="terminating" @click="refresh()">{{ t('common.refresh', 'Refresh') }}</n-button>
    </div>
    <n-alert v-if="loadError" type="error" :bordered="false">{{ t(`${key}.loadError`) }}</n-alert>
    <n-empty v-else-if="visible.length === 0" class="resource-services-empty" :description="t(`${key}.${loading ? 'loading' : 'empty'}`)" />
    <div v-else :class="{ 'process-tree-scroll': view === 'tree' }">
      <table class="process-table">
        <thead>
          <tr>
            <th scope="col">{{ t(`${key}.name`) }}</th>
            <th scope="col" :title="t(`${key}.cpuHint`)">CPU</th>
            <th scope="col">{{ t('settings.advancedSettings.resourcesPage.memory', 'Memory') }}</th>
            <th scope="col">{{ t(`${key}.action`) }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="{ process, depth, hasChildren, expanded: isExpanded } in visible" :key="processKey(process)">
            <td>
              <div :class="{ 'process-tree-name': view === 'tree' }" :style="{ '--process-depth': depth }">
                <button v-if="hasChildren && !search" type="button" class="process-tree-toggle" :aria-expanded="isExpanded"
                  :aria-label="`${t(`${key}.${isExpanded ? 'collapseChildren' : 'expandChildren'}`)} · ${process.name}`"
                  @click="isExpanded ? collapsed.add(processKey(process)) : collapsed.delete(processKey(process))">
                  <ChevronDown v-if="isExpanded" :size="16" aria-hidden="true" />
                  <ChevronRight v-else :size="16" aria-hidden="true" />
                </button>
                <div class="process-identity">
                  <strong :title="process.name">{{ process.name }}</strong><small>PID {{ process.pid }}</small>
                </div>
              </div>
            </td>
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
    </div>
    <footer v-if="!loadError && view === 'list' && matching.length > pageSize">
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
.process-tools > .n-input { min-width: 0; flex: 1; }
.process-view { flex-shrink: 0; white-space: nowrap; }
.process-auto-refresh { white-space: nowrap; flex-shrink: 0; }
.process-table { table-layout: fixed; }
.process-table th:first-child { width: 40%; }
.process-table th:last-child { width: 98px; }
.process-table th:nth-child(2), .process-table td:nth-child(2) { text-align: right; }
.process-table strong { white-space: normal; overflow-wrap: anywhere; }
.process-tree-name {
  display: grid;
  grid-template-columns: 24px minmax(8ch, 1fr);
  column-gap: 4px;
  padding-inline-start: calc(var(--process-depth) * 20px);
}
.process-tree-name .process-identity { grid-column: 2; }
.process-tree-toggle { display: grid; height: 24px; place-items: center; color: var(--muted-foreground); background: none; border: 0; border-radius: 4px; cursor: pointer; }
.process-tree-toggle:hover { color: var(--foreground); background: var(--accent); }
.process-tree-toggle:focus-visible { outline: 2px solid var(--primary); outline-offset: -2px; }
.process-tree-scroll { max-height: 36rem; overflow: auto; }
.process-tree-scroll .process-table { table-layout: auto; }
.process-tree-scroll th { position: sticky; top: 0; background: var(--card); z-index: 1; }
.process-protection { color: var(--muted-foreground); cursor: help; text-decoration: underline dotted; text-underline-offset: 3px; }
.process-section > footer { display: flex; justify-content: flex-end; padding: 10px 14px; border-top: 1px solid var(--border); }
@media (max-width: 640px) {
  .process-tools { flex-wrap: wrap; }
  .process-tools > .n-input { flex-basis: 100%; }
  .process-table th, .process-table td { padding-inline: 7px; }
  .process-table th:first-child { width: 35%; }
  .process-table th:last-child { width: 89px; }
  .process-table td:nth-child(3) { white-space: normal; }
  .process-tree-scroll :is(th, td) { padding-inline: 4px; }
  .process-tree-name { column-gap: 0; padding-inline-start: calc(var(--process-depth) * 8px); }
}
</style>
