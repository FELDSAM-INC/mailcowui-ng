// mailcow's own translations, loaded at runtime (constitution IV 1.3.0, research R15): the
// installation's `/lang/lang.<code>.json` over its `lang.en-gb.json`, merged as the classic
// interface merges them, and the bundled upstream snapshot only when `/lang/` cannot be loaded.
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, watchEffect } from 'vue'

import {
  legacyStatus,
  ltEnglish,
  loadLegacy,
  lt,
  mergeLegacy,
  prefetchLegacy,
  resetLegacy,
  hasLegacy,
} from '@/i18n/legacy'

import { server } from '../../mocks/node'

beforeEach(() => {
  resetLegacy()
})

afterEach(() => {
  resetLegacy()
})

describe('mergeLegacy', () => {
  it('replaces keys section by section, as array_merge_real does', () => {
    const merged = mergeLegacy(
      { login: { login: 'Login', password: 'Password' }, header: { apps: 'Apps' } },
      { login: { login: 'Přihlásit' } },
    )
    expect(merged).toEqual({
      login: { login: 'Přihlásit', password: 'Password' },
      header: { apps: 'Apps' },
    })
  })

  it('replaces a nested group as a whole, like PHP array_merge one level down', () => {
    const merged = mergeLegacy(
      { datatables: { paginate: { next: 'Next', previous: 'Previous' }, info: 'Showing' } },
      { datatables: { paginate: { next: 'Další' } } },
    )
    expect(merged).toEqual({ datatables: { paginate: { next: 'Další' }, info: 'Showing' } })
  })
})

