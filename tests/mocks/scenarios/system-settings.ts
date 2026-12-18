import { settingsAuditRecords } from '../factories/settings-audit'
import { mockDomain } from '../factories/domain'
import { assignDomains } from './domains-base'
// UI 013 R30: only data used by implemented settings is seeded; later slices extend this store.
import type {
  IpCheckSetting,
  LegacyApiCorsSettings,
  LicenseStatus,
  GlobalSieveFilter,
  DovecotRestartOutcome,
  PasswordResetNotification,
  SettingsCapabilities,
  QuotaNotificationSettings,
  QuotaNotificationRecipients,
} from '@/api'
import { regexMaps } from '../factories/regex-map'
import type { RspamdRegexMap } from '@/api'

import { settingsCapabilities } from '../factories/settings'
import {
  acmeAuthorities,
  acmeService,
  LETS_ENCRYPT_DIRECTORY,
  moreAcmeAuthorities,
  type MockService,
  type MockServiceSettings,
} from '../factories/service-settings'
import type { ScenarioDefinition } from './index'
import type { ScenarioState } from './state'

export interface SettingsState {
  cors: LegacyApiCorsSettings
  license: LicenseStatus
  licenseResult: LicenseStatus['lastVerification']['result']
  globalFilters: GlobalSieveFilter[]
  missingGlobalFilters: string[]
  globalRestart: DovecotRestartOutcome['outcome']
  restartCount: number
  capabilities: SettingsCapabilities
  ipCheck: IpCheckSetting
  passwordReset: PasswordResetNotification
  quota: QuotaNotificationSettings
  quotaCopies: Record<string, QuotaNotificationRecipients>
  regexMaps: RspamdRegexMap[]
  revision: number
  /** UI 015: the services that publish settings; unsupported (mailcow 2026-11) by default. */
  services: MockServiceSettings
}
export interface SettingsPatch {
  cors?: Partial<LegacyApiCorsSettings>
  license?: Partial<LicenseStatus>
  licenseResult?: LicenseStatus['lastVerification']['result']
  globalFilters?: GlobalSieveFilter[]
  missingGlobalFilters?: string[]
  globalRestart?: DovecotRestartOutcome['outcome']
  regexMaps?: RspamdRegexMap[]
  capabilities?: Partial<SettingsCapabilities>
  ipCheck?: Partial<IpCheckSetting>
  passwordReset?: Partial<PasswordResetNotification>
  quota?: Partial<QuotaNotificationSettings>
  quotaCopies?: Record<string, QuotaNotificationRecipients>
  /** UI 015: merged into the service state; `acme` into the ACME service. */
  services?: Partial<Omit<MockServiceSettings, 'services'>> & { acme?: Partial<MockService> }
}
export function initialSettingsState(): SettingsState {
  return {
    cors: {
      allowedOrigins: [],
      allowedMethods: ['POST', 'GET', 'DELETE', 'PUT'],
      serverOrigin: 'https://mail.example.org',
      etag: '"cors-1"',
    },
    license: {
      guid: 'a'.repeat(64),
      guidValid: true,
      lastVerification: {
        result: 'valid',
        verifiedAt: '2026-10-20T10:00:00Z',
        customerId: 'customer-123',
        serviceId: 'service-456',
        supportLevel: 2,
      },
    },
    licenseResult: 'valid',
    globalFilters: [
      { id: 'prefilter', script: 'keep;\n', etag: '"global-pre-1"' },
      {
        id: 'postfilter',
        script: 'require "fileinto";\nfileinto "Junk";\n',
        etag: '"global-post-1"',
      },
    ],
    missingGlobalFilters: [],
    globalRestart: 'done',
    restartCount: 0,
    capabilities: settingsCapabilities(),
    ipCheck: { enabled: false, etag: '"ip-check-1"' },
    passwordReset: {
      sender: '',
      subject: '',
      textTemplate: '',
      htmlTemplate: '',
      templatesAreDefault: true,
      passwordResetAvailable: false,
      etag: '"password-reset-1"',
    },
    quota: {
      sender: '',
      subject: '',
      htmlTemplate: '',
      senderIsDefault: true,
      subjectIsDefault: true,
      htmlTemplateIsDefault: true,
      etag: '"quota-1"',
    },
    quotaCopies: {
      'example.net': {
        domain: 'example.net',
        recipients: ['retained@example.net'],
        active: true,
        etag: '"copies-net-1"',
      },
    },
    revision: 1,
    regexMaps: regexMaps(),
    services: { supported: false, services: {}, authorities: [] },
  }
}
export function applySettingsPatch(state: ScenarioState, patch: SettingsPatch): void {
  if (patch.cors) Object.assign(state.settings.cors, patch.cors)
  if (patch.license) Object.assign(state.settings.license, patch.license)
  if (patch.licenseResult) state.settings.licenseResult = patch.licenseResult
  if (patch.globalFilters) state.settings.globalFilters = patch.globalFilters
  if (patch.missingGlobalFilters) state.settings.missingGlobalFilters = patch.missingGlobalFilters
  if (patch.globalRestart) state.settings.globalRestart = patch.globalRestart
  if (patch.quota) Object.assign(state.settings.quota, patch.quota)
  if (patch.quotaCopies) Object.assign(state.settings.quotaCopies, patch.quotaCopies)
  if (patch.regexMaps) state.settings.regexMaps = patch.regexMaps
  if (patch.ipCheck) Object.assign(state.settings.ipCheck, patch.ipCheck)
  if (patch.passwordReset) Object.assign(state.settings.passwordReset, patch.passwordReset)
  if (patch.capabilities) Object.assign(state.settings.capabilities, patch.capabilities)
  if (patch.services) {
    const { acme, ...rest } = patch.services
    Object.assign(state.settings.services, rest)
    if (acme && state.settings.services.services.acme) {
      Object.assign(state.settings.services.services.acme, acme)
    }
  }
}

