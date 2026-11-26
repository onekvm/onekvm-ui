<script setup lang="ts">
import { onBeforeUnmount, shallowRef, watch } from 'vue'
import { useOverlayMount } from '@/composables/useOverlayMount'
import { problemAnchorPoint, type ProblemPopoverPlacement } from '@/lib/console-problem-anchor'

const props = defineProps<{
  show: boolean
  target: () => HTMLElement | null
  placement: ProblemPopoverPlacement
  zIndex?: number
}>()

const overlayTo = useOverlayMount()
const point = shallowRef<{ x: number; y: number } | null>(null)
let frame = 0

function follow() {
  frame = requestAnimationFrame(follow)
  const rect = props.target()?.getBoundingClientRect()
  if (!rect?.width || !rect.height) {
    point.value = null
    return
  }
  const next = problemAnchorPoint(rect, props.placement)
  if (point.value?.x !== next.x || point.value?.y !== next.y) point.value = next
}

watch(() => props.show, (show) => {
  cancelAnimationFrame(frame)
  frame = 0
  if (show) follow()
  else point.value = null
}, { immediate: true, flush: 'post' })

onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>

<template>
  <n-popover
    :show="Boolean(show && point)"
    trigger="manual"
    :x="point?.x"
    :y="point?.y"
    :placement="placement"
    :z-index="zIndex"
    show-arrow
    arrow-point-to-center
    class="host-control-popover control-popover console-problem-popover"
    :theme-overrides="{ padding: '8px 12px' }"
    :to="overlayTo"
  >
    <slot />
  </n-popover>
</template>
