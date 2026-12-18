// UI 015: the settings a service container publishes (mailcow 2026-12; `acme` today), its status
// and jobs, and the certificate authorities of the ACME page. The reads hold no secret: values of
// the types `secret` and `credentials` are write-only. A change can carry them, so
// `updateServiceSettings` is a direct client call that the form runs through `useSecretRequest`,
// never a mutation (conventions "Secrets"); only its answer, which holds none, enters the cache.
import { queryOptions } from '@tanstack/vue-query'

import {
  api,
  queryKeys,
  requireData,
  type AcmeCertificateAuthority,
  type ServiceJobRun,
  type ServiceSettings,
  type ServiceSettingsPatch,
  type ServiceStatus,
} from '@/api'

export async function fetchServiceSettings(
  service: string,
  signal?: AbortSignal,
): Promise<ServiceSettings> {
  return requireData(
    await api.GET('/settings/services/{service}', { params: { path: { service } }, signal }),
  ).data
}

export function serviceSettingsOptions(service: string) {
  return queryOptions({
    queryKey: queryKeys.systemSettings.serviceSettings(service),
    queryFn: ({ signal }) => fetchServiceSettings(service, signal),
    staleTime: 30_000,
  })
}

export async function fetchServiceStatus(
  service: string,
  signal?: AbortSignal,
): Promise<ServiceStatus> {
  return requireData(
    await api.GET('/settings/services/{service}/status', { params: { path: { service } }, signal }),
  ).data
}

/** The service is asked on every read and its jobs move on their own: never served as fresh. */
export function serviceStatusOptions(service: string) {
  return queryOptions({
    queryKey: queryKeys.systemSettings.serviceStatus(service),
    queryFn: ({ signal }) => fetchServiceStatus(service, signal),
    staleTime: 0,
  })
}

export interface ServiceSettingsSaved {
  settings: ServiceSettings
  /** False when the service did not answer: the values apply at its next start or reload. */
  reloaded: boolean
}

/** Direct call (it can carry secrets and access data): the caller updates the cache. */
export async function updateServiceSettings(
  service: string,
  body: ServiceSettingsPatch,
  ifMatch: string,
): Promise<ServiceSettingsSaved> {
  const { data, meta } = requireData(
    await api.PATCH('/settings/services/{service}', {
      params: { path: { service }, header: { 'If-Match': ifMatch } },
      body,
      headers: { 'Content-Type': 'application/merge-patch+json' },
    }),
  )
  return { settings: data, reloaded: meta.reloaded }
}

export async function runServiceJobs(service: string): Promise<ServiceJobRun> {
  return requireData(
    await api.POST('/settings/services/{service}/job-runs', { params: { path: { service } } }),
  ).data
}

/** mailcow ships one file per authority, so one page holds them all. */
export async function fetchAcmeCertificateAuthorities(
  signal?: AbortSignal,
): Promise<AcmeCertificateAuthority[]> {
  return requireData(
    await api.GET('/acme-certificate-authorities', {
      params: { query: { limit: 1000 } },
      signal,
    }),
  ).data
}

export function acmeCertificateAuthoritiesOptions() {
  return queryOptions({
    queryKey: queryKeys.systemSettings.acmeCertificateAuthorities(),
    queryFn: ({ signal }) => fetchAcmeCertificateAuthorities(signal),
    staleTime: 5 * 60_000,
  })
}
