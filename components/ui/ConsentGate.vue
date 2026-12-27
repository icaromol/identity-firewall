<script lang="ts" setup>
// First-run privacy statement. Wraps whatever creates or restores a vault:
// the slot shows only once the user has accepted, and the background
// refuses to create or restore a vault before that too
// (background/settings/consent.ts).
// biome-ignore-start lint/correctness/noUnusedImports: used in <template> -- Biome only lints the <script> block, it can't see template usage.
import { ShieldCheck } from '@lucide/vue';
import { onMounted } from 'vue';
import { useAppSettingsStore } from '../../stores/appSettings.store';
import UiButton from './UiButton.vue';
import UiSpinner from './UiSpinner.vue';

// biome-ignore-end lint/correctness/noUnusedImports: used in <template>

const settings = useAppSettingsStore();

// Only when nothing has asked yet: the Dashboard's Configuration tab swaps itself
// for a spinner while this store loads, and remounting this gate would loop.
onMounted(() => {
  if (settings.status === 'idle') settings.fetchAppSettings();
});
</script>

<template>
  <p
    v-if="settings.status === 'idle' || settings.status === 'loading'"
    class="mt-2 flex items-center gap-2 text-if-muted"
  >
    <UiSpinner size="sm" /> Loading…
  </p>

  <p v-else-if="settings.status === 'error'" class="mt-2 text-red-600">{{ settings.error }}</p>

  <slot v-else-if="settings.data.consentAccepted" />

  <div v-else class="mt-2 space-y-3" data-testid="first-run-consent">
    <h2 class="flex items-center gap-1.5 font-heading text-sm font-bold text-if-navy">
      <ShieldCheck class="h-4 w-4" aria-hidden="true" /> Before you start
    </h2>
    <p class="text-if-muted">In plain words, this is what Identity Firewall does with your data:</p>
    <ul class="list-disc space-y-1 pl-4 text-xs text-if-muted">
      <li>
        It stores what you give it, in this browser only: your personal data, saved logins and
        passwords, an e-mail alias per site, and a record of which fields each site received and
        which form fields you submitted (labels, never the values you typed).
      </li>
      <li>
        All of it stays on this device. The vault is encrypted with your passphrase. The project has
        no server, no account, no analytics and receives nothing.
      </li>
      <li>
        It reads the structure of the forms on the pages you visit, and what you type into a form
        with a password, to offer to save the login.
      </li>
      <li>
        If you connect an addy.io account, and only then, it contacts app.addy.io: your API key goes
        with every request, and the address of a site when you create an alias for it.
      </li>
      <li>Settings and the optional log are stored without encryption.</li>
      <li>It does not make you anonymous. It does not hide your IP address or your traffic.</li>
    </ul>
    <p class="text-xs text-if-faint">
      The full statement is PRIVACY.md in the project's repository. You can remove the extension
      and its data at any time.
    </p>
    <UiButton :loading="settings.saving" @click="settings.saveAppSettings({ consentAccepted: true })">
      I understand and accept
    </UiButton>
    <p v-if="settings.saveError" class="text-xs text-red-600">{{ settings.saveError }}</p>
  </div>
</template>
