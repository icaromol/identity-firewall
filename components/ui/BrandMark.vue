<script lang="ts" setup>
// The project's mark (brand/). Decorative: the text beside it names the product.
// biome-ignore lint/correctness/noUnusedImports: used in <template> -- Biome only lints the <script> block, it can't see template usage.
import mark from '../../brand/icon/identity-firewall-icon-color-light.svg';
</script>

<template>
  <img :src="mark" alt="" />
</template>
