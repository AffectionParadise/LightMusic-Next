# 失真频道 Signal Channel

Folia / Folium 的「失真频道」3D 歌词样式：歌词被拆到一座 CRT 电视塔的四个分屏里，上面是「01 ON AIR」牌；镜头会随机绕塔环转，电视画面换故障样式、吊顶灯和四盏聚光灯在阵型间平滑切换，换句时还能触发弹性镜头撞击。

这个版本不是仿写：画面由 **Zilux2 自己的失真频道引擎**产生（`vendor/signal-engine.mjs`，Zilux2 v1.3.18 的 `signalWorld.js` / `signalFX.js` / `signalScore.ts` / `signalSettings.ts` 整段移植）。模组只负责把 Folia 的歌词、封面、字体、时钟、音频和设置喂进去。默认参数下，正常模式与 Zilux2 的失真频道一致：Three.js 电视塔舞台、`stage.bin` GLTF 模型、6 张 PBR 贴图、Bloom + 光学后处理、分屏故障、灯阵与镜头撞击都在。

另外加了 Folia 专用的 **透明背景** 开关（放在设置面板顶部、五个分页都常驻可见的醒目卡片里）：隐藏整块舞台与光束，只留下四块歌词电视与「01 ON AIR」牌（镜头转到塔后时换成整句歌词大屏），画布其余部分真正透明，Folia 自己选的背景直接透出。

样式还全面接入宿主：**只使用 Folia 的 `resolveFontStack`**（不内置字体，字体栈为空时回退引擎字族）；**支持 Folia 主题的关键词着色 `wordColors`**——命中的关键词在四块歌词分屏与整句大屏里按宿主给的颜色逐字绘制，主题变化（包括暂停时）即时重绘；译文/罗马音交给 Folia 共享副字幕层。

