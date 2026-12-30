<script lang="ts" setup>
// Fields the user names themselves (ADR-026): a label and a value, kept in the
// vault with the rest of the profile. A form field whose label, name or id
// matches a label is offered that value, and only ever after a click.
import { computed, reactive, ref, watch } from 'vue';
import { usePersonalDataStore } from '../stores/personalData.store';
import { useToastStore } from '../stores/shared/toast.store';
// biome-ignore-start lint/correctness/noUnusedImports: used in <template> -- Biome only lints the <script> block.
import { CUSTOM_FIELD_ICON } from './ui/fieldIcons';
import UiButton from './ui/UiButton.vue';
import UiTextInput from './ui/UiTextInput.vue';

// biome-ignore-end lint/correctness/noUnusedImports: used in <template>

const store = usePersonalDataStore();
const toast = useToastStore();

const fields = computed(() => store.data.customFields ?? []);
const edits = reactive<Record<string, { label: string; value: string }>>({});
const added = reactive({ label: '', value: '' });
const busy = ref(false);

// Only a draft the user has not touched follows the stored value.
watch(
  fields,
  (list, previous) => {
    for (const id of Object.keys(edits)) {
      if (!list.some((field) => field.id === id)) delete edits[id];
    }
    for (const { id, label, value } of list) {
      const edit = edits[id];
      const old = previous?.find((field) => field.id === id);
      if (!edit || (edit.label === old?.label && edit.value === old.value)) {
        edits[id] = { label, value };
      }
    }
  },
  { immediate: true },
);

async function run(change: () => Promise<boolean>, done: string): Promise<boolean> {
  busy.value = true;
  try {
    const saved = await change();
    if (saved) toast.push(done, 'success');
    return saved;
  } finally {
    busy.value = false;
  }
}

// biome-ignore lint/correctness/noUnusedVariables: called from <template> -- Biome only lints the <script> block.
async function add(): Promise<void> {
  const sent = { ...added };
  const saved = await run(() => store.saveCustomField(sent), 'Custom field added.');
  if (!saved) return;
  // Whatever was typed during the wait stays.
  if (added.label === sent.label) added.label = '';
  if (added.value === sent.value) added.value = '';
}

// biome-ignore lint/correctness/noUnusedVariables: called from <template> -- Biome only lints the <script> block.
async function save(id: string): Promise<boolean> {
  const edit = edits[id];
  if (!edit) return false;
  const sent = { ...edit };
  const saved = await run(() => store.saveCustomField({ id, ...sent }), 'Custom field saved.');
  const stored = fields.value.find((field) => field.id === id);
  if (saved && stored && edit.label === sent.label && edit.value === sent.value) {
    edits[id] = { label: stored.label, value: stored.value };
  }
  return saved;
}

// biome-ignore lint/correctness/noUnusedVariables: called from <template> -- Biome only lints the <script> block.
function remove(id: string, label: string): Promise<boolean> {
  const question = `Delete the custom field "${label}"?\n\nSites that already received it keep it. It cannot be undone.`;
  if (!window.confirm(question)) return Promise.resolve(false);
  return run(() => store.deleteCustomField(id), 'Custom field deleted.');
}

// biome-ignore lint/correctness/noUnusedVariables: read from <template> -- Biome only lints the <script> block.
function changed(id: string): boolean {
  const field = fields.value.find((f) => f.id === id);
  const edit = edits[id];
  return !!field && !!edit && (field.label !== edit.label.trim() || field.value !== edit.value);
}
</script>

<template>
  <section class="mt-12 space-y-4" data-testid="custom-fields">
    <h2 class="font-heading text-xs font-bold uppercase tracking-wide text-if-muted">
      Custom fields
    </h2>
    <p class="text-xs text-if-faint">
      Offered to form fields whose label, name or id contains yours. Filled only after you choose
      Real and click the fill button, never automatically.
    </p>

    <ul class="space-y-2">
      <li
        v-for="field in fields"
        :key="field.id"
        data-testid="custom-field"
        class="flex items-end gap-4"
      >
        <template v-if="edits[field.id]">
          <label class="min-w-0 flex-1">
            <span class="mb-1 flex items-center gap-1.5 text-xs text-if-muted">
              <component :is="CUSTOM_FIELD_ICON" class="h-3.5 w-3.5 text-if-blue" aria-hidden="true" /> Label
            </span>
            <UiTextInput v-model="edits[field.id]!.label" />
          </label>
          <label class="min-w-0 flex-1">
            <span class="mb-1 block text-xs text-if-muted">Value</span>
            <UiTextInput v-model="edits[field.id]!.value" />
          </label>
          <UiButton
            variant="secondary"
            size="sm"
            :block="false"
            :disabled="busy || !changed(field.id)"
            @click="save(field.id)"
          >
            Save
          </UiButton>
          <UiButton
            variant="secondary"
            size="sm"
            :block="false"
            :disabled="busy"
            @click="remove(field.id, field.label)"
          >
            Delete
          </UiButton>
        </template>
      </li>
    </ul>

    <form class="flex items-end gap-4" novalidate @submit.prevent="add">
      <label class="min-w-0 flex-1">
        <span class="mb-1 flex items-center gap-1.5 text-xs text-if-muted">
          <component :is="CUSTOM_FIELD_ICON" class="h-3.5 w-3.5 text-if-blue" aria-hidden="true" /> New label
        </span>
        <UiTextInput v-model="added.label" />
      </label>
      <label class="min-w-0 flex-1">
        <span class="mb-1 block text-xs text-if-muted">Value</span>
        <UiTextInput v-model="added.value" />
      </label>
      <UiButton
        type="submit"
        size="sm"
        :block="false"
        :disabled="busy || !added.label.trim() || !added.value"
      >
        Add
      </UiButton>
    </form>
    <p v-if="store.customFieldError" class="text-xs text-red-600">{{ store.customFieldError }}</p>
  </section>
</template>
