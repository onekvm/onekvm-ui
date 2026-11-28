<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import {
  api,
  extensionTranslation,
  type ExtensionSummary,
  type OneKVMConfig,
  type ResourceHistory,
  type ServiceResourceUsage,
} from '@/api/client'
import { currentLanguage, t } from '@/i18n/runtime'
import {
  buildResourceServiceRows,
  defaultResourceServiceSortDir,
  visibleResourceServices,
  type ResourceServiceRow,
  type ResourceServiceSortDir,
  type ResourceServiceSortKey,
  type ResourceServiceStatusFilter,
} from '@/lib/resource-services'
import { usbEndpointUse, type USBGadget } from '@/lib/usb-capacity'

import ResourceChart, { type ResourceChartSeries } from './ResourceChart.vue'
import DnsCacheList from './DnsCacheList.vue'
import NetworkSocketList from './NetworkSocketList.vue'
import SystemProcessList from './SystemProcessList.vue'
import USBEndpointUsage from './USBEndpointUsage.vue'

const props = defineProps<{ extensions: ExtensionSummary[]; canManage: boolean; gadget?: USBGadget }>()

const activeTab = ref('overview')
const history = ref<ResourceHistory | null>(null)
const error = ref('')
const usbConfig = ref<Pick<OneKVMConfig, 'usb' | 'audio'> | null>()
const usbUsage = computed(() => {
  if (!usbConfig.value) return undefined
  return usbEndpointUse(usbConfig.value.usb, usbConfig.value.audio, props.gadget)
})
let refreshing = false

const samples = computed(() => history.value?.samples || [])
const latest = computed(() => samples.value[samples.value.length - 1])
const timestamps = computed(() => samples.value.map((sample) => sample.timestamp))
const cpuSeries = computed<ResourceChartSeries[]>(() => [{
  name: t('settings.advancedSettings.resourcesPage.total', 'Total'),
  color: '#42d2a4',
  values: samples.value.map((sample) => sample.cpu_percent),
}])
const memorySeries = computed<ResourceChartSeries[]>(() => [{
  name: t('settings.advancedSettings.resourcesPage.used', 'Used'),
  color: '#61aef4',
  values: samples.value.map((sample) => sample.memory_total_bytes
    ? sample.memory_used_bytes * 100 / sample.memory_total_bytes
    : 0),
}])
const temperatureSamples = computed(() => samples.value.filter(
  (sample) => typeof sample.temperature_celsius === 'number'
    && Number.isFinite(sample.temperature_celsius),
))
const latestTemperature = computed(() => temperatureSamples.value.at(-1)?.temperature_celsius)
const temperatureTimestamps = computed(() => temperatureSamples.value.map((sample) => sample.timestamp))
const temperatureSeries = computed<ResourceChartSeries[]>(() => [{
  name: t('settings.advancedSettings.resourcesPage.device', 'Device'),
  color: '#f2b75d',
  values: temperatureSamples.value.map((sample) => sample.temperature_celsius as number),
}])
const hasTemperature = computed(() => latestTemperature.value !== undefined)
const networkSeries = computed<ResourceChartSeries[]>(() => [
  {
    name: t('settings.advancedSettings.resourcesPage.receive', 'Receive'),
    color: '#42d2a4',
    values: samples.value.map((sample) => sample.network_receive_bytes_per_second),
  },
  {
    name: t('settings.advancedSettings.resourcesPage.transmit', 'Transmit'),
    color: '#f2b75d',
    values: samples.value.map((sample) => sample.network_transmit_bytes_per_second),
  },
])
const networkMaximum = computed(() => Math.max(1, ...networkSeries.value.flatMap((item) => item.values)) * 1.12)

const serviceQuery = ref('')
const serviceStatusFilter = ref<ResourceServiceStatusFilter>('running')
const serviceSortKey = ref<ResourceServiceSortKey>('memory')
const serviceSortDir = ref<ResourceServiceSortDir>('desc')

const runningLabel = computed(() => t('settings.advancedSettings.resourcesPage.running', 'Running'))
const stoppedLabel = computed(() => t('settings.advancedSettings.resourcesPage.stopped', 'Stopped'))
const serviceStatusOptions = computed(() => [
  { label: runningLabel.value, value: 'running' },
  { label: t('settings.advancedSettings.resourcesPage.statusAll', 'All statuses'), value: 'all' },
  { label: stoppedLabel.value, value: 'stopped' },
])
const serviceSortOptions = computed(() => [
  { label: t('settings.advancedSettings.resourcesPage.sortMemory', 'Memory'), value: 'memory' },
  { label: t('settings.advancedSettings.resourcesPage.sortCpu', 'CPU'), value: 'cpu' },
  { label: t('settings.advancedSettings.resourcesPage.sortName', 'Name'), value: 'name' },
])

