# 轻音 · 六个音源的登录、账号功能与媒体授权验收方案

**设计与实施跟踪 · 2026-12-22**　覆盖网易云音乐、酷狗音乐、QQ 音乐、汽水音乐、酷我音乐和咪咕音乐。初稿只做技术调研。各节的实施记录和[账号实测](../reports/source-account-verification.md)说明已经交付的功能、账号授权和测试范围，其余条目仍为迁移计划。

| 要确认的问题 | 阅读入口 |
| --- | --- |
| 哪些功能先做，已有何基础 | [接入顺序](#1-决策摘要)与[工程现状](#2-从现有工程定位改动) |
| 如何确认用户身份 | [登录交互](#3-登录入口和统一交互)与[会话安全](#4-账号架构与信息安全) |
| 各平台能读写哪些内容 | [逐源接口](#5-逐源移植清单)与[账号功能](#6-账号功能的数据与交互闭环) |
| 如何证明授权与退出生效 | [媒体实测方案](#7-歌曲mv-和下载的授权链路)与[回归与交付](#8-工程验收与发布顺序) |

## 1. 决策摘要

建议先用 **网易云的一首受限歌曲、一支 MV、一份喜欢列表** 做端到端验证。证明账号身份可信、旧的游客限制能够按原资源重新核验、退出后不再命中私有数据，再沿同一流程接酷狗和 QQ。汽水先做歌曲和个人歌单。酷我与咪咕各自保留明确的接入条件。六个音源使用同一套交互，能力按来源和动作单独发布。

| 来源 | 登录投资顺序 | 第一批只读功能 |
| --- | --- | --- |
| 网易云 NC | 1，扫码及身份核验 | 每日推荐、私人 FM、喜欢、歌单、订阅、云盘索引 |
| 酷狗 KG | 2，扫码及会话续期 | 每日推荐、私人 FM、歌单、购买记录、视频收藏 |
| QQ 音乐 QQ | 3，QQ 和微信分开验收 | 日推、个人推荐、喜欢、歌单、收藏专辑与 MV |
| 汽水 QS | 4，扫码后只开已核验能力 | 个人歌单、混合收藏、推荐 |
| 酷我 KW | 等待可用授权链路 | 保留公共歌单、推荐、评论 |
| 咪咕 MG | 等待可用授权链路 | 保留公共推荐、歌曲评论与现有 MV |

| 来源 | 第二批需要独立验证的写入 | 当前关键缺口 |
| --- | --- | --- |
| 网易云 NC | 喜欢、歌单增删曲、订阅、评论互动 | 验证登录后歌曲播放、歌曲下载、MV 与普通视频的不同授权 |
| 酷狗 KG | 歌单成员、MV 收藏、关注、评论 | 确定默认喜欢列表、曲目版本及每次视频授权的用途 |
| QQ 音乐 QQ | 喜欢、歌单、专辑、发布与删除本人评论 | 四版上游凭据与身份模型不一，歌曲取址与 MV 是否使用同一会话待核 |
| 汽水 QS | 歌曲喜欢，其他写操作待补证 | 视频可能只是歌曲载体，评论写入目前只有接口说明可参考 |
| 酷我 KW | 暂不开放 | 指定上游缺登录、本人身份与私有列表闭环 |
| 咪咕 MG | 暂不开放 | 指定上游没有覆盖当前 MV 授权，SQ 登录要求有历史样本 |

**发布条件**　每个动作依次确认平台允许的授权方式、本人身份、资源和操作权限、真实响应、退出隔离。能登录只证明会话可用。能看目录、能听完整内容、能下载文件、能修改云端各有独立判据。缺少官方许可、可用接口或可复现实测的动作保持关闭。运行中遇到临时故障，保留入口和上次成功状态，给出重试或退出选项。

### 证据与范围

以下链接固定到本次读取的提交。日期取 Git 提交时间的 UTC 日期。仓库为社区实现，可用于定位请求语义，线上服务能力及使用许可仍需逐项确认。下文使用上游文件名或函数名标识候选接口，路由以前缀和具体适配器为准。

- 代号 **KG**
  - 仓库及快照 [MakcRe/KuGouMusicApi @ 4fa0ab27](https://github.com/MakcRe/KuGouMusicApi/tree/4fa0ab271129a02b677bfd95b7d4619a090f2d44)
  - 提交日期 2026-12-20 · 采用的线索 扫码、账号、权限、歌单与评论
- 代号 **KW**
  - 仓库及快照 [qyhqiu/kuwoMusicApi @ e8e720b9](https://github.com/qyhqiu/kuwoMusicApi/tree/e8e720b90b4d7e3052078a3380906f2b3349e388)
  - 提交日期 2023-07-25
  - 采用的线索 公开目录、评论、歌曲与 MV 线路
- 代号 **NC**
  - 仓库及快照 [laoshuikaixue/api-enhanced @ 23d9e9d7](https://github.com/laoshuikaixue/api-enhanced/tree/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4)
  - 提交日期 2026-11-20
  - 采用的线索 登录、用户资料、个性化、订阅、评论、媒体
- 代号 **QQ**
  - 仓库及快照 [jsososo/QQMusicApi @ 13b08afd](https://github.com/jsososo/QQMusicApi/tree/13b08afd3180cc74d76fff208956b77a560abd22)
  - 提交日期 2022-07-09 · 采用的线索 早期用户、歌单与推荐路由
- 代号 **QQ**
  - 仓库及快照 [Rain120/qq-music-api @ d05420bf](https://github.com/Rain120/qq-music-api/tree/d05420bf098bd2769866eba81cfd48a6d0c6f50c)
  - 提交日期 2026-08-21 · 采用的线索 公开媒体及旧会话接口
- 代号 **QQ**
  - 仓库及快照 [sansenjian/qq-music-api @ 45d0d275](https://github.com/sansenjian/qq-music-api/tree/45d0d275b590d8c3f99270e7f74135873172c71a)
  - 提交日期 2026-08-27
  - 采用的线索 双通道扫码、个人数据及媒体控制器
- 代号 **QQ**
  - 仓库及快照 [L-1124/QQMusicApi @ 06692aa1](https://github.com/L-1124/QQMusicApi/tree/06692aa1e68e0b5c3fadab75b04fab2b42a84314)
  - 提交日期 2026-12-13
  - 采用的线索 登录生命周期、用户收藏、歌单与评论动作
- 代号 **MG**
  - 仓库及快照 [jsososo/MiguMusicApi @ 2b269488](https://github.com/jsososo/MiguMusicApi/tree/2b269488bdf8f7f1c511b02ba9cf7002995410e8)
  - 提交日期 2021-10-05 · 采用的线索 公开歌曲、歌单和推荐接口
- 代号 **QS**
  - 仓库及快照 [XL1126/SodaMusic-Download @ 6cbe03fb](https://github.com/XL1126/SodaMusic-Download/tree/6cbe03fb68c16473a4f773f6850bbe3b205c18fc)
  - 提交日期 2026-09-25
  - 采用的线索 扫码、个人歌单、推荐与喜欢，另有接口笔记

- **实现**表示快照中存在对应处理代码，包含部分只做转发的模块。**文档线索**表示只能定位到说明或声明。**待补证**表示在这次范围内未建立必要链路，不能推断平台永久不支持。
- **现有**指轻音源码可定位的功能。**历史**指已有报告的具体请求，不能外推到新账号、新地区或当前可用性。**待实测**是本文所有账号能力的统一初始状态。
- 开发前分别核对平台授权范围、应用登记、回调地址、地域、频率及各快照的许可与署名要求。按轻音的 TypeScript 适配器实现已获允许的能力。没有明确授权时不复制上游代码，不启动上游代理，不引入 Python 服务或通用 Cookie 管理网页。付费开通、购买、上传、私信、设备清退等高影响动作另行评审。
- 本文的“云端收藏”指用户在各音乐平台的喜欢、收藏与订阅。同一首歌跨平台保留各自身份。轻音现有 Navidrome、资料同步和 LX 脚本继续使用各自的边界。

## 2. 从现有工程定位改动

- **在设置中选择音源**
  - 现有状态与调用点 [设置导航](../../src/renderer/src/features/settings/SettingsPanel.tsx) 的 `sources`、[音源分区](../../src/renderer/src/features/settings/SourceSettings.tsx) 的 `sourceSections`、[设置组合](../../src/renderer/src/features/settings/Options.tsx)
  - 拟改造内容及必须保留的行为 新增固定的“音源账号”分区，独立于默认搜索来源、LX 和换源设置
- **连接或退出**
  - 现有状态与调用点 [现有连接类型](../../src/shared/connections.ts) 的 `Account` 仅有 `navidrome` 和 `sync`，[凭据保管](../../src/main/integrations/accounts.ts) 已使用系统加密
  - 拟改造内容及必须保留的行为 复用可用性检查和安全写入经验，音乐平台使用独立的会话、权限与删除流程
- **请求目录与媒体**
  - 现有状态与调用点 [来源契约](../../src/services/sources/contract.ts) 的 `SourceAdapter.browse`、`link`、`media` 与 `PlaybackRequest`，[来源移除规则](../architecture/source-modules.md)
  - 拟改造内容及必须保留的行为 增加可选的账号能力与受控请求上下文。未声明的适配器维持游客行为。移除一个来源不应影响其余来源构建
- **打开推荐、翻页、刷新**
  - 现有状态与调用点 [主进程](../../src/main/index.ts) 的 `browseCache` 与各来源目录缓存
  - 拟改造内容及必须保留的行为 只对个人视图分区并绑定会话版本，失效时同步清空翻页游标和旧结果。保留公共推荐
- **阅读与操作评论**
  - 现有状态与调用点 [评论模型](../../src/shared/comments.ts) 的 `commentKinds`、[实际线程路由](../../src/services/catalogue/comments.ts)、[评论面板](../../src/renderer/src/features/comments/Comments.tsx)
  - 拟改造内容及必须保留的行为 复用阅读、楼中楼和分页逻辑，按真实评论来源声明写能力，拒绝把外层曲目 ID 直接用作线程 ID
- **点击红心或收藏资源**
  - 现有状态与调用点 [数据模型](../../src/shared/model.ts) 中 `liked` 本地集合与 `favorites` 实体收藏、[收藏界面](../../src/renderer/src/features/library/Favorites.tsx)
  - 拟改造内容及必须保留的行为 本地红心含义不变。新增按账号分开的远端视图、导入预览及自愿开启的同步
- **播放、拖动、下载**
  - 现有状态与调用点 [取流入口](../../src/services/online.ts)、[权限策略](../../src/services/media/mediaPolicy.ts)、[响应校验](../../src/services/media/mediaResponse.ts)
  - 拟改造内容及必须保留的行为 在 `checkCatalogue` 前提供受控的同源权限复核，在 `resolveLink` 和实际打开媒体时再次校验。保留录音对应、完整性和用途限制

**最小复现目标**　游客搜索得到一条需登录的记录并加入队列。保持该条目不变，登录有权账号，在原页面重试同一档位。观察是否仍被旧 `restricted` 或 `noDownload` 标志拦住，是否错误使用游客缓存，是否由自动换源返回另一录音。退出后重试同一队列项，应重新遵守游客限制。这个用例在接口移植前先写成失败测试。

## 3. 登录入口和统一交互

### 3.1 用户从哪里进入

| 入口 | 游客看到什么 |
| --- | --- |
| 设置 → 音源 → 音源账号 | 列出已安装的六个候选来源。支持授权者显示“登录”，暂缺者显示“仅公开内容”和原因说明<br>**成功返回与异常**　每行显示来源图标与登录状态。核验通过后显示头像、昵称、最近验证时间和退出账号 |
| 主侧栏 → 音源账号 → 登录音源 | 标题右侧的登录按钮打开对话框，与设置共用账号列表、扫码进度和退出操作<br>**成功返回与异常**　登录后标题变为“已登录音源”。选择平台后页头显示头像、昵称和音源，下一行按能力显示推荐、收藏、记录和我的。收藏同步归入收藏，身份核验与会话操作归入我的 |
| 推荐、我的收藏、播放历史 | 保留原有公开或本地内容<br>**成功返回与异常**　登录后按能力显示个性推荐、云端收藏、云端记录。多个平台可用时先选平台，返回时恢复原页面和入口焦点 |
| 歌曲、MV、下载任务 | 确认原因是需登录且该源有入口时显示“登录后重试”。地区、会员、版权、仅试听和未提供地址各有说明<br>**成功返回与异常**　只恢复原资源和用途。播放意图仍有效才重试一次。下载回到同一任务确认，防止重复建单 |
| 评论与资源菜单 | 保留公开阅读。提供“登录后评论”“收藏到 QQ 音乐”等明确指向平台的操作<br>**成功返回与异常**　恢复编辑器或歌单选择器，发布、删除、收藏写入都等待用户再次确认 |
| 命令面板和设置搜索 | 支持“账号、登录、授权、音源名、Account、Sign in”等关键词<br>**成功返回与异常**　先切换到 `sources`，等待目标分区挂载并展开后再滚动与聚焦。覆盖上次停留“本地曲库”、过滤中、设置已打开三种路径 |

首版每源一位活跃用户，可同时连接不同音源。切换账号时先在隔离会话完成新用户核验，显示目标昵称并提醒待同步条数。取消保留原会话。确认后冻结旧账号请求，清掉私有页面和旧游标，不把旧账号的待写操作转交新账号。当前来源切换不等于账号退出。

### 3.2 布局与控件

页面布局沿用[设置分区](../../src/renderer/src/features/settings/SourceSettings.tsx)、[表单样式](../../src/renderer/src/ui/forms.css)和[通用控件](../../src/renderer/src/ui/Controls.tsx)。浮层交互遵循[弹层焦点管理](../../src/renderer/src/ui/useDialogSurface.ts)，复用[菜单](../../src/renderer/src/ui/Popups.tsx)与[工具提示](../../src/renderer/src/ui/Tooltip.tsx)。

下图是布局示意，昵称和时间均为演示数据。

```text
设置 → 音源 → 音源账号
  网易云音乐      小林 · 已验证 14:28                         [退出账号]
  酷狗音乐        未登录                      [登记设备并登录]    [登录]
  QQ 音乐         未登录                                       [登录]
  酷我音乐        仅公开内容 · 暂无可验证的登录方式            [仅在官网登录]

主界面
  已登录音源      [返回]  网易云音乐 · 小林     [推荐] [收藏] [记录] [我的]
    网易云音乐            喜欢的歌曲  我的歌单  收藏专辑  …  [更多]
                          喜欢的歌曲               [刷新] [预览收藏同步]
```

- 账号行按“来源与状态 / 说明 / 一个主操作”三列排布。图标与文字对齐，昵称可截断并提供完整可访问名称。容器不足时说明换到第二行，操作不与名称重叠。平台退出、同步和歌单写入在[主界面](../../src/renderer/src/features/accounts/AccountPage.tsx)单独确认。
- 登录弹层建议最大宽度 440 CSS px，距视口两边至少 16 px，二维码按原比例约 192–224 px 展示。保持实色浅底和完整静区，不加水印、圆角遮挡或滤镜。短视口可滚动，底部动作不覆盖正文。按来源实际可用通道渲染，只有一种时隐藏切换器。
- 复用 `Segments`、`PopupMenu`、`Hints` 和 `data-tip`，文案走既有双语路径。按钮使用现有线性动作图标并提供可访问名称，状态用图形加文字表达。二维码外层沿用主题变量，不依赖红绿区分成功失败。来源图标始终可见，头像缺失或加载失败时显示昵称首字。
- 键盘打开后聚焦通道选择或安全操作。Tab 限制在弹层，Esc、关闭、取消共用取消逻辑。关闭后将焦点还给原按钮，原按钮已卸载则聚焦最近的页面标题。读屏只宣告阶段变化，不逐秒播报倒计时。减弱动效时只更新文字。
- “保持登录”默认关闭。系统无法保护凭据时显示“仅本次使用”，隐藏不可用的持久化选项并解释原因。是否启用云端写入、是否上传播放记录另行选择，均默认关闭。用户可随时在管理页停止同步。

### 3.3 状态机与反馈

| 阶段 | 界面示例（中 / 英） | 主进程动作与边界 |
| --- | --- | --- |
| 游客、准备 | 登录 / Sign in · 正在获取二维码 / Getting a QR code | 用户点击后创建一次性尝试。禁用重复提交，旧账号仍可用 |
| 等待、已扫 | 等待扫码 / Waiting for scan · 请在手机确认 / Confirm on your phone | 每次只允许一个轮询在途。尊重平台间隔、有效期及限流，已扫后不重复创建码 |
| 确认、核验 | 正在确认账号 / Verifying account | 交换会话后请求“我”的稳定身份，核对来源和通道。未取得身份前不持久化、不跳转成功 |
| 成功 | 已登录 / Signed in · 仅本次使用 / This session only | 原子切换有效会话，刷新当前私有分区。明确提示本次是否保存，短暂成功提示不抢焦点 |
| 过期、拒绝、取消 | 二维码已过期 / QR code expired · 重新获取 / Get a new code | 立即撤下旧码、停止轮询。明确拒绝时只显示重新发起或返回。旧确认即使迟到也作废 |
| 离线、限流、风控 | 暂时无法验证 / Verification unavailable · 稍后重试 / Try again later | 区分网络中断与失效。限流遵循服务端时间，需额外核验时引导官方客户端完成，停止自动请求 |
| 会话失效 | 登录已过期，同步已暂停 / Session expired. Sync paused. | 清除失效授权，冻结写入，合并为一次重新登录提示。公共内容仍可访问 |
| 退出 | 退出此账号 / Sign out · 已移除此设备的登录信息 / Sign-in data removed from this device | 先使本地授权失效。仅在平台确认后提示远端已注销，失败时说明如何在官方设备管理中复查 |

保存短期返回意图 `{source, operation, resourceKey, purpose, requestedQuality, routeKey, intentId}`。只在同一主窗口、同一目标、未取消且仍为最新意图时消费一次。打开登录后若用户已切歌、手动暂停、删除下载或关闭详情，不再自动恢复。后台队列遇到登录要求只给行内恢复入口，不连续弹窗。

## 4. 账号架构与信息安全

### 4.1 分层与最小接口

```text
主窗口的账号行、登录弹层、推荐页、评论面板、收藏页
  → preload 白名单方法 → 主进程校验窗口、主框架、参数与用户操作
  → 每源会话管理器 → 来源适配器的身份、目录、权限、评论、收藏实现
  → 限定目标与用途的网络请求 → 平台业务接口
  ← 脱敏视图、分页结果、能力与失败原因
媒体交付另走现有本地播放协议及下载校验，账号凭据停留在主进程
```

- 拟改动位置 **`src/shared/sourceAccounts.ts`、[来源清单](../../src/shared/sources.ts)**
  - 主责 类型、动作能力、可展示状态、稳定错误分类。静态支持与当前用户的权限分开
  - 明确禁止 把“已登录”当作通用写权限或播放许可
- 拟改动位置 [预加载](../../src/preload/index.ts)、[命令校验](../../src/main/commands.ts)、[主进程](../../src/main/index.ts)
  - 主责 明确暴露开始、取消、重验、断开和业务动作。校验来源是否安装、参数大小、枚举、目标资源、当前用户和请求归属
  - 明确禁止 通用网络代理、任意 URL、任意请求头、原始响应、凭据读写接口
- 拟改动位置 **`src/main/integrations/sourceAccounts/`**
  - 主责 会话生命周期、存储、并发刷新、授权窗口、取消与换号隔离
  - 明确禁止 将用户密钥交给渲染层、日志模块、其他音源或脚本
- 拟改动位置 `src/services/sources/<code>/account.ts` 与 [来源契约](../../src/services/sources/contract.ts)
  - 主责 可选实现。适配平台状态码、分页、用户 ID、业务对象和授权请求。由注册表查找
  - 明确禁止 在通用组件中硬编码六套接口或依赖某个必装来源
- 拟改动位置 **`src/main/library/` 与 `src/core/`**
  - 主责 远端快照、差异计算、操作日志、事务提交与撤销本地导入
  - 明确禁止 用不完整的远端一页覆盖本地曲库
- 拟改动位置 **`src/renderer/src/features/settings/`、目录、评论、收藏**
  - 主责 共用一个账号状态订阅和一个登录弹层，每个操作显式绑定来源
  - 明确禁止 让每个页面单独轮询或把账号内容广播给迷你、桌面歌词窗口

建议将契约拆为以下两类。类型示意不代表已添加实现。

```ts
type AccountView = {
  source: string
  phase: 'guest' | 'checking' | 'active' | 'offline' | 'expired'
  displayName?: string
  storage: 'none' | 'memory' | 'protected'
  verifiedAt?: number
  capabilities: string[]
  revision: number
}

type AccountAction =
  | { kind: 'start'; source: string; channel: string; remember: boolean }
  | { kind: 'cancel'; attemptId: string }
  | { kind: 'verify' | 'disconnect'; source: string; revision: number }

type ViewerContext = {
  source: string
  partition: string
  generation: number
  signal: AbortSignal
}
```

`AccountView` 为主窗口专用投影。`ViewerContext` 由主进程生成，内部绑定真实用户和请求执行器，IPC 不接受调用者指定账号 ID 或分区。`channel` 和能力名由注册表收窄为枚举。评论、歌单与同步用独立的具名业务命令。写操作携带预期账号版本及目标，执行前重新检查所有权和权限。拒绝过长内容、无效页码、跨源标识、超量批次、已过期的同步预览及非主框架消息。

### 4.2 登录与会话生命周期

1. **选择通道。** 有正式原生应用授权时优先使用系统浏览器、授权码和 PKCE，校验一次性 `state`、预期提供方、精确回调及有效期。若平台允许回环回调，仅临时绑定本机并在完成或超时后关闭。参考 [RFC 8252](https://www.rfc-editor.org/rfc/rfc8252.html) 和 [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700.html)。不假定六家提供 OAuth，也不将扫码协议称作统一 OAuth。
2. **扫码。** 使用来源允许的官方扫码确认流程。主进程保管授权挑战、会话及过期时间。仅向发起弹层短暂传递受大小限制的二维码图像、尝试 ID 和阶段。码不进入全局状态、截图测试、历史或崩溃日志。轮询按上游规则执行，未规定时设置保守上限与总截止时间。可参考 [RFC 8628 的轮询与过期处理](https://www.rfc-editor.org/rfc/rfc8628.html#section-3.5)，平台私有状态码仍逐源映射。
3. **隔离。** 如确需且平台允许使用网页，使用独立的临时 [Electron Session](https://www.electronjs.org/docs/latest/api/session) 分区，不使用 `persist:`，开启沙箱、上下文隔离和网络安全，关闭 Node 集成，不向远端页注入主窗口预加载。按通道限定导航、重定向和新窗，禁止无关权限与文件下载。只处理明确授权回调，遵循 [Electron 安全指南](https://www.electronjs.org/docs/latest/tutorial/security)。不提供导入浏览器会话、粘贴 Cookie、代填密码或自动确认。
4. **确认身份。** 平台确认后仍需以此会话读取本人信息，要求可信稳定标识和来源匹配。公开用户主页、可任填的用户 ID、会员标记、HTTP 200 或带头像都不足以通过。身份不一致时销毁候选会话。通道切换、刷新二维码、窗口销毁和超时都中止原尝试。
5. **恢复与续期。** 启动只加载用户选择保留的账号。使用前重验，验证期间不展示旧私有缓存。每源每会话仅允许一个刷新请求，其余只读请求等待并最多重放一次。明确凭据过期且无可用刷新时要求重登。网络失败保留受保护记录，标为待验证。业务拒绝不触发刷新循环。写请求超时先核对结果。
6. **退出。** 先递增 `generation`、阻断新请求、取消在途读取与轮询，停止依赖原授权的播放和下载，不影响其他来源或纯本地播放。若支持，使用隔离的短期引用尝试注销当前设备，随后无条件销毁会话、二维码、存储、私有缓存和同步映射。已发出的写入可能已生效，退出前提示用户核对。不能把本地清理成功描述为平台全部设备已退出。

### 4.3 存储、缓存与隐私

| 数据 | 默认值与保留期 | 删除、恢复与异常 |
| --- | --- | --- |
| 扫码挑战、临时回调、一次性地址 | 仅在主进程内存中，限单次尝试或授权期限 | 完成、刷新、取消、超时、窗口销毁即删除。对跳转和跨域重做目标校验，拒绝非预期协议 |
| 会话材料 | 默认仅本次使用。勾选保持后按资料目录、来源和本地随机账号键分开加密，最长保留到失效或用户退出 | 系统保护不可用时不得明文降级。解密失败提示重连并提供删除入口，不在后台覆盖损坏文件 |
| 个人推荐、用户资料、评论互动状态 | 私有内存缓存，建议上限 5 分钟，日推还要受平台换日、手动刷新和会话版本约束 | 退出、换号、身份失效清除。远端私有标题和头像也不落入公共搜索历史、图片缓存或窗口快照 |
| 同步基线、成对资源 ID、待核对操作 | 只有启用同步并具备安全存储才持久化。仅记录完成同步需要的 ID、版本、动作和状态，完成核对后删除操作明细 | 停止同步时可清除基线，退出强制清除，重新绑定必须预览。无保护时仅允许当次预览或显式本地导入 |
| 用户确认导入的本地收藏、已获准保存的完整文件 | 服从现有曲库和文件管理规则。导入前明确会保留哪些曲名、来源和 ID | 退出不会删除。用户可从本地列表移除或撤销该次新增。不能连带删除原有歌曲或平台内容 |

复用 [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage) 的异步可用性检查及加解密。Linux 检测到 `basic_text` 或 `unknown` 时仅在内存中运行。主进程固定目录和文件名，限制权限，临时文件也仅写密文，原子替换并带结构版本。系统加密无法防止已控制同一用户进程的程序，仍须最小化存储。旧配置缺字段视为游客、未保持、未同步，损坏数据不触发云端删除。

**网络边界**　仅在指定音源的受信业务主机上按需附带该账号授权。每跳重验协议、域名、端口和目标，拒绝任意地址、回环及内网转发。授权回调使用单独限定的本机监听器。图片、媒体 CDN、外部解析、LX、浏览器外链和其他音源默认不携带账号材料。对必须绑定平台许可的流，只通过受控交付链路访问。原始链接不得进入复制菜单、遥测、错误消息或导出。

**缓存键**　至少包括 `source / guest 或 accountPartition / generation / operation / kind / canonicalId / purpose / quality / filters / cursor`，推荐附日期或批次。并发去重也用相同边界。返回、落缓存、状态广播、下载续传和文件提交前检查版本。默认不把需账号授权的流写入可被游客复用的磁盘音频缓存。资料备份、同步导出、调试包、最近浏览、剪贴板及外部脚本排除凭据、账户映射与待写日志。

## 5. 逐源移植清单

| 音源 | 优先核对 |
| --- | --- |
| [网易云音乐 NC](#51-网易云音乐-nc) | 扫码后能否确认本人身份，续期和退出是否生效 |
| [酷狗音乐 KG](#52-酷狗音乐-kg) | 区分喜欢列表与自建歌单，保留成员标识 |
| [QQ 音乐 QQ](#53-qq-音乐-qq) | 确认扫码方式与歌曲、MV 请求使用同一身份 |
| [汽水音乐 QS](#54-汽水音乐-qs) | 核对歌曲与个人歌单的访问范围 |
| [酷我音乐 KW](#55-酷我音乐-kw) | 区分公共推荐和个人日推 |
| [咪咕音乐 MG](#56-咪咕音乐-mg) | 区分公共取址与需要账号授权的操作 |

本节的“接入”均为待实施项。先验证一次登录到身份确认，再逐个开放读取和写入。对每个候选操作保存脱敏契约样本，记录必需输入、返回身份、成功业务码、游标、限制与撤销方式。只读结果为空时先核对账号与分页，不自动切到其他非等价接口。

### 5.1 网易云音乐 NC

[轻音取流实现](../../src/services/sources/nc/playback.ts) · [既有接口排查](../reports/netease-api-audit.md) · [匿名验证边界](../reports/netease-api-verification.md)

| 用户能力 | 上游实现及动作 |
| --- | --- |
| 扫码与续期 | [login_qr_key](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/login_qr_key.js) → [login_qr_create](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/login_qr_create.js) → [login_qr_check](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/login_qr_check.js) → [login_status](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/login_status.js)、`user_account`，续期 [login_refresh](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/login_refresh.js)，退出 `logout`<br>**在轻音中的落点和验收重点**　以扫码响应内层状态区分等待、确认、失效和成功。读取本人账号和资料 ID，处理新用户缺资料。外层成功不能直接设为已登录 |
| 个人推荐 | [recommend_songs](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/recommend_songs.js)、`recommend_songs_v1`、`recommend_resource`、[personal_fm](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/personal_fm.js)<br>**在轻音中的落点和验收重点**　每日歌曲、推荐歌单、私人 FM 分卡呈现。按真实歌曲 ID 去重，保留推荐理由。播放下一首与 `fm_trash`、`recommend_songs_dislike` 分开，后两者为主动反馈 |
| 喜欢与歌单 | [likelist](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/likelist.js) 与 [like](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/like.js)、`like_v1`，`user_playlist`、`playlist_detail`、`playlist_track_all`、[playlist_tracks](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/playlist_tracks.js)、`playlist_subscribe`<br>**在轻音中的落点和验收重点**　本人 UID 取喜欢 ID，再分批补详情。歌单按所有者分自建及收藏。增删曲传目标歌单和原生曲目 ID，重读成员确认。审查上游多次调用路径，避免重复写 |
| 订阅与个人资料 | `album_sublist / album_sub`、`artist_sublist / artist_sub`、`mv_sublist / mv_sub`、`dj_sublist / dj_sub`、`record_recent_song / record_recent_video`、[user_cloud](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/user_cloud.js)、`user_cloud_detail`<br>**在轻音中的落点和验收重点**　各资源独立分页和取消订阅。云盘文件、最近播放与喜欢分栏，首版只读，不并入本地播放统计。账号未授权访问的详情保留占位 |
| 评论 | [comment_new](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/comment_new.js)、`comment_floor`、[comment_add](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/comment_add.js)、[comment_reply](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/comment_reply.js)、`comment_like`、`comment_delete`、`user_comment_history`<br>**在轻音中的落点和验收重点**　由实际资源类型解析线程。发送时带正文，回复绑定父评论，点赞带目标状态，删除只允许本人。先在歌曲验证，再逐类开放 MV、歌单、专辑、电台与节目 |
| 歌曲与视频 | `vip_info`、`song_purchased`、`check_music` 提供线索。[song_url_v1](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/song_url_v1.js) 与 [song_download_url_v1](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/song_download_url_v1.js) 分用途。[mv_url](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/mv_url.js) 和 [video_url](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/video_url.js) 分对象<br>**在轻音中的落点和验收重点**　歌曲按 `id + level` 请求并记录实际档位和时长，核验试听、版权和下载授权。MV 用 MV ID，普通视频另用视频标识，不拿封面或预告算成功。禁用上游替代音源选项 |

**先做的对照**　历史匿名报告记录下载专用接口出现业务码 `301`。复测时分别记录会话重验、播放地址、下载地址及限权响应。不能把某个接口的 `301` 统一解释为整个平台登录失效。准备本人已喜欢和明确未喜欢的歌曲各一首，核对列表分页、切换状态、官方客户端回读与撤销。私人 FM 的下一批不能因网络重试产生额外的“不喜欢”。

### 5.2 酷狗音乐 KG

**实施记录 · 2026-12-22**　[账号适配器](../../src/services/sources/kg/account.ts) 已接入「设置 → 音源 → 音源账号」。[分项结果](../reports/source-account-verification.md#酷狗媒体与汽水扫码复测) 区分真实账号、空列表、离线契约和被拒请求。下方上游清单还列出了待实施的能力。

**环节 · 已实现的处理与限制**

- **二维码** 复用账号面板。调用 HTTPS 的 `/v2/qrcode` 取得官方 PNG，使用同一临时会话轮询 `/v2/get_userinfo_qrcode`。补齐请求公共参数后，原有 20010 不再复现。1 等待、2 待手机确认、4 进入本人复核、0 过期。取消、超时、退出后中止请求，销毁会话
- **身份** 原计划中的 `user_info` 在当前网络下证书主机名不匹配。改用 [user_detail](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/user_detail.js) 对应的 HTTPS 网关 `/v3/get_my_info`。扫码确认的用户编号绑定本次会话。本人响应有编号时必须一致，缺少编号时要求同会话授权请求成功且昵称和扫码结果一致。单凭昵称、公开资料或扫码状态均不能登录
- **每日推荐** [everyday_recommend](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/everyday_recommend.js) 读取 `song_list`。复用酷狗歌曲映射，保留发行版本与音频哈希，播放仍按原有媒体策略核验
- **推荐与账号资料** [栏目适配器](../../src/services/sources/kg/feeds.ts) 接入私人 FM、风格推荐、历史日推、最近播放、会员状态、已购歌曲与专辑、关注和粉丝。历史日推按日期和分组名二次读取，最近播放按当前会话保存分页位置。视频收藏、赞过的视频和云盘仅展示列表。会员信息不参与放行判断
- **歌单与喜欢** [同步实现](../../src/services/sources/kg/likes.ts) 按系统角色、创建者、类型和删除标志确认“我喜欢”，要求成员数完整。通过原生曲目编号对比，添加时重新核对发行版本和哈希，移除必须取得唯一的云端文件编号。本人目录刚确认的零计数只用于展示和只读预览，打开空歌单时重新核对目录。非空预览与所有写入仍需完整成员。收到 20028 或 34139 暂停重复请求并清除旧预览
- **续期和设备** 使用 HTTPS 网关调用登录服务。返回凭据后重新核验本人。未证明延期时保留原状态并提示。普通扫码不登记设备。「登记设备并登录」单独确认后才尝试[上游设备登记](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/register_dev.js)，仅发送随机实例标识与应用名称，不克隆手机参数。本轮未做真实登记，不能保证解除 20028
- **评论** [评论适配器](../../src/services/integrations/kgComments.ts) 按歌曲、专辑和歌单分池。最新列表使用授权会话，热门列表继续公开阅读。回复和删除都重新读取已查看的原页，删除另核对本人身份。只展示平台提供的本人点赞状态，上游缺少可确认的赞与撤销接口
- **歌曲和 MV** 凭据只在当前账号的酷狗 HTTPS 媒体请求中使用。歌曲按用途取址，视频逐次检查与资源相符的许可。退出时终止账号请求，播放地址不写入曲库。两个公开样本的游客和登录对照均已完成
- **回归** `node tests/live/source-account-read.mjs KG --cancel` 验证撤销，`KG --login` 在轻音内显示二维码并由本人确认。[真实结果及限制](../reports/source-account-verification.md#酷狗媒体与汽水扫码复测) 单独登记

[轻音授权判断](../../src/services/sources/kg/availability.ts) · [取流实现](../../src/services/sources/kg/playback.ts) · [历史验证](../reports/kugou-api-verification.md)

- 用户能力 **酷狗扫码**
  - 上游实现及动作 [login_qr_key](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/login_qr_key.js) → `login_qr_create` → [login_qr_check](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/login_qr_check.js) → [user_info](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/user_info.js)，[login_token](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/login_token.js) 刷新
  - 在轻音中的落点和验收重点 上游注释为 1 等待、2 待手机确认、4 授权成功、0 过期，先做状态样本再实测。状态 4 后核对本人 ID。微信及 QQ 通道单独评审，不能复用 QQ 音乐会话。禁止代用户授权
- 用户能力 **推荐与权益说明**
  - 上游实现及动作 [everyday_recommend](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/everyday_recommend.js)、`everyday_history`、`personal_fm`、`user_history`、`user_vip_detail`、`user_purchased_songs`、`user_purchased_albums`
  - 在轻音中的落点和验收重点 日推、往期、私人 FM、最近播放和已购分区。会员及购买用于解释结果，不能单独授予文件访问
- 用户能力 **歌单与喜欢**
  - 上游实现及动作 [user_playlist](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/user_playlist.js)、[playlist_track_all_new](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/playlist_track_all_new.js)<br>[playlist_add](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/playlist_add.js)、[playlist_del](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/playlist_del.js)<br>[playlist_tracks_add](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/playlist_tracks_add.js)、`playlist_tracks_del`<br>`playlist_tracks_sort`、`playlist_update`
  - 在轻音中的落点和验收重点 保留所有者、平台列表 ID、全局收藏 ID、专题 ID 和成员标识。先证明默认喜欢列表角色，不按标题硬猜。收藏歌单、取消收藏、编辑自建列表、移出单曲各用不同命令。排序先核对完整版本
- 用户能力 **其他收藏**
  - 上游实现及动作 `user_video_collect`、[mv_collect](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/mv_collect.js)、`mv_collect_del`、`artist_follow / artist_unfollow`、`user_cloud / user_cloud_url`
  - 在轻音中的落点和验收重点 MV 收藏与歌手关注分别验证，云盘只展示本人资源，不将私有链接保存到收藏元数据
- 用户能力 **评论**
  - 上游实现及动作 `comment_music`、[comment_music_send](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/comment_music_send.js)、[comment_floor_send](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/comment_floor_send.js)、`comment_music_del`、`comment_playlist_send`、`comment_album_send`
  - 在轻音中的落点和验收重点 保留曲目哈希、评论所属资源和父层标识。歌曲主评、楼中楼、歌单、专辑分别解释返回码。视频弹幕不并入评论。未确认删除能力的类型不显示删除操作
- 用户能力 **歌曲与 MV**
  - 上游实现及动作 [privilege_lite](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/privilege_lite.js)、`song_url`、[song_url_auth](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/song_url_auth.js)、[song_url_new](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/song_url_new.js)，[video_privilege](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/video_privilege.js) 和 [video_url](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/video_url.js)
  - 在轻音中的落点和验收重点 按曲目哈希、发行版本和档位绑定。根据已验证契约选一条取址实现，禁止授权拒绝后轮询其他实现。视频按 `play / download` 分别验证授权，再核对文件哈希、大小及清晰度

**先做的对照**　既有报告的 `32155307` 在匿名请求下被拒绝，可作为候选负例，先确认今天仍指向同一资源。另选一首确定获权的歌曲与对应 MV 对照。旧报告仅取得部分 HTTP 206 首段，仍需实际连续解码和单独下载。会话刷新后检查原歌单所有者与成员 ID，避免把取消收藏误写为删除自建歌单。

### 5.3 QQ 音乐 QQ

**实施记录 · 2026-12-22**　[账号适配器](../../src/services/sources/qq/account.ts) 拆分推荐、收藏和我的栏目。[实测报告](../reports/source-account-verification.md#qq-音乐与酷狗登录复测) 记录各接口、样本、原状态和恢复结果。

- 猜你喜欢使用登录后的私人电台。雷达、首页歌单和推荐歌单请求携带当前会话。首页按已见楼层续页，推荐歌单使用平台返回的位置。旧版每日推荐和私人 FM 请求均返回 500003，保留失败记录。
- 歌曲评论按会话读取，不复用游客缓存。回复、删除或投票先核对本会话读过的评论、所在歌曲与当前服务端状态。真实账号验证了赞和取消赞，发布、回复、本人删除仅通过离线样本。
- 喜欢目录使用 201，按原生 MID 与本地同源歌曲比较，详情按 MID 对齐。重复、缺页、被过滤或归属不符会中止同步。网页直写返回业务码 80105，轻音使用当前隔离会话打开官网歌曲页，由本人确认。每次只打开一首，关窗后重新验证身份并回读状态。预览、导入、官网确认和恢复均已实测。
- 歌曲与 MV 在登录前后都验证了同一资源的连续解码。缺少下载授权时不保存文件。MV 的整体和分档许可同时生效，显式拒绝优先，详见[媒体对照](../reports/source-account-verification.md#qq-音乐媒体对照)。未验证会员专属档位和真实下载成品。

[轻音取流实现](../../src/services/sources/qq/playback.ts) · [已有 QQ 接口排查](../reports/qq-api-audit.md)

四个仓库共享一份轻音账号视图。优先以一个已获准且能完成全流程的实现为主线，其他版本用于核对字段含义和补足用例。禁止把不同应用、登录通道或用户的授权材料拼在同一次请求中。

- 上游 **jsososo**
  - 可复用的业务线索 [用户路由](https://github.com/jsososo/QQMusicApi/blob/13b08afd3180cc74d76fff208956b77a560abd22/routes/user.js) 的 `detail / songlist / collect/songlist / collect/album`，[歌单路由](https://github.com/jsososo/QQMusicApi/blob/13b08afd3180cc74d76fff208956b77a560abd22/routes/songlist.js) 的 `add / remove / create / delete / collect`，[推荐路由](https://github.com/jsososo/QQMusicApi/blob/13b08afd3180cc74d76fff208956b77a560abd22/routes/recommend.js) 的 `daily`
  - 取舍 用于核对旧数据和动作语义。旧版全局 Cookie 及读写接口会混淆多账号归属，禁止移植。按网页找日推的方案需要重新验证
- 上游 **Rain120**
  - 可复用的业务线索 [路由表](https://github.com/Rain120/qq-music-api/blob/d05420bf098bd2769866eba81cfd48a6d0c6f50c/src/routes/router.ts) 中 `/getRecommend`、[getMusicPlay](https://github.com/Rain120/qq-music-api/blob/d05420bf098bd2769866eba81cfd48a6d0c6f50c/src/controllers/getMusicPlay.ts)、[getMvPlay](https://github.com/Rain120/qq-music-api/blob/d05420bf098bd2769866eba81cfd48a6d0c6f50c/src/controllers/getMvPlay.ts)
  - 取舍 用于区分歌曲 `songmid`、播放路径 `purl` 和 MV 的 `vid`。`getCookie/setCookie` 无法证明本人登录，不开放给渲染进程
- 上游 **sansenjian**
  - 可复用的业务线索 [接口清单](https://github.com/sansenjian/qq-music-api/blob/45d0d275b590d8c3f99270e7f74135873172c71a/src/routes/api-metadata.ts)、[getQQLoginQr](https://github.com/sansenjian/qq-music-api/blob/45d0d275b590d8c3f99270e7f74135873172c71a/src/services/apis/user/getQQLoginQr.ts) / `checkQQLoginQr`、`getWXLoginQr` / [checkWXLoginQr](https://github.com/sansenjian/qq-music-api/blob/45d0d275b590d8c3f99270e7f74135873172c71a/src/services/apis/user/checkWXLoginQr.ts)、[getUserLikedSongs](https://github.com/sansenjian/qq-music-api/blob/45d0d275b590d8c3f99270e7f74135873172c71a/src/services/apis/user/getUserLikedSongs.ts)、`getUserPlaylists / getUserCollections / getUserFavMv`
  - 取舍 对照 TypeScript 的扫码和读取接口。喜欢列表实现仍读取全局会话，须改成绑定当前用户的请求。[歌曲控制器](https://github.com/sansenjian/qq-music-api/blob/45d0d275b590d8c3f99270e7f74135873172c71a/src/controllers/getMusicPlay.ts) 处理请求会话，[MV 控制器](https://github.com/sansenjian/qq-music-api/blob/45d0d275b590d8c3f99270e7f74135873172c71a/src/controllers/getMvPlay.ts) 需单独证明同一身份确实随请求生效
- 上游 **L-1124**
  - 可复用的业务线索 身份与资料<br>[登录与续期](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/login.py)、[用户数据](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/user.py)<br>写入操作<br>[歌单写入](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/songlist.py)、[专辑收藏](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/album.py)、[评论写入](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/comment.py)<br>内容读取<br>[推荐](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/recommend.py)、[歌曲](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/song.py)、[MV](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/mv.py)
  - 取舍 用于确认会话生命周期和读写配对。只移植经授权且通过契约测试的业务语义。Python 类型和占位身份不直接带入轻音

**具体操作与验证**

1. **登录。** QQ 和微信各走一次获取二维码、扫码、拒绝、成功、过期、刷新、退出。对照 `get_qrcode / check_qrcode / check_expired / refresh_credential / logout`。手机号与移动端扫码是独立通道，首版不开放短信输入。用授权返回的主体与可信本人接口交叉核对，`getUserDetail / get_homepage` 必须排除查到任意公开主页的情况。数字账号、加密用户标识和微信映射分别保存，不按昵称或头像合并。
2. **个性化。** [getDailyRecommend](https://github.com/sansenjian/qq-music-api/blob/45d0d275b590d8c3f99270e7f74135873172c71a/src/services/apis/recommend/getDailyRecommend.ts)、[getPersonalRecommend](https://github.com/sansenjian/qq-music-api/blob/45d0d275b590d8c3f99270e7f74135873172c71a/src/services/apis/recommend/getPersonalRecommend.ts) 和 `get_home_feed / get_guess_recommend / get_radar_recommend` 对应每日、猜你喜欢和雷达。上游有可选会话与 `login: 0` 路径。只有确认真实身份参与且结果符合本人受控样本才标“为我推荐”。无法确认时显示公共推荐。`getListeningCalendar`、`get_music_gene` 和 `get_dislike_list` 单独申请读取。
3. **收藏。** 用 `get_fav_song / get_created_songlist / get_fav_songlist / get_fav_album / get_fav_mv` 对照分页。喜欢用 `like_song / unlike_song`，收藏歌单用 `fav_songlist / unfav_songlist`，收藏专辑用 `fav_album / del_fav_album`。自建歌单的 `create / add_songs / del_songs / reorder_songs / delete` 按所有者与目录 ID 验证。MV 有读取证据，写入仍待补证。记录 `songid` 与 `songmid` 的真实对应，禁止把一个强转为另一个。
4. **评论。** `get_hot_comments / get_new_comments` 复用现有阅读。用 `add_comment / delete_comment` 先验证一条本人歌曲评论的发出、回读、删除。逐类确认父评论、点赞与视频资源的参数，未证实的动作保持关闭。
5. **取址。** 将 `get_song_urls` 与 `CgiGetVkey` 的每项结果对齐到原曲及真实文件档位。`get_mv_urls / GetMvUrls` 核验 `vid` 和清晰度。历史《晴天》样本出现 `104003`，另外覆盖 `104004`、`104013`、地址为空、带地址但明确拒绝、试听与媒体错配。业务拒绝优先于地址。若无独立下载授权依据，只报告播放结果。

### 5.4 汽水音乐 QS

**实施跟踪 · 2026-12-22**　[汽水适配器](../../src/services/sources/qs/account.ts) 对照[上游扫码配置](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/server/config/qishui-auth.js) 补齐二维码创建与检查参数，兼容秒、毫秒时间戳和相对秒数，单独处理 2156。只接受本次独立会话中由平台设置的登录状态，不读取本机其他应用的数据。明确确认后还需通过本人查询，未通过时不开放个人栏目。

| 阶段 | 当前可验证结果 | 下一步验收 |
| --- | --- | --- |
| 登录 | 取码、等待、取消和回到游客通过。复测确认 7 可伴随频率限制，弹窗和设置同步停止轮询并等待手动重试。未确认本人 | 扫码观察手机确认及本人查询，区分服务拒绝、超时、主动取消和账号切换 |
| 推荐 | 仅首页传两项首屏标志为真，按平台续页标记加载。已覆盖嵌套卡片，未取得本人的真实返回 | 统计曲目条数、缺失量和时长，核对首条可播放项目，不上报模拟播放 |
| 歌单与混合收藏 | [个人栏目](../../src/services/sources/qs/accountTracks.ts) 按会话、账号和歌单隔离详情游标，校验自建歌单归属和详情编号。混合收藏不能作为完整的喜欢清单 | 对照本人列表、空列表、非歌曲条目、跨页去重和断开再登录。未授权本轮写入 |
| 媒体 | 暂无本轮登录态播放或下载证据 | 先确认载体和授权范围，对同一首歌分开验证播放、下载。视频载体不能单独证明存在 MV |

复测见[账号记录](../reports/source-account-verification.md#酷狗媒体与汽水扫码复测)。下表列出当前固定版本的上游实现和后续目标。

[轻音来源声明](../../src/services/sources/qs/manifest.ts) 当前 `video: false`，[取流实现](../../src/services/sources/qs/playback.ts) 按歌曲 ID 和实际档位校验。上游下载工具里的“视频”需要先确定资源含义。

- 证据 实现 · [auth-qrcode](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/server/apis/auth-qrcode.js)、[auth-qrcode-status](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/server/apis/auth-qrcode-status.js)、[auth-profile](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/server/apis/auth-profile.js)
  - 拟接入方式 对应扫码创建、状态和 `/luna/pc/me`。将 `new / scanned / confirmed` 映射到统一状态，再读取本人
  - 验收重点 确认主体、拒绝、失效、换号。未证实安全续期前要求重登。排除文件导入登录和明文会话保存
- 证据 实现 · [me-playlists](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/server/apis/me-playlists.js)、[playlist-detail](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/server/apis/playlist-detail.js)、[me-collection-mixed](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/server/apis/me-collection-mixed.js)
  - 拟接入方式 歌单索引、详情和 `/luna/pc/me/collection/mixed` 分别分页
  - 验收重点 混合结果按类型拆分，未知项只占位。区分歌单归属、曲目收藏及其他收藏，未遍历全部类型时禁止反推删除
- 证据 实现 · [recommend-song-tab](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/server/apis/recommend-song-tab.js)、[recommend-like](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/server/apis/recommend-like.js)
  - 拟接入方式 推荐页与歌曲喜欢。`like` 和 `unlike` 对应 `/luna/me/collection/track` 与其 `/delete` 操作
  - 验收重点 以曲目 ID 确认一次变更，回读本人收藏。[recommend-play-report](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/server/apis/recommend-play-report.js) 涉及行为上报，独立征得同意，禁止模拟播放或在预加载时上报
- 证据 实现 · [track-v2](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/server/apis/track-v2.js)、[video-v2](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/server/apis/video-v2.js)
  - 拟接入方式 `/luna/pc/track_v2` 用于曲目与版本信息，`/luna/pc/video_v2` 作为媒体元数据证据
  - 验收重点 核验 track、载体、音轨与时长。只有明确可播放的公开格式或平台允许的交付才接入。受保护内容保持受限，无独立 MV 身份时不开放 MV
- 证据 文档线索 · [歌单与收藏](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/docs/汽水音乐API接口文档/用户歌单与收藏接口.md)、[评论与社交](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/docs/汽水音乐API接口文档/评论商业化与社交接口.md)
  - 拟接入方式 以 `/luna/pc/comments` 为列表入口。以下子路径分别对应楼层、发送、删除和互动。<br>`/{comment_id}/replies` · `/create` · `/delete` · `/action`
  - 验收重点 先保留轻音现有歌曲评论。逐个证明父评论、主体、操作状态及可回读性，再开放写操作。不得仅凭文档路径宣称可用

### 5.5 酷我音乐 KW

- **请求从哪里发出**　对照[上游路由](https://github.com/qyhqiu/kuwoMusicApi/blob/e8e720b90b4d7e3052078a3380906f2b3349e388/app/router.ts)与[请求服务](https://github.com/qyhqiu/kuwoMusicApi/blob/e8e720b90b4d7e3052078a3380906f2b3349e388/app/service/BaseService.ts)。
- **资源如何返回**　分别看[歌曲](https://github.com/qyhqiu/kuwoMusicApi/blob/e8e720b90b4d7e3052078a3380906f2b3349e388/app/service/playUrl.ts)、[MV](https://github.com/qyhqiu/kuwoMusicApi/blob/e8e720b90b4d7e3052078a3380906f2b3349e388/app/service/mv.ts)和[评论](https://github.com/qyhqiu/kuwoMusicApi/blob/e8e720b90b4d7e3052078a3380906f2b3349e388/app/service/comment.ts)。
- **现有行为**　比较[轻音实现](../../src/services/sources/kw/playback.ts)与[历史排查](../reports/kuwo-api-audit.md)。

- **保留**　`/kuwo/url`、<code>/kuwo/<wbr>mv_url</code>、`/kuwo/comment`、`/kuwo/musicList`、`/kuwo/rec_gedan`、`/kuwo/playList` 可对照公开取址、评论和歌单。轻音原有区域判断、`MUSIC_` 前缀规范化、付费、试听、占位地址及版本核对继续有效。热门推荐不能标为个人日推。
- **缺口**　指定路由未构成“登录 → 当前用户 → 私有列表 → 续期或退出”。公共请求所需的站点会话不代表本人授权。设置只显示可用范围及说明，账号状态不伪装为“登录失败”。
- **后续接入条件**　取得平台允许的授权通道与本人查询后，先用已知私有歌单确认读权限。分别以 `rid` 复核歌曲与 MV 的用户绑定、档位及下载许可。自建歌单成员、喜欢、评论写入需另找明确接口和配套回读。确认前只跑游客及离线拒绝用例。

### 5.6 咪咕音乐 MG

- **请求从哪里发出**　对照[上游入口](https://github.com/jsososo/MiguMusicApi/blob/2b269488bdf8f7f1c511b02ba9cf7002995410e8/routes/index.ts)与[请求封装](https://github.com/jsososo/MiguMusicApi/blob/2b269488bdf8f7f1c511b02ba9cf7002995410e8/util/request.ts)。
- **公共目录**　分别看[歌曲路由](https://github.com/jsososo/MiguMusicApi/blob/2b269488bdf8f7f1c511b02ba9cf7002995410e8/routes/song.ts)、[歌单路由](https://github.com/jsososo/MiguMusicApi/blob/2b269488bdf8f7f1c511b02ba9cf7002995410e8/routes/playlist.ts)和[推荐路由](https://github.com/jsososo/MiguMusicApi/blob/2b269488bdf8f7f1c511b02ba9cf7002995410e8/routes/recommend.ts)。
- **现有行为**　对照[轻音歌曲](../../src/services/sources/mg/playback.ts)和[轻音 MV](../../src/services/sources/mg/video.ts)，核查[历史验证](../reports/migu-api-verification.md)。

- **保留**　上游歌曲 `/url`、歌单、推荐 `/playlist` 可用于公共接口对照。该快照未提供与轻音当前 MV 对应的登录闭环，不替换现有播放链路。本人推荐、喜欢、评论发送、云端歌单和下载授权均待补证。
- **优先复测**　旧报告中 8 支标有 SQ 的 MV 返回 `000001` 并提示登录，HQ 只核验到首个 TS 包。保留原 MV 的 `contentId / copyrightId` 和档位，确认完整提示与无地址、无订购或次数信息等条件均匹配时，才沿用现有允许的同视频 HQ/PQ 独立请求。单凭 `000001` 不降档、不推断会员身份。
- **后续接入条件**　取得可用身份契约后，按同一 MV 的 SQ、HQ、PQ 逐一核对。验证响应身份、业务结果、订购状态、清单、首尾分段与下载权。歌曲侧分别保留版权 ID、内容 ID、真实码率和版本。明确被拒绝、仅试听、缺少密钥许可的内容停止，不以其他档位成功替代原结果。

## 6. 账号功能的数据与交互闭环

### 6.1 个性化推荐

- **页面。** 在已有发现区域提供“为我推荐”，保留原有公共推荐。按能力显示每日歌曲、推荐歌单、私人 FM 或雷达，每组独立加载、刷新和重试。卡片沿用现有歌曲行、封面占位、详情菜单、播放与加入队列。标题明确来源，可显示平台给出的推荐理由。无理由时留空。
- **请求。** 明确区分 `public / viewer / unknown`。确有本人身份且上游接受个人上下文时才能标记为个人结果。游客、账号 A 和账号 B 的缓存完全独立。每日列表按来源日期刷新，日期不可知时使用短缓存和手动刷新。游标流按批次去重，返回上一页保留位置。手动刷新失败保留同一账号旧列表和更新时间。
- **空态。** 新用户没有历史时显示“这个账号暂时没有推荐”，给出“浏览热门”。过期、无权、网络失败独立反馈。服务端退回公共数据时切回带明确标签的公共区域。不能用补齐热门歌曲的方式填足个人推荐数量。
- **验证。** 对照平台同日推荐、本人可识别的私有歌单或受控标签、服务端身份字段及匿名基线。两次列表不同不能单独证明个性化，两人列表相同也不能单独判失败。缺证时标记“身份已确认，个性化未确认”。跳过歌曲、主动负反馈、播放记录上报分开，关闭历史或未同意上报时不发送额外行为记录。

### 6.2 评论与互动

[轻音当前支持的阅读对象](../../src/shared/comments.ts) 是操作能力的上限参考。上线按 `来源 × 对象类型 × 阅读、发送、回复、点赞、取消、删除` 分别开关。嵌入曲目和转引线程优先使用实际 `commentSource` 和已验证的线程标识。

| 现有阅读对象 | 第一批账号验证 | 未证实前的处理 |
| --- | --- | --- |
| NC 歌曲、视频、歌单、榜单、专辑、电台、节目 | 歌曲评论的回复、点赞、取消、删除及本人标记 | 其他对象逐类核验线程与权限 |
| KG 歌曲、歌单、专辑 | 歌曲发送、楼层回复、本人删除，歌单与专辑单测 | 缺对应写操作则只读 |
| QQ 歌曲、视频、榜单、歌单、专辑 | 本人歌曲评论的发送和删除 | 回复、点赞及其他对象单独补证 |
| KW 歌曲、视频、榜单、歌单，MG 歌曲 | 回归匿名阅读与登录限制提示 | 暂不开放写入口 |
| QS 歌曲 | 确认登录后楼层和用户状态读取 | 写入仍为文档线索 |

底部编辑器显示“以〈来源〉的〈昵称〉发布”、平台字数规则、明确的回复对象及取消回复。中文输入法合成时不提交，Ctrl/Cmd + Enter 仅在正文合法且用户已选择发布时生效。正文为空、超长、权限过期均就地说明。只将纯文本和已验证的富文本片段送入现有渲染器。草稿限当前账号和线程内存，切号时提示并清除。

发布、删除和点赞各自锁定目标控件。删除本人评论需二次确认。收到服务端 ID 后重新取对应页面或正文，按 ID 合并。服务端审核中显示“已提交，等待平台确认”，不能伪造公开可见状态。超时后按原线程和本人记录核对，无法确定时不自动重发。失败保留本人草稿与重试入口。屏蔽、举报和私信等动作需另行确认平台许可与安全设计。

### 6.3 云端收藏、歌单与本地同步

建议在收藏页增加“云端”视图，以来源和账号区分“喜欢的歌曲 / 自建歌单 / 收藏歌单 / 专辑 / 歌手 / MV / 电台”。不具备的类别隐藏，空列表与未授权分开。云盘、已购、最近播放另设只读分类，不能自动算作收藏。

| 模式 | 触发和结果 | 撤销与风险控制 |
| --- | --- | --- |
| 仅查看，默认 | 验证身份后按需分页，云端状态独立显示 | 退出即清，原本地列表完全不变 |
| 一次性导入 | 选择目标本地歌单，预览新增、已有、重复、不可用与冲突。确认后事务写入 | 记录本批新增关系。撤销仅移除本批且之后未被用户改动的成员，不删除源文件 |
| 云端到本地 | 显式选择一对列表，先只允许增量新增。云端消失的内容列入待核对 | 用户可以停止、重建基线或解除绑定。默认保留本地副本 |
| 本地到云端或双向 | 仅对已验证读写且用户拥有的同源列表开放。展示账号、目标、动作数和样本，首次逐项确认 | 删除、取消喜欢或取消订阅始终独立确认。无匹配 ID 的本地文件、翻唱和其他来源歌曲不自动上传或替换 |

**标识和事务**

1. 将远端实体键定义为 `source + accountPartition + kind + providerId`。所有外部 ID 以字符串保存，避免长整数精度损失。歌单成员另存 `playlistId + memberId` 或经证实的顺序与重复次数。版本、发行 ID、录音哈希保留用于比对。绝不按歌名和歌手直接删除、合并或写回。
2. 拉取所有页面到临时快照，核对所有者、服务端版本、游标进展、成员重复规则、总量和结束标记。遇到重复页、空中间页、网络中断、无权或账号改变，丢弃不完整快照并保留旧基线。空列表需验证身份及明确结束，再单独确认清空意图。
3. 以最后成功基线 B、当前本地 L、完整远端 R 做三方比较。第一次无 B 时只提供预览，不推断删除。成员增减、排序与歌单改名分别比较。歌单允许重复时按成员比对，无法区分重复项就转手动处理。
4. 预览绑定 B、L、R 的版本、账号版本及目标列表。提交前重验，目标已变化则预览作废。每个列表串行，按平台允许的大小分批。操作记录含本地操作 ID、目标、预期状态与执行结果。服务端支持幂等键时使用，否则先读后写、写后回读。
5. 请求已发出但超时或应用退出时，状态为“待核对”。下次先读远端，已达目标则标记完成，冲突转人工，不盲目重发。部分成功仅推进已核验项的基线。停止同步后不再调度。没有可撤销的上游接口时只说明已完成内容，不能承诺跨平台事务回滚。

| 例子 | 正确处理 |
| --- | --- |
| B 有 100 首，R 拉到第 2 页失败，只收到 60 首 | 显示“同步未完成”，不删除剩余 40 首，不推进游标基线 |
| 首次导入 20 首，其中 3 首本地已有、2 首下架且无可用详情 | 预览 15 首新增、3 首已有、2 首待处理。撤销最多移除这 15 条新增关系 |
| L 改了歌单名称，R 同时改成另一个名称 | 并排展示旧名及两个新名，由用户选取，不按设备时钟决定 |
| L 移除一首、R 重排该成员或更换录音 | 保留双方原始信息，将该成员标记冲突。不会把取消云端喜欢解释成删除本地文件 |
| 账号 A 的写入未确认时切换到 B | 停止 A 的后续写入，提示先核对。B 使用全新映射，界面与任务都不能继承 A 的目标 |

## 7. 歌曲、MV 和下载的授权链路

### 7.1 保留来源限制，消除游客旧状态

先核对[共享权限字段](../../src/shared/access.ts)和[媒体策略](../../src/services/media/mediaPolicy.ts)，再检查[取流和换源](../../src/services/online.ts)和[续传匹配](../../src/services/media/downloadAccess.ts)。

当前 `PlaybackRequest` 已区分 `purpose`，但未声明音乐平台账号上下文。拟向适配器传入受控的当前请求身份，不能用一个全局“已登录”变量替代。

1. **从可点击入口开始。** 检查歌曲行、详情、批量操作、下载面板及队列对 `playbackRestricted / deniesTrackDownload / restrictionHint` 的早期过滤。来源确实提示登录时提供“登录后重新检查”。对不可识别的限制给出原始分类，不向用户承诺登录即可解锁。
2. **识别旧信息。** 给目录判断附带来源、资源、获取身份版本、时间、用途及证据类型。只对可重验的过期目录判断或明确与身份有关的限制，重新请求同一资源的身份相关详情或权限接口。旧曲库没有来源证明时先重新查详情。当前响应明示拒绝、地区限制、试听和保护标记直接停止该次请求。
3. **重新判断。** 将新响应规范化为本次请求的临时视图，核对 ID、发行版本、用途和档位，再走 `checkCatalogue`。不把账号 A 的可播性永久写回歌曲，不全局清空 `restricted`、`noDownload` 或付费字段。没有新鲜可信的正向授权或标志互相冲突时保持限制。
4. **取址。** 由原适配器请求对应播放或下载接口。逐层检查 HTTP、业务码、外层对象、精确匹配的媒体项、选定档位、试听和访问标志。保留 `checkAccess / checkVideoAccess / fullAccess` 等相应约束。普通空地址和明确拒绝严格区分，只有权限已确认且等价的空地址才考虑同源合法备选。
5. **交付。** 校验域名、重定向、有效期、格式、内容范围、长度、时长及录音对应。分段媒体校验清单、初始化段、连续性及结束位置。签名地址到期后仅在原授权仍有效时重新申请，禁止旧账号续传到新账号。无法证明同一文件时丢弃本次临时续传并提示重新开始。
6. **反馈。** 返回实际来源、档位、是否降档和限制类别。普通使用可保留用户现有换源偏好，明确标出换源结果，其他来源自行鉴权。账号验收强制锁定原来源，禁止使用 LX、第三方解析、自动换源、跨源提质、本地同名文件和旧缓存作为成功证据。

| 场景 | 界面与恢复 | 验收底线 |
| --- | --- | --- |
| 明确要求登录或会话过期 | 有通道时显示登录入口，失效时暂停写入。无通道时解释当前仅能使用公开内容 | 无无限重登、重试或自动发起下载 |
| 缺少会员、未购买、地域限制、下架 | 展示平台给出的原因和可用的官方详情入口 | 未知原因不能推断需要付费。会员标识本身不能消除拒绝 |
| 只有试听、预告或受保护媒体 | 标明限制，不将片段标作完整版 | 不保存片段冒充原曲，不尝试绕开平台的内容保护 |
| 有播放权，无下载权 | 正常播放，下载操作保留解释 | 不将播放器缓存或流地址转存为下载 |
| 正常空地址、失效链接、超时、限流 | 分别给出未提供该档位、重新取址、重试、稍后重试 | 仅在平台允许时另选档位，并记录实际档位。拒绝结果不得按空地址处理 |
| 身份、版本、时长、文件或分段不符 | 停止交付并提示无法确认原资源 | 不提交最终文件，不用另一个版本替换证据 |

### 7.2 实测环境和账号对照

所有下列检查均为后续验收计划。测试使用单独的 `LIGHTMUSIC_PROFILE`、空缓存、临时下载目录和获得许可的测试账号。使用同一版本、网络地区、设备、资源、用途及档位，记录平台与时间。禁止将账号、验证码、Cookie、完整地址、个人收藏内容或绝对路径写入仓库及报告。平台不允许自动化登录时由账号持有人在官方界面确认。

| 编号 | 会话与样本 | 预期及对照目的 |
| --- | --- | --- |
| G | 游客，公开样本及受限样本各一 | 公共内容保持原状。存下受限原因，保留该资源在原队列 |
| L | 同机登录普通账号，重试 G 的同一条目 | 仅需身份的资源应按平台授权变化，会员或购买要求仍应保留 |
| E | 使用已核实享有目标档位或购买权益的账号 | 核对该版本实际有效权益，独立验证歌曲、MV、下载。有权仍失败需保留平台业务码 |
| D | 已登录但明确无对应权益，或可播不可下载 | 验证拒绝时无可用文件、无跨源掩盖、无重复授权弹窗 |
| X | 扫码过期、撤销授权、断网、限流、休眠后恢复 | 拒绝与临时故障有区别，最多一次合并刷新，不自动重发写操作 |
| B | 改用另一账号，原请求延迟返回 | 旧结果不更新 UI、队列、缓存、评论和新用户歌单 |
| O | 退出、重启、重放原队列项 | 重新遵守游客权限，不显示私有推荐或旧昵称，不复用受限地址 |

对具备相应业务的来源，至少准备一首公开歌、一个确实需登录的对象、一个明确无权对象、一个可播不可下载对象和一个获准下载对象。MV 另取独立样本。平台客观不具备的能力标记“不适用”，有能力却没有合适账号、样本或合法下载范围时标记“阻塞”并写明原因。同一账号无对应会员或已购资源时，不能给 E 通过结论。

### 7.3 每源执行矩阵

每个格子单独建记录，按 G、L、E、D、X、B、O 的适用状态复测。歌曲下载和 MV 下载即使共用接口也必须各自有授权证据。下表给出观察点，当前没有一个格子可计为登录实测通过。

| 来源 | 歌曲播放地址与完整播放 |
| --- | --- |
| NC | `song_url_v1` 的原 ID、实际 level、普通与高档、试听标识<br>**歌曲下载**　`song_download_url_v1` 及独立授权、完整文件<br>**MV 地址与完整播放**　`mv_url` 的 MV ID 与分辨率。`video_url` 另测普通视频<br>**MV 下载**　独立校验下载资格，不由播放结果推导<br>**当前状态**　待账号与样本 |
| KG | 发行 ID、哈希、授权与音质，另测拒绝样本<br>**歌曲下载**　对应档位许可、文件哈希、长度与续传<br>**MV 地址与完整播放**　视频哈希、播放用途授权、清晰度<br>**MV 下载**　下载用途授权、相同版本与完整 MP4<br>**当前状态**　待账号与样本 |
| QQ | QQ、微信分别测试，原 MID、结果码、`purl`、试听<br>**歌曲下载**　独立下载许可与真实编码，缺失则拒绝<br>**MV 地址与完整播放**　原 `vid`、地址、实际清晰度与身份传递<br>**MV 下载**　仅在确证下载许可时验证<br>**当前状态**　待账号与样本 |
| QS | `track_id`、载体映射、实际音轨与授权<br>**歌曲下载**　仅平台明确允许的完整可保存音轨<br>**MV 地址与完整播放**　尚未证实独立 MV 资源<br>**MV 下载**　同左，载体地址不计<br>**当前状态**　歌曲待测，MV 暂不适用 |
| KW | 公开路径校验 `rid`、地区、占位链接与试听<br>**歌曲下载**　授权待补证<br>**MV 地址与完整播放**　同 MV 核实清晰度及访问标志<br>**MV 下载**　授权待补证<br>**当前状态**　登录链路阻塞 |
| MG | 版权与内容 ID、音质、试用限制<br>**歌曲下载**　授权及版本、断点与完整文件<br>**MV 地址与完整播放**　SQ 登录提示，HQ/PQ 独立验证，清单与分段<br>**MV 下载**　独立授权、完整分段、合并后音画时长<br>**当前状态**　登录链路阻塞 |

### 7.4 取证层级与通过标准

| 可报告结果 | 最低证据 | 仍不能证明 |
| --- | --- | --- |
| 已确认本人 | 新会话取得稳定主体，私有请求与此人匹配，退出后失效 | 所有权益或个性化均可用 |
| 已获得源站地址 | 平台授权、原 ID 和用途一致，返回有效地址或清单，记录脱敏档位与业务码 | 地址现在可访问、完整播放、下载 |
| 已读取有效媒体 | 实际 GET 收到合法 200 或符合 Range 的 206，类型和文件头匹配，可解码首帧或首个音频块 | 中后段可读、整首无中断 |
| 已验证拖动 | 单独一轮在开头、中部和接近末尾定位，时钟推进，音画恢复，未切来源 | 从头连续播放到自然结束 |
| 已完整播放 | 另起一轮从头连续解码至自然结束，无跳过、预览截断或换源。核对时间轴、错误、尾帧和实际档位，MV 同时验证音视频轨和同步 | 平台允许本地保存。自动化静音解码也不能代替真实设备听感 |
| 已完整下载 | 明确有该用途许可，走正式下载任务直至原子落盘。核对可用的总长、响应范围、平台校验值、容器、时长、完整解码及末尾。分段文件核对所有分段与合并结果 | 同一用户在其他地区、其他版本或其他档位也有权 |
| 已验证拒绝 | 正确识别受限原因，未交付受限内容、无最终文件、无越权重试 | 对应正向功能已经打通 |

对时长沿用来源及容器已有校验，报告实际时长、期望值和允许误差依据。缺少可信参考时记录“完整性待确认”。专门测试地址过期、Range 返回错误总长、途中断网、取消、切号、重复分段与文件版本变化。禁止仅凭 HEAD、URL 后缀、下载进度 100% 或模拟响应宣布真实播放和下载成功。

**单条证据模板**　每行只代表一个来源、一个对象、一个身份、一个档位和一个用途。下行为待填模板。

| 日期与版本 | 待填 |
| --- | --- |
| 来源与匿名样本号 | 待填 |
| 会话组与已核验权益 | 待填 |
| 资源类型与用途 | 待填 |
| 请求档位 → 实际档位 | 待填 |
| HTTP 与业务结果 | 待填 |
| 实际来源与交付证据 | 字节、容器、时长、自然结束或文件校验 |
| 结论与阻塞原因 | 未执行 |
| 退出复核 | 待填 |

## 8. 工程验收与发布顺序

### 8.1 账号功能回归清单

| 用例 | 操作 | 通过条件 |
| --- | --- | --- |
| A01 登录与恢复 | 创建二维码，重复点击，扫码未确认，取消，重开，刷新后收到旧成功响应 | 同一来源仅最新尝试生效。取消后无轮询，旧成功不覆盖新状态 |
| A02 双通道与多来源 | QQ 与微信交叉切换，同时登录 NC 和 KG，退出其中一个 | 同源通道不混用，不影响另外两个来源。其他窗口只看到所需公开状态 |
| A03 持久化 | 未勾选和勾选各重启一次，模拟系统保护不可用、密文损坏、旧设置缺字段 | 每次如实显示存储状态，未选择保持时重启为游客。损坏数据可清除，不回退明文 |
| A04 并发 | 同时刷新推荐、歌单和歌曲，令会话过期，穿插断网与手动退出 | 同一会话只刷新一次，退出后无晚到数据。限流不导致循环重试 |
| A05 界面 | 中文、英文、深浅色、自定义背景、最窄窗口、125% 和 200% 缩放，键盘与减少动效 | 状态可读、扫码静区完整、无重叠、焦点可见且归还。设置跨分类定位、返回原页与关闭恢复均正确 |
| A06 数据隔离 | A 查看私有歌单，换 B 再断网，检查推荐、历史、图片、评论、下载和导出 | 没有展示 A 的数据，没有跨账号继续的任务。日志与导出无可复用授权材料 |
| R01 推荐 | 本人已知推荐、无历史账号、匿名回退、翻页乱序、跨日与刷新失败 | 真实个性化、公共结果、空结果与异常分开呈现，无内容串号 |
| C01 评论 | 在允许测试的本人资源上发送、回复、点赞、取消、删除，模拟审核、超时和重复点击 | 官方端或独立读取确认每次变更，重复点击没有重复发布。拒绝操作他人评论，退出前清理测试内容 |
| F01 只读与导入 | 测试空歌单、跨多页、重复成员、下架缺详情、同名异曲与再次导入 | 列表归属、总数、顺序、重复语义正确。重复导入不重复新增，可只撤销该批 |
| F02 写回与冲突 | 在专用测试歌单增加、移除、排序，另一端同步变更，模拟写后超时、断电、重启 | 重读后再决定是否重试，保留冲突，部分成功可核对。无意外清空、删除本地文件或跨用户写入 |
| M01 媒体 | 分别按第 7 节验证歌曲、MV、播放、下载、跳转、降档与退出 | 每个用途一条证据，失败有可解释原因，降档和换源不能冒充原档成功 |

账号写入测试必须使用有权操作的专用资源及明确许可。先保存原状态，结束后逐项恢复并回读。没有安全测试环境时仅做离线契约测试，在正式报告中标记线上写入未验证。不可对公共评论区批量发测试内容。

### 8.2 已有检查与拟新增检查

开发环境按 [开发说明](../development.md) 使用 Node.js 26 和锁文件。以下是实施时的命令，**本文只执行文档与引用检查**。共享 `out/` 的构建和桌面测试按顺序运行。联网用例和 Electron 回归使用独立资料目录，不接触用户的日常配置。

- 层级 **离线契约**
  - 已有入口 `npm test -- tests/unit/netease.test.ts tests/unit/kugou.test.ts tests/unit/migu-access.test.ts tests/unit/migu-video.test.ts tests/unit/download-access.test.ts`
  - 仍需新增 每源登录状态映射、身份验证、跨账号缓存、刷新并发、吊销、分页完整性与三方合并测试
- 层级 **结构与构建**
  - 已有入口 `npm run test:source-modules`、`npm run typecheck`、`npm run lint`、`npm test`、`npm run build`
  - 仍需新增 移除任一音源后不残留可调用账号命令。预加载和主进程拒绝跨源、过期版本及非主框架请求
- 层级 **交互**
  - 已有入口 `npm run test:forms`、`npm run test:components`、`npm run test:comments-ui`、`npm run test:favorites`，涉及图标时加 `npm run test:icons`
  - 仍需新增 账号弹层、深链接定位、扫码取消与重开、登录后恢复原意图和退出清理。离线只使用虚构身份与无效示意码
- 层级 **游客回归**
  - 已有入口 [公共取流](../../tests/e2e/public-streams.mjs)<br>[网易云](../../tests/live/netease.mjs)、[酷狗](../../tests/live/kugou.mjs)<br>[QQ 目录](../../tests/live/qq-catalogue.mjs)、[酷我目录](../../tests/live/kuwo-catalogue.mjs)、[咪咕目录](../../tests/e2e/migu-catalogue.mjs)
  - 仍需新增 汽水与六源匿名基线、授权前后同样本对照。既有入口不能证明登录成功
- 层级 **真实账号**
  - 已有入口 后续由授权用户在隔离资料目录内完成正规登录，按 A01–M01 逐项记录
  - 仍需新增 新增独立且默认关闭的只读验收入口。云端写入和完整下载另行显式开启。CI 不保管真实账号、二维码或平台会话

### 8.3 分批交付和回退

| 批次 | 交付内容 | 放行条件 |
| --- | --- | --- |
| 0 · 契约准备 | 逐源确认授权方式、适用范围、测试账号、可用样本、隐私提示及接口证据 | 每项标明实现、文档线索或待补证。无允许的授权路径时保留游客功能 |
| 1 · 最小闭环 | 共享账号入口、会话存储与撤销、NC 登录、喜欢列表只读、歌曲及 MV 复核 | A01–A06 通过，至少一组原资源登录前后对照和退出复测，有明确的正例和拒绝记录 |
| 2 · 逐源只读 | KG、QQ 双通道、QS 按顺序接入，分别交付个人推荐、收藏与可核验媒体 | 逐个来源、通道、对象及用途放行。QQ 微信失败可单独关闭，不影响 QQ 通道 |
| 3 · 主动操作 | 单项喜欢、歌单成员变更、评论互动和本地导入 | 每个动作有成功回读、拒绝、撤销或恢复说明，覆盖 C01、F01 与相应用例 |
| 4 · 可选同步 | 先单向增量，再开放通过冲突和恢复验证的双向同步 | F02 通过。空快照、跨账号、写入结果未知均不会造成自动删除 |
| 独立跟进 | KW、MG 获得正式授权路径，QS 取得独立 MV 证据，其他缺失动作补证 | 按相同门槛从身份和只读验证起步，不能沿用其他来源的通过结果 |

按“来源、通道、读取、写入、同步、媒体用途”分别设置能力开关。出现凭据泄露、跨账号数据、重复写入、误删或把受限媒体当作获权内容时，立即停止受影响的能力、撤销会话并核对远端结果。上游单个接口变动时关闭对应动作，保留退出、清理及公开浏览。降级版本忽略未知账号字段，不自动重放旧写入。回退不触碰已确认导入的本地曲库和获准保存的文件。

**下一次实施的首个交付物**　用 NC 的同一条游客队列记录完成登录、刷新权限、原源播放与独立下载判定，再退出重测。并行核对本人喜欢列表能否读取且退出后消失。保存第 7 节的脱敏证据后，再决定哪些能力对用户可见。
