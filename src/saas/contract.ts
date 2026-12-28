import path from 'node:path';
import type {AuditReport,CheckResult,CheckStatus} from '../types/result.js';

export const MAX_UPLOAD_BYTES=2*1024*1024;
export class UploadProblem extends Error {
  constructor(readonly code:string,message:string,readonly retryable=false){super(message);}
}
type Issue={code:string;category?:string;status?:CheckStatus;title:string;message:string;severity:'info'|'warning'|'error'|'critical';url?:string;file?:string;line?:number;column?:number;selector?:string;suggestion?:{shortFix?:string}};
type Result=Pick<CheckResult,'name'|'status'|'score'|'duration'|'message'|'startedAt'|'finishedAt'|'skipReason'|'errorReason'|'pagesAttempted'|'pagesCompleted'|'pagesDiscovered'|'pageSummary'|'routeAudits'> & {category?:string;metadata?:{incompleteScope?:boolean;scopeKey?:string};issues:Issue[]};
export type UploadReport=Pick<AuditReport,'version'|'framework'|'pipeline'|'language'|'packageManager'|'buildTool'|'checksExecuted'|'checksSkipped'|'checksNotApplicable'|'startedAt'|'finishedAt'|'duration'|'overallScore'|'routes'|'coverage'|'currentQualityGate'|'scoreEvidence'|'rawObservations'|'uniqueDefects'> & {results:Result[]};
export type UploadEnvelope={uploadContractVersion:1;projectId:string;clientRunId:string;cliVersion:string;branch?:string;commit?:string;environment?:'Development'|'Staging'|'Production';report:UploadReport};
export const isUuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v);

const bad=():never=>{throw new UploadProblem('REPORT_INVALID','The report cannot be represented safely by upload contract v1. Keep the local report and review its format and field limits.');};
type Context={strict:boolean;token?:string;root?:string};
type Rule={parse:(v:unknown,c:Context)=>unknown;optional?:boolean;fallback?:()=>unknown};
const optional=(r:Rule):Rule=>({...r,optional:true});
const object=(fields:Record<string,Rule>):Rule=>({parse:(v,c)=>{
  if(!v||typeof v!=='object'||Array.isArray(v))return bad();
  const source=v as Record<string,unknown>;
  if(c.strict&&Object.keys(source).some(k=>!Object.hasOwn(fields,k)))return bad();
  const entries:[string,unknown][]=[];
  for(const [key,rule]of Object.entries(fields)){
    const value=Object.hasOwn(source,key)?source[key]:undefined;
    if(value===undefined){if(rule.fallback&&!c.strict){entries.push([key,rule.fallback()]);continue;}if(rule.optional)continue;return bad();}
    const parsed=rule.parse(value,c);if(parsed!==undefined)entries.push([key,parsed]);
  }
  return Object.fromEntries(entries);
}});
const array=(r:Rule,max:number):Rule=>({parse:(v,c)=>{if(!Array.isArray(v)||v.length>max)return bad();return v.map(item=>r.parse(item,c));}});
const number=(max:number,integer=false):Rule=>({parse:v=>{if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>max||integer&&!Number.isSafeInteger(v))return bad();return v;}});
const count=number(Number.MAX_SAFE_INTEGER,true),duration=number(86_400_000),score=number(100);
const nullable=(r:Rule):Rule=>({parse:(v,c)=>v===null?null:r.parse(v,c)});
const enumeration=(values:readonly unknown[]):Rule=>({parse:v=>values.includes(v)?v:bad()});
const boolean=enumeration([true,false]);
const statuses=['PASS','FAIL','WARNING','SKIPPED','ERROR','NOT_APPLICABLE','PARTIAL','TIMEOUT','BLOCKED'] as const satisfies readonly CheckStatus[];
const status=enumeration(statuses);