const serviceRows = computed(() => buildResourceServiceRows(history.value?.services || [], props.extensions, {
  pluginHost: t('settings.advancedSettings.resourcesPage.pluginHost', 'Plugin host'),
  pluginPrefix: t('settings.advancedSettings.resourcesPage.pluginPrefix', 'Plugin'),
  extensionName: extension => extensionTranslation(extension, currentLanguage.value).name,
}))

const visibleServiceRows = computed(() => visibleResourceServices(
  serviceRows.value,
  serviceQuery.value,
  serviceStatusFilter.value,
  serviceSortKey.value,
  serviceSortDir.value,
))

const serviceFilterCount = computed(() => t(
  'settings.advancedSettings.resourcesPage.filteredCount',
  'Showing {visible} of {total}',
).replace('{visible}', String(visibleServiceRows.value.length)).replace('{total}', String(serviceRows.value.length)))

function serviceStatusText(service: ResourceServiceRow) {
  if (service.no_resident_process) return t('settings.advancedSettings.resourcesPage.enabled', 'Enabled')
  return service.running ? runningLabel.value : stoppedLabel.value
}

function serviceCpuText(service: ResourceServiceRow) {
  return service.sampled || !service.running ? `${service.cpu_percent.toFixed(1)}%` : '—'
}

function serviceMemoryText(service: ResourceServiceRow) {
  return service.sampled || !service.running ? formatBytes(service.memory_bytes) : '—'
}

function serviceUsageNote(service: ResourceServiceRow) {
  if (service.shared_with === 'core') return t('settings.advancedSettings.resourcesPage.sharedCore')
  if (service.shared_with === 'plugin-host') return t('settings.advancedSettings.resourcesPage.sharedHost')
  return t(service.no_resident_process ? 'settings.advancedSettings.resourcesPage.noResidentProcess' : 'settings.advancedSettings.resourcesPage.unavailable')
}

function setServiceSortKey(key: string) {
  if (key !== 'name' && key !== 'status' && key !== 'cpu' && key !== 'memory') return
  if (serviceSortKey.value === key) return
  serviceSortKey.value = key
  serviceSortDir.value = defaultResourceServiceSortDir(key)
}

function toggleServiceSort(key: ResourceServiceSortKey) {
  if (serviceSortKey.value === key) {
    serviceSortDir.value = serviceSortDir.value === 'asc' ? 'desc' : 'asc'
    return
  }
  setServiceSortKey(key)
}

function sortMarker(key: ResourceServiceSortKey) {
  if (serviceSortKey.value !== key) return ''
  return serviceSortDir.value === 'asc' ? '↑' : '↓'
}

function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB']
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const value = bytes / 1024 ** index
  return `${value.toFixed(index === 0 || value >= 10 ? 0 : 1)} ${units[index]}`
}

function formatRate(bytes: number) {
  return `${formatBytes(bytes)}/s`
}

function hasMemoryBreakdown(service: ServiceResourceUsage) {
  return service.kind === 'extension'
    && (service.helper_memory_bytes !== undefined || service.process_memory_bytes !== undefined)
}

async function refresh() {
  if (refreshing) return
  refreshing = true
  try {
    history.value = await api.getResources()
    error.value = ''
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : String(reason)
  } finally {
    refreshing = false
  }
}

watch(activeTab, (tab, _, onCleanup) => {
  if (tab !== 'overview') return
  let active = true
  void api.getConfig().then(({ usb, audio }) => {
    if (active) usbConfig.value = { usb, audio }
  }, () => {
    if (active) usbConfig.value = null
  })
  void refresh()
  const refreshTimer = window.setInterval(refresh, 2000)
  onCleanup(() => {
    active = false
    window.clearInterval(refreshTimer)
  })
}, { immediate: true })
</script>

<template>
<n-tabs v-model:value="activeTab" type="line" class="host-tabs resource-monitor-tabs" :animated="false" show-scroll-button>
  <n-tab-pane name="overview" :tab="t('settings.advancedSettings.resourcesPage.overview')">
