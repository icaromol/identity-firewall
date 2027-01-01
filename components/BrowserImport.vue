<script lang="ts" setup>
// biome-ignore-start lint/correctness/noUnusedImports: used in <template> -- Biome only lints the <script> block.
import { TriangleAlert } from '@lucide/vue';
import { ref } from 'vue';
import type { SkipReason } from '../shared/browserCsv';
import { useBrowserImportStore } from '../stores/browserImport.store';
import { useMergeStore } from '../stores/merge.store';
import { useToastStore } from '../stores/shared/toast.store';
import UiButton from './ui/UiButton.vue';

// biome-ignore-end lint/correctness/noUnusedImports: used in <template>

const emit = defineEmits<{ imported: [] }>();

const browserImport = useBrowserImportStore();
const merge = useMergeStore();
const toast = useToastStore();
const input = ref<HTMLInputElement | null>(null);
browserImport.cancel();

// biome-ignore lint/correctness/noUnusedVariables: used in <template>
const REASONS: Record<SkipReason, string> = {
  'not-a-website': 'Not a website, such as an app',
  'no-password': 'No password saved',
  'invalid-url': 'The site address is not valid',
  'invalid-row': 'The row is damaged',
};

function forgetFile(): void {
  if (input.value) input.value.value = '';
}

// biome-ignore lint/correctness/noUnusedVariables: used in <template>
async function onFile(event: Event): Promise<void> {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) {
    browserImport.cancel();
    return;
  }
  await browserImport.preview(file);
  // Busy means a file chosen after this one is still being previewed.
  if (!browserImport.summary && !browserImport.busy) forgetFile();
}

// biome-ignore lint/correctness/noUnusedVariables: used in <template>
function cancel(): void {
  browserImport.cancel();
  forgetFile();
}

// biome-ignore lint/correctness/noUnusedVariables: used in <template>
async function confirm(): Promise<void> {
  if (!(await browserImport.confirm())) return;
  forgetFile();
  toast.push('Passwords imported.', 'success');
  await merge.fetchDivergences();
  await merge.fetchUndoAction();
  emit('imported');
}
</script>

<template>
  <div class="space-y-3 rounded-xl border border-if-hairline p-5">
    <p class="font-heading text-xs font-bold uppercase tracking-wide text-if-muted">
      Import passwords from a browser
    </p>
    <p class="text-xs text-if-faint">
      Chrome, Edge and Brave: open the browser's password manager, then Settings, then Export
      passwords. Firefox: open about:logins, then the menu, then Export passwords. Choose the file
      below to see what would change before anything is saved.
    </p>
    <input
      ref="input"
      type="file"
      accept=".csv,text/csv"
      :disabled="browserImport.importing"
      aria-label="Password file from a browser"
      class="w-full text-xs text-if-subtle"
      @change="onFile"
    />

    <div v-if="browserImport.summary" class="space-y-3" data-testid="browser-import-preview">
      <p class="text-xs text-if-muted">
        {{ browserImport.summary.added.length }} new,
        {{ browserImport.summary.different.length }} different,
        {{ browserImport.summary.unchanged }} already saved,
        {{ browserImport.summary.skipped.length }} skipped.
      </p>

      <template v-if="browserImport.summary.added.length + browserImport.summary.different.length === 0">
        <p class="text-if-muted">Nothing in this file would change your vault.</p>
      </template>
      <template v-else>
        <ul class="max-h-64 space-y-1 overflow-y-auto rounded-xl border border-if-hairline p-2">
          <li
            v-for="(login, index) in browserImport.summary.added"
            :key="`new ${index}`"
            class="break-all text-xs"
          >
            <span class="font-bold text-if-navy">New:</span>
            {{ login.origin }} · {{ login.username ?? 'no username' }}
          </li>
          <li
            v-for="(login, index) in browserImport.summary.different"
            :key="`different ${index}`"
            class="break-all text-xs"
          >
            <span class="font-bold text-if-navy">Different:</span>
            {{ login.origin }} · {{ login.username ?? 'no username' }}
          </li>
        </ul>
        <p v-if="browserImport.summary.different.length > 0" class="text-xs text-if-faint">
          "Different" means you already have a password for that login, and the file has another
          one. Yours stays in use until you pick one under Resolve differences.
        </p>
      </template>

      <template v-if="browserImport.summary.skipped.length > 0">
        <p class="text-xs font-bold text-if-navy">Skipped</p>
        <ul class="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-if-hairline p-2">
          <li
            v-for="row in browserImport.summary.skipped"
            :key="row.line"
            class="break-all text-xs"
          >
            Row {{ row.line }}<template v-if="row.site"> · {{ row.site }}</template>:
            {{ REASONS[row.reason] }}
          </li>
        </ul>
      </template>

      <template v-if="browserImport.summary.added.length + browserImport.summary.different.length === 0">
        <UiButton variant="secondary" @click="cancel">Close</UiButton>
      </template>
      <div v-else class="space-y-2">
        <UiButton :loading="browserImport.busy" @click="confirm">Import</UiButton>
        <UiButton variant="secondary" :disabled="browserImport.busy" @click="cancel">
          Cancel
        </UiButton>
      </div>
    </div>

    <div v-if="browserImport.imported" class="space-y-3" data-testid="browser-import-done">
      <p class="text-if-muted">
        {{ browserImport.imported.added.length }} {{ browserImport.imported.added.length === 1 ? 'login' : 'logins' }}
        added.
        <template v-if="browserImport.imported.different.length > 0">
          {{ browserImport.imported.different.length }}
          {{ browserImport.imported.different.length === 1 ? 'login differs' : 'logins differ' }}
          from what you had and
          {{ browserImport.imported.different.length === 1 ? 'waits' : 'wait' }} under Resolve
          differences.
        </template>
      </p>
      <div class="flex items-start gap-2 rounded-xl bg-if-mist p-3 text-xs text-if-navy" role="alert">
        <TriangleAlert class="mt-0.5 h-4 w-4 shrink-0 text-if-tangerine" aria-hidden="true" />
        <p>
          Notes saved with your passwords are not imported: copy the ones you need first. The file
          you exported holds every password in plain text. Delete it now, and empty the recycle bin
          too.
        </p>
      </div>
      <UiButton variant="secondary" @click="cancel">Done</UiButton>
    </div>

    <p v-if="browserImport.error" class="text-xs text-red-600">{{ browserImport.error }}</p>
  </div>
</template>
