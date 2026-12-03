<script setup lang="ts">
import { computed } from 'vue'

import { t } from '@/i18n/runtime'
import type { USBGadget } from '@/lib/usb-capacity'

const props = defineProps<{
  used?: { inn: number; out: number }
  gadget?: USBGadget
  overBudget?: boolean
}>()

const key = 'settings.advancedSettings.usbPage'
const limits = computed(() => {
  const gadget = props.gadget
  if (!gadget || (gadget.in_limit <= 0 && gadget.out_limit <= 0)) return undefined
  return { inn: gadget.in_limit, out: gadget.out_limit }
})

function countText(used: number, limit?: number) {
  return limit === undefined ? String(used) : `${used} / ${limit}`
}
</script>

<template>
  <section class="usb-endpoint-usage" :title="gadget?.udc || undefined">
    <header>
      <h2>{{ t(`${key}.endpoints`, 'USB endpoint usage') }}</h2>
      <p v-if="!used">{{ t(`${key}.usageUnavailable`, 'Could not read USB endpoint usage.') }}</p>
      <p v-else-if="!limits">{{ t(`${key}.limitsUnavailable`, 'The device did not report its endpoint limits.') }}</p>
      <p v-if="$slots.details"><slot name="details" /></p>
    </header>
    <dl v-if="used" class="usb-endpoint-budget">
      <div class="usb-capacity-total" :class="{ 'usb-capacity-exceeded': overBudget }">
        <dt>{{ limits ? t(`${key}.capacityUsage`, 'Used / limit') : t(`${key}.capacityUsed`, 'Used') }}</dt>
        <dd>{{ countText(used.inn + used.out, limits ? limits.inn + limits.out : undefined) }}</dd>
      </div>
      <div>
        <dt>{{ t(`${key}.endpointsIn`, 'Upstream') }}</dt>
        <dd>{{ countText(used.inn, limits?.inn) }}</dd>
      </div>
      <div>
        <dt>{{ t(`${key}.endpointsOut`, 'Downstream') }}</dt>
        <dd>{{ countText(used.out, limits?.out) }}</dd>
      </div>
    </dl>
    <slot />
  </section>
</template>

<style scoped>
.usb-endpoint-usage { display: grid; gap: 16px; padding: 16px; border: 1px solid var(--border); border-radius: 7px; background: var(--card); }
.usb-endpoint-usage h2 { margin: 0; font-size: 14px; }
.usb-endpoint-usage p { margin: 5px 0 0; color: var(--muted-foreground); font-size: 11px; line-height: 1.5; }
.usb-endpoint-budget { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin: 0; }
.usb-endpoint-budget dt { color: var(--muted-foreground); font-size: 11px; }
.usb-endpoint-budget dd { margin: 2px 0 0; font-size: 18px; font-variant-numeric: tabular-nums; }
.usb-capacity-total dd { font-weight: 600; }
.usb-capacity-exceeded dd { color: var(--warning); }
@media (max-width: 760px) {
  .usb-endpoint-usage { padding: 16px 14px; }
  .usb-endpoint-budget { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .usb-capacity-total { grid-column: 1 / -1; }
}
</style>
