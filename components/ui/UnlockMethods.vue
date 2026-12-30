<script lang="ts" setup>
// Dashboard -> Configuration: add and remove passkeys (ADR-022). Both ask for
// the passphrase again, and the background verifies it. The passphrase itself
// has no remove action.
import { onMounted, ref } from 'vue';
import { useToastStore } from '../../stores/shared/toast.store';
import { useVaultStore } from '../../stores/vault.store';
// biome-ignore-start lint/correctness/noUnusedImports: used in <template> -- Biome only lints the <script> block.
import UiButton from './UiButton.vue';
import UiTextInput from './UiTextInput.vue';

// biome-ignore-end lint/correctness/noUnusedImports: used in <template>

// biome-ignore lint/correctness/noUnusedVariables: read from <template> -- Biome only lints the <script> block.
const isFirefox = import.meta.env.BROWSER === 'firefox';

const vault = useVaultStore();
const toast = useToastStore();
const passphrase = ref('');
const error = ref<string | null>(null);

onMounted(() => {
  vault.fetchStatus();
});

async function change(action: () => Promise<void>, done: string): Promise<void> {
  error.value = null;
  await action();
  passphrase.value = '';
  if (vault.error) {
    error.value = vault.error;
    await vault.fetchStatus();
    return;
  }
  toast.push(done, 'success');
}

// biome-ignore lint/correctness/noUnusedVariables: called from @click in <template> -- Biome only lints the <script> block.
function add(): Promise<void> {
  return change(() => vault.addPasskey(passphrase.value), 'Passkey added.');
}

// biome-ignore lint/correctness/noUnusedVariables: called from @click in <template> -- Biome only lints the <script> block.
function remove(credentialId: string): Promise<void> {
  return change(() => vault.removePasskey(credentialId, passphrase.value), 'Passkey removed.');
}
</script>

<template>
  <div class="rounded-xl border border-if-hairline p-5">
    <p class="font-heading text-xs font-bold uppercase tracking-wide text-if-muted">
      Unlock methods
    </p>

    <p v-if="!vault.initialized || vault.locked" class="mt-1 text-xs text-if-faint">
      Unlock the vault to change how it is unlocked.
    </p>

    <div v-else class="mt-3 space-y-3">
      <p class="text-sm text-if-navy">Passphrase (required, cannot be removed)</p>

      <p v-if="isFirefox" class="text-xs text-if-faint">
        Passkeys aren't supported in Firefox extensions yet.
      </p>

      <template v-else>
        <UiTextInput v-model="passphrase" type="password" placeholder="Confirm your passphrase" />
        <ul class="space-y-1">
          <li
            v-for="(credentialId, index) in vault.passkeyCredentialIds"
            :key="credentialId"
            class="flex items-center justify-between gap-2 text-sm text-if-navy"
          >
            <span class="shrink-0">Passkey {{ index + 1 }}</span>
            <UiButton
              variant="secondary"
              :disabled="passphrase.length === 0 || vault.status === 'loading'"
              @click="remove(credentialId)"
            >
              Remove
            </UiButton>
          </li>
        </ul>
        <UiButton
          :disabled="passphrase.length === 0"
          :loading="vault.status === 'loading'"
          @click="add()"
        >
          Add Windows Hello / passkey
        </UiButton>
        <p v-if="error" class="text-xs text-red-600">{{ error }}</p>
      </template>
    </div>
  </div>
</template>
