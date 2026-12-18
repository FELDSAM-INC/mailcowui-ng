// Diagnostics checks as a table (T057, FR-068; feature 015): the classic interface's four column
// headers, a row per check in the API's order with the purpose and record name, the expected value
// or guidance, and the state of mailcow 2026-12 with what the record has in DNS.
import { describe, expect, it } from 'vitest'

import DnsCheckTable from '@/features/dns/components/DnsCheckTable.vue'
import CopyButton from '@/shared/components/CopyButton.vue'

import { mountWithApp } from '../../support/mount'
import {
  check,
  checkOfStatus,
  standbyCheck,
  TLSA_STALE_RECORD,
  tlsaCheck,
} from './diagnostics-fixtures'

describe('DnsCheckTable', () => {
  it('has the classic headers and one row per check in order', () => {
    const checks = [
      check(),
      check({ id: 'autoconfig', recordName: 'autoconfig.example.org', recordType: 'CNAME' }),
      checkOfStatus('lookupFailed'),
    ]
    const wrapper = mountWithApp(DnsCheckTable, {
      props: { checks, caption: 'Mail delivery' },
    })
    expect(wrapper.findAll('thead th').map((th) => th.text())).toEqual([
      'Name',
      'Type',
      'Correct Data',
      'Current State',
    ])
    expect(wrapper.findAll('thead th').every((th) => th.attributes('scope') === 'col')).toBe(true)
    expect(wrapper.get('caption').text()).toBe('Mail delivery')
    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(3)
    expect(rows.map((row) => row.attributes('data-state'))).toEqual(['ok', 'ok', 'notVerified'])
    expect(rows[0]!.get('th').text()).toContain('Mail exchanger')
    expect(rows[0]!.get('[data-check-state]').text()).toBe('OK')
    expect(rows[0]!.find('[data-check-found]').exists()).toBe(false)
    expect(rows[1]!.get('th').text()).toContain('Autoconfig')
    expect(rows[2]!.get('[data-check-state]').text()).toBe('Not verified')
    expect(rows[2]!.text()).toContain('The lookup timed out after 5 seconds.')
    expect(wrapper.findAllComponents(CopyButton).length).toBe(6)
  })

  it('shows the TLSA records with their tags, explanations and the DANE note', () => {
    const wrapper = mountWithApp(DnsCheckTable, {
      props: {
        checks: [
          tlsaCheck({
            status: 'missing',
            found: [TLSA_STALE_RECORD],
            tlsa: { role: 'active', keyType: 'ecdsa', daneFails: true },
          }),
          standbyCheck(),
        ],
        caption: 'Server',
      },
    })
    const [active, standby] = wrapper.findAll('tbody tr')
    expect(active!.get('th [data-check-tlsa]').text()).toBe('Active (ECDSA)')
    expect(active!.get('[data-column="data"] [data-tlsa-info]').text()).toContain(
      'The server presents this key now.',
    )
    const state = active!.get('[data-column="status"]')
    expect(state.get('[data-check-state]').text()).toBe('Missing')
    expect(state.get('[data-dane-fails]').text()).toBe(
      'DANE fails, senders with DANE do not deliver.',
    )
    expect(state.get('[data-check-found]').text()).toBe(`In DNS: ${TLSA_STALE_RECORD}`)
    expect(standby!.get('th [data-check-tlsa]').text()).toBe('For switching (RSA)')
    expect(standby!.get('[data-check-state]').text()).toBe('Optional')
    expect(standby!.find('[data-check-found]').exists()).toBe(false)
    expect(standby!.get('[data-tlsa-info]').text()).toContain('For switching the key type.')
  })
})
