import { build } from 'esbuild'
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { Script } from 'node:vm'
import { adaptProjectActions } from './projectActions.mjs'
import { adaptTechniquePanel } from './techniquePanel.mjs'
import { adaptEditorLanguage } from './editorLanguage.mjs'

// 只为编辑器时间轴换色，不改镜头的排版、预览和视频帧里的颜色。
function timelineStyle(html) {
  const start = html.indexOf('function drawTimeline() {')
  const end = html.indexOf('function tlTime(ev)', start)
  if (start < 0 || end < 0) throw Error('JIZURA timeline changed')
  let draw = html.slice(start, end)
  for (const [source, name] of Object.entries({
    '#131316': 'surface', '#2b2b33': 'wave', '#3a3a44': 'beat', '#5d5a63': 'marker',
    '#6fb7c8': 'manual', '#f5a50c': 'accent', '#8e8a94': 'index',
    'rgba(236,231,225,0.85)': 'text', 'rgba(245,165,12,0.10)': 'selection',
    'rgba(245,165,12,0.16)': 'loop', 'rgba(255,255,255,0.18)': 'wave'
  })) {
    if (!draw.includes("'" + source + "'")) throw Error('JIZURA timeline color changed: ' + name)
    draw = draw.replaceAll("'" + source + "'", 'J.timeline.' + name)
  }
  return html.slice(0, start) + draw + html.slice(end)
}

