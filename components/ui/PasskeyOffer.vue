<script lang="ts" setup>
// Offered right after a vault is created or restored, while the passphrase the
// user just typed is still in memory (ADR-022). Skippable: the same action
// lives in Dashboard -> Configuration.
import { ref } from 'vue';
import { useToastStore } from '../../stores/shared/toast.store';
import { useVaultStore } from '../../stores/vault.store';
// biome-ignore lint/correctness/noUnusedImports: used in <template> -- Biome only lints the <script> block.
import UiButton from './UiButton.vue';

const props = defineProps<{ passphrase: string }>();
const emit = defineEmits<{ done: [] }>();

const vault = useVaultStore();
const toast = useToastStore();
const error = ref<string | null>(null);

// biome-ignore lint/correctness/noUnusedVariables: called from @click in <template> -- Biome only lints the <script> block.
async function turnOn(): Promise<void> {
  error.value = null;
  await vault.addPasskey(props.passphrase);
  if (vault.error) {
    error.value = vault.error;
    await vault.fetchStatus();
    return;
  }
  toast.push('Windows Hello / passkey is on.', 'success');
  emit('done');
}
</script>

<template>
  <div class="space-y-2 rounded-xl border border-if-hairline p-3 text-left">
    <p class="text-xs text-if-muted">
      Unlock with your fingerprint, face or PIN from now on? Your passphrase keeps working and is
      still your way back in.
    </p>
    <UiButton :loading="vault.status === 'loading'" @click="turnOn()">
      Turn on Windows Hello / passkey
    </UiButton>
    <UiButton variant="secondary" @click="emit('done')">Not now</UiButton>
    <p v-if="error" class="text-xs text-red-600">{{ error }}</p>
  </div>
</template>
