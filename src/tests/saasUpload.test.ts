import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {MAX_UPLOAD_BYTES,projectReport,serializeEnvelope,validateFrozenEnvelope,type UploadEnvelope} from '../saas/contract.js';
import {prepareUpload,retryStatePath} from '../saas/upload-state.js';
import {readUploadConfiguration,uploadReportFile} from '../saas/upload.js';
import {finishScanUpload} from '../saas/cli.js';
import type {AuditReport} from '../types/result.js';
import {isProjectSourceFile} from '../utils/sourcePolicy.js';

// Synthetic credentials; never read developer credentials or contact a real API.
const env={QA_CHECK_API_URL:'https://qa.example.test',QA_CHECK_PROJECT_ID:randomUUID(),QA_CHECK_TOKEN:'qac_'+'x'.repeat(43)};
const config=readUploadConfiguration(env);
const raw=()=>({version:2,projectPath:'C:\\synthetic\\app',framework:'React',pipeline:'React',checksExecuted:['SEO'],checksSkipped:[],startedAt:'2026-11-01T10:00:00.000Z',finishedAt:'2026-11-01T10:01:00.000Z',duration:60000,overallScore:89,routes:['/'],results:[{name:'SEO',status:'PASS',score:89,duration:100,issues:[]}]});
const envelope=():UploadEnvelope=>({uploadContractVersion:1,projectId:env.QA_CHECK_PROJECT_ID,clientRunId:randomUUID(),cliVersion:'2.0.0',report:projectReport(raw())});
async function temporary(run:(file:string)=>Promise<void>){const directory=await fs.mkdtemp(path.join(os.tmpdir(),'qa-uploader-'));try{const file=path.join(directory,'report.json');await fs.writeFile(file,JSON.stringify(raw(),null,2));await run(file);}finally{await fs.rm(directory,{recursive:true,force:true});}}
const ack=(status=202)=>new Response(JSON.stringify({runId:env.QA_CHECK_PROJECT_ID,processingStatus:'QUEUED',dashboardUrl:`/dashboard/test-runs/${env.QA_CHECK_PROJECT_ID}`}),{status});
const fake=(run:(input:Parameters<typeof fetch>[0],init?:RequestInit)=>Promise<Response>)=>run as typeof fetch;

test('generated retry artifacts are excluded from static scans in custom output folders',()=>{
  for(const suffix of ['', '.lock', '.uuid.tmp'])assert.equal(isProjectSourceFile('custom/.report.json.qa-check-upload.json'+suffix),false);
  assert.equal(isProjectSourceFile('src/component.ts'),true);
});

