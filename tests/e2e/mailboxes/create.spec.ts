// UI 003 US2, adding a mailbox (T062) on legacy's "Add mailbox" form: the normalised address, the
// quota of the domain with legacy's badge and warning, templates replacing the values, the password
// generator and policy, legacy's message on the new mailbox's page, errors kept on their fields,
// the domain administrator's gates, the creation report and the list's entry points.
import type { Page } from '@playwright/test'

import { expect, test } from '../fixtures/test'
import { setUnit, sizeField } from '../fixtures/size-field'

const form = (page: Page) => page.locator('[data-mailbox-form]')

async function open(page: Page, domain = 'example.org') {
  await page.goto(`mailboxes/new?domain=${domain}`, { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { level: 1, name: 'Add mailbox' })).toBeVisible()
  await expect(form(page)).toBeVisible()
}

async function fill(page: Page, localPart: string, password = 'Secret-123') {
  await page.getByLabel('Username (left part of an email address)').fill(localPart)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByLabel('Confirmation password (repeat)').fill(password)
}

async function creates(mockApi: {
  requests(): Promise<{ operationId: string | null; body?: unknown }[]>
}) {
  return (await mockApi.requests()).filter((r) => r.operationId === 'createMailbox')
}

test.describe('add mailbox', () => {
  test('US2-AS1 FR-025 FR-067 the local part normalised, created with only the essentials, and legacy’s message', async ({
    page,
    mockApi,
    expectAccessible,
    expectNoHorizontalScroll,
  }) => {
    await mockApi.use('admin-create')
    await open(page)
    await expect(form(page)).toContainText('@example.org')
    await page.getByLabel('Username (left part of an email address)').fill(' Anna.Smith2 ')
    await page.getByRole('button', { name: '(generate)' }).click()
    await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'text')
    await expectAccessible()
    await expectNoHorizontalScroll()
    await page
      .locator('[data-sticky-save]')
      .getByRole('button', { name: 'Add', exact: true })
      .click()
    await expect(page).toHaveURL(/\/ng\/mailboxes\/anna\.smith2@example\.org$/)
    await expect(page.locator('[data-flash="success"]')).toHaveText(
      'Mailbox anna.smith2@example.org has been added',
    )
    const [request] = await creates(mockApi)
    expect(Object.keys(request!.body as object).sort()).toEqual([
      'domain',
      'localPart',
      'password',
      'quota',
      'templateId',
    ])
  })

  test('US2-AS2 the quota of the domain with legacy’s badge; too much is refused on the field', async ({
    page,
    mockApi,
  }) => {
    await mockApi.use('admin-create')
    await open(page)
    // The domain's 5,120 MiB are a round 5 GiB: the field starts in GiB.
    const quota = sizeField(page, 'Quota')
    await expect(page.getByLabel('Quota (GiB)', { exact: true })).toHaveValue('5')
    await expect(form(page)).toContainText('= 5,120 MiB')
    await expect(form(page)).toContainText('max. 5,120 MiB')
    await fill(page, 'big.user')
    // 8 GiB is more than the domain allows; so is the same value typed in MiB.
    await quota.fill('8')
    await setUnit(quota, 'MiB')
    await expect(quota).toHaveValue('8192')
    await page
      .locator('[data-sticky-save]')
      .getByRole('button', { name: 'Add', exact: true })
      .click()
    await expect(quota).toHaveAttribute('aria-invalid', 'true')
    expect(await creates(mockApi)).toHaveLength(0)
  })

  test('US2-AS3 FR-021 another template replaces the values without asking', async ({
    page,
    mockApi,
  }) => {
    await mockApi.use('admin-create')
    await open(page)
    await page.getByLabel('Template').selectOption({ label: 'Small' })
    // The template's 1,024 MiB replace the domain's 5 GiB, still shown in GiB.
    await expect(page.getByLabel('Quota (GiB)', { exact: true })).toHaveValue('1')
    await expect(form(page)).toContainText('= 1,024 MiB')
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
  })

  test('US2-AS7 FR-027 a taken address names the alias on the field and keeps every entry', async ({
    page,
    mockApi,
  }) => {
    await mockApi.use('admin-create')
    await open(page)
    await fill(page, 'anna')
    await page
      .locator('[data-sticky-save]')
      .getByRole('button', { name: 'Add', exact: true })
      .click()
    const field = page.getByLabel('Username (left part of an email address)')
    await expect(field).toHaveAttribute('aria-invalid', 'true')
    await expect(form(page)).toContainText('anna@example.org')
    await expect(page.getByLabel('Password', { exact: true })).toHaveValue('Secret-123')
  })

  test('US2-AS8 a full domain is refused with legacy’s message', async ({ page, mockApi }) => {
    await mockApi.use('admin-create')
    await open(page, 'full.example')
    await fill(page, 'second')
    await page
      .locator('[data-sticky-save]')
      .getByRole('button', { name: 'Add', exact: true })
      .click()
    await expect(form(page).locator('[data-form-error]')).toBeVisible()
  })

  for (const scenario of ['admin-create', 'domain-admin-create-limited']) {
    test(`no quota left: review assigned quotas first and respect permissions (${scenario})`, async ({
      page,
      mockApi,
    }) => {
      await mockApi.use(scenario)
      await open(page, 'nospace.example')
      const notice = form(page).locator('[data-quota-exhausted]')
      await expect(notice.locator('p').first()).toContainText('Lower a mailbox’s quota')
      await expect(notice.getByRole('link', { name: 'Review mailboxes' })).toHaveAttribute(
        'href',
        /mailboxes\?domain=nospace\.example$/,
      )
      const quota = page.getByLabel('Quota (MiB)')
      const add = page
        .locator('[data-sticky-save]')
        .getByRole('button', { name: 'Add', exact: true })
      await expect(quota).toBeDisabled()
      await fill(page, 'new.user')
      if (scenario === 'admin-create') {
        await expect(notice).toContainText('unlimited quota')
        await expect(quota).toHaveValue('0')
        await add.click()
        await expect(page).toHaveURL(/new\.user@nospace\.example$/)
        expect((await creates(mockApi))[0]?.body).toMatchObject({ quota: 0 })
      } else {
        await expect(notice).not.toContainText('unlimited')
        await expect(form(page)).not.toContainText('0 = ∞')
        await expect(quota).toHaveValue('')
        await expect(add).toBeDisabled()
        await form(page).evaluate((node) => (node as HTMLFormElement).requestSubmit())
        expect(await creates(mockApi)).toHaveLength(0)

        // Release half of the assigned quota, then return to the open creation form.
        await mockApi.patch({
          mailboxes: { set: { 'big@nospace.example': { quota: 512 * 1024 ** 2 } } },
        })
        await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
        await expect(notice).toHaveCount(0)
        await expect(quota).toHaveValue('512')
        await expect(add).toBeEnabled()
        await expect(page.getByLabel('Username (left part of an email address)')).toHaveValue(
          'new.user',
        )
        await expect(page.getByLabel('Password', { exact: true })).toHaveValue('Secret-123')
      }
    })
  }

  test('US2-AS4 the strict policy is listed and a generated password meets it', async ({
    page,
    mockApi,
  }) => {
    await mockApi.use('password-policy-strict')
    await open(page)
    await expect(form(page)).toContainText('10')
    await page.getByLabel('Username (left part of an email address)').fill('strict.user')
    await page.getByRole('button', { name: '(generate)' }).click()
    await page
      .locator('[data-sticky-save]')
      .getByRole('button', { name: 'Add', exact: true })
      .click()
    await expect(page).toHaveURL(/strict\.user@example\.org$/)
  })

  test('US2-AS5 a domain administrator without the flags gets the protocols read-only', async ({
    page,
    mockApi,
  }) => {
    await mockApi.use('domain-admin-create-limited')
    await open(page)
    await expect(form(page)).toContainText('Prohibited by ACL')
  })

  test('creation report: a failed follow-up step is reported on the new mailbox', async ({
    page,
    mockApi,
  }) => {
    await mockApi.use('create-report-failures')
    await open(page)
    await fill(page, 'report.user')
    await page
      .locator('[data-sticky-save]')
      .getByRole('button', { name: 'Add', exact: true })
      .click()
    await expect(page.locator('[data-flash="warning"]')).toContainText(
      'its rate limit could not be applied',
    )
  })

  test('US2-AS10 a lost connection keeps the entries and a resubmit works', async ({
    page,
    mockApi,
  }) => {
    await mockApi.use('admin-create')
    await open(page)
    await fill(page, 'retry.user')
    await page.route('**/api/v2/mailboxes', (route) =>
      route.request().method() === 'POST' ? route.abort() : route.continue(),
    )
    await page
      .locator('[data-sticky-save]')
      .getByRole('button', { name: 'Add', exact: true })
      .click()
    await expect(page.getByLabel('Password', { exact: true })).toHaveValue('Secret-123')
    await page.unroute('**/api/v2/mailboxes')
    await page
      .locator('[data-sticky-save]')
      .getByRole('button', { name: 'Add', exact: true })
      .click()
    await expect(page).toHaveURL(/retry\.user@example\.org$/)
  })

  test('FR-020 the list offers "Add mailbox" and an empty scope offers it too', async ({
    page,
    mockApi,
  }) => {
    await mockApi.use('mailboxes-empty-filter')
    await page.goto('mailboxes')
    await expect(page.locator('[data-empty="none"]')).toBeVisible()
    await page.locator('[data-empty="none"]').getByRole('link', { name: 'Add mailbox' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Add mailbox' })).toBeVisible()
  })

  test('FR-066 a double click sends one request', async ({ page, mockApi }) => {
    await mockApi.use('admin-create', { delays: { createMailbox: 800 } })
    await open(page)
    await fill(page, 'double.user')
    await page
      .locator('[data-sticky-save]')
      .getByRole('button', { name: 'Add', exact: true })
      .dblclick()
    await expect(page).toHaveURL(/double\.user@example\.org$/)
    expect(await creates(mockApi)).toHaveLength(1)
  })
})
