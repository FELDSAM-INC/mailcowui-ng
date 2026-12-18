// UI 015: the ACME page against the contract-validated mock API: the classic sections and texts,
// the fields that depend on each other, write-only secrets, and what the API can answer.
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'

import { api, queryKeys, type SettingsCapabilities } from '@/api'
import { loadFeatureMessages } from '@/i18n'
import AcmePage from '@/features/system-settings/pages/services/AcmePage.vue'
import { confirmState, settleConfirm } from '@/shared/composables/useConfirm'

import { settingsCapabilities } from '../../../../mocks/factories/settings'
import { mockState, useScenario } from '../../../../mocks/node'
import { mountWithApp, testPlugins } from '../../../support/mount'

const SERVICE_OPERATIONS = [
  'getServiceSettings',
  'getServiceStatus',
  'listAcmeCertificateAuthorities',
  'updateServiceSettings',
  'runServiceJobs',
]

async function setup(
  scenario = 'service-settings-acme',
  capabilities: Partial<SettingsCapabilities> = { serviceSettings: true },
) {
  const capability = capabilities.serviceSettings
  useScenario(scenario)
  await loadFeatureMessages('system-settings')
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/',
        component: AcmePage,
        props: { capabilities: settingsCapabilities(capabilities) },
      },
      { path: '/system', name: 'system-settings', component: { template: '<div />' } },
      { path: '/audit', name: 'audit-log', component: { template: '<div />' } },
      { path: '/logs/:logType', name: 'operations-log', component: { template: '<div />' } },
    ],
  })
  await router.push('/')
  await router.isReady()
  const wrapper = mountWithApp(RouterView, {
    global: { plugins: [router] },
    attachTo: document.body,
  })
  if (capability && scenario !== 'service-settings-2026-11') {
    await vi.waitFor(() =>
      expect(wrapper.find('[data-acme-form], [data-acme-not-published]').exists()).toBe(true),
    )
  }
  return wrapper
}

const acmeState = () => mockState().settings.services.services.acme!
const count = (operation: string) =>
  mockState().requests.filter((request) => request.operationId === operation).length
const patches = () => vi.mocked(api.PATCH).mock.calls.map((call) => call[1] as { body: unknown })
const value = (wrapper: VueWrapper, selector: string) =>
  (wrapper.get(selector).element as HTMLInputElement).value
const visible = (wrapper: VueWrapper, name: string) =>
  wrapper.find(`[data-setting="${name}"]`).exists()

async function choose(wrapper: VueWrapper, name: string, option: string) {
  const radio = wrapper
    .get(`[data-setting="${name}"]`)
    .findAll('label')
    .find((label) => label.text() === option)!
  await radio.get('[role="radio"]').trigger('click')
}
async function save(wrapper: VueWrapper) {
  await wrapper.get('[data-acme-form]').trigger('submit')
  await flushPromises()
}
async function saved(wrapper: VueWrapper, text = 'Settings saved') {
  await save(wrapper)
  await vi.waitFor(() => expect(wrapper.get('[data-acme-actions]').text()).toContain(text))
}

