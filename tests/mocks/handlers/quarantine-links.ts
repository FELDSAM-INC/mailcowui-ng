// Notification link handlers (API 006 `previewQuarantineLink`, `confirmQuarantineLink`; legacy
// `qhandler.php`). The secret of a notification e-mail's link is the credential, so both operations
// work signed out and signed in alike, behind the anti-forgery token. The link reaches its item only
// while the recipient is a mailbox with the quarantine permission; otherwise, and for an unknown or
// used link, the answer is 404. The preview changes nothing. A confirmation releases (without
// learning) or deletes the item and writes an audit record without an actor. Its refusals carry no
// mail server answer and name no dependency, unlike the signed-in actions.
import { HttpResponse } from 'msw'

import { requestId, ulid } from '../factories/ids'
import { quarantineLinkToken } from '../factories/quarantine-item'
import type { MockQuarantineItem, ScenarioState } from '../scenarios/state'
import { csrfProblem, http, problem, scenario } from './context'
import { addViolation, validationFailed, type Violations } from './domain-rules'
import { notFound, nowIso } from './quarantine-rules'

type LinkAction = 'release' | 'delete'

const TOKEN = /^[a-f0-9]{64}$/

async function linkOf(request: Request): Promise<{ token: string; action: LinkAction } | Response> {
  const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
  const errors: Violations = {}
  if (body.token === undefined) addViolation(errors, 'token', 'required')
  else if (typeof body.token !== 'string' || !TOKEN.test(body.token)) {
    addViolation(errors, 'token', 'invalidFormat')
  }
  if (body.action === undefined) addViolation(errors, 'action', 'required')
  else if (body.action !== 'release' && body.action !== 'delete') {
    addViolation(errors, 'action', 'notInList', { allowed: ['release', 'delete'] })
  }
  if (Object.keys(errors).length > 0) return validationFailed(errors)
  return { token: body.token as string, action: body.action as LinkAction }
}

/** The link's item, while its recipient is a mailbox with the quarantine permission. */
function linkedItem(state: ScenarioState, token: string): MockQuarantineItem | undefined {
  const item = state.quarantine.items.find((entry) => quarantineLinkToken(entry) === token)
  if (!item || item.inject?.removedElsewhere) return undefined
  const mailbox = state.accounts.find(
    (account) =>
      account.role === 'mailboxUser' && account.username.toLowerCase() === item.recipient,
  )
  return mailbox?.permissions.quarantine ? item : undefined
}

/** The shared start of both operations: the token check, the body and the item. */
async function resolve(
  request: Request,
): Promise<{ state: ScenarioState; item: MockQuarantineItem; action: LinkAction } | Response> {
  const state = scenario()
  const refused = csrfProblem(state, request)
  if (refused) return refused
  const link = await linkOf(request)
  if (link instanceof Response) return link
  const item = linkedItem(state, link.token)
  return item ? { state, item, action: link.action } : notFound()
}

function confirm(state: ScenarioState, item: MockQuarantineItem, action: LinkAction): Response {
  const inject = item.inject ?? {}
  if (inject.busy) {
    const retryAfter = inject.busy.retryAfter ?? 5
    // The other request then finished: the item is gone, or it is available again.
    if (inject.busy.then === 'gone') {
      state.quarantine.items = state.quarantine.items.filter((entry) => entry !== item)
    } else delete item.inject!.busy
    return problem(409, 'quarantine-item-busy', {}, { 'Retry-After': String(retryAfter) })
  }
  if (inject.temporaryFailure) return problem(503, 'temporary-failure', {}, { 'Retry-After': '30' })
  if (action === 'release' && inject.deliveryRefused) {
    return problem(409, 'quarantine-delivery-refused')
  }
  state.quarantine.items = state.quarantine.items.filter((entry) => entry !== item)
  state.auditEvents.push({
    id: ulid(),
    occurredAt: nowIso(state),
    eventType: action === 'release' ? 'quarantineItemRelease' : 'quarantineItemDeletion',
    outcome: 'success',
    actor: { username: null, role: null, apiKeyId: null },
    target: { type: 'quarantineItem', id: String(item.id), name: item.queueId },
    clientAddress: '192.0.2.10',
    userAgent: 'Mozilla/5.0 (mock)',
    authMethod: null,
    failureReason: null,
    requestId: requestId(),
    details: {
      queueId: item.queueId,
      recipient: item.recipient,
      sender: item.sender,
      notificationLink: true,
      ...(action === 'release'
        ? {
            action: 'releaseWithoutLearning',
            steps: { delivery: 'done', learning: 'notRequested', fuzzy: 'notRequested' },
          }
        : {}),
    },
  })
  return new HttpResponse(null, { status: 204 })
}

export const quarantineLinkHandlers = [
  http.post('/quarantine-links/preview', async ({ request, response }) => {
    const found = await resolve(request)
    if (found instanceof Response) return response.untyped(found)
    const { item } = found
    return response(200).json(
      {
        data: {
          subject: item.content?.subject ?? item.subject,
          headerFrom: item.content?.from ?? '',
          sender: item.sender,
          recipients: item.content?.recipients ?? [{ address: item.recipient, source: 'envelope' }],
          score: item.score,
          action: item.action,
          filterAction: item.filterAction,
          symbols: item.symbols,
          fuzzyHashes: item.fuzzyHashes,
        },
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    )
  }),

  http.post('/quarantine-links/confirmation', async ({ request, response }) => {
    const found = await resolve(request)
    if (found instanceof Response) return response.untyped(found)
    return response.untyped(confirm(found.state, found.item, found.action))
  }),
]
