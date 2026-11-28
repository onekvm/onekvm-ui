<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { NPagination } from 'naive-ui'

import { api, type DnsCacheRecord } from '@/api/client'
import { t } from '@/i18n/runtime'

const key = 'settings.advancedSettings.dnsCachePage'
const records = ref<DnsCacheRecord[]>([])
const query = ref('')
const page = ref(1)
const pageSize = 20
const loading = ref(false)
const failed = ref(false)
const matching = computed(() => {
  const needle = query.value.trim().toLowerCase()
  return records.value.filter(record => [record.name, record.record_type, ...record.answers]
    .some(text => text.toLowerCase().includes(needle)))
})
const visible = computed(() => matching.value.slice((page.value - 1) * pageSize, page.value * pageSize))

watch(query, () => { page.value = 1 })
watch(matching, rows => { page.value = Math.min(page.value, Math.max(1, Math.ceil(rows.length / pageSize))) })

async function refresh() {
  if (loading.value) return
  loading.value = true
  failed.value = false
  try {
    records.value = await api.getDnsCache()
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}

function answerStatus(status: string | null) {
  if (status === 'NXDOMAIN') return t(`${key}.notFound`)
  if (status === 'NODATA') return t(`${key}.noData`)
  return status || '—'
}

onMounted(refresh)
</script>

<template>
  <section class="resource-services-section dns-cache-section">
    <div class="dns-cache-tools">
      <n-input v-model:value="query" size="small" clearable :placeholder="t(`${key}.search`)" :input-props="{ 'aria-label': t(`${key}.search`) }" />
      <n-button size="small" :loading="loading" @click="refresh">{{ t('common.refresh', 'Refresh') }}</n-button>
    </div>
    <n-alert v-if="failed" type="error" :bordered="false">{{ t(`${key}.unavailable`) }}</n-alert>
    <n-empty v-else-if="!visible.length" class="resource-services-empty"
      :description="t(`${key}.${loading ? 'loading' : query.trim() ? 'noMatches' : 'empty'}`)" />
    <table v-else class="dns-cache-table">
      <thead>
        <tr>
          <th scope="col">{{ t(`${key}.domain`) }}</th>
          <th scope="col">{{ t(`${key}.answer`) }}</th>
          <th scope="col">{{ t(`${key}.ttl`) }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="record in visible" :key="JSON.stringify([record.name, record.record_type, record.interface])">
          <td>
            <strong>{{ record.name }}</strong>
            <small>{{ record.record_type }}<template v-if="record.interface"> · {{ record.interface }}</template></small>
          </td>
          <td>
            <div v-for="(answer, index) in record.answers" :key="index">{{ answer }}</div>
            <span v-if="!record.answers.length">{{ answerStatus(record.status) }}</span>
          </td>
          <td>{{ record.ttl_seconds }}</td>
        </tr>
      </tbody>
    </table>
    <footer v-if="!failed && matching.length > pageSize">
      <n-pagination v-model:page="page" :page-size="pageSize" :item-count="matching.length" :page-slot="5" size="small" />
    </footer>
  </section>
</template>

<style scoped>
.dns-cache-tools { display: flex; gap: 8px; padding: 10px 14px; border-bottom: 1px solid var(--border); }
.dns-cache-tools > .n-input { min-width: 0; }
.dns-cache-table { table-layout: fixed; }
.dns-cache-table th:first-child { width: 40%; }
.dns-cache-table th:last-child { width: 88px; }
.dns-cache-table td { white-space: normal; overflow-wrap: anywhere; }
.dns-cache-table td:last-child { font-variant-numeric: tabular-nums; }
.dns-cache-section > footer { display: flex; justify-content: flex-end; padding: 10px 14px; border-top: 1px solid var(--border); }
@media (max-width: 640px) {
  .dns-cache-table th, .dns-cache-table td { padding-inline: 7px; }
  .dns-cache-table th:last-child { width: 61px; }
}
</style>
