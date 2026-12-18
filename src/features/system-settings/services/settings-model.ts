// UI 015: the form rules of service settings, by setting type (mailcow's nine types, API
// `ServiceSetting`). Nothing here knows a service: a page is built from what the API publishes.
// - A draft holds what the form shows. A secret and access data start empty and are sent only
//   when typed; they are never read.
// - A change sends only the values that differ, each in the JSON form of its type.
// - The checks before sending are those of the classic page (`js/site/admin.js`, `invalid()`),
//   applied to changed values only; the API checks everything again (`ServiceSettingsPatch`).
import type {
  FieldViolation,
  ServiceCredentialField,
  ServiceCredentialInput,
  ServiceSetting,
  ServiceSettingCredentials,
  ServiceSettingsPatch,
} from '@/api'

/** Typed access data: by field name, or free `NAME=value` lines when nothing lists the fields. */
export type CredentialDraft = Record<string, string> | string
export type SettingDraft = boolean | string | CredentialDraft
export type ServiceDraft = Record<string, SettingDraft>
/** A value the form shows for a setting that has none of its own; it is not a change. */
export type ShownValues = Readonly<Record<string, string | boolean | undefined>>

type PatchValue = ServiceSettingsPatch['values'][string]

export interface DraftIssue {
  /** The setting, or `<setting>.<field>` for a field of access data. */
  path: string
  kind:
    'required' | 'invalid' | 'unknown' | 'credentialHttps' | 'credentialText' | 'credentialUnknown'
  name: string
  field?: string
  /** The selecting value a field does not belong to (`credentialUnknown`). */
  selection?: string
}

export function parseHosts(text: string): string[] {
  return text
    .split(',')
    .map((host) => host.trim())
    .filter((host) => host !== '')
}

const sameText = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/** The listed value a choice holds, whatever its letter case; empty when the list lacks it. */
function listed(setting: Extract<ServiceSetting, { type: 'choice' }>, value: string | null) {
  if (value === null) return ''
  return setting.choices.find((choice) => sameText(choice.value, value))?.value ?? ''
}

export function draftOf(setting: ServiceSetting, shown?: string | boolean): SettingDraft {
  switch (setting.type) {
    case 'bool':
      return typeof shown === 'boolean' ? shown : setting.value === true
    case 'hosts':
      return (setting.value ?? []).join(', ')
    case 'choice':
      return listed(setting, setting.value ?? (typeof shown === 'string' ? shown : null))
    case 'secret':
      return ''
    case 'credentials':
      return setting.fieldSets === null ? '' : {}
    default:
      return setting.value ?? (typeof shown === 'string' ? shown : '')
  }
}

export function draftFor(
  settings: readonly ServiceSetting[],
  shown: ShownValues = {},
): ServiceDraft {
  return Object.fromEntries(
    settings.map((setting) => [setting.name, draftOf(setting, shown[setting.name])]),
  )
}

/** The fields of access data for a selecting value; null when nothing lists them (free lines). */
export function credentialFields(
  setting: ServiceSettingCredentials,
  selection: string,
): ServiceCredentialField[] | null {
  if (setting.fieldSets === null) return null
  return setting.fieldSets.find((set) => set.selection === selection)?.fields ?? []
}

/** The value in the draft that selects the fields of access data. */
export function selectionOf(setting: ServiceSettingCredentials, draft: ServiceDraft): string {
  const value = setting.selectedBy ? draft[setting.selectedBy] : ''
  return typeof value === 'string' ? value : ''
}

/** The typed access data as the API takes it. */
export function credentialEntries(
  setting: ServiceSettingCredentials,
  draft: CredentialDraft | undefined,
  selection: string,
): ServiceCredentialInput[] {
  if (typeof draft === 'string') {
    return draft
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('#'))
      .map((line) => {
        const at = line.indexOf('=')
        return at < 0
          ? { name: line, value: '' }
          : { name: line.slice(0, at).trim(), value: line.slice(at + 1).trim() }
      })
  }
  return (credentialFields(setting, selection) ?? []).flatMap((field) => {
    const value = (draft?.[field.name] ?? '').trim()
    return value === '' ? [] : [{ name: field.name, value }]
  })
}

