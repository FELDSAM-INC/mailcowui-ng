// UI 015: what the mock knows about the services that publish settings (mailcow 2026-12). The
// ACME service is described as `data/Dockerfiles/acme/mailcow-pm.json` publishes it, with a few of
// the DNS APIs of `data/conf/acme/dns-apis.json`. A secret is held only as "set" and access data
// only as its names: the mock never keeps a value it could give back.
import type {
  AcmeCertificateAuthority,
  AcmeStatus,
  ServiceCredentialField,
  ServiceJob,
  ServiceSetting,
  ServiceSettingChoice,
  ServiceSettingCredentials,
  ServiceSettings,
  ServiceStatus,
} from '@/api'

export type MockSettingValue = boolean | string | string[]

export interface MockSettingDefinition {
  name: string
  type: ServiceSetting['type']
  choices?: ServiceSettingChoice['choices']
  selectedBy?: string | null
  fieldSets?: ServiceSettingCredentials['fieldSets']
}

export interface MockService {
  name: string
  containerName: string
  /** Whether the process manager answers. */
  reachable: boolean
  /** A change is stored, but the service does not confirm that it read it. */
  reloadFails: boolean
  definitions: MockSettingDefinition[]
  /** `mailcow.conf`, as the running container reports it. */
  conf: Record<string, MockSettingValue>
  /** Secrets and access data that `mailcow.conf` sets (never a value). */
  confSecrets: string[]
  /** Stored for all services (scope `global`). */
  global: Record<string, MockSettingValue>
  /** Stored through an interface. */
  stored: Record<string, MockSettingValue>
  /** Stored secrets: name → whether a value is set. */
  storedSecrets: Record<string, boolean>
  /** Stored access data: name → the stored names. */
  storedCredentials: Record<string, string[]>
  /** Settings whose stored state the running service has not taken over. */
  pending: string[]
  revision: number
  startedAt: string
  settingsLoadedAt: string | null
  settingsError: string | null
  statusError: string | null
  jobs: ServiceJob[]
  acme: AcmeStatus | null
}

export interface MockServiceSettings {
  /** False on mailcow 2026-11: every operation answers `409`. */
  supported: boolean
  services: Record<string, MockService>
  authorities: AcmeCertificateAuthority[]
}

export const LETS_ENCRYPT_DIRECTORY = 'https://acme-v02.api.letsencrypt.org/directory'

const DAY = 86_400_000
const iso = (ms: number) => new Date(ms).toISOString()

const field = (name: string, type: ServiceCredentialField['type']): ServiceCredentialField => ({
  name,
  type,
})

/** The order the API returns: ServerCow first, then by name (legacy `DnsProviders::all`). */
export const DNS_APIS: NonNullable<ServiceSettingCredentials['fieldSets']> = [
  {
    selection: 'dns_servercow',
    fields: [field('SERVERCOW_API_Username', 'text'), field('SERVERCOW_API_Password', 'secret')],
  },
  {
    selection: 'dns_acmedns',
    fields: [
      field('ACMEDNS_USERNAME', 'text'),
      field('ACMEDNS_PASSWORD', 'secret'),
      field('ACMEDNS_SUBDOMAIN', 'text'),
      field('ACMEDNS_BASE_URL', 'url'),
    ],
  },
  {
    selection: 'dns_aws',
    fields: [field('AWS_ACCESS_KEY_ID', 'text'), field('AWS_SECRET_ACCESS_KEY', 'secret')],
  },
  {
    selection: 'dns_cf',
    fields: [
      field('CF_Key', 'secret'),
      field('CF_Email', 'text'),
      field('CF_Token', 'secret'),
      field('CF_Account_ID', 'text'),
      field('CF_Zone_ID', 'text'),
    ],
  },
]

const DNS_API_NAMES: Record<string, string> = {
  dns_servercow: 'ServerCow.de',
  dns_acmedns: 'acme-dns Server API',
  dns_aws: 'Amazon AWS Route53 domain API',
  dns_cf: 'CloudFlare',
}

