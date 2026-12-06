<script setup>
// Renders a plain string, or a dashed placeholder for a value from content.js wrapped in fill().
defineProps({ v: { type: [String, Object], required: true } })
</script>

<template>
  <span v-if="typeof v === 'object' && v.fill" class="fill" data-fill>{{ v.text }}</span>
  <template v-else>{{ v }}</template>
</template>
