import {readUploadRuntime} from './runtime.js';
import fs from 'node:fs/promises';
import {UploadProblem,isUuid} from './contract.js';
import {prepareUpload,type UploadConfiguration} from './upload-state.js';

export type UploadOutcome={ok:boolean;message:string;code:string};
export type UploadDependencies={fetch?:typeof fetch;sleep?:(ms:number)=>Promise<void>;log?:(message:string)=>void;env?:Readonly<Record<string,string|undefined>>;cliVersion?:string;readRuntime?:()=>Promise<Readonly<Record<string,string|undefined>>|undefined>};

export function readUploadConfiguration(env:Readonly<Record<string,string|undefined>>,allowLocalHttp=false):UploadConfiguration{
  if(!env.QA_CHECK_API_URL||!env.QA_CHECK_PROJECT_ID||!env.QA_CHECK_TOKEN)
    throw new UploadProblem('CONFIGURATION','Set QA_CHECK_API_URL, QA_CHECK_PROJECT_ID and QA_CHECK_TOKEN before explicitly uploading.');
  let url:URL;
  try{url=new URL(env.QA_CHECK_API_URL);}catch{throw new UploadProblem('CONFIGURATION','QA_CHECK_API_URL must be an HTTPS SaaS origin or ingestion API URL.');}
  const loopback=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
  if(url.username||url.password||url.search||url.hash||!['/','/api/v1','/api/v1/','/api/v1/runs'].includes(url.pathname))
    throw new UploadProblem('CONFIGURATION','Use an API origin or /api/v1/runs URL without credentials, queries or fragments.');
  if(url.protocol!=='https:'&&!(url.protocol==='http:'&&allowLocalHttp&&loopback))
    throw new UploadProblem('TRANSPORT','HTTPS is required. Only local development loopback HTTP is allowed with --allow-local-http.');
  if(!isUuid(env.QA_CHECK_PROJECT_ID)||!/^qac_[A-Za-z0-9_-]{43}$/.test(env.QA_CHECK_TOKEN))
    throw new UploadProblem('CONFIGURATION','Check QA_CHECK_PROJECT_ID (UUID) and QA_CHECK_TOKEN (project token). Values are not logged.');
  url.pathname='/api/v1/runs';
  return {endpoint:url.href,projectId:env.QA_CHECK_PROJECT_ID,token:env.QA_CHECK_TOKEN};
}

async function readReply(response:Response):Promise<Record<string,unknown>>{
  if(!response.body)return {};
  const reader=response.body.getReader();let size=0;const parts:Uint8Array[]=[];
  try{
    while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>65536)throw new UploadProblem('RESPONSE','The API response was too large. Retry the saved upload after checking the service.');parts.push(value);}
    const raw=JSON.parse(Buffer.concat(parts).toString('utf8'));
    return raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};
  }catch(error){if(error instanceof UploadProblem)throw error;return {};}
  finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}

function responseProblem(status:number,reply:Record<string,unknown>):UploadProblem{
  const error=reply.error&&typeof reply.error==='object'?reply.error as Record<string,unknown>:{};
  switch(status){
    case 401:return new UploadProblem('AUTHENTICATION','Upload authentication failed. Check or replace the project token.');
    case 403:return new UploadProblem('AUTHORIZATION','The credential cannot upload to this project. Check project access and token scope.');
    case 404:return new UploadProblem('PROJECT','The API or authorized project was not found. Check the API URL and project ID.');
    case 409:return new UploadProblem('CONFLICT','This upload identity already has different content. Keep the retry metadata and investigate the conflict; do not repeatedly resend changed content.');
    case 413:return new UploadProblem('PAYLOAD_TOO_LARGE','The API rejected the payload size. The local report is unchanged; findings were not truncated.');
    case 400:case 422:return new UploadProblem('VALIDATION','The API rejected the upload contract or evidence. Check CLI/server compatibility and the local report.');
    case 429:return error.code==='RUN_LIMIT'?new UploadProblem('QUOTA','The project organization has reached its plan run quota. Review the plan or retry after quota renewal.'):new UploadProblem('RATE_LIMIT','The API rate limit was reached. Retry the saved upload later.',true);
    default:return new UploadProblem('SERVICE','The upload service is unavailable or returned an unexpected response. Retry the saved upload later.',status>=500);
  }
}

/** Explicit entry point only. Never log server text, fetch exceptions, URLs or credentials. */
export async function uploadReportFile(reportPath:string,options:{allowLocalHttp?:boolean;newScan?:boolean;expectedReport?:unknown;projectDir?:string}={},dependencies:UploadDependencies={}):Promise<UploadOutcome>{
  try{
    const config=readUploadConfiguration(dependencies.env??await (dependencies.readRuntime?dependencies.readRuntime():readUploadRuntime({projectDir:options.projectDir}))??process.env,options.allowLocalHttp);
    const cliVersion=dependencies.cliVersion??JSON.parse(await fs.readFile(new URL('../../package.json',import.meta.url),'utf8')).version as string;
    const prepared=await prepareUpload(reportPath,config,cliVersion,options);
    const send=dependencies.fetch??fetch,sleep=dependencies.sleep??(ms=>new Promise(resolve=>setTimeout(resolve,ms)));
    for(let attempt=0;attempt<3;attempt++){
      try{
        let response:Response;
        try{response=await send(config.endpoint,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${config.token}`},body:prepared.body,redirect:'manual',signal:AbortSignal.timeout(15_000)});}
        catch{throw new UploadProblem('NETWORK','Upload could not reach the API within its timeout. Retry the saved upload when the service is available.',true);}
        if(response.status>=300&&response.status<400||response.redirected||response.url&&response.url!==config.endpoint){
          await response.body?.cancel().catch(()=>{});
          throw new UploadProblem('REDIRECT','Upload redirects are refused to protect credentials. Configure the final HTTPS API URL directly.');
        }
        const reply=await readReply(response);
        if(response.status!==200&&response.status!==202)throw responseProblem(response.status,reply);
        if(!isUuid(reply.runId)||!['QUEUED','PROCESSING','COMPLETE','FAILED'].includes(String(reply.processingStatus))||reply.dashboardUrl!==`/dashboard/test-runs/${reply.runId}`)
          throw new UploadProblem('RESPONSE','The API returned an invalid acknowledgement. Retry the same saved upload after checking server compatibility.');
        return {ok:true,code:response.status===202?'QUEUED':'EXISTS',message:response.status===202?
          `Upload accepted and queued (run ${reply.runId}). Processing completion has not been verified.`:
          `Identical upload already exists (run ${reply.runId}; processing status ${reply.processingStatus}). No new upload was created.`};
      }catch(error){
        if(!(error instanceof UploadProblem)||!error.retryable||attempt===2)throw error;
        dependencies.log?.('Upload temporarily unavailable; retrying the same frozen payload.');
        await sleep((attempt+1)*1000);
      }
    }
    throw new UploadProblem('SERVICE','Upload did not receive an acknowledgement. Retry the saved upload later.');
  }catch(error){
    return error instanceof UploadProblem?{ok:false,code:error.code,message:error.message}:{ok:false,code:'UPLOAD_FAILED',message:'Upload failed safely. The local report was kept. Check configuration, file permissions and service availability before retrying.'};
  }
}
