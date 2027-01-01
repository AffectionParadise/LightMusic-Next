// 模型、纹理原件仍由随包模组维护。只在构建时拆出资源，避免每次解析模块时
// 都把大段文本交给浏览器的脚本编译器和地址解析器。
export function emitSignalAssets(source, emit) {
  const assets = new Set()
  const result = source.replace(
    /(stageUrl|"(?:AvatarPlatform|TV)-[DMN]"):\s*"data:(application\/octet-stream|image\/png);base64,([a-zA-Z0-9+/=]+)"/g,
    (_, key, type, encoded) => {
      const model = key === 'stageUrl'
      const name = model ? 'signal-stage.glb' : 'signal-' + key.slice(1, -1) + '.png'
      const bytes = Buffer.from(encoded, 'base64')
      const valid = model
        ? type === 'application/octet-stream' && bytes.toString('ascii', 0, 4) === 'glTF'
        : type === 'image/png' && bytes.toString('hex', 0, 8) === '89504e470d0a1a0a'
      if (!valid || assets.has(name)) throw Error('失真频道资源与随包快照不一致 ' + name)
      assets.add(name)
      const id = emit({ type: 'asset', name, source: bytes })
      return key + ': import.meta.ROLLUP_FILE_URL_' + id
    }
  )
  if (assets.size !== 7) throw Error('失真频道模型或纹理缺失')
  return result
}

export function adaptSignalScreens(code, once) {
  // 软件光栅化时，多重采样和后处理会让尚未完成的帧堆积。复用原引擎的 FXAA 通路，
  // 仅收紧实时预览的绘制像素，不改变外层布局、交互坐标或原始歌词纹理。
  let next = once(code, 'const gl = r.getContext();',
    "const gl = r.getContext(); const preview = softwarePreview(gl, () => foliumHost.isPreview('mod:signal-channel:signal-channel'));")
  next = once(next, 'const scale = Math.min(1920 / width, 1080 / height, devicePixelRatio) * quality;',
    'const scale = preview.scale(width, height, Math.min(1920 / width, 1080 / height, devicePixelRatio) * quality);')
  next = once(next, 'const msaa = supported.includes(4)', 'const msaa = preview.limited() ? 0 : supported.includes(4)')
  next = once(next, 'draw: render,', 'draw: render, previewBusy: preview.busy,')
  next = once(next, 'return !disposed && world.needsFrame();\n\t\t},',
    'return !disposed && world.needsFrame();\n\t\t}, previewBusy: world.previewBusy,')
  next = once(next, 'window.removeEventListener("zilux2:gpu-starved", onGpuStarved);',
    'preview.release(); window.removeEventListener("zilux2:gpu-starved", onGpuStarved);')
  // 频道号要随歌词更新。其余侧屏只依赖各自的刷新时刻，沿用原来的错峰刷新。
  next = once(next, 'if (old !== ticks || lastCue !== cue)', 'if (old !== ticks || !lastCue || ((number || frame.reduced || index === 0) && lastCue !== cue))')
  // 只有顺序换句才能把当前纹理直接用作前一句。保留调色过渡前的画面，
  // 跳播、背景图案变化和换歌走原来的绘制路径。两张纹理循环使用，采样质量相同。
  next = once(next, 'mat.history.colorSpace = SRGBColorSpace;', `mat.history.colorSpace = SRGBColorSpace;
            mat.history.anisotropy = map.anisotropy;
            mat.previousInput = { value: mat.history };`)
  next = once(next, 'shader.uniforms.previousMap = { value: mat.history ?? map };',
    'shader.uniforms.previousMap = mat.previousInput ?? { value: map };')
  next = once(next, 'if (repaint) {\n\t\t\t\t\told = 0;', `if (repaint) {
                    if (frame.previous && frame.previous === lastCue && lastBackdrop === backdrop &&
                        (lastColors === colors || paletteSettling)) {
                        const prior = mat.map;
                        mat.map = mat.history;
                        mat.history = mat.previousInput.value = prior;
                        mat.lastPrevious = lastCue;
                        mat.previousColors = lastColors;
                        mat.lastBackdrop = backdrop;
                    }
                    old = 0;`)
  next = once(next, 'paint(g, cue, index, 0, colors, rows, backdrop);\n\t\t\t\t\tmap.needsUpdate = true;',
    'paint(mat.map.image.getContext("2d"), cue, index, 0, colors, rows, backdrop);\n                    mat.map.needsUpdate = true;')
  next = once(next, 'paint(history.getContext("2d"), frame.previous,',
    'paint(mat.history.image.getContext("2d"), frame.previous,')
  // 回填历史画面不能把当前句的高亮色也改掉。
  return once(next, 'mat.ink.value.set(style.wipe || style.sub || gold);',
    'if (metrics) mat.ink.value.set(style.wipe || style.sub || gold);')
}
