<script setup lang="ts">
import { shallowRef, watch } from 'vue'
import { X } from '@/icons'

import { t } from '@/i18n/runtime'
import {
  closeAnchoredProblem,
  type AnchoredProblem,
  type ProblemPopoverPlacement,
} from '@/lib/console-problem-anchor'
import type { ConsoleProblem, ConsoleProblemAnchor } from '@/lib/console-problems'
import AnchoredToolbarPopover from './AnchoredToolbarPopover.vue'
import ConsoleProblemContent from './ConsoleProblemContent.vue'

const props = defineProps<{
  problem: AnchoredProblem | null
  /** The toolbar button for an input, or null while it is not on screen. */
  target: (anchor: ConsoleProblemAnchor) => HTMLElement | null
  placement: ProblemPopoverPlacement
}>()

// Keeps the content while the popover fades out.
const content = shallowRef<ConsoleProblem | null>(null)
watch(() => props.problem, (problem) => {
  if (problem) content.value = problem.problem
}, { immediate: true })
</script>

<template>
  <AnchoredToolbarPopover
    :show="Boolean(problem)"
    :target="() => problem ? target(problem.anchor) : null"
    :placement="placement"
  >
    <div v-if="content" class="control-popover-scroll console-problem-popover-body" role="alert">
      <header class="control-popover-header">
        <component :is="content.icon" v-if="content.icon" class="console-problem-popover-icon" :size="16" aria-hidden="true" />
        <strong>{{ content.title() }}</strong>
        <div class="control-popover-header-actions">
          <n-button quaternary circle size="tiny" :aria-label="t('common.close', 'Close')" @click="closeAnchoredProblem()">
            <template #icon><X /></template>
          </n-button>
        </div>
      </header>
      <ConsoleProblemContent :problem="content" compact @done="closeAnchoredProblem()" />
    </div>
  </AnchoredToolbarPopover>
</template>

<style scoped>
.console-problem-popover-body {
  display: grid;
  gap: 10px;
  padding-bottom: 4px;
}

.console-problem-popover-icon {
  flex: none;
  color: var(--warning-color, #d4a017);
}
</style>
