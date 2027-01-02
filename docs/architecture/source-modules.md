# 内置音源的拆装与验证

[音源目录](../../src/services/sources/)按平台分组。默认构建含 20 个模块。目录名使用小写，平台代码、持久化 ID 和接口参数保留大写。修改目录后重新构建，运行中的播放器不会扫描磁盘或执行用户放入的代码。导入的 LX 脚本继续由原有脚本环境管理。

## 目录和职责

**负责的内容**

- **[shared/sources.ts](../../src/shared/sources.ts)** 保留来源代码、名称和旧版数字编号。`installedSources` 供已安装适配器使用，选源入口读取 `selectableSources`，需要「全部音源」时使用 `sourceChoices`。清单标记 `selectable: false` 的维基共享仍可处理原有曲目和显式测试请求
- **[manifest.ts](../../src/services/sources/kg/manifest.ts)** 纯数据，声明搜索分组、目录页类型、展示顺序、播放、视频、歌词及可选热榜编号
- **[index.ts](../../src/services/sources/kg/index.ts)** 将该平台支持的实现按 [SourceAdapter](../../src/services/sources/contract.ts) 组合成一个适配器
- **search.ts、browse.ts、hints.ts** 平台搜索、字段转换、目录、热词和联想。各平台按能力提供文件
- **lyrics.ts、playback.ts** 原生歌词、地址解析、音质和可用性判断。论坛模块共用嵌入媒体及歌词处理
- **[registry.ts](../../src/services/sources/registry.ts)** 主进程通过 Vite 收集入口，检查声明与实现的播放、歌词能力是否一致
- **[mediaPolicy.ts](../../src/services/media/mediaPolicy.ts)** 集中处理媒体主机和路径、访问限制、试听拒绝及同档备用地址

## 歌曲片段时间

