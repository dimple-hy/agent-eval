import {test,expect} from 'bun:test'
import {sanitizeData} from '../../workers/execution-worker/src/sanitize'
test('保留有限非负Token计数，同时隐藏字符串凭据及非法计数',()=>{
 expect(sanitizeData({tokens:15744,estimatedTokens:0,nested:{tokens:12,apiToken:'secret',token:12345,accessToken:'secret'},authorization:'secret'})).toEqual({tokens:15744,estimatedTokens:0,nested:{tokens:12,apiToken:'[已脱敏]',token:'[已脱敏]',accessToken:'[已脱敏]'},authorization:'[已脱敏]'})
 for(const tokens of ['secret',-1,Infinity,NaN,{value:'secret'}])expect(sanitizeData({tokens})?.tokens).toBe('[已脱敏]')
})
