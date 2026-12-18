// UI 015: the form rules every service shares, by setting type. The settings are those the mock
// API returns, so the cases cannot pass on data the contract forbids.
import { describe, expect, it } from 'vitest'

import type { FieldViolation, ServiceSetting, ServiceSettingCredentials } from '@/api'
import {
  buildPatch,
  credentialFields,
  draftFor,
  draftIssues,
  droppedNames,
  parseHosts,
  resetPatch,
  violationIssues,
  type ServiceDraft,
} from '@/features/system-settings/services/settings-model'

import { acmeService, serviceSettings } from '../../../../mocks/factories/service-settings'

const NOW = Date.UTC(2026, 11, 18, 12)

function acme(change: Parameters<typeof acmeService>[1] = {}): ServiceSetting[] {
  return serviceSettings(acmeService(NOW, change)).settings
}
const stored = () =>
  acme({
    stored: { ACME_DNS_CHALLENGE: true, ACME_DNS_PROVIDER: 'dns_cf' },
    storedCredentials: { ACME_DNS_CREDENTIALS: ['CF_Token', 'CF_Zone_ID'] },
    storedSecrets: { ACME_EAB_HMAC_KEY: true },
  })
const credentials = (settings: ServiceSetting[]) =>
  settings.find((item) => item.name === 'ACME_DNS_CREDENTIALS') as ServiceSettingCredentials

describe('drafts', () => {
  it('starts from the known values and never from a secret', () => {
    const draft = draftFor(stored())
    expect(draft).toMatchObject({
      ADDITIONAL_SAN: '',
      AUTODISCOVER_SAN: true,
      ONLY_MAILCOW_HOSTNAME: false,
      ACME_KEY_TYPE: '',
      DIRECTORY_URL: '',
      ACME_DNS_CHALLENGE: true,
      ACME_DNS_PROVIDER: 'dns_cf',
      ACME_ACCOUNT_EMAIL: 'postmaster@example.org',
      ACME_EAB_HMAC_KEY: '',
      ACME_DNS_CREDENTIALS: {},
    })
  })

  it('selects nothing for a choice that the list does not offer and matches letter case', () => {
    expect(draftFor(acme({ conf: { ACME_DNS_PROVIDER: 'dns_local' } })).ACME_DNS_PROVIDER).toBe('')
    expect(draftFor(acme({ conf: { ACME_KEY_TYPE: 'RSA' } })).ACME_KEY_TYPE).toBe('rsa')
  })

  it('shows a value from elsewhere without counting it as a change', () => {
    const settings = acme()
    const shown = { ACME_KEY_TYPE: 'ecdsa' }
    const draft = draftFor(settings, shown)
    expect(draft.ACME_KEY_TYPE).toBe('ecdsa')
    expect(buildPatch(settings, draft, shown)).toBeNull()
    expect(buildPatch(settings, { ...draft, ACME_KEY_TYPE: 'rsa' }, shown)).toEqual({
      values: { ACME_KEY_TYPE: 'rsa' },
    })
  })

  it('reads host names as the classic field takes them', () => {
    expect(parseHosts(' smtp.example.org ,imap.*,, ')).toEqual(['smtp.example.org', 'imap.*'])
    expect(
      draftFor(acme({ stored: { ADDITIONAL_SAN: ['a.example', 'b.*'] } })).ADDITIONAL_SAN,
    ).toBe('a.example, b.*')
  })
})

