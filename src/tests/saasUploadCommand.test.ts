import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));

test('actual CLI dispatch: ordinary scan, opt-in scan, nonfatal failure, explicit command and help',async()=>{
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'qa-upload-command-'));
  try{
    const loader=path.join(directory,'loader.mjs'),preload=path.join(directory,'preload.mjs'),capture=path.join(directory,'capture.json');
    const report={version:2,projectPath:directory,framework:'React',pipeline:'React',checksExecuted:['Build'],checksSkipped:[],startedAt:'2026-11-01T10:00:00.000Z',finishedAt:'2026-11-01T10:01:00.000Z',duration:60000,overallScore:0,routes:['/'],results:[{name:'Build',status:'FAIL',score:0,duration:100,issues:[]}]};
    // Replace only the engine in this subprocess. No real scan or SaaS service is exercised.
    const engine=`import fs from 'node:fs/promises';import path from 'node:path';export async function runQaEngine(p,o){if(process.env.GUARD_ENGINE)throw Error('Engine must not load');const report=${JSON.stringify(report)};await fs.mkdir(path.join(p,o.output),{recursive:true});await fs.writeFile(path.join(p,o.output,'report.json'),JSON.stringify(report,null,2));return report;}`;
    await fs.writeFile(loader,`export async function load(url,context,next){if(url.endsWith('/core/engine.js'))return {format:'module',shortCircuit:true,source:${JSON.stringify(engine)}};return next(url,context);}`);
    await fs.writeFile(preload,`import fs from 'node:fs/promises';globalThis.fetch=async(url,init)=>{await fs.writeFile(${JSON.stringify(capture)},JSON.stringify({url,body:init.body,redirect:init.redirect}));if(process.env.MOCK_FAILURE)throw Error(process.env.QA_CHECK_TOKEN);const runId='613be5cd-ea70-4da7-9b05-3dce794b896a';return new Response(JSON.stringify({runId,processingStatus:'QUEUED',dashboardUrl:'/dashboard/test-runs/'+runId}),{status:202});};`);
    const token='qac_'+'s'.repeat(43);
    await fs.writeFile(path.join(directory,'qa-check.config.json'),JSON.stringify({upload:true}));
    const run=(args:string[],extra:NodeJS.ProcessEnv={})=>spawnSync(process.execPath,['--loader',pathToFileURL(loader).href,'--import',pathToFileURL(preload).href,path.join(root,'dist/index.js'),...args],{cwd:directory,encoding:'utf8',timeout:30_000,env:{...process.env,NODE_OPTIONS:'',QA_CHECK_API_URL:'https://qa.example.test',QA_CHECK_PROJECT_ID:'613be5cd-ea70-4da7-9b05-3dce794b896a',QA_CHECK_TOKEN:token,...extra}});
    const normal=run([directory,'--ci']);assert.equal(normal.status,2,normal.stderr);await assert.rejects(fs.stat(capture));
    const optIn=run([directory,'--ci','--upload']);assert.equal(optIn.status,2,optIn.stderr);assert.match(optIn.stdout,/accepted and queued/);const sent=JSON.parse(await fs.readFile(capture,'utf8'));assert.equal(sent.redirect,'manual');assert.equal(JSON.parse(sent.body).uploadContractVersion,1);assert.ok(!sent.body.includes(token));
    const failure=run([directory,'--ci','--upload'],{MOCK_FAILURE:'1'});assert.equal(failure.status,2,failure.stderr);assert.match(failure.stdout,/could not reach/);assert.ok(!(failure.stdout+failure.stderr).includes(token));
    const explicit=run(['upload',path.join(directory,'reports/report.json')],{GUARD_ENGINE:'1'});assert.equal(explicit.status,0,explicit.stderr);assert.match(explicit.stdout,/accepted and queued/);
    const missing=run(['upload',path.join(directory,'reports/report.json')],{QA_CHECK_TOKEN:''});assert.equal(missing.status,1);assert.match(missing.stderr,/Set QA_CHECK_API_URL/);
    const help=run(['--help']);assert.equal(help.status,0);assert.match(help.stdout,/--upload/);assert.match(help.stdout,/QA_CHECK_TOKEN/);
  }finally{await fs.rm(directory,{recursive:true,force:true});}
});
