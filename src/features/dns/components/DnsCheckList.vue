<script setup lang="ts">
// The checks of a diagnostics result in the groups of mailcow's DNS check since 2026-12 (feature
// 015): Server, Mail delivery and Client setup, under mailcow's own names, in the order the API
// lists them. A group is shown when it has a check, so the server group exists for administrators
// only. One search looks through every group. Cards below md and a table from md up (FR-068).
import { computed, useId } from 'vue'

import type { DnsCheck } from '@/api'
import { hasMessage, lt, text } from '@/i18n'
import ListToolbar from '@/shared/components/ListToolbar.vue'
import SearchField from '@/shared/components/SearchField.vue'
import { useLocalDataList } from '@/shared/composables/useLocalDataList'
import { useMediaQuery } from '@/shared/composables/useMediaQuery'
import { MailIcon, MonitorIcon, ServerIcon } from '@/shared/icons'

import { dnsCheckColumns } from '../diagnostics/check-columns'
import DnsCheckCard from './DnsCheckCard.vue'
import DnsCheckTable from './DnsCheckTable.vue'

const props = defineProps<{ checks: readonly DnsCheck[] }>()
const id = useId()
const wide = useMediaQuery('(min-width: 768px)')

const listing = useLocalDataList('dns-checks', () => props.checks, dnsCheckColumns)

/** The classic page marks its groups with a server, an envelope and a laptop. */
const ICONS: Partial<Record<string, typeof ServerIcon>> = {
  server: ServerIcon,
  mailDelivery: MailIcon,
  clientSetup: MonitorIcon,
}

/** The groups in the order of their first check; a group of a later release keeps its name. */
const groups = computed(() => {
  const members = new Map<string, DnsCheck[]>()
  for (const check of listing.rows.value) {
    const list = members.get(check.group)
    if (list) list.push(check)
    else members.set(check.group, [check])
  }
  return [...members].map(([group, checks]) => {
    const key = `dns.diagnostics.groups.${group}`
    return { group, checks, label: hasMessage(key) ? text(key) : group, icon: ICONS[group] }
  })
})
</script>

<template>
  <div class="flex flex-col gap-4">
    <ListToolbar>
      <template #search>
        <SearchField
          :id="`${id}-search`"
          :label="lt('datatables.search')"
          :model-value="listing.search.value"
          @search="listing.search.value = $event"
        />
      </template>
    </ListToolbar>

    <section
      v-for="group in groups"
      :key="group.group"
      :data-check-group="group.group"
      :aria-labelledby="`${id}-${group.group}`"
      class="flex flex-col gap-3"
    >
      <h2
        :id="`${id}-${group.group}`"
        class="flex items-center gap-2 text-lg font-semibold text-gray-900 dark:text-white"
      >
        <component :is="group.icon" v-if="group.icon" class="size-5 shrink-0" />{{ group.label }}
      </h2>
      <DnsCheckTable v-if="wide" :checks="group.checks" :caption="group.label" />
      <ul v-else :aria-label="group.label" class="flex flex-col gap-3">
        <DnsCheckCard v-for="check in group.checks" :key="check.id" :check="check" />
      </ul>
    </section>
    <p
      v-if="groups.length === 0"
      role="status"
      data-checks-none
      class="text-sm text-gray-700 dark:text-gray-300"
    >
      {{ lt('datatables.zeroRecords') }}
    </p>
  </div>
</template>
