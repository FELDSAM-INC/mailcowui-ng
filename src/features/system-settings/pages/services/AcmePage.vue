<script setup lang="ts">
// UI 015: System › Configuration › Services › ACME of mailcow 2026-12
// (`templates/admin/tab-services-acme.twig`, `js/site/admin.js` 990-1658). The page arranges the
// settings the acme container publishes into the classic sections; every field is the generic
// renderer of its type, and a setting this page does not know is listed at the end. The rules that
// tie the fields together are in `services/acme-model.ts` and recorded in
// specs/015-mailcow-2026-12/acme-page.md. One form and one save, as the classic page: the API
// stores a change whole or not at all, and the container then checks the certificates once.
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRouter } from 'vue-router'

import {
  problemOf,
  queryKeys,
  type ApiProblem,
  type ServiceSetting,
  type ServiceSettingCredentials,
  type SettingsCapabilities,
} from '@/api'
import NotFoundPage from '@/app/states/NotFoundPage.vue'
import { hasLegacy, lt, type LegacyKey } from '@/i18n'
import { useFormat } from '@/i18n/format'
import ErrorSummary from '@/shared/components/ErrorSummary.vue'
import FormField from '@/shared/components/FormField.vue'
import HistoryLink from '@/shared/components/HistoryLink.vue'
import LegacyText from '@/shared/components/LegacyText.vue'
import OutcomeAlert from '@/shared/components/OutcomeAlert.vue'
import PageHeader from '@/shared/components/PageHeader.vue'
import ProblemMessage from '@/shared/components/ProblemMessage.vue'
import { confirm } from '@/shared/composables/useConfirm'
import { useLeaveGuard } from '@/shared/composables/useLeaveGuard'
import { ExternalLinkIcon, InfoIcon, SyncIcon, WarningIcon } from '@/shared/icons'
import { safeHref } from '@/shared/security/safe-url'
import { buttonVariants } from '@/shared/ui/button'

import {
  acmeCertificateAuthoritiesOptions,
  runServiceJobs,
  serviceSettingsOptions,
  serviceStatusOptions,
  type ServiceSettingsSaved,
} from '../../api/service-settings'
import SettingsLoading from '../../components/common/SettingsLoading.vue'
import AcmeCertificates from '../../components/services/AcmeCertificates.vue'
import {
  directoryInput,
  effectiveDraft,
  issuerName,
  originalAuthority,
  overridesOf,
  OWN_CA,
  requiredSettings,
  settingLabelKey,
  shownFields,
  sortAuthorities,
  summaryOf,
  tlsaRecordMissing,
} from '../../services/acme-model'
import ServiceSettingField from '../../services/ServiceSettingField.vue'
import {
  credentialEntries,
  credentialFields,
  droppedNames,
  selectionOf,
  type SettingDraft,
} from '../../services/settings-model'
import { isUnsupported, useServiceSettingsForm } from '../../services/useServiceSettingsForm'

const SERVICE = 'acme'
/** The settings this page places itself; `LE_STAGING` is part of the choice of authority. */
const PLACED = new Set([
  'LE_STAGING',
  'DIRECTORY_URL',
  'ACME_EAB_KID',
  'ACME_EAB_HMAC_KEY',
  'ACME_CA_CERT',
  'ACME_ACCOUNT_EMAIL',
  'ACME_DNS_CHALLENGE',
  'SKIP_IP_CHECK',
  'SKIP_HTTP_VERIFICATION',
  'ACME_DNS_PROVIDER',
  'ACME_DNS_CREDENTIALS',
  'ONLY_MAILCOW_HOSTNAME',
  'AUTODISCOVER_SAN',
  'ADDITIONAL_SAN',
  'ENABLE_SSL_SNI',
  'ACME_KEY_TYPE',
])
const HTTP_SETTINGS = ['SKIP_IP_CHECK', 'SKIP_HTTP_VERIFICATION'] as const
const NAME_SETTINGS = [
  'ONLY_MAILCOW_HOSTNAME',
  'AUTODISCOVER_SAN',
  'ADDITIONAL_SAN',
  'ENABLE_SSL_SNI',
] as const
/** "Only the hostname" leaves these names out of the certificate. */
const HOSTNAME_ONLY_DISABLES: readonly string[] = ['AUTODISCOVER_SAN', 'ADDITIONAL_SAN']
const INFO = {
  SKIP_IP_CHECK: 'acme.skip_ip_check_info',
  SKIP_HTTP_VERIFICATION: 'acme.skip_http_verification_info',
  ONLY_MAILCOW_HOSTNAME: 'acme.only_mailcow_hostname_info',
  AUTODISCOVER_SAN: 'acme.autodiscover_san_info',
  ADDITIONAL_SAN: 'acme.additional_san_info',
  ENABLE_SSL_SNI: 'acme.enable_ssl_sni_info',
} as const satisfies Record<string, LegacyKey>
const DNS_GUIDES = 'https://github.com/acmesh-official/acme.sh/wiki/dnsapi'
const WARNING =
  'rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100'
