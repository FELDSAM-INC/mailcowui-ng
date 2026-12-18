// The UI 010 mock factories (T008): every output passes the contract validator, DKIM record pieces
// join to the value, policy identifiers only grow, and diagnostics summaries match their checks.
import { describe, expect, it } from 'vitest'

import {
  dnsCheckGroupValues,
  dnsCheckMessageCodeValues,
  dnsCheckStateValues,
  dnsCheckStatusValues,
  type DnsDiagnosticsResult,
} from '@/api'

import { contractValidator } from '../../mocks/contract/validator'
import {
  dkimKeyBody,
  dnsEntries,
  incompleteDkimKey,
  mockDkimKey,
  valueParts,
} from '../../mocks/factories/dkim-key'
import { everyFailedOutcome, everyPublicationStatus } from '../../mocks/factories/dkim-publication'
import {
  check,
  checkOfStatus,
  defaultTemplate,
  diagnosticsResult,
  everyMessage,
  groupOf,
  message,
  stateOf,
  summarize,
} from '../../mocks/factories/dns-diagnostics'
import { mockPolicy, nextPolicyId, policyBody } from '../../mocks/factories/mta-sts-policy'
import { createScenarioState } from '../../mocks/scenarios'
import { DNS_PEM_FIXTURES } from '../../mocks/scenarios/dns'
import { findAccount } from '../../mocks/scenarios/state'

const validator = contractValidator()
const schema = (name: string) => `#/components/schemas/${name}`

/** What the API always sends since feature 015, whatever the pinned contract still allows. */
function expectTwentySixTwelve(result: DnsDiagnosticsResult) {
  const counts = Object.fromEntries(dnsCheckStateValues.map((state) => [state, 0]))
  for (const item of result.checks) {
    expect(dnsCheckGroupValues, item.id).toContain(item.group)
    expect(item.state, item.id).toBe(stateOf(item))
    expect(item.tlsa === null, item.id).toBe(item.recordType !== 'TLSA')
    counts[item.state]! += 1
  }
  expect(result.stateSummary).toEqual(counts)
  const order = result.checks.map((item) => dnsCheckGroupValues.indexOf(item.group))
  expect(order).toEqual([...order].sort((a, b) => a - b))
}

