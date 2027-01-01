import { once } from './visualizerPatch.mjs'

// 商籁的封面和片尾只依赖主题、元数据和尺寸。暂停换词也要交接新的段落，
// 但不需要反复载入同一套图标、重建片尾和边框。主题改变时仍走完整的预热和引用计数。
export function adaptSonnet(code) {
  const pending = '        const pendingIcons = await this.loadIconTextures(next.theme);'
  code = once(code, pending, `        if (isSoftwarePlayback() && this.options.paused && !this.songSwap && !signal?.aborted &&
            next.seed === this.options.songSeed && JSON.stringify(next.theme) === JSON.stringify(this.options.theme)) {
            this.options.program = next.program;
            this.options.theme = next.theme;
            this.clearScenes();
            this.renderOnce();
            return;
        }
${pending}`)
  // 控件调制值来自跨文档快照，引用不同并不代表滑杆移动过。
  code = once(code, '        this.options.modulation = modulation;', `        if (isSoftwarePlayback() && this.options.paused &&
            JSON.stringify(this.options.modulation) === JSON.stringify(modulation)) return;
        this.options.modulation = modulation;`)
  return limitTexture(code)
}

// 蛋彩画同一首歌切换词稿时，沿用当前片尾和边框。词段与图片池仍由场景自身清理。
// 重新选择主题、换封面配色或正在交叠两首歌时，继续走上游完整交接。
const keepTemperaPoster = `        if (isSoftwarePlayback() && this.options.paused && !this.songSwap.active && !staged &&
            next.seed === this.options.songSeed &&
            JSON.stringify(next.theme) === JSON.stringify(this.options.theme) &&
            JSON.stringify(next.coverColors ?? []) === JSON.stringify(this.options.coverColors ?? [])) {
            this.options.program = next.program;
            this.options.theme = next.theme;
            this.options.coverColors = next.coverColors;
            this.clearScenes();
            return;
        }
`

// 文闪打包了独立的蛋彩渲染器。只在换稿入口映射这份快照的参数，保留原有交接和强制清理。
export function adaptWenflashPoster(code) {
  const cut = '  commitSongContext(e, n) {'
  code = once(code, cut, cut + '\n    const next = e, staged = n;\n' + keepTemperaPoster)
  const current = '    const n = this.options.tuning;\n    if (n === e) return;'
  return once(code, current, current +
    '\n    if (isSoftwarePlayback() && this.options.paused && JSON.stringify(n) === JSON.stringify(e)) return;')
}

export function adaptTempera(code) {
  const track = '        this.options.songSeed = next.seed;'
  code = once(code, track, keepTemperaPoster + track)
  code = once(code, 'if (previous === tuning) return;',
    'if (previous === tuning || (isSoftwarePlayback() && this.options.paused && JSON.stringify(previous) === JSON.stringify(tuning))) return;')
  return limitTexture(code)
}

function limitTexture(code) {
  const ratio = 'resolveLyricPixelRatio(tuning.textureResolution, renderScale)'
  // 先按实际密度计算，保留更低的用户倍率与上游纹理池对齐。
  return once(code, ratio, 'Math.min(isSoftwarePlayback() ? 0.5 : Infinity, ' + ratio + ')')
}

// 52Hz 换稿沿用已经挂载的画布。重置波纹和旧字形时复用原有定位逻辑，
// 即使两稿的行号和位置相同，也要按新内容重建距离场与音节时间。
export function adaptRings(source) {
  let code = source.replaceAll('ctx.lines', 'lines')
  code = once(code, '    const hasLyrics = lines.some', `    let lines = ctx.readStageLines?.() ?? ctx.lines;
    let hasLyrics = lines.some`)
  code = once(code, 'resolution: Math.min(window.devicePixelRatio || 1, 2),',
    'resolution: Math.min(window.devicePixelRatio || 1, ctx.readStageLines ? 0.75 : 2),')
  const anchor = '      const time = ctx.lyricTime.get();'
  return once(code, anchor, `${anchor}
      const latest = ctx.readStageLines?.();
      if (latest && latest !== lines) {
        lines = latest;
        hasLyrics = lines.some(line => line.fullText.trim());
        text.hide(time);
        shownKey = undefined;
        openSlot = -1;
        lastTime = null;
      }`)
}