describe('the classic page', () => {
  it('shows the sections, fields and state of a stock mailcow 2026-12', async () => {
    const wrapper = await setup()
    expect(wrapper.get('h1').text()).toBe('ACME')
    expect(wrapper.text()).toContain('Values set here override mailcow.conf.')
    expect(wrapper.findAll('h2').map((heading) => heading.text())).toEqual([
      'Certificates',
      'Certificate authority',
      'Validation',
      'Names in the certificate',
      'Key',
    ])
    // Let's Encrypt over HTTP: no directory, no binding, no CA certificate, no DNS provider.
    expect(value(wrapper, '#acme-authority')).toBe('letsencrypt')
    expect(
      wrapper
        .get('#acme-authority')
        .findAll('option')
        .map((o) => o.text()),
    ).toEqual(["Let's Encrypt", 'Own ACME service'])
    expect(wrapper.get('[data-acme-website]').attributes('href')).toBe('https://letsencrypt.org')
    expect(
      wrapper.findAll('[data-acme-form] [data-setting]').map((el) => el.attributes('data-setting')),
    ).toEqual([
      'ACME_ACCOUNT_EMAIL',
      'ACME_DNS_CHALLENGE',
      'SKIP_IP_CHECK',
      'SKIP_HTTP_VERIFICATION',
      'ONLY_MAILCOW_HOSTNAME',
      'AUTODISCOVER_SAN',
      'ADDITIONAL_SAN',
      'ENABLE_SSL_SNI',
      'ACME_KEY_TYPE',
    ])
    expect(wrapper.get('label[for="acme-ACME_ACCOUNT_EMAIL"]').text()).toBe('Contact email')
    expect(value(wrapper, '#acme-ACME_ACCOUNT_EMAIL')).toBe('postmaster@example.org')
    expect(wrapper.get('[data-acme-hostname]').text()).toBe('mail.example.org')
    // The key type comes from the current certificate while ACME_KEY_TYPE has no value.
    const keyType = wrapper.get('[data-setting="ACME_KEY_TYPE"]')
    expect(keyType.findAll('label').map((label) => label.text())).toEqual(['ECDSA', 'RSA'])
    expect(keyType.get('[role="radio"][aria-checked="true"]').attributes('value')).toBe('rsa')
    expect(wrapper.get('[data-acme-changes]').text()).toBe('No changes.')
    expect(wrapper.get('[data-acme-save]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-acme-revert]').text()).toBe('Discard')
    expect(wrapper.get('[data-acme-revert]').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-acme-unreachable]').exists()).toBe(false)

    const certificate = wrapper.get('[data-certificate="mail.example.org"]')
    expect(certificate.text()).toContain('60 days left')
    expect(certificate.text()).toContain("Let's Encrypt (R11)")
    expect(certificate.text()).toContain('RSA')
    expect(wrapper.get('[data-acme-job]').text()).toMatch(
      /^Last check: .+ \(successful\), Next check: .+/,
    )
    expect(wrapper.get('a[href="/logs/acme"]').text()).toBe('Logs')
    for (const operation of SERVICE_OPERATIONS.slice(0, 3)) expect(count(operation)).toBe(1)
    wrapper.unmount()
  })

  it('shows a stopped check, a settings error and SKIP_LETS_ENCRYPT as the classic page', async () => {
    const wrapper = await setup('service-settings-acme-skipped')
    expect(wrapper.get('[data-acme-skipped] code').text()).toBe('SKIP_LETS_ENCRYPT=y')
    expect(wrapper.get('[data-acme-settings-error]').text()).toBe(
      'The acme container cannot read the settings: ignored: ADDITIONAL_SAN',
    )
    expect(wrapper.get('[data-acme-no-certificates]').text()).toBe('No certificates yet.')
    expect(wrapper.get('[data-acme-job]').text()).toMatch(/\(nothing to do\), Next check: none$/)
    wrapper.unmount()
  })

  it('lists certificates per folder with what the classic table tells', async () => {
    const wrapper = await setup('service-settings-acme-dns')
    const cards = wrapper.findAll('[data-certificate]')
    expect(cards.map((card) => card.attributes('data-certificate'))).toEqual([
      'mail.example.org',
      'example.com',
      'example.net',
    ])
    expect(cards[1]!.text()).toContain('expired')
    expect(cards[1]!.text()).toContain('ECDSA')
    expect(cards[2]!.text()).toContain('5 days left')
    expect(cards[2]!.text()).toContain('Example Trust (Example Issuing CA 2)')
    expect(cards[2]!.text()).toContain(
      'from another certificate authority, replaced on the next check',
    )
    expect(wrapper.get('[data-acme-job]').text()).toContain('(no name points to this server)')
    wrapper.unmount()
  })
})

