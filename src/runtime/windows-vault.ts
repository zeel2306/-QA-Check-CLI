import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
if(typeof window!=='undefined')throw new Error('Runtime credentials are server-only.');
export type VaultRead=()=>Promise<unknown>;
export function windowsCredentialReader(target:string,execute=promisify(execFile)):VaultRead {
  // Targets are trusted composition, never a shell expression or a secret.
  if(!/^QA-Check\/Stage5C\/[A-Za-z0-9/_-]+$/.test(target))throw new Error('Credential source unavailable.');
  const program=String.raw`$ErrorActionPreference='Stop'
try {
Add-Type -TypeDefinition @'
using System;using System.Runtime.InteropServices;
public static class QaRuntimeVault {
[StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)]public struct CRED {
public uint Flags;public uint Type;public string TargetName;public string Comment;
public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
public uint CredentialBlobSize;public IntPtr CredentialBlob;public uint Persist;
public uint AttributeCount;public IntPtr Attributes;public string TargetAlias;public string UserName;
}
[DllImport("advapi32.dll",EntryPoint="CredReadW",CharSet=CharSet.Unicode,SetLastError=true)]static extern bool ReadNative(string target,uint type,uint flags,out IntPtr pointer);
[DllImport("advapi32.dll")]static extern void CredFree(IntPtr pointer);
public static byte[] Read(){IntPtr pointer;if(!ReadNative("${target}",1,0,out pointer))throw new Exception();
try{CRED c=(CRED)Marshal.PtrToStructure(pointer,typeof(CRED));if(c.CredentialBlobSize==0||c.CredentialBlobSize>4096)throw new Exception();
byte[] b=new byte[c.CredentialBlobSize];Marshal.Copy(c.CredentialBlob,b,0,b.Length);return b;}finally{CredFree(pointer);}}
}
'@
$bytes=[QaRuntimeVault]::Read()
try{[Console]::Out.Write([Text.Encoding]::UTF8.GetString($bytes))}finally{[Array]::Clear($bytes,0,$bytes.Length)}
}catch{exit 1}`;
  return async()=>{try{
    if(process.platform!=='win32')throw new Error();
    const {stdout}=await execute('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
      ['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(program,'utf16le').toString('base64')],
      {encoding:'utf8',windowsHide:true,shell:false,timeout:10_000,maxBuffer:8192});
    return JSON.parse(stdout);
  }catch{throw new Error('Credential source unavailable.');}};
}