test('ordinary scans never invoke uploader; no-json and interrupted scans do not upload',async()=>{
  let calls=0;const report=raw() as AuditReport;const upload=async()=>{calls++;return {ok:true,code:'QUEUED',message:'queued'};};
  await finishScanUpload({enabled:false,report},{upload});
  await finishScanUpload({enabled:true,json:false,report},{upload,log:()=>{}});
  const before=process.exitCode;try{process.exitCode=130;await finishScanUpload({enabled:true,report},{upload});}finally{process.exitCode=before;}
  assert.equal(calls,0);
});
test('scan upload opt-in preserves the local report and existing exit code even on thrown failure',async()=>{
  const report=raw() as AuditReport,original=JSON.stringify(report),previous=process.exitCode;let calls=0;
  try{process.exitCode=2;await finishScanUpload({enabled:true,report},{upload:async()=>{calls++;process.exitCode=1;throw Error(env.QA_CHECK_TOKEN);},log:message=>assert.ok(!message.includes(env.QA_CHECK_TOKEN))});assert.equal(process.exitCode,2);}finally{process.exitCode=previous;}
  assert.equal(calls,1);assert.equal(JSON.stringify(report),original);
});
test('missing configuration never reads or sends a report',async()=>{
  let called=false;const result=await uploadReportFile('missing',{},{env:{},fetch:fake(async()=>{called=true;return ack();})});assert.equal(result.code,'CONFIGURATION');assert.equal(called,false);
});
test('transport configuration enforces HTTPS and explicit literal loopback exception',()=>{
  for(const url of ['http://localhost:3000','http://127.0.0.1:3000','http://[::1]:3000']){
    assert.throws(()=>readUploadConfiguration({...env,QA_CHECK_API_URL:url}));assert.match(readUploadConfiguration({...env,QA_CHECK_API_URL:url},true).endpoint,/\/api\/v1\/runs$/);
  }
  for(const url of ['http://example.test','http://localhost.example.test','https://user:password@example.test','https://example.test/?token=x','https://example.test/#x','https://example.test/unexpected','ftp://localhost'])assert.throws(()=>readUploadConfiguration({...env,QA_CHECK_API_URL:url},true));
  assert.equal(readUploadConfiguration({...env,QA_CHECK_API_URL:'https://qa.example.test/api/v1/runs'}).endpoint,config.endpoint);
});
test('projection preserves all nine statuses, absent/null scores and evidence without modifying input',()=>{
  const source={...raw(),results:['PASS','FAIL','WARNING','SKIPPED','ERROR','NOT_APPLICABLE','PARTIAL','TIMEOUT','BLOCKED'].map((status,index)=>({name:'check'+index,status,duration:1,...(index===1?{}:{score:index===0?89:null}),issues:[]})),coverage:{applicableScanners:8,executedSuccessfully:3,skipped:1,errors:1,notApplicable:1,partial:1,timedOut:1,blocked:1,coveragePercent:37.5},scoreEvidence:{status:'PROVISIONAL',observedScore:89,missingScanners:['check3']},currentQualityGate:{passed:false,status:'INCOMPLETE',reasons:['Partial scope'],failingChecks:['check1']}};
  const before=JSON.stringify(source),projected=projectReport(source);
  assert.deepEqual(projected.results.map(r=>r.status),source.results.map(r=>r.status));assert.equal(projected.results[3].score,null);assert.ok(!Object.hasOwn(projected.results[1],'score'));assert.deepEqual(projected.coverage,source.coverage);assert.deepEqual(projected.scoreEvidence,source.scoreEvidence);assert.deepEqual(projected.currentQualityGate,source.currentQualityGate);assert.equal(JSON.stringify(source),before);
});
test('privacy allowlist excludes raw fields and sanitizes diagnostics, paths and credential URLs',()=>{
  const source={...raw(),userId:'private-user',organizationId:'private-org',runtime:{environment:'secret-env'},source:'private-source',baseUrl:'https://private.example',results:[{name:'SEO',status:'PASS',score:89,duration:1,data:{source:'private-nested'},issues:[{code:'test',title:'Review',message:`Bearer ${env.QA_CHECK_TOKEN} API_KEY=synthetic C:\\Users\\synthetic\\.env`,severity:'warning',file:'C:\\synthetic\\app\\src\\index.ts',url:'https://user:password@example.test/about?token=synthetic#secret',suggestion:{shortFix:'Use accessible labels',patch:'private-patch'},source:'private-source'}]}]};
  const projected=projectReport(source,env.QA_CHECK_TOKEN),body=JSON.stringify(projected);
  for(const value of ['private-user','private-org','secret-env','private-source','private-nested','private-patch',env.QA_CHECK_TOKEN,'API_KEY','C:\\Users','user:password','?token'])assert.ok(!body.includes(value),value);
  assert.equal(projected.results[0].issues[0].file,'src/index.ts');assert.equal(projected.results[0].issues[0].url,'/about');
  const unsafe={...source,results:[{...source.results[0],issues:[{...source.results[0].issues[0],file:'C:\\outside\\secret.ts'}]}]};assert.ok(!Object.hasOwn(projectReport(unsafe).results[0].issues[0],'file'));
  assert.throws(()=>validateFrozenEnvelope({...envelope(),userId:'forbidden'}));
});
test('payload limit counts full UTF-8 bytes; findings are never truncated',()=>{
  const value=envelope();value.report.results[0].issues=Array.from({length:500},()=>({code:'synthetic',title:'é'.repeat(900),message:'é'.repeat(1900),severity:'warning' as const}));assert.throws(()=>serializeEnvelope(value),/2 MiB/);assert.equal(value.report.results[0].issues.length,500);assert.ok(Buffer.byteLength(JSON.stringify(value))>MAX_UPLOAD_BYTES);
  value.report.results[0].issues=Array.from({length:501},()=>({code:'x',title:'x',message:'x',severity:'warning' as const}));assert.throws(()=>projectReport(value.report));
});
test('oversized and unsupported reports fail before HTTP or retry-state persistence',async()=>temporary(async file=>{
  const report=raw();report.results[0].issues=Array.from({length:500},()=>({code:'x',title:'é'.repeat(900),message:'é'.repeat(1900),severity:'warning'})) as never[];
  await fs.writeFile(file,JSON.stringify(report));let calls=0;const send=fake(async()=>{calls++;return ack();});
  assert.equal((await uploadReportFile(file,{},{env,fetch:send})).code,'PAYLOAD_TOO_LARGE');await assert.rejects(fs.stat(retryStatePath(file)));
  await fs.writeFile(file,JSON.stringify({...raw(),version:1}));assert.equal((await uploadReportFile(file,{},{env,fetch:send})).code,'REPORT_INVALID');assert.equal(calls,0);
}));
test('exact 2 MiB UTF-8 envelope is accepted and one additional byte is rejected',()=>{
  const value=envelope();value.report.results[0].issues=Array.from({length:500},()=>({code:'x',title:'t'.repeat(1000),message:'m'.repeat(2000),severity:'warning' as const}));
  let additional=MAX_UPLOAD_BYTES-Buffer.byteLength(JSON.stringify(value));assert.ok(additional>0&&additional<1_000_000);
  for(const issue of value.report.results[0].issues){const count=Math.min(additional,2000);issue.message='é'.repeat(count)+'m'.repeat(2000-count);additional-=count;}
  assert.equal(additional,0);assert.equal(Buffer.byteLength(serializeEnvelope(value)),MAX_UPLOAD_BYTES);
  const last=value.report.results[0].issues.at(-1)!;last.message=last.message.replace('m','é');assert.throws(()=>serializeEnvelope(value),/2 MiB/);
});
test('encoded diagnostics and source snippets are removed; encoded unsafe routes fail closed',()=>{
  for(const message of ['Bearer%20SYNTHETIC_ONLY','%70assword%3DSYNTHETIC_ONLY','const secretValue = 1;','```js\nexample()\n```','<script>example()</script>']){
    const report=raw();Object.assign(report.results[0],{message});assert.equal(projectReport(report).results[0].message,'[Diagnostic omitted for privacy]');
  }
  for(const route of ['/a/%2e%2e/private','/%2fexample.test/a','/a%3fkey%3dx','/%68ome/synthetic/a'])assert.throws(()=>projectReport({...raw(),routes:[route]}));
});
test('retry state freezes identical bytes/identity across CLI versions and token rotation; fresh scans get new IDs',async()=>temporary(async file=>{
  const first=await prepareUpload(file,config,'2.0.0');const retry=await prepareUpload(file,{...config,token:'qac_'+'y'.repeat(43)},'2.1.0');assert.equal(first.body,retry.body);assert.equal(retry.reused,true);
  assert.ok(!(await fs.readFile(retryStatePath(file),'utf8')).includes(env.QA_CHECK_TOKEN));
  const fresh=await prepareUpload(file,config,'2.0.0',{newScan:true});assert.notEqual(fresh.envelope.clientRunId,first.envelope.clientRunId);
  await fs.writeFile(file,JSON.stringify({...raw(),overallScore:90},null,2));const changed=await prepareUpload(file,config,'2.0.0');assert.notEqual(changed.envelope.clientRunId,fresh.envelope.clientRunId);
}));
test('corrupt sidecars, occupied preparation locks and stale scan reports fail closed',async()=>temporary(async file=>{
  await prepareUpload(file,config,'2.0.0');await fs.writeFile(retryStatePath(file),'{}');await assert.rejects(prepareUpload(file,config,'2.0.0'),/metadata/);
  await fs.unlink(retryStatePath(file));await fs.writeFile(retryStatePath(file)+'.lock','');await assert.rejects(prepareUpload(file,config,'2.0.0'),/locked/);await fs.unlink(retryStatePath(file)+'.lock');
  await assert.rejects(prepareUpload(file,config,'2.0.0',{expectedReport:{...raw(),overallScore:0}}),/does not match/);
}));
for(const [status,code]of [[200,'EXISTS'],[202,'QUEUED'],[409,'CONFLICT'],[401,'AUTHENTICATION'],[403,'AUTHORIZATION'],[404,'PROJECT'],[413,'PAYLOAD_TOO_LARGE'],[422,'VALIDATION'],[429,'QUOTA']] as const)test(`HTTP ${status} produces ${code} without leaking server text`,async()=>temporary(async file=>{
  const result=await uploadReportFile(file,{},{env,fetch:fake(async(_url,init)=>{assert.equal(init?.redirect,'manual');assert.equal((init?.headers as Record<string,string>).Authorization,`Bearer ${env.QA_CHECK_TOKEN}`);assert.equal(JSON.parse(String(init?.body)).uploadContractVersion,1);return status===200||status===202?ack(status):new Response(JSON.stringify({error:{code:'RUN_LIMIT',message:env.QA_CHECK_TOKEN}}),{status});})});assert.equal(result.code,code);assert.ok(!result.message.includes(env.QA_CHECK_TOKEN));assert.equal(result.ok,status===200||status===202);if(status===202)assert.match(result.message,/completion has not been verified/);
}));
test('redirects are refused without forwarding credentials or logging Location',async()=>temporary(async file=>{
  let calls=0;const result=await uploadReportFile(file,{},{env,fetch:fake(async()=>{calls++;return new Response('',{status:307,headers:{Location:`https://user:${env.QA_CHECK_TOKEN}@elsewhere.test`}});})});assert.equal(result.code,'REDIRECT');assert.equal(calls,1);assert.ok(!result.message.includes(env.QA_CHECK_TOKEN));
}));
test('network retries are bounded and reuse exact frozen body; errors are redacted',async()=>temporary(async file=>{
  const bodies:string[]=[],logs:string[]=[],delays:number[]=[];const result=await uploadReportFile(file,{},{env,fetch:fake(async(_url,init)=>{bodies.push(String(init?.body));throw Error(env.QA_CHECK_TOKEN);}),sleep:async ms=>{delays.push(ms);},log:message=>logs.push(message)});
  assert.equal(result.code,'NETWORK');assert.equal(bodies.length,3);assert.equal(new Set(bodies).size,1);assert.deepEqual(delays,[1000,2000]);assert.ok(!JSON.stringify([result,logs]).includes(env.QA_CHECK_TOKEN));
}));
test('rate limits retry, malformed success acknowledgements fail, service recovery succeeds',async()=>temporary(async file=>{
  let calls=0;const result=await uploadReportFile(file,{},{env,sleep:async()=>{},fetch:fake(async()=>++calls===1?new Response('{"code":"RATE_LIMITED"}',{status:429}):ack())});assert.equal(result.code,'QUEUED');assert.equal(calls,2);
  const invalid=await uploadReportFile(file,{},{env,fetch:fake(async()=>new Response('{}',{status:200}))});assert.equal(invalid.code,'RESPONSE');
}));
test('service failures retry; validation errors and oversized responses do not',async()=>temporary(async file=>{
  let calls=0;const recover=await uploadReportFile(file,{},{env,sleep:async()=>{},fetch:fake(async()=>++calls<3?new Response('',{status:503}):ack(200))});assert.equal(recover.code,'EXISTS');assert.equal(calls,3);
  calls=0;const invalid=await uploadReportFile(file,{},{env,fetch:fake(async()=>{calls++;return new Response('',{status:400});})});assert.equal(invalid.code,'VALIDATION');assert.equal(calls,1);
  const huge=await uploadReportFile(file,{},{env,fetch:fake(async()=>new Response('x'.repeat(65537),{status:200}))});assert.equal(huge.code,'RESPONSE');
}));