describe('changes', () => {
  it('sends nothing while nothing changed', () => {
    const settings = stored()
    expect(buildPatch(settings, draftFor(settings))).toBeNull()
  })

  it('sends each changed value in the form of its type and nothing else', () => {
    const settings = acme()
    const draft: ServiceDraft = {
      ...draftFor(settings),
      ADDITIONAL_SAN: 'smtp.example.org, IMAP.*',
      ENABLE_SSL_SNI: true,
      ACME_KEY_TYPE: 'ecdsa',
      DIRECTORY_URL: ' https://acme.example/dir ',
      ACME_ACCOUNT_EMAIL: 'hostmaster@example.org',
      ACME_EAB_KID: 'kid-1',
      ACME_EAB_HMAC_KEY: 'c2VjcmV0LWtleQ',
      ACME_CA_CERT: '-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----\n',
    }
    expect(buildPatch(settings, draft)).toEqual({
      values: {
        ADDITIONAL_SAN: ['smtp.example.org', 'IMAP.*'],
        ENABLE_SSL_SNI: true,
        ACME_KEY_TYPE: 'ecdsa',
        DIRECTORY_URL: 'https://acme.example/dir',
        ACME_ACCOUNT_EMAIL: 'hostmaster@example.org',
        ACME_EAB_KID: 'kid-1',
        ACME_EAB_HMAC_KEY: 'c2VjcmV0LWtleQ',
        ACME_CA_CERT: '-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----',
      },
    })
  })

  it('compares host names as a list, whatever their spacing and letter case', () => {
    const settings = acme({ stored: { ADDITIONAL_SAN: ['smtp.example.org', 'imap.*'] } })
    const draft = { ...draftFor(settings), ADDITIONAL_SAN: 'SMTP.example.org,imap.*' }
    expect(buildPatch(settings, draft)).toBeNull()
    expect(buildPatch(settings, { ...draft, ADDITIONAL_SAN: '' })).toEqual({
      values: { ADDITIONAL_SAN: [] },
    })
  })

  it('keeps a secret and access data that were not typed', () => {
    const settings = stored()
    const draft = { ...draftFor(settings), ACME_ACCOUNT_EMAIL: 'new@example.org' }
    expect(buildPatch(settings, draft)).toEqual({
      values: { ACME_ACCOUNT_EMAIL: 'new@example.org' },
    })
  })

  it('sends the typed access data of the selected entry, in the order of its fields', () => {
    const settings = stored()
    const draft = {
      ...draftFor(settings),
      ACME_DNS_CREDENTIALS: { CF_Zone_ID: ' zone-1 ', CF_Token: 'token-1', CF_Email: '  ' },
    }
    expect(buildPatch(settings, draft)).toEqual({
      values: {
        ACME_DNS_CREDENTIALS: [
          { name: 'CF_Token', value: 'token-1' },
          { name: 'CF_Zone_ID', value: 'zone-1' },
        ],
      },
    })
  })

  it('removes stored access data when another entry is selected and none is typed', () => {
    const settings = stored()
    const draft = { ...draftFor(settings), ACME_DNS_PROVIDER: 'dns_aws' }
    expect(buildPatch(settings, draft)).toEqual({
      values: { ACME_DNS_PROVIDER: 'dns_aws', ACME_DNS_CREDENTIALS: [] },
    })
    // Nothing stored: nothing to remove.
    const fresh = acme({ stored: { ACME_DNS_PROVIDER: 'dns_cf' } })
    expect(buildPatch(fresh, { ...draftFor(fresh), ACME_DNS_PROVIDER: 'dns_aws' })).toEqual({
      values: { ACME_DNS_PROVIDER: 'dns_aws' },
    })
  })

  it('keeps the value of a choice while nothing is selected', () => {
    const settings = acme({ conf: { ACME_DNS_PROVIDER: 'dns_local' } })
    expect(buildPatch(settings, draftFor(settings))).toBeNull()
  })

  it('names what saving removes from the stored access data', () => {
    const setting = credentials(stored())
    expect(droppedNames(setting, [], false)).toEqual([])
    expect(droppedNames(setting, ['CF_Token'], false)).toEqual(['CF_Zone_ID'])
    expect(droppedNames(setting, [], true)).toEqual(['CF_Token', 'CF_Zone_ID'])
  })

  it('resets exactly the values an interface stored', () => {
    expect(resetPatch(acme())).toBeNull()
    expect(resetPatch(stored())).toEqual({
      values: {
        ACME_DNS_CHALLENGE: null,
        ACME_DNS_PROVIDER: null,
        ACME_EAB_HMAC_KEY: null,
        ACME_DNS_CREDENTIALS: null,
      },
    })
  })
})

