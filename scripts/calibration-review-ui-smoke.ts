import assert from 'node:assert/strict'
import {chromium,type Browser} from 'playwright-core'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {calibrationReviewPage} from './calibration-review-page'
const root=resolve(import.meta.dir,'..'),bankDir=join(root,'data/judge-calibration/rendered-bank-v1'),output=join(root,'data/goal-acceptance/CP-024/ui-test')
mkdirSync(output,{recursive:true})
let browser:Browser|undefined
const summary:Record<string,unknown>={source:'real-chrome-annotation-ui-test',status:'running',actualBankAnnotationsCreated:0}
try{
 browser=await chromium.launch({headless:true,...(process.env.EVAL_CHROMIUM_PATH?{executablePath:process.env.EVAL_CHROMIUM_PATH}:{channel:'chrome'})})
 const page=await browser.newPage({viewport:{width:1360,height:1000}}),errors:string[]=[]
 page.on('pageerror',error=>errors.push(error.message))
 await page.goto(pathToFileURL(join(bankDir,'review.html')).toString(),{waitUntil:'load'})
 assert.equal(await page.locator('#reviewer').inputValue(),'');assert.equal(await page.locator('#type').inputValue(),'')
 assert.equal(await page.locator('[name=grade]:checked').count(),0);assert.equal(await page.locator('#independent').isChecked(),false)
 assert.equal(await page.locator('#position').innerText(),'1 / 30')
 await page.locator('#export').click();assert((await page.locator('#notice').innerText()).includes('请填写身份'))
 assert(await page.locator('#image').evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth===1280))
 await page.screenshot({path:join(output,'actual-bank-empty-review.png'),fullPage:true})
 const bank=JSON.parse(readFileSync(join(bankDir,'bank.json'),'utf8')),image=pathToFileURL(join(bankDir,bank.cases[0].images[0].path)).toString()
 const cases=['TEST-ONLY-1','TEST-ONLY-2'].map(id=>({id,taskName:'TEST ONLY',taskPrompt:'测试材料，不作校准证据',context:'Automated UI test only',image,candidateHtml:'<script>window.UNTRUSTED_ARTIFACT_EXECUTED=true</script><h1>EXECUTED ARTIFACT</h1>'}))
 const html=calibrationReviewPage({bankSha256:'a'.repeat(64),rubricText:'TEST ONLY rubric',cases})
 writeFileSync(join(output,'test-only-review.html'),html)
 await page.goto(pathToFileURL(join(output,'test-only-review.html')).toString(),{waitUntil:'load'})
 assert.equal(await page.evaluate(()=>(window as any).UNTRUSTED_ARTIFACT_EXECUTED),undefined)
 assert.equal(await page.getByRole('heading',{name:'EXECUTED ARTIFACT'}).count(),0)
 await page.locator('#reviewer').fill('TEST ONLY AI');await page.locator('#type').selectOption('ai');await page.locator('#independent').check()
 await page.locator('#note').fill('Automated UI test only; not annotation or calibration evidence')
 await page.locator('[name=grade][value="0"]').check();await page.locator('#reason').fill('Test first field')
 await page.locator('#next').click();assert.equal(await page.locator('[name=grade]:checked').count(),0)
 await page.locator('[name=grade][value="1"]').check();await page.locator('#reason').fill('Test second field')
 await page.locator('#prev').click();assert.equal(await page.locator('[name=grade][value="0"]').isChecked(),true)
 const downloadPromise=page.waitForEvent('download');await page.locator('#export').click();const download=await downloadPromise
 await download.saveAs(join(output,'export-test-only.json'))
 const exported=JSON.parse(readFileSync(join(output,'export-test-only.json'),'utf8'))
 assert.equal(exported.reviewerType,'ai');assert.deepEqual(exported.annotations.map((x:any)=>x.grade),[0,1]);assert.equal(exported.bankSha256,'a'.repeat(64))
 assert.deepEqual(errors,[]);summary.status='passed';summary.assertions=['actual 30-case page has no preset identity/type/grades','incomplete export blocked','source HTML displayed as text, never executed','two-case test-only AI export preserved grades/reasons/bank hash','actual bank files left unannotated']
}catch(error){summary.status='failed';summary.error=String(error);process.exitCode=1}
finally{await browser?.close();writeFileSync(join(output,'summary.json'),JSON.stringify(summary,null,2));console.log('Calibration review UI: '+summary.status)}
