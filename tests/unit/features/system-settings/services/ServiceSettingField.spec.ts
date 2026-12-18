// UI 015: every setting type gets its control from the description the API returns, without the
// page knowing the setting. Secrets and access data are write-only inputs.
import { beforeEach, describe, expect, it } from 'vitest'
import { defineComponent, h, ref } from 'vue'

import type { ServiceSetting } from '@/api'
import { loadFeatureMessages } from '@/i18n'
import ServiceSettingField from '@/features/system-settings/services/ServiceSettingField.vue'
import { draftOf, type SettingDraft } from '@/features/system-settings/services/settings-model'

import { acmeService, serviceSettings } from '../../../../mocks/factories/service-settings'
import { mountWithApp } from '../../../support/mount'

const NOW = Date.UTC(2026, 11, 18, 12)
const settings = serviceSettings(
  acmeService(NOW, {
    stored: {
      ADDITIONAL_SAN: ['smtp.example.org', 'imap.*'],
      ACME_DNS_PROVIDER: 'dns_cf',
      ACME_ACCOUNT_EMAIL: 'hostmaster@example.org',
    },
    storedSecrets: { ACME_EAB_HMAC_KEY: true },
    storedCredentials: { ACME_DNS_CREDENTIALS: ['CF_Token'] },
    global: { SKIP_IP_CHECK: true },
    pending: ['ACME_ACCOUNT_EMAIL'],
  }),
).settings
const setting = (name: string) => settings.find((item) => item.name === name)!

function mountField(
  item: ServiceSetting,
  props: Record<string, unknown> = {},
  errors: Record<string, string[]> = {},
) {
  const value = ref<SettingDraft>(draftOf(item))
  const wrapper = mountWithApp(
    defineComponent({
      setup: () => () =>
        h(ServiceSettingField, {
          setting: item,
          id: 'field',
          label: `Label of ${item.name}`,
          errorsFor: (path: string) => errors[path] ?? [],
          modelValue: value.value,
          'onUpdate:modelValue': (next: SettingDraft) => (value.value = next),
          ...props,
        }),
    }),
    { attachTo: document.body },
  )
  return { wrapper, value }
}

beforeEach(() => loadFeatureMessages('system-settings'))

describe('a control for each type', () => {
  it('bool: a labelled switch', async () => {
    const { wrapper, value } = mountField(setting('AUTODISCOVER_SAN'))
    const control = wrapper.get('[role="switch"]')
    expect(control.attributes('aria-checked')).toBe('true')
    expect(wrapper.get('label').attributes('for')).toBe(control.attributes('id'))
    await control.trigger('click')
    expect(value.value).toBe(false)
  })

  it('hosts: one line of names', async () => {
    const { wrapper, value } = mountField(setting('ADDITIONAL_SAN'), { placeholder: 'a, b' })
    const input = wrapper.get('input')
    expect(input.element.value).toBe('smtp.example.org, imap.*')
    expect(input.attributes('placeholder')).toBe('a, b')
    await input.setValue('smtp.example.org')
    expect(value.value).toBe('smtp.example.org')
  })

  it.each([
    ['DIRECTORY_URL', 'url'],
    ['ACME_ACCOUNT_EMAIL', 'email'],
    ['ACME_EAB_KID', 'text'],
  ])('%s: a single-line %s input', (name, type) => {
    const { wrapper } = mountField(setting(name))
    expect(wrapper.get('input').attributes('type')).toBe(type)
    expect(wrapper.get('label').text()).toBe(`Label of ${name}`)
  })

  it('pem: a multi-line input', async () => {
    const { wrapper, value } = mountField(setting('ACME_CA_CERT'))
    await wrapper.get('textarea').setValue('-----BEGIN CERTIFICATE-----')
    expect(value.value).toBe('-----BEGIN CERTIFICATE-----')
  })

  it('choice: the listed values in the order given, by their published names', async () => {
    const { wrapper, value } = mountField(setting('ACME_DNS_PROVIDER'))
    const select = wrapper.get('select')
    expect(select.findAll('option').map((option) => option.text())).toEqual([
      'ServerCow.de',
      'acme-dns Server API',
      'Amazon AWS Route53 domain API',
      'CloudFlare',
    ])
    expect(select.element.value).toBe('dns_cf')
    await select.setValue('dns_aws')
    expect(value.value).toBe('dns_aws')
  })

  it('choice: nothing selected shows the text for it, and few values can be radio buttons', async () => {
    const empty = mountField(setting('ACME_KEY_TYPE'), { emptyOption: 'Choose one' })
    expect(empty.wrapper.get('option[disabled]').text()).toBe('Choose one')
    const { wrapper, value } = mountField(setting('ACME_KEY_TYPE'), {
      inline: true,
      optionLabel: (name: string) => name.toUpperCase(),
    })
    expect(wrapper.get('legend').text()).toBe('Label of ACME_KEY_TYPE')
    const radios = wrapper.findAll('[role="radio"]')
    expect(wrapper.findAll('label').map((label) => label.text())).toEqual(['ECDSA', 'RSA'])
    await radios[1]!.trigger('click')
    expect(value.value).toBe('rsa')
  })

  it('secret: an empty password input that says whether a value is set', async () => {
    const { wrapper, value } = mountField(setting('ACME_EAB_HMAC_KEY'))
    const input = wrapper.get('input')
    expect(input.attributes('type')).toBe('password')
    expect(input.attributes('autocomplete')).toBe('new-password')
    expect(input.element.value).toBe('')
    const described = input.attributes('aria-describedby')!.split(' ')
    expect(described.map((id) => document.getElementById(id)?.textContent?.trim())).toContain(
      'set, enter a new value to replace it',
    )
    await input.setValue('typed-secret')
    expect(value.value).toBe('typed-secret')

    const unset = mountField({ ...setting('ACME_EAB_HMAC_KEY'), isSet: false } as ServiceSetting)
    expect(unset.wrapper.text()).toContain('not set')
  })

  it('credentials: one write-only input per field of the selected entry', async () => {
    const { wrapper, value } = mountField(setting('ACME_DNS_CREDENTIALS'), { selection: 'dns_cf' })
    expect(wrapper.get('legend').text()).toBe('Label of ACME_DNS_CREDENTIALS')
    const inputs = wrapper.findAll('input')
    expect(
      inputs.map((input) => [input.attributes('data-credential'), input.attributes('type')]),
    ).toEqual([
      ['CF_Key', 'password'],
      ['CF_Email', 'text'],
      ['CF_Token', 'password'],
      ['CF_Account_ID', 'text'],
      ['CF_Zone_ID', 'text'],
    ])
    expect(inputs.every((input) => input.element.value === '')).toBe(true)
    const note = (name: string) =>
      document.getElementById(`field-${name}-description`)?.textContent?.trim()
    expect(note('CF_Token')).toBe('set, enter a new value to replace it')
    expect(note('CF_Key')).toBe('not set')
    await wrapper.get('[data-credential="CF_Email"]').setValue('me@example.org')
    await wrapper.get('[data-credential="CF_Key"]').setValue('key-1')
    expect(value.value).toEqual({ CF_Email: 'me@example.org', CF_Key: 'key-1' })
  })

  it('credentials: the fields follow the selection; stored names belong to the stored one only', () => {
    const other = mountField(setting('ACME_DNS_CREDENTIALS'), {
      selection: 'dns_acmedns',
      selectionStored: false,
    })
    const inputs = other.wrapper.findAll('input')
    expect(inputs.map((input) => input.attributes('data-credential'))).toEqual([
      'ACMEDNS_USERNAME',
      'ACMEDNS_PASSWORD',
      'ACMEDNS_SUBDOMAIN',
      'ACMEDNS_BASE_URL',
    ])
    expect(inputs[3]!.attributes('placeholder')).toBe('https://')
    expect(other.wrapper.text()).not.toContain('set, enter a new value')

    const none = mountField(setting('ACME_DNS_CREDENTIALS'), { selection: '' })
    expect(none.wrapper.find('input').exists()).toBe(false)
    expect(none.wrapper.find('legend').exists()).toBe(false)
  })

  it('credentials: free lines when nothing lists the fields', async () => {
    const free = { ...setting('ACME_DNS_CREDENTIALS'), fieldSets: null } as ServiceSetting
    const { wrapper, value } = mountField(free)
    expect(wrapper.text()).toContain('One NAME=value per line.')
    await wrapper.get('textarea').setValue('A=1')
    expect(value.value).toBe('A=1')
  })
})

