<script lang="ts" setup>
// The hint the user wrote when choosing the passphrase, shown on request.
import { onMounted, ref } from 'vue';
import { readPassphraseHint } from '../../shared/passphraseHint';

const hint = ref('');
// biome-ignore lint/correctness/noUnusedVariables: read from <template> -- Biome only lints the <script> block.
const shown = ref(false);

onMounted(async () => {
  hint.value = await readPassphraseHint();
});
</script>

<template>
  <p v-if="hint" class="break-words text-xs text-if-faint">
    <template v-if="shown">Hint: {{ hint }}</template>
    <button v-else type="button" class="cursor-pointer text-if-blue underline" @click="shown = true">
      Show hint
    </button>
  </p>
</template>
