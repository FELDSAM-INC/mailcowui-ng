<script setup lang="ts">
// What a record has in DNS, one "In DNS" line per value as on mailcow's DNS check since 2026-12
// (feature 015), as literal text (FR-078): markup is never rendered and control or direction
// characters are made visible. `showsFound` decides which checks list their values.
import { lt } from '@/i18n'

import { visibleText } from '../diagnostics/display'

defineProps<{ found: readonly string[] }>()
</script>

<template>
  <ul data-check-found class="flex flex-col gap-1 text-sm text-gray-800 dark:text-gray-200">
    <li v-for="(value, index) in found" :key="index">
      <span class="text-gray-600 dark:text-gray-400">{{ lt('diagnostics.current') }}:</span>{{ ' '
      }}<code class="font-mono wrap-anywhere">{{ visibleText(value) }}</code>
    </li>
  </ul>
</template>
