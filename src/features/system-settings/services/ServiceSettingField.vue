<script setup lang="ts">
// UI 015: one setting of a service, rendered from its type alone (API `ServiceSetting`): a switch
// for `bool`, a line of names for `hosts`, single-line inputs for `url`, `email` and `text`, a
// multi-line input for `pem`, a choice from `choices`, and write-only inputs for `secret` and for
// each field of `credentials`. A page gives the label and the help text and decides where the
// field stands; a setting it does not know still gets its field. A page may show a choice between
// few values, or a `bool` whose two states have names, as radio buttons, as the classic page does.
//
// A secret and access data are never read (constitution V): their inputs start empty and say
// whether a value is set, as the classic page's "set, enter a new value to replace it". Below
// each field stands where its value comes from and whether the service uses it already.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import type { ServiceSetting } from '@/api'
import { lt, type LegacyKey } from '@/i18n'
import FormField from '@/shared/components/FormField.vue'
import { Badge } from '@/shared/ui/badge'
import { RadioGroup, RadioGroupItem } from '@/shared/ui/radio-group'
import { Switch } from '@/shared/ui/switch'
import { Textarea } from '@/shared/ui/textarea'

import { credentialFields, type SettingDraft } from './settings-model'

const props = withDefaults(
  defineProps<{
    setting: ServiceSetting
    id: string
    label: string
    errorsFor: (path: string) => readonly string[]
    /** For access data: the value in the form that selects its fields. */
    selection?: string
    /** Whether that value is the stored one: only then the stored names belong to these fields. */
    selectionStored?: boolean
    required?: boolean
    disabled?: boolean
    placeholder?: string
    /** The text of a choice while nothing is selected. */
    emptyOption?: string
    /** The name to show for a value of a choice, when the service publishes none. */
    optionLabel?: (value: string) => string | undefined
    /** A choice between few values as radio buttons side by side. */
    inline?: boolean
    /** A `bool` as radio buttons with a name for each state (legacy "HTTP" and "DNS"). */
    states?: { off: string; on: string }
  }>(),
  {
    selection: '',
    selectionStored: true,
    required: false,
    disabled: false,
    placeholder: undefined,
    emptyOption: undefined,
    optionLabel: undefined,
    inline: false,
    states: undefined,
  },
)
const model = defineModel<SettingDraft>({ required: true })
const slots = defineSlots<{ help?: () => unknown; note?: () => unknown }>()
const { t } = useI18n()

const HELP = 'text-sm text-gray-600 dark:text-gray-400'

const errors = computed(() => props.errorsFor(props.setting.name))
const text = computed(() => (typeof model.value === 'string' ? model.value : ''))
const inputType = computed(() => ({ url: 'url', email: 'email' })[props.setting.type as string])

/** Where the value comes from and whether the running service uses it (legacy summaries). */
const state = computed(() => {
  const keys: LegacyKey[] = []
  if (props.setting.source === 'interface') keys.push('acme.overrides_ui')
  if (props.setting.source === 'global') keys.push('acme.overrides_global')
  if (props.setting.applied === false) keys.push('acme.pending_list')
  return keys
})
const stateId = computed(() => `${props.id}-state`)
const helpId = computed(() => `${props.id}-help`)

function describedBy(control?: string, ...more: (string | null)[]) {
  return (
    [
      control,
      slots.help ? helpId.value : null,
      state.value.length > 0 ? stateId.value : null,
      ...more,
    ]
      .filter(Boolean)
      .join(' ') || undefined
  )
}

const choices = computed(() =>
  props.setting.type === 'choice'
    ? props.setting.choices.map((choice) => ({
        value: choice.value,
        label: choice.label ?? props.optionLabel?.(choice.value) ?? choice.value,
      }))
    : [],
)

/** The radio buttons of a choice shown inline, or of a `bool` with named states. */
const radios = computed(() => {
  if (props.setting.type === 'bool' && props.states) {
    return [
      { value: 'off', label: props.states.off },
      { value: 'on', label: props.states.on },
    ]
  }
  return props.setting.type === 'choice' && props.inline ? choices.value : null
})
const radio = computed(() =>
  props.setting.type === 'bool' ? (model.value === true ? 'on' : 'off') : text.value,
)
function pick(value: string) {
  model.value = props.setting.type === 'bool' ? value === 'on' : value
}

