import { expect, test } from '../fixtures/test'

test('admin Webmail follows the server setting in the mailbox header and row menu', async ({
  page,
  context,
  mockApi,
}) => {
  await mockApi.use('admin-history')
  const mailbox = 'anna@a.example'
  let enabled = false
  await page.route('**/api/v2/me', async (route) => {
    const response = await route.fetch()
    const result = await response.json()
    result.data.webmailOnBehalfEnabled = enabled
    await route.fulfill({ response, json: result })
  })
  let grants = 0
  await page.route('**/api/v2/mailboxes/*/webmail-sign-in', async (route) => {
    expect(route.request().method()).toBe('POST')
    expect(decodeURIComponent(new URL(route.request().url()).pathname)).toBe(
      '/api/v2/mailboxes/' + mailbox + '/webmail-sign-in',
    )
    grants++
    await route.fulfill({ json: { data: { mailbox, url: '/SOGo/so/' } } })
  })
  await context.route('**/SOGo/so/', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Webmail</title>' }),
  )
  await page.goto('mailboxes/' + mailbox)
  const header = page.locator('article[data-mailbox] header').first()
  await expect(header.getByRole('link', { name: 'Change audit log' })).toBeVisible()
  await expect(header.getByRole('button', { name: 'Webmail' })).toHaveCount(0)
  enabled = true
  await page.reload()
  const detailPopup = page.waitForEvent('popup')
  await header.getByRole('button', { name: 'Webmail' }).click()
  const detail = await detailPopup
  await expect(detail).toHaveURL(/\/SOGo\/so\/$/)
  await detail.close()
  await expect(header.getByRole('link', { name: 'Change audit log' })).toBeVisible()
  await page.goto('mailboxes')
  await page.getByRole('button', { name: 'Actions for ' + mailbox, exact: true }).click()
  const rowPopup = page.waitForEvent('popup')
  await page.getByRole('menuitem', { name: /Webmail/ }).click()
  const row = await rowPopup
  await expect(row).toHaveURL(/\/SOGo\/so\/$/)
  expect(await row.evaluate(() => window.opener === null)).toBe(true)
  expect(grants).toBe(2)
  await row.close()
})
