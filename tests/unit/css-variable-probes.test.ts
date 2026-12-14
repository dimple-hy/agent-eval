import {test,expect} from 'bun:test'
import {browserParamsSchema,createBuiltinRegistry,createStubJudgeClient} from '@octoagent-eval/evaluator'
test('DOM文本精确比较必须明确value，空字符串合法且旧包含比较参数保留',()=>{
 expect(browserParamsSchema.safeParse({steps:[{action:'text-equals',selector:'title',value:'OctoAgent 演示平台'}]}).success).toBe(true)
 expect(browserParamsSchema.safeParse({steps:[{action:'text-equals',selector:'title'}]}).success).toBe(false)
 expect(browserParamsSchema.safeParse({steps:[{action:'text-equals',selector:'#empty',value:''}]}).success).toBe(true)
 expect(browserParamsSchema.parse({steps:[{action:'text',selector:'p',value:'part'}]}).steps[0]!.action).toBe('text')
})
test('变量探针只接受根自定义属性和非空计算样式断言',()=>{
 const valid={variable:'--accent',value:'#7c3aed',expectedStyles:[{selector:'h1',property:'color',value:'rgb(124, 58, 237)'}]}
 expect(browserParamsSchema.safeParse({variableProbes:[valid]}).success).toBe(true)
 for(const variable of ['color','--','--accent;display:none'])expect(browserParamsSchema.safeParse({variableProbes:[{...valid,variable}]}).success).toBe(false)
 expect(browserParamsSchema.safeParse({variableProbes:[{...valid,expectedStyles:[]}]}).success).toBe(false)
})
test('css-variable-check不能以空探针产生通过，旧浏览器参数保持缺省兼容',async()=>{
 expect(browserParamsSchema.parse({}).variableProbes).toEqual([])
 const evaluator=createBuiltinRegistry({judge:createStubJudgeClient('skip')}).get('css-variable-check')
 expect(evaluator.version).toBe('1.0.0')
 await expect(evaluator.evaluate({criterion:{params:{}}} as any)).rejects.toThrow('variableProbes')
})
