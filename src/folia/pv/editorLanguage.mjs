// 这里仅适配引擎在启动后生成的文案。文件名、用户文本和错误详情按原样拼接，不能整页替换。
export function adaptEditorLanguage(adapt) {
  adapt("function showMsg(m) { const el =", "function showMsg(m) { if (m) m = J.uiLabel(m); const el =")
  adapt("el.title = '音量 ' + Math.round(AP.vol * 100) + '%';", '')
  adapt('title="只重新抽选这个镜头的编排"', 'title="${isEn() ? \'Shuffle the layout of this shot\' : \'只重新抽选这个镜头的编排\'}"')
  adapt('title="只把这个镜头的手法随机化"', 'title="${isEn() ? \'Randomize techniques for this shot\' : \'只把这个镜头的手法随机化\'}"')
  adapt("inp.setAttribute('aria-label', `第 ${ln.index + 1} 行的歌词`);",
    "inp.setAttribute('aria-label', isEn() ? 'Lyrics for line ' + (ln.index + 1) : `第 ${ln.index + 1} 行的歌词`);")
  adapt("inp.title = '这里同样可以使用歌词语法", "inp.dataset.tip = isEn() ? 'Use / for cuts, * for emphasis, ! for flash, | for notes or [interlude 8] for a break. Enter to apply, Esc to cancel.' : '这里同样可以使用歌词语法")
  adapt("return f ? f[1] : k;", "return f ? f[1] : k === 'flash' ? '闪光' : k === 'koma' ? '抽帧' : k;")
  adapt("b.title = on ? LOCK_TITLE_OFF : LOCK_TITLE_ON;",
    "b.ariaLabel = (isEn() ? 'Lock · ' : '锁定 · ') + J.uiLabel(lockName(k));\n" +
    "  b.dataset.tip = isEn() ? (on ? 'Unlock for randomization' : 'Keep this value when randomizing') : on ? LOCK_TITLE_OFF : LOCK_TITLE_ON;")
  adapt("${k === 'green' ? '绿幕' : '黑底'}`;", "${J.uiLabel(k === 'green' ? '绿幕' : '黑底')}`;")
  adapt("if (!vc) $('eMP4').title = '此浏览器不支持导出 MP4（推荐 Chrome / Edge）';",
    `for (const id of ['btnMP4', 'eMP4']) {
    if (vc) delete $(id).dataset.tip;
    else $(id).dataset.tip = isEn() ? 'MP4 encoding unavailable. Try another size or frame rate.' : '此规格无法导出 MP4，请调整分辨率或帧率。';
  }`)
  adapt('toast(`已读取字幕文件', "toast(isEn() ? `Subtitles loaded · Lines ${sub.lines} · Breaks ${sub.gaps} · Use Undo to restore` : `已读取字幕文件")
  adapt('toast(`已读取 LRC', "toast(isEn() ? `LRC loaded · Timed lines ${n} · Use Undo to restore` : `已读取 LRC")
  adapt("toast(`导入的字体（${missing.join", "toast(isEn() ? 'Missing fonts · ' + missing.join(', ') + '. Using fallback fonts.' : `导入的字体（${missing.join")
  adapt("throw new Error(`导入的字体（", "throw new Error(isEn() ? 'Missing fonts · ' + [...new Set(lost)].join(', ') : `导入的字体（")

  // 编码器和界面分属两个脚本。J.uiLabel 在启动后可用，不能在声明 ZIP 常量时读取。
  for (const message of [
    '正在分析音频…', '无法载入：', '（已取消保存）', '（第一种方式失败，已改用其他编码器导出）',
    ' · 部分播放器不支持 Opus，可单独导出 WAV', '。未载入音乐，所以视频没有声音（请通过“载入音乐”重新载入）',
    '未保存图像序列', '已取消导出', '错误：', '（软件）', '此浏览器不支持视频编码（WebCodecs）。请用最新版 Chrome 或 Edge 打开。',
    '音轨编码不可用，请导出 WAV 或取消包含音乐', '编码器已停止', '编码器没有响应', '编码器没有输出', '音频编码失败：'
  ]) adapt("'" + message + "'", "J.uiLabel('" + message + "')")
  adapt(/new Error\(ZIP_TOO_BIG\)/g, "new Error(J.uiLabel(ZIP_TOO_BIG))")
  adapt("new Error('无法导出 MP4。请使用' + (file ? '' : '“大型视频用（直接保存为文件）”，或') + '降低分辨率、fps 或画质再试。详细：' + tried.join(' ／ '))",
    "new Error(J.uiLabel('无法导出 MP4，请降低分辨率、帧率或画质后再试。') + ' ' + tried.join(' / '))")
  adapt("new Error(`帧数不足（${outFrames}/${total}）`)", "new Error(J.uiLabel('帧数不足') + ' ' + outFrames + '/' + total)")
  adapt("fatal('音频编码中途停止了（' + aChunks + '）。请重新导出')", "fatal(J.uiLabel('音频编码中途停止，请重新导出') + ' · ' + aChunks)")
  adapt(/txt\.textContent \+= r\.audio \? '。此浏览器会把音频编码为 Opus[^\n]+/,
    "txt.textContent += J.uiLabel(' · 音频无法内嵌，请用 WAV 音轨合成');")
}
