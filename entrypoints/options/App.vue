<script lang="ts" setup>
// Phase 6 M1-M4 -- the extension's first UI surface that isn't the popup.
// A separate WXT entrypoint means a separate JS execution context and a
// separate Pinia instance from entrypoints/popup/App.vue -- nothing here
// inherits state the popup already fetched; every store below fetches its
// own data independently, the same "self-contained, independently
// testable stores" convention the popup's own stores already follow.
//
// UI-quality pass: inputs/buttons now go through components/ui/, matching
// the popup's own refactor. Toasts (stores/shared/toast.store.ts) confirm
// Save/Export/Restore, all of which gave no feedback (or, for Save, only
// a small inline line easy to miss) before -- reserved for transient
// success confirmations; an error a user needs to actually read stays
// inline near its own control, unchanged.
// DatabaseBackup/ScrollText/UserRound are referenced directly below (the
// TABS array), a real script-level use Biome sees fine on its own. Every
// other icon here (and every UI component below) is only ever used as a
// template binding, which Biome's <script>-only lint pass can't see,
// hence the blanket ignore for this whole import block.
// biome-ignore-start lint/correctness/noUnusedImports: used in <template> -- Biome only lints the <script> block, it can't see template usage.
import {
  DatabaseBackup,
  GitMerge,
  Lock,
  ScrollText,
  Settings,
  UserRound,
  Users,
} from '@lucide/vue';
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { browser } from 'wxt/browser';
import AliasConnect from '../../components/AliasConnect.vue';
import BackupImport from '../../components/BackupImport.vue';
import CustomFields from '../../components/CustomFields.vue';
import DataExposure from '../../components/DataExposure.vue';
import IdentityList from '../../components/IdentityList.vue';
import ResolveDifferences from '../../components/ResolveDifferences.vue';
import BrandMark from '../../components/ui/BrandMark.vue';
import ConsentGate from '../../components/ui/ConsentGate.vue';
import { FIELD_ICONS } from '../../components/ui/fieldIcons';
import PasskeyOffer from '../../components/ui/PasskeyOffer.vue';
import UiButton from '../../components/ui/UiButton.vue';
import UiSpinner from '../../components/ui/UiSpinner.vue';
import UiTextInput from '../../components/ui/UiTextInput.vue';
import UiToastHost from '../../components/ui/UiToastHost.vue';
import UiToggle from '../../components/ui/UiToggle.vue';
import UiTooltip from '../../components/ui/UiTooltip.vue';
import UnlockMethods from '../../components/ui/UnlockMethods.vue';
import VaultLockedNotice from '../../components/ui/VaultLockedNotice.vue';
import VaultOutdatedNotice from '../../components/ui/VaultOutdatedNotice.vue';
// biome-ignore-end lint/correctness/noUnusedImports: used in <template>
import { providerLabel } from '../../shared/aliasProviders';
import type { LogEntry, LogLevel, SavedLogin, SiteAlias } from '../../shared/messages';
// biome-ignore lint/correctness/noUnusedImports: used in <template> -- Biome only lints the <script> block.
import { MIN_PASSPHRASE_LENGTH } from '../../shared/messages';
import { RESPONSE_LABELS } from '../../shared/plainLabels';
import type { LogThreshold } from '../../shared/settings';
import { isAutoLockDisabled } from '../../shared/settings';
import type {
  DefaultBehaviour,
  PersonalDataFieldName,
  PersonalDataPatch,
  PolicyAction,
} from '../../shared/vault-schema';
// biome-ignore-start lint/correctness/noUnusedImports: the labels and groups are used in <template> -- Biome only lints the <script> block.
import {
  DEFAULT_BEHAVIOUR_LABELS,
  PERSONAL_DATA_FIELD_LABELS,
  PERSONAL_DATA_GROUPS,
} from '../../shared/vault-schema';
// biome-ignore-end lint/correctness/noUnusedImports: used in <template>
import { onVaultLock } from '../../shared/vaultLock';
import { useAliasStore } from '../../stores/alias.store';
import { useAllSitesLedgerStore } from '../../stores/allSitesLedger.store';
import { useAppSettingsStore } from '../../stores/appSettings.store';
import { useLogsStore } from '../../stores/logs.store';
import { useMergeStore } from '../../stores/merge.store';
import { usePersonalDataStore } from '../../stores/personalData.store';
import { usePoliciesStore } from '../../stores/policies.store';
import { useSavedLoginsStore } from '../../stores/savedLogins.store';
import { useToastStore } from '../../stores/shared/toast.store';
import { useVaultStore } from '../../stores/vault.store';

const allSitesLedger = useAllSitesLedgerStore();
const savedLogins = useSavedLoginsStore();
const personalData = usePersonalDataStore();
const vault = useVaultStore();
const toast = useToastStore();
const appSettings = useAppSettingsStore();
const policies = usePoliciesStore();
const logs = useLogsStore();
const aliasStore = useAliasStore();
const merge = useMergeStore();

type Tab = 'ledger' | 'personalData' | 'identities' | 'backup' | 'differences' | 'configuration';
const activeTab = ref<Tab>('ledger');

const TABS: { value: Tab; label: string; icon: typeof ScrollText }[] = [
  { value: 'ledger', label: 'Who knows what', icon: ScrollText },
  { value: 'personalData', label: 'Personal data', icon: UserRound },
  { value: 'identities', label: 'Identities', icon: Users },
  { value: 'backup', label: 'Backup', icon: DatabaseBackup },
  { value: 'differences', label: 'Resolve differences', icon: GitMerge },
  { value: 'configuration', label: 'Settings', icon: Settings },
];

// "Resolve differences" only exists while something differs, and stays while
// it is open so the last resolution can be read.
// biome-ignore lint/correctness/noUnusedVariables: read from <template> -- Biome only lints the <script> block.
const shownTabs = computed(() =>
  TABS.filter(
    (tab) =>
      tab.value !== 'differences' ||
      merge.divergences.length > 0 ||
      activeTab.value === 'differences',
  ),
);

