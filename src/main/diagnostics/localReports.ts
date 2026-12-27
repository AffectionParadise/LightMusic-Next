import { appendFileSync, lstatSync, mkdirSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import type { UpdateTransfer } from '../../shared/update'

// This is a bounded event journal, not a dump of logs or process memory.
// Inputs that can include paths or account data never enter a record.
const pattern = /^incident-\d{13}-[\da-f-]{36}\.json$/
const reasons = new Set(['abnormal-exit','crashed','oom','launch-failed','integrity-failure','uncaughtException','unhandledRejection'])
const sizeLimit = 256*1024
function directory(profile: string, sub: 'incidents'|'updates', create: boolean) {
  let path = profile
  for (const name of ['logs','runtime',sub]) {
    path = join(path,name)
    if (create && !lstatSync(path,{throwIfNoEntry:false})) mkdirSync(path,{mode:0o700})
    if (!lstatSync(path).isDirectory()) throw Error('invalid report directory')
  }
  return path
}
function list(folder:string) {
  return readdirSync(folder,{withFileTypes:true}).filter(e=>e.isFile() && pattern.test(e.name)).map(e=>e.name).sort()
}
export function incidentCount(profile:string) {
  try { return list(directory(profile,'incidents',false)).length } catch { return 0 }
}

export function incident(profile:string, kind:'main'|'renderer'|'gpu'|'utility', reason:string, code?:number) {
  if (!reasons.has(reason)) return false
  try {
    const folder = directory(profile,'incidents',true)
    const now = Date.now()
    const name = 'incident-'+now+'-'+randomUUID()+'.json'
    const record = {
      time:new Date(now).toISOString(),kind,reason,
      exitCode:Number.isSafeInteger(code)?code:undefined,
      platform:process.platform,arch:process.arch,electron:process.versions.electron
    }
    writeFileSync(join(folder,name),JSON.stringify(record)+'\n',{mode:0o600,flag:'wx'})
    const others = list(folder).filter(file=>file!==name)
    for (const previous of others.slice(0,Math.max(0,others.length-19))) unlinkSync(join(folder,previous))
    return true
  } catch { return false }
}

type Step = 'auto'|'manual'|'manifest'|'cache'|'download'|'verify'|'install'|'restart'|'cancelled'|'available'|'idle'
type Failure = 'timeout'|'access'|'space'|'connection'|'invalid'|'signature'|'verification'|'other'
function classify(error:unknown): Failure {
  if (!(error instanceof Error)) return 'other'
  if (error.name==='TimeoutError') return 'timeout'
  if ('code' in error) {
    if (error.code==='ENOSPC') return 'space'
    if (error.code==='EACCES'||error.code==='EPERM') return 'access'
  }
  if (error instanceof SyntaxError || error.message==='发布清单无效') return 'invalid'
  if (['fetch failed','未发布更新清单','更新服务器不可用'].includes(error.message)) return 'connection'
  if (error.message==='发布签名无效') return 'signature'
  if (error.message==='更新包校验失败') return 'verification'
  return 'other'
}
export class UpdateJournal {
  private step:Step='idle'
  private mode?: UpdateTransfer['mode']
  constructor(private profile:string) {}
  enter(step:Step) { this.step=step; this.write('start') }
  transfer(mode: UpdateTransfer['mode']) {
    if (this.mode===mode || !['full','fallback','resume','delta'].includes(mode)) return
    this.mode=mode
    this.step='download'
    this.write(mode)
  }
  finish(state:'success'|'info'|'cancelled') { this.write(state) }
  failure(error:unknown) { this.write('failed',classify(error)) }

  private write(event:string,reason?:Failure) {
    try {
      const folder=directory(this.profile,'updates',true)
      const file=join(folder,'current.jsonl')
      const previous=join(folder,'previous.jsonl')
      const line=JSON.stringify({time:new Date().toISOString(),step:this.step,event,reason})+'\n'
      const info=lstatSync(file,{throwIfNoEntry:false})
      if (info && (!info.isFile() || info.nlink!==1)) return
      if ((info?.size??0)+Buffer.byteLength(line)>sizeLimit) {
        const older=lstatSync(previous,{throwIfNoEntry:false})
        if (older && !older.isFile()) return
        renameSync(file,previous)
      }
      appendFileSync(file,line,{mode:0o600})
    } catch {
      // A read-only profile must not turn a successful update into an error.
    }
  }
}
