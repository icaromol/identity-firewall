<script lang="ts" setup>
// biome-ignore-start lint/correctness/noUnusedImports: used in <template> -- Biome only lints the <script> block.
import type { SavedLogin } from '../shared/messages';
import UiButton from './ui/UiButton.vue';

// biome-ignore-end lint/correctness/noUnusedImports: used in <template>

defineProps<{ logins: SavedLogin[] }>();
defineEmits<{ delete: [login: SavedLogin] }>();
</script>

<template>
  <section v-if="logins.length > 0" class="space-y-1">
    <h3 class="text-xs font-bold text-if-muted">Saved logins</h3>
    <ul class="space-y-1">
      <li
        v-for="login in logins"
        :key="`${login.kind} ${login.username ?? ''}`"
        data-testid="saved-login"
        class="flex items-center justify-between gap-2"
      >
        <span class="break-all">{{ login.kind === 'passkey' ? 'passkey' : (login.username ?? 'no username') }}</span>
        <UiButton variant="secondary" size="sm" :block="false" @click="$emit('delete', login)">
          Delete login
        </UiButton>
      </li>
    </ul>
  </section>
</template>
