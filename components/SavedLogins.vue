<script lang="ts" setup>
// biome-ignore-start lint/correctness/noUnusedImports: used in <template> -- Biome only lints the <script> block.
import type { SavedLogin } from '../shared/messages';
import UiButton from './ui/UiButton.vue';

// biome-ignore-end lint/correctness/noUnusedImports: used in <template>

defineProps<{ logins: SavedLogin[] }>();
defineEmits<{ delete: [login: SavedLogin] }>();
</script>

<template>
  <section class="space-y-2">
    <h2 class="font-heading text-xs font-bold uppercase tracking-wide text-if-muted">
      Saved logins
    </h2>
    <p v-if="logins.length === 0" class="text-if-muted">No saved logins.</p>
    <ul v-else class="space-y-2">
      <li
        v-for="login in logins"
        :key="`${login.origin} ${login.kind} ${login.username ?? ''}`"
        data-testid="saved-login"
        class="flex items-center justify-between gap-2 rounded-xl border border-if-hairline p-3"
      >
        <span class="break-all">
          <span class="font-bold text-if-navy">{{ login.origin }}</span>
          <span class="text-xs text-if-faint">
            {{ login.kind === 'passkey' ? 'passkey' : (login.username ?? 'no username') }}
          </span>
        </span>
        <UiButton variant="secondary" size="sm" :block="false" @click="$emit('delete', login)">
          Delete login
        </UiButton>
      </li>
    </ul>
  </section>
</template>
