// UI 015: the form of one service's settings, for any service. It holds the draft, sends only what
// changed with the version tag that was read, and resets the values an interface stored.
// - Secrets and access data are never read. What is typed lives in this draft only and goes out in
//   a direct client call (`useSecretRequest`), never through a query or mutation cache. A save
//   empties their fields, and so does leaving the page (conventions "Secrets"). A refused save
//   keeps them with the rest of the input, so that the correction does not start over.
// - A `412` keeps the input, reloads the settings and offers "Save again" against the reloaded
//   version (conventions "Editing and conflicts"). Nothing is retried on its own.
// - A `422` names every bad entry; each is shown on its field with mailcow's own text.
import { useQueryClient } from '@tanstack/vue-query'
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import {
  ApiProblem,
  queryKeys,
  type ServiceSetting,
  type ServiceSettings,
  type ServiceSettingsPatch,
} from '@/api'
import { lt } from '@/i18n'
import { useProblemForm } from '@/shared/composables/useProblemForm'
import { useSecretRequest } from '@/shared/composables/useSecretRequest'
import { useVersionedSave } from '@/shared/composables/useVersionedSave'

import {
  serviceSettingsOptions,
  updateServiceSettings,
  type ServiceSettingsSaved,
} from '../api/service-settings'
import {
  buildPatch,
  draftFor,
  draftIssues,
  resetPatch,
  selectionOf,
  violationIssues,
  type DraftIssue,
  type ServiceDraft,
  type ShownValues,
} from './settings-model'

export interface ServiceSettingsFormOptions {
  service: string
  /** The settings as read, once everything the first draft needs is there. */
  settings: () => ServiceSettings | undefined
  /** Values shown for settings that have none of their own; they are not changes. */
  shown?: () => ShownValues
  /** Page state that is reset with the draft, and fields that start with another text. */
  prepare?: (draft: ServiceDraft, settings: readonly ServiceSetting[]) => void
  /** The draft as it is compared and sent, for values the page derives from its own controls. */
  effective?: (draft: ServiceDraft, settings: readonly ServiceSetting[]) => ServiceDraft
  required?: (draft: ServiceDraft) => ReadonlySet<string>
  /** An edit that changes no value yet, for example another choice whose fields are empty. */
  touched?: () => boolean
  /** The element of a field path (`NAME` or `NAME.FIELD`), null when the form does not show it. */
  fieldId: (path: string) => string | null
  onSaved: (saved: ServiceSettingsSaved, kind: 'save' | 'reset') => void | Promise<void>
  /** The installation does not offer service settings (`409` without a problem type). */
  onUnsupported: () => void
}

/** `409` with `about:blank`: the installation is older than mailcow 2026-12. */
export function isUnsupported(problem: ApiProblem | null | undefined): boolean {
  return problem?.kind === 'problem' && problem.status === 409 && problem.problemName === null
}

