// 宿主在桌面上也能切换到紧凑模式。输出尺寸由工程决定，不沿用手机浏览器的编码上限。
export function adaptProjectActions(adapt) {
  adapt(/  \/\/ スマホ: at most 1080p[^\n]*\n  const proj = S\.mode === 'mobile'[^\n]*\n  if \(proj !== S\.project\) toast\('手机版面最高以 1080p 导出'\);/,
    '  const proj = S.project;')

  // 编辑时允许延迟重排，按下命令时必须在读取时间、行号和导出范围之前完成它。
  adapt('let replanTimer = 0;', 'let replanTimer = 0;\nJ.flushPlan = () => { if (replanTimer) replan(); };')
  for (const start of ['function saveLrc() {', 'function startTap(from = 0) {'])
    adapt(start, start + '\n  J.flushPlan();')
  adapt("  $('btnAE').addEventListener('click', () => J.saveFile(",
    "  $('btnAE').addEventListener('click', () => { J.flushPlan(); J.saveFile(")
  adapt('J.planForAE(S.plan, S.project, exportRange()), null, 1)));',
    'J.planForAE(S.plan, S.project, exportRange()), null, 1)); });')

  // 工程和歌词都会替换当前文稿。选择后即作废更早的读取，确认框返回后也要重新核对。
  adapt('const np = mergeProject(await J.readProject(f));',
    'const data = await J.readProject(f);\n    if (!current()) return;\n    const np = mergeProject(data);')
  adapt('if (!f || S.exporting) return;\n  try {\n    const data = await J.readProject(f);',
    'if (!f || S.exporting) return;\n  const current = J.beginRead();\n  try {\n    const data = await J.readProject(f);')
  adapt("catch (err) { showMsg('无法打开项目');", "catch (err) { if (!current()) return; showMsg('无法打开项目');")
  adapt("if (f.size > 2e6) { toast('LRC 文件太大');", "const current = J.beginRead();\n  if (f.size > 2e6) { toast('LRC 文件太大');")
  adapt("catch (err) { toast('无法读取 LRC'); return; }",
    "catch (err) { if (current()) toast('无法读取 LRC'); return; }\n  if (!current() || S.tap) return;")
  adapt('if (J.isSubtitleText(text)) { const sub = J.srtToLyrics(text);',
    'if (!current() || S.tap) return;\n  if (J.isSubtitleText(text)) { const sub = J.srtToLyrics(text);')
  adapt('await openProjectFile(f); e.target.value = \'\';', "e.target.value = ''; await openProjectFile(f);")
  // 只有实际接收音频才作废宿主的提取。拖入歌词、工程或取消文件选择都保留当前音轨。
  adapt('if (f) loadAudioFile(f);', 'if (f) { J.selectAudio(); loadAudioFile(f); }')
  // 同时拖入两份文件时先标记换轨，避免等待歌词确认时到达的宿主音轨抢占选择。
  adapt('if (lyr) await openLyricFile(lyr); if (song) loadAudioFile(song);',
    'const previous = audioSeq; const reading = lyr && openLyricFile(lyr); const revision = J.readRevision(); ' +
    'if (song) J.selectAudio(reading); if (reading) await reading; ' +
    'if (song && previous === audioSeq && revision === J.readRevision()) loadAudioFile(song);')
}
