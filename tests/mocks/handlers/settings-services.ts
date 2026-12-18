// UI 015: the six operations of the contract's service-settings module. Administrators only; an
// installation without service settings (mailcow 2026-11) answers every one of them with `409`
// (`about:blank`). A change is checked entry by entry as `ServiceSettingsPatch` describes and
// stored whole or not at all. Sent secrets and access data are checked and then forgotten: the
// state keeps only that a secret is set and the names of the access data.
import type { ServiceCredentialInput } from '@/api'

import {
  serviceEtag,
  serviceSettings,
  serviceStatus,
  type MockService,
  type MockSettingDefinition,
} from '../factories/service-settings'
import type { ScenarioState } from '../scenarios/state'
import { http, problem, requireAccount, scenario } from './context'

type Violation = { code: string; message: string; params?: Record<string, unknown> }
type Errors = Record<string, Violation[]>

const HOST_LABEL = '[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?'
const HOST = new RegExp(
  `^(\\*\\.${HOST_LABEL}(\\.${HOST_LABEL})+|${HOST_LABEL}(\\.${HOST_LABEL})*(\\.\\*)?)$`,
)
const HTTPS_URL = /^https:\/\/[^\s"'`\\]+$/i
const CERTIFICATES =
  /^(-----BEGIN CERTIFICATE-----\n[A-Za-z0-9+/=\n]+\n-----END CERTIFICATE-----\s*)+$/

function refused(state: ScenarioState): Response | null {
  const account = requireAccount(state)
  if (account instanceof Response) return account
  if (account.role !== 'admin') return problem(403, 'forbidden')
  return state.settings.services.supported
    ? null
    : problem(409, null, { detail: 'Service settings require mailcow 2026-12.' })
}

function find(state: ScenarioState, name: string): MockService | Response {
  return state.settings.services.services[name] ?? problem(404, null)
}

const invalid = (format: string): Violation => ({
  code: 'invalidFormat',
  message: 'The value has an invalid format.',
  params: { format },
})

function page<T>(items: T[], url: URL) {
  const limit = Number(url.searchParams.get('limit') ?? 25)
  const offset = Number(url.searchParams.get('offset') ?? 0)
  return {
    data: items.slice(offset, offset + limit),
    meta: { total: items.length, limit, offset },
  }
}

/** The selecting value of access data: the one sent, else the stored or reported one. */
function selection(
  service: MockService,
  definition: MockSettingDefinition,
  values: Record<string, unknown>,
): string | null {
  const by = definition.selectedBy
  if (!by) return null
  const sent = values[by]
  if (typeof sent === 'string') return sent
  const known = service.stored[by] ?? service.global[by] ?? service.conf[by]
  return typeof known === 'string' && known !== '' ? known : null
}

function checkCredentials(
  service: MockService,
  definition: MockSettingDefinition,
  path: string,
  value: unknown[],
  values: Record<string, unknown>,
  errors: Errors,
): void {
  const add = (at: string, violation: Violation) =>
    (errors[at] = [...(errors[at] ?? []), violation])
  if (value.length > 50) {
    add(path, { code: 'tooMany', message: 'Too many entries.', params: { max: 50 } })
    return
  }
  if (value.length > 0 && definition.selectedBy && values[definition.selectedBy] === null) {
    add(path, {
      code: 'conflictsWith',
      message: 'Conflicts with another field.',
      params: { field: `values.${definition.selectedBy}` },
    })
    return
  }
  const selected = selection(service, definition, values)
  const fields =
    definition.fieldSets && selected !== null
      ? (definition.fieldSets.find((set) => set.selection === selected)?.fields ?? [])
      : null
  const seen = new Map<string, number>()
  value.forEach((entry, index) => {
    const { name, value: secret } = entry as ServiceCredentialInput
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(name)) {
      add(`${path}.${index}.name`, invalid('credentialName'))
      return
    }
    if (seen.has(name)) {
      add(`${path}.${index}.name`, {
        code: 'duplicate',
        message: 'Sent twice.',
        params: { duplicateOf: `${path}.${seen.get(name)}.name` },
      })
      return
    }
    seen.set(name, index)
    const known = fields?.find((item) => item.name === name)
    if (fields && !known) {
      add(`${path}.${index}.name`, {
        code: 'notInList',
        message: 'Not a field of the selected entry.',
        params: { allowed: fields.map((item) => item.name) },
      })
    } else if (/[\s\u0000-\u001f\u007f'\\]/.test(secret)) {
      add(`${path}.${index}.value`, invalid('credentialValue'))
    } else if (known?.type === 'url' && secret !== '' && !HTTPS_URL.test(secret)) {
      add(`${path}.${index}.value`, invalid('httpsUrl'))
    } else if (known?.type === 'text' && !/^([A-Za-z0-9_][A-Za-z0-9._~:+=@,-]*)?$/.test(secret)) {
      add(`${path}.${index}.value`, invalid('credentialText'))
    }
  })
}

/** The violations of one entry, by the rules of `ServiceSettingsPatch`. */
function check(
  service: MockService,
  name: string,
  value: unknown,
  values: Record<string, unknown>,
  errors: Errors,
): void {
  const path = `values.${name}`
  const definition = service.definitions.find((item) => item.name === name)
  if (!definition) {
    errors[path] = [{ code: 'unknownField', message: 'Unknown setting.' }]
    return
  }
  if (value === null) return
  const wrongType = (expected: string) => {
    errors[path] = [{ code: 'invalidType', message: 'Wrong type.', params: { expected } }]
  }
  switch (definition.type) {
    case 'bool':
      if (typeof value !== 'boolean') wrongType('boolean')
      return
    case 'hosts':
      if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
        wrongType('array')
        return
      }
      value.forEach((host: string, index) => {
        if (host.length > 253 || !HOST.test(host.trim().toLowerCase())) {
          errors[`${path}.${index}`] = [invalid('serviceHostName')]
        }
      })
      return
    case 'credentials':
      if (!Array.isArray(value) || value.some((item) => typeof item !== 'object')) {
        wrongType('array')
        return
      }
      checkCredentials(service, definition, path, value, values, errors)
      return
  }
  if (typeof value !== 'string') {
    wrongType('string')
    return
  }
  const text = value.trim()
  const fail = (format: string) => (errors[path] = [invalid(format)])
  switch (definition.type) {
    case 'url':
      if (text !== '' && (!HTTPS_URL.test(text) || /\/\.\.?(\/|\?|#|$)|%2e/i.test(text)))
        fail('httpsUrl')
      break
    case 'email':
      if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+$/.test(text)) fail('email')
      break
    case 'text':
      if (!/^[A-Za-z0-9._~:+/=-]{0,256}$/.test(text)) fail('serviceText')
      break
    case 'secret':
      if (!/^([A-Za-z0-9_+/=-]{8,512})?$/.test(text)) fail('serviceSecret')
      break
    case 'pem':
      if (text !== '' && !CERTIFICATES.test(text.replace(/\r/g, ''))) fail('pemCertificates')
      break
    case 'choice': {
      const allowed = (definition.choices ?? []).map((choice) => choice.value)
      if (!allowed.some((choice) => choice.toLowerCase() === text.toLowerCase())) {
        errors[path] = [{ code: 'notInList', message: 'Not in the list.', params: { allowed } }]
      }
      break
    }
  }
}

function store(service: MockService, name: string, value: unknown): void {
  const definition = service.definitions.find((item) => item.name === name)!
  delete service.stored[name]
  delete service.storedSecrets[name]
  delete service.storedCredentials[name]
  if (value === null) return
  const text = typeof value === 'string' ? value.trim() : ''
  if (definition.type === 'secret') service.storedSecrets[name] = text !== ''
  else if (definition.type === 'credentials') {
    service.storedCredentials[name] = (value as ServiceCredentialInput[]).map((item) => item.name)
  } else if (definition.type === 'hosts') {
    service.stored[name] = (value as string[]).map((host) => host.trim().toLowerCase())
  } else if (definition.type === 'choice') {
    const sent = text.toLowerCase()
    service.stored[name] =
      definition.choices?.find((choice) => choice.value.toLowerCase() === sent)?.value ?? sent
  } else service.stored[name] = typeof value === 'string' ? text : (value as boolean)
}

export const settingsServiceHandlers = [
  http.get('/settings/services', ({ request, response }) => {
    const state = scenario()
    const denied = refused(state)
    if (denied) return response.untyped(denied)
    const q = (new URL(request.url).searchParams.get('q') ?? '').trim().toLowerCase()
    const services = Object.values(state.settings.services.services)
      .filter((service) => service.name.includes(q))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((service) => ({
        name: service.name,
        containerName: service.containerName,
        settingCount: service.definitions.length,
        publishedAt: service.startedAt,
      }))
    return response(200).json(page(services, new URL(request.url)))
  }),
  http.get('/settings/services/{service}', ({ params, response }) => {
    const state = scenario()
    const denied = refused(state)
    if (denied) return response.untyped(denied)
    const service = find(state, params.service)
    if (service instanceof Response) return response.untyped(service)
    return response(200).json(
      { data: serviceSettings(service) },
      { headers: { ETag: serviceEtag(service) } },
    )
  }),
  http.patch('/settings/services/{service}', async ({ params, request, response }) => {
    const state = scenario()
    const denied = refused(state)
    if (denied) return response.untyped(denied)
    const service = find(state, params.service)
    if (service instanceof Response) return response.untyped(service)
    const ifMatch = request.headers.get('if-match')
    if (ifMatch !== null && ifMatch !== serviceEtag(service)) {
      return response.untyped(problem(412, null))
    }
    const { values } = await request.json()
    const errors: Errors = {}
    for (const [name, value] of Object.entries(values)) check(service, name, value, values, errors)
    if (Object.keys(errors).length > 0) {
      return response.untyped(problem(422, 'validation-failed', { errors }))
    }
    for (const [name, value] of Object.entries(values)) store(service, name, value)
    service.revision += 1
    // The service reads its settings again and runs its jobs; otherwise the change waits.
    const reloaded = service.reachable && !service.reloadFails
    if (reloaded) {
      service.pending = []
      service.settingsLoadedAt = new Date(state.now()).toISOString()
      service.jobs = service.jobs.map((job) => ({ ...job, state: 'running', nextRunAt: null }))
    } else service.pending = [...new Set([...service.pending, ...Object.keys(values)])]
    return response(200).json(
      { data: serviceSettings(service), meta: { reloaded } },
      { headers: { ETag: serviceEtag(service) } },
    )
  }),
  http.get('/settings/services/{service}/status', ({ params, response }) => {
    const state = scenario()
    const denied = refused(state)
    if (denied) return response.untyped(denied)
    const service = find(state, params.service)
    if (service instanceof Response) return response.untyped(service)
    return response(200).json({ data: serviceStatus(service, state.now()) })
  }),
  http.post('/settings/services/{service}/job-runs', ({ params, response }) => {
    const state = scenario()
    const denied = refused(state)
    if (denied) return response.untyped(denied)
    const service = find(state, params.service)
    if (service instanceof Response) return response.untyped(service)
    if (!service.reachable) {
      return response.untyped(
        problem(409, 'service-container-unreachable', {
          service: service.name,
          container: service.containerName,
        }),
      )
    }
    service.jobs = service.jobs.map((job) => ({ ...job, state: 'running', nextRunAt: null }))
    return response(200).json({
      data: { service: service.name, acceptedAt: new Date(state.now()).toISOString() },
    })
  }),
  http.get('/acme-certificate-authorities', ({ request, response }) => {
    const state = scenario()
    const denied = refused(state)
    if (denied) return response.untyped(denied)
    const url = new URL(request.url)
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase()
    const authorities = state.settings.services.authorities
      .filter((item) => item.id.includes(q) || item.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }))
    return response(200).json(page(authorities, url))
  }),
]