const CARD = 'surface flex min-w-0 flex-col gap-4'
const HEADING = 'text-lg font-semibold text-gray-900 dark:text-white'
const NOTE = 'text-sm text-amber-900 dark:text-amber-200'

const props = defineProps<{ capabilities: SettingsCapabilities }>()
const { t } = useI18n()
const fmt = useFormat()
const router = useRouter()
const client = useQueryClient()

// mailcow 2026-11 has no service settings: the capability says so beforehand, and a `409`
// without a problem type says so when the installation changed underneath.
const blocked = ref(false)
const available = computed(() => props.capabilities.serviceSettings === true && !blocked.value)
function unsupported() {
  blocked.value = true
  void client.invalidateQueries({ queryKey: queryKeys.systemSettings.capabilities() })
}

const settingsQuery = useQuery(
  computed(() => ({ ...serviceSettingsOptions(SERVICE), enabled: available.value })),
)
const statusQuery = useQuery(
  computed(() => ({ ...serviceStatusOptions(SERVICE), enabled: available.value })),
)
const authoritiesQuery = useQuery(
  computed(() => ({ ...acmeCertificateAuthoritiesOptions(), enabled: available.value })),
)
watch(
  () => [settingsQuery.error.value, statusQuery.error.value, authoritiesQuery.error.value],
  (errors) => {
    if (errors.some((error) => isUnsupported(problemOf(error)))) unsupported()
  },
)

const loadProblem = computed<ApiProblem | null>(() =>
  settingsQuery.data.value
    ? authoritiesQuery.data.value
      ? null
      : problemOf(authoritiesQuery.error.value)
    : problemOf(settingsQuery.error.value),
)
/** The acme container has not published its settings: the API knows no such service. */
const notPublished = computed(() => problemOf(settingsQuery.error.value)?.status === 404)
// The first draft needs the status (the key type in use) and the authorities.
const ready = computed(
  () => !!settingsQuery.data.value && !!authoritiesQuery.data.value && !statusQuery.isPending.value,
)
const status = computed(() => statusQuery.data.value)
const acme = computed(() => status.value?.acme ?? null)
const authorities = computed(() => sortAuthorities(authoritiesQuery.data.value ?? []))

/** The chosen authority, and the one the stored settings mean. */
const authority = ref('')
const storedAuthority = ref('')
const outcomes = shallowRef<{ kind: 'success' | 'warning' | 'danger'; message: string }[]>([])

const form = useServiceSettingsForm({
  service: SERVICE,
  settings: () => (ready.value ? settingsQuery.data.value : undefined),
  // Without ACME_KEY_TYPE the container keeps the type of the current certificate.
  shown: () => ({ ACME_KEY_TYPE: acme.value?.keyType ?? 'rsa' }),
  prepare: (draft, settings) => {
    draft.DIRECTORY_URL = directoryInput(settings)
    storedAuthority.value = originalAuthority(settings, authorities.value)
    authority.value = storedAuthority.value
  },
  effective: (draft, settings) =>
    effectiveDraft(draft, authority.value, settings, authorities.value),
  required: (draft) => requiredSettings(authority.value, authorities.value, draft),
  touched: () => authority.value !== storedAuthority.value,
  fieldId,
  onSaved,
  onUnsupported: unsupported,
})
const { draft, dirty, saving } = form
watch(
  () => acme.value?.keyType,
  () => form.sync(),
)

