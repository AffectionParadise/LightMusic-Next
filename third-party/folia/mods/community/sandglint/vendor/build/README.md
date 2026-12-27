# 流麻闪粉 Sandglint · 引擎构建源（AGPL-3.0 对应源码）

本目录是 `vendor/sandglint-engine.mjs` 的最小可重建源码与构建配置。引擎来自
**KaFuuChino2006/Zilux2 v1.4.0**（commit `68af644`，即 release `89dd6d5` 加默认配方修复）
的 `web/src`，按 Folia/Folium 1 移植要求修改；上游是 AGPL-3.0，本目录与整份源码一起按
AGPL-3.0 提供，许可证见模组根目录 `LICENSE`（复制自 Zilux2）。

## 目录

```
vendor/build/
  src/                     只含流麻闪粉构建实际加载的 22 个源文件（普通文件，已含下列修补）
  patches/                 仅改过的 7 个上游文件 vs Zilux2 68af644 的 unified diff
  vite.sandglint.config.ts Vite 构建配置（单文件、不压缩、chrome120）
  package.json / tsconfig.json
  README.md                本文件
```

`src/` 只放了构建流麻闪粉实际加载的 22 个文件，不包含 Zilux2 的 `audio/`、`airplay.ts`、播放器、
设置页等无关模块；其余上游源码请取 **KaFuuChino2006/Zilux2 v1.4.0 commit `68af644`** 的
`web/src`。22 个文件是：

- `src/sandglintEngineEntry.ts`（新增入口）
- `src/ui/sandglintStage.ts`、`src/ui/sandglint/{render,score,arrival,camera,director,settings}.ts`
- `src/ui/sandglint/{common,ink,fluid,flakes,lens,refine,image,arrival}.glsl` 与 `arrival.vert.glsl`
- `src/ui/letterStage/{layout,motion,inkMath}.ts`（入场姿态与字形盐值）
- `src/ui/lyricFont.ts`（Folia 字体桥，整体替换）
- `src/ui/sandglintFoliaLayer.ts`（新增透明层）
- `src/ui/coverColors.ts`、`src/ui/lyricStage.ts` 只被 `import type` 引用；Vite 转译时完全擦除，
  因此这里不复制这两份纯类型模块（需要 `tsc` 时从上游取）。

没有打包 `three`、`pixi` 或任何第三方运行时；构建产物不发起网络请求，也不读取
`localStorage` / `sessionStorage`（见下）。

## 重建

需要 Node 24 与 Folia 仓库已安装的构建依赖（Vite 8.4.2）。

```powershell
cd $env:FOLIA_ROOT\mods\sandglint\vendor\build
# 只借用依赖，不把 node_modules 打进模组；构建完可删掉这个 junction
New-Item -ItemType Junction -Path node_modules -Target $env:FOLIA_ROOT\node_modules
node node_modules\vite\bin\vite.js build --config vite.sandglint.config.ts
# 产物 dist-sandglint/sandglint-engine.mjs → 覆盖 vendor/sandglint-engine.mjs
Copy-Item dist-sandglint\sandglint-engine.mjs ..\sandglint-engine.mjs -Force
Remove-Item node_modules   # junction，仅删除链接
```

- 输出：`dist-sandglint/sandglint-engine.mjs`，ES module，不压缩、无 sourcemap，
  `build.lib.formats=['es']`、`rollupOptions.output.inlineDynamicImports=true`（Vite 8 会给出
  该选项 deprecation 警告，但会正确把 `import('./sandglint/render')` 内联进单文件）、
  `target: 'chrome120'`、`.glsl?raw` 由 Vite 原样内联为字符串。
- 产物大小约 137 KB（gzip ~47 KB），导出 `catalog`、`createSandglintEngine`、`normalizeSettings`。
- 本目录已用这 22 个文件实际重建：Vite 报告 `23 modules transformed`（含一个 Vite 内部模块）；
  产物 136,798 bytes，与提交的 `vendor/sandglint-engine.mjs` SHA-256
  `8a0010109f8397300adbad090c7cddf1d6004e3ad4c6473c0aa209829de941ed` 完全一致。
- Vite/esbuild 构建不做类型检查；这里不再附带完整 `web/src` 和 `tsconfig.build.json`，
  不直接从精简目录运行 `tsc`。需要可选类型检查时，从上游 v1.4.0 `web/src` 取
  `ui/coverColors.ts`、`ui/lyricStage.ts` 等纯类型依赖再检查。

