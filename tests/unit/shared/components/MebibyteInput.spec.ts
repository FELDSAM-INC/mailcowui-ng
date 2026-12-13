// The size field with a unit choice (owner request 2026-12-13): the form's value stays whole MiB
// while the user reads and types MiB or GiB.
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h, ref } from 'vue'

import { i18n } from '@/i18n'
import MebibyteInput from '@/shared/components/MebibyteInput.vue'
import type { SizeUnit } from '@/shared/utils/mebibytes'

import { mountWithApp } from '../../support/mount'

const mounted: { unmount(): void }[] = []
afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount())
  i18n.global.locale.value = 'en-gb'
})

/** The field inside a form that holds the MiB text, as the quota fields use it. */
function mountField(initial: string, attrs: Record<string, unknown> = {}) {
  const value = ref(initial)
  const unit = ref<SizeUnit | null>(null)
  const Host = defineComponent({
    setup: () => () =>
      h(MebibyteInput, {
        id: 'quota',
        modelValue: value.value,
        'onUpdate:modelValue': (next: string) => (value.value = next),
        'onUpdate:unit': (next: SizeUnit) => (unit.value = next),
        ...attrs,
      }),
  })
  const wrapper = mountWithApp(Host)
  mounted.push(wrapper)
  const input = () => wrapper.get<HTMLInputElement>('input#quota')
  const select = () => wrapper.get<HTMLSelectElement>('select#quota-unit')
  return { wrapper, value, unit, input, select }
}

describe('MebibyteInput', () => {
  it('shows a round value of 1 GiB or more in GiB and says what it is in MiB', async () => {
    const f = mountField('10240')
    await flushPromises()
    expect(f.select().element.value).toBe('GiB')
    expect(f.input().element.value).toBe('10')
    expect(f.unit.value).toBe('GiB')
    expect(f.wrapper.get('[data-size-equivalent]').text()).toBe('= 10,240 MiB')
    expect(f.input().attributes('aria-describedby')).toBe('quota-mib')
    expect(f.input().attributes('inputmode')).toBe('decimal')
    expect(f.value.value).toBe('10240')
  })

  it('keeps small values and values that are not round in GiB in MiB', () => {
    for (const mib of ['0', '500', '1100', '5000']) {
      const f = mountField(mib)
      expect(f.select().element.value).toBe('MiB')
      expect(f.input().element.value).toBe(mib)
      expect(f.unit.value).toBe('MiB')
      expect(f.wrapper.find('[data-size-equivalent]').exists()).toBe(false)
      expect(f.input().attributes('inputmode')).toBe('numeric')
    }
  })

  it('turns an entry in GiB into MiB for the form and keeps the text as typed', async () => {
    const f = mountField('1024')
    await f.input().setValue('1.50')
    expect(f.value.value).toBe('1536')
    expect(f.input().element.value).toBe('1.50')
    expect(f.wrapper.get('[data-size-equivalent]').text()).toBe('= 1,536 MiB')
    await f.input().setValue('0')
    expect(f.value.value).toBe('0')
  })

  it('passes an entry that is not a number to the form unchanged', async () => {
    const f = mountField('2048')
    await f.input().setValue('two')
    expect(f.value.value).toBe('two')
    expect(f.input().element.value).toBe('two')
    expect(f.wrapper.find('[data-size-equivalent]').exists()).toBe(false)
    await f.input().setValue('1.')
    expect(f.value.value).toBe('1.')
  })

  it('converts the shown value when the user picks the other unit, without changing it', async () => {
    const f = mountField('1100')
    await f.select().setValue('GiB')
    expect(f.input().element.value).toBe('1.07421875')
    expect(f.value.value).toBe('1100')
    expect(f.unit.value).toBe('GiB')
    await f.select().setValue('MiB')
    expect(f.input().element.value).toBe('1100')
    expect(f.value.value).toBe('1100')
  })

  it('follows values set from outside until the user picks a unit', async () => {
    const f = mountField('500')
    f.value.value = '3072'
    await flushPromises()
    expect(f.select().element.value).toBe('GiB')
    expect(f.input().element.value).toBe('3')
    f.value.value = '700'
    await flushPromises()
    expect(f.select().element.value).toBe('MiB')
    expect(f.input().element.value).toBe('700')

    await f.select().setValue('MiB')
    f.value.value = '10240'
    await flushPromises()
    expect(f.select().element.value).toBe('MiB')
    expect(f.input().element.value).toBe('10240')
  })

  it('types MiB as before in MiB', async () => {
    const f = mountField('500')
    await f.input().setValue('2048')
    expect(f.value.value).toBe('2048')
    // Typing does not switch the unit under the user's hands.
    expect(f.select().element.value).toBe('MiB')
    expect(f.input().element.value).toBe('2048')
    await f.input().setValue('1.5')
    expect(f.value.value).toBe('1.5')
  })

  it('uses the decimal separator of the language', async () => {
    i18n.global.locale.value = 'cs-cz'
    const f = mountField('1536')
    expect(f.input().element.value).toBe('1,5')
    await f.input().setValue('2,25')
    expect(f.value.value).toBe('2304')
    i18n.global.locale.value = 'en-gb'
    await flushPromises()
    expect(f.input().element.value).toBe('2.25')
  })

  it('shows an empty, disabled field while it waits, and keeps the caller described-by ids', () => {
    const f = mountField('3072', {
      blank: true,
      disabled: true,
      placeholder: 'Please select a domain first',
      'aria-describedby': 'quota-description',
      'aria-invalid': 'true',
    })
    expect(f.input().element.value).toBe('')
    expect(f.input().element.disabled).toBe(true)
    expect(f.select().element.disabled).toBe(true)
    expect(f.input().attributes('placeholder')).toBe('Please select a domain first')
    expect(f.input().attributes('aria-describedby')).toBe('quota-description')
    expect(f.input().attributes('aria-invalid')).toBe('true')
    expect(f.wrapper.find('[data-size-equivalent]').exists()).toBe(false)
    expect(f.select().attributes('aria-label')).toBe('Unit')
  })
})
