import assert from 'node:assert/strict'
import { checkTextarea } from '../helpers/browser-ui.mjs'
import { createServer } from 'node:http'
import { readFileSync, existsSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

function sampleWav(file) {
  const rate = 44100
  const pcm = Buffer.alloc(rate * 2 * 12)
  for (let i = 0; i < pcm.length / 2; i++) pcm.writeInt16LE(Math.round(Math.sin(i / 30) * 2400), i * 2)
  const header = Buffer.alloc(44)
  header.write('RIFF')
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(rate, 24)
  header.writeUInt32LE(rate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(pcm.length, 40)
  header.writeUInt32LE(36 + pcm.length, 4)
  writeFileSync(file, Buffer.concat([header, pcm]))
  writeFileSync(file.replace(/\.wav$/i, '.lrc'), '[00:00]夜色刚好\n[00:04]微光相随\n[00:08]晚风入梦')
}

const tempRoot = existsSync(tmpdir()) ? tmpdir() : resolve('.scratch')
process.env.TEMP = tempRoot
process.env.TMP = tempRoot
const dir = mkdtempSync(join(tempRoot, 'lm-folia-ai-'))
const wav = join(dir, '夜色刚好.wav')
sampleWav(wav)
let calls = 0
const server = createServer(async (request, response) => {
  calls++
  if (request.method === 'GET' && request.url === '/v1/models') {
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify({ data: [{ id: 'mock-folia' }] }))
    return
  }
  assert.equal(request.method, 'POST')
  assert.equal(request.url, '/v1/chat/completions')
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  const body = JSON.parse(Buffer.concat(chunks).toString())
  assert.equal(body.model, 'mock-folia')
  assert.equal(body.messages.length, 1)
  const prompt = body.messages[0].content
  let content = '{"ok":true}'
  if (prompt.includes('歌词分词器')) content = JSON.stringify({ lines: [['夜色', '刚好'], ['微光', '相随'], ['晚风', '入梦']] })
  if (prompt.includes('歌曲主题设计器')) content = JSON.stringify({
    name: '夜色远程主题',
    background: '#121b2a',
    textPrimary: '#f3f7ff',
    accent: '#6db6ff',
    lyricHighlight: '#9bd0ff',
    spectrum: '#6db6ff',
    mode: 'DARK'
  })
  response.writeHead(200, { 'content-type': 'application/json' })
  response.end(JSON.stringify({ choices: [{ message: { content } }] }))
})
await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen))
const endpoint = `http://127.0.0.1:${server.address().port}`
const env = { ...process.env, LIGHTMUSIC_PROFILE: join(dir, 'profile') }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--disable-audio-output'], env })
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(10000)
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
  }, wav)
  await w.getByRole('button', { name: '添加歌曲文件', exact: true }).click()
  await w.locator('[data-track="夜色刚好"]').waitFor()
  await w.locator('[data-track="夜色刚好"]').dblclick()
  await w.getByRole('button', { name: '打开播放页', exact: true }).click()
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { style: 'mod:visualizer52hz:rings' } }))
  await w.locator('.folia-launch').click()
  const tools = w.getByRole('dialog', { name: '播放选项' })
  await tools.getByRole('button', { name: '调整分词', exact: true }).click()
  const segmentation = w.getByRole('dialog', { name: 'Folia 歌词分词' })
  const editor = segmentation.locator('.fia-work')
  await editor.getByRole('button',{name:'载入当前歌词'}).click()
  await editor.locator('input[type=file]').setInputFiles(wav)
  const waveform = editor.locator('.fia-wave canvas[data-ready=true]')
  await waveform.waitFor()
  assert.equal(await waveform.evaluate(el=>el.getContext('2d').getImageData(20,el.height/2,1,1).data[3]>0),true)
  const strip = editor.locator('.fia-strip')
  const lane = editor.locator('.fia-lane').first()
  await waveform.click({position:{x:150,y:20}})
  await w.waitForFunction(()=>Math.abs(document.querySelector('.fia-work audio').currentTime-1.5)<0.02)
  await waveform.press('ArrowRight')
  await w.waitForFunction(()=>Math.abs(document.querySelector('.fia-work audio').currentTime-1.6)<0.02)
  await strip.evaluate(el=>{el.scrollLeft=115})
  const pointer = (await strip.boundingBox()).x+204
  const before = (pointer-(await lane.boundingBox()).x)/100
  await strip.dispatchEvent('wheel',{clientX:pointer,deltaY:-100,ctrlKey:true})
  await editor.getByText('150%',{exact:true}).waitFor()
  assert.ok(Math.abs((pointer-(await lane.boundingBox()).x)/150-before)<0.01)
  await strip.dispatchEvent('wheel',{clientX:pointer,deltaY:100,ctrlKey:true})
  await editor.getByText('100%',{exact:true}).waitFor()
  assert.ok(Math.abs((pointer-(await lane.boundingBox()).x)/100-before)<0.01)
  await editor.locator('input[type=file]').setInputFiles({name:'wrong.wav',mimeType:'audio/wav',buffer:Buffer.from('invalid')})
  await editor.getByText(/无法绘制波形/).waitFor()
  await editor.getByRole('button',{name:'关闭工程'}).click()
  await strip.waitFor({state:'detached'})
  console.log('PASS three-line reference waveform, seek, cursor zoom round trip, failed decode and close')
  const ai = segmentation.locator('.folia-ai-connection')
  await ai.locator('.folia-ai-heading').click()
  const preset = ai.getByLabel('服务商预设')
  await preset.selectOption({ label: 'Gemini' })
  await ai.getByLabel('API Key').fill('unused')
  await preset.selectOption({ label: 'DeepSeek' })
  assert.equal(await ai.getByLabel('API Key').inputValue(), '')
  assert.equal(await ai.getByLabel('兼容服务地址').inputValue(), 'https://api.deepseek.com/v1')
  await ai.getByLabel('兼容服务地址').fill(endpoint)
  await ai.getByLabel('模型').fill('mock-folia')
  await ai.getByLabel('API Key').fill('e2e-secret')
  await ai.getByLabel('启用远程请求').check()
  await ai.locator('input[aria-label="每日请求上限"]').fill('5')
  await ai.getByLabel('播放时自动分词').check()
  await ai.getByLabel('播放时自动分词').uncheck()
  await ai.getByRole('button', { name: '发现模型', exact: true }).click()
  await w.waitForTimeout(500)
  await ai.locator('.folia-ai-model-options [role="option"]').filter({ hasText: 'mock-folia' }).waitFor()
  await ai.getByRole('button', { name: '测试连接', exact: true }).click()
  await ai.getByRole('status').filter({ hasText: '连接成功' }).waitFor()
  await ai.getByRole('button', { name: '请求远程分词', exact: true }).click()
  await ai.getByRole('status').filter({ hasText: '已返回草稿' }).waitFor()
  const segments = segmentation.getByLabel('分词结果，用 / 分隔')
  await w.waitForFunction(() => document.querySelector('[aria-label="分词结果，用 / 分隔"]')?.value === '夜色/刚好')
  await checkTextarea(w, segments)
  await checkTextarea(w, segmentation.getByLabel('批量导入 JSON'))
  assert.equal(await segments.inputValue(), '夜色/刚好')
  await segmentation.getByText('预览提示词', { exact: true }).click()
  const preview = segmentation.getByLabel('复制内容预览')
  await checkTextarea(w, preview)
  assert.match(await preview.inputValue(), /微光相随/)
  await segmentation.getByText('预览提示词', { exact: true }).click()
  const first = segmentation.locator('.folia-boundaries button').first()
  await first.focus()
  await w.keyboard.press('ArrowRight')
  await w.keyboard.press('Space')
  assert.equal(await segments.inputValue(), '夜色刚好')
  await w.keyboard.press('Space')
  assert.equal(await segments.inputValue(), '夜色/刚好')
  const project = join(dir, 'draft.fia')
  await app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
  }, project)
  await segmentation.getByText('导出 .fia', { exact: true }).click()
  await segmentation.getByText('已导出工程。', { exact: true }).waitFor()
  const exported = JSON.parse(readFileSync(project, 'utf8'))
  assert.equal(exported.lyrics.lines[1].startTime, 4)
  await segments.fill('夜/色刚好')
  await segmentation.getByText('载入 .fia', { exact: true }).click()
  await segmentation.getByText(/已载入词界/).waitFor()
  assert.equal(await segments.inputValue(), '夜色/刚好')
  await segmentation.getByRole('button', { name: '保存分词', exact: true }).click()
  await w.waitForFunction(async () => Object.values((await window.light.initial()).prefs.lyricSegments || {}).some((rows) => rows.length >= 3), undefined, { polling: 100 })
  await w.locator('.folia-launch').click()
  await w.getByRole('dialog', { name: '播放选项' }).getByRole('button', { name: '生成歌曲主题', exact: true }).click()
  const theme = w.getByRole('dialog', { name: 'Folia 歌曲主题' })
  const themeAi = theme.locator('.folia-ai-connection')
  await themeAi.getByRole('button', { name: '请求远程主题', exact: true }).click()
  await themeAi.getByRole('status').filter({ hasText: '已返回草稿' }).waitFor()
  assert.equal(await theme.getByRole('textbox', { name: '主题名称' }).inputValue(), '夜色远程主题')
  const draftColors = {
    light: { name: '亮色', backgroundColor: '#ffffff', primaryColor: '#222222', accentColor: '#224477', secondaryColor: '#182233' },
    dark: { name: '夜色远程主题', backgroundColor: '#121b2a', primaryColor: '#f3f7ff', accentColor: '#6db6ff',
      secondaryColor: '#9bd0ff', wordColors: [{ word: '夜色', color: '#ffffff' }], lyricsIcons: ['moon', 'invalid'] }
  }
  await theme.getByLabel('导入主题 JSON').fill(JSON.stringify(draftColors))
  await theme.getByText('载入配色', { exact: true }).click()
  await theme.getByText('浅色', { exact: true }).click()
  assert.equal(await theme.getByRole('textbox', { name: '主题名称' }).inputValue(), '亮色')
  await theme.getByText('深色', { exact: true }).click()
  assert.equal(await theme.getByRole('textbox', { name: '主题名称' }).inputValue(), '夜色远程主题')
  await theme.getByRole('button', { name: '保存并绑定', exact: true }).click()
  await w.waitForFunction(async () => Object.values((await window.light.initial()).prefs.songThemes || {}).length > 0, undefined, { polling: 100 })
  const state = await w.evaluate(() => window.light.initial())
  assert.ok(Object.keys(state.prefs.songThemes).length > 0)
  assert.equal(Object.prototype.hasOwnProperty.call(state.prefs, 'foliaAiApiKey'), false)
  const pair = state.themes.find(item => item.id === Object.values(state.prefs.songThemes)[0]).folia
  assert.equal(pair.light.name, '亮色')
  assert.deepEqual(pair.dark.lyricsIcons, ['Moon'])
  assert.equal(pair.dark.wordColors[0].word, '夜色')
  assert.ok(calls >= 4, 'model discovery, connection, segmentation and theme requests reached the mock service')
  console.log('PASS Folia remote AI connection, lyric segmentation and song theme dialogs')
} finally {
  await app.close()
  await new Promise((resolveClose) => server.close(resolveClose))
  rmSync(dir,{recursive:true,force:true,maxRetries:4})
}
