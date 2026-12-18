// Owner-directed navigation, 2026-10-20. Menu placement is independent of route access: hidden
// account/passkey/MTA-STS entries retain their catalogue permissions and direct addresses.
import type { Component } from 'vue'

import type { Identity, Role } from '@/api'
import { legacy, type TextRef } from '@/i18n'
import {
  ArrowLeftRightIcon,
  FilterIcon,
  GearIcon,
  LayersIcon,
  MailIcon,
  ServerIcon,
  UsersIcon,
} from '@/shared/icons'

import { findEntry, type NavEntryId } from './catalogue'
import { canAccess } from './visibility'

/**
 * UI 015: functions of the installed mailcow version that the identity does not report. The API
 * reports them with the settings capabilities (`GET /capabilities/settings`), which the shell
 * reads for administrators (`./capabilities`). An absent or false member hides the destination.
 */
export interface NavigationCapabilities {
  /** mailcow 2026-12: service containers publish settings (legacy "Services"). */
  serviceSettings?: boolean
}

interface TabSpec {
  id: string
  labelKey: TextRef
  path?: string
  entry?: NavEntryId
  roles?: readonly Role[]
  /** Roadmap destinations are visible, but never behave like links. */
  feature?: keyof NonNullable<Identity['features']>
  capability?: keyof NavigationCapabilities
  pending?: boolean
  matches?: readonly string[]
}
interface SectionSpec {
  id: string
  labelKey: TextRef
  icon: Component
  tabs: readonly TabSpec[]
}
export interface NavigationTab {
  id: string
  labelKey: TextRef
  to?: string
  disabled: boolean
  current: boolean
}
export interface NavigationSection {
  id: string
  labelKey: TextRef
  icon: Component
  to?: string
  tabs: NavigationTab[]
  current: boolean
}
export interface SidebarSection {
  id: string
  labelKey?: TextRef
  items: NavigationSection[]
}

const ADMIN: readonly Role[] = ['admin']
const tab = (entry: NavEntryId, extra: Partial<TabSpec> = {}): TabSpec => {
  const item = findEntry(entry)!
  return { id: entry, labelKey: item.labelKey, path: item.path, entry, ...extra }
}
const single = (id: NavEntryId): SectionSpec => {
  const item = findEntry(id)!
  return { id, labelKey: item.labelKey, icon: item.icon, tabs: [tab(id)] }
}
const emailRouting: SectionSpec = {
  id: 'emailRouting',
  labelKey: legacy('admin.routing'),
  icon: ArrowLeftRightIcon,
  tabs: [
    tab('routing', {
      id: 'bccMaps',
      labelKey: legacy('mailbox.bcc_maps'),
      path: '/routing/bcc-maps',
      matches: ['/routing'],
    }),
    tab('routing', {
      id: 'recipientMaps',
      labelKey: legacy('mailbox.recipient_maps'),
      path: '/routing/recipient-maps',
      roles: ADMIN,
    }),
    tab('routing', {
      id: 'tlsPolicyMaps',
      labelKey: legacy('mailbox.tls_policy_maps'),
      path: '/routing/tls-policy-maps',
      roles: ADMIN,
    }),
  ],
}

