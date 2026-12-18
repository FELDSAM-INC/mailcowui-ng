// UI 010 US3, the result of the DNS diagnostics (T053), as mailcow shows it since 2026-12 (feature
// 015): the groups Server, Mail delivery and Client setup, the state of each record as icon and
// text with the count summary, the TLSA records (active, for switching, "DANE fails"), what a
// record has in DNS, guidance and reasons, copy buttons, the filter, the facts of the run, the
// zone file, the layouts, and the edge cases.
import type { Page } from '@playwright/test'

import { expect, test } from '../fixtures/test'
import { FIRST_LOAD, allowClipboard, clipboardText, isNarrow } from './helpers'

/** Opens the diagnostics of a name and waits for the result. */
async function openResult(page: Page, name = 'example.org') {
  await page.goto(`dns/diagnostics/${name}`)
  await expect(page.getByRole('heading', { level: 1, name: 'DNS Records' })).toBeVisible({
    timeout: FIRST_LOAD,
  })
  await expect(page.locator('[data-diagnostics-summary]')).toBeVisible({ timeout: FIRST_LOAD })
}

const checkRow = (page: Page, id: string) => page.locator(`[data-check-id="${id}"]`)
/** The section headings of the result (the navigation has headings of its own). */
const sections = (page: Page) =>
  page.locator('[data-diagnostics]').getByRole('heading', { level: 2 })

