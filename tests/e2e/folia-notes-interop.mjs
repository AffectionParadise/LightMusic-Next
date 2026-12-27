// Compare the reader from the exact Folia release shipped with LightMusic.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'esbuild'

const archive = 'third-party/folia/folia-v0.8.6.tar.gz'
const base = 'folia-major-770fe5c925249bd1ae43b91cf067cfd819c777ed'
assert.equal(createHash('sha256').update(readFileSync(archive)).digest('hex'),
  '0947e49660ef15a75068cc2b452c0cebe29ce5222ab66a5711c965876348e5b0')
using temp = mkdtempDisposableSync(join(tmpdir(),'lm-notes-check-'))
execFileSync('tar',['-xzf',archive,'-C',temp.path,base+'/src'],{windowsHide:true})
const src = join(temp.path,base,'src')
// Tree-shake unrelated database initializers. Require a standalone reader
// and fail if any IndexedDB dependency is actually needed to parse a file.
writeFileSync(join(temp.path,base,'package.json'),JSON.stringify({sideEffects:false}))
async function compiled(file) {
  const bundle = await build({
    entryPoints:[file], format:'esm', platform:'node', write:false, bundle:true,
    alias:{'@':src}, external:['dexie'], logLevel:'silent', nodePaths:[join(process.cwd(),'node_modules')]
  })
  assert.ok(!bundle.outputFiles[0].text.includes('from "dexie"'))
  return import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
}
const {readSongNotesFileText} = await compiled(join(src,'components/song-notes/songNotesFile.ts'))
const {compareNotes,exportFoliaNotes} = await compiled('src/services/library/notesExchange.ts')

for (const version of [1,2]) {
  const payload = JSON.stringify({format:'music-notes',version,tagOrder:[1,0],notes:[{
    song:{source:'online:netease',id:'234',title:'Test'},note:'a'.repeat(9999)+'😀'+'b',
    tags:['Blue','White'],createdAt:10,updatedAt:18,bookmarks:[{text:'Intro',positionSeconds:0},{positionSeconds:3}]
  }]})
  const item = {id:'NC-234',title:'Test',artist:'Host',album:'',duration:50,format:'NC',source:'NC',remote:{id:234}}
  const before = readSongNotesFileText(payload)
  assert.equal(before.kind,'music-notes')
  const imported = [...compareNotes(payload,[item]).values()]
  assert.equal(imported.length,1)
  item.playbackNotes = { marks:imported[0].marks }
  const {data,count,skipped} = exportFoliaNotes([item])
  assert.equal(count,1)
  assert.equal(skipped,0)
  const after = readSongNotesFileText(data)
  assert.equal(after.kind,'folia')
  assert.equal(after.data.invalidCount,0)
  assert.equal(after.data.mismatchedIdCount,0)
  assert.equal(after.data.songs.length,1)
  assert.deepEqual(after.data.tags.map(t=>t.name),before.data.tags.map(t=>t.name))
  const comments = record=>record.data.songs[0].comments.map(c=>JSON.stringify([c.at,c.text])).sort()
  assert.deepEqual(comments(after),comments(before))
  assert.equal(compareNotes(data,[item]).size,0)
  console.log('PASS music-notes v'+version+', paired upstream readers, tags, full text, bookmarks and idempotent import')
}
