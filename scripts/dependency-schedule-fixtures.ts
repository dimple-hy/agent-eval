// Independently hand-calculated CPM table. Evaluation side only, never attached to Agent input.
export const scheduleExpected={projectDurationMinutes:8,records:[
 {taskId:'A',earliestStart:0,earliestFinish:2,latestStart:0,latestFinish:2,totalFloat:0},
 {taskId:'B',earliestStart:0,earliestFinish:3,latestStart:0,latestFinish:3,totalFloat:0},
 {taskId:'C',earliestStart:2,earliestFinish:6,latestStart:2,latestFinish:6,totalFloat:0},
 {taskId:'D',earliestStart:3,earliestFinish:5,latestStart:3,latestFinish:5,totalFloat:0},
 {taskId:'E',earliestStart:5,earliestFinish:6,latestStart:5,latestFinish:6,totalFloat:0},
 {taskId:'F',earliestStart:6,earliestFinish:8,latestStart:6,latestFinish:8,totalFloat:0},
 {taskId:'G',earliestStart:8,earliestFinish:8,latestStart:8,latestFinish:8,totalFloat:0},
 {taskId:'H',earliestStart:3,earliestFinish:4,latestStart:7,latestFinish:8,totalFloat:4},
 {taskId:'I',earliestStart:0,earliestFinish:0,latestStart:8,latestFinish:8,totalFloat:8},
],criticalTaskIds:['A','B','C','D','E','F','G']}
export function scheduleSamples(){
 const samples:Array<{name:string;text:string;expected:'passed'|'failed'}>=[{name:'objective-good',text:JSON.stringify(scheduleExpected),expected:'passed'}]
 const mutations:Record<string,(x:any)=>void>={
  starts_before_all_dependencies:x=>{Object.assign(x.records[3],{earliestStart:2,earliestFinish:4,totalFloat:1})},
  sums_parallel_branches:x=>x.projectDurationMinutes=15,
  each_terminal_own_deadline:x=>{Object.assign(x.records[7],{latestStart:3,latestFinish:4,totalFloat:0});x.criticalTaskIds.push('H')},
  only_one_critical_path:x=>x.criticalTaskIds=['B','D','E','F','G'],
  ignores_zero_duration_critical:x=>x.criticalTaskIds.pop(),
  drops_isolated_task:x=>x.records.pop(),
  wrong_fork_float:x=>{Object.assign(x.records[0],{latestStart:1,latestFinish:3,totalFloat:1});x.criticalTaskIds.shift()},
  reverses_records:x=>x.records.reverse(),
  duplicates_task:x=>x.records.push(x.records[0]),
  wrong_duration:x=>x.records[2].earliestFinish=5,
  numeric_string:x=>x.records[0].earliestStart='0',
  adds_field:x=>x.notes='extra',
 }
 for(const [name,change] of Object.entries(mutations)){const value=structuredClone(scheduleExpected);change(value);samples.push({name,text:JSON.stringify(value),expected:'failed'})}
 samples.push({name:'invalid_json',text:'{invalid',expected:'failed'});return samples
}
