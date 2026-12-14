import {isDeepStrictEqual} from 'node:util'
import {z} from 'zod'
import type {Evaluator} from '@octoagent-eval/protocol'
import {boolResult,skipped} from '../helpers'
export const runtimeConfigParamsSchema=z.object({fields:z.array(z.enum(['harness','skill','variables'])).min(1).refine(xs=>new Set(xs).size===xs.length)})
function nonemptyObject(value:unknown):value is Record<string,unknown>{return typeof value==='object'&&value!==null&&!Array.isArray(value)&&Object.keys(value).length>0}
export function missingRuntimeConfigFields(expected:Record<string,unknown>|undefined,fields:string[]):string[]{return fields.filter(field=>!expected||!Object.hasOwn(expected,field)||!nonemptyObject(expected[field]))}
/** Worker-supplied frozen trial state only. Agent artifacts and trace prose cannot attest config. */
export const runtimeConfigEvaluator:Evaluator={id:'runtime-config-check',version:'1.0.0',async evaluate(input){
 const params=runtimeConfigParamsSchema.safeParse(input.criterion?.params);if(!params.success)return skipped('运行时配置核验参数无效')
 const expected=input.trial.expectedConfig,actual=input.trial.actualConfig,fields=params.data.fields
 if(!expected||missingRuntimeConfigFields(expected,fields).length)return skipped('运行时配置核验缺少冻结的非空期望字段')
 if(!actual||fields.some(field=>!Object.hasOwn(actual,field)||!nonemptyObject(actual[field])))return skipped('运行时配置核验缺少实际非空回读字段')
 const mismatchedFields=fields.filter(field=>!isDeepStrictEqual(expected[field],actual[field]))
 if(!mismatchedFields.length&&input.trial.configCheck!=='ok')return skipped('运行时配置回读尚未获得平台确认')
 return boolResult(input.criterion?.metricId??'Q02',!mismatchedFields.length,[{type:'assert',ref:'trial:runtime-config',content:{fields,mismatchedFields,contract:'frozen-nonempty-runtime-fields-v1',configCheck:input.trial.configCheck??null}}])
}}
