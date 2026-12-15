// The confirmation page of a quarantine notification link (legacy `qhandler.twig`): opening it only
// previews, the visitor's "Confirm" alone releases or deletes, and every refusal keeps the secret
// out of sight.
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { defineComponent } from 'vue'

import { loadFeatureMessages } from '@/i18n'
import { captureQuarantineLink, takeQuarantineLink } from '@/shared/platform/quarantine-link'
import QuarantineNotificationLinkPage from '@/features/quarantine/pages/QuarantineNotificationLinkPage.vue'

import { quarantineLinkToken } from '../../../mocks/factories/quarantine-item'
import { mockState, useScenario } from '../../../mocks/node'
import type { ScenarioOverrides } from '../../../mocks/scenarios/state'
import { mountWithApp } from '../../support/mount'

const mounted: { unmount(): void }[] = []
afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount())
  takeQuarantineLink()
})
const Stub = defineComponent({ render: () => null })

async function settle() {
  for (let i = 0; i < 8; i++) await flushPromises()
}

const requests = (operationId: string) =>
  mockState().requests.filter((request) => request.operationId === operationId)
const previews = () => requests('previewQuarantineLink')
const confirmations = () => requests('confirmQuarantineLink')
const item = (id: number) => mockState().quarantine.items.find((entry) => entry.id === id)
const tokenOf = (id: number) => quarantineLinkToken(item(id)!)

interface OpenOptions {
  /** null opens the page without a link, as a reload does. */
  action?: 'release' | 'delete' | null
  /** The item whose link is opened. */
  id?: number
  /** A secret other than the item's. */
  token?: string
  overrides?: ScenarioOverrides
}

/** Opens the page as the app does: the link is captured from the address, then the page mounts. */
async function open({ action = 'release', id = 4, token, overrides }: OpenOptions = {}) {
  const state = useScenario('quarantine-notification-link', overrides)
  const secret = token ?? tokenOf(id)
  if (action) {
    captureQuarantineLink({
      __MAILCOW_UI_BASE_PATH__: '/ng/',
      location: { pathname: `/qhandler/${action}/${secret}` },
      history: { replaceState: () => undefined },
    })
  }
  await loadFeatureMessages('quarantine')
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/quarantine/notification', component: QuarantineNotificationLinkPage },
      { path: '/sign-in', name: 'sign-in', component: Stub },
    ],
  })
  await router.push('/quarantine/notification')
  const wrapper = mountWithApp(QuarantineNotificationLinkPage, {
    attachTo: document.body,
    global: { plugins: [router] },
  })
  mounted.push(wrapper)
  await settle()
  return { wrapper, state, token: secret }
}

