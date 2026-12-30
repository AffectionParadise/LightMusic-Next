# Folia 0.8.6 歌词背景与参数面板复核

2026-12-30，Windows。此次复核承接 [移植与回归记录](folia-086-port.md)，以「背景 → Folia」使用轻音底图为主，保留各效果的画面设计。

## 如何选择背景

上轮 119 个效果中，有 30 个在默认参数和测试时刻换底色后变化较弱。逐项对照后可分为四种情况。

| 使用方式 | 数量 | 效果 |
| --- | ---: | --- |
| 原版明确关闭共用底图 | 8 | 调谐、町景、隐喻、落日公路、体素街机、动感波光、已发送、文字 PV |
| 默认绘制场景，可在效果参数里开启共用背景 | 8 | 雾笺、米偌、像素旅途、失真频道、摘星、月落星阶、糖果飞行、话语 |
| 默认使用共用背景，部分画面只在局部透底 | 9 | 花火、运动路径、重字、彩色刊报、极性排版、啵啵白纸、和纸诗镜、失重建筑、空间游走之线 |
| 原版仍挂载底图，效果的绘制内容覆盖了大部分或全部底图 | 5 | 活字印刷、甜甜歌词、动字实验台、FL 音轨台、手写 |

**重字、极性排版、啵啵白纸、和纸诗镜、空间游走之线** 的原版透明开关均默认开启。已移除[构建阶段的默认值改写](../../third-party/folia/build-renderer.mjs)。若已单独保存关闭状态，仍采用原选择。希望看到底图时，在该效果的参数页打开「透明背景」。

**雾笺** 将窗外改为「共用背景」，**米偌** 开启「背景透明」。**花火** 调低夜空不透明度，或选择仅显示文字。保留滤色、正片叠底和画面里的局部遮挡，避免整体调低歌词与场景的不透明度。

## 如何对照

- 基准使用[随包的 Folia 0.8.6 源码](../../third-party/folia/folia-v0.8.6.tar.gz)，提交 `770fe5c925249bd1ae43b91cf067cfd819c777ed`。内置效果读 `entry.tsx`、`showsBackground` 和绘制代码。社区与 LIZI 效果使用[项目实际随包版本](../../third-party/folia/README.md)，并非全部内置于 Folia 发行包。
- 在隔离副本中编译对照版。保留原版 `VisualizerBackdrop`、`VisualizerBackgroundTransition`、`visualizers.tsx` 与 `visualizerRender.tsx` 的图层判断。仅在共用背景绘制位置提供可切换的纯色，记录底图节点是否挂载。关闭轻音外层的混合转发、透明默认值改写和 LIZI 的纸底恢复补丁，保留沙箱和离线资源限制。此对照是轻音窗口内的原版渲染路径，未运行独立的上游整套播放器。
- 修复前、修复后均通过轻音实际播放页切换 `scenes.visual`。用同一段本地测试信号和三行合成歌词，在 928 × 590 的窗口暂停于 4 秒。依次设为 `#17d546`、`#ce1768`，取合成窗口截图缩至 96 × 60，比较中部 2940 个位置的 G − (R + B) / 2 变化中位数。纯底图约为 299。数值不表示透明度百分比，动画相位与遮挡会造成小幅差别。
- 表中「底图」表示原版在默认状态下是否挂载共用层。数值按**默认 / 显式开 / 显式关**排列，只有一个数时为默认值。原版先开再关，回归还会先关再开。条目链接指向内置注册声明或相应的随包客户端。

