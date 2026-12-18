<script setup lang="ts">
// The facts of a diagnostics run (FR-064): the server's host name, its public IPv4 and IPv6
// addresses ("no public IPv6 address" when there is none) and when the check ran. They stand in
// the summary, so that "Server" names only the group of records of mailcow's DNS check.
import { useI18n } from 'vue-i18n'

import type { DnsDiagnosticsResult } from '@/api'
import DateTime from '@/shared/components/DateTime.vue'

defineProps<{ result: DnsDiagnosticsResult }>()
const { t } = useI18n()
</script>

<template>
  <dl
    data-server-facts
    class="grid grid-cols-1 gap-2 border-t border-gray-200 pt-3 text-sm sm:grid-cols-2 lg:grid-cols-4 dark:border-gray-800"
  >
    <div>
      <dt class="text-gray-600 dark:text-gray-400">{{ t('dns.diagnostics.facts.hostname') }}</dt>
      <dd class="font-mono break-all text-gray-900 dark:text-white">
        {{ result.serverHostname }}
      </dd>
    </div>
    <div>
      <dt class="text-gray-600 dark:text-gray-400">{{ t('dns.diagnostics.facts.ipv4') }}</dt>
      <dd class="font-mono break-all text-gray-900 dark:text-white">
        {{ result.publicIpv4 ?? '–' }}
      </dd>
    </div>
    <div>
      <dt class="text-gray-600 dark:text-gray-400">{{ t('dns.diagnostics.facts.ipv6') }}</dt>
      <dd class="break-all text-gray-900 dark:text-white">
        <span v-if="result.publicIpv6" class="font-mono">{{ result.publicIpv6 }}</span>
        <span v-else data-no-ipv6>{{ t('dns.diagnostics.facts.noIpv6') }}</span>
      </dd>
    </div>
    <div>
      <dt class="text-gray-600 dark:text-gray-400">{{ t('dns.diagnostics.facts.checkedAt') }}</dt>
      <dd class="text-gray-900 dark:text-white"><DateTime :value="result.checkedAt" /></dd>
    </div>
  </dl>
</template>