function changeOf(
  setting: ServiceSetting,
  value: SettingDraft | undefined,
  draft: ServiceDraft,
  shown: string | boolean | undefined,
): PatchValue | undefined {
  switch (setting.type) {
    case 'bool': {
      const base = setting.value ?? (typeof shown === 'boolean' ? shown : false)
      return typeof value === 'boolean' && value !== base ? value : undefined
    }
    case 'hosts': {
      const hosts = parseHosts(typeof value === 'string' ? value : '')
      const base = setting.value ?? []
      return hosts.length === base.length && hosts.every((host, i) => sameText(host, base[i]!))
        ? undefined
        : hosts
    }
    case 'choice': {
      // Nothing selected keeps what is set: a choice cannot be emptied, only reset.
      if (typeof value !== 'string' || value === '') return undefined
      const base = setting.value ?? (typeof shown === 'string' ? shown : null)
      return base !== null && sameText(value, base) ? undefined : value
    }
    case 'secret': {
      const typed = typeof value === 'string' ? value.trim() : ''
      return typed === '' ? undefined : typed
    }
    case 'credentials': {
      const entries = credentialEntries(
        setting,
        value as CredentialDraft | undefined,
        selectionOf(setting, draft),
      )
      return entries.length > 0 ? entries : undefined
    }
    default: {
      const text = (typeof value === 'string' ? value : '').replace(/\r/g, '').trim()
      return text === (setting.value ?? '') ? undefined : text
    }
  }
}

/** The change to send, or null when the form holds none. */
export function buildPatch(
  settings: readonly ServiceSetting[],
  draft: ServiceDraft,
  shown: ShownValues = {},
): ServiceSettingsPatch | null {
  const values: ServiceSettingsPatch['values'] = {}
  for (const setting of settings) {
    const change = changeOf(setting, draft[setting.name], draft, shown[setting.name])
    if (change !== undefined) values[setting.name] = change
  }
  // Another selecting value takes none of the stored access data (legacy `changes()`).
  for (const setting of settings) {
    if (
      setting.type === 'credentials' &&
      !(setting.name in values) &&
      setting.selectedBy !== null &&
      setting.selectedBy in values &&
      setting.names.length > 0
    ) {
      values[setting.name] = []
    }
  }
  return Object.keys(values).length > 0 ? { values } : null
}

/** Legacy "Reset to mailcow.conf": every value an interface stored. */
export function resetPatch(settings: readonly ServiceSetting[]): ServiceSettingsPatch | null {
  const names = settings.filter((setting) => setting.source === 'interface')
  return names.length > 0
    ? { values: Object.fromEntries(names.map((setting) => [setting.name, null])) }
    : null
}

/** The stored names that saving removes: sent access data replaces all of it. */
export function droppedNames(
  setting: ServiceSettingCredentials,
  typed: readonly string[],
  selectionChanged: boolean,
): string[] {
  if (typed.length === 0 && !selectionChanged) return []
  return setting.names.filter((name) => !typed.includes(name))
}

