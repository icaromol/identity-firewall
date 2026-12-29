<script lang="ts" setup>
// The shield and mask (brand/), drawn inline so it follows the theme. Decorative:
// the text beside it names the product.
// biome-ignore lint/correctness/noUnusedImports: used in <template> -- Biome only lints the <script> block
import { eyes, type Face, masked } from '../../site/src/components/art/mark';

defineProps<{ face?: Face }>();
</script>

<template>
  <svg viewBox="94 20 836 984" class="text-if-blue" aria-hidden="true">
    <path :d="masked" fill="currentColor" fill-rule="evenodd" />
    <path
      v-if="face"
      :d="eyes[face]"
      fill="none"
      stroke="currentColor"
      stroke-width="34"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
</template>
