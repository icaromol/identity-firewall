<script lang="ts" setup>
// Identities (ADR-035): sets of made-up data for a country, fixed once created.
// Only made-up values are shown here, never real data, so they are always visible.
import { computed, reactive, ref } from 'vue';
import { COUNTRY_SHEETS } from '../shared/persona/generator';
import type { PersonaCountry, PersonaValues } from '../shared/vault-schema';
import { PERSONA_COUNTRY_LABELS, PERSONAL_DATA_FIELD_LABELS } from '../shared/vault-schema';
import { usePersonalDataStore } from '../stores/personalData.store';
import { useToastStore } from '../stores/shared/toast.store';
// biome-ignore-start lint/correctness/noUnusedImports: used in <template> -- Biome only lints the <script> block.
import { FIELD_ICONS } from './ui/fieldIcons';
import UiButton from './ui/UiButton.vue';
import UiTextInput from './ui/UiTextInput.vue';
import UiTooltip from './ui/UiTooltip.vue';

// biome-ignore-end lint/correctness/noUnusedImports: used in <template>

const store = usePersonalDataStore();
const toast = useToastStore();

// biome-ignore lint/correctness/noUnusedVariables: read from <template> -- Biome only lints the <script> block.
const personas = computed(() => store.data.personas ?? []);
const countries = Object.keys(PERSONA_COUNTRY_LABELS) as PersonaCountry[];

const created = reactive<{ name: string; country: PersonaCountry }>({
  name: '',
  country: countries[0] ?? 'DE',
});
const names = reactive<Record<string, string>>({});
const busy = ref(false);
// A native <select> shows the pick even when saving it failed; a new key redraws it.
const defaultKey = ref(0);

const VALUE_ROWS: { key: keyof PersonaValues; label: string }[] = [
  { key: 'firstName', label: PERSONAL_DATA_FIELD_LABELS.firstName },
  { key: 'lastName', label: PERSONAL_DATA_FIELD_LABELS.lastName },
  { key: 'birthDate', label: PERSONAL_DATA_FIELD_LABELS.birthDate },
  { key: 'nationalId', label: PERSONAL_DATA_FIELD_LABELS.nationalId },
  { key: 'email', label: PERSONAL_DATA_FIELD_LABELS.email },
  { key: 'phone', label: PERSONAL_DATA_FIELD_LABELS.phone },
  { key: 'street', label: PERSONAL_DATA_FIELD_LABELS.street },
  { key: 'number', label: PERSONAL_DATA_FIELD_LABELS.number },
  { key: 'neighbourhood', label: 'Neighbourhood' },
  { key: 'city', label: PERSONAL_DATA_FIELD_LABELS.city },
  { key: 'state', label: PERSONAL_DATA_FIELD_LABELS.state },
  { key: 'postalCode', label: PERSONAL_DATA_FIELD_LABELS.postalCode },
  { key: 'country', label: PERSONAL_DATA_FIELD_LABELS.country },
  { key: 'company', label: PERSONAL_DATA_FIELD_LABELS.company },
];

// biome-ignore lint/correctness/noUnusedVariables: called from <template> -- Biome only lints the <script> block.
function rows(values: PersonaValues): { key: keyof PersonaValues; label: string; value: string }[] {
  return VALUE_ROWS.flatMap(({ key, label }) => {
    const value = values[key];
    return value ? [{ key, label, value }] : [];
  });
}

// biome-ignore lint/correctness/noUnusedVariables: called from <template> -- Biome only lints the <script> block.
function iconFor(key: keyof PersonaValues) {
  return key === 'neighbourhood' ? FIELD_ICONS.street : FIELD_ICONS[key];
}

// biome-ignore lint/correctness/noUnusedVariables: called from <template> -- Biome only lints the <script> block.
const phoneNotReserved = (country: PersonaCountry): boolean =>
  !COUNTRY_SHEETS[country].phone.reserved;

async function run(change: () => Promise<boolean>, done: string): Promise<boolean> {
  busy.value = true;
  try {
    const saved = await change();
    if (saved) toast.push(done, 'success');
    return saved;
  } finally {
    busy.value = false;
  }
}

// biome-ignore lint/correctness/noUnusedVariables: called from <template> -- Biome only lints the <script> block.
async function create(): Promise<void> {
  const sent = { ...created };
  const saved = await run(() => store.createPersona(sent.name, sent.country), 'Identity created.');
  // Whatever was typed during the wait stays.
  if (saved && created.name === sent.name) created.name = '';
}

// biome-ignore lint/correctness/noUnusedVariables: called from <template> -- Biome only lints the <script> block.
async function rename(id: string): Promise<void> {
  const sent = names[id];
  if (sent === undefined) return;
  const saved = await run(() => store.renamePersona(id, sent), 'Identity renamed.');
  if (saved && names[id] === sent) delete names[id];
}

// biome-ignore lint/correctness/noUnusedVariables: called from <template> -- Biome only lints the <script> block.
function regenerate(id: string): Promise<boolean> {
  return run(() => store.regeneratePersona(id), 'New values generated.');
}

// biome-ignore lint/correctness/noUnusedVariables: called from <template> -- Biome only lints the <script> block.
async function remove(id: string, name: string): Promise<void> {
  const question = `Delete the identity "${name}"?\n\nSites that already received its values keep them. It cannot be undone.`;
  if (!window.confirm(question)) return;
  if (await run(() => store.deletePersona(id), 'Identity deleted.')) delete names[id];
}

