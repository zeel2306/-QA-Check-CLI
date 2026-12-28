import path from 'node:path';
import type {AuditReport} from '../types/result.js';
import {uploadReportFile,type UploadOutcome} from './upload.js';

export async function runUploadCommand(args:string[]):Promise<void>{
  if(args.includes('--help')||args.includes('-h')){
    console.log('Usage: qa-check upload <report.json> [--allow-local-http]\nRequires QA_CHECK_API_URL, QA_CHECK_PROJECT_ID and QA_CHECK_TOKEN. Uploading is always explicit.');return;
  }
  const reports=args.filter(arg=>!arg.startsWith('--'));
  if(reports.length!==1||args.some(arg=>arg.startsWith('--')&&arg!=='--allow-local-http')){
    console.error('Usage: qa-check upload <report.json> [--allow-local-http]');process.exitCode=1;return;
  }
  const result=await uploadReportFile(reports[0],{allowLocalHttp:args.includes('--allow-local-http')},{log:message=>console.log(message)});
  (result.ok?console.log:console.error)(result.message);
  if(!result.ok)process.exitCode=1;
}

/** Uploading cannot change the scan's existing result/exit behavior. */
export async function finishScanUpload(input:{enabled:boolean;allowLocalHttp?:boolean;report:AuditReport;json?:boolean;output?:string},dependencies:{upload?:typeof uploadReportFile;log?:(message:string)=>void}={}):Promise<UploadOutcome|undefined>{
  if(!input.enabled||process.exitCode===130)return;
  const previous=process.exitCode,log=dependencies.log??console.log;
  try{
    if(input.json===false){log('Upload skipped: this scan disabled the JSON report. Enable JSON or explicitly upload an existing report.');return;}
    const file=path.resolve(input.report.projectPath,input.output??'reports','report.json');
    const result=await (dependencies.upload??uploadReportFile)(file,{allowLocalHttp:input.allowLocalHttp,newScan:true,expectedReport:input.report,projectDir:input.report.projectPath},{log});
    log(result.message);return result;
  }catch{log('Upload failed safely. The local scan result and exit behavior were preserved.');return;}
  finally{process.exitCode=previous;}
}
