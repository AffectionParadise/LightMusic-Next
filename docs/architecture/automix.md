# AutoMix 智能混音的实现与对照

[文档中心](../README.md) · [操作与模型安装](../guides/automix.md)

先按[播放架构](architecture.md#输出歌词与视频)确认输出路径。要核实试听结论，查看[歌曲样本与输出回归](../reports/automix.md)。

**LightMusic 如何决定下一首从哪里开始，什么时候切换标题，哪一路最终接管播放？** 这三个问题分别由规划器、混音时钟和播放会话回答。以下以 A 表示正在播放的歌曲，B 表示队列中预计接管的下一首。除特别说明，时间单位为秒。

本项目用两路媒体元素播放原曲。规划器先用歌词与人声证据避开冲突。开启分轨混音后，音频线程还会分别估算并调节两路的人声、鼓点、低频和其余伴奏。有兼容的 HTDemucs 权重和 WebGPU 时，交接窗口会预先分离四个声部，实时滤波使用各声部的能量比例。缺少权重时可用 MDX-Net 掩码或内置估算。三条路径都可能串音。

| 问题 | 阅读入口 |
| --- | --- |
| 三款播放器如何处理同一次交接 | [三方对照](#三种实现如何处理同一次交接) |
| 从分析到接管，数据经过哪些模块 | [执行路径](#lightmusic-的执行路径) |
| 为何选中这个过渡点 | [选点和评分](#3-选择交接方式)与[计算示例](#可复算的例子) |
| 预读、起播和两路增益怎样配合 | [双路混音](#4-预读起播与混音) |
| 标题已切换但没有出声 | [接管与故障定位](#5-推进队列并接管) |
| 如何设计对照实验 | [验证与改进](#如何验证与继续改进) |

## 对照范围

按固定提交阅读源码，避免分支变动影响结论。本文只比较桌面音乐播放链。模型部署、用户操作见[使用指南](../guides/automix.md)，[同输入 PCM 对照](../reports/automix.md#同输入混音核心对照)使用三方混音核心离线渲染，另测了 LightMusic 的实际解码与交接。范围不含三款完整客户端的声卡回录或盲听。

- **LightMusic-Next**
  - 核对版本 本仓库当前版本，分轨和调度自 `e774c29` 引入
  - 主要入口 [任务协调](../../src/main/playback/autoMix.ts) · [规划器](../../src/core/autoMix.ts) · [混音器](../../src/renderer/src/audio/smartBlend.ts)
- **Folia**
  - 核对版本 [`main@20381e2`](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/services/automix/README.md)
  - 主要入口 [模式分派](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/services/automix/transitionStrategy.ts) · [过渡方案](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/services/automix/transitionPlanner.ts) · [会话](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/services/automix/automixSession.ts)
- **HyPlayer**
  - 核对版本 [`feat/nightday@7992419`](https://github.com/HyPlayer/HyPlayer/blob/799241990da1160a860e393a5a9ffaea42f91d1b/HyPlayer/Features/Playback/AutoMix/AutoMixPlanner.cs)
  - 主要入口 [候选评分](https://github.com/HyPlayer/HyPlayer/blob/799241990da1160a860e393a5a9ffaea42f91d1b/HyPlayer/Features/Playback/AutoMix/MixScore.cs) · [过渡控制器](https://github.com/HyPlayer/HyPlayer/blob/799241990da1160a860e393a5a9ffaea42f91d1b/HyPlayer/Features/Playback/Transitions/AutoMixTransition.cs) · [混音引擎](https://github.com/HyPlayer/HyPlayer/blob/799241990da1160a860e393a5a9ffaea42f91d1b/HyPlayer/Features/Playback/AutoMix/AutoMixEngine.cs)

本项目原先参考 [HyPlayer Nightday 的 `4705590`](https://github.com/HyPlayer/HyPlayer/tree/4705590c460b1074e8409f4f5db64cd087246123/HyPlayer/Features/Playback)。在上述两个 HyPlayer 提交间，`Features/Playback` 下的 `Analysis`、`AutoMix` 和 `Transitions` 三个目录没有差异。Folia 取自本次核对的主线，项目内的 [Folia 歌词渲染器](../../third-party/folia/README.md)另有固定版本。LightMusic 的混音不调用该渲染器。

## 三种实现如何处理同一次交接

| 决策点 | Folia |
| --- | --- |
| 何时可以开始规划 | 任一侧有曲目档案、已有有效速度，或 A 有歌词时间轴，即可尝试智能规划<br>**HyPlayer Nightday**　从曲目分析、节拍、段落及人声信息生成候选，保留普通淡化<br>**LightMusic**　两侧都取得特征才规划。内置结果先用，模型和歌词可以稍后补充 |
| 如何选择接法 | 根据起音、尾音、速度关系和调性选择四种风格，再按乐句、小节或拍量化<br>**HyPlayer Nightday**　七种模板映射到四种执行技术。保留接受、拒绝和选择理由<br>**LightMusic**　七种计划类型。先检查可行性和人声冲突，再选最高分，同分取较长者。记录淘汰原因和最多三种通过筛选的方案 |
| 如何处理人声 | 有可用分轨时可直接控制鼓、贝斯、其他和人声的增益与退出时机<br>**HyPlayer Nightday**　歌词、中频活动和可选 MDX-Net 提供人声位置，指导规划和交接<br>**LightMusic**　歌词与可选 MDX-Net 更新活动曲线。默认混合两首原曲，可选 HTDemucs 四声部分离与实时估算回退 |
| 如何改变速度 | 媒体元素路径调整 A，B 保留原速<br>**HyPlayer Nightday**　可用预解码 PCM 和保调伸缩器执行 B 变速、回速或双路滑变<br>**LightMusic**　由 Chromium 保调。B 先匹配 A，可保持两路速度比同步滑变，也可在重叠后单独恢复 B |
| 如何对齐实际播放 | 拟合媒体时钟，按 AudioContext 时间调度曲线与分轨窗口<br>**HyPlayer Nightday**　比对播放采样与预解码片段的波形，用渲染帧和播放帧协调接入、交还<br>**LightMusic**　局部拟合拍点。以 AudioContext 为基准拟合媒体时间，预调度增益、滤波和声部进度，限速纠正 B |
| 谁先切换曲目 | 进入准备状态时提前推进队列并暂缓自动起播，随后按计划开始混合<br>**HyPlayer Nightday**　混音引擎报告中点后，控制器请求提交新曲<br>**LightMusic**　到达扣除 B 片头静音后的可听中点才请求推进，主进程复核队列，渲染进程交换播放器角色 |
| 分析结果如何复用 | 曲目档案持久化，分轨另有窗口缓存<br>**HyPlayer Nightday**　内存复用分析任务，并在本地缓存目录保存曲目分析<br>**LightMusic**　进程内复用特征，完整媒体缓存和模型文件另行管理 |

### Folia 的关键取舍

- **场景优先。** [模式分派](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/services/automix/transitionStrategy.ts#L95-L145)在完全缺少证据时回到常规交叉淡化。智能模式由[风格选择器](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/services/automix/transitionChooser.ts#L217-L257)决定 `beatCut`、`bassSwap`、`tailRide` 或 `plainBlend`。例如 B 一开始就很响，只有前置静音足够等到 A 的下一拍，才适合做约 40 ms 的切口。静音不够时会缩短重叠并交换低频。
- **分轨可以参与出声。** [曲目档案](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/services/automix/profileService.ts)复用 Beat This! 拍点，[分轨服务](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/services/automix/stems.ts)为 A 尾和 B 头各准备最长约 30 秒的窗口，覆盖[最长 25 秒的智能重叠](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/services/automix/transitionPlanner.ts#L120)。
  - [桌面分析](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/services/automix/stems.ts#L208-L223)涉及 WebGPU 和 MNN CPU 路径。有分轨时，按[声部交接方案](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/services/automix/stemGesture.ts)调度窗口。
  - 条件不足时，由[原曲增益与三频段曲线](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/services/automix/crossfadeGraph.ts)接手。表现模式还可在交接前生成[节奏强化片段](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/services/automix/expansionGesture.ts)。
- **调速与排程分离。** [速度关系](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/services/automix/musicalTime.ts#L94-L116)先折算倍半拍。允许伸缩的偏差上限为 12%，超过该值但不超过 25% 时仍可短时重叠，具体方案还受其他条件限制。[会话](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/services/automix/automixSession.ts#L817-L883)通常在计划起点前 1 秒进入准备状态。执行时结合[媒体时钟拟合](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/services/automix/deckClock.ts)、[出场曲变速](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/services/automix/tempoBend.ts)和音频参数曲线，减少对单次媒体时间读数的依赖。

### HyPlayer 的关键取舍

- **候选可以解释。** [规划器](https://github.com/HyPlayer/HyPlayer/blob/799241990da1160a860e393a5a9ffaea42f91d1b/HyPlayer/Features/Playback/AutoMix/AutoMixPlanner.cs#L198-L241)保留候选与拒绝原因。先排除比最低人声冲突值高出 0.25 以上的候选。两首都有标识时，在距最高分 1 分以内的方案里按曲目对确定性选择。[评分表](https://github.com/HyPlayer/HyPlayer/blob/799241990da1160a860e393a5a9ffaea42f91d1b/HyPlayer/Features/Playback/AutoMix/MixScore.cs#L80-L86)把整小节与短拍滤波归为 `FilterCut`，把自然收尾、混响收尾和普通淡化归为 `Crossfade`。因此只看执行技术会丢失规划细节。
- **分析与音频执行分开。** [分析服务](https://github.com/HyPlayer/HyPlayer/blob/799241990da1160a860e393a5a9ffaea42f91d1b/HyPlayer/Features/Playback/Analysis/AudioAnalysisService.cs)复用正在运行的任务并读写本地分析记录。[模型管理器](https://github.com/HyPlayer/HyPlayer/blob/799241990da1160a860e393a5a9ffaea42f91d1b/HyPlayer/Features/Playback/Models/ModelManager.cs#L569-L592)只让 Beat This! 使用 DirectML。执行时，[过渡控制器](https://github.com/HyPlayer/HyPlayer/blob/799241990da1160a860e393a5a9ffaea42f91d1b/HyPlayer/Features/Playback/Transitions/AutoMixTransition.cs#L525-L610)另行解码交接片段，[TimeStretcher](https://github.com/HyPlayer/HyPlayer/blob/799241990da1160a860e393a5a9ffaea42f91d1b/HyPlayer.UWP.Chopin/Dsp/TimeStretcher.cs)封装托管版 Signalsmith 伸缩器。
- **波形定位与节拍匹配解决不同问题。** [TapAligner](https://github.com/HyPlayer/HyPlayer/blob/799241990da1160a860e393a5a9ffaea42f91d1b/HyPlayer/Features/Playback/AutoMix/TapAligner.cs)在同一录音的播放采样和预解码片段间定位，供[控制器接入与交还](https://github.com/HyPlayer/HyPlayer/blob/799241990da1160a860e393a5a9ffaea42f91d1b/HyPlayer/Features/Playback/Transitions/AutoMixTransition.cs#L780-L829)使用。它不负责比较两首不同歌曲的鼓点。[引擎](https://github.com/HyPlayer/HyPlayer/blob/799241990da1160a860e393a5a9ffaea42f91d1b/HyPlayer/Features/Playback/AutoMix/AutoMixEngine.cs#L270-L315)按帧推进并报告中点。LightMusic 复用同一个 B 播放器接管，因此没有这一步 PCM 副本交还。

## LightMusic 的执行路径

```text
主进程    当前会话 + 下一队列项 → AutoMix.sync → 检查资格、创建可取消任务
                                       │
分析任务  A 的尾部特征 ← 本地文件、完整缓存或播放响应 → B 的头部特征
                     └── 内置分析 → 可选模型 → 歌词与段落保护 ──┘
                                       │
主进程    planAutoMix → MixDecision → 发布与 session、nextKey 绑定的计划
                                       │
渲染进程  预读 B → 校验解码与缓冲 → smartBlend → 可听中点报告 advance
                                       │
主进程    再次检查顺序与会话 → 以 B 的实际播放时间推进队列
                                       │
渲染进程  promote 交换角色 → A 退场 → B 恢复速度及增益 → 释放临时音频节点
```

### 1. 取得音频并隔离任务

[AutoMix.sync、input 与 observe](../../src/main/playback/autoMix.ts)以会话号和下一项的队列键区分播放任务。曲目标识、媒体缓存键、本地文件时长、输出交接状态和影响声音的设置也参与任务标识。同一首歌在队列中可出现多次，单凭歌曲 ID 无法判断某次异步分析能否用于当前交接。

| 检查 | 实际约束 |
| --- | --- |
| 播放状态 | 已选智能混音，首次启动分析时正在播放，有 A、B 和下一项键，未停止、延迟或报错<br>**不满足时**　暂停时保留同一在线组合的在途分析，其他情况取消并清空 |
| 媒体与速度 | 两首不同 ID 的普通音频，或单曲循环中指向同一队列项的同一录音。常速，无磁带变速、练习区间、定点停止等冲突。视频、缺失项、喜马拉雅直播、M3U8、独立播放和已使用 LX 解析的路径会被拦截<br>**不满足时**　记录 `unsupported`，由原播放路径决定如何切换 |
| [完整解码](../../src/main/playback/chorusAnalysis.ts) | 录音 12–900 秒。在线 A 或 B 时长为 0 时允许从完整音频测量。收到 A 的首个有效时长时保持原响应监听，按实际播放时长复核解码结果。已知时长与解码时长差不能超过 2 秒<br>**不满足时**　不把不完整或错配的样本用于规划 |
| 本地或缓存文件 | 读取普通文件，上限 128 MiB。在线受限、禁止下载或 M3U8 条目不走在线分析取样<br>**不满足时**　等待其他合规输入或放弃本次分析 |
| 在线播放响应 | 当前播放或下一曲预读会话，长度已知。内存输入合计预算为 64 MiB，普通衔接每首限一半。单曲循环只收取一份完整录音，复用首尾特征。200 响应须收齐全部字节，206 须从 0 覆盖到最后一个字节<br>**不满足时**　跳过碎片，仍可等待已有完整缓存。分析过程不会另发整曲下载请求 |

在线播放与预读分别绑定当前会话号及 `next-` 会话号。启用账号会话时，分析和播放都跳过游客缓存。[预读队列](../../src/main/playback/mediaBuffer.ts)与分析共用有上限的内存。单曲循环写磁盘缓存时，符合内存分析条件的响应会逐块写盘并交给分析，即使解码器暂时停读也能收齐。取消或截断的响应不会成为完整缓存。换源后按实际录音和请求音质复用仍有效的降档版本，手动选音质和自动提质仍重新探测。

开启「播放失败时自动换源」后，[备用播放器换源](../../src/main/playback/nextSource.ts)仅在从头预读普通在线歌曲失败时启动。它复用自动提质的精确录音搜索，按歌名、歌手、专辑及一秒内的时长差筛选，允许选择低于目标音质的可播放版本。已收到音频后，后续区间请求沿用相同录音和请求音质。换源开关改变或队列项失效时取消旧查找，重新准备的远程播放器使用独立请求标识，避免 Chromium 复用已失效的响应。

备用音频可在双方都允许分析时参与混音，特征按实际录音复用，音频不写入原条目的缓存。只有对应的会话和队列项接管后才更新实际来源与音质，队列保留原曲。无缝、交叉淡化和普通预读共用此路径。

有缓存键时，完整缓存查询与响应监听通过 `Promise.race` 竞争，先完成的一项决定本次输入。完整媒体文件、PCM 分析缓冲和分析特征分别管理。文件特征最多保留 40 项，流式特征最多 4 项，进程结束后需要重新分析。模型选择、目录、设备和文件分析的人声端点都会影响复用条件。在线 B 接管后可以复用同一队列项的特征。若上次只扫描了开头，尾段超出掩码范围时退回实时估算。用户将短曲拖回较早位置时，启用且未暂停的人声模型任务至少有 90 秒的总超时预算，切换会话仍立即取消，临近起播仍冻结计划。

Windows 下分析、格式转换和 WASAPI 输出进程均脱离控制台启动，同时保留取消信号与管道。解码继续使用已验证的文件句柄，并明确要求交错声道。下载模型只用主进程 HTTPS，不启动命令行。自动获取由用户选择，内置站点只在同一官方发布的直链与资产 API 间重试。自定义镜像不自动切换到其他站点。只接受完整响应或与请求范围完全一致的分段，最终按固定大小和 SHA-256 校验，成功后才创建目标文件。

### 2. 从 PCM 生成可用特征

[分析任务调度器](../../src/main/playback/mixTask.ts)把工作交给[分析入口](../../src/services/workers/mixWorker.ts)。普通分析读 22.05 kHz 单声道。启用 MDX-Net、模型文件存在且时长不超过 480 秒时，解码为 44.1 kHz 双声道，同时生成 22.05 kHz 单声道给其他分析使用。分析 PCM 和播放中的媒体元素各有用途，分析缓冲只产生特征，不会接入输出总线。

| 特征 | 计算与来源 | 如何影响交接 |
| --- | --- | --- |
| 可听边界与电平 | [内置分析](../../src/core/mixAnalysis.ts)按 100 ms 统计能量。电平高于 `max(-60, 全局电平 - 27)` 的首尾帧定义有效范围 | 计算片头静音、A 的可听尾部、截尾量与响度补偿 |
| 速度与小节 | 2048 点频谱，首尾重点区域按 10 ms 步长取起音。用宽频变化和低频起音估计有效开头、结尾各最多 48 秒的速度和小节线 | 两侧分别用 A 的 `outro` 和 B 的 `intro`，避免只依据全曲 BPM |
| 调性和段落 | 音高类别分布估调，能量与频谱变化估算段落边界。S-KEY 可提供模型调性 | 兼容调性和接近边界的候选可加分。用户已有的副歌、高潮标记另作保护 |
| 人声活动 | 频谱启发式只给弱线索。可选 MDX-Net 分析 A 尾或 B 头约 21 秒，得到逐帧活动强度和八个频带的人声功率占比 | [歌词合并](../../src/core/autoMix.ts)过滤署名和异常时间，参考逐字结束时间及持续尾音。B 缺歌词且允许联网时，可预取该曲直接歌词 |

开启模型后先发布内置结果，再按[模型推理](../../src/services/analysis/mixModels.ts)的进度更新。Windows 原生 ONNX 推理由 Electron 的 UtilityProcess 执行。取消或收到结果即回收进程。Beat This! 可以使用 DirectML，S-KEY 和 MDX-Net 使用 CPU。原生路径不可用时可走 WASM。模型缺失时仍保留内置分析。检查 `providers` 可以区分每侧节拍后端，`models` 只列两侧共同采用的模型。

**计划何时冻结。** 只有当前任务、视图和会话仍匹配时才接收结果。两侧都有特征就能规划，已选计划距离 A 的混出点不足或等于 0.5 秒时，不再让迟到的模型或歌词移动该交接点。若首次产出计划时已经超过混出点 120 ms，状态为 `late`，不向渲染进程交付该计划。

### 3. 选择交接方式

[默认设置](../../src/shared/model.ts)的歌曲衔接模式为普通。选用 AutoMix 后，初始风格为均衡，最长重叠 32 秒，允许变速 6%，回退淡化 5 秒，保留 B 前奏。三个可选模型默认关闭。[设置校验](../../src/main/preferences/preferences.ts)将最长重叠限制在 8–60 秒，允许变速幅度限制在 1%–12%。

[planAutoMix](../../src/core/autoMix.ts)先检查两曲的可听时长和电平。任一侧可听段不足 8 秒或全局电平低于 −65 dB 时，不生成计划。再检查专辑连续播放。其余候选的时长上限取用户上限、A 时长的 45%、B 时长的 45% 三者中的最小值，自然风格还要再限制到 10 秒。

| `kind` | 进入条件或候选长度 |
| --- | --- |
| `gapless` | 开启同专辑连续播放、专辑匹配、A 尾静音与 B 头静音**合计**小于 0.4 秒<br>**主要听感与执行方式**　直接返回零重叠计划，交给无缝路径。HyPlayer 对两端分别检查 0.4 秒 |
| `beat` | 尝试 16、8、4、3、2、1 小节，按每小节 4 拍计算<br>**主要听感与执行方式**　两路保持节奏关系，可在交接点附近交换低频 |
| `bars` | 与 `beat` 使用同组整小节候选，要求低频交接开启<br>**主要听感与执行方式**　高通滤波逐步交替，可加拍点延迟 |
| `beats` | 8、4、2 拍，要求低频交接开启<br>**主要听感与执行方式**　在可用窗口较短时尝试滤波过渡 |
| `playOut` | 根据 A 的有效尾部、B 的静音长度尝试不同的重叠长度<br>**主要听感与执行方式**　允许很短的自然收尾，不要求匹配速度 |
| `reverb` | 启用尾音效果时加入候选，A 末端有较长静音时加分<br>**主要听感与执行方式**　让经过高通的 A 尾音进入混响 |
| `crossfade` | 以上述时长限制为界，围绕 A 文件末端保留录音<br>**主要听感与执行方式**　规划器能选择的完整收尾方案，与没有可执行计划时的普通淡化回退分开统计 |

**速度匹配。** 两端都要求速度稳定、置信度至少 0.55、各有至少 8 个小节位置。将 B 的 BPM 分别乘以 0.5、1、2，选取让 `r = BPM_A / (BPM_B × 倍率)` 最接近 1 的值。禁用伸缩时只容许约 0.8% 的原始偏差，实际比率取 1。默认保留前奏时可以向前移动 A 的混出位置，容纳 B 第一条小节线前的弱起。

**局部复核。** 两侧都有逐拍拍点时，`align` 在计划窗口内检查共同覆盖和相邻拍点。任一侧少于 3 拍、单次初始偏差超过 110 ms 或拟合后仍有超过 55 ms 的残差，都会淘汰该候选。至少配对 6 拍且允许伸缩时才拟合速度斜率，限制为 ±0.008，起点平移最多约 ±60 ms。同速匹配会反向复查共同区间中的额外拍点，防止漏过局部倍拍。半速、倍速允许较快一侧多出的细分拍。缺少逐拍拍点时沿用小节网格，因此不能把 55 ms 当成所有播放的误差保证。

**保护与排序。** 以 100 ms 为步长检查双路静音和人声冲突。连续三帧双路都低于 −65 dB 会淘汰候选。开启人声避让后，截掉超过两帧强人声或加权冲突量超过 1.001 的候选会出局。剩余方案只保留冲突量距最低值不超过 0.095 的一组，再综合模板基础分、风格、调性、段落、变速、声部拥挤、响度差、截断和上一种接法排序。冲突量按人声活动强度加权，不能直接当成两人同时唱歌的秒数。没有候选通过时返回空计划。

**决策诊断。** `MixView.trace` 记录尝试数、按原因统计的淘汰次数和分数最高的三个不同类型。每项仅保留类型、得分、出入点、时长、速度与冲突量。设置页同时显示节拍证据、速度上限或可用窗口对同步的限制。候选数包含不同长度、位置和模板，不能从三项摘要推算通过数。[执行记录](../../src/renderer/src/audio/mixEvents.ts)只保存当前渲染进程最近一次混音的路径或失败原因，避免把缓冲、迟到、起播和接管失败误读为规划器淘汰。

### 4. 预读、起播与混音

[播放调度](../../src/renderer/src/audio/playbackEngine.ts)只把会话号、下一项键均匹配的计划交给[双路交接控制器](../../src/renderer/src/audio/audioHandoff.ts)。在线 AutoMix 的预读窗口取预读设置、80 秒和预计提前量加 8 秒的最大值。还要满足当前媒体可用、没有拖动等条件。预读 B 只准备备用播放器，真正出声要等到计划起点。

| 字段 | 时钟与含义 |
| --- | --- |
| `exit`、`entry` | A、B 各自的媒体时间。A 到达 `exit` 时，B 应已定位到 `entry` |
| `seconds` | 按 A 的媒体时间计的计划重叠长度。调速时可能与墙钟经过时间不同 |
| `rate`、`glide` | B 相对 A 的计划速度比，以及是否同步改变两路的速度 |
| `lead` | B 片头静音折算到 A 时间轴后的长度 |
| `pivot` | 可听重叠中的增益或低频交接位置，可随 A 最后一句人声后移。标题切换按可听中点计算 |
| `gain`、`release` | B 的线性补偿倍率及重叠后撤销补偿的时间 |
| `score`、`clash` | 规划阶段的相对分数和加权冲突量，用于比较同一曲目对的候选 |

**起播检查。** B 的位置偏离目标超过 35 ms 时先定位。到达 A 的混出点时，B 需要有一段连续缓冲覆盖 `entry` 到 `entry + seconds × rate`，两端有 50 ms 容差。渲染端最多接受约 160 ms 的起点迟到，与主进程生成计划时的 120 ms 检查分属两道关卡。预读失败或错过窗口后，按[普通淡化时长](../../src/core/transition.ts)和可用缓冲尝试缩短重叠，必要时等到自然结束。

**速度与时钟。** [smartBlend](../../src/renderer/src/audio/smartBlend.ts)为两路启用 `preservesPitch`，B 的 `play()` 成功且完成必要的定位后，约每 16 ms 采样媒体时间并更新速度。令 `u = clamp((A拟合时间 − exit) / seconds, 0, 1)`，`s = u²(3 − 2u)`。开启滑变且计划满足斜率与幅度限制时，[mixFrame](../../src/core/autoMix.ts)给出的 A 速度为 `rate^(-s)`，B 速度为 `A速度 × rate`。因此 B 在重叠结束时回到原速。相对变速不超过 1.5% 时，A 保持原速，B 在交接后平滑恢复，避免 A 在播放中切入保调变速。其余不适合滑变的方案也在交接后恢复，最长 20 秒。如果按两侧实际拍点拟合出的速度差在整段内只累积 12 ms 或更少，按原速重算截距，仍需通过拍点误差与覆盖检查。

[时钟与调度](../../src/renderer/src/audio/mixAutomation.ts)按 AudioContext 时差与上次实际速度积分，用最近 16 个观测的偏移量拟合截距。从第五个样本开始去掉两端极值。估值限制在原时钟附近 24 ms，保持连续区间内单调。间隔超过 250 ms、时间倒退或预测偏差超过 90 ms 时重建拟合。

用 `B拟合时间 − entry − (A拟合时间 − exit) × rate` 估算漂移。允许伸缩时，节奏型方案在变速时忽略 6 ms 以内的误差，原速时忽略 18 ms 以内的误差，按超出部分每秒 1.25 倍反馈，速度修正量最多 ±3.4%，每秒变化不超过 0.16，最后半秒逐步撤销。总速度仍受用户上限约束。B 起播落后超过 65 ms 时，仅在未出声、交接开始的前四分之一内且允许跳过前奏或目标仍处于片头静音时，尝试一次重新定位。等待上限约 180 ms，绝不回拖已出声的媒体。

**起播误差。** 节拍过渡在目标前静音启动 B，提前量最多占交接时长的 3%。原速用 `min(13 ms, baseLatency / 2 + 6 ms)`，变速用 `min(26 ms, baseLatency + 14 ms)`。仍按原目标安排可听曲线。越过混出点后才跟踪相位。忽略不超过 0.002 的微小调速写入，回到原速时将阈值收紧至 0.0001。媒体时间不包含声卡延迟。

**提前排程。** 每次最多向前安排 320 ms，以不超过 8 ms 的间隔为两路增益、尾音、滤波和两个分轨进度写入线性斜坡。剩余不足 100 ms 或预计位置偏离至少 18 ms 时，从当前值重新排程。媒体元素的变速仍由控制循环执行。拖动、停止、失败或交接完成时，取消旧曲线并保留瞬时值，避免下一次播放收到迟来的自动化事件。

**信号路径。** 双路混音只在交接期插入临时总线。干声和尾音分别进入该总线，之后共用原有音效与输出路径。

```text
A 原曲或分轨 → A 滤波器 → A 增益 ──────────────────┐
               └→ 300 Hz 高通 → 延迟或卷积混响 ─┤
B 原曲或分轨 → B 滤波器 → B 增益 ──────────────────┴→ 混合总线 → 软限幅 → 原音效链
```

- **神经分轨。** 主进程只给受信任的主窗口返回本次会话、下一队列项和计划匹配的片段，限制每次任务的请求数。仅读取清单指定并通过 SHA-256 校验的权重。每侧暂存首端或尾端最多 30 秒，切换输出时可复用已完成的特征分析，40 条特征缓存不保存 PCM。计划变化合并 350 ms，交接开始、计划撤销或超时会终止后台工作。
- [独立线程](../../src/renderer/src/audio/htdemucs/worker.ts)调用[移植的 Folia 推理内核](../../third-party/folia/README.md)，处理 44.1 kHz 双声道。每段 172032 帧，步进 57481 帧。反射填充两端，错开分析窗的频谱帧边界，按三角窗权重归一，降低边缘串音。推理量增加，超时仍用实时路径。输出鼓、贝斯、其他伴奏和人声。每 20 ms 对四路做 1024 点频谱分析，在两曲同时有人声时降低次要一侧的权重，以两侧人声能量占比的较小值判断冲突。占比超过 7.7% 时逐步介入，达到 25.4% 时作用最大。频带内人声占比不超过 22% 时保留该频带的伴奏，避免把泄漏到人声轨的鼓与吉他一起压低。
- [滤波器生成](../../src/renderer/src/audio/htdemucs/filters.ts)按功率比例得到频率增益，再通过实倒谱构造 128 抽头最小相位滤波器。两路 AudioWorklet 按实际采样率对应的系数逐样本插值，起止为单位脉冲。这样可以跟随媒体变速并保留实时解码路径。声部占用相同频带时仍会相互影响，不能视为独立的四条原始录音。
- **实时估算回退。** [分轨处理器](../../src/renderer/src/audio/stemProcessor.js)在交接期间使用七个低通差分与最后的残差构成八频带。用 MDX-Net 的 100 ms 掩码估计人声，缺失时只在中频参考稳定的中央声像。用 3 ms 与 55 ms 包络差估计瞬态，再将非人声剩余量分配给低频和伴奏。冲突时先保护 A，过交接点后保护 B。调节量约用 14 ms 平滑。已由主滤波器交接低频时不重复压低低频。停用人声避让时不传人声掩码。两条进度通道共享同一时间轴，选中后才编码每帧各 9 个字符的数据。处理器不可用时保持双原曲路径。估算声部无法用作录音室分轨文件。
- **增益。** 在计划的片头静音期间，A 保持原增益。一般使用正弦与余弦曲线。`beat` 让 B 先升、A 后降，再按两路增益的平方和开方归一化。B 的电平补偿在归一化后乘入。恢复期在分贝域按平滑三次曲线撤销补偿，目标值用 15 ms 时间常数平滑。
- **电平。** [loudness](../../src/core/mixAnalysis.ts)在能量域做绝对和相对门限筛选。通常用全局电平的 30% 与局部电平的 70% 计算 A、B 的差值。补偿限于 ±6 dB。如果 A 的局部估计比整首低 1 dB 以上且 B 需要衰减，`recoverDb` 在可听重叠期间按三次平滑曲线逐步收回部分衰减，最大斜率为每秒 1 dB，且不超过单位增益。按 `10^(dB/20)` 换算出重叠结束时的倍率 `gain`，剩余补偿在 2–9.5 秒内释放。这是相对电平估计，不能直接标成标准 LUFS 测量。
- **低频与尾音。** `beat` 以 180 Hz 低架滤波器在约 260 ms 内交换低频，最大衰减 24 dB。`bars` 和 `beats` 改用高通扫频。启用尾音时，滤波方案可加 0.75 拍的反馈延迟，限于 0.16–0.8 秒。`reverb` 使用约 3.5 秒的双声道衰减噪声脉冲。
- **余量。** 总线先乘 0.25，WaveShaper 的表把该范围映射回原幅度。绝对幅度超过 0.94 才进入平滑压缩区。在 [DSP 工作线程](../../src/renderer/src/audio/signal.js)可用时，交接期还会打开已有的双声道联动峰值保护，复用 128 帧前瞻，结束或取消时释放。该保护位于音效之后、用户音量之前。软限幅单独使用时无法约束采样间峰值，设备端重采样和系统处理也会改变实际波形。

### 5. 推进队列并接管

A 从 `exit` 起已走过 `(seconds + lead) / 2` 时，[混音器](../../src/renderer/src/audio/smartBlend.ts)请求推进，报告 B 的实际媒体时间。若 A 已结束也会触发请求。例如总重叠 8 秒、B 片头静音 2 秒，标题切换请求发生在第 5 秒。把 `pivot` 改成 0.8 不会把这个请求推到第 6.4 秒。

[主进程的 advance 处理](../../src/main/index.ts)重新检查播放会话、输出、时间窗口、`nextKey` 和队列的 `order.peek`，防止拖动、手动点播、重排或随机顺序变化让旧任务推进错误条目。合法的 B 位置用于初始化新会话。渲染端 `promote` 复用正在播放的 B，交换主备角色并记录 `automix`。A 完成淡出后暂停，B 恢复增益与速度，尾音结束后断开临时总线。

| 异常 | 防护与核查点 |
| --- | --- |
| B 的起播请求迟迟未完成 | `play()` 有 650 ms 截止时间。核查 B 的解码状态、错误和缓冲范围 |
| 接管前 B 的媒体时间不再前进 | 约 350 ms 后结束本次智能混音。区分真正的停滞和两个时钟之间的固定偏移 |
| 已请求推进但没有接管 | 等待超过 800 ms 时退出。检查会话号、队列键、重排和主进程的时间窗口 |
| 暂停、拖动、播放路径改变 | 取消相关任务和临时音频连接。接管前保留 A，接管后保留 B，避免旧任务重新接管 |
| 设置已开但结果显示普通淡化 | 依次查 `unsupported`、`analyzing`、`unavailable`、`late` 或 `ready`，再看 B 的缓冲与实际接管结果。计划就绪只说明规划成功 |

## 可复算的例子

使用[规划器单元测试](../../tests/unit/autoMix.test.ts)中的 `features` 构造两首各 60 秒的合成特征。令 A 为 120 BPM、−16 dB，B 为 58 BPM、−30 dB。两端置信度均为 1，调性相同，没有歌词、静音、段落标记和模型拍点。保留测试夹具每 2 秒一条的小节网格，将 `mixMax` 设为 16。这个样本用于隔离速度比、增益和候选选择，未模拟真实的 58 BPM 波形。

| 只改变一项设置 | 实际返回类型 | A 混出点 |
| --- | --- | ---: |
| 保持默认 6% 变速上限 | `beat` | 44 s |
| 变速上限收紧到 2% | `playOut` | 52 s |
| 关闭保调伸缩 | `playOut` | 52 s |

| 只改变一项设置 | B 进入点 | 计划重叠 | 速度比 |
| --- | ---: | ---: | ---: |
| 保持默认 6% 变速上限 | 0 s | 16 s | 1.03448 |
| 变速上限收紧到 2% | 0 s | 8 s | 1 |
| 关闭保调伸缩 | 0 s | 8 s | 1 |

B 的 58 BPM 按双倍节奏映射到 116 BPM，`120 / 116 ≈ 1.03448`。约 3.45% 的偏差落在 6% 内，超过 2%。两曲电平相差 14 dB，实际只补偿 6 dB，得到 `gain ≈ 1.99526`、`release = 9.5`。在第一行方案的中点，`mixFrame` 给出 A、B 速度约 0.98319、1.01710，目标增益约 0.70711、1.41086。增益是混音节点的乘数，实际输出还取决于输入波形、平滑和限幅。

把两端改为相同的 120 BPM 并传入同专辑标记。令 A 尾静音为 0.20 秒，B 头静音为 0.19 秒时返回 `gapless`，改为 0.21 秒后本样本返回 `beat`。后一种结果只表明需要重新评分，其他歌曲仍可能选中不同方案。

## 如何验证与继续改进

从仓库根目录运行离线检查。第一个文件覆盖规划、歌词、低频与速度限制等逻辑，第二个文件包含播放运行时和普通淡化边界。上表的数值来自直接调用同一组函数，单元测试只断言其中部分性质。

```sh
npm test -- tests/unit/autoMix.test.ts tests/unit/player-runtime.test.ts tests/unit/autoMixTiming.test.ts tests/unit/autoMixStems.test.ts tests/unit/output-protection.test.ts
```

要验证声音，按[回放命令](../guides/automix.md#实现与验证)运行双路 PCM、隔离网络响应和各输出模式测试。核对计划、实际接管和声卡输出三个阶段。既有的[真实歌曲报告](../reports/automix.md#规划器)记录 48 个曲目 ID、2,218 个有方向的组合。在该组样本中，节拍模型方案的对拍组合数从 94 降到 59，可比较拍点误差 P95 从 139 ms 降到 31 ms。参考拍点与模型同源，且入选样本变化。该指标不能用于推断任意曲目上的精度，也不能用于三款播放器的听感排名。

### 复测重点

- 对照候选淘汰原因、实际使用路径与交接前后的队列键。用晚到的计划、缓冲不足、拖动取消和倍拍片段区分规划与执行问题。
- 用相同 PCM 分别测量混音总线与最终峰值保护的输出，记录播放器时钟误差、静音、接管回跳与峰值。不要将模型拍点残差视为声卡同步误差。
- [同输入混音核心对照](../reports/automix.md#同输入混音核心对照)保留原曲、分轨和高电平输入的分组结果。人声避让按双路分开测量。分离伪影仍需盲听及有独立声部的参考录音评估。
