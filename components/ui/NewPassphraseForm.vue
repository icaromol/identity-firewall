<script lang="ts" setup>
// Choosing the vault passphrase: typed twice, with a strength estimate and an
// optional hint. The hint is stored unencrypted, so it may not hold the passphrase.
// biome-ignore-start lint/correctness/noUnusedImports: used in <template> -- Biome only lints the <script> block.
import { computed, ref, watch } from 'vue';
import { MIN_PASSPHRASE_LENGTH } from '../../shared/messages';
import { hintHoldsPassphrase, MAX_HINT_LENGTH } from '../../shared/passphraseHint';
import { passphraseScore, STRENGTH_LABELS } from '../../shared/passwordStrength';
import UiButton from './UiButton.vue';
import UiTextInput from './UiTextInput.vue';

// biome-ignore-end lint/correctness/noUnusedImports: used in <template>

defineProps<{ loading: boolean }>();
const emit = defineEmits<{ create: [passphrase: string, hint: string] }>();

const passphrase = ref('');
const repeated = ref('');
const hint = ref('');
const score = ref<number | null>(null);

watch(passphrase, async (value) => {
  if (!value) {
    score.value = null;
    return;
  }
  const result = await passphraseScore(value);
  if (passphrase.value === value) score.value = result;
});

// biome-ignore lint/correctness/noUnusedVariables: read from <template> -- Biome only lints the <script> block.
const mismatch = computed(() => repeated.value !== '' && repeated.value !== passphrase.value);
const revealing = computed(
  () => hint.value.trim() !== '' && hintHoldsPassphrase(hint.value, passphrase.value),
);
const ready = computed(
  () =>
    passphrase.value.length >= MIN_PASSPHRASE_LENGTH &&
    repeated.value === passphrase.value &&
    !revealing.value,
);

// biome-ignore lint/correctness/noUnusedVariables: read from <template> -- Biome only lints the <script> block.
function submit(): void {
  if (!ready.value) return;
  emit('create', passphrase.value, hint.value.trim());
  passphrase.value = '';
  repeated.value = '';
  hint.value = '';
}
</script>

<template>
  <form class="space-y-2" @submit.prevent="submit">
    <UiTextInput v-model="passphrase" type="password" placeholder="Choose a passphrase" />
    <p class="text-xs text-if-faint">At least {{ MIN_PASSPHRASE_LENGTH }} characters.</p>
    <div v-if="score !== null" data-testid="strength">
      <meter min="0" max="4" low="2" high="3" optimum="4" :value="score" class="w-full" aria-label="Passphrase strength" />
      <p class="text-xs text-if-faint">Strength: {{ STRENGTH_LABELS[score] }}</p>
    </div>
    <UiTextInput v-model="repeated" type="password" placeholder="Repeat the passphrase" />
    <p v-if="mismatch" class="text-xs text-red-600">The two passphrases are not the same.</p>
    <input
      v-model="hint"
      type="text"
      :maxlength="MAX_HINT_LENGTH"
      placeholder="Hint (optional)"
      autocomplete="off"
      class="w-full rounded-lg border border-if-line bg-if-white px-2 py-1 text-if-navy"
    />
    <p class="text-xs text-if-faint">
      The hint is not encrypted: anyone using this browser can read it while the vault is locked.
    </p>
    <p v-if="revealing" class="text-xs text-red-600">The hint must not contain the passphrase.</p>
    <UiButton type="submit" :disabled="!ready" :loading="loading">Set up with Passphrase</UiButton>
  </form>
</template>
