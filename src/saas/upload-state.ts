import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {MAX_UPLOAD_BYTES,UploadProblem,projectReport,serializeEnvelope,validateFrozenEnvelope,type UploadEnvelope} from './contract.js';

export type UploadConfiguration={endpoint:string;projectId:string;token:string};
type RetryState={stateVersion:1;endpoint:string;projectId:string;reportDigest:string;bodyDigest:string;body:string};
export type PreparedUpload={body:string;envelope:UploadEnvelope;reused:boolean};
export const digest=(value:string|Buffer)=>createHash('sha256').update(value).digest('hex');
export const retryStatePath=(reportPath:string)=>path.join(path.dirname(reportPath),`.${path.basename(reportPath)}.qa-check-upload.json`);
const MAX_REPORT_BYTES=64*1024*1024;
const MAX_STATE_BYTES=8*1024*1024;
const stateProblem=()=>new UploadProblem('RETRY_STATE_INVALID','Upload retry metadata is invalid or unsafe. Inspect or move the sidecar before retrying; its identity was not silently replaced.');

async function regularFile(file:string,max:number){
  const stat=await fs.lstat(file);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||stat.size>max)throw stateProblem();
  return stat;
}
async function readState(file:string,token:string):Promise<RetryState|null>{
  try{await regularFile(file,MAX_STATE_BYTES);}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return null;throw stateProblem();}
  try{
    const state=JSON.parse(await fs.readFile(file,'utf8')) as RetryState;
    if(!state||typeof state!=='object'||Object.keys(state).sort().join(',')!=='body,bodyDigest,endpoint,projectId,reportDigest,stateVersion'||
      state.stateVersion!==1||typeof state.endpoint!=='string'||typeof state.projectId!=='string'||typeof state.body!=='string'||
      !/^[a-f0-9]{64}$/.test(state.reportDigest)||state.bodyDigest!==digest(state.body)||Buffer.byteLength(state.body)>MAX_UPLOAD_BYTES)throw stateProblem();
    const parsed=validateFrozenEnvelope(JSON.parse(state.body),token);
    if(parsed.projectId!==state.projectId)throw stateProblem();
    // Strict parsing must not quietly add/drop any part of the frozen envelope.
    if(JSON.stringify(parsed)!==state.body)throw stateProblem();
    return state;
  }catch{throw stateProblem();}
}

/** Disk state contains only a sanitized projection, never a token or raw report. */
export async function prepareUpload(reportPath:string,config:UploadConfiguration,cliVersion:string,options:{newScan?:boolean;expectedReport?:unknown}={}):Promise<PreparedUpload>{
  let resolved:string;
  try{resolved=await fs.realpath(reportPath);await regularFile(resolved,MAX_REPORT_BYTES);}
  catch{throw new UploadProblem('REPORT_UNREADABLE','The JSON report could not be read safely. Check that it exists and is at most 64 MiB.');}
  const sidecar=retryStatePath(resolved),lockPath=sidecar+'.lock';
  let lock:Awaited<ReturnType<typeof fs.open>>;
  try{lock=await fs.open(lockPath,'wx',0o600);}
  catch{throw new UploadProblem('UPLOAD_BUSY','Upload preparation is locked or its folder is not writable. Retry after other upload processes finish; inspect a leftover sidecar lock after a crashed process.');}
  const ownedLock=await lock.stat();
  let temporary:string|undefined;
  try{
    const before=await regularFile(resolved,MAX_REPORT_BYTES);
    const bytes=await fs.readFile(resolved);
    const after=await fs.lstat(resolved);
    if(before.ino!==after.ino||before.size!==after.size||before.mtimeMs!==after.mtimeMs)throw new UploadProblem('REPORT_CHANGED','The report changed during upload preparation. Retry the captured report when scanning has finished.');
    const reportDigest=digest(bytes);
    if(options.expectedReport!==undefined&&reportDigest!==digest(JSON.stringify(options.expectedReport,null,2)))throw new UploadProblem('REPORT_CHANGED','The JSON file does not match this scan. The local scan was kept and nothing was uploaded.');
    const existing=await readState(sidecar,config.token);
    if(existing&&!options.newScan&&existing.endpoint===config.endpoint&&existing.projectId===config.projectId&&existing.reportDigest===reportDigest){
      return {body:existing.body,envelope:validateFrozenEnvelope(JSON.parse(existing.body),config.token),reused:true};
    }
    let raw:unknown;
    try{raw=JSON.parse(bytes.toString('utf8'));}catch{throw new UploadProblem('REPORT_INVALID','The report is not valid JSON. No report content was sent.');}
    const envelope:UploadEnvelope={uploadContractVersion:1,projectId:config.projectId,clientRunId:randomUUID(),cliVersion,report:projectReport(raw,config.token)};
    validateFrozenEnvelope(envelope,config.token);
    const body=serializeEnvelope(envelope);
    const state:RetryState={stateVersion:1,endpoint:config.endpoint,projectId:config.projectId,reportDigest,bodyDigest:digest(body),body};
    temporary=sidecar+'.'+randomUUID()+'.tmp';
    const output=await fs.open(temporary,'wx',0o600);
    try{await output.writeFile(JSON.stringify(state,null,2),'utf8');await output.sync();}finally{await output.close();}
    // The preparation lock serializes uploader writers. Refuse symlink/hardlink
    // sidecars rather than overwriting an unrelated file through a link.
    try{await regularFile(sidecar,MAX_STATE_BYTES);}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw stateProblem();}
    await fs.rename(temporary,sidecar);temporary=undefined;
    return {body,envelope,reused:false};
  }finally{
    if(temporary)await fs.unlink(temporary).catch(()=>{});
    await lock.close();
    try{const current=await fs.lstat(lockPath);if(current.isFile()&&!current.isSymbolicLink()&&current.ino===ownedLock.ino&&current.dev===ownedLock.dev)await fs.unlink(lockPath);}catch{/* Keep a replacement or externally changed lock untouched. */}
  }
}
