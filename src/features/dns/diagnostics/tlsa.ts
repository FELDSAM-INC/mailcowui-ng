// The key of a TLSA check (feature 015), as mailcow's DNS check tags it since 2026-12: "Active"
// for the record of the key the server presents and "For switching" for the record of the ACME
// client's other key, each followed by the key type in brackets when the API knows it.
import type { DnsCheckTlsa } from '@/api'
import { hasMessage, text } from '@/i18n'

/** The classic page writes the ACME client's key types in capitals. */
const KEY_TYPES: Readonly<Record<string, string>> = { rsa: 'RSA', ecdsa: 'ECDSA' }

/** A key type for display; a type of a later release is shown as the API gives it. */
export function keyTypeName(keyType: string): string {
  return KEY_TYPES[keyType] ?? keyType
}

/** "Active (ECDSA)", "For switching (RSA)", or the role alone without a known key type. */
export function tlsaTag(tlsa: DnsCheckTlsa): string {
  const key = `dns.diagnostics.tlsa.${tlsa.role}`
  const role = hasMessage(key) ? text(key) : tlsa.role
  return tlsa.keyType ? `${role} (${keyTypeName(tlsa.keyType)})` : role
}

/** A check's name for its copy buttons: a TLSA record with its tag, so that the names differ. */
export function taggedName(purpose: string, tlsa: DnsCheckTlsa | null): string {
  return tlsa ? `${purpose}, ${tlsaTag(tlsa)}` : purpose
}
