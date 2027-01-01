# LightMusic-Next · AI 协作指南

本文件适用于仓库内的开发、诊断、文档和验证工作。应用名为 **LightMusic（轻音）**。仓库、发行包与旧版 Java 工程的命名见[项目首页](README.md)。

[开发环境](docs/development.md) · [按功能找源码](docs/project-layout.md) · [架构](docs/architecture/architecture.md) · [交互验收](docs/architecture/interaction.md) · [测试与证据](docs/README.md#兼容性与证据)

## 先确定改动边界

1. 读用户目标和当前目录的补充说明。写下能从界面、文件或返回值观察到的完成条件。修缺陷时，先找一个能触发问题的最小输入。
2. 用 `git status --short` 和相关路径的 `git diff` 确认现状。已有改动可能来自用户或同时进行的工作。编辑同一文件前重读附近代码，保留无关改动，避免整文件格式化掩盖功能差异。
3. 沿着「用户动作 → 状态拥有者 → 副作用 → 界面反馈」追踪一次。优先复用同类入口的实现。新增依赖时交代现有工具欠缺的能力、平台覆盖和分发影响。
4. 用用户使用的语言沟通。进度说明已查明的事实、改变方案的原因和剩余验证。只有会改变用户意图或造成不可恢复损失的选择才需要额外确认。

## 中文注释

**所有由项目维护的代码注释一律使用简体中文。** 适用于新增、修改、迁移和生成的代码，包括行尾注释、块注释、JSDoc、样式、模板、测试、工作流、安装脚本和文档中的可执行示例。写入代码的模板在源模板处修改。英文界面文案、测试名称、协议原文和样本数据仍遵守各自的语义。

1. **说明原因和边界。** 优先解释状态归属、单位、顺序、并发、权限、兼容性和失败处理。代码本身已清楚说明的动作无需复述。改行为时同步修订相邻注释。
2. **保留精确标识。** API 名、变量、路径、错误码和标准名可保留原文，周围的解释用中文。保留 SPDX、许可与署名、编译器及检查工具指令、类型标记的语法。指令旁的理由和文档标签后的说明也要用中文。
3. **区分维护边界。** 上游快照、第三方原件及精确匹配上游源码的字符串保持原样。轻音维护的适配器与补丁新增说明用中文。禁止翻译断言输入、正则、选择器或运行时字符串来消除报错。
4. **检查实际差异。** 运行 `npm run check:comments`，按文件和行号逐条复核。检查器只能发现疑似非中文注释，仍要人工检查中英混写、模板内嵌代码、示例及注释与实现是否一致。不要靠添加中文前缀、删掉必要说明或放宽匹配来通过检查。

## 文件归属与依赖方向

先在[源码地图](docs/project-layout.md)查同类实现。按负责的业务和运行环境放置文件，先在功能内聚合，再将确有多个调用方、职责一致的能力提取到共享层。避免把无关功能放进通用工具文件、跨目录互相导入或建立只转发一次的中间层。

| 目录 | 归属与边界 |
| --- | --- |
| `src/shared/`、`src/core/` | 共享契约、配置默认值与可独立验证的规则。不得反向引用主进程、预加载、渲染器或具体服务实现 |
| `src/services/` | 根目录保留跨来源调用入口。数据获取按业务放入子目录，单一平台协议归 `sources/<代号>/`。外部数据先校验再映射，不持有窗口和界面状态 |
| `src/services/workers/`、`src/services/analysis/` | 前者管理后台任务启动和消息边界，后者管理模型、推理及分窗。可复用的分析逻辑不得依赖有启动副作用的入口 |
| `src/main/`、`src/preload/` | 主进程按领域持有会话、权限、文件写入和窗口生命周期。预加载仅暴露必要契约。两端通过显式消息通信 |
| `src/renderer/src/`、`src/folia/` | 页面与专有样式放在 `features/<功能>/`，共享控件归 `ui/`，音频图归 `audio/`。Folia 本地适配与第三方原件分开维护 |
| `tests/`、`scripts/` | 纯逻辑归 `unit/`，跨模块与发行件归 `integration/`，桌面交互归 `e2e/`，真实联网归 `live/`，公共辅助与固定样本分放 `helpers/`、`fixtures/`。构建、校验与交付脚本归 `scripts/` |

- 仓库根目录只放工程入口、配置与公共说明。调试副本、临时脚本、缓存和测试资料分别放到 `.scratch/` 下的独立目录。禁止将本地试验文件放进会随源码递归归档的目录。
- 移动文件前先查静态导入、动态加载、工作线程、测试替身、构建配置、脚本、工作流和文档链接。区分源码路径与运行时路径，保留 [Electron 构建入口](electron.vite.config.ts) 的输出名，核对使用 `import.meta.url` 的调用方。
- 移动完成后搜索旧路径，检查大小写和空目录引用。跨层迁移执行类型检查、lint、单测、构建和文档检查。涉及后台任务时再核对 `out/main/` 实际产物，涉及源码归档时在独立目录验证归档内容。

### 拆分与复用的验收标准

1. **先追踪一次完整操作。** 列出入口、持久状态的唯一写入者、异步边界和出错后的回退。对照现有实现，检查是否已有相同的身份判断、分页、格式化、权限或文件操作。把超大文件中独立变化的职责先分开，保留原有对外入口与数据格式。
2. **按职责判断拆分时机。** 执行 `npm run check:architecture -- --sizes` 盘点达到 500 行的源码与样式，并复查拆分后新增的同规模文件。行数用于找到复查对象。一个文件同时管理多种生命周期、一个函数横跨多个领域、同一条件在多个入口独立维护时，优先提取可单测的规则和有明确资源所有者的模块。数据表、翻译表按检索方式组织。禁止通过压行、机械分段或增加空壳文件降低行数。
3. **依赖指向契约。** `shared` 不依赖 `core`，包括 `import type`、动态类型查询、返回值推导与再导出。业务规则由 `core` 使用共享契约。先把两端需要的数据形状移入 `shared`，旧路径按需兼容导出。无参数命令只在[命令契约](src/shared/command.ts)登记一次。路由和处理器共用[命令分组](src/main/commandGroups.ts)，分组不能替代 IPC 输入校验。渲染器与预加载层不导入主进程或服务实现，进程通信经 [桥接契约](src/shared/bridge.ts) 和 [IPC 处理](src/main/ipc/)。界面及预加载不得经中间模块间接加载 Node.js 文件能力。后台任务入口只在任务进程中启动。
4. **入口只协调必要依赖。** 主进程入口装配服务，分领域注册消息并负责退出清理。校验发送窗口、顶层文档和参数后再启动操作。异步回调写入曲库、缓存或文件前复核请求身份、会话和取消状态。预览后入队前复核影响结果的选项。列表、菜单、复选框与键盘使用同一份可见行和操作资格。
5. **证明合并安全。** 先为重复实现分别覆盖有效、空、失败和边界输入。只有契约、单位、身份和错误处理一致时才共用实现。来源特有的字段、授权状态和分页限制留在适配器。消除循环时将双方需要的契约下移，禁止用延迟导入或类型断言掩盖依赖问题。
6. **提交前对比。** 运行 `npm run check:architecture` 检查层间引用与同步循环。路径拼接、运行时注入、上游别名与外部包的内部依赖需人工追踪。跨模块拆分还应覆盖原入口回归，说明合并了哪些判断、验证了哪些边界、仍有哪些混合职责。

### 本轮大文件拆分与并发回归规范

- **应用入口只装配页面。** [应用入口](src/renderer/src/App.tsx)负责状态、命令和功能页面的装配。标题栏放在[AppHeader](src/renderer/src/features/shell/AppHeader.tsx)，通知和浮层按功能目录维护。标题栏不得直接读取主进程实现，页面动作通过`Shared`、`Send`和显式回调传入。
- **窗口状态只请求一次快照。** [窗口状态交接](src/renderer/src/lib/windowState.ts)统一处理初始快照、推送先后、失败回退和卸载。音频引擎与页面共用同一订阅，迟到快照不能覆盖已收到的推送，卸载后不得写回状态。
- **历史和命令面板分离规则。** [播放历史](src/renderer/src/features/history/)把日期范围、选区动作、报告和渲染拆开。命令面板的注册表、列表资格和反馈分别维护，空列表、无待播条目和筛选编辑必须使用同一份可见行判断。
- **曲库和账号保持单一入口。** [曲库入口](src/renderer/src/features/library/Library.tsx)只编排目录、历史、下载和账号页面。账号卡片的任务、歌单、下一首播放和面板导航由显式参数提供，来源切换不能清除不相关的本地筛选或选区。
- **窗口与换源按资源所有者取消。** [窗口控制器](src/main/windows/playerWindows.ts)只协调角色和实例，[音源切换](src/main/playback/renditions.ts)把候选、预热和接管交给独立模块。回调发布前再次核对窗口实例、队列键、会话和录音，关闭、切歌和重试都要取消旧任务。
- **高并发验收保持原时限。** 先用单元回归覆盖乱序回包、迟到窗口、空列表和预热取消，再运行`npm run build`、`node tests/integration/parallel-suites.mjs <peer>`以及桌面回归。并发超时要区分计算、排队、读写和观察条件，不能只延长截止时间。

### 主进程与实时资源的职责

- **装配入口。** [主进程](src/main/index.ts)决定初始化、连接和停止的顺序。新增命令按[路由](src/main/actions/router.ts)交给领域处理器，消息通道在 [IPC](src/main/ipc/) 校验窗口、主框架和参数。领域模块不导入主进程入口和 IPC 注册器。只注入实际需要的操作或只读视图，禁止用全局上下文代替依赖声明。
- **原生窗口和悬停。** 延迟合并移动与缩放时，区分系统指针、渲染内容命中和拖动捕获。只允许最新边界内的命中确认位置，不能吞掉下一次移动或裁剪同步。关闭后取消待处理任务。运行 [窗口时序测试](tests/unit/windowHintRegions.test.ts) 和 `npm run test:desktop`，覆盖尺寸就位后立即移入、下一帧移入、过渡中移入和正常移出。每轮只移入一次，检查控件可见、可点击和会收起。迷你窗口的稳态测试共用[交接检查](tests/helpers/mini-ready.mjs)，核实主窗口隐藏、原生位置和渲染透明度。测试过渡中移入时需保留竞争时机。
- **窗口所有权。** [窗口控制器](src/main/windows/playerWindows.ts)管理实例、首帧、重建和关闭。延迟回调同时核对角色与实例，旧窗口不得删除同角色的新窗口。托盘与迷你窗口通过同一命令改变设置。退出时先停止新请求，保存成功后才对自有窗口处理卸载阻塞。用 `node tests/e2e/window-handoff.mjs` 和 `node tests/e2e/tray-quit.mjs` 复查。
- **播放所有权。** [播放会话](src/main/playback/session.ts)持有切歌、暂停、失败和取消语义。[音源切换](src/main/playback/renditions.ts)区分当前轨、预备轨、已接管的预备轨和预览。用队列键、会话号和请求标识校验归属，同一曲目也要重测重开、迟到报错、改变音质和手动歌词。关闭时取消待处理任务、探测与重试。
- **录音与交接。** 在[曲库合并](src/main/library/mergeTrack.ts)区分同一录音重扫、核验过的标签编辑和同路径文件替换。检查书签、章节、匹配、音质与播放次数是否应保留。用相同键、相同大小和时间、不同采样指纹验证保存后重开。[预备轨](src/main/playback/preparedRendition.ts)回报音质和接管时均核对当前录音。预热就绪后解码时长仍可能变化，交换音频节点前复查试听边界，旧请求不可停止后发请求。
- **窗口与导出取消。** 原生窗口创建、文档加载与首帧交接分别核对实例。用旧窗口在替换后触发导航、崩溃和关闭的顺序复测。迷你窗口开始移动或缩放即作废旧画面检测，不能等到最终位置落定。导出取消后停止追加，等待中的写入与关闭共用一次释放，测试取消和最后一帧先后到达的两种顺序。
- **设置副作用。** 统一在[设置处理器](src/main/preferences/applySettings.ts)完成确认、快照复核、校验和分发。窗口动作根据归一化后的实际差异执行，多个字段触发同一动作时只执行一次。检查原值回写、无关改动、重置、回退及旧版导入。回归见[会话测试](tests/unit/main-sessions.test.ts)。
- **共用取值和输出路由。** [采样率与位深](src/shared/output.ts)由迁移、设置、渲染和原生输出共同引用。偏好校验不为读取常量而加载设备实现。切换输出或销毁时使旧请求失效，回传 PCM 前复核采集节点、活动路由和会话。用[输出路由回归](tests/unit/outputRoute.test.ts)检查迟到回调，真机独占输出另记。
- **读盘和下载。** 区间与整段 PCM 读取共用[帧读取](src/main/playback/pcmFrames.ts)。按实际返回字节续读，记录帧数、声道数和字节偏移，验证奇数字节短读、末帧、截断和中途取消。只允许复用本次成功传输且文件未变的测量值。更换录音、重试、标签写入替换文件后重新核验，大小相等不能证明内容相同。最终摘要必须覆盖待发布文件的全部字节，下载授权、试听检查和来源标识仍须独立判断。
- **异步任务的身份。** 同一目录可能在往返后再次被选中，旧窗口与新窗口也可能使用相同会话号。先比较任务序号或连接实例，再发布结果或释放当前资源。为后发先到、切回原目标、旧实例迟到清理和退出途中返回各留用例。
- **音频线程。** [处理器入口](src/renderer/src/audio/signal.js)只引用 [worklet](src/renderer/src/audio/worklet/) 的独立计算代码，禁止引入界面、系统接口和动态分块。保留处理器注册名、消息、采样单位和单实例历史。单测与参考测量共用[编译入口](tests/helpers/audio-worklet.ts)，另用生产资源核对采样与真实播放。测试辅助模块避免同目录同名异扩展，以免解析顺序改变实际加载的脚本。

### 大文件与并发任务的边界

- **区分装配和契约。** 渲染端的 `Shared` 与 `Send` 归 [appContract](src/renderer/src/lib/appContract.ts)。功能、共享控件与基础模块不得从 `App.tsx` 反向导入。`ui/`、`lib/`、`audio/` 通过参数或事件接收功能动作，类型也遵守这个方向。新增例外前先在[架构用例](tests/integration/architecture.mjs)说明必要性。
- **把取消交给资源所有者。** 目录摘要、列表、榜单预览、账号分页和设置设备枚举分别管理请求。切换来源、窗口或设置会话后，旧响应不得改写新状态。异步确认后重新核对原快照，关闭与退出时释放订阅。新增回归至少覆盖一次乱序完成和一次中途关闭。
- **列表命令和焦点。** 全局按键订阅按挂载周期释放，通过最新渲染的可见行解析选择。历史列表按当前视图解析行键，失效的选择不能触发重播或删除。定位时先展开所属日期与重播组，再等待虚拟行挂载。输入法组字期间，输入框与全局按键均不得抢占 Esc。回归覆盖 [列表快捷键](tests/e2e/list-shortcuts.mjs)和[历史筛选](tests/e2e/history-filters.mjs)。
- **验证拆分前后的行为。** 先记录每个入口的命令、返回值和副作用顺序。重复曲目按出现位置验证，多选、菜单、快捷键与列表复用同一映射。拆样式保留导入、断点、层叠及相对资源路径，比较展开后的规则次序并实测交互。静态注册表、工作线程与独立资源先核对加载和打包约束。
- **对照冷启动和热启动。** 修改原生运行时或插件清单时先按管线列出所需插件，区分离线转换、硬件输出和系统安装。测试同时覆盖空清单并发启动和复用清单，检查退出码与实际媒体内容。Windows 执行 `node --test tests/integration/gstreamer-startup.mjs`，保留原截止时间和失败信息。

- **按风险复核大文件。** 对照状态写入者、请求和订阅寿命、真实调用边界及重复片段逐项记录结论。拆分时保留公开契约并核对新模块的反向依赖。保留时说明合在一起的原因，以及出现何种变化时应再分离。并行改动分开核对工作区和独立副本，原入口行数不能当成删除的代码量。
- **共享状态明确归属。** [窗口状态通道](src/main/ipc/stateChannel.ts)在窗口首次请求后建立队列基线，重载时清除，发送前核对窗口和渲染内容。相同命令在路由和处理器共用[命令分组](src/main/commandGroups.ts)，保留单独的 IPC 输入校验。音频服务直接访问[媒体流](src/renderer/src/audio/videoStream.ts)与[进度存储](src/renderer/src/lib/downloadProgress.ts)，界面订阅留在功能模块。
- **分开读入和写入。** 旧库读取、统计和确认归[导入预览](src/main/library/legacyPreview.ts)。确认后按当前标识复查冲突，再同步执行备份、合并、保存和失败回退。目录追加区分有序重复、补页重试和榜期变化。音源适配器只引用来源契约与通用读写模块，不从聚合入口反向取得实现。新增音源同步补齐[按来源编号登记的离线搜索样本](tests/unit/providers.test.ts)，复测目录、适配器与下载资格的对应关系。
- **验证样式和交互。** 共用外层导入入口，按组件和布局职责拆分。静态样式依赖使用独占一行的相对路径 `@import`。除循环和缺失依赖检查外，还应比对按顺序展开的规则。共享样式同时被内嵌面板加载时，检查[缓存输入](scripts/folia.mjs)是否覆盖传递导入的样式及新拆出的脚本，验证子文件修改后缓存失效。自动化悬停对准接收事件的控件，按可见封面或行测量实际位置，禁止强制点击穿过遮挡层。只导出辅助函数的测试文件通过其运行入口执行。
- **复测滚动区与原生控件。** 依据 [listInsets](src/renderer/src/ui/listInsets.ts) 计算回顶和停靠区占位。缩窗、拖动和缩放后用实际坐标检查光标、选区和拖柄能否操作，尤其检查最小行高与悬浮按钮无法上下排开的情况。连续测量相邻控件前，核实前一项已结束尺寸过渡，保留各自的动画帧、焦点、时限和误差断言。
- **分清回归与压力测试。** 多份代码分别验证时，依次运行共用磁盘和编解码器的全量套件，记录每次的版本与负载。另做高并发验证时保留原始时限、输入和失败数据。出现超时先区分计算、读写、排队和观察条件，补测实际结果。单独复测通过不等于原负载已通过。
- **区分预留与显示。** 下载前按实际目录检查空间，发布且清理完成后立即交还下载槽位。容量显示复用[曲库](src/main/library/library.ts)的请求版本，后发先到、切走又切回或退出时不能回填旧值。用[下载中心测试](tests/unit/download-center.test.ts)挂起容量查询，分别核验文件内容、队列和剩余空间。用[队列通知](tests/helpers/download-idle.ts)等待释放，原时限内同时核验任务结果。并发报告分列系统负载和失败阶段，系统采样不能代替单项计时。
- **复现双份全量与桌面并发。** 准备两个独立且可信的项目副本及依赖。先在主副本完成 `npm run build`，再运行 `node tests/integration/parallel-suites.mjs ../LightMusic-Next-peer`，最后一个参数换成第二份代码的目录。禁止边编译边读取同一份产物。记录两份版本、测试总数、进程时间段、目标用例重叠数与失败阶段。用队列真实完成通知和原时限核对最终状态、来源和落盘内容。区分合成数据、真实磁盘和远端接口结果。
- **窗口测量。** 涉及原生窗口扩展时，单独验证指针移入、移出、失焦和键盘接管。量取布局前确认交互仍有效，不能用重复点击维持面板。分数缩放下比较同一帧的实际边界，避免按取整坐标判定选中标记对齐。
- **区分编辑焦点和指针边界。** 迷你窗口测试先用 [交接检查](tests/helpers/mini-ready.mjs)确定主窗口已隐藏，再确认编辑框已聚焦且完成入场。指针移出窗口时保留仍聚焦的无效草稿提示。通过 [表单回归](tests/e2e/forms.mjs)检查真实输入、离开事件、提示文字及无障碍关联。
- **按实际格式选择解码路径。** [歌词视频音频](src/main/playback/movieAudio.ts)只直读头部、长度、通道和采样率全部吻合的标准 PCM。带附加块的输入走原解码器。对照解码后的字节与起点，核对截断、取消和旧文件保留。用 [队列完成通知](tests/helpers/download-idle.ts)观察下载槽位回收，保留阶段时限及最终内容断言。
- **并发回归按实际产物验收。** 编码器启动前和发布前分别核对会话，进度监视覆盖每路输出。用 [VP9 并发回归](tests/integration/vp9-startup.mjs) 在 Windows 上执行 `node tests/integration/vp9-startup.mjs 8`，依据机器容量复测原失败负载。记录并发数、超时、失败数及耗时范围，核对解码后的音视频长度、透明度和取消时旧文件不变。用 `node tests/e2e/lyric-movie.mjs` 检查实际导出。

### 第九轮大文件拆分边界

- **扩展命令。** [extendedCommands](src/renderer/src/features/commands/extendedCommands.ts) 只负责解析态命令和公开入口。队列状态集中在 [queueCommands](src/renderer/src/features/commands/queueCommands.ts)，列表选区和排序集中在 [listCommands](src/renderer/src/features/commands/listCommands.ts)，两者通过 [commandGroups](src/renderer/src/features/commands/commandGroups.ts) 接收显式上下文。命令面板、快捷键和菜单必须复用同一份可见行资格，禁止在页面组件中重新判断待播数量、筛选状态或选区范围。
- **主进程装配。** [index.ts](src/main/index.ts) 仅连接服务和注册领域入口。[appLifecycle](src/main/lifecycle/appLifecycle.ts) 负责单实例、唤醒和启动顺序，[serviceShutdown](src/main/lifecycle/serviceShutdown.ts) 负责退出释放。新增退出资源时先确定资源所有者，释放函数必须可重复调用，迟到的窗口和任务回调不能重新启动已停止的服务。
- **账号卡片。** [AccountItems](src/renderer/src/features/accounts/AccountItems.tsx) 负责行和卡片渲染，[accountItemModel](src/renderer/src/features/accounts/accountItemModel.ts) 负责曲目映射、资源键和动作资格。视频行、受限行、添加模式和云端喜欢状态必须通过同一能力模型计算，按钮、菜单和快捷操作不得各自维护条件。
- **目录发现。** [Discover](src/renderer/src/features/catalogue/Discover.tsx) 只组织视图和滚动锚点，[discoverModel](src/renderer/src/features/catalogue/discoverModel.ts) 负责摘要、末页和补页状态。目录请求必须沿用 [useCatalogueSession](src/renderer/src/features/catalogue/useCatalogueSession.ts) 的访问序号，后发先到、切换来源和返回详情时均不得写回旧结果。
- **拆分后的验证。** 每个新模型至少覆盖有效、空数据、受限或失败和迟到回包。先运行对应的单测，再运行 `npm run typecheck`、`npm run check:comments`、`npm run check:architecture -- --sizes`、`npm run lint`、`npm run build`。并发任务要在独立副本中复测，报告同时记录代码版本、测试总数、超时阶段和实际落盘结果。

### 第十轮大文件拆分边界

- **应用外壳。** [App.tsx](src/renderer/src/App.tsx) 只连接窗口、播放和页面动作。[AppPanelLayer](src/renderer/src/features/shell/AppPanelLayer.tsx) 负责全屏面板分派，[appPanelModel](src/renderer/src/features/shell/appPanelModel.ts) 负责曲谱编号、工具集合和设置面板键。面板层只能通过显式 props 接收状态与动作，不能读取主进程或服务实现。
- **窗口协议。** [islandProtocol](src/main/windows/islandProtocol.ts) 集中音乐岛角色、平台、动作和数值范围校验。[island.ts](src/main/windows/island.ts) 继续拥有窗口生命周期和状态机。新增窗口消息先在纯协议函数验证，再进入窗口或状态资源，禁止让渲染输入直接改变窗口位置和播放时间。
- **音频运行时。** [runtimeContract](src/renderer/src/audio/htdemucs/runtimeContract.ts) 负责模型清单、分轨选择和 `shader-f16` 能力校验。[runtime.ts](src/renderer/src/audio/htdemucs/runtime.ts) 保留计算图和公开导出。设备能力检查不得依赖界面或主进程，模型参数必须在分配 GPU 缓冲区前拒绝无效输入。
- **账号请求。** [accountRequestModel](src/renderer/src/features/accounts/accountRequestModel.ts) 统一任务分类、来源与修订号身份、续页凭据和写操作判断。[useAccountBrowser](src/renderer/src/features/accounts/useAccountBrowser.ts) 持有请求生命周期和界面状态，[accountRequest](src/main/integrations/accountRequest.ts) 只负责主进程协议校验。续页凭据只允许 page 大于 1 的 feed 请求携带，旧账号回包必须同时匹配来源、修订号和 active 阶段。
- **窗口所有权边界。** [playerWindows](src/main/windows/playerWindows.ts) 继续作为窗口实例所有者。若新模块只转发一次调用、不能独立验证资源生命周期，则保留原入口并在报告中写明理由。窗口协议拆分必须覆盖错误参数、迟到消息、关闭中回调和角色替换。
- **本轮验证。** 新模型至少覆盖有效、空数据、非法输入和旧会话回包。运行定向单测、类型检查、注释检查、架构检查、Lint、构建和双副本全量回归。并发报告同时记录系统短时饱和样本，不能把系统采样当成单项失败，也不能用单项通过替代重叠负载验收。

### 第十一轮大文件拆分边界

- **主进程装配。** [主窗口绑定](src/main/ipc/mainWindow.ts)只提供主窗口读取和可信发送者解析。[index.ts](src/main/index.ts)继续拥有服务连接、初始化顺序和退出清理。新增绑定不得持有窗口实例生命周期，也不得让领域模块反向导入 IPC 注册器。
- **窗口所有权。** [windowOwnership](src/main/windows/windowOwnership.ts)只做角色、实例和发布资格判断。[playerWindows](src/main/windows/playerWindows.ts)继续拥有创建、首帧、重建、关闭和角色替换。迟到回调发布前必须同时核对角色和当前实例，不能用只转发一次的控制器掩盖资源归属。
- **播放工具。** [playbackToolsModel](src/renderer/src/features/player/playbackToolsModel.ts)集中字幕对齐等纯计算，[PlaybackTools](src/renderer/src/features/player/PlaybackTools.tsx)只组合控件和显式动作。空歌词、非法偏移和有效时间轴要在纯模型中分别验证，模型不能引用主进程或服务实现。
- **曲库入口。** [libraryViewModel](src/renderer/src/features/library/libraryViewModel.ts)维护内容类名、列布局和记忆导航的归一化，[Library](src/renderer/src/features/library/Library.tsx)只编排目录、历史、下载和账号面板。切换入口时使用同一导航键，不能在 JSX 分支重复读写持久状态。
- **受控并发验收。** 双副本全量回归可以为每套 Vitest 设置 `--maxWorkers=2` 以避免宿主机长期饱和，但必须保留两套全量和桌面回归的实际重叠、原有截止时间和阶段计时。先记录默认并发的失败与负载，再用受控并发复测，不得通过延长超时、跳过断言或模拟结果消除问题。报告要分别列出两份代码版本、文件数、测试数、桌面场景、重叠用例和系统采样。

### 第十二轮大文件拆分边界

- **歌词滚动。** [阅读器](src/renderer/src/features/lyrics/lyrics.tsx)持有阅读和菜单状态。[滚动与重排](src/renderer/src/features/lyrics/useLyricScroll.ts)按实际挂载节点、会话和解码器清理动画、跳转监听与测量。手动阅读、换源、同句跳转和字体迟到都要回归。行内补偿在动画结束与清理回调之间仍须保持末帧。菜单、行时间和实际跳转共用[同一秒偏移](src/renderer/src/features/lyrics/lyricsModel.ts)。
- **当前录音。** `current` 是队列项的键，通过[共享模型](src/shared/model.ts)的 `active` 取得曲目。标题栏和歌词面板都要复测队列键与曲目 ID 不同的情况。用 `node tests/e2e/appearance.mjs --lyrics` 检查混合时间轴、全文阅读和焦点归还。
- **目录发现。** [发现模型](src/renderer/src/features/catalogue/discoverModel.ts)一次筛选标签或资料行，空状态、末页与资料面板共用结果。[卡片](src/renderer/src/features/catalogue/DiscoverTiles.tsx)按资源键读取收藏状态，菜单和按钮共用操作。分页和补页继续由目录会话维护。
- **下载选择。** [下载选区](src/renderer/src/features/library/useDownloadSelection.ts)持有锚点、待聚焦任务与键盘操作。滚动前和虚拟行挂载后用[可见行判断](src/renderer/src/features/library/downloadListInteractionModel.ts)复核索引、任务标识和折叠状态。除显式整组或全选外，区间不能把折叠标题当作任务。
- **换源与预览。** [选择器](src/main/playback/renditionPicker.ts)统一检测和确认的菜单身份。媒体注册和换源共用[回调契约](src/main/playback/mediaCallbacks.ts)，禁止用注册函数参数序号推导业务类型。预览只回报探测结果。[回写](src/main/playback/renditionProtocol.ts)须验证会话、当前解码器及录音，即使原地换源后曲目和会话号均未改变。复测旧解码器迟到、关闭中回包和预备轨接管。
- **并行修改的验证。** 同一文件包含多份任务时，核对依赖变更和每个差异片段。独立副本记录基线提交和实际源码摘要，另列工作区盘点。原有回归通过不能替代对合并版本的复查。

### 第十三轮大文件拆分边界

- **装配和刷新。** [主进程入口](src/main/index.ts)决定创建与停止顺序。[命令装配](src/main/assembly/commands.ts)连接处理器，[媒体装配](src/main/assembly/media.ts)按当前会话、任务和隐私配置判断访问权限。领域模块不得反向加载装配或命令路由。[播放刷新](src/main/lifecycle/playerRefresh.ts)统一同步队列、定时器和预热。原生回调触发退出后禁止继续发布、预热或安排写盘。
- **账号和登录窗口。** [账号会话](src/main/integrations/sourceAccounts.ts)保管凭据、修订号、操作锁和窗口实例。整页读取、曲目动作与账号写入只接收已核实的上下文，异步操作完成前保留锁。覆盖旧窗口迟到关闭、同来源重登、换号和退出后重开。
- **播放和下载命令。** [路由](src/main/actions/router.ts)通过[播放请求](src/main/playback/requestIdentity.ts)区分同一会话内的先后操作。目录、关联视频和已完成文件在写入曲库前复核请求。下载查询不能取消播放。批量确认返回后按原任务对象及资格复核，选择文件夹后复核原窗口。
- **音乐岛。** [窗口](src/main/windows/island.ts)持有实例与布局，[播放连接](src/main/windows/islandPlayback.ts)持有来源和连接版本。先作废旧连接再关闭，迟到的时钟、状态和作者跳转不得发送。按窗口分别记录请求边界与系统回报，移动和校正后检查实例。用 [连接测试](tests/unit/island-playback.test.ts)和[边界测试](tests/unit/island-bounds.test.ts)覆盖重入和分数缩放。
- **可裁剪音源。** 公共逻辑通过[音源契约](src/services/sources/contract.ts)和[已安装来源](src/services/sources/registry.ts)分派，不直接引用某个来源目录。适配器直接引用通用读写和目录规则。变更能力后运行 `npm run test:source-modules`，在真实缺目录的副本中核验单源、多源和全部移除，区分未安装、编号非法和空结果。
- **队列样式。** [队列样式入口](src/renderer/src/features/player/queue.css)先加载控件再加载布局覆盖。改动时核对展开的规则顺序，比较生产样式前统一换行，分开记录字符与字节差异。用 [窗口尺寸回归](tests/e2e/viewport-layout.mjs)和[列表快捷键](tests/e2e/list-shortcuts.mjs)检查抽屉及整页的首行、焦点和按钮。

### 第十四轮大文件拆分边界

- **区分提示的触发方式。** [提示框](src/renderer/src/ui/Tooltip.tsx)按悬停、键盘焦点和输入校验决定关闭时机。原生窗口还原时可能补发指针离开事件，只撤销悬停提示。在[跨屏回归](tests/e2e/tooltip-displays.mjs)中对同一控件复测两种触发方式，确认键盘提示仍属原控件、无关闭重开且可用 Esc 退出。
- **播放页面和通知。** [播放页布局](src/renderer/src/features/shell/playerPageModel.ts)决定视频、封面浏览、动效、侧栏和窄窗歌词的互斥关系。[页面切换](src/renderer/src/features/shell/usePlayerPage.ts)统一上报主窗口状态，面板与标题栏从同一份 `Shared` 读偏好和语言。订阅详情请求不能等到首次渲染完成才建立。[通知](src/renderer/src/features/shell/AppNotifications.tsx)按当前消息决定停靠、退场和收藏提示的优先级。
- **账号动作。** 行内按钮和[菜单](src/renderer/src/features/accounts/AccountItemMenu.tsx)共用[账号行模型](src/renderer/src/features/accounts/accountItemModel.ts)的资格和标签。区分批量操作上限与从当前行连续播放的目录上限，两者由[账号契约](src/shared/sourceAccounts.ts)分别声明。保留队列重复位置，单独检查播放、下载和云端编辑资格。
- **音频运行时。** [模型契约](src/renderer/src/audio/htdemucs/runtimeContract.ts)按当前视图解包并校验分轨和张量范围。[建图](src/renderer/src/audio/htdemucs/runtimeGraph.ts)分配资源时立即登记，运行时分别回收驻留缓冲与单次执行的查询和回读缓冲。验证同步抛错、设备拒绝、提交失败、回读失败、重复释放和工作线程关闭。用实际模型记录最终计算后端。
- **媒体和换源。** 换源与探测只引用[读流](src/main/playback/playbackStream.ts)，禁止反向加载媒体协议入口。节拍分析收到响应后复核在线许可、任务和录音，已失效时释放响应体。缓存和本地文件共用[字节范围](src/main/playback/mediaRange.ts)计算，分别测试无效范围的处理。[换源身份](src/main/playback/requestIdentity.ts)同时检查会话、队列键和原录音对象，预热就绪和正式接管之间也要复查。
- **下载管理。** [中心动作](src/main/downloads/downloadCenterActions.ts)解释选区和操作，异步确认后复核任务实例和资格。[调度器](src/main/downloads/downloads.ts)拥有下载槽位、暂停和唤醒。定时批次写完所有开始时间后再唤醒一次，验证关闭后操作及同编号重试不会中止后发任务。

### 第十五轮大文件拆分边界

- **网易云账号按访问分开游标。** [只读栏目](src/services/sources/nc/accountFeed.ts)不承担登录或写操作。[按时间翻页](src/services/sources/nc/accountTimeline.ts)同时核对会话信号、用户、栏目和本次请求。首页重开立即作废旧访问，续页成功后再截断后续游标。用[时间分页测试](tests/unit/nc-account-timeline.test.ts)验证乱序、末页变化、失败重试、换号和取消。
- **账号回包与命令分开。** 路由页和列表类型归[分页数据](src/renderer/src/features/accounts/pages.ts)，纯规则不从 React 钩子导入类型。[回包处理](src/renderer/src/features/accounts/accountReplies.ts)核对来源、修订号、活动状态及相邻页后才交付列表和凭据。写入成功后读回失败只提示刷新，不自动重复提交。批量操作与从当前行播放按[账号曲目动作](src/renderer/src/features/accounts/accountTrackCommands.ts)各自的上限和媒体类型取行。
- **播放工具绑定会话。** 面板、字幕设置和命令面板用[同一入口](src/renderer/src/features/player/playbackToolsModel.ts)绑定会话，视频和画中画直接引用[字幕叠层](src/renderer/src/features/player/CaptionOverlay.tsx)。章节按钮按[实际章节边界](src/shared/playbackTools.ts)同时核对 A、B 两点。用 `node tests/e2e/appearance.mjs --media-tools` 验证同起点的局部循环、整章循环和清除。
- **音乐岛的计时与焦点。** [窗口交互](src/renderer/src/features/island/useIslandSurface.ts)按实际显示的音量管理提示。静音状态下仅改变保存音量，不得取消退场。[位置反馈](src/renderer/src/features/island/IslandFeedback.tsx)分别处理常驻和临时消息，到期时等指针和焦点都离开再收起。[桌面回归](tests/e2e/island-lyrics.mjs)同时检查保存值和提示消失。
- **播放会话先判定再释放。** [播放会话](src/main/playback/session.ts)在取消淡出前按原状态决定独占端点能否复用。[播放控制](src/main/playback/sessionTransport.ts)持有直播确认和停止等待，关闭、打断、重开都释放旧任务。改变定时计划前检查当前意图、会话、录音和原计划，命令失败不得继续切歌。用[播放归属测试](tests/unit/playback-ownership.test.ts)复查同会话二次停止、淡出途中切歌和迟到确认。

### Folia、哔哩哔哩账号、曲库整理与窗口

- **舞台刷新。** [舞台](src/folia/stage.jsx)持有沙箱端口，按实例装配[模组](src/folia/stageModules.js)与[播放时钟](src/folia/stageClock.ts)。对照会话和曲目标识决定是否复用歌词、字幕，发送端更换端口时重新交付。预览回绕、暂停、降帧切换和绘制中卸载都要复测，不能留下旧帧或重复循环。
- **连接面板。** [Folia AI 请求](src/renderer/src/features/lyrics/foliaAiRequests.ts)分别核对操作标识和状态查询版本。面板被设置窗口覆盖时保留原草稿，返回前台后重读连接状态。空闲不能证明操作没有被替换。覆盖取消后立即重试、新操作先结束、迟到用量和面板卸载，关闭时只取消联网任务。
- **私有栏目。** 哔哩哔哩多入口共用的[站内查询](src/services/integrations/biliQuery.ts)直接依赖远端读取，不从跨平台搜索模块取得协议。[动态和历史](src/services/sources/bi/accountActivity.ts)分别按账号、连接和请求保管游标。失败可重试，迟到的旧请求不得恢复旧游标。[音频收藏](src/services/sources/bi/accountAudio.ts)区分浏览和同步，逐夹确认成员是否齐全。用缺失成员、重复末页、目录总数变化和取消验证不完整结果不能替换已有集合。
- **曲库整理。** [整理面板](src/renderer/src/features/library/MusicCarePanel.tsx)使用[当前可见组](src/renderer/src/features/library/musicCareModel.ts)处理鼠标、全选、反选和键盘扩选。切换分栏时让[读请求](src/renderer/src/features/library/useMusicCareResults.ts)失效。批量上限与资料字段由[本地曲库契约](src/shared/localLibrary.ts)定义，界面入口与主进程校验同步验证。
- **原生窗口。** 路由与窗口控制器共用[窗口命令分组](src/main/commandGroups.ts)。[主窗口动作](src/main/windows/playerWindowActions.ts)在唤起、异步确认和原生调用后复核实例及相关会话。[首帧](src/main/windows/playerDocument.ts)完成前台查询后重查角色。[退出兜底](src/main/windows/playerExit.ts)只在保存成功后启动一次，重复通知不得延长截止时间或接管外部窗口。

### 命令、启动适配与通知时序

- **先验命令，再取得资源。** [校验入口](src/main/commands.ts)按原顺序组合[曲库](src/main/commandSchemas/library.ts)和[Folia](src/main/commandSchemas/folia.ts)的协议，领域校验只读[公共字段](src/main/commandSchemas/fields.ts)与共享契约，不能加载处理器或窗口。合并校验前分别核对空串、未知字段、批次上限、可选值和错误输入。队列稀疏数组快检与发送者检查独立保留。
- **启动适配按资源拆分。** [舞台入口](src/folia/visualizerStartup.mjs)按上游路径分派。[PIXI](src/folia/pixiStartup.mjs)保留精度探测与链接释放顺序，[月面](src/folia/moonfallStartup.mjs)只复用确定性像素。改写前验证[唯一锚点](src/folia/visualizerPatch.mjs)，用实际上游文件核对输出、绝对导入和缓存输入，另测锚点缺失与重复。
- **日期、帮助和托盘。** [日期网格](src/renderer/src/features/annual/calendarGrid.ts)统一键盘和按钮跨度，区分点选倒序与手填倒序。[弹窗布局](src/renderer/src/features/annual/useDatePickerLayout.ts)管理定位、断点和焦点归还。重排[设置说明](src/renderer/src/features/settings/settingHelp.ts)时按键比对两种语言与顺序，重排[托盘样式](src/renderer/src/features/tray/tray.css)时比对展开后的规则。用 `node tests/e2e/appearance.mjs --tray-ui` 运行托盘验收。
- **动画和异步交接。** [歌词通知](src/renderer/src/features/lyrics/FoliaNotice.tsx)的计时器只关闭创建它的那次通知。[通知回归](tests/e2e/folia-notice.mjs)先按真实时间核对滑入、暂停、恢复与完整退场，再用真实过渡的中间帧复查反向连续性。旧节点移除后验证新实例和倒计时，不能假设 IPC 在某一帧内返回，也不能以放宽时限替代时序测试。

### Folia 帮助与界面检查

- **区分内置控件和模组。** [内置说明](src/folia/builtinHelp.js)按原顺序组合[各领域数据](src/folia/help/)，每行同时维护标题别名和中英文。模组按声明的标题另建索引。[标题索引](src/folia/help/titleIndex.js)优先匹配原文，大小写折叠后指向不同行时保留歧义。禁止在同一来源重复登记相同标题。保留场景专有说明、动态范围和缺省提示的优先级。变更后运行[别名回归](tests/unit/builtin-help.test.ts)及 `node tests/e2e/folia-help.mjs`，再加 `--english` 复测。
- **区分规则与项目装配。** [界面规则](scripts/lint/ui.config.mjs)由 ESLint 项目入口和 JSX 样本直接共用。涉及类型语法或项目配置发现时，在[集成验证](tests/integration/eslint-config.mjs)使用默认入口。排查冷启动时分别记录 ESLint 导入、配置发现、首次检查和复用耗时，同时保留原时限、完整项目 lint 和并发回归。

### 持续负载与构建边界

- **把高负载与空闲复测分开。** [并发入口](tests/integration/parallel-suites.mjs)保留每套的原时限，分别记录工作进程数、重叠用例、整机采样和连续负载的维持方式。窗口启动分开记录 Electron 首窗、主窗口角色与页头可见，后两者共用原有预算。不得用已创建窗口代替可用界面。出错后先取消本用例的任务，防止迟到请求跨用例写入。
- **区分临时平面和最终文件。** [VP9](src/main/playback/vp9.ts)的颜色和透明度平面在私有目录内独占创建，两路均结束后再清理。最终 [WebM 写入](src/services/media/webmWriter.ts)要覆盖跨缓冲回填与短写，在发布前排空缓冲并同步，核验解码长度、透明度和旧文件。下载的[格式与摘要](src/main/downloads/downloadInspection.ts)读取同一份最终文件，失败或取消不能发布部分校验结果。
- **沙箱和冷启动。** [共用窗口事件](src/preload/windowHints.ts)随各预加载入口独立内联，核对打包后没有引用其他本地分块。修改 [ESLint 预编译](scripts/lint/typescript.mjs)时，执行 `node --test tests/integration/eslint-cache.mjs` 对照原包，保留未命中时的完整规则。分别报告依赖安装期的生成、全新进程默认入口的配置发现和首次类型检查。不可在被测入口前先导入 TypeScript 插件。

### 账号、目录、队列和后台任务

- **分清访问和分页。** 账号替换列表、续页、确认框与状态查询按[账号访问](src/renderer/src/features/accounts/accountVisit.ts)的有效期分别验证。检查续页期间的确认、重复进入相同栏目、账号切换和卸载。目录首屏、翻页、补页共用[目录分页](src/renderer/src/features/catalogue/cataloguePaging.ts)的访问序号。补旧页只消除对应来源和页码的缺口，不得改写后续页确认的末页。
- **按出现位置选择和排序。** 菜单、快捷键与拖动共用[队列选择](src/renderer/src/features/player/queueSelection.ts)。逐项核对同一歌曲多次入队、过滤后保留隐藏选项、失效锚点、播放优先级和撤销。用 [列表回归](tests/e2e/list-shortcuts.mjs)区分行焦点和容器代理焦点，操作前检查真正接收按键的节点。菜单遇到滚动时对照[原滚动链和底部位置](src/renderer/src/ui/menuScroll.ts)，区分视口扩大后的自动调整与主动滚动，复测分数缩放下工具栏过渡期间的 Shift+F10。
- **按生命周期装配。** [启动](src/main/lifecycle/startupMedia.ts)、[系统事件](src/main/lifecycle/sessionEvents.ts)与[退出](src/main/lifecycle/shutdown.ts)不依赖消息注册器。[发送方校验](src/main/ipc/mainWindow.ts)在异步选择前后均检查。曲库扫描和转换直接调用[本地转换模块](src/main/playback/localConversion.ts)，避免经播放协议入口加载其余服务。后台任务只接受一次有效终态，测试无结果退出、无效消息、取消和迟到回调。
- **把超时计在等待的资源上。** [下载传输](src/main/downloads/downloadTransfer.ts)的网络空闲计时不包含本地断点、磁盘背压和主动限速。测试本地等待超过阈值、远端真实停顿、响应截断和中途取消，不能只加大时限。重新关联或导出先复核[下载任务](src/main/downloads/downloadLinks.ts)或[导出实例](src/main/playback/movieExport.ts)，同时覆盖同名目标、重复取消与退出。文件大小相同仍要验证已有摘要。
- **检查原生回调能否重入。** [窗口切换](src/main/windows/playerSwitch.ts)在安装首帧计时器之前也可能被中断。移动、显示或隐藏窗口后核对交接是否仍有效。用[受控时序](tests/unit/player-switch-interrupt.test.ts)与[桌面交接](tests/e2e/window-handoff.mjs)核对位移和最终透明度。缩窗后重新定位阅读区，再测试工具栏操作，单次悬停的首次命中与退出另行验证。

## 从正确的层开始

| 任务 | 修改入口 | 交付前验证 |
| --- | --- | --- |
| 页面、弹层和控件 | [功能界面](src/renderer/src/features/) · [共享控件](src/renderer/src/ui/) | 中英文、键盘焦点、关闭后焦点归还、窄窗口、无数据和加载失败 |
| 设置与命令 | [共享模型](src/shared/model.ts)和[命令类型](src/shared/command.ts) → [预加载](src/preload/index.ts) → [命令校验](src/main/commands.ts) → [命令路由](src/main/actions/router.ts)与[设置应用](src/main/preferences/applySettings.ts) | 旧配置缺字段、非法值、保存重启、恢复默认和帮助文案 |
| 播放与输出 | [播放会话](src/main/playback/) · [音频图](src/renderer/src/audio/) · [队列](src/core/queue.ts) | 切歌时忽略前一会话、拖动不跳回、暂停不计时、设备回退可见 |
| 曲库与迁移 | [曲库写入](src/main/library/) · [旧版读取](src/core/legacy.ts) | 临时资料目录内验证导入、重复导入、取消、重启和恢复 |
| 音源、歌词和下载 | [来源模块](src/services/sources/) · [媒体策略](src/services/media/mediaPolicy.ts) · [取词](src/services/lyrics/) | 空结果、登录限制、试听、失败取消、来源身份和下载资格 |
| 统计与派生视图 | [纯计算](src/core/) · [听歌统计](src/core/listening.ts) | 时区、周起点、跨年与闰日、重复事件、时钟停顿、清空记录和禁用历史 |

### 数据与权限

- 渲染进程只调用预加载显式暴露的能力。新增 IPC 同时检查发送窗口、主框架、参数类型和大小。由主进程确定可写位置。弹窗取消时不写文件。
- 远端数据、文件元数据、歌词和脚本输出均按不可信输入处理。保留请求超时、取消与来源校验。签名地址、凭据和本机绝对路径不进入提交、截图或错误摘要。
- 目录可见、允许收听、允许下载是不同条件。遵守来源返回的限制。只有收到可验证的媒体数据才能报告播放成功。详见[来源接入](docs/architecture/source-modules.md)。
- 用户资料与临时测试数据分开。Electron 回归使用独立的 `LIGHTMUSIC_PROFILE`。清理时只移除本次创建的临时目录。保留用户的音乐、下载、LX 脚本、备份及系统音量。
- 变更持久字段时明确默认值、旧数据读取、保留周期和删除入口。对导出文件列出包含与遗漏的内容。缺少时间戳时不要根据队列顺序补造日期。

### 图标设计规范

**默认使用线性图标。面性图标用于直接播放、播放控制组内的切歌键，以及已收藏、已星标、已置顶的状态标记。** 菜单与命令面板中的动作保留线性。所有横向和纵向三点按钮均用等距实心圆，独立三点复用 `more`，复合图标保留主体轮廓。先按[图标层级与状态](docs/architecture/interaction.md#图标层级与状态)判断角色，再核对主窗口、迷你窗口、弹层、导航、菜单、命令面板与设置预览。

1. **先核对功能，再选图标。** 对照实际行为，确认操作对象、动作、作用范围和结果。只有功能完全相同才可复用同一图标键。例如歌单、收藏和播放队列的「反选当前列表」都用 `invertSelection`，无需按页面复制 SVG 或注册别名。同一动作沿用一致的提示和快捷键。
2. **功能有差异就用不同图形。** 先查[图标库](resources/icon/)和[静态图标分组](src/renderer/src/ui/icons/)，再核对 [Controls.tsx](src/renderer/src/ui/Controls.tsx) 中的 `art` 映射。找不到语义匹配的图标时自行绘制。相近功能可共用主体轮廓，用清晰的结构或动作符号区分。例如「移出歌单」用列表与减号，「删除本地文件」用文件与垃圾桶。禁止借用近义图标占位，或只改颜色、大小、文案和文件名来区分功能。
3. **按角色绘制。** 使用 `viewBox="0 0 24 24"`。线性图标用 `fill="none"`、`stroke="currentColor"`、1.8 基准线宽及圆形端点和转角。面性播放组复用 `previousSolid`、`PlaybackToggleIcon`、`nextSolid`，按钮已有圆底时图形不再带外圈。线面两版保持朝向、重心与外轮廓一致。填充使用 `currentColor`，复合状态图形只填充表达状态的部分。悬停、按压和禁用保留原图形。禁止用渐变、阴影、贴图或 Emoji 绘制图标。
4. **统一接入。** 新操作图标按功能用小驼峰命名，放入 [resources/icon/action/](resources/icon/action/)，在 [icons](src/renderer/src/ui/icons/) 的播放、曲库、歌词或界面分组按 `?inline` 静态导出。每个键和文件仅登记一次，各分组由 `Controls.tsx` 合并到 `art`，通过 `Icon` 或共享控件的 `icon` 属性使用。纯图标按钮提供可访问名称。动作改变时同步更新图形、提示和可访问名称。状态型切换按钮用 `aria-pressed` 表达状态，选中与禁用不能只靠颜色。
5. **交付前验收。** 新增、修改或重新分配图标后运行 `npm run test:icons`。在 16 px、24 px 和实际显示尺寸下检查裁切、粘连和辨识度，核对深浅主题、自定义背景及交互状态。把相近操作并排看，隐藏文字后仍应能区分。自动测试检查渲染和重复图形，功能是否匹配还需逐项核对。

### 用户界面设计与验收

**先找同类界面，再决定怎样布局。** 每次新增或改版都先选出实际可打开的参照入口，列出能直接复用的页面结构、组件、交互和确需保留的差异。按用户要完成的任务、信息层级和呈现方式归类。功能名称不同、数据来源不同，仍可使用同一种界面。优先修复共享实现，再核对所有使用它的入口。

| 界面 | 复用与设计要求 |
| --- | --- |
| 列表、目录、详情、设置 | 对照最近的同类页面，沿用标题层级、内容宽度、工具栏顺序、筛选位置、行高、滚动区和空态。区分页面、分组、单项操作。主要操作靠近作用对象，同一范围只突出一个首要动作。 |
| 上层浮窗、编辑器、确认框 | 先与同等复杂度的现有浮窗并排对照。复用 [Layer、对话框焦点](src/renderer/src/ui/Popups.tsx)、[弹层表面](src/renderer/src/ui/dialogSurface.css)和[退场处理](src/renderer/src/ui/modalMotion.ts)。沿用遮罩、背景材质、标题与关闭位置、内边距、卡片、分隔和底部操作区。不同功能只替换必要内容与操作。简短确认复用 [DecisionDialog](src/renderer/src/ui/DecisionDialog.tsx)。 |
| 菜单、提示、侧栏和小窗 | 对照相同触发方式与锚点方向的入口。空间不足时翻转、限宽、换行或提供滚动。窗口移动、换屏、缩放、内容异步更新后重新定位。关闭最上层只恢复其触发处的焦点与滚动位置。 |

- **先定空间分配。** 在最窄和最矮的可用区域先安排主任务。布局依据容器实际空间收拢，优先让辅助信息换行、次要操作进入已有「更多」菜单。允许弹性子项收缩，为图标、数值、单位、焦点环、滚动条和浮动播放栏留出空间。一个方向优先只有一个滚动区，首尾项、关闭与确认操作均可通过鼠标和键盘到达。
- **禁止意外截断或遮挡。** 操作名称、错误、说明及必要数值要完整可读。可变长标题确需省略时，用现有提示或展开入口提供全文，键盘也能访问。不得用整页裁剪、缩小字号、隐藏关键操作或固定像素偏移掩盖溢出。检查上下字缘、图标遮罩、点击区域及圆角内侧。
- **让变化可跟踪。** 动效体现触发位置与层级，展开从触发处延伸，返回沿原路径收回。为封面、异步内容、错误和操作栏预留合理位置。加载、空态、失败、结果切换保持锚点稳定。逐帧检查首帧、途中、反向、末帧和清理后，不能跳变、穿透、越界、闪白或留下不可见的点击层。遵守下方动画规范。
- **按维度验收。** 分开记录屏幕工作区、窗口内容区、系统 DPI、应用缩放和实际 CSS 视口。至少覆盖最小可用窗口、常规桌面和大屏，参考 1366×768、1920×1080、2560×1440。覆盖 100%、125%、150%、175%、200% 缩放，包含小窗口配高缩放、分数像素、断点前后和连续拖动。设备缩放与页面缩放分别验证，有条件时实测跨屏切换。模拟环境明确标注，不能当作物理设备实测。
- **检查实际交互。** 交叉抽测中英文、长文本、空数据、慢加载、异常重试、深浅与图片背景、键鼠切换、强制颜色和减少动效。检查可见边界、内容溢出、遮挡和真实点击结果，截取关键帧核对。共享组件要回测最拥挤和最常用的入口。记录入口、条件、复现、修复前后证据与未覆盖项，将可重复的问题加入自动化回归。

### 组件样式与交互规范

**新建或改版页面、弹窗、菜单和独立窗口时，同类组件必须沿用轻音已有的样式与交互。应用内控件不得直接使用浏览器或系统的默认样式，也不得按页面重复实现同一种组件。**

1. **先找现有用法。** 开发前查找同类功能入口，核对其使用的[共享控件](src/renderer/src/ui/)和[表单样式](src/renderer/src/ui/forms.css)。例如带清除按钮的输入框用 [`ClearField`](src/renderer/src/ui/Inputs.tsx)，分段选择用 [`Segments`](src/renderer/src/ui/Controls.tsx)，弹出菜单和子菜单用 [`PopupMenu`、`Submenu`](src/renderer/src/ui/Popups.tsx)。
2. **复用完整组件。** 沿用主题变量、尺寸、间距、圆角、图标和动效，保持默认、悬停、按下、聚焦、选中、禁用和加载状态一致。页面负责布局。确需紧凑尺寸等变体时，先扩展共享组件，避免在页面内复制样式或覆盖内部细节。
3. **核对操作结果。** 下拉框和菜单沿用现有高亮过渡、滚动条与上下箭头、键盘导航及关闭后的焦点归还。行内按钮、链接和输入控件的单击或双击不得误触发行操作，复用 [`isRowContent`](src/renderer/src/ui/rowActions.ts) 判断事件来源。
4. **缺少组件时先补齐共享实现。** 在 `src/renderer/src/ui/` 中按轻音现有风格设计样式、状态和交互，再接入页面。可以使用已覆盖主题样式的原生语义元素，保留键盘操作、可访问名称和强制色适配。新增表单控件类型时同步补齐 [ESLint 界面规则](scripts/lint/ui.config.mjs)和 `npm run test:forms` 用例。
5. **交付前并排验收。** 将新旧入口放在相同主题、窗口宽度和缩放比例下，对照[交互验收](docs/architecture/interaction.md#选择菜单与弹层)检查外观与实际操作。优先消除页面特例。修改共享组件后复测原入口。运行 `npm run lint`，按改动选用 `npm run test:forms`、`npm run test:components`。

### 实体列表与详情规范

**设计新的实体列表或实体详情页时，必须对齐已有同类实体的卡片布局、信息层级和详情页结构。** 已登录音源只提供数据和能力，不能为同一种歌单、专辑、歌手、用户、电台或榜单另起一套视觉壳。

1. **先映射实体类型。** 将账号返回的实体映射到现有目录实体类型，复用同类卡片的封面比例、标题和副信息、播放入口、更多菜单、悬停、聚焦、禁用和加载状态。播放全部与打开详情保持独立命中区域，菜单中的动作与卡片按钮使用同一能力判断和文案。
2. **复用现有详情页。** 点击实体后进入现有目录详情路由和共享详情组件，例如 `Discover`、`PlaylistHeader`、`DetailNavigation` 及对应样式。详情页应单独占据主窗口右侧内容区，隐藏原列表的工具栏和结果区，保留统一的返回、加载、空结果、失败、键盘和焦点恢复行为。
3. **禁止账号专用详情壳。** 只有来源确实没有对应公共实体详情时才保留账号内嵌信息页，并在入口附近说明限制。新增实体字段、导航目标或能力时同步更新共享模型、主进程校验和预加载边界，不能通过标题猜测实体 ID。
4. **交付前并排验收。** 在已登录和未登录入口用相同主题、窗口宽度、缩放和动效设置对照卡片与详情页，检查中文和英文、长标题、缺封面、空结果、失败重试、更多菜单、播放全部、Esc/返回、关闭后的触发焦点，以及详情页是否完整填满右侧内容区。

### 动画设计规范

**所有动态显示、隐藏、展开和收起都必须有可中断的过渡。** 元素需要退出动画时保持容器挂载，优先使用 [`Reveal`](src/renderer/src/ui/Disclosure.tsx)、`Disclosure` 或其他共享动效组件。禁止用条件渲染直接卸载仍需要渐隐、位移或尺寸收缩的内容。

1. **沿用共享时间和曲线。** 尺寸、透明度和位移使用 `--disclosure-time`、`--disclosure-fade` 与 `--ease-out`。优先过渡 `block-size`、`inline-size`、`opacity` 和 `translate`，不要用固定高度模拟内容高度，也不要在切换瞬间先设置 `display: none`。
2. **保证退出期间不可操作。** 隐藏中的内容保持 `inert` 和 `aria-hidden`，退出完成后再清理节点。展开后把焦点留在触发控件或恢复到原触发位置，快速反向切换必须从当前帧反向播放并收敛到最新状态。
3. **避免布局跳变。** 过渡容器需要裁剪溢出并保留稳定滚动条空间，边框、滚动条和操作栏出现时不得改变相邻内容的对齐。高频列表、时钟和大规模虚拟行不逐项播放进入动画，使用整体状态过渡。
4. **尊重减少动效。** `.reduce` 和 `prefers-reduced-motion: reduce` 下把过渡时间归零，同时保持最终布局、焦点、可访问名称和 `aria-expanded` 状态正确。任何新动画都要在 100% 至 200% 缩放、窄窗口、失焦、Esc 和快速反向操作下复测。
5. **验收实际帧。** 交互测试至少检查进入帧、退出帧、反向中断、最终节点清理和焦点归还。不能只断言最终可见性，必须确认没有突然出现、突然消失、闪烁、跳位或拖影。

**工具提示与表单校验。** 悬停和键盘提示统一使用 [`Hints`](src/renderer/src/ui/Tooltip.tsx)，通过 `data-tip` 或 `iconHint` 提供文案。禁止原生元素的 `title` 提示和 `reportValidity()` 气泡。带必填、网址或数值约束的表单复用 [`ValidatedForm`](src/renderer/src/ui/ValidatedForm.tsx)。已有行内错误提示的表单可使用 `noValidate` 并自行拦截无效提交。检查中英文、首次错误定位、修改后隐藏和原有无障碍说明，提示中不得回显密码或令牌。

#### 跨窗口样式与交互验收

- 主界面、播放页、迷你模式、桌面歌词、托盘、音乐岛、画中画和内嵌 Folia 使用同一套控件语义。实现前先查同类标签页及共享组件。新增控件先沿用主题色、字号层级、间距、圆角、焦点和动效变量，提供完整状态后再接入。不要用固定亮色或写死的尺寸模拟截图。
- 相同动作的点击、右键、「更多」、快捷键与命令面板共用能力判断和目标集合。保留禁用原因。多选和列表复用时按稳定标识定位。切页、返回和关闭弹层后恢复选中、滚动与触发焦点，禁止事件穿透。
- 各独立文档接入[焦点样式](src/renderer/src/ui/focus.css)和提示层。指针点击不产生浏览器默认焦点框，Tab 和方向键操作必须有清晰且不被裁切的主题焦点。复合控件只显示一处焦点。不得全局关闭轮廓。强制颜色下保留系统高对比度指示。
- 同步检查动态创建、属性展开、内嵌页面与第三方组件中的原生提示、校验气泡、输入框附属按钮、下拉面板、滚动条、拖动角、媒体控制条以及浏览器消息框。提示统一走 `Hints`，确认操作使用应用内决策弹窗。保留系统文件选择、设备权限和平台登录等原有安全边界。
- 展开、收起、悬停、选中及弹层进退沿用共享过渡，快速反向操作可打断，减少动效时直接到达相同终态。检查长文本、窄屏与 100% 至 200% 缩放、深浅主题、键鼠切换、滚动、失焦和 Esc。检查提示不重复、不越界，布局不因描边、滚动条和操作栏出现而跳动。

### 界面与性能

- 正文和可操作项在浅色、深色及自定义背景下都要能辨认。
- 检查最窄可用窗口、长标题、空结果、缩放和减少动效。最后一行及键盘焦点能滚到悬浮播放栏上方。练习循环、歌词定位、切歌和迷你窗口要共用播放会话。
- 让高频时钟只做常数级更新。聚合统计、全量序列化、扫描和网络请求移出逐帧回调。切换页面或会话时释放定时器、事件订阅、媒体对象和待处理请求。
- 调整上游歌词舞台时先查[本地适配](src/folia/)与[上游说明](third-party/folia/README.md)，保留出处和许可证。不要直接修改构建生成的副本。

## 选择能证明结果的检查

使用 Node.js 26 与项目锁文件。在已安装依赖的工作区直接运行对应脚本。首次安装、字幕工具链和平台差异见[开发说明](docs/development.md)。命令从仓库根目录运行，以 [package.json](package.json) 为准。

**改动 · 合适的检查**

- **纯逻辑、字段校验** `npm test -- tests/unit/listening.test.ts` 是定向示例。新用例应能观察错误输入和边界行为
- **跨层改动** `npm run typecheck`、`npm run lint`、`npm test`、`npm run build`
- **控件和弹层** `npm run test:browser-ui` 检查导航、焦点、提示与内嵌参数面板。按变化选用 `npm run test:forms`、`npm run test:components`。独立窗口复用[运行时控件检查](tests/helpers/browser-ui.mjs)，在对应窗口的真实交互用例中断言
- **密度与窗口尺寸** 构建后运行 `node tests/e2e/viewport-layout.mjs`，用独立资料检查中英文导航与浮窗、空态按钮、滚动及输入焦点。缩放变化时记录实际视口，再复查改动入口的截图与过渡。见[窗口尺寸与界面复查](docs/reports/ui-viewport-review.md)
- **听歌报告** 构建后运行 `node tests/e2e/annual.mjs`。合成样本验证排名，实际播放时钟验证累计
- **来源增删或迁移** `npm run test:source-modules`，再选用相关来源的离线或联网用例
- **文档** `node scripts/check-docs.mjs` 检查入口、链接和命令。再核对截图、菜单路径、版本范围和中英文含义

**自动化测试默认在后台运行。** 使用独立资料目录，启动播放器时显式传入 `LIGHTMUSIC_TEST_WINDOWS=hidden`。需要测试声音时单独选择输出，不要为了实播把窗口切到前台。浏览器优先无头运行，自建 Electron 辅助窗口从创建时就设置 `show: false`。Windows 命令行、编译和检测子进程使用 `windowsHide: true`，PowerShell 启动后台工具使用 `-WindowStyle Hidden`。不抢系统焦点，不置顶，不接管用户正在操作的窗口。

只有真实鼠标与键盘、系统对话框、人工登录、读屏、桌面合成或其他必须显示窗口的验收才使用前台。限定显示的窗口与时间，人工步骤完成后把后续自动检查移回后台。后台条件不能满足验收时说明原因，保留原有断言。普通启动和用户主动 F5 调试保持可见。复查窗口行为时运行 `npm run test:background`，详见[测试窗口说明](docs/development.md)。

共享 `out/` 的构建与桌面测试依次运行。测试结果按离线样本、联网抽样、真实设备和发行件区分。触及独占输出或外部服务时说明可能的影响。失败后保留最小复现与具体报错，修正后重跑对应路径。不得通过跳过断言、扩大超时或替换真实结果来消除失败。

## 文档与交付

- 给用户写操作路径、可观察结果和恢复方法。给维护者写状态归属、边界和复现命令。把会变化的数量、平台支持和默认值指向维护它们的源文件或登记表。
- 首页适合放核心体验、获取方式和入口。详细操作进 [guides](docs/guides/)，实现约定进 [architecture](docs/architecture/)，实测样本与局限进 [reports](docs/reports/)。历史报告保留原有测试时间和条件。
- 修改公开入口时同步 [中文首页](README.md)、[English](README.en.md)、[文档中心](docs/README.md) 与[源码包清单](scripts/source.mjs)。图片使用仓库相对路径，附描述性替代文字。演示数据要标明来源。
- 可由类型、校验或回归测试表达的约束优先写进代码。本文件保留需要判断的规则、理由和检查入口。避免在多个文档中维护同一串易变的数值。
- GitHub Release 和客户端更新说明只写中文，产品名与技术标识保留原文。按[中文发布说明](docs/updating.md#中文发布说明)核对上一正式标签到构建提交的全部变更，运行 `npm run release:notes`，逐条检查分类、实际影响和提交链接。标题不清时按完整提交号补写，避免遗漏分支、回退和验证工作。不要将未提交内容列入发行说明。
- 交付前核对实际差异和 `git diff --check`。总结变更、使用入口、实测范围、未验证项和重要假设。提交和推送遵循下方规则。发版、打标签和对外发送资料仍需用户单独明确要求。

## 版本号规则

**按用户升级后的实际影响定版本。** 日常开发、合并和自动推送不升版。用户要求升版或发布时，核对最近稳定版标签到候选提交的全部有效变化，按影响最高的一项将对应段加一，右侧各段归零。多项改动合发只计算一次。说明基准版本、建议版本和决定升级级别的变化。

| 变更级别 | 判断依据 | 示例 |
| --- | --- | --- |
| 主版本 `X` | 从 `1.0.0` 起，移除已承诺的能力、提高最低系统要求，或引入不兼容的曲库、备份、脚本接口或更新协议变更 | `1.4.2 → 2.0.0` |
| 次版本 `Y` | 保持兼容，新增用户功能、配置项、音源或公开接口，或开始弃用仍可使用的能力 | `0.26.1 → 0.27.0` |
| 修订号 `Z` | 保持原有能力和契约，修复缺陷、改善性能或无障碍、恢复平台适配，或修复需重新分发的安装包 | `0.26.0 → 0.26.1` |
| 保持原号 | 仅改文档、测试、内部重构或构建流程，且无需向用户重新分发 | 只补登录验收用例 |

- **明确兼容边界。** `0.Y.Z` 阶段的不兼容变更升次版本。明确长期兼容范围并验证旧版升级与失败恢复后，由项目负责人决定何时发布 `1.0.0`。任何不兼容变更都要在发布说明中列出影响范围、备份、迁移和恢复步骤。曲库、配置和协议的格式版本独立演进，禁止用应用版本代替数据迁移判断。
- **统一编号。** 以 [package.json](package.json) 的 `version` 为构建依据。采用 `X.Y.Z`，每段为 1 至 6 位十进制非负整数，除单独的 `0` 外不得有前导零。按段比较数值，`0.10.0 > 0.9.9`。Git 标签用 `vX.Y.Z`。按[更新器](resources/update.cjs)和[发布说明生成器](scripts/release-notes.mjs)的共同约束，不加第四段、`-rc.1` 或 `+build` 等后缀。
- **区分通道。** 每个通道内版本严格递增，跨通道不复用号码。测试版使用 GitHub 预发布和 `preview-` 清单，禁止直接触发会创建正式版的[常规发布工作流](.github/workflows/release.yml)。转正版本须高于上一稳定版和本批全部测试版。例如 `0.27.0` 已用于测试，转正可用 `0.27.1`。生成器会检查已合入的三段数字标签，若预发布标签导致范围冲突，先核对历史，保留上一稳定版为基准。
- **核对发布链路。** 先查远端标签、发行记录和进行中的构建，避免并行占号。升版时同步修改应用版本、[锁文件](package-lock.json)的 `version` 和 `packages[""].version`、[发布说明](docs/release.md)的标题和版本链接。[变更清单](docs/release-changes.json)的 `baseTag` 与 `baseCommit` 指向上一稳定版及其完整提交号。按[发布者操作](docs/updating.md#发布者操作)执行 `npm run test:release-notes`、`npm run release:notes -- --final` 和 `npm run test:updater`。核对标签指向构建提交，各平台安装包、应用内版本和对应通道签名清单一致。
- **已发布版本不可变。** 同一未发布提交可重试构建。不得移动已用标签或覆盖已发布的同名产物。线上紧急修复或撤回功能时，从受影响的发行版本核对差异，按兼容性选择更高的新号重新发布，确保已安装该版的客户端能正常升级。

## Git 提交与自动推送

- **后续所有 Git 提交必须严格遵守 [Git 提交说明格式](docs/commit-messages.md)。** 提交前逐项核对。标题使用文档列出的一个小写类型，格式为 `类型(范围): 中文标题` 或 `类型: 中文标题`。去掉前缀后仍须能看懂改动对象和结果。禁止无类型标题、未登记的类型和自动生成的默认说明。
- 标题后空一行，正文写明原因、变化、影响范围、实际验证及结果，明确失败和未验证项。格式或内容不符时先修正说明再提交。提交后用 `git log -1 --format=%B` 复核。历史提交保留原文，发布分类按文档补录。
- 按可独立验证的改动分批提交。只暂存本次改动，保留工作区的其他内容。同一文件有并行修改时按片段暂存。
- 开始任务、每次提交后和交付前，检查当前分支与已配置上游。以 `git rev-list --left-right --count "@{upstream}...HEAD"` 的右侧数字为待推送提交数。累计 **5 个或以上**时自动推送当前分支，无需再等任务结束。少于 5 个留待下一批，用户明确要求立即推送时按其要求执行。
- 推送前先更新远端跟踪引用，再核对分支、推送目标、`git log --oneline "@{upstream}..HEAD"`、`git diff --check "@{upstream}..HEAD"` 和相关验证结果。仅向已配置的同名上游分支进行普通快进推送，禁用随推标签。推送后核对远端分支和本地提交号。
- 没有上游、分支分叉、身份验证失败、验证未通过、待推送内容归属不明、包含敏感信息或可能触发发布时暂停自动推送并说明原因。不得强推、改写提交、代为合并、传送标签或修改发布请求文件来完成推送。用户明确禁止推送时优先遵守。
