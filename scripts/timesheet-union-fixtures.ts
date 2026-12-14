// Independent hand calculation, kept on the evaluation side.
export const timesheetExpected={windowStart:'2027-03-01T00:00:00Z',windowEnd:'2027-03-08T00:00:00Z',records:[
 {employeeId:'EMP-A',workedMinutes:720,unpaidMinutes:150,paidMinutes:570,overtimeMinutes:90,payCents:1980},
 {employeeId:'EMP-B',workedMinutes:120,unpaidMinutes:30,paidMinutes:90,overtimeMinutes:0,payCents:360},
 {employeeId:'EMP-C',workedMinutes:0,unpaidMinutes:0,paidMinutes:0,overtimeMinutes:0,payCents:0},
 {employeeId:'EMP-D',workedMinutes:120,unpaidMinutes:15,paidMinutes:105,overtimeMinutes:5,payCents:220},
],summary:{employeeCount:4,workedMinutes:960,unpaidMinutes:195,paidMinutes:765,overtimeMinutes:95,payCents:2560}}
export function timesheetSamples(){
 const samples:Array<{name:string;text:string;expected:'passed'|'failed'}>=[{name:'objective-good',text:JSON.stringify(timesheetExpected),expected:'passed'}]
 const mutations:Record<string,(x:any)=>void>={
  duplicate_work_minutes:x=>{Object.assign(x.records[0],{workedMinutes:780,paidMinutes:630,overtimeMinutes:150,payCents:2340});Object.assign(x.summary,{workedMinutes:1020,paidMinutes:825,overtimeMinutes:155,payCents:2920})},
  ignores_window_end:x=>{Object.assign(x.records[1],{workedMinutes:300,unpaidMinutes:90,paidMinutes:210,overtimeMinutes:90,payCents:1200});Object.assign(x.summary,{workedMinutes:1140,unpaidMinutes:255,paidMinutes:885,overtimeMinutes:185,payCents:3400})},
  subtracts_nonworking_break:x=>{Object.assign(x.records[0],{unpaidMinutes:210,paidMinutes:510,overtimeMinutes:30,payCents:1620});Object.assign(x.summary,{unpaidMinutes:255,paidMinutes:705,overtimeMinutes:35,payCents:2200})},
  duplicate_break_minutes:x=>{Object.assign(x.records[3],{unpaidMinutes:30,paidMinutes:90,overtimeMinutes:0,payCents:180});Object.assign(x.summary,{unpaidMinutes:210,paidMinutes:750,overtimeMinutes:90,payCents:2520})},
  overlapping_breaks_summed:x=>{Object.assign(x.records[0],{unpaidMinutes:180,paidMinutes:540,overtimeMinutes:60,payCents:1800});Object.assign(x.summary,{unpaidMinutes:225,paidMinutes:735,overtimeMinutes:65,payCents:2380})},
  overtime_before_breaks:x=>{Object.assign(x.records[0],{overtimeMinutes:240,payCents:2430});Object.assign(x.records[3],{overtimeMinutes:20,payCents:250});Object.assign(x.summary,{overtimeMinutes:260,payCents:3040})},
  overtime_not_double:x=>{x.records[0].payCents=1710;x.records[3].payCents=210;x.summary.payCents=2280},
  ignores_personal_limit:x=>{x.records[3].overtimeMinutes=0;x.records[3].payCents=210;x.summary.overtimeMinutes=90;x.summary.payCents=2550},
  drops_zero_employee:x=>{x.records.splice(2,1);x.summary.employeeCount=3},
  reverse_order:x=>x.records.reverse(),
  numeric_string:x=>x.records[0].paidMinutes='570',
  wrong_summary:x=>x.summary.payCents=2561,
  invented_employee:x=>{x.records.push({...x.records[2],employeeId:'EMP-X'});x.summary.employeeCount=5},
 }
 for(const [name,change] of Object.entries(mutations)){const value=structuredClone(timesheetExpected);change(value);samples.push({name,text:JSON.stringify(value),expected:'failed'})}
 samples.push({name:'invalid_json',text:'{invalid',expected:'failed'});return samples
}