// biome-ignore lint/correctness/noUnusedVariables: called from @click in <template>
async function clickLock(): Promise<void> {
  await vault.lock();
  if (!vault.locked) return;
  toast.push('Vault locked.', 'info');
  // Nothing from the vault stays on screen.
  for (const key of Object.keys(personalDataForm))
    delete personalDataForm[key as keyof PersonalDataPatch];
  refetchAll();
}

// An import or a resolution can change anything the other tabs show.
function refetchAll(): void {
  fetchLedgerTab();
  fetchPersonalDataTab();
}

// Another surface may have deleted or replaced something since the last look.
watch(activeTab, (tab) => {
  if (tab === 'differences') merge.fetchDivergences();
});

// Any tab can unlock the vault, and the default behaviour lives inside it.
watch(
  () => vault.initialized && !vault.locked,
  (open) => {
    if (!open) return;
    policies.fetchPolicies();
    merge.fetchDivergences();
  },
);

// Same local-reactive-copy pattern as the popup's own personalDataForm --
// synced from the store once GET_PERSONAL_DATA resolves, so an in-progress
// edit here isn't clobbered by a refetch.
const personalDataForm = reactive<PersonalDataPatch>({});

const exportPassphrase = ref('');
const restoreFile = ref<File | null>(null);
const restoreBackupPassphrase = ref('');
const restoreNewPassphrase = ref('');
// Set right after a restore, to offer the passkey without asking for it again.
const offerPassphrase = ref('');
onVaultLock(() => {
  offerPassphrase.value = '';
});

// biome-ignore lint/correctness/noUnusedVariables: read from <template> -- Biome only lints the <script> block.
const PROFILE_FIELDS = PERSONAL_DATA_GROUPS.flatMap((group) => group.fields);

// Both pieces the "Personal data" tab needs, refetched together --
// initially on mount, and again from VaultLockedNotice's own @unlocked
// event once the tab is reachable through that path too.
function fetchPersonalDataTab(): void {
  personalData.fetchPersonalData().then(() => {
    if (personalData.status === 'loaded') {
      for (const key of Object.keys(personalDataForm))
        delete personalDataForm[key as keyof PersonalDataPatch];
      const {
        customFields: _custom,
        personas: _personas,
        defaultPersonaId: _default,
        ...profile
      } = personalData.data;
      Object.assign(personalDataForm, profile);
    }
  });
  policies.fetchPolicies();
}

function fetchLedgerTab(): void {
  allSitesLedger.fetchLedger();
  savedLogins.fetchLogins();
  aliasStore.fetchAliases();
}

const LOCAL_ONLY =
  'This only deletes what is stored in this browser: the site keeps whatever it has already received. It cannot be undone.';
const KEPT = 'Your firewall rules, Safe Mode choices, saved logins and e-mail aliases are kept.';
const KEPT_SITE = `${KEPT} So is the list of sites that got generated values, so they stay the same.`;
const CLEARED_ALL =
  'The list of sites that got generated values is cleared too: importing an older backup could then give such a site different generated values.';

// biome-ignore lint/correctness/noUnusedVariables: called from <template> -- Biome only lints the <script> block, it can't see template usage.
async function deleteRecords(origin: string | null): Promise<void> {
  const what = origin === null ? 'all records of every site' : `all records of ${origin}`;
  const kept =
    origin === null ? `Every identity is deleted too. ${KEPT} ${CLEARED_ALL}` : KEPT_SITE;
  const question = `Delete ${what}?\n\nThis removes the disclosure ledger and the history of forms sent. ${kept}\n\n${LOCAL_ONLY}`;
  if (!window.confirm(question)) return;
  if (!(await allSitesLedger.deleteRecords(origin))) return;
  toast.push('Records deleted.', 'success');
  // Not fetchPersonalDataTab(): it would drop an unsaved edit of the profile form.
  if (origin === null) await personalData.fetchPersonalData();
}

// biome-ignore lint/correctness/noUnusedVariables: called from <template> -- Biome only lints the <script> block, it can't see template usage.
async function deleteLogin(login: SavedLogin): Promise<void> {
  const who = login.username ? ` (${login.username})` : '';
  const question = `Delete the saved login for ${login.origin}${who}?\n\nOnly the login is removed: records and firewall rules are kept, and your account on the site is not touched.\n\n${LOCAL_ONLY}`;
  if (!window.confirm(question)) return;
  if (await savedLogins.deleteLogin(login)) toast.push('Login deleted.', 'success');
}

// biome-ignore lint/correctness/noUnusedVariables: called from <template>
async function disableAlias({ origin, email, provider }: SiteAlias): Promise<void> {
  const question = `Disable ${email}, the alias for ${origin}?\n\nIt stops receiving mail. To use it again, enable it on ${providerLabel(provider)}.`;
  if (!window.confirm(question)) return;
  if (await aliasStore.disable(origin)) toast.push('Alias disabled.', 'success');
}

onMounted(() => {
  fetchLedgerTab();
  // GET_LOGS itself never checks the vault (background/logging/storage.ts
  // is plain browser.storage.local, not vault-encrypted) -- the Logs card's
  // gate is a UI-only courtesy tied to vault.locked, so fetching only
  // happens once this resolves and confirms the vault is actually unlocked
  // already (the locked case is instead covered by VaultLockedNotice's own
  // @unlocked event further down).
  vault.fetchStatus().then(() => {
    if (!vault.locked && vault.initialized) logs.fetchLogs();
  });
  // Live updates: background/logging/handler.ts writes a new entry to
  // browser.storage.local every time anything in the background calls
  // log(...), independently of this Options tab. Refetching on the raw
  // storage event (rather than adding a dedicated LOGS_CHANGED message)
  // keeps this a plain, existing-primitive listener -- no new message
  // type, and it fires for any storage.local write, not just the log key,
  // since the log's own storage key is a background-private implementation
  // detail (see ADR-019) this component has no reason to duplicate. Only
  // refetches while the Logs card would actually show something.
  browser.storage.onChanged.addListener((_changes, areaName) => {
    if (areaName === 'local' && !vault.locked && vault.initialized) logs.fetchLogs();
  });
  fetchPersonalDataTab();
  appSettings.fetchAppSettings();
  merge.fetchDivergences();
});

