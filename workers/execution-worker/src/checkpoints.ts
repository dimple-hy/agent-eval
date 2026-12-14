import {constants,lstatSync,realpathSync,openSync,fstatSync,readSync,closeSync} from 'node:fs'
import {join} from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {isCheckpointPath,scriptedCheckpointPath,type ArtifactBlob} from '@octoagent-eval/protocol'
const MAX_FILE_BYTES=1024*1024
export function captureScriptedFiles(workspace:string,trialId:string,turn:number,paths:string[]){
 const root=realpathSync(workspace),blobs:ArtifactBlob[]=[],missing:string[]=[],errors:Array<{path:string;kind:string}>=[]
 for(const path of paths){if(!isCheckpointPath(path))throw Error('Unsafe checkpoint declaration');let fd:number|undefined
 try{
  let abs=root,unsafe=false
  for(const part of path.split('/')){abs=join(abs,part);if(lstatSync(abs).isSymbolicLink()){unsafe=true;break}}
  if(unsafe){errors.push({path,kind:'symlink'});continue}
  const initial=lstatSync(abs);if(!initial.isFile()){errors.push({path,kind:'not-file'});continue}if(initial.size>MAX_FILE_BYTES){errors.push({path,kind:'too-large'});continue}
  fd=openSync(abs,constants.O_RDONLY|(constants.O_NOFOLLOW??0));const before=fstatSync(fd)
  if(!before.isFile()||before.dev!==initial.dev||before.ino!==initial.ino){errors.push({path,kind:'changed-during-read'});continue}
  const buffer=Buffer.alloc(MAX_FILE_BYTES+1);let length=0
  while(length<buffer.length){const n=readSync(fd,buffer,length,buffer.length-length,null);if(n===0)break;length+=n}
  const after=fstatSync(fd)
  if(length>MAX_FILE_BYTES){errors.push({path,kind:'too-large'});continue}
  if(before.size!==after.size||before.mtimeMs!==after.mtimeMs||before.ctimeMs!==after.ctimeMs||length!==after.size){errors.push({path,kind:'changed-during-read'});continue}
  const bytes=Buffer.from(buffer.subarray(0,length)),sha256=createHash('sha256').update(bytes).digest('hex')
  blobs.push({artifact:{id:randomUUID(),trialId,kind:'intermediate',path:scriptedCheckpointPath(turn,path),sha256,size:bytes.length,phase:'scripted-turn-'+turn,source:'generated',isFinal:false,mime:path.endsWith('.json')?'application/json':'application/octet-stream'},bytes})
 }catch(error){if((error as {code?:string}).code==='ENOENT')missing.push(path);else errors.push({path,kind:'unreadable'})}
 finally{if(fd!==undefined)closeSync(fd)}
 }
 return {blobs,missing,errors}
}
