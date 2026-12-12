<script setup lang="ts">
/** The front door: a signed-in person goes to their businesses, anyone else to the directory. */
definePageMeta({
  middleware: () => {
    const { $services } = useNuxtApp();
    return navigateTo($services.session.hasSession() ? '/businesses' : '/directory', { replace: true });
  },
});
</script>

<template>
  <div />
</template>
