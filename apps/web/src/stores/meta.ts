import { defineStore } from 'pinia'
import { ref } from 'vue'
import { api } from '../api'
import type { Health, Meta, SelfCheck } from '../types'

/** 平台元数据 / 健康 / 自检缓存。后端不可用时静默降级为空，不影响页面渲染。 */
export const useMetaStore = defineStore('meta', () => {
  const meta = ref<Meta | null>(null)
  const health = ref<Health | null>(null)
  const selfcheck = ref<SelfCheck | null>(null)
  const loaded = ref(false)
  const loading = ref(false)

  async function load(force = false): Promise<void> {
    if (loaded.value && !force) return
    loading.value = true
    const [m, h, s] = await Promise.allSettled([api.meta(), api.health(), api.selfcheck()])
    if (m.status === 'fulfilled' && m.value) meta.value = m.value
    if (h.status === 'fulfilled' && h.value) health.value = h.value
    if (s.status === 'fulfilled' && s.value) selfcheck.value = s.value
    loaded.value = true
    loading.value = false
  }

  return { meta, health, selfcheck, loaded, loading, load }
})
