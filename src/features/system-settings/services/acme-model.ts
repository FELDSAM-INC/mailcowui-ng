// UI 015: the rules of the classic ACME page that only this service has (`js/site/admin.js`,
// 990-1658; recorded in specs/015-mailcow-2026-12/acme-page.md). The generic form
// (`settings-model.ts`) knows types; this module knows what the ACME settings mean together.
import type {
  AcmeCertificate,
  AcmeCertificateAuthority,
  AcmeStatus,
  ServiceSetting,
  ServiceSettingsPatch,
} from '@/api'
import type { LegacyKey } from '@/i18n'

import type { ServiceDraft } from './settings-model'

/** Let's Encrypt's directory for test certificates, which `LE_STAGING=y` stands for. */
export const LE_STAGING_DIRECTORY = 'https://acme-staging-v02.api.letsencrypt.org/directory'
/** Legacy "Own ACME service": no offered authority, the directory is typed. */
export const OWN_CA = 'custom'

/** The settings behind "Names in the certificate" (legacy `NAMES`). */
const NAME_SETTINGS = [
  'ONLY_MAILCOW_HOSTNAME',
  'AUTODISCOVER_SAN',
  'ADDITIONAL_SAN',
  'ENABLE_SSL_SNI',
]

const find = (settings: readonly ServiceSetting[], name: string) =>
  settings.find((setting) => setting.name === name)

function flag(settings: readonly ServiceSetting[], name: string): boolean {
  const setting = find(settings, name)
  return setting?.type === 'bool' && setting.value === true
}

function text(settings: readonly ServiceSetting[], name: string): string {
  const setting = find(settings, name)
  return setting && 'value' in setting && typeof setting.value === 'string' ? setting.value : ''
}

/** The default authority first, then the others by name, as the classic list. */
export function sortAuthorities(
  authorities: readonly AcmeCertificateAuthority[],
): AcmeCertificateAuthority[] {
  return [...authorities].sort(
    (a, b) =>
      Number(b.isDefault) - Number(a.isDefault) ||
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  )
}

/**
 * The authority the stored settings mean (legacy `caOriginal`): the default one without a
 * directory, the offered one with that directory, else an own ACME service. `LE_STAGING` stands
 * for Let's Encrypt's test directory.
 */
export function originalAuthority(
  settings: readonly ServiceSetting[],
  authorities: readonly AcmeCertificateAuthority[],
): string {
  const directory = flag(settings, 'LE_STAGING')
    ? LE_STAGING_DIRECTORY
    : text(settings, 'DIRECTORY_URL')
  if (directory === '') return authorities.find((item) => item.isDefault)?.id ?? OWN_CA
  return authorities.find((item) => item.directoryUrl === directory)?.id ?? OWN_CA
}

/** What the directory field shows at first: the test directory while `LE_STAGING` is on. */
export function directoryInput(settings: readonly ServiceSetting[]): string {
  return flag(settings, 'LE_STAGING') ? LE_STAGING_DIRECTORY : text(settings, 'DIRECTORY_URL')
}

