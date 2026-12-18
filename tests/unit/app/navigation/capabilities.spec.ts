// UI 015: "Services" is in the navigation only where the installation has service settings
// (mailcow 2026-12). The sidebar learns it from the settings capabilities, which only administrators
// may read: no other role causes the request.
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

import type { Identity } from '@/api'
import NavigationList from '@/app/shell/NavigationList.vue'

import { mockState, useScenario } from '../../../mocks/node'
import { mountWithApp } from '../../support/mount'
import { createTestRouter } from '../../support/router'

function identity(role: 'admin' | 'domainAdmin'): Identity {
  return {
    username: role === 'admin' ? 'admin' : 'reseller',
    role,
    authentication: { method: 'password' },
    scope:
      role === 'admin' ? { type: 'allDomains' } : { type: 'domains', domains: ['example.org'] },
    permissions: {} as Identity['permissions'],
    pendingActions: [],
  }
}

const requests = () =>
  mockState().requests.filter((request) => request.operationId === 'getSettingsCapabilities')

async function mountShell(scenario: string, role: 'admin' | 'domainAdmin' = 'admin') {
  useScenario(scenario)
  const router = createTestRouter()
  await router.push('/system/services/acme')
  await router.isReady()
  const list = mountWithApp(NavigationList, {
    props: { identity: identity(role) },
    global: { plugins: [router] },
  })
  await flushPromises()
  return list
}

describe('Services in the navigation', () => {
  it('is offered to administrators on mailcow 2026-12, with ACME as its page', async () => {
    const list = await mountShell('service-settings-acme')
    await vi.waitFor(() => expect(list.find('[data-nav-item="services"]').exists()).toBe(true))
    const link = list.get('[data-nav-item="services"]')
    expect(link.text()).toBe('Services')
    expect(link.attributes('href')).toBe('/ng/system/services/acme')
    expect(link.attributes('aria-current')).toBe('page')
    const group = list.get('[data-nav-group="configuration"]')
    expect(group.findAll('a').map((item) => item.attributes('data-nav-item'))).toEqual([
      'access',
      'options',
      'services',
      'systemRouting',
      'systemMails',
      'globalFilterMaps',
    ])
    expect(requests()).toHaveLength(1)
  })

  it('is absent on mailcow 2026-11', async () => {
    const list = await mountShell('service-settings-2026-11')
    await vi.waitFor(() => expect(requests()).toHaveLength(1))
    await flushPromises()
    expect(list.find('[data-nav-item="services"]').exists()).toBe(false)
    expect(list.text()).not.toContain('Services')
  })

  it('is neither offered to nor asked for by a domain administrator', async () => {
    const list = await mountShell('settings-domain-admin', 'domainAdmin')
    expect(list.find('[data-nav-item="services"]').exists()).toBe(false)
    expect(requests()).toHaveLength(0)
  })
})
