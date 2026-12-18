// The columns of the diagnostics checks, with the classic interface's four headers, and what the
// search looks at in each: the record name, its type, the expected value and the state's text.
import type { DnsCheck } from '@/api'
import { lt, text } from '@/i18n'
import type { LocalDataColumn } from '@/shared/composables/useLocalDataList'

import { stateLabelKey } from './states'

export const dnsCheckColumns = (): LocalDataColumn<DnsCheck>[] => [
  { id: 'name', label: lt('diagnostics.dns_records_name'), value: (item) => item.recordName },
  { id: 'type', label: lt('diagnostics.dns_records_type'), value: (item) => item.recordType },
  { id: 'data', label: lt('diagnostics.dns_records_data'), value: (item) => item.expected },
  {
    id: 'status',
    label: lt('diagnostics.dns_records_status'),
    value: (item) => text(stateLabelKey(item.state)),
  },
]
