// Exercise the precise three source modules shipped to the embedded renderer.
// The only fakes here are the browser image events and the timer queue.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'

const source = 'third-party/folia/folia-v0.8.6.tar.gz'
const base = 'folia-major-770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/visualizer/monet/'
assert.equal(createHash('sha256').update(readFileSync(source)).digest('hex'),
  '0947e49660ef15a75068cc2b452c0cebe29ce5222ab66a5711c965876348e5b0')
async function archived(name) {
  const code = execFileSync('tar', ['-xOzf', source, base + name + '.ts'], {encoding:'utf8', windowsHide:true})
  return import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(code)).toString('base64'))
}
const {loadMonetPortrait} = await archived('monetPortraitLoader')
const layers = await archived('monetPortraitCrossfade')
const songs = await archived('monetSongHandoff')
function request(url) {
  const images = [], timers = [], results = []
  const cancel = loadMonetPortrait(url,()=>results.push('ready'),{
    createImage() {
      const decoding = Promise.withResolvers()
      const image = {
        complete:false, naturalWidth:0, deferred:decoding,
        decode:()=>decoding.promise,
        removeAttribute(name){ delete this[name] }
      }
      images.push(image)
      return image
    },
    schedule(run,delay) {
      const timer = {run,delay,active:true}
      timers.push(timer)
      return () => {timer.active=false}
    },
    onFailure:()=>results.push('failed')
  })
  return {images,timers,results,cancel}
}
for (const first of ['load','reject']) {
  const {images,timers,results} = request('app://fixture/cover')
  const image = images[0]
  if (first==='load') image.onload()
  image.deferred.reject(Error('decoder unavailable'))
  await Promise.resolve()
  if (first==='reject') {
    assert.deepEqual(results,[])
    image.onload()
  }
  assert.deepEqual(results,['ready'])
  assert.equal(timers.length,0)
  assert.equal(image.onerror,null)
}
for (const url of ['data:,example','blob:fixture']) {
  const {images,timers,results} = request(url)
  images[0].onerror()
  images[0].deferred.resolve()
  await Promise.resolve()
  assert.deepEqual(results,['failed'])
  assert.equal(timers.length,0)
}
for (const end of ['success','fail','cancel','pending']) {
  const {images,timers,results,cancel} = request('https://invalid.example/fixture')
  for (const [i,delay] of [300,1000].entries()) {
    images[i].onerror()
    assert.equal(timers[i].delay,delay)
    if (i===1 && end==='cancel') cancel()
    timers[i].run()
    images[i].deferred.resolve()
    await Promise.resolve()
    assert.deepEqual(results,[])
  }
  if (end==='cancel') {
    assert.equal(images.length,2)
    assert.equal(timers[1].active,false)
  } else {
    if (end==='pending') cancel()
    if (end==='fail') images[2].onerror()
    images[2].deferred.resolve()
    await Promise.resolve()
    assert.equal(images[2].onload,null)
    assert.deepEqual(results,end==='pending'?[]:[end==='fail'?'failed':'ready'])
  }
  assert.equal(timers.length,2)
}
console.log('PASS Monet decode/load ordering, retry, stale promise, cancellation, inline and object URLs')

const shown = {seed:'first',coverUrl:'white',theme:'light'}
const incoming = {seed:'second',coverUrl:'black',theme:'dark',progress:{get:()=>0.5}}
const cover = songs.resolveMonetPortraitCover
assert.deepEqual(cover('white',incoming),{src:'black',progress:incoming.progress})
assert.deepEqual(cover('black',incoming),{src:'black'})
assert.deepEqual(cover('white',incoming,'custom',true),{src:'custom'})
assert.deepEqual(cover(null,null,'custom'),{src:'custom'})
for (const p of [0,0.499,0.5,0.8,1]) {
  const text = songs.resolveMonetSongText(shown,incoming,songs.monetTextShowsIncoming(p))
  assert.equal(text.seed,p<.5?'first':'second')
  assert.equal(text.theme,p<.5?'light':'dark')
}
const push = layers.pushMonetPortraitLayer
const first = push([],'white','a',0.3)
assert.deepEqual(first,[{key:'a',src:'white'}])
const pair = push(first,'black','b',0.25)
assert.equal(push(pair,'black','copy',0.4),pair)
assert.deepEqual(push(pair,'black-HD','hd',0.7)[1],{key:'hd',src:'black-HD',handoffFrom:0.25})
const back = layers.endMonetPortraitHandoff(pair,'white')
assert.equal(layers.monetPortraitTargetSource(back),'white')
assert.equal(layers.monetPortraitLeavingKey(back),'b')
assert.deepEqual(layers.dropLeavingMonetPortraitLayers(back,'b'),first)
const complete = layers.endMonetPortraitHandoff(pair,'black')
assert.deepEqual(layers.settleMonetPortraitLayers(complete,'b'),[{key:'b',src:'black'}])
let stack = first
for(let i=0;i<100;i++){
  stack = push(stack,'rapid-'+i,'key-'+i)
  assert.ok(stack.length<=4)
  assert.equal(stack[0].src,'white')
}
assert.equal(layers.settleMonetPortraitLayers(stack,'key-1'),stack)
assert.deepEqual(layers.settleMonetPortraitLayers(stack,'key-99'),[{key:'key-99',src:'rapid-99'}])
console.log('PASS Monet distinct/custom portraits, text and theme switch, abort, promotion and 100 rapid changes')
