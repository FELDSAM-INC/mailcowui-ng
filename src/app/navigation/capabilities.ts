// UI 015: what the navigation needs to know about the installed mailcow version beyond the
// identity. mailcow 2026-11 has no service settings, so "Services" is offered only when the
// settings capabilities say the installation has them. Only administrators may read these
// capabilities, and they share the cached answer with the System settings pages, so the shell asks
// at most once every few minutes and never for another role.
import { useQuery } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import type { Identity } from '@/api'
import { settingsCapabilitiesOptions } from '@/features/system-settings'

import type { NavigationCapabilities } from './sections'

export function useNavigationCapabilities(identity: MaybeRefOrGetter<Identity | null | undefined>) {
  const admin = computed(() => toValue(identity)?.role === 'admin')
  const settings = useQuery(
    computed(() => ({ ...settingsCapabilitiesOptions(), enabled: admin.value })),
  )
  return computed<NavigationCapabilities>(() => ({
    serviceSettings: admin.value && settings.data.value?.serviceSettings === true,
  }))
}
