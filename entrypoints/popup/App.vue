<script lang="ts" setup>
// M5 -- the real "sites detected this session" view, backed by
// stores/session.store.ts. M4 adds the Vault section's three real states
// (setup/locked/unlocked), backed by stores/vault.store.ts. Phase 3 M4/M5
// add the "Pending request" section below, backed by
// stores/firewall.store.ts -- the Identity Firewall's approval UI. Phase 4
// M5 adds "What this site knows about you", backed by
// stores/privacyLedger.store.ts. Phase 5 M1 added "Personal data" here,
// backed by stores/personalData.store.ts -- relocated to the Options page
// in Phase 6 M3 (docs/plans/phase-6-extension-dashboard.md), along with
// Export/Restore (Phase 6 M4) -- both are gone from this popup now.
// Phase 5 M4 adds "Save this login?", backed by
// stores/pendingCredential.store.ts -- a login captured on submit by the
// content script, staged in session state until confirmed here. Phase 5
// M5 adds "Saved logins", backed by stores/savedCredentials.store.ts --
// lists what's already saved for this site, plain (no masking -- see the
// plan's own decision), with a Fill action.
//
// UI-quality pass: every input/button/section wrapper now goes through
// components/ui/ -- previously every one of these was a hand-copied class
// string, repeated (and occasionally drifting) at every call site. Toasts
// (stores/shared/toast.store.ts) now confirm actions that used to give the
// user zero feedback at all (Safe Mode toggle, Deny optional fields,
// Submit, credential Confirm/Discard/Fill) -- reserved for transient,
// already-succeeded confirmations; an error a user needs to actually read
// stays inline near its control, unchanged from before.
// Every icon here is a real component reference -- either returned
// directly from vaultStatusIcon below (a genuine script-level use Biome
// already sees fine on its own) or passed as a template binding
// (:icon="Bell", <Check />, etc.), which Biome's <script>-only lint pass
// can't see, hence the blanket ignore below for the whole import.
// biome-ignore-start lint/correctness/noUnusedImports: used in <template> -- Biome only lints the <script> block, it can't see template usage.
import {
  Bell,
  Check,
  Dices,
  Globe,
  Key,
  KeyRound,
  Landmark,
  Lock,
  LockOpen,
  PenLine,
  Save,
  ScrollText,
  Settings,
  ShieldBan,
  TriangleAlert,
  X,
} from '@lucide/vue';
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { browser } from 'wxt/browser';
import AddyConnect from '../../components/AddyConnect.vue';
import BrandMark from '../../components/ui/BrandMark.vue';
import ConsentGate from '../../components/ui/ConsentGate.vue';
import PasskeyOffer from '../../components/ui/PasskeyOffer.vue';
import UiButton from '../../components/ui/UiButton.vue';
import UiSection from '../../components/ui/UiSection.vue';
import UiSpinner from '../../components/ui/UiSpinner.vue';
import UiTextInput from '../../components/ui/UiTextInput.vue';
import UiToastHost from '../../components/ui/UiToastHost.vue';
import UiToggle from '../../components/ui/UiToggle.vue';
import UiTooltip from '../../components/ui/UiTooltip.vue';
import VaultOutdatedNotice from '../../components/ui/VaultOutdatedNotice.vue';
// biome-ignore-end lint/correctness/noUnusedImports: used in <template>
import { getAutoSafeModeReason } from '../../shared/autoSafeMode';
import { getFieldKey } from '../../shared/fieldKey';
import type { ClassifiedField, ClassifiedForm } from '../../shared/messages';
// biome-ignore lint/correctness/noUnusedImports: used in <template> -- Biome only lints the <script> block.
import { MIN_PASSPHRASE_LENGTH } from '../../shared/messages';
// biome-ignore lint/correctness/noUnusedImports: used in <template> -- Biome only lints the <script> block.
import { fieldLabel, RESPONSE_LABELS, SENSITIVITY_LABELS } from '../../shared/plainLabels';
import type { CredentialRecord, ResponseType } from '../../shared/vault-schema';
import { onVaultLock } from '../../shared/vaultLock';
import { useFirewallStore } from '../../stores/firewall.store';
import { usePasswordGeneratorStore } from '../../stores/passwordGenerator.store';
import { usePendingCredentialStore } from '../../stores/pendingCredential.store';
import { usePrivacyLedgerStore } from '../../stores/privacyLedger.store';
import { useSavedCredentialsStore } from '../../stores/savedCredentials.store';
import { useSessionStore } from '../../stores/session.store';
import { summarizeLedgerEntries } from '../../stores/shared/ledgerSummary';
import { useToastStore } from '../../stores/shared/toast.store';
import { useSubmissionHistoryStore } from '../../stores/submissionHistory.store';
import { useVaultStore } from '../../stores/vault.store';

const session = useSessionStore();
const vault = useVaultStore();
const firewall = useFirewallStore();
const privacyLedger = usePrivacyLedgerStore();
const pendingCredential = usePendingCredentialStore();
const savedCredentials = useSavedCredentialsStore();
const passwordGenerator = usePasswordGeneratorStore();
const submissionHistory = useSubmissionHistoryStore();
const toast = useToastStore();

// biome-ignore lint/correctness/noUnusedVariables: read from <template> -- Biome only lints the <script> block, it can't see template usage.
const ledgerSummary = computed(() => summarizeLedgerEntries(privacyLedger.entries));

