// UI 015: System › Configuration › Services › ACME (mailcow 2026-12), on a phone and on a desktop.
// The administrator finds the page where the classic interface has it, sees the certificates,
// switches to DNS validation with access data that is never read back, resets the values to
// mailcow.conf, and meets a stopped acme container. On mailcow 2026-11 nothing of it exists.
import type { Page } from '@playwright/test'

import { isNarrow, openNavigation } from '../../fixtures/flows'
import { observeRequestSecrets } from '../../fixtures/request-secrets'
import { expect, test } from '../../fixtures/test'

const TOKEN = 'Marker-CF-token-7d2e'
const actions = (page: Page) => page.locator('[data-acme-actions]')
const save = (page: Page) => page.getByRole('button', { name: 'Save', exact: true })
const certificate = (page: Page, name: string) => page.locator(`[data-certificate="${name}"]`)

async function expectNowhere(page: Page, marker: string) {
  expect(await page.content()).not.toContain(marker)
  expect(page.url()).not.toContain(marker)
  const stored = await page.evaluate(() =>
    JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage), history.state]),
  )
  expect(stored).not.toContain(marker)
}

test('an administrator opens ACME from Services and moves the validation to DNS', async ({
  page,
  mockApi,
  expectAccessible,
  expectNoHorizontalScroll,
  expectTouchTargets,
}) => {
  const secrets = await observeRequestSecrets(page, [TOKEN])
  await mockApi.use('service-settings-acme')
  await page.goto('operations/dashboard')
  const navigation = await openNavigation(page)
  await navigation.getByRole('link', { name: 'Services', exact: true }).click()
  await expect(page).toHaveURL(/\/system\/services\/acme$/)
  await expect(page.getByRole('heading', { level: 1, name: 'ACME', exact: true })).toBeVisible()
  await expect(page.getByText('Values set here override mailcow.conf.')).toBeVisible()
  await expect(page.locator('[data-acme-page]').getByRole('heading', { level: 2 })).toHaveText([
    'Certificates',
    'Certificate authority',
    'Validation',
    'Names in the certificate',
    'Key',
  ])

  // The certificate of the server, as a card on a phone and a table row on a desktop.
  const server = certificate(page, 'mail.example.org')
  await expect(server).toContainText('60 days left')
  await expect(server).toContainText("Let's Encrypt (R11)")
  if (isNarrow(page)) {
    await server.getByRole('button', { name: 'Details of mail.example.org' }).click()
    await expect(server).toContainText('autodiscover.example.org')
  } else {
    await page.getByRole('button', { name: 'Details of mail.example.org' }).click()
    await expect(page.getByText('autoconfig.example.org')).toBeVisible()
  }
  await expect(page.locator('[data-acme-job]')).toContainText('Last check:')
  await expectNoHorizontalScroll()
  await expectTouchTargets()
  await expectAccessible()

  // Let's Encrypt over HTTP: nothing to save yet, and no field of an own ACME service.
  await expect(page.getByLabel('Provider', { exact: true })).toHaveValue('letsencrypt')
  await expect(page.getByLabel('Directory URL')).toHaveCount(0)
  await expect(save(page)).toBeDisabled()
  await expect(page.getByRole('switch', { name: 'Skip IP check' })).toBeVisible()

  // DNS validation needs a provider; its fields are those the acme container publishes.
  await page.getByRole('radio', { name: 'DNS', exact: true }).click()
  await expect(page.getByRole('switch', { name: 'Skip IP check' })).toHaveCount(0)
  await save(page).click()
  const provider = page.getByLabel('DNS provider')
  await expect(provider).toHaveAttribute('aria-invalid', 'true')
  await expect(provider).toBeFocused()
  await provider.selectOption({ label: 'CloudFlare' })
  const token = page.getByLabel('CF_Token', { exact: true })
  await expect(token).toHaveAttribute('type', 'password')
  await expect(page.getByLabel('CF_Email', { exact: true })).toHaveAttribute('type', 'text')
  await token.fill(TOKEN)
  await page.getByLabel('CF_Zone_ID', { exact: true }).fill('zone-1')
  await expect(page.locator('[data-acme-changes]')).toContainText('3 changes.')
  await expectNoHorizontalScroll()
  await expectAccessible()
  await save(page).click()
  await expect(actions(page).getByText('Settings saved', { exact: true })).toBeVisible()

  // Sent once, stored as names only, and gone from the page.
  expect(await secrets()).toEqual([
    { method: 'PATCH', path: '/api/v2/settings/services/acme', marker: 0 },
  ])
  const write = (await mockApi.requests()).find((r) => r.operationId === 'updateServiceSettings')!
  expect(write.headers['if-match']).toBe('"service-acme-1"')
  expect(write.body).toEqual({
    values: {
      ACME_DNS_CHALLENGE: true,
      ACME_DNS_PROVIDER: 'dns_cf',
      ACME_DNS_CREDENTIALS: '[redacted]',
    },
  })
  expect(JSON.stringify(await mockApi.requests())).not.toContain(TOKEN)
  await expect(token).toHaveValue('')
  await expect(page.locator('#acme-ACME_DNS_CREDENTIALS-CF_Token-description')).toHaveText(
    'set, enter a new value to replace it',
  )
  await expect(page.locator('[data-acme-credentials-state]')).toContainText(
    'Saved in the UI: CF_Token, CF_Zone_ID',
  )
  await expectNowhere(page, TOKEN)
  await expect(page.locator('[data-acme-changes]')).toContainText('Set in the UI: Method')
  await expectAccessible()

  // The values survive a reload; the access data is still only "set".
  await page.reload()
  await expect(page.getByRole('radio', { name: 'DNS', exact: true })).toBeChecked()
  await expect(page.getByLabel('DNS provider')).toHaveValue('dns_cf')
  await expect(page.getByLabel('CF_Token', { exact: true })).toHaveValue('')
  await expectNowhere(page, TOKEN)
})

