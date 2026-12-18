// UI 015: the rules of the classic ACME page (`js/site/admin.js`, 990-1658) that the generic form
// does not know: which authority the settings mean, what a choice of authority stores, which
// fields are shown and required, and what the status says about certificates and keys.
import { describe, expect, it } from 'vitest'

import type { AcmeStatus } from '@/api'
import {
  certificateRows,
  directoryInput,
  effectiveDraft,
  expiryOf,
  issuerName,
  LE_STAGING_DIRECTORY,
  originalAuthority,
  overridesOf,
  OWN_CA,
  requiredSettings,
  settingLabelKey,
  shownFields,
  sortAuthorities,
  summaryOf,
  tlsaRecordMissing,
} from '@/features/system-settings/services/acme-model'
import {
  buildPatch,
  draftFor,
  type ServiceDraft,
} from '@/features/system-settings/services/settings-model'

import {
  acmeService,
  LETS_ENCRYPT_DIRECTORY,
  moreAcmeAuthorities,
  serviceSettings,
  type MockService,
} from '../../../../mocks/factories/service-settings'

const NOW = Date.UTC(2026, 11, 18, 12)
const DAY = 86_400_000
const authorities = sortAuthorities(moreAcmeAuthorities())

function setup(change: (acme: MockService) => void = () => {}) {
  const service = acmeService(NOW)
  change(service)
  const settings = serviceSettings(service).settings
  const original = originalAuthority(settings, authorities)
  const draft: ServiceDraft = {
    ...draftFor(settings),
    DIRECTORY_URL: directoryInput(settings),
  }
  const patch = (authority: string, typed: ServiceDraft = {}) =>
    buildPatch(settings, effectiveDraft({ ...draft, ...typed }, authority, settings, authorities))
      ?.values ?? null
  return { settings, original, draft, patch }
}

describe('the certificate authority', () => {
  it('offers the default authority first, then the others by name', () => {
    expect(authorities.map((item) => item.id)).toEqual([
      'letsencrypt',
      'example-ca',
      'example-test',
    ])
  })

  it('is the default one while no directory is set', () => {
    const { original, draft, patch } = setup()
    expect(original).toBe('letsencrypt')
    expect(draft.DIRECTORY_URL).toBe('')
    expect(patch('letsencrypt')).toBeNull()
  })

  it('is the offered authority whose directory is set, else an own ACME service', () => {
    expect(
      setup((acme) => (acme.conf.DIRECTORY_URL = 'https://acme.ca.example/directory')).original,
    ).toBe('example-ca')
    const own = setup((acme) => (acme.stored.DIRECTORY_URL = 'https://acme.corp.example/dir'))
    expect(own.original).toBe(OWN_CA)
    expect(own.draft.DIRECTORY_URL).toBe('https://acme.corp.example/dir')
    expect(own.patch(OWN_CA)).toBeNull()
  })

  it('stores the directory of another offered authority and an empty one for the default', () => {
    const { patch } = setup((acme) => (acme.stored.DIRECTORY_URL = 'https://acme.corp.example/dir'))
    expect(patch('example-ca')).toEqual({ DIRECTORY_URL: 'https://acme.ca.example/directory' })
    expect(patch('letsencrypt')).toEqual({ DIRECTORY_URL: '' })
  })

  it('stores the typed directory of an own ACME service', () => {
    const { patch } = setup()
    expect(patch(OWN_CA, { DIRECTORY_URL: 'https://acme.corp.example/dir' })).toEqual({
      DIRECTORY_URL: 'https://acme.corp.example/dir',
    })
  })

  it("shows LE_STAGING from mailcow.conf as an own service with Let's Encrypt's test directory", () => {
    const { original, draft, patch } = setup((acme) => (acme.conf.LE_STAGING = true))
    expect(original).toBe(OWN_CA)
    expect(draft.DIRECTORY_URL).toBe(LE_STAGING_DIRECTORY)
    // Untouched, nothing is stored; another directory or authority switches the test mode off.
    expect(patch(OWN_CA)).toBeNull()
    expect(patch(OWN_CA, { DIRECTORY_URL: 'https://acme.corp.example/dir' })).toEqual({
      LE_STAGING: false,
      DIRECTORY_URL: 'https://acme.corp.example/dir',
    })
    expect(patch('letsencrypt')).toEqual({ LE_STAGING: false })
  })

  it('keeps hidden fields as they are: nothing is cleared by a choice', () => {
    const { patch } = setup((acme) => {
      acme.stored.DIRECTORY_URL = 'https://acme.corp.example/dir'
      acme.stored.ACME_EAB_KID = 'kid-1'
    })
    expect(patch('letsencrypt')).toEqual({ DIRECTORY_URL: '' })
  })
})

