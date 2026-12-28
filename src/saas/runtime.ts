import {readFile,lstat} from 'node:fs/promises';
import path from 'node:path';
import {windowsCredentialReader} from '../runtime/windows-vault.js';
import {UploadProblem,isUuid} from './contract.js';
export async function readUploadRuntime(deps:{read?:()=>Promise<string|undefined>;readVault?:(target:string)=>Promise<unknown>;platform?:NodeJS.Platform;projectDir?:string}={}):Promise<Readonly<Record<string,string|undefined>>|undefined>{
  try{
    const text=await(deps.read??(async()=>{const file=path.resolve(deps.projectDir??process.cwd(),'.qa-check-upload-runtime.json');try{const s=await lstat(file);if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||s.size>4096)throw Error();return await readFile(file,'utf8');}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return undefined;throw e;}}))();
    if(text===undefined)return undefined;const p=JSON.parse(text);
    if(!p||Object.keys(p).sort().join(',')!=='apiUrl,projectId,provider'||p.provider!=='windows-credential-manager'||!isUuid(p.projectId)||typeof p.apiUrl!=='string'||(deps.platform??process.platform)!=='win32')throw Error();
    const url=new URL(p.apiUrl);if(url.username||url.password||url.search||url.hash||!['https:','http:'].includes(url.protocol)||!['/','/api/v1','/api/v1/','/api/v1/runs'].includes(url.pathname))throw Error();
    if(url.protocol==='http:'&&!['localhost','127.0.0.1','[::1]'].includes(url.hostname))throw Error();
    const target='QA-Check/Stage5C/CLI/Project/'+p.projectId;
    const value=await(deps.readVault??(target=>windowsCredentialReader(target)()))(target);
    if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(',')!=='apiOrigin,projectId,token'||(value as {apiOrigin:string}).apiOrigin!==url.origin||(value as {projectId:string}).projectId!==p.projectId||typeof (value as {token:unknown}).token!=='string'||!/^qac_[A-Za-z0-9_-]{43}$/.test((value as {token:string}).token))throw Error();
    // Plain function input, never an assignment/export to process.env.
    return {QA_CHECK_API_URL:p.apiUrl,QA_CHECK_PROJECT_ID:p.projectId,QA_CHECK_TOKEN:(value as {token:string}).token};
  }catch{throw new UploadProblem('CONFIGURATION','Secure upload configuration is unavailable. Check the selected local profile and credential entry.');}
}
