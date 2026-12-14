<script setup lang="ts">
import { computed } from 'vue'
import type { Component } from 'vue'
import {
  Odometer,
  CircleCheck,
  ChatDotRound,
  Document,
  Tools,
  Finished,
  CircleCloseFilled,
  RefreshLeft,
  User,
  UserFilled,
  Fold,
  Warning,
} from '@element-plus/icons-vue'
import type { TraceEvent } from '../types'
import { fmtMs, fmtTs } from '../utils/format'

const props = defineProps<{ events: TraceEvent[] }>()

interface TraceMeta {
  label: string
  icon: Component
  color: string
}

const TYPE_META: Record<string, TraceMeta> = {
  'session.start': { label: '会话开始', icon: Odometer, color: '#409EFF' },
  'session.end': { label: '会话结束', icon: CircleCheck, color: '#67C23A' },
  'user.message': { label: '用户消息', icon: User, color: '#909399' },
  'assistant.message': { label: '助手消息', icon: ChatDotRound, color: '#409EFF' },
  'tool.start': { label: '工具开始', icon: Tools, color: '#E6A23C' },
  'tool.end': { label: '工具结束', icon: Finished, color: '#67C23A' },
  'artifact.created': { label: '产物创建', icon: Document, color: '#F56C6C' },
  'artifact.checkpoint': { label: '轮次产物归档', icon: Document, color: '#8B5CF6' },
  'context.compact': { label: '上下文压缩', icon: Fold, color: '#909399' },
  error: { label: '错误', icon: CircleCloseFilled, color: '#F56C6C' },
  retry: { label: '重试', icon: RefreshLeft, color: '#E6A23C' },
  'user.intervention': { label: '人工介入', icon: UserFilled, color: '#F56C6C' },
}

function metaFor(type: string): TraceMeta {
  return TYPE_META[type] ?? { label: type, icon: Warning, color: '#909399' }
}

const items = computed(() =>
  [...props.events]
    .sort((a, b) => a.seq - b.seq)
    .map((ev) => ({ ev, meta: metaFor(ev.type) })),
)
</script>

<template>
  <div class="trace-timeline">
    <el-empty v-if="!items.length" description="暂无 Trace 事件" :image-size="72" />
    <el-timeline v-else class="trace-timeline-inner">
      <el-timeline-item
        v-for="it in items"
        :key="it.ev.id ?? `${it.ev.trialId}-${it.ev.seq}`"
        :timestamp="fmtTs(it.ev.ts)"
        placement="top"
        :color="it.meta.color"
      >
        <div class="trace-event">
          <div class="trace-event-head">
            <span class="trace-event-icon" :style="{ color: it.meta.color }">
              <el-icon :size="15"><component :is="it.meta.icon" /></el-icon>
            </span>
            <span class="trace-event-type" :style="{ color: it.meta.color }">{{ it.meta.label }}</span>
            <span class="trace-event-seq">#{{ it.ev.seq }}</span>
          </div>
          <div v-if="it.ev.span" class="trace-event-span">
            耗时 {{ it.ev.span.durationMs != null ? fmtMs(it.ev.span.durationMs) : '—' }}
            <span v-if="it.ev.span.name"> · {{ it.ev.span.name }}</span>
          </div>
          <details v-if="it.ev.data" class="trace-event-data">
            <summary>数据详情</summary>
            <pre>{{ JSON.stringify(it.ev.data, null, 2) }}</pre>
          </details>
        </div>
      </el-timeline-item>
    </el-timeline>
  </div>
</template>
