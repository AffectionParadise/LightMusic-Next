import { once } from './visualizerPatch.mjs'
import { fileURLToPath } from 'node:url'

// 来自随包 Folia 0.8.6 的歌曲交接与町景渲染器（AGPL-3.0）。只在构建时改写。
export function songHandover(code) {
  // 同曲换文件可能首行、行数和分词都不变，只改后几句、原词时刻或读音。
  // 端口交接的数组是独立快照。每个非空快照只生成一次内容键，保留上游对原位分词的检测。
  code = once(code, 'export const getLyricsSignature = (lines: Line[]): string =>', `const lyricBodies = new WeakMap<Line[], string>();
const lyricBody = (lines: Line[]) => {
    let body = lyricBodies.get(lines);
    if (body === undefined) {
        body = JSON.stringify(lines);
        lyricBodies.set(lines, body);
    }
    return body;
};
export const getLyricsSignature = (lines: Line[]): string =>`)
  return once(code, "lines[0]?.fullText ?? ''", 'lyricBody(lines)')
}

const helper = JSON.stringify(fileURLToPath(new URL('./pixiPausedFrames.ts', import.meta.url)).replaceAll('\\', '/'))

export function machiSong(code) {
  // 天气取决于种子、时间和调校，调色板取决于种子、主题和街景。重复设置同一个目标也会
  // 启动颜色插值并重绘天空。暂停换词仅更新牌面，主题、调校和本地时钟仍由各自的入口处理。
  // 同一套调校经端口复制后会改变对象身份。重复设置镜头会在交接歌词前唤醒旧画面。
  code = once(code, 'if (previous === tuning) return;',
    'if (previous === tuning || (isSoftwarePlayback() && JSON.stringify(previous) === JSON.stringify(tuning))) return;')
  code = once(code, '        this.refreshEnvironmentTarget();\n        const sceneId = resolveMachiSceneId(this.tuning, song.seed);',
    `        const keepScene = !seedChanged && this.paused && !this.staticMode && this.fadePhase === 'idle'
            && !this.pendingScene && isSoftwarePlayback();
        if (!keepScene) this.refreshEnvironmentTarget();
        const sceneId = resolveMachiSceneId(this.tuning, song.seed);`)
  code = once(code, 'this.blend.setTarget(palette, this.staticMode);\n            this.stage.swapSong(song,',
    'if (!keepScene) this.blend.setTarget(palette, this.staticMode);\n            this.stage.swapSong(song,')
  return 'import { isSoftwarePlayback } from ' + helper + ';\n' + code
}

export function machiScreen(code) {
  // 上游 setContent 会先把旧歌的当前行写回刚清空的缓存。下一次 show 同行号就会命中旧图。
  // 三种街景都在 setContent 后重置 boardTarget，由 direct 交付真正的新行。
  const old = `        this.pool.forEach(slot => { slot.key = ''; });
        const target = this.target;
        this.target = null;
        if (target) this.show(target, this.lines, true);`
  code = once(code, old, `        this.resetLyrics();
    }

    resetLyrics() {
        this.pool.forEach(slot => { slot.key = ''; });
        this.target = null;
        this.pendingSlot = null;
        this.switchElapsed = SWITCH_SECONDS;`)
  code = once(code, 'if (immediate || !this.slot) {', 'if (immediate || !this.slot || !this.slot.key) {')
  // 保留原始排版坐标和逐字进度。画笔按目标画布缩放，软件播放只上传半宽招牌，
  // 无需在每次换行时从两层字形重新生成整条 mip 链。字幕仍按窗口尺寸绘制。
  code = once(code, 'const canvas = createCanvas(TEXTURE_WIDTH, half * 2);',
    'const canvas = isSoftwarePlayback() ? createCanvas(TEXTURE_WIDTH / 2, Math.ceil(half / 2) * 2) : createCanvas(TEXTURE_WIDTH, half * 2);')
  // 每次换行都需要从二维画布读取像素交给 Three。首次建立上下文时就声明读回用途，
  // 避免软件后端先把字形排进同一个繁忙的图形队列，再为纹理上传等待结果。
  code = once(code, 'const texture = new THREE.CanvasTexture(canvas);',
    "if (isSoftwarePlayback()) canvas.getContext('2d', { willReadFrequently: true });\n            const texture = new THREE.CanvasTexture(canvas);")
  code = once(code, 'texture.anisotropy = 8;', `if (isSoftwarePlayback()) {
                texture.generateMipmaps = false;
                texture.minFilter = THREE.LinearFilter;
            } else texture.anisotropy = 8;`)
  return 'import { isSoftwarePlayback } from ' + helper + ';\n' + code
}

export function machiSigns(code) {
  // 同曲换词只使歌词屏失效。保留新内容供加油站的时长牌、跑马灯及全息字读取。
  // 主题、歌曲信息、场景调色、字体或图标有变化时仍按原流程重画静态灯箱与海报。
  return once(code, '        this.content = content;', `        const previous = this.content;
        this.content = content;
        if (previous && previous.song.lines !== content.song.lines) {
            const artwork = ({ song, palette, font, icons, fallbacks, theme }: typeof content) =>
                JSON.stringify([song.seed, song.title, song.artist, song.album, song.isInstrumental,
                    palette, font, icons, fallbacks, theme.name, theme.provider, theme.description, theme.wordColors]);
            if (artwork(previous) === artwork(content)) {
                this.screen.resetLyrics();
                return;
            }
        }`)
}
