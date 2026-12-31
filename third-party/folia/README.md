# Folia 歌词渲染器与音频分轨

## 音频分轨

[第四轮移植记录](../../docs/reports/folia-086-round4.md)使用 Folia 0.8.6 的 [固定快照](https://github.com/chthollyphile/folia-major/tree/770fe5c925249bd1ae43b91cf067cfd819c777ed)和 AGPL-3.0 许可。轻音的 [分轨处理器](../../src/renderer/src/audio/stemProcessor.js)参考该版本的 [滚奏设计](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/services/automix/expansionGesture.ts)，改为读取最近一拍的瞬态。[Linux 链路检查](../../src/main/playback/pipewire.ts)借鉴 [PipeWire 图遍历](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/electron/hifi/pipewireProbe.cjs)，按轻音进程匹配。进度条使用 [Folium 槽位语义](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/mods/folium/contract.ts#L969)，限随包编译的视图。[OBS 素材](../../src/shared/obsAssets.ts)与该版本的四个 CSS 变量兼容。

[WebGPU 推理实现](../../src/renderer/src/audio/htdemucs/)另取自 Folia 贡献者的 [20381e2 版 HTDemucs](https://github.com/chthollyphile/folia-major/tree/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/services/analysis/htdemucsWgsl) 与同版本的 [gpuSlices.ts](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/services/analysis/gpuSlices.ts)，沿用 AGPL-3.0。保留 `runtime.ts`、`kernels.ts` 和 `gpuSlices.ts` 的推理与调度，调整相对导入，添加来源和许可证标头并清理行尾空格。LightMusic 独立完成窗口准备、推理任务、滤波器生成与播放接入。仓库不分发权重，运行时无需启动上游应用。

## 歌词渲染器

座位声场使用上游场景的房间网格、扬声器和座位坐标，轻音在本地计算左右声道的[一次反射](../../src/folia/earlyReflections.ts)。只在开启时把经过限制的延迟与增益送到播放器，由 Web Audio 的卷积节点处理。没有接入 Steam Audio 的多次反射模拟。

影厅按需加载同一快照中的 [cinemaRuntime](https://github.com/chthollyphile/folia-major/tree/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/scenes/cinema)、三维镜头与投影矩阵。轻音提供[视点、时钟、封面灯光与投影面](../../src/folia/cinema.js)和[模组场景权限](../../src/folia/sceneHost.ts)。不截取桌面画面。副窗口和视频导出保留平面舞台。

本目录附带 [Folia v0.8.6 完整源码快照](folia-v0.8.6.tar.gz)，对应提交 <samp>770fe5c925249bd1ae43b91cf067cfd819c777ed</samp>。
Folia 源码归上游贡献者所有，依其 AGPL-3.0 许可证分发。许可证位于源码包和应用资源目录中。
[Folia 上游源码](https://github.com/chthollyphile/folia-major) · [对应提交](https://github.com/chthollyphile/folia-major/tree/770fe5c925249bd1ae43b91cf067cfd819c777ed) · [随包许可证](../../resources/folia/LICENSE)

[播放器组件](../../src/renderer/src/features/lyrics/Folia.tsx) 把播放时钟、歌词、子歌词和频谱直接传给[本地渲染入口](../../src/folia/stage.jsx)。[舞台清单](../../src/shared/catalog.json)中的动效从工程源码编译，按需加载并与播放器背景合成。独立沙箱隔离社区模组，内容安全策略禁止从外部获取脚本和字体。商籁、凝彩和绘光保留透明背景适配。

## Folium 音频与挂载回调

轻音按随包 Folia 0.8.6 的 [Folium 2.5 契约](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/mods/folium/contract.ts)适配音频和挂载回调。范围限于已登记的随包模组。原始压缩包保持不变，[构建适配](../../src/folia/visualizerStartup.mjs)在编译时接入[舞台宿主](../../src/folia/foliumHost.ts)。不增加外部脚本安装、主进程访问、账号操作或音源权限。

| 接口 | 轻音行为和上游差异 |
| --- | --- |
| `folium.audio`、`ctx.audio` | 激活入口仅在对应效果活动时可读。挂载入口还会核对窗口和容器。预览使用合成频谱。上游暂停时保留呼吸信号，轻音在暂停、静态、导出及无有效帧时均返回静音。 |
| `getPower()` | 返回 0 至 1 的共享五频段加权功率。使用[轻音的权重](../../src/core/spectrumEnergy.ts)，不叠加节拍增强，不再根据数值猜测字节或归一化量程。 |
| `getBands()` | 返回身份稳定的冻结对象。五个字段读取当前帧，范围为 0 至 1。中频与人声在 1,000 至 1,200 Hz 范围重叠。需要保存时复制字段值。 |
| `getSpectrum()` | 无可用输入返回 `null`。有输入时返回 0 至 255 的 `Uint8Array`。上游复用宿主数组，轻音按读取者复用副本。每次调用都重新填入当帧数据，不能跨帧保留为历史记录。 |
| `onFrame(fn)` | 沿用上游共享循环和毫秒时间戳，同一文档帧至多调用同一订阅一次。预览最多 30 帧，持续超支的模组独立限至 15 帧。帧中新增的回调从下一帧起生效。 |
| `onResize(fn)` | 向当前挂载发送内容区的 CSS 像素宽高，保留小数并合并重复尺寸。它和 `onFrame` 都返回可重复调用的取消函数。 |
| `isPaused()`、`staticMode` | 通过挂载上下文读取。静态和导出时暂停持续更新，首次就绪或尺寸变化可重绘。换场景、窗口隐藏、卸载或取消后不分发旧帧。 |

兼容层不向模组提供音频图、分析节点或原始会话对象。异常交给上游逐回调捕获。耗时预算只能减少后续调用，不能抢占正在执行的同步代码。测量方法见[双画布与本地歌曲验收](../../docs/reports/folium-compatibility.md)。

## 按效果调节

从「歌词选项 → 歌词样式」或「设置 → 歌词 → 歌词样式 → 样式与参数」进入。点击样式名立即切换，点击右侧的调节图标可先预览。可用「调整当前效果」直达当前样式。「普通」使用轻音的[普通歌词参数](../../docs/guides/lyrics-and-sources.md#在普通播放页跟唱和阅读)，不创建 Folia 参数记录。可搜索中英文名称，用「收藏」「最近使用」或「已调整」缩小范围。在播放页点击「播放选项 → 调整」可以直接编辑当前动效。

![商籁参数面板，左侧预览示例歌词，右侧正在原位编辑纹理分辨率倍率](../../docs/screenshots/folia-studio.png)

- 普通歌词预览在歌曲播放时跟随播放器时间、倍速与偏移。跟随期间暂停歌曲会同时停住预览，点击「继续预览」可独立试看。其他样式保留独立预览时钟。没有可用时间轴时循环显示示例。暂停预览不改变播放器状态。
- 普通歌词的基础参数沿用[原有偏好字段](../../src/shared/regularLyrics.ts)，进阶排版和动效使用[独立配置](../../src/shared/regularAppearance.ts)。旧版资料缺少该项时使用经典预设。逐字高亮和模拟逐字还用于音乐岛与歌词视频，保留在歌词通用设置中。切歌随机、播放栏隐藏、拍点和本地分析由多种动效共用，保留在「Folia 动效」中。
- Folia 和 Folium 的每个效果可单独调节画面不透明度与缩放。根据绘制方式，「歌词缩放」调整字形大小，「字幕缩放」只影响轻音叠加的字幕，「舞台缩放」会连同固定构图一起缩放，放大时画面边缘可能被裁切。按 `Ctrl+F` 查找参数，按 `Enter` 或 `Shift+Enter` 在匹配项之间移动。其他选项跟随上游效果的设置面板或模组自己的参数定义。点击滑杆旁的读数即可按显示的单位输入数值。再次点击、按 Enter 或移开焦点应用，按 Esc 取消。拖动滑杆可实时预览。
- 「仅保存」保留原来使用的样式，「保存并使用」同时切换样式。调整当前样式时点「保存」。返回或关闭会丢弃未保存的参数。「恢复默认」只重置预览中的效果，保存后生效。
- 自定义图片由 Folia 在本机单独保存，导入和删除立即生效。图片不会写入效果参数。离线舞台不启用社区模组的远程 AI、密钥或预取功能。

[参数编辑器](../../src/renderer/src/features/lyrics/EffectStudio.tsx)和[上游控件适配](../../src/folia/Inspector.jsx)使用独立消息通道。参数按效果 ID 存在 `foliaProfiles`，旧配置缺少该字段时读取原有效果默认值。「调谐」面板读取原有角色、场景、关键字配色和着色词语，保存时一并更新兼容字段。取消编辑会丢弃本次草稿。先运行 `npm run build`，再运行 `node tests/e2e/studio.mjs --all`，可以在临时资料目录中逐个检查样式的打开和保存。

## 舞台显示与手写

在 **设置 → 歌词 → Folia 动效** 中展开「背景、和声和副轨」，可选择沿用轻音背景或使用上游背景、独立切换和声与底色，或指定最多三行副轨。启用切歌随机后可选择参与的舞台，「本曲换一个」立即按范围重选。「全部参与」恢复随内置目录自动更新。普通歌词不参与切歌随机。

**背景 → Folia** 和歌词设置共用「舞台背景」选项。选择「轻音」时，使用共用背景的样式显示这里的配置，未单独设置时继承主界面。切换到「通用」「隐现」「莫奈」「漫游」「星空」会保留轻音的配置。独立场景仍由样式自己绘制。

「米偌」默认显示纸面，可切换到雪夜。开启「背景透明」后改用共用背景。「雾笺」默认显示细雨都市，窗外可选择雪夜、水族箱或共用背景。「町景」「调谐」「隐喻」绘制各自的场景。「静止」只绘制歌词和暗角，底图来自播放器。运行 `node tests/e2e/folia-background.mjs` 可用两种对照色逐一检查窗口合成画面。

流光、心象、浮名、云阶、雾笺与米偌复用本机笔画管道。字形轮廓来自固定快照的 [fontStrokesOutline.ts](inference/src/services/fontStrokes/fontStrokesOutline.ts)，沿用上游许可。笔画服务不可用时保留普通字形。雾笺在播放页的「歌词与画面」中还可轮换入场和淡出组合。

## 调谐 / Tune

打开 **设置 → 歌词 → 歌词样式 → 样式与参数**，点击「调谐」旁的调节图标。每种效果都有独立的参数面板。在这里可以选择 8 个陪听角色之一、自动场景或固定的飞行、山丘、屋里、雪地场景。开启「关键字着色」后，在「着色词语」中用逗号或顿号隔开各词。预览后保存。播放器向渲染器发送歌词、播放时间和 Web Audio 频谱，调谐使用上游的低频起音估拍逻辑，无需额外的节拍分析服务。见[实机画面](../../docs/screenshots/folia-tune.png)。

The stage uses Folia's bass-onset fallback for beat animation. The local bitmap subset is based on Fusion Pixel Font 10px. See the [four OFL notices](../../resources/folia/tune/) and the conversion notes under `src/components/visualizer/tune/fonts/README.md` in the snapshot.

[固定提交源码包](https://codeload.github.com/chthollyphile/folia-major/tar.gz/770fe5c925249bd1ae43b91cf067cfd819c777ed)的 SHA-256 为 `0947e49660ef15a75068cc2b452c0cebe29ce5222ab66a5711c965876348e5b0`。更新版本时同步调整 [构建脚本](../../scripts/folia.mjs) 的文件名、解包前缀和校验值。

## 模组目录

- **独立社区模组** · [mods/community/](mods/community/)<br>按 [sources.json](mods/community/sources.json) 和 [market.json](mods/market.json) 固定版本、舞台和来源，许可随模组保存
- **IronTime** · [mods/iron-time/](mods/iron-time/)<br>独立入口与 MIT 许可
- **LIZI 模组** · [mods/lizi/](mods/lizi/)<br>保留原有 21 个舞台，另接入 43 个共用桥接的舞台，每个子目录有自己的清单和入口，来源见 [LIZI](#lizi)
- **轻音原创动效** · [流动排版与动感海报](../../src/folia/motion/)<br>按播放器时钟逐词排版，直接使用轻音的歌词和主题
- **52Hz 和内置动画** · [Folia 快照](folia-v0.8.6.tar.gz)<br>官方模组位于 [mods/visualizer52hz/](mods/visualizer52hz/)

[visualizers.mjs](visualizers.mjs) 统一校验模组 ID、入口、版本和许可证，将各模组的舞台、版本与许可路径写入
<samp>out/folia/licenses/folium/catalog.json</samp>。[build-renderer.mjs](build-renderer.mjs) 按清单生成懒加载入口。
新增模组时，同步更新 `src/shared/catalog.json` 的样式清单与中英文名称，并运行 `npm run test:styles`。

## 歌词样式一览

从底栏 **歌词选项 → 歌词样式** 选择效果。完整的中英文名称以[应用目录](../../src/shared/catalog.json)为准。
另见 [Folium Compound 新增舞台与逐项测试](../../docs/reports/folium-market.md)，包括 12 个社区舞台、2 个轻音原创动效及早期测试记录。
Use **Lyric options → Lyric style** in the player. Open **Settings → Lyrics → Lyric style → Styles and controls**. Use the sliders icon next to **Tune** to edit the character, scene and highlighted words. Save the changes in this effect’s panel.

### 普通、Folia 与 Folium 模组

| 样式 / Style | 效果 / Effect |
| --- | --- |
| **普通**<br>Normal | 弹簧滚动、逐字高亮与渐隐光辉<br>Spring scrolling, timed highlighting, and a fading glow |
| **调谐**<br>Tune | 字符画场景、像素歌词和陪听角色<br>ASCII scenes, pixel lyrics and a reactive companion |
| **商籁**<br>Sonnet | 动态排版、镂空文字与镜头转场<br>Animated typography, outlined text, and camera transitions |
| **凝彩**<br>Tempera | 色块、网点与文字反色<br>Color blocks, halftones, and inverted lyric colors |
| **绘光**<br>Lumiere | 光束扫亮文字，烟雾与浮尘衬托光场<br>Beams reveal the text through haze and dust |
| **花火**<br>Hanabi | 花火粒子与歌词演出<br>Firework particles alongside the lyrics |
| **町景**<br>Machi | 歌词出现在微缩街景的屏幕和招牌上<br>Lyrics on screens and signs throughout a miniature streetscape |
| **雾笺**<br>Nebbia | 字形笔画在雾气中显现<br>Glyph strokes emerge through mist |
| **米偌**<br>Miro | 在纸面和雪夜场景中切换主副歌词<br>Switch primary and secondary lyrics on paper or in a snowy night scene |
| **静止**<br>Still | 保留歌词，沿用播放器背景<br>Lyrics over the player background |
| **隐喻**<br>Metaphor | 融球、半调网点与硬切分镜<br>Blobs, halftones, and hard cuts |
| **流光**<br>Luminous | 逐词发光、呼吸浮动与旋转<br>Word-level glow, gentle motion, and rotation |
| **心象**<br>Mindscape | 分片排版叠加光束和强调光效<br>Fragmented text with beams and accent lighting |
| **云阶**<br>Partita | 歌词分组错落排列，按进度依次亮起<br>Staggered lyric groups light up in sequence |
| **浮名**<br>Fume | 文章式排版，镜头跟随当前印出的歌词<br>Article-style layout with a camera that follows the printed text |
| **倾诉**<br>Tilt | 错落分行与斜体强调<br>Varied line breaks and italic emphasis |
| **回环**<br>Claddagh | 歌词沿倾斜的椭圆轨道展开<br>Lyrics follow a tilted elliptical orbit |
| **莫奈**<br>Monet | 歌词排版搭配专辑封面<br>Lyric layout alongside the album cover |
| **时计**<br>Pendolo | 歌词随弧形表盘和刻度移动<br>Lyrics move around an arced clock face |
| **群唱**<br>Cappella | 歌词以聊天气泡依次出现<br>Lyrics appear in a sequence of chat bubbles |
| **镜台**<br>Diorama | 立体场景、镜头推进与粒子<br>Spatial scenes, camera motion, and particles |
| **52Hz**<br>52Hz | 节拍触发字形年轮，也可用于纯音乐<br>Beat-driven glyph rings with instrumental support |
| **IronTime**<br>IronTime | 逐字锻打、火花、冲击波和碎裂<br>Timed hammer strikes, sparks, shockwaves, and fragments |

### LIZI 样式

- [001](mods/lizi/lizi-001-particles/) **粒子歌词** · Particle Lyrics · v1.0.1<br>流动的粒子随歌词聚成字形<br>Flowing particles gather into glyphs
- [002](mods/lizi/lizi-002-starfield/) **星际歌词** · Starfield · v1.0.1<br>镜头穿过星海，依次掠过各行歌词<br>The camera flies past lyric lines in a starfield
- [010](mods/lizi/lizi-010-embers/) **余烬** · Embers · v1.0.2<br>火星在唱到的词组中聚拢并点亮字形<br>Embers gather and light up as each phrase is sung
- [031](mods/lizi/lizi-031-cube/) **CSS 立方体** · CSS Cube · v1.0.1<br>粒子字形铺在旋转的立方体表面<br>Particle glyphs sit on the faces of a rotating cube
- [067](mods/lizi/lizi-067-etch/) **电蚀刻痕** · Arc Etch · v1.0.2<br>电弧在字形上刻出发光轨迹并溅出火花<br>An electric arc etches glowing letters and throws sparks
- [083](mods/lizi/lizi-083-frost/) **霜花结晶** · Frost · v1.0.2<br>六角霜晶沿字形生长<br>Hexagonal frost crystals grow along each glyph
- [099](mods/lizi/lizi-099-bioluma/) **生物荧光** · Bioluminescence · v1.0.2<br>发光字形像海水中的荧光素一样扩散<br>Luminous glyphs diffuse like bioluminescence in water
- [510](mods/lizi/lizi-510-blockwall/) **积木字墙** · Block Wall · v1.0.2<br>立体积木拼出歌词字墙<br>Three-dimensional blocks assemble into lyric walls
- [542](mods/lizi/lizi-542-thunderhead/) **雷暴云砧** · Thunderhead · v1.0.1<br>立体歌词穿过雷暴云与闪电场景<br>Spatial lyrics appear amid storm clouds and lightning
- [552](mods/lizi/lizi-552-rainpavilion/) **烟雨江南** · Rain Pavilion · v1.0.1<br>歌词悬在雨中河道上，并倒映在水面<br>Lyrics hang over a rainy canal and reflect in the water
- [559](mods/lizi/lizi-559-highway/) **落日公路** · Sunset Highway · v1.0.2<br>镀铬体素字随镜头掠过落日公路<br>Chrome voxel lyrics pass along a sunset highway
- [561](mods/lizi/lizi-561-popart/) **波普网点** · Halftone Pop · v1.0.1<br>波普网点、彩色分镜与立体字块<br>Pop-art halftones, colorful cuts, and 3D glyphs
- [563](mods/lizi/lizi-563-arcade/) **体素街机** · Voxel Arcade · v1.0.2<br>霓虹街机场景中的体素歌词<br>Voxel lyrics in a neon arcade scene
- [582](mods/lizi/lizi-582-tunnel/) **隧道远光** · Tunnel Headlight · v1.0.1<br>车灯照亮隧道中逐字靠近的体素文字<br>Headlights reveal voxel lyrics approaching through a tunnel
- [604](mods/lizi/lizi-604-noir/) **黑色电影** · Noir Blinds · v1.0.1<br>百叶窗光影与烟雾中的立体金属字<br>Solid metal lyrics in smoky light cast through blinds
- [614](mods/lizi/lizi-614-portal/) **非欧传送门** · Portal Rooms · v1.0.1<br>镜头穿过传送门，在房间之间切换立体歌词<br>The camera crosses portals between rooms of 3D lyrics
- [617](mods/lizi/lizi-617-underwater/) **水底教室** · Underwater Classroom · v1.0.1<br>水下教室的黑板上浮现粉笔字块与水纹光影<br>Chalk-like glyphs emerge on a blackboard under rippling light
- [621](mods/lizi/lizi-621-overpass/) **末日高架** · Apocalyptic Overpass · v1.0.1<br>实体歌词立在断裂的高架桥面<br>Solid lyrics stand on a broken overpass
- [628](mods/lizi/lizi-628-paperflash/) **纸页快闪** · Paper Flash · v1.2.2<br>报纸版面轮换，当前词在正文排版中凸显<br>Newspaper pages cycle with the current word emphasized in the body text
- [629](mods/lizi/lizi-629-motionpath/) **运动路径** · Motion Path · v1.0.2<br>立体字形沿曲线移动，运动中的字留下拖影<br>Spatial glyphs follow curved paths and leave trails
- [631](mods/lizi/lizi-631-startrack/) **星轨跟拍** · Stellar Tracking · v1.0.2<br>镜头追随星空中的立体歌词，星层呈现视差<br>A tracking camera follows spatial lyrics against layered stars

<details>
<summary>新增的 43 个场景和版本 / Additional scenes and versions</summary>

| 编号 | 样式 / Style | 版本 |
| --- | --- | --- |
| [008](mods/lizi/lizi-008-snow/) | 静雪<br>Silent Snow | 1.0.0 |
| [027](mods/lizi/lizi-027-code-rain/) | 代码雨<br>Code Rain | 1.0.0 |
| [305](mods/lizi/lizi-305-cobalt-grid/) | 钴蓝网格<br>Cobalt Grid | 1.0.0 |
| [514](mods/lizi/lizi-514-heavy-type/) | 重字<br>Weight of Words | 1.0.0 |
| [519](mods/lizi/lizi-519-prism-euphoria/) | 琉璃幻境<br>Prism Euphoria | 1.0.0 |
| [558](mods/lizi/lizi-558-tape-memory/) | 98磁带记忆<br>Tape Memory 98 | 1.0.0 |
| [564](mods/lizi/lizi-564-darkroom/) | 暗房显影<br>Darkroom | 1.0.0 |
| [568](mods/lizi/lizi-568-chainsaw-sparks/) | 重工电锯火花<br>Chainsaw Sparks | 1.0.0 |
| [570](mods/lizi/lizi-570-bloodmoon-crows/) | 血月鸦群<br>Blood Moon Crows | 1.0.0 |
| [581](mods/lizi/lizi-581-spatial-glass/) | 空间玻璃视窗<br>Spatial Glass | 1.0.0 |
| [584](mods/lizi/lizi-584-architectural-blueprint/) | 建筑工程蓝图<br>Architectural Blueprint | 1.0.0 |
| [618](mods/lizi/lizi-618-last-metro/) | 末班地铁<br>Last Metro | 1.0.0 |
| [620](mods/lizi/lizi-620-fireworks/) | 烟花<br>Fireworks | 1.0.0 |
| [660](mods/lizi/lizi-660-mirror-tide/) | 镜潮<br>Mirror Tide | 1.0.0 |
| [663](mods/lizi/lizi-663-spring-verse/) | 弹簧诗行<br>Spring Verse | 1.0.0 |
| [664](mods/lizi/lizi-664-deep-specimen/) | 深渊标本<br>Deep Specimen | 1.0.0 |
| [665](mods/lizi/lizi-665-color-gazette/) | 彩色刊报<br>Color Gazette | 1.0.0 |
| [666](mods/lizi/lizi-666-perler-beads/) | 拼豆工坊<br>Perler Beads | 1.0.0 |
| [668](mods/lizi/lizi-668-polarity-kinetics/) | 极性排版<br>Polarity Kinetics | 1.0.0 |
| [669](mods/lizi/lizi-669-sent-ios26/) | 已发送 · iOS 26<br>Sent · iOS 26 | 1.0.0 |
| [671](mods/lizi/lizi-671-four-seasons/) | 四季林径<br>Four Seasons Trail | 1.0.0 |
| [672](mods/lizi/lizi-672-bobo-pop/) | 啵啵白纸<br>Bobo Pop | 1.0.0 |
| [674](mods/lizi/lizi-674-neon-alley/) | 霓虹雨巷<br>Neon Rain Alley | 1.0.0 |
| [675](mods/lizi/lizi-675-flipbook-theater/) | 手翻书剧场<br>Flipbook Theater | 1.0.0 |
| [678](mods/lizi/lizi-678-kinetic-mobile/) | 悬塑平衡术<br>Kinetic Mobile | 1.0.0 |
| [679](mods/lizi/lizi-679-macro-cli-cinema/) | 微距终端影院<br>Macro CLI Cinema | 1.0.0 |
| [680](mods/lizi/lizi-680-fl-track-deck/) | FL 音轨台<br>FL Track Deck | 1.0.0 |
| [681](mods/lizi/lizi-681-kinetic-type/) | 动能排版<br>Kinetic Type | 1.0.0 |
| [683](mods/lizi/lizi-683-convex-mirror/) | 凸镜剧场<br>Convex Mirror | 1.0.0 |
| [685](mods/lizi/lizi-685-swiss-collage/) | 瑞士拼贴<br>Swiss Collage | 1.0.0 |
| [686](mods/lizi/lizi-686-slit-scan/) | 光学狭缝<br>Slit Scan | 1.0.0 |
| [690](mods/lizi/lizi-690-dada-collage/) | 达达剪贴<br>Dada Collage | 1.0.0 |
| [696](mods/lizi/lizi-696-washi-poetry/) | 和纸诗镜<br>Washi Poetry | 1.0.0 |
| [697](mods/lizi/lizi-697-glitter-stack/) | 流光表情堆<br>Glitter Stack | 1.0.0 |
| [699](mods/lizi/lizi-699-chrono-guillotine/) | 断时巨刃<br>Chrono Guillotine | 1.0.0 |
| [700](mods/lizi/lizi-700-zero-gravity/) | 失重建筑<br>Zero Gravity | 1.0.0 |
| [701](mods/lizi/lizi-701-daw-lens/) | 声轨锁镜<br>DAW Tracker Lens | 1.0.0 |
| [702](mods/lizi/lizi-702-pixel-odyssey/) | 像素奇旅<br>Pixel Odyssey | 1.0.0 |
| [714](mods/lizi/lizi-714-optical-diffraction/) | 光栅字境<br>Optical Diffraction | 1.0.0 |
| [715](mods/lizi/lizi-715-handwriting/) | 手写<br>Handwriting | 1.0.0 |
| [716](mods/lizi/lizi-716-walking-line/) | 空间游走之线<br>Walking Line | 1.0.0 |
| [717](mods/lizi/lizi-717-industrial-archive/) | 暗工业档案<br>Dark Industrial Archive | 1.0.0 |
| [720](mods/lizi/lizi-720-signal-tear/) | 信号撕裂<br>Signal Tear | 1.0.0 |

</details>

LIZI 场景的预览和原始说明见模组仓库。 [lizi-mods](https://github.com/furry-maimai-fork/lizi-mods)

<a id="community-visualizers"></a>

### 社区动画 / Community visualizers

下表的 16 种动画来自 [Folium Compound 的歌词动画分类](https://folium-compound.cielaniska.top/?c=visualizer)。
[来源清单](mods/community/sources.json)记录了版本、提交、舞台 ID 和上游发布包的 SHA-256。
下表的作者链接指向上游源代码，许可证链接指向本仓库保留的原文。

| 动画与版本 / Visualizer and version | 作者与许可 / Author and license |
| --- | --- |
| **代码编辑器**<br>Go Code<br>v1.2.4 | [Go Code Lyrics contributors](https://github.com/Sayge1/Go-code-lyrics)<br>[AGPL-3.0](mods/community/go-code-lyrics/LICENSE) |
| **立体掉落**<br>3D Drop<br>v2.5.3 | [baiyangmuzz](https://github.com/baiyangmuzz/miside-drop)<br>[MIT](mods/community/miside-drop/LICENSE) |
| **动感波光**<br>Wave Light<br>v1.6.0 | [pomepii](https://github.com/Zhangyx0824/folia-mod-wave-light)<br>[MIT](mods/community/wave-light/LICENSE) |
| **字潮**<br>Word Tide<br>v1.5.1 | [furry-maimai-fork](https://github.com/furry-maimai-fork/zichao)<br>[AGPL-3.0](mods/community/zichao/LICENSE) |
| **巨幕**<br>Cinerama<br>v1.0.1 | [tumuyan](https://cnb.cool/ai-zoomer/fork-from/folia)<br>[AGPL-3.0](mods/community/cinerama/LICENSE) |
| **已发送**<br>Delivered<br>v1.0.0 | [LIZI](https://github.com/woshi32s/folia-mod-lizi-imessage-504)<br>[MIT](mods/community/lizi-imessage-504/LICENSE) |
| **房间**<br>Room<br>v1.0.1 | [furry-maimai-fork](https://github.com/furry-maimai-fork/room)<br>[AGPL-3.0](mods/community/room/LICENSE) |
| **提示词**<br>Prompt<br>v1.0.12 | [baixiao](https://github.com/baixiao0919/folia-visualizer-mods)<br>[MIT](mods/community/visualizer-prompt/LICENSE) |
| **文字 PV**<br>Kinetic Text<br>v1.1.12 | [baixiao](https://github.com/baixiao0919/folia-visualizer-mods)<br>[MIT](mods/community/visualizer-kinetic/LICENSE) |
| **文闪**<br>Wenflash<br>v2.0.3 | [furry-maimai-fork](https://github.com/furry-maimai-fork/wenflash)<br>[AGPL-3.0](mods/community/wenflash/LICENSE) |
| **星潮·银河**<br>Stardrift<br>v1.39.0 | [w0w1w2](https://github.com/w0w1w2/stardrift)<br>[MIT](mods/community/stardrift/LICENSE) |
| **活字印刷**<br>Letterpress<br>v1.1.9 | [furry-maimai-fork](https://github.com/furry-maimai-fork/letterpress)<br>[AGPL-3.0](mods/community/letterpress/LICENSE) |
| **甜甜歌词**<br>Sweet Lyrics<br>v2.4.0 | [WJK](https://github.com/zgp2686/sweet-lyrics)<br>[MIT](mods/community/sweet-lyrics/LICENSE) |
| **花笺**<br>Huajian<br>v1.2.0 | [wittyfunn](https://github.com/wittyfunn/folia-huajian)<br>[MIT](mods/community/huajian/LICENSE) |
| **黑胶唱片**<br>Vinyl Disc<br>v1.8.0 | [pomepii](https://github.com/Zhangyx0824/folia-mod-vinyl-disc)<br>[MIT](mods/community/vinyl-disc/LICENSE) |
| **跳一跳**<br>Hopscotch<br>v1.3.0 | [tumuyan](https://cnb.cool/ai-zoomer/fork-from/folia)<br>[AGPL-3.0](mods/community/visualizer-jump/LICENSE) |

另有 [12 个社区舞台](../../docs/reports/folium-market.md#社区舞台)与[失真频道 / Signal](mods/community/signal-channel/)。失真频道的[引擎许可](mods/community/signal-channel/LICENSE)和[美术资源说明](mods/community/signal-channel/vendor/NOTICE.md)分开保留。模型与贴图的分发权限待确认。

轻量播放环境只按需加载当前舞台，共用播放器的时间轴、暂停状态和子歌词。模组设置在内存中读取，
不会运行社区商店、安装器或远程服务。K3Panel 和 Random Pool Plus 提供控制或选择功能，没有作为独立歌词样式列出。

- **提示词**和**文字 PV** 的渲染脚本随包加载，使用可用的本地字体。文字 PV 另带[社区清单](mods/community/sources.json)中 1.1.12 的[原版编辑台](mods/community/visualizer-kinetic/editorPageHtml.mjs)，内含 JIZURA 0.13.0 和 mp4-muxer 5.2.2，见[上游许可说明](mods/community/visualizer-kinetic/THIRD_PARTY_NOTICES.md)。[本地适配](../../src/folia/pv/build.mjs)按需在独立沙箱打开编辑器，文件选择和写盘交给轻音主进程。未接入上游的主进程扩展、远端字体和浏览器下载。详见[逐项核验](../../docs/reports/folia-086-background.md#文字-pv-完整编辑器)。
- **花笺**使用本地编排，不启用 AI 服务。**黑胶唱片**、**动感波光**等在有专辑图时使用当前封面。
- **跳一跳**上游声明适配 Folia 0.7.21 至 0.8.0 之前的版本。本项目在内置 0.8.4 中直接接入其渲染入口，已验证加载与跳转。
- [适配代码](visualizers.mjs)处理旧播放时钟接口、暂停跳转、缺失下一句和离线脚本。构建产物的
  `out/folia/licenses/folium/` 包含来源清单及各模组的许可文件。

These stages run on the player’s timeline. Prompt and Kinetic load their scripts locally. Kinetic provides playback
only,
and Huajian uses local choreography. Hopscotch targets an earlier Folia version upstream. LightMusic loads its stage
directly and has tested rendering and seeking on the embedded 0.8.4 build.

## 模组来源

其中 **52Hz** 来自 Folia Mod Samples 的官方模组 `visualizer52hz` v1.0.1，源码在快照的 `mods/visualizer52hz/`。
LightMusic 按需注册该模组，使用播放器 Web Audio 频谱的低频分量进行节拍检测，并沿用 Folia 的透明画布和字幕层。
模组附带的 PixiJS 依 MIT 许可证提供，声明保留在源码包中，并随 `app.asar` 打包到 `out/folia/licenses/pixi-52hz.txt`。
[Folium 模组市场](https://folium-compound.cielaniska.top/?c=visualizer) · [52Hz 上游源码](https://github.com/chthollyphile/folium-compound/tree/main/mods/official/visualizer52hz)

**IronTime** 来自 voidkio 的社区模组 `iron-time` v1.0.0，源码固定在提交 `9e9fa6c57e9c`，采用 MIT 许可证。
本目录保留了审查版本的 `mod.json`、`client.mjs` 和原始许可。LightMusic 通过 Folium 注册表接入其逐字锻打、火花、冲击波和碎裂动画，沿用模组的透明画布及歌词布局，
并在构建时补充暂停拖动进度后的歌词重绘。
MIT 许可证随 `app.asar` 打包到 `out/folia/licenses/iron-time.txt`。
[IronTime 模组页面](https://folium-compound.cielaniska.top/?c=visualizer#mod-iron-time) · [固定版本源码](https://github.com/voidkio/iron-time/tree/9e9fa6c57e9c) · [随附源码与许可](mods/iron-time/)

## 市场扩展

- 在 **歌词选项 → 歌词样式** 选择「流动字幕 · 简单配置版」或「流动字幕 · 完全自定义」。前者默认使用一镜到底并自动组合构图，后者可分别勾选构图、海报和进场，在实时预览中指定其中一项。切回「无」后恢复原勾选。两者均由[轻音排版引擎](../../src/folia/motion/motionStage.mjs)绘制，参考市场功能说明。原作、移植者和仅限 Folia 的条款见[上游声明](mods/extensions/lyrics-motion-custom/UPSTREAM-LICENSE.txt)。轻音不包含原模组代码。
- 在同一列表打开「商籁」参数，使用 K3Panel 调节相机、逐字、视差和转场。恢复默认会将倍率还原为 1。
- 开启「切歌时随机切换 Folia 样式」，在「样式切换」选择每曲随机、随机池＋、固定随机或 BPM 导演。前三项共用所选范围。选择普通歌词时暂停切换。固定当前样式优先于自动规则。BPM 导演先读取校正、歌曲标签、分析及缓存。缺失时默认检测本地音频。额外读取在线音频需要单独开启，会消耗流量。私密播放不启动检测。参见[六项扩展复核与使用](../../docs/reports/folium-market.md#六项扩展复核与使用)。
- 在 **设置 → 动画与性能** 中可独立开启歌词画布 SSAA 和 MSAA。两者默认关闭。组合使用时超采样预算为 830 万像素，单独使用时约 3318 万像素。超出预算优先保留多重采样，实际支持取决于设备和画布类型。关闭自动重载后，可点击「重新应用采样」，再用「诊断当前舞台」核对。
- [扩展记录](mods/extensions/sources.json)和[回归报告](../../docs/reports/folium-market.md)列出各项来源和实现方式。原有 21 个 LIZI 客户端的来源、摘要与授权范围见[更新清单](mods/lizi-sources.json)。

## LIZI

各 LIZI 目录保留原始 `mod.json`、`client.mjs` 和 `stage.mjs`，共用上游桥接代码的 AGPL-3.0
许可文件。运行入口和场景都从这些源码构建，模组预览图仅用于上游展示。
Folia 构建会将各模组作为独立模块打入 `app.asar`，选中时才加载。体素街机与落日公路保留自己的场景背景。允许使用共用背景的粒子模组按自身透明开关和[混合方式](../../src/folia/stageBackground.ts)显示，关闭透明后恢复原画。
「背景 → Folia」使用轻音底图时，Folium 按各模组的 `hostLayers` 判断共用背景是否可用。透明开关沿用随包默认值和用户保存的选择。具体归属、操作及实测见[背景复核](../../docs/reports/folia-086-background.md)。
构建时会等内嵌页面加载后再发送歌词，在画布有可用尺寸后再采样字形。粒子歌词在跳转播放位置时会按目标时间重建粒子和镜头。
源码保留 furry-maimai-fork 的桥接代码版权与 woshi32s 的 LIZI 场景来源。桥接代码的 AGPL-3.0 许可与场景中 three.js r160 的
MIT 许可分别随包保存在
`out/folia/licenses/lizi-mods.txt` 和 `out/folia/licenses/lizi-three.txt`。此次合入的 43 个 LIZI 场景与「失真频道」在市场清单中以 `distribution: unconfirmed` 标记。详见[分发核查与待确认范围](../../docs/reports/folium-market.md#lizi-原场景)。
[提取的模组文件](mods/lizi/) · [模组源码与上游授权说明](https://github.com/furry-maimai-fork/lizi-mods#许可) · [LIZI 原项目](https://github.com/woshi32s/liziair)

## 笔顺与原生推理源码

[inference](inference/) 取自 Folia 贡献者的 [6b0c2ab](https://github.com/chthollyphile/folia-major/tree/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537)，沿用[上游 AGPL-3.0 许可](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/LICENSE)。按 Git 对象标识核对后引入以下子集。

- [WebGPU 笔顺内核](inference/src/services/analysis/strokesWgsl/)、共享 GPU 调度、计算着色器与字形栅格化。轻音在 full6 和 own2 的权重写入处显式传入底层缓冲、偏移和长度，以适配本项目 WebGPU 类型。新接入的舞台只收到字形轨迹。
- [原生算子](inference/native/folia-mnn/)、[构建脚本](inference/build/buildMnnRuntime.mjs)及 [Koffi 绑定](inference/electron/analysis/mnn.cjs)。轻音对拉取中断后只初始化了 Git 仓库的情况增加重试，将并行编译上限设为 8。Windows x64 构建可用 `MNN_ASSEMBLER` 显式指向 GNU as。轻音只在构建缓存中调整[上游汇编规则](https://github.com/alibaba/MNN/blob/d407447ed56c4121a11ccbd266dc184ca1ead0c2/source/backend/cpu/x86_x64/CMakeLists.txt)，以相对路径处理中文工作目录，并将汇编器摘要计入缓存。默认构建不需要该工具，发行包不包含汇编器。运行时取消环境变量和任意目录加载，仅允许匹配本次构建平台、架构、摘要及 ABI 的运行库。轻音自有的 ABI 3 增加 `folia_hd_clone`，通过固定版 MNN 的 [StaticModule 克隆](https://github.com/alibaba/MNN/blob/d407447ed56c4121a11ccbd266dc184ca1ead0c2/express/module/StaticModule.cpp#L711)共享整曲分析的静态权重。Koffi 绑定支持直接读取已校验的模型字节，也保留构建测试的文件读取入口。调用方可为每个实例提供独占输出缓冲，必须在下一次推理前取出需要保留的数据。此调整不改变 ABI 3。更新绑定时需重新编译对应运行库，不能沿用 ABI 2 二进制。MNN 由可选构建步骤从 [Alibaba MNN 固定版本](https://github.com/alibaba/MNN/tree/d407447ed56c4121a11ccbd266dc184ca1ead0c2)编译，沿用 [Apache-2.0](https://github.com/alibaba/MNN/blob/d407447ed56c4121a11ccbd266dc184ca1ead0c2/LICENSE.txt)。发行前需完成目标平台签名及实际安装检查。

[笔顺模型](https://huggingface.co/lantudou/bihua/commit/59909dddf12ba3aadffb73dd1ecf71c48e1168b5)作者为 lantudou，原件标注 [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/)。仓库和安装包均不含模型，不复用 [Folia 的额外分发授权](https://github.com/chthollyphile/folia-major/blob/6b0c2ab17610a17a25cd9f1482444b2d5e4a3537/build/strokesModels.LICENSE.md)。

## 重新构建

在项目根目录安装锁文件指定的依赖，使用 Node.js 24+、npm 和 tar 构建。首次构建会解压快照，并在 `.scratch/folia-build` 缓存编译结果。源码、适配脚本和依赖锁文件变动后会自动重新编译。雾笺沿用本地字体骨架，文字 PV 与提示词使用系统衬线字体。

```powershell
npm run build:folia
npm run test:styles
```

[构建脚本](../../scripts/folia.mjs) 将渲染资源写入 `out/folia/`，随应用统一打包。[build-renderer.mjs](build-renderer.mjs) 和 [visualizers.mjs](visualizers.mjs) 负责上游适配与模组注册。

发布时将 Folia 快照、LIZI、IronTime 和社区模组源码、适配及构建脚本随 LightMusic 对应源码一起提供，并保留许可证和
[归属说明](../../resources/legal/NOTICE.md)。
