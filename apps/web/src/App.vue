<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { DataAnalysis, Document, Aim, VideoPlay, Tickets, Histogram, User } from '@element-plus/icons-vue'

const route = useRoute()

const activeMenu = computed(() => {
  if (route.path.startsWith('/experiments')) return '/experiments'
  if (route.path.startsWith('/trials')) return '/trials'
  return route.path
})
</script>

<template>
  <el-container class="app-layout">
    <el-aside width="220px" class="app-aside">
      <div class="app-logo">
        OctoAgent<span class="app-logo-sub">测评平台</span>
      </div>
      <el-menu :default-active="activeMenu" router class="app-menu">
        <el-menu-item index="/">
          <el-icon><DataAnalysis /></el-icon>
          <span>能力总览</span>
        </el-menu-item>
        <el-menu-item index="/tasks">
          <el-icon><Document /></el-icon>
          <span>任务库</span>
        </el-menu-item>
        <el-menu-item index="/agents">
          <el-icon><User /></el-icon>
          <span>Agent 管理</span>
        </el-menu-item>
        <el-menu-item index="/experiments">
          <el-icon><Aim /></el-icon>
          <span>实验管理</span>
        </el-menu-item>
        <el-menu-item index="/trials">
          <el-icon><VideoPlay /></el-icon>
          <span>执行记录</span>
        </el-menu-item>
        <el-menu-item index="/evaluations">
          <el-icon><Tickets /></el-icon>
          <span>评价记录</span>
        </el-menu-item>
        <el-menu-item index="/compare">
          <el-icon><Histogram /></el-icon>
          <span>对比分析</span>
        </el-menu-item>
        <el-menu-item index="/regressions"><el-icon><Tickets /></el-icon><span>回归管理</span></el-menu-item>
        <el-menu-item index="/insights"><el-icon><Histogram /></el-icon><span>趋势与报告</span></el-menu-item>
        <el-menu-item index="/operations"><el-icon><DataAnalysis /></el-icon><span>运行状态</span></el-menu-item>
      </el-menu>
    </el-aside>

    <el-container class="app-body">
      <el-header class="app-header">
        <div class="app-title">{{ route.meta.title ?? 'OctoAgent 测评平台' }}</div>
        <div class="app-header-right">OctoAgent Eval · V0.2</div>
      </el-header>
      <el-main class="app-main">
        <router-view />
      </el-main>
    </el-container>
  </el-container>
</template>