// Auto-lock is a <select>, not a UiToggle (unlike credentialSaveMode
// below) -- more than two states (30s/1min/5min/15min/30min/1hr/Never),
// so a plain native <select> is the simplest fit for one-off control
// like this; no UiSelect component exists yet and one control doesn't
// warrant introducing one.
const BASE_AUTO_LOCK_OPTIONS: { value: string; label: string }[] = [
  { value: '30', label: '30 seconds' },
  { value: '60', label: '1 minute' },
  { value: '300', label: '5 minutes' },
  { value: '900', label: '15 minutes' },
  { value: '1800', label: '30 minutes' },
  { value: '3600', label: '1 hour' },
  { value: 'never', label: 'Never' },
];

// A native <select> can only ever hold a string value -- 'never' is the
// sentinel this computed maps to/from AppSettings' own `null` ("never
// auto-lock"). Applies immediately on change (no separate Save button),
// matching the popup's own Safe Mode toggle convention: this is a
// preference switch, not a form.
const autoLockSelectValue = computed<string>({
  get: () =>
    isAutoLockDisabled(appSettings.data.autoLockSeconds)
      ? 'never'
      : String(appSettings.data.autoLockSeconds),
  set: async (value: string) => {
    const autoLockSeconds = value === 'never' ? null : Number(value);
    await appSettings.saveAppSettings({ autoLockSeconds });
    if (appSettings.justSaved) toast.push('Auto-lock updated.', 'success');
  },
});

// AppSettingsSchema allows any positive integer, not just the seven
// values this UI offers -- if a stored autoLockSeconds ever falls outside
// BASE_AUTO_LOCK_OPTIONS (a direct SET_APP_SETTINGS call, a future
// migration, manual storage editing), a plain <select> would silently
// fall back to displaying its first option while the real value is
// something else entirely (/code-review, verification pass). Synthesizing
// a matching option for whatever the current value actually is keeps the
// dropdown always honest about what's stored, even for a value this UI
// doesn't itself offer choosing.
// biome-ignore lint/correctness/noUnusedVariables: read from <template> -- Biome only lints the <script> block, it can't see template usage.
const autoLockOptions = computed<{ value: string; label: string }[]>(() => {
  const current = autoLockSelectValue.value;
  if (BASE_AUTO_LOCK_OPTIONS.some((option) => option.value === current)) {
    return BASE_AUTO_LOCK_OPTIONS;
  }
  return [...BASE_AUTO_LOCK_OPTIONS, { value: current, label: `${current} seconds` }];
});

// Mirrors the popup's own toggleHighTrust() re-entrancy guard --
// appSettings.saving is this store's equivalent of firewall's
// togglingHighTrust, guarding against a double-click firing two
// concurrent saves.
// biome-ignore lint/correctness/noUnusedVariables: called from @update:model-value in <template> -- Biome only lints the <script> block, it can't see template usage.
async function toggleCredentialSaveMode(): Promise<void> {
  if (appSettings.saving) return;
  const next = appSettings.data.credentialSaveMode === 'auto' ? 'ask' : 'auto';
  await appSettings.saveAppSettings({ credentialSaveMode: next });
  if (appSettings.justSaved) {
    toast.push(next === 'auto' ? 'Auto-save enabled.' : 'Auto-save disabled.', 'success');
  }
}

// biome-ignore lint/correctness/noUnusedVariables: called from @update:model-value in <template> -- Biome only lints the <script> block, it can't see template usage.
async function toggleAutoFillReal(): Promise<void> {
  if (appSettings.saving) return;
  const next = !appSettings.data.autoFillReal;
  await appSettings.saveAppSettings({ autoFillReal: next });
  if (appSettings.justSaved) {
    toast.push(next ? 'Real data auto-fill enabled.' : 'Real data auto-fill disabled.', 'success');
  }
}

// biome-ignore lint/correctness/noUnusedVariables: called from @update:model-value in <template> -- Biome only lints the <script> block, it can't see template usage.
async function toggleRecordSubmissions(): Promise<void> {
  if (appSettings.saving) return;
  const next = !appSettings.data.recordSubmissions;
  await appSettings.saveAppSettings({ recordSubmissions: next });
  if (appSettings.justSaved) {
    toast.push(next ? 'Field record enabled.' : 'Field record disabled.', 'success');
  }
}

// biome-ignore lint/correctness/noUnusedVariables: read from <template> -- Biome only lints the <script> block, it can't see template usage.
const LOG_LEVEL_OPTIONS: { value: LogThreshold; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'info', label: 'Info' },
  { value: 'debug', label: 'Debug (verbose)' },
];

// Mirrors autoLockSelectValue's own get/set computed pattern immediately
// above (a plain <select>, not a new component -- this file's own
// existing precedent for a 3+-way choice).
// biome-ignore lint/correctness/noUnusedVariables: read from <template> -- Biome only lints the <script> block, it can't see template usage.
const logLevelSelectValue = computed<LogThreshold>({
  get: () => appSettings.data.logLevel,
  set: async (value: LogThreshold) => {
    await appSettings.saveAppSettings({ logLevel: value });
    if (appSettings.justSaved) toast.push(`Logging set to ${value}.`, 'success');
  },
});

// biome-ignore lint/correctness/noUnusedVariables: read from <template> -- Biome only lints the <script> block, it can't see template usage.
const defaultBehaviourSelectValue = computed<DefaultBehaviour>({
  get: () => policies.defaultBehaviour,
  set: async (value: DefaultBehaviour) => {
    await policies.setDefaultBehaviour(value);
    if (!policies.saveError) toast.push('Default behaviour updated.', 'success');
  },
});

