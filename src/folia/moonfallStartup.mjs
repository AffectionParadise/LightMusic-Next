import { once } from './visualizerPatch.mjs'

// 月落星阶从整首时间轴选行。播放时切行还会收到 onChange，若输入未变，
// 由下一次宿主帧接手。倒拖、较大幅度前跳、暂停和可见参数变更仍即时交付。
export function moonfallClient(source) {
  let code = once(source, 'const paint = () => {', `let lastLiveMs = -Infinity;
    const paint = (clockOnly = false) => {`)
  const live = 'const playing = !fixed && !paused;'
  // 沿用引擎的 120 毫秒连续时钟范围。暂停和静态预览清除基准，恢复播放必须先画首帧。
  code = once(code, live, live + `
        if (clockOnly && playing && positionMs >= lastLiveMs && positionMs - lastLiveMs < 120) return;
        lastLiveMs = playing ? positionMs : -Infinity;`)
  const change = 'const offChange = ctx.onChange(() => {'
  code = once(code, change, change + `
            const wasVisible = visible, previousTitle = title, previousOptions = optionsKey;
            const previousCover = coverUrl, previousFont = fontStack, previousSong = song;`)
  const updated = 'staticMs = staticInfoOf(ctx, song, staticIndex);\n            }\n            paint();'
  return once(code, updated, updated.replace('paint();', `paint(wasVisible === visible &&
                previousTitle === title && previousOptions === optionsKey && previousCover === coverUrl &&
                previousFont === fontStack && previousSong === song);`))
}

// 保留单份确定性的月面像素，重复进入时避免重新计算 360 × 360 次噪声和三角函数。
// 不缓存画布、引擎或封面。命中时也恢复生成结束时的随机序列位置。
function moonfallLayers(code) {
  const create = 'function createMoonfallStage(draft) {'
  let stage = once(code, create, 'let lastMoon;\n' + create)
  const moon = 'const m = canvas(360, 360);'
  stage = once(stage, moon, moon + `
      if (lastMoon?.color === targetTheme.moon) {
          m.putImageData(lastMoon.image, 0, 0);
          seed = lastMoon.seed;
          return m.canvas;
      }`)
  const upload = 'm.putImageData(img, 0, 0);'
  stage = once(stage, upload, upload + ' lastMoon = { color: targetTheme.moon, image: img, seed };')

  // 过渡可被下一次取色打断。新旧配色共用月面时只能释放旧天空。
  stage = once(stage, 'let fade;', `let fade;
    function releaseFade() {
        if (!fade) return;
        if (fade.sky !== sky.canvas) fade.sky.width = 0;
        if (fade.moon !== moon) fade.moon.width = 0;
        fade = void 0;
    }
    function releaseHalos() {
        for (const sprite of halos.values()) sprite.width = 0;
        halos.clear();
    }`)
  const blend = 'sky.drawImage(fade.sky, 0, 0, W, H);'
  stage = once(stage, blend, blend + ' releaseFade();')
  stage = once(stage, '} else fade = void 0;', '} else releaseFade();')
  stage = once(stage, 'if (mix >= 1) fade = void 0;', 'if (mix >= 1) releaseFade();')
  stage = once(stage, 'if (tintMoon) moon = makeMoon();', `if (tintMoon) {
        if (fade?.moon !== moon) moon.width = 0;
        moon = makeMoon();
    }`)
  stage = once(stage, 'if (halos.size >= 24) halos.clear();', 'if (halos.size >= 24) releaseHalos();')
  return once(stage, 'fade = void 0;\n\t\t\troot.remove();', `releaseFade();
        releaseHalos();
        for (const image of [moon, planet, grain.canvas, colorProbe?.canvas]) {
            if (image) image.width = 0;
        }
        root.remove();`)
}

