<script lang="ts" setup>
// The Dashboard's "Who knows what" tab: one card per site, with what it got
// listed once. Logins, the alias and the dated history open under "Details".
// biome-ignore-start lint/correctness/noUnusedImports: used in <template> -- Biome only lints the <script> block.
import { computed, reactive, ref } from 'vue';
import type { SavedLogin, SiteAlias } from '../shared/messages';
import { RESPONSE_LABELS } from '../shared/plainLabels';
import type { PrivacyLedgerEntry, SubmissionEntry } from '../shared/vault-schema';
import {
  countSites,
  DATA_TYPE_LABELS,
  type DataRecord,
  type ExposureFilter,
  filterExposure,
  groupByType,
  type Outcome,
  recordAnswer,
  shortDay,
  summarizeExposure,
  summaryChips,
} from '../stores/shared/dataExposure';
import AliasList from './AliasList.vue';
import SavedLogins from './SavedLogins.vue';
import UiButton from './ui/UiButton.vue';
import UiTextInput from './ui/UiTextInput.vue';

// biome-ignore-end lint/correctness/noUnusedImports: used in <template>

const props = defineProps<{
  entries: PrivacyLedgerEntry[];
  submissions: SubmissionEntry[];
  logins: SavedLogin[];
  aliases: SiteAlias[];
  aliasBusy: boolean;
}>();
defineEmits<{
  deleteSite: [origin: string];
  deleteAll: [];
  deleteLogin: [login: SavedLogin];
  disableAlias: [alias: SiteAlias];
}>();

// biome-ignore lint/correctness/noUnusedVariables: used in <template>
const OUTCOMES: { value: Outcome; label: string }[] = [
  { value: 'real', label: 'Real data' },
  { value: 'fake', label: 'Generated data' },
  { value: 'denied', label: 'Got nothing' },
];

// biome-ignore lint/correctness/noUnusedVariables: used in <template>
const view = ref<'site' | 'type'>('site');
const filter = reactive<ExposureFilter>({ search: '', type: '', outcome: '' });

const sites = computed(() => summarizeExposure(props.entries, props.submissions));
const shown = computed(() => filterExposure(sites.value, filter));
// biome-ignore lint/correctness/noUnusedVariables: used in <template>
const byType = computed(() => groupByType(shown.value));

const recorded = computed(
  () => new Set([...props.entries, ...props.submissions].map((entry) => entry.origin)),
);

// Every site with anything stored: typed data first (newest on top), then the
// sites known only by records of no recognized type, a login or an alias.
const origins = computed(() => [
  ...new Set([
    ...sites.value.map((site) => site.origin),
    ...recorded.value,
    ...props.logins.map((login) => login.origin),
    ...props.aliases.map((alias) => alias.origin),
  ]),
]);

// biome-ignore lint/correctness/noUnusedVariables: used in <template>
const cards = computed(() => {
  const listed = new Set(sites.value.map((site) => site.origin));
  const search = filter.search.trim().toLowerCase();
  const matching = shown.value.map((site) => site.origin);
  if (filter.type === '' && filter.outcome === '') {
    matching.push(
      ...origins.value.filter(
        (origin) => !listed.has(origin) && origin.toLowerCase().includes(search),
      ),
    );
  }
  return matching.map((origin) => {
    const site = shown.value.find((s) => s.origin === origin);
    const logins = props.logins.filter((login) => login.origin === origin);
    const aliases = props.aliases.filter((alias) => alias.origin === origin);
    const chips = site ? summaryChips(site.records) : [];
    return {
      origin,
      records: site?.records ?? [],
      last: site?.last,
      chips,
      // What no chip above already says.
      extras: [
        logins.length > 0 ? 'Saved login' : '',
        aliases.length > 0 && !chips.some((c) => c.label === RESPONSE_LABELS.alias)
          ? 'E-mail alias'
          : '',
      ].filter(Boolean),
      logins,
      aliases,
      recorded: recorded.value.has(origin),
      testid: site ? 'exposure-site' : recorded.value.has(origin) ? 'other-site' : 'login-site',
    };
  });
});

function how(record: DataRecord): string {
  const ways = [record.filled && 'filled by extension', record.typed && 'typed'];
  return ways.filter(Boolean).join(' and ') || 'not sent';
}

// biome-ignore lint/correctness/noUnusedVariables: used in <template>
function details(record: DataRecord): string {
  // The e-mail shows its latest answer only; the list is ordered latest last.
  const shown = record.type === 'email' ? record.answers.slice(-1) : record.answers;
  const answers = shown.map((answer) => recordAnswer(record, answer)).join(', ');
  const answer = answers ? `answer: ${answers} · ` : '';
  const first = new Date(record.first).toLocaleString();
  const last = new Date(record.last).toLocaleString();
  return `${answer}${how(record)} · first ${first} · last ${last}`;
}
</script>