describe('what stands with a field', () => {
  it('says where the value comes from and that the service has not taken it over', () => {
    const stored = mountField(setting('ACME_ACCOUNT_EMAIL'))
    expect(stored.wrapper.findAll('[data-setting-state] li').map((item) => item.text())).toEqual([
      'Set in the UI',
      'Not applied yet',
    ])
    expect(stored.wrapper.get('input').attributes('aria-describedby')).toContain('field-state')
    expect(mountField(setting('SKIP_IP_CHECK')).wrapper.get('[data-setting-state]').text()).toBe(
      'Set for all containers',
    )
    expect(mountField(setting('ACME_EAB_KID')).wrapper.find('[data-setting-state]').exists()).toBe(
      false,
    )
  })

  it('shows the errors of the setting on its control and those of a field on that field', () => {
    const whole = mountField(
      setting('DIRECTORY_URL'),
      { required: true },
      { DIRECTORY_URL: ['Bad'] },
    )
    expect(whole.wrapper.get('input').attributes('aria-invalid')).toBe('true')
    expect(whole.wrapper.get('input').attributes('aria-required')).toBe('true')
    expect(whole.wrapper.text()).toContain('Bad')
    const field = mountField(
      setting('ACME_DNS_CREDENTIALS'),
      { selection: 'dns_cf' },
      { 'ACME_DNS_CREDENTIALS.CF_Email': ['Not this'] },
    )
    expect(field.wrapper.get('[data-credential="CF_Email"]').attributes('aria-invalid')).toBe(
      'true',
    )
    expect(
      field.wrapper.get('[data-credential="CF_Key"]').attributes('aria-invalid'),
    ).toBeUndefined()
  })

  it('disables its control and renders the help the page gives', () => {
    const { wrapper } = mountField(setting('ADDITIONAL_SAN'), { disabled: true })
    expect(wrapper.get('input').attributes('disabled')).toBeDefined()
    const helped = mountWithApp(ServiceSettingField, {
      props: {
        setting: setting('ADDITIONAL_SAN'),
        id: 'helped',
        label: 'Names',
        errorsFor: () => [],
        modelValue: '',
      },
      slots: { help: 'Comma-separated' },
      attachTo: document.body,
    })
    expect(helped.get('#helped-help').text()).toBe('Comma-separated')
    expect(helped.get('input').attributes('aria-describedby')).toContain('helped-help')
  })
})
