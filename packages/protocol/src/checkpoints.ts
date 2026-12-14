export const SCRIPTED_CHECKPOINT_PREFIX = '__eval_checkpoints__/'
export function isCheckpointPath(value:unknown):value is string {
 return typeof value==='string'&&value.length>0&&value.length<=256&&value!==SCRIPTED_CHECKPOINT_PREFIX.slice(0,-1)&&!value.startsWith(SCRIPTED_CHECKPOINT_PREFIX)&&![0,58,92,42,63].some(code=>value.includes(String.fromCharCode(code)))&&!value.startsWith('/')&&value.split('/').every(s=>s!==''&&s!=='.'&&s!=='..')
}
export function checkpointExecutionIssue(execution:{checkpointPaths?:unknown;interaction?:unknown;script?:unknown},expected?:{requiredOutputs?:string[];entryFile?:string}):string|undefined {
 const paths=execution.checkpointPaths;if(paths===undefined)return
 if(!Array.isArray(paths)||paths.length<1||paths.length>10||!paths.every(isCheckpointPath)||new Set(paths).size!==paths.length)return '首轮归档路径须为1至10个唯一、无通配符的安全相对文件路径'
 if(execution.interaction!=='scripted'||!Array.isArray(execution.script)||execution.script.length<1||execution.script.length>10||execution.script.some(s=>s?.when!=='after'||typeof s.reply!=='string'||!s.reply.trim()))return '首轮归档仅支持1至10个非空after脚本回复'
 if(!expected||!Array.isArray(expected.requiredOutputs))return '首轮归档必须有明确的交付输出声明'
 if(expected&&paths.some(p=>!(expected.requiredOutputs??[]).includes(p)&&expected.entryFile!==p))return '归档路径须明确列在required_outputs或entry_file中'
}
export function scriptedCheckpointPath(turn:number,path:string):string {
 if(!Number.isInteger(turn)||turn<1||turn>10||!isCheckpointPath(path))throw Error('Invalid scripted checkpoint path')
 return SCRIPTED_CHECKPOINT_PREFIX+'turn-'+turn+'/'+path
}
