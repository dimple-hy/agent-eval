// Hand-calculated oracle; never imported by the evaluator or included in Agent input.
export const teamTokenExpected={previousMonth:'2026-10',currentMonth:'2026-11',records:[
 {team:'ALPHA',previousTokens:1500,currentTokens:2000,previousEmployees:2,currentEmployees:2,growthBasisPoints:3333},
 {team:'BETA',previousTokens:0,currentTokens:600,previousEmployees:1,currentEmployees:1,growthBasisPoints:null},
 {team:'DELTA',previousTokens:0,currentTokens:0,previousEmployees:0,currentEmployees:1,growthBasisPoints:null},
 {team:'EPSILON',previousTokens:300,currentTokens:150,previousEmployees:1,currentEmployees:1,growthBasisPoints:-5000},
 {team:'ETA',previousTokens:100,currentTokens:200,previousEmployees:1,currentEmployees:1,growthBasisPoints:10000},
 {team:'GAMMA',previousTokens:400,currentTokens:0,previousEmployees:1,currentEmployees:0,growthBasisPoints:-10000},
 {team:'ZETA',previousTokens:200,currentTokens:200,previousEmployees:1,currentEmployees:1,growthBasisPoints:0},
],ranking:['ALPHA','BETA','ETA','ZETA','EPSILON','DELTA','GAMMA'],summary:{teamCount:7,totalPreviousTokens:2500,totalCurrentTokens:3150,previousEmployees:7,currentEmployees:7,growthBasisPoints:2600}}
export function teamTokenSamples(){
 const samples:Array<{name:string;text:string;expected:'passed'|'failed'}>=[{name:'objective-good',text:JSON.stringify(teamTokenExpected),expected:'passed'}]
 const change=(name:string,edit:(v:any)=>void)=>{const v=structuredClone(teamTokenExpected);edit(v);samples.push({name,text:JSON.stringify(v),expected:'failed'})}
 change('wrong-later-team-same-count',v=>v.records[6].currentTokens=201)
 change('zero-base-as-zero',v=>v.records[1].growthBasisPoints=0)
 change('zero-zero-base-as-zero',v=>v.records[2].growthBasisPoints=0)
 change('zero-use-employee-omitted',v=>v.records[2].currentEmployees=0)
 change('missing-inactive-team',v=>{v.records.splice(5,1);v.ranking.pop();v.summary.teamCount=6})
 change('rank-tie-reversed',v=>{[v.ranking[2],v.ranking[3]]=[v.ranking[3],v.ranking[2]]})
 change('wrong-rounding',v=>v.records[0].growthBasisPoints=3334)
 change('string-total',v=>v.summary.totalCurrentTokens='3150')
 change('duplicate-team-same-count',v=>v.records[6]=v.records[5])
 change('wrong-company-person-count',v=>v.summary.currentEmployees=8)
 change('extra-output-field',v=>v.explanation='not requested')
 samples.push({name:'invalid-json',text:'{',expected:'failed'})
 return samples
}