describe('fields shown and required', () => {
  const draft = (change: ServiceDraft = {}) => ({ ...setup().draft, ...change })

  it("shows neither directory, binding nor CA certificate for Let's Encrypt over HTTP", () => {
    expect(shownFields('letsencrypt', authorities, draft())).toEqual({
      directory: false,
      binding: false,
      bindingRequired: false,
      caCertificate: false,
      test: false,
      website: 'https://letsencrypt.org',
      http: true,
      dns: false,
    })
    expect([...requiredSettings('letsencrypt', authorities, draft())]).toEqual([])
  })

  it('asks an own ACME service for its directory and offers binding and a CA certificate', () => {
    expect(shownFields(OWN_CA, authorities, draft())).toMatchObject({
      directory: true,
      binding: true,
      bindingRequired: false,
      caCertificate: true,
      test: false,
      website: null,
    })
    expect([...requiredSettings(OWN_CA, authorities, draft())]).toEqual(['DIRECTORY_URL'])
    expect(
      shownFields(OWN_CA, authorities, draft({ DIRECTORY_URL: ` ${LE_STAGING_DIRECTORY} ` })).test,
    ).toBe(true)
  })

  it('requires the binding keys of an authority that needs them and warns about test ones', () => {
    expect(shownFields('example-ca', authorities, draft())).toMatchObject({
      directory: false,
      binding: true,
      bindingRequired: true,
      caCertificate: false,
      website: 'https://ca.example/eab',
    })
    expect([...requiredSettings('example-ca', authorities, draft())]).toEqual([
      'ACME_EAB_KID',
      'ACME_EAB_HMAC_KEY',
    ])
    expect(shownFields('example-test', authorities, draft())).toMatchObject({
      binding: true,
      bindingRequired: false,
      test: true,
    })
  })

  it('swaps the HTTP switches for the DNS provider with DNS validation', () => {
    const dns = draft({ ACME_DNS_CHALLENGE: true })
    expect(shownFields('letsencrypt', authorities, dns)).toMatchObject({ http: false, dns: true })
    expect([...requiredSettings('letsencrypt', authorities, dns)]).toEqual(['ACME_DNS_PROVIDER'])
  })
})

describe('what a save and the stored values mean', () => {
  it('says what the changes cause', () => {
    expect(summaryOf(null)).toEqual({ count: 0, names: false, authority: false, keyType: false })
    expect(
      summaryOf({ values: { ADDITIONAL_SAN: ['a.example'], ACME_ACCOUNT_EMAIL: 'a@b.example' } }),
    ).toEqual({ count: 2, names: true, authority: false, keyType: false })
    expect(summaryOf({ values: { LE_STAGING: false, ACME_KEY_TYPE: 'ecdsa' } })).toEqual({
      count: 2,
      names: false,
      authority: true,
      keyType: true,
    })
  })

  it('lists where values come from and which ones the service has not taken over', () => {
    const { settings } = setup((acme) => {
      acme.stored.ACME_ACCOUNT_EMAIL = 'a@b.example'
      acme.stored.LE_STAGING = true
      acme.stored.DIRECTORY_URL = ''
      acme.global.SKIP_IP_CHECK = true
      acme.pending = ['ACME_ACCOUNT_EMAIL']
    })
    expect(overridesOf(settings)).toEqual({
      stored: ['LE_STAGING', 'DIRECTORY_URL', 'ACME_ACCOUNT_EMAIL'],
      global: ['SKIP_IP_CHECK'],
      pending: ['ACME_ACCOUNT_EMAIL'],
    })
  })

  it('names a setting by the label of its field', () => {
    expect(settingLabelKey('LE_STAGING')).toBe('acme.ca_choice')
    expect(settingLabelKey('DIRECTORY_URL')).toBe('acme.ca_choice')
    expect(settingLabelKey('ACME_DNS_CREDENTIALS')).toBe('acme.dns_credentials')
    expect(settingLabelKey('ADDITIONAL_SAN')).toBe('acme.additional_san')
    expect(settingLabelKey('SOME_NEW_SETTING')).toBeNull()
  })
})

