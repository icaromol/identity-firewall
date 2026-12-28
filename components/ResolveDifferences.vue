<script lang="ts" setup>
// biome-ignore-start lint/correctness/noUnusedImports: used in <template> -- Biome only lints the <script> block.
import { useMergeStore } from '../stores/merge.store';
import { useToastStore } from '../stores/shared/toast.store';
import UiButton from './ui/UiButton.vue';

// biome-ignore-end lint/correctness/noUnusedImports: used in <template>

const merge = useMergeStore();
const toast = useToastStore();

// biome-ignore lint/correctness/noUnusedVariables: used in <template>
async function resolve(ids: string[], use: 'local' | 'other'): Promise<void> {
  const kept = use === 'local' ? "this device's value" : 'the imported value';
  const what = ids.length === 1 ? 'this difference' : `all ${ids.length} differences`;
  const question = `Keep ${kept} for ${what}?\n\nThe other value is discarded. An e-mail alias left out is not deleted on the alias service.`;
  if (!window.confirm(question)) return;
  if (await merge.resolve(ids, use)) toast.push('Resolved.', 'success');
}
</script>

<template>
  <div class="space-y-3">
    <p v-if="merge.error" class="text-xs text-red-600">{{ merge.error }}</p>
    <p v-if="merge.divergences.length === 0" class="text-if-muted">Nothing to resolve.</p>
    <template v-else>
      <p class="text-xs text-if-faint">
        This device's value is in use until you choose.
      </p>
      <div class="flex gap-2">
        <UiButton
          variant="secondary"
          size="sm"
          :block="false"
          :disabled="merge.busy"
          @click="resolve(merge.divergences.map((d) => d.id), 'local')"
        >
          Keep all of this device's
        </UiButton>
        <UiButton
          variant="secondary"
          size="sm"
          :block="false"
          :disabled="merge.busy"
          @click="resolve(merge.divergences.map((d) => d.id), 'other')"
        >
          Use all imported
        </UiButton>
      </div>
      <ul class="space-y-2">
        <li
          v-for="divergence in merge.divergences"
          :key="divergence.id"
          data-testid="divergence"
          class="space-y-2 rounded-xl border border-if-hairline p-3"
        >
          <p class="break-all font-bold text-if-navy">{{ divergence.label }}</p>
          <dl class="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-2 text-xs">
            <dt class="text-if-faint">This device</dt>
            <dd class="break-all">
              {{ divergence.local }}
              <code v-if="merge.revealed[divergence.id]">
                · {{ merge.revealed[divergence.id]?.local }}
              </code>
            </dd>
            <dt class="text-if-faint">Imported</dt>
            <dd class="break-all">
              {{ divergence.other }}
              <code v-if="merge.revealed[divergence.id]">
                · {{ merge.revealed[divergence.id]?.other }}
              </code>
            </dd>
          </dl>
          <div class="flex flex-wrap gap-2">
            <UiButton
              size="sm"
              :block="false"
              :disabled="merge.busy"
              @click="resolve([divergence.id], 'local')"
            >
              Keep this device's
            </UiButton>
            <UiButton
              size="sm"
              :block="false"
              :disabled="merge.busy"
              @click="resolve([divergence.id], 'other')"
            >
              Use imported
            </UiButton>
            <UiButton
              v-if="divergence.hasPassword"
              variant="secondary"
              size="sm"
              :block="false"
              @click="
                merge.revealed[divergence.id]
                  ? merge.hide(divergence.id)
                  : merge.reveal(divergence.id)
              "
            >
              {{ merge.revealed[divergence.id] ? 'Hide passwords' : 'Show passwords' }}
            </UiButton>
          </div>
        </li>
      </ul>
    </template>
  </div>
</template>