const typed = (draft: ServiceDraft, name: string) => {
  const value = draft[name]
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * The draft with what the chosen authority stores (legacy `values()`): `LE_STAGING` and
 * `DIRECTORY_URL` have no field of their own while an offered authority is chosen.
 */
export function effectiveDraft(
  draft: ServiceDraft,
  authority: string,
  settings: readonly ServiceSetting[],
  authorities: readonly AcmeCertificateAuthority[],
): ServiceDraft {
  const staging = flag(settings, 'LE_STAGING')
  const directory = text(settings, 'DIRECTORY_URL')
  const result = { ...draft }
  if (authority === originalAuthority(settings, authorities)) {
    result.LE_STAGING = staging
    if (authority !== OWN_CA) result.DIRECTORY_URL = directory
    else if (staging) {
      // The test directory shown for LE_STAGING is not a stored directory.
      if (typed(draft, 'DIRECTORY_URL') === LE_STAGING_DIRECTORY) result.DIRECTORY_URL = directory
      else result.LE_STAGING = false
    }
  } else {
    result.LE_STAGING = false
    const chosen = authorities.find((item) => item.id === authority)
    if (chosen) result.DIRECTORY_URL = chosen.isDefault ? '' : chosen.directoryUrl
  }
  return result
}

export interface ShownFields {
  directory: boolean
  binding: boolean
  bindingRequired: boolean
  caCertificate: boolean
  /** The authority issues test certificates that clients do not trust. */
  test: boolean
  website: string | null
  http: boolean
  dns: boolean
}

/** Which fields the chosen authority and validation method show (legacy `data-show`). */
export function shownFields(
  authority: string,
  authorities: readonly AcmeCertificateAuthority[],
  draft: ServiceDraft,
): ShownFields {
  const chosen = authorities.find((item) => item.id === authority)
  const own = authority === OWN_CA
  const binding = own ? 'optional' : (chosen?.externalAccountBinding ?? 'none')
  const dns = draft.ACME_DNS_CHALLENGE === true
  return {
    directory: own,
    binding: binding !== 'none',
    bindingRequired: binding === 'required',
    caCertificate: own,
    test: chosen?.test === true || (own && typed(draft, 'DIRECTORY_URL') === LE_STAGING_DIRECTORY),
    website: chosen?.websiteUrl ?? null,
    http: !dns,
    dns,
  }
}

/** The settings that need a value now (legacy `requiredSettings` and the DNS provider). */
export function requiredSettings(
  authority: string,
  authorities: readonly AcmeCertificateAuthority[],
  draft: ServiceDraft,
): Set<string> {
  const shown = shownFields(authority, authorities, draft)
  const required = new Set<string>()
  if (shown.directory) required.add('DIRECTORY_URL')
  if (shown.bindingRequired) required.add('ACME_EAB_KID').add('ACME_EAB_HMAC_KEY')
  if (shown.dns) required.add('ACME_DNS_PROVIDER')
  return required
}

export interface ChangeSummary {
  count: number
  /** Certificates with changed names are requested again. */
  names: boolean
  /** Certificates are requested again from the new authority. */
  authority: boolean
  /** Certificates are requested again for the other key. */
  keyType: boolean
}

export function summaryOf(patch: ServiceSettingsPatch | null): ChangeSummary {
  const names = Object.keys(patch?.values ?? {})
  return {
    count: names.length,
    names: names.some((name) => NAME_SETTINGS.includes(name)),
    authority: names.includes('LE_STAGING') || names.includes('DIRECTORY_URL'),
    keyType: names.includes('ACME_KEY_TYPE'),
  }
}

/** Values set in an interface, for all containers, and those the service has not taken over. */
export function overridesOf(settings: readonly ServiceSetting[]) {
  const names = (test: (setting: ServiceSetting) => boolean) =>
    settings.filter(test).map((setting) => setting.name)
  return {
    stored: names((setting) => setting.source === 'interface'),
    global: names((setting) => setting.source === 'global'),
    pending: names((setting) => setting.applied === false),
  }
}

/** Settings whose field has another name than the setting (legacy `LABELS`). */
const LABELS: Readonly<Record<string, LegacyKey>> = {
  LE_STAGING: 'acme.ca_choice',
  DIRECTORY_URL: 'acme.ca_choice',
  ACME_ACCOUNT_EMAIL: 'acme.account_email',
  ACME_DNS_CHALLENGE: 'acme.challenge_choice',
  ACME_DNS_PROVIDER: 'acme.dns_provider',
  ACME_DNS_CREDENTIALS: 'acme.dns_credentials',
  ACME_EAB_KID: 'acme.eab_kid',
  ACME_EAB_HMAC_KEY: 'acme.eab_hmac_key',
  ACME_CA_CERT: 'acme.ca_cert',
  ACME_KEY_TYPE: 'acme.key_type',
  ONLY_MAILCOW_HOSTNAME: 'acme.only_mailcow_hostname',
  AUTODISCOVER_SAN: 'acme.autodiscover_san',
  ADDITIONAL_SAN: 'acme.additional_san',
  ENABLE_SSL_SNI: 'acme.enable_ssl_sni',
  SKIP_IP_CHECK: 'acme.skip_ip_check',
  SKIP_HTTP_VERIFICATION: 'acme.skip_http_verification',
}

/** The classic label of a setting in summaries, null for one the classic page does not know. */
export function settingLabelKey(name: string): LegacyKey | null {
  return LABELS[name] ?? null
}

/** "Organisation (common name)" of a distinguished name, as the classic table shortens it. */
export function issuerName(dn: string | null | undefined): string {
  const part = (key: string) =>
    new RegExp(`(?:^|,\\s*)${key}\\s*=\\s*([^,]+)`).exec(dn ?? '')?.[1]?.trim()
  const organisation = part('O')
  const commonName = part('CN')
  if (organisation && commonName) return `${organisation} (${commonName})`
  return commonName ?? organisation ?? '-'
}

export interface CertificateRow {
  name: string
  server: boolean
  count: number
  domains: string[]
  keyTypes: AcmeCertificate['keyType'][]
  /** The certificate that ends first. */
  expires: AcmeCertificate | null
  issuer: string
  /** From another authority than the one in use: replaced at the next check. */
  otherAuthority: boolean
}

/** One row per certificate folder: the server's first, then by name (legacy `certificateRows`). */
export function certificateRows(acme: AcmeStatus | null | undefined): CertificateRow[] {
  if (!acme) return []
  return [...acme.certificates]
    .sort(
      (a, b) =>
        Number(b.server) - Number(a.server) ||
        a.name.localeCompare(b.name, undefined, { numeric: true }),
    )
    .map((folder) => {
      const certificates = folder.certificates
      const expires = certificates
        .filter((item) => item.notAfter !== null)
        .reduce<AcmeCertificate | null>(
          (first, item) => (first === null || item.notAfter! < first.notAfter! ? item : first),
          null,
        )
      return {
        name: folder.name,
        server: folder.server,
        count: folder.domains.length,
        domains: folder.domains,
        keyTypes: certificates.map((item) => item.keyType),
        expires,
        issuer: [...new Set(certificates.map((item) => issuerName(item.issuer)))].join(', '),
        otherAuthority: certificates.some(
          (item) => item.acmeServerUrl !== null && item.acmeServerUrl !== acme.acmeServerUrl,
        ),
      }
    })
}

/** Whole days until a certificate ends, and how urgent that is (under 7 and under 21 days). */
export function expiryOf(notAfter: string, now: number) {
  const days = Math.floor((new Date(notAfter).getTime() - now) / 86_400_000)
  const tone =
    days < 7 ? ('danger' as const) : days < 21 ? ('warning' as const) : ('success' as const)
  return { days, tone }
}

/**
 * Whether a switch to `keyType` would break DANE: TLSA records are published, the server
 * presents the other key, and the record of the chosen key is not among them.
 */
export function tlsaRecordMissing(acme: AcmeStatus | null | undefined, keyType: string): boolean {
  if (!acme || (keyType !== 'rsa' && keyType !== 'ecdsa')) return false
  const served = acme.certificates.find((folder) => folder.server)?.certificates[0]?.keyType
  const record = acme.tlsa.keys[keyType]
  return (
    served !== undefined &&
    served !== keyType &&
    !!record &&
    acme.tlsa.records.length > 0 &&
    !acme.tlsa.records.includes(record)
  )
}
