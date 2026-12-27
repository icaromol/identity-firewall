<script lang="ts" setup>
// biome-ignore-start lint/correctness/noUnusedImports: used in <template> -- Biome only lints the <script> block.
import type { SiteAlias } from '../shared/messages';
import UiButton from './ui/UiButton.vue';

// biome-ignore-end lint/correctness/noUnusedImports: used in <template>

defineProps<{ aliases: SiteAlias[]; busy: boolean }>();
defineEmits<{ disable: [alias: SiteAlias] }>();
</script>

<template>
  <section class="space-y-2">
    <h2 class="font-heading text-xs font-bold uppercase tracking-wide text-if-muted">
      E-mail aliases
    </h2>
    <p v-if="aliases.length === 0" class="text-if-muted">No aliases.</p>
    <ul v-else class="space-y-2">
      <li
        v-for="alias in aliases"
        :key="alias.origin"
        data-testid="site-alias"
        class="flex items-center justify-between gap-2 rounded-xl border border-if-hairline p-3"
      >
        <span class="break-all">
          <span class="font-bold text-if-navy">{{ alias.origin }}</span>
          <span class="text-xs text-if-faint">{{ alias.email }}</span>
        </span>
        <span v-if="!alias.active" class="text-xs text-if-faint">disabled</span>
        <UiButton
          v-else
          variant="secondary"
          size="sm"
          :block="false"
          :disabled="busy"
          @click="$emit('disable', alias)"
        >
          Disable alias
        </UiButton>
      </li>
    </ul>
  </section>
</template>
