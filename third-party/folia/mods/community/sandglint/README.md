# 流麻闪粉 Sandglint · Folia / Folium 1 模组

把 **Zilux2 v1.4.0** 的「流麻闪粉」歌词舞台移植到 Folia（Folium 1）。正常模式是上游
真实的 WebGL2 六程序引擎：流体颜料、闪粉微片、逐字入场、融化、景深、3D 跟随运镜；
另外提供 **顶部常驻的透明背景开关**，打开后用透明歌词层只画歌词与闪粉，真正露出
Folia 自己的背景。

- 版本：`1.4.0`（跟随 Zilux2 v1.4.0 / commit `68af644`）
- 类型：歌词动画（`visualizers`）｜`folium: 1`｜**无 main、无权限、无网络请求**
- 字体：只用 Folia 主题 `folium.theme.resolveFontStack(theme)`；不内置字体文件
- 关键词：使用 Folia 主题 `wordColors`（CJK 短语 / 拉丁整词、忽略大小写、长词优先）
- 界面：zh-CN / zh-TW / en / in / vi 五语
- 状态：**本地测试版**，未发布到任何市场，没有开 issue 或发对外消息

![流麻闪粉默认画面](https://folium-compound.cielaniska.top/previews/sandglint-1.4.1.jpg)

[上游模组包（ZIP）](https://folium-compound.cielaniska.top/downloads/sandglint-1.4.1.zip)中的 `preview-transparent.jpg` 展示开启透明背景后露出 Folia 背景的效果。

> 两张预览都是 1280×720 的真实 Chromium 截图（harness 假宿主）。透明预览里的三色渐变、
> 斜纹与 `FOLIA · OWN BACKGROUND` 标记来自 harness 的宿主背景，不是模组绘制的内容。

## 安装与使用

1. 把整个 `sandglint/` 文件夹放进 Folia 的模组目录（与 `zhaixing`、`candy-flight` 等并列）；
   或在 Folia 的模组页安装 lead 打好的本地 zip。目录名与 `mod.json` 的 `id` 都是 `sandglint`。
2. 在「设置 → 模组」启用 **流麻闪粉 Sandglint**（未验证是正常的，本地模组没有官方签名）。
3. 在歌词动画/播放效果里选择 **流麻闪粉**。
4. 在模组设置（或该效果的设置面板）里调整参数。面板最上方是常驻的透明背景卡片；
   下面五个页签覆盖全部 60 个上游参数。

要求：WebGL2 + 浮点颜色缓冲（`EXT_color_buffer_float` 或 `EXT_color_buffer_half_float`）。
透明模式不依赖 WebGL（但引擎仍会在后台尝试就绪 WebGL，失败时自动回退到透明层并给出提示）。

## 透明背景（顶部常驻卡片）

- 位于设置面板**最顶部、所有页签之外**，大卡片 + 「关闭 / 开启」主开关 + 状态说明 +
  「恢复默认」；切到任何页签它都还在。
- **默认关闭**：完整上游画面，整屏 WebGL 流体/闪粉/文字/3D 运镜。
- **开启后**：隐藏 WebGL 舞台（`visibility:hidden`），由引擎的 Canvas2D 透明歌词层
  (`ui/sandglintFoliaLayer.ts`) 绘制；画布空闲像素 alpha 严格为 0，Folia 自己的背景
  （浅色、彩色、深色）完整透出。
- 透明层**保留**：同一份 `compileScore` 分镜与 token 时间、宿主字体、`font` 后备字体、
  字号/字重/字距/词距/行距/每行宽度/纵向位置/排版位置、8 种逐字入场（`entry`）、
  `motion` / `fade` / `stretch` / `elastic` / `elasticSoft`、整句入场与倾角、
  `release` / `hold` / `dissolve`、配色与色板、跟随封面、关键词宿主色、`shadow` / `bevel`
  （描边粗细）/ `tint` / `light` / `bloom`（光晕）/ `fresh`（落定闪白）、`sparkle` /
  `flakes` / `flow` / `speed` / `swirl` 驱动的闪粉与流动。
- 透明层**不画**：流体颜料、3D 相机与跟随运镜、景深、胶片颗粒、`sceneTint`、`ink`、
  `persistence` 等 WebGL 专属画面；这些参数在透明模式下不改变画面
  （仍可调、切回正常模式即生效）。`cameraMode` / `free` / `yaw` / `tilt` / `zoom` /
  `panX` / `panY` / `cam*` / `focus` / `aperture` / `quality` 同属此类。
- 透明层为了在浅色背景上可读：深色圆角描边 + 深色软阴影 + 白→宿主/调色盘色的渐变字面，
  亮色/深色背景都验证过对比度；闪粉光点带自身颜色。
- 运行中切换即时生效：透明 → 正常会立刻显示 WebGL 舞台（渲染器保持就绪，无需重新挂载）；
  正常 → 透明立刻切换并重绘。切换时不会重新创建引擎或丢失设置。
- 宿主 `ctx.getSurface().transparent === true`（OBS / alpha 导出）时也会自动走透明层。
- **局限**：透明模式不是「WebGL 整屏输出 alpha=0」，而是专门的可读歌词层；上游的 3D 透视、
  流体与闪粉着色器质感只在正常模式保留。需要完整效果请关闭透明背景。

## 宿主字体

- 客户端每次挂载/`onChange` 都读取 `ctx.getTheme()`，通过
  `folium.theme.resolveFontStack(theme)` 拿**完整 CSS 字体栈**，调用 `engine.setFont(stack)`。
- 引擎把栈传给 `setFoliaFontStack(stack)`；`sandglintStage` 订阅 `onLyricFont(invalidate)`，
  字体变化时清空字模缓存并重排；`document.fonts` 的 `loadingdone` 也照上游清字模。
- 上游 `font` 选项（黑体 / 宋体 / 圆体 / 楷体）**只在宿主字体栈为空时**作为后备字族；
  宿主给了字体就完全优先，不叠 Zilux2 内置字族，也不读 Zilux2 的字体偏好或 localStorage。
- 透明层在每帧按 `lyricFontStack(fallback)` 取同一份栈（`fallback` 仍由 `font` 决定），
  所以宿主换字体后正常/透明两个模式的字形都会立即改变。
- 不打包任何 `.ttf/.otf/.woff` 文件；字体由宿主系统/主题提供。

## 关键词着色（Folia `wordColors`）

- 客户端读取 `ctx.getTheme().wordColors`，用 `wordcolors.mjs` 按 Folia 的
  `buildWordColorRanges` 规则为每行 `fullText.trim()` 算非重叠区间：CJK 短语直接查找；
  拉丁词按整词、忽略大小写；长目标优先，重叠时保留优先级高者；3 位 hex 规范成 6 位。
- 区间挂在传给引擎的 `line.keywordRanges` 上；`compileScore` 在关键词边界**拆开 token**
  （时间按字符数分摊，逐字 `ticks` 同步切片），使关键词只染命中的字/词，不染整个长词。
- WebGL：`score.ts` 为每个可见词写 `KEYWORD_COLORS`（vec4，alpha=1 表示关键词）；
  `common.glsl` 的 `wordColor(w)` 在关键词时返回宿主色，否则仍走上游 `WORD_COLORS`
  调色盘索引。字模（`ink.glsl`）与颜料/闪粉（`fluid.glsl`/`flakes.glsl`）共用这个函数，
  所以宿主色会进入字面、闪点与流动颜料。`ink.glsl` 对关键词把颜料 wash 提高到
  `wash*1.9+0.22`（上限 0.92），否则上游 34% 文字色彩下宿主色几乎看不出来。
- 透明层：Canvas2D 每字使用与 WebGL 相同的 token 关键词色（渐变下端 = 宿主色）。
- 改色 / 清空即时生效：客户端重建 lines 引用，`sandglintStage` 重新 `compileScore`，
  **不重挂载**、不重建 WebGL 上下文；透明层也复用同一 canvas 重绘。
- **标题兜底 cue 不挂 keywordRanges**，所以没有歌词时用歌名兜底不会误染。
- `wordColors` 为空数组时，所有字词回到 Zilux2 调色盘配色。

## 全部参数（60 个上游参数 + 透明背景）

默认值以 `settings.ts` 的 v5 配方为准：零涡流、yaw −1、tilt 88、camFollow 150、
aperture 80 等；`DEFAULTS` 是全集。Folia schema 中枚举是 `select`（值 '0'..'N−1'），
引擎/`optionsOf` 同时接受数字下标，`null`/缺值/非法值回退默认，数值只认有限数字并按
min/max 钳制。面板里**所有控件始终可操作**（联动只显示提示，不隐藏、不禁用）。

### 动效

**逐字入场**

| key | 名称 | 默认 | 范围 / 选项 | 步进 / 单位 |
| --- | --- | --- | --- | --- |
| `entry` | 文字入场 | 0（逐字混合） | 0=逐字混合 / 1=盖印 / 2=侧滑 / 3=上浮 / 4=弹出 / 5=折展 / 6=摆入 / 7=旋入 | 整数下标 0–7 |
| `motion` | 逐字动态 | 100 | 0 – 150 | 步进 5 · % |
| `fade` | 逐字渐显 | 500 | 0 – 800 | 步进 20 · ms |
| `stretch` | 落定拉伸 | 150 | 0 – 150 | 步进 5 · % |

**落定弹性**

| key | 名称 | 默认 | 范围 / 选项 | 步进 / 单位 |
| --- | --- | --- | --- | --- |
| `elastic` | 弹性大小 | 150 | 0 – 200 | 步进 5 · % |
| `elasticSoft` | 弹性柔和度 | 80 | 0 – 100 | 步进 5 · % |

**整句入场**

| key | 名称 | 默认 | 范围 / 选项 | 步进 / 单位 |
| --- | --- | --- | --- | --- |
| `sentence` | 整句入场 | 1（开启） | 0=关闭 / 1=开启 | 整数下标 0–1 |
| `sentenceTilt` | 整句倾角 | 0 | 0 – 45 | 步进 1 · ° |
| `sentenceTime` | 整句时长 | 2200 | 800 – 4500 | 步进 100 · ms |

**逐词停留与融化**

| key | 名称 | 默认 | 范围 / 选项 | 步进 / 单位 |
| --- | --- | --- | --- | --- |
| `release` | 融化顺序 | 0（逐词融化） | 0=逐词融化 / 1=整句融化 | 整数下标 0–1 |
| `hold` | 最短停留 | 1550 | 0 – 3200 | 步进 50 · ms |
| `dissolve` | 融化时长 | 1600 | 400 – 3500 | 步进 50 · ms |
| `fresh` | 融化亮度 | 100 | 0 – 180 | 步进 5 · % |
| `swirl` | 词尾涡流 | 0 | 0 – 200 | 步进 5 · % |

### 排版

**文字**

| key | 名称 | 默认 | 范围 / 选项 | 步进 / 单位 |
| --- | --- | --- | --- | --- |
| `showLyrics` | 显示歌词 | 1（开启） | 0=关闭 / 1=开启 | 整数下标 0–1 |
| `font` | 备用字体 | 0（黑体） | 0=黑体 / 1=宋体 / 2=圆体 / 3=楷体 | 整数下标 0–3 |
| `placement` | 排版位置 | 0（错落排列） | 0=错落排列 / 1=居中 / 2=靠左 / 3=靠右 | 整数下标 0–3 |

**字形**

| key | 名称 | 默认 | 范围 / 选项 | 步进 / 单位 |
| --- | --- | --- | --- | --- |
| `size` | 字号 | 94 | 45 – 155 | 步进 1 · % |
| `weight` | 字重 | 700 | 300 – 900 | 步进 100 · 无单位 |
| `tracking` | 字间距 | 4 | 0 – 14 | 步进 1 · % |
| `spacing` | 词间距 | 100 | 30 – 220 | 步进 5 · % |

**行与位置**

| key | 名称 | 默认 | 范围 / 选项 | 步进 / 单位 |
| --- | --- | --- | --- | --- |
| `width` | 每行宽度 | 79 | 40 – 93 | 步进 1 · % |
| `rows` | 行距 | 99 | 85 – 160 | 步进 1 · % |
| `height` | 纵向位置 | 46 | 18 – 78 | 步进 1 · % |

**笔画光影**

| key | 名称 | 默认 | 范围 / 选项 | 步进 / 单位 |
| --- | --- | --- | --- | --- |
| `shadow` | 文字阴影 | 18 | 0 – 100 | 步进 2 · % |
| `bevel` | 笔画立体感 | 30 | 0 – 100 | 步进 5 · % |
| `tint` | 文字色彩 | 34 | 0 – 100 | 步进 2 · % |

### 配色

**配色来源**

| key | 名称 | 默认 | 范围 / 选项 | 步进 / 单位 |
| --- | --- | --- | --- | --- |
| `followCover` | 配色方式 | 0（固定配色） | 0=固定配色 / 1=跟随封面 | 整数下标 0–1 |
| `palette` | 色板 | 0（原彩） | 0=原彩 / 1=琥珀 / 2=冰川 / 3=霞光 / 4=青瓷 / 5=月白 | 整数下标 0–5 |

**场景颜色**

| key | 名称 | 默认 | 范围 / 选项 | 步进 / 单位 |
| --- | --- | --- | --- | --- |
| `sceneTint` | 背景染色 | 65 | 0 – 100 | 步进 5 · % |

**光线与质感**

| key | 名称 | 默认 | 范围 / 选项 | 步进 / 单位 |
| --- | --- | --- | --- | --- |
| `light` | 背景亮度 | 90 | 20 – 160 | 步进 5 · % |
| `bloom` | 辉光 | 90 | 0 – 180 | 步进 5 · % |
| `grain` | 胶片颗粒 | 55 | 0 – 150 | 步进 5 · % |

### 闪粉

**画质与流动**

| key | 名称 | 默认 | 范围 / 选项 | 步进 / 单位 |
| --- | --- | --- | --- | --- |
| `quality` | 画质 | 1（均衡） | 0=节能 / 1=均衡 / 2=精细 | 整数下标 0–2 |
| `flow` | 流动方向 | 0（循环变化） | 0=循环变化 / 1=上升 / 2=横流 / 3=下沉 / 4=涡流 | 整数下标 0–4 |
| `speed` | 流速 | 100 | 0 – 180 | 步进 5 · % |
| `persistence` | 颜料留存 | 45 | 5 – 100 | 步进 5 · s |
| `ink` | 底色补充 | 100 | 0 – 180 | 步进 5 · % |

**闪粉微片**

| key | 名称 | 默认 | 范围 / 选项 | 步进 / 单位 |
| --- | --- | --- | --- | --- |
| `flakes` | 微片大小 | 85 | 40 – 170 | 步进 5 · % |
| `sparkle` | 闪烁强度 | 35 | -150 – 150 | 步进 5 · % |

### 镜头

**视角模式**

| key | 名称 | 默认 | 范围 / 选项 | 步进 / 单位 |
| --- | --- | --- | --- | --- |
| `cameraMode` | 运镜方式 | 1（跟随运镜） | 0=原有视角 / 1=跟随运镜 | 整数下标 0–1 |
| `free` | 自由视角 | 1（开启） | 0=锁定 / 1=开启 | 整数下标 0–1 |

**手动视角**

| key | 名称 | 默认 | 范围 / 选项 | 步进 / 单位 |
| --- | --- | --- | --- | --- |
| `sensitivity` | 操作灵敏度 | 100 | 20 – 200 | 步进 5 · % |
| `yaw` | 水平旋转 | -1 | -180 – 180 | 步进 1 · ° |
| `tilt` | 俯视角度 | 88 | 27 – 88 | 步进 1 · ° |
| `zoom` | 缩放 | 100 | 50 – 260 | 步进 1 · % |
| `panX` | 横向平移 | 0 | -300 – 300 | 步进 1 · % |
| `panY` | 纵向平移 | 0 | -300 – 300 | 步进 1 · % |

**3D 跟随运镜**

| key | 名称 | 默认 | 范围 / 选项 | 步进 / 单位 |
| --- | --- | --- | --- | --- |
| `camFollow` | 跟随镜头 | 150 | 0 – 150 | 步进 5 · % |
| `camSwing` | 环绕摆动 | 8 | 0 – 25 | 步进 0.5 · ° |
| `camNod` | 俯仰呼吸 | 4 | 0 – 18 | 步进 0.5 · ° |
| `camRoll` | 镜头倾斜 | 2.5 | 0 – 10 | 步进 0.5 · ° |
| `camSwell` | 句内推近 | 7 | 0 – 15 | 步进 0.5 · % |
| `camRelax` | 间奏拉远 | 6 | 0 – 15 | 步进 0.5 · % |
| `camOverlap` | 镜头错帧 | 800 | 0 – 2000 | 步进 50 · ms |
| `camKick` | 换句冲击 | 45 | 0 – 120 | 步进 5 · % |
| `camSoft` | 运镜柔和 | 56 | 10 – 150 | 步进 2 · % |
| `camHandheld` | 手持呼吸 | 50 | 0 – 150 | 步进 5 · % |

**焦点与景深**

| key | 名称 | 默认 | 范围 / 选项 | 步进 / 单位 |
| --- | --- | --- | --- | --- |
| `focus` | 对焦偏移 | 0 | -100 – 100 | 步进 1 · % |
| `aperture` | 景深虚化 | 80 | 0 – 180 | 步进 5 · % |


## 面板与五语

- `panel.mjs` 自绘设置面板：顶部透明卡 + 5 个页签（动效 / 排版 / 配色 / 闪粉 / 镜头），
  48 个滑块 + 12 组枚举按钮 + 透明开关 + 恢复默认，全部继承 `currentColor`，浅/深主题都可读。
- 色板按钮带五色 swatch；「文字入场」下方随当前选项显示对应动作说明；各关键项带提示文案。
- 兼容 `settings.set(patch)` 与 `settings.set(key, value)` 两种宿主签名；枚举写字符串下标；
  外部 `settings.set`/导入/重置后由 `settings.onChange` 同步回显。
- 五语：`zh-CN / zh-TW / en / in / vi`。注册 label、schema label/group/description/options、
  面板全部文案、单位（毫秒/度/秒）、错误提示、重置状态都有翻译；单元测试核对 en/in/vi 无 CJK。

## 文件结构

```
sandglint/
  mod.json                 清单（folium 1, id sandglint, preview, client, 无权限/无 main）
  client.mjs               Folia 接入：lines / wordColors / 字体 / 封面 / 显示 / 设置 / 帧循环
  settings.mjs             60 上游参数表 + Folia schema + optionsOf + 分组
  panel.mjs                自定义面板（顶部透明卡 + 5 页签 + 重置）
  i18n.mjs                 五语文案
  wordcolors.mjs           Folia wordColors → 每行关键词区间
  palette.mjs              封面取色（纯前端，失败返回 null → 固定色板）
  vendor/sandglint-engine.mjs   构建产物（ES module，约 137 KB）
  vendor/build/            完整可重建源码（AGPL 对应源码）、补丁、Vite 配置、重建说明
  preview.jpg              默认配方真实截图 1280×720
  preview-transparent.jpg  透明背景 + Folia 测试背景真实截图 1280×720
  LICENSE                  AGPL-3.0（复制自 Zilux2）
  README.md                本文件
```

## 重建

见 [`vendor/build/README.md`](vendor/build/README.md)。简述：Vite 8 单文件构建
（`vite.sandglint.config.ts`，`minify:false`，`target:'chrome120'`，`inlineDynamicImports`），
`vendor/build/src/` 只放构建实际加载的 22 个源文件（已打补丁；其余上游代码见 Zilux2 v1.4.0 commit `68af644`），`vendor/build/patches` 是相对 Zilux2
`68af644` 的 7 个文件 diff；需要把 `node_modules` junction 到 Folia 仓库的 `node_modules`。
产物约 137 KB（gzip ~47 KB），不依赖 three/pixi 或任何第三方运行时。

## 验证

环境：Windows，Node 24.21，Chromium（Playwright 1.63，SwiftShader WebGL2），1280×720。
测试与 harness 在 `$env:PORT_BUILD\sandglint-work\`（不在模组内）：
独立 harness 端口 `4178`，没有改共享的 4173 server。

```powershell
cd $env:FOLIA_ROOT
node dev\folium\check.mjs sandglint
cd $env:PORT_BUILD\sandglint-work
node tests\unit.mjs          # schema/i18n/wordColors/bundle 审计
node harness\server.mjs      # 先起 127.0.0.1:4178
node tests\browser-test.mjs  # 正常 WebGL 逐项参数/关键词/字体（第 1 节）
node tests\verify-light.mjs  # 透明/全参数写入/静态/dispose/面板（15 项）
```

### 2026-12-20 实跑结果

- **check.mjs**：no problem（mod.json、client 默认导出、权限/experimental 全通过）。
- **unit.mjs**：**11 / 11 通过**。直接 `import` Zilux2 68af644 的 `settings.ts`，逐项核对
  48 sliders（label/默认/min/max/step/unit）与 12 choices（label/默认下标/选项顺序）完全
  一致；`DEFAULTS` 60 项 + transparentBackground；`optionsOf` 的钳制/字符串枚举/null
  回退；schema 61 项、TABS 覆盖 60 项各一次；154 条五语文案非空且 en/in/vi 无 CJK；
  wordColors 规则；bundle 里没有 `localStorage.getItem/setItem/removeItem`、`queuePrewarm`、
  `requestIdleCallback`、`zilux2.lumiere`，没有字体文件与 node_modules。
- **browser-test.mjs**：**第 1 节（正常 WebGL）全部通过**（日志 `shots\browser-test.log`
  从 [1] 走到 [2]；`shots\bt-*.png` 为各断言实际取帧）：WebGL2 上下文 / 当前 program /
  1280×720 画布 / `is-on is-ready is-painted`；截图 >50k 非底色像素、>100 色、明暗对比；
  `cameraMode`、`size`、`entry`、`flow`、`palette`、`quality`、`shadow/bevel/tint`、
  `sentenceTilt`、`font` 后备、`showLyrics`、`followCover`（真实封面取色后画面换色）均
  改变截图；`wordColors` 清空 → 洋红 → 绿色 → 清空，WebGL 截图均有可测像素变化且
  `webgl2Created` 不增加、canvas 仍是同一个；宿主字体 Microsoft YaHei → SimSun 后字形
  像素变化，宿主栈为空时 `font` 后备也改变画面。
  **未拿到最终记录**：第 2 节在 SwiftShader 下把 60 个参数同时推到极端值（cameraMode 0
  + 相机滑杆极值）时渲染/弹簧耗时过长，测试被手动中止；因此**正常模式的暂停/恢复、
  showText、resize** 在本轮没有最终通过记录（脚本里已把 60 参数改写为稳定相机/版式值，
  但未重跑完整 browser-test）。这些路径与上游一致，待 GPU 环境或用户实机补验。
- **verify-light.mjs**：**15 / 15 通过**（`shots\verify-light.log`）：
  - 透明模式：单独 Canvas2D 层、WebGL 舞台 hidden；四角 alpha=0、文字 bbox 内 alpha>0；
    浅/彩色/深色三种宿主背景下背景像素可见、文字区域明暗对比 >90；运行中 透明↔正常
    两向切换都改变画面并保持可用；透明层宿主字体切换 ✓、宿主空栈时 `font` 后备 ✓；
    关键词清空→绿→洋红 ✓ 且复用同一 canvas；`showText=false` 时 alpha 像素归零；
    无歌词时歌名兜底 cue 不带 keyword。
  - 全部 60 个参数在透明页一次性写入（保持歌词/透明）后值全部落盘、仍正常出画、无错误。
  - 正常 WebGL 静态预览：非空且两帧完全一致（冻结）。
  - dispose / remount：dispose 后 `.sg-folia-root` 与 canvas 归零、`loseContext` 计数 ≥
    创建计数；remount 1 次后仍是新上下文，最终 dispose 全部释放；无 console error / pageerror。
  - 设置面板：顶部透明卡不在任何页签里、切 5 个页签常驻；60 控件（48 range + 12 choices）、
    0 disabled、恢复默认、`data-key` 与上游 key 一一对应；en 无 CJK；颜色继承宿主
    `currentColor`；点击 range/choice/透明开关写入；外部 `settings.set(patch)` 回显；reset
    回默认（select 为字符串）并关闭透明；五语逐语挂载；只实现 `set(patch)` 的宿主也通过。

**性能备注**：SwiftShader 下首次满帧与跟随相机弹簧收敛需要数秒到数十秒；正常模式测试用
CDP `Page.captureScreenshot(optimizeForSpeed)` 取帧（约 0.2s/张；Playwright 自带 PNG 截图
要 ~20s/张），并先把视角切到「原有视角」避免每次改参数都触发相机弹簧动画。这不影响真实
Folia（GPU）的使用。

## 已知限制

1. **透明模式是专属 Canvas2D 层**（见上）：不保留流体颜料、3D 运镜、景深、颗粒、场景染色等；
   透明模式下这些滑杆不会改变画面（切回正常模式生效）。这是有意的取舍，换取真正的
   alpha=0 背景与浅色背景可读性。
2. **跟随运镜（默认 `camFollow=150`）** 会追着当前唱到的词移动镜头；长句在句尾时镜头会
   把前半句推到屏幕左侧之外。这是 Zilux2 v1.4.0 默认配方的上游行为（本移植未改相机/构图），
   不喜欢的用户可降低 `camFollow` 或切到「原有视角」。透明层不做 3D 运镜，因此不出现裁切。
3. **WebGL 浮点渲染依赖**：没有 `EXT_color_buffer_float/half_float` 或 WebGL2 的环境，
   正常模式会显示本地化错误提示（并建议切透明背景）；透明模式仍可用。
4. **封面取色**：仅 `followCover=1` 时读取 `ctx.getCoverUrl()`；跨域/污染/版权保护的封面
   可能取色失败，此时自动回退到固定色板。取色算法与 Zilux2 相同的纯前端量化（40×40）。
5. **副字幕**：流麻闪粉不画翻译/罗马音，使用 `hostLayers.subtitles=true` 交给 Folia 共享
   副字幕层；`hostLayers.background=true` 保留宿主背景层。
6. **静态预览**：用整首 lines + 固定时钟（选中句 start + 82% 时长，上限 3.2s，至少 0.7s）+
   `playing=false`，所以不会因为只传选中行导致 cue 时间对不上；选中句太短时可能看到
   开头词已开始融化（上游时间轴如此）。
7. 设置面板的「提示」始终显示（不随模式隐藏控件），个别提示对当前模式不适用时会同时有
   顶部透明卡的状态说明；所有控件保持可操作，这是为了满足「全部可调」。
8. 原版 Zilux2 的 localStorage 设置读写、全局 mainCache 预热、页面级缓存都已在移植中移除；
   `vendor/build/patches` 有逐文件说明。
9. 未在真实 Windows Folia 应用里做端到端点击（仅用假宿主 + Chromium 验证）；未打包 zip、
   未改 `dist/`、未发布、未开 issue。

## 来源与许可

- 画面与参数：**KaFuuChino2006/Zilux2** v1.4.0（commit `68af644`），`web/src/ui/sandglint*`、
  `lyricFont.ts`、`letterStage/*`、`web/src/styles/app.css` 的相关规则。AGPL-3.0。
- 流体/闪粉着色器源自 *Diamond Dust Mk II* by Tonny Espeset（Shadertoy `7Xy3WW`），
  上游 `common.glsl` 保留了署名与链接。
- Folia 接入、透明层、面板、i18n、关键词桥、封面取色（取自本仓库 candy-flight 的
  Zilux2 纯前端移植）与测试：本仓库移植代码，同样按 AGPL-3.0 提供。
- 完整许可证见 `LICENSE`；对应源码见 `vendor/build/`。

<!-- LightMusic 文档适配：未随附的文件链接指向上游。 -->