export function useServiceSettingsForm(options: ServiceSettingsFormOptions) {
  const { t } = useI18n()
  const client = useQueryClient()
  const key = queryKeys.systemSettings.serviceSettings(options.service)
  const draft = ref<ServiceDraft>({})
  /** The version the form was filled from: a save sends what differs from it, nothing else. */
  const opened = shallowRef<ServiceSettings>()
  /** The version whose tag a save sends: the opened one, or the reloaded one after a `412`. */
  const base = shallowRef<ServiceSettings>()
  /** Refusals of entries the form has no field for. */
  const unplaced = shallowRef<string[]>([])
  const form = useProblemForm({ fieldId: options.fieldId })
  const secret = useSecretRequest((body: ServiceSettingsPatch, ifMatch: string) =>
    updateServiceSettings(options.service, body, ifMatch),
  )
  const versioned = useVersionedSave({
    current: () => base.value,
    refetch: () => client.fetchQuery({ ...serviceSettingsOptions(options.service), staleTime: 0 }),
  })

  const settings = computed(() => opened.value?.settings ?? [])
  const shown = () => options.shown?.() ?? {}
  const patch = computed(() => {
    const list = settings.value
    return buildPatch(list, options.effective?.(draft.value, list) ?? draft.value, shown())
  })
  const dirty = computed(() => patch.value !== null || options.touched?.() === true)

  function clearMessages() {
    unplaced.value = []
    form.clear()
  }

  /** Legacy `fill()`: the form shows the values as read; typed secrets are gone. */
  function fill(from: ServiceSettings | undefined = options.settings()) {
    if (!from) return
    opened.value = from
    base.value = from
    const next = draftFor(from.settings, shown())
    options.prepare?.(next, from.settings)
    draft.value = next
  }

  /** Takes newly read values while the form holds no edit (legacy "Refresh"). */
  function sync() {
    if (!versioned.pending.value && !dirty.value && !versioned.outdated.value) fill()
  }
  watch(() => options.settings(), sync, { immediate: true })

  // Another selecting value has other fields: what was typed for the old ones is dropped.
  watch(
    () =>
      settings.value.flatMap((setting) =>
        setting.type === 'credentials' && setting.selectedBy
          ? [`${setting.name}=${selectionOf(setting, draft.value)}`]
          : [],
      ),
    (now, before) => {
      now.forEach((entry, index) => {
        if (entry === before[index]) return
        const name = entry.slice(0, entry.indexOf('='))
        const setting = settings.value.find((item) => item.name === name)
        if (setting?.type === 'credentials' && typeof draft.value[name] === 'object') {
          draft.value[name] = {}
        }
      })
    },
  )

  function forgetSecrets() {
    for (const setting of settings.value) {
      if (setting.type === 'secret') draft.value[setting.name] = ''
      else if (setting.type === 'credentials') {
        draft.value[setting.name] = setting.fieldSets === null ? '' : {}
      }
    }
  }
  onScopeDispose(forgetSecrets)

  function message(issue: DraftIssue): string {
    switch (issue.kind) {
      case 'required':
        return t('validation.required')
      case 'unknown':
        return lt('danger.service_setting_unknown', issue.name)
      case 'credentialHttps':
        return lt('danger.service_credential_https', issue.field ?? issue.name)
      case 'credentialText':
        return lt('danger.service_credential_text', issue.field ?? issue.name)
      case 'credentialUnknown':
        return lt('danger.service_credential_unknown', issue.field ?? '', issue.selection ?? '')
      default:
        return lt('danger.service_setting_invalid', issue.field ?? issue.name)
    }
  }

  async function show(issues: readonly DraftIssue[]) {
    const placed: Record<string, string[]> = {}
    const other: string[] = []
    for (const issue of issues) {
      const text = message(issue)
      if (options.fieldId(issue.path) === null) other.push(text)
      else placed[issue.path] = [...(placed[issue.path] ?? []), text]
    }
    unplaced.value = other
    await form.setClientMessages(placed)
  }

  async function send(body: ServiceSettingsPatch, kind: 'save' | 'reset') {
    const sentDraft = { ...draft.value }
    try {
      const result = await versioned.save(body, async (input, ifMatch) => {
        const saved = await secret.run(input, ifMatch)
        if (!saved) {
          throw secret.problem.value ?? ApiProblem.fromParts({ kind: 'network', cause: null })
        }
        return saved
      })
      if (result.status === 'saved') {
        client.setQueryData(key, result.result.settings)
        fill(result.result.settings)
        void client.invalidateQueries({ queryKey: queryKeys.auditEvents.all() })
        await options.onSaved(result.result, kind)
      } else if (result.status === 'failed') {
        const failure = result.problem
        if (isUnsupported(failure)) options.onUnsupported()
        else if (failure.fieldErrors.size > 0) {
          await show(violationIssues(failure.fieldErrors, settings.value, body, sentDraft))
        } else await form.setProblem(failure)
      }
    } finally {
      secret.clear()
    }
  }

  async function save() {
    if (versioned.pending.value || !opened.value) return
    clearMessages()
    const issues = draftIssues(
      settings.value,
      draft.value,
      patch.value,
      options.required?.(draft.value) ?? new Set(),
    )
    if (issues.length > 0) {
      await show(issues)
      return
    }
    if (patch.value) await send(patch.value, 'save')
  }

  /**
   * After a `412`: the same changes with the tag of the reloaded version. What the user did not
   * touch is not sent, so a value changed elsewhere stays as it was saved there.
   */
  async function saveAgain() {
    if (versioned.pending.value) return
    if (versioned.latest.value) base.value = versioned.latest.value
    await save()
  }

  /** After a `412`: the reloaded values instead of the input. */
  function discardOutdated() {
    const latest = versioned.discard()
    clearMessages()
    fill(latest ?? options.settings())
  }

  /** Legacy "Discard": the values as read. */
  function discard() {
    if (versioned.pending.value) return
    clearMessages()
    versioned.discard()
    fill()
  }

  /** Legacy "Reset to mailcow.conf": removes every value an interface stored. */
  async function reset() {
    const body = resetPatch(settings.value)
    if (versioned.pending.value || !body) return
    clearMessages()
    await send(body, 'reset')
  }

  /** The settings that changed elsewhere since the form was filled, after a `412`. */
  const changedElsewhere = computed(() => {
    const latest = versioned.latest.value
    if (!latest || !opened.value) return []
    return latest.settings.filter((setting) => {
      const before = opened.value!.settings.find((item) => item.name === setting.name)
      return JSON.stringify(stateOf(before)) !== JSON.stringify(stateOf(setting))
    })
  })

  return {
    draft,
    opened,
    settings,
    patch,
    dirty,
    saving: versioned.pending,
    outdated: versioned.outdated,
    changedElsewhere,
    /** A refusal that is not about a field, for `ProblemMessage`. */
    problem: form.formProblem,
    unplaced,
    form,
    errorsFor: (path: string) => form.errorsFor(path),
    fill,
    sync,
    save,
    saveAgain,
    discard,
    discardOutdated,
    reset,
  }
}

/** What a change elsewhere can alter in a setting; a secret only in whether it is set. */
function stateOf(setting: ServiceSetting | undefined) {
  if (!setting) return null
  if (setting.type === 'secret') return [setting.source, setting.isSet]
  if (setting.type === 'credentials') return [setting.source, setting.isSet, setting.names]
  return [setting.source, setting.value]
}