function decoded(value:string){for(let i=0;i<4;i++){try{const next=decodeURIComponent(value);if(next===value)break;value=next;}catch{break;}}return value;}
const sourceCode=/```|<script\b|-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:^|\n)\s*(?:import\s+.+\s+from\s+|export\s+(?:default|const|function|class)\b|(?:const|let|var)\s+\w+\s*=|function\s+\w+\s*\(|class\s+\w+\s*\{|at\s+\S+\s*\()/i;
const privatePath=/(?:[A-Za-z]:[\\/][^\s"'<>]*|\\\\[^\s"'<>]+|\/(?:home|Users|private|tmp|etc|mnt|var)\/[^\s"'<>]*)/gi;
const assignments=/\b(?:password|secret|token|api[_-]?key|authorization|cookie)\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi;
const envAssignments=/\b[A-Z][A-Z0-9_]{2,}\s*=\s*(?:"[^"]*"|'[^']*'|[^\s,;]+)/g;
export function sanitizeText(value:string,token?:string):string{
  let clean=token?value.split(token).join('[REDACTED]'):value;
  if(sourceCode.test(decoded(clean)))return '[Diagnostic omitted for privacy]';
  clean=clean.replace(/\bBearer\s+[^\s,;"']+/gi,'[REDACTED]').replace(/(?:sk_live_|sk_test_|ghp_|qac_)[A-Za-z0-9_-]+/g,'[REDACTED]')
    .replace(assignments,'[REDACTED]').replace(envAssignments,'[REDACTED]').replace(privatePath,'[local-path]')
    .replace(/https?:\/\/[^\s<>"']+/gi,raw=>{try{return new URL(raw).pathname;}catch{return '[URL omitted]';}})
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'');
  const plain=decoded(clean);
  if(/\b(?:Bearer\s+\S+|(?:password|secret|token|api[_-]?key|authorization|cookie)\s*[:=]\s*\S+)|(?:sk_live_|sk_test_|ghp_|qac_)[A-Za-z0-9_-]+|file:\/\/|https?:\/\/[^\s/]*@/i.test(plain)||/\b[A-Z][A-Z0-9_]{2,}\s*=\s*\S+/.test(plain)||new RegExp(privatePath.source,'i').test(plain)||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(plain)||sourceCode.test(plain))return '[Diagnostic omitted for privacy]';
  return clean;
}
const text=(max:number,label=false):Rule=>({parse:(v,c)=>{
  if(typeof v!=='string')return bad();const clean=sanitizeText(v,c.token);
  if(clean.length>max||label&&!clean.trim()||c.strict&&clean!==v)return bad();return clean;
}});
const label=text(100,true),labels=array(text(2000),100);
const timestamp:Rule={parse:v=>{
  if(typeof v!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,19)!==v.slice(0,19))return bad();return v;
}};
const route:Rule={parse:(v,c)=>{
  if(typeof v!=='string')return bad();let clean=v;
  if(!c.strict){try{if(/^https?:\/\//i.test(clean))clean=new URL(clean).pathname;else clean=clean.split(/[?#]/)[0];}catch{return bad();}}
  const plain=decoded(clean);
  if(clean.length>2000||!plain.startsWith('/')||plain.startsWith('//')||/[?#\\\u0000-\u001f\u007f]/.test(plain)||plain.split('/').some(s=>s==='.'||s==='..')||sanitizeText(plain,c.token)!==plain)return bad();
  return clean;
}};
const file:Rule={parse:(v,c)=>{
  if(typeof v!=='string')return bad();let clean=v;
  if(!c.strict){
    const flavor=/^[A-Za-z]:|^\\\\/.test(c.root??'')?path.win32:path.posix;
    if(path.win32.isAbsolute(clean)||path.posix.isAbsolute(clean)){
      if(!c.root)return undefined;
      clean=flavor.relative(c.root,clean);
    }
    clean=clean.replaceAll('\\','/').replace(/^\.\//,'');
  }
  const plain=decoded(clean);
  const invalid=!plain||plain.startsWith('/')||/^[A-Za-z]:/.test(plain)||/[?#\\\u0000-\u001f\u007f]/.test(plain)||plain.split('/').some(s=>s==='.'||s==='..')||sanitizeText(plain,c.token)!==plain;
  if(invalid){if(c.strict)return bad();return undefined;}
  if(clean.length>1000)return bad();return clean;
}};
const pageSummary=object({eligible:count,attempted:count,completed:count,passed:count,failed:count,timedOut:count,blocked:count,unverified:count});
const routeAudit=object({route,status:enumeration(['PASSED','FAILED','TIMED_OUT','BLOCKED','SKIPPED']),durationMs:optional(duration),issuesCount:optional(count),errorMessage:optional(text(2000))});
const issue=object({code:text(200),category:optional(label),status:optional(status),title:text(1000),message:text(2000),severity:enumeration(['info','warning','error','critical']),url:optional(route),file:optional(file),line:optional(count),column:optional(count),selector:optional(text(1000)),suggestion:optional(object({shortFix:optional(text(2000))}))});
const result=object({name:label,category:optional(label),status,score:optional(nullable(score)),duration,message:optional(text(2000)),startedAt:optional(timestamp),finishedAt:optional(timestamp),skipReason:optional(text(2000)),errorReason:optional(text(2000)),pagesAttempted:optional(count),pagesCompleted:optional(count),pagesDiscovered:optional(count),pageSummary:optional(pageSummary),routeAudits:optional(array(routeAudit,500)),metadata:optional(object({incompleteScope:optional(boolean),scopeKey:optional({parse:v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)?v:bad()})})),issues:{...array(issue,500),fallback:()=>[]}});
const reportRule=object({version:enumeration([2]),framework:label,pipeline:label,language:optional(label),packageManager:optional(label),buildTool:optional(label),checksExecuted:labels,checksSkipped:labels,checksNotApplicable:optional(labels),startedAt:timestamp,finishedAt:timestamp,duration,overallScore:score,routes:array(route,500),results:array(result,100),coverage:optional(object({applicableScanners:count,executedSuccessfully:count,skipped:count,errors:count,notApplicable:count,partial:optional(count),timedOut:optional(count),blocked:optional(count),coveragePercent:score})),currentQualityGate:optional(object({passed:boolean,status:optional(enumeration(['PASSED','FAILED','INCOMPLETE'])),confidence:optional(enumeration(['FULL','PARTIAL','FAST_PROFILE'])),confidencePercent:optional(score),reasons:labels,failingChecks:labels,warningChecks:optional(labels),skippedChecks:optional(labels),erroredChecks:optional(labels)})),scoreEvidence:optional(object({status:enumeration(['COMPLETE','PROVISIONAL','INSUFFICIENT_EVIDENCE']),observedScore:nullable(score),missingScanners:labels,warning:optional(text(2000))})),rawObservations:optional(count),uniqueDefects:optional(count)});
const uuid:Rule={parse:v=>isUuid(v)?v:bad()};
const envelopeRule=object({uploadContractVersion:enumeration([1]),projectId:uuid,clientRunId:uuid,cliVersion:text(50,true),branch:optional(text(100)),commit:optional({parse:v=>typeof v==='string'&&/^[a-f0-9]{7,64}$/i.test(v)?v:bad()}),environment:optional(enumeration(['Development','Staging','Production'])),report:reportRule});
function checkTimes(report:UploadReport){
  if(Date.parse(report.finishedAt)<Date.parse(report.startedAt))return bad();
  for(const r of report.results)if(r.startedAt&&r.finishedAt&&Date.parse(r.finishedAt)<Date.parse(r.startedAt))return bad();
}
export function projectReport(raw:unknown,token?:string):UploadReport{
  const root=raw&&typeof raw==='object'&&typeof (raw as {projectPath?:unknown}).projectPath==='string'?(raw as {projectPath:string}).projectPath:undefined;
  const report=reportRule.parse(raw,{strict:false,token,root}) as UploadReport;checkTimes(report);return report;
}
export function validateFrozenEnvelope(raw:unknown,token?:string):UploadEnvelope{
  const envelope=envelopeRule.parse(raw,{strict:true,token}) as UploadEnvelope;checkTimes(envelope.report);return envelope;
}
export function serializeEnvelope(envelope:UploadEnvelope):string{
  const body=JSON.stringify(envelope);
  if(Buffer.byteLength(body,'utf8')>MAX_UPLOAD_BYTES)throw new UploadProblem('PAYLOAD_TOO_LARGE','The sanitized upload exceeds the 2 MiB limit. The local report was kept; findings were not truncated.');
  return body;
}
