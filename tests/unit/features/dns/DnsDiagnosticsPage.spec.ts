// The DNS diagnostics page (T061, FR-057 to FR-069; feature 015) against the mock: the classic
// heading and notice, the checks in the groups and with the states of mailcow 2026-12, the count
// summary, the TLSA records, the attention filter, a held result reused without a new run, "Run
// again", the changed notice, the rate limit, and the not-found page.
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { defineComponent, h } from 'vue'

import { queryKeys } from '@/api'
import DnsDiagnosticsPage from '@/features/dns/pages/DnsDiagnosticsPage.vue'
import SearchField from '@/shared/components/SearchField.vue'

import { mockState, useScenario } from '../../../mocks/node'
import { mountWithApp, testPlugins } from '../../support/mount'

const Stub = defineComponent({ render: () => null })

async function open(path = '/dns/diagnostics/example.org') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/dns/diagnostics/:diagnosticsName', component: DnsDiagnosticsPage },
      { path: '/dns/dkim-keys', name: 'dkim-keys', component: Stub },
    ],
  })
  await router.push(path)
  const Host = defineComponent({ render: () => h(RouterView) })
  const wrapper = mountWithApp(Host, { global: { plugins: [router] }, attachTo: document.body })
  return { wrapper, router }
}

const runs = () =>
  mockState().requests.filter((request) => request.operationId === 'runDnsDiagnostics').length

