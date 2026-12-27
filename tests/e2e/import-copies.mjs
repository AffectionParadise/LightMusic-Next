import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync, writeFileSync, copyFileSync, linkSync, utimesSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'

using root=mkdtempDisposableSync(join(tmpdir(),'lm-copies-'))
const env={...process.env,LIGHTMUSIC_PROFILE:join(root.path,'profile'),LIGHTMUSIC_TEST_WINDOWS:'hidden'}
delete env.ELECTRON_RUN_AS_NODE
const paths=['Album','Alias','Album (2)'].map(folder=>{
  const path=join(root.path,folder)
  mkdirSync(path)
  return join(path,'Fixture.wav')
})
writeFileSync(paths[0],guideWave(90))
linkSync(paths[0],paths[1])
copyFileSync(paths[0],paths[2])
for(const path of paths)utimesSync(path,1717171717,1717171717)
const app=await electron.launch({env,args:[resolve('.'),'--mute-audio']})
const w=await app.firstWindow()
w.setDefaultTimeout(8000)
const errors=[]
w.on('pageerror',error=>errors.push(error.message))
const send=command=>w.evaluate(c=>window.light.send(c),command)
const ids=async id=>(await w.evaluate(()=>window.light.initial())).lists.find(list=>list.id===id).ids
const add=async(index,choice)=>{
  await app.evaluate(({dialog},path)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[path]})},paths[index])
  const pending=send({type:'files'})
  if(choice)await w.getByRole('dialog').getByRole('button',{name:choice,exact:true}).click()
  await pending
}
try{
  await w.locator('main').waitFor()
  await add(0)
  const original=await ids('local')
  assert.equal(original.length,1)
  await send({type:'like',ids:original,value:true})
  for(const [index,choice] of [[1,'沿用已有条目'],[2,'取消'],[2,'沿用已有条目']]){
    await add(index,choice)
    assert.deepEqual(await ids('local'),original)
    assert.deepEqual(await ids('liked'),original)
  }
  await add(2,'分开导入')
  assert.equal((await ids('local')).length,2)
  assert.deepEqual(await ids('liked'),original)
  assert.deepEqual(errors,[])
  console.log('PASS scanner, favorite, confirmed hard link, cancelled copy, reused folder and independent import')
}finally{await app.close()}
