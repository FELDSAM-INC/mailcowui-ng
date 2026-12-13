// The app's entry (research R11): the capture of a single sign-on return (UI 012), plugins, the
// session wiring, the bootstrap before the first navigation resolves, then mount.
import './styles/main.css'

import { captureSyncSourceReturn } from '@/features/sync-jobs'
import { captureInitialResetToken, captureSingleSignOnReturn } from '@/features/auth'
import { VueQueryPlugin } from '@tanstack/vue-query'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { loadRouteLocation } from 'vue-router'

import { queryClient } from '@/api'

import App from './App.vue'
import { bootstrapStatus, runBootstrap, whenBootstrapped } from './app/bootstrap'
import { createAppRouter } from './app/router'
import { installFocusManagement } from './app/router/focus'
import { installGuards } from './app/router/guards'
import { installSession } from './app/session'
import { i18n } from './i18n'
import { createAppChannel } from './shared/platform/broadcast'
import { normalizeAppLocation } from './shared/platform/app-base'
import { captureQuarantineLink } from './shared/platform/quarantine-link'

async function start() {
  const router = createAppRouter()
  captureInitialResetToken(router)

  const app = createApp(App)
  app.use(createPinia())
  app.use(VueQueryPlugin, { queryClient })
  app.use(i18n)

  installGuards(router, { queryClient, ready: whenBootstrapped })
  installFocusManagement(router)
  installSession({ queryClient, router, channel: createAppChannel() })

  // Download the first route while bootstrap authenticates the session. Guards still run before mount.
  void loadRouteLocation(router.resolve(router.options.history.location)).catch(() => undefined)
  await runBootstrap({ queryClient })
  app.use(router)
  // After a failed bootstrap the first navigation waits for the retry (ServiceUnavailablePage).
  if (bootstrapStatus.value === 'ready') await router.isReady()
  app.mount('#app')
}

// A quarantine notification link's secret, then (UI 012, research R5) the single sign-on return's
// code and state, leave the address before the router and the bootstrap send any request.
captureQuarantineLink()
normalizeAppLocation()
captureSingleSignOnReturn()
captureSyncSourceReturn()
void start()
