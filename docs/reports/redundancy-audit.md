# 轻音冗余文件与代码审计

[文档中心](../README.md#开发与维护) · [复查方法](#复查方法)

先用[源码地图](../project-layout.md)确认文件的职责，再沿[架构与调用路径](../architecture/architecture.md)查找调用者。

**建议先消除重复维护，再做文件清理。** 在 3,470 个受版本控制的文件中，按内容比对发现 27 组完全相同的文件。约 99.2% 的重复字节来自上游依赖、许可文本和历史证据。可优先验证的文件去重只有 20 对音源徽标，共 8,832 字节。主程序中更值得处理的是无调用的导出、重复的导航逻辑、跨层依赖和测试夹具。

基线为 `bb847e7e6a99d240a71ac64a1e02a4c2b58aca81`，2026-12-26 在 Windows、Node.js 26.15.1 下复核。数字和行号取自该提交。文中单列并行开发中的工作区差异。本次保留所有业务代码、资源和测试。

## 分批清理与回归记录

2026-12-26 在 Windows、Node.js 26.15.1 上完成以下清理。下文的统计与复查脚本仍以原审计提交为准。工作区另有并行修改，桌面回归使用临时资料目录。共享构建目录被多次改写后，在独立副本完成剩余回归。

| 范围 | 实际变化 | 回归证据 |
| --- | --- | --- |
| 声明与资源 | 移除 5 个未使用导出、一个未读属性、20 个相同的浅色徽标和未使用的文件夹图标。保留图标变体回退 | 566 项定向测试通过。逐对比对徽标文件，再核对 Vite 导入后的选项和列表图像。图标及音源选择回归通过 |
| 测试数据 | 共用[波形和旁挂歌词](../../tests/helpers/library-wave.mjs)、[听歌记录曲库](../../tests/helpers/listening-library.mjs)与[目录翻页统计](../../tests/helpers/catalogue-sample.mjs) | 对照原实现，18 个文件字节一致，16 组本地分页结果一致。主流程、行为、元数据、曲库、播放历史和年报通过 |
| 导航和组件 | [分段滚轮](../../src/renderer/src/ui/wheelSteps.ts)、[列表契约](../../src/renderer/src/ui/listControls.ts)和[按钮](../../src/renderer/src/ui/Btn.tsx)下沉到共享层。详情页移除重复按键和横向监听 | 新用例先复现“更多”消失后失焦。修复后 28 条详情路由、分段导航、命令面板、列表快捷键、队列计划和保存通过。文字裁切覆盖 5 种缩放、5 种字体和 57 个控件 |
| 账号与服务 | 统一[凭据存储检查](../../src/main/vault.ts)，分离[文档解码](../../src/services/lyrics/decodeLyrics.ts)与文件发现，由注册入口向论坛提供歌词与段落查询 | 登录重启、退出登录、字幕手动打开与自动匹配、取消及原帖回退通过。5 组移除音源的测试覆盖单独移除 GG、HF 和全部移除。Linux 后端使用模拟测试 |
| 源码包 | [清单](../../scripts/source.mjs)与[引用检查](../../scripts/check-docs.mjs)共用文件范围。补齐间接链接，9 张无文档引用的截图停止随源码包分发，原文件保留 | 在独立快照中创建 ZIP 并解压，包内 154 份文档、3,935 条本地引用检查通过。以后调整清单时在解压目录再次运行 `node scripts/check-docs.mjs` |

**验证范围**　工作区运行 `npm test -- --maxWorkers=3`，3,755 项通过、14 项跳过。此前高并发运行遇到下载任务等待和 GStreamer 超时，单独复跑及降低并发后的全量运行均通过。未修改超时或跳过失败断言。未实测外部字幕语料、真实 GPU 设备丢失、联网媒体与各平台发行件。

**保留项**　`clearFoliaAiKey` 已接入主进程，主题概览的重复规则已由并行修改处理。旧引导仍有构建开关，品牌原稿、独立模组副本、许可证和历史证据保留。提交快照 `1c47a65` 仍缺少下文所列的三个预加载桥接实现。工作区已有对应改动，清理提交未代为纳入。

## 清理顺序

| 顺序 | 可独立提交的范围 | 收益与风险 | 验收条件 |
| --- | --- | --- | --- |
| 先恢复验证基线 | 桥接接口与设置样本分开处理 | 避免把已有失败归因于清理 | 完整提交的类型检查和设置一致性测试通过 |
| 第一批 | [无调用声明](#无调用声明与未读属性)、[音源徽标](#文件级重复)分别提交 | 低风险，减少重复维护。体积收益小 | 现有页面、键盘操作、深浅主题和旧配置结果保持一致 |
| 第二批 | [测试夹具](#重复的测试和工具代码)、[导航与列表契约](#重复实现与行为差异) | 中风险，减少多处同步修改和交互分歧 | 样本字节、用例数量、选择范围、焦点和请求次数可比较 |
| 第三批 | [模块依赖](#先拆依赖再合并实现)、凭据存储前置检查 | 涉及多个进程或平台，按边界分别迁移 | 不扩大权限，音源可单独移除，原有异常和取消路径通过 |
| 单独评审 | [截图和源码包](#截图与源码包清单)、旧版引导、第三方副本 | 需要确认历史证据、离线阅读和分发约束 | 先补齐引用，再决定哪些材料转入历史归档 |

每批只处理一个责任边界。若发现动态消费者、缺失测试或行为不一致，保留原路径，补回归后再决定。不要把业务重构、删除资源和刷新快照放进同一次提交。

## 审计口径

- **文件**　对 Git 树中的 blob 按对象 ID 分组。文件逻辑大小合计 263,542,753 字节，包括 `src/` 1,022 个文件、`tests/` 629 个、`resources/` 1,022 个、`docs/` 526 个。相同内容按多出的一份或多份计数。Git 本身共享相同对象，压缩包、安装包和内存占用要另测。
- **可达性**　从 [7 个主进程构建入口和 4 个预加载入口](../../electron.vite.config.ts)、[渲染入口](../../src/renderer/index.html) 出发，沿 TypeScript 语法树中的导入、重导出、字面量动态导入、Worker 的相对 URL 和 CSS 引用追踪。展开 [19 个来源适配器](../../src/services/sources/registry.ts)及[清单](../../src/shared/sources.ts)的批量导入，另查 HTML 直链。主图覆盖 878 个 TS、TSX、JS 文件和 123 个 CSS 文件，含类型依赖。未找到足以判定整文件可删的孤立模块。
- **特殊入口**　[启动页样式](../../src/renderer/src/ui/launch.css)由 HTML 加载。`kugou.ts`、`netease.ts`、`podcast.ts` 在 `src/shared/` 下有类型消费者。单独核对 [Folia 构建脚本](../../scripts/folia.mjs)与[适配层](../../src/folia/)，不把上游压缩包、原生二进制、生成代码或标签注册表当成常规 TS 模块。
- **实现**　比较去掉行首尾空白、空行和整行注释后的连续片段，采用十行窗口、至少 145 个字符初筛。再按函数体、导出名及实际调用复核，用 PostCSS 对比相同条件、选择器和声明。相似片段只用于找到复核点。字符串拼接、外部链接、不同平台和运行时配置仍需实测。
- **依赖**　[依赖清单](../../package.json)中 8 个生产依赖在 `src/` 均有对应引用。保留动态加载的原生库和词典目录。开发依赖还可能由 Folia 解包后的源码、构建插件或测试工具使用。本轮没有形成可直接卸载的包清单。

## 文件级重复

27 组涉及 63 条路径。下表按每组保留一份时多出的字节计算，合计 **1,153,334 字节**。

- **两个 Folia 模组的 `vendor/pixi.min.mjs`**
  - 组数 1 · 重复字节 819,603
  - 处置依据 [huajian 客户端](../../third-party/folia/mods/community/huajian/client.mjs)与 [52Hz 舞台](../../third-party/folia/mods/visualizer52hz/stage.mjs)各自按相对路径导入。保留独立副本和版本说明。若改分发，先验证两个模组可单独离线启动
- **根许可、模组许可、PIXI 与字体许可**
  - 组数 5 · 重复字节 319,440
  - 处置依据 保留各自分发位置。对照[资源出处](../credits.md)及[构建清单](../../package.json)检查随包许可
- **`linked-video-check.json` 与 `history/180/linked-video-check-180.json`**
  - 组数 1 · 重复字节 5,459
  - 处置依据 [当前结果](data/linked-video-check.json)与[历史快照](history/180/linked-video-check-180.json)承担不同时间点的证据。后续重跑可以只更新前者
- **[音源徽标](../../resources/icon/source/)与同名 `light/` 文件**
  - 组数 20 · 重复字节 8,832
  - 处置依据 逐对内容相同。[TrackBadges.tsx](../../src/renderer/src/features/tracks/TrackBadges.tsx) 的 `sourceIcon` 与 `Mark` 都已在浅色文件缺失时回退到默认图。优先验证这一组

**徽标试点**　先选 `nc.svg` 和 `local.svg`，仅在隔离分支移除对应浅色副本。对比音源选择、列表徽标、命令面板、浅色背景和自定义主题，核对加载失败与选中态。再逐对检查其余文件，保留日后配色不同的变体。运行 `npm run test:icons` 和 `npm run test:source-chooser`，确认 Vite 批量导入及安装包资源路径都能回退。若有独立消费者直接读 `light/` 路径，恢复该文件。

### 两个图标需先确认用途

- `collection/folder.svg`（304 字节）在 [Controls.tsx](../../src/renderer/src/ui/Controls.tsx) 中被导入并注册。基线 `art` 的 757 个键中，仅 `collectionFolder` 未在主图代码中找到同名字符串字面量。先查运行时键、菜单和命令映射。确认停用后在同一提交移除导入、注册和文件。
- [brand/mark.svg](../../resources/icon/brand/mark.svg)（354 字节）未找到直接路径引用。[图标生成脚本](../../scripts/icons.cjs)读取的是 `cover.svg`，[图标盘点](../../tests/helpers/icon-inventory.mjs)会遍历品牌目录，打包也会复制资源。先核对品牌原稿、外部链接及打包用途，保留到用途明确。

## 无调用声明与未读属性

下列 **6 个具名导出**在初筛中只有声明，未发现外部标识符消费者。文件名出现在导入路径里，不能证明同名组件仍在使用。

**定位 · 证据、保留范围与建议**

- **[ProfileIcon.tsx](../../src/renderer/src/features/catalogue/ProfileIcon.tsx) 第 86 行，`ProfileIcon`** [资源页](../../src/renderer/src/features/catalogue/Discover.tsx)已用 `profileGlyph` 提供图标。仅移除 JSX 包装及多余的 `Icon` 值导入，保留图形映射和类型。检验用户、歌手、电台详情和“更多”菜单
- **[TrackBadges.tsx](../../src/renderer/src/features/tracks/TrackBadges.tsx) 第 63 行，`PreferredQuality`** [设置页](../../src/renderer/src/features/settings/Options.tsx)自行构建音质选项并使用 `sourceIcon`。仅清理旧包装与专用导入 `audioLevels`、`AudioLevel`，保留 `QualityBadge` 使用的名称和等级映射。检查播放与下载音质选项
- **[mini.ts](../../src/core/mini.ts) 第 35 行，`MiniEdge`** `MiniAnchor.miniEdge` 当前为字符串。[偏好校验](../../src/main/preferences/preferences.ts)仍读取 `miniEdges`。可删类型别名或在内部已校验边界使用，保留运行时枚举和旧配置回退
- **[gpuSlices.ts](../../src/renderer/src/audio/htdemucs/gpuSlices.ts) 第 244、279 行，`createFrameClock`、`sliceMsForFrame`** 两个导出来自 Folia 移植代码。其他分片函数仍由 [runtime.ts](../../src/renderer/src/audio/htdemucs/runtime.ts) 调用。先对照文件头的上游版本和后续同步方式，再决定是否裁剪。保留来源、许可、已有节流与降级路径
- **[foliaAi.ts](../../src/main/integrations/foliaAi.ts) 第 63 行，`clearFoliaAiKey`** [界面清除操作](../../src/renderer/src/features/lyrics/FoliaAiConnection.tsx)发送空 Key 给 `foliaAiConfigure`。单独函数还中止所有在途任务，常规配置仅在目标变化或禁用时中止。先用模拟请求验证清空、取消、迟到响应和版本号，再让清除操作共用一个实现，避免删掉需要的语义

**额外编译检查**　在常规配置上加 `--noUnusedLocals --noUnusedParameters` 后得到三处未使用诊断。

- [runtime.ts](../../src/renderer/src/audio/htdemucs/runtime.ts) 第 92 行的构造器属性 `outBuffer` 从未被读取。仅移除属性参数和第 463 行调用中的对应实参。第 173 行创建的局部缓冲区仍用于计算、输出阶段和资源回收。验证分轨输出、取消和 GPU 设备丢失。
- [player-choices.test.ts](../../tests/unit/player-choices.test.ts) 的 `q` 与 [player-runtime.test.ts](../../tests/unit/player-runtime.test.ts) 的 `req` 分别占据搜索和请求回调的首参位置。保留参数顺序，可改为 `_q`、`_req` 或增加输入断言。

**内存试改**　用 TypeScript 编译器 API 从基线读取项目文件，在内存中仅移除前三个低风险导出及对应导入、移除未读属性及其对应实参、给两个占位参数加下划线。三处未使用诊断消失，未引入新诊断。原有桥接接口错误仍在，详见[验证边界](#验证边界)。没有改写工作区文件，未验证运行时效果。

## 重复实现与行为差异

### 导航与列表

- 位置 [DetailNavigation.tsx](../../src/renderer/src/features/catalogue/DetailNavigation.tsx) 的 `navigateViews`、`reveal` 与 [PageTabs.tsx](../../src/renderer/src/ui/PageTabs.tsx)
  - 重合与差异 子组件先处理方向键、Home 和 End，过滤隐藏按钮后阻止冒泡。外层仍监听相同键，还为横向滚动安装 `MutationObserver`。资源栏已折叠到“更多”
  - 下一步和最小复现 用哔哩哔哩用户页的长分类行验证键盘只移焦、回车才发请求。可先移除重复按键处理，再验证横向观察器能否撤掉。保留负责吸顶高度、卡片重排与返回定位的 `ResizeObserver`
- 位置 **[PageTabs.tsx](../../src/renderer/src/ui/PageTabs.tsx) 第 93–99 行**
  - 重合与差异 `cells` 已排除“更多”按钮，`findIndex` 只会得到 −1 到 `cells.length - 1`。`focused === cells.length` 永远不成立，`focused < widths.length` 也没有筛选作用
  - 下一步和最小复现 优先补“窄窗口聚焦更多 → 加宽至所有分类可见”的测试。直接检查“更多”触发按钮是否持有焦点，同时保留菜单已打开和外部输入框正在输入两种情况。不能只删判断，焦点需回到当前项
- 位置 [SegmentNav.tsx](../../src/renderer/src/ui/SegmentNav.tsx) 与 [CommandRail.tsx](../../src/renderer/src/features/commands/CommandRail.tsx)
  - 重合与差异 两边都有 160 毫秒累积间隔、40 阈值、方向反转、边缘判断和翻页箭头。前者按视口比例滚动，后者按完整选项停靠，浏览分类不触发命令
  - 下一步和最小复现 提取滚轮增量归一化和方向判定。各自保留目标计算与激活策略。验证快速反向、触控板、Ctrl 缩放、边缘禁用、减少动效和搜索框焦点
- 位置 [Library.tsx](../../src/renderer/src/features/library/Library.tsx) 的 `ListControls` 与 [Queue.tsx](../../src/renderer/src/features/player/Queue.tsx) 的 `QueueControls`
  - 重合与差异 两者共有 15 个字段或操作，前者另有可选 `playlist`。曲库的 `useImperativeHandle` 已直接返回队列接口
  - 下一步和最小复现 把共同契约放入不依赖页面的类型模块。保留曲库扩展和两套执行实现。验证队列中同曲多次入队、筛选后反选、移除、撤销与保存顺序

### 主题、账号与兼容分支

- **主题概览，工作区已处理。** [style.css](../../src/renderer/src/style.css) 基线第 1339–1419 行两次定义 `.theme-overview`，其中 5 组子规则声明完全一致，父规则的背景和阴影有差异。复核时工作区已删除前一组。合入后只需核对深浅色、窄屏和长标题，避免再删一次。
- **凭据存储，优先统一前置检查。** [集成账号](../../src/main/integrations/accounts.ts)的 `vault`、[音源会话](../../src/main/integrations/sourceSessions.ts)的 `requireVault` 和[家庭媒体库](../../src/main/library/homeLibrary.ts)的 `vault` 函数体一致。抽成主进程内部的小函数，保留异步可用性、Linux 后端检查及原错误语义。账号数据、密钥、保存位置、会话恢复和退出清理仍各自管理。覆盖可用、不可用、拒绝后端、写入失败与重启。
- **首次引导，仍有显式回退。** [useQuickStart.ts](../../src/renderer/src/features/library/useQuickStart.ts) 读取 `VITE_LEGACY_QUICK_START`，[设置页](../../src/renderer/src/features/settings/Options.tsx) 按开关挂载 [LibraryDialogs.tsx](../../src/renderer/src/features/library/LibraryDialogs.tsx) 或 [QuickStart.tsx](../../src/renderer/src/features/library/QuickStart.tsx)。[对照方案](../planning/quick-start.md)仍使用旧入口。两套页面共享迁移说明和部分快捷键样式，忙碌态与跳转不同。先对照两种构建，明确退出旧方案的条件，再一起迁移 `GuidePage`、入口和专属样式。保留新界面仍依赖的 [libraryDialogs.css](../../src/renderer/src/features/library/libraryDialogs.css) 规则。
- **论坛音源，保留各站入口。** [GG](../../src/services/sources/gg/index.ts) 和 [HF](../../src/services/sources/hf/index.ts) 前 13 个非空行相同，分别绑定本目录下的搜索与浏览，站外页面地址也不同。两者已共享 [forumLyrics](../../src/services/sources/forumLyrics.ts) 和 [forumPlayback](../../src/services/sources/forumPlayback.ts)。继续保留独立注册，避免为减少几行声明破坏单站拆装。

## 先拆依赖再合并实现

静态引用能说明模块之间的依赖方向，不能单凭环路断定启动慢。以下三处影响后续清理的边界。

1. **渲染层**　[App.tsx](../../src/renderer/src/App.tsx) 第 109 行的 `Btn` 只包装按钮属性、提示和子节点。18 个功能模块反向导入它，其中 8 个又由 App 直接导入，包括曲库、队列和设置。先把原组件整体移到 `ui/`，功能页只从 App 引入必要类型。检查按钮的提示、禁用、选中与键盘聚焦，复查 `features/ → App` 的值导入是否消失。
2. **歌词服务**　[captionFile.ts](../../src/services/lyrics/captionFile.ts) 第 133 行调用 `decodeLyrics`，[localLyrics.ts](../../src/services/lyrics/localLyrics.ts) 第 935 行反向调用 `captionFile`。把两者需要的解析逻辑放进不依赖文件查找的模块。保留编码检测、帧率、旁挂文件优先级与取消。覆盖同一字幕从手动打开和自动匹配两条路径读入。
3. **音源注册**　[registry.ts](../../src/services/sources/registry.ts) 批量装载 GG、HF，二者引入 `forumLyrics`，后者又通过 `sourceAdapter` 查询内嵌播放器所属来源。当前查询位于函数内。若要解除环依赖，向论坛解析逻辑传入窄范围的查找能力，避免复制一份来源表。验证移除单站、未知来源、取消和原帖歌词回退。

[主进程入口](../../src/main/index.ts) 的 5,363 行、[资源页](../../src/renderer/src/features/catalogue/Discover.tsx) 的 2,321 行和[曲库页](../../src/renderer/src/features/library/Library.tsx) 的 2,172 行仅作为定位线索。后续按状态所有权拆分。主进程保留窗口和命令校验，资源页保留导航历史与请求失效判断，曲库保留筛选和选择状态。不要以缩短文件为验收指标。

## 重复的测试和工具代码

| 证据 | 可复用部分 |
| --- | --- |
| `tests/` 中有 39 个文件含 `WAVEfmt `，其中 33 个在 `e2e/`。[app](../../tests/e2e/app.mjs) 第 13–37 行的 `wav` 与 [behavior-ui](../../tests/e2e/behavior-ui.mjs)、[library-ui](../../tests/e2e/library-ui.mjs)、[metadata](../../tests/e2e/metadata.mjs) 各有连续 25 行相同 | 从这四处开始，参考 [guide-wave.mjs](../../tests/helpers/guide-wave.mjs)，按参数生成测试数据。用临时样本逐字节比较头部、内容和附属文件<br>**保持独立的部分**　保持不同采样率、声道、幅值、时长和异常数据，不改断言。大型曲库生成器有顶层写盘行为，不能直接当工具函数导入 |
| [annual](../../tests/e2e/annual.mjs) 第 20–64 行与 [history](../../tests/e2e/history.mjs) 第 12–56 行连续 45 行一致 | 统一曲目和歌手样本构造，传入独立临时目录与参考年份<br>**保持独立的部分**　年报聚合、自然日边界、播放历史排序和实际时钟校验各自保留 |
| [album-live](../../tests/live/album-live.mjs) 第 57–94 行与 [playlist-live](../../tests/live/playlist-live.mjs) 第 55–92 行连续 38 行一致 | 提取后续页统计与结果整理，先用本地响应对照输出<br>**保持独立的部分**　保留各实体的请求入口、异常处理与覆盖范围。联网抽样另行记录，不合并测试目的 |

## 截图与源码包清单

[源码归档脚本](../../scripts/source.mjs)混合使用目录、逐文件清单和可选截图名数组。按基线展开后有 488 个清单项，其中 110 个来自可选截图名。只做静态清单推演，未创建或覆盖发行件。

**先补离线阅读缺口。** 从随包 Markdown 的相对链接出发，发现 16 个仓库中存在、清单未包含的 `docs/` 目标。仓库内的 [check-docs](../../scripts/check-docs.mjs) 可以通过，解压后的读者仍可能遇到断链。以下文件属于应保留的引用目标。

**缺失的相对文件名**

- **`docs/reports/`** `control-states.md`、`directory-download-live.md`、`directory-play-live.md`、`download-center-live.md`、`download-failover.md`、`download-retention.md`、`island-windows.md`、`list-shortcuts.md`、`overlay-surfaces.md`、`podcast-downloads.md`、`queue-online.md`、`recommendation-tabs.md`、`ui-motion-visual-review.md`
- **`docs/screenshots/`** `downloads-details.png`、`tray-menu.png`、`tray-menu-light.png`

建议由单一函数生成归档清单，让检查和打包共同调用。对已收录的文档递归检查本地引用，新增目标后再查其依赖。保留显式的发布范围，不直接把整棵文档目录塞进包内。最后在干净目录解压，检查首页、文档中心、脚本、图片和许可。

**再评审截图保留范围。** 174 个截图文件中，38 个文件的完整文件名未在项目 Markdown 或 HTML 中出现，合计 17,025,239 字节。检查排除第三方目录，未覆盖外部引用、动态拼接路径和历史发行说明。下表为候选清单，不能直接换算为安装包节省量。

| 范围 | 文件与数量 |
| --- | --- |
| 已列入源码包 | `components-desktop-compact`、`components-equalizer`、`discover`、`folia-controls`、`folia-studio`、`folia-tune`、`playlist`、`spectrum`、`timed-lyrics` 共 9 张 PNG<br>**原始字节**　3,702,435<br>**建议**　优先逐张核对用途。仍有参考价值的补文档入口，其余先考虑停止随源码包分发 |
| 未列入源码包 | `portable-*.png` 共 18 张<br>**原始字节**　8,438,656<br>**建议**　按便携版验证历史归档，核查旧版链接 |
| 未列入源码包 | `appearance/vinyl.png`、`playback-error.png`、5 张 `style-*.png`、3 张 `track-actions-*.png` 和 `track-more.png`<br>**原始字节**　4,884,148<br>**建议**　核对主题对照、失败状态和菜单回归证据。删除前记录替代截图或历史提交 |

**本地目录分开管理。** `node_modules/`、`out/`、`dist/`、`.scratch/` 不计入以上数字。调试资料、离线依赖和待发布包可能在其中。依照[本地工作目录说明](../project-layout.md#本地工作目录与版本库)与[版本保留策略](../architecture/platforms.md)按需检查，Windows 可先运行 `npm run clean:preview`。本次不清理这些目录或用户资料。

## 验证边界

- **固定提交。** 在内存中检查基线时，[Bridge 定义](../../src/shared/model.ts)已声明 `openBiliDetails`、`onBiliDetails` 和 `closeBiliDetails`，[预加载实现](../../src/preload/index.ts)第 87 行仍报 TS2739。复核时工作区已补入三项实现。合入时核对主进程处理器与预加载一起交付，不能按“无引用”删掉接口。
- **工作区单测。** 初次在沙箱内运行时 Worker 异常退出。沙箱外全量重跑和单独复跑均在 [settings-parity.test.ts](../../tests/unit/settings-parity.test.ts) 发现 4 项失败。`alternative(key)` 对 [playerChoices.ts](../../src/shared/playerChoices.ts) 中的 `lyricSegments`、`foliaAiEndpoint`、`foliaAiModel`、`foliaAiProvider` 返回 `undefined`，在写入前就中止。并行改动补入样本后，工作区全量重跑 3,696 项通过、14 项跳过。清理前确认这些样本已随对应设置提交。
- **工作区类型检查。** `npm run typecheck` 复查时仍有一处 TS2322，[主进程](../../src/main/index.ts) 将可能为 `undefined` 的 Folia AI 主题传给必填字段。工作区与固定提交的诊断不同，清理前以届时的完整提交重新检查。
- **未覆盖。** 这是静态审计与局部编译试验。未执行实际清理、发布打包、独立模组启动、联网请求、GPU 或跨平台视觉回归。后续验证按改动选用下列路径，记录独立测试资料、基线和清理后结果。

**改动边界 · 建议回归**

- **所有代码清理** `npm run typecheck`、`npm run lint`、`npm test`、`npm run build`
- **图标、按钮、导航** `npm run test:icons`、`npm run test:components`，构建后依次运行 `node tests/e2e/detail-navigation.mjs`、`node tests/e2e/segment-nav.mjs`、`node tests/e2e/command-palette.mjs`
- **曲库与队列** `npm run test:list-shortcuts`、`node tests/e2e/queue-plan.mjs`、`node tests/e2e/queue-save.mjs`
- **账号、歌词和音源** `npm test -- tests/unit/source-session-restart.test.ts tests/unit/folia-ai-service.test.ts tests/unit/lyric-files.test.ts`，再按边界运行 `npm run test:source-modules`、`npm run test:caption-corpus`
- **引导、迷你窗口、混音** `npm run test:quick-start`、`npm run test:mini`、`npm test -- tests/unit/autoMixNeural.test.ts`。分片变化另做真机对照
- **文档和源码包** `node scripts/check-docs.mjs`，再按[开发指南](../development.md)在干净副本中生成并解压源码包复查。不要覆盖现有交付物

## 复查方法

在仓库根目录运行。前两条按固定提交搜索，可将提交号换成待审版本。最后一条使用本地 TypeScript 检查当前工作区，报告未使用的局部符号和参数，无法单独发现所有无调用导出。

```powershell
git grep -n -w -E 'MiniEdge|ProfileIcon|PreferredQuality|createFrameClock|sliceMsForFrame|clearFoliaAiKey|collectionFolder' bb847e7 -- src tests scripts
git grep -n -E 'isAsyncEncryptionAvailable|VITE_LEGACY_QUICK_START|WAVEfmt |function navigateViews|function moveTabFocus' bb847e7 -- src tests
node node_modules/typescript/bin/tsc --noEmit --noUnusedLocals --noUnusedParameters --pretty false
```

<details>
<summary>复算同内容文件、截图候选与源码包引用差集（PowerShell 和 Node.js 26，只读）</summary>

需要本地 Git 历史。脚本直接读取提交中的文本，沿用本次源码清单的缩进和截图数组格式，不执行打包脚本。若清单结构或文档链接语法变更，应同步调整解析规则。

```powershell
@'
const { execFileSync } = require('node:child_process')
const path = require('node:path').posix
const rev = 'bb847e7'
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 8 * 1024 ** 2 })
const files = git('ls-tree', '-rlz', rev).split('\0').filter(Boolean).map(line => {
  const [meta, file] = line.split('\t')
  const [, , id, size] = meta.split(/ +/)
  return { file, id, bytes: Number(size) }
})
const groups = Object.values(Object.groupBy(files, f => f.id)).filter(g => g.length > 1)
console.log(files.length, groups.length, groups.reduce((s, g) => s + (g.length - 1) * g[0].bytes, 0))
for (const g of groups) console.log(g[0].bytes, g.map(f => f.file).join(' '))

const read = name => git('show', rev + ':' + name)
const script = read('scripts/source.mjs')
const entries = [...script.matchAll(/^  '([^']+)'/gm)].map(m => m[1])
for (const [, name] of script.matchAll(/^    '([^']+)'/gm)) entries.push('docs/screenshots/' + name + '.png')
const packed = file => entries.some(p => file === p || file.startsWith(p + '/'))
const names = new Set(files.map(f => f.file))
const missing = new Set()
let text = ''
for (const { file } of files) {
  if (!/\.(md|html)$/.test(file) || file.startsWith('third-party/')) continue
  const body = read(file)
  text += body + '\n'
  if (!packed(file) || !file.endsWith('.md')) continue
  const plain = body.replace(/^```[\s\S]*?^```.*$/gm, '').replace(/`[^`]*`/g, '')
  for (const m of plain.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)|\b(?:src|href)="([^"]+)"/g)) {
    const target = (m[1] || m[2]).split('#')[0]
    if (!target || /^(?:[a-z]+:|\/\/)/i.test(target)) continue
    const dest = path.join(path.dirname(file), decodeURIComponent(target))
    if (dest.startsWith('docs/') && names.has(dest) && !packed(dest)) missing.add(dest)
  }
}
const shots = files.filter(f => f.file.startsWith('docs/screenshots/') && !text.includes(path.basename(f.file)))
console.log('unlisted targets', missing.size, [...missing].sort())
console.log('review screenshots', shots.length, shots.reduce((n, f) => n + f.bytes, 0))
for (const f of shots) console.log(packed(f.file) ? 'in zip list' : 'repo only', f.file)
'@ | node --input-type=commonjs
```

</details>
