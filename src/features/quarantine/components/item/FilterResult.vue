<script setup lang="ts">
// The filter's result of an item (UI 006 FR-019, FR-022, legacy form map screen 2): legacy's
// heading `quarantine.rspamd_result`, then the score with the action badge ("<score> - <label>", or
// "-" without a score), which is what most readers need. The symbols that add up to the score sit
// behind "Score details", closed until the reader opens it (legacy lists them at once): in
// legacy's order, each "NAME (+5.1)" with its score signed in text and its options listed below
// it (legacy shows them only in a tooltip). Symbol names and options are data: PlainText.
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import type { QuarantineItemDetails } from '@/api'
import { lt } from '@/i18n'
import { useFormat } from '@/i18n/format'
import PlainText from '@/shared/components/PlainText.vue'
import { ChevronDownIcon } from '@/shared/icons'
import { Badge } from '@/shared/ui/badge'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/shared/ui/collapsible'

import { formatSymbolScore, sortSymbols } from '../../symbols'
import ActionBadge from '../ActionBadge.vue'
import ExpandableText from './ExpandableText.vue'

const props = defineProps<{
  item: Pick<QuarantineItemDetails, 'score' | 'action' | 'filterAction' | 'symbols'>
}>()
const { t } = useI18n()
const fmt = useFormat()
const open = ref(false)
const symbols = computed(() => sortSymbols(props.item.symbols))
const tone = (score: number) => (score > 0 ? 'error' : score < 0 ? 'success' : 'gray')
</script>

<template>
  <section data-filter-result aria-labelledby="qitem-result" class="flex flex-col gap-3">
    <h2 id="qitem-result" class="text-lg font-semibold text-gray-900 dark:text-white">
      {{ lt('quarantine.rspamd_result') }}
    </h2>
    <p class="flex flex-wrap items-center gap-2 text-gray-900 dark:text-white">
      <span>{{ lt('quarantine.spam_score') }}:</span>
      <span data-score class="font-semibold tabular-nums">{{
        item.score === null ? '-' : fmt.number(item.score)
      }}</span>
      <span aria-hidden="true">-</span>
      <ActionBadge :item="item" />
    </p>
    <Collapsible
      v-if="symbols.length > 0"
      v-model:open="open"
      data-symbol-details
      class="rounded-xl border border-gray-200 dark:border-gray-800"
    >
      <CollapsibleTrigger
        class="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-3 text-start font-medium text-gray-800 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-brand-500 dark:text-gray-200 dark:hover:bg-white/5"
      >
        {{ t('quarantineUi.item.scoreDetails') }}
        <ChevronDownIcon
          class="size-5 shrink-0 motion-safe:transition-transform"
          :class="open ? 'rotate-180' : ''"
        />
      </CollapsibleTrigger>
      <CollapsibleContent class="motion-reduce:animate-none">
        <ul data-symbols class="flex flex-wrap gap-2 px-3 pt-2 pb-3">
          <li
            v-for="(symbol, index) in symbols"
            :key="index"
            data-symbol
            class="max-w-full min-w-0 text-sm text-ink"
          >
            <Badge :color="tone(symbol.score)"
              ><span
                ><span class="font-mono"><PlainText :value="symbol.name" /></span> (<span
                  data-symbol-score
                  class="tabular-nums"
                  >{{ formatSymbolScore(symbol.score, fmt.locale.value) }}</span
                >)</span
              ></Badge
            >
            <ul
              v-if="symbol.options.length > 0"
              data-symbol-options
              class="mt-1 flex flex-col gap-0.5 text-xs text-gray-700 dark:text-gray-300"
            >
              <li v-for="(option, position) in symbol.options" :key="position">
                <ExpandableText :value="option" />
              </li>
            </ul>
          </li>
        </ul>
      </CollapsibleContent>
    </Collapsible>
  </section>
</template>