const byName = computed(() => new Map(form.settings.value.map((item) => [item.name, item])))
const has = (name: string) => byName.value.has(name)
const shown = computed(() => shownFields(authority.value, authorities.value, draft.value))
const required = computed(() => requiredSettings(authority.value, authorities.value, draft.value))
const website = computed(() => safeHref(shown.value.website))
const hostnameOnly = computed(() => draft.value.ONLY_MAILCOW_HOSTNAME === true)
/** Settings a newer acme container publishes: shown with the control of their type. */
const further = computed(() => form.settings.value.filter((item) => !PLACED.has(item.name)))

const id = (name: string) => `acme-${name}`
function label(name: string): string {
  const key = settingLabelKey(name)
  if (key) return lt(key)
  const published = `acme.${name.toLowerCase()}`
  return hasLegacy(published) ? lt(published as LegacyKey) : name
}
/** What every field of a setting gets; the template adds what is special about one. */
function field(name: string) {
  return {
    id: id(name),
    setting: byName.value.get(name)!,
    label: label(name),
    errorsFor: form.errorsFor,
    disabled: saving.value,
    modelValue: draft.value[name]!,
    'onUpdate:modelValue': (value: SettingDraft) => {
      draft.value[name] = value
    },
  }
}

// Access data: the fields follow the chosen DNS provider.
const credentials = computed(
  () => byName.value.get('ACME_DNS_CREDENTIALS') as ServiceSettingCredentials | undefined,
)
const storedProvider = computed(() => {
  const setting = byName.value.get('ACME_DNS_PROVIDER')
  return setting?.type === 'choice' ? (setting.value ?? '') : ''
})
const provider = computed(() =>
  typeof draft.value.ACME_DNS_PROVIDER === 'string' ? draft.value.ACME_DNS_PROVIDER : '',
)
const dnsFields = computed(() =>
  credentials.value ? (credentialFields(credentials.value, provider.value) ?? []) : [],
)
/** Legacy `renderCredentials`: what is stored, what the file holds and what a save removes. */
const credentialState = computed(() => {
  const setting = credentials.value
  if (!setting) return { lines: [], warning: false }
  const typed = credentialEntries(
    setting,
    draft.value.ACME_DNS_CREDENTIALS as Record<string, string> | undefined,
    provider.value,
  ).map((entry) => entry.name)
  const used = provider.value || storedProvider.value
  const dropped = droppedNames(setting, typed, used !== storedProvider.value)
  const file = acme.value?.dnsCredentials.file ?? []
  const lines: string[] = []
  if (setting.names.length > 0) {
    lines.push(`${lt('acme.dns_credentials_ui')}: ${setting.names.join(', ')}`)
  }
  if (file.length > 0) {
    const key = setting.names.length > 0 ? 'dns_credentials_file_unused' : 'dns_credentials_file'
    lines.push(`${lt(`acme.${key}`)}: ${file.join(', ')}`)
  }
  if (dropped.length > 0) lines.push(`${lt('acme.dns_removed')} ${dropped.join(', ')}`)
  const none = typed.length === 0 && dropped.length === setting.names.length && file.length === 0
  if (none && used !== '') lines.push(lt('acme.dns_credentials_missing'))
  // A DNS API from mailcow.conf that the list does not offer: nothing is selected.
  if (storedProvider.value !== '' && provider.value === '') {
    lines.push(lt('acme.dns_unlisted', storedProvider.value))
  }
  return { lines, warning: dropped.length > 0 || none }
})

