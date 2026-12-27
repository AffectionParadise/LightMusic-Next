import { it, expect } from 'vitest'
import { mkdtempDisposableSync, readFileSync, readdirSync, writeFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { incident, incidentCount, UpdateJournal } from '../../src/main/diagnostics/localReports'

it('keeps only 20 private local incidents and does not touch neighboring files',()=>{
  using root=mkdtempDisposableSync(join(tmpdir(),'lm-incidents-'))
  const folder=join(root.path,'logs','runtime','incidents')
  expect(incident(root.path,'renderer','clean-exit',0)).toBe(false)
  expect(incident(root.path,'gpu','killed',1)).toBe(false)
  expect(incident(root.path,'utility','app://sensitive')).toBe(false)
  expect(incidentCount(root.path)).toBe(0)
  expect(incident(root.path,'renderer','oom',42)).toBe(true)
  writeFileSync(join(folder,'note.json'),'keep')
  for (let i=0;i<24;i++) expect(incident(root.path,'gpu','crashed',i)).toBe(true)
  expect(incident(root.path,'main','uncaughtException')).toBe(true)
  expect(incidentCount(root.path)).toBe(20)
  expect(readFileSync(join(folder,'note.json'),'utf8')).toBe('keep')
  const records=readdirSync(folder).filter(name=>name.startsWith('incident')).map(name=>JSON.parse(readFileSync(join(folder,name),'utf8')))
  expect(records.some(row=>row.kind==='main')).toBe(true)
  expect(JSON.stringify(records)).not.toMatch(/sensitive|exceptionMessage|stack|userData/)
})
it('records a timed out check, fallback and installation failure without writing untrusted strings',()=>{
  using root=mkdtempDisposableSync(join(tmpdir(),'lm-updates-'))
  const folder=join(root.path,'logs','runtime','updates')
  const current=join(folder,'current.jsonl')
  const first=new UpdateJournal(root.path)
  first.enter('manifest')
  first.failure(Object.assign(new Error('https://invalid.example/?token=sensitive'),{name:'TimeoutError'}))
  const next=new UpdateJournal(root.path)
  next.transfer('delta')
  next.transfer('delta')
  next.transfer('fallback')
  next.enter('install')
  next.failure(Object.assign(new Error('sensitive'),{code:'ENOSPC'}))
  const text=readFileSync(current,'utf8')
  expect(text.match(/delta/g)).toHaveLength(1)
  expect(text).toMatch(/manifest.+timeout/)
  expect(text).toContain('fallback')
  expect(text).toMatch(/install.+space/)
  expect(text).not.toMatch(/sensitive|invalid|token/)
  for(let n=0;n<2;n++){
    writeFileSync(current,Buffer.alloc(256*1024,n))
    next.enter('manual')
    expect(statSync(join(folder,'previous.jsonl')).size).toBe(256*1024)
    expect(statSync(current).size).toBeLessThan(256)
  }
  expect(readdirSync(folder).sort()).toEqual(['current.jsonl','previous.jsonl'])
})
it('reports failures without throwing when logs is an ordinary file',()=>{
  using root=mkdtempDisposableSync(join(tmpdir(),'lm-locked-'))
  writeFileSync(join(root.path,'logs'),'keep')
  expect(incident(root.path,'renderer','crashed')).toBe(false)
  expect(()=>new UpdateJournal(root.path).enter('auto')).not.toThrow()
  expect(readFileSync(join(root.path,'logs'),'utf8')).toBe('keep')
})