// The active tab's origin, shown ONCE above the site-scoped sections below
// instead of repeated in every one of their own titles (a real complaint:
// the same domain was appearing 3-4 times on screen at once). Reads only
// firewall.origin, not an OR-chain across all four site-scoped stores --
// each independently calls the identical resolveActiveTab()
// (stores/shared/activeTab.ts) and sets its own `origin` the moment tab
// resolution succeeds, before its own backend call even runs, so
// firewall.origin is populated in every case any of the others would be
// too. A /code-review finding caught the OR-chain version of this: since
// none of the four stores ever reset `origin` back to null on a LATER
// failed refetch, falling back across stores could keep showing a stale
// domain from whichever one last succeeded, right above a section
// correctly reporting "could not determine the active tab" -- reading a
// single store sidesteps that entirely. Also read directly in <script> now
// (the "Generate password" section's own origin-prefill watcher below), not
// just <template> -- the biome-ignore this used to need is gone.
const currentOrigin = computed(() => firewall.origin);

// A persistent, at-a-glance, CLICKABLE vault-state icon in the header --
// once unlocked, it's the ONLY vault control left in the popup (the Vault
// section below hides itself entirely in that state, per the user's own
// request). Gated on `status === 'idle'`, not `status !== 'loaded'` -- a
// /code-review finding caught that the stricter check made this icon
// (and the Vault section's own outer v-if, below) both go blank for the
// brief 'loading' window every lock/unlock click passes through, since
// vault.lock()/unlockWithPasskey() set status='loading' synchronously
// before their own `locked`/`initialized` fields have actually changed.
// 'idle' only ever means "fetchStatus hasn't resolved even once yet" --
// after that, `locked`/`initialized` are always the best information
// available, including mid-transition, so there's no reason to hide
// anything just because a request happens to be in flight.
// biome-ignore lint/correctness/noUnusedVariables: read from <template> -- Biome only lints the <script> block, it can't see template usage.
const vaultStatusIcon = computed(() => {
  if (vault.status === 'idle') return null;
  if (!vault.initialized) return KeyRound;
  return vault.locked ? Lock : LockOpen;
});

// import.meta.env.BROWSER is a WXT build-time constant resolved per the
// `-b`/`--browser` target (e.g. `pnpm dev:firefox`), not a runtime
// user-agent sniff. WebAuthn from a Firefox extension popup does not work (see
// stores/vault.store.ts), so Firefox is passphrase-only.
const isFirefox = import.meta.env.BROWSER === 'firefox';

const passkeyUsable = computed(() => !isFirefox && vault.passkeyCredentialIds.length > 0);

// "Blocked mode" -- while the vault is anything other than genuinely set
// up and unlocked, the popup shows ONLY the header and the Vault card
// (setup/unlock). Every site-scoped section below (Pending request,
// Saved logins, Privacy ledger, Sites detected this session) is gated on
// this, even "Sites detected this session," which doesn't actually
// depend on the vault at all -- a deliberate choice, confirmed with the
// user, favoring a genuinely minimal locked screen over keeping that one
// section independently visible.
// biome-ignore lint/correctness/noUnusedVariables: read from <template> -- Biome only lints the <script> block, it can't see template usage.
const vaultReady = computed(() => vault.status !== 'idle' && vault.initialized && !vault.locked);

// biome-ignore lint/correctness/noUnusedVariables: called from @click in <template> -- Biome only lints the <script> block, it can't see template usage.
function clickOpenOptions(): void {
  browser.runtime.openOptionsPage();
}

const setupPassphrase = ref('');
const unlockPassphrase = ref('');
// Set right after setup, to offer the passkey without asking for it again.
const offerPassphrase = ref('');
onVaultLock(() => {
  offerPassphrase.value = '';
});

// Every section scoped to the vault's own contents (as opposed to
// vault.store.ts's own status) needs re-fetching both on mount AND right
// after a successful setup/unlock -- each of those stores only fetches
// once by itself (session.store.ts's own established convention), so
// unlocking mid-popup-session previously left them stuck showing
// VAULT_LOCKED until the popup was closed and reopened (a real usability
// gap found during Phase 5 M7's manual verification, not just the
// narrower personalData-only case M1's own e2e test already flagged).
function refreshVaultScopedSections(): void {
  session.fetchSessionState();
  firewall.fetchPendingRequest();
  privacyLedger.fetchLedger();
  submissionHistory.fetchHistory();
  pendingCredential.fetchPendingCredential();
  savedCredentials.fetchCredentials();

  // credentialSaveMode: 'auto' never stages a PendingCredential, so
  // there's nothing for pendingCredential.fetchPendingCredential() above
  // to surface -- this is the only remaining confirmation an auto-save
  // gets (docs/plans/autolock-and-configuration.md decision 5).
  pendingCredential.checkAutoSaveNotice().then((wasAutoSaved) => {
    if (wasAutoSaved) toast.push('Login saved automatically.', 'success');
  });
}

onMounted(() => {
  vault.fetchStatus();
  refreshVaultScopedSections();
});

