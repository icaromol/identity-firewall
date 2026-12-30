<script lang="ts" setup>
// First-run privacy statement. Wraps whatever creates or restores a vault:
// the slot shows only once the user has accepted, and the background
// refuses to create or restore a vault before that too
// (background/settings/consent.ts).
// biome-ignore-start lint/correctness/noUnusedImports: used in <template> -- Biome only lints the <script> block, it can't see template usage.
import { ScrollText, ShieldCheck } from '@lucide/vue';
import { onMounted } from 'vue';
import { useAppSettingsStore } from '../../stores/appSettings.store';
import UiButton from './UiButton.vue';
import UiSpinner from './UiSpinner.vue';

// biome-ignore-end lint/correctness/noUnusedImports: used in <template>

// The popup only points at the statement; it is read and accepted on the Dashboard.
defineProps<{ compact?: boolean }>();

// biome-ignore lint/correctness/noUnusedVariables: called from @click in <template>
function openStatement(): void {
  browser.runtime.openOptionsPage();
}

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

  <div v-else-if="compact" class="space-y-6 py-4" data-testid="first-run-consent">
    <div class="if-shields" aria-hidden="true" />
    <div class="space-y-3">
      <h2 class="flex items-center gap-1.5 font-heading text-xs font-bold uppercase tracking-wide text-if-muted">
        <ShieldCheck class="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> Before you start
      </h2>
      <p class="text-if-muted">
        Your data is encrypted and stays in this browser. Read what FormMask does with it, then
        accept to set up your vault.
      </p>
      <UiButton @click="openStatement()">Read and accept</UiButton>
    </div>
    <div class="if-shields" aria-hidden="true" />
  </div>

  <div v-else class="mx-auto max-w-xl space-y-6 py-6 text-left" data-testid="first-run-consent">
    <h2 class="flex items-center gap-2 font-heading text-lg font-bold text-if-navy">
      <ShieldCheck class="h-5 w-5 shrink-0 text-if-blue" aria-hidden="true" /> Before you start
    </h2>
    <p class="text-if-muted">In plain words, this is what FormMask does with your data:</p>
    <ul class="list-disc space-y-3 pl-5 text-if-muted">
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
        If you connect an addy.io or SimpleLogin account, and only then, it contacts the service you
        connected and no other (app.addy.io or app.simplelogin.io): your API key goes with every
        request, and the address of a site when you create an alias for it.
      </li>
      <li>Settings, the passphrase hint and the optional log are stored without encryption.</li>
      <li>It does not make you anonymous. It does not hide your IP address or your traffic.</li>
    </ul>
    <p class="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
      <ScrollText class="h-4 w-4 text-if-muted" aria-hidden="true" />
      <a class="text-if-blue underline" href="https://formmask.vercel.app/privacy/" target="_blank" rel="noreferrer">
        Full privacy policy
      </a>
      <a class="text-if-blue underline" href="https://github.com/icaromol/formmask/blob/main/LICENSE" target="_blank" rel="noreferrer">
        License (AGPL-3.0)
      </a>
    </p>
    <p class="text-xs text-if-faint">You can remove the extension and its data at any time.</p>
    <UiButton :loading="settings.saving" @click="settings.saveAppSettings({ consentAccepted: true })">
      I have read and accept
    </UiButton>
    <p v-if="settings.saveError" class="text-xs text-red-600">{{ settings.saveError }}</p>
  </div>
</template>
