<script setup lang="ts">
// The summary of a diagnostics result (FR-060, FR-062, SC-008; feature 015): the number of checks
// per state, as the count line of mailcow's DNS check since 2026-12 ("OK: 12", "Missing: 1",
// leaving out a state without a check), with the app's "not verified" as a fifth state; "all
// required records are correct" (with the number not verified); the facts of the run, which the
// page passes in; and the filter that keeps only the checks that need attention or were not
// verified. The counts are the API's and cover every check, whatever the filter shows.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import { text } from '@/i18n'
import { formatNumber } from '@/i18n/format'
import type { AppLocale } from '@/i18n/locales'

import { stateStyle } from '../diagnostics/state-style'
import {
  requiredCorrect,
  stateCounts,
  stateLabelKey,
  type StateSummary,
} from '../diagnostics/states'

const props = defineProps<{ summary: StateSummary; onlyAttention: boolean }>()
const emit = defineEmits<{ 'update:onlyAttention': [value: boolean] }>()
const { t, locale } = useI18n()

const number = (value: number) => formatNumber(value, locale.value as AppLocale)
const counts = computed(() =>
  stateCounts(props.summary).map((item) => ({ ...item, style: stateStyle(item.state) })),
)
</script>

<template>
  <section
    data-diagnostics-summary
    aria-labelledby="diagnostics-summary-title"
    class="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900"
  >
    <h2 id="diagnostics-summary-title" class="text-lg font-semibold text-gray-900 dark:text-white">
      {{ t('dns.diagnostics.summary.title') }}
    </h2>
    <ul class="flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium">
      <li
        v-for="item in counts"
        :key="item.state"
        :data-summary-state="item.state"
        class="inline-flex items-center gap-1"
        :class="item.style.text"
      >
        <component :is="item.style.icon" class="size-4 shrink-0" />{{
          text(stateLabelKey(item.state))
        }}: {{ number(item.count) }}
      </li>
    </ul>
    <p
      v-if="requiredCorrect(summary)"
      data-required-correct
      class="text-sm text-gray-800 dark:text-gray-200"
    >
      {{
        summary.notVerified > 0
          ? t('dns.diagnostics.summary.allCorrectUnverified', {
              count: number(summary.notVerified),
            })
          : t('dns.diagnostics.summary.allCorrect')
      }}
    </p>
    <slot />
    <label class="inline-flex min-h-11 items-center gap-2 text-sm text-gray-800 dark:text-gray-200">
      <input
        type="checkbox"
        class="size-5 rounded border-gray-300"
        :checked="onlyAttention"
        @change="emit('update:onlyAttention', ($event.target as HTMLInputElement).checked)"
      />
      {{ t('dns.diagnostics.summary.onlyAttention') }}
    </label>
  </section>
</template>
