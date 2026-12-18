// The diagnostics summary (T057, FR-062, SC-008; feature 015): the number of checks per state as
// the classic page counts them since 2026-12, the attention filter and "all required records are
// correct" with the number not verified.
import { describe, expect, it } from 'vitest'

import DiagnosticsSummary from '@/features/dns/components/DiagnosticsSummary.vue'

import { mountWithApp } from '../../support/mount'
import { checkOfStatus, diagnosticsResult } from './diagnostics-fixtures'

const summaryOf = (...checks: Parameters<typeof diagnosticsResult>[0]) =>
  diagnosticsResult(checks).stateSummary

describe('DiagnosticsSummary', () => {
  it('counts the checks per state, without the states that have none, and toggles the filter', async () => {
    const wrapper = mountWithApp(DiagnosticsSummary, {
      props: {
        summary: summaryOf(
          checkOfStatus('match'),
          checkOfStatus('match'),
          checkOfStatus('mismatch'),
          checkOfStatus('missing', true),
          checkOfStatus('lookupFailed'),
        ),
        onlyAttention: false,
      },
    })
    const counts = wrapper.findAll('[data-summary-state]')
    expect(counts.map((item) => [item.attributes('data-summary-state'), item.text()])).toEqual([
      ['ok', 'OK: 2'],
      ['different', 'Different: 1'],
      ['optional', 'Optional: 1'],
      ['notVerified', 'Not verified: 1'],
    ])
    expect(counts.every((item) => item.find('svg[aria-hidden="true"]').exists())).toBe(true)
    expect(wrapper.text()).not.toContain('Missing')
    expect(wrapper.text()).not.toContain('All required records')
    await wrapper.get('input[type="checkbox"]').setValue(true)
    expect(wrapper.emitted('update:onlyAttention')?.[0]).toEqual([true])
  })

  it('says that all required records are correct, with the number not verified', () => {
    const fine = mountWithApp(DiagnosticsSummary, {
      props: {
        summary: summaryOf(checkOfStatus('match'), checkOfStatus('missing', true)),
        onlyAttention: false,
      },
    })
    expect(fine.get('[data-required-correct]').text()).toBe('All required records are correct.')
    const partly = mountWithApp(DiagnosticsSummary, {
      props: {
        summary: summaryOf(checkOfStatus('match'), checkOfStatus('expectedUnknown')),
        onlyAttention: false,
      },
    })
    expect(partly.text()).toContain('could be checked are correct; 1 not verified')
    const missing = mountWithApp(DiagnosticsSummary, {
      props: { summary: summaryOf(checkOfStatus('missing')), onlyAttention: false },
    })
    expect(missing.find('[data-required-correct]').exists()).toBe(false)
    expect(missing.get('[data-summary-state="missing"]').text()).toBe('Missing: 1')
  })

  it('holds the facts of the run that the page gives it', () => {
    const wrapper = mountWithApp(DiagnosticsSummary, {
      props: { summary: summaryOf(checkOfStatus('match')), onlyAttention: false },
      slots: { default: '<p data-facts>mail.example.org</p>' },
    })
    expect(wrapper.get('[data-diagnostics-summary] [data-facts]').text()).toBe('mail.example.org')
  })
})
