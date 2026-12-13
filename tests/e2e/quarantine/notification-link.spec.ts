// The release and delete links of a quarantine notification e-mail (legacy `qhandler.php`,
// `/qhandler/<action>/<secret>` at the origin's root). The outer proxy answers a link's GET with
// the app's entry page (mailcow-rest-v2 `deploy/nginx/site.restv2.custom`); the route below stands
// in for it. Opening a link must only preview: mail clients and link scanners open links on their
// own, so nothing is released or deleted before the visitor confirms. The secret leaves the address
// at once and travels only in the bodies of the two operations.
import type { Page, Request } from '@playwright/test'

import { quarantineLinkToken } from '../../mocks/factories/quarantine-item'
import { expect, test } from '../fixtures/test'

/** The link of one of alice's items (`mockQuarantineItem` derives the queue ID from the ID). */
const tokenOf = (id: number) =>
  quarantineLinkToken({ id, queueId: `Q${id.toString(16).toUpperCase().padStart(10, '0')}` })
const linkOf = (action: 'release' | 'delete', id: number) => `/qhandler/${action}/${tokenOf(id)}`

/** The outer proxy: a link's GET gets the app's entry page, whatever the secret. */
async function serveLinks(page: Page) {
  await page.route(/\/qhandler\/(?:release|delete)\/[a-f0-9]{64}\/?$/, async (route) => {
    await route.fulfill({ response: await page.request.get('index.html') })
  })
}

/** Records the test's requests, so that the secret can be searched for in all of them. */
function record(page: Page): Request[] {
  const requests: Request[] = []
  page.on('request', (request) => requests.push(request))
  return requests
}

test('opening a release link only previews; confirming releases once', async ({
  page,
  mockApi,
  expectAccessible,
  expectNoHorizontalScroll,
}) => {
  await mockApi.use('quarantine-notification-link')
  await serveLinks(page)
  const requests = record(page)
  const token = tokenOf(4)

  await page.goto(linkOf('release', 4))
  await expect(page.getByRole('heading', { level: 1, name: 'Release' })).toBeVisible()
  await expect(page).toHaveURL(/\/ng\/quarantine\/notification$/)
  await expect(page.locator('[data-field="subject"]')).toHaveText('Greylisted')
  await expect(page.locator('[data-recipient-source="envelope"]')).toHaveText(
    'alice@example.org (SMTP)',
  )
  await expect(page.locator('[data-link-hint]')).toContainText('delivered')
  await expectAccessible()
  await expectNoHorizontalScroll()

  // Nothing but the preview happened, and the secret is nowhere but in its body.
  expect(await mockApi.countRequests('previewQuarantineLink')).toBe(1)
  expect(await mockApi.countRequests('confirmQuarantineLink')).toBe(0)
  expect(JSON.stringify(await page.evaluate(() => history.state))).not.toContain(token)
  expect(await page.content()).not.toContain(token)
  for (const request of requests) {
    const headers = await request.allHeaders()
    expect(headers.referer ?? '', request.url()).not.toContain(token)
    if (!request.isNavigationRequest()) expect(request.url()).not.toContain(token)
  }

  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(page.locator('[data-link-done]')).toHaveText(
    'Request successfully sent to the system. You can now close the window.',
  )
  await expect(page.getByRole('button', { name: 'Confirm' })).toHaveCount(0)
  expect(await mockApi.countRequests('confirmQuarantineLink')).toBe(1)
  await expectAccessible()

  // The link is forgotten: a reload of the page's address asks the server nothing.
  const mark = await mockApi.mark()
  await page.reload()
  await expect(page.locator('[data-link-unavailable]')).toBeVisible()
  expect(await mockApi.countRequests('previewQuarantineLink', mark)).toBe(0)
  expect(await mockApi.countRequests('confirmQuarantineLink', mark)).toBe(0)

  // A link works once.
  await page.goto(linkOf('release', 4))
  await expect(page.locator('[data-link-unavailable]')).toBeVisible()
  expect(await mockApi.countRequests('confirmQuarantineLink')).toBe(1)
})

test('a delete link asks before it deletes, also with a trailing slash', async ({
  page,
  mockApi,
}) => {
  await mockApi.use('quarantine-notification-link')
  await serveLinks(page)

  await page.goto(`${linkOf('delete', 5)}/`)
  await expect(page.getByRole('heading', { level: 1, name: 'Remove' })).toBeVisible()
  await expect(page).toHaveURL(/\/ng\/quarantine\/notification$/)
  await expect(page.locator('[data-link-hint]')).toHaveText(
    'The message will be permanently deleted.',
  )
  expect(await mockApi.countRequests('confirmQuarantineLink')).toBe(0)

  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(page.locator('[data-link-done]')).toBeVisible()
  const sent = (await mockApi.requests()).filter(
    (request) => request.operationId === 'confirmQuarantineLink',
  )
  expect(sent).toHaveLength(1)
  expect(sent[0]!.body).toEqual({ action: 'delete', token: '[redacted]' })
})

test('an unknown link is unavailable and offers no confirmation', async ({
  page,
  mockApi,
  expectAccessible,
}) => {
  await mockApi.use('quarantine-notification-link')
  await serveLinks(page)

  await page.goto(`/qhandler/release/${'0'.repeat(64)}`)
  await expect(page.locator('[data-link-unavailable]')).toContainText(
    'invalid or no longer available',
  )
  await expect(page).toHaveURL(/\/ng\/quarantine\/notification$/)
  await expect(page.getByRole('button', { name: 'Confirm' })).toHaveCount(0)
  expect(await mockApi.countRequests('confirmQuarantineLink')).toBe(0)
  await expectAccessible()
})

test('a refused release and a busy item keep the message and can be confirmed again', async ({
  page,
  mockApi,
}) => {
  await mockApi.use('quarantine-notification-link')
  await serveLinks(page)

  // Item 2: the mail server refuses the release.
  await page.goto(linkOf('release', 2))
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(page.locator('[data-link-refused]')).toContainText('refused')
  await expect(page.locator('[data-link-done]')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Confirm' })).toBeEnabled()

  // Item 1: another request is processing it, once.
  await page.goto(linkOf('delete', 1))
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(page.locator('[data-link-busy]')).toBeVisible()
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(page.locator('[data-link-done]')).toBeVisible()
})

test('a signed-in account uses a link like anyone else', async ({ page, mockApi }) => {
  await mockApi.use('quarantine-mailbox-user')
  await serveLinks(page)

  await page.goto(linkOf('delete', 7))
  await expect(page.getByRole('heading', { level: 1, name: 'Remove' })).toBeVisible()
  await expect(page).toHaveURL(/\/ng\/quarantine\/notification$/)
  expect(await mockApi.countRequests('deleteQuarantineItem')).toBe(0)
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(page.locator('[data-link-done]')).toBeVisible()
  expect(await mockApi.countRequests('confirmQuarantineLink')).toBe(1)
})
