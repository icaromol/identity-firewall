<script lang="ts" setup>
// The Dashboard's "Who knows what about me" tab: an overview, then the same
// filtered records either by site or by data type.
// biome-ignore-start lint/correctness/noUnusedImports: used in <template> -- Biome only lints the <script> block.
import { computed, reactive, ref } from 'vue';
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
  summarizeExposure,
} from '../stores/shared/dataExposure';
import UiButton from './ui/UiButton.vue';
import UiTextInput from './ui/UiTextInput.vue';

// biome-ignore-end lint/correctness/noUnusedImports: used in <template>

const props = defineProps<{ entries: PrivacyLedgerEntry[]; submissions: SubmissionEntry[] }>();
defineEmits<{ deleteSite: [origin: string]; deleteAll: [] }>();

// biome-ignore lint/correctness/noUnusedVariables: used in <template>
const OUTCOMES: { value: Outcome; label: string }[] = [
  { value: 'real', label: 'Real data' },
  { value: 'fake', label: 'Fake data' },
  { value: 'denied', label: 'Denied' },
];

// biome-ignore lint/correctness/noUnusedVariables: used in <template>
const view = ref<'site' | 'type'>('site');
const filter = reactive<ExposureFilter>({ search: '', type: '', outcome: '' });

const sites = computed(() => summarizeExposure(props.entries, props.submissions));
const shown = computed(() => filterExposure(sites.value, filter));
// biome-ignore lint/correctness/noUnusedVariables: used in <template>
const byType = computed(() => groupByType(shown.value));

// Sites with records but no recognized data type still have to be deletable.
// biome-ignore lint/correctness/noUnusedVariables: used in <template>
const otherSites = computed(() => {
  const listed = new Set(sites.value.map((site) => site.origin));
  const all = [...props.entries, ...props.submissions].map((entry) => entry.origin);
  return [...new Set(all)].filter((origin) => !listed.has(origin));
});

function how(record: DataRecord): string {
  const ways = [record.filled && 'filled by extension', record.typed && 'typed'];
  return ways.filter(Boolean).join(' and ') || 'not sent';
}

// biome-ignore lint/correctness/noUnusedVariables: used in <template>
function details(record: DataRecord): string {
  const answers = record.answers.map((answer) => RESPONSE_LABELS[answer]).join(', ');
  const answer = answers ? `answer: ${answers} · ` : '';
  const first = new Date(record.first).toLocaleString();
  const last = new Date(record.last).toLocaleString();
  return `${answer}${how(record)} · first ${first} · last ${last}`;
}
</script>

<template>
  <p v-if="sites.length === 0" class="text-if-muted">
    No sites have any recorded disclosures or denials yet.
  </p>

  <div v-else class="space-y-4">
    <dl class="grid grid-cols-3 gap-2" data-testid="exposure-summary">
      <div v-for="outcome in OUTCOMES" :key="outcome.value" class="rounded-xl border border-if-hairline p-3">
        <dt class="font-heading text-xs font-bold uppercase tracking-wide text-if-muted">
          {{ outcome.label }}
        </dt>
        <dd :data-testid="`count-${outcome.value}`" class="font-heading text-lg font-bold">
          {{ countSites(sites, outcome.value) }}
        </dd>
      </div>
    </dl>
    <p class="text-xs text-if-faint">
      Number of sites. One site can be in more than one. Real means the extension filled your real
      value, or you typed into a field of that type and sent it.
    </p>

    <div class="flex flex-wrap items-center gap-2">
      <UiTextInput v-model="filter.search" type="search" placeholder="Search sites" class="flex-1" />
      <select
        v-model="filter.type"
        aria-label="Data type"
        class="rounded-xl border border-if-hairline bg-if-white p-1.5 text-xs text-if-navy"
      >
        <option value="">All data types</option>
        <option v-for="(label, type) in DATA_TYPE_LABELS" :key="type" :value="type">{{ label }}</option>
      </select>
      <select
        v-model="filter.outcome"
        aria-label="Kind"
        class="rounded-xl border border-if-hairline bg-if-white p-1.5 text-xs text-if-navy"
      >
        <option value="">Real, fake and denied</option>
        <option v-for="outcome in OUTCOMES" :key="outcome.value" :value="outcome.value">
          {{ outcome.label }}
        </option>
      </select>
    </div>

    <div class="flex gap-4 text-xs">
      <label class="flex items-center gap-1.5">
        <input v-model="view" type="radio" value="site" /> By site
      </label>
      <label class="flex items-center gap-1.5">
        <input v-model="view" type="radio" value="type" /> By data type
      </label>
    </div>

    <p v-if="shown.length === 0" class="text-if-muted">Nothing matches these filters.</p>

    <template v-else-if="view === 'site'">
      <article
        v-for="site in shown"
        :key="site.origin"
        data-testid="exposure-site"
        class="rounded-xl border border-if-hairline p-3"
      >
        <div class="flex items-start justify-between gap-2">
          <h2 class="break-all font-heading font-bold text-if-navy">{{ site.origin }}</h2>
          <UiButton variant="secondary" size="sm" :block="false" @click="$emit('deleteSite', site.origin)">
            Delete records
          </UiButton>
        </div>
        <ul class="mt-2 space-y-1">
          <li v-for="record in site.records" :key="record.type">
            <span class="font-bold">{{ DATA_TYPE_LABELS[record.type] }}</span> <span class="text-xs text-if-faint">{{ details(record) }}</span>
          </li>
        </ul>
      </article>
    </template>

    <template v-else>
      <article
        v-for="group in byType"
        :key="group.type"
        data-testid="exposure-type"
        class="rounded-xl border border-if-hairline p-3"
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

  <div v-if="otherSites.length > 0" class="mt-4 space-y-2">
    <p class="text-xs text-if-faint">Sites with records but no recognized type of data:</p>
    <div
      v-for="origin in otherSites"
      :key="origin"
      data-testid="other-site"
      class="flex items-center justify-between gap-2 rounded-xl border border-if-hairline p-3"
    >
      <span class="break-all font-bold text-if-navy">{{ origin }}</span>
      <UiButton variant="secondary" size="sm" :block="false" @click="$emit('deleteSite', origin)">
        Delete records
      </UiButton>
    </div>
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
