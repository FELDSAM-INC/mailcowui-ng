// The state of a diagnostics check, as mailcow's DNS check shows it since 2026-12 (feature 015):
// OK, Missing, Different and Optional with mailcow's own texts, and "not verified", which the
// classic page does not have, for a check that could not be made. The API derives the state from
// the status and the `optional` flag and counts the checks per state; the app only presents them.
import {
  dnsCheckStateValues,
  type DnsCheck,
  type DnsCheckState,
  type DnsDiagnosticsResult,
} from '@/api'

export type StateSummary = DnsDiagnosticsResult['stateSummary']

/** A state the app knows; a state of a later release is shown as not verified. */
function known(state: DnsCheckState): DnsCheckState {
  return (dnsCheckStateValues as readonly string[]).includes(state) ? state : 'notVerified'
}

/** The text of a state: mailcow's own through `LEGACY_TEXTS`, the app's for "not verified". */
export function stateLabelKey(state: DnsCheckState): string {
  return `dns.diagnostics.states.${known(state)}`
}

/** The checks the attention filter keeps: missing, different or not verified. */
export function needsLook(check: Pick<DnsCheck, 'state'>): boolean {
  const state = known(check.state)
  return state === 'missing' || state === 'different' || state === 'notVerified'
}

/** No needed record is missing or different (the ones not verified are counted apart). */
export function requiredCorrect(summary: StateSummary): boolean {
  return summary.missing === 0 && summary.different === 0
}

/** The counts of the summary in the classic order, without the states that have no check. */
export function stateCounts(summary: StateSummary): { state: DnsCheckState; count: number }[] {
  return dnsCheckStateValues
    .map((state) => ({ state, count: summary[state] }))
    .filter((item) => item.count > 0)
}

/**
 * Whether the values found are listed ("In DNS"), as the classic page decides: not for a correct
 * record with an exact expected value, which they would only repeat, and never for a standby
 * TLSA record, whose check finds the records of the other keys.
 */
export function showsFound(
  check: Pick<DnsCheck, 'state' | 'expected' | 'found' | 'tlsa'>,
): boolean {
  if (check.found.length === 0 || check.tlsa?.role === 'standby') return false
  return !(check.state === 'ok' && check.expected !== null)
}