/** The 16 settings of the ACME service, in the order its container publishes them. */
export function acmeDefinitions(): MockSettingDefinition[] {
  return [
    { name: 'ADDITIONAL_SAN', type: 'hosts' },
    { name: 'AUTODISCOVER_SAN', type: 'bool' },
    { name: 'ONLY_MAILCOW_HOSTNAME', type: 'bool' },
    { name: 'ENABLE_SSL_SNI', type: 'bool' },
    {
      name: 'ACME_KEY_TYPE',
      type: 'choice',
      choices: [
        { value: 'ecdsa', label: null },
        { value: 'rsa', label: null },
      ],
    },
    { name: 'SKIP_IP_CHECK', type: 'bool' },
    { name: 'SKIP_HTTP_VERIFICATION', type: 'bool' },
    { name: 'LE_STAGING', type: 'bool' },
    { name: 'DIRECTORY_URL', type: 'url' },
    { name: 'ACME_DNS_CHALLENGE', type: 'bool' },
    {
      name: 'ACME_DNS_PROVIDER',
      type: 'choice',
      choices: DNS_APIS.map((set) => ({
        value: set.selection,
        label: DNS_API_NAMES[set.selection] ?? null,
      })),
    },
    { name: 'ACME_ACCOUNT_EMAIL', type: 'email' },
    { name: 'ACME_EAB_KID', type: 'text' },
    { name: 'ACME_EAB_HMAC_KEY', type: 'secret' },
    { name: 'ACME_CA_CERT', type: 'pem' },
    {
      name: 'ACME_DNS_CREDENTIALS',
      type: 'credentials',
      selectedBy: 'ACME_DNS_PROVIDER',
      fieldSets: structuredClone(DNS_APIS),
    },
  ]
}

export function acmeAuthorities(): AcmeCertificateAuthority[] {
  return [
    {
      id: 'letsencrypt',
      name: "Let's Encrypt",
      directoryUrl: LETS_ENCRYPT_DIRECTORY,
      externalAccountBinding: 'none',
      test: false,
      websiteUrl: 'https://letsencrypt.org',
      isDefault: true,
    },
  ]
}

/** Further authorities an operator may add as files (`AcmeProviders/*.json`). */
export function moreAcmeAuthorities(): AcmeCertificateAuthority[] {
  return [
    ...acmeAuthorities(),
    {
      id: 'example-ca',
      name: 'Example CA',
      directoryUrl: 'https://acme.ca.example/directory',
      externalAccountBinding: 'required',
      test: false,
      websiteUrl: 'https://ca.example/eab',
      isDefault: false,
    },
    {
      id: 'example-test',
      name: 'Example CA (test)',
      directoryUrl: 'https://acme-test.ca.example/directory',
      externalAccountBinding: 'optional',
      test: true,
      websiteUrl: null,
      isDefault: false,
    },
  ]
}

/** A stock mailcow 2026-12: Let's Encrypt, HTTP validation, nothing set through an interface. */
export function acmeService(now: number, overrides: Partial<MockService> = {}): MockService {
  return {
    name: 'acme',
    containerName: 'acme-mailcow',
    reachable: true,
    reloadFails: false,
    definitions: acmeDefinitions(),
    conf: {
      ADDITIONAL_SAN: [],
      AUTODISCOVER_SAN: true,
      ONLY_MAILCOW_HOSTNAME: false,
      ENABLE_SSL_SNI: false,
      SKIP_IP_CHECK: false,
      SKIP_HTTP_VERIFICATION: false,
      LE_STAGING: false,
      DIRECTORY_URL: '',
      ACME_DNS_CHALLENGE: false,
      ACME_ACCOUNT_EMAIL: 'postmaster@example.org',
      ACME_EAB_KID: '',
      ACME_CA_CERT: '',
    },
    confSecrets: [],
    global: {},
    stored: {},
    storedSecrets: {},
    storedCredentials: {},
    pending: [],
    revision: 1,
    startedAt: iso(now - 3 * DAY),
    settingsLoadedAt: iso(now - 3 * DAY),
    settingsError: null,
    statusError: null,
    jobs: [
      {
        name: 'acme',
        state: 'waiting',
        runs: 4,
        lastStartedAt: iso(now - 3_600_000),
        lastEndedAt: iso(now - 3_540_000),
        lastExitCode: 0,
        nextRunAt: iso(now + DAY - 3_540_000),
      },
    ],
    acme: {
      hostname: 'mail.example.org',
      skipLetsEncrypt: false,
      acmeServerUrl: LETS_ENCRYPT_DIRECTORY,
      keyType: 'rsa',
      certificates: [
        {
          name: 'mail.example.org',
          domains: ['mail.example.org', 'autodiscover.example.org', 'autoconfig.example.org'],
          server: true,
          certificates: [
            {
              keyType: 'rsa',
              notAfter: iso(now + 60 * DAY + DAY / 2),
              renewAt: iso(now + 30 * DAY + DAY / 2),
              issuer: "C=US, O=Let's Encrypt, CN=R11",
              acmeServerUrl: LETS_ENCRYPT_DIRECTORY,
            },
          ],
        },
      ],
      tlsa: {
        host: 'mail.example.org',
        records: [],
        keys: { rsa: `3 1 1 ${'a1'.repeat(32)}`, ecdsa: `3 1 1 ${'b2'.repeat(32)}` },
      },
      caCertificates: [],
      dnsCredentials: { file: [], interface: [] },
    },
    ...overrides,
  }
}

