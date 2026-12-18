// UI 015: "Services" is in the navigation only where the installation has service settings
// (mailcow 2026-12). The sidebar learns it from the identity, as it does for the features of
// mailcow 2026-11, and asks the API nothing: on a phone the navigation is created when it is
// opened, and a request made then would act on an ended session before the navigation is used.
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import type { Identity } from '@/api'
import NavigationList from '@/app/shell/NavigationList.vue'

import { mockState, useScenario } from '../../../mocks/node'
import { mountWithApp } from '../../support/mount'
import { createTestRouter } from '../../support/router'

function identity(role: 'admin' | 'domainAdmin', serviceSettings?: boolean): Identity {
  return {
    username: role === 'admin' ? 'admin' : 'reseller',
    role,
    authentication: { method: 'password' },
    scope:
      role === 'admin' ? { type: 'allDomains' } : { type: 'domains', domains: ['example.org'] },
    permissions: {} as Identity['permissions'],
    pendingActions: [],
    ...(serviceSettings === undefined ? {} : { features: { serviceSettings } }),
  }
}

async function mountShell(who: Identity) {
  useScenario('service-settings-acme')
  const router = createTestRouter()
  await router.push('/system/services/acme')
  await router.isReady()
  const list = mountWithApp(NavigationList, {
    props: { identity: who },
    global: { plugins: [router] },
  })
  await flushPromises()
  return list
}

describe('Services in the navigation', () => {
  it('is offered to administrators on mailcow 2026-12, with ACME as its page', async () => {
    const list = await mountShell(identity('admin', true))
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
  })

  it.each([
    ['mailcow 2026-11', identity('admin', false)],
    ['an identity that does not say', identity('admin')],
    ['a domain administrator', identity('domainAdmin', true)],
  ])('is absent for %s', async (_case, who) => {
    const list = await mountShell(who)
    expect(list.find('[data-nav-item="services"]').exists()).toBe(false)
    expect(list.text()).not.toContain('Services')
  })

  it('never makes the navigation ask the API', async () => {
    for (const who of [identity('admin', true), identity('admin', false), identity('admin')]) {
      await mountShell(who)
    }
    expect(mockState().requests).toHaveLength(0)
  })
})
