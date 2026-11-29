// A new sign-in or acting instance owns new private state even for the same username and role.
// Shared by the transport replay guard and the application session protocol. The session reference
// is not an authentication credential and is never persisted separately by the client.
import { hashKey } from '@tanstack/vue-query'
import type { Identity } from './generated/schema'
export function identityKey(identity: Identity | null | undefined): string | null {
  if (!identity) return null
  const scope = identity.scope
  const scopeKey =
    scope?.type === 'domains' ? { ...scope, domains: [...scope.domains].sort() } : scope
  return hashKey([
    identity.username,
    identity.role,
    identity.impersonation?.id,
    identity.sessionId,
    scopeKey,
    identity.permissions,
  ])
}
