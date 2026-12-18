<script setup lang="ts">
// The "Name" cell of a check in the table: its purpose, the tag of a TLSA record, the record name
// and a copy button for it.
import { ref } from 'vue'

import type { DnsCheckTlsa } from '@/api'
import CopyButton from '@/shared/components/CopyButton.vue'

import DnsCheckTlsaTag from './DnsCheckTlsaTag.vue'

defineProps<{
  label: string
  recordName: string
  copyLabel: string
  tlsa: DnsCheckTlsa | null
}>()
const element = ref<HTMLElement | null>(null)
</script>

<template>
  <span class="flex min-w-0 flex-col items-start gap-1">
    <span class="font-semibold text-gray-900 dark:text-white">{{ label }}</span>
    <DnsCheckTlsaTag v-if="tlsa" :tlsa="tlsa" />
    <code ref="element" class="font-mono text-gray-800 wrap-anywhere dark:text-gray-200">{{
      recordName
    }}</code>
    <CopyButton :text="recordName" :label="copyLabel" :select-target="element" icon-only />
  </span>
</template>
