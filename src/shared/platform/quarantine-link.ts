// The release and delete links of quarantine notification e-mails (legacy `qhandler.php`). mailcow's
// notifier writes them as `/qhandler/<action>/<secret>` at the origin's root, whichever path the
// app is served at; the outer proxy answers GET with the app's entry page. The secret is the link's
// only credential:
//
//  - it is captured and removed from the address before the router, the bootstrap or any request
//    runs, so it never reaches the history, a referrer, a log or a cache;
//  - it is held in memory until the confirmation page takes it, once;
//  - opening the link only previews. Nothing is released or deleted before the visitor confirms
//    (`src/features/quarantine/pages/QuarantineNotificationLinkPage.vue`).
//
// The capture lives here, outside the quarantine feature, so that the entry module (`main.ts`) does
// not pull the feature into the initial JavaScript.
import { appBasePath } from './app-base'

export interface QuarantineLink {
  action: 'release' | 'delete'
  token: string
}

type LinkWindow = Pick<Window, '__MAILCOW_UI_BASE_PATH__'> & {
  location: Pick<Location, 'pathname'>
  history: Pick<History, 'replaceState'>
}

/** Legacy's address of a link: the action and the 64 hexadecimal characters of its secret. */
const LINK = /^\/qhandler\/(release|delete)\/([a-f0-9]{64})\/?$/

/** The page that confirms a link, below the app's base path. */
export const QUARANTINE_LINK_PATH = 'quarantine/notification'

let held: QuarantineLink | null = null

/**
 * Takes a notification link out of the address. The history entry keeps no state: its previous
 * state belongs to another page, and nothing of the link may stay behind.
 */
export function captureQuarantineLink(target: LinkWindow = window): void {
  const match = LINK.exec(target.location.pathname)
  if (!match) return
  held = { action: match[1] === 'release' ? 'release' : 'delete', token: match[2]! }
  target.history.replaceState(null, '', appBasePath(target) + QUARANTINE_LINK_PATH)
}

/** The captured link, once: a second visit of the page (back, reload) finds none. */
export function takeQuarantineLink(): QuarantineLink | null {
  const link = held
  held = null
  return link
}