describe('UI 010 mock factories', () => {
  it('build contract-valid DKIM entries of every kind and state', () => {
    const state = createScenarioState('dns-admin')
    const admin = findAccount(state, 'admin')!
    const entries = dnsEntries(state, admin)
    expect(entries.map((entry) => entry.kind)).toEqual(
      expect.arrayContaining(['domain', 'aliasDomain', 'none']),
    )
    for (const entry of entries) {
      const body = dkimKeyBody(entry)
      expect(validator.validateSchema(schema('DkimKey'), body), entry.name).toEqual([])
      if (body.key?.record) {
        expect(body.key.record.valueParts.join('')).toBe(body.key.record.value)
        expect(body.key.record.valueParts.every((part) => part.length <= 255)).toBe(true)
      }
    }
    const incomplete = entries.find((entry) => entry.name === 'incomplete.example')!
    expect(dkimKeyBody(incomplete).key).toMatchObject({
      complete: false,
      missingParts: ['publicKey', 'privateKey'],
      record: null,
    })
    expect(dkimKeyBody(entries.find((entry) => entry.name === 'Legacy.Example')!).state).toBe(
      'unused',
    )
  })

  it('give a 4,096-bit key a record split into several pieces', () => {
    const key = mockDkimKey({ size: 4096 })
    const body = dkimKeyBody({
      name: 'example.org',
      displayName: 'example.org',
      kind: 'domain',
      targetDomain: null,
      key,
    })
    expect(body.key?.keyLength).toBe(4096)
    expect(body.key?.record?.valueParts.length).toBeGreaterThan(2)
    expect(valueParts('x'.repeat(600))).toEqual(['x'.repeat(255), 'x'.repeat(255), 'x'.repeat(90)])
  })

  it('build change results with every publication outcome', () => {
    const entry = {
      name: 'example.org',
      displayName: 'example.org',
      kind: 'domain' as const,
      targetDomain: null,
      key: mockDkimKey(),
    }
    for (const outcome of [...everyPublicationStatus(), ...everyFailedOutcome()]) {
      expect(
        validator.validateSchema(schema('DkimKeyChangeResult'), {
          ...dkimKeyBody(entry),
          dnsPublication: outcome,
        }),
      ).toEqual([])
    }
    const incomplete = { ...entry, key: incompleteDkimKey({ selector: 'dkim' }) }
    expect(validator.validateSchema(schema('DkimKey'), dkimKeyBody(incomplete))).toEqual([])
  })

  it('build MTA-STS policies whose identifier strictly increases', () => {
    const state = createScenarioState('dns-base')
    const ids = Array.from({ length: 5 }, () => nextPolicyId(state))
    for (let index = 1; index < ids.length; index += 1) {
      expect(ids[index]! > ids[index - 1]!).toBe(true)
      expect(ids[index]).toMatch(/^[0-9]{14}$/)
    }
    const policy = mockPolicy(state, { mxHosts: ['mail.example.org', '*.example.net'] })
    const body = policyBody(state, 'example.org', policy)
    expect(validator.validateSchema(schema('MtaStsPolicy'), body)).toEqual([])
    expect(body.dnsRecords).toEqual([
      { name: '_mta-sts.example.org', type: 'TXT', value: `v=STSv1;id=${policy.policyId};` },
      { name: 'mta-sts.example.org', type: 'CNAME', value: 'mail.example.org' },
    ])
    expect(body.policyUrl).toBe('https://mta-sts.example.org/.well-known/mta-sts.txt')
  })

  it('build diagnostics results with checks of every status and every message code', () => {
    const state = createScenarioState('dns-admin')
    for (const status of dnsCheckStatusValues) {
      for (const optional of [false, true]) {
        expect(
          validator.validateSchema(schema('DnsCheck'), checkOfStatus(status, optional)),
        ).toEqual([])
      }
    }
    const messages = everyMessage()
    expect(messages.map((item) => item.code)).toEqual([...dnsCheckMessageCodeValues])
    for (const item of messages) {
      expect(validator.validateSchema(schema('DnsCheckMessage'), item)).toEqual([])
    }
    const template = {
      checks: [
        ...defaultTemplate(state, 'example.org').checks,
        check({
          id: 'caa',
          recordType: 'TXT',
          recordName: 'example.org',
          expected: null,
          found: [],
        }),
      ],
      notes: [message('noPublicIpv6')],
    }
    for (const role of ['admin', 'domainAdmin'] as const) {
      const result = diagnosticsResult(state, 'example.org', template, role)
      expect(validator.validateSchema(schema('DnsDiagnosticsResult'), result)).toEqual([])
      expect(result.summary).toEqual(summarize(result.checks))
      expect(result.zoneFile.startsWith('$ORIGIN example.org.\n')).toBe(true)
      expect(result.zoneFile.endsWith('\n')).toBe(true)
      expect(result.zoneFile).not.toContain('\r')
      expect(result.serverChecksIncluded).toBe(role === 'admin')
      expect(result.checks.some((item) => item.scope === 'server')).toBe(role === 'admin')
      expect(result.checks.some((item) => item.group === 'server')).toBe(role === 'admin')
      expectTwentySixTwelve(result)
    }
  })

  it('give every check the group and the state of mailcow 2026-12', () => {
    const state = createScenarioState('dns-admin')
    const byId = Object.fromEntries(
      defaultTemplate(state, 'example.org').checks.map((item) => [item.id, item]),
    )
    expect(
      Object.fromEntries(Object.entries(byId).map(([id, item]) => [id, groupOf(item)])),
    ).toEqual({
      a: 'server',
      'ptr:ipv4': 'server',
      aaaa: 'server',
      'ptr:ipv6': 'server',
      'tlsa:25': 'server',
      'tlsa-standby:25-rsa': 'server',
      mx: 'mailDelivery',
      'tls-rpt': 'mailDelivery',
      spf: 'mailDelivery',
      dmarc: 'mailDelivery',
      'dkim:dkim': 'mailDelivery',
      autodiscover: 'clientSetup',
      'srv:autodiscover': 'clientSetup',
      autoconfig: 'clientSetup',
      'srv:imaps': 'clientSetup',
      'srv:submission': 'clientSetup',
    })
    expect(groupOf(check({ recordName: 'mta-sts.example.org', recordType: 'CNAME' }))).toBe(
      'mailDelivery',
    )
    expect(
      dnsCheckStatusValues.map((status) => [
        status,
        stateOf({ status, optional: false }),
        stateOf({ status, optional: true }),
      ]),
    ).toEqual([
      ['match', 'ok', 'ok'],
      ['mismatch', 'different', 'different'],
      ['missing', 'missing', 'optional'],
      ['lookupFailed', 'notVerified', 'notVerified'],
      ['informational', 'ok', 'ok'],
      ['expectedUnknown', 'notVerified', 'notVerified'],
    ])
    // A check built from another one follows its new status.
    expect(check({ ...byId.mx!, status: 'mismatch', found: ['other.example'] }).state).toBe(
      'different',
    )
    expect(byId['tlsa:25']!.tlsa).toEqual({ role: 'active', keyType: 'ecdsa', daneFails: false })
    expect(byId['tlsa-standby:25-rsa']).toMatchObject({
      optional: true,
      state: 'optional',
      tlsa: { role: 'standby', keyType: 'rsa', daneFails: false },
    })
    expect(byId.mx!.tlsa).toBeNull()
  })

  it('offer the TLSA cases of 2026-12: DANE failing, and no TLSA record at all', () => {
    const state = createScenarioState('dns-diagnostics-tlsa')
    const failing = diagnosticsResult(
      state,
      'example.org',
      state.dns.diagnostics['example.org']!,
      'admin',
    )
    const active = failing.checks.find((item) => item.id === 'tlsa:25')!
    expect(active).toMatchObject({
      status: 'missing',
      optional: false,
      state: 'missing',
      tlsa: { role: 'active', keyType: 'ecdsa', daneFails: true },
    })
    expect(active.found.length).toBeGreaterThan(0)
    expect(active.found).not.toContain(active.expected)
    expect(failing.checks.find((item) => item.id === 'tlsa-standby:25-rsa')).toMatchObject({
      status: 'match',
      state: 'ok',
      tlsa: { role: 'standby', keyType: 'rsa', daneFails: false },
    })
    const unused = diagnosticsResult(
      state,
      'example.net',
      state.dns.diagnostics['example.net']!,
      'admin',
    )
    for (const id of ['tlsa:25', 'tlsa-standby:25-rsa']) {
      expect(unused.checks.find((item) => item.id === id)).toMatchObject({
        status: 'missing',
        optional: true,
        state: 'optional',
        found: [],
      })
    }
    expect(unused.checks.find((item) => item.id === 'tlsa:25')!.tlsa!.daneFails).toBe(false)
  })

  it('summarise every scenario template consistently', () => {
    for (const name of [
      'dns-diagnostics-all-statuses',
      'dns-diagnostics-partial',
      'dns-diagnostics-no-ipv6',
      'dns-diagnostics-alias',
      'dns-diagnostics-markup',
      'dns-diagnostics-tlsa',
    ]) {
      const state = createScenarioState(name)
      for (const [target, template] of Object.entries(state.dns.diagnostics)) {
        const result = diagnosticsResult(state, target, template, 'admin')
        expect(validator.validateSchema(schema('DnsDiagnosticsResult'), result), name).toEqual([])
        expect(result.summary).toEqual(summarize(result.checks))
        expectTwentySixTwelve(result)
      }
    }
    const all = createScenarioState('dns-diagnostics-all-statuses')
    const statuses = new Set(all.dns.diagnostics['example.org']!.checks.map((item) => item.status))
    expect([...statuses].sort()).toEqual([...dnsCheckStatusValues].sort())
  })

  it('offers PEM fixtures for the import tests', () => {
    expect(DNS_PEM_FIXTURES.pkcs8).toContain('-----BEGIN PRIVATE KEY-----')
    expect(DNS_PEM_FIXTURES.pkcs1Crlf).toContain('-----BEGIN RSA PRIVATE KEY-----')
    expect(DNS_PEM_FIXTURES.pkcs1Crlf).toContain('\r\n')
    expect(DNS_PEM_FIXTURES.encrypted).toContain('ENCRYPTED PRIVATE KEY')
    expect(DNS_PEM_FIXTURES.ec).toContain('-----BEGIN PRIVATE KEY-----')
    expect(DNS_PEM_FIXTURES.rsa512).toContain('PRIVATE KEY')
    expect(DNS_PEM_FIXTURES.oversized.length).toBeGreaterThan(17_000)
  })
})