<template>
  <p v-if="origins.length === 0" class="text-if-muted">
    No sites have any recorded disclosures or denials yet.
  </p>

  <div v-else class="space-y-3">
    <UiTextInput
      v-model="filter.search"
      type="search"
      placeholder="Search a site or a field"
      aria-label="Search a site or a field"
      class="!px-3 !py-2"
    />

    <details v-if="sites.length > 0" data-testid="exposure-filters">
      <summary class="cursor-pointer text-if-muted">Filters and totals</summary>
      <div class="mt-3 space-y-3">
        <dl class="grid grid-cols-3 gap-2" data-testid="exposure-summary">
          <div v-for="outcome in OUTCOMES" :key="outcome.value">
            <dt class="text-xs text-if-muted">{{ outcome.label }} (sites)</dt>
            <dd :data-testid="`count-${outcome.value}`" class="font-heading text-lg font-bold">
              {{ countSites(sites, outcome.value) }}
            </dd>
          </div>
        </dl>
        <p class="text-xs text-if-faint">
          Real means the extension filled your real value, or you typed into a field of that type
          and sent it.
        </p>
        <div class="flex flex-wrap items-center gap-3 text-xs">
          <select
            v-model="filter.type"
            aria-label="Data type"
            class="rounded-lg border border-if-line bg-if-white p-1.5 text-if-navy"
          >
            <option value="">All data types</option>
            <option v-for="(label, type) in DATA_TYPE_LABELS" :key="type" :value="type">{{ label }}</option>
          </select>
          <select
            v-model="filter.outcome"
            aria-label="Kind"
            class="rounded-lg border border-if-line bg-if-white p-1.5 text-if-navy"
          >
            <option value="">All kinds</option>
            <option v-for="outcome in OUTCOMES" :key="outcome.value" :value="outcome.value">
              {{ outcome.label }}
            </option>
          </select>
          <label class="flex items-center gap-1.5">
            <input v-model="view" type="radio" value="site" /> By site
          </label>
          <label class="flex items-center gap-1.5">
            <input v-model="view" type="radio" value="type" /> By data type
          </label>
        </div>
      </div>
    </details>

    <p v-if="view === 'site' ? cards.length === 0 : shown.length === 0" class="text-if-muted">
      Nothing matches these filters.
    </p>

    <template v-else-if="view === 'site'">
      <article
        v-for="card in cards"
        :key="card.origin"
        :data-testid="card.testid"
        class="rounded-xl border border-if-hairline px-4 py-3"
      >
        <div class="flex items-start justify-between gap-2">
          <h2 class="break-all font-heading font-bold text-if-navy">{{ card.origin }}</h2>
          <span v-if="card.last" class="shrink-0 text-xs text-if-faint">{{ shortDay(card.last) }}</span>
        </div>
        <p class="mt-2 flex flex-wrap gap-1.5 text-xs">
          <span
            v-for="chip in card.chips"
            :key="chip.label"
            data-testid="chip"
            class="rounded-full px-2.5 py-0.5"
            :class="chip.label === RESPONSE_LABELS.deny ? 'bg-if-navy/5 text-if-muted' : 'bg-if-blue/10 text-if-blue'"
          >
            {{ chip.label }}: {{ chip.fields }}
          </span>
          <span
            v-for="extra in card.extras"
            :key="extra"
            class="rounded-full bg-if-navy/5 px-2.5 py-0.5 text-if-muted"
          >
            {{ extra }}
          </span>
        </p>
        <details class="mt-2">
          <summary class="cursor-pointer text-xs text-if-muted">Details</summary>
          <div class="mt-2 space-y-3">
            <ul v-if="card.records.length > 0" class="space-y-1">
              <li v-for="record in card.records" :key="record.type">
                <span class="font-bold">{{ DATA_TYPE_LABELS[record.type] }}</span> <span class="text-xs text-if-faint">{{ details(record) }}</span>
              </li>
            </ul>
            <SavedLogins :logins="card.logins" @delete="$emit('deleteLogin', $event)" />
            <AliasList :aliases="card.aliases" :busy="aliasBusy" @disable="$emit('disableAlias', $event)" />
            <UiButton
              v-if="card.recorded"
              variant="secondary"
              size="sm"
              :block="false"
              @click="$emit('deleteSite', card.origin)"
            >
              Delete records
            </UiButton>
          </div>
        </details>
      </article>
    </template>

    <template v-else>
      <article
        v-for="group in byType"
        :key="group.type"
        data-testid="exposure-type"
        class="rounded-xl border border-if-hairline px-4 py-3"
      >
        <h2 class="font-heading font-bold text-if-navy">
          {{ DATA_TYPE_LABELS[group.type] }} ({{ group.sites.length }})
        </h2>
        <ul class="mt-2 space-y-1">
          <li v-for="item in group.sites" :key="item.origin">
            <span class="break-all">{{ item.origin }}</span> <span class="text-xs text-if-faint">{{ details(item.record) }}</span>
          </li>
        </ul>
      </article>
    </template>
  </div>

  <UiButton
    v-if="entries.length + submissions.length > 0"
    variant="secondary"
    :block="false"
    class="mt-4"
    @click="$emit('deleteAll')"
  >
    Delete all records
  </UiButton>
</template>
