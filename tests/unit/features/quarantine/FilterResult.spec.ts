// The filter's result of an item (UI 006 FR-019, FR-022): the score and the action are shown at
// once, and the symbols that add up to the score wait behind "Score details", closed until the
// reader opens it.
import { flushPromises } from '@vue/test-utils'
import { beforeAll, describe, expect, it } from 'vitest'

import type { QuarantineItemDetails } from '@/api'
import FilterResult from '@/features/quarantine/components/item/FilterResult.vue'
import { loadFeatureMessages } from '@/i18n'

import { mountWithApp } from '../../support/mount'

type Result = Pick<QuarantineItemDetails, 'score' | 'action' | 'filterAction' | 'symbols'>

const result = (symbols: Result['symbols']): Result => ({
  score: 15.2,
  action: 'rejected',
  filterAction: 'reject',
  symbols,
})
const symbols: Result['symbols'] = [
  { name: 'ZERO', score: 0, options: [] },
  { name: 'NEGATIVE', score: -1.2, options: [] },
  { name: 'POSITIVE', score: 5.1, options: ['first option'] },
]

beforeAll(() => loadFeatureMessages('quarantine'))

describe('FilterResult', () => {
  it('shows the score and the action, and keeps the symbols closed until asked', async () => {
    const wrapper = mountWithApp(FilterResult, {
      props: { item: result(symbols) },
      attachTo: document.body,
    })
    expect(wrapper.get('[data-score]').text()).toBe('15.2')
    expect(wrapper.get('[data-action="rejected"]').text()).toBe('Rejected')
    const toggle = wrapper.get('[data-symbol-details] button')
    expect(toggle.text()).toBe('Score details')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(wrapper.findAll('[data-symbol]')).toHaveLength(0)
    expect(wrapper.text()).not.toContain('POSITIVE')

    await toggle.trigger('click')
    await flushPromises()
    expect(toggle.attributes('aria-expanded')).toBe('true')
    expect(
      wrapper.findAll('[data-symbol] [data-slot="badge"]').map((badge) => badge.text()),
    ).toEqual(['POSITIVE (+5.1)', 'NEGATIVE (-1.2)', 'ZERO (0)'])
    expect(wrapper.get('[data-symbol-options]').text()).toBe('first option')

    await toggle.trigger('click')
    await flushPromises()
    expect(toggle.attributes('aria-expanded')).toBe('false')
    wrapper.unmount()
  })

  it('offers no details when the filter stored no symbols', () => {
    const wrapper = mountWithApp(FilterResult, { props: { item: result([]) } })
    expect(wrapper.get('[data-score]').text()).toBe('15.2')
    expect(wrapper.find('[data-symbol-details]').exists()).toBe(false)
    expect(wrapper.find('button').exists()).toBe(false)
    wrapper.unmount()
  })
})