// Newest first (storage.ts appends oldest-to-newest) and capped well below
// the backend's own 500-entry ring buffer -- this is a live troubleshooting
// view, not a full-history browser, and DOM size stays cheap in a
// perpetually-open Options tab.
// biome-ignore lint/correctness/noUnusedVariables: called from <template> -- Biome only lints the <script> block, it can't see template usage.
const recentLogEntries = computed<LogEntry[]>(() => [...logs.entries].reverse().slice(0, 100));

// biome-ignore lint/correctness/noUnusedVariables: called from <template> -- Biome only lints the <script> block, it can't see template usage.
function formatLogTimestamp(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString();
}

// theme.css's own if-* accent colors, not Tailwind's generic red-600 --
// tangerine for error (this app's one warm/alarm-toned accent), blue
// for info (notable but not alarming -- a middle rung between tangerine's
// alarm and lagoon's routine), lagoon for debug (routine, informational,
// and deliberately the coolest/quietest color: debug-tagged entries are
// the highest-frequency once per-field policy logging is in the mix, so
// the busiest row gets the calmest color). if-blue is deliberately NOT
// reused here -- it's already this page's primary interactive-accent
// color (active tab, primary buttons), and reusing it for a log level
// would visually collide with that meaning. if-dahlia stays unclaimed
// (a natural fit for a future 'warn' level). Opacity-modified (`/15`)
// backgrounds stay legible in both themes since these are fixed brand
// hues, not theme-relative tokens.
// biome-ignore lint/correctness/noUnusedVariables: called from <template> -- Biome only lints the <script> block, it can't see template usage.
function logLevelClasses(level: LogLevel): string {
  if (level === 'error') return 'bg-if-tangerine/15 text-if-tangerine';
  if (level === 'info') return 'bg-if-blue/10 text-if-blue';
  return 'bg-if-lagoon/15 text-if-lagoon'; // 'debug'
}

// biome-ignore lint/correctness/noUnusedVariables: called from @click in <template> -- Biome only lints the <script> block, it can't see template usage.
async function clickClearLogs(): Promise<void> {
  await logs.clear();
  if (!logs.error) toast.push('Logs cleared.', 'success');
}

// Firefox is passphrase-only (see stores/vault.store.ts).
const isFirefox = import.meta.env.BROWSER === 'firefox';

// biome-ignore lint/correctness/noUnusedVariables: called from <template> -- Biome only lints the <script> block, it can't see template usage.
function exportPasskeyUsable(): boolean {
  return !isFirefox && vault.passkeyCredentialIds.length > 0;
}

const showExportConfirm = ref(false);
const exportReconfirmPassphrase = ref('');

// biome-ignore lint/correctness/noUnusedVariables: called from @click in <template> -- Biome only lints the <script> block, it can't see template usage.
function cancelExportConfirm(): void {
  showExportConfirm.value = false;
  exportReconfirmPassphrase.value = '';
  vault.error = null;
}

// Re-proves the user still knows the vault's own passphrase/passkey before
// letting the log file (which may contain debug detail) leave the browser
// -- reuses vault.unlockWithPasskey() purely as a re-authentication check
// (see docs/plans' "gated by the vault" plan: it re-derives and verifies
// against the real vault index before ever touching the cache, so a wrong
// attempt fails cleanly without disturbing the already-unlocked session).
// biome-ignore lint/correctness/noUnusedVariables: called from @click in <template> -- Biome only lints the <script> block, it can't see template usage.
async function clickExportConfirmWithPasskey(): Promise<void> {
  await vault.unlockWithPasskey();
  if (vault.error) return;
  showExportConfirm.value = false;
  await logs.exportLogs();
}

// biome-ignore lint/correctness/noUnusedVariables: called from @submit.prevent in <template> -- Biome only lints the <script> block, it can't see template usage.
async function submitExportConfirmWithPassphrase(): Promise<void> {
  await vault.unlockWithPassphrase(exportReconfirmPassphrase.value);
  exportReconfirmPassphrase.value = '';
  if (vault.error) return;
  showExportConfirm.value = false;
  await logs.exportLogs();
}

// biome-ignore lint/correctness/noUnusedVariables: called from @submit.prevent in <template> -- Biome only lints the <script> block, it can't see template usage.
async function submitPersonalData(): Promise<void> {
  await personalData.savePersonalData({ ...personalDataForm });
  if (personalData.justSaved) toast.push('Saved.', 'success');
}

// biome-ignore lint/correctness/noUnusedVariables: read from <template> -- Biome only lints the <script> block, it can't see template usage.
const FIELD_INPUT_TYPE: Partial<Record<PersonalDataFieldName, string>> = {
  birthDate: 'date',
  email: 'email',
  phone: 'tel',
  website: 'url',
};

// Phase 7 Part A M5 -- the Policy Engine's own global per-field defaults
// (background/policy/), fully working since Phase 4 with zero UI anywhere
// until now. One dropdown per field, right next to its own input.
// 'default' is a UI-only sentinel, never sent as a PolicyAction -- it
// means "no explicit global rule; fall back to
// PERSONAL_DATA_FIELD_DEFAULT_ACTION," which is a materially different
// thing from an explicit 'ask' override (the latter freezes the choice
// even if the hardcoded default ever changes later).
// biome-ignore lint/correctness/noUnusedVariables: called from <template> -- Biome only lints the <script> block, it can't see template usage.
function globalPolicyOptions(fieldType: PersonalDataFieldName): { value: string; label: string }[] {
  const allowed = policies.availableResponses[fieldType] ?? [];
  return [
    { value: 'default', label: 'Default' },
    ...allowed.map((action) => ({ value: action, label: RESPONSE_LABELS[action] })),
    { value: 'ask', label: RESPONSE_LABELS.ask },
  ];
}

// biome-ignore lint/correctness/noUnusedVariables: called from <template> -- Biome only lints the <script> block, it can't see template usage.
function currentGlobalPolicyValue(fieldType: PersonalDataFieldName): string {
  const rule = policies.policies.find(
    (p) => p.scope.kind === 'global' && p.fieldType === fieldType,
  );
  return rule ? rule.action : 'default';
}

