import { fileURLToPath } from 'node:url'

// 对接上游雾笺的排版、字形、雨滴和遮罩。仅时间跨段复用已显示行，换歌和调整布局参数都重新计算。
export function adaptNebbia(source, path, once) {
  if (path.endsWith('/nebbiaChars.ts')) {
    const typed = once(source, 'export interface NebbiaSourceLine {', 'export interface NebbiaSourceLine {\n    songRow?: number;')
    let code = once(typed, 'doodles: string[],\n): NebbiaSourceLine[]', 'doodles: string[], offset = 0,\n): NebbiaSourceLine[]')
    code = once(code, 'Math.imul(index + 1, 977)', 'Math.imul(offset + index + 1, 977)')
    return once(code, 'return { chars, words, t: line.startTime', 'return { songRow: index + offset, chars, words, t: line.startTime')
  }
  if (path.endsWith('/nebbiaLayout.ts')) {
    let code = once(source, 'li * 7919', '(line.songRow ?? li) * 7919')
    code = once(code, 'export interface NebbiaLayoutOptions {', `import type { LaidLine } from './nebbiaScene';
export interface NebbiaLayoutOptions {
    fixed?: ReadonlyMap<number, LaidLine>;
    lineRect: (line: LaidLine) => Box;`)
    return once(code, 'return lines.map((line, li) => {', `return lines.map((line, li) => {
        const old = line.songRow === undefined ? undefined : opts.fixed?.get(line.songRow);
        if (old && old.chars.length === line.chars.length) {
            const box = opts.lineRect(old);
            if (Number.isFinite(box.x0)) {
                placed.push({ box, until: visibleUntil(li), fogAt: old.fogAt,
                    linger: Math.max(visibleUntil(li), lingerUntil?.(li) ?? 0) });
            }
            return old.chars.map(c => ({ x: c.x, y: c.y, s: c.s, rot: c.rot }));
        }`)
  }
  if (path.endsWith('/nebbiaScene.ts')) {
    let code = once(source, 'lineModeOf(tuning.fade, i, seedHash)', 'lineModeOf(tuning.fade, l.songRow ?? i, seedHash)')
    code = once(code, 'glyphs.get(c.ch), li, i, tuning.warp', 'glyphs.get(c.ch), line.songRow ?? li, i, tuning.warp')
    code = once(code, 'applyAppear(line, tuning, li, seedHash', 'applyAppear(line, tuning, source[li].songRow ?? li, seedHash')
    code = once(code, 'export interface LaidLine {', 'export interface LaidLine {\n    songRow?: number;')
    code = once(code, 'seed: string | number,\n): LaidLine[] => {', 'seed: string | number, fixed: ReadonlyMap<number, LaidLine> = new Map(),\n): LaidLine[] => {')
    code = once(code, 'lingerUntil: i => lingerAt(i) + fadeOf(i),', 'lingerUntil: i => lingerAt(i) + fadeOf(i), fixed, lineRect,')
    code = once(code, 'const laid: LaidLine[] = source.map((line, li) => ({', 'const laid: LaidLine[] = source.map((line, li) => fixed.get(line.songRow ?? -1) ?? ({ songRow: line.songRow,')
    code = once(code, 'finishNebbiaScene(laid, source, tuning, seed);', 'finishNebbiaScene(laid, source, tuning, seed, li => fixed.has(source[li].songRow ?? -1));')
    return once(code, "} else if (by >= 0 && line.mode === 'fingers') {", "} else if (by >= 0 && line.mode === 'fingers' && !frozen(by)) {")
  }
  if (path.endsWith('/nebbiaMask.ts')) {
    let code = once(source, 'this.breath.drawLine(line, i, T, line.breathAt', 'this.breath.drawLine(line, line.songRow ?? i, T, line.breathAt')
    code = once(code, 'this.breath.drawLine(line, i, T, line.appearBreathAt', 'this.breath.drawLine(line, line.songRow ?? i, T, line.appearBreathAt')
    return once(code, 'this.drawLine(ink, line, i, T, tuning)', 'this.drawLine(ink, line, line.songRow ?? i, T, tuning)')
  }
  if (path.endsWith('/nebbiaGlyphs.ts'))
    return once(source, '    clear() {', `    trim(lines: { chars: { ch: string }[] }[]) {
        if (this.cache.size + this.model.size <= 512) return;
        const visible = new Set<string>();
        for (const line of lines) for (const c of line.chars) visible.add(c.ch);
        for (const pool of [this.cache, this.model]) {
            for (const key of pool.keys()) if (!visible.has(key)) pool.delete(key);
        }
    }

    clear() {`)
  if (path.endsWith('/nebbiaHits.ts'))
    return once(source, '    advance(T: number, energy: number, density: number, life: number, W: number, H: number) {', `    preserveAt(previous: NebbiaHits, T: number, life: number) {
        if (previous.lastBucket < 0 || Math.abs(T - previous.lastBucket * BUCKET) > 0.5) return;
        this.small = previous.small.filter(hit => hit.t >= T - life && hit.t <= T);
        this.lastBucket = previous.lastBucket;
        this.big = [
            ...this.big.filter(hit => hit.t < T - life),
            ...previous.big.filter(hit => hit.t >= T - life && hit.t <= T),
            ...this.big.filter(hit => hit.t > T),
        ];
    }

    advance(T: number, energy: number, density: number, life: number, W: number, H: number) {`)
  if (path.endsWith('/nebbiaGl.ts')) {
    // 水滴和凝露的中心、半径与手写遮罩仍按逻辑像素运算。只有片元缓冲和对应的
    // 视口改用实际输出尺寸，避免半分辨率画面仍重复光栅化两层全尺寸纹理。
    const playback = JSON.stringify(fileURLToPath(new URL('./pixiPausedFrames.ts', import.meta.url)).replaceAll('\\', '/'))
    let code = once(source, '    resize(W: number, H: number, dpr: number) {', `    private dropW = 1;
    private dropH = 1;
    resize(W: number, H: number, dpr: number) {`)
    code = once(code, 'this.mask.resize(W, H);', `this.mask.resize(W, H);
        this.dropW = isSoftwarePlayback() ? Math.min(this.W, this.canvas.width) : this.W;
        this.dropH = isSoftwarePlayback() ? Math.min(this.H, this.canvas.height) : this.H;`)
    code = once(code, 'gl.RGBA, this.W, this.H, 0, gl.RGBA', 'gl.RGBA, this.dropW, this.dropH, 0, gl.RGBA')
    code = once(code, 'gl.viewport(0, 0, this.W, this.H);', 'gl.viewport(0, 0, this.dropW, this.dropH);')
    return 'import { isSoftwarePlayback } from ' + playback + ';\n' + code
  }
  if (path.endsWith('/nebbiaSceneUpdate.ts'))
    return once(source, 'dressChar(out, glyphs.get(c.ch), li, i, tuning.warp)', 'dressChar(out, glyphs.get(c.ch), source[li].songRow ?? li, i, tuning.warp)')
  if (!path.endsWith('/createNebbiaRuntime.ts')) return
  const helper = JSON.stringify(fileURLToPath(new URL('./nebbiaWindow.ts', import.meta.url)).replaceAll('\\', '/'))
  let code = once(source, 'private buildToken = 0;', `private buildToken = 0;
    private rangeStart = -Infinity;
    private rangeEnd = Infinity;
    private pendingLayout = false;
    private reusable = false;
    private reuseSong: NebbiaSong | undefined;`)
  code = once(code, 'private rebuild() {', 'private rebuild(preserveWindow = false) {\n        if (!preserveWindow) this.reusable = false;')
  code = once(code, 'const { lines, seed, title, artist } = this.song;', `const { seed, title, artist } = this.song;
        const { lines, offset, start, end, tail } = nebbiaWindow(this.song.lines, this.input.currentTime.get());
        // 字形和涂鸦仍在异步加载时保留上一张已提交的画面，避免用新歌曲或参数绘制旧布局。
        this.pendingLayout = true;
        this.rangeStart = start;
        this.rangeEnd = end;`)
  code = once(code, 'this.tuning.doodle, doodles), this.tuning.credits ?', 'this.tuning.doodle, doodles, offset), tail && this.tuning.credits ?')
  code = once(code, 'const source = this.showText ?', `const T = this.input.currentTime.get();
            if (this.showText && (T < start || T >= end)) {
                this.rebuild(preserveWindow);
                return;
            }
            this.pendingLayout = false;
            let source = this.showText ?`)
  code = once(code, 'this.source = source;', `const merged = preserveWindow && this.reusable && this.reuseSong === this.song
                ? mergeNebbiaRows(source, this.source, this.laid, this.input.currentTime.get(), this.tuning.refog, this.song.lines.length)
                : { source, fixed: new Map<number, LaidLine>() };
            source = merged.source;
            this.source = source;`)
  code = once(code, 'this.laid = buildNebbiaScene(source, this.glyphs, this.tuning, { W: this.W, H: this.H, fontScale: this.fontScale }, seed);', 'this.laid = buildNebbiaScene(source, this.glyphs, this.tuning, { W: this.W, H: this.H, fontScale: this.fontScale }, seed, merged.fixed);\n            this.glyphs.trim(source);\n            this.reusable = true;\n            this.reuseSong = this.song;')
  code = once(code, 'this.hits = new NebbiaHits(hashVisualizerSeed(String(seed)));\n            this.rebuildHits();\n            this.spot.reset();', `const previousHits = merged.fixed.size ? this.hits : null;
            this.hits = new NebbiaHits(hashVisualizerSeed(String(seed)));
            this.rebuildHits();
            if (previousHits) this.hits.preserveAt(previousHits, this.input.currentTime.get(), NebbiaHits.lifeOf(this.tuning.refog, NEBBIA_FIXED.beadHold));
            else this.spot.reset();`)
  // 雾笺暂停后没有常驻的帧循环。等待上一帧时必须续约一次，且不推进动画时钟与遮罩。
  const queue = JSON.stringify(fileURLToPath(new URL('./retireContext.ts', import.meta.url)).replaceAll('\\', '/'))
  code = 'import { SoftwareFrames, softwareSceneRatio } from ' + queue + ';\n' + code
  code = once(code, 'this.gl.resize(this.W, this.H, dpr);', 'this.gl.resize(this.W, this.H, softwareSceneRatio(dpr));')
  code = once(code, 'private firstDrawn = false;', 'private firstDrawn = false;\n    private readonly frames = new SoftwareFrames();')
  code = once(code, 'this.gl.destroy();', 'this.frames.dispose();\n        this.gl.destroy();')
  code = once(code, 'if (!this.W || !this.H) return;', `if (!this.W || !this.H) return;
        if (!this.frames.begin(this.gl.drawContext, this.paused)) {
            this.requestFrame();
            return;
        }`)
  code = once(code, 'if (!this.firstDrawn) {', 'this.frames.end();\n        if (!this.firstDrawn) {')
  code = once(code, 'this.fontLines.tick(T);', `if (this.showText && (T < this.rangeStart || T >= this.rangeEnd)) {
            this.rebuild(true);
            return;
        }
        if (this.pendingLayout) return;
        this.fontLines.tick(T);`)
  const freeze = JSON.stringify(fileURLToPath(new URL('./nebbiaFreeze.ts', import.meta.url)).replaceAll('\\', '/'))
  return 'import { mergeNebbiaRows } from ' + freeze + ';\nimport { nebbiaWindow } from ' + helper + ';\n' + code
}
