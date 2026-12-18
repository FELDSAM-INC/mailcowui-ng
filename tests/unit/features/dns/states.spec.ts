// The state of a diagnostics check as mailcow's DNS check shows it since 2026-12 (feature 015):
// the text of each state, the attention filter, "all required records are correct", the counts
// of the summary, and which checks list the values found ("In DNS"), as the classic page decides.
import { describe, expect, it } from 'vitest'

import { dnsCheckStateValues, type DnsCheckState } from '@/api'
import {
  needsLook,
  requiredCorrect,
  showsFound,
  stateCounts,
  stateLabelKey,
} from '@/features/dns/diagnostics/states'
import { keyTypeName } from '@/features/dns/diagnostics/tlsa'
import { text } from '@/i18n'

import {
  check,
  checkOfStatus,
  diagnosticsResult,
  standbyCheck,
  TLSA_STALE_RECORD,
  tlsaCheck,
} from './diagnostics-fixtures'

describe('check states', () => {
  it("names OK, Missing, Different and Optional with mailcow's own texts, and not verified with ours", () => {
    expect(dnsCheckStateValues.map((state) => text(stateLabelKey(state)))).toEqual([
      'OK',
      'Missing',
      'Different',
      'Optional',
      'Not verified',
    ])
  })

  it('shows a state of a later release as not verified', () => {
    expect(stateLabelKey('somethingNew' as DnsCheckState)).toBe(
      'dns.diagnostics.states.notVerified',
    )
    expect(needsLook({ state: 'somethingNew' as DnsCheckState })).toBe(true)
  })

  it('keeps missing, different and not verified checks in the attention filter', () => {
    expect(needsLook(checkOfStatus('missing'))).toBe(true)
    expect(needsLook(checkOfStatus('mismatch'))).toBe(true)
    expect(needsLook(checkOfStatus('lookupFailed'))).toBe(true)
    expect(needsLook(checkOfStatus('expectedUnknown'))).toBe(true)
    expect(needsLook(checkOfStatus('missing', true))).toBe(false)
    expect(needsLook(checkOfStatus('match'))).toBe(false)
    expect(needsLook(checkOfStatus('informational'))).toBe(false)
  })

  it('counts the states of the summary in the classic order, leaving out the empty ones', () => {
    const result = diagnosticsResult([
      checkOfStatus('match'),
      checkOfStatus('informational'),
      checkOfStatus('mismatch'),
      checkOfStatus('missing', true),
      checkOfStatus('lookupFailed'),
    ])
    expect(stateCounts(result.stateSummary)).toEqual([
      { state: 'ok', count: 2 },
      { state: 'different', count: 1 },
      { state: 'optional', count: 1 },
      { state: 'notVerified', count: 1 },
    ])
    expect(requiredCorrect(result.stateSummary)).toBe(false)
    const fine = diagnosticsResult([checkOfStatus('match'), checkOfStatus('missing', true)])
    expect(requiredCorrect(fine.stateSummary)).toBe(true)
    const unverified = diagnosticsResult([checkOfStatus('match'), checkOfStatus('lookupFailed')])
    expect(requiredCorrect(unverified.stateSummary)).toBe(true)
  })
})

describe('the values found ("In DNS")', () => {
  it('are left out for a correct record with an exact value, which they would repeat', () => {
    expect(showsFound(check())).toBe(false)
  })

  it('are listed for a correct record without an exact value', () => {
    expect(showsFound(checkOfStatus('informational'))).toBe(true)
  })

  it('are listed for a different record and left out when nothing was found', () => {
    expect(showsFound(checkOfStatus('mismatch'))).toBe(true)
    expect(showsFound(checkOfStatus('missing'))).toBe(false)
    expect(showsFound(checkOfStatus('missing', true))).toBe(false)
  })

  it('are listed for the active TLSA record only when it is missing among those published', () => {
    expect(showsFound(tlsaCheck())).toBe(false)
    expect(showsFound(tlsaCheck({ status: 'missing', found: [TLSA_STALE_RECORD] }))).toBe(true)
    expect(showsFound(tlsaCheck({ status: 'missing', optional: true, found: [] }))).toBe(false)
  })

  it('are never listed for a standby TLSA record', () => {
    expect(showsFound(standbyCheck())).toBe(false)
    expect(showsFound(standbyCheck({ status: 'match' }))).toBe(false)
  })
})

describe('keyTypeName', () => {
  it("writes the ACME client's key types as the classic page does and others as given", () => {
    expect(keyTypeName('rsa')).toBe('RSA')
    expect(keyTypeName('ecdsa')).toBe('ECDSA')
    expect(keyTypeName('mldsa65')).toBe('mldsa65')
  })
})
