<script setup lang="ts">
// A diagnostics check as a card below md (FR-059, FR-061, FR-068, FR-083; feature 015): a list
// item named by its purpose, with the tag of a TLSA record and the state next to the heading and
// the state's colour on its edge, as an item of mailcow's DNS check since 2026-12; the record name
// with its copy button, the type, the expected value or guidance, and what the classic item lists
// below: the explanation of a TLSA key, the DANE note, the values in DNS, the reason and the notes.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import type { DnsCheck } from '@/api'
import { lt } from '@/i18n'
import DataCard from '@/shared/components/DataCard.vue'

import { checkPurpose } from '../diagnostics/check-labels'
import { stateStyle } from '../diagnostics/state-style'
import { taggedName } from '../diagnostics/tlsa'
import DnsCheckExpected from './DnsCheckExpected.vue'
import DnsCheckState from './DnsCheckState.vue'
import DnsCheckStateBadge from './DnsCheckStateBadge.vue'
import DnsCheckTlsaTag from './DnsCheckTlsaTag.vue'
import RecordValue from './RecordValue.vue'

const props = defineProps<{ check: DnsCheck }>()
const { t } = useI18n()
const purpose = computed(() => checkPurpose(props.check))
const name = computed(() => taggedName(purpose.value, props.check.tlsa))
</script>

<template>
  <DataCard
    data-check
    :data-check-id="check.id"
    :data-state="check.state"
    :title="purpose"
    class="border-s-4"
    :class="stateStyle(check.state).accent"
  >
    <template #badges>
      <DnsCheckTlsaTag v-if="check.tlsa" :tlsa="check.tlsa" />
      <DnsCheckStateBadge :check="check" />
    </template>
    <RecordValue
      :label="lt('diagnostics.dns_records_name')"
      :value="check.recordName"
      :copy-label="t('dns.diagnostics.copyName', { check: name })"
    />
    <p class="text-sm text-gray-800 dark:text-gray-200">
      <span class="text-gray-600 dark:text-gray-400">
        {{ lt('diagnostics.dns_records_type') }}:
      </span>
      <code class="ms-1 font-mono">{{ check.recordType }}</code>
    </p>
    <DnsCheckExpected :check="check" :label="name" />
    <DnsCheckState :check="check" details-only />
  </DataCard>
</template>
