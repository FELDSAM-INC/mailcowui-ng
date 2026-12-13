// The capture of a quarantine notification link (legacy `/qhandler/<action>/<secret>`): the secret
// leaves the address before anything else runs, is held once, and only well-formed links count.
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  captureQuarantineLink,
  QUARANTINE_LINK_PATH,
  takeQuarantineLink,
} from '@/shared/platform/quarantine-link'

const TOKEN = 'a'.repeat(40) + '0123456789abcdef01234567'

function fakeWindow(pathname: string, base: unknown = '/ng/') {
  return {
    __MAILCOW_UI_BASE_PATH__: base,
    location: { pathname },
    history: { replaceState: vi.fn() },
  }
}

afterEach(() => {
  takeQuarantineLink()
})

describe('captureQuarantineLink', () => {
  it.each([
    ['release', '/ng/', `/ng/${QUARANTINE_LINK_PATH}`],
    ['delete', '/ng/', `/ng/${QUARANTINE_LINK_PATH}`],
    ['release', '/', `/${QUARANTINE_LINK_PATH}`],
    ['delete', '/', `/${QUARANTINE_LINK_PATH}`],
  ] as const)('takes a %s link out of the address under %s', (action, base, address) => {
    const target = fakeWindow(`/qhandler/${action}/${TOKEN}`, base)
    captureQuarantineLink(target)
    expect(target.history.replaceState).toHaveBeenCalledExactlyOnceWith(null, '', address)
    expect(JSON.stringify(target.history.replaceState.mock.calls)).not.toContain(TOKEN)
    expect(takeQuarantineLink()).toEqual({ action, token: TOKEN })
  })

  it('accepts the trailing slash mailcow tolerates', () => {
    const target = fakeWindow(`/qhandler/delete/${TOKEN}/`)
    captureQuarantineLink(target)
    expect(takeQuarantineLink()).toEqual({ action: 'delete', token: TOKEN })
  })

  it('hands the link out once', () => {
    captureQuarantineLink(fakeWindow(`/qhandler/release/${TOKEN}`))
    expect(takeQuarantineLink()).not.toBeNull()
    expect(takeQuarantineLink()).toBeNull()
  })

  it.each([
    '/',
    '/ng/quarantine/notification',
    '/qhandler',
    `/qhandler/release/${TOKEN.slice(1)}`,
    `/qhandler/release/${TOKEN}0`,
    `/qhandler/release/${TOKEN.toUpperCase()}`,
    `/qhandler/learn/${TOKEN}`,
    `/qhandler/release/${TOKEN}/more`,
    `/ng/qhandler/release/${TOKEN}`,
    `/qhandler/release/${'g'.repeat(64)}`,
  ])('leaves %s alone', (pathname) => {
    const target = fakeWindow(pathname)
    captureQuarantineLink(target)
    expect(target.history.replaceState).not.toHaveBeenCalled()
    expect(takeQuarantineLink()).toBeNull()
  })
})