// 台阶的可见范围还包括栏杆、吊坠与光晕，不能整级裁掉。只跳过四角都在同一侧
// 的面，以及原先就会被线段裁剪剔除的渐变。预留两个物理像素，保留边缘抗锯齿。
function trimTreadPaint(code) {
  const draw = 'function drawTread(t) {'
  let stage = once(code, draw, `function faceVisible(a, b, p, q) {
        const pad = 2 / dpr, right = W + pad, bottom = H + pad;
        return !(a[0] < -pad && b[0] < -pad && p[0] < -pad && q[0] < -pad ||
            a[0] > right && b[0] > right && p[0] > right && q[0] > right ||
            a[1] < -pad && b[1] < -pad && p[1] < -pad && q[1] < -pad ||
            a[1] > bottom && b[1] > bottom && p[1] > bottom && q[1] > bottom);
    }
    ${draw}`)
  const top = 'const A = orbit(q, .455, 0, z), B = orbit(q, r, 0, z);'
  stage = once(stage, top, top + ' const topVisible = faceVisible(a, b, B, A);')
  // 远处的简化面、近处的玻璃面和波峰使用同一组顶点。
  function guardFace(depth, vertices, fill, test) {
    const line = '\n' + '\t'.repeat(depth)
    const path = 'poly([' + vertices.map(point => line + '\t' + point).join(',') + line + '], ' + fill
    stage = once(stage, path, 'if (' + test + ') ' + path)
  }
  const corners = ['a', 'b', 'B', 'A']
  guardFace(3, corners, 'color(theme.glass,', 'topVisible')
  guardFace(3, corners, 'grad(a, b,', 'topVisible')
  guardFace(2, corners, 'grad(a, b,', 'topVisible')
  guardFace(2, ['a', 'b', 'R', 'L'], 'grad(a, b,', 'faceVisible(a, b, R, L)')
  const clip = 'a[0] < -w && b[0] < -w || a[1] < -w && b[1] < -w || a[0] > W + w && b[0] > W + w || a[1] > H + w && b[1] > H + w'
  stage = once(stage, 'if (' + clip + ') return;', 'if (outsideSegment(a, b, w)) return;')
  stage = once(stage, 'function grad(a, b, stops) {', `function outsideSegment(a, b, w) { return ${clip}; }
    function grad(a, b, stops) {`)
  const edge = 'segment(inner, outer, w * (main ? 2.02 : 1.46), grad(inner, outer,'
  return once(stage, edge,
    'const edgeWidth = w * (main ? 2.02 : 1.46); if (!outsideSegment(inner, outer, edgeWidth)) segment(inner, outer, edgeWidth, grad(inner, outer,')
}

