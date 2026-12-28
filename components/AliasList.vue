<script lang="ts" setup>
// biome-ignore-start lint/correctness/noUnusedImports: used in <template> -- Biome only lints the <script> block.
import { providerLabel } from '../shared/aliasProviders';
import type { SiteAlias } from '../shared/messages';
import UiButton from './ui/UiButton.vue';

// biome-ignore-end lint/correctness/noUnusedImports: used in <template>

defineProps<{ aliases: SiteAlias[]; busy: boolean }>();
defineEmits<{ disable: [alias: SiteAlias] }>();
</script>

<template>
  <section v-if="aliases.length > 0" class="space-y-1">
    <h3 class="text-xs font-bold text-if-muted">E-mail alias</h3>
    <ul class="space-y-1">
      <li
        v-for="alias in aliases"
        :key="alias.origin"
        data-testid="site-alias"
        class="flex items-center justify-between gap-2"
      >
        <span class="break-all">
          {{ alias.email }}
          <span class="text-xs text-if-faint">{{ providerLabel(alias.provider) }}</span>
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
