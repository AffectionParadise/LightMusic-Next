# 0.20.0 原生发行验收

本页按版本倒序记录发行验证。查找 0.12.0 及更早版本时，可按[历史版本和验收环节](#早期发行记录)定位。

[v0.20.0 已发布](https://github.com/AffectionParadise/LightMusic-Next/releases/tag/v0.20.0)。六种系统与架构组合的原生验收均通过。

- [原生构建记录](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/49842302391)与[Apple Silicon 验收及补发](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/49849219808)使用提交 `5ce7aaf`。前三次 GitHub 未分配到 Apple Silicon 执行机。先发布五个已验收的包和源码，再用 xcode-27 镜像完成同一提交的 Apple Silicon 原生测试并补发。
- Windows x64、Windows ARM64、Linux x64、Linux ARM64、macOS Intel 和 Apple Silicon 分别执行依赖安装、类型检查、单元测试、原生打包、解压和 Electron 实际启动。Windows x64 还通过 ESLint、更新器和旧包清理测试。
- 解压测试使用临时签名密钥，验证 SHA-256、版本、系统与架构，模拟启动失败并检查回滚，再检查成功启动确认与测试数据保留。macOS 另校验应用本地签名。Linux 使用 Xvfb。
- LX 测试通过模拟的网络响应播放 440 Hz 测试音，检查音频解码与脚本请求，连续切换三个脚本，验证同一队列项、重复导入去重、删除未启用项、旧格式配置迁移、重启恢复和无效脚本处理。未请求真实第三方脚本服务。
- 核查范围不含物理声卡独占、所有 Wayland 桌面、Windows 发行证书和 Apple 公证。Windows ARM64 的兼容音频组件依赖 x64 应用兼容能力。参见[平台差异](../architecture/platforms.md)。
- 已核对 GitHub Release 的 14 个附件和六个签名更新清单，从 GitHub 下载 Windows x64 正式包和源码并验证 SHA-256。使用正式版 0.19.1 的更新模块在中文临时目录验签、解压并替换到 0.20.0，保留测试数据，实际启动后通过版本确认与 LX 播放验证。未接管用户日常使用的安装目录。

# 0.19.1 首次公开分发

- [GitHub Release](https://github.com/AffectionParadise/LightMusic-Next/releases/tag/v0.19.1) 对应提交 `8c39369`。Windows x64 [发布任务](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/49832345569) 通过。早期候选 v0.19.0 只保留源码标签。该候选在英文 Windows 的中文路径上解压失败，已改用暂存目录和相对文件名。
- 独立源码构建通过类型检查、ESLint、723 项测试及更新签名和回滚测试。另 1 项需 Java 源码，在带 Java 参考目录的工作区通过。本地便携版验证了实际解压、重启、便携数据、歌词、音频转换和标签回写。
- 从 GitHub 下载并核对了两个 ZIP。配套源码共 1226 个文件，忽略文本换行差异后与本地验收快照逐项一致。正式便携包通过实际解压、重启和测试数据保留验证。
- Windows 可执行文件未做 Authenticode 签名。在线更新由 Ed25519 清单约束。首发无法证明从旧的正式发布版升级的完整体验。其他系统的进度见[平台支持](../architecture/platforms.md)。

**GitHub 附件 · SHA-256**

- **LightMusic-Next-win-x64.zip** `139e473e8c5325b38ad429177b82d1d17edd3ed24d20ca89ba4ad7afd7da2d5c`
- **LightMusic-Next-source.zip** `f0a72b5f7de30235190b682215fbe671ea47d4c95fec2de22195b1d4ade5f59f`

有关旧版下载格式的测试记录按当时版本保留。当前歌词行为见[Java 功能复核与分站实测](../parity/java-audit.md)。

# 0.18.0 歌曲绑定 MV 与音乐馆实测

2026-12-16 · Windows x64 · Node 26.15.0 · Electron 45.7.0 · Java 3.1 基准 `5f2ce0fe`。见[功能对照](../parity/parity.md#0180-歌曲绑定-mv-与音乐馆聚合)、[19 站明细](../architecture/sources.md#electron-0180-分站验收)、[迁移进度与剩余差异](../planning/progress.md)。

## 构建与桌面测试

- 在开发目录执行 `npm run build`、`npm run typecheck`、`npm run lint` 和 `npm test`。22:37 时 53 个文件、687 个测试全部通过，包含读取 Java 参考目录对照 719 项标签、742 条参数映射和 47 项加载器注册的测试。
- 将交付代码复制到没有 Java 的独立目录，按锁文件安装依赖，复用版本匹配的本地 Electron。执行同一组检查和 `npm run dist:win`。最终 686 项通过，1 项依赖 Java 标签源码的对照测试跳过。ASAR 中 162 个应用文件和编译输出一致，检查未发现工程绝对路径、JRE、JAR 和真实曲库。源码 ZIP 与程序来自同一快照，之后并行修改的歌词检索、设置、封面浏览等不在此包内。
- `npm run test:e2e`、`npm run smoke:packaged -- --layout --styles --wasapi` 通过。实际 ZIP 解压、启动、重启与数据保留、歌词、连续切歌、定位、8 个频谱画布、14 组偏好、音高、FIR、GStreamer、标签备份、WASAPI 共享 48000 Hz F32LE 均通过。独占硬件输出仍未验收。
- 便携版 11 组窗口回归覆盖绑定 MV、猫耳分段音频、搜索续载、相关视频、用户、电台、歌手、歌单、专辑、分站重试和下载管理。用 `node tests/e2e/linked-video-ui.mjs --packaged` 复测只有含明确关联的曲目显示 MV，右键保留查找功能。测试视频与原歌分别为 6 秒和 180 秒，视频经菜单下载、逐字节验收、行内点击播放，断网后重开本地视频。断网时从歌曲再次请求视频被拒绝，未改变原会话。延迟的旧请求和未知编号也未替换新会话。固定响应不计入下方实网结果。
- 本地产物位于 `dist/0.18.0`。两个 ZIP 各附 SHA-256，Windows 包为 `3f17eb7ec67c6913835ad6be39a0863adfa19c05877a54b71cca3599c85ce68b`。未签名、未上传。

## 检索与推荐

[默认来源](history/180/provider-check-180.json)、[目录](history/180/catalog-check-180.json)及[首段](history/180/stream-check-180.json)独立抽样。205 个目录入口中 188 个非空、4 个为空、13 个失败或受限。60 组媒体探测取得 49 组播放首段、18 组下载首段和 36 组歌词。每组只检查部分候选，首段数据不能证明可完整播放。

[搜索专项](history/180/search-check-180.json)77 组里 65 组普通结果、3 组汽水建议、9 组受限或失败。酷我搜索前两页 60 个条目均与原接口顺序一致。重跑命令为 `node tests/live/search-live.mjs`，交付报告只保存计数、来源和错误类型。

[音乐馆默认页](history/180/hall-check-180.json)13 个栏目共返回 2968 条记录，所有 87 个已注册的站点与栏目组合都贡献了数据。首屏耗时 101 至 1691 毫秒。[分类页](history/180/hall-tags-check-180.json)6 组共 1145 条，耗时 348 至 2728 毫秒。完整目录和分类查询共享 15 秒时限，模拟站点忽略取消时仍保留及时返回的结果。测量仅覆盖本次匿名环境和选定分类。

## 四站绑定 MV

[检索和目录关联检查](history/180/linked-video-check-180.json)共 23 组，636 条记录中 434 条带有效关联，包含跨入口重复项。对歌曲搜索和新歌推荐的前 3 个绑定条目分别查详情，24 次请求中 19 次得到有效详情，其余 5 次不可用。可用 `node tests/live/linked-video-live.mjs` 复查。MV 编号从原站获得，不按曲名推测。

**原站 · [搜索首个绑定视频](history/180/linked-download-180.json) · [新歌推荐绑定视频](history/180/linked-new-download-180.json)**

- **网易云**
  - 搜索首个绑定视频 640×480，31033049 字节
  - 新歌推荐绑定视频 1280×720，46272537 字节
- **酷狗**
  - 搜索首个绑定视频 1280×720，80567372 字节
  - 新歌推荐绑定视频 1280×720，8992941 字节
- **QQ 音乐**
  - 搜索首个绑定视频 720×480，46781791 字节
  - 新歌推荐绑定视频 1280×720，26409168 字节
- **酷我**
  - 搜索首个绑定视频 648×432，24907793 字节
  - 新歌推荐绑定视频 前三项不可用，复核该页 6 个绑定编号，视频播放和下载权限均受限

便携版 7 / 8 个入口完成在线解码、视频保存和本地解码，共 264964651 字节。抽查使用 `node tests/e2e/media-end-to-end.mjs --native NC:linked KG:linked QQ:linked KW:linked`，新歌一组使用 `linkedNew`。测试核对当前会话、视频身份、原站、前进的播放时钟、画面尺寸、视频帧及文件长度。本次七个通过的样本均有非零音频峰值。

## 常规在线解码

临时配置、静音播放，关闭自动换源、跳过失败和第三方解析，音频偏好 128 kbps、视频偏好 720p。每个入口至多尝试 6 个候选，核对本次会话、超过 2 秒的时钟和非零峰值，视频还要有有效尺寸。总计 65 / 88。含失败项的分组实际返回了非零状态，完整结果均保留。猫耳 29 次候选请求标记为受保护，可能有跨入口重复。

| 分组 | 解码通过 | 实测限制 |
|---|---:|---|
| [搜索和推荐](history/180/decoder-check-180.json) | 26 / 26 | HiFiTi 和咕咕共三组经酷我解码 |
| [歌单](history/180/playlist-decoder-check-180.json) | 9 / 9 | 哔哩哔哩为榜单摘录 |
| [专辑](history/180/album-decoder-check-180.json) | 7 / 8 | 汽水返回一项，没有可测候选 |
| [歌手](history/180/artist-decoder-check-180.json) | 8 / 18 | 部分候选不可用或受保护，含零结果 |
| [用户](history/180/user-decoder-check-180.json) | 4 / 9 | 网易云周榜无候选，喜马拉雅受限，猫耳受保护 |
| [电台与节目](history/180/radio-decoder-check-180.json) | 5 / 10 | 猫耳受保护，喜马拉雅列表受限 |
| [关联推荐](history/180/related-decoder-check-180.json) | 6 / 8 | 猫耳社团、喜马拉雅倒序节目未通过 |

## 完整保存和本地重播

[基础样本](history/180/native-download-180.json) 10 / 10，[相关内容](history/180/related-download-180.json) 4 / 6，[五组推荐](history/180/more-download-180.json) 4 / 5，另加上述 MV 7 / 8。合计首轮 25 / 29。[复测](history/180/retry-download-180.json)中网易云电台首项首次在线解码超时，复测成功，重复下载只计一次。相似歌单第 6 项不可用，复测第 2 项下载后成功重播。好看视频相关推荐可以播放，未取得可供下载的完整媒体。发姐 MV 的首个候选传输到 25901892 / 46089676 字节，达到测试脚本约 10 分钟的单候选等待上限，脚本主动取消，另外两个候选也未通过。常规解码中的该站 MV 在线样本曾成功，两组记录分开统计。

按来源与入口去重，26 / 29 组完成写盘及本地重放，共 592865031 字节。候选项可以不同，复测不覆盖首轮报告。实网测试使用临时配置和下载目录，媒体文件不会附入程序或源码。不同日期、内容、地区和账号授权会改变结果。

# 0.17.0 节目分类、分站搜索和音频实测

2026-12-16 · Windows x64 · Node 26.15.0 · Electron 45.7.0 · Java 3.1 基准 `5f2ce0fe`。见[功能对照](../parity/parity.md#0170-节目分类和跨页重试)、[分站表](../architecture/sources.md#electron-0170-分站验收)。

## 桌面与构建

- 从工程单独复制交付源码，在没有 Java 项目的目录按锁文件安装，复用相同版本的本地 Electron。执行 `npm run typecheck`、`npm run lint`、`npm test`、`npm run dist:win`。最终 52 个测试文件，677 项通过，未附带 Java 目录的一项原版标签映射检查跳过。含原版的开发目录于 22:12 通过 679 项，另有一项来自并行开发中的音质菜单改动。源码 ZIP 和程序使用同一份交付快照，不包含快照之后并行开发的音质菜单、封面浏览和播放栏变更。
- `npm run test:e2e` 和 `npm run smoke:packaged -- --layout --styles --wasapi` 通过。实际 ZIP 解压、启动、偏好与数据保留、定位、重启恢复、歌词、8 个频谱画布、音高、FIR、GStreamer 转换、标签写回和备份、WASAPI 共享模式 48000 Hz F32LE 通过。ASAR 中 162 个应用文件逐项与编译产物一致，未发现旧路径、个人曲库、JRE 或 JAR。
- 便携版 10 组窗口回归通过。用 `node tests/e2e/me-audio-ui.mjs --packaged` 核对 587 Hz 合成音频，8 段 fMP4，真实播放时钟和音频峰值、指定会话定位、保护提示、直链回退、107866 字节逐字节匹配和断网解码均通过。该项使用固定响应，未计入真实网站数据。
- `node tests/e2e/search-lazy.mjs --packaged` 验证滚动、失败重试、丢弃旧搜索、全部音源和猫耳分类互切。模拟喜马拉雅第一页失败、第二页成功后可按站补回第一页，列表从 32 条变为 33 条。其余窗口组覆盖相关视频、用户、电台、歌手、歌单、专辑、分站重试与下载管理。
- 产物位于 `dist/0.17.0`，附 SHA-256。Windows 便携包校验值为 `d7f8e9329f5d0e1c9ae5b6bfa1c87d6786038bd2d64cfa46c114eeeefd67b6f6`。未签名、未上传。

## 实网搜索与推荐

[检索专项](history/170/search-check-170.json)的 77 组包含 12 个音乐或默认目录、歌手、专辑、歌单、歌词、视频、节目、用户、电台、联想和热搜。63 组普通结果、3 组汽水建议、1 组空结果、10 组失败。酷我歌曲前两页分别有 30 项与原接口逐条同序。运行 `node tests/live/search-live.mjs` 可复查。交付报告仅保留数量和类别。

[节目专项](history/170/program-check-170.json)按“音乐”搜索，首次和恢复全部分类后均返回网易云 19 条、猫耳 30 条，喜马拉雅访问受限。32 个可选分类中，“原创音乐”前两页各 30 条，第二页新增 30 条。5 个样本有 4 个在 128 和 320 kbps 偏好及下载路径都返回受保护，1 个不可用。应用拒绝加密清单，不请求密钥。运行 `node tests/live/program-live.mjs` 可复查。

[默认来源](history/170/provider-check-170.json)、[目录](history/170/catalog-check-170.json)和[首段](history/170/stream-check-170.json)独立记录。205 个目录入口中 187 个非空，4 个为空，14 个失败或受限。60 组媒体探测中取得播放首段 48 组、下载首段 17 组和歌词 36 组。

## 真实解码

便携版使用临时配置、静音输出，关闭自动换源和第三方解析，按 128 kbps、720p 偏好访问。每组最多尝试 6 个可选候选，核对当前播放会话、时钟超过 2 秒及非零电平，视频还要有有效画幅。通过 65 / 88。部分分组脚本因实际失败返回非零状态，明细保留在下表。29 次猫耳候选请求标记为受保护，同一节目可能在多个入口出现。

| 入口与原始报告 | 解码通过 | 观察 |
|---|---:|---|
| [搜索和推荐](history/170/decoder-check-170.json) | 26 / 26 | HiFiTi 和咕咕的三组样本实际经酷我播放 |
| [歌单](history/170/playlist-decoder-check-170.json) | 9 / 9 | 只验证各入口的样本 |
| [专辑](history/170/album-decoder-check-170.json) | 8 / 8 | 包含李志站、汽水和千千 |
| [歌手](history/170/artist-decoder-check-170.json) | 7 / 18 | 部分歌手的候选无可解码样本，含空目录和受保护节目 |
| [用户](history/170/user-decoder-check-170.json) | 4 / 9 | 网易云周榜为空，喜马拉雅受限，猫耳受保护 |
| [电台和节目](history/170/radio-decoder-check-170.json) | 5 / 10 | 猫耳受保护，喜马拉雅目录失败 |
| [关联入口](history/170/related-decoder-check-170.json) | 6 / 8 | 猫耳社团受保护，喜马拉雅倒序列表失败 |

## 完整保存后本地解码

[基础样本](history/170/native-download-170.json) 10 / 10，[关联入口](history/170/related-download-170.json) 4 / 6，[推荐样本](history/170/more-download-170.json) 5 / 5。首轮 19 / 21，共 352725164 字节。[复测](history/170/retry-download-170.json)中网易云电台首项在线解码超时后成功，重复的下载不累计。相似歌单最初的第 6 项未提供完整媒体，重新按顺序尝试后第 3 项保存并本地重放。按入口去重为 20 / 21，共 356166266 字节。好看视频关联内容可在线解码，抽样没有可下载的完整媒体。发姐热门歌曲在线缓冲超时，首项下载后本地解码成功。

统计按入口，候选可不同。仅有首段、保持在缓冲状态或保存后未通过本地解码均不计为完整下载成功。使用临时下载目录，无用户曲库、登录态、下载文件或媒体链接随包分发。不同时间、地区、权限和搜索词均可能改变结果。硬件独占、真实旧库、主题与多屏适配等差距见[迁移进度](../planning/progress.md)。

# 0.16.0 歌曲相关视频与推荐实测

2026-12-16 · Windows x64 · Node 26.15.0 · Electron 45.7.0 · Java 3.1 基准 `5f2ce0fe`。见[功能核对](../parity/parity.md#0160-歌曲相关视频与推荐)、[分站列表](../architecture/sources.md#electron-0160-分站验收)和[迁移进度](../planning/progress.md)。

## 构建和离线测试

- 21:34 建立不含 Java 源码、旧包及用户数据的独立副本。执行 `npm ci`，复用版本一致的本地 Electron。之后将好看视频的推荐参数、官方 MV 详情和对应测试同步到交付副本，重新执行 `npm run typecheck`、`npm run lint`、`npm test`、`npm run build`、`npm run dist:win`。48 个测试文件，652 项通过、0 项失败，1 项因缺少原版标签源码跳过。在有 Java 源码的开发目录于 21:43 复核，653 项全部通过，类型、静态检查、构建及新窗口测试通过。开发目录中同时发生的歌词及界面改动未全部计入隔离副本。两个压缩包采用相同交付代码。
- `npm run test:e2e` 和 `npm run smoke:packaged -- --layout --styles --wasapi` 通过。校验实际 ZIP、解压启动、连续切歌、定位、暂停、重启和数据保留，检查 440 Hz 与 880 Hz、8 个频谱画布、56 款样式、14 组偏好、FIR、音高、GStreamer 转换、标签备份与 WASAPI 共享输出 48000 Hz F32LE。两次打包均验证 162 个 ASAR 应用文件与构建结果一致，未检出 JAR、JRE、旧目录路径或个人曲库。
- 便携版 8 组窗口检查全部通过，覆盖相关视频、用户、电台、歌手、歌单、专辑、分站重试和下载管理。新增流程使用固定响应，从歌单进入收藏者及相似歌单，再从歌曲打开 Mlog、浏览相关推荐、返回、下载 MP4、逐字节核对并断网解码。最初作者昵称丢失 ID，修正字段映射后通过。静音离线样本独立于下方实网统计。
- 本地产物为 `dist/0.16.0/LightMusic-Next-win-x64.zip` 和 `dist/0.16.0/LightMusic-Next-source.zip`，均附 SHA-256。便携包校验值为 `7875f82c2813e7e3ce933b2b422b95ec19862327f194724bc1cda6f9d1b83cbc`。未签名，未上传。

## 实网抽样

[默认搜索](history/160/provider-check-160.json)、[目录](history/160/catalog-check-160.json)、[首段读取](history/160/stream-check-160.json)分别检查。目录 205 个入口，187 个有数据、5 个为空、13 个报错或受限。60 组首段抽查里，播放 50、下载 19、歌词 37。仅在[补测](history/160/related-pages-check-160.json)中恢复的结果不加回基线。

实播关闭自动换源、跳过失败与第三方解析。音频偏好 128 kbps，视频偏好 720p。临时配置下每个入口至多选择 6 项，检查本次会话、超过 2 秒的时钟、非零电平和视频画面尺寸。检测到失败的测试保留结果并返回非零退出码。前六组为首次打包结果，最后一组为修复好看推荐和视频元数据后复测的全部相关入口。合计 64 / 88。

| 窗口入口 | 有效解码 | 观察 |
|---|---:|---|
| [关键词、推荐和视频](history/160/decoder-check-160.json) | 26 / 26 | 包含通过酷我返回媒体的论坛条目，详见 via 字段 |
| [歌单](history/160/playlist-decoder-check-160.json) | 9 / 9 | 哔哩哔哩部分样本仅来自榜单可见片段 |
| [专辑](history/160/album-decoder-check-160.json) | 7 / 8 | [汽水复验](history/160/album-retry-160.json)仅有一个受限候选 |
| [歌手和 MV](history/160/artist-decoder-check-160.json) | 7 / 18 | 部分热门歌手作品未开放。抽查的 QQ 歌手视频未返回可用 MP4 或 HLS |
| [节目和电台](history/160/radio-decoder-check-160.json) | 5 / 10 | 猫耳节目分段清单未解码，喜马拉雅验证受限 |
| [用户作品](history/160/user-decoder-check-160.json) | 4 / 9 | 网易云周榜、猫耳和喜马拉雅样本未通过 |
| [相关推荐](history/160/related-final-decoder-check-160.json) | 6 / 8 | 网易云歌曲短视频、绑定 MV、相似 MV、相似歌单、QQ 绑定 MV 和好看视频通过。猫耳剧集未解码，喜马拉雅倒序验证受限。此前的 [7 项抽测](history/160/related-decoder-check-160.json)不重复计算 |

## 完整保存与本地验证

按来源和入口去重，只在下载字节数、总长度和文件大小一致，且本地解码时钟、电平与视频画面通过时计入。21 个独立入口中 19 个至少一次通过，共 354,121,067 字节。来自网易云、酷狗、QQ 音乐、酷我、5sing、发姐和哔哩哔哩。临时媒体未随包交付。

- [基础下载](history/160/native-download-160.json)通过 10 项。网易云电台第一项首次在线播放超时，文件可解码，[再次实测](history/160/retry-download-160.json)在线和本地均通过。
- [相关视频初测](history/160/related-download-160.json)及[最终包复测](history/160/related-final-160.json)均完整保存并解码 4 份 MP4，共 164,623,953 字节。网易云短视频 960×540、官方 MV 1366×720、相似 MV 1280×720、QQ 音乐 KTV 版 640×480。初测相似歌单前三项未提供可下载文件。
- [补充保存](history/160/more-download-160.json)中发姐热歌和视频、酷狗推荐、哔哩哔哩视频通过。汽水推荐未开放下载。最终包好看视频相似推荐的 3 个候选未返回下载文件。网易云相似歌单第 6 项下载 2,941,222 字节并在本地解码，首次在线播放超时，[单独复查](history/160/similar-retry-160.json)未得到地址。同一位置的结果可能随推荐列表和权限发生变化。

## 复现和边界

开发启动用 `npm run dev`。以下命令在独立测试目录运行，部分脚本会刷新该目录的报告。应用中的第三方解析默认开启，可能向解析服务发送歌曲 ID 或哈希及音质，可在「换源与重试」关闭。下列实播与完整下载关闭第三方解析。

```powershell
npm.cmd run test:related-ui
node tests/live/related-pages-live.mjs
node tests/live/related-live.mjs
npm.cmd run dist:win
$env:PACKAGED_EXE = (Resolve-Path -LiteralPath 'dist/win-unpacked/LightMusic.exe').Path
node tests/e2e/related-ui.mjs --packaged
node tests/e2e/public-streams.mjs NC:songVideo NC:official NC:similarMV NC:similarList QQ:songVideo ME:organization XM:radioDesc HK:relatedVideo --related-report
node tests/e2e/media-end-to-end.mjs --native NC:songVideo QQ:songVideo NC:official NC:similarMV
node tests/e2e/media-end-to-end.mjs --native NC:hotRadio@1 HK:relatedVideo NC:similarList@6
```

尚未完成全量对等验收。喜马拉雅、豆瓣、好看视频部分检索和哔哩哔哩用户视频受到验证或访问限制。音悦台域名未解析。猫耳分段节目、QQ 部分视频、受限下载、全曲库及全音质、跨平台、多屏、独占音频设备、大规模旧库导入和长时间负载仍需验证。未使用用户登录态或绕过访问限制。

# 0.15.0 用户、检索、推荐和媒体实测

2026-12-16，Windows x64，Node 26.15.0，Electron 45.7.0。对照 Java 3.1（`5f2ce0fe`）。参见[行为对照](../parity/parity.md#0150-用户与作品)、[19 站实测](../architecture/sources.md#electron-0150-分站验收)和[用户窗口](../screenshots/user-info.png)。截图使用固定响应，线上结果见原始 JSON。

## 版本和测试条件

- 从 20:52 的隔离副本开始，排除 Java、旧构建和用户数据。按锁文件执行 `npm ci`，核对并复用本机相同版本的 Electron 二进制文件。将堆糖分页、访问限制错误分类和对应测试同步到交付副本。执行 `npm run typecheck`、`npm run lint`、`npm test`、`npm run build`、`npm run dist:win`。最终副本 46 个测试文件，622 项通过，0 项失败，1 项需要 Java 标签源码。开发目录 21:05 的整套测试含标签对照，637 项全部通过，类型、静态检查和构建通过。开发目录还有同时进行的修改，两个 ZIP 使用同一个隔离副本。
- `npm run test:e2e` 通过。便携版使用 `npm run smoke:packaged -- --layout --styles --wasapi` 从实际 ZIP 解压，验证启动、重启、数据保留、切歌、音频定位、暂停、440 Hz 与 880 Hz、8 个频谱画布、56 款动效、14 组偏好、音高与 FIR、标签备份和 WASAPI 共享输出 48000 Hz F32LE。应用 ASAR 内 162 个网页、样式和脚本逐字节符合构建输出。未发现旧工程路径、JAR、JRE 或个人曲库文件。
- 用户页在开发版和打包版验证了链接解析、拒绝错误域名、资料独立重试、收藏、周榜、全部时间、32 条跨页曲目和电台。最初的电台、歌手、歌单、分站重试脚本在详情页尝试操作已隐藏的搜索栏或音源选择器，歌单的创建者模拟数据还在匹配旧 GET 地址。改为先返回，按新版 POST 接口提供固定响应，全部复测通过。另通过专辑、503 分集备用地址、MP4 字节比对、FLAC 与同步歌词及离线解码。
- Windows x64 本地未签名包位于 `dist/0.15.0/LightMusic-Next-win-x64.zip`，SHA-256 为 `57d4f010a474141d4583bd52d439ecec08d20f1e292d16c8de442f1d05a840a4`。源码为 `dist/0.15.0/LightMusic-Next-source.zip`。各附校验文件，没有上传发布。

## 匿名联网检查

[默认来源](history/150/provider-check-150.json)、[目录](history/150/catalog-check-150.json)、[首段抽查](history/150/stream-check-150.json)分别保存。205 个目录入口中 188 个有内容、4 个为空、13 个失败或受限。60 组媒体抽查中，50 组有播放首段、18 组有下载首段，36 组取得歌词。每次只取最多 8192 字节。

[用户页首轮](history/150/user-first-150.json)后发现堆糖关注接口每次只发回 24 条，按请求长度前进会漏 6 人。改为跟随服务返回的下一页位置后，[复查](data/user-check.json)的三页合计 59 个唯一编号，与总数相同。5sing 同一编号的检索昵称和主页标题不一致。网易云首位用户的最近一周列表为空，另用“音乐”查到的用户返回 -2，提示无权限访问。

## 打包版解码

关闭自动换源、失败跳过和第三方解析，使用临时用户目录。音频偏好 128 kbps，视频偏好 720p。最多尝试 6 个可选候选。静音窗口中核对本次播放会话的时钟超过 2 秒、非零电平、实际来源以及视频尺寸。包含失败的脚本以非零状态退出，报告照常保留。实际使用时第三方解析默认开启，可在「换源与重试」中关闭。启用时曲目 ID 或哈希和音质可能发送到第三方。

| 入口组 | 实播通过 / 测试数 | 观察 |
|---|---:|---|
| [检索、新歌、相似歌曲和视频](history/150/decoder-check-150.json) | 26 / 26 | 包含原帖指定的酷我播放器，来源标识为 KW |
| [歌单](history/150/playlist-decoder-check-150.json) | 9 / 9 | 哔哩哔哩原版完整歌单地址返回 404，验证的是榜单节选 |
| [专辑](history/150/album-decoder-check-150.json) | 8 / 8 | 汽水本次有可解码候选 |
| [电台与节目](history/150/radio-decoder-check-150.json) | 5 / 10 | 网易云、QQ 音乐、咪咕电台和网易云节目推荐、检索通过。喜马拉雅及猫耳未通过 |
| [歌手与 MV](history/150/artist-decoder-check-150.json) | 7 / 18 | 首位歌手 2/8、第二位歌手 2/6、视频 3/4。QQ 歌手 MV 仍失败 |
| [用户作品](history/150/user-decoder-check-150.json) | 4 / 9 | 网易云公开歌单、全部时间、5sing 原创和哔哩哔哩热门音频通过。网易云周榜为空，猫耳和喜马拉雅各两项未通过 |
| 合计 | 59 / 80 | 21 个入口未通过，包括目录不可用、空列表、没有可用候选及解码失败 |

## 完整文件

[首轮 10 个入口](history/150/native-download-150.json)中 9 个完成下载及本地回放，共 95,031,297 字节。网易云总榜前三首没有完整媒体。根据独立实播结果，[另测第 6 首](history/150/native-retry-150.json)，完整保存 4,027,080 字节并从本地解码。电台首轮在线解码超时，文件保存与回放成功，复测在线成功。按每个入口只计一次，共 10 个成功样本、99,058,377 字节。来源包括网易云、酷狗、QQ 音乐、酷我与 5sing，包含两个 1280×720 MP4。逐项检查下载字节和文件长度，打开本地文件并验证时钟与电平。测试媒体不随包交付。

上述全量媒体检查来自第一次 0.15.0 构建。随后仅修改网易云和哔哩哔哩的访问错误分类及测试。最终便携包复查了用户页权限拒绝、[三处新增入口的实播与完整下载](history/150/native-final-150.json)。网易云用户歌单、听歌排行第 6 首和 5sing 原创三份文件均与之前的长度一致。没有把复测叠加到首轮统计里。

## 复现方式

开发版使用 `npm run dev`。在已执行 `npm run dist:win` 的测试副本中，可按下面的 PowerShell 命令复测。部分命令会覆盖该副本的测试报告。检索条目、播放权限、地区、服务状态与时间有关。

```powershell
node tests/live/providers.mjs
node tests/live/catalog-live.mjs
node tests/live/stream-live.mjs
npm run check:users
$env:PACKAGED_EXE=(Resolve-Path -LiteralPath 'dist/win-unpacked/LightMusic.exe').Path
node tests/e2e/user-ui.mjs --packaged --screenshot
node tests/e2e/source-retry.mjs --packaged
node tests/e2e/download-ui.mjs --packaged
node tests/e2e/public-streams.mjs NC:userList NC:userWeek NC:userAll FS:user BI:authorHot ME:user ME:userHot XM:user XM:userDesc --user-report
node tests/e2e/public-streams.mjs BI KW HF GG:search MG NC KG QQ QS QS:search BI:author QQ:similar HF:search NC:search KW:search QI QI:search QI:mvTop FS:search QQ:search MG:search KG:search BI:mvTop HK:mvTop FS:mvTop FA:mvTop --report
node tests/e2e/public-streams.mjs NC:playlist KG:playlist QQ:playlist KW:playlist MG:playlist BI:playlist QI:playlist QS:playlist FS:playlist --playlist-report
node tests/e2e/public-streams.mjs NC:album KG:album QQ:album KW:album MG:album QI:album QS:album LZ:album --album-report
node tests/e2e/public-streams.mjs NC:radio QQ:radio MG:radio ME:radio XM:radio NC:program NC:programSearch XM:programSearch ME:program ME:programSearch --radio-report
node tests/e2e/public-streams.mjs NC:artist KG:artist QQ:artist KW:artist MG:artist QI:artist QS:artist ME:artist NC:artistMV KG:artistMV QQ:artistMV KW:artistMV NC:artistNext KG:artistNext QQ:artistNext MG:artistNext QS:artistNext ME:artistNext --artist-report
node tests/e2e/media-end-to-end.mjs --native NC:userList FS:user NC:userAll KG:artistMV@1 NC:hotRadio@1 FS:search KG:new@1 QQ:search KW:instrumental QQ:mv@2
node tests/e2e/media-end-to-end.mjs --native NC:userAll@6 NC:hotRadio@1
node tests/e2e/media-end-to-end.mjs --native NC:userList NC:userAll@6 FS:user
```

现有结果不能证明所有登录状态、地区、音质、作品、推荐分类和所有账户均可用。音悦台 DNS、喜马拉雅验证、猫耳受保护音轨、QQ 公开列表、部分歌手和视频、豆瓣、好看、哔哩哔哩完整歌单与论坛账户作品仍有限制。真实旧库、大规模多屏、独占音频设备、长时负载、签名更新与跨平台一致性见[剩余差异](../planning/progress.md#剩余差异和复测入口)。

# 0.14.0 电台、节目和媒体实测

2026-12-16，Windows x64，Node 26.15.0，Electron 45.7.0。对照 LightMusic Java 3.1（`5f2ce0fe`）。使用临时配置和下载目录。参见[功能对照](../parity/parity.md#0140-电台节目和下载)、[19 站结果](../architecture/sources.md#electron-0140-分站验收)和[电台窗口](../screenshots/radio-info.png)。

## 构建和本地回归

- 交付版来自独立副本。20:19 固定应用源码，排除旧工程、个人数据和原有构建输出。用 `npm ci` 安装依赖，复用已核对版本的本机 Electron。执行 `npm run typecheck`、`npm run lint`、`npm test`、`npm run build` 和 `npm run dist:win`。44 个文件，571 项通过，0 项失败，1 项需读取 Java 标签定义，在开发目录包含原版源码的整套测试中通过（20:26 共 572 项）。打包期间开发目录还有其他修改，便携包和源码包均以交付副本为准。
- `npm run test:e2e` 和 `npm run smoke:packaged -- --layout --styles --wasapi` 通过。解压启动、重启及便携数据保留、440 Hz 与 880 Hz、8 个频谱画布、56 款动效、音高、FIR、WASAPI 共享输出 48000 Hz F32LE 均已检查。ASAR 中 162 个脚本、页面和样式与构建输出一致，未发现旧工程路径、个人曲库、JAR 或 JRE。
- 电台窗口在开发版和便携版通过。专辑、歌单、歌手窗口在便携版通过。固定响应的窗口用例检验导航、收藏、分页、错误恢复等交互。分集测试最初出现读盘过早和封面拦截点击，另一次误用开发中新版分类控件的选择器。已匹配交付版控件，聚焦封面后正常点击，按已返回的 IPC 状态等待下载完成。连续 3 次通过单站重试、分集、主地址 503 后使用备用地址、MP4 字节一致和断网解码。下载窗口另验 82,687 字节的合成 FLAC、同步 LRC、断网回放和重关联。
- 本地未签名的 Windows 便携包为 `dist/0.14.0/LightMusic-Next-win-x64.zip`，SHA-256 为 `1efd5db827c07fb7b65a7a0ab23c6dc59dd44f5297a9378c6871683d37787cea`。对应源码为 `dist/0.14.0/LightMusic-Next-source.zip`，两包各附校验文件。

## 真实来源

匿名测试，关闭自动换源、失败跳过及第三方解析，播放偏好 128 kbps。软件设置中的第三方解析默认开启，可能向外部服务发送曲目编号或哈希和音质，可在「换源与重试」中关闭。

- [目录检查](history/140/catalog-check-140.json)共 205 个入口，186 个有内容、4 个为空、15 个失败或受限。[单站复查](history/140/search-retry-140.json)中咪咕歌手和歌词检索恢复。[原版检索对比](history/140/search-reference-140.json)中 5sing 两页歌曲、歌单及用户共 52 个编号同序。[首段测试](history/140/stream-check-140.json)为 60 组，其中 48 组取得播放首段、18 组取得下载首段、35 组取得歌词。每次最多读 8192 字节，完整保存另测。
- [五站资料](data/radio-check.json)的编号、名称与封面均符合目录。网易云前两页各 30 期，按节目接口的列表数和继续标志加载。咪咕 5 首后可继续取 5 首。QQ 音乐为单批 5 首。猫耳返回分集和 6 部相似作品。喜马拉雅公开资料可读，节目列表需要验证。

便携版静音实播，每个入口最多尝试 6 个符合条件的候选。通过要求解码时钟超过 2 秒，有非零音频电平，视频另查尺寸。失败批次保留非零退出状态及原始结果。

| 首轮组别 | 通过 / 检查 | 观察 |
|---|---:|---|
| [检索、推荐和视频](history/140/decoder-check-140.json) | 25 / 26 | QQ 音乐检索首轮目录失败，未发起播放。[复测](history/140/decoder-retry-140.json)返回 30 条，第 4 个候选实播 2.403 秒 |
| [歌单](history/140/playlist-decoder-check-140.json) | 9 / 9 | 哔哩哔哩只验证了榜单节选 |
| [专辑](history/140/album-decoder-check-140.json) | 7 / 8 | 汽水仅有 1 条受限候选，复测仍无可尝试的曲目 |
| [歌手](history/140/artist-decoder-check-140.json) | 7 / 18 | 首位歌手 2/8、第二位 2/6、MV 3/4。QQ 音乐首位歌手 MV 未通过，关键词 MV 单独验证 |
| [电台和节目](data/radio-decoder-check.json) | 5 / 10 | 网易云、QQ 音乐和咪咕电台通过，网易云推荐节目、节目检索通过。喜马拉雅和猫耳失败 |
| 合计 | 53 / 71 | 18 项未通过，复测单列 |

[原站完整下载](history/140/native-download-140.json)在 5 个来源保存 7 个样本，共 85,070,302 字节。全部核对任务字节和落盘长度，重新打开本地文件并解码超过 2 秒。酷狗歌手 MV 与 QQ 音乐检索 MV 均为 1280×720，另有网易云电台、酷狗新歌、5sing 和 QQ 音乐检索的 MP3、酷我轻音乐 M4A。网易云在线首播首次超时，落盘和本地解码成功。[独立复测](history/140/native-retry-140.json)首播 2.093 秒，下载 17,828,511 字节，本地重新播放 2.255 秒。复测不重复累计字节。测试媒体不随包交付。

## 复现

开发目录先执行 `npm run dev` 可启动开发版。以下命令用于已构建的独立源码副本，联网结果会随地区、权限、时间和目录变化。报告命令会写入该副本的 docs 或 .scratch 目录。测试失败时按对应报告核对。

```powershell
npm run check:radios
$env:PACKAGED_EXE=(Resolve-Path -LiteralPath 'dist/win-unpacked/LightMusic.exe').Path
node tests/e2e/radio-ui.mjs --packaged
node tests/e2e/download-ui.mjs --packaged
node tests/e2e/source-retry.mjs --packaged
node tests/e2e/public-streams.mjs NC:album KG:album QQ:album KW:album MG:album QI:album QS:album LZ:album --album-report
node tests/e2e/public-streams.mjs NC:playlist KG:playlist QQ:playlist KW:playlist MG:playlist BI:playlist QI:playlist QS:playlist FS:playlist --playlist-report
node tests/e2e/public-streams.mjs BI KW HF GG:search MG NC KG QQ QS QS:search BI:author QQ:similar HF:search NC:search KW:search QI QI:search QI:mvTop FS:search QQ:search MG:search KG:search BI:mvTop HK:mvTop FS:mvTop FA:mvTop --report
node tests/e2e/public-streams.mjs NC:artist KG:artist QQ:artist KW:artist MG:artist QI:artist QS:artist ME:artist NC:artistMV KG:artistMV QQ:artistMV KW:artistMV NC:artistNext KG:artistNext QQ:artistNext MG:artistNext QS:artistNext ME:artistNext --artist-report
node tests/e2e/public-streams.mjs NC:radio QQ:radio MG:radio ME:radio XM:radio NC:program NC:programSearch XM:programSearch ME:program ME:programSearch --radio-report
node tests/e2e/media-end-to-end.mjs --native KG:artistMV@1 NC:hotRadio@1 FS:search KG:new@1 QQ:search KW:instrumental QQ:mv@2
```

喜马拉雅验证、猫耳受保护清单、音悦台域名、豆瓣和好看等检索限制仍见分站表。未覆盖所有登录状态、地区、音质、真实旧库、长时间负载、多屏和独占输出设备、macOS、Linux 或签名更新。原版全量等价仍待验证。

# 0.13.0 歌手、推荐和媒体验收

2026-12-16，Windows x64，Node 26.15.0，Electron 45.7.0，Java 3.1 对照版本 `5f2ce0fe`。本地未签名便携包，使用临时配置，不读取私人曲库。源码中的[功能对照](../parity/parity.md#0130-歌手与相关推荐)、[分站表](../architecture/sources.md#electron-0130-分站验收)和[歌手窗口](../screenshots/artist-info.png)分别记录实现范围、匿名服务结果和本地测试画面。

## 交付副本

- 构建从独立副本开始，排除旧工程和已有产物。执行 `npm ci`，核对并复用相同版本的本机 Electron。完成酷我、酷狗和咪咕的歌手子页修改后重跑 `npm run typecheck`、`npm run lint`、`npm test`、`npm run dist:win`。42 个测试文件通过，527 项通过，1 项需要原版标签源码，已在开发工程单独执行该套件，9 项全部通过。
- 19:56 开发工程整套测试 534 项通过。其间工作区有并行修改，包括手动换源组件、播放服务和新增测试。此数字不能用作交付副本的测试数。两个交付 ZIP 来自同一份独立副本，附本次验收说明、测试报告和截图。
- `npm run test:e2e` 和 `npm run smoke:packaged -- --layout --styles --wasapi` 通过。实际解压 ZIP 后完成启动、重启、状态恢复、便携数据保留。440 Hz、880 Hz、音频跳转、8 个频谱画布、56 款动效、14 组设置、音高、FIR 和标签写回均在窗口中验证。Windows 共享输出使用 WASAPI 48000 Hz F32LE。ASAR 的 162 个脚本、页面和样式逐字节符合构建输出，未发现 JAR、JRE、开发目录路径或个人库文件。
- 便携包 SHA-256 为 `8e503dae43c720468e4fb2f771319c22fc6504e769d510b6ec99e58fcf41e668`。两个包均附独立校验文件。

## 匿名公开服务

检索关键词为“夜曲”，[Java 比对](history/130/search-reference-130.json)使用“周杰伦”。[八站歌手资料](data/artist-check.json)核对编号、名称、图像、作品分页、专辑和视频。公开媒体测试关闭自动换源和 Java 版第三方解析，播放偏好 128 kbps。程序本身的第三方解析设置默认开启，可在「换源与重试」中关闭。文档中的[另一组开发版测量](media-playback-check.md)开启第三方服务，结果单列。

每个解码样本最多尝试 6 项。使用静音窗口，要求正在播放的新会话进度超过 2 秒，有效音频峰值大于 0，视频还要求有效画幅，且未自动换到其他来源。论坛嵌入播放的实际提供方单列。下表为通过数和抽查数。

| 轮次 | 首次构建 | 最终构建 |
| --- | --- | --- |
| 常用入口 | [26/26](history/130/decoder-check-130-first.json) | [26/26](history/130/decoder-check-130.json) |
| 推荐歌单 | [9/9](history/130/playlist-decoder-check-130-first.json) | [9/9](history/130/playlist-decoder-check-130.json) |
| 专辑 | [7/8](history/130/album-decoder-check-130-first.json) | [8/8](history/130/album-decoder-check-130.json) |
| 第一位歌手 | [2/8](data/artist-decoder-check-first.json) | [2/8](data/artist-decoder-check.json) |

- 最终构建中，酷狗和 QQ 音乐检索各在第 4 个候选取得非零峰值，咪咕在第 6 个候选。汽水专辑首轮无可尝试项目，复测时可播。推荐内容、排序、权限和网络状态会变化。
- [歌手的 18 个样本](data/artist-decoder-check.json)中通过 6 个。首位歌手为酷我、千千音乐通过，网易云、酷狗、QQ 音乐、咪咕、汽水、猫耳未通过。对这六站分别改取第二位歌手，酷狗、咪咕通过，其余四站没有成功样本。歌手 MV 在网易云和酷我通过，酷狗、QQ 音乐各试 6 条未解码。视频预检失败时保留原会话，原会话时钟不计入成功结果。四组共 61 个入口样本，49 个通过，12 个失败，实播脚本遇到失败会以非零状态退出。
- 不能把[60 组首段结果](history/130/stream-check-130.json)中的播放和下载字节视为完整媒体。当前抽查并未验证 19 站全部曲目、全部音质、受保护内容、登录态和长期稳定性。喜马拉雅、豆瓣、好看部分检索受限，音悦台域名未解析，猫耳分段清单未通过解码，汽水部分结果来自联想。多屏、独占音频设备、全量旧库导入、长时间负载及 macOS 和 Linux 仍未完成等价验证。

## 本地窗口与完整文件

`tests/e2e/artist-ui.mjs` 在开发窗口及便携版验证跨站链接、历史清理、独立重试、收藏、32 条作品翻页、相关歌手、专辑、返回与迟到结果。歌单、专辑和单站重试窗口回归均通过。窗口自动化使用受控数据，在线服务成功率单独统计。

`tests/e2e/download-ui.mjs` 验证合成 FLAC 82687 字节与同步 LRC，逐字节一致，离线回放测得 440 Hz。另测更换路径、筛选、选择、取消和保留原文件。`tests/e2e/source-retry.mjs --packaged` 验证合成 MP4 主地址返回 503 后按同画质切换备用地址，保存文件并离线解码。公开站点的整首下载未在这组测试中执行。

## 复验命令

在源码根目录执行。在线命令会向对应来源请求公开数据并更新实时报告。带 `130` 的文件为归档。运行 Java 搜索比对需另备编译后的 Java 原版与 JDK 25，日常运行和构建不依赖它们。

```powershell
npm run test:artist-ui
npm run check:artists
node tests/live/providers.mjs
node tests/live/catalog-live.mjs
node tests/live/stream-live.mjs
node tests/live/playlist-live.mjs
node tests/live/album-live.mjs
node tests/reference/search-reference.mjs
$env:PACKAGED_EXE = (Resolve-Path -LiteralPath 'dist/win-unpacked/LightMusic.exe').Path
node tests/e2e/artist-ui.mjs --packaged
node tests/e2e/public-streams.mjs BI KW HF GG:search MG NC KG QQ QS QS:search BI:author QQ:similar HF:search NC:search KW:search QI QI:search QI:mvTop FS:search QQ:search MG:search KG:search BI:mvTop HK:mvTop FS:mvTop FA:mvTop --report
node tests/e2e/public-streams.mjs NC:playlist KG:playlist QQ:playlist KW:playlist MG:playlist BI:playlist QI:playlist QS:playlist FS:playlist --playlist-report
node tests/e2e/public-streams.mjs NC:album KG:album QQ:album KW:album MG:album QI:album QS:album LZ:album --album-report
node tests/e2e/public-streams.mjs NC:artist KG:artist QQ:artist KW:artist MG:artist QI:artist QS:artist ME:artist NC:artistMV KG:artistMV QQ:artistMV KW:artistMV NC:artistNext KG:artistNext QQ:artistNext MG:artistNext QS:artistNext ME:artistNext --artist-report
```

## 早期发行记录

### [发行验证 · 0.12.0 及更早版本](verification-legacy.md)

各版本保留原来的构建和测试条件。交付物与测试结论仅用于核对当时版本。

| 章节 | 快速定位 |
| --- | --- |
| <a name="0120-专辑检索与播放验收"></a>[0.12.0 专辑、检索与播放验收](verification-legacy.md#detail-0120-专辑检索与播放验收) | <a name="构建与交付"></a>[构建与交付](verification-legacy.md#detail-构建与交付)<br><a name="实际窗口与文件"></a>[实际窗口与文件](verification-legacy.md#detail-实际窗口与文件)<br><a name="真实网络与原版比对"></a>[真实网络与原版比对](verification-legacy.md#detail-真实网络与原版比对) |
| <a name="0110-音源及打包验收"></a>[0.11.0 音源及打包验收](verification-legacy.md#detail-0110-音源及打包验收) | <a name="构建与窗口"></a>[构建与窗口](verification-legacy.md#detail-构建与窗口)<br><a name="真实服务"></a>[真实服务](verification-legacy.md#detail-真实服务)<br><a name="交付位置"></a>[交付位置](verification-legacy.md#detail-交付位置) |
| <a name="0100-音源验收记录"></a>[0.10.0 音源验收记录](verification-legacy.md#detail-0100-音源验收记录) | <a name="工作区复核"></a>[工作区复核](verification-legacy.md#detail-工作区复核)<br><a name="便携版与配套源码"></a>[便携版与配套源码](verification-legacy.md#detail-便携版与配套源码) |
| <a name="090-历史验收记录"></a>[0.9.0 历史验收记录](verification-legacy.md#detail-090-历史验收记录) | <a name="音源和媒体"></a>[音源和媒体](verification-legacy.md#detail-音源和媒体)<br><a name="构建及复核"></a>[构建及复核](verification-legacy.md#detail-构建及复核) |
| <a name="080-历史验收记录"></a>[0.8.0 历史验收记录](verification-legacy.md#detail-080-历史验收记录) | <a name="构建和成品"></a>[构建和成品](verification-legacy.md#detail-构建和成品)<br><a name="功能和媒体"></a>[功能和媒体](verification-legacy.md#detail-功能和媒体) |
| <a name="070-历史验收记录"></a>[0.7.0 历史验收记录](verification-legacy.md#detail-070-历史验收记录) | <a name="构建和启动"></a>[构建和启动](verification-legacy.md#detail-构建和启动)<br><a name="交互及真实媒体"></a>[交互及真实媒体](verification-legacy.md#detail-交互及真实媒体)<br><a name="070-产物"></a>[0.7.0 产物](verification-legacy.md#detail-070-产物) |
| <a name="060-历史验收记录"></a>[0.6.0 历史验收记录](verification-legacy.md#detail-060-历史验收记录) | <a name="交付范围"></a>[交付范围](verification-legacy.md#detail-交付范围)<br><a name="本版复验"></a>[本版复验](verification-legacy.md#detail-本版复验) |
| <a name="050-测试基线及沿用记录"></a>[0.5.0 测试基线及沿用记录](verification-legacy.md#detail-050-测试基线及沿用记录) | <a name="050-打包后补测"></a>[0.5.0 打包后补测](verification-legacy.md#detail-050-打包后补测)<br><a name="连切隐藏窗口与音画观测"></a>[连切、隐藏窗口与音画观测](verification-legacy.md#detail-连切隐藏窗口与音画观测)<br><a name="普通播放页与原版截图对照"></a>[普通播放页与原版截图对照](verification-legacy.md#detail-普通播放页与原版截图对照)<br><a name="java-版外观与动画"></a>[Java 版外观与动画](verification-legacy.md#detail-java-版外观与动画) |
| <a name="历史交付物以下为旧构建"></a>[历史交付物（以下为旧构建）](verification-legacy.md#detail-历史交付物以下为旧构建) | 从章节开头阅读 |
