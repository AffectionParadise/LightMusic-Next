# vendor/build — 失真频道引擎的对应源码与重建说明

`../signal-engine.mjs` 是这些源码经 Vite 8 打包出来的单文件产物（未压缩，约 13.93 MB，内嵌优化后的 stage.bin 与 6 张贴图）。
这里是 AGPL-3.0 要求的对应源码、构建配置与资源校验摘要；**不重复存放二进制资源**，只存放生成/优化脚本与 SHA-256 摘要。

## 文件

| 文件 | 来源 / 说明 |
| --- | --- |
| `signalEngineEntry.ts` | 本模组新增的引擎入口（`createSignalEngine`、`catalog`）。`draw()` 接收 Folia `wordColors`，按词表序列化缓存重建分镜；`font` 用 `null` / `''` 区分「没给过」与「明确给空」；`state()` 暴露 `font` / `wordColorsKey` / `keywordCues` / `scoreBuilds`。 |
| `signalWorld.js` | Zilux2 v1.3.18 `web/src/ui/signalWorld.js`，透明背景、内嵌资源与关键词着色的最小修改（见下）。 |
| `signalWorld.d.ts` | 原 `signalWorld.d.ts` + `setTransparent` / `viewState` / 第四个 `assets` 参数的类型。 |
| `signalFX.js` | Zilux2 v1.3.18 原文件，未改。 |
| `signalScore.ts` | Zilux2 v1.3.18 `web/src/ui/signalScore.ts`：新增 `wordColors` 入参、`Glyph.keywordColor`、`SignalScore.keywordCues` 诊断，并在 `glyphs()` 里把关键词色挂到实际绘制的字形上；其余分镜逻辑未动。 |
| `signalKeywords.ts` | 新增：Folia 关键词着色的纯算法（与 Folia `buildWordColorRanges` / 糖果飞行 `candyFolia.keywordColorRanges` 同规则），不依赖 Folia 应用代码。 |
| `signalSettings.ts` | Zilux2 v1.3.18 原文件，未改（仅作逻辑参考；模组里用纯函数 `optionsOf` 复刻，不读 `localStorage`）。 |
| `inkMath.ts` | Zilux2 `web/src/ui/letterStage/inkMath.ts` 原文件，未改（`hashStageSeed`）。 |
| `lyricFont.ts` | 构建用字体替身（改写自 Zilux2 `lyricFont.ts` 的接口）：`setFoliaFontStack(stack)` / `lyricFontStack(fallback, …, mode)` 把 Folia 字体栈排在最前。 |
| `optimize-stage.py` | 把上游 `stage.bin` 的 14 张内嵌 PNG 重编码为 1024px JPEG（质量 82），重建 bufferViews 偏移，把 16.4 MB GLB 减到约 6.56 MB；几何/材质/节点不动，供模组市场 16 MB 源码上限使用。 |
| `make-signal-assets.mjs` | 把优化后的 `stage.bin` 与 6 张电视贴图生成 `signalAssets.js`（data URL 模块 + 摘要）。 |
| `vite.signal.config.ts` | 构建配置：`lib` ESM、`inlineDynamicImports`、`minify:false`、`target:'chrome120'`、`publicDir:false`。 |
| `asset-manifest.json` | 资源源文件的字节数、SHA-256 与 base64 后大小（由生成脚本写出）。 |

## 对上游 `signalWorld.js` 的修改清单

1. `createSignalWorld(main, output, signal, assets = null)`：第四个参数 `assets` 为 `{ stageUrl, textures }`，
   优先于 `new URL('signal-v5/', document.baseURI)` 的 `fetch` / `TextureLoader.loadAsync`；不传时退回原行为。
2. 渲染器：`alpha:true, premultipliedAlpha:false`，`setClearColor(0x000000, 0)`。
3. optical pass 的 fragment shader：新增 `uniform float transparentBg` 与 `vec4 base = texture2D(tDiffuse,tuv)`；
   普通模式（`transparentBg = 0`）alpha 输出 1（与上游一致），透明模式输出 `clamp(base.a)`。
4. `tvMeshes`：记录带 CRT 的电视及其屏幕编号（`crt(num)`），供透明模式挑选分屏（101 / 2 / 4 / 5）与「01 ON AIR」（1）。
5. `stageVisibility` + `setTransparent(next)`：透明模式隐藏墙地顶、音箱、尘埃、装饰屏、主歌词大屏、灯罩、
   光晕与灯晕；保留分屏与 01 牌；相机到塔后（`cam.position.z < PIVOT.z`）切到主歌词大屏 `tv` + `trim`。
6. 透明模式下 `rig.uniforms.rigPower = 0`（不画体积光束/雾）并把 `lampGlowU` 清零（不画屏幕空间吊顶灯晕）。
7. `needsFrame()` 增加 `transparentDirty`；`viewState()` 增加 `transparent`；返回值增加 `setTransparent`。
8. `paint()` 的 `type(part, x, y, size)`：若 `part.chars` 有 `keywordColor`，保持原字号 / `ratio` / 字体 / 阴影 / 斜切，
   改成 `textAlign='left'` 并以 `-measureText(w).width / 2` 为起点按前缀宽度逐字形 `fillStyle = keywordColor || style.ink`
   绘制；无关键词时保持原来的单次 `fillText(w, 0, 0, 435)` 快路径。`metrics`（逐词进度）计算不变。
