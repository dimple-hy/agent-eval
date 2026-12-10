<script setup lang="ts">
import type { Component } from 'vue'

defineProps<{
  text?: string
  icon?: Component
  compact?: boolean
}>()
</script>

<template>
  <div class="empty-state" :class="{ compact }">
    <el-empty :description="text ?? '暂无数据'" :image-size="compact ? 64 : 100">
      <slot />
    </el-empty>
  </div>
</template>