describe('certificates', () => {
  const certificate = (
    over: Partial<AcmeStatus['certificates'][number]['certificates'][number]>,
  ) => ({
    keyType: 'rsa' as const,
    notAfter: new Date(NOW + 30 * DAY).toISOString(),
    renewAt: null,
    issuer: "C=US, O=Let's Encrypt, CN=R11",
    acmeServerUrl: LETS_ENCRYPT_DIRECTORY,
    ...over,
  })
  const status = (certificates: AcmeStatus['certificates']): AcmeStatus => ({
    ...acmeService(NOW).acme!,
    certificates,
  })

  it('lists the server certificate first, then the folders by name', () => {
    const rows = certificateRows(
      status([
        { name: 'example10.org', domains: ['a'], server: false, certificates: [certificate({})] },
        { name: 'example2.org', domains: ['a', 'b'], server: false, certificates: [] },
        { name: 'mail.example.org', domains: ['m'], server: true, certificates: [certificate({})] },
      ]),
    )
    expect(rows.map((row) => [row.name, row.count])).toEqual([
      ['mail.example.org', 1],
      ['example2.org', 2],
      ['example10.org', 1],
    ])
    expect(rows[1]).toMatchObject({
      keyTypes: [],
      expires: null,
      issuer: '',
      otherAuthority: false,
    })
  })

  it('shows the earliest end, the issuers once and a certificate of another authority', () => {
    const [row] = certificateRows(
      status([
        {
          name: 'mail.example.org',
          domains: ['mail.example.org'],
          server: true,
          certificates: [
            certificate({ keyType: 'ecdsa', notAfter: new Date(NOW + 50 * DAY).toISOString() }),
            certificate({
              notAfter: new Date(NOW + 20 * DAY).toISOString(),
              renewAt: new Date(NOW - DAY).toISOString(),
              acmeServerUrl: 'https://acme.ca.example/directory',
            }),
            certificate({ issuer: 'CN=Other CA', acmeServerUrl: null }),
          ],
        },
      ]),
    )
    expect(row).toMatchObject({
      keyTypes: ['ecdsa', 'rsa', 'rsa'],
      issuer: "Let's Encrypt (R11), Other CA",
      otherAuthority: true,
    })
    expect(row!.expires?.notAfter).toBe(new Date(NOW + 20 * DAY).toISOString())
  })

  it('has nothing to list without a status', () => {
    expect(certificateRows(null)).toEqual([])
  })

  it.each([
    ["C=US, O=Let's Encrypt, CN=R11", "Let's Encrypt (R11)"],
    ['CN=Example Root', 'Example Root'],
    ['C=AT, O=Example Trust', 'Example Trust'],
    ['C=AT', '-'],
    [null, '-'],
  ])('shortens the issuer %s', (dn, name) => {
    expect(issuerName(dn)).toBe(name)
  })

  it.each([
    [NOW + 30 * DAY + 1000, 30, 'success'],
    [NOW + 20 * DAY + 1000, 20, 'warning'],
    [NOW + 6 * DAY + 1000, 6, 'danger'],
    [NOW + 1000, 0, 'danger'],
    [NOW - 1000, -1, 'danger'],
  ])('counts the days left until %d', (end, days, tone) => {
    expect(expiryOf(new Date(end).toISOString(), NOW)).toEqual({ days, tone })
  })
})

describe('the key type and DANE', () => {
  const acme = (records: string[], served: 'rsa' | 'ecdsa' = 'rsa'): AcmeStatus => {
    const status = structuredClone(acmeService(NOW).acme!)
    status.tlsa.records = records
    status.certificates[0]!.certificates[0]!.keyType = served
    return status
  }
  const keys = acmeService(NOW).acme!.tlsa.keys

  it('warns before a switch to a key whose record is not published while records are', () => {
    expect(tlsaRecordMissing(acme([keys.rsa!]), 'ecdsa')).toBe(true)
  })

  it('does not warn without published records, with both records, or without a switch', () => {
    expect(tlsaRecordMissing(acme([]), 'ecdsa')).toBe(false)
    expect(tlsaRecordMissing(acme([keys.rsa!, keys.ecdsa!]), 'ecdsa')).toBe(false)
    expect(tlsaRecordMissing(acme([keys.rsa!]), 'rsa')).toBe(false)
    expect(tlsaRecordMissing(null, 'ecdsa')).toBe(false)
    expect(tlsaRecordMissing(acme([keys.rsa!]), '')).toBe(false)
  })
})