// Forces every policy <select> below to remount after any change attempt
// (success or failure) -- a native <select>'s own DOM value already
// changes the moment the user picks an option (well before 'change'
// fires), so if the underlying policy value doesn't actually change (a
// failed save), Vue's vnode diff sees an unchanged :value prop and skips
// reapplying it, leaving the DOM showing the user's picked-but-not-
// persisted option. A forced remount re-derives the DOM from scratch
// instead of diffing against what the browser already did on its own --
// the same class of fix UiToggle's own :key trick uses elsewhere in this
// project, adapted for a control preventDefault() can't help with (a
// <select>'s visual change has already happened by the time 'change'
// fires, unlike a checkbox's click).
const policySelectRenderKey = ref(0);

// biome-ignore lint/correctness/noUnusedVariables: called from @change in <template> -- Biome only lints the <script> block, it can't see template usage.
async function onGlobalPolicyChange(fieldType: PersonalDataFieldName, event: Event): Promise<void> {
  const value = (event.target as HTMLSelectElement).value;
  const action = value === 'default' ? null : (value as PolicyAction);
  await policies.setGlobalPolicy(fieldType, action);
  policySelectRenderKey.value += 1;
  if (!policies.saveError) toast.push('Default updated.', 'success');
}

// biome-ignore lint/correctness/noUnusedVariables: called from @submit.prevent in <template> -- Biome only lints the <script> block, it can't see template usage.
async function submitExportBackup(): Promise<void> {
  await vault.exportBackup(exportPassphrase.value);
  exportPassphrase.value = '';
  if (!vault.error) toast.push('Backup downloaded.', 'success');
}

// biome-ignore lint/correctness/noUnusedVariables: called from @change in <template> -- Biome only lints the <script> block, it can't see template usage.
function onRestoreFileSelected(event: Event): void {
  const input = event.target as HTMLInputElement;
  restoreFile.value = input.files?.[0] ?? null;
}

// biome-ignore lint/correctness/noUnusedVariables: called from @submit.prevent in <template> -- Biome only lints the <script> block, it can't see template usage.
async function submitRestoreWithPassphrase(): Promise<void> {
  if (!restoreFile.value) return;
  const passphrase = restoreNewPassphrase.value;
  await vault.restoreWithPassphrase(restoreFile.value, restoreBackupPassphrase.value, passphrase);
  restoreBackupPassphrase.value = '';
  restoreNewPassphrase.value = '';
  if (vault.error) return;
  if (!isFirefox) offerPassphrase.value = passphrase;
  toast.push('Vault restored.', 'success');
}
</script>