export function moonfall(code) {
  // 只回读单个字形的小蒙版，显示、泛光和天空图层按所选画质保留 GPU 加速。
  const next = once(moonfallLayers(code), 'function canvas(w, h) {', 'function canvas(w, h, read = false) {')
  const mask = once(once(next, 'return s.getContext("2d");',
    'return s.getContext("2d", read ? {willReadFrequently:true} : undefined);'),
    'const stencil = canvas(144, 144);', 'const stencil = canvas(144, 144, true);')
  // 宿主帧、挂载测量和歌词行变更可能在同一显示帧内依次触发 update。
  // 只合并已经绘制的播放帧。暂停、静态预览和重新分配画布都需要立即更新。
  const update = 'function update(position, playing, lines, first, title, cover = null, pulse, interpolateHostTime = false) {'
  let stage = once(mask, update, `let paintedAt = null, queuedUpdate = 0, pendingPaint = 0, latestUpdate;
    function cancelMoonfallUpdate() {
        if (queuedUpdate) cancelAnimationFrame(queuedUpdate);
        if (pendingPaint) clearTimeout(pendingPaint);
        pendingPaint = queuedUpdate = 0;
        latestUpdate = undefined;
    }
    function deferMoonfallUpdate(args) {
        latestUpdate = args;
        if (queuedUpdate || pendingPaint) return;
        queuedUpdate = requestAnimationFrame(() => {
            queuedUpdate = 0;
            // 让宿主这一帧的最新进度优先。若宿主仍未绘制，再补上封面或歌词更新。
            pendingPaint = setTimeout(() => {
                const latest = latestUpdate;
                pendingPaint = 0;
                latestUpdate = undefined;
                if (latest) update(...latest, true);
            }, 0);
        });
    }
    function update(position, playing, lines, first, title, cover = null, pulse, interpolateHostTime = false, forcePaint = false) {`)
  const size = 'const resized = W !== root.clientWidth || H !== root.clientHeight || settings.quality !== renderQuality;'
  stage = once(stage, size, size + `
      const paintTime = playing ? document.timeline?.currentTime : null;
      if (!forcePaint && !resized && paintTime != null && paintedAt === paintTime) {
          deferMoonfallUpdate([position, playing, lines, first, title, cover, pulse, interpolateHostTime]);
          return;
      }
      cancelMoonfallUpdate();`)
  const frame = 'frame(clock / 1e3, now);'
  stage = once(stage, frame, frame + ' paintedAt = paintTime;')
  stage = once(stage, 'deactivate() {\n\t\t\tactive = false;', 'deactivate() {\n\t\t\tcancelMoonfallUpdate();\n\t\t\tactive = false;')
  stage = once(stage, 'dispose() {\n\t\t\tactive = false;', 'dispose() {\n\t\t\tcancelMoonfallUpdate();\n\t\t\tactive = false;')
  // 每帧最多检查 483 级台阶。先按原透明度和视野条件剔除不可见项，
  // 其余直接作为深度排序条目，避免再给每级台阶分配包装对象和闭包。
  const outside = '!visiblePoint(a, unit * .46) && !visiblePoint(b, unit * .46) && !visiblePoint(mid, unit * .46)'
  const shape = 'return createTreadShape(q, n, r, a, b, mid, alpha,'
  stage = once(stage, 'if (alpha < .002 || ' + outside + ') return;', '')
  stage = once(stage, shape, 'if (!(alpha > .002) || ' + outside + ') return null;\n        ' + shape)
  const tread = 'function createTreadShape(q, n, r, a, b, mid, alpha, shade) {\n\treturn {'
  stage = once(stage, tread, tread + '\n        depth: mid[3],')
  stage = once(stage, 'if (item.alpha > .002) layers.push({\n\t\t\t\t\tdepth: item.mid[3],\n\t\t\t\t\tdraw: () => drawTread(item)\n\t\t\t\t});',
    'if (item) layers.push(item);')
  stage = once(stage, 'for (const layer of layers) layer.draw();',
    'for (const layer of layers) { if (layer.draw) layer.draw(); else drawTread(layer); }')
  // 字幕投影的惩罚项和权重均非负。部分得分已不低于最优解，剩余投影不会改变锚点。
  const penalty = '2 * ((center[0] - W / 2) / unit) ** 2);'
  stage = once(stage, penalty, penalty + '\n                if (cost >= best) break;')
  stage = trimTreadPaint(stage)
  // 光层的线段使用投影后的屏幕坐标。纯色方端线用旋转矩形绘制，随后还原像素缩放。
  // 渐变仍沿原坐标描边。中等线宽按端帽面积差内缩，超过 4 像素时只处理长宽比至少 8 的线。
  const draw = 'stroke(a[0], a[1], b[0], b[1], w, col);'
  return once(stage, draw, `if (c === light && unit * dpr >= 480 && w > 0 && w * dpr <= 6) {
          const dx = b[0] - a[0], dy = b[1] - a[1];
          const d2 = dx * dx + dy * dy;
          const thin = w * dpr <= 2;
          if (thin ? d2 > 0 : d2 >= (w * dpr <= 4 ? 16 : 64) * w * w) {
              const len = Math.sqrt(d2);
              const inset = thin ? 0 : (1 - Math.PI / 4) * w / (2 * len);
              if (typeof col === "string") {
                  const ux = dx / len, uy = dy / len;
                  const cap = w * .5 - len * inset;
                  c.fillStyle = col;
                  c.setTransform(dpr * ux, dpr * uy, -dpr * uy, dpr * ux, dpr * a[0], dpr * a[1]);
                  c.fillRect(-cap, -w * .5, len + 2 * cap, w);
                  c.setTransform(dpr, 0, 0, dpr, 0, 0);
                  return;
              }
              c.lineCap = "square";
              stroke(a[0] + dx * inset, a[1] + dy * inset, b[0] - dx * inset, b[1] - dy * inset, w, col);
              c.lineCap = "round";
              return;
          }
      }
      ${draw}`)
}
