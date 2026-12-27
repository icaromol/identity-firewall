<script lang="ts" setup>
// Fields the user names themselves (ADR-026): a label and a value, kept in the
// vault with the rest of the profile. A form field whose label, name or id
// matches a label is offered that value, and only ever after a click.
import { computed, reactive, ref, watch } from 'vue';
import { usePersonalDataStore } from '../stores/personalData.store';
import { useToastStore } from '../stores/shared/toast.store';
// biome-ignore-start lint/correctness/noUnusedImports: used in <template> -- Biome only lints the <script> block.
import UiButton from './ui/UiButton.vue';
import UiTextInput from './ui/UiTextInput.vue';

// biome-ignore-end lint/correctness/noUnusedImports: used in <template>

const store = usePersonalDataStore();
const toast = useToastStore();

const fields = computed(() => store.data.customFields ?? []);
const edits = reactive<Record<string, { label: string; value: string }>>({});
const added = reactive({ label: '', value: '' });
const busy = ref(false);

watch(
  fields,
  (list) => {
    for (const id of Object.keys(edits)) {
      if (!list.some((field) => field.id === id)) delete edits[id];
    }
    for (const { id, label, value } of list) edits[id] = { label, value };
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
  const saved = await run(() => store.saveCustomField({ ...added }), 'Custom field added.');
  if (saved) Object.assign(added, { label: '', value: '' });
}

// biome-ignore lint/correctness/noUnusedVariables: called from <template> -- Biome only lints the <script> block.
function save(id: string): Promise<boolean> {
  const edit = edits[id];
  if (!edit) return Promise.resolve(false);
  return run(() => store.saveCustomField({ id, ...edit }), 'Custom field saved.');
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
  <section class="mt-6 space-y-2" data-testid="custom-fields">
    <h2 class="font-heading text-xs font-bold uppercase tracking-wide text-if-muted">
      Custom fields
    </h2>
    <p class="text-xs text-if-faint">
      Your own label and value, for forms the profile above does not cover. A form field whose
      label, name or id contains the label is offered the value. It is always sensitive: it is
      only filled after you choose Real and click Submit, never automatically.
    </p>

    <ul class="space-y-2">
      <li
        v-for="field in fields"
        :key="field.id"
        data-testid="custom-field"
        class="flex items-center gap-2"
      >
        <template v-if="edits[field.id]">
          <UiTextInput v-model="edits[field.id]!.label" placeholder="Label" class="flex-1" />
          <UiTextInput v-model="edits[field.id]!.value" placeholder="Value" class="flex-1" />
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

    <form class="flex items-center gap-2" novalidate @submit.prevent="add">
      <UiTextInput v-model="added.label" placeholder="New label" class="flex-1" />
      <UiTextInput v-model="added.value" placeholder="Value" class="flex-1" />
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