[字段转换](../../src/services/catalogue/songSections.ts)从曲目元数据提取明确的音乐片段，统一用秒记录。列表自带的片段随曲目保留，旧曲库无需迁移。[播放时间轴](../../src/main/playback/sectionTimeline.ts)只为缺少片段的当前录音调用适配器的可选 `songSections` 方法。切歌、换源或关闭[标记](../guides/playback.md#进度条上的歌曲片段)会取消查询。补查结果仅在本次运行中缓存，最多 100 首。试听选段只供标注，不影响地址解析、权限或音质选择。

**自动识别的顺序**

[自动识别](../../src/core/chorus.ts)只在没有明确副歌或高潮时生效。单句循环、静音或响度上升本身不足以判定。

1. **比较歌词。** [歌词比较](../../src/core/chorusLyrics.ts)使用原文、相对行距与重复次数，扣除用户的歌词偏移。若后半段多唱一次，结合两次收尾是否对齐、是否有共同停顿来保留完整段落。尾句和结束时间按每次演唱独立处理。
2. **取得录音。** [提前分析](../../src/main/playback/chorusAnalysis.ts)等待音源标记查询完成。没有明确标记时，只读取当前本地录音或同一播放缓存键的完整文件。后台解码使用文件描述符，输出 8 kHz 单声道 PCM。文件上限 128 MiB，解码和计算共限时 20 秒。解码时长与目录时长相差超过两秒时放弃。
3. **定位重复段落。** 工作线程每半秒计算一组频带特征，同时提取 8 个[62.5 毫秒的能量观测](../../src/core/chorusEnvelope.ts)，分别描述原信号、差分和低通分量。[纯音频比较](../../src/core/chorusAudio.ts)减去各频带的局部均值，逐个时间差计算归一化相关性，用响度变化和持续匹配判断两端，并剔除短循环。
4. **区分重唱和短句。** [多遍比较](../../src/core/chorusReturns.ts)对照两遍完整演唱和后段重唱，区分两遍共用的导歌、第三遍独立的副歌和只重复半段的短句。副歌之间即使没有明显静音也可保留第三遍。后两次匹配更强时，[回查较早的演唱](../../src/core/chorusEarlier.ts)分别验证前后两半及前奏，减少跳到后段重唱的情况。
5. **对齐时间。** [副歌边界](../../src/core/chorusEdges.ts)用两次起音和独立的第三次重唱区分导歌，结合音色分离与共同回落识别过门。[歌词与音频对齐](../../src/core/chorusAlignment.ts)按两次演唱的间距检查相同短句和不同换行。歌词只重复主歌或尾句时，还会核对两遍的起音、收尾与歌声所在行，保留逐字唱完的尾句。

关闭提前分析或文件不可用时，继续使用播放时钟的频谱。主进程只保留当前录音的特征和时间。推测数据与音源缓存隔离，不写入曲库。显示偏好导入导出包含标记及识别开关。

**整曲分析后的边界校准**

[边界校准](../../src/core/chorusTiming.ts)只在整曲分析后运行。选段保持原始起止位置，界面使用单独校准的时间。每个端点在前后 7.5 秒内评估 31 个位置，常规校准最多移动 5 秒。

- **纯音频**　比较两次演唱在局部去均值后的频谱运动、能量和音色。[乐句特征](../../src/core/chorusContext.ts)比较起止前后 2 秒和 6 秒的变化，[三遍收束](../../src/core/chorusReleases.ts)区分延长的尾句和持续的伴奏。
- **有歌词**　[综合路径](../../src/core/chorusCadence.ts)还会[核对相邻歌词与尾字](../../src/core/chorusWords.ts)，避免跳到相邻一句或把长音后的间奏算进来。
- **特殊收尾**　独立尾句另行核对两遍的换气、停顿与高频衰减。同步切断、首尾低谷和相邻重唱有独立保护。首次演唱缓慢渐弱、下一遍仍响亮时，可另按能量低谷保留尾音。

运行时只需要固定系数和当前录音的特征，不读取评测集。流式实时识别沿用播放时钟，不依赖整曲到齐。

| 复测场景 | 命令与样本 |
| --- | --- |
| 提前分析和实时识别 | `npm run test:chorus` 在 Electron 中播放两首合成样本，分别检查暂停时的提前分析和关闭提前分析后的实时频谱识别 |
| 进度条交互 | `npm run test:surfaces` 使用合成音频和章节 |
| 音源返回的时间和类别 | `node tests/live/song-sections.mjs` 只请求公开样本的元数据。样本下架、接口调整或当前网络不可达都可能导致检查失败 |

运行 `node tests/live/song-sections.mjs --compare` 额外读取公开同步歌词，将歌词识别的首段起点与音源时间比较，不向识别器传入参考时间。脚本只输出时间与统计，不保存歌词。[对照记录](../reports/chorus.md)包括首段和结束时间的逐份结果、原有偏差原因和独立的完整播放缓存实测。运行 `node tests/live/chorus-benchmark.mjs --saved` 可离线复算首尾命中数和区间重叠率。追加 `--group=holdout --changes --all-takes` 可查看新录音首测、双端命中变化，以及允许后续重唱匹配的单独统计。追加 `--new-artists` 查看旧录音未覆盖的歌手子集，`--new-queries` 查看新检索词，两者可叠加。用 `--dynamics` 和 `--precision` 分别复核前两轮归档。`node tests/live/chorus-cache.mjs --playback-cache --dynamics --calibrate` 只用上一轮的完整录音重新拟合，不使用本轮独立首测样本。

## 减少构建所含的音源

1. 在用于构建的源码副本中，排除目标平台的完整子目录。例如排除 `src/services/sources/kg/` 可去掉酷狗。只删入口、遗漏清单会触发启动校验。
2. 保留 [channels](../../src/shared/sources.ts) 中的旧身份及顺序。曾导入的歌曲仍保留来源字段。恢复相同目录并重新构建可再次使用该平台。
3. 运行 `npm run typecheck` 和 `npm run build`。搜索、推荐目录、歌词与播放都会按剩余清单分派。旧来源无法解析时仍可使用其他已安装音源的换源功能，前提是能找到匹配曲目。
4. 默认完整源码可运行 `npm run test:source-modules`。测试在临时副本中分别排除单个、多个和全部目录，验证 Vite 模块装载、旧编号、分类、搜索、链接、歌词及播放拒绝。临时副本使用服务层和共享模块，不会修改原目录。完整平台的接口用例应在完整源码中运行。

## 只隐藏选源入口

需要兼容旧曲目时，在清单中设置 `selectable: false`，保留原始编号、适配器注册和媒体校验。恢复旧偏好时只接受可选来源。读取已有收藏、队列和曲目详情仍按原始编号查找来源。

完整构建后运行 [`node tests/e2e/commons-visibility.mjs`](../../tests/e2e/commons-visibility.mjs)。它用临时曲库启动两次应用，核对搜索、推荐、设置及命令面板，检查旧录音的来源和新选项能否同时保留。联网验证见[维基共享录音测试](../guides/musicdl.md#无需登录的公开无损录音)。

## 接入一个平台

- 在稳定身份表末尾增加唯一代码。新增对应目录和只读清单，沿用现有分组并设置独立的目录排序值。
- 入口通过 `satisfies SourceAdapter` 校验类型。搜索和目录返回标准曲目或实体，未实现的可选能力保持缺省。请求沿用调用方的 AbortSignal。不要在另一个音源目录中直接引用此平台。
- 映射歌曲时保留曲目 ID、艺人、专辑、时长、音质和各编码的文件标识，忽略目录的会员、计费和下载标志。旧歌单携带这些字段时，请求档位和换源候选应与新歌单一致。
- 纯地址用 media，带分段清单、交付格式或增强音质信息的流用 link。媒体接口明确返回的试听、付费或下载限制需要原样传递。新增媒体域名时同时补上允许和拒绝用例。
- 为图标、实体跳转、扩展资料、评论等需要平台标识的共享功能补充映射。运行类型检查、单元测试、移除测试和所接平台的真实接口检查。

## 共享范围

跨源排序和匹配、曲库兼容、评论和资料扩展、部分签名请求、缓存、HLS、Java 解析器与 LX 接入仍是共享服务。按目录移除可关闭平台入口和相应的请求分派。共享服务可能保留平台协议和标识。该测试不衡量包体积，也不代表外部平台当前在线。

## English summary

Each built-in provider lives under `src/services/sources/<lowercase-id>/`. Vite collects data-only manifests for the UI and typed adapters for the main process. Omit an entire provider directory from a build copy and rebuild. Keep the legacy ID table in its original order. Restore the folder to re-enable it. The player does not load provider folders at runtime.

Run `npm run test:source-modules` in a full checkout to exercise three reduced configurations. The checks use temporary copies and make no live API availability claims. Matching, access policy, some platform helpers, metadata extensions and LX integration remain shared.
