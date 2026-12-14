import {expect,test} from 'bun:test'
import {remainingBudget} from '../../apps/server/src/budget'
import {createTestEnv, drainQueue} from '../helpers'

test('整场预算累计重试用量，使用更严格的Token与估算金额额度，并处理未知用量与截止时间',()=>{
  const attempts=[{startedAt:0,usage:{tokens:600}},{startedAt:1000,usage:{tokens:300}}]
  const state=remainingBudget({totalTokens:2000,maxCost:0.01,tokenCostPerMillion:10,totalDurationSeconds:10},attempts,0,5000)
  expect(state.totalRemaining).toBe(100)
  expect(state.estimatedCost).toBeCloseTo(0.009)
  expect(state.remainingSeconds).toBe(5)
  expect(remainingBudget({totalTokens:1000},[...attempts,{startedAt:2000}],0).exhausted).toContain('未采集')
  expect(remainingBudget({totalDurationSeconds:1},attempts,0,1000).exhausted).toContain('时长')
  expect(remainingBudget({totalTokens:1},[{startedAt:0,usage:{tokens:-100}}],0).unknownAttempts).toBe(1)
})

test('显式不限制单次Token绕过任务上限，整场Token限制仍继续生效', async () => {
  const env = createTestEnv()
  try {
    const agent = env.runtime.db.listAgentConfigs().find(row => row.adapter === 'demo' && row.name === 'Demo Agent·正常')!
    for (const totalTokens of [undefined, 100]) {
      const created = await env.request.post('/api/experiments').send({name: 'unlimited-test', taskVersionIds: ['DESIGN-L2-002'], repeatCount: 2,
        budget: {tokens: 100, unlimitedTokens: true, totalTokens}, variants: [{label: 'A', agentConfigId: agent.id}]})
      expect(created.status).toBe(201)
      const id = created.body.experiment.id
      expect((await env.request.post(`/api/experiments/${id}/start`)).status).toBe(200)
      await drainQueue(env.runtime)
      const trials = env.runtime.db.listTrials({experimentId: id, limit: -1})
      expect(trials.every(row => row.status === (totalTokens === undefined ? 'done' : 'budget-exceeded'))).toBe(true)
      expect(trials.filter(row => env.runtime.db.getTraceEvents(row.id).some(event => event.type === 'session.start'))).toHaveLength(totalTokens === undefined ? 2 : 1)
    }
  } finally {env.cleanup()}
})