/** The element that shows a setting, null while the page does not show it. */
function fieldId(path: string): string | null {
  const [name = '', field] = path.split('.')
  switch (name) {
    case 'LE_STAGING':
      return id('authority')
    case 'DIRECTORY_URL':
      return shown.value.directory ? id(name) : id('authority')
    case 'ACME_EAB_KID':
    case 'ACME_EAB_HMAC_KEY':
      return shown.value.binding ? id(name) : null
    case 'ACME_CA_CERT':
      return shown.value.caCertificate ? id(name) : null
    case 'SKIP_IP_CHECK':
    case 'SKIP_HTTP_VERIFICATION':
      return shown.value.http ? id(name) : null
    case 'ACME_DNS_PROVIDER':
      return shown.value.dns ? id(name) : null
    case 'ACME_DNS_CREDENTIALS': {
      if (!shown.value.dns) return null
      const names = dnsFields.value.map((item) => item.name)
      if (field && names.includes(field)) return `${id(name)}-${field}`
      return names[0] ? `${id(name)}-${names[0]}` : id('ACME_DNS_PROVIDER')
    }
    default:
      return has(name) ? id(name) : null
  }
}

// What a save changes and causes (legacy `update()`), and where the values come from.
const summary = computed(() => summaryOf(form.patch.value))
const overrides = computed(() => overridesOf(form.settings.value))
const labels = (names: readonly string[]) => [...new Set(names.map(label))].join(', ')
const summaryText = computed(() => {
  const { count, names, authority: other, keyType } = summary.value
  if (count === 0) {
    const { stored, global, pending } = overrides.value
    const state = [
      stored.length ? `${lt('acme.overrides_ui')}: ${labels(stored)}.` : '',
      global.length ? `${lt('acme.overrides_global')}: ${labels(global)}.` : '',
      pending.length ? `${lt('acme.pending_list')}: ${labels(pending)}.` : '',
    ].filter(Boolean)
    return state.length > 0 ? state.join(' ') : lt('acme.no_changes')
  }
  return [
    count === 1 ? lt('acme.change_one') : lt('acme.changes', count),
    lt('acme.changes_apply'),
    names ? lt('acme.changes_names') : '',
    other ? lt('acme.changes_ca') : '',
    keyType ? lt('acme.changes_key_type') : '',
  ]
    .filter(Boolean)
    .join(' ')
})
/** One button, as the classic page: discard the edits, or without edits reset to mailcow.conf. */
const canReset = computed(() => !dirty.value && overrides.value.stored.length > 0)

const keyTypeLabel = (value: string) =>
  value === 'rsa' || value === 'ecdsa' ? t(`systemSettings.acme.keyTypes.${value}`) : value
const keyType = computed(() =>
  typeof draft.value.ACME_KEY_TYPE === 'string' ? draft.value.ACME_KEY_TYPE : '',
)
const tlsaWarning = computed(() => tlsaRecordMissing(acme.value, keyType.value))

const trusted = computed(() => {
  const list = acme.value?.caCertificates ?? []
  if (list.length === 0) return ''
  const names = list.map(
    (item) =>
      `${issuerName(item.subject)} (${lt('acme.valid_until')} ${
        item.notAfter ? fmt.dateTime(item.notAfter, 'date') : '-'
      })`,
  )
  const fromFile = list[0]!.source === 'file' ? ' (data/conf/acme/ca.pem)' : ''
  return `${lt('acme.ca_cert_in_use')}: ${names.join(', ')}${fromFile}`
})

/** Legacy `renderJob`: the last and the next check of the certificates. */
const jobText = computed(() => {
  const job = status.value?.jobs.find((item) => item.name === SERVICE)
  if (!job) return ''
  if (job.state === 'running') return lt('acme.running')
  const parts: string[] = []
  if (job.lastEndedAt) {
    const result =
      job.lastExitCode === 0
        ? lt('acme.result_ok')
        : job.lastExitCode === 3
          ? lt('acme.result_unvalidated')
          : job.lastExitCode === 4
            ? lt('acme.result_skip')
            : lt('acme.result_error')
    parts.push(`${lt('acme.last_run')}: ${fmt.dateTime(job.lastEndedAt)} (${result})`)
  }
  parts.push(
    `${lt('acme.next_run')}: ${job.nextRunAt ? fmt.dateTime(job.nextRunAt) : lt('acme.no_automatic_run')}`,
  )
  return parts.join(', ')
})

