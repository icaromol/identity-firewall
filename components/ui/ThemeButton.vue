<script lang="ts" setup>
// biome-ignore-start lint/correctness/noUnusedImports: used in <template> -- Biome only lints the <script> block
import { Moon, Sun, SunMoon } from '@lucide/vue';
import { onMounted, onUnmounted, ref } from 'vue';
import { nextThemeMode, themeMode } from '../../shared/theme';
import UiTooltip from './UiTooltip.vue';

// biome-ignore-end lint/correctness/noUnusedImports: used in <template>

const mode = ref(themeMode());
const ICONS = { auto: SunMoon, light: Sun, dark: Moon };
// biome-ignore lint/correctness/noUnusedVariables: read from <template>
const LABELS = { auto: 'Theme: automatic', light: 'Theme: light', dark: 'Theme: dark' };

const sync = () => {
  mode.value = themeMode();
};
onMounted(() => window.addEventListener('storage', sync));
onUnmounted(() => window.removeEventListener('storage', sync));

// biome-ignore lint/correctness/noUnusedVariables: called from @click in <template>
function cycle(): void {
  mode.value = nextThemeMode();
}
</script>

<template>
  <UiTooltip v-slot="{ id }" :text="LABELS[mode]" align="end">
    <button
      type="button"
      class="cursor-pointer rounded-lg p-1 text-if-muted hover:text-if-blue"
      :aria-label="LABELS[mode]"
      :aria-describedby="id"
      @click="cycle()"
    >
      <component :is="ICONS[mode]" class="h-4 w-4" aria-hidden="true" />
    </button>
  </UiTooltip>
</template>
