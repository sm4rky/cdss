import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAssessmentHistoryQuery, assessmentHistorySearch } from '@/lib/assessment-history-query.ts';
const id='66122e75-2bc8-4377-a782-df7600a11013';
test('history whitelists non-search filters, normalizes defaults and preserves false',()=>{
 const parsed=parseAssessmentHistoryQuery(new URLSearchParams(`calculatorId=${id}&hasFeedback=false&sortBy=score&sortDirection=asc&page=2&pageSize=20&search=ignored&sortOrder=desc&unknown=x`));assert.equal(parsed.success,true);
 assert.deepEqual(parsed.data,{calculatorId:id,hasFeedback:'false',sortBy:'score',sortDirection:'asc',page:2,pageSize:20});
 const params=assessmentHistorySearch({...parsed.data,search:'never sent'});assert.equal(params.has('search'),false);assert.equal(params.has('sortOrder'),false);assert.equal(params.get('hasFeedback'),'false');assert.deepEqual(parseAssessmentHistoryQuery(params).data,parsed.data);
});
test('invalid dates, IDs, booleans and pagination fail before transport',()=>{
 for(const query of ['from=2026-02-30','from=2026-03-02&to=2026-03-01','page=1.5','page=Infinity','pageSize=101','hasFeedback=0','hasFeedback=False','modelVersionId=bad','sortBy=name','sortDirection=up'])assert.equal(parseAssessmentHistoryQuery(new URLSearchParams(query)).success,false,query);
 assert.equal(parseAssessmentHistoryQuery(new URLSearchParams('from=2024-02-29&to=2024-02-29')).success,true);
 assert.deepEqual(parseAssessmentHistoryQuery(new URLSearchParams()).data,{page:1,pageSize:10,sortBy:'createdAt',sortDirection:'desc'});
});
