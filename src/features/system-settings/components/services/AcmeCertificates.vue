<script setup lang="ts">
// UI 015: the certificate table of the classic ACME page (`js/site/admin.js`, `renderCertificates`):
// one row per certificate folder with the number of names, the key type, the days left and the
// issuer; the names open below the row. A table on wide screens, cards below. The list is whole,
// so it is searched and sorted here. The "valid until" and "renewal from" times, a tooltip in the
// classic table, stand under the days left, where touch and screen readers reach them.
import { computed, ref, useId, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'

import type { AcmeStatus } from '@/api'
import { lt } from '@/i18n'
import { useFormat } from '@/i18n/format'
import DataCard from '@/shared/components/DataCard.vue'
import DataCardFields from '@/shared/components/DataCardFields.vue'
import DataTableHeader from '@/shared/components/DataTableHeader.vue'
import ListToolbar from '@/shared/components/ListToolbar.vue'
import RowControls from '@/shared/components/RowControls.vue'
import SearchField from '@/shared/components/SearchField.vue'
import { useLocalDataList, type LocalDataColumn } from '@/shared/composables/useLocalDataList'
import { useMediaQuery } from '@/shared/composables/useMediaQuery'

import { certificateRows, expiryOf, type CertificateRow } from '../../services/acme-model'

const props = defineProps<{ acme: AcmeStatus | null; refreshing: boolean }>()
const emit = defineEmits<{ refresh: [] }>()
const { t } = useI18n()
const fmt = useFormat()
const id = useId()
const wide = useMediaQuery('(min-width: 768px)')
const expanded = ref<string[]>([])

const TONE = {
  danger: 'text-red-700 dark:text-red-300',
  warning: 'text-amber-900 dark:text-amber-200',
  success: 'text-green-800 dark:text-green-300',
} as const

const keyTypes = (row: CertificateRow) =>
  row.keyTypes.map((type) => t(`systemSettings.acme.keyTypes.${type}`)).join(', ')

function expiry(row: CertificateRow) {
  const end = row.expires?.notAfter
  if (!end) return null
  const { days, tone } = expiryOf(end, Date.now())
  const text =
    days < 0
      ? lt('acme.expired')
      : days === 0
        ? lt('acme.expires_today')
        : lt('acme.expires_in', days)
  const renew = row.expires?.renewAt
  const times =
    `${lt('acme.valid_until')} ${fmt.dateTime(end)}` +
    (renew ? `, ${lt('acme.renew_from')} ${fmt.dateTime(renew)}` : '')
  return { text, times, tone: TONE[tone] }
}

const rows = computed(() => certificateRows(props.acme))
const columns = computed<LocalDataColumn<CertificateRow>[]>(() => [
  { id: 'certificate', label: lt('acme.col_certificate'), value: (row) => row.name },
  { id: 'names', label: lt('acme.col_names'), value: (row) => row.count },
  { id: 'type', label: lt('acme.col_type'), value: keyTypes },
  { id: 'expires', label: lt('acme.col_expires'), value: (row) => row.expires?.notAfter ?? '' },
  { id: 'issuer', label: lt('acme.col_issuer'), value: (row) => row.issuer },
])
const listing = useLocalDataList('acme-certificates', rows, columns)
watchEffect(() => {
  listing.table.refresh.value = { pending: props.refreshing, run: () => emit('refresh') }
})

function toggle(name: string) {
  expanded.value = expanded.value.includes(name)
    ? expanded.value.filter((value) => value !== name)
    : [...expanded.value, name]
}
</script>

<template>
  <div class="flex min-w-0 flex-col gap-3" data-acme-certificates>
    <ListToolbar>
      <template #search>
        <SearchField
          :id="`${id}-search`"
          :label="lt('datatables.search')"
          :model-value="listing.search.value"
          @search="listing.search.value = $event"
        />
      </template>
      <template #actions><slot name="actions" /></template>
    </ListToolbar>
    <p v-if="!rows.length" class="text-sm text-muted" data-acme-no-certificates>
      {{ lt('acme.no_certificates') }}
    </p>
    <p v-else-if="!listing.rows.value.length" class="text-sm text-muted">
      {{ lt('datatables.zeroRecords') }}
    </p>
    <div v-else-if="wide" class="table-frame">
      <table class="data-table w-full text-start">
        <caption class="sr-only">
          {{
            lt('acme.certificates')
          }}
        </caption>
        <thead>
          <tr>
            <DataTableHeader v-for="column in columns" :key="column.id" :column="column.id" />
            <th scope="col">
              <span class="sr-only">{{ t('lists.details') }}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <template v-for="row in listing.rows.value" :key="row.name">
            <tr :data-certificate="row.name">
              <th
                v-show="listing.table.visible('certificate')"
                scope="row"
                class="min-w-48 text-start font-medium break-words"
              >
                {{ row.name }}
              </th>
              <td v-show="listing.table.visible('names')">{{ fmt.number(row.count) }}</td>
              <td v-show="listing.table.visible('type')">{{ keyTypes(row) }}</td>
              <td v-show="listing.table.visible('expires')">
                <template v-if="expiry(row)">
                  <span :class="['font-medium', expiry(row)!.tone]">{{ expiry(row)!.text }}</span>
                  <span class="block text-xs text-muted">{{ expiry(row)!.times }}</span>
                </template>
                <template v-else>-</template>
              </td>
              <td v-show="listing.table.visible('issuer')">
                {{ row.issuer }}
                <span
                  v-if="row.otherAuthority"
                  class="block text-xs text-amber-900 dark:text-amber-200"
                  >{{ lt('acme.other_ca') }}</span
                >
              </td>
              <td>
                <RowControls
                  :expanded="expanded.includes(row.name)"
                  :controls="`${id}-names-${row.name}`"
                  :label="t('lists.detailsOf', { name: row.name })"
                  @toggle="toggle(row.name)"
                />
              </td>
            </tr>
            <tr v-if="expanded.includes(row.name)" :id="`${id}-names-${row.name}`">
              <td :colspan="listing.table.visibleCount.value + 1">
                <p class="text-xs font-medium text-muted">{{ lt('acme.col_names') }}</p>
                <ul class="mt-1 columns-1 gap-x-6 text-sm sm:columns-2 lg:columns-3">
                  <li v-for="domain in row.domains" :key="domain" class="wrap-anywhere">
                    {{ domain }}
                  </li>
                </ul>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
    <ul v-else class="flex flex-col gap-3" :aria-label="lt('acme.certificates')">
      <DataCard
        v-for="row in listing.rows.value"
        :key="row.name"
        :title="row.name"
        :data-certificate="row.name"
      >
        <DataCardFields>
          <div>
            <dt>{{ lt('acme.col_names') }}</dt>
            <dd>{{ fmt.number(row.count) }}</dd>
          </div>
          <div>
            <dt>{{ lt('acme.col_type') }}</dt>
            <dd>{{ keyTypes(row) || '-' }}</dd>
          </div>
          <div data-wide>
            <dt>{{ lt('acme.col_expires') }}</dt>
            <dd>
              <template v-if="expiry(row)">
                <span :class="['font-medium', expiry(row)!.tone]">{{ expiry(row)!.text }}</span>
                <span class="block text-xs text-muted">{{ expiry(row)!.times }}</span>
              </template>
              <template v-else>-</template>
            </dd>
          </div>
          <div data-wide>
            <dt>{{ lt('acme.col_issuer') }}</dt>
            <dd>
              {{ row.issuer || '-' }}
              <span
                v-if="row.otherAuthority"
                class="block text-xs text-amber-900 dark:text-amber-200"
                >{{ lt('acme.other_ca') }}</span
              >
            </dd>
          </div>
        </DataCardFields>
        <template #details>
          <ul class="flex flex-col gap-1 text-sm">
            <li v-for="domain in row.domains" :key="domain" class="wrap-anywhere">{{ domain }}</li>
          </ul>
        </template>
      </DataCard>
    </ul>
  </div>
</template>
