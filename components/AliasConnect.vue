<script lang="ts" setup>
// Choose, connect or disconnect the user's own e-mail alias service -- shown in
// the popup when an alias is needed, and in Configuration.
// biome-ignore-start lint/correctness/noUnusedImports: used in <template> -- Biome only lints the <script> block.
import { Check } from '@lucide/vue';
import { computed, onMounted, onUnmounted, ref, useId, watch } from 'vue';
import { browser } from 'wxt/browser';
import {
  ALIAS_PROVIDER_INFO,
  CONNECTABLE_PROVIDERS,
  providerLabel,
} from '../shared/aliasProviders';
import { onVaultLock } from '../shared/vaultLock';
import { useAliasStore } from '../stores/alias.store';
import UiButton from './ui/UiButton.vue';
import UiTextInput from './ui/UiTextInput.vue';

// biome-ignore-end lint/correctness/noUnusedImports: used in <template>

defineProps<{ inPopup?: boolean }>();
const emit = defineEmits<{ connected: [] }>();
const alias = useAliasStore();
const apiKey = ref('');
// The popup has one box per form: radios sharing a name are one group.
// biome-ignore lint/correctness/noUnusedVariables: read from <template>
const radioName = useId();

// A key typed for one service is never sent to the other.
watch(
  () => alias.provider,
  () => {
    apiKey.value = '';
  },
);

// biome-ignore lint/correctness/noUnusedVariables: read from <template>
const connectedProvider = computed(() => (alias.status?.connected ? alias.status.provider : null));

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
  <div class="space-y-4 rounded-xl border border-if-hairline p-3" data-testid="alias-connect">
    <p class="font-heading text-xs font-bold uppercase tracking-wide text-if-muted">
      E-mail aliases
    </p>

    <div role="radiogroup" aria-label="Alias service" class="flex gap-2">
      <label
        v-for="name in CONNECTABLE_PROVIDERS"
        :key="name"
        class="flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg px-2 py-2 text-xs text-if-navy focus-within:ring-2 focus-within:ring-if-lagoon"
        :class="alias.provider === name ? 'bg-if-lagoon/15 font-bold' : 'bg-if-navy/5'"
      >
        <input
          type="radio"
          class="sr-only"
          :name="radioName"
          :value="name"
          :checked="alias.provider === name"
          :disabled="alias.busy"
          @change="alias.select(name)"
        />
        <Check v-if="alias.provider === name" :size="14" aria-hidden="true" />
        {{ ALIAS_PROVIDER_INFO[name].label }}
      </label>
    </div>

    <div v-if="connectedProvider === alias.provider" class="space-y-2">
      <p class="text-xs text-if-navy">
        Connected ({{ alias.status?.plan }} plan).
        <template v-if="alias.status?.domain">
          New aliases end in
          <span class="break-all font-bold">@{{ alias.status.domain }}</span>.
        </template>
      </p>
      <p class="text-xs text-if-faint">{{ alias.info.linkability }}</p>
      <p class="text-xs text-if-faint">{{ alias.info.rules }}</p>
      <UiButton variant="secondary" :loading="alias.busy" @click="alias.disconnect()">
        Disconnect {{ alias.info.label }}
      </UiButton>
    </div>

    <div v-else class="space-y-4">
      <p v-if="connectedProvider" class="text-xs text-if-navy" data-testid="alias-switch-note">
        Connecting {{ alias.info.label }} disconnects {{ providerLabel(connectedProvider) }} first.
        Aliases already made with {{ providerLabel(connectedProvider) }} stay listed and keep
        filling the sites they were made for. To disable one, connect
        {{ providerLabel(connectedProvider) }} again.
      </p>
      <div class="space-y-2">
        <p class="text-xs text-if-faint">
          Uses your own account.
          <a class="underline" :href="alias.info.signupUrl" target="_blank" rel="noreferrer">Create a free account</a>,
          then
          <a class="underline" :href="alias.info.keysUrl" target="_blank" rel="noreferrer">create an API key</a>.
          {{ alias.info.label }} receives the key and the address of each site you create an alias
          for. {{ alias.info.linkability }}
        </p>
        <p class="text-xs text-if-faint">{{ alias.info.rules }}</p>
      </div>
      <div class="space-y-2">
        <p class="text-xs font-bold text-if-navy">1. Authorise access</p>
        <p v-if="alias.permitted" class="text-xs text-if-faint" data-testid="alias-authorised">
          The extension may reach {{ alias.info.host }}.
        </p>
        <UiButton v-else variant="secondary" @click="alias.authorise()">
          Authorise access to {{ alias.info.host }}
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
          :placeholder="`${alias.info.label} API key`"
          :disabled="!alias.permitted"
        />
        <UiButton
          type="submit"
          :disabled="!alias.permitted || apiKey.trim().length === 0"
          :loading="alias.busy"
        >
          Connect {{ alias.info.label }}
        </UiButton>
      </form>
    </div>

    <p v-if="alias.error" class="text-xs text-red-600">{{ alias.error }}</p>
  </div>
</template>
