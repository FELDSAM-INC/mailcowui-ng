<script setup lang="ts">
// The control of a size that a form holds in whole MiB (src/shared/utils/mebibytes.ts): a text
// field with the unit next to it, MiB or GiB. `modelValue` stays the form's MiB text, so the
// form's checks, messages and requests are untouched. The unit starts as the one the value reads
// best in and follows values set from outside (a template, a reload, a discard) until the user
// picks a unit; from then on that choice stays. In GiB the field says below it what the entry is
// in MiB. The attributes of `FormField`'s control go to the text field.
import { computed, ref, useAttrs, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { useFormat } from '@/i18n/format'

import {
  fromUnitText,
  preferredUnit,
  SIZE_UNITS,
  toUnitText,
  wholeMib,
  type SizeUnit,
} from '../utils/mebibytes'

defineOptions({ inheritAttrs: false })
const props = withDefaults(
  defineProps<{
    id: string
    /** The form's value: whole MiB as text, or whatever was typed that is not a number. */
    modelValue: string
    /** Show an empty field whatever the value is, for a field that waits for another choice. */
    blank?: boolean
    disabled?: boolean
    placeholder?: string
  }>(),
  { blank: false, disabled: false, placeholder: undefined },
)
const emit = defineEmits<{
  'update:modelValue': [value: string]
  /** The unit in use, so that the label can name it. Emitted once at the start as well. */
  'update:unit': [unit: SizeUnit]
}>()

const attrs = useAttrs()
const { t } = useI18n()
const fmt = useFormat()
const locale = computed(() => fmt.locale.value)

const unit = ref<SizeUnit>(preferredUnit(props.modelValue))
/** Whether the user picked the unit; a picked unit is kept when the value changes. */
let picked = false
const text = ref(toUnitText(props.modelValue, unit.value, locale.value))

watch(unit, (value) => emit('update:unit', value), { immediate: true })
// A value set from outside replaces the text, unless the text already means that value.
watch(
  () => props.modelValue,
  (value) => {
    if (fromUnitText(text.value, unit.value, locale.value) === value) return
    if (!picked) unit.value = preferredUnit(value)
    text.value = toUnitText(value, unit.value, locale.value)
  },
)
// The language changed: the value is shown with the new decimal separator.
watch(locale, (value) => {
  text.value = toUnitText(props.modelValue, unit.value, value)
})

function onInput(event: Event) {
  text.value = (event.target as HTMLInputElement).value
  emit('update:modelValue', fromUnitText(text.value, unit.value, locale.value))
}

function onUnit(event: Event) {
  picked = true
  unit.value = (event.target as HTMLSelectElement).value as SizeUnit
  text.value = toUnitText(props.modelValue, unit.value, locale.value)
}

/** In GiB, the MiB the entry stands for: what the form checks, reports and sends. */
const equivalent = computed(() => {
  if (props.blank || unit.value !== 'GiB') return null
  const mib = wholeMib(props.modelValue)
  return mib === null ? null : `= ${fmt.number(mib)} MiB`
})
const equivalentId = computed(() => `${props.id}-mib`)
const describedBy = computed(
  () =>
    [attrs['aria-describedby'], equivalent.value ? equivalentId.value : null]
      .filter(Boolean)
      .join(' ') || undefined,
)
</script>

<template>
  <div class="flex flex-col gap-1.5 sm:max-w-xs">
    <div class="flex gap-2">
      <input
        v-bind="attrs"
        :id="id"
        :value="blank ? '' : text"
        type="text"
        :inputmode="unit === 'GiB' ? 'decimal' : 'numeric'"
        autocomplete="off"
        :placeholder="placeholder"
        :disabled="disabled"
        :aria-describedby="describedBy"
        :data-size-unit="unit"
        class="form-control min-w-0 flex-1"
        @input="onInput"
      />
      <select
        :id="`${id}-unit`"
        :value="unit"
        :aria-label="t('forms.size.unit')"
        :disabled="disabled"
        data-size-unit-select
        class="form-control w-auto shrink-0"
        @change="onUnit"
      >
        <option v-for="option in SIZE_UNITS" :key="option" :value="option">{{ option }}</option>
      </select>
    </div>
    <p
      v-if="equivalent"
      :id="equivalentId"
      data-size-equivalent
      class="text-sm text-gray-600 tabular-nums dark:text-gray-400"
    >
      {{ equivalent }}
    </p>
  </div>
</template>