| 序号 | 效果 | 底图 | 原版对照 | 修复前 | 修复后 | 判断与操作 |
| ---: | --- | :---: | ---: | ---: | ---: | --- |
| 1 | [调谐](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/visualizer/tune/entry.tsx) | 否 | 0 | 0 | 0 | 注册项关闭共用背景，保留调谐自己的配色。 |
| 2 | [花火](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/visualizer/hanabi/entry.tsx) | 是 | 38 | 38 | 38 | 共享底图上覆盖夜空。默认 `sky=0.85`，设为 0 露底，设为 1 遮挡，`textOnly` 不画夜空。 |
| 3 | [町景](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/visualizer/machi/entry.tsx) | 否 | 0 | 0 | 0 | 注册项关闭共用背景，城市场景自绘天空。 |
| 4 | [雾笺](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/visualizer/nebbia/entry.tsx) | 否 | 0 | 0 | 0 | 雨夜、雪夜和水族箱均绘制原画。窗外选「共用背景」后挂载底图。 |
| 5 | [米偌](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/visualizer/miro/entry.tsx) | 否 | 0 | 0 | 0 | 纸面和雪夜使用原画。启用「背景透明」后使用底图。 |
| 6 | [隐喻](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/visualizer/metaphor/entry.tsx) | 否 | 0 | 0 | 0 | 注册项关闭共用背景，保留原场景。 |
| 7 | [落日公路](../../third-party/folia/mods/lizi/lizi-559-highway/client.mjs) | 否 | 0 | 1 | 1 | `hostLayers.background=false`，公路、落日和天空为一个场景。 |
| 8 | [体素街机](../../third-party/folia/mods/lizi/lizi-563-arcade/client.mjs) | 否 | 1 | 1 | 0 | 关闭共用背景，保留体素街机画面。 |
| 9 | [运动路径](../../third-party/folia/mods/lizi/lizi-629-motionpath/client.mjs) | 是 | 6 | 4 | 6 | 始终使用 `screen` 滤色，亮色画面只在局部露底。 |
| 10 | [动感波光](../../third-party/folia/mods/community/wave-light/client.mjs) | 否 | 0 | 0 | 0 | 关闭共用背景，使用自己的波光画面。 |
| 11 | [已发送](../../third-party/folia/mods/community/lizi-imessage-504/client.mjs) | 否 | 0 | 1 | 0 | 关闭共用背景，保留信息界面。 |
| 12 | [文字 PV](../../third-party/folia/mods/community/visualizer-kinetic/client.mjs) | 否 | 0 | 0 | 0 | 关闭共用背景，操作台输出整幅画面。 |
| 13 | [活字印刷](../../third-party/folia/mods/community/letterpress/client.mjs) | 是 | 0 | 0 | 0 | 注册时未禁用共用背景，`.lp-mod-root` 和印刷画面覆盖底图。 |
| 14 | [甜甜歌词](../../third-party/folia/mods/community/sweet-lyrics/client.mjs) | 是 | 0 | 0 | 0 | 注册时未禁用共用背景，舞台自绘灯光渐变。已恢复正常播放的渐变分支。 |
| 15 | [重字](../../third-party/folia/mods/lizi/lizi-514-heavy-type/client.mjs) | 是 | 299/299/0 | 0/269/0 | 299/299/0 | **恢复默认开**。按原版 `multiply` 正片叠底，关闭后恢复纸面。 |
| 16 | [彩色刊报](../../third-party/folia/mods/lizi/lizi-665-color-gazette/client.mjs) | 是 | 12/12/0 | 12/12/0 | 12/12/0 | 默认开。浅色报纸以 `screen` 滤色，只在局部透底。 |
| 17 | [极性排版](../../third-party/folia/mods/lizi/lizi-668-polarity-kinetics/client.mjs) | 是 | 299/299/0 | 0/299/0 | 299/299/0 | **恢复默认开**。保留文字与排版，关闭后恢复纸面。 |
| 18 | [啵啵白纸](../../third-party/folia/mods/lizi/lizi-672-bobo-pop/client.mjs) | 是 | 299/299/299 | 0/299/0 | 299/299/0 | **恢复默认开**。关闭后恢复白纸，见下文原版异常。 |
| 19 | [FL 音轨台](../../third-party/folia/mods/lizi/lizi-680-fl-track-deck/client.mjs) | 是 | 0/0/0 | 0/0/0 | 0/0/0 | 默认开。透明开关作用于外层，轨道、侧栏等面板自身仍有填色。 |
| 20 | [和纸诗镜](../../third-party/folia/mods/lizi/lizi-696-washi-poetry/client.mjs) | 是 | 299/299/0 | 0/299/0 | 299/299/0 | **恢复默认开**。关闭后保留原画纸底。 |
| 21 | [失重建筑](../../third-party/folia/mods/lizi/lizi-700-zero-gravity/client.mjs) | 是 | 58/60/0 | 58/58/0 | 58/58/0 | 默认开。建筑以 `screen` 滤色，画面透底程度随构图改变。 |
| 22 | [手写](../../third-party/folia/mods/lizi/lizi-715-handwriting/client.mjs) | 是 | 0/0/0 | 0/0/0 | 0/0/0 | 默认开。外层透明时画布仍绘制场景缓冲区，见下文分场景实测。 |
| 23 | [空间游走之线](../../third-party/folia/mods/lizi/lizi-716-walking-line/client.mjs) | 是 | 176/173/0 | 0/173/0 | 176/174/0 | **恢复默认开**。游走线与场景局部遮挡底图。 |
| 24 | [像素旅途](../../third-party/folia/mods/community/pixel-journey/client.mjs) | 是 | 0/299/0 | 0/299/0 | 0/299/0 | 默认关。开启后露出底图，保留像素画。 |
| 25 | [动字实验台](../../third-party/folia/mods/community/visualizer-motionlab/client.mjs) | 是 | 0 | 0 | 0 | 挂载共用背景，当前预设的画面和底纹覆盖底图。 |
| 26 | [失真频道](../../third-party/folia/mods/community/signal-channel/client.mjs) | 是 | 0/112/0 | 0/110/0 | 0/109/0 | 默认关。开启后信号画面仍保留部分遮罩。 |
| 27 | [摘星](../../third-party/folia/mods/community/zhaixing/client.mjs) | 是 | 0/299/0 | 0/299/0 | 0/299/0 | 默认关。开启后保留星尘和歌词。 |
| 28 | [月落星阶](../../third-party/folia/mods/community/moonfall/client.mjs) | 是 | 0/299/0 | 0/299/0 | 0/299/0 | 默认关。开启后保留月落与阶梯。 |
| 29 | [糖果飞行](../../third-party/folia/mods/community/candy-flight/client.mjs) | 是 | 0/299/0 | 0/299/0 | 0/299/0 | 默认关。开启后保留飞行动画。 |
| 30 | [话语](../../third-party/folia/mods/community/huayu/client.mjs) | 是 | 0/299/0 | 0/299/0 | 0/299/0 | 默认关。开启后底图取代模组底色。 |

