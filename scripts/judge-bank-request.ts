import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import type {CalibrationBank,JudgeRequest} from '@octoagent-eval/evaluator'
import type {TaskVersion} from '@octoagent-eval/protocol'
export function judgeBankRequest(root:string,row:CalibrationBank['cases'][number]):JudgeRequest{
 const task=JSON.parse(readFileSync(join(root,row.task.path),'utf8')) as TaskVersion,html=readFileSync(join(root,row.candidate.path),'utf8'),rubric=readFileSync(join(root,row.rubric.path),'utf8')
 return {task,evidenceSummary:'产物清单:\n- index.html (generated, final=true)\n\n入口文件 index.html:\n'+html.slice(0,12000)+'\n\n截图状态：'+row.context,images:row.images.map(image=>({url:'data:image/png;base64,'+readFileSync(join(root,image.path)).toString('base64'),label:'候选页面截图'})),rubric}
}