describe('access data', () => {
  it('offers the fields of the selected entry, none for an unknown one, free lines without sets', () => {
    const setting = credentials(stored())
    expect(credentialFields(setting, 'dns_aws')?.map((field) => field.name)).toEqual([
      'AWS_ACCESS_KEY_ID',
      'AWS_SECRET_ACCESS_KEY',
    ])
    expect(credentialFields(setting, 'dns_local')).toEqual([])
    expect(credentialFields(setting, '')).toEqual([])
    expect(credentialFields({ ...setting, fieldSets: null }, 'anything')).toBeNull()
  })

  it('reads free lines as named values', () => {
    const settings = stored().map((item) =>
      item.type === 'credentials' ? { ...item, fieldSets: null, selectedBy: null } : item,
    )
    const draft = {
      ...draftFor(settings),
      ACME_DNS_CREDENTIALS: '# note\nA_KEY = one\n\nB=two=2\n',
    }
    expect(buildPatch(settings, draft)).toEqual({
      values: {
        ACME_DNS_CREDENTIALS: [
          { name: 'A_KEY', value: 'one' },
          { name: 'B', value: 'two=2' },
        ],
      },
    })
  })
})

describe('checks before sending', () => {
  const issuesOf = (settings: ServiceSetting[], change: ServiceDraft, required: string[] = []) => {
    const draft = { ...draftFor(settings), ...change }
    return draftIssues(settings, draft, buildPatch(settings, draft), new Set(required)).map(
      (issue) => `${issue.path}:${issue.kind}`,
    )
  }

  it('accepts what the types allow', () => {
    expect(
      issuesOf(stored(), {
        ADDITIONAL_SAN: 'smtp.example.org, imap.*, *.example.org',
        DIRECTORY_URL: 'https://acme.example/dir',
        ACME_ACCOUNT_EMAIL: 'a.b+c@example.org',
        ACME_EAB_KID: 'kid:1/2=',
        ACME_EAB_HMAC_KEY: 'abcDEF_+/=-1',
        ACME_CA_CERT: '-----BEGIN CERTIFICATE-----\nAA\n-----END CERTIFICATE-----',
        ACME_DNS_CREDENTIALS: { CF_Token: 'tok', CF_Email: 'me@example.org' },
      }),
    ).toEqual([])
  })

  it('marks every changed value that its type refuses', () => {
    expect(
      issuesOf(stored(), {
        ADDITIONAL_SAN: 'smtp_example.org',
        DIRECTORY_URL: 'http://acme.example/dir',
        ACME_ACCOUNT_EMAIL: 'nobody',
        ACME_EAB_KID: 'kid 1',
        ACME_EAB_HMAC_KEY: 'short',
        ACME_CA_CERT: '-----BEGIN PRIVATE KEY-----',
        ACME_DNS_CREDENTIALS: { CF_Token: "to'ken", CF_Email: 'a b', CF_Zone_ID: '.zone' },
      }),
    ).toEqual([
      'ADDITIONAL_SAN:invalid',
      'DIRECTORY_URL:invalid',
      'ACME_ACCOUNT_EMAIL:invalid',
      'ACME_EAB_KID:invalid',
      'ACME_EAB_HMAC_KEY:invalid',
      'ACME_CA_CERT:invalid',
      'ACME_DNS_CREDENTIALS.CF_Email:invalid',
      'ACME_DNS_CREDENTIALS.CF_Token:invalid',
      'ACME_DNS_CREDENTIALS.CF_Zone_ID:credentialText',
    ])
  })

  it('takes only an https address in a url field of access data', () => {
    const settings = acme({ stored: { ACME_DNS_PROVIDER: 'dns_acmedns' } })
    expect(
      issuesOf(settings, { ACME_DNS_CREDENTIALS: { ACMEDNS_BASE_URL: 'http://dns.example' } }),
    ).toEqual(['ACME_DNS_CREDENTIALS.ACMEDNS_BASE_URL:credentialHttps'])
  })

  it('does not let an address be emptied: it can only be reset', () => {
    expect(issuesOf(acme(), { ACME_ACCOUNT_EMAIL: '' })).toEqual(['ACME_ACCOUNT_EMAIL:invalid'])
  })

  it('leaves values alone that were not changed, whatever they hold', () => {
    const settings = acme({ conf: { ADDITIONAL_SAN: ['odd_name'], ACME_ACCOUNT_EMAIL: 'x' } })
    expect(issuesOf(settings, { ENABLE_SSL_SNI: true })).toEqual([])
  })

  it('asks for what the page requires: text, a choice, and a secret that is not set', () => {
    const required = ['DIRECTORY_URL', 'ACME_EAB_KID', 'ACME_EAB_HMAC_KEY', 'ACME_DNS_PROVIDER']
    expect(issuesOf(acme(), {}, required)).toEqual([
      'DIRECTORY_URL:required',
      'ACME_DNS_PROVIDER:required',
      'ACME_EAB_KID:required',
      'ACME_EAB_HMAC_KEY:required',
    ])
    // A set secret and a value the list does not offer are kept.
    const kept = acme({
      conf: {
        ACME_DNS_PROVIDER: 'dns_local',
        DIRECTORY_URL: 'https://a.example',
        ACME_EAB_KID: 'k',
      },
      storedSecrets: { ACME_EAB_HMAC_KEY: true },
    })
    expect(issuesOf(kept, {}, required)).toEqual([])
  })
})

