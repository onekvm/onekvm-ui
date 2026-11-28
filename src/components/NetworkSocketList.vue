<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { NPagination } from 'naive-ui'

import { api, type SystemNetworkSocket } from '@/api/client'
import { t } from '@/i18n/runtime'

const props = defineProps<{ listening?: boolean }>()
const key = 'settings.advancedSettings.networkSocketsPage'
const sockets = ref<SystemNetworkSocket[]>([])
const query = ref('')
const loading = ref(false)
const failed = ref(false)
const page = ref(1)
const pageSize = 20

const matching = computed(() => {
  const needle = query.value.trim().toLowerCase()
  if (!needle) return sockets.value
  return sockets.value.filter(socket =>
    socket.protocol.includes(needle)
    || socket.local.toLowerCase().includes(needle)
    || socket.remote?.toLowerCase().includes(needle)
    || socket.tcp_state?.toLowerCase().includes(needle)
    || socket.owners.some(owner => owner.name.toLowerCase().includes(needle) || String(owner.pid).includes(needle)))
})
const visible = computed(() => matching.value.slice((page.value - 1) * pageSize, page.value * pageSize))
const emptyMessage = computed(() => {
  if (loading.value) return t(`${key}.loading`)
  if (query.value.trim()) return t(`${key}.noMatches`)
  return t(`${key}.${props.listening ? 'noListeners' : 'noConnections'}`)
})

watch(query, () => { page.value = 1 })
watch(matching, rows => { page.value = Math.min(page.value, Math.max(1, Math.ceil(rows.length / pageSize))) })

async function refresh() {
  if (loading.value) return
  loading.value = true
  failed.value = false
  try {
    sockets.value = await api.getNetworkSockets(props.listening === true)
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}

onMounted(refresh)
</script>

<template>
  <section class="resource-services-section network-sockets">
    <div class="socket-tools">
      <n-input v-model:value="query" size="small" clearable
        :placeholder="t(`${key}.search`)" :input-props="{ 'aria-label': t(`${key}.search`) }" />
      <n-button size="small" :loading="loading" @click="refresh">{{ t('common.refresh', 'Refresh') }}</n-button>
    </div>
    <n-alert v-if="failed" type="error" :bordered="false">{{ t(`${key}.unavailable`) }}</n-alert>
    <n-empty v-else-if="!visible.length" class="resource-services-empty" :description="emptyMessage" />
    <table v-else class="socket-table" :class="{ 'socket-table--listeners': listening }">
      <thead>
        <tr>
          <th scope="col">{{ t(`${key}.local`) }}</th>
          <th v-if="!listening" scope="col">{{ t(`${key}.remote`) }}</th>
          <th scope="col">{{ t(`${key}.process`) }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(socket, index) in visible" :key="index">
          <td>
            <strong>{{ socket.local }}</strong>
            <small>{{ socket.protocol.toUpperCase() }}<template v-if="!listening && socket.tcp_state"> · {{ socket.tcp_state }}</template></small>
          </td>
          <td v-if="!listening">{{ socket.remote || '—' }}</td>
          <td>
            <div v-for="owner in socket.owners" :key="owner.pid" class="socket-owner">
              {{ owner.name }} <small>PID {{ owner.pid }}</small>
            </div>
            <span v-if="!socket.owners.length">—</span>
          </td>
        </tr>
      </tbody>
    </table>
    <footer v-if="!failed && matching.length > pageSize">
      <n-pagination v-model:page="page" :page-size="pageSize" :item-count="matching.length" :page-slot="5" size="small" />
    </footer>
  </section>
</template>

<style scoped>
.socket-tools { display: flex; gap: 8px; padding: 10px 14px; border-bottom: 1px solid var(--border); }
.socket-tools > .n-input { min-width: 0; }
.socket-table { table-layout: fixed; }
.socket-table th, .socket-table td { text-align: left; }
.socket-table td { white-space: normal; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.socket-table--listeners th:first-child { width: 55%; }
.socket-owner + .socket-owner { margin-top: 4px; }
.socket-owner small { color: var(--muted-foreground); white-space: nowrap; }
.network-sockets > footer { display: flex; justify-content: flex-end; padding: 10px 14px; border-top: 1px solid var(--border); }
@media (max-width: 640px) {
  .socket-table th, .socket-table td { padding-inline: 7px; }
}
</style>
