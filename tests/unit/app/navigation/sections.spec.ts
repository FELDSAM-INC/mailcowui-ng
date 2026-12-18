import { describe, expect, it } from 'vitest'

import type { Identity } from '@/api'
import { activeSection, sidebarSections } from '@/app/navigation/sections'
import { defaultLandingPath } from '@/app/navigation/landing'
import { canAccess } from '@/app/navigation/visibility'

function identity(role: Identity['role'], syncjobs = true): Identity {
  return { role, permissions: { syncjobs, spamScore: true } } as Identity
}

describe('requested application navigation', () => {
  it('groups the administrator sidebar without showing individual tabs as sidebar links', () => {
    const groups = sidebarSections(identity('admin'))
    expect(groups.map((group) => [group.id, group.items.map((item) => item.id)])).toEqual([
      [
        'email',
        ['domains', 'mailboxes', 'aliases', 'resources', 'filters', 'syncJobs', 'emailRouting'],
      ],
      ['quarantine', ['quarantine']],
      ['system', ['systemContainers', 'mailQueue']],
      ['configuration', ['access', 'options', 'systemRouting', 'systemMails', 'globalFilterMaps']],
    ])
    expect(groups.flatMap((group) => group.items).map((item) => item.id)).not.toEqual(
      expect.arrayContaining(['home', 'passkeys', 'account', 'mtaStsPolicies']),
    )
  })

  it('keeps exact requested tab groups and separates the two Routing sections', () => {
    const who = identity('admin')
    expect(activeSection('/domain-templates/new', who)?.tabs.map((tab) => tab.id)).toEqual([
      'domains',
      'domainTemplates',
    ])
    expect(activeSection('/mailboxes/alice@example.org', who)?.tabs.map((tab) => tab.id)).toEqual([
      'mailboxes',
      'mailboxTemplates',
    ])
    expect(activeSection('/alias-domains/example.org', who)?.tabs.map((tab) => tab.id)).toEqual([
      'aliases',
      'aliasDomains',
    ])
    expect(activeSection('/routing/bcc-maps/new', who)?.tabs.map((tab) => tab.id)).toEqual([
      'bccMaps',
      'recipientMaps',
      'tlsPolicyMaps',
    ])
    expect(activeSection('/routing/transports/42', who)?.tabs.map((tab) => tab.id)).toEqual([
      'relayhosts',
      'transports',
    ])
    expect(activeSection('/operations/logs/postfix', who)?.tabs.map((tab) => tab.id)).toEqual([
      'dashboard',
      'logs',
      'auditLog',
    ])
    expect(activeSection('/routing/forwarding-hosts', who)?.id).toBe('options')
    expect(
      activeSection('/administrators/domain-admins/reseller', who)?.tabs.map((tab) => tab.id),
    ).toEqual([
      'administrators',
      'domainAdmins',
      'apiKeys',
      'identityProviders',
      'oauth2Apps',
      'rspamdUi',
    ])
    expect(
      activeSection('/identity-providers/oauth2-apps/42', who)?.tabs.find((tab) => tab.current)?.id,
    ).toBe('oauth2Apps')
  })

  it('enables every requested sidebar destination', () => {
    const sections = sidebarSections(identity('admin')).flatMap((group) => group.items)
    const unavailable = sections.flatMap((section) => section.tabs).filter((tab) => tab.disabled)
    expect(unavailable).toEqual([])
    expect(sections.find((section) => section.id === 'access')?.to).toBe('/administrators/admins')
  })

  it.each(['/operations/mail-queue', '/operations/mail-queue/messages/4ABCD123'])(
    'keeps Queue Manager separate and active at %s for administrators only',
    (path) => {
      const section = activeSection(path, identity('admin'))
      expect(section).toMatchObject({
        id: 'mailQueue',
        to: '/operations/mail-queue',
        current: true,
      })
      expect(section?.tabs.map((tab) => tab.id)).toEqual(['mailQueue'])
      expect(activeSection(path, identity('domainAdmin'))).toBeUndefined()
      expect(activeSection(path, identity('mailboxUser'))).toBeUndefined()
    },
  )

  it('keeps contextual CORS and License pages within their existing tabs', () => {
    expect(
      activeSection('/system/cors', identity('admin'))?.tabs.find((tab) => tab.current)?.id,
    ).toBe('apiKeys')
    expect(
      activeSection('/system/license', identity('admin'))?.tabs.find((tab) => tab.current)?.id,
    ).toBe('dashboard')
  })

  it.each(['/system/customize/logos', '/system/customize/ui-texts'])(
    'keeps Customize active at %s only for administrators',
    (path) => {
      const section = activeSection(path, identity('admin'))
      expect(section?.id).toBe('options')
      expect(section?.tabs.find((tab) => tab.current)).toMatchObject({
        id: 'customize',
        to: '/system/customize/logos',
        disabled: false,
      })
      expect(activeSection(path, identity('domainAdmin'))).toBeUndefined()
      expect(activeSection(path, identity('mailboxUser'))).toBeUndefined()
    },
  )

  it('makes Password Settings an administrator Options tab', () => {
    const section = activeSection('/system/password-policy', identity('admin'))
    expect(section?.id).toBe('options')
    expect(section?.tabs.find((tab) => tab.current)).toMatchObject({
      id: 'passwordSettings',
      to: '/system/password-policy',
      disabled: false,
    })
    expect(activeSection('/system/password-policy', identity('domainAdmin'))).toBeUndefined()
    expect(activeSection('/system/password-policy', identity('mailboxUser'))).toBeUndefined()
  })

  it.each(['/dns/dkim-import', '/dns/diagnostics/example.org'])(
    'keeps Options active on the related DKIM screen %s',
    (path) => {
      const section = activeSection(path, identity('admin'))
      expect(section?.id).toBe('options')
      expect(section?.tabs.find((tab) => tab.current)?.id).toBe('dkimKeys')
    },
  )

  it('filters each tab by role, keeps read-only BCC access, and hides empty groups', () => {
    const who = identity('domainAdmin', false)
    const groups = sidebarSections(who)
    expect(groups.map((group) => group.id)).toEqual(['email', 'system', 'configuration'])
    expect(groups.flatMap((group) => group.items).map((item) => item.id)).not.toContain('syncJobs')
    expect(activeSection('/domains', who)?.tabs.map((tab) => tab.id)).toEqual(['domains'])
    expect(activeSection('/routing/bcc-maps', who)?.tabs.map((tab) => tab.id)).toEqual(['bccMaps'])
    expect(activeSection('/api-keys', who)).toBeUndefined()
    expect(
      sidebarSections(identity('mailboxUser', false))
        .flatMap((group) => group.items)
        .map((item) => item.id),
    ).toEqual(['quarantine'])
    expect(sidebarSections(identity('mailboxUser', false))[0]?.id).toBe('system')
    expect(sidebarSections(null)).toEqual([])
  })

  it('offers the delivered Rspamd UI page only to administrators in Access', () => {
    const section = activeSection('/system/rspamd-web-interface', identity('admin'))
    expect(section?.id).toBe('access')
    expect(section?.tabs.find((tab) => tab.id === 'rspamdUi')).toMatchObject({
      to: '/system/rspamd-web-interface',
      current: true,
      disabled: false,
    })
    expect(activeSection('/system/rspamd-web-interface', identity('domainAdmin'))).toBeUndefined()
    expect(activeSection('/system/rspamd-web-interface', identity('mailboxUser'))).toBeUndefined()
  })

  it('offers Services with ACME to administrators only where the installation has it', () => {
    const on = (role: Identity['role'], serviceSettings: boolean): Identity => ({
      ...identity(role),
      features: { serviceSettings },
    })
    const who = on('admin', true)
    // mailcow 2026-11, or an identity that does not say: nothing of it is visible.
    expect(activeSection('/system/services/acme', identity('admin'))).toBeUndefined()
    expect(activeSection('/system/services/acme', on('admin', false))).toBeUndefined()
    const configuration = sidebarSections(who, '').find((group) => group.id === 'configuration')
    // Legacy order: Access, Options, Services, Routing, System mails, Global filter maps.
    expect(configuration?.items.map((item) => item.id)).toEqual([
      'access',
      'options',
      'services',
      'systemRouting',
      'systemMails',
      'globalFilterMaps',
    ])
    const section = activeSection('/system/services/acme', who)
    expect(section).toMatchObject({ id: 'services', to: '/system/services/acme', current: true })
    expect(section?.labelKey).toEqual({ legacy: 'admin.services' })
    expect(section?.tabs).toEqual([
      {
        id: 'acme',
        labelKey: { legacy: 'acme.title' },
        to: '/system/services/acme',
        disabled: false,
        current: true,
      },
    ])
    for (const role of ['domainAdmin', 'mailboxUser'] as const) {
      expect(activeSection('/system/services/acme', on(role, true))).toBeUndefined()
    }
  })

  it('preserves direct access to settings removed from the sidebar', () => {
    expect(canAccess('account', identity('mailboxUser'))).toBe(true)
    expect(canAccess('passkeys', identity('domainAdmin'))).toBe(true)
    expect(canAccess('mtaStsPolicies', identity('domainAdmin'))).toBe(true)
  })

  it.each([
    ['admin', '/operations/dashboard'],
    ['domainAdmin', '/domains'],
    ['mailboxUser', '/account/overview'],
  ] as const)('lands %s on the working section instead of Home', (role, path) => {
    expect(defaultLandingPath(identity(role))).toBe(path)
  })
})
