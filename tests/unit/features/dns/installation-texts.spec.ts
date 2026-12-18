// The DNS check on a mailcow 2026-11 installation (feature 015): its language files have none of
// the keys 2026-12 added and still have `diagnostics.optional`. The page then takes the new texts
// from the bundled snapshot and the optional state from the installation's own old text.
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import DiagnosticsSummary from '@/features/dns/components/DiagnosticsSummary.vue'
import DnsCheckCard from '@/features/dns/components/DnsCheckCard.vue'
import { loadLegacy, lt, resetLegacy } from '@/i18n/legacy'

import { server } from '../../../mocks/node'
import { mountWithApp } from '../../support/mount'
import { checkOfStatus, diagnosticsResult, standbyCheck } from './diagnostics-fixtures'

describe('the DNS check with the language files of mailcow 2026-11', () => {
  // After the setup's own load of the mock's files, which are those of 2026-12.
  beforeEach(async () => {
    resetLegacy()
    server.use(
      http.get('*/lang/lang.en-gb.json', () =>
        HttpResponse.json({
          admin: { copy_to_clipboard: 'Text copied to clipboard!' },
          datatables: { search: 'Search:' },
          diagnostics: {
            cname_from_a: 'Value derived from A/AAAA record.',
            dns_records_name: 'Name',
            dns_records_type: 'Type',
            dns_records_data: 'Correct Data',
            dns_records_status: 'Current State',
            optional: 'This record is optional.',
          },
        }),
      ),
    )
    await loadLegacy('en-gb')
    // The first key that the files lack brings in the snapshot.
    lt('diagnostics.state_ok')
    await vi.waitFor(() => expect(lt('diagnostics.state_ok')).toBe('OK'))
  })

  afterEach(() => {
    resetLegacy()
  })

  it('names the states: three from the snapshot, Optional with the installation text', () => {
    const state = (status: Parameters<typeof checkOfStatus>[0], optional = false) =>
      mountWithApp(DnsCheckCard, { props: { check: checkOfStatus(status, optional) } })
        .get('[data-check-state]')
        .text()
    expect(state('match')).toBe('OK')
    expect(state('missing')).toBe('Missing')
    expect(state('mismatch')).toBe('Different')
    expect(state('missing', true)).toBe('This record is optional.')
    expect(state('lookupFailed')).toBe('Not verified')
  })

  it('counts the states with the same texts', () => {
    const { stateSummary } = diagnosticsResult([
      checkOfStatus('match'),
      checkOfStatus('missing', true),
    ])
    const wrapper = mountWithApp(DiagnosticsSummary, {
      props: { summary: stateSummary, onlyAttention: false },
    })
    expect(wrapper.findAll('[data-summary-state]').map((item) => item.text())).toEqual([
      'OK: 1',
      'This record is optional.: 1',
    ])
  })

  it('shows the TLSA texts and the "In DNS" label of 2026-12 from the snapshot', () => {
    const standby = mountWithApp(DnsCheckCard, { props: { check: standbyCheck() } })
    expect(standby.get('[data-check-tlsa]').text()).toBe('For switching (RSA)')
    expect(standby.get('[data-tlsa-info]').text()).toContain('For switching the key type.')
    const different = mountWithApp(DnsCheckCard, { props: { check: checkOfStatus('mismatch') } })
    expect(different.get('[data-check-found]').text()).toBe('In DNS: other.example.net')
  })
})