/** mailcow 2026-12: the ACME service publishes its settings and the capability says so. */
function withAcme(change?: (acme: MockService, now: number) => void) {
  return (state: ScenarioState) => {
    const acme = acmeService(state.now())
    change?.(acme, state.now())
    state.settings.capabilities.serviceSettings = true
    state.settings.services = {
      supported: true,
      services: { acme },
      authorities: acmeAuthorities(),
    }
  }
}

export const systemSettingsScenarios: Record<string, ScenarioDefinition> = {
  'audit-settings-records': {
    description: 'Every settings audit kind and representative refusals',
    overrides: { signedInAs: 'admin' },
    setup: (state) => {
      state.auditEvents = settingsAuditRecords(state.now())
    },
  },
  'cors-legacy-bare-host': {
    description: 'Stored legacy CORS origin needs correction',
    overrides: { signedInAs: 'admin', settings: { cors: { allowedOrigins: ['old.example.org'] } } },
  },
  'settings-license-valid': { description: 'A valid license', overrides: { signedInAs: 'admin' } },
  'settings-license-unreachable': {
    description: 'Verification service unreachable',
    overrides: { signedInAs: 'admin', settings: { licenseResult: 'unreachable' } },
  },
  'settings-license-guid-invalid': {
    description: 'GUID marked invalid',
    overrides: {
      signedInAs: 'admin',
      settings: { license: { guid: null, guidValid: false }, licenseResult: 'invalid' },
    },
  },
  'global-sieve-default': {
    description: 'Global Sieve scripts',
    overrides: { signedInAs: 'admin' },
  },
  'global-sieve-restart-fails': {
    description: 'Saved script with failed restart',
    overrides: { signedInAs: 'admin', settings: { globalRestart: 'failed' } },
  },
  'global-sieve-file-missing': {
    description: 'Global post-filter file absent',
    overrides: { signedInAs: 'admin', settings: { missingGlobalFilters: ['postfilter'] } },
  },
  'quota-defaults': {
    setup: setupQuotaDomains,
    description: 'Default quota notifications.',
    overrides: { signedInAs: 'admin' },
  },
  'quota-custom': {
    description: 'Custom quota notification.',
    overrides: {
      signedInAs: 'admin',
      settings: {
        quota: {
          sender: 'support@example.org',
          subject: 'Storage warning',
          htmlTemplate: '<p>{{username}} {{percent}}</p>',
        },
      },
    },
  },
  'quota-copies-example-org': {
    setup: setupQuotaDomains,
    description: 'Domain administrator quota copies.',
    overrides: {
      signedInAs: 'reseller',
      accounts: { reseller: { scope: { type: 'domains', domains: ['example.org'] } } },
    },
  },
  'password-defaults': {
    description: 'The default password policy and reset templates.',
    overrides: { signedInAs: 'admin' },
  },
  'password-reset-available': {
    description: 'Reset is available with the default templates.',
    overrides: {
      signedInAs: 'admin',
      settings: {
        passwordReset: { sender: 'no-reply@example.org', subject: 'Reset your password' },
      },
    },
  },
  'password-reset-custom': {
    description: 'Reset uses custom templates.',
    overrides: {
      signedInAs: 'admin',
      settings: {
        passwordReset: {
          sender: 'no-reply@example.org',
          subject: 'Reset your password',
          textTemplate: 'Reset here: {{link}}',
          htmlTemplate: '<p>Reset here: <a href="{{link}}">{{link}}</a></p>',
        },
      },
    },
  },
  'filter-maps-13': {
    description: 'Thirteen configured maps, including one unavailable map.',
    overrides: { signedInAs: 'admin' },
  },
  'settings-admin-defaults': {
    description: 'System settings with the server defaults.',
    overrides: { signedInAs: 'admin' },
  },
  'settings-domain-admin': {
    description: 'A domain administrator cannot enter system settings.',
    overrides: { signedInAs: 'reseller' },
  },
  'settings-mailbox-user': {
    description: 'A mailbox user cannot enter system settings.',
    overrides: { signedInAs: 'alice@example.org' },
  },
  'settings-capabilities-error': {
    description: 'The settings capabilities fail until the injected failure is removed.',
    overrides: { signedInAs: 'admin', failures: { getSettingsCapabilities: { status: 500 } } },
  },
  'settings-demo-mode': {
    description: 'Branding and IP check changes are disabled on the demonstration server.',
    overrides: { signedInAs: 'admin', settings: { capabilities: { demoMode: true } } },
  },
  'settings-license-disabled': {
    description: 'The operator disabled license verification.',
    overrides: {
      signedInAs: 'admin',
      settings: { capabilities: { licenseVerificationEnabled: false } },
    },
  },
  // UI 015: the ACME page of mailcow 2026-12.
  'service-settings-acme': {
    description: "A stock mailcow 2026-12: Let's Encrypt over HTTP, nothing set in the interface.",
    setup: withAcme(),
    overrides: { signedInAs: 'admin' },
  },
  'service-settings-acme-dns': {
    description:
      'DNS validation through CloudFlare set in the interface, a certificate per domain, TLSA records for the RSA key only and one value the service has not taken over.',
    setup: withAcme((acme, now) => {
      const day = 86_400_000
      Object.assign(acme.stored, {
        ACME_DNS_CHALLENGE: true,
        ACME_DNS_PROVIDER: 'dns_cf',
        ACME_ACCOUNT_EMAIL: 'hostmaster@example.org',
        ADDITIONAL_SAN: ['smtp.example.org', 'imap.*'],
        ENABLE_SSL_SNI: true,
      })
      acme.storedCredentials.ACME_DNS_CREDENTIALS = ['CF_Token', 'CF_Zone_ID']
      acme.global.SKIP_IP_CHECK = true
      acme.pending = ['ADDITIONAL_SAN']
      const status = acme.acme!
      status.dnsCredentials = {
        file: ['CF_Token', 'CF_Account_ID'],
        interface: ['CF_Token', 'CF_Zone_ID'],
      }
      status.tlsa.records = [status.tlsa.keys.rsa!]
      status.certificates.push(
        {
          name: 'example.net',
          domains: ['autodiscover.example.net', 'autoconfig.example.net', 'imap.example.net'],
          server: false,
          certificates: [
            {
              keyType: 'rsa',
              notAfter: new Date(now + 5 * day + day / 2).toISOString(),
              renewAt: new Date(now - 25 * day).toISOString(),
              issuer: 'C=AT, O=Example Trust, CN=Example Issuing CA 2',
              acmeServerUrl: 'https://acme.ca.example/directory',
            },
          ],
        },
        {
          name: 'example.com',
          domains: ['autodiscover.example.com', 'autoconfig.example.com'],
          server: false,
          certificates: [
            {
              keyType: 'ecdsa',
              notAfter: new Date(now - 2 * day).toISOString(),
              renewAt: new Date(now - 32 * day).toISOString(),
              issuer: "C=US, O=Let's Encrypt, CN=E7",
              acmeServerUrl: LETS_ENCRYPT_DIRECTORY,
            },
          ],
        },
      )
      acme.jobs = acme.jobs.map((job) => ({ ...job, lastExitCode: 3 }))
    }),
    overrides: { signedInAs: 'admin' },
  },
  'service-settings-acme-own-ca': {
    description:
      'An ACME service of the company with external account binding and its own CA certificate; further authorities are offered.',
    setup: withAcme((acme, now) => {
      Object.assign(acme.stored, {
        DIRECTORY_URL: 'https://acme.corp.example/directory',
        ACME_EAB_KID: 'kid-2026',
        ACME_CA_CERT: '',
      })
      acme.storedSecrets.ACME_EAB_HMAC_KEY = true
      acme.acme!.acmeServerUrl = 'https://acme.corp.example/directory'
      acme.acme!.caCertificates = [
        {
          subject: 'O=Example Corp, CN=Example Corp Root CA',
          notAfter: new Date(now + 3650 * 86_400_000).toISOString(),
          source: 'file',
        },
      ]
    }),
    overrides: {
      signedInAs: 'admin',
      settings: { services: { authorities: moreAcmeAuthorities() } },
    },
  },
  'service-settings-acme-staging': {
    description: "LE_STAGING=y in mailcow.conf: Let's Encrypt's test certificates.",
    setup: withAcme((acme) => {
      acme.conf.LE_STAGING = true
      acme.acme!.acmeServerUrl = 'https://acme-staging-v02.api.letsencrypt.org/directory'
    }),
    overrides: { signedInAs: 'admin' },
  },
  'service-settings-acme-unreachable': {
    description: 'The acme container is not running: only stored values are known.',
    setup: withAcme((acme) => {
      acme.reachable = false
      acme.stored.ACME_ACCOUNT_EMAIL = 'hostmaster@example.org'
    }),
    overrides: { signedInAs: 'admin' },
  },
  'service-settings-acme-not-applied': {
    description: 'The service stores a change but does not confirm that it read it.',
    setup: withAcme((acme) => {
      acme.reloadFails = true
    }),
    overrides: { signedInAs: 'admin' },
  },
  'service-settings-acme-skipped': {
    description: 'SKIP_LETS_ENCRYPT=y, and the service ignores a stored value.',
    setup: withAcme((acme) => {
      acme.acme!.skipLetsEncrypt = true
      acme.acme!.certificates = []
      acme.settingsError = 'ignored: ADDITIONAL_SAN'
      acme.jobs = acme.jobs.map((job) => ({
        ...job,
        lastExitCode: 4,
        nextRunAt: null,
        state: 'idle',
      }))
    }),
    overrides: { signedInAs: 'admin' },
  },
  'service-settings-not-published': {
    description: 'mailcow 2026-12 whose acme container has not published its settings.',
    setup: (state) => {
      state.settings.capabilities.serviceSettings = true
      state.settings.services = { supported: true, services: {}, authorities: acmeAuthorities() }
    },
    overrides: { signedInAs: 'admin' },
  },
  'service-settings-2026-11': {
    description: 'mailcow 2026-11: no service settings; the operations answer 409.',
    setup: (state) => {
      state.settings.capabilities.serviceSettings = false
    },
    overrides: { signedInAs: 'admin' },
  },
}

function setupQuotaDomains(state: ScenarioState) {
  state.domains = [mockDomain({ name: 'example.org' }), mockDomain({ name: 'example.net' })]
  assignDomains(state, 'reseller', ['example.org'])
}
