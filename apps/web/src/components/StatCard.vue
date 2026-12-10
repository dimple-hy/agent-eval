<script setup lang="ts">
import type { Component } from 'vue'

defineProps<{
  label: string
  value: string | number
  unit?: string
  sub?: string
  icon?: Component
  color?: string
}>()
</script>

<template>
  <div class="stat-card">
    <div v-if="icon" class="stat-card-icon" :style="{ backgroundColor: color ? color + '1a' : undefined, color }">
      <el-icon :size="22"><component :is="icon" /></el-icon>
    </div>
    <div class="stat-card-body">
      <div class="stat-card-value">
        {{ value }}<span v-if="unit" class="stat-card-unit">{{ unit }}</span>
      </div>
      <div class="stat-card-label">{{ label }}</div>
      <div v-if="sub" class="stat-card-sub">{{ sub }}</div>
    </div>
  </div>
</template>
