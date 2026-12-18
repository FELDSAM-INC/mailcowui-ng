// Diagnostics results for component tests, built with the mock's contract-valid factory (a check of
// every status, messages of every code with their documented parameters).
import type { DnsCheck, DnsDiagnosticsResult } from '@/api'

import {
  byGroup,
  check,
  checkOfStatus,
  message,
  summarize,
  summarizeStates,
  TLSA_RECORD,
  TLSA_STALE_RECORD,
  TLSA_STANDBY_RECORD,
} from '../../../mocks/factories/dns-diagnostics'

export { check, checkOfStatus, message, TLSA_RECORD, TLSA_STALE_RECORD, TLSA_STANDBY_RECORD }

/** A TLSA check of the SMTP port: the active record of the ECDSA key unless told otherwise. */
export function tlsaCheck(overrides: Parameters<typeof check>[0] = {}): DnsCheck {
  return check({
    id: 'tlsa:25',
    scope: 'server',
    recordName: '_25._tcp.mail.example.org',
    recordType: 'TLSA',
    expected: TLSA_RECORD,
    ...overrides,
  })
}

/** The standby record of the RSA key: optional, not published unless told otherwise. */
export function standbyCheck(overrides: Parameters<typeof check>[0] = {}): DnsCheck {
  return tlsaCheck({
    id: 'tlsa-standby:25-rsa',
    status: 'missing',
    optional: true,
    expected: TLSA_STANDBY_RECORD,
    found: [TLSA_RECORD],
    tlsa: { role: 'standby', keyType: 'rsa', daneFails: false },
    ...overrides,
  })
}

export function diagnosticsResult(
  checks: DnsCheck[],
  overrides: Partial<DnsDiagnosticsResult> = {},
): DnsDiagnosticsResult {
  return {
    name: 'example.org',
    displayName: 'example.org',
    aliasDomain: false,
    targetDomain: null,
    serverHostname: 'mail.example.org',
    publicIpv4: '192.0.2.25',
    publicIpv6: '2001:db8::25',
    suggestedSpfRecord: 'v=spf1 mx a ~all',
    checkedAt: '2026-10-19T08:00:00.000Z',
    serverChecksIncluded: true,
    summary: summarize(checks),
    stateSummary: summarizeStates(checks),
    checks: byGroup(checks),
    notes: [message('propagationDelay')],
    zoneFile: '$ORIGIN example.org.\nexample.org.\tIN\tMX\t10 mail.example.org.\n',
    ...overrides,
  }
}