describe('QuarantineNotificationLinkPage', () => {
  it('previews a release link without changing anything', async () => {
    const { wrapper, token } = await open()
    expect(wrapper.get('[data-quarantine-link]').attributes('data-quarantine-link')).toBe('ready')
    expect(wrapper.get('h1').text()).toBe('Release')
    expect(wrapper.get('[data-field="subject"]').text()).toBe('Greylisted')
    expect(wrapper.get('[data-field="from"]').text()).toContain('sender4@spam.example')
    expect(wrapper.get('[data-field="sender"]').text()).toBe('sender4@spam.example')
    // Rendered whitespace collapses, as in the browser.
    expect(wrapper.get('[data-recipient-source="envelope"]').text().replace(/\s+/g, ' ')).toBe(
      'alice@example.org (SMTP)',
    )
    expect(wrapper.get('[data-score]').text()).toBe('4.2')
    // `action: other` shows the filter's stored action.
    expect(wrapper.get('[data-action="other"]').text()).toBe('soft reject')
    // The symbols wait behind "Score details".
    expect(wrapper.findAll('[data-symbol]')).toHaveLength(0)
    await wrapper.get('[data-symbol-details] button').trigger('click')
    await settle()
    expect(wrapper.findAll('[data-symbol]').length).toBeGreaterThan(0)
    expect(wrapper.get('[data-link-hint]').text()).toContain('delivered')
    expect(wrapper.get('[data-link-confirm]').text()).toBe('Confirm')

    expect(previews()).toHaveLength(1)
    expect(previews()[0]!.body).toEqual({ action: 'release', token: '[redacted]' })
    expect(confirmations()).toHaveLength(0)
    expect(item(4)).toBeDefined()
    expect(mockState().auditEvents).toEqual([])
    expect(wrapper.html()).not.toContain(token)
  })

  it('releases only when the visitor confirms, once', async () => {
    const { wrapper } = await open()
    const button = wrapper.get('[data-link-confirm]')
    await button.trigger('click')
    await button.trigger('click')
    await settle()

    expect(confirmations()).toHaveLength(1)
    expect(confirmations()[0]!.body).toEqual({ action: 'release', token: '[redacted]' })
    expect(item(4)).toBeUndefined()
    expect(wrapper.get('[data-link-done]').text()).toBe(
      'Request successfully sent to the system. You can now close the window.',
    )
    expect(wrapper.find('[data-link-confirm]').exists()).toBe(false)
    expect(wrapper.find('[data-field="subject"]').exists()).toBe(false)
    const [record] = mockState().auditEvents
    expect(record).toMatchObject({
      eventType: 'quarantineItemRelease',
      actor: { username: null },
      details: { notificationLink: true, action: 'releaseWithoutLearning' },
    })
  })

  it('deletes only when the visitor confirms', async () => {
    const { wrapper } = await open({ action: 'delete' })
    expect(wrapper.get('h1').text()).toBe('Remove')
    expect(wrapper.get('[data-link-hint]').text()).toBe('The message will be permanently deleted.')
    expect(item(4)).toBeDefined()
    await wrapper.get('[data-link-confirm]').trigger('click')
    await settle()
    expect(confirmations()[0]!.body).toEqual({ action: 'delete', token: '[redacted]' })
    expect(item(4)).toBeUndefined()
    expect(wrapper.find('[data-link-done]').exists()).toBe(true)
    expect(mockState().auditEvents[0]).toMatchObject({
      eventType: 'quarantineItemDeletion',
      details: { notificationLink: true },
    })
  })

  it('says a page opened without a link is unavailable and asks the server nothing', async () => {
    const { wrapper } = await open({ action: null })
    expect(wrapper.get('[data-link-unavailable]').text()).toContain(
      'invalid or no longer available',
    )
    expect(wrapper.get('h1').text()).toBe('Quarantine')
    expect(wrapper.find('[data-link-confirm]').exists()).toBe(false)
    expect(previews()).toHaveLength(0)
    expect(confirmations()).toHaveLength(0)
  })

  it('says an unknown or used link is unavailable', async () => {
    const { wrapper } = await open({ token: '0'.repeat(64) })
    expect(wrapper.find('[data-link-unavailable]').exists()).toBe(true)
    expect(wrapper.find('[data-link-confirm]').exists()).toBe(false)
    expect(previews()).toHaveLength(1)
    expect(confirmations()).toHaveLength(0)
  })

  it('turns unavailable when the link stops working before the confirmation', async () => {
    const { wrapper, state } = await open({ action: 'delete' })
    // The recipient lost the quarantine permission meanwhile.
    state.accounts.find(
      (account) => account.username === 'alice@example.org',
    )!.permissions.quarantine = false
    await wrapper.get('[data-link-confirm]').trigger('click')
    await settle()
    expect(wrapper.find('[data-link-unavailable]').exists()).toBe(true)
    expect(wrapper.find('[data-link-done]').exists()).toBe(false)
    expect(wrapper.find('[data-link-confirm]').exists()).toBe(false)
    expect(item(4)).toBeDefined()
  })

  it('keeps the item and the confirmation when the mail server refuses the release', async () => {
    const { wrapper } = await open({ id: 2 })
    await wrapper.get('[data-link-confirm]').trigger('click')
    await settle()
    expect(wrapper.get('[data-link-refused]').text()).toContain('refused')
    expect(wrapper.find('[data-link-done]').exists()).toBe(false)
    expect(wrapper.find('[data-link-confirm]').exists()).toBe(true)
    expect(item(2)).toBeDefined()
  })

  it('lets the visitor confirm again after another request released the busy item', async () => {
    const { wrapper } = await open({ action: 'delete', id: 1 })
    await wrapper.get('[data-link-confirm]').trigger('click')
    await settle()
    expect(wrapper.get('[data-link-busy]').text()).toContain('Try again')
    expect(item(1)).toBeDefined()
    await wrapper.get('[data-link-confirm]').trigger('click')
    await settle()
    expect(wrapper.find('[data-link-done]').exists()).toBe(true)
    expect(item(1)).toBeUndefined()
  })

  it('keeps the item and the confirmation while the mail server is unavailable', async () => {
    const { wrapper } = await open({ id: 3 })
    await wrapper.get('[data-link-confirm]').trigger('click')
    await settle()
    expect(wrapper.get('[role="alert"]').text()).toContain('temporarily unavailable')
    expect(wrapper.find('[data-link-done]').exists()).toBe(false)
    expect(wrapper.find('[data-link-confirm]').exists()).toBe(true)
    expect(item(3)).toBeDefined()
  })

  it('offers a retry when the preview is throttled, and previews again', async () => {
    const { wrapper } = await open({
      overrides: {
        failures: { previewQuarantineLink: { status: 429, type: 'too-many-requests', times: 1 } },
      },
    })
    expect(wrapper.get('[data-quarantine-link]').attributes('data-quarantine-link')).toBe('failed')
    expect(wrapper.find('[data-link-confirm]').exists()).toBe(false)
    await wrapper.get('[role="alert"] button').trigger('click')
    await settle()
    expect(wrapper.get('[data-quarantine-link]').attributes('data-quarantine-link')).toBe('ready')
    expect(previews()).toHaveLength(2)
    expect(confirmations()).toHaveLength(0)
  })
})
