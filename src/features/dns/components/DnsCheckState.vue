<script setup lang="ts">
// The "Current State" of a check (legacy `diagnostics.dns_records_status`; feature 015): its state
// as icon and text, the note that DANE fails, what the record has in DNS, the reason and the
// notes. A card shows the state next to its heading and asks for the details only.
import { computed } from 'vue'

import type { DnsCheck } from '@/api'
import { lt } from '@/i18n'

import { showsFound } from '../diagnostics/states'
import DnsCheckFound from './DnsCheckFound.vue'
import DnsCheckMessages from './DnsCheckMessages.vue'
import DnsCheckStateBadge from './DnsCheckStateBadge.vue'

const props = withDefaults(defineProps<{ check: DnsCheck; detailsOnly?: boolean }>(), {
  detailsOnly: false,
})
const daneFails = computed(() => props.check.tlsa?.daneFails === true)
const found = computed(() => showsFound(props.check))
const shown = computed(
  () =>
    !props.detailsOnly ||
    daneFails.value ||
    found.value ||
    props.check.reason !== null ||
    props.check.notes.length > 0,
)
</script>

<template>
  <div v-if="shown" class="flex min-w-0 flex-col items-start gap-2">
    <DnsCheckStateBadge v-if="!detailsOnly" :check="check" />
    <p v-if="daneFails" data-dane-fails class="text-sm font-medium text-red-700 dark:text-red-400">
      {{ lt('diagnostics.tlsa_dane_fails') }}
    </p>
    <DnsCheckFound v-if="found" :found="check.found" />
    <DnsCheckMessages v-if="check.reason" :messages="[check.reason]" />
    <DnsCheckMessages v-if="check.notes.length > 0" :messages="check.notes" />
  </div>
</template>