### 切换与例外

- 雾笺的雨夜、雪夜、水族箱均为 0，共用背景为 299。米偌纸面为 0，透明为 299。两边一致。米偌雪夜和保存后重新打开另由[笔迹回归](../../tests/e2e/folia-ink.mjs)核验。
- 花火的 `blockOpacity` 管歌词色块。原版和轻音从 0 到 1 分别测得 39 和 38。把夜空 `sky` 设为 0、1 和 0.85，两边均依次测得 248、0 和 38。夜空为 1 时开启 `textOnly`，两边均为 299。
- FL 音轨台的封面、FL 和自选主题，以及手写的天空、纸面和影院场景，均逐一测试透明开启和关闭。两边各测 12 组，中部色差中位数全部为 0。轨道面板仍有底色，手写的 `drawBackground` 仍把场景缓冲区画入画布。没有抹掉这两种效果的绘制内容。
- 啵啵白纸在原版桥接中关闭透明后仍被无条件的透明样式覆盖。保留[轻音的纸底恢复逻辑](../../third-party/folia/lizi-adapter.mjs)，关闭时恢复白纸，重新开启后透底。这是本表中有意保留的开关行为差异。
- 「背景 → Folia」和普通播放页的配置相互独立。通过背景选择器切到内置背景再返回，验证窄窗英文显示、键盘返回、继承主界面、旧底色保留和切换后的混合复位。

## 复查读取背景状态的其他模组

[播放舞台](../../src/folia/stage.jsx)过去用同一个透明标志表达「底图已经在外层绘制」和「整页导出透明」。现在仅正常使用外层底图时向 Folium 说明宿主已绘制背景。模组是否接受共用层取决于自己的 `hostLayers.background`。透明导出仍使用原分支。甜甜歌词列在上表，其余九项单独核对如下。

| 效果 | 原版 | 修复前 | 修复后 | 观察 |
| --- | ---: | ---: | ---: | --- |
| IronTime | 290 | 294 | 290 | 保留底图与前景火花 |
| 代码编辑器 | 16 | 299 | 18 | 恢复编辑器底色，开启透明后为 299 |
| 巨幕 | 100 | 100 | 100 | 继续使用共用底图 |
| 房间 | 0 | 91 | 0 | 模组明确关闭共用背景，恢复自绘房间 |
| 文闪 | 62 | 217 | 91 | 默认半透明随镜头变化。两边手动切到完全透明均为 217，再切回半透明均为 96 |
| 花笺 | 188 | 294 | 188 | 正常播放保留原画与底图合成 |
| 下一站，重逢 | 297 | 297 | 297 | 保留透底 |
| 换景 | 0 | 298 | 0 | 恢复自带布景，开启透明后为 298 |
| 流麻闪粉 | 1 | 299 | 0 | 恢复默认底色，开启透明后为 299 |

## 参数页与设置页

[独立参数页](../../src/folia/inspector.css)和设置页共用[表单光标](../../src/renderer/src/ui/fieldSurfaces.css)及[开关状态样式](../../src/renderer/src/ui/checkFields.css)。修正了开关显示箭头、下拉框沿用浏览器自动光标、精确数值误用手形和静止鼠标遮盖键盘焦点的问题。