describe('loadLegacy', () => {
  it('retains the installation English names for search without changing the selected locale or fetching again', async () => {
    let reads = 0
    server.use(
      http.get('*/lang/lang.en-gb.json', () => {
        reads++
        return HttpResponse.json({ login: { login_admin: 'Operator sign-in' } })
      }),
    )
    await loadLegacy('cs-cz')
    expect(ltEnglish('login.login_admin')).toBe('Operator sign-in')
    expect(lt('login.login_admin')).toBe('Přihlášení správce')
    expect(legacyStatus.value.locale).toBe('cs-cz')
    expect(reads).toBe(1)
  })
  it('uses the English snapshot when a search label is absent from the installation base', async () => {
    server.use(
      http.get('*/lang/lang.en-gb.json', () => HttpResponse.json({ login: { login: 'Sign on' } })),
    )
    await loadLegacy('cs-cz')
    ltEnglish('admin.customize')
    await vi.waitFor(() => expect(ltEnglish('admin.customize')).toBe('Customize'))
    expect(lt('login.login_admin')).toBe('Přihlášení správce')
  })

  it("fetches the selected file and en-gb from the installation's /lang/", async () => {
    const urls: string[] = []
    server.events.on('request:start', ({ request }) => {
      urls.push(new URL(request.url).pathname)
    })
    await loadLegacy('cs-cz')
    server.events.removeAllListeners()
    expect(urls).toEqual(expect.arrayContaining(['/lang/lang.en-gb.json', '/lang/lang.cs-cz.json']))
    expect(lt('login.login_admin')).toBe('Přihlášení správce')
    expect(legacyStatus.value).toEqual({ locale: 'cs-cz', base: 'installation', selected: true })
  })

  it('falls back to en-gb for a key the selected file lacks', async () => {
    // The upstream sk-sk file has no login.login_user (fixture copy of 2026-09a).
    await loadLegacy('sk-sk')
    expect(lt('login.login_user')).toBe('User Login')
    expect(lt('login.password')).toBe('Heslo')
  })

  it('shows the values verbatim, glyphs and markup included', async () => {
    await loadLegacy('en-gb')
    expect(lt('login.forgot_password')).toBe('> Forgot Password?')
    expect(lt('footer.restart_container_info')).toBe(
      '<b>Important:</b> A graceful restart may take a while to complete, please wait for it to finish.',
    )
  })

  it('keeps old-server translations when sync-job keys move in 2026-11', async () => {
    server.use(
      http.get('*/lang/lang.en-gb.json', () =>
        HttpResponse.json({
          mailbox: { sync_jobs: 'Operator migrations' },
          add: { delete1: 'Operator removal policy' },
        }),
      ),
      http.get('*/lang/lang.cs-cz.json', () =>
        HttpResponse.json({
          mailbox: { sync_jobs: 'Migrace pošty' },
        }),
      ),
    )
    await loadLegacy('cs-cz')
    expect(lt('syncjobs.sync_jobs')).toBe('Migrace pošty')
    expect(ltEnglish('syncjobs.sync_jobs')).toBe('Operator migrations')
    expect(lt('syncjobs.delete1')).toBe('Operator removal policy')
    // Completing another missing key must not overwrite the normalized operator text.
    lt('login.password')
    await vi.waitFor(() => expect(lt('login.password')).toBe('Password'))
    expect(lt('syncjobs.sync_jobs')).toBe('Migrace pošty')
  })

  it('prefers the canonical key when both old and 2026-11 keys exist', async () => {
    server.use(
      http.get('*/lang/lang.en-gb.json', () =>
        HttpResponse.json({
          mailbox: { sync_jobs: 'Old wording' },
          syncjobs: { sync_jobs: 'Current wording' },
        }),
      ),
    )
    await loadLegacy('en-gb')
    expect(lt('syncjobs.sync_jobs')).toBe('Current wording')
  })

  it('shows the DNS check of 2026-12 on mailcow 2026-11, whose files lack its keys', async () => {
    // 2026-11: `diagnostics.optional` and the long notice, none of the 2026-12 keys.
    server.use(
      http.get('*/lang/lang.en-gb.json', () =>
        HttpResponse.json({
          diagnostics: {
            dns_records: 'DNS Records',
            dns_records_24hours: 'Please note that changes made to DNS may take up to 24 hours.',
            optional: 'This record is optional.',
          },
        }),
      ),
      http.get('*/lang/lang.cs-cz.json', () =>
        HttpResponse.json({ diagnostics: { optional: 'Tento záznam je volitelný.' } }),
      ),
    )
    await loadLegacy('cs-cz')
    // The key 2026-12 removed keeps supplying the text where only it exists.
    expect(lt('diagnostics.state_optional')).toBe('Tento záznam je volitelný.')
    expect(ltEnglish('diagnostics.state_optional')).toBe('This record is optional.')
    // The keys 2026-12 added come from the bundled snapshot, in English.
    lt('diagnostics.state_ok')
    await vi.waitFor(() => expect(lt('diagnostics.state_ok')).toBe('OK'))
    expect(lt('diagnostics.group_delivery')).toBe('Mail delivery')
    expect(lt('diagnostics.tlsa_dane_fails')).toBe('DANE fails, senders with DANE do not deliver.')
    // The installation's own texts stay, the old key's value included.
    expect(lt('diagnostics.dns_records_24hours')).toBe(
      'Please note that changes made to DNS may take up to 24 hours.',
    )
    expect(lt('diagnostics.state_optional')).toBe('Tento záznam je volitelný.')
  })

  it('keeps a translation of `diagnostics.optional` in a language 2026-12 has not updated', async () => {
    // 2026-12a: en-gb and de-de have `state_optional`; the other languages still have `optional`.
    server.use(
      http.get('*/lang/lang.en-gb.json', () =>
        HttpResponse.json({ diagnostics: { state_optional: 'Optional', state_ok: 'OK' } }),
      ),
      http.get('*/lang/lang.cs-cz.json', () =>
        HttpResponse.json({ diagnostics: { optional: 'Tento záznam je volitelný.' } }),
      ),
    )
    await loadLegacy('cs-cz')
    expect(lt('diagnostics.state_optional')).toBe('Tento záznam je volitelný.')
    expect(ltEnglish('diagnostics.state_optional')).toBe('Optional')
    expect(lt('diagnostics.state_ok')).toBe('OK')
  })

  it('prefers `diagnostics.state_optional` where a file has both keys', async () => {
    server.use(
      http.get('*/lang/lang.en-gb.json', () =>
        HttpResponse.json({
          diagnostics: { optional: 'This record is optional.', state_optional: 'Optional' },
        }),
      ),
    )
    await loadLegacy('en-gb')
    expect(lt('diagnostics.state_optional')).toBe('Optional')
  })

  it('formats placeholders', async () => {
    await loadLegacy('en-gb')
    expect(lt('login.delayed', 30)).toBe('Login was delayed by 30 seconds.')
    expect(lt('datatables.info', { _START_: 1, _END_: 25, _TOTAL_: 30 })).toBe(
      'Showing 1 to 25 of 30 entries',
    )
  })

  it("uses the installation's text over the snapshot, such as a fork's wording", async () => {
    server.use(
      http.get('*/lang/lang.en-gb.json', () =>
        HttpResponse.json({ login: { back_to_mailcow: 'Back to FeldHost™ Mailhosting' } }),
      ),
    )
    await loadLegacy('en-gb')
    expect(lt('login.back_to_mailcow')).toBe('Back to FeldHost™ Mailhosting')
  })

  it('uses en-gb alone when the selected file cannot be loaded', async () => {
    server.use(http.get('*/lang/lang.de-de.json', () => new HttpResponse(null, { status: 404 })))
    await loadLegacy('de-de')
    expect(lt('login.login')).toBe('Login')
    expect(legacyStatus.value).toEqual({ locale: 'de-de', base: 'installation', selected: false })
  })

  it('falls back to the bundled snapshot when en-gb cannot be loaded', async () => {
    server.use(http.get('*/lang/lang.en-gb.json', () => HttpResponse.error()))
    await loadLegacy('cs-cz')
    expect(lt('login.login_admin')).toBe('Přihlášení správce')
    expect(lt('login.email')).toBe('Mailová adresa')
    expect(legacyStatus.value.base).toBe('snapshot')
  })

  it('treats a file that is not a translation object as unavailable', async () => {
    server.use(http.get('*/lang/lang.en-gb.json', () => HttpResponse.text('<html>502</html>')))
    await loadLegacy('en-gb')
    expect(lt('login.login')).toBe('Login')
    expect(legacyStatus.value.base).toBe('snapshot')
  })

  it('completes a key the installation lacks from the snapshot', async () => {
    server.use(
      http.get('*/lang/lang.en-gb.json', () => HttpResponse.json({ login: { login: 'Sign on' } })),
    )
    await loadLegacy('en-gb')
    expect(lt('login.login')).toBe('Sign on')
    // The first read of a missing key loads the snapshot; the value follows reactively.
    const scope = effectScope()
    const seen: string[] = []
    scope.run(() => watchEffect(() => seen.push(lt('login.password'))))
    await vi.waitFor(() => expect(seen.at(-1)).toBe('Password'))
    scope.stop()
  })

  it('applies the last requested language when switches overlap', async () => {
    const first = loadLegacy('cs-cz')
    const second = loadLegacy('sk-sk')
    await Promise.all([first, second])
    expect(legacyStatus.value.locale).toBe('sk-sk')
    expect(lt('login.password')).toBe('Heslo')
  })

  it('fetches each file once, and again after a failure', async () => {
    let calls = 0
    server.use(
      http.get('*/lang/lang.de-de.json', () => {
        calls += 1
        return calls === 1
          ? HttpResponse.error()
          : HttpResponse.json({ login: { login: 'Anmelden' } })
      }),
    )
    prefetchLegacy('de-de')
    await loadLegacy('de-de')
    expect(lt('login.login')).toBe('Login')
    await loadLegacy('de-de')
    await loadLegacy('de-de')
    expect(lt('login.login')).toBe('Anmelden')
    expect(calls).toBe(2)
  })

  it('knows which keys exist', async () => {
    await loadLegacy('en-gb')
    expect(hasLegacy('login.login')).toBe(true)
    expect(hasLegacy('login.nothing_like_this')).toBe(false)
  })
})