// Prefills the "Generate password" section's own Site field from the active
// tab's origin the moment it resolves -- reuses currentOrigin rather than
// this component calling resolveActiveTab() a second time (see
// currentOrigin's own header comment: every site-scoped store already
// resolves it independently). Only ever sets it once (`!passwordGenerator.origin`
// guards it) -- the field stays a plain editable UiTextInput after that, so
// a user who deliberately clears or retypes it never gets overwritten by a
// later resolution.
watch(
  currentOrigin,
  (origin) => {
    if (origin && !passwordGenerator.origin) passwordGenerator.origin = origin;
  },
  { immediate: true },
);

// biome-ignore lint/correctness/noUnusedVariables: called from @click in <template> -- Biome only lints the <script> block, it can't see template usage.
async function clickCopyGeneratedPassword(): Promise<void> {
  try {
    await navigator.clipboard.writeText(passwordGenerator.password);
    toast.push('Password copied.', 'success');
  } catch {
    toast.push('Could not copy to clipboard.', 'error');
  }
}

// biome-ignore lint/correctness/noUnusedVariables: called from @click in <template> -- Biome only lints the <script> block, it can't see template usage.
async function clickSaveGeneratedPassword(): Promise<void> {
  await passwordGenerator.save();
  if (!passwordGenerator.saveError) {
    toast.push('Credential saved.', 'success');
    savedCredentials.fetchCredentials();
  }
}

// What Submit would fill, given the choices selected right now.
// biome-ignore lint/correctness/noUnusedVariables: called from <template> -- Biome only lints the <script> block.
function plannedFills(
  form: ClassifiedForm,
): { label: string; key: string; response: ResponseType }[] {
  return fieldEntries(form).flatMap(({ field, key }) => {
    const response = firewall.getDecision(form.formIndex, key);
    if (!response || response === 'deny') return [];
    return [{ key, response, label: field.label || fieldKind(field) }];
  });
}

// Preserves each field's true index within form.fields (needed for
// getFieldKey's positional fallback) while still letting the template
// skip unmanaged fields (fieldType === null) -- a plain template
// v-for + v-if on the same element isn't allowed in Vue 3, and filtering
// form.fields directly would renumber the survivors, breaking that
// fallback for any field identified by position rather than name/id.
function fieldEntries(
  form: ClassifiedForm,
): { field: ClassifiedField; index: number; key: string }[] {
  return form.fields
    .map((field, index) => ({ field, index, key: getFieldKey(field, index) }))
    .filter((entry) => entry.field.fieldType !== null || entry.field.customField !== undefined);
}

// What the field holds: a profile field's type, or the label of a custom field.
function fieldKind(field: ClassifiedField): string {
  if (field.customField) return field.customField.label;
  return field.fieldType ? fieldLabel(field.fieldType) : '';
}

// biome-ignore lint/correctness/noUnusedVariables: called from @change in <template> -- Biome only lints the <script> block, it can't see template usage.
function onDecisionChange(formIndex: number, fieldKey: string, event: Event): void {
  const value = (event.target as HTMLSelectElement).value;
  if (value) firewall.setDecision(formIndex, fieldKey, value as ResponseType);
}

const autoSafeModeReason = computed(() =>
  firewall.origin ? getAutoSafeModeReason(firewall.origin) : null,
);

// biome-ignore lint/correctness/noUnusedVariables: called from @change in <template> -- Biome only lints the <script> block, it can't see template usage.
async function toggleHighTrust(): Promise<void> {
  if (autoSafeModeReason.value) return;
  // Mirrors the store's own re-entrancy guard (toggleHighTrust's early
  // `if (... this.togglingHighTrust) return;`) -- without duplicating it
  // here, a double-click racing ahead of the checkbox's own :disabled
  // re-render would let a second, short-circuited call fall through to
  // the check below and fire a false "Safe mode enabled." toast for a
  // click that changed nothing (a /code-review finding).
  if (firewall.togglingHighTrust) return;
  const wasHighTrust = firewall.isHighTrustOrigin;
  await firewall.toggleHighTrust();
  if (!firewall.highTrustError && firewall.isHighTrustOrigin !== wasHighTrust) {
    toast.push(
      firewall.isHighTrustOrigin
        ? 'Safe mode enabled for this site.'
        : 'Safe mode disabled for this site.',
      'success',
    );
  }
}

// biome-ignore lint/correctness/noUnusedVariables: called from @click in <template> -- Biome only lints the <script> block, it can't see template usage.
function clickDenyOptional(): void {
  // Only toast when something was actually touched -- a form with no
  // optional fields at all would otherwise get a "Denied all optional
  // fields." confirmation for a click that changed nothing (a
  // /code-review finding).
  const count = firewall.applyDenyOptional();
  if (count > 0) toast.push('Denied all optional fields.', 'success');
}

// biome-ignore lint/correctness/noUnusedVariables: called from @click in <template> -- Biome only lints the <script> block, it can't see template usage.
async function clickSubmitForm(formIndex: number): Promise<void> {
  // submitForm's own boolean return, not "no error" -- a stale formIndex
  // (this.forms reassigned by an unrelated refresh in-flight at the same
  // time) makes submitForm early-return without ever touching
  // submitErrors, which "no error" would otherwise misread as success
  // (a /code-review finding).
  const applied = await firewall.submitForm(formIndex);
  if (applied) {
    toast.push('Applied.', 'success');
    return;
  }
  // The popup scrolls: bring the reason into view.
  await nextTick();
  document
    .querySelector(`[data-submit-error="${formIndex}"]`)
    ?.scrollIntoView({ block: 'nearest' });
}

