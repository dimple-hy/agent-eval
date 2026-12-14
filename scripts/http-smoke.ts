export {}
const base=process.env.EVAL_BASE_URL ?? 'http://127.0.0.1:4310'
for(const path of ['/','/api/health','/api/tasks','/api/benchmarks','/api/operations','/experiments','/regressions']){
 const response=await fetch(base+path,{signal:AbortSignal.timeout(5000)})
 if(!response.ok)throw new Error(path+' HTTP '+response.status)
 if(path.startsWith('/api/'))await response.json()
 else {
  const html=await response.text()
  if(!html.includes('id="app"'))throw new Error(path+' 未返回前端页面')
  const script=html.match(/src="([^"]+\.js)"/)
  if(!script)throw new Error('缺少前端构建资源')
  const asset=await fetch(base+script[1],{signal:AbortSignal.timeout(5000)})
  if(!asset.ok || !(asset.headers.get('content-type')??'').includes('javascript'))throw new Error('前端资源加载失败')
 }
 console.log('PASS '+path)
}