function settingOf(service: MockService, definition: MockSettingDefinition): ServiceSetting {
  const { name, type } = definition
  const stored =
    name in service.stored || name in service.storedSecrets || name in service.storedCredentials
  // Without the process manager only what an interface stored is known.
  const reported = service.reachable
  const common = {
    name,
    source: stored
      ? ('interface' as const)
      : !reported
        ? null
        : name in service.global
          ? ('global' as const)
          : name in service.conf || service.confSecrets.includes(name)
            ? ('mailcowConf' as const)
            : null,
    applied: reported ? !service.pending.includes(name) : null,
  }
  const value = stored
    ? service.stored[name]
    : reported
      ? (service.global[name] ?? service.conf[name] ?? null)
      : null
  switch (type) {
    case 'bool':
      return { ...common, type, value: typeof value === 'boolean' ? value : null }
    case 'hosts':
      return { ...common, type, value: Array.isArray(value) ? value : null }
    case 'choice':
      return {
        ...common,
        type,
        value: typeof value === 'string' ? value : null,
        choices: definition.choices ?? [],
      }
    case 'secret':
      return {
        ...common,
        type,
        isSet: stored
          ? service.storedSecrets[name] === true
          : reported && service.confSecrets.includes(name),
      }
    case 'credentials': {
      const names = service.storedCredentials[name] ?? []
      return {
        ...common,
        type,
        isSet: stored ? names.length > 0 : reported && service.confSecrets.includes(name),
        names,
        selectedBy: definition.selectedBy ?? null,
        fieldSets: definition.fieldSets ?? null,
      }
    }
    default:
      return { ...common, type, value: typeof value === 'string' ? value : null }
  }
}

export const serviceEtag = (service: MockService) => `"service-${service.name}-${service.revision}"`

/** The representation `GET /settings/services/{service}` returns. */
export function serviceSettings(service: MockService): ServiceSettings {
  return {
    service: service.name,
    containerName: service.containerName,
    reachable: service.reachable,
    settings: service.definitions.map((definition) => settingOf(service, definition)),
    etag: serviceEtag(service),
  }
}

/** The representation `GET /settings/services/{service}/status` returns. */
export function serviceStatus(service: MockService, now: number): ServiceStatus {
  const base = {
    service: service.name,
    containerName: service.containerName,
    collectedAt: iso(now),
  }
  if (!service.reachable) {
    return {
      ...base,
      reachable: false,
      startedAt: null,
      ready: null,
      settingsLoadedAt: null,
      settingsError: null,
      jobs: [],
      statusError: null,
      acme: null,
    }
  }
  return {
    ...base,
    reachable: true,
    startedAt: service.startedAt,
    ready: service.settingsLoadedAt !== null,
    settingsLoadedAt: service.settingsLoadedAt,
    settingsError: service.settingsError,
    jobs: service.jobs,
    statusError: service.statusError,
    acme: service.statusError ? null : service.acme,
  }
}