describe('fields that depend on each other', () => {
  it('asks an own ACME service for its directory before anything is sent', async () => {
    const wrapper = await setup()
    vi.spyOn(api, 'PATCH')
    await wrapper.get('#acme-authority').setValue('custom')
    for (const name of ['DIRECTORY_URL', 'ACME_EAB_KID', 'ACME_EAB_HMAC_KEY', 'ACME_CA_CERT']) {
      expect(visible(wrapper, name), name).toBe(true)
    }
    expect(wrapper.find('[data-acme-website]').exists()).toBe(false)
    // Another authority is an edit before its fields are filled.
    expect(wrapper.get('[data-acme-save]').attributes('disabled')).toBeUndefined()
    await save(wrapper)
    expect(wrapper.get('#acme-DIRECTORY_URL').attributes('aria-invalid')).toBe('true')
    expect(wrapper.get('[data-setting="DIRECTORY_URL"]').text()).toContain(
      'This field is required.',
    )
    expect(patches()).toHaveLength(0)

    await wrapper.get('#acme-DIRECTORY_URL').setValue('http://acme.corp.example/dir')
    await save(wrapper)
    expect(wrapper.get('[data-setting="DIRECTORY_URL"]').text()).toContain(
      'Invalid value for DIRECTORY_URL',
    )
    expect(patches()).toHaveLength(0)

    await wrapper.get('#acme-DIRECTORY_URL').setValue('https://acme.corp.example/dir')
    expect(wrapper.get('[data-acme-changes]').text()).toBe(
      '1 change. The acme container applies them right away and checks the certificates. Certificates are requested again from the new certificate authority.',
    )
    await saved(wrapper)
    expect(patches()[0]!.body).toEqual({
      values: { DIRECTORY_URL: 'https://acme.corp.example/dir' },
    })
    expect(
      mockState().requests.find((r) => r.operationId === 'updateServiceSettings')!.headers,
    ).toMatchObject({
      'if-match': '"service-acme-1"',
      'content-type': 'application/merge-patch+json',
    })
    expect(value(wrapper, '#acme-authority')).toBe('custom')
    expect(wrapper.get('[data-acme-revert]').text()).toBe('Reset to mailcow.conf')
    expect(wrapper.get('[data-acme-changes]').text()).toBe('Set in the UI: Provider.')
    wrapper.unmount()
  })

  it('requires the binding keys of an authority that needs them and warns about test ones', async () => {
    const wrapper = await setup('service-settings-acme-own-ca')
    expect(
      wrapper
        .get('#acme-authority')
        .findAll('option')
        .map((o) => o.text()),
    ).toEqual(["Let's Encrypt", 'Example CA', 'Example CA (test)', 'Own ACME service'])
    expect(value(wrapper, '#acme-authority')).toBe('custom')
    expect(value(wrapper, '#acme-DIRECTORY_URL')).toBe('https://acme.corp.example/directory')
    expect(value(wrapper, '#acme-ACME_EAB_KID')).toBe('kid-2026')
    expect(wrapper.get('[data-acme-trusted]').text()).toMatch(
      /^Trusted: Example Corp \(Example Corp Root CA\) \(valid until .+\) \(data\/conf\/acme\/ca\.pem\)$/,
    )
    await wrapper.get('#acme-authority').setValue('example-ca')
    expect(visible(wrapper, 'DIRECTORY_URL')).toBe(false)
    expect(visible(wrapper, 'ACME_CA_CERT')).toBe(false)
    expect(wrapper.get('[data-acme-eab-required]').text()).toBe(
      'This provider needs the EAB key ID and HMAC key.',
    )
    expect(wrapper.get('#acme-ACME_EAB_KID').attributes('aria-required')).toBe('true')
    // The stored HMAC key is kept: only a missing one is required.
    expect(wrapper.get('#acme-ACME_EAB_HMAC_KEY').attributes('aria-required')).toBeUndefined()
    await wrapper.get('#acme-authority').setValue('example-test')
    expect(wrapper.get('[data-acme-test]').text()).toContain('Test certificates')
    await wrapper.get('#acme-authority').setValue('letsencrypt')
    expect(visible(wrapper, 'ACME_EAB_KID')).toBe(false)
    vi.spyOn(api, 'PATCH')
    await saved(wrapper)
    // Hidden fields keep their values: only the directory is given up.
    expect(patches()[0]!.body).toEqual({ values: { DIRECTORY_URL: '' } })
    wrapper.unmount()
  })

  it("shows LE_STAGING of mailcow.conf as an own service with Let's Encrypt's test directory", async () => {
    const wrapper = await setup('service-settings-acme-staging')
    expect(value(wrapper, '#acme-authority')).toBe('custom')
    expect(value(wrapper, '#acme-DIRECTORY_URL')).toBe(
      'https://acme-staging-v02.api.letsencrypt.org/directory',
    )
    expect(wrapper.find('[data-acme-test]').exists()).toBe(true)
    expect(wrapper.get('[data-acme-save]').attributes('disabled')).toBeDefined()
    vi.spyOn(api, 'PATCH')
    await wrapper.get('#acme-authority').setValue('letsencrypt')
    await saved(wrapper)
    expect(patches()[0]!.body).toEqual({ values: { LE_STAGING: false } })
    expect(wrapper.find('[data-acme-test]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('swaps the HTTP switches for the DNS provider and its access data', async () => {
    const wrapper = await setup()
    vi.spyOn(api, 'PATCH')
    await choose(wrapper, 'ACME_DNS_CHALLENGE', 'DNS')
    expect(visible(wrapper, 'SKIP_IP_CHECK')).toBe(false)
    expect(visible(wrapper, 'SKIP_HTTP_VERIFICATION')).toBe(false)
    const provider = wrapper.get('#acme-ACME_DNS_PROVIDER')
    expect(provider.get('option[disabled]').text()).toBe('Choose a provider')
    expect(wrapper.find('[data-credential]').exists()).toBe(false)
    await save(wrapper)
    expect(provider.attributes('aria-invalid')).toBe('true')
    expect(patches()).toHaveLength(0)

    await provider.setValue('dns_acmedns')
    expect(
      wrapper.findAll('[data-credential]').map((el) => el.attributes('data-credential')),
    ).toEqual(['ACMEDNS_USERNAME', 'ACMEDNS_PASSWORD', 'ACMEDNS_SUBDOMAIN', 'ACMEDNS_BASE_URL'])
    expect(wrapper.get('[data-acme-credentials-state]').text()).toBe(
      'No access data for the DNS provider yet.',
    )
    await wrapper.get('[data-credential="ACMEDNS_USERNAME"]').setValue('typed-for-acmedns')
    // Another provider has other fields: what was typed is dropped.
    await provider.setValue('dns_cf')
    expect(wrapper.findAll('[data-credential]')).toHaveLength(5)
    expect(
      wrapper
        .findAll('[data-credential]')
        .every((el) => (el.element as HTMLInputElement).value === ''),
    ).toBe(true)
    await wrapper.get('[data-credential="CF_Token"]').setValue('cf-token-1')
    await wrapper.get('[data-credential="CF_Zone_ID"]').setValue('zone-1')
    expect(wrapper.find('[data-acme-credentials-state]').exists()).toBe(false)
    await saved(wrapper)
    expect(patches()[0]!.body).toEqual({
      values: {
        ACME_DNS_CHALLENGE: true,
        ACME_DNS_PROVIDER: 'dns_cf',
        ACME_DNS_CREDENTIALS: [
          { name: 'CF_Token', value: 'cf-token-1' },
          { name: 'CF_Zone_ID', value: 'zone-1' },
        ],
      },
    })
    wrapper.unmount()
  })

  it('tells what a save removes from stored access data and removes it with another provider', async () => {
    const wrapper = await setup('service-settings-acme-dns')
    vi.spyOn(api, 'PATCH')
    const state = () =>
      wrapper
        .get('[data-acme-credentials-state]')
        .findAll('p')
        .map((p) => p.text())
    expect(state()).toEqual([
      'Saved in the UI: CF_Token, CF_Zone_ID',
      'In data/conf/acme/dns-01.conf (not read next to the UI): CF_Token, CF_Account_ID',
    ])
    await wrapper.get('[data-credential="CF_Token"]').setValue('new-token')
    expect(state()).toContain('Removed when saving: CF_Zone_ID')
    await wrapper.get('[data-credential="CF_Token"]').setValue('')
    await wrapper.get('#acme-ACME_DNS_PROVIDER').setValue('dns_aws')
    expect(state()).toContain('Removed when saving: CF_Token, CF_Zone_ID')
    expect(wrapper.text()).not.toContain('set, enter a new value to replace it')
    await saved(wrapper)
    expect(patches()[0]!.body).toEqual({
      values: { ACME_DNS_PROVIDER: 'dns_aws', ACME_DNS_CREDENTIALS: [] },
    })
    wrapper.unmount()
  })

  it('names a DNS API of mailcow.conf that the list does not offer and keeps it', async () => {
    const wrapper = await setup()
    acmeState().conf.ACME_DNS_CHALLENGE = true
    acmeState().conf.ACME_DNS_PROVIDER = 'dns_local'
    await wrapper.get('[data-refresh]').trigger('click')
    await vi.waitFor(() => expect(visible(wrapper, 'ACME_DNS_PROVIDER')).toBe(true))
    expect(value(wrapper, '#acme-ACME_DNS_PROVIDER')).toBe('')
    expect(wrapper.get('[data-acme-credentials-state]').text()).toContain(
      'dns_local is set. The UI does not offer this DNS API, its access data belongs in data/conf/acme/dns-01.conf.',
    )
    expect(wrapper.get('[data-acme-save]').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it('disables the further names with "Only the hostname" and warns about DANE before a key switch', async () => {
    const wrapper = await setup('service-settings-acme-dns')
    await wrapper.get('#acme-ONLY_MAILCOW_HOSTNAME').trigger('click')
    expect(wrapper.get('#acme-AUTODISCOVER_SAN').attributes('disabled')).toBeDefined()
    expect(wrapper.get('#acme-ADDITIONAL_SAN').attributes('disabled')).toBeDefined()
    expect(wrapper.get('#acme-ENABLE_SSL_SNI').attributes('disabled')).toBeUndefined()
    expect(wrapper.find('[data-acme-tlsa]').exists()).toBe(false)
    await choose(wrapper, 'ACME_KEY_TYPE', 'ECDSA')
    expect(wrapper.get('[data-acme-tlsa]').text()).toBe(
      'No TLSA record for the ECDSA key. Publish it from the DNS check first, otherwise DANE fails.',
    )
    expect(wrapper.get('[data-acme-changes]').text()).toBe(
      '2 changes. The acme container applies them right away and checks the certificates. Certificates with changed names are requested again. The certificates are requested again for the other key.',
    )
    await wrapper.get('[data-acme-revert]').trigger('click')
    expect(wrapper.find('[data-acme-tlsa]').exists()).toBe(false)
    expect(wrapper.get('#acme-ONLY_MAILCOW_HOSTNAME').attributes('aria-checked')).toBe('false')
    wrapper.unmount()
  })

  it('gives a setting the page does not know the control of its type', async () => {
    useScenario('service-settings-acme')
    const wrapper = await setup()
    acmeState().definitions.push({ name: 'ACME_PREFERRED_CHAIN', type: 'text' })
    acmeState().conf.ACME_PREFERRED_CHAIN = 'ISRG'
    await wrapper.get('[data-refresh]').trigger('click')
    await vi.waitFor(() => expect(visible(wrapper, 'ACME_PREFERRED_CHAIN')).toBe(true))
    expect(wrapper.findAll('h2').at(-1)!.text()).toBe('Advanced settings')
    expect(wrapper.get('label[for="acme-ACME_PREFERRED_CHAIN"]').text()).toBe(
      'ACME_PREFERRED_CHAIN',
    )
    vi.spyOn(api, 'PATCH')
    await wrapper.get('#acme-ACME_PREFERRED_CHAIN').setValue('ISRG-X2')
    await saved(wrapper)
    expect(patches()[0]!.body).toEqual({ values: { ACME_PREFERRED_CHAIN: 'ISRG-X2' } })
    wrapper.unmount()
  })
})

describe('secrets and access data', () => {
  it('never shows them, sends only what was typed and forgets it after the save', async () => {
    const wrapper = await setup('service-settings-acme-own-ca')
    vi.spyOn(api, 'PATCH')
    const SECRET = 'Marker_HMAC_key-4f1c'
    const hmac = wrapper.get('#acme-ACME_EAB_HMAC_KEY')
    expect(hmac.attributes('type')).toBe('password')
    expect(value(wrapper, '#acme-ACME_EAB_HMAC_KEY')).toBe('')
    expect(wrapper.get('[data-setting="ACME_EAB_HMAC_KEY"]').text()).toContain(
      'set, enter a new value to replace it',
    )
    // A change of another field leaves the stored secret alone.
    await wrapper.get('#acme-ACME_EAB_KID').setValue('kid-2027')
    await saved(wrapper)
    expect(patches()[0]!.body).toEqual({ values: { ACME_EAB_KID: 'kid-2027' } })

    await hmac.setValue(SECRET)
    await saved(wrapper)
    expect(patches()[1]!.body).toEqual({ values: { ACME_EAB_HMAC_KEY: SECRET } })
    expect(value(wrapper, '#acme-ACME_EAB_HMAC_KEY')).toBe('')
    expect(wrapper.html()).not.toContain(SECRET)
    const client = testPlugins().queryClient
    expect(
      JSON.stringify(
        client
          .getQueryCache()
          .getAll()
          .map((query) => query.state.data),
      ),
    ).not.toContain(SECRET)
    expect(client.getMutationCache().getAll()).toHaveLength(0)
    expect(JSON.stringify(mockState().requests)).not.toContain(SECRET)
    wrapper.unmount()
  })

  it('keeps typed access data out of the page, the caches and the mock log', async () => {
    const wrapper = await setup('service-settings-acme-dns')
    const TOKEN = 'Marker-CF-token-93ab'
    await wrapper.get('[data-credential="CF_Token"]').setValue(TOKEN)
    await saved(wrapper)
    expect(value(wrapper, '[data-credential="CF_Token"]')).toBe('')
    expect(wrapper.html()).not.toContain(TOKEN)
    expect(
      JSON.stringify(
        testPlugins()
          .queryClient.getQueryCache()
          .getAll()
          .map((query) => query.state.data),
      ),
    ).not.toContain(TOKEN)
    expect(JSON.stringify(mockState().requests)).not.toContain(TOKEN)
    expect(acmeState().storedCredentials.ACME_DNS_CREDENTIALS).toEqual(['CF_Token'])
    wrapper.unmount()
  })
})

describe('what the API can answer', () => {
  it('shows every bad entry of a 422 on its field and keeps the input', async () => {
    const wrapper = await setup('service-settings-acme-dns')
    const invalid = (format: string) => [
      { code: 'invalidFormat', message: 'Invalid.', params: { format } },
    ]
    mockState().failures.updateServiceSettings = {
      status: 422,
      type: 'validation-failed',
      errors: {
        'values.ADDITIONAL_SAN.1': invalid('serviceHostName'),
        'values.ACME_ACCOUNT_EMAIL': invalid('email'),
        'values.ACME_DNS_CREDENTIALS.0.value': invalid('credentialText'),
        'values.ACME_DNS_CREDENTIALS.1.name': [
          { code: 'notInList', message: 'No.', params: { allowed: ['CF_Key'] } },
        ],
      },
    }
    await wrapper.get('#acme-ADDITIONAL_SAN').setValue('smtp.example.org, bad-.example')
    await wrapper.get('#acme-ACME_ACCOUNT_EMAIL').setValue('someone@example.org')
    await wrapper.get('[data-credential="CF_Email"]').setValue('me')
    await wrapper.get('[data-credential="CF_Zone_ID"]').setValue('zone-1')
    await save(wrapper)
    await vi.waitFor(() => expect(wrapper.find('[id^="error-summary"]').exists()).toBe(true))
    const errors = (name: string) => wrapper.get(`#acme-${name}-error`).text()
    expect(errors('ADDITIONAL_SAN')).toContain('Invalid value for ADDITIONAL_SAN')
    expect(errors('ACME_ACCOUNT_EMAIL')).toContain('Invalid value for ACME_ACCOUNT_EMAIL')
    expect(errors('ACME_DNS_CREDENTIALS-CF_Email')).toContain(
      'CF_Email takes letters, digits and . _ ~ : + = @ , - only',
    )
    expect(errors('ACME_DNS_CREDENTIALS-CF_Zone_ID')).toContain(
      'CF_Zone_ID cannot be set here for dns_cf',
    )
    expect(wrapper.find('[id^="error-summary"]').findAll('li')).toHaveLength(4)
    // Nothing was stored, and the input stays for the correction.
    expect(value(wrapper, '#acme-ADDITIONAL_SAN')).toBe('smtp.example.org, bad-.example')
    expect(value(wrapper, '[data-credential="CF_Zone_ID"]')).toBe('zone-1')
    expect(acmeState().revision).toBe(1)
    wrapper.unmount()
  })

  it('has no page on mailcow 2026-11 and asks the API nothing', async () => {
    const wrapper = await setup('service-settings-2026-11', { serviceSettings: false })
    expect(wrapper.get('h1').text()).toBe('Page not found')
    expect(wrapper.find('[data-acme-page]').exists()).toBe(false)
    await flushPromises()
    for (const operation of SERVICE_OPERATIONS) expect(count(operation), operation).toBe(0)
    // An API older than this contract does not report the capability at all.
    const absent = await setup('service-settings-2026-11', {})
    expect(absent.get('h1').text()).toBe('Page not found')
    wrapper.unmount()
    absent.unmount()
  })

  it('gives the page up when the API answers 409 although the capability offered it', async () => {
    const wrapper = await setup('service-settings-2026-11')
    const client = testPlugins().queryClient
    client.setQueryData(queryKeys.systemSettings.capabilities(), settingsCapabilities())
    await vi.waitFor(() => expect(wrapper.get('h1').text()).toBe('Page not found'))
    expect(client.getQueryState(queryKeys.systemSettings.capabilities())?.isInvalidated).toBe(true)
    wrapper.unmount()
  })

  it('says that the container has not reported its settings', async () => {
    const wrapper = await setup('service-settings-not-published')
    expect(wrapper.get('[data-acme-not-published]').text()).toBe(
      'The acme container has not reported its settings',
    )
    expect(wrapper.find('[data-acme-form]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows an unreachable service as a state: values can be saved, a check cannot be started', async () => {
    const wrapper = await setup('service-settings-acme-unreachable')
    expect(wrapper.get('[data-acme-unreachable]').text()).toBe(
      'The acme container cannot be reached or does not support these settings yet. Saved values apply when it is running again.',
    )
    // Only what an interface stored is known; nothing says "not applied".
    expect(value(wrapper, '#acme-ACME_ACCOUNT_EMAIL')).toBe('hostmaster@example.org')
    expect(wrapper.get('[data-acme-hostname]').text()).toBe('-')
    expect(wrapper.find('[data-acme-job]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Not applied yet')

    await wrapper.get('[data-acme-run]').trigger('click')
    await vi.waitFor(() =>
      expect(wrapper.get('[data-acme-run-refused]').text()).toContain(
        'The acme container cannot be reached',
      ),
    )
    expect(wrapper.find('[data-alert="success"]').exists()).toBe(false)
    await wrapper.get('#acme-ACME_ACCOUNT_EMAIL').setValue('ops@example.org')
    await saved(wrapper)
    expect(wrapper.get('[data-acme-actions] [data-alert="warning"]').text()).toContain(
      'Saved, the acme container applies the values at its next start',
    )
    expect(acmeState().stored.ACME_ACCOUNT_EMAIL).toBe('ops@example.org')
    wrapper.unmount()
  })

  it('warns when the values were stored and the service did not take them', async () => {
    const wrapper = await setup('service-settings-acme-not-applied')
    await wrapper.get('#acme-ACME_ACCOUNT_EMAIL').setValue('ops@example.org')
    await saved(wrapper)
    const alerts = wrapper.findAll('[data-acme-actions] [data-alert]')
    expect(alerts.map((alert) => [alert.attributes('data-alert'), alert.text()])).toEqual([
      ['warning', 'Saved, the acme container applies the values at its next start'],
      ['success', 'Settings saved'],
    ])
    expect(
      wrapper
        .findAll('[data-setting="ACME_ACCOUNT_EMAIL"] [data-setting-state] li')
        .map((item) => item.text()),
    ).toEqual(['Set in the UI', 'Not applied yet'])
    expect(wrapper.get('[data-acme-changes]').text()).toBe(
      'Set in the UI: Contact email. Not applied yet: Contact email.',
    )
    wrapper.unmount()
  })

  it('starts a check and tells so', async () => {
    const wrapper = await setup()
    await wrapper.get('[data-acme-run]').trigger('click')
    await vi.waitFor(() =>
      expect(wrapper.get('[data-alert="success"]').text()).toContain(
        'Jobs of the acme container started',
      ),
    )
    await vi.waitFor(() => expect(wrapper.get('[data-acme-job]').text()).toBe('Check running'))
    expect(count('runServiceJobs')).toBe(1)
    wrapper.unmount()
  })

  it('keeps the input when the settings changed elsewhere and saves again on request', async () => {
    const wrapper = await setup()
    vi.spyOn(api, 'PATCH')
    await wrapper.get('#acme-ACME_ACCOUNT_EMAIL').setValue('ops@example.org')
    // The classic interface stores another value meanwhile.
    acmeState().stored.ENABLE_SSL_SNI = true
    acmeState().revision += 1
    await save(wrapper)
    await vi.waitFor(() => expect(wrapper.find('[data-outdated]').exists()).toBe(true))
    expect(wrapper.get('[data-outdated]').text()).toContain(
      'Certificate per domain (SNI): now saved as Yes',
    )
    expect(value(wrapper, '#acme-ACME_ACCOUNT_EMAIL')).toBe('ops@example.org')
    expect(acmeState().stored.ACME_ACCOUNT_EMAIL).toBeUndefined()
    const again = wrapper
      .findAll('[data-acme-actions] button')
      .find((b) => b.text() === 'Save again')!
    expect(again.exists()).toBe(true)
    await saved(wrapper)
    expect(wrapper.find('[data-outdated]').exists()).toBe(false)
    expect(acmeState().stored).toMatchObject({
      ENABLE_SSL_SNI: true,
      ACME_ACCOUNT_EMAIL: 'ops@example.org',
    })
    const sent = mockState()
      .requests.filter((r) => r.operationId === 'updateServiceSettings')
      .map((r) => [r.status, r.headers['if-match']])
    expect(sent).toEqual([
      [412, '"service-acme-1"'],
      [200, '"service-acme-2"'],
    ])
    expect(wrapper.get('#acme-ENABLE_SSL_SNI').attributes('aria-checked')).toBe('true')
    wrapper.unmount()
  })

  it('resets the values of the interface to mailcow.conf after a confirmation', async () => {
    const wrapper = await setup('service-settings-acme-dns')
    vi.spyOn(api, 'PATCH')
    expect(wrapper.get('[data-acme-changes]').text()).toBe(
      'Set in the UI: Additional names, Certificate per domain (SNI), Method, DNS provider, Contact email, Access data. Set for all containers: Skip IP check. Not applied yet: Additional names.',
    )
    const revert = wrapper.get('[data-acme-revert]')
    expect(revert.text()).toBe('Reset to mailcow.conf')
    await revert.trigger('click')
    expect(confirmState.value).toMatchObject({
      title: 'Reset to mailcow.conf',
      description:
        'Delete all values set in the UI? mailcow.conf applies again, stored access data has to be entered again.',
    })
    settleConfirm(false)
    await flushPromises()
    expect(patches()).toHaveLength(0)

    await revert.trigger('click')
    settleConfirm(true)
    await vi.waitFor(() =>
      expect(wrapper.get('[data-acme-actions]').text()).toContain('Settings reset to mailcow.conf'),
    )
    expect(patches()[0]!.body).toEqual({
      values: {
        ADDITIONAL_SAN: null,
        ENABLE_SSL_SNI: null,
        ACME_DNS_CHALLENGE: null,
        ACME_DNS_PROVIDER: null,
        ACME_ACCOUNT_EMAIL: null,
        ACME_DNS_CREDENTIALS: null,
      },
    })
    expect(acmeState().stored).toEqual({})
    expect(value(wrapper, '#acme-ACME_ACCOUNT_EMAIL')).toBe('postmaster@example.org')
    expect(wrapper.get('[data-acme-revert]').text()).toBe('Discard')
    wrapper.unmount()
  })
})