9. 没有改相机路径/取景、着色器光学效果、灯光与舞台逻辑、歌词分镜结构。

## 对上游 `signalScore.ts` 的修改清单

1. `signalScore(song, settings, reduced, wordColors = [])`：第四个参数为 Folia 主题的 `wordColors`（`[{word,color}]`）；
   返回类型 `SignalScore` = 原逐帧函数 + `keywordCues` 诊断字段。
2. `Glyph` 增加可选 `keywordColor`；`Span` / `Cue` 结构不变（颜色随 Glyph 在 `span`/`halves`/`tiles`/`rows` 间移动）。
3. `glyphs(line, end, wordColors)`：在词时间路径（补空格后）或回落路径（整行 trim）得到最终 `chars` 后，对
   `chars.map(c => c.text).join('')` 调 `keywordColorRanges`，按 UTF-16 偏移把颜色挂到覆盖的字形上。
4. 没有改歌词分段、镜头环绕计划、换句撞击计划、屏幕故障计划、逐词进度、`SignalFrame` 字段。

## 重建步骤

构建草稿目录（开发时）：`D:\folia\ck\port-build\signal-work\web`。

1. 取 Zilux2 v1.3.18 的 `web/src`、`web/scripts`、`web/tsconfig.json`、`web/package.json` 为底（`D:\folia\ck\Zilux2\web`）。
2. 覆盖以下文件（本目录文件 → 构建目录）：
   - `signalEngineEntry.ts` → `src/signalEngineEntry.ts`
   - `signalWorld.js`、`signalWorld.d.ts`、`signalFX.js`、`signalScore.ts`、`signalSettings.ts`、`signalKeywords.ts`、`lyricFont.ts` → `src/ui/`
   - `inkMath.ts` → `src/ui/letterStage/inkMath.ts`
   - `make-signal-assets.mjs` → `tools/make-signal-assets.mjs`
   - `vite.signal.config.ts` → `vite.signal.config.ts`
3. `node_modules`：把构建目录的 `node_modules` 指向有 `three@0.185.1`（上游要求 `^0.180.0`）与 `vite@8` 的安装
   （开发时是 junction 到 `D:\folia\folia-major\node_modules`；上游代码对 0.185.1 无 API 改动，实际渲染正常）。
4. 优化 GLB 与生成内嵌资源（原始 19 MB 资源目录不能直接内嵌，会超过市场 16 MB 上限）：

   ```powershell
   mkdir optim-assets
   python vendor/build/optimize-stage.py D:\folia\ck\Zilux2\web\public\signal-v5\stage.bin optim-assets\stage.bin
   copy D:\folia\ck\Zilux2\web\public\signal-v5\*.png optim-assets\
   node tools/make-signal-assets.mjs optim-assets src/signalAssets.js D:\folia\ck\port-build\signal-work\asset-manifest.optimized.json
   ```

   优化后 `stage.bin` 约 6,557,344 字节；加 6 张 PNG 的源资源总计约 9.2 MB。`signalAssets.js` 约 12.27 MB。

   生成后的 `src/signalAssets.js` 约 12.27 MB，含 `signalAssets.stageUrl` 与 `signalAssets.textures[name+'-'+k]`，
   以及 `signalAssetDigest`；核对 `asset-manifest.json` 里的 SHA-256 即可确认源资源一致。
   （`signalAssets.js` 是生成物，不放进 `vendor/build/`，避免在源码里存第二份 12 MB base64。）
5. 构建：

   ```powershell
   node node_modules/vite/bin/vite.js build --config vite.signal.config.ts
   ```

   输出 `dist-signal/signal-engine.mjs`（13,925,154 字节），复制为 `mods/signal-channel/vendor/signal-engine.mjs`。
6. 校验：`scripts/verify-signal-assets.mjs`（上游脚本）可核对源资源最小尺寸；`asset-manifest.json` 可核对摘要。

## 资源摘要（源数据）

见 `asset-manifest.json`；汇总（优化后）：stage.bin 6,557,344 字节（原版 16,437,176）；AvatarPlatform-D 463,602；AvatarPlatform-M 822,636；AvatarPlatform-N 404,934；TV-D 242,339；TV-M 241,980；TV-N 471,891。总计 9,204,726 字节；嵌入为 data URL 后 `signalAssets.js` 12,274,336 字节；引擎产物 13,925,154 字节；模组目录约 14.8 MB，低于模组市场 16 MB 源码上限。

## 许可

上游 Zilux2 与本模组均为 AGPL-3.0-only；完整条款见模组根目录 `LICENSE`。
three.js 0.185.1（MIT）随引擎打包，完整 MIT 条款见上一层 `LICENSE-THREE.txt`。