// biome-ignore lint/correctness/noUnusedVariables: called from <template> -- Biome only lints the <script> block.
async function setDefault(event: Event): Promise<void> {
  const id = (event.target as HTMLSelectElement).value || null;
  await run(() => store.setDefaultPersona(id), 'Default identity updated.');
  defaultKey.value += 1;
}

// biome-ignore lint/correctness/noUnusedVariables: called from <template> -- Biome only lints the <script> block.
function renamed(id: string, name: string): boolean {
  const draft = names[id];
  return draft !== undefined && draft.trim() !== '' && draft.trim() !== name;
}
</script>

<template>
  <section class="space-y-8" data-testid="identities">
    <div>
      <h2 class="font-heading text-xs font-bold uppercase tracking-wide text-if-muted">
        Identities
      </h2>
      <p class="mt-1 text-xs text-if-faint">
        Sets of made-up data for a country. The values are made once and stay the same until you
        generate them again. An identity is an answer of its own, next to Real and Generated.
      </p>
    </div>

    <div class="w-64">
      <label for="default-identity-select" class="mb-1 block text-xs text-if-muted">
        Default identity
      </label>
      <select
        id="default-identity-select"
        :key="defaultKey"
        :value="store.data.defaultPersonaId ?? ''"
        :disabled="busy"
        class="w-full rounded-lg border border-if-line bg-if-white p-1.5 text-if-navy disabled:opacity-50"
        @change="setDefault($event)"
      >
        <option value="">Always ask</option>
        <option v-for="persona in personas" :key="persona.id" :value="persona.id">
          {{ persona.name }}
        </option>
      </select>
    </div>

    <form class="flex flex-wrap items-end gap-4" novalidate @submit.prevent="create">
      <label class="min-w-0 flex-1">
        <span class="mb-1 block text-xs text-if-muted">Name</span>
        <UiTextInput v-model="created.name" placeholder="For example, Shopping" />
      </label>
      <div class="w-48">
        <label for="new-identity-country" class="mb-1 block text-xs text-if-muted">Country</label>
        <select
          id="new-identity-country"
          v-model="created.country"
          class="h-8 w-full rounded-lg border border-if-line bg-if-white px-1.5 text-if-navy"
        >
          <option v-for="country in countries" :key="country" :value="country">
            {{ PERSONA_COUNTRY_LABELS[country] }}
          </option>
        </select>
      </div>
      <UiButton type="submit" size="sm" :block="false" :disabled="busy || !created.name.trim()">
        Create identity
      </UiButton>
    </form>

    <p v-if="store.personaError" class="text-xs text-red-600">{{ store.personaError }}</p>

    <p v-if="personas.length === 0" class="text-xs text-if-faint">No identities yet.</p>

    <ul class="space-y-3">
      <li
        v-for="persona in personas"
        :key="persona.id"
        data-testid="identity"
        :data-name="persona.name"
        class="space-y-4 rounded-xl border border-if-hairline p-5"
      >
        <div class="flex flex-wrap items-end gap-2">
          <label class="min-w-0 flex-1">
            <span class="mb-1 block text-xs text-if-muted">
              Identity name ({{ PERSONA_COUNTRY_LABELS[persona.country] }})
            </span>
            <UiTextInput
              :model-value="names[persona.id] ?? persona.name"
              @update:model-value="names[persona.id] = $event ?? ''"
            />
          </label>
          <UiButton
            variant="secondary"
            size="sm"
            :block="false"
            :disabled="busy || !renamed(persona.id, persona.name)"
            @click="rename(persona.id)"
          >
            Rename
          </UiButton>
          <UiButton
            variant="secondary"
            size="sm"
            :block="false"
            :disabled="busy"
            @click="regenerate(persona.id)"
          >
            Generate again
          </UiButton>
          <UiButton
            variant="secondary"
            size="sm"
            :block="false"
            :disabled="busy"
            @click="remove(persona.id, persona.name)"
          >
            Delete
          </UiButton>
        </div>

        <dl class="grid gap-x-4 gap-y-2 md:grid-cols-2">
          <div v-for="row in rows(persona.values)" :key="row.key" class="min-w-0">
            <dt class="flex items-center gap-1.5 text-xs text-if-muted">
              <component :is="iconFor(row.key)" class="h-3.5 w-3.5 text-if-blue" aria-hidden="true" />
              {{ row.label }}
              <UiTooltip
                v-if="row.key === 'phone' && phoneNotReserved(persona.country)"
                v-slot="{ id }"
                :text="`Not a reserved number: ${PERSONA_COUNTRY_LABELS[persona.country]} has no range set aside for fiction, so this one may belong to someone.`"
              >
                <button
                  type="button"
                  aria-label="About this phone number"
                  :aria-describedby="id"
                  class="h-4 w-4 cursor-help rounded-full border border-if-line text-[10px] leading-none text-if-muted"
                >
                  ?
                </button>
              </UiTooltip>
            </dt>
            <dd class="break-words text-if-navy">{{ row.value }}</dd>
          </div>
        </dl>
      </li>
    </ul>
  </section>
</template>