test.describe('DNS diagnostics result', () => {
  test('US3-AS1 US3-AS2 FR-059 FR-060 FR-068 the groups and states of 2026-12, in cards and in the classic columns', async ({
    page,
    mockApi,
    expectAccessible,
    expectNoHorizontalScroll,
    expectTouchTargets,
  }) => {
    await mockApi.use('dns-diagnostics-all-statuses')
    await openResult(page)
    await expect(page.getByText('DNS changes can take up to 24 hours to show here.')).toBeVisible()
    await expect(sections(page)).toHaveText([
      'Summary',
      'Server',
      'Mail delivery',
      'Client setup',
      'Zone file',
    ])
    const idsOf = (group: string) =>
      page
        .locator(`[data-check-group="${group}"] [data-check-id]`)
        .evaluateAll((items) => items.map((item) => item.getAttribute('data-check-id')))
    expect(await idsOf('server')).toEqual(['a', 'ptr:ipv4', 'aaaa', 'ptr:ipv6', 'tlsa:25'])
    expect(await idsOf('mailDelivery')).toEqual([
      'mx',
      'mta-sts',
      'mta-sts-record',
      'tls-rpt',
      'spf',
      'dmarc',
      'dkim:dkim',
    ])
    expect(await idsOf('clientSetup')).toEqual([
      'autodiscover',
      'srv:autodiscover',
      'autoconfig',
      'srv:imaps',
      'srv:submission',
    ])
    const mx = checkRow(page, 'mx')
    await expect(mx).toContainText('Mail exchanger')
    await expect(mx.locator('[data-check-state]')).toHaveText('OK')
    // A correct record with an exact value does not repeat it as "In DNS".
    await expect(mx.locator('[data-check-found]')).toHaveCount(0)
    const service = checkRow(page, 'srv:autodiscover')
    await expect(service.locator('[data-check-state]')).toHaveText('Missing')
    await expect(service).toHaveAttribute('data-state', 'missing')
    if (isNarrow(page)) {
      await expect(page.getByRole('list', { name: 'Mail delivery' })).toBeVisible()
      await expect(mx.getByRole('heading', { level: 3, name: 'Mail exchanger' })).toBeVisible()
      await expectTouchTargets()
    } else {
      const table = page.getByRole('table', { name: 'Mail delivery' })
      await expect(table.getByRole('columnheader')).toHaveText([
        'Name',
        'Type',
        'Correct Data',
        'Current State',
      ])
    }
    await expectAccessible()
    await expectNoHorizontalScroll()
  })

  test('the count summary of 2026-12: one count per state, none for a state without a record', async ({
    page,
    mockApi,
  }) => {
    await mockApi.use('dns-diagnostics-all-statuses')
    await openResult(page)
    await expect(page.locator('[data-summary-state]')).toHaveText([
      'OK: 10',
      'Missing: 1',
      'Different: 3',
      'Optional: 1',
      'Not verified: 2',
    ])
    await mockApi.use('dns-admin')
    await openResult(page)
    // A healthy name: the TLS reporting record and the standby TLSA record are not published.
    await expect(page.locator('[data-summary-state]')).toHaveText(['OK: 14', 'Optional: 2'])
  })

  test('US3-AS3 US3-AS4 US3-AS5 optional records, guidance, reasons and the DKIM value', async ({
    page,
    mockApi,
  }) => {
    await mockApi.use('dns-diagnostics-all-statuses')
    await openResult(page)
    const dmarc = checkRow(page, 'dmarc')
    await expect(dmarc.locator('[data-check-state]')).toHaveText('Optional')
    await expect(dmarc).toHaveAttribute('data-state', 'optional')
    await expect(dmarc).toContainText('Publish a DMARC policy for this name.')
    const learnMore = dmarc.getByRole('link', { name: /Learn more/ })
    await expect(learnMore).toHaveAttribute('target', '_blank')
    await expect(learnMore).toHaveAttribute('rel', 'noopener noreferrer')
    const tlsRpt = checkRow(page, 'tls-rpt')
    await expect(tlsRpt.locator('[data-check-state]')).toHaveText('OK')
    await expect(tlsRpt.locator('[data-check-found]')).toHaveText(
      'In DNS: v=TLSRPTv1; rua=mailto:tls@example.org',
    )
    const spf = checkRow(page, 'spf')
    await expect(spf.locator('[data-check-state]')).toHaveText('Different')
    await expect(spf.locator('[data-check-found]')).toHaveText('In DNS: v=spf1 -all')
    await expect(spf).toContainText(
      'does not authorise the server address 192.0.2.25 (result: fail)',
    )
    const dkim = checkRow(page, 'dkim:dkim')
    await expect(dkim).toContainText('DKIM (selector dkim)')
    await expect(dkim.locator('[data-check-state]')).toHaveText('Different')
    await expect(dkim).toContainText('different public key')
    await expect(
      dkim.getByRole('button', { name: 'Copy expected value of DKIM (selector dkim)' }),
    ).toBeVisible()
    await expect(dkim.locator('[data-check-found]')).toContainText('In DNS: v=DKIM1;k=rsa;p=MIIB')
  })

  test('TLSA of 2026-12: the active record with its key type, the record for switching, and "DANE fails"', async ({
    page,
    mockApi,
    expectAccessible,
    expectNoHorizontalScroll,
    expectTouchTargets,
  }) => {
    // A healthy server: the record of the presented key is published, the other key's is not.
    await mockApi.use('dns-admin')
    await openResult(page)
    const active = checkRow(page, 'tlsa:25')
    const standby = checkRow(page, 'tlsa-standby:25-rsa')
    await expect(active.locator('[data-check-tlsa]')).toHaveText('Active (ECDSA)')
    await expect(active.locator('[data-check-state]')).toHaveText('OK')
    await expect(active.locator('[data-tlsa-info]')).toHaveText(
      'The server presents this key now. With DANE, this record must be set.',
    )
    await expect(active.locator('[data-dane-fails]')).toHaveCount(0)
    await expect(active.locator('[data-check-found]')).toHaveCount(0)
    await expect(standby.locator('[data-check-tlsa]')).toHaveText('For switching (RSA)')
    await expect(standby.locator('[data-check-state]')).toHaveText('Optional')
    await expect(standby.locator('[data-tlsa-info]')).toHaveText(
      'For switching the key type. Set in addition, DANE stays valid when switching.',
    )
    // The standby record never lists the records of the other keys.
    await expect(standby.locator('[data-check-found]')).toHaveCount(0)
    await expect(
      standby.getByRole('button', {
        name: 'Copy expected value of TLSA for SMTP (port 25), For switching (RSA)',
      }),
    ).toBeVisible()

    // TLSA records are published, but not the one of the presented key.
    await mockApi.use('dns-diagnostics-tlsa')
    await openResult(page)
    await expect(active.locator('[data-check-state]')).toHaveText('Missing')
    await expect(active.locator('[data-dane-fails]')).toHaveText(
      'DANE fails, senders with DANE do not deliver.',
    )
    await expect(active.locator('[data-check-found] li')).toHaveCount(2)
    await expect(active.locator('[data-check-found] li').first()).toContainText('In DNS: 3 1 1 ')
    await expect(standby.locator('[data-check-state]')).toHaveText('OK')
    await expect(standby.locator('[data-check-found]')).toHaveCount(0)
    await expect(page.locator('[data-summary-state="missing"]')).toHaveText('Missing: 1')
    await expectAccessible()
    await expectNoHorizontalScroll()
    if (isNarrow(page)) await expectTouchTargets()

    // No TLSA record at all: DANE is not in use, both records are optional.
    await openResult(page, 'example.net')
    await expect(active.locator('[data-check-state]')).toHaveText('Optional')
    await expect(active.locator('[data-dane-fails]')).toHaveCount(0)
    await expect(standby.locator('[data-check-state]')).toHaveText('Optional')
  })

  test('US3-AS6 checks that ran out of time say so, with the notice and "Run again"', async ({
    page,
    mockApi,
  }) => {
    await mockApi.use('dns-diagnostics-partial')
    await openResult(page)
    await expect(page.locator('[data-check-state]', { hasText: 'Not verified' })).toHaveCount(3)
    await expect(page.locator('[data-summary-state="notVerified"]')).toHaveText('Not verified: 3')
    await expect(checkRow(page, 'srv:imaps')).toContainText('time limit of 30 seconds')
    await expect(page.locator('[data-diagnostics-partial]')).toContainText(
      'Some records could not be checked',
    )
    await expect(page.getByRole('button', { name: 'Run again' }).first()).toBeEnabled()
  })

  test('US3-AS8 a domain administrator sees no server-wide group', async ({ page, mockApi }) => {
    await mockApi.use('dns-domain-admin')
    await openResult(page)
    await expect(sections(page)).toHaveText([
      'Summary',
      'Mail delivery',
      'Client setup',
      'Zone file',
    ])
    await expect(page.locator('[data-check-group="server"]')).toHaveCount(0)
    await expect(page.locator('[data-result-notes]')).toContainText('administrators only')
  })

  test('US3-AS9 SC-009 FR-067 the zone file downloads and copies exactly, collapsed by default', async ({
    page,
    mockApi,
    browserName,
  }) => {
    const readable = await allowClipboard(page, browserName)
    await mockApi.use('dns-admin')
    await openResult(page)
    const panel = page.locator('[data-zone-panel]')
    await expect(panel.locator('[data-zone-toggle]')).toHaveAttribute('aria-expanded', 'false')
    await expect(panel.locator('[data-zone-file]')).toHaveCount(0)
    const response = await page.request.get('/api/v2/dns-diagnostics/example.org')
    const zoneFile = ((await response.json()) as { data: { zoneFile: string } }).data.zoneFile
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      panel.getByRole('button', { name: 'Download zone file' }).click(),
    ])
    expect(download.suggestedFilename()).toBe('example.org.txt')
    const path = await download.path()
    const { readFileSync } = await import('node:fs')
    expect(readFileSync(path, 'utf8')).toBe(zoneFile)
    await panel.getByRole('button', { name: 'Copy zone file' }).click()
    if (readable) expect(await clipboardText(page)).toBe(zoneFile)
    await panel.locator('[data-zone-toggle]').click()
    await expect(panel.locator('[data-zone-file]')).toHaveText(zoneFile.trimEnd())
  })

  test('FR-061 copy buttons named after the check copy the record name and the expected value', async ({
    page,
    mockApi,
    browserName,
  }) => {
    const readable = await allowClipboard(page, browserName)
    await mockApi.use('dns-admin')
    await openResult(page)
    const mx = checkRow(page, 'mx')
    await mx.getByRole('button', { name: 'Copy record name of Mail exchanger' }).click()
    if (readable) expect(await clipboardText(page)).toBe('example.org')
    await mx.getByRole('button', { name: 'Copy expected value of Mail exchanger' }).click()
    if (readable) expect(await clipboardText(page)).toBe('mail.example.org')
    await expect(mx.getByRole('button')).toHaveCount(2)
  })

  test('FR-062 FR-063 FR-064 the filter, the search, the SPF guidance and the facts of the run', async ({
    page,
    mockApi,
    browserName,
  }) => {
    const readable = await allowClipboard(page, browserName)
    await mockApi.use('dns-diagnostics-all-statuses')
    await openResult(page)
    const facts = page.locator('[data-diagnostics-summary] [data-server-facts]')
    await expect(facts).toContainText('mail.example.org')
    await expect(facts).toContainText('192.0.2.25')
    await expect(facts).toContainText('2001:db8::25')
    const spf = checkRow(page, 'spf')
    await expect(spf.getByRole('button', { name: 'Copy ip4:192.0.2.25' })).toHaveCount(0)
    await expect(spf.locator('[data-spf-proposal]')).toContainText('v=spf1 mx -all')
    await expect(spf).toContainText('Make sure the MX records point to this server.')
    await spf.getByRole('button', { name: 'Copy suggested SPF record' }).click()
    if (readable) expect(await clipboardText(page)).toBe('v=spf1 mx -all')
    await page.getByRole('checkbox', { name: /Only checks that need attention/ }).check()
    await expect(checkRow(page, 'mx')).toHaveCount(0)
    await expect(checkRow(page, 'autoconfig')).toBeVisible()
    await expect(checkRow(page, 'tlsa:25')).toBeVisible()
    await expect(checkRow(page, 'dmarc')).toHaveCount(0)
    // The summary keeps counting every check.
    await expect(page.locator('[data-summary-state="ok"]')).toHaveText('OK: 10')
    // One search for every group; a group without a match is not shown.
    await expect(page.getByRole('searchbox')).toHaveCount(1)
    await page.getByRole('searchbox').fill('autoconfig')
    await page.getByRole('searchbox').press('Enter')
    await expect(page.locator('[data-check-id]')).toHaveCount(1)
    await expect(page.getByRole('heading', { level: 2, name: 'Client setup' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: 'Server', exact: true })).toHaveCount(
      0,
    )
    await page.getByRole('searchbox').fill('no such record')
    await page.getByRole('searchbox').press('Enter')
    await expect(page.locator('[data-checks-none]')).toHaveText('No matching records found')
  })

  test('FR-062 all required records are correct on a healthy name', async ({ page, mockApi }) => {
    await mockApi.use('dns-admin')
    await openResult(page)
    await expect(page.locator('[data-required-correct]')).toHaveText(
      'All required records are correct.',
    )
  })

  test('Edge: an alias domain names its target and explains the MTA-STS checks', async ({
    page,
    mockApi,
  }) => {
    await mockApi.use('dns-diagnostics-alias')
    await openResult(page, 'example.com')
    const alias = page.locator('[data-alias-target]')
    await expect(alias).toContainText('Alias domain of example.org')
    await expect(alias).toContainText('policy of example.org')
    await expect(checkRow(page, 'mta-sts-record')).toBeVisible()
  })

  test('Edge: no IPv6, a certificate that cannot be read and a host that is an alias', async ({
    page,
    mockApi,
  }) => {
    await mockApi.use('dns-diagnostics-no-ipv6')
    await openResult(page)
    await expect(page.locator('[data-no-ipv6]')).toHaveText('No public IPv6 address')
    await expect(page.locator('[data-result-notes]')).toContainText('no public IPv6 address')
    await expect(checkRow(page, 'aaaa')).toHaveCount(0)
    await mockApi.use('dns-diagnostics-all-statuses')
    await openResult(page)
    const tlsa = checkRow(page, 'tlsa:25')
    await expect(tlsa.locator('[data-check-state]')).toHaveText('Not verified')
    await expect(tlsa.locator('[data-check-tlsa]')).toHaveText('Active')
    await expect(tlsa).toContainText('the server refused STARTTLS')
    const autoconfig = checkRow(page, 'autoconfig')
    await expect(autoconfig.locator('[data-check-state]')).toHaveText('Different')
    await expect(autoconfig.locator('[data-check-found]')).toHaveText('In DNS: mx.provider.example')
    await expect(autoconfig).toContainText('alias (CNAME) of mx.provider.example')
    await expect(checkRow(page, 'autodiscover')).toContainText('Value derived from A/AAAA record')
  })

  test('Edge: markup and bidi controls stay literal, every value is listed, an unknown check by its type', async ({
    page,
    mockApi,
    expectNoHorizontalScroll,
  }) => {
    await mockApi.use('dns-diagnostics-markup')
    await openResult(page)
    const found = checkRow(page, 'mx').locator('[data-check-found] code')
    await expect(found).toHaveCount(3)
    await expect(found.nth(0)).toHaveText('<script>alert(1)</script>')
    await expect(found.nth(1)).toHaveText('mail.example.org\\u{202E}evil.example')
    await expect(page.locator('script', { hasText: 'alert(1)' })).toHaveCount(0)
    // Nothing in DNS: the state says so, no line is listed.
    await expect(checkRow(page, 'srv:autodiscover').locator('[data-check-state]')).toHaveText(
      'Missing',
    )
    await expect(checkRow(page, 'srv:autodiscover').locator('[data-check-found]')).toHaveCount(0)
    await expect(checkRow(page, 'caa')).toContainText('TXT record')
    await expectNoHorizontalScroll()
  })
})