const HTTPS = /^https:\/\/[^\s"'`\\]+$/i
const CREDENTIAL_HTTPS = /^https:\/\/[^\s"'`\\<>]+$/i
const CREDENTIAL_TEXT = /^([A-Za-z0-9_][A-Za-z0-9._~:+=@,-]*)?$/
const CREDENTIAL_LINE = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/

function credentialIssues(
  setting: ServiceSettingCredentials,
  entries: readonly ServiceCredentialInput[],
  fields: readonly ServiceCredentialField[] | null,
): DraftIssue[] {
  const { name } = setting
  if (fields === null) {
    const bad = entries.some(
      (entry) => !CREDENTIAL_LINE.test(entry.name) || /[\s'\\]/.test(entry.value),
    )
    return bad ? [{ path: name, kind: 'invalid', name }] : []
  }
  return entries.flatMap((entry): DraftIssue[] => {
    const type = fields.find((field) => field.name === entry.name)?.type
    const at = { path: `${name}.${entry.name}`, name, field: entry.name }
    if (/[\s'\\]/.test(entry.value)) return [{ ...at, kind: 'invalid' }]
    if (type === 'text' && !CREDENTIAL_TEXT.test(entry.value)) {
      return [{ ...at, kind: 'credentialText' }]
    }
    if (type === 'url' && !CREDENTIAL_HTTPS.test(entry.value)) {
      return [{ ...at, kind: 'credentialHttps' }]
    }
    return []
  })
}

function refusedByType(setting: ServiceSetting, sent: PatchValue, draft: SettingDraft | undefined) {
  if (typeof sent !== 'string') {
    // Legacy checks the characters of the field; the API checks each name.
    return (
      setting.type === 'hosts' && typeof draft === 'string' && !/^[a-z0-9.*,\s-]*$/i.test(draft)
    )
  }
  switch (setting.type) {
    case 'url':
      return sent !== '' && !HTTPS.test(sent)
    case 'email':
      return !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(sent)
    case 'text':
      return sent !== '' && !/^[A-Za-z0-9._~:+/=-]{1,256}$/.test(sent)
    case 'secret':
      return !/^[A-Za-z0-9_+/=-]{8,512}$/.test(sent)
    case 'pem':
      return (
        sent !== '' && (!sent.includes('-----BEGIN CERTIFICATE-----') || /PRIVATE KEY/.test(sent))
      )
    default:
      return false
  }
}

function missing(setting: ServiceSetting, value: SettingDraft | undefined): boolean {
  if (typeof value !== 'string') return false
  if (value.trim() !== '') return false
  // A set secret is kept, and so is a value the list of a choice does not offer.
  if (setting.type === 'secret') return !setting.isSet
  if (setting.type === 'choice') return setting.value === null || setting.value === ''
  return setting.type !== 'credentials'
}

/**
 * What stops a save before it is sent: required settings without a value, and changed values
 * their type refuses. Unchanged values are not judged: they are not sent.
 */
export function draftIssues(
  settings: readonly ServiceSetting[],
  draft: ServiceDraft,
  patch: ServiceSettingsPatch | null,
  required: ReadonlySet<string>,
): DraftIssue[] {
  return settings.flatMap((setting): DraftIssue[] => {
    const { name } = setting
    const value = draft[name]
    if (required.has(name) && missing(setting, value)) {
      return [{ path: name, kind: 'required', name }]
    }
    const sent = patch?.values[name]
    if (sent === undefined || sent === null) return []
    if (setting.type === 'credentials') {
      return credentialIssues(
        setting,
        sent as ServiceCredentialInput[],
        credentialFields(setting, selectionOf(setting, draft)),
      )
    }
    return refusedByType(setting, sent, value) ? [{ path: name, kind: 'invalid', name }] : []
  })
}

/**
 * The refusals of a `422` by form field. The API names every bad entry under `values.<NAME>`,
 * an entry of a list under `values.<NAME>.<index>` and a member of it below that.
 */
export function violationIssues(
  errors: ReadonlyMap<string, readonly FieldViolation[]>,
  settings: readonly ServiceSetting[],
  patch: ServiceSettingsPatch,
  draft: ServiceDraft,
): DraftIssue[] {
  const issues: DraftIssue[] = []
  for (const [path, violations] of errors) {
    const [root, name, index] = path.split('.')
    if (root !== 'values' || !name) continue
    const setting = settings.find((item) => item.name === name)
    const violation = violations[0]
    if (!violation) continue
    const format = violation.params?.format
    if (!setting || violation.code === 'unknownField') {
      issues.push({ path: name, kind: 'unknown', name })
      continue
    }
    const sent = patch.values[name]
    const entry =
      setting.type === 'credentials' && index !== undefined && Array.isArray(sent)
        ? (sent[Number(index)] as ServiceCredentialInput | undefined)
        : undefined
    if (setting.type !== 'credentials' || !entry || typeof entry !== 'object') {
      issues.push({ path: name, kind: 'invalid', name })
      continue
    }
    const selection = selectionOf(setting, draft)
    const shown = credentialFields(setting, selection)?.some((field) => field.name === entry.name)
    const at = { path: shown ? `${name}.${entry.name}` : name, name, field: entry.name }
    if (violation.code === 'notInList') issues.push({ ...at, kind: 'credentialUnknown', selection })
    else if (format === 'httpsUrl') issues.push({ ...at, kind: 'credentialHttps' })
    else if (format === 'credentialText') issues.push({ ...at, kind: 'credentialText' })
    else issues.push({ ...at, kind: 'invalid' })
  }
  return issues
}
