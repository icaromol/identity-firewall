<script lang="ts" setup>
// Connect or disconnect the user's own addy.io account -- shown in the popup
// when an alias is needed, and in Configuration.
// biome-ignore-start lint/correctness/noUnusedImports: used in <template> -- Biome only lints the <script> block.
import { onMounted, onUnmounted, ref } from 'vue';
import { browser } from 'wxt/browser';
import { ADDY_KEYS_URL, ADDY_SIGNUP_URL } from '../shared/addy';
import { onVaultLock } from '../shared/vaultLock';
import { useAliasStore } from '../stores/alias.store';
import UiButton from './ui/UiButton.vue';
import UiTextInput from './ui/UiTextInput.vue';

// biome-ignore-end lint/correctness/noUnusedImports: used in <template>

defineProps<{ inPopup?: boolean }>();
const emit = defineEmits<{ connected: [] }>();
const alias = useAliasStore();
const apiKey = ref('');

// A Firefox popup may close on the permission prompt, so the Dashboard is offered.
// biome-ignore lint/correctness/noUnusedVariables: called from <template>
function openDashboard(): void {
  browser.runtime.openOptionsPage();
}

// biome-ignore lint/correctness/noUnusedVariables: called from <template>
async function submit(): Promise<void> {
  if (!(await alias.connect(apiKey.value))) return;
  apiKey.value = '';
  emit('connected');
}

onUnmounted(alias.watchPermission());
onMounted(() => {
  alias.checkPermission();
  alias.fetchStatus();
});
onUnmounted(
  onVaultLock(() => {
    apiKey.value = '';
  }),
);
</script>

<template>
  <div class="space-y-2 rounded-xl border border-if-hairline p-3" data-testid="addy-connect">
    <p class="font-heading text-xs font-bold uppercase tracking-wide text-if-muted">
      E-mail aliases (addy.io)
    </p>

    <template v-if="alias.status?.connected">
      <p class="text-xs text-if-navy">
        Connected ({{ alias.status.plan }} plan). New aliases end in
        <span class="break-all font-bold">@{{ alias.status.domain }}</span>.
      </p>
      <p class="text-xs text-if-faint">
        That subdomain is yours alone, so sites that compare addresses can tell they belong to the
        same person.
      </p>
      <p class="text-xs text-if-faint">
        Don't mark forwarded e-mails as spam; disable the alias instead. addy.io may close accounts
        that do.
      </p>
      <UiButton variant="secondary" :loading="alias.busy" @click="alias.disconnect()">
        Disconnect addy.io
      </UiButton>
    </template>

    <template v-else>
      <p class="text-xs text-if-faint">
        Uses your own account.
        <a class="underline" :href="ADDY_SIGNUP_URL" target="_blank" rel="noreferrer">Create a free account</a>,
        then
        <a class="underline" :href="ADDY_KEYS_URL" target="_blank" rel="noreferrer">create an API key</a>.
        addy.io receives the key and the address of each site you create an alias for. Aliases use
        your username subdomain, so sites can link them to each other by it.
      </p>
      <p class="text-xs text-if-faint">
        Don't mark forwarded e-mails as spam (disable the alias instead) and keep only one free
        account per person. addy.io may close accounts for either.
      </p>
      <div class="space-y-1">
        <p class="text-xs font-bold text-if-navy">1. Authorise access</p>
        <p v-if="alias.permitted" class="text-xs text-if-faint" data-testid="addy-authorised">
          The extension may reach app.addy.io.
        </p>
        <UiButton v-else variant="secondary" @click="alias.authorise()">
          Authorise access to app.addy.io
        </UiButton>
        <UiButton v-if="inPopup && !alias.permitted" variant="secondary" @click="openDashboard">
          Open the Dashboard to connect
        </UiButton>
      </div>
      <form class="space-y-2" @submit.prevent="submit">
        <p class="text-xs font-bold text-if-navy">2. Paste your API key</p>
        <UiTextInput
          v-model="apiKey"
          type="password"
          placeholder="addy.io API key"
          :disabled="!alias.permitted"
        />
        <UiButton
          type="submit"
          :disabled="!alias.permitted || apiKey.trim().length === 0"
          :loading="alias.busy"
        >
          Connect addy.io
        </UiButton>
      </form>
    </template>

    <p v-if="alias.error" class="text-xs text-red-600">{{ alias.error }}</p>
  </div>
</template>