const groups: readonly {
  id: string
  labelKey?: TextRef
  roles?: readonly Role[]
  items: readonly SectionSpec[]
}[] = [
  {
    id: 'email',
    labelKey: 'nav.groups.emailConfiguration',
    items: [
      { ...single('domains'), tabs: [tab('domains'), tab('domainTemplates')] },
      {
        ...single('mailboxes'),
        tabs: [tab('mailboxes'), tab('mailboxTemplates'), tab('mailboxGroups')],
      },
      { ...single('aliases'), tabs: [tab('aliases'), tab('aliasDomains')] },
      single('resources'),
      {
        ...single('filters'),
        tabs: [
          tab('filters'),
          {
            id: 'globalSieve',
            labelKey: 'nav.globalSieve',
            path: '/system/global-sieve-filters',
            roles: ADMIN,
          },
        ],
      },
      {
        ...single('syncJobs'),
        tabs: [
          tab('syncJobs'),
          tab('syncJobs', {
            id: 'syncSources',
            labelKey: 'nav.syncSources',
            path: '/sync-sources',
            feature: 'syncSources',
          }),
          tab('syncJobs', {
            id: 'syncQueue',
            labelKey: 'nav.syncQueue',
            path: '/sync-queue',
            feature: 'syncSources',
            roles: ADMIN,
          }),
        ],
      },
      emailRouting,
    ],
  },
  { id: 'quarantine', roles: ADMIN, items: [single('quarantine')] },
  {
    id: 'system',
    labelKey: legacy('header.mailcow_system'),
    items: [
      {
        id: 'systemContainers',
        labelKey: legacy('debug.system_containers'),
        icon: ServerIcon,
        tabs: [
          tab('dashboard', { matches: ['/operations/containers', '/system/license'] }),
          tab('logs'),
          tab('auditLog'),
        ],
      },
      single('mailQueue'),
      {
        ...single('quarantine'),
        tabs: [tab('quarantine', { roles: ['domainAdmin', 'mailboxUser'] })],
      },
    ],
  },
  {
    id: 'configuration',
    labelKey: 'nav.groups.systemConfiguration',
    items: [
      {
        id: 'access',
        labelKey: legacy('admin.access'),
        icon: UsersIcon,
        tabs: [
          tab('administrators', {
            pending: findEntry('administrators')?.status !== 'available',
          }),
          tab('domainAdmins'),
          tab('apiKeys', { matches: ['/system/cors'] }),
          tab('apiKeys', {
            id: 'legacyApiKeys',
            path: '/legacy-api-keys',
            labelKey: 'legacyKeys.title',
            feature: 'legacyApiKeys',
          }),
          tab('identityProviders', {
            labelKey: legacy('admin.iam'),
            path: '/identity-providers/provider',
            matches: ['/identity-providers'],
          }),
          tab('identityProviders', {
            id: 'oauth2Apps',
            labelKey: legacy('admin.oauth2_apps'),
            path: '/identity-providers/oauth2-apps',
          }),
          {
            id: 'rspamdUi',
            labelKey: 'nav.rspamdUi',
            path: '/system/rspamd-web-interface',
            roles: ADMIN,
          },
        ],
      },
      {
        id: 'options',
        labelKey: legacy('admin.options'),
        icon: GearIcon,
        tabs: [
          tab('dkimKeys', { matches: ['/dns/dkim-import', '/dns/diagnostics'] }),
          tab('routing', {
            id: 'forwardingHosts',
            labelKey: legacy('admin.forwarding_hosts'),
            path: '/routing/forwarding-hosts',
            roles: ADMIN,
          }),
          tab('fail2ban'),
          {
            id: 'quotaNotifications',
            labelKey: legacy('admin.quota_notifications'),
            path: '/system/quota-notifications',
            roles: ['admin'],
          },
          {
            id: 'rspamdSettingsMap',
            labelKey: legacy('admin.rspamd_settings_map'),
            path: '/system/rspamd-rules',
            matches: ['/system/rspamd-effective-map'],
            roles: ADMIN,
          },
          {
            id: 'syncJobSettings',
            labelKey: legacy('syncjobs.sync_jobs'),
            path: '/system/sync-jobs',
            roles: ADMIN,
            feature: 'syncSources',
          },
          {
            id: 'passwordSettings',
            labelKey: legacy('admin.password_settings'),
            path: '/system/password-policy',
            roles: ADMIN,
          },
          {
            id: 'customize',
            labelKey: legacy('admin.customize'),
            path: '/system/customize/logos',
            matches: ['/system/customize'],
            roles: ADMIN,
          },
        ],
      },
      {
        // UI 015: legacy "Services" (`templates/admin.twig`), today with the ACME page only.
        id: 'services',
        labelKey: legacy('admin.services'),
        icon: LayersIcon,
        tabs: [
          {
            id: 'acme',
            labelKey: legacy('acme.title'),
            path: '/system/services/acme',
            roles: ADMIN,
            capability: 'serviceSettings',
          },
        ],
      },
      {
        id: 'systemRouting',
        labelKey: legacy('admin.routing'),
        icon: ArrowLeftRightIcon,
        tabs: [
          tab('routing', {
            id: 'relayhosts',
            labelKey: legacy('admin.relayhosts'),
            path: '/routing/relayhosts',
            roles: ADMIN,
          }),
          tab('routing', {
            id: 'transports',
            labelKey: legacy('admin.transport_maps'),
            path: '/routing/transports',
            roles: ADMIN,
          }),
        ],
      },
      {
        id: 'systemMails',
        labelKey: legacy('admin.sys_mails'),
        icon: MailIcon,
        tabs: [
          tab('system', {
            id: 'massMailSend',
            path: '/system/mass-mail/send',
            labelKey: 'systemSettings.massMail.compose',
            roles: ADMIN,
          }),
          tab('system', {
            id: 'massMailJobs',
            path: '/system/mass-mail/jobs',
            labelKey: 'systemSettings.massMail.jobs',
            roles: ADMIN,
          }),
        ],
      },
      {
        id: 'globalFilterMaps',
        labelKey: legacy('admin.rspamd_global_filters'),
        icon: FilterIcon,
        tabs: [
          tab('system', {
            id: 'globalFilterMaps',
            labelKey: legacy('admin.rspamd_global_filters'),
            path: '/system/filter-maps',
            roles: ADMIN,
          }),
        ],
      },
    ],
  },
]

function matches(path: string, candidate: TabSpec): boolean {
  return (
    (!!candidate.path && (path === candidate.path || path.startsWith(`${candidate.path}/`))) ||
    !!candidate.matches?.some(
      (prefix) =>
        path === prefix ||
        (prefix !== '/routing' &&
          prefix !== '/identity-providers' &&
          path.startsWith(`${prefix}/`)),
    )
  )
}

/** A shared model for desktop navigation, the mobile drawer and content tabs. */
export function sidebarSections(
  identity: Identity | null | undefined,
  path = '',
  capabilities: NavigationCapabilities = {},
): SidebarSection[] {
  if (!identity) return []
  return groups
    .filter((group) => !group.roles || group.roles.includes(identity.role))
    .map((group) => ({
      ...group,
      items: group.items
        .map((section): NavigationSection => {
          const tabs = section.tabs
            .filter(
              (item) =>
                (!item.entry || canAccess(item.entry, identity)) &&
                (!item.roles || item.roles.includes(identity.role)) &&
                (!item.feature || identity.features?.[item.feature] === true) &&
                (!item.capability || capabilities[item.capability] === true),
            )
            .map((item): NavigationTab => ({
              id: item.id,
              labelKey: item.labelKey,
              to: item.pending ? undefined : item.path,
              disabled: !!item.pending,
              current: matches(path, item),
            }))
          return {
            id: section.id,
            labelKey: section.labelKey,
            icon: section.icon,
            tabs,
            to: tabs.find((item) => !item.disabled)?.to,
            current: tabs.some((item) => item.current),
          }
        })
        .filter((item) => item.tabs.length > 0),
    }))
    .filter((group) => group.items.length > 0)
}

export function activeSection(
  path: string,
  identity: Identity | null | undefined,
  capabilities: NavigationCapabilities = {},
): NavigationSection | undefined {
  return sidebarSections(identity, path, capabilities)
    .flatMap((group) => group.items)
    .find((item) => item.current)
}