function changedValue(setting: ServiceSetting): string {
  if (setting.type === 'secret' || setting.type === 'credentials') {
    return setting.isSet ? lt('acme.secret_set') : t('systemSettings.services.notSet')
  }
  if (setting.type === 'bool') return t(setting.value ? 'lists.filters.yes' : 'lists.filters.no')
  if (setting.type === 'hosts') return (setting.value ?? []).join(', ') || '-'
  return setting.value || '-'
}

async function refreshStatus() {
  await statusQuery.refetch()
}
/** Legacy "Refresh": the state again; the form too while it holds no edit. */
async function refresh() {
  await Promise.all([statusQuery.refetch(), settingsQuery.refetch()])
  form.sync()
}

async function onSaved(saved: ServiceSettingsSaved, kind: 'save' | 'reset') {
  outcomes.value = [
    ...(saved.reloaded
      ? []
      : [
          {
            kind: 'warning' as const,
            message: lt('warning.service_settings_not_applied', SERVICE),
          },
        ]),
    {
      kind: 'success' as const,
      message: lt(
        kind === 'reset' ? 'success.service_settings_reset' : 'success.service_settings_saved',
      ),
    },
  ]
  await refreshStatus()
}
async function save(again = false) {
  outcomes.value = []
  if (again) await form.saveAgain()
  else await form.save()
}
async function revert() {
  outcomes.value = []
  if (!canReset.value) {
    form.discard()
    return
  }
  const confirmed = await confirm({
    title: lt('acme.reset_all'),
    description: lt('acme.reset_confirm'),
    confirmLabel: lt('acme.reset_all'),
    destructive: true,
  })
  if (confirmed) await form.reset()
}

const running = ref(false)
const jobRuns = ref(0)
const jobStarted = ref(false)
const jobProblem = shallowRef<ApiProblem | null>(null)
/** Legacy "Check now": the container checks and renews the certificates in the background. */
async function runNow() {
  if (running.value) return
  running.value = true
  jobRuns.value += 1
  jobStarted.value = false
  jobProblem.value = null
  try {
    await runServiceJobs(SERVICE)
    jobStarted.value = true
  } catch (error) {
    const problem = problemOf(error)
    // A service that does not answer is told with the classic text (`problem.*`).
    if (isUnsupported(problem)) unsupported()
    else jobProblem.value = problem
  } finally {
    running.value = false
    void client.invalidateQueries({ queryKey: queryKeys.auditEvents.all() })
    await refreshStatus()
  }
}

useLeaveGuard(
  computed(() => dirty.value || saving.value),
  'leaveGuard.body',
)
</script>

