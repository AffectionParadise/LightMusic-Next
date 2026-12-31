import { build } from 'esbuild'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// 从随包模组读取原版编辑台。保留完整排版、时间轴与编码器，只替换宿主接口和离线资源入口。
export function editorPage(source) {
  let html = JSON.parse(source.slice(source.indexOf('"<')).trim().replace(/;$/, ''))
  const adapt = (pattern, replacement) => {
    const changed = html.replace(pattern, () => replacement)
    if (changed === html) throw Error('JIZURA editor changed: ' + pattern)
    html = changed
  }
  html = html.replace(/<link [^>]*>|@font-face\s*\{[^}]*https:[^}]*\}/gi, '')
    .replaceAll('1181px', '1051px').replaceAll('1180px', '1050px')
    .replace(/\sautofocus(?=[ >])/g, '')
    .replace(/let wake = null; try \{ if \(navigator.wakeLock\).*?\n/, 'const wake = null;\n')
    .replace("const maxH = fixedLayout() ?", "const maxH = S.mode === 'mobile' ? window.innerHeight * 0.34 : fixedLayout() ?")
    .replace(" + (restored ? ' · 上次的音乐' : '')", " + (restored ? ' · 当前曲目' : '')")
    .replace(/<button id="foliaBack".*?<\/button>/, '')
    .replace(/<a [^>]*href="https:[^>]*>(.*?)<\/a>/g, '$1')
  adapt("if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();",
    'J.startEditor = boot;')
  adapt('S.project = loadLocal();', 'S.project = mergeProject(J.opening);')
  // 沙箱无法记录“首次使用手机”，切到紧凑视图只折叠列表，不能因此改写用户的导出画质。
  adapt("if ((S.project.res || 1080) > 720) { S.project.res = 720; syncOut(); autosave(); }", '')
  adapt('function syncUI() {', "function syncUI() {\n  $('pRes').value = S.project.playRes || 1440; $('pFps').value = S.project.playFps || 60;")
  // 原包移除了远端字体地址，却仍会等待空样式表加载五秒。直接使用系统字体和用户导入的字体。
  adapt(/const cssJobs = new Map\(\);\s*function attachFamily\(spec\) \{[\s\S]*?\n\}/,
    'function attachFamily() { return Promise.resolve(); }')
  adapt(' onchange="try{window.J.ui.project.globalFx=this.checked;}catch(e){}"', '')
  adapt(/l\.innerHTML = `\$\{label\}<input type="color"[^\n]+/, 'J.colorButton(l, label, toColorInput(v));')
  adapt(/function flushSave\(\) \{[^\n]+/, 'function flushSave() { clearTimeout(saveTimer); J.changed(); }')
  adapt("let mode = window.matchMedia && window.matchMedia('(max-width: 760px)').matches ? 'mobile' : 'easy';",
    "let mode = window.innerWidth <= 760 ? 'mobile' : 'pro';")
  adapt('loadAudioFile, restartPreview, exportRange, exportRangeLines };',
    'loadAudioFile, restartPreview, exportRange, exportRangeLines, runExport, baseName, rangeSuffix };')
  adapt('const np = mergeProject(JSON.parse(await f.text()));', 'const np = mergeProject(await J.readProject(f));')
  adapt("!window.confirm('要用 LRC", "!await J.ask('要用 LRC")
  adapt(/if \(!dlg \|\| typeof dlg.showModal !== 'function'\) \{ if \(window.confirm.*?\n/, 'if (!dlg) return;\n')
  adapt('S.project.timing.snap = true;', 'if (!restored) S.project.timing.snap = true;')
  adapt('async function loadAudioFile(f, restored) {',
    'function loadAudioFile(f, restored) { return J.audioJob = analyzeFile(f, restored); }\nasync function analyzeFile(f, restored) {')
  adapt(/J.saveFile = async \(filename, data\) => \{[\s\S]*?\n\};/,
    'J.saveFile = (name, data) => J.storeFile(name, data);')
  // MP4 的 mdat 在最后才回填长度。保留绝对偏移和写盘背压，不在内存中拼接整段视频。
  adapt('new Mp4Muxer.FileSystemWritableFileStreamTarget(file, { chunkSize: 8 * 1048576 })',
    'new Mp4Muxer.StreamTarget({ onData: (data, pos) => file.push(data, pos), chunked: true, chunkSize: 1048576 })')
  adapt('if (i % 3 === 0) { onProgress', 'if (file) await file.drain(); if (i % 3 === 0) { onProgress')
  adapt('const store = file ? null : new BlockStore();',
    "if (audio && audio.buffer && !ac) throw Object.assign(new Error('音轨编码不可用，请导出 WAV 或取消包含音乐'), { jzFatal: true });\n  const store = file ? null : new BlockStore();")
  adapt('if (file) await file.close();', "if (signal?.aborted) throw Error('已取消'); if (file) await file.close(signal);")
  adapt(/const canPickFile = .*?;/, 'const canPickFile = () => false;')
  adapt(/if \(kind === 'mp4file'\) \{\s*try \{[\s\S]*?\n  \}\n  pause\(\);/,
    "if (kind.startsWith('mp4')) {\n" +
    "    if (S.project.includeAudio !== false && !await J.audioReady()) return;\n" +
    "    if (!S.audio && S.project.includeAudio !== false && !await J.ask('未载入音乐。要明确导出无声 MP4 吗？')) return;\n" +
    "    file = await J.openMovie(baseName() + rangeSuffix() + '.mp4'); if (!file) return;\n" +
    "  }\n  pause();")
  adapt('if (S.exporting) return;\n  // 大きな動画用', 'if (S.exporting || J.busy()) return;\n  // 大きな動画用')
  adapt("txt.textContent = '错误：' + (e && e.message ? e.message : e);\n    console.error(e);",
    "txt.textContent = ac.signal.aborted ? '已取消导出' : '错误：' + (e && e.message ? e.message : e);")
  adapt("function play() {", "function play() {\n  J.previewStarted();")
  adapt('file = null;\n      txt.textContent', 'fileName = file.name; file = null;\n      txt.textContent')
  adapt('r.audioWanted && r.audio !== \'aac\'', 'r.audioWanted && !r.audio')
  adapt('} else if (S.project.includeAudio !== false && !S.audio && S.project.audioName)',
    "} else if (r.audio === 'opus') txt.textContent += ' · 部分播放器不支持 Opus，可单独导出 WAV'; else if (S.project.includeAudio !== false && !S.audio && S.project.audioName)")
  adapt('setText(m); };\n  const t0', 'setText(m); J.progress(p); };\n  const t0')
  adapt('S.exporting = null; S.need = true;', 'S.exporting = null; S.need = true; J.done(txt.textContent);')
  adapt('await J.saveFile(baseName() + rangeSuffix() + (kind ===', "if (await J.saveFile(baseName() + rangeSuffix() + (kind ===")
  adapt("+ '_png.zip', blob);", "+ '_png.zip', blob) !== 'saved') txt.textContent = '未保存图像序列';")
  return html
}

export async function buildPv(root, outDir) {
  const path = join(root, 'third-party/folia/mods/community/visualizer-kinetic/editorPageHtml.mjs')
  const html = editorPage(readFileSync(path, 'utf8'))
  const files = await bundle(root)
  const script = files.find(f => f.path.endsWith('.js')).text.replace(/<\/script/gi, '<\\/script')
  const style = files.find(f => f.path.endsWith('.css')).text
  const page = html.replace('</head>', () => '<style>' + style + '</style></head>')
    .replace('<script src="./editor-host.js"></script>', () => '<script>' + script + '</script>')
  if (page === html || !page.includes(script)) throw Error('JIZURA editor host missing')
  writeFileSync(join(outDir, 'pv.html'), page)
}

async function bundle(root) {
  const { outputFiles } = await build({
    entryPoints: [join(root, 'src/folia/pv/runtime.jsx')], outdir: 'pv', write: false,
    bundle: true, minify: true, jsx: 'automatic', target: 'chrome136', define: { 'process.env.NODE_ENV': '"production"' }
  })
  return outputFiles
}