![失真频道（正常舞台）](https://folium-compound.cielaniska.top/previews/signal-channel-1.0.0.jpg)

[上游模组包（ZIP）](https://folium-compound.cielaniska.top/downloads/signal-channel-1.0.0.zip)还提供两张截图。

- `preview-transparent.jpg` 展示透明背景。四块歌词分屏与「01 ON AIR」牌下方可见 Folia 背景，关键词「频道」「失真」按宿主 `wordColors` 上色。
- `preview-settings.jpg` 展示「撞击」设置页。透明背景卡片常驻五个分页顶部，左侧电视展示宿主的关键词着色效果。

- 模组 id：`signal-channel`；注册歌词样式 local id：`signal-channel`（完整 mode id `mod:signal-channel:signal-channel`）
- 版本：1.0.0
- 作者：furry-maimai-fork（https://github.com/furry-maimai-fork）
- 上游：Zilux2 v1.3.18（KaFuuChino2006/Zilux2，AGPL-3.0）
- 权限：无。纯渲染端：没有 `main` 入口，不读写宿主数据。除了内嵌资源，只有在「跟随封面」生效时才会用 Folia 已经提供的封面地址额外做一次只读取色（同一 URL 的独立图片/fetch 请求），不请求其它网络地址。
- 依赖：Folium 1，Folia `>= 0.8.0`，需要 WebGL2。
- 界面语言：`zh-CN` / `zh-TW` / `en` / `in` / `vi`；设置 schema 的 label / group / description / options、面板分页、按钮、提示、数值单位和错误提示都跟着 Folia 的语言切换。`mod.json` 的 `name` / `description` 是 Folium 1 的单语言字段，模组列表里那一行仍是中文。

## 设置

设置面板是按 Zilux2 的 `worldSettingsPanel.ts` 改组的 **自定义面板**（`settingsPanel`），五个分页：**频道 / 配色 / 灯光 / 镜头 / 撞击**。全部 42 个字段（上游 41 个信号参数 + Folia 专用的 `transparentBackground`）都在面板里有控件，不依赖 Folia 自动表单；全部参数也会写进 Folia 的视觉配置并随导入导出保存。

- 数值：滑杆（步进与 Zilux2 面板一致）；开关：关闭 / 开启 两段按钮；枚举：分段按钮。
- **透明背景卡片常驻面板顶部**：在分页按钮之上，`Folia 专用` / `即时生效` 标签、已开启/已关闭状态、关闭/开启按钮与完整说明；切到任何分页都在，不用去「频道」里找。卡片写同一个 `transparentBackground` 字段，可播放中即时切换。
- 多选 bitmask 拆成独立按钮：`turnStyles` 8 种镜头失真、`lightStyles` 6 种灯光样式；`lightStyles` 在面板里至少保留一种（点最后一种不会取消）。`optionsOf` 对值 0 回退到 63（六种全开，与上游 `signalOptions` 一致）；schema 本身会原样存 0，只有外部配置能造出这个状态，面板读到时也按 63 显示。
- 布尔三件套 `randomPalette` / `followCover` / `invert` 都单独可调；面板顶部另有「配色方式」四段按钮（冷光开场 / 暖光开场 / 跟随封面 / 随机配色）一次写入这三个值。
- 「恢复默认」按钮写回 `settings.reset()`。
- 兼容 `settings.set({ key: value })`（桌面版 Folium）与 `settings.set(key, value)`（Lite 自定义面板）两种写法，`settings.onChange` 时同步所有控件。
- 面板继承 `currentColor`、`--folium-accent`（回退 `--st-accent`）和半透明 `color-mix()` 底色；浅色、深色主题都可读可点。

### 参数总表

默认值逐项等于 Zilux2 v1.3.18 的 `signalDefaults`（`transparentBackground` 是 Folia 新增，默认 `false`）。

| 分页 / 分组 | 字段 | 面板名称 | 默认 | 范围 / 选项 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 面板顶部（常驻卡片） | `transparentBackground` | 透明背景 | `false` | 关 / 开 | Folia 专用。打开后隐藏舞台，只留歌词电视与亮部，画布透明；可播放中即时切换。 |
| 频道 / 电视画面 | `glitch` | 电视故障 | `80` | 0–100 | 每个电视屏的故障强度；0 关闭。 |
| 频道 / 电视画面 | `flicker` | 电视频闪概率 | `30` | 0–100 | 电视随机出现短暂 CRT 频闪的概率。 |
| 频道 / 电视画面 | `transition` | 文字出入场 | `80` | 0–100 | 换句时文字与屏幕内容的进出场强度。 |
| 频道 / 电视画面 | `backdrop` | 歌词背景 | `-1` | -1–12 | `-1` 自动随机；`0..12` 固定主题：原版辉光、放射夕阳、警示胶带、复古海报、监听磁带、霓虹网格、条码标签、水墨印章、重影字、街头色块、星月夜空、故障封面、心电律动。面板画成 14 个按钮。 |
| 频道 / 故障切换 | `switchMode` | 换句方式 | `mix` | `mix` / `sync` / `sweep` | 随机同时 / 顺序、同时切换、顺序切换。 |
| 频道 / 故障切换 | `wordSwitch` | 逐词换样式概率 | `45` | 0–100 | 每个唱词开始时各屏单独换一次故障样式的概率。 |
| 频道 / 故障切换 | `sweepGap` | 顺序间隔 | `65` | 0–250 ms | 顺序切换时相邻屏之间的等待。 |
| 配色 / 舞台配色 | `randomPalette` | 随机配色 | `true` | 关 / 开 | 每换一句随机抽四种颜色重组舞台；优先于下面两项。 |
| 配色 / 舞台配色 | `followCover` | 跟随封面 | `false` | 关 / 开 | 按封面主色给灯光、歌词、电视画面取色；随机配色打开时失效。 |
| 配色 / 舞台配色 | `invert` | 反色开场 | `false` | 关 / 开 | 冷光与暖光开场互换；随机配色或跟随封面打开时失效。 |
| 灯光 / 舞台灯光 | `spotlights` | 舞台聚光灯 | `100` | 0–100 | 四盏聚光灯在几套阵型间平滑切换并照到电视塔上。 |
| 灯光 / 舞台灯光 | `glow` | 辉光强度 | `75` | 0–100 | 泛光与补光；0 关闭 Bloom。 |
| 灯光 / 舞台灯光 | `beamSource` | 聚光灯律动 | `sound` | `sound` / `beat` | 跟随声音（低频响度）或跟随节拍（鼓点脉冲）。 |
| 灯光 / 灯光样式 | `lightStyles` | 灯光样式 | `63` | 0–63（6 位） | 交叉 X、双高双低、反向交叉、中央光柱、四角拱门、阶梯斜排；bit 0..5。至少保留一种。 |
| 灯光 / 灯光样式 | `lightRandom` | 随机漫游 | `true` | 关 / 开 | 开：随机绕到其它已启用样式；关：顺序轮换。面板也叫「切换方式」。 |
| 灯光 / 灯光样式 | `styleSource` | 换型触发 | `sound` | `sound` / `beat` | 换型按声音或节拍驱动。 |
| 灯光 / 灯光样式 | `lightEvery` | 换型节拍 | `8` | 1–16 拍 | 每 N 拍切换一次灯光样式。 |
| 灯光 / 灯光样式 | `lightGlide` | 换型过渡 | `40` | 0–100 | 样式切换的缓动长度。 |
| 灯光 / 吊顶灯具 | `lampFlow` | 变色幅度 | `100` | 0–100 | 六个风扇灯与中央灯盘的顺次渐变幅度。 |
| 灯光 / 吊顶灯具 | `lampFlowSpeed` | 变色速度 | `200` | 0–200 | 颜色流动速度。 |
| 灯光 / 吊顶灯具 | `audioPulse` | 音频律动 | `150` | 0–150 | 0 关闭音频律动（灯具与舞台灯改按满律动峰值常亮）。 |
| 灯光 / 吊顶灯具 | `lampSource` | 灯具律动 | `sound` | `sound` / `beat` | 吊顶灯具单独的律动来源。 |
| 镜头 / 镜头节奏 | `chance` | 随机环绕概率 | `35` | 0–100 | 每句触发一次自动环绕的概率。 |
| 镜头 / 镜头节奏 | `restMs` | 环绕后停留 | `0` | 0–8000 ms | 两次环绕之间额外停留；0 为不额外停留。 |
| 镜头 / 镜头特效 | `cameraGlitch` | 镜头故障 | `55` | 0–100 | 自动环绕与快速运镜时的全屏错位/扫描线强度。 |
| 镜头 / 镜头特效 | `turnFx` | 旋转失真 | `75` | 0–100 | 自动环绕开始时的全屏镜头失真强度。 |
| 镜头 / 镜头特效 | `turnMs` | 失真时长 | `900` | 100–4000 ms | 每次环绕开始后失真保留的时长。 |
| 镜头 / 镜头特效 | `turnStyles` | 旋转失真样式 | `12` | 0–255（8 位） | 横带错位、纵向滚动、棱镜色散、旋转缩放、横条乱序、水波、方块拼贴、镜像折叠；bit 0..7。默认棱镜色散 + 旋转缩放；全不选即关闭。 |
| 撞击 / 镜头撞击 | `shakeChance` | 撞击概率 | `40` | 0–100 | 换句时触发弹性镜头撞击的概率；0 完全关闭。 |
| 撞击 / 镜头撞击 | `shakeElastic` | 撞击弹性 | `3.4` | 0.3–5 | 弹簧包络的弹性。 |
| 撞击 / 镜头撞击 | `shakeX` | 横向位移 | `51` | 0–320 px | 横向摆动最大幅度（1080 参考像素）。 |
| 撞击 / 镜头撞击 | `shakeY` | 纵向位移 | `73` | 0–320 px | 纵向摆动最大幅度。 |
| 撞击 / 镜头撞击 | `shakeZ` | Z 推拉 | `18` | 0–400 px | 沿 Z 轴的推拉幅度。 |
| 撞击 / 镜头撞击 | `shakeDepth` | Z 压缩 | `0` | 0–24 % | 撞击瞬间沿 Z 轴的压缩百分比。 |
| 撞击 / 镜头撞击 | `shakeRollDeg` | 撞击滚转 | `6.5` | 0–8° | 镜头滚转最大角度。 |
| 撞击 / 镜头撞击 | `shakeAttack` | 撞击入场 | `0.32` | 0.01–0.6 s | 到达峰值的时间。 |
| 撞击 / 镜头撞击 | `shakeSwing` | 撞击回摆 | `0.4` | 0–4 | 回摆强度；0 不回摆。 |
| 撞击 / 镜头撞击 | `shakeAt` | 撞击时机 | `0` | 0–100 % | 句内百分比，0% 即换句瞬间，100% 即句末。 |
| 撞击 / 镜头撞击 | `shakeDamping` | 撞击削减 | `1.85` | 0.2–6 | 包络阻尼。 |
| 撞击 / 镜头撞击 | `shakeSpeedDamp` | 高速弹性削弱 | `161` | 0–200 % | 镜头越快削弱越多；0 不削弱。 |
| 撞击 / 镜头撞击 | `shakeSpeedFrom` | 削弱起始速度 | `20` | 0–3000 px/s | 低于该速度不削弱；约 1900 px/s 后达到最大。 |

### 取值范围与优先级（与上游 `signalOptions()` 对齐）

`settings.mjs` 的纯函数 `optionsOf(values)` 逐条复刻 Zilux2 v1.3.18 `signalSettings.ts` 的 `signalOptions()`，但不读也不写 `localStorage`（Zilux2 的旧存储迁移 `lightV2` / `minGap` 不适用）：

- 百分比类 `chance` / `glitch` / `flicker` / `cameraGlitch` / `turnFx` / `transition` / `spotlights` / `glow` / `lightGlide` / `lampFlow` 钳在 0–100；`audioPulse` 0–150；`lampFlowSpeed` 0–200。
- `restMs` 0–8000；`turnMs` 100–4000；`lightEvery` 四舍五入并钳在 1–16；`sweepGap` 0–250；`wordSwitch` 0–100；`shakeElastic` 0.3–5；`shakeX`/`shakeY` 0–320；`shakeZ` 0–400；`shakeDepth` 0–24；`shakeRollDeg` 0–8；`shakeAttack` 0.01–0.6；`shakeSwing` 0–4；`shakeAt` 0–100；`shakeDamping` 0.2–6；`shakeSpeedDamp` 0–200；`shakeSpeedFrom` 0–3000。
- `turnStyles`：`Math.trunc(v) & 255`；`lightStyles`：`(Math.trunc(v) & 63) || 63`（**解析为 0 时回退 63**，这是上游真实行为）。
- `lampSource` / `beamSource` / `styleSource` 只接受 `'sound' | 'beat'`，其他值回退 `'sound'`；`switchMode` 只接受 `'sync' | 'sweep'`，其他（包括 `'mix'`）都回退 `'mix'`。
- `backdrop`：有限且 `>= 0` 时取 `min(12, floor(v))`，其他（含 `-1`、负数、非法值）回退 `-1`（自动随机）。
- **配色优先级**：`randomPalette === true` 时 `invert` / `followCover` 被强制为 `false`；`followCover` 生效时 `invert` 不生效；两者都关时才用 `invert` 选冷/暖开场。`randomPalette` 缺失/非法时回退默认 `true`；`lightRandom` 只有显式 `false` 才关，其他都按开处理——都与上游一致。

## 透明背景：真实行为与局限

`transparentBackground` 是 Folia 专用字段，**默认关闭**；关闭时与上游舞台一致，画面完全不透明（由后处理 pass 把 alpha 写回 1）。

**入口**：设置面板最顶部、分页按钮之前的「透明背景」卡片（`Folia 专用` / `即时生效` 标签、已开启/已关闭状态、关闭/开启按钮、完整说明）。它在「频道 / 配色 / 灯光 / 镜头 / 撞击」五个分页都常驻可见，不再藏在「频道」页签里；卡片写的就是同一个 `transparentBackground` 字段，`settings.onChange` 与自动化测试都按这个 key 检查。

### 实现

- `WebGLRenderer` 以 `alpha:true, premultipliedAlpha:false` 创建，清屏色 `(0,0,0,0)`。
- 修改了 `signalWorld.js` 的 **optical pass**：增加 `transparentBg` uniform，保留场景渲染目标的 alpha；普通模式输出 `1.0`，透明模式输出 `clamp(coverage)`。`OutputPass` 只做色调映射/色彩空间，alpha 原样传递；`FXAAShader` 的 `ApplyFXAA` 返回 `vec4`，alpha 同样传递。
- `UnrealBloomPass` 以 `AdditiveBlending` 叠加 `vec4(bloom, bloomAlpha)`，所以电视/亮边周围的泛光既有 RGB、也把 alpha 抬高——透明背景上的光晕是真的半透明发光，不是黑底。
- 不修改相机：透明模式沿用上游运镜（正面 / 环绕 / 背面）。
- **正面**（相机在塔前）：只保留下述网格，其余全部隐藏：
  - 四块歌词分屏 `crt(101)`、`crt(2)`、`crt(4)`、`crt(5)`（当前句被拆成的四段歌词，就是正常模式里看到的那四块）；
  - 「01 ON AIR」牌 `crt(1)`。
  隐藏：`bg` 圆柱墙地顶、`stacks` 音箱墙、`floor`、`motes` 尘埃、整座模型里除上述电视外的全部网格与道具（台座、桌子、VCR、磁带、麦克风、灯罩、吊顶 StageShelf 等）、所有装饰小屏、主歌词大屏、`deskLampBulb`/`deskLampHalo`/`mist` 光晕。同时把聚光灯体积光束/雾的 `rigPower` 置 0、把屏幕空间吊顶灯晕 `lampGlow` 清零，避免留下空气里的光斑。
  - 灯光本身不产生像素，全部保留，继续照亮电视外壳；`illuminate` 仍按 `glow`/`spotlights`/低频驱动补光。
- **背面**（自动环绕转过去时，`cam.position.z < PIVOT.z`）：分屏与「01 ON AIR」牌隐藏，显示主歌词大屏 `tv`（1024×800 画布，整句两行歌词）和它底部的亮边 `trim`。这是上游本来就有的「背屏」：正常模式下它朝 `-z`，正面被分屏挡住；透明模式把它用起来。切换发生在相机越过塔侧、屏幕接近侧视时，不会明显跳变。
- 隐藏与恢复都来自场景实体原始 `visible` 的快照；`world.setTransparent(bool)` 可即时切换，不重建场景、不重载 16 MB 模型。客户端在 `settings` 变化时调用；`needsFrame()` 会在切换后补画一帧，所以暂停、静态预览下也立刻生效。
- 除画布 alpha 外，宿主挂载的 `host` 在透明模式下 `background: transparent`，关闭时为 `#02030a`（正常模式画布本身已不透明，这层只是加载前的防闪底色）。

### 透明模式保留了什么

- 四块 CRT 歌词电视（**整机外壳 + 不透明暗色屏幕面板 + 歌词与各自主题背景**）与「01 ON AIR」牌；背面切换后是整句歌词大屏 + 亮边。
- 屏幕上的所有故障切换、逐词换样式、配色过渡、闪烁、Bloom 发光、光学镜头故障/旋转失真仍然生效。
- 电视外壳的金属高光、补光与投影仍由舞台灯照亮（灯不显示，但照明参与计算）。

### 局限（如实说明）

- **不是逐像素抠像**：电视外壳与屏幕面板是实心不透明几何体（保留暗色面板是为了浅色 Folia 背景上的可读性，也是主体的一部分）；透明的是电视之外的全部区域。发光光晕靠 Bloom 的 alpha 叠加，所以是半透明泛光而不是柔边遮罩。
- 透明模式下不显示：墙地顶、音箱墙、装饰小屏、吊顶灯具、体积光束、薄雾、桌面杂物、台座；这些在关闭开关后全部回来。
- 环绕转到侧面 / 背面时，正面分屏会切到整句大屏（见上）；在侧面瞬间两块都接近侧视，不会出现两套歌词同时高亮的画面。
- 「01 ON AIR」牌是从正面唯一保留的装饰电视；其它装饰小屏在透明模式下隐藏。
- 画布尺寸与上游一致：按容器 `clientWidth/Height` × `min(1920/w, 1080/h, devicePixelRatio)` 渲染（受 GPU 掉帧事件 `zilux2:gpu-starved` 降档，该事件在 Folia 中不会触发，等价于不降档）。
- 透明模式的 alpha 依赖宿主容器 / 页面本身不铺不透明底；Folia 的 `hostLayers.background: true` 会照常画宿主背景，所以透明处看到的是 Folia 自己的背景（放在 OBS 等透明画布上时也会真正透出透明像素）。

## 歌词、时钟与音频接入

- **歌词**：`toZiluxSong` 把 `ctx.lines` 转成 Zilux2 的 `LumiereSongInput`（行时间、词时间换毫秒；词的尾随空格折成 `spaceBefore`，供 `signalScore.glyphs` 精确分段）。`lyricOffsetMs` 恒为 `0`：Folia 的歌词时钟已含用户偏移，不再二次偏移。
- **静态模式**：`ctx.staticMode` 时只把 `staticLineIndex` 选中那一句传给 `signalScore`，取该句末尾前 50 ms 作为 `positionMs`（整句唱完、文字未出场）——分镜、逐词进度、换句计划都按这一句重算。
- **暂停**：`ctx.isPaused()` 时把 `energy` 归零、只让 `lyricTime` 驱动；同一毫秒不重复绘制，但 `world.needsFrame()`（镜头回弹、配色过渡、透明切换）为真时仍继续画直到稳定。`prefers-reduced-motion` 时 `signalScore` 关闭环绕、撞击、故障与闪烁，并把片头置为瞬间完成。
- **时钟**：`ctx.lyricTime.get() * 1000` 直接喂给 `score(positionMs, energy, cover)` 和 `world.draw(frame)`；没有额外 offset。
- **音频**：`ctx.audio.getPower()` 作为能量，按约 0.9%/ms 的衰减平滑（与糖果飞行同一套），暂停 / 静态时归零。`audioPulse` 控制它对灯具、聚光灯和屏幕亮度的影响。
- **封面**：只有 `followCover` 真正生效（且 `randomPalette` 为关）时才动态 `import('./palette.mjs')`，用 `ctx.getCoverUrl()` 取色（算法来自 Zilux2 `coverColors.ts`）；取不到返回 `null`，引擎按冷暖开场兜底。`palette.mjs` 不随默认（随机配色）路径加载。
- **字体（只用宿主字体）**：`folium.theme.resolveFontStack(theme)` 的完整字体栈交给替身 `lyricFont.ts` 的 `setFoliaFontStack`，`signalScore` 里的 `lyricFontStack('"优设标题黑", "Microsoft YaHei", sans-serif', …)` 会排成「Folia 字体栈, 上游回退」；`fonts.loadingdone` / `fonts.ready`、`ctx.onChange` 里的主题 / 字体变化会 `invalidate()` 重建分镜并重画。模组**不内置任何字体文件**，也没有额外字体选择项；没有装「优设标题黑」时落到 Folia 字体或微软雅黑 / sans-serif。引擎入口的 `font` 状态用 `null`（还没收到宿主字体栈）与 `''`（宿主明确给了空栈）区分；`setFont('')` 会清空 `setFoliaFontStack` 并重建分镜，回退到引擎默认字族，不会卡在旧字体或抛错。`client.mjs` 初始化时无条件 `setFont(fontStack)`，空串同样传递。
- **歌词与译文**：`hostLayers: { background: true, subtitles: true }`。歌词正文由电视画面自己画；上游 `signalScore` / `signalWorld` 本来就不绘制译文/罗马音（Zilux2 的失真频道只有电视里的歌词，歌词输入里的 `translation` 字段不参与显示），因此译文交给 Folia 的共享副字幕层显示，并照常跟随宿主的译文/罗马音/关闭、字号、透明度与位置设置。模组不再构造这份无用字段，也不会重复绘制第二份译文。
- **错误**：引擎初始化失败或 WebGL 上下文丢失时，在原位显示本地化提示（`WebGL 不可用，失真频道暂时无法显示。` / `失真频道舞台加载失败，请稍后重试或换一个浏览器。`），并 `folium.log.error('[signal-channel] 渲染失败', error)`。
- **清理**：卸载时取消帧 / resize / change 监听、取消 `AbortController`、`world.dispose()`（释放几何、材质、纹理、后处理 pass、WebGL 上下文）、移除 canvas 与宿主的错误层。

## 关键词着色（Folia `wordColors`）

电视里的歌词正文除了舞台配色，还支持 Folia 主题的关键词颜色 `theme.wordColors`（`[{ word, color }]`），与 Folia 内置样式同一套规则：

- **取值**：`client.mjs` 的 `themeWordColors(ctx)` 从 `ctx.getTheme().wordColors` 读取，过滤掉非字符串 / 空词 / 空色；每次 `ctx.onChange`（换主题、日夜切换、改主题词表）都重新读取并送入 `engine.draw({ wordColors })`。
- **匹配**：`signalKeywords.ts` 的 `keywordColorRanges()` 与 Folia 的 `buildWordColorRanges` / 糖果飞行的 `candyFolia.keywordColorRanges` 同规则——CJK 关键词按短语在当前行里查找；拉丁关键词拆词、忽略大小写与标点、按 `\w+` 命中；重叠范围按「更长 / 更具体优先」保留，结果不重叠并按起点排序；颜色只接受 `#rgb` / `#rrggbb`，非法颜色忽略。
- **落到字形**：`signalScore.glyphs(line, end, wordColors)` 在**实际绘制的字形串**（词时间路径会补空格；回落路径用整行 `line.text.trim()`）上算范围，再把颜色挂到 `Glyph.keywordColor`。之后 `span` / `halves` / `tiles` / `rows` 只是移动这些 Glyph，颜色随字走到四块分屏、整句大屏（背面）以及上一句 `history` 纹理。
- **绘制**：`signalWorld.js` 的 CRT `paint()` → `type(part, x, y, size)`：只要这一行有字形带 `keywordColor`，就保持原字号、`435px` 缩放 `ratio`、字体、阴影与 `-0.09` 斜切，改成 `textAlign='left'`，用「整串宽度 / 2」作起点按前缀累计宽度逐字形 `fillStyle = keywordColor || style.ink` 绘制，整体仍以原 x 居中；没有关键词时仍走原来的单次 `fillText` 快路径。逐词进度/擦除、故障样式、闪烁、Bloom 与光学后处理都按原逻辑作用在画完的纹理上，所以不受影响。
- **即时生效**：引擎按 `wordColors` 的内容序列化做缓存键（`word` 与 `color` 都参与）；主题词表变化时重建 `signalScore`（`scoreBuilds` 计数），`ctx.onChange` 在暂停/静态下也会 `paint(true)`，因此暂停时切主题同样立刻换色。词表不变时每帧不会重建（缓存命中）。
- **不变的部分**：这是关键词**字形颜色**，不覆盖舞台配色、灯光或屏幕背景；没有 `wordColors` 时字色与上游一致（`style.ink`）。不新增设置项，参数仍是 41 + 1；没有关键词开关——宿主主题里有 `wordColors` 就生效。拉丁关键词按整词匹配（`\w+`），不会匹配到更长单词的一部分。
- **测试**：`tests/keywords.mjs` 在真实浏览器里验证（宿主默认 `失真`/`频道` → 改成纯绿/纯红 → 清空 → 英文 `SIGNAL` → 背屏 `每一次`/`回答`），`tests/keyword-check.py` 对 `kw-before.png` / `kw-after.png` / `kw-none.png` 做像素核对：「频道调」分屏纯红像素 0 → 1932 → 0，「到失真」分屏纯绿像素 0 → 439 → 0；清空词表前后全画面有 18,058 个像素变化。

## 资源自包含

- `vendor/signal-engine.mjs` 单文件约 **13.93 MB**（13.28 MiB；未压缩，`minify:false`，无 sourcemap）。它**内嵌**了全部静态资源：
  - `stage.bin` 6,557,344 字节 → base64 data URL（`fetch(data:)` 后交给 `GLTFLoader.parseAsync`）。为满足模组市场 16 MB 源码上限，发布版用 `vendor/build/optimize-stage.py` 把 GLB 内嵌的 14 张道具 PNG 重编码为 1024px JPEG（质量 82；约 10.35 MB → 1.16 MB）；几何、节点、材质、UV 不动，外部 6 张电视 PBR 贴图仍是原版 PNG。
  - `AvatarPlatform-D/M/N.png`、`TV-D/M/N.png` 共 6 张贴图 → `data:image/png;base64,…`，由 `TextureLoader.loadAsync` 读取。
- 运行时**不请求** `signal-v5/` 相对路径，也不依赖 Folia 把资源放到根路径；`folia-mod://` 下可直接加载。`createSignalWorld(main, canvas, signal, assets)` 的第四个参数就是内嵌资源对象 `{ stageUrl, textures }`；不传时仍退回 Zilux2 原来的相对地址（方便用上游构建对照）。
- `signalAssets.js` 共 12,274,336 字节；打包后引擎单文件 13,925,154 字节；模组目录约 14.8 MB（含三张预览图与对应源码），低于模组市场 16 MB（16,777,216 字节）源码上限和 Folium 96 MB 的模组哈希上限。
- 校验摘要见 `vendor/build/asset-manifest.json`（每个源文件的字节数、SHA-256、base64 后大小）。构建草稿与重建说明见 `vendor/build/README.md`。
- 资源源数据来自 Zilux2 v1.3.18 的 `web/public/signal-v5/`；`vendor/build/optimize-stage.py` 可从上游原版 `stage.bin` 重新生成同样体积优化的 GLB，`vendor/build/make-signal-assets.mjs` 再生成内嵌模块。模组不重复存原始二进制（避免 zip 里放两份资源）。

## 安装

1. 把整个 `signal-channel/` 目录放进 Folia 的 `mods/`（或把目录打成 zip 由模组的「安装」入口安装）。
2. Folia → 设置 → 模组 → 启用「失真频道 Signal」；没有需要授予的权限。
3. 在歌词样式选择器里选「失真频道」（`mod:signal-channel:signal-channel`）。
4. 在样式下方的设置面板调参数；最顶部常驻的「透明背景」卡片点「开启 / 关闭」即可即时切换（五个分页都看得到）。关闭透明背景即恢复完整舞台。

## 已知限制

- **译文的显示方式**：见上。电视塔引擎只画歌词正文；译文/罗马音由 Folia 自己的副字幕层叠加显示，所以它的位置、字号与显隐由宿主设置决定，不在失真频道设置面板里，也不会被嵌进电视屏的故障效果中。
- **关键词着色**：只改电视里歌词字形的颜色（不改舞台配色、灯光与屏幕背景）；颜色须是 `#rgb` / `#rrggbb`，非法颜色被忽略；拉丁关键词按 `\w+` 整词匹配、忽略大小写，CJK 按短语查找，重叠时更长/更具体的关键词优先；没有独立的关键词开关，完全跟随宿主主题的 `wordColors`（没有词表时保持原字色）。关键词颜色依赖 `ctx.onChange` 的主题变化通知；若宿主不触发 theme/change，需要等下一次 `onChange` 才会重算。
- **透明模式的实心面板**：保留的电视外壳与屏幕面板不透明（这是可读性所需的主体）；背景在电视之间和四周透出，不是把电视也抠成半透明。
- **GLB 内嵌道具贴图重编码**：为把发布目录压到模组市场 16 MB 源码上限以内，GLB 里 14 张道具贴图由原始 2048/1024 PNG 重编码为 1024px JPEG（质量 82）。几何、节点、材质、UV、透明/光学/Bloom 逻辑与 6 张外部电视 PBR 贴图都不变；正常模式的舞台道具表面细节会比上游原图略软，这是体积取舍，不是渲染管线改动。
- **正常模式的「主歌词大屏」不可见**：上游的 `tv` 背屏朝 `-z`，默认正面被四块分屏挡住，只在自动环绕转到塔后可见（透明模式下用它做背面歌词）。这是 Zilux2 的原始布置。
- **性能**：Three.js + GLTF 舞台 + Bloom + MSAA + 阴影对 GPU 有一定要求；模组载入时需解析约 13.9 MB 的引擎与 base64 资源，首次进入会有一小段加载。软件渲染（SwiftShader）下 1280×720 单帧需数秒，真实 GPU 正常。
- **WebGL2 必需**：`EXT_color_buffer_float` / RGBA16F 不可用的环境可能无法初始化后处理；失败时显示本地化错误。
- **首次加载的 `PCFSoftShadowMap has been deprecated`** 警告来自 three 0.185 对上游 `PCFSoftShadowMap` 的弃用提示（自动改用 `PCFShadowMap`），不影响画面；仅切换该常量到 `PCFShadowMap` 会改变阴影质感，为保持上游一致暂未改。
- **手动相机控制**：画布保留上游的拖拽环绕 / 右键平移 / 滚轮缩放 / 双击复位；在 Folia 播放页里这些手势会命中画布（若宿主把画布层设为可交互）。不需要时可忽略，或在宿主侧对非交互视觉层设 `pointer-events: none`（本模组未改宿主容器）。
- **`mod.json` 单语言**：Folium 1 的 `name` / `description` 只有中文；注册的 `label` 虽是五语言对象，但当前 Folia 1 的样式选择器可能回退到 `zh-CN`（宿主解析行为）；设置面板的标题、分组、标签与选项会正常随语言切换。
- **`backdrop` 的 schema 类型**：为保持与上游数值 -1..12 一致，schema 是 `number`；Folia 自动表单（不使用）会显示滑杆，自定义面板里是 14 个主题按钮。
- 字体「优设标题黑」不随模组分发；没有该字体的系统会落到 Folia 字体栈 / 微软雅黑 / sans-serif。

## 许可与对应源码

- 本模组以 **AGPL-3.0-only** 发布；完整条款见 `LICENSE`。
- 上游 Zilux2（https://github.com/KaFuuChino2006/Zilux2 ，AGPL-3.0）的 `signalWorld.js`、`signalFX.js`、`signalScore.ts`、`signalSettings.ts`、`letterStage/inkMath.ts`、`coverColors.ts`（取色算法）以及 `signal-v5` 资源均来自 v1.3.18。对上游的修改：`signalWorld.js` 接受第四个 `assets` 参数与内嵌资源 URL；`alpha:true` 渲染器与光学 pass 的透明 alpha；`setTransparent()` 与透明模式的可见性/灯晕/光束处理、相机背面切换、`viewState().transparent`；`paint()` 的 `type()` 增加 Folia 关键词色的逐字形绘制（无关键词仍走原 `fillText`）。`signalScore.ts` 增加 `wordColors` 入参、`Glyph.keywordColor`（在 `glyphs()` 里按实际字形串算关键词范围）、`SignalScore.keywordCues` 诊断；其余分镜逻辑未动。其余上游文件未改。
- **关键词算法来源**：`signalKeywords.ts` 的 `keywordColorRanges()` 取自本模组系列里已经移植的 `candyFolia.keywordColorRanges`，与 Folia 的 `src/components/visualizer/wordColoring.ts`（`buildWordColorRanges`）同一套匹配/优先级语义；它不打包 Folia 应用代码，只保留纯算法。
- **对应源码（AGPL 要求）** 在 `vendor/build/`：`signalEngineEntry.ts`、`signalWorld.js`、`signalWorld.d.ts`、`signalFX.js`、`signalScore.ts`、`signalSettings.ts`、`signalKeywords.ts`、`inkMath.ts`、`lyricFont.ts`、`make-signal-assets.mjs`、`vite.signal.config.ts`、`asset-manifest.json`，并有重建步骤。`vendor/signal-engine.mjs` 就是由这些源码 + 内嵌资源经 Vite 打包得到的产物；`web/src` 的其它 Zilux2 模块不参与本引擎的模块图。
- three.js（0.185.1，MIT）随引擎打包，完整 MIT 条款见 `vendor/LICENSE-THREE.txt`，补充声明见 `vendor/NOTICE.md`；`lyricFont.ts` 是构建用的替身（只用 Folia 传入的字体栈），不复刻 Zilux2 的字体嗅探/排版逻辑。
- 字体文件、Zilux2 的其它界面与音乐平台代码不在本模组内。

<!-- LightMusic 文档适配：未随附的文件链接指向上游。 -->
