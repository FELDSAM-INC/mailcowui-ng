// A reset link carries a token in the query or fragment. Startup and subsequent navigations
// remove it from browser history and keep it in memory until the reset page reads it once.
import type { RouteLocationNormalizedGeneric, RouteLocationRaw, Router } from 'vue-router'

type ResetLocation = Pick<RouteLocationNormalizedGeneric, 'path' | 'query' | 'hash'>

let held: string | null = null

// PasswordResetTokenCheckRequest.token in the pinned contract.
const MAX_TOKEN_LENGTH = 64

function tokenOf(to: ResetLocation): string | null {
  const query = to.query.token
  if (Object.hasOwn(to.query, 'token')) {
    return typeof query === 'string' && query.length > 0 && query.length <= MAX_TOKEN_LENGTH
      ? query
      : null
  }
  try {
    const hash = /^#token=([^&]+)/.exec(to.hash)?.[1]
    const token = hash ? decodeURIComponent(hash) : null
    return token && token.length <= MAX_TOKEN_LENGTH ? token : null
  } catch {
    return null
  }
}

/** Called on every navigation to the reset route, including query/fragment changes. */
export function captureResetToken(to: ResetLocation): true | RouteLocationRaw {
  if (!Object.hasOwn(to.query, 'token') && !to.hash.startsWith('#token=')) return true
  // Invalid links still lose their token and must never reuse a previously captured value.
  held = tokenOf(to)
  // `force`: a link that differs only by its fragment is otherwise the same location.
  return { path: to.path, query: {}, hash: '', replace: true, force: true }
}

/** Remove credentials from the address even when bootstrap fails or the router never mounts. */
export function captureInitialResetToken(router: Router): void {
  const { history } = router.options
  const to = router.resolve(history.location)
  if (to.name === 'password-reset' && captureResetToken(to) !== true) {
    history.replace(to.path)
  }
}

/** Reads the token once; later calls get null until a new link is opened. */
export function takeResetToken(): string | null {
  const token = held
  held = null
  return token
}