const fields = computed(() =>
  props.setting.type === 'credentials' ? credentialFields(props.setting, props.selection) : null,
)
/** Access data of a selecting value without fields has no input here. */
const hasControl = computed(() => fields.value === null || fields.value.length > 0)
const typed = computed<Record<string, string>>(() =>
  typeof model.value === 'object' ? model.value : {},
)
function setField(name: string, value: string) {
  model.value = { ...typed.value, [name]: value }
}
/** Whether a value is stored for a field of access data: by its name, never by a value. */
function fieldSet(name: string): boolean {
  return (
    props.setting.type === 'credentials' &&
    props.selectionStored &&
    props.setting.names.includes(name)
  )
}
const setText = (set: boolean) =>
  set ? lt('acme.secret_set') : t('systemSettings.services.notSet')
</script>

<template>
  <div :data-setting="setting.name" :data-type="setting.type" class="flex min-w-0 flex-col gap-1.5">
    <fieldset
      v-if="radios"
      :aria-describedby="describedBy(errors.length ? `${id}-error` : undefined)"
      :disabled="disabled"
      class="flex min-w-0 flex-col gap-1.5"
    >
      <legend class="mb-1.5 text-sm font-medium text-gray-800 dark:text-gray-200">
        {{ label }}
      </legend>
      <RadioGroup
        :id="id"
        :model-value="radio"
        :disabled="disabled"
        class="flex flex-wrap gap-x-6 gap-y-2"
        @update:model-value="pick(String($event))"
      >
        <!-- eslint-disable-next-line vuejs-accessibility/label-has-for -- the radio is inside -->
        <label
          v-for="option in radios"
          :key="option.value"
          class="inline-flex min-h-11 items-center gap-2 text-sm text-gray-800 dark:text-gray-200"
        >
          <RadioGroupItem :value="option.value" />
          {{ option.label }}
        </label>
      </RadioGroup>
      <div v-if="errors.length" :id="`${id}-error`" class="text-sm text-red-700 dark:text-red-300">
        <p v-for="(message, index) in errors" :key="index">{{ message }}</p>
      </div>
    </fieldset>

    <div
      v-else-if="setting.type === 'bool'"
      class="flex min-h-11 items-center justify-between gap-4"
    >
      <label
        :for="id"
        class="flex min-h-11 min-w-0 items-center text-sm font-medium text-gray-800 dark:text-gray-200"
        >{{ label }}</label
      >
      <Switch
        :id="id"
        :model-value="model === true"
        :disabled="disabled"
        :aria-describedby="describedBy()"
        @update:model-value="model = $event"
      />
    </div>

    <FormField
      v-else-if="setting.type === 'choice'"
      :id="id"
      :label="label"
      :errors="errors"
      :required="required"
    >
      <template #default="control">
        <select
          v-bind="control"
          :value="text"
          :disabled="disabled"
          :aria-describedby="describedBy(control['aria-describedby'])"
          class="form-control"
          @change="model = ($event.target as HTMLSelectElement).value"
        >
          <option v-if="text === ''" value="" disabled>{{ emptyOption ?? '' }}</option>
          <option v-for="choice in choices" :key="choice.value" :value="choice.value">
            {{ choice.label }}
          </option>
        </select>
      </template>
    </FormField>

    <FormField
      v-else-if="setting.type === 'pem'"
      :id="id"
      :label="label"
      :errors="errors"
      :required="required"
    >
      <template #default="control">
        <Textarea
          v-bind="control"
          :model-value="text"
          rows="4"
          :disabled="disabled"
          :placeholder="placeholder"
          autocapitalize="none"
          autocomplete="off"
          autocorrect="off"
          spellcheck="false"
          :aria-describedby="describedBy(control['aria-describedby'])"
          class="font-mono"
          @update:model-value="model = String($event ?? '')"
        />
      </template>
    </FormField>

    <!-- A secret that is set is kept when the field stays empty: it is never required. -->
    <FormField
      v-else-if="setting.type === 'secret'"
      :id="id"
      :label="label"
      :errors="errors"
      :required="required && !setting.isSet"
      :description="setText(setting.isSet)"
      description-after
    >
      <template #default="control">
        <input
          v-bind="control"
          :value="text"
          type="password"
          :disabled="disabled"
          autocomplete="new-password"
          autocapitalize="none"
          autocorrect="off"
          spellcheck="false"
          data-1p-ignore
          data-lpignore="true"
          data-bwignore
          :aria-describedby="describedBy(control['aria-describedby'])"
          class="form-control"
          @input="model = ($event.target as HTMLInputElement).value"
        />
      </template>
    </FormField>

    <template v-else-if="setting.type === 'credentials'">
      <FormField
        v-if="fields === null"
        :id="id"
        :label="label"
        :errors="errors"
        :required="required"
        :description="`${t('systemSettings.services.credentialLines')} ${setText(setting.isSet)}`"
        description-after
      >
        <template #default="control">
          <Textarea
            v-bind="control"
            :model-value="text"
            rows="4"
            :disabled="disabled"
            autocapitalize="none"
            autocomplete="off"
            autocorrect="off"
            spellcheck="false"
            data-1p-ignore
            data-lpignore="true"
            data-bwignore
            :aria-describedby="describedBy(control['aria-describedby'])"
            class="font-mono"
            @update:model-value="model = String($event ?? '')"
          />
        </template>
      </FormField>
      <fieldset
        v-else-if="fields.length > 0"
        :aria-describedby="describedBy(errors.length ? `${id}-error` : undefined)"
        :disabled="disabled"
        class="flex min-w-0 flex-col gap-4"
      >
        <legend class="mb-2 text-sm font-medium text-gray-800 dark:text-gray-200">
          {{ label }}
        </legend>
        <div
          v-if="errors.length"
          :id="`${id}-error`"
          class="text-sm text-red-700 dark:text-red-300"
        >
          <p v-for="(message, index) in errors" :key="index">{{ message }}</p>
        </div>
        <FormField
          v-for="field in fields"
          :id="`${id}-${field.name}`"
          :key="field.name"
          :label="field.name"
          :errors="errorsFor(`${setting.name}.${field.name}`)"
          :description="setText(fieldSet(field.name))"
          description-after
        >
          <template #default="control">
            <input
              v-bind="control"
              :value="typed[field.name] ?? ''"
              :type="field.type === 'secret' ? 'password' : 'text'"
              :inputmode="field.type === 'url' ? 'url' : undefined"
              :placeholder="field.type === 'url' ? 'https://' : undefined"
              :autocomplete="field.type === 'secret' ? 'new-password' : 'off'"
              autocapitalize="none"
              autocorrect="off"
              spellcheck="false"
              data-1p-ignore
              data-lpignore="true"
              data-bwignore
              :data-credential="field.name"
              class="form-control"
              @input="setField(field.name, ($event.target as HTMLInputElement).value)"
            />
          </template>
        </FormField>
      </fieldset>
    </template>

    <FormField v-else :id="id" :label="label" :errors="errors" :required="required">
      <template #default="control">
        <input
          v-bind="control"
          :value="text"
          :type="inputType ?? 'text'"
          :disabled="disabled"
          :placeholder="placeholder"
          autocapitalize="none"
          autocomplete="off"
          autocorrect="off"
          spellcheck="false"
          :aria-describedby="describedBy(control['aria-describedby'])"
          class="form-control"
          @input="model = ($event.target as HTMLInputElement).value"
        />
      </template>
    </FormField>

    <div v-if="slots.help && hasControl" :id="helpId" :class="HELP"><slot name="help" /></div>
    <ul
      v-if="state.length > 0 && hasControl"
      :id="stateId"
      class="flex flex-wrap gap-1.5"
      data-setting-state
    >
      <li v-for="key in state" :key="key">
        <Badge :color="key === 'acme.pending_list' ? 'dark' : 'info'">{{ lt(key) }}</Badge>
      </li>
    </ul>
    <slot name="note" />
  </div>
</template>