## 相对上游 68af644 的改动

完整 diff 在 `patches/`；`src/` 里是打完补丁后的实际构建文件。

1. **`ui/sandglint/settings.ts`**（patch 01）
   - `read()` 不再读 `localStorage`，只返回 `{...defaults}`；`save()` 直接返回 `false`
     （Folia 由宿主 schema 持久化，面板永远传 draft，不会走存储路径）。
   - 上游的 v1–v5 旧默认值迁移留在 Zilux2；Folia 的默认统一采用 v1.4.0 的 v5 配方
     （零涡流、yaw -1、tilt 88、camFollow 150、aperture 80 等）。
2. **`ui/sandglintStage.ts`**（patch 02）
   - 删除模块顶层 `queuePrewarm()`：它会在页面加载 500 ms 后读 `zilux2.lumiere` 并预热
     全局 `mainCache`。Folia 始终传 draft，只用每次挂载独立的 cache。
   - `dispose()` 释放自己的 renderer cache：`generation++`、清空 `cache.renderer/loading`，
     对已就绪的 renderer 调 `dispose()`（见 patch 05 会 lose WebGL 上下文）；仍在 link 的
     renderer 在 `loadRenderer` 的 generation 检查里自我释放。原版把缓存留给页面复用，
     在 Folia 每次开关/预览都会挂载一次的场景会泄漏上下文。
   - 其它时序、相机、拖拽/滚轮、`onLyricFont` 清字模重排逻辑保持上游。
3. **`ui/lyricFont.ts`**（patch 03，整体替换）
   - 导出 `setFoliaFontStack(stack)`、`lyricFontStack(fallback, text?, mode?)`（返回宿主栈
     优先，空时才用 `fallback`）、`onLyricFont(listener)`（返回退订）。`setFoliaFontStack`
     变化时通知监听者，`sandglintStage` 的 `invalidate` 因此清空字模并重排。
   - 不读/写 `localStorage`，不读 Zilux2 字体偏好，不按语言覆盖；`lyricFontFamily`、
     `lyricFontOverrides`、`lyricFontFamilyFor`、`lyricLangOf`、`lyricDominantLang`、`modeFont`、
     `setModeFontFamily`、`setLyricFontFamily`、`applyLyricFontVar`、`reloadLyricFont` 等
     上游导出保留为兼容实现（Folia 只有一个宿主字体栈）。
   - 上游 `font`（黑体/宋体/圆体/楷体）只在宿主栈为空时决定后备字族；宿主栈非空时完整
     优先，不再叠 Zilux2 内置字族。
4. **`ui/sandglint/score.ts`**（patch 04）
   - `compileScore` 读取每行的 `keywordRanges`（Folia 主题 wordColors 按 Folia 规则算出的
     非重叠区间）：把跨区间的 token 在关键词边界拆开，拆出的 token 带 `keyword: '#rrggbb'`；
     时间按字符数分摊，`ticks`（上游为毫秒）同步切片。无关键词时与上游 token 完全一致。
   - `Lettering` 增加 `keywordColors: Float32Array`（每可见词 rgb + alpha 掩码），
     `sample()` 按行写入；标题兜底 cue 不带 keyword 区间，因此不会被误染。
   - 其它布局、逐字入场、逐词停留/融化、涡流、字模图集逻辑未改。
5. **`ui/sandglint/render.ts`**（patch 05）
   - 新增 uniform `KEYWORD_COLORS` 上传（每词 vec4）。`dispose()` 末尾调用
     `WEBGL_lose_context.loseContext()`，配合 stage.dispose 释放上下文。
6. **`ui/sandglint/common.glsl`**（patch 06）
   - 新增 `uniform vec4 KEYWORD_COLORS[24]`；`wordColor(w)` 在 `KEYWORD_COLORS[w].a > .5`
     时用宿主色，否则仍用 `WORD_COLORS[wordTimes[w].z]` 的 Zilux2 调色盘索引。歌词字模
     （ink.glsl）与颜料/闪粉（fluid/flakes）共用此函数，所以关键词色会同时进入字面与流动颜料。
7. **`ui/sandglint/ink.glsl`**（patch 07）
   - 关键词语洗（wash）乘 1.9 并加 0.22，上限 0.92：上游的调色盘着色只有 ~19% 颜料混入
     近白字面，宿主关键词若同强度会几乎看不出来；提高后主题色在字上清晰可辨（保留
     原斜面、阴影、闪点与融化路径）。