test('"Check now" starts the check, and "Reset to mailcow.conf" asks first', async ({
  page,
  mockApi,
  expectAccessible,
}) => {
  await mockApi.use('service-settings-acme-dns')
  await page.goto('system/services/acme')
  await expect(certificate(page, 'example.com')).toContainText('expired')
  await expect(certificate(page, 'example.net')).toContainText(
    'from another certificate authority, replaced on the next check',
  )
  await page.getByRole('button', { name: 'Check now', exact: true }).click()
  await expect(page.getByText('Jobs of the acme container started')).toBeVisible()
  await expect(page.locator('[data-acme-job]')).toHaveText('Check running')

  // Switching to a key whose TLSA record is not published would break DANE.
  await page.getByRole('radio', { name: 'ECDSA', exact: true }).click()
  await expect(page.locator('[data-acme-tlsa]')).toHaveText(
    'No TLSA record for the ECDSA key. Publish it from the DNS check first, otherwise DANE fails.',
  )
  await expectAccessible()
  await page.getByRole('button', { name: 'Discard', exact: true }).click()
  await expect(page.locator('[data-acme-tlsa]')).toHaveCount(0)

  const reset = page.getByRole('button', { name: 'Reset to mailcow.conf', exact: true })
  await reset.click()
  const dialog = page.getByRole('alertdialog').or(page.getByRole('dialog'))
  await expect(dialog).toContainText('Delete all values set in the UI?')
  await expectAccessible()
  await dialog.getByRole('button', { name: 'Reset to mailcow.conf', exact: true }).click()
  await expect(actions(page).getByText('Settings reset to mailcow.conf')).toBeVisible()
  await expect(page.getByRole('radio', { name: 'HTTP', exact: true })).toBeChecked()
  await expect(page.getByLabel('Contact email')).toHaveValue('postmaster@example.org')
  const write = (await mockApi.requests()).find((r) => r.operationId === 'updateServiceSettings')!
  expect(write.body).toEqual({
    values: {
      ADDITIONAL_SAN: null,
      ENABLE_SSL_SNI: null,
      ACME_DNS_CHALLENGE: null,
      ACME_DNS_PROVIDER: null,
      ACME_ACCOUNT_EMAIL: null,
      // The mock's request log shows nothing under a name that can hold access data.
      ACME_DNS_CREDENTIALS: '[redacted]',
    },
  })
})

