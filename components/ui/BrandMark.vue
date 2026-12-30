<script lang="ts" setup>
// The official mark (brand/icon), inlined so it follows the theme. With a face, the
// site's plain mask with those eyes instead. Decorative: the text beside it names the product.
// biome-ignore lint/correctness/noUnusedImports: used in <template> -- Biome only lints the <script> block
import icon from '../../brand/icon/formmask-icon-blue.svg?raw';
// biome-ignore lint/correctness/noUnusedImports: used in <template>
import { eyes, type Face, masked } from '../../site/src/components/art/mark';

defineProps<{ face?: Face }>();

// biome-ignore lint/correctness/noUnusedVariables: read from <template>
const official = / d="([^"]+)"/.exec(icon)?.[1];
</script>

<template>
  <svg viewBox="94 20 836 984" class="text-if-blue" aria-hidden="true">
    <path :d="face ? masked : official" fill="currentColor" fill-rule="evenodd" />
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
