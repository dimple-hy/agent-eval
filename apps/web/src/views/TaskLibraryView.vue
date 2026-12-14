<script setup lang="ts">
import {computed} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import TasksView from './TasksView.vue'
import BenchmarksView from './BenchmarksView.vue'
const route=useRoute(), router=useRouter()
const tab=computed({get:()=>['sources','review'].includes(String(route.query.tab))?String(route.query.tab):'tasks',set:value=>{router.replace({path:'/tasks',query:{tab:value}})}})
</script>
<template>
  <el-alert title="任务库：维护题目 → 验证评价规则 → 审核发布。正式实验仅使用已发布版本，调试实验可使用草稿。" type="info" :closable="false" class="mb-16" />
  <el-tabs v-model="tab">
    <el-tab-pane label="任务列表" name="tasks" /><el-tab-pane label="来源管理" name="sources" /><el-tab-pane label="验证与发布" name="review" />
  </el-tabs>
  <TasksView v-if="tab==='tasks'" />
  <BenchmarksView v-else :key="tab" :section="tab === 'sources' ? 'sources' : 'review'" />
</template>