describe('refusals of the API', () => {
  const violation = (code: string, params?: Record<string, unknown>): FieldViolation[] => [
    { code, message: 'x', params } as FieldViolation,
  ]

  it('puts every bad entry on its field', () => {
    const settings = stored()
    const draft = {
      ...draftFor(settings),
      ACME_DNS_CREDENTIALS: { CF_Token: 'tok', CF_Email: 'me', CF_Zone_ID: 'z' },
    }
    const patch = buildPatch(settings, draft)!
    const issues = violationIssues(
      new Map([
        ['values.ADDITIONAL_SAN.1', violation('invalidFormat', { format: 'serviceHostName' })],
        ['values.DIRECTORY_URL', violation('invalidFormat', { format: 'httpsUrl' })],
        ['values.ACME_KEY_TYPE', violation('notInList', { allowed: ['ecdsa', 'rsa'] })],
        ['values.NO_SUCH_SETTING', violation('unknownField')],
        ['values.ACME_DNS_CREDENTIALS.0.value', violation('invalidFormat', { format: 'httpsUrl' })],
        [
          'values.ACME_DNS_CREDENTIALS.1.value',
          violation('invalidFormat', { format: 'credentialText' }),
        ],
        ['values.ACME_DNS_CREDENTIALS.2.name', violation('notInList', { allowed: ['CF_Key'] })],
        ['values.ACME_EAB_HMAC_KEY', violation('invalidFormat', { format: 'serviceSecret' })],
      ]),
      settings,
      patch,
      draft,
    )
    expect(issues.map((issue) => `${issue.path}:${issue.kind}`)).toEqual([
      'ADDITIONAL_SAN:invalid',
      'DIRECTORY_URL:invalid',
      'ACME_KEY_TYPE:invalid',
      'NO_SUCH_SETTING:unknown',
      'ACME_DNS_CREDENTIALS.CF_Email:credentialHttps',
      'ACME_DNS_CREDENTIALS.CF_Token:credentialText',
      'ACME_DNS_CREDENTIALS.CF_Zone_ID:credentialUnknown',
      'ACME_EAB_HMAC_KEY:invalid',
    ])
    expect(issues[6]).toMatchObject({ field: 'CF_Zone_ID', selection: 'dns_cf' })
  })

  it('keeps a refusal of the whole access data on the setting', () => {
    const settings = stored()
    const draft = { ...draftFor(settings), ACME_DNS_CREDENTIALS: { CF_Token: 'tok' } }
    const issues = violationIssues(
      new Map([['values.ACME_DNS_CREDENTIALS', violation('tooMany', { max: 50 })]]),
      settings,
      buildPatch(settings, draft)!,
      draft,
    )
    expect(issues).toEqual([
      { path: 'ACME_DNS_CREDENTIALS', kind: 'invalid', name: 'ACME_DNS_CREDENTIALS' },
    ])
  })
})