// biome-ignore lint/correctness/noUnusedVariables: called from @click in <template> -- Biome only lints the <script> block, it can't see template usage.
async function clickConfirmCredential(): Promise<void> {
  // Mirrors confirm()'s own `if (... this.confirming) return;` guard --
  // see toggleHighTrust's comment above for why this duplication matters.
  if (pendingCredential.confirming) return;
  await pendingCredential.confirm();
  if (!pendingCredential.actionError) {
    toast.push('Login saved.', 'success');
  }
}

// biome-ignore lint/correctness/noUnusedVariables: called from @click in <template> -- Biome only lints the <script> block, it can't see template usage.
async function clickDiscardCredential(): Promise<void> {
  if (pendingCredential.discarding) return;
  await pendingCredential.discard();
  if (!pendingCredential.actionError) {
    toast.push('Discarded.', 'info');
  }
}

// biome-ignore lint/correctness/noUnusedVariables: called from @click in <template> -- Biome only lints the <script> block, it can't see template usage.
async function clickFillCredential(credential: CredentialRecord) {
  if (savedCredentials.filling !== null) return;
  await savedCredentials.fill(credential);
  if (!savedCredentials.fillError) {
    toast.push('Filled.', 'success');
  }
}

// biome-ignore lint/correctness/noUnusedVariables: called from @submit.prevent in <template> -- Biome only lints the <script> block, it can't see template usage.
async function submitSetupPassphrase() {
  const passphrase = setupPassphrase.value;
  await vault.setupWithPassphrase(passphrase);
  setupPassphrase.value = '';
  if (vault.locked) return;
  if (!isFirefox) offerPassphrase.value = passphrase;
  refreshVaultScopedSections();
}

async function clickUnlockWithPasskey() {
  await vault.unlockWithPasskey();
  if (!vault.locked) refreshVaultScopedSections();
}

// What the header's icon button does, if anything, in the vault's current
// state -- deliberately narrow: only the two transitions that need no
// further input at all. A passphrase can't be collected from a bare icon
// click, and setup needs its own form, so those stay null.
type VaultIconAction = 'lock' | 'unlockWithPasskey' | null;
const vaultIconAction = computed<VaultIconAction>(() => {
  if (vault.status !== 'loaded' || !vault.initialized) return null;
  if (!vault.locked) return 'lock';
  return passkeyUsable.value ? 'unlockWithPasskey' : null;
});

// biome-ignore lint/correctness/noUnusedVariables: read from <template> -- Biome only lints the <script> block, it can't see template usage.
const vaultIconLabel = computed(() => {
  if (vaultIconAction.value === 'lock') return 'Lock vault';
  if (vaultIconAction.value === 'unlockWithPasskey') return 'Unlock vault with passkey';
  return !vault.initialized ? 'Vault not set up' : 'Vault is locked';
});

// biome-ignore lint/correctness/noUnusedVariables: called from @click in <template> -- Biome only lints the <script> block, it can't see template usage.
async function clickVaultIcon(): Promise<void> {
  if (vaultIconAction.value === 'lock') {
    await vault.lock();
    // Checked, not unconditional -- a /code-review finding: every other
    // handler in this file guards its success toast on the real outcome
    // (this branch's own unlockWithPasskey sibling included, two lines
    // below), and a failed VAULT_LOCK call must never tell the user their
    // still-unlocked vault (holding personal data and credentials) is
    // safely locked.
    if (vault.locked) toast.push('Vault locked.', 'info');
  } else if (vaultIconAction.value === 'unlockWithPasskey') {
    await clickUnlockWithPasskey();
    if (!vault.locked) toast.push('Vault unlocked.', 'success');
  }
}

// biome-ignore lint/correctness/noUnusedVariables: called from @submit.prevent in <template> -- Biome only lints the <script> block, it can't see template usage.
async function submitUnlockPassphrase() {
  await vault.unlockWithPassphrase(unlockPassphrase.value);
  unlockPassphrase.value = '';
  if (!vault.locked) refreshVaultScopedSections();
}
</script>