<template>
  <NotFoundPage
    v-if="!available"
    :back-to="{ name: 'system-settings' }"
    :back-label="t('nav.system')"
  />
  <section v-else class="flex min-w-0 flex-col gap-4" data-acme-page>
    <PageHeader :title="lt('acme.title')" :description="lt('acme.info')">
      <template #actions><HistoryLink target-type="service" :target-id="SERVICE" /></template>
    </PageHeader>

    <p v-if="notPublished" role="alert" :class="WARNING" data-acme-not-published>
      {{ lt('danger.service_unknown', SERVICE) }}
    </p>
    <ProblemMessage
      v-else-if="loadProblem"
      :problem="loadProblem"
      retry
      @retry="settingsQuery.data.value ? authoritiesQuery.refetch() : settingsQuery.refetch()"
    />
    <SettingsLoading v-else-if="!ready || !form.opened.value" :sections="2" />
    <template v-else>
      <p v-if="!form.opened.value.reachable" role="status" :class="WARNING" data-acme-unreachable>
        {{ lt('acme.unreachable') }}
      </p>
      <p
        v-if="status?.settingsError"
        role="alert"
        data-acme-settings-error
        class="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200"
      >
        {{ lt('acme.settings_error') }} {{ status.settingsError }}
      </p>
      <div
        v-if="acme?.skipLetsEncrypt"
        data-acme-skipped
        class="flex gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sky-900 dark:border-sky-900 dark:bg-sky-950 dark:text-sky-100"
      >
        <InfoIcon class="mt-0.5 size-5 shrink-0" />
        <LegacyText k="acme.skip_info" as="p" />
      </div>

      <section :class="CARD" aria-labelledby="acme-certificates">
        <h2 id="acme-certificates" :class="HEADING">{{ lt('acme.certificates') }}</h2>
        <ProblemMessage
          v-if="!status"
          :problem="problemOf(statusQuery.error.value)"
          retry
          @retry="statusQuery.refetch()"
        />
        <p v-if="status?.statusError" role="status" :class="WARNING" data-acme-status-error>
          {{ status.statusError }}
        </p>
        <AcmeCertificates
          :acme="acme"
          :refreshing="statusQuery.isFetching.value"
          @refresh="refresh"
        >
          <template #actions>
            <button
              type="button"
              data-acme-run
              :class="buttonVariants({})"
              :disabled="running"
              :aria-busy="running ? 'true' : 'false'"
              @click="runNow"
            >
              <SyncIcon />{{ lt('acme.run_now') }}
            </button>
          </template>
        </AcmeCertificates>
        <OutcomeAlert
          v-if="jobStarted"
          :key="jobRuns"
          :message="lt('success.service_job_started', SERVICE)"
          @dismiss="jobStarted = false"
        />
        <ProblemMessage :problem="jobProblem" data-acme-run-refused />
        <p class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
          <span v-if="jobText" data-acme-job>{{ jobText }}</span>
          <RouterLink
            v-if="router.hasRoute('operations-log')"
            :to="{ name: 'operations-log', params: { logType: SERVICE } }"
            class="text-link"
          >
            {{ lt('debug.logs') }}
          </RouterLink>
        </p>
      </section>

      <form
        class="flex min-w-0 flex-col gap-4"
        autocomplete="off"
        novalidate
        data-acme-form
        @submit.prevent="save(form.outdated.value)"
      >
        <ErrorSummary :id="form.form.summaryId" :items="form.form.summary.value" />

        <section :class="CARD" aria-labelledby="acme-ca">
          <h2 id="acme-ca" :class="HEADING">{{ lt('acme.ca') }}</h2>
          <FormField
            :id="id('authority')"
            :label="lt('acme.ca_choice')"
            :errors="form.errorsFor('LE_STAGING')"
          >
            <template #default="control">
              <select v-bind="control" v-model="authority" :disabled="saving" class="form-control">
                <option v-for="item in authorities" :key="item.id" :value="item.id">
                  {{ item.name }}
                </option>
                <option :value="OWN_CA">{{ lt('acme.ca_custom') }}</option>
              </select>
            </template>
          </FormField>
          <a
            v-if="website"
            :href="website"
            target="_blank"
            rel="noopener noreferrer"
            data-acme-website
            class="text-link -mt-2 gap-1.5 self-start text-sm"
            ><ExternalLinkIcon class="size-4" />{{ lt('acme.provider_website') }}</a
          >
          <p v-if="shown.test" role="status" :class="NOTE" data-acme-test>
            {{ lt('acme.ca_test_info') }}
          </p>
          <ServiceSettingField
            v-if="shown.directory && has('DIRECTORY_URL')"
            v-bind="field('DIRECTORY_URL')"
            :label="lt('acme.directory_url')"
            :placeholder="t('systemSettings.acme.placeholders.directoryUrl')"
            required
          >
            <template #help>{{ lt('acme.directory_url_info') }}</template>
          </ServiceSettingField>
          <template v-if="shown.binding">
            <ServiceSettingField
              v-if="has('ACME_EAB_KID')"
              v-bind="field('ACME_EAB_KID')"
              :required="required.has('ACME_EAB_KID')"
            >
              <template #help>{{ lt('acme.eab_info') }}</template>
            </ServiceSettingField>
            <ServiceSettingField
              v-if="has('ACME_EAB_HMAC_KEY')"
              v-bind="field('ACME_EAB_HMAC_KEY')"
              :required="required.has('ACME_EAB_HMAC_KEY')"
            >
              <template v-if="shown.bindingRequired" #note>
                <p :class="NOTE" data-acme-eab-required>{{ lt('acme.eab_required') }}</p>
              </template>
            </ServiceSettingField>
          </template>
          <ServiceSettingField
            v-if="shown.caCertificate && has('ACME_CA_CERT')"
            v-bind="field('ACME_CA_CERT')"
            :placeholder="t('systemSettings.acme.placeholders.caCertificate')"
          >
            <template #help><LegacyText k="acme.ca_cert_info" /></template>
            <template v-if="trusted" #note>
              <p class="text-sm text-muted" data-acme-trusted>{{ trusted }}</p>
            </template>
          </ServiceSettingField>
          <ServiceSettingField
            v-if="has('ACME_ACCOUNT_EMAIL')"
            v-bind="field('ACME_ACCOUNT_EMAIL')"
          >
            <template #help>{{ lt('acme.account_email_info') }}</template>
          </ServiceSettingField>
        </section>

        <section :class="CARD" aria-labelledby="acme-challenge">
          <h2 id="acme-challenge" :class="HEADING">{{ lt('acme.challenge') }}</h2>
          <ServiceSettingField
            v-if="has('ACME_DNS_CHALLENGE')"
            v-bind="field('ACME_DNS_CHALLENGE')"
            :states="{ off: lt('acme.challenge_http'), on: lt('acme.challenge_dns') }"
          >
            <template #help>
              <dl class="flex flex-col gap-1">
                <div>
                  <dt class="inline font-semibold">{{ lt('acme.challenge_http') }}:</dt>
                  {{ ' ' }}
                  <dd class="inline">{{ lt('acme.challenge_http_info') }}</dd>
                </div>
                <div>
                  <dt class="inline font-semibold">{{ lt('acme.challenge_dns') }}:</dt>
                  {{ ' ' }}
                  <dd class="inline">{{ lt('acme.challenge_dns_info') }}</dd>
                </div>
              </dl>
            </template>
          </ServiceSettingField>
          <template v-if="shown.http">
            <template v-for="name in HTTP_SETTINGS" :key="name">
              <ServiceSettingField v-if="has(name)" v-bind="field(name)">
                <template #help>{{ lt(INFO[name]) }}</template>
              </ServiceSettingField>
            </template>
          </template>
          <template v-if="shown.dns">
            <ServiceSettingField
              v-if="has('ACME_DNS_PROVIDER')"
              v-bind="field('ACME_DNS_PROVIDER')"
              :empty-option="lt('acme.dns_provider_choose')"
              required
            >
              <template #help><LegacyText k="acme.dns_provider_info" /></template>
              <template #note>
                <a
                  :href="DNS_GUIDES"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="text-link gap-1.5 self-start text-sm"
                  ><ExternalLinkIcon class="size-4" />{{ lt('acme.dns_docs') }}</a
                >
              </template>
            </ServiceSettingField>
            <ServiceSettingField
              v-if="credentials"
              v-bind="field('ACME_DNS_CREDENTIALS')"
              :selection="provider"
              :selection-stored="provider === storedProvider"
            />
            <div
              v-if="credentialState.lines.length"
              data-acme-credentials-state
              class="flex flex-col gap-1 text-sm"
              :class="credentialState.warning ? 'text-amber-900 dark:text-amber-200' : 'text-muted'"
            >
              <p v-for="line in credentialState.lines" :key="line" class="wrap-anywhere">
                {{ line }}
              </p>
            </div>
          </template>
        </section>

        <section :class="CARD" aria-labelledby="acme-names">
          <h2 id="acme-names" :class="HEADING">{{ lt('acme.names') }}</h2>
          <dl class="text-sm">
            <dt class="font-medium text-gray-800 dark:text-gray-200">{{ lt('acme.hostname') }}</dt>
            <dd>
              <code data-acme-hostname class="wrap-anywhere">{{ acme?.hostname || '-' }}</code>
            </dd>
          </dl>
          <template v-for="name in NAME_SETTINGS" :key="name">
            <ServiceSettingField
              v-if="has(name)"
              v-bind="field(name)"
              :placeholder="
                name === 'ADDITIONAL_SAN'
                  ? t('systemSettings.acme.placeholders.additionalNames')
                  : undefined
              "
              :disabled="saving || (hostnameOnly && HOSTNAME_ONLY_DISABLES.includes(name))"
            >
              <template #help>{{ lt(INFO[name]) }}</template>
            </ServiceSettingField>
          </template>
        </section>

        <section :class="CARD" aria-labelledby="acme-key">
          <h2 id="acme-key" :class="HEADING">{{ lt('acme.key') }}</h2>
          <ServiceSettingField
            v-if="has('ACME_KEY_TYPE')"
            v-bind="field('ACME_KEY_TYPE')"
            :option-label="keyTypeLabel"
            inline
          >
            <template #help>{{ lt('acme.key_type_info') }}</template>
            <template v-if="tlsaWarning" #note>
              <p role="status" :class="NOTE" data-acme-tlsa>
                {{ lt('acme.key_type_tlsa', keyTypeLabel(keyType)) }}
              </p>
            </template>
          </ServiceSettingField>
        </section>

        <section v-if="further.length" :class="CARD" aria-labelledby="acme-further">
          <h2 id="acme-further" :class="HEADING">{{ lt('admin.advanced_settings') }}</h2>
          <ServiceSettingField
            v-for="setting in further"
            :key="setting.name"
            v-bind="field(setting.name)"
            :selection="setting.type === 'credentials' ? selectionOf(setting, draft) : ''"
          />
        </section>

        <div :class="CARD" data-acme-actions>
          <div
            v-if="form.outdated.value"
            data-outdated
            role="alert"
            class="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100"
          >
            <WarningIcon class="mt-0.5 size-5 shrink-0" />
            <div class="min-w-0">
              <p class="font-semibold">{{ t('sections.outdated.title') }}</p>
              <p class="mt-1 text-sm">
                {{
                  t(
                    form.changedElsewhere.value.length
                      ? 'sections.outdated.body'
                      : 'problem.status.412',
                  )
                }}
              </p>
              <ul v-if="form.changedElsewhere.value.length" class="mt-2 list-disc ps-5 text-sm">
                <li
                  v-for="setting in form.changedElsewhere.value"
                  :key="setting.name"
                  class="wrap-anywhere"
                >
                  {{
                    t('sections.outdated.savedAs', {
                      field: label(setting.name),
                      value: changedValue(setting),
                    })
                  }}
                </li>
              </ul>
            </div>
          </div>
          <ProblemMessage :problem="form.problem.value" />
          <div
            v-if="form.unplaced.value.length"
            role="alert"
            data-acme-refused
            class="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200"
          >
            <p v-for="message in form.unplaced.value" :key="message">{{ message }}</p>
          </div>
          <OutcomeAlert
            v-for="outcome in outcomes"
            :key="outcome.message"
            :kind="outcome.kind"
            :message="outcome.message"
            @dismiss="outcomes = outcomes.filter((item) => item !== outcome)"
          />
          <p class="text-sm text-muted" data-acme-changes>{{ summaryText }}</p>
          <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <template v-if="form.outdated.value">
              <button
                type="button"
                :class="buttonVariants({ variant: 'outline' })"
                :disabled="saving"
                @click="form.discardOutdated()"
              >
                {{ t('sections.discard') }}
              </button>
              <button type="submit" :class="buttonVariants({})" :disabled="saving">
                {{ saving ? t('sections.saving') : t('sections.saveAgain') }}
              </button>
            </template>
            <template v-else>
              <button
                type="button"
                data-acme-revert
                :class="buttonVariants({ variant: 'outline' })"
                :disabled="saving || (!dirty && !canReset)"
                @click="revert"
              >
                {{ canReset ? lt('acme.reset_all') : lt('acme.discard') }}
              </button>
              <button
                type="submit"
                data-acme-save
                :class="buttonVariants({})"
                :disabled="saving || !dirty"
                :aria-busy="saving ? 'true' : 'false'"
              >
                {{ saving ? t('sections.saving') : lt('acme.save') }}
              </button>
            </template>
          </div>
        </div>
      </form>
    </template>
  </section>
</template>