// 从随包模组读取原版编辑台。保留完整排版、时间轴与编码器，只替换宿主接口和离线资源入口。
export function editorPage(source) {
  let html = JSON.parse(source.slice(source.indexOf('"<')).trim().replace(/;$/, ''))
  const adapt = (pattern, replacement) => {
    const changed = html.replace(pattern, () => replacement)
    if (changed === html) throw Error('JIZURA editor changed: ' + pattern)
    html = changed
  }
  html = html.replace(/<link [^>]*>|@font-face\s*\{[^}]*https:[^}]*\}/gi, '')
    // 分数缩放会得到 1050.4 这样的视口。窄屏条件必须与固定三栏严格互补。
    .replaceAll('1181px', '1051px').replaceAll('max-width: 1180px', 'width < 1051px')
    .replaceAll('max-height: 619px', 'height < 620px')
    .replace(/\sautofocus(?=[ >])/g, '')
    .replace(/let wake = null; try \{ if \(navigator.wakeLock\).*?\n/, 'const wake = null;\n')
    .replace("const maxH = fixedLayout() ?", "const maxH = S.mode === 'mobile' ? window.innerHeight * 0.34 : fixedLayout() ?")
    .replace(" + (restored ? ' · 上次的音乐' : '')", " + (restored ? ' · 当前曲目' : '')")
    .replace(/<button id="foliaBack".*?<\/button>/, '')
    .replace(/<a [^>]*href="https:[^>]*>(.*?)<\/a>/g, '$1')
  adapt("if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();",
    'J.startEditor = boot;')
  adapt('S.project = loadLocal();', 'S.project = mergeProject(J.opening);')
  // 工具栏和工作区共用表单作用域，避免标题输入与歌词输入取到不同的主题变量。
  adapt('<div id="app">', '<main id="app">')
  adapt('<main class="work">', '<div class="work">')
  adapt('  </main>\n</div>', '  </div>\n</main>')
  adapt(/<button class="terms-open linkish"[^>]*>[^<]+<\/button>/g,
    '<button type="button" class="terms-open link" aria-haspopup="dialog">导出内容的权利与许可</button>')
  // 紧凑模式的通用按键下限会覆盖设置页整行操作的高度。
  adapt('#app.is-mobile button, #app.is-mobile select,', '#app.is-mobile button:where(:not(.link)), #app.is-mobile select,')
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
    'loadAudioFile, restartPreview, exportRange, exportRangeLines, runExport, baseName, rangeSuffix, drawTimeline };')
  adapt('const np = mergeProject(JSON.parse(await f.text()));', 'const np = mergeProject(await J.readProject(f));')
  adapt("!window.confirm('要用 LRC", "!await J.ask('要用 LRC")
  // 复用主窗口的确认组件。重置只在用户确认后执行，避免内层对话框截断键盘和返回焦点。
  adapt(/<dialog id="resetDlg"[\s\S]*?<dialog id="termsDlg"[\s\S]*?<\/dialog>/, '')
  adapt(/  const dlg = \$\('termsDlg'\);[\s\S]*?dlg\.addEventListener\('click'.*?\n/,
    "  document.querySelectorAll('.terms-open').forEach(b => b.addEventListener('click', () => J.confirmAction('about')));\n")
  adapt(/  \$\('btnReset'\)\.addEventListener\('click',[\s\S]*?\$\('resetDlg'\)\.addEventListener\('close'.*?\n/,
    "  $('btnReset').addEventListener('click', async () => { if (await J.confirmAction('reset')) resetAll(); });\n")
  adapt("if (typing || $('termsDlg').open || $('resetDlg').open) return;", "if (typing || J.controlKey(e)) return;")
  // 只有同步键主动接管轻点和分镜节拍。切换倒数或结束时，空格和回车仍应操作当前控件。
  adapt("if (S.tap && (e.code === 'Space' || e.code === 'Enter') && !typing)",
    "if (S.tap && J.tapControl(e)) return;\n    if (S.tap && (e.code === 'Space' || e.code === 'Enter') && !typing)")
  adapt("$('tapPanel').hidden = true; $('btnTap').setAttribute('aria-pressed', 'false');",
    "const restore = $('tapPanel').contains(document.activeElement);\n" +
    "  $('tapPanel').hidden = true; $('btnTap').setAttribute('aria-pressed', 'false'); if (restore) $('btnTap').focus();")
  adapt("if (S.tap && e.code === 'Escape') { pause(); stopTap(); return; }",
    "if (S.tap && e.code === 'Escape') { e.preventDefault(); pause(); stopTap(); $('btnTap').focus(); return; }")
  adapt("const tag = (e.target && e.target.tagName) || '';",
    "if (e.defaultPrevented || e.isComposing || J.prompting()) return;\n    const tag = (e.target && e.target.tagName) || '';")
  adapt("$('btnPlay').textContent = '❚❚'; $('btnPlay').setAttribute('aria-label', '暂停');", "J.playState(true);")
  adapt("$('btnPlay').textContent = '▶'; $('btnPlay').setAttribute('aria-label', '播放');", "J.playState(false);")
  adapt("mb.textContent = AP.muted || AP.vol === 0 ? '静音' : '音量';", "J.volumeState(AP.muted, AP.vol);")
  adapt(/if \(!S.scrubbing\) \$\('scrub'\).value = [^;]+;/,
    "if (!S.scrubbing) J.rangeValue($('scrub'), Math.round(S.t / Math.max(0.001, S.plan.duration) * 10000));")
  // 由编辑器保管工程和撤销栈。设置页滑块只处理草稿、拖动和精确输入。
  adapt(/  const box = \$\('fxSliders'\);[\s\S]*?  lockBtn\('flash',/,
    "  J.renderSliders(FX, lockOn, toggleParamLock, (k, value) => {\n" +
    "    S.project.fx[k] = value; S.project.mood = null; replanSoon(120);\n" +
    "  });\n  lockBtn('flash',")
  adapt('el.hidden = false;\n  el.querySelector(\'.tour-step\')', "el.hidden = false; $('app').inert = true;\n  el.querySelector('.tour-step')")
  adapt("$('tour').hidden = true; TR.i = -1;", "$('tour').hidden = true; TR.i = -1; $('app').inert = false; $('btnTour').focus();")
  adapt('if (TR.i < 0) return;', "if (TR.i < 0 || e.isComposing || J.guideKey(e)) return;")
  adapt("el.querySelector('.tour-title').textContent = st.title;\n  el.querySelector('.tour-text').textContent = st.text;",
    "J.guideStep(el, i, st);")
  adapt("i === n - 1 ? '开始' : '下一步'", "i === n - 1 ? J.uiLabel('开始') : J.uiLabel('下一步')")
  adapt("el.innerHTML = opts(el, '全曲');", "el.innerHTML = opts(el, isEn() ? 'Full song' : '全曲');")
  adapt('<span class="tg-name">${label}</span>', '<span class="tg-name">${J.uiLabel(label)}</span>')
  adapt('><b>${label}</b>${escapeHtml(groupName', '><b>${J.uiLabel(label)}</b>${escapeHtml(groupName')
  adapt('只重新抽选这个镜头的编排">随机编排', '只重新抽选这个镜头的编排">${isEn() ? "Shuffle shot" : "重排镜头"}')
  adapt('只把这个镜头的手法随机化">一键随机', '只把这个镜头的手法随机化">${isEn() ? "Random shot" : "随机手法"}')
  // 上游依次写入英文和中文名称。只保存编辑控件需要的英文名，不改变引擎注册表或导出工程。
  const englishEnd = 'if (J.MOODS.horror) J.MOODS.horror.name = "Horror";'
  adapt(englishEnd, englishEnd + `
  const editorNames = new Map();
  for (const table of [J.STYLES, J.MOODS, ...J.GROUP_KEYS.map(group => J.registry(group))]) {
    for (const item of Object.values(table || {})) if (item?.name) editorNames.set(item, item.name);
  }
  J.linePartName = item => document.documentElement.lang === 'en'
    ? editorNames.get(item) || item?.name : item?.name;`)
  adapt('(J.LAYOUTS[cut.layout] || {}).name', 'J.uiLabel(J.linePartName(J.LAYOUTS[cut.layout]))')
  adapt("el.innerHTML = '<span class=\"hint\">此位置没有镜头</span>';",
    "el.innerHTML = '<span class=\"hint\">' + J.uiLabel('此位置没有镜头') + '</span>';")
  adapt("S.audio ? `自动 ${S.audio.bpm}` : '无'", "S.audio ? J.uiLabel('自动') + ' ' + S.audio.bpm : J.uiLabel('无')")
  adapt("'→ ' + J.LANG_LABEL[J.resolveLang(S.project)]", "'→ ' + J.uiLabel(J.LANG_LABEL[J.resolveLang(S.project)])")
  adapt("toast((S.project.lang === 'auto' ? '歌词语言：自动识别 → ' : '歌词语言：') + J.LANG_LABEL[l]);",
    "toast((S.project.lang === 'auto' ? J.uiLabel('自动识别') : J.uiLabel('歌词语言')) + ' → ' + J.uiLabel(J.LANG_LABEL[l]));")
  html = html.replaceAll("ln.interlude ? '〔间奏〕' : ln.text", "ln.interlude ? J.uiLabel('〔间奏〕') : ln.text")
  for (const key of ['k', 'v']) {
    const ref = 'J.LAYOUTS[' + key + ']'
    adapt('${' + ref + '.name}</option>', '${escapeHtml(J.linePartName(' + ref + '))}</option>')
  }
  adapt('${J.ENTER[c.enter].name} → ${J.EXIT[c.exit].name}',
    '${J.linePartName(J.ENTER[c.enter])} → ${J.linePartName(J.EXIT[c.exit])}')
  adapt("ol.appendChild(li); S.lineEls.push(li);",
    "if (isEn()) J.labelLine(li, i + 1, manual); ol.appendChild(li); S.lineEls.push(li);")
  adapt("tIn.title = own ?", "tIn.dataset.tip = isEn() ? (own ? 'Manual start. Clear to restore automatic timing.' : 'Automatic start. Enter a time to override.') : own ?")
  adapt('const label = ln.interlude ?', 'const label = ln.interlude && isEn() ? `[Interlude${ln.secs ? " " + ln.secs + " s" : ""}]` : ln.interlude ?')
  adapt("$('linesInfo').textContent =", "$('linesInfo').textContent = isEn() ? J.lineCounts(S.plan.lines.length, S.plan.cuts.length) :")
  // 时间轴的坐标和文字宽度都使用画布像素，不改变原来的拖柄命中与节拍吸附。
  adapt('const LT = S.project.timing.lineTimes || {};\n  for (const ln of S.plan.lines)',
    'const LT = S.project.timing.lineTimes || {};\n  const lineLabel = J.timeline.labels(x, w, dpr, S.plan.lines, TL, X);\n  for (const ln of S.plan.lines)')
  adapt('const on = ln.index === TL.drag || ln.index === TL.hover, man = LT[ln.index] != null;',
    'const number = lineLabel(ln, lx);\n    const on = ln.index === (TL.drag >= 0 ? TL.drag : TL.hover), man = LT[ln.index] != null;')
  adapt('on ? 2 * dpr : 1, top);', 'on ? 2 * dpr : 1, number ? top : 7 * dpr);')
  adapt("x.fillText(String(ln.index + 1).padStart(2, '0') + (ln.interlude ? ' 间奏' : ''), lx + 4 * dpr, 17 * dpr);",
    'if (number) x.fillText(number.text, number.left, 17 * dpr);')
  // 将整行设置、各镜头和动作按操作顺序分开。保留上游逐行绑定和镜头索引。
  adapt(/const cutOpts = .*?\n/,
    'const cutOpts = `<option value="">${isEn() ? "Auto" : "自动"}</option>` + [1, 2, 3, 4, 5, 6].map(n => `<option value="${n}">${n}</option>`).join("");\n')
  adapt(/<div class="meta"><span class="cuts"><\/span>[\s\S]*?class="lay pro-only"[^\n]+/,
    '<div class="meta">\n' +
    '  ${ln.interlude ? "" : `<div class="line-choices">\n' +
    '    <label>${isEn() ? "Shots" : "镜头数"}<select class="ncut" aria-label="${isEn() ? "Shots on line " + (i + 1) : "第 " + (i + 1) + " 行的镜头数"}">${cutOpts}</select></label>\n' +
    '    <label class="pro-only">${isEn() ? "Line layout" : "整行布局"}<select class="lay pro-only" aria-label="${isEn() ? "Layout of line " + (i + 1) : "第 " + (i + 1) + " 行的整行布局"}"></select></label></div>`}\n' +
    '  <div class="cuts pro-only"></div>\n' +
    '  <span class="tools">\n' +
    '    <button class="icon ghost edit" title="${isEn() ? "Edit lyrics" : "修改这一行的歌词"}" aria-label="${isEn() ? "Edit line " + (i + 1) : "修改第 " + (i + 1) + " 行的歌词"}">${ICON.pen}</button>')
  adapt("e.target.closest('button, select, input, .cuts')", "e.target.closest('button, select, input, .line-choices, .cuts')")
  adapt("if (k > 0) {\n        const tIn", "const pair = document.createElement('div'); pair.className = 'cut-pair';\n" +
    "      pair.dataset.shot = String(k + 1).padStart(2, '0');\n      if (k > 0) {\n        const tIn")
  adapt(/const pair = document.createElement\('div'\); pair.className = 'cut-pair';\s*pair.append\(tIn, sel\); cutsEl.appendChild\(pair\);\s*\} else cutsEl.appendChild\(sel\);/,
    'pair.append(tIn);\n      }\n      pair.append(sel); cutsEl.appendChild(pair);')
  html = html.replaceAll(`'<option value="">自动</option>'`, '`<option value="">${isEn() ? "Auto" : "自动"}</option>`')
  // 手法批量操作只影响筛选命中项。总数和每组计数也必须使用与按钮相同的候选集合。
  adapt('let total = 0, onAll = 0;', 'let total = 0, onAll = 0, random = 0;')
  adapt(/const shown = q \? items\.filter\(k => [^\n]+/,
    "const eligible = k => J.randomOk(S.project, g, k);\n" +
    "    const shown = items.filter(k => (!J.manualOnly || !eligible(k)) && (!q || (J.linePartName(tbl[k]) + ' ' + k).toLowerCase().includes(q)));")
  adapt('if (q && !shown.length) return;', 'if (!shown.length) return;')
  adapt('d.open = !!q || openGroups.has(g);', 'd.open = J.manualOnly || !!q || openGroups.has(g);')
  adapt('const onN = items.filter(k => en[k] !== false).length;', 'const onN = shown.filter(k => en[k] !== false).length;')
  adapt('total += items.length; onAll += onN;', 'total += shown.length; onAll += onN; random += shown.filter(k => en[k] !== false && eligible(k)).length;')
  adapt('${onN}/${items.length}', '${onN}/${shown.length}')
  adapt("const box = $('techLists'); box.innerHTML = '';", "const box = $('techLists'); J.resetChecks(); box.innerHTML = '';")
  adapt('<input type="checkbox" ${en[k] !== false ? \'checked\' : \'\'}>', '<span class="pv-check-slot"></span>')
  adapt(/l\.querySelector\('input'\)\.addEventListener\('change', e => \{ en\[k\] = e\.target\.checked;[^\n]+/,
    "syncChecks.set(k, J.techCheck(l, J.linePartName(tbl[k]), en[k] !== false, checked => {\n" +
    "        if (!l.isConnected) return;\n" +
    "        const delta = Number(checked) - Number(en[k] !== false);\n" +
    "        en[k] = checked; S.project.mood = null; onAll += delta;\n" +
    "        d.querySelector('.tg-cnt').textContent = shown.filter(x => en[x] !== false).length + '/' + shown.length;\n" +
    "        if (eligible(k)) random += delta; J.techCount(onAll, total, random); replanSoon(60);\n" +
    "      }));")
  adapt('data-a="on">全部开启', 'data-a="on">${isEn() ? "All" : "全部开启"}')
  adapt('data-a="off">全部关闭', 'data-a="off">${isEn() ? "None" : "全部关闭"}')
  adapt('data-a="flip">反选', 'data-a="flip">${isEn() ? "Invert" : "反选"}')
  adapt("$('techTotal').textContent = `${onAll}/${total}`;", "J.techCount(onAll, total, random);")
  adapt(/document\.querySelectorAll\('\.rngInfo'\).*?\n/, "J.rangeInfo(r, S.plan.duration);\n")
  adapt(/\$\('audioName'\).textContent = `\$\{f\.name\}.*?\n/,
    "J.audioInfo(f.name, J.fmtTime(S.audio.duration), S.audio.bpm, restored);\n")
  // 编码能力检查可能晚于下一次画幅或帧率变更，只允许最新结果更新导出按钮。
  adapt("async function codecNote() {", "let codecRequest = 0;\nasync function codecNote() {\n  const id = ++codecRequest;")
  adapt(/\$\('codecNote'\).textContent = vc \?.*?\n/,
    "if (id !== codecRequest || S.exporting) return;\n  J.codecInfo(vc, w, h, S.project.fps);\n")
  adapt("setText('准备中…');", "J.encoding(true); setText(isEn() ? 'Preparing…' : '准备中…');")
  adapt("setText(m); };\n  const t0", "setText(isEn() ? 'Exporting ' + Math.round(p * 100) + '%' : m); J.progress(p); };\n  const t0")
  adapt('txt.textContent = `完成 ${r.blob', 'txt.textContent = `${isEn() ? "Done" : "完成"} ${r.blob')
  adapt('txt.textContent = `完成 ${(blob.size', 'txt.textContent = `${isEn() ? "Done" : "完成"} ${(blob.size')
  adapt('.toFixed(0)}秒`;', '.toFixed(0)}${isEn() ? " s" : "秒"}`;')
  adapt('txt.textContent += `，已保存到“${fileName}”`;', 'txt.textContent += isEn() ? " · Saved " + fileName : `，已保存到“${fileName}”`;')
  adapt('S.exporting = null; S.need = true;', 'S.exporting = null; S.need = true; J.encoding(false); J.done(txt.textContent);')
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
  // 歌词输入会延迟重排。先提交尚未执行的重排，再用实际镜头决定是否需要空画面确认。
  adapt('function replan() {', 'function replan() {\n  clearTimeout(replanTimer); replanTimer = 0;')
  adapt(/if \(S\.exporting\) return;\n  \/\/ 大きな動画用[^\n]*/,
    'if (S.exporting || J.busy()) return;\n  J.flushPlan();\n' +
    "  if (!S.plan.lines.length && !await J.confirmAction('empty')) return;")
  adapt("txt.textContent = '错误：' + (e && e.message ? e.message : e);\n    console.error(e);",
    "txt.textContent = ac.signal.aborted ? '已取消导出' : '错误：' + (e && e.message ? e.message : e);")
  adapt("function play() {", "function play() {\n  J.previewStarted();")
  adapt('file = null;\n      txt.textContent', 'fileName = file.name; file = null;\n      txt.textContent')
  adapt('r.audioWanted && r.audio !== \'aac\'', 'r.audioWanted && !r.audio')
  adapt('} else if (S.project.includeAudio !== false && !S.audio && S.project.audioName)',
    "} else if (r.audio === 'opus') txt.textContent += ' · 部分播放器不支持 Opus，可单独导出 WAV'; else if (S.project.includeAudio !== false && !S.audio && S.project.audioName)")
  adapt('await J.saveFile(baseName() + rangeSuffix() + (kind ===', "if (await J.saveFile(baseName() + rangeSuffix() + (kind ===")
  adapt("+ '_png.zip', blob);", "+ '_png.zip', blob) !== 'saved') txt.textContent = '未保存图像序列';")
  // 列表由原版引擎同步重建。只在原操作仍属于当前列表时恢复焦点。
  adapt("const ol = $('lineList'); ol.innerHTML", "const restoreLine = J.beforeLines(); const ol = $('lineList'); ol.innerHTML")
  adapt('ol.appendChild(li); S.lineEls.push(li);', 'J.rowToggle(li, i); ol.appendChild(li); S.lineEls.push(li);')
  adapt("inp.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing)",
    "inp.addEventListener('keydown', e => { if (e.isComposing) return; if (e.key === 'Enter')")
  adapt("const was = li.classList.contains('open');",
    "if (e.detail > 1 && e.target.closest('.txt') && li.classList.contains('open')) return;\n      const was = li.classList.contains('open');")
  adapt("  $('linesInfo').textContent =", "  restoreLine?.();\n  $('linesInfo').textContent =")
  adapt("function startTap(from = 0) {\n  if (!S.plan.lines.length) return;",
    "function startTap(from = 0) {\n  if (!S.plan.lines.length || !$('lyrics').value.trim()) return J.tapEmpty();")
  adapt("if (S.mode !== 'easy') setMode('easy');", "J.beginGuide(); if (S.mode !== 'easy') setMode('easy');")
  adapt("$('app').inert = false; $('btnTour').focus();", "$('app').inert = false; J.endGuide(setMode);")
  adapt("  Object.assign(bub.style, { top: top + 'px', left: left + 'px' });",
    "  Object.assign(bub.style, { top: top + 'px', left: left + 'px' }); J.alignGuide(spot, bub, tg);")
  adapt("cutPickClose.addEventListener('click', () => { closeCutPick(); updateCutInfo(); });",
    "cutPickClose.addEventListener('click', () => J.closeShot(closeCutPick, updateCutInfo));")
  adapt('  fillCutPick();\n  lastCutIdx = -2; updateCutInfo();', '  fillCutPick();\n  lastCutIdx = -2; updateCutInfo(); J.focusCut();')
  adapt("const onKey = forced || cur;", "const onKey = forced || cur; const restoreCard = grid.contains(document.activeElement);")
  adapt('  queueThumbs(grid);', "  queueThumbs(grid); if (restoreCard && document.activeElement === document.body) J.focusCut();")
  // 保留原有的组内默认项，批量操作不得重新勾选筛选结果外的手法。
  adapt(/if \(g === 'layout' && !items\.some\(k => en\[k\] !== false\)\) en\.center = true;[\s\S]*?if \(g === 'cam'\) en\.push = true;/,
    `if (g === 'layout' && shown.includes('center') && !items.some(k => en[k] !== false)) en.center = true;
      const fallback = { enter: 'cut', exit: 'cut', hold: 'still', treat: 'none', bg: 'none', cam: 'push' }[g];
      if (fallback && shown.includes(fallback)) en[fallback] = true;`)
  adapt('const fillCards = () => shown.forEach(k => {', 'const syncChecks = new Map(); const fillCards = () => shown.forEach(k => {')
  adapt('const a = b.dataset.a;', 'const a = b.dataset.a; const before = shown.map(k => en[k] !== false);')
  adapt('openGroups.add(g); renderTech(); replan();', `openGroups.add(g);
      shown.forEach((k, index) => {
        const enabled = en[k] !== false;
        if (enabled === before[index]) return;
        const delta = enabled ? 1 : -1;
        onAll += delta;
        if (eligible(k)) random += delta;
        syncChecks.get(k)?.(enabled);
      });
      d.querySelector('.tg-cnt').textContent = shown.filter(k => en[k] !== false).length + '/' + shown.length;
      J.techCount(onAll, total, random);
      replan();`)
  adapt('S.project = np;', 'S.project = np; J.projectChanged();')
  adapt('S.project = mergeProject(null); S.project.lyrics', 'S.project = mergeProject(null); J.projectChanged(); S.project.lyrics')
  // 名称在引擎写入中文前已经单独保存。搜索、提示和摘要只取当前界面的展示名。
  adapt("if (!k) return '无';", "if (!k) return J.uiLabel('无');")
  adapt('return (tbl && tbl[k] && tbl[k].name) || k;', 'return J.linePartName(tbl?.[k]) || k;')
  adapt('tbl[k] ? tbl[k].name : k', 'tbl[k] ? J.linePartName(tbl[k]) : k')
  adapt('class="chip ${cls}"><b>${k}', 'class="chip ${cls}"><b>${J.uiLabel(k)}')
  adapt('(meta ? meta[2] : g)', '(meta ? J.uiLabel(meta[2]) : g)')
  adapt('<span>无</span></span>', "<span>' + J.uiLabel('无') + '</span></span>")
  adapt('b.title = key;', 'b.dataset.tip = J.linePartName(def);')
  adapt('<span>${escapeHtml(def.name)}</span>', '<span class="pv-card-label">${escapeHtml(J.linePartName(def))}</span>')
  adapt('<span>${escapeHtml(tbl[k].name)}</span>', '<span class="pv-card-label">${escapeHtml(J.linePartName(tbl[k]))}</span>')
  adapt(/l\.title = k \+ [^\n]+\n +if \(!J\.randomOk\(S\.project, g, k\)\) [^\n]+/,
    'J.techLabel(l, tbl[k], !eligible(k));')
  adapt('b.title = J.STYLES[k].desc;', 'b.dataset.tip = J.linePartName(J.STYLES[k]);')
  adapt('${J.STYLES[k].name}</span>', '${escapeHtml(J.linePartName(J.STYLES[k]))}</span>')
  adapt(/b\.title = st\.desc \+ [^\n]+/, 'J.techLabel(b, st, off);')
  adapt("function setBadges(d) {", "function setBadges(d) {\n  if (isEn()) return J.englishBadges(d);")
  adapt("J.MOODS[P.mood].name : '自定义'", "J.linePartName(J.MOODS[P.mood]) : J.uiLabel('自定义')")
  adapt('class="now-row"><span class="k">${k}', 'class="now-row"><span class="k">${J.uiLabel(k)}')
  adapt('escapeHtml(J.STYLES[P.style].name)', 'escapeHtml(J.linePartName(J.STYLES[P.style]))')
  adapt('P.colors.accentOn ? \'<span class="tagl">随机</span>\'', 'P.colors.accentOn ? \'<span class="tagl">\' + J.uiLabel(\'随机\') + \'</span>\'')
  adapt("row('编排', `", "row('编排', isEn() ? cuts.length + ' shots · ' + kinds + ' layouts' : `")
  adapt("row('特效', `", "row('特效', isEn() ? J.effectSummary(cuts) : `")
  adapt("msg = `风格：${J.STYLES[P.style].name}`;", "msg = J.uiLabel('风格') + ' · ' + J.linePartName(J.STYLES[P.style]);")
  adapt("msg = `氛围：${J.MOODS[r.mood].name}`;", "msg = J.uiLabel('氛围') + ' · ' + J.linePartName(J.MOODS[r.mood]);")
  // 操作结果与卡片共用同一个展示名。只改界面文案，不处理歌词、文件名和用户输入。
  adapt('function toast(m, cols) {', 'function toast(m, cols) {\n  if (isEn()) m = J.uiLabel(m);')
  adapt(/toast\(\(th \? [^\n]+?, r\.colors\.accentOn/,
    "toast(J.uiLabel('生成新方案') + (th ? ' · ' + themeName(th) : '') + ' · ' + " +
    "J.linePartName(J.STYLES[r.style]) + ' × ' + J.linePartName(J.MOODS[r.mood]), r.colors.accentOn")
  adapt('toast(e.target.checked ? msgOn : msgOff);',
    "toast(isEn() ? J.setFeedback(key, e.target.checked) : e.target.checked ? msgOn : msgOff);")
  adapt("toast(`从第 ${from + 1} 行开始轻点同步", "toast(isEn() ? 'Tap from line ' + (from + 1) + ' · ' + J.fmtTime(t0) : `从第 ${from + 1} 行开始轻点同步")
  adapt("toast(`为了不与前后的行交换顺序", "toast(isEn() ? 'Adjusted to ' + w.toFixed(2) + ' s to keep the line order' : `为了不与前后的行交换顺序")
  adapt("toast(`方案 ${j + 1}", "toast(`${J.uiLabel('方案')} ${j + 1}")
  adapt("toast(`已修改第 ${ln.index + 1} 行的歌词`);",
    "toast(isEn() ? 'Edited line ' + (ln.index + 1) : `已修改第 ${ln.index + 1} 行的歌词`);")
  adapt("toast(R2 ? `导出范围：第", "if (isEn()) return toast(R2 ? 'Export lines ' + (R2.from + 1) + " +
    "(R2.to > R2.from ? '–' + (R2.to + 1) : '') : 'Export the whole song');\n  toast(R2 ? `导出范围：第")
  for (const name of ['groupLabel(g)', 'lockName(k)']) {
    for (const prefix of ['已解锁：', '已锁住：'])
      adapt("toast('" + prefix + "' + " + name + ")", "toast(J.uiLabel('" + prefix + "') + J.uiLabel(" + name + "))")
  }
  adaptProjectActions(adapt)
  adaptTechniquePanel(adapt)
  adaptEditorLanguage(adapt)
  return timelineStyle(html)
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
  // 内嵌的上游脚本不经过打包器。只编译、不执行，避免替换残片直到打开编辑器时才报错。
  for (const [, source] of page.matchAll(/<script>([\s\S]*?)<\/script>/g))
    new Script(source, { filename: 'pv.html' })
  writeFileSync(join(outDir, 'pv.html'), page)
}

async function bundle(root) {
  const { outputFiles } = await build({
    entryPoints: [join(root, 'src/folia/pv/runtime.jsx')], outdir: 'pv', write: false,
    bundle: true, minify: true, jsx: 'automatic', target: 'chrome136',
    // 样式表里的 url() 必须直接使用图片地址。走文本加载器会再封一层 text/plain，遮罩为空。
    plugins: [{
      name: 'pv-inline-icons',
      setup(builder) {
        builder.onResolve({ filter: /\.svg$/ }, args => {
          if (args.kind !== 'url-token') return
          const data = readFileSync(resolve(args.resolveDir, args.path)).toString('base64')
          return { path: 'data:image/svg+xml;base64,' + data, external: true }
        })
        builder.onLoad({ filter: /\.svg$/ }, ({ path }) => ({
          contents: 'data:image/svg+xml;base64,' + readFileSync(path).toString('base64'), loader: 'text'
        }))
      }
    }],
    define: { 'process.env.NODE_ENV': '"production"' }
  })
  return outputFiles
}