<section class="resource-monitor-page">
  <n-alert v-if="error" type="error" :bordered="false">{{ error }}</n-alert>
  <div class="resource-chart-grid">
    <ResourceChart
      :title="t('settings.advancedSettings.resourcesPage.cpu', 'CPU')"
      :value="`${(latest?.cpu_percent || 0).toFixed(1)}%`"
      :series="cpuSeries"
      :timestamps="timestamps"
      :format-value="(value: number) => `${value.toFixed(1)}%`"
      :max="100"
      max-label="100%"
      :empty-label="t('settings.advancedSettings.resourcesPage.collecting', 'Collecting data')"
      :now-label="t('settings.advancedSettings.resourcesPage.now', 'Now')"
    />
    <ResourceChart
      :title="t('settings.advancedSettings.resourcesPage.memory', 'Memory')"
      :value="`${formatBytes(latest?.memory_used_bytes || 0)} / ${formatBytes(latest?.memory_total_bytes || 0)}`"
      :series="memorySeries"
      :timestamps="timestamps"
      :format-value="(value: number) => `${value.toFixed(1)}%`"
      :max="100"
      max-label="100%"
      :empty-label="t('settings.advancedSettings.resourcesPage.collecting', 'Collecting data')"
      :now-label="t('settings.advancedSettings.resourcesPage.now', 'Now')"
    />
    <ResourceChart
      v-if="hasTemperature"
      :title="t('settings.advancedSettings.resourcesPage.temperature', 'Temperature')"
      :value="`${latestTemperature?.toFixed(1)} °C`"
      :series="temperatureSeries"
      :timestamps="temperatureTimestamps"
      :format-value="(value: number) => `${value.toFixed(1)} °C`"
      :max="100"
      max-label="100 °C"
      :empty-label="t('settings.advancedSettings.resourcesPage.collecting', 'Collecting data')"
      :now-label="t('settings.advancedSettings.resourcesPage.now', 'Now')"
    />
    <ResourceChart
      :class="{ 'resource-network-chart': !hasTemperature }"
      :title="t('settings.advancedSettings.resourcesPage.network', 'Network')"
      :value="`↓ ${formatRate(latest?.network_receive_bytes_per_second || 0)}  ↑ ${formatRate(latest?.network_transmit_bytes_per_second || 0)}`"
      :series="networkSeries"
      :timestamps="timestamps"
      :format-value="formatRate"
      :max="networkMaximum"
      :max-label="formatRate(networkMaximum)"
      :empty-label="t('settings.advancedSettings.resourcesPage.collecting', 'Collecting data')"
      :now-label="t('settings.advancedSettings.resourcesPage.now', 'Now')"
    />
  </div>

  <USBEndpointUsage v-if="usbConfig !== undefined" :used="usbUsage" :gadget="gadget">
    <template v-if="usbUsage" #details>
      {{ t('settings.advancedSettings.usbPage.savedEndpointUsage', 'Calculated from the saved USB functions.') }}
    </template>
  </USBEndpointUsage>

  <section class="resource-services-section">
    <header>
      <h2>{{ t('settings.advancedSettings.resourcesPage.services', 'OneKVM and plugin usage') }}</h2>
      <span>{{ t('settings.advancedSettings.resourcesPage.now', 'Now') }}</span>
    </header>
    <p class="resource-usage-note">{{ t('settings.advancedSettings.resourcesPage.usageNote') }}</p>
    <div class="resource-services-tools">
      <n-input
        v-model:value="serviceQuery"
        size="small"
        clearable
        :placeholder="t('settings.advancedSettings.resourcesPage.searchPlaceholder', 'Search components')"
      />
      <n-select
        :value="serviceStatusFilter"
        size="small"
        :options="serviceStatusOptions"
        @update:value="serviceStatusFilter = $event"
      />
      <n-select
        :value="serviceSortKey"
        size="small"
        :options="serviceSortOptions"
        @update:value="setServiceSortKey($event)"
      />
      <span class="resource-services-count">{{ serviceFilterCount }}</span>
    </div>
    <div class="resource-table-scroll">
      <table class="resource-table">
        <thead>
          <tr>
            <th>
              <button type="button" class="resource-sort" :class="{ active: serviceSortKey === 'name' }" @click="toggleServiceSort('name')">
                {{ t('settings.advancedSettings.resourcesPage.component', 'Component') }}
                <span v-if="sortMarker('name')">{{ sortMarker('name') }}</span>
              </button>
            </th>
            <th>
              <button type="button" class="resource-sort" :class="{ active: serviceSortKey === 'status' }" @click="toggleServiceSort('status')">
                {{ t('settings.advancedSettings.resourcesPage.status', 'Status') }}
                <span v-if="sortMarker('status')">{{ sortMarker('status') }}</span>
              </button>
            </th>
            <th>
              <button type="button" class="resource-sort" :class="{ active: serviceSortKey === 'cpu' }" @click="toggleServiceSort('cpu')">
                CPU
                <span v-if="sortMarker('cpu')">{{ sortMarker('cpu') }}</span>
              </button>
            </th>
            <th>
              <button type="button" class="resource-sort" :class="{ active: serviceSortKey === 'memory' }" @click="toggleServiceSort('memory')">
                {{ t('settings.advancedSettings.resourcesPage.memory', 'Memory') }}
                <span v-if="sortMarker('memory')">{{ sortMarker('memory') }}</span>
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="service in visibleServiceRows" :key="`${service.kind}:${service.id}`">
            <td><strong>{{ service.name }}</strong><small>{{ service.id }}</small></td>
            <td><span class="resource-service-state" :class="{ running: service.running }"><i />{{ serviceStatusText(service) }}</span></td>
            <td>{{ serviceCpuText(service) }}</td>
            <td>
              <span class="resource-memory-total">{{ serviceMemoryText(service) }}</span>
              <small v-if="!service.sampled && service.running" class="resource-memory-breakdown">{{ serviceUsageNote(service) }}</small>
              <small v-if="hasMemoryBreakdown(service)" class="resource-memory-breakdown">
                {{ t('settings.advancedSettings.resourcesPage.pluginProcesses', 'Processes') }}
                {{ formatBytes(service.process_memory_bytes || 0) }} ·
                {{ t('settings.advancedSettings.resourcesPage.helper', 'Helper') }}
                {{ formatBytes(service.helper_memory_bytes || 0) }}
              </small>
            </td>
          </tr>
        </tbody>
      </table>
      <n-empty
        v-if="visibleServiceRows.length === 0"
        class="resource-services-empty"
        :description="serviceRows.length
          ? t('settings.advancedSettings.resourcesPage.emptyFiltered', 'No components match the current filters')
          : t('settings.advancedSettings.resourcesPage.collecting', 'Collecting data')"
      />
      <ul v-else class="resource-service-cards">
        <li v-for="service in visibleServiceRows" :key="`card-${service.kind}:${service.id}`" class="resource-service-card">
          <header>
            <strong>{{ service.name }}</strong>
            <small>{{ service.id }}</small>
          </header>
          <dl class="resource-service-metrics">
            <div>
              <dt>{{ t('settings.advancedSettings.resourcesPage.status', 'Status') }}</dt>
              <dd>
                <span class="resource-service-state" :class="{ running: service.running }">
                  <i />{{ serviceStatusText(service) }}
                </span>
              </dd>
            </div>
            <div>
              <dt>CPU</dt>
              <dd>{{ serviceCpuText(service) }}</dd>
            </div>
            <div>
              <dt>{{ t('settings.advancedSettings.resourcesPage.memory', 'Memory') }}</dt>
              <dd>
                <span class="resource-memory-total">{{ serviceMemoryText(service) }}</span>
                <small v-if="!service.sampled && service.running" class="resource-memory-breakdown">{{ serviceUsageNote(service) }}</small>
                <small v-if="hasMemoryBreakdown(service)" class="resource-memory-breakdown">
                  {{ t('settings.advancedSettings.resourcesPage.pluginProcesses', 'Processes') }}
                  {{ formatBytes(service.process_memory_bytes || 0) }} ·
                  {{ t('settings.advancedSettings.resourcesPage.helper', 'Helper') }}
                  {{ formatBytes(service.helper_memory_bytes || 0) }}
                </small>
              </dd>
            </div>
          </dl>
        </li>
      </ul>
    </div>
  </section>
</section>
  </n-tab-pane>
  <n-tab-pane name="processes" :tab="t('settings.advancedSettings.processesPage.title')">
    <SystemProcessList :can-manage="canManage" :format-memory="formatBytes" />
  </n-tab-pane>
  <n-tab-pane name="dns-cache" :tab="t('settings.advancedSettings.dnsCachePage.title')">
    <DnsCacheList />
  </n-tab-pane>
  <n-tab-pane name="network-connections" :tab="t('settings.advancedSettings.networkSocketsPage.connections')">
    <NetworkSocketList key="network-connections" />
  </n-tab-pane>
  <n-tab-pane name="listening-ports" :tab="t('settings.advancedSettings.networkSocketsPage.listeners')">
    <NetworkSocketList key="listening-ports" listening />
  </n-tab-pane>
</n-tabs>
</template>

<style scoped>
.resource-monitor-tabs { min-width: 0; }
.resource-monitor-tabs :deep(.n-tabs-tab) { min-height: 44px; }
.resource-usage-note { margin: 12px 14px 0; color: var(--muted-foreground); font-size: 12px; line-height: 1.6; }
</style>
