# 糖果飞行 Candy Flight

Folia / Folium 的「糖果飞行」3D 歌词样式：歌词变成裹着糖衣的立体字，镜头带着你在一层层糖果色的画面里穿行。

这个版本不是仿写：画面由 **Zilux2 自己的糖果飞行引擎**产生（`vendor/candy-engine.mjs`，Zilux2 v1.3.16 的
`candyWorld` 整段移植），模组只负责把 Folia 的歌词、封面、字体、音频和设置喂进去。默认参数下，画面与
Zilux2 的糖果飞行一致；Zilux2 设置面板里的全部参数（包括纵深穿越、高空下坠和五组多选池）也搬了过来。
另外加了 Folia 专用的「透明背景」模式：去掉所有场景和装饰，只留糖衣字形与译文框，露出 Folia 自己的背景。
配色可选用 Folia 当前主题色，也可以读取主题里的关键词颜色（`wordColors`）给主歌词着色。

![糖果飞行](https://raw.githubusercontent.com/furry-maimai-fork/candy-flight/768fad7e905abe8a19820dae6ab3f17bd9da1406/preview.jpg)

![透明背景模式（露出宿主背景，只有文字和译文框）](https://raw.githubusercontent.com/furry-maimai-fork/candy-flight/768fad7e905abe8a19820dae6ab3f17bd9da1406/preview-transparent.jpg)

- 模组 id：`candy-flight`
- 版本：1.3.1
- 作者：furry-maimai-fork（https://github.com/furry-maimai-fork）
- 权限：无。纯渲染端：没有 `main` 入口，不读写宿主数据；只有选中「跟随封面」配色时，才会用宿主已经给的封面地址取色（和宿主自己显示封面同一条请求），不请求其它网络地址。
- 入口：`client.mjs`；在 `folium.registries.visualizers` 注册歌词样式 `candy-flight`，同时提供自定义设置面板 `settingsPanel`。
- 依赖：Folium 1，Folia `>= 0.8.0`。
- 界面语言：`zh-CN` / `zh-TW` / `en` / `in` / `vi`，设置面板、分组、选项名、提示、占位符和样式名称都会跟着 Folia 的语言切换。
  `mod.json` 里的 `name` / `description` 是 Folium 1 的单语言字段，模组列表里的那一行仍是中文。

## 效果

- **分层画面**：糖纸、云朵、彩带、光斑和糖果道具分前后几层摆开，一句唱完镜头就往下一层走。
- **多种排版**：糖果飞行（12 套）、梦幻立体（12 套）、糖果剧场（16 套）、失重漫游（6 套），另有自动排版、
  新系列轮播和失重组轮播；长句会自动拆成两段摆，拆句概率和每句段数可调。
- **镜头路线**：常规运镜、纵深穿越（星环超跃 / 螺旋糖道 / 云端俯冲 / 万花棱镜 / 逆向升空 / 漂移峡谷 / 纵深混剪）、
  高空下坠（凌空骤落 / 云间侧滑 / 螺旋坠井 / 二段踏空 / 流星斜坠 / 糖纸翻落 / 下坠混剪）、
  失重镜头（绕月滑行、羽毛慢落……）；俯冲、翻转、环绕、升降都能选。
- **文字动效**：自动混合、逐词、逐字母三种入场；弹性上浮、侧滑刹停、翻页、横向擦入、旋转落位、纵深弹出、
  拉伸回弹、弧线飞入、糖印盖章、摇摆接力、花瓣展开、波浪落笔等十几种文字动效，文字弹性与长音果冻摇晃可调。
- **配色**：随句变色、蜜桃、苏打、葡萄、芒果、跟随封面、Folia 主题色；也可以多选，按句轮换。
  Folia 主题色用当前主题的 `backgroundColor` / `primaryColor` / `accentColor` / `secondaryColor`
  套到糖果画面的九个配色槽位里，主题切换时会重新排版。
- **关键词着色**：默认开。读 Folia 主题的 `wordColors`，按 Folia 的匹配规则找出主歌词中命中的词，
  把那个词的糖衣外壳换成关键词颜色；没有关键词时保持原配色。主题色和关键词着色可以一起用。
- **唱词互动**：重点词自动识别或手填（逗号分隔）；音乐律动、背景响应、唱词跟随、唱词演绎分别可调；
  镜头按唱点提前移向下一个词，引导星亮度与引导幅度可调。
- **译文**：Zilux2 的糖果飞行会在画面里画行内译文；模组关闭宿主底部字幕层，由引擎自己画，避免重复。
  它跟着 Folia 的副字幕内容与显示设置走：显示译文时用译文，选罗马音时用罗马音，选无或打开「不显示译文」时不画。
- **透明背景**：`画面 → 透明背景` 开关，默认关。打开后去掉糖果天空、排版底图、剧场幕布/徽章/垂饰、
  糖果道具、星芒、光束、轮廓重影、重影字与隧道等全部背景和装饰，只保留糖衣字形（含外壳/高光/长音果冻）
  和译文胶囊；画布清成透明，Folia 自己选的背景直接透出。开关可在播放中即时切换。

## 设置

设置面板按 Zilux2 的五个分区组织，全部选项、范围、步进和默认值都与 Zilux2 v1.3.16 的
`candySettings.ts` 对齐；比 Zilux2 多出 Folia 专用的透明背景开关、Folia 主题色和关键词着色：

| 分区 | 内容 |
| --- | --- |
| 画面 | 透明背景开关（默认关）；配色（多选：随句变色 / 蜜桃 / 苏打 / 葡萄 / 芒果 / 跟随封面 / Folia 主题色）；关键词着色开关（默认开）；画面互动：音乐律动、背景响应、唱词跟随、唱词演绎 |
| 排版 | 画面排版（自动排版 / 新系列轮播 / 失重组轮播）、失重漫游、糖果剧场、梦幻立体、糖果飞行；每组都可多选，按句轮换 |
| 路线 | 纵深穿越开关（含说明）、高空下坠开关（含说明）、镜头路线、高空下坠、失重镜头、纵深穿越、常规镜头 |
| 运镜 | 句内运镜（贴字滑轨 / 跳糖接力 / 环绕侧拍 / 呼吸推拉）、唱词引导（逐词引导幅度、引导星亮度）、镜头节奏（换镜时长、镜头回弹、漂浮幅度、穿梭速度）、空间与幅度（纵深距离、下坠高度、画面间距、旋转幅度、推拉幅度） |
| 歌词 | 显示方式（自动混合 / 逐词 / 逐字母）、文字动效、入场与拆句（文字弹性、长音果冻摇晃、自动拆句概率、每句最多）、重点词 |

- 数值范围、步进、默认值与 Zilux2 一致；关掉「纵深穿越开关」会禁用纵深路线、穿梭速度和纵深距离，关掉
  「高空下坠开关」会禁用下坠路线和下坠高度。
- 多选池在 Zilux2 是数组；Folia 的设置 schema 只接受标量，所以五个池存成逗号分隔的下标文本
  （`paletteIds` / `layoutIds` / `routeIds` / `guideIds` / `styleIds`，空串表示自动）。设置面板把这些
  字段画成和 Zilux2 一样的多选按钮，日常使用不会看到下标文本；这个编码也会随 Folia 的视觉配置一起导入导出。
- 每个选项名、分组、提示和按钮都带五语言；面板自己的标签由 `panelCtx.locale` 决定，不依赖模组里的额外设置。
- 选项名称表来自引擎构建时导出的 `catalog`；开发时用脚本和 Zilux2 v1.3.16 的 `candyDesign` / `candyRoute` /
  `candyMotion` / `candyGuide` / `reveal` 表逐项核对过，防止下标错位。

## 接入方式

- 歌词：`toZiluxSong` 把 Folia 的 `ctx.lines` 转成 Zilux2 的 `LumiereSongInput`（行时间、词时间换毫秒，
  词的尾随空格折算成 `spaceBefore`），静态模式只传 `staticLineIndex` 那一句；副字幕内容变化时重建这首歌对象，
  让引擎按新的译文/罗马音/关闭状态重排。
- 时钟：按 `ctx.lyricTime.get() * 1000` 驱动 `candyWorld.draw()`；暂停或静态模式下同一毫秒不重复重绘。
- 封面：只有设置里选了「跟随封面」时才用 `ctx.getCoverUrl()` 取色，结果作为 `CoverColors` 交给引擎；
  取不到时引擎按歌曲散列兜底，不会发更多请求。
- 主题色与关键词：每帧把 `ctx.getTheme()` 的 `backgroundColor` / `primaryColor` / `accentColor` /
  `secondaryColor` 和 `wordColors` 交给引擎（关键词着色关闭时 `wordColors` 传空）。
  `Folia 主题色` 是配色池的新 ID `5`，引擎按这四项主色生成糖果九个槽位的颜色；关键词按 Folia 的
  `wordColors` 范围和优先级规则匹配当前主歌词行，命中的词用对应颜色重渲染糖衣，不读宿主存储。
- 字体：Zilux2 的 `lyricFont` 原本读写宿主 `localStorage`。`candyPrint.ts` 改为直接 import `../candyFont`：
  始终用 `folium.theme.resolveFontStack(theme)` 取 Folia 当前歌词字体栈（默认字体风格、自定义字体与后备字族），
  叠在 Zilux2 默认字族前面；只有完全拿不到宿主主题字体时才退回 Zilux2 默认字族。这里不读取、不写入宿主页面的任何存储。
  1.3.1 修正了构建产物里 `candyFont` 的状态被 Rollup 摇掉、导致主字实际不跟随字体的问题。
  歌词字号 `lyricsFontScale` 不乘（Zilux2 糖果飞行是固定比例构图）。
- 音频：`ctx.audio.getPower()` 作为 Zilux2 的脉冲电平，按 Zilux2 的衰减常数做平滑；预览里走 Folia 的模拟信号。
- 减少动态效果：跟随 `prefers-reduced-motion`；与 Zilux2 一样只保留字的淡入与静止构图。
- 宿主契约：设置弹窗盖住播放页（`showText=false`）时隐藏舞台并停止绘制；`hostLayers` 打开背景层、关闭底部字幕。
  常规模式整屏糖果天空盖住 Folia 的背景；透明模式把宿主 div 与 WebGL 画布都清成透明，Folia 的背景就在下面。
  卸载时销毁渲染器、监听器和 canvas。WebGL 不可用或上下文丢失时在舞台内显示本地化提示。
- `ctx.onResize` 改变尺寸时调用引擎 `resize`；`document.fonts` 加载完成后重新排版当前镜头。

## 性能

- Three.js WebGL 整帧重绘，和 Zilux2 一样按显示帧率跑；暂停时歌词时钟不动，模组会跳过重复帧。
- 引擎自带的像素密度上限保留（`devicePixelRatio` ≤ 2，并限制到约 330 万像素面积）。
- 挂载时创建自己的 WebGL 上下文，卸载时销毁；不会在宿主画布上叠加。
- 在 1280×720、ANGLE/D3D11 的 headless Edge 下实测约 58 fps；软件渲染会明显慢，必要时先降低分辨率，或只选一两种
  路线/排版，减少每句重建。

## 安装

把模组文件夹 `candy-flight`（`mod.json` 所在的那一层）整个放进 Folia 的用户模组目录 `mods/`
（Windows：`%APPDATA%\Folia\mods\`）。重载后在「设置 → 模组」里启用，再到歌词样式 / 歌词动画列表里选择「糖果飞行」。

## 来源与许可

| 来源 | 作者 / 维护者 | 许可证 | 地址 |
| --- | --- | --- | --- |
| Zilux2「糖果飞行」渲染引擎（`candyWorld` 及 `web/src/ui/candy*.ts`，整段移植） | KaFuuChino2006 | AGPL-3.0 | https://github.com/KaFuuChino2006/Zilux2 |
| Zilux2「糖果飞行」设置面板（参数、范围、默认值、选项与提示） | KaFuuChino2006 | AGPL-3.0 | https://github.com/KaFuuChino2006/Zilux2 |
| 透明背景模式改造（`candyWorld.ts` / `candySolo.ts` / `candySky.ts`） | furry-maimai-fork | AGPL-3.0 | https://github.com/furry-maimai-fork/candy-flight |
| 主题色与关键词着色改造（`candyFolia.ts` / `candyPalette.ts` / `candyPrint.ts` / `candyWorld.ts`） | furry-maimai-fork | AGPL-3.0 | https://github.com/furry-maimai-fork/candy-flight |
| Three.js（引擎内联，0.180.0） | three.js authors | MIT | https://github.com/mrdoob/three.js |
| Zilux2 封面取色算法（`palette.mjs` 的前端部分） | KaFuuChino2006 | AGPL-3.0 | https://github.com/KaFuuChino2006/Zilux2 |
| 本模组：Folium 接入、设置面板、i18n、打包 | furry-maimai-fork | AGPL-3.0 | https://github.com/furry-maimai-fork/candy-flight |

本模组整体以 **GNU Affero General Public License v3.0** 发布，许可证全文见 [LICENSE](LICENSE)。
内联的三方代码声明见 [vendor/NOTICE.md](vendor/NOTICE.md)，Three.js 的许可证全文见
[vendor/LICENSE-THREE.txt](vendor/LICENSE-THREE.txt)，引擎构建说明见 [vendor/README.md](vendor/README.md)。

Copyright (C) 2026 furry-maimai-fork。

## 说明

- 纯渲染端：没有 `main` 入口，不声明任何 permission、`embedOrigins` 或 `experimental`。
- 不读写宿主页面的 `localStorage`：引擎产物里没有 `localStorage` 调用；Zilux2 的本机偏好不会混进 Folia 的存储。
- 构建产物里没有 `fetch` / `XMLHttpRequest` / `WebSocket` / `eval` 或远程脚本地址；封面取色用匿名图片/`fetch` 采样。
- 默认是**不透明**的整屏糖果场景；打开「透明背景」后只画文字与译文框，画布透明、宿主背景可见。
  OBS / 透明导出下，透明背景开关开着时导出的也是透明底文字。
- 本模组没有在真实 Folia 桌面版里逐项跑过所有组合；验证使用 `mods-harness` 假宿主（1280×720、960×540、
  静态模式、隐藏文字、暂停/恢复、缩放、销毁、设置切换、字体、封面、译文/罗马音、透明背景（含运行中切换）、
  Folia 主题色、关键词着色（含开关）、面板交互、五语言）。
- 设置面板同时适配桌面版 Folium 和 Folia Lite：自定义面板的 `settings.set(patch)` 与 `settings.set(key, value)`
  两种写法都支持，颜色直接用宿主继承的主题色（浅色主题下不会发灰、点不动）。

<!-- LightMusic 文档适配：未随附的文件链接指向上游。 -->