describe('DnsDiagnosticsPage', () => {
  it('runs on opening and shows the classic heading, the groups of 2026-12 and the zone file', async () => {
    useScenario('dns-diagnostics-all-statuses')
    const { wrapper } = await open()
    await vi.waitFor(() => expect(wrapper.find('[data-diagnostics-summary]').exists()).toBe(true))
    expect(wrapper.get('h1').text()).toBe('DNS Records')
    expect(wrapper.text()).toContain('DNS changes can take up to 24 hours to show here.')
    const headings = wrapper.findAll('h2').map((heading) => heading.text())
    expect(headings).toEqual(['Summary', 'Server', 'Mail delivery', 'Client setup', 'Zone file'])
    const groups = wrapper.findAll('[data-check-group]')
    expect(groups.map((group) => group.attributes('data-check-group'))).toEqual([
      'server',
      'mailDelivery',
      'clientSetup',
    ])
    const ids = (group: number) =>
      groups[group]!.findAll('[data-check]').map((item) => item.attributes('data-check-id'))
    expect(ids(0)).toEqual(['a', 'ptr:ipv4', 'aaaa', 'ptr:ipv6', 'tlsa:25'])
    expect(ids(1)).toEqual([
      'mx',
      'mta-sts',
      'mta-sts-record',
      'tls-rpt',
      'spf',
      'dmarc',
      'dkim:dkim',
    ])
    expect(ids(2)).toEqual([
      'autodiscover',
      'srv:autodiscover',
      'autoconfig',
      'srv:imaps',
      'srv:submission',
    ])
    expect(
      wrapper
        .findAll('[data-summary-state]')
        .map((item) => item.text())
        .join(', '),
    ).toBe('OK: 10, Missing: 1, Different: 3, Optional: 1, Not verified: 2')
    expect(wrapper.get('[data-diagnostics-summary] [data-server-facts]').text()).toContain(
      'mail.example.org',
    )
    expect(wrapper.get('[data-diagnostics-partial]').text()).toContain(
      'Some records could not be checked',
    )
    expect(wrapper.get('[data-check-id="srv:imaps"] [data-check-state]').text()).toBe(
      'Not verified',
    )
    expect(wrapper.get('[data-check-id="dmarc"] [data-check-state]').text()).toBe('Optional')
    expect(wrapper.get('[data-zone-download]').text()).toBe('Download zone file')
    expect(runs()).toBe(1)
    wrapper.unmount()
  })

  it('shows the active TLSA record, the record for switching and the DANE note', async () => {
    useScenario('dns-diagnostics-tlsa')
    const { wrapper } = await open()
    await vi.waitFor(() => expect(wrapper.find('[data-diagnostics-summary]').exists()).toBe(true))
    const active = wrapper.get('[data-check-id="tlsa:25"]')
    expect(active.get('[data-check-tlsa]').text()).toBe('Active (ECDSA)')
    expect(active.get('[data-check-state]').text()).toBe('Missing')
    expect(active.get('[data-dane-fails]').text()).toBe(
      'DANE fails, senders with DANE do not deliver.',
    )
    expect(active.findAll('[data-check-found] li')).toHaveLength(2)
    const standby = wrapper.get('[data-check-id="tlsa-standby:25-rsa"]')
    expect(standby.get('[data-check-tlsa]').text()).toBe('For switching (RSA)')
    expect(standby.get('[data-check-state]').text()).toBe('OK')
    expect(standby.find('[data-check-found]').exists()).toBe(false)
    expect(wrapper.get('[data-summary-state="missing"]').text()).toBe('Missing: 1')
    wrapper.unmount()
  })

  it('keeps only the checks that need a look with the filter', async () => {
    useScenario('dns-diagnostics-all-statuses')
    const { wrapper } = await open()
    await vi.waitFor(() => expect(wrapper.find('[data-diagnostics-summary]').exists()).toBe(true))
    const before = wrapper.findAll('[data-check]').length
    await wrapper.get('[data-diagnostics-summary] input[type="checkbox"]').setValue(true)
    const after = wrapper.findAll('[data-check]')
    expect(after.length).toBeLessThan(before)
    expect(after.map((item) => item.attributes('data-check-id'))).toEqual([
      'tlsa:25',
      'spf',
      'dkim:dkim',
      'srv:autodiscover',
      'autoconfig',
      'srv:imaps',
    ])
    // A group without a check left is not shown; the summary keeps counting every check.
    expect(wrapper.get('[data-summary-state="ok"]').text()).toBe('OK: 10')
    wrapper.unmount()
  })

  it('searches the checks of every group at once and says when none matches', async () => {
    useScenario('dns-diagnostics-all-statuses')
    const { wrapper } = await open()
    await vi.waitFor(() => expect(wrapper.find('[data-diagnostics-summary]').exists()).toBe(true))
    expect(wrapper.findAll('input[type="search"]')).toHaveLength(1)
    const search = wrapper.getComponent(SearchField)
    search.vm.$emit('search', 'autoconfig')
    await flushPromises()
    expect(wrapper.findAll('[data-check]').map((item) => item.attributes('data-check-id'))).toEqual(
      ['autoconfig'],
    )
    expect(wrapper.findAll('[data-check-group]')).toHaveLength(1)
    search.vm.$emit('search', 'no such record')
    await flushPromises()
    expect(wrapper.findAll('[data-check]')).toHaveLength(0)
    expect(wrapper.get('[data-checks-none]').text()).toBe('No matching records found')
    wrapper.unmount()
  })

  it('reuses a held result, runs again on request and says when a key changed afterwards', async () => {
    useScenario('dns-admin')
    const first = await open()
    await vi.waitFor(() =>
      expect(first.wrapper.find('[data-diagnostics-summary]').exists()).toBe(true),
    )
    first.wrapper.unmount()
    const { wrapper } = await open()
    await flushPromises()
    expect(runs()).toBe(1)
    testPlugins().queryClient.setQueryData(queryKeys.dnsDiagnostics.changed('example.org'), {
      changedAt: Date.now() + 1000,
    })
    await flushPromises()
    expect(wrapper.get('[data-diagnostics-changed]').text()).toContain('changed after this check')
    await wrapper.get('[data-run-again]').trigger('click')
    await vi.waitFor(() => expect(runs()).toBe(2))
    wrapper.unmount()
  })

  it('shows the runs left and blocks a run when none is left', async () => {
    useScenario('dns-diagnostics-rate-limited')
    const { wrapper } = await open()
    await vi.waitFor(() => expect(wrapper.find('[data-run-remaining]').exists()).toBe(true))
    expect(wrapper.get('[data-run-remaining]').text()).toContain('2')
    mockState().dns.rateLimit.remaining = 0
    await wrapper.get('[data-run-again]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('[data-run-blocked]').exists()).toBe(true))
    expect(wrapper.get('[data-run-again]').attributes('aria-disabled')).toBe('true')
    expect(wrapper.find('[data-diagnostics-summary]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('shows the not-found page for a name outside the scope', async () => {
    useScenario('dns-domain-admin')
    const { wrapper } = await open('/dns/diagnostics/shop.example')
    await vi.waitFor(() => expect(wrapper.text()).toContain('Page not found'))
    wrapper.unmount()
  })

  it('leaves out the server-wide records for a domain administrator', async () => {
    useScenario('dns-domain-admin')
    const { wrapper } = await open()
    await vi.waitFor(() => expect(wrapper.find('[data-diagnostics-summary]').exists()).toBe(true))
    expect(wrapper.findAll('h2').map((heading) => heading.text())).toEqual([
      'Summary',
      'Mail delivery',
      'Client setup',
      'Zone file',
    ])
    expect(wrapper.find('[data-check-id="tlsa:25"]').exists()).toBe(false)
    expect(wrapper.get('[data-result-notes]').text()).toContain('administrators only')
    wrapper.unmount()
  })
})