<template>
  <main class="min-h-screen bg-if-white p-8 text-sm text-if-navy">
    <UiToastHost />

    <div class="mx-auto max-w-4xl">
    <div class="flex items-center justify-between gap-2">
      <h1 class="flex items-center gap-2 font-heading text-lg font-bold text-if-navy">
        <BrandMark class="h-7 w-7" />
        <span>Identity <span class="text-if-blue">Firewall</span></span>
      </h1>
      <button
        v-if="vault.initialized && !vault.locked"
        type="button"
        class="flex cursor-pointer items-center gap-1.5 rounded-lg p-1 text-if-muted hover:text-if-blue"
        @click="clickLock()"
      >
        <Lock class="h-4 w-4" aria-hidden="true" /> Lock
      </button>
    </div>

    <div class="if-bricks mt-3 opacity-20" aria-hidden="true" />

    <nav class="mt-4 flex gap-5 border-b border-if-hairline">
      <button
        v-for="tab in shownTabs"
        :key="tab.value"
        type="button"
        class="flex cursor-pointer items-center gap-1.5 border-b-2 py-2"
        :class="
          activeTab === tab.value
            ? 'border-if-blue font-medium text-if-blue'
            : 'border-transparent text-if-muted hover:text-if-navy'
        "
        @click="activeTab = tab.value"
      >
        <component :is="tab.icon" class="h-4 w-4" aria-hidden="true" />
        {{ tab.label }}
        <span v-if="tab.value === 'differences' && merge.divergences.length > 0">
          ({{ merge.divergences.length }})
        </span>
      </button>
    </nav>

    <!-- v-if, not v-show, for all three panels below -- with v-show every
         tab stays mounted (just CSS-hidden), so the same content (e.g. the
         "VAULT_LOCKED" error, or now VaultLockedNotice's own heading) can
         appear in more than one panel's DOM at once (this ledger tab and
         the Personal Data tab both hit the same VaultLockedError on a
         fresh vault) -- harmless in the real UI, but it made Playwright's
         getByText resolve to two elements and fail strict mode (found
         writing tests/e2e/dashboard.test.ts). v-if is
         safe here since every ref/reactive this template binds to lives in
         this component's own setup(), not inside the panel itself, so
         switching tabs away and back never loses any state. -->
    <section v-if="activeTab === 'ledger'" class="mt-6">
      <p v-if="allSitesLedger.status === 'idle' || allSitesLedger.status === 'loading'" class="flex items-center gap-2 text-if-muted">
        <UiSpinner size="sm" /> Loading…
      </p>

      <VaultLockedNotice
        v-else-if="allSitesLedger.status === 'error' && allSitesLedger.error === 'VAULT_LOCKED'"
        description="Site disclosure history is stored in your encrypted vault."
        @unlocked="fetchLedgerTab()"
      />

      <p v-else-if="allSitesLedger.status === 'error'" class="text-red-600">
        {{ allSitesLedger.error }}
      </p>

      <div v-else class="space-y-3">
        <p v-if="allSitesLedger.deleteError" class="text-red-600">{{ allSitesLedger.deleteError }}</p>
        <p v-if="savedLogins.error" class="text-red-600">{{ savedLogins.error }}</p>
        <p v-if="aliasStore.error" class="text-red-600">{{ aliasStore.error }}</p>
        <!-- A wrapper, so the component's several roots keep their spacing. -->
        <div>
          <DataExposure
            :entries="allSitesLedger.entries"
            :submissions="allSitesLedger.submissions"
            :logins="savedLogins.logins"
            :aliases="aliasStore.aliases"
            :alias-busy="aliasStore.busy"
            @delete-site="deleteRecords($event)"
            @delete-all="deleteRecords(null)"
            @delete-login="deleteLogin($event)"
            @disable-alias="disableAlias($event)"
          />
        </div>
      </div>
    </section>

    <section v-if="activeTab === 'personalData'" class="mt-6">
      <p
        v-if="personalData.status === 'idle' || personalData.status === 'loading'"
        class="flex items-center gap-2 text-if-muted"
      >
        <UiSpinner size="sm" /> Loading…
      </p>

      <VaultLockedNotice
        v-else-if="personalData.status === 'error' && personalData.error === 'VAULT_LOCKED'"
        description="Personal data is stored in your encrypted vault."
        @unlocked="fetchPersonalDataTab()"
      />

      <p v-else-if="personalData.status === 'error'" class="text-red-600">
        {{ personalData.error }}
      </p>

      <template v-else>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <p class="text-if-muted">Stored encrypted on this device.</p>
          <div v-if="policies.status === 'loaded'" class="w-64">
            <label for="default-behaviour-select" class="mb-1 block text-xs text-if-muted">
              Default for every field
            </label>
            <select
              id="default-behaviour-select"
              v-model="defaultBehaviourSelectValue"
              :disabled="policies.saving"
              aria-describedby="default-behaviour-hint"
              class="w-full rounded-lg border border-if-line bg-if-white p-1.5 text-if-navy disabled:opacity-50"
            >
              <option v-for="(label, value) in DEFAULT_BEHAVIOUR_LABELS" :key="value" :value="value">
                {{ label }}
              </option>
            </select>
            <p id="default-behaviour-hint" class="mt-1 text-xs text-if-faint">
              Only preselects the popup, for fields without a rule.
            </p>
          </div>
        </div>

        <form class="mt-4" novalidate @submit.prevent="submitPersonalData">
          <div class="grid gap-x-4 gap-y-3 md:grid-cols-2">
            <div v-for="fieldType in PROFILE_FIELDS" :key="fieldType">
              <div class="flex items-end gap-2">
                <label class="min-w-0 flex-1">
                  <span class="mb-1 flex items-center gap-1.5 text-xs text-if-muted">
                    <component :is="FIELD_ICONS[fieldType]" class="h-3.5 w-3.5 text-if-blue" aria-hidden="true" />
                    {{ PERSONAL_DATA_FIELD_LABELS[fieldType] }}
                  </span>
                  <UiTextInput
                    v-model="personalDataForm[fieldType]"
                    :type="FIELD_INPUT_TYPE[fieldType]"
                    placeholder="Not set"
                    class="h-8"
                  />
                </label>
                <select
                  :key="`${fieldType}-${policySelectRenderKey}`"
                  :value="currentGlobalPolicyValue(fieldType)"
                  :disabled="policies.saving"
                  :aria-label="`Answer for ${PERSONAL_DATA_FIELD_LABELS[fieldType]}`"
                  class="h-8 w-32 shrink-0 rounded-lg border border-if-line bg-if-white px-1.5 text-xs text-if-navy disabled:opacity-50"
                  @change="onGlobalPolicyChange(fieldType, $event)"
                >
                  <option
                    v-for="option in globalPolicyOptions(fieldType)"
                    :key="option.value"
                    :value="option.value"
                  >
                    {{ option.label }}
                  </option>
                </select>
              </div>
              <p v-if="fieldType === 'nationalId'" class="mt-1 text-xs text-if-faint">
                Your real number is never filled automatically, even with a Real rule.
              </p>
            </div>
          </div>

          <UiButton type="submit" class="mt-4" :block="false" :loading="personalData.saving">
            Save changes
          </UiButton>
          <p v-if="personalData.saveError" class="mt-2 text-xs text-red-600">
            {{ personalData.saveError }}
          </p>
          <p v-if="policies.saveError" class="mt-2 text-xs text-red-600">{{ policies.saveError }}</p>
        </form>
      </template>

      <CustomFields v-if="personalData.status === 'loaded'" />
    </section>

    <section v-if="activeTab === 'identities'" class="mt-6">
      <p
        v-if="personalData.status === 'idle' || personalData.status === 'loading'"
        class="flex items-center gap-2 text-if-muted"
      >
        <UiSpinner size="sm" /> Loading…
      </p>

      <VaultLockedNotice
        v-else-if="personalData.status === 'error' && personalData.error === 'VAULT_LOCKED'"
        description="Identities are stored in your encrypted vault."
        @unlocked="fetchPersonalDataTab()"
      />

      <p v-else-if="personalData.status === 'error'" class="text-red-600">
        {{ personalData.error }}
      </p>

      <IdentityList v-else />
    </section>

    <section v-if="activeTab === 'backup'" class="mx-auto mt-6 max-w-md">
      <p v-if="vault.status === 'error'" class="text-red-600">{{ vault.error }}</p>

      <!-- 'idle' gets its own standalone branch, not chained with the
           v-else-if below -- combining it with 'loading' in one v-if would
           narrow vault.status to exclude 'loading' for every later branch
           too, breaking the `vault.status === 'loading'` disabled-checks
           inside them (a real vue-tsc error caught this). Matches
           entrypoints/popup/App.vue's own Vault section structure. -->
      <p v-if="vault.status === 'idle'" class="mt-2 flex items-center gap-2 text-if-muted">
        <UiSpinner size="sm" /> Loading…
      </p>

      <!-- No vault yet: point back to the popup for setup, offer restore
           right here -- restoreNewVault (background/vault/setup.ts) rejects
           with VAULT_ALREADY_INITIALIZED onto an already-set-up vault. -->
      <div v-else-if="!vault.initialized" class="space-y-3">
        <p class="text-if-muted">
          No vault yet. Open the extension icon to set one up, or restore one from a backup below.
        </p>

        <ConsentGate>
        <div class="space-y-2 rounded-xl border border-if-hairline p-3">
          <p class="font-heading text-xs font-bold uppercase tracking-wide text-if-muted">
            Restore from backup
          </p>
          <input
            type="file"
            accept="application/json"
            class="w-full text-xs text-if-subtle"
            @change="onRestoreFileSelected"
          />
          <UiTextInput
            v-model="restoreBackupPassphrase"
            type="password"
            placeholder="Backup passphrase"
          />
          <form class="space-y-2" @submit.prevent="submitRestoreWithPassphrase">
            <UiTextInput
              v-model="restoreNewPassphrase"
              type="password"
              placeholder="Choose a new passphrase"
            />
            <p class="text-xs text-if-faint">At least {{ MIN_PASSPHRASE_LENGTH }} characters.</p>
            <UiButton
              type="submit"
              :disabled="
                !restoreFile ||
                restoreBackupPassphrase.length === 0 ||
                restoreNewPassphrase.length < MIN_PASSPHRASE_LENGTH
              "
              :loading="vault.status === 'loading'"
            >
              Restore + new Passphrase
            </UiButton>
          </form>
        </div>
        </ConsentGate>
      </div>

      <VaultOutdatedNotice v-else-if="vault.outdated" />

      <p v-else-if="vault.locked" class="text-if-muted">
        Vault is locked. Open the extension icon and unlock it first.
      </p>

      <div v-else class="space-y-3">
        <PasskeyOffer
          v-if="offerPassphrase"
          :passphrase="offerPassphrase"
          @done="offerPassphrase = ''"
        />

        <form class="space-y-2 rounded-xl border border-if-hairline p-3" @submit.prevent="submitExportBackup">
          <p class="font-heading text-xs font-bold uppercase tracking-wide text-if-muted">
            Export backup
          </p>
          <UiTextInput
            v-model="exportPassphrase"
            type="password"
            placeholder="Choose a backup passphrase"
          />
          <p class="text-xs text-if-faint">At least {{ MIN_PASSPHRASE_LENGTH }} characters.</p>
          <UiButton
            type="submit"
            variant="secondary"
            :disabled="exportPassphrase.length < MIN_PASSPHRASE_LENGTH"
            :loading="vault.status === 'loading'"
          >
            Download backup
          </UiButton>
        </form>

        <BackupImport @imported="refetchAll" @undone="refetchAll" />
      </div>
    </section>

    <section v-if="activeTab === 'differences'" class="mx-auto mt-6 max-w-2xl">
      <VaultOutdatedNotice v-if="vault.outdated" />
      <VaultLockedNotice
        v-else-if="vault.locked || !vault.initialized"
        description="Sign in to see what differs."
        @unlocked="merge.fetchDivergences()"
      />
      <ResolveDifferences v-else />
    </section>

    <section v-if="activeTab === 'configuration'" class="mt-6">
      <p
        v-if="appSettings.status === 'idle' || appSettings.status === 'loading'"
        class="flex items-center gap-2 text-if-muted"
      >
        <UiSpinner size="sm" /> Loading…
      </p>

      <p v-else-if="appSettings.status === 'error'" class="text-red-600">
        {{ appSettings.error }}
      </p>

      <!-- Two columns: everyday preferences (fixed width -- toggles/labels
           don't need to grow) on the left, the Logs card as its own
           secondary column on the right, taking whatever width remains --
           both still the same Settings tab, not a separate tab. The
           Logs column gets the growing share, not the settings column,
           since a wider log list/detail area is the actual point of
           widening this section. Stacks to one column below md, since the
           popup's own dashboard width is comfortably above that but a
           narrow window shouldn't squeeze both. -->
      <div v-else class="grid gap-4 md:grid-cols-[20rem_minmax(0,1fr)]">
        <div class="space-y-4">
          <UnlockMethods />

          <AliasConnect v-if="!vault.locked && vault.initialized" />

          <div class="rounded-xl border border-if-hairline p-3">
            <label for="auto-lock-select" class="font-heading text-xs font-bold uppercase tracking-wide text-if-muted">
              Auto-lock after
            </label>
            <p class="mt-1 text-xs text-if-faint">
              Locks the vault after this much inactivity, or immediately if the OS screen locks.
            </p>
            <select
              id="auto-lock-select"
              v-model="autoLockSelectValue"
              :disabled="appSettings.saving"
              class="mt-2 w-full rounded-xl border border-if-hairline bg-if-white p-1.5 text-sm text-if-navy disabled:opacity-50"
            >
              <option v-for="option in autoLockOptions" :key="option.value" :value="option.value">
                {{ option.label }}
              </option>
            </select>
          </div>

          <div class="rounded-xl border border-if-hairline p-3">
            <p class="font-heading text-xs font-bold uppercase tracking-wide text-if-muted">
              Saving a new login
            </p>
            <div class="mt-2">
              <UiToggle
                :model-value="appSettings.data.credentialSaveMode === 'auto'"
                :disabled="appSettings.saving"
                @update:model-value="toggleCredentialSaveMode()"
              >
                <span class="text-sm text-if-navy">Auto-save without asking</span>
              </UiToggle>
            </div>
            <p class="mt-1 text-xs text-if-faint">
              Off (default): a "Save this login?" prompt appears every time. On: saved to your
              local vault immediately, with a confirmation the next time you open the extension
              icon.
            </p>
          </div>

          <div class="rounded-xl border border-if-hairline p-3">
            <UiToggle
              :model-value="appSettings.data.autoFillReal"
              :disabled="appSettings.saving"
              @update:model-value="toggleAutoFillReal()"
            >
              <span class="text-sm text-if-navy">Fill real data automatically</span>
            </UiToggle>
            <p class="mt-1 text-xs text-if-faint">
              Off (default): your real data is only filled after you click the fill button. On:
              fields with a "Real" policy are filled when the page loads, without a click, except your
              national ID. A malicious site can capture your real data without you seeing it. Leave this
              off unless you trust the sites you visit.
            </p>
          </div>

          <div class="rounded-xl border border-if-hairline p-3">
            <UiToggle
              :model-value="appSettings.data.recordSubmissions"
              :disabled="appSettings.saving"
              @update:model-value="toggleRecordSubmissions()"
            >
              <span class="text-sm text-if-navy">Record which fields are sent</span>
            </UiToggle>
            <p class="mt-1 text-xs text-if-faint">
              On (default): when you send a form on any site, including what you typed by hand, your
              encrypted vault records which kind of data it was (e-mail, phone...), the field name
              and the time, never what was in it. On sites the extension has never filled, only
              fields recognized as personal data are recorded. Off: nothing new is recorded.
            </p>
          </div>

          <div class="rounded-xl border border-if-hairline p-3">
            <label for="log-level-select" class="font-heading text-xs font-bold uppercase tracking-wide text-if-muted">
              Local dev log
            </label>
            <p class="mt-1 text-xs text-if-faint">
              Off: nothing is recorded. Info: high-level events (form detected, decision applied).
              Debug: every internal step, including per-field policy decisions -- verbose. Never
              leaves your device unless you export it in the Logs column.
            </p>
            <select
              id="log-level-select"
              v-model="logLevelSelectValue"
              :disabled="appSettings.saving"
              class="mt-2 w-full rounded-xl border border-if-hairline bg-if-white p-1.5 text-sm text-if-navy disabled:opacity-50"
            >
              <option v-for="option in LOG_LEVEL_OPTIONS" :key="option.value" :value="option.value">
                {{ option.label }}
              </option>
            </select>
          </div>

          <div class="rounded-xl border border-if-hairline p-3">
            <p class="font-heading text-xs font-bold uppercase tracking-wide text-if-muted">
              Filling a saved login
            </p>
            <div class="mt-2 flex items-center gap-3 text-sm">
              <span class="text-if-navy">Manual (click Fill)</span>
              <UiTooltip
                v-slot="{ id }"
                text="Not available yet."
              >
                <label class="flex items-center gap-1.5 text-if-faint" :aria-describedby="id">
                  <input type="radio" disabled />
                  Auto-fill
                </label>
              </UiTooltip>
            </div>
          </div>

          <p v-if="appSettings.saveError" class="text-xs text-red-600">
            {{ appSettings.saveError }}
          </p>
        </div>

        <!-- Not gated behind a second password -- reuses the vault's own
             real unlock state (see docs/plans' "gated by the vault" plan).
             Reading/clearing only need the vault already unlocked;
             exporting additionally re-confirms via the passphrase/passkey
             form below. -->
        <div class="rounded-xl border border-if-hairline p-3">
          <p class="font-heading text-xs font-bold uppercase tracking-wide text-if-muted">Logs</p>

          <VaultLockedNotice
            v-if="vault.locked || !vault.initialized"
            class="!mt-2 !max-w-none"
            description="Sign in to view or export the local dev log."
            @unlocked="logs.fetchLogs()"
          />

          <div v-else class="mt-2 space-y-2">
            <p class="text-sm text-if-navy">{{ logs.entries.length }} entries recorded.</p>

            <!-- Newest first, palette-colored by level (if-tangerine/
                 if-lagoon, not Tailwind's generic red-600) -- updates live
                 via the storage.onChanged listener above, with no manual
                 refresh needed while this tab stays open. -->
            <p v-if="recentLogEntries.length === 0" class="text-xs text-if-faint">
              Nothing logged yet.
            </p>
            <ul v-else class="max-h-64 space-y-1 overflow-y-auto rounded-xl border border-if-hairline p-2">
              <li
                v-for="(entry, index) in recentLogEntries"
                :key="`${entry.timestamp}-${index}`"
                class="flex items-start gap-2 border-b border-if-hairline pb-1.5 last:border-0 last:pb-0"
              >
                <span class="shrink-0 font-mono text-[11px] text-if-faint">
                  {{ formatLogTimestamp(entry.timestamp) }}
                </span>
                <span
                  class="shrink-0 rounded-lg px-1 font-heading text-[10px] font-bold uppercase tracking-wide"
                  :class="logLevelClasses(entry.level)"
                >
                  {{ entry.level }}
                </span>
                <span class="min-w-0 flex-1">
                  <p class="text-xs text-if-navy">{{ entry.message }}</p>
                  <p
                    v-if="entry.detail"
                    class="mt-0.5 whitespace-pre-wrap break-words font-mono text-[11px] text-if-subtle"
                  >
                    {{ entry.detail }}
                  </p>
                </span>
              </li>
            </ul>

            <div class="flex flex-wrap gap-2">
              <UiButton
                variant="secondary"
                :disabled="logs.entries.length === 0"
                :loading="logs.status === 'loading'"
                @click="clickClearLogs()"
              >
                Clear logs
              </UiButton>
              <UiButton
                variant="secondary"
                :disabled="logs.entries.length === 0"
                @click="showExportConfirm = true"
              >
                Download logs
              </UiButton>
            </div>

            <div v-if="showExportConfirm" class="space-y-2 rounded-xl border border-if-hairline p-3">
              <p class="text-xs text-if-faint">
                Confirm your vault passphrase or passkey to download the log file.
              </p>

              <UiButton
                v-if="exportPasskeyUsable()"
                :loading="vault.status === 'loading'"
                @click="clickExportConfirmWithPasskey()"
              >
                Confirm with Windows Hello / passkey
              </UiButton>
              <form
                class="space-y-2"
                @submit.prevent="submitExportConfirmWithPassphrase"
              >
                <UiTextInput
                  v-model="exportReconfirmPassphrase"
                  type="password"
                  placeholder="Passphrase"
                />
                <UiButton
                  type="submit"
                  :disabled="exportReconfirmPassphrase.length === 0"
                  :loading="vault.status === 'loading'"
                >
                  Confirm and download
                </UiButton>
              </form>

              <UiButton variant="secondary" @click="cancelExportConfirm()">Cancel</UiButton>

              <p v-if="vault.error" class="text-xs text-red-600">{{ vault.error }}</p>
            </div>

            <p v-if="logs.error" class="text-xs text-red-600">{{ logs.error }}</p>
          </div>
        </div>
      </div>
    </section>
    </div>
  </main>
</template>
