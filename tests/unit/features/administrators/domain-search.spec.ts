// The domain list of the domain administrator form can be searched, as the classic dialog's can
// since mailcow 2026-12 (`data-live-search` on the domain select of `templates/modals/admin.twig`,
// titled `admin.search_domain_da`). The form uses the app's shared domain picker, which the API
// searches: this pins that, with the classic "Search domains" text, in the new and in the edit
// form, on wide screens (the combobox) and on phones (the staged dialog).
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { formFromAccount } from '@/features/administrators/account-form'
import AccountFields from '@/features/administrators/components/AccountFields.vue'
import { loadLegacy } from '@/i18n/legacy'

import { mockState, useScenario } from '../../../mocks/node'
import { installMatchMedia } from '../../support/media'
import { mountWithApp } from '../../support/mount'

beforeAll(() => loadLegacy('en-gb'))
afterEach(() => vi.unstubAllGlobals())

function mountForm(mode: 'create' | 'edit', wide: boolean) {
  // 3,000 domains: more than any list could show at once.
  useScenario('domain-admins-many')
  installMatchMedia({ '(min-width: 768px)': wide })
  return mountWithApp(AccountFields, {
    attachTo: document.body,
    props: { modelValue: formFromAccount(), role: 'domainAdmin', mode, idPrefix: 'test' },
  })
}

/** The searches the API was asked for. */
const searches = () =>
  mockState()
    .requests.filter((request) => request.operationId === 'listDomains')
    .map((request) => new URL(request.path, 'http://localhost').searchParams.get('q'))

describe('the domain list of the domain administrator form', () => {
  it.each(['create', 'edit'] as const)(
    'is searched as one types on a wide screen (%s form)',
    async (mode) => {
      const wrapper = mountForm(mode, true)
      const field = wrapper.get('input[role="combobox"]')
      expect(field.attributes('placeholder')).toBe('Search domains')
      await field.trigger('focus')
      await vi.waitFor(() => expect(wrapper.findAll('[role="option"]')).toHaveLength(25))
      await field.setValue('domain-2999')
      await vi.waitFor(() => expect(searches()).toContain('domain-2999'), { timeout: 3000 })
      await vi.waitFor(() =>
        expect(wrapper.findAll('[role="option"]').map((option) => option.text())).toEqual([
          'domain-2999.example',
        ]),
      )
      wrapper.unmount()
    },
  )

  it('is searched in the dialog that holds the list on a phone', async () => {
    const wrapper = mountForm('create', false)
    await wrapper.get('[data-picker-open]').trigger('click')
    const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')
    await vi.waitFor(() =>
      expect(dialog()?.querySelectorAll('input[type="checkbox"]')).toHaveLength(25),
    )
    const search = dialog()!.querySelector<HTMLInputElement>('[data-picker-search]')!
    expect(search.placeholder).toBe('Search domains')
    search.value = 'domain-2999'
    search.dispatchEvent(new Event('input', { bubbles: true }))
    await vi.waitFor(() => expect(searches()).toContain('domain-2999'), { timeout: 3000 })
    await vi.waitFor(() =>
      expect(
        [...dialog()!.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].map(
          (item) => item.value,
        ),
      ).toEqual(['domain-2999.example']),
    )
    wrapper.unmount()
  })
})
