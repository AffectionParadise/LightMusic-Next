import { once } from './visualizerPatch.mjs'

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