| 检查 | 范围和结果 |
| --- | --- |
| 全部面板 | 打开常规歌词和 119 个效果的参数页。检查可见状态下的 481 个可用开关、299 个下拉框、1057 条滑轨、1057 个数值读数、472 个其他按钮、23 个单选项、13 个文本框、460 个关联标签、17 个禁用项。标签与控件分别计数 |
| 真实指针 | 设置页与常规、米偌、重字、月落星阶开关对照。实测可用项显示手形，按下滑块缩小，松开切换，保持指针不动按空格能切回并看见焦点轮廓。禁用开关与分段选项显示默认光标 |
| 其他命中区 | 调谐分段选项、图片、文字输入和清空按钮，米偌滑轨和精确读数，雾笺和月落星阶下拉框，重字颜色按钮，文字 PV 操作台的影子树内部。文字输入和数值读数使用文本光标 |
| 保存 | 重字新配置默认为透明。点文字标签关闭后仅保存，重新打开仍关闭 |

### 参数分组

“画面”和 [Folium 参数组](../../src/folia/InspectorGroups.jsx)共用卡片外的粗体标题，效果名只在窗口顶部显示。沿用 Folia 按本地化组名和字段声明顺序分组的规则。未分组的主参数显示为“效果参数”，有内容的附加设置保留“其他选项”。重置按钮放在所属设置入口的全部卡片之后。

- 在独立 Electron 资料中分别用中文常规窗口和英文窄窗口逐项打开 120 个面板。模组与精调入口显示 279 张字段卡和 2 张自绘面板卡。与改动前对照，1,460 个字段的顺序和控件类型一致，未发现横向溢出。自绘面板的内部文案和排版由模组提供。
- 像素奇旅的“背景与外观”有 4 个字段，“舞台参数”有 14 个。查找“不透明度”可在通用画面和模组参数间前后切换，查找“运镜模式”和“环绕速度”分别命中下拉框和滑轨。将画面不透明度调到 99% 后重置效果参数，两张模组卡恢复默认，通用读数保持 99%。
- 花笺在离线模式下没有可展示的附加字段，已去掉空卡。Go Code 的附加选项仍可访问。米偌的“背景与歌词”和花火的“舞台”分别与窗口标题和通用“画面”区分。
- 首轮 200% 缩放时，失重建筑的下拉菜单仍然展开，焦点却回到了外层页面，End 未选中末项。修复后分别让参数框和选项失焦，菜单恢复键盘操作，Home 和 End 均可定位并点击。另测 Esc 收起后 Tab 可移到下一项。长列表底部的分数坐标曾测得 9.00012 像素间距，几何比较允许 0.01 像素误差，字重、行高、样式间距、卡片底色和边框仍精确比较。

## 复测入口

### 窗口取样与复核

首次整轮运行时，隧道远光和黑色电影各出现一次 0，混合方式均为 `screen`。保留首次读数后单独复测，按两种进场顺序，在 4、8、14 秒各记录两组画面，其中 4 秒每组连续测两次。隧道远光 8 次为 223 至 238，黑色电影 8 次为 235 至 242。暗房显影另测 4 次为 198 至 244。

第二轮曾测得调谐 −130、隧道远光 −288、暗房显影 −298。增加色标后发现，异步快照检查可能在首次条件尚未满足时就结束。改为先等待偏好快照，再同步核对画布的内容标识，在测试窗口左上角、取样区外绘制本次颜色的色标。只按色标判断是否已收到目标合成帧，保留原有 3 秒时限。效果断言仍检查窗口的中间区域。色标仅存在于桌面测试。

修正取样后，119 项完整回归通过，没有因色标不符而重取的帧。调谐、隧道远光、黑色电影和暗房显影依次测得 0、225、241 和 198。所有效果中有 90 项在本次测试时刻换色明显（中位数 ≥ 60），4 项较弱（6 至 59），25 项很小（≤ 5）。外层混合与内层声明逐项一致，其中 49 项滤色、2 项正片叠底。上述强弱分组仅描述这一轮默认参数下的采样结果。

### 执行命令

先运行 `npm run build`，在同一份独立构建上依次执行下列入口。桌面用例使用临时资料。

- [背景切换与各效果合成](../../tests/e2e/folia-background.mjs) 用 `node tests/e2e/folia-background.mjs`，可追加样式 ID 限定范围。
- [参数交互与全量控件枚举](../../tests/e2e/folia-controls.mjs) 用 `node tests/e2e/folia-controls.mjs`。全量枚举按默认可见状态读取计算样式，代表性控件另做指针和键盘操作。
- [参数页窄窗布局](../../tests/e2e/studio-layout.mjs) 用 `node tests/e2e/studio-layout.mjs`。[面板动效与恢复默认](../../tests/e2e/studio-motion.mjs) 用 `node tests/e2e/studio-motion.mjs`。
- [参数编辑与保存](../../tests/e2e/studio.mjs) 用 `node tests/e2e/studio.mjs`。[主界面表单](../../tests/e2e/forms.mjs) 从 `node tests/e2e/appearance.mjs --forms` 运行。
