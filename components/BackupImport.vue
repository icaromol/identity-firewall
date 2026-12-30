<script lang="ts" setup>
// biome-ignore-start lint/correctness/noUnusedImports: used in <template> -- Biome only lints the <script> block.
import { ref } from 'vue';
import { useMergeStore } from '../stores/merge.store';
import { useToastStore } from '../stores/shared/toast.store';
import UiButton from './ui/UiButton.vue';
import UiTextInput from './ui/UiTextInput.vue';

// biome-ignore-end lint/correctness/noUnusedImports: used in <template>

const emit = defineEmits<{ imported: []; undone: [] }>();

const merge = useMergeStore();
const toast = useToastStore();
const file = ref<File | null>(null);
const passphrase = ref('');
merge.cancel();
merge.fetchUndoAction();

// biome-ignore lint/correctness/noUnusedVariables: used in <template>
const KINDS = { add: 'Add', update: 'Change', remove: 'Remove', conflict: 'To resolve' };

// biome-ignore lint/correctness/noUnusedVariables: used in <template>
function onFile(event: Event): void {
  file.value = (event.target as HTMLInputElement).files?.[0] ?? null;
  merge.cancel();
}

// biome-ignore lint/correctness/noUnusedVariables: used in <template>
async function preview(): Promise<void> {
  if (file.value) await merge.preview(file.value, passphrase.value);
}

// biome-ignore lint/correctness/noUnusedVariables: used in <template>
async function confirm(): Promise<void> {
  if (!(await merge.confirm())) return;
  passphrase.value = '';
  toast.push('Backup imported.', 'success');
  emit('imported');
}

// biome-ignore lint/correctness/noUnusedVariables: used in <template>
async function undo(): Promise<void> {
  // Another extension page may have merged since this one was drawn.
  await merge.fetchUndoAction();
  if (!merge.undoAction) return;
  const question = `Undo this action?\n\n${merge.undoAction.label}\n\nThe vault goes back to how it was just before it. Everything you changed since then is lost, including logins, personal data and records saved after it.`;
  if (!window.confirm(question)) return;
  if (!(await merge.undo())) return;
  toast.push('Last merge undone.', 'success');
  emit('undone');
}
</script>

<template>
  <div class="space-y-3 rounded-xl border border-if-hairline p-5">
    <p class="font-heading text-xs font-bold uppercase tracking-wide text-if-muted">
      Import a backup into this vault
    </p>
    <p class="text-xs text-if-faint">
      Joins the file with what is here. You see what would change before anything is saved.
    </p>
    <form class="space-y-3" @submit.prevent="preview">
      <input
        type="file"
        accept="application/json"
        aria-label="Backup file to import"
        class="w-full text-xs text-if-subtle"
        @change="onFile"
      />
      <UiTextInput v-model="passphrase" type="password" placeholder="Passphrase of that backup" />
      <UiButton
        type="submit"
        variant="secondary"
        :disabled="!file || passphrase.length === 0"
        :loading="merge.busy"
      >
        Preview import
      </UiButton>
    </form>

    <div v-if="merge.changes" class="space-y-2" data-testid="import-preview">
      <template v-if="merge.changes.length === 0">
        <p class="text-if-muted">Nothing in this file would change your vault.</p>
        <UiButton variant="secondary" @click="merge.cancel()">Close</UiButton>
      </template>
      <template v-else>
        <ul class="max-h-64 space-y-1 overflow-y-auto rounded-xl border border-if-hairline p-2">
          <li v-for="(change, index) in merge.changes" :key="index" class="break-all text-xs">
            <span class="font-bold text-if-navy">{{ KINDS[change.kind] }}:</span>
            {{ change.label }}
          </li>
        </ul>
        <p class="text-xs text-if-faint">
          "Remove" means it was deleted on the other vault, or on this one. Where the two differ,
          this device's value stays in use until you pick one under Resolve differences.
        </p>
        <UiButton :loading="merge.busy" @click="confirm">Import</UiButton>
        <UiButton variant="secondary" @click="merge.cancel()">Cancel</UiButton>
      </template>
    </div>

    <div v-if="merge.undoAction" class="space-y-2 border-t border-if-hairline pt-4">
      <p class="break-all text-xs text-if-muted" data-testid="undo-action">
        <span class="font-bold text-if-navy">Undo will revert</span>
        ({{ new Date(merge.undoAction.at).toLocaleString() }}): {{ merge.undoAction.label }}
      </p>
      <p class="text-xs text-if-faint">
        Only the latest import or resolution can be undone. Anything changed since is lost.
      </p>
      <UiButton variant="secondary" :disabled="merge.busy" @click="undo">
        Undo last merge
      </UiButton>
    </div>

    <p v-if="merge.error" class="text-xs text-red-600">{{ merge.error }}</p>
  </div>
</template>
