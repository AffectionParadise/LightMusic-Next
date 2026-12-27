# Folia 0.8.6 与轻音的移植差异

2026-12-27 · [277 条功能与设计对照](folia-086-details.md) · [235 个设置项和 75 个分享码字段](folia-086-settings.md)

## 结论

轻音已接入 Folia 的大量绘制能力。最值得先修的是**在现有流程中丢掉的数据**。同一段和声从普通歌词切到 Folia 会消失，雾笺有拍点也可能收不到分部件强度，笔记预览超过 1000 首时可能少算跳过数量。三项均有隔离复现，见下文。

本轮记录 277 个观察点，其中 **92 项未找到对应实现，88 项仅部分覆盖**，另有 31 项替代实现、36 项在核查范围内已覆盖、7 项待核验、23 项平台或权限边界。观察点按用户操作、模式实现、数据格式分别记录，同一项开发可能关联多行。不能用这些数量估算产品完成率，也不能再加上设置或分享码的行数。

| 查找目标 | 已确认的差异 | 详细记录 |
| --- | --- | --- |
| 播放页实际看起来哪里不同 | 轻音的 57 种动效由 18 种上游内置样式和 39 种随包模组组成。上游 20 种内置样式中，米偌是新版新增，静止已在旧包内但未独立登记。6 类背景由轻音宿主另行处理 | [F043–F068](folia-086-details.md#内置样式与背景) |
| 首页和窗口设计 | 缺 Bravais 墙体、留窗和信息缝，Lattice 海报与电台形态，胶囊直接拖放及 Ponder 分章演示。已有封面选歌、边缘衰减、快捷命令和迷你窗 | [F069–F114](folia-086-details.md#页面窗口与交互) |
| 歌词与创作 | 缺完整 FIA 首次导入、逐词时间轴、独立参考音频和 AWLRC 容器拆解。已有分词适配不能往返所有轨道。副轨排列、和声及音译还需分开验 | [F001–F030](folia-086-details.md#歌词编辑舞台和扩展) |
| 曲库和搜索 | 连续写入的复扫时机、同名实体消歧、合辑归并、持久拆分、批量候选二次核对、暂存来源、近听的账号隔离有差异 | [F115–F138](folia-086-details.md#曲库搜索与历史) |
| 音源和账号 | QQ 的 99 号推荐电台语义、每日歌曲与历史、个人榜和网盘值得先核。酷狗已有多个个人栏目，仍缺负反馈换曲等操作。另有波点、飞牛、Spotify、YouTube Music、Apple Music 等不同接入范围 | [F139–F163](folia-086-details.md#音源与个人功能) |
| 播放和分析 | 智能动感的强度、缓存与适用条件，混音过渡、调音效果、语音暂停和上报有差异。原生 PCM 输出和 mpv 独立解码需分开评价 | [F164–F203](folia-086-details.md#播放分析与输出) |
| 家庭服务器与跨端 | 缺 Navidrome 直接播放、结构化歌词、星标和远端歌单管理等路径。已有主题归档及人工同步，未覆盖整库增量、未匹配主题保留和跨音源身份匹配 | [F204–F225](folia-086-details.md#家庭服务器与同步) |
| 数据交换与直播 | 缺混合来源歌单 JSON 往返，时刻导入会转成书签。直播已有歌词、时钟和清空，未覆盖独立主题、资源包及完整播放器事件。透明 MOV 已有，格式选择不同 | [F226–F259](folia-086-details.md#文件交换直播与兼容性) |
| 桌面与扩展 | 检查主窗穿透解锁、Dock 控制、快捷键、显卡诊断和崩溃报告。模组市场、音源包、浏览器版和自托管服务需要单独决定发行范围 | [F260–F277](folia-086-details.md#桌面诊断与部署) · [F031–F042](folia-086-details.md#歌词编辑舞台和扩展) |

## 四组隔离复现

以下均使用合成输入，不写入用户曲库。前三组直接调用轻音现有函数。第四组从两版源码和轻音适配中取出相关逻辑验证，未启动上游应用。明细中“建议验收”列是下一轮可执行的检查。

### 一首歌有两条和声

构造主行，含两个正文分词、一条译文、一条音译和译文逐字时间，另附两条分别从 0.1、0.2 秒开始的和声。将这一行传给 [timeline](../../src/core/lyrics.ts#L271)，时长 4 秒，译文、音译都开。

- 主文、正文分词、译文文本、音译和正文时间保留。结果缺少 `backing`、`backgroundVocals` 和 `subWords`。
- [动效页](../../src/renderer/src/features/lyrics/Folia.tsx#L178)使用这个时间轴。[只读歌词快照](../../src/main/integrations/stream.ts#L34)另有保留和声的映射。两条路径要独立验收。
- 修复时以 [Folia 的叠层入口](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/visualizer/VisualizerRenderer.tsx#L99)为参照，切换普通歌词、动效、OBS 和导出，逐轨核对文本、起止点及静音段。避免把和声挤进翻译行。

### 时刻导入的三个临界点

用 `folia-song-notes` v1 合成已入库且能唯一匹配的网易云记录，调用 [compareNotes](../../src/services/library/notesExchange.ts#L51)。[预览入口](../../src/main/library/homeLibrary.ts#L122)直接采用这份结果。

| 最小输入 | 实际结果 | 建议验收 |
| --- | --- | --- |
| 一枚标签，正文 A 分别无时间和零秒，正文 B 在 1、1.04、1.06 秒各一条 | 剩四个书签，分别是零秒标签、零秒 A、1 秒 B、1.06 秒 B。导出格式为 `LightMusic-Progress-1` | 区分标签、普通评论及定时评论，预览展示合并规则 |
| 一首歌 501 条不同评论 | 500 条保留，跳过 1 条 | 在写入前展示每曲上限，并允许取消 |
| 1001 首，每首一条不同曲目记录 | 结果只有 1000 首，`unmatched` 和 `skipped` 均为 0 | 即使保留处理上限，也需明确提示未纳入的数量，避免误以为全量导入 |

轻音按路径或唯一来源匹配的保护应保留。上游的[时刻文件](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/docs/song-notes-file.md#L42)和[歌单文件](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/docs/folia-playlist-file.md#L37)是两个独立格式。

### 同一分享码只改样式名

把[上游压缩器](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/utils/appearanceCodec.ts#L600)会写入的全部顶层键送入 [decodeFoliaCode](../../src/main/preferences/foliaPreferences.ts#L52)。75 个键中 10 个被映射，65 个作为未知字段处理。再用下列六项生成两个分享码，交给 `foliaPreferences`。两份仅改变 `vm`。

```json
{"rvms":true,"rvm":["classic","miro"],"vm":"classic","vo":0.6,"lfn":1.2,"sst":true}
```

| 样式 | 返回的设置 | 跳过 |
| --- | --- | ---: |
| classic | 译文、随机开关、样式和该样式的透明度与缩放 | 1 |
| miro | 译文、随机开关 | 4 |

两份都丢掉随机候选范围。若保持白名单，预览应列出未知样式、受影响的关联设置和未恢复的候选项。详见[逐键表](folia-086-settings.md#分享码字段)。

### 雾笺的六个部件

两版上游智能动感初始均关闭。对照条件是选择实时或缓存分析、有可用数据、非静态、场景上屏、未单独关闭该效果。用第 1 秒的拍点和一次强度 1 的底鼓、两个人声电平样本模拟输入。随包版用于核对的 23 份源码与归档内容逐字节一致。

| 核查对象 | 上游默认读值 |
| --- | --- |
| 水族箱 `jelly`、`weed`、`bubble`、`spot` | 各 1<br>**轻音现有逻辑**　各 0 |
| 雨景 `rain`、`bump` | 各 1<br>**轻音现有逻辑**　各 0 |
| 模拟同一次鼓点，检查雨量和触发次数 | 1、1<br>**轻音现有逻辑**　0、0 |
| 已退役的 `pendolo.gearBeats` 和 `latent.pulse` | 各 0<br>**轻音现有逻辑**　有拍点时各写入 1 |

[轻音适配](../../src/folia/stage.jsx#L265)为 15 个主键写入数值，缺少部件键和退役过滤。对照[上游默认值](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/services/beatFx/beatFxLive.ts#L127)及[雾笺部件读取](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/components/visualizer/nebbia/createNebbiaRuntime.ts#L266)。无拍点时也要单测，只有鼓点和人声时雨景回退雨量 1，未读取人声。

读数不能直接推断最终画面。时计还要求鼓点激活，隐现背景受透明模式限制，预览和调参入口也有分析供给条件。新版雪景另加 `snow`、`bump` 两个部件，沿用现有映射会面临同样风险，尚未在轻音运行新版。

## 建议的实施次序

1. **保护已有数据。** 先补和声、副轨时间、时刻未处理计数、分享码差异预览及动感子键的回归样本。确认正常输入不变，未知字段保留明确提示。
2. **补足用户可直接感知的工作流。** 给 FIA 和 AWLRC 设计完整导入与回写，再补逐词拖轴、循环校准和撤销。并行核对混合歌单迁移、同名实体归并与账号历史隔离。
3. **分开迁移绘制和布局。** 先对照米偌、静止、雾笺、莫奈及心象、流光、浮名、云阶的手写层，保留现有窄窗、定位与暂停补丁。再评估曲库墙、信息缝、胶囊和影厅。升级归档前检查[本地构建补丁](../../scripts/folia.mjs#L226)对新源码是否仍匹配。
4. **用真实授权验证服务。** 先核 [QQ 上游 99 号电台定义](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/sources/qq/core/qqGuessYouLike.ts#L8)与[轻音请求](../../src/services/sources/qq/account.ts#L495)。分别验证私人 FM、猜你喜欢及历史日推，空结果不互相填充。Navidrome 先用只读、允许播放但禁止下载的测试账号区分搜索、播放与下载权限。远端增删操作应有独立的授权与回退方案。
5. **单列平台取舍。** 运行时安装模组、远程控制本机队列、媒体分发、远端背景、独立 mpv 与浏览器版部署会改变权限、依赖或产品范围。保留现有隔离，先确认使用场景。开发模式的终端界面也单独标注。

## 范围和验证

- 上游使用 [Folia v0.8.6](https://github.com/chthollyphile/folia-major/tree/770fe5c925249bd1ae43b91cf067cfd819c777ed)，核对时 `main` 与该版本均指向 `770fe5c`。轻音用[构建脚本](../../scripts/folia.mjs#L22)固定的 [v0.8.4](https://github.com/chthollyphile/folia-major/tree/72aba91dc2cb727eead2769a7adc7b8bb4021517) 与其本地适配、宿主实现、随包模组共同对照。轻音按复核时的 d06d241 工作树核查，含当时的并行修改，历史报告保留原日期。
- [两版比较](https://github.com/chthollyphile/folia-major/compare/v0.8.4...v0.8.6)跨 175 个提交。比较接口只列出 300 个文件，故按 UTF-8 读取两份 tar 归档，逐路径比较文件内容，避免系统解包时的中文文件名转码影响结果。旧版 5775 个文件，新版 5937 个文件，新增 164、修改 342、删除 2、不变 5431。新版 5937 个文件对象均与 GitHub 递归树一致。按路径计数，改名按删增计。508 个变动路径含 276 个 `src/` 路径和 136 个 `test/` 路径。
- 按[内置登记表](https://github.com/chthollyphile/folia-major/blob/770fe5c925249bd1ae43b91cf067cfd819c777ed/src/types/visualizerModes.ts#L15)、[轻音目录](../../src/shared/catalog.json#L406)和[样式选择逻辑](../../src/shared/folia.ts#L4)核对。20 个样式中有 12 个模式目录逐字节相同，隐喻只增加许可文件，另 7 个涉及功能文件增改。6 种背景目录及共享文件共 46 份未变。共同渲染层仍可能改变显示。
- 设置表逐项核对 17 类、235 个唯一登记 ID，30 项缺口、44 项部分、36 项替代、113 项已覆盖、5 项待核验、7 项边界。明细表与设置表均给出两侧入口，适合按编号复核。完整文件比对只证明路径和内容的变化，未逐行审读全部依赖或逐个操作所有画面。
- Windows、Node.js 26.15.1 的定向离线测试通过 21 个文件、288 项用例。下列命令运行项目已有测试，四组隔离复现另按上文条件执行。未启动两端应用做逐帧对照，未做真实账号、设备、音源接口或跨平台实测。需补现场证据的观察点为 F022、F086、F105、F118、F123、F199、F248，以及 S041、S138、S149、S152、S175。

```powershell
npm test -- tests/unit/folia tests/unit/connections.test.ts tests/unit/lyric-projects.test.ts tests/unit/lyric-vocals.test.ts tests/unit/regular-lyrics.test.ts tests/unit/lyric-files.test.ts tests/unit/lyric-imports.test.ts tests/unit/stage-media.test.ts tests/unit/theme-presets.test.ts --maxWorkers=2
```
