<template>
  <div class="space-y-2 rounded-xl border border-if-hairline p-3 text-left text-xs">
    <p class="font-heading font-bold uppercase tracking-wide text-red-600">
      This vault cannot be opened by this version
    </p>
    <p class="text-if-muted">
      It was created by an earlier version of this extension, and there is no migration. Nothing
      was deleted.
    </p>
    <p class="text-if-muted">
      Its data opens only in that version, and a backup made there cannot be restored here.
    </p>
    <p class="text-if-muted">
      Do not remove the extension yet: go back to the previous version and copy what you need by
      hand. Then remove it, install this version again and create a new vault.
    </p>
  </div>
</template>