test('a stopped acme container is a state: values are stored, a check is refused', async ({
  page,
  mockApi,
  expectAccessible,
  expectNoHorizontalScroll,
}) => {
  await mockApi.use('service-settings-acme-unreachable')
  await page.goto('system/services/acme')
  await expect(page.locator('[data-acme-unreachable]')).toHaveText(
    'The acme container cannot be reached or does not support these settings yet. Saved values apply when it is running again.',
  )
  await expect(page.getByText('No certificates yet.')).toBeVisible()
  await expectNoHorizontalScroll()
  await expectAccessible()
  await page.getByRole('button', { name: 'Check now', exact: true }).click()
  await expect(page.locator('[data-acme-run-refused]')).toContainText(
    'The acme container cannot be reached',
  )
  await page.getByLabel('Contact email').fill('ops@example.org')
  await save(page).click()
  await expect(
    actions(page).getByText('Saved, the acme container applies the values at its next start'),
  ).toBeVisible()
  await expect(actions(page).getByText('Settings saved', { exact: true })).toBeVisible()
  await expectAccessible()
})

test('settings changed in the classic interface meanwhile are kept on "Save again"', async ({
  page,
  mockApi,
}) => {
  await mockApi.use('service-settings-acme')
  await page.goto('system/services/acme')
  await page.getByLabel('Additional names').fill('smtp.example.org, imap.*')
  await mockApi.patch({
    settings: { services: { acme: { revision: 2, stored: { ENABLE_SSL_SNI: true } } } },
  })
  await save(page).click()
  const notice = page.locator('[data-outdated]')
  await expect(notice).toContainText('Certificate per domain (SNI): now saved as Yes')
  await expect(page.getByLabel('Additional names')).toHaveValue('smtp.example.org, imap.*')
  await page.getByRole('button', { name: 'Save again', exact: true }).click()
  await expect(actions(page).getByText('Settings saved', { exact: true })).toBeVisible()
  await expect(page.getByRole('switch', { name: 'Certificate per domain (SNI)' })).toBeChecked()
  const writes = (await mockApi.requests()).filter((r) => r.operationId === 'updateServiceSettings')
  expect(writes.map((r) => [r.status, r.headers['if-match'], r.body])).toEqual([
    [412, '"service-acme-1"', { values: { ADDITIONAL_SAN: ['smtp.example.org', 'imap.*'] } }],
    [200, '"service-acme-2"', { values: { ADDITIONAL_SAN: ['smtp.example.org', 'imap.*'] } }],
  ])
})

test('mailcow 2026-11 has neither the menu entry nor the page', async ({
  page,
  mockApi,
  expectAccessible,
}) => {
  await mockApi.use('service-settings-2026-11')
  await page.goto('operations/dashboard')
  const navigation = await openNavigation(page)
  await expect(navigation.getByRole('link', { name: 'Options', exact: true })).toBeVisible()
  await expect(navigation.getByRole('link', { name: 'Services', exact: true })).toHaveCount(0)
  await page.goto('system/services/acme')
  await expect(page.getByRole('heading', { name: 'Page not found', exact: true })).toBeVisible()
  await expectAccessible()
  for (const operation of [
    'getServiceSettings',
    'getServiceStatus',
    'listAcmeCertificateAuthorities',
  ]) {
    expect(await mockApi.countRequests(operation), operation).toBe(0)
  }
})

for (const scenario of ['settings-domain-admin', 'settings-mailbox-user']) {
  test(`${scenario} cannot open the ACME page or read its capability`, async ({
    page,
    mockApi,
  }) => {
    await mockApi.use(scenario)
    await page.goto('system/services/acme')
    await expect(page.getByRole('heading', { name: 'No access', exact: true })).toBeVisible()
    for (const operation of ['getSettingsCapabilities', 'getServiceSettings', 'getServiceStatus']) {
      expect(await mockApi.countRequests(operation), operation).toBe(0)
    }
  })
}