8. **新增 `ui/sandglintFoliaLayer.ts`**（不在 patch 内）
   - 透明背景模式下的 Canvas2D 歌词层：透明底、深色描边 + 阴影 + 白→颜料渐变字面、
     逐字入场（8 种 entry）、整句倾角、逐词/整句停留与融化、配色/关键词色、闪粉与
     流动方向。复用上游 `compileScore` 的 cue/token/ticks 与 `lyricFontStack`，并另算一份
     与上游 `layout()` 相同的排版框（size/width/rows/placement/height/tracking/spacing/weight）。
   - 局限：只画歌词与闪粉，不画流体颜料、3D 镜头、景深、胶片颗粒、辉光/bevel 的着色器
     细节；参数中相机/景深/流体/颗粒等对透明层无视觉影响（README 有清单）。
9. **新增 `sandglintEngineEntry.ts`**
   - 以 draft 模式调 `createSandglintStage(draft, () => {})`；每次挂载独立 cache。
   - 注入舞台 CSS（绝对定位铺满、`.is-on.is-ready` 淡入、自由视角时 canvas 接收指针、
     `sg-is-hidden` 隐藏 WebGL 舞台、透明层 z-index 2）。
   - `setSettings` 按上游 `read()` 规则钳制数值/校验枚举（兼容 select 字符串与数字下标），
     同步 draft（stage.update 通过 JSON 签名自动 `syncSettings`）与透明模式；`setLines`
     重建透明层分镜；`setFont` 调 `setFoliaFontStack`；`update` 逐帧驱动 stage 或透明层；
     `dispose` 调 stage.dispose + 透明层清理并移除根节点。
   - 透明模式不销毁 WebGL 舞台（仅 `visibility:hidden`），切回正常模式无需重新链接着色器；
     dispose 时才释放上下文。

## 透明背景为什么用 Canvas2D 层

上游 `image.glsl` 最后一个 pass 固定输出 `fragColor = (... , 1.)`，流体/flakes/文字全部
合成在整屏不透明缓冲里；要让背景像素 alpha=0 只能重写多 pass 合成并丢弃大部分画面
（或把字模从 3D 管线里单独再合成一次）。Folia 采用更可控的做法：透明模式隐藏 WebGL
舞台，用 `sandglintFoliaLayer` 只画歌词与闪粉，画布空闲像素 alpha 严格为 0，Folia 自己
的背景（包括浅色/彩色/深色）完整可见。正常模式仍是未改画面的 Zilux2 WebGL2 六程序引擎。

## 验证记录（2026-12-20，本机 SwiftShader）

- `node dev/folium/check.mjs sandglint`：no problem。
- `tests/unit.mjs`（Node）：上游 68af644 `settings.ts` 直接对照——48 sliders + 12 choices
  全部 key/label/默认/范围/步进/选项一致；v5 默认值（swirl 0、yaw -1、tilt 88、camFollow 150、
  aperture 80 等）一致；`optionsOf` 钳制/回退/字符串枚举；五语 i18n 非空、en/in/vi 无 CJK；
  wordColors 规则；bundle 无 `localStorage.getItem/setItem/removeItem` 与预加载、无字体文件。
- `tests/browser-test.mjs`（Chromium 1280×720 + 假 Folia 宿主，端口 4178）：第 1 节
  （正常 WebGL 默认画面、cameraMode/size/entry/flow/palette/quality/shadow/sentenceTilt/
  font 后备/showLyrics 逐项改变画面、followCover 换色、关键词改色/清空、宿主字体切换）
  全部通过；第 2 节的全参数极端组合在 SwiftShader 下过慢被中止，脚本已改为稳定值写法但
  未重跑完整套。`tests/verify-light.mjs` 15/15 通过（透明模式浅/彩色/深色背景、透明下
  全部参数写入、静态预览、dispose/remount、设置面板覆盖与五语）。结果文件：
  `$env:PORT_BUILD\sandglint-work\shots\browser-test.log`、`verify-light.log`；
  本目录不复制测试日志，只记录结论（见模组 README「验证」）。
- 预览图 `preview.jpg` / `preview-transparent.jpg` 为真实 Chromium 1280×720 截图
  （CDP `Page.captureScreenshot`，JPEG），透明图里的三色渐变、斜纹与
  `FOLIA · OWN BACKGROUND` 标记来自 harness 的宿主背景。