<template>
  <main class="p-4 text-sm text-if-navy bg-if-white">
    <UiToastHost />

    <div class="flex items-center justify-between">
      <h1 class="flex items-center gap-1.5 font-heading text-base font-bold text-if-navy">
        <BrandMark class="h-6 w-6" /> <span>Identity <span class="text-if-blue">Firewall</span></span>
      </h1>
      <div class="flex items-center gap-1">
        <UiTooltip v-slot="{ id }" text="Open Dashboard" align="end">
          <button
            type="button"
            class="cursor-pointer rounded-lg p-1 text-if-muted enabled:hover:text-if-blue"
            aria-label="Open Dashboard"
            :aria-describedby="id"
            @click="clickOpenOptions()"
          >
            <Settings class="h-4 w-4" aria-hidden="true" />
          </button>
        </UiTooltip>
        <UiTooltip v-if="vaultStatusIcon" v-slot="{ id }" :text="vaultIconLabel" align="end">
          <button
            type="button"
            class="rounded-lg p-1 text-if-muted enabled:cursor-pointer enabled:hover:text-if-blue disabled:cursor-default"
            :disabled="vaultIconAction === null || vault.status === 'loading'"
            :aria-label="vaultIconLabel"
            :aria-describedby="id"
            @click="clickVaultIcon()"
          >
            <component :is="vaultStatusIcon" class="h-4 w-4" aria-hidden="true" />
          </button>
        </UiTooltip>
      </div>
    </div>

    <div class="if-bricks mt-3 opacity-20" aria-hidden="true" />

    <!-- Hidden once fully unlocked, per the user's own request -- once the
         header icon above is clickable (click it to Lock), there's
         nothing left in this section worth a whole card just to hold one
         redundant "Vault unlocked." line and a Lock button.

         Gated on status === 'idle', not status !== 'loaded' -- see
         vaultStatusIcon's own comment above for why: `locked`/
         `initialized` stay accurate through a 'loading' window too (only
         'idle' means "genuinely unknown yet"), and gating on the
         stricter check made this section flash back into view as an
         empty shell (matching none of its own branches below, since
         `locked` hasn't flipped yet) for the brief instant every lock
         click passes through (a /code-review finding). -->
    <UiSection
      v-if="vault.status === 'idle' || !vault.initialized || vault.locked"
      title="Vault"
      :icon="Key"
      :divider="false"
    >
      <p v-if="vault.status === 'error'" class="mt-2 text-red-600">{{ vault.error }}</p>

      <!-- 'idle' (fetchStatus hasn't resolved yet) gets its own branch --
           otherwise vault.store.ts's default state (initialized:false)
           would flash "set up your vault" on every popup open, even for an
           already-set-up vault, until the async VAULT_STATUS reply lands. -->
      <p v-if="vault.status === 'idle'" class="mt-2 flex items-center gap-2 text-if-muted">
        <UiSpinner size="sm" /> Loading…
      </p>

      <!-- No vault yet: setup. Checked before `locked` -- a brand-new,
           uninitialized vault also reports locked:true, so checking `locked`
           first would show "please unlock" instead of "please set up". -->
      <div v-else-if="!vault.initialized" class="mt-2 space-y-3">
        <p class="text-if-muted">Set up your vault to get started.</p>

        <ConsentGate>
          <form class="space-y-2" @submit.prevent="submitSetupPassphrase">
            <UiTextInput
              v-model="setupPassphrase"
              type="password"
              placeholder="Choose a passphrase"
            />
            <p class="text-xs text-if-faint">At least {{ MIN_PASSPHRASE_LENGTH }} characters.</p>
            <UiButton
              type="submit"
              :disabled="setupPassphrase.length < MIN_PASSPHRASE_LENGTH"
              :loading="vault.status === 'loading'"
            >
              Set up with Passphrase
            </UiButton>
          </form>
        </ConsentGate>
      </div>

      <VaultOutdatedNotice v-else-if="vault.outdated" class="mt-2" />

      <!-- Initialized but locked: biometrics first when a passkey is
           registered, the passphrase always available below it. -->
      <div v-else-if="vault.locked" class="mt-2 space-y-3">
        <p class="text-if-muted">Vault is locked.</p>

        <UiButton
          v-if="passkeyUsable"
          :loading="vault.status === 'loading'"
          @click="clickUnlockWithPasskey()"
        >
          Unlock with Windows Hello / passkey
        </UiButton>

        <form class="space-y-2" @submit.prevent="submitUnlockPassphrase">
          <UiTextInput v-model="unlockPassphrase" type="password" placeholder="Passphrase" />
          <UiButton
            type="submit"
            variant="secondary"
            :disabled="unlockPassphrase.length === 0"
            :loading="vault.status === 'loading'"
          >
            Unlock with Passphrase
          </UiButton>
        </form>
      </div>

    </UiSection>

    <PasskeyOffer
      v-if="offerPassphrase && !vault.locked"
      :passphrase="offerPassphrase"
      class="mt-3"
      @done="offerPassphrase = ''"
    />

    <!-- Blocked mode: nothing below this point exists in the DOM at all
         until vaultReady -- see that computed's own comment for why this
         includes "Sites detected this session" too, even though it isn't
         actually vault-scoped data. -->
    <template v-if="vaultReady">
      <!-- The site every section below is scoped to, shown once here rather
           than repeated in each of their own titles. -->
      <p v-if="currentOrigin" class="mt-4 truncate text-xs text-if-faint">
        {{ currentOrigin }}
      </p>

    <!-- These four sections are about a SPECIFIC SITE, so none of them are
         meaningful until the vault actually holds something to disclose --
         and now that they're only ever mounted at all once vaultReady is
         true (the <template> wrapper above), a VAULT_LOCKED error can no
         longer occur here at all; each section's own error branch only
         ever needs to handle a genuinely different failure (e.g. the
         tab-resolution failure tests/e2e/firewallApproval.test.ts
         exercises, reproducible once unlocked). -->
    <UiSection
      title="Pending request"
      :icon="Bell"
      :class="firewall.forms.length > 0 ? 'border-l-2 border-amber-500/60 pl-2 -ml-2' : ''"
    >
      <!-- Government/financial safe mode (Phase 4 M6) -- a standing
           per-site setting, shown whenever the origin is known regardless
           of whether a request happens to be pending right now. Compact:
           an icon, one word, and a switch -- the full explanation moved
           into the tooltip instead of sitting in the row permanently. -->
      <div v-if="firewall.origin" class="mt-2">
        <!-- "Safe mode" is inside UiToggle's own <label> (its default
             slot), not a separate sibling -- a /code-review finding
             caught an earlier version with the visible text OUTSIDE the
             label, shrinking the clickable area down to just the small
             switch itself. Wrapping this label in the tooltip means the
             whole row (a real, focusable <input>) is the tooltip's
             trigger too, reachable via keyboard, not just a decorative
             span a keyboard user could never focus. -->
        <UiTooltip v-slot="{ id }" text="Always ask, ignore saved policies for this site.">
          <UiToggle
            :model-value="firewall.isHighTrustOrigin"
            :disabled="firewall.togglingHighTrust || autoSafeModeReason !== null"
            :aria-describedby="id"
            @update:model-value="toggleHighTrust()"
          >
            <span class="flex items-center gap-1.5 text-xs text-if-muted">
              <Landmark class="h-3.5 w-3.5" aria-hidden="true" /> Safe mode
            </span>
          </UiToggle>
        </UiTooltip>
      </div>

      <p v-if="firewall.highTrustError" class="mt-1 text-xs text-red-600">
        {{ firewall.highTrustError }}
      </p>

      <p v-if="firewall.isHighTrustOrigin" class="mt-2 flex items-start gap-1.5 text-amber-600">
        <TriangleAlert class="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <template v-if="autoSafeModeReason">
          Safe mode is on automatically: this site's address matches a
          {{ autoSafeModeReason }} service. It cannot be turned off, and automatic
          identity autofill has been disabled.
        </template>
        <template v-else>
          You marked this site as a government/financial service. Automatic identity autofill has
          been disabled.
        </template>
      </p>

      <div v-if="firewall.autoFilled.length > 0" class="mt-2" data-testid="auto-filled">
        <p class="text-xs font-bold text-if-muted">Filled automatically</p>
        <ul class="text-xs">
          <li v-for="(filled, index) in firewall.autoFilled" :key="index" class="break-words">
            {{ filled.label }} <span class="text-if-faint">({{ RESPONSE_LABELS[filled.responseType] }})</span>
          </li>
        </ul>
      </div>

      <p
        v-if="firewall.status === 'idle' || firewall.status === 'loading'"
        class="mt-2 flex items-center gap-2 text-if-muted"
      >
        <UiSpinner size="sm" /> Loading…
      </p>

      <p v-else-if="firewall.status === 'error'" class="mt-2 text-red-600">
        Could not load pending request: {{ firewall.error }}
      </p>

      <!-- Requires PersonalData, which requires an unlocked vault --
           handleGetPendingRequest throws VaultLockedError otherwise,
           surfaced here as a plain error string rather than a crash. -->
      <p v-else-if="firewall.forms.length === 0" class="mt-2 text-if-muted">
        Nothing pending for this tab.
      </p>

      <!-- No "Approve all" button -- Phase 4's Policy Engine pre-fills
           every field it can resolve automatically the moment this list
           loads (fetchPendingRequest); a field the engine itself left at
           'ask' starts on the default behaviour's answer, or on 'deny' when
           it is optional and has none. A required one is never started on
           'deny' (stores/firewall.store.ts's applyPendingRequestData).
           The user still sees and can change it before Submit. -->
      <div v-else class="mt-2 space-y-4">
        <div class="flex gap-2">
          <UiTooltip v-slot="{ id }" text="Sets every optional field on this form to Deny in one click.">
            <UiButton
              variant="secondary"
              size="sm"
              :block="false"
              :aria-describedby="id"
              @click="clickDenyOptional()"
            >
              <ShieldBan class="h-3.5 w-3.5" aria-hidden="true" /> Deny optional
            </UiButton>
          </UiTooltip>
        </div>

        <div
          v-for="form in firewall.forms"
          :key="form.formIndex"
          class="space-y-2 rounded-xl border border-if-hairline p-2"
        >
          <ul class="space-y-1">
            <li
              v-for="entry in fieldEntries(form)"
              :key="entry.key"
              class="flex items-center justify-between gap-2"
            >
              <div>
                <span class="break-all">{{ entry.field.label || fieldKind(entry.field) }}</span>
                <span
                  v-if="entry.field.label && entry.field.label !== fieldKind(entry.field)"
                  class="ml-1 text-xs text-if-faint"
                  >{{ fieldKind(entry.field) }}</span
                >
                <span v-if="entry.field.sensitivity" class="ml-1 text-xs text-if-faint">{{
                  SENSITIVITY_LABELS[entry.field.sensitivity]
                }}</span>
                <span v-if="!entry.field.apparentlyRequired" class="ml-1 text-xs text-if-faint"
                  >(optional)</span
                >
              </div>
              <select
                class="rounded-lg border border-if-line bg-if-white px-1 py-0.5 text-xs text-if-navy"
                :value="firewall.getDecision(form.formIndex, entry.key) ?? ''"
                @change="onDecisionChange(form.formIndex, entry.key, $event)"
              >
                <option value="" disabled>Choose…</option>
                <option v-for="r in firewall.responsesFor(form.formIndex, entry.field, entry.index)" :key="r" :value="r">
                  {{ RESPONSE_LABELS[r] }}
                </option>
              </select>
            </li>
          </ul>

          <div v-if="firewall.fillByHand(form).length > 0" class="text-xs" data-testid="fill-by-hand">
            <p class="flex items-center gap-1 font-bold text-amber-600">
              <PenLine class="h-3.5 w-3.5" aria-hidden="true" /> Fill by hand
            </p>
            <p class="text-if-muted">Required, but the extension has nothing to fill them with.</p>
            <ul>
              <li
                v-for="(label, index) in firewall.fillByHand(form)"
                :key="index"
                class="break-words"
              >
                {{ label }}
              </li>
            </ul>
          </div>

          <div class="text-xs" data-testid="planned-fills">
            <p v-if="plannedFills(form).length === 0" class="text-if-muted">
              Submit will fill nothing.
            </p>
            <template v-else>
              <p class="font-bold text-if-muted">Submit will fill (hidden fields are skipped)</p>
              <ul>
                <li v-for="fill in plannedFills(form)" :key="fill.key" class="break-words">
                  {{ fill.label }} <span class="text-if-faint">({{ RESPONSE_LABELS[fill.response] }})</span>
                </li>
              </ul>
            </template>
          </div>

          <template v-if="plannedFills(form).some((fill) => fill.response === 'alias')">
            <AddyConnect v-if="!firewall.aliasReady" in-popup @connected="firewall.aliasReady = true" />
            <p v-else class="text-xs text-if-faint">
              If this site has no alias yet, Submit creates one in your addy.io account.
            </p>
          </template>

          <UiButton
            :loading="firewall.submittingFormIndex === form.formIndex"
            @click="clickSubmitForm(form.formIndex)"
          >
            Submit
          </UiButton>
          <p
            v-if="firewall.submitErrors[form.formIndex]"
            role="alert"
            :data-submit-error="form.formIndex"
            class="rounded-lg border border-red-600 p-2 text-sm text-red-600"
          >
            {{ firewall.submitErrors[form.formIndex] }}
          </p>
        </div>
      </div>
    </UiSection>

    <UiSection
      v-if="pendingCredential.pending"
      title="Save this login?"
      :icon="Save"
      class="border-l-2 border-amber-500/60 pl-2 -ml-2"
    >
      <div class="mt-2 space-y-2">
        <p class="text-if-subtle">
          {{ pendingCredential.pending.identifier ?? '(no username/email detected)' }}
        </p>
        <UiTextInput
          :model-value="pendingCredential.pending.password"
          type="password"
          readonly
        />
        <div class="flex gap-2">
          <UiButton
            class="flex-1"
            :block="false"
            :loading="pendingCredential.confirming"
            @click="clickConfirmCredential()"
          >
            Save
          </UiButton>
          <UiButton
            class="flex-1"
            :block="false"
            variant="secondary"
            :loading="pendingCredential.discarding"
            @click="clickDiscardCredential()"
          >
            Discard
          </UiButton>
        </div>
        <p v-if="pendingCredential.actionError" class="text-xs text-red-600">
          {{ pendingCredential.actionError }}
        </p>
      </div>
    </UiSection>

    <!-- Standalone generator -- independent of any form on the current
         page, unlike every other site-scoped section here. Placed right
         before "Saved logins" so generate -> save reads top-to-bottom into
         that list. In-page suggestion UI (a hover icon on a real password
         field, Chrome/1Password-style) is deliberately out of scope here --
         that's docs/roadmap.md's Phase 8, sequenced after Phase 7 Part B
         (biometrics), not started yet. -->
    <UiSection title="Generate password" :icon="Dices">
      <div class="mt-2 space-y-2">
        <UiButton variant="secondary" @click="passwordGenerator.generate()">
          {{ passwordGenerator.password ? 'Generate another' : 'Generate' }}
        </UiButton>

        <template v-if="passwordGenerator.password">
          <div class="flex gap-2">
            <UiTextInput :model-value="passwordGenerator.password" type="text" readonly />
            <UiButton variant="secondary" @click="clickCopyGeneratedPassword()">Copy</UiButton>
          </div>

          <UiTextInput v-model="passwordGenerator.origin" placeholder="Site (e.g. example.com)" />
          <UiTextInput v-model="passwordGenerator.username" placeholder="Username (optional)" />
          <UiButton
            :disabled="passwordGenerator.origin.length === 0"
            :loading="passwordGenerator.saving"
            @click="clickSaveGeneratedPassword()"
          >
            Save credential
          </UiButton>

          <p v-if="passwordGenerator.saveError" class="text-xs text-red-600">
            {{ passwordGenerator.saveError }}
          </p>
        </template>
      </div>
    </UiSection>

    <UiSection
      title="Saved logins"
      :icon="KeyRound"
    >
      <p
        v-if="savedCredentials.status === 'idle' || savedCredentials.status === 'loading'"
        class="mt-2 flex items-center gap-2 text-if-muted"
      >
        <UiSpinner size="sm" /> Loading…
      </p>

      <p v-else-if="savedCredentials.status === 'error'" class="mt-2 text-red-600">
        {{ savedCredentials.error }}
      </p>

      <p v-else-if="savedCredentials.credentials.length === 0" class="mt-2 text-if-muted">
        Nothing saved for this site yet.
      </p>

      <div v-else class="mt-2 space-y-2">
        <select
          v-if="savedCredentials.passwords.length > 1"
          data-testid="login-account"
          aria-label="Account to fill"
          class="w-full rounded-lg border border-if-line bg-if-white px-1 py-0.5 text-xs text-if-navy"
          :value="savedCredentials.selected"
          @change="savedCredentials.select(Number(($event.target as HTMLSelectElement).value))"
        >
          <option v-for="(account, index) in savedCredentials.passwords" :key="index" :value="index">
            {{ account.username ?? '(no username)' }}
          </option>
        </select>
        <ul class="space-y-2">
          <li
            v-for="credential in savedCredentials.shown"
            :key="credential.kind === 'password' ? credential.username ?? '' : credential.kind"
            class="space-y-1 rounded-xl border border-if-hairline p-2"
          >
            <template v-if="credential.kind === 'password'">
              <p class="text-if-subtle">{{ credential.username ?? '(no username)' }}</p>
              <!-- type="text", not "password" -- decision 3 (the plan)
                   requires this list to show what's saved plainly, no
                   masking; that's Phase 8's job, once there's a proper
                   in-page reveal-preview to build instead. -->
              <UiTextInput :model-value="credential.password" type="text" readonly />
              <div v-if="savedCredentials.fillLabels" class="text-xs" data-testid="login-fills">
                <p v-if="savedCredentials.fillLabels.length === 0" class="text-if-muted">
                  No login form detected on this page.
                </p>
                <template v-else>
                  <p class="font-bold text-if-muted">Fill will fill (hidden fields are skipped)</p>
                  <ul>
                    <li
                      v-for="(label, index) in savedCredentials.fillLabels"
                      :key="index"
                      class="break-words"
                    >
                      {{ label }}
                    </li>
                  </ul>
                </template>
              </div>
              <UiButton
                variant="secondary"
                :loading="savedCredentials.filling === credential"
                @click="clickFillCredential(credential)"
              >
                Fill
              </UiButton>
            </template>
            <p v-else class="text-if-muted">Passkey (not fillable this way)</p>
          </li>
        </ul>
        <p v-if="savedCredentials.fillError" class="text-xs text-red-600">
          {{ savedCredentials.fillError }}
        </p>
      </div>
    </UiSection>

    <UiSection
      title="What this site knows about you"
      :icon="ScrollText"
    >
      <p
        v-if="privacyLedger.status === 'idle' || privacyLedger.status === 'loading'"
        class="mt-2 flex items-center gap-2 text-if-muted"
      >
        <UiSpinner size="sm" /> Loading…
      </p>

      <p v-else-if="privacyLedger.status === 'error'" class="mt-2 text-red-600">
        {{ privacyLedger.error }}
      </p>

      <p
        v-else-if="ledgerSummary.disclosed.size === 0 && ledgerSummary.denied.size === 0"
        class="mt-2 text-if-muted"
      >
        No history for this site yet.
      </p>

      <div v-else class="mt-2 space-y-1">
        <p v-for="[field, responseType] in ledgerSummary.disclosed" :key="`d-${field}`" class="flex items-center gap-1.5">
          <Check class="h-3.5 w-3.5 text-green-600" aria-hidden="true" /> {{ fieldLabel(field) }}
          <span class="text-if-faint">({{ RESPONSE_LABELS[responseType] }})</span>
        </p>
        <p v-for="field in ledgerSummary.denied" :key="`x-${field}`" class="flex items-center gap-1.5">
          <X class="h-3.5 w-3.5 text-red-600" aria-hidden="true" /> {{ fieldLabel(field) }}
        </p>
        <p v-if="ledgerSummary.lastAccess" class="mt-2 text-xs text-if-faint">
          Last access: {{ new Date(ledgerSummary.lastAccess).toLocaleString() }}
        </p>
      </div>
    </UiSection>

    <UiSection v-if="submissionHistory.entries.length > 0" title="Forms sent to this site" :icon="ScrollText">
      <ul class="mt-2 max-h-48 space-y-2 overflow-y-auto" data-testid="sent-forms">
        <li v-for="(entry, index) in [...submissionHistory.entries].reverse()" :key="index">
          <p class="text-xs text-if-faint">{{ new Date(entry.at).toLocaleString() }}</p>
          <p v-for="(field, i) in entry.fields" :key="i" class="break-words">
            {{ field.label }}
            <span class="text-if-faint">({{ field.filledByExtension ? 'extension' : 'typed' }})</span>
          </p>
        </li>
      </ul>
    </UiSection>

    <!-- Session-wide activity log, not scoped to any one site -- the
         least actionable section here, so it's last and visually quieter
         (opacity, no icon-matched accent) rather than competing for the
         same attention as the decision-needed sections above. -->
    <UiSection title="Sites detected this session" :icon="Globe" class="opacity-70">
      <!-- 'idle' (fetch hasn't run/completed yet) shares this branch with
           'loading', rather than falling through to the final v-else --
           otherwise a broken onMounted wiring would render identically to
           a genuinely empty session instead of visibly doing nothing. -->
      <p
        v-if="session.status === 'idle' || session.status === 'loading'"
        class="mt-2 flex items-center gap-2 text-if-muted"
      >
        <UiSpinner size="sm" /> Loading…
      </p>

      <p v-else-if="session.status === 'error'" class="mt-2 text-red-600">
        Could not load session state: {{ session.error }}
      </p>

      <ul v-else-if="session.originsWithForms.length > 0" class="mt-2 space-y-1">
        <li
          v-for="entry in session.originsWithForms"
          :key="entry.origin"
          class="flex items-center justify-between"
        >
          <span>{{ entry.origin }}</span>
          <span class="text-if-muted">{{ entry.formCount }} form(s)</span>
        </li>
      </ul>

      <p v-else class="mt-2 text-if-muted">No forms detected yet this session.</p>
    </UiSection>
    </template>
  </main>
</template>
