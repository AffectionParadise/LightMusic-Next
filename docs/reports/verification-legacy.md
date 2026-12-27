# 发行验证 · 0.12.0 及更早版本

[返回发行验收索引](verification.md)。各版本保留原来的构建和测试条件。交付物与测试结论仅用于核对当时版本。

# <a name="detail-0120-专辑检索与播放验收"></a>0.12.0 专辑、检索与播放验收

2026-12-16，Windows x64，Node 26.15.0，Electron 45.7.0。对照 Java 3.1（5f2ce0fe）。程序未签名，仅供本地使用。所有窗口使用独立临时配置，没有导入私人曲库。

19:22 交付后复核，两个 ZIP 的 SHA-256 均一致。源码 ZIP 解压后 960 个文件逐字节相同，便携版不含 JRE、JAR 或开发目录绝对路径。从交付目录启动专辑、歌单两项窗口回归均通过。源码 ZIP 摘要为 `93c48ff91077b7ed2d00ea541d71923c706b169ba2848a3ed7869d7f3e2b6ea3`。开发目录随后再次构建、类型检查、lint 和 40 个文件的 490 项测试通过。此段记录写于打包之后。

## <a name="detail-构建与交付"></a>构建与交付

- 交付副本在 19:13 从开发目录取得，排除 LightMusic-Java、个人配置和已有产物。运行 `npm ci` 后核对 Electron 版本，复用相同版本的本机二进制文件。`npm run typecheck`、`npm run lint`、`npm test`、`npm run build`、`npm run dist:win` 和 `npm run test:e2e` 通过。39 个测试文件中 478 项通过，未包含 Java 原工程的副本跳过 1 项原始推荐标签矩阵比对。19:18 在有原工程的开发目录复核时，类型、代码检查和 40 个文件共 488 项测试通过。
- 工作区仍有并行编辑，包括 LX 接口、媒体解析和测试。源码 ZIP 采用与便携包相同的副本，附上验收记录和报告。构建输出和成品 ASAR 内的 162 个脚本、样式、页面逐字节一致。开发命令为 `npm run dev`。
- `dist/0.12.0/` 内有 Windows x64 便携 ZIP、配套源码 ZIP 和各自的 SHA-256 文件。便携包摘要为 `77bce94d118a3b28283193b8bd920f0f7b9e0fae0c7c2bbf52e4f2891ab199ce`。可直接运行该目录下的 `win-unpacked/LightMusic.exe`。保留了 0.11.0 和更早版本。开发工程在同级目录 LightMusic-Next。

## <a name="detail-实际窗口与文件"></a>实际窗口与文件

- `npm run smoke:packaged -- --layout --styles --wasapi` 从交付 ZIP 解压验证摘要、启动、更新确认、原数据保留、恢复、布局、频谱、音调、FIR 和标签写回。56 种 Folia 动效渲染错误为 0。枚举 4 个输出端点，WASAPI 共享输出为 48 kHz F32LE。独占、全部设备和多屏组合未验。
- 开发窗口和便携版执行 `node tests/e2e/album-ui.mjs` 和 `node tests/e2e/playlist-ui.mjs`，便携版附加 `--packaged`。用本地构造的 32 首曲目验证跨站粘贴、清除分享参数、收藏、跳转、返回、续页和跨页重复曲目。[专辑截图](../screenshots/album-info.png)使用合成数据。
- `node tests/e2e/source-retry.mjs --packaged` 验证单站重试、目录、地区、图集、作者与分集，503 后以同画质备用地址完成合成 MP4 写盘和解码。`node tests/e2e/download-ui.mjs` 验证进度、独立目录、重关联、合成 FLAC 的 82687 个字节、同步 LRC 及离线 440 Hz 回放。

## <a name="detail-真实网络与原版比对"></a>真实网络与原版比对

- [19 站明细](../architecture/sources.md#electron-0120-分站验收)记录检索、目录、十站歌单、八站专辑和 Java 对照。19:07 起抽查 204 个目录入口，185 项有内容。60 组媒体场景中播放 44 组、下载 16 组读到首段，34 组取得歌词。每项先尝试至多 3 首无已知限制的曲目，汽水至多 6 首，每次请求开头 8192 字节。以上是 5sing 页码异常修复前的全站抽样，单站修复后的复测单列。
- 便携包以 128 kbps 偏好静音播放，关闭自动换源。每组最多尝试 6 项，在新会话中要求时钟超过 2 秒、音频峰值大于 0，视频还需有效画面尺寸。论坛允许原帖明确指定的酷我播放器。以下数字只代表当前样本。
- 19:12 首轮的[常用入口](history/120/decoder-check-120-first.json)通过 25/26，[推荐歌单](history/120/playlist-decoder-check-120-first.json)通过 9/9，[专辑](data/album-decoder-check-first.json)通过 7/8。未通过的是酷狗关键词播放和李志站专辑。
- 19:16 最终包的[常用入口](history/120/decoder-check-120.json)通过 25/26，[推荐歌单](history/120/playlist-decoder-check-120.json)通过 9/9，[专辑](data/album-decoder-check.json)通过 6/8。酷狗关键词返回 30 条，前 6 个候选未成功解码，单独的媒体请求曾遇到 429。汽水这次首张专辑唯一曲目带限制标记，未发起播放。李志站专辑返回 403。相关脚本在存在未通过目标时返回非零退出码。
- 联网验证不在本地保存整首歌曲。首段结果、实际解码和完整写盘分别计数。平台权限、地区差异、全曲库、全音质、受保护媒体及 macOS 和 Linux 尚未完成等价验收。

以下命令适用于源码根目录，联网复测会改写同名的实时报告。带 120 的版本记录另行归档。

```powershell
node tests/live/providers.mjs
node tests/live/catalog-live.mjs
node tests/live/stream-live.mjs
npm run check:playlists
npm run check:albums
$env:PACKAGED_EXE = (Resolve-Path 'dist/0.12.0/win-unpacked/LightMusic.exe').Path
node tests/e2e/public-streams.mjs NC:album KG:album QQ:album KW:album MG:album QI:album QS:album LZ:album --album-report
node tests/e2e/public-streams.mjs NC:playlist KG:playlist QQ:playlist KW:playlist MG:playlist BI:playlist QI:playlist QS:playlist FS:playlist --playlist-report
node tests/e2e/public-streams.mjs BI KW HF GG:search MG NC KG QQ QS QS:search BI:author QQ:similar HF:search NC:search KW:search QI QI:search QI:mvTop FS:search QQ:search MG:search KG:search BI:mvTop HK:mvTop FS:mvTop FA:mvTop --report
```

# <a name="detail-0110-音源及打包验收"></a>0.11.0 音源及打包验收

2026-12-16，Windows x64，Node 26.15.0，Electron 45.7.0，Java 对照版本 3.1（5f2ce0fe）。本地生成的程序未签名，未发布到外网。使用独立临时配置，未读取个人曲库。

18:44 对交付目录复核。源码包解压后 924 个文件逐字节一致，成品 ASAR 内 162 个脚本、样式和页面文件与构建输出一致。两个 ZIP 的 SHA-256 校验通过。直接从交付目录启动程序后，歌单窗口回归通过。期间工作区继续有改动，最后一次工作区构建、类型检查、lint 和 35 个测试文件共 432 项用例通过。此段为打包后的工作区记录。

## <a name="detail-构建与窗口"></a>构建与窗口

- 交付副本在 18:38 从工作区取得源码。运行 `npm ci` 后核对版本，复用本机相同版本的 Electron 二进制文件。通过 `npm run typecheck`、`npm run lint`、`npm test`、`npm run build`、`npm run test:e2e` 和 `npm run dist:win`。独立副本 411 项通过，1 项 Java 标签表比对因不包含原仓库跳过。18:39 在包含 Java 原仓库的工作区复跑，类型和代码检查通过，34 个文件共 427 项测试通过。工作区仍有同步进行的音质、主进程和测试改动，配套源码以构建副本为准。
- `npm run smoke:packaged -- --layout --styles --wasapi` 从最终 ZIP 解压，核对摘要、启动、恢复、界面缩放、8 种频谱、56 种动效（错误 0）、音调、FIR、标签写回和升级确认。系统列出 4 个输出端点，WASAPI 共享 48 kHz F32LE。独占模式、所有输出设备和多屏组合尚未完整验收。
- `node tests/e2e/playlist-ui.mjs --packaged` 使用模拟歌单验证链接转换、两类失败独立重试、创建者、收藏、滚动续页和重复项，见[窗口截图](../screenshots/playlist-info.png)。`node tests/e2e/source-retry.mjs --packaged` 验证聚合单站重试、目录、图集、节选和分集。备用地址接替 503 后核对合成 MP4 字节及离线解码。开发副本执行 `node tests/e2e/download-ui.mjs`，核对 82687 字节合成 FLAC、歌词、重关联及离线 440 Hz 回放。

## <a name="detail-真实服务"></a>真实服务

- 18:34 至 18:35 的[逐站报告](../architecture/sources.md#electron-0110-分站验收)覆盖 19 站，目录 203 项有 180 项返回内容。10 站歌单均取到同名详情。60 组媒体首段中 41 组有播放数据、11 组有下载数据、36 组有歌词。限流修复后用最终包单独验收解码。网络首段不代表完整文件，未在真实站点批量下载。
- 最终包静音、关闭自动换源，18 个[常用入口](data/decoder-check.json)中 17 个解码成功，8 个[推荐歌单](data/playlist-decoder-check.json)中 7 个解码成功。两次命令均因酷狗返回限流而未全通过。首轮结果一并保留。其他来源以会话切换、播放时钟超过 2 秒、音频峰值为正、来源不变为通过条件。千千 MV 另验证 1280×720 画面。哔哩哔哩的歌单只验证了同 ID 榜单节选。两家论坛通过贴内播放器交付，报告标记实际来源。
- 复核目录使用 `node tests/live/providers.mjs`、`node tests/live/catalog-live.mjs`、`npm run check:playlists` 和 `node tests/live/stream-live.mjs`。如站点限流请暂停请求。以下 PowerShell 命令可在包含打包产物的项目根目录复核静音实播。命令会刷新相应报告。

```powershell
$env:PACKAGED_EXE = (Resolve-Path 'dist/0.11.0/win-unpacked/LightMusic.exe').Path
$env:LM_TEST_PLAYLIST = '7103425966566803470'
node tests/e2e/public-streams.mjs BI KW HF GG:search MG NC KG QQ QS QS:search BI:author QQ:similar HF:search NC:search KW:search QI QI:search QI:mvTop --report
Remove-Item Env:LM_TEST_PLAYLIST
node tests/e2e/public-streams.mjs NC:playlist KG:playlist QQ:playlist KW:playlist MG:playlist BI:playlist QI:playlist QS:playlist --playlist-report
```

## <a name="detail-交付位置"></a>交付位置

`dist/0.11.0/` 包含 Windows x64 便携 ZIP、配套源码 ZIP 和各自的 SHA-256 文件。便携 ZIP 的 SHA-256 为 `8942bf2fdde6b7694c5aa261371181995bc866ae0fd13133fe0b76b06b9507aa`。解压至独立目录运行 LightMusic.exe。旧版与数据保持原样。源码开发入口为 `npm run dev`。

# <a name="detail-0100-音源验收记录"></a>0.10.0 音源验收记录

## <a name="detail-工作区复核"></a>工作区复核

2026-12-16 17:59 的工作区包含构建副本之后的分类、歌词和桌面界面改动。类型检查、lint、构建和 30 个文件共 364 项单测通过。窗口测试再次验证单站重试、分类重置、图集、榜单节选、作者音频、分集和离线回放。Java 的 LibraryConfig 和 ThemeRepository 对合成曲库和主题完成双向读取。可在工程根目录用 `npm run dev` 启动当前代码。

## <a name="detail-便携版与配套源码"></a>便携版与配套源码

`dist/0.10.0` 存放已验收的便携版、配套源码和两份 SHA-256 摘要。源码 ZIP 内 869 个文件与打包输入一致。成品 ASAR 内 163 个 HTML、CSS 和脚本文件与构建输出一致。解压到交付目录后，程序再次通过分集下载、离线解码、双音轨和字幕切换。

2026-12-16，Windows x64，Electron 45.7.0，Node.js 26.15.0，Java 3.1（5f2ce0fe）。以下结果对应当天 17:44 复制的程序源码和锁文件。测试及说明在验收后补充。并行编辑的推荐分类与歌词改动晚于该副本，未计入本次打包验证。所有窗口采用隔离配置。未使用个人资料，也未上传发行包。

- 独立目录运行 `npm ci`、`npm run typecheck`、`npm run lint`、`npm test` 和 `npm run dist:win`。30 个文件共 361 项通过。新增的两个测试文件覆盖 24 项检索、分页、媒体、权限和关联页行为。
- [19 个来源](../architecture/sources.md#electron-0100-分站验收)按目录、取流和解码分开计数。[59 组取流](history/100/stream-check-100.json)中 32 组读到播放首段，13 组读到下载首段。公开接口抽样不保存整首歌曲。节目清单、认证、证书和区域限制仍存在。
- 便携版静音并关闭自动换源，[15 个入口](history/100/decoder-check-100.json)均可解码。设置 `PACKAGED_EXE` 为程序路径、`LM_TEST_PLAYLIST` 为 `7103425966566803470` 后运行 `node tests/e2e/public-streams.mjs BI KW HF GG:search MG NC KG QQ QS QS:search BI:author QQ:similar HF:search NC:search KW:search --report` 可刷新记录。动态榜单和地区变化会影响结果。
- `node tests/e2e/source-retry.mjs --packaged` 验证只重试失败站点、保留历史、分类重置、图集、节选、音频作者、视频与分集。模拟主地址 503，确认请求第二集 CID，从同档备用地址写入 MP4，逐字节核对后禁用网络并解码 320×192 视频。下载用例另核对 82687 字节合成 FLAC、同步歌词、文件重关联和 440 Hz 离线回放。
- `tests/e2e/video-sources.mjs` 真实解出好看 1280×720、哔哩哔哩 1268×720、发姐 1080×1920。榜单窗口验证 207 个聚合条目与收藏返回，酷狗、QQ 和酷我新歌可解码。工具、偏好、多音轨和评论测试通过。评论时间提示首次等待超时，独立重跑通过。
- `npm run smoke:packaged -- --layout --styles --wasapi` 检查 ZIP 摘要、临时升级、启动、14 组设置、音效、重启和原数据保留。首次检查 2 个动效时没有捕获到内容。保留各项判定，在空帧时最多再等 5 秒，复测 56 种都有内容且无报错。WASAPI 共享输出协商为 48000 Hz F32LE，独占输出和多屏、长时间同步未验。

## <a name="detail-090-历史验收记录"></a>0.9.0 历史验收记录

2026-12-16，Windows x64，Electron 45.7.0，Node.js 26.15.0。对照 Java 3.1（5f2ce0fe）。使用独立构建目录、临时用户配置和合成曲库。Java 目录未修改。发行包未签名，未上传。

## <a name="detail-音源和媒体"></a>音源和媒体

- [19 站分项结果](../architecture/sources.md#electron-090-分站验收)覆盖 194 个目录、搜索和详情入口。160 项有内容，4 项为空，30 项报错或超时。[54 组线上样本](history/090/stream-check-090.json)各自请求播放和下载，30 组能读取播放首段，12 组能读取下载首段，30 组取得歌词。播放和下载可能是同组中的不同条目。
- [成品解码](history/090/decoder-check-090.json)覆盖哔哩哔哩、酷我、HiFiTi、咕咕音乐、咪咕、网易云、酷狗、QQ 和汽水。静音、关闭自动换源和跳过失败曲目。记录同一会话播放超过两秒且频谱非零的条目。两家论坛通过原帖标明的酷我播放器解码。另用开发窗口验证好看与哔哩哔哩 1280×720、发姐 1080×1920 视频。
- `tests/e2e/sources-ui.mjs` 在酷狗、QQ 和酷我分别核实榜单来源图标、收藏和新歌播放，聚合页有 206 个榜单，收藏详情返回后仍保留 3 项。原断言依赖已移除的文字和旧的顶层按钮，改为校验图标的无障碍名称并从「更多分类」进入收藏。
- `tests/e2e/source-retry.mjs` 覆盖失败来源补回、分类重置、列表顺序、末页、手动刷新、堆糖图册和哔哩哔哩榜单节选标记。另见[公开分类与连续翻页](data/category-check.json)。节目检索、专辑空列表、证书异常、分区限制等差异见[迁移进度](../planning/progress.md#剩余差异和复测入口)。
- `tests/unit/online-parity.test.ts` 对 QQ、咪咕、酷我、千千、猫耳、喜马拉雅、5sing、发姐和三站视频运行合成下载，核对写入字节、实际来源和任务状态。`tests/e2e/download-ui.mjs` 核对 82687 字节合成 FLAC、同步歌词、保存目录、失败重试、重新关联和 440 Hz 离线回放。没有从外站保存整首歌曲。

## <a name="detail-构建及复核"></a>构建及复核

- 独立目录按锁文件安装，复用相同版本 Electron 运行时。类型检查、ESLint、构建与 27 个测试文件的 320 项测试通过。已用 Java 原版读取生成的曲库与主题，完成合成数据往返。
- 开发窗口通过 dev、source-retry、track-tools、download-ui、behavior-ui、features、comments-ui、library-ui、multitrack、metadata、performance、timing 和 app 共 13 组脚本。[一万条列表](data/performance.json)首行显示 926 ms，跳到末行 355 ms。
- 从源码 ZIP 解压后再次按锁文件安装、类型检查、规范检查、构建和测试，320 项通过。成品 app.asar 中的 163 个 HTML、CSS、JS 和 CJS 文件与复建结果逐字节相同。补入最终验收说明和 JSON 报告后重新核对构建输入。
- 成品 ZIP 通过校验、解压、启动、重启恢复和保留测试数据的临时升级。WASAPI 共享输出协商为 48000 Hz F32LE，[56 种动效](data/folia-check.json)错误数为 0。多音轨 HLS 在临时数据中解码通过。[成品短时观测](data/timing-packaged.json)中，20 次切换用时 2231 ms，隐藏窗口后 3043 ms 内时钟前进 3042 ms。这些测试未覆盖硬件独占、长期稳定性和物理音画延迟。
- 便携 ZIP 为 222670149 字节。两份交付 ZIP 各附独立 SHA-256 校验文件。

## <a name="detail-080-历史验收记录"></a>0.8.0 历史验收记录


2026-12-16，Windows x64，Electron 45.7.0，Node.js 26.15.0。参考 Java 3.1（5f2ce0fe）。本次交付固定在 00:15 的应用代码快照，随后校正了测试定位、更新了文档与实测数据。工作区同时进行的搜索封面、迷你窗和界面后续修改保留在原位置，未混入已验证的程序。需要复现该包时，以配套源码 ZIP 为准。

## <a name="detail-构建和成品"></a>构建和成品

| 检查 | 结果 |
|---|---|
| 独立安装 | 依照 package-lock.json 执行 npm ci，复用本机同版 Electron 运行时。npm 提示部分依赖安装脚本未执行，未影响本次构建 |
| 类型、规范、单元与构建 | typecheck、lint、test、build 均通过。26 个文件 278 项测试，0 失败、0 跳过。当前工作区另行通过同等检查 |
| 开发入口与打包 | tests/e2e/dev.mjs、tests/e2e/app.mjs、dist:win、smoke:packaged -- --layout --styles --wasapi 通过。便携 ZIP 222635279 字节。校验、真实解压、启动、重启恢复、临时升级保留测试数据均成功 |
| 源码复建 | 从 ZIP 解压至另一独立目录，重新安装、类型检查、规范检查、构建及 278 项测试通过。app.asar 内 163 个 HTML、CSS、JS、CJS 与重建结果逐字节相同。最终补入验收文档 |
| 源码与 Java | tests/reference/legacy-reader.mjs 以合成曲库和主题完成 Electron → Java → Electron 互读，Java 工作树未修改。未接触个人曲库 |

## <a name="detail-功能和媒体"></a>功能和媒体

- [分站结果](../architecture/sources.md#electron-090-分站验收)记录 19 站、188 项目录和 39 组媒体请求。实际分段结果是播放 23 组、下载 9 组。受限站点、空结果和证书错误均保留。
- [便携版解码](history/080/decoder-check-080.json)中网易云、酷狗、QQ、酷我、咪咕、HiFiTi、咕咕音乐、汽水音乐各有样本通过。第一次开发窗口仅取两首酷我新歌时均失败。成品扩大至最多六条，酷我第 3 条通过，HiFiTi 第 2 条通过。两个论坛的实际提供方均为酷我。关掉自动换源，静音读取时钟与非零峰值，没有录制或保存完整在线歌曲。
- tests/e2e/source-retry.mjs 在开发版和成品验证单站重试、顺序、历史、末页与地区切换。tests/e2e/download-ui.mjs 在临时目录验证下载失败重试、进度、分开保存目录、重新关联、取消和移除记录，82687 字节合成 FLAC 读回完全一致，断网回放识别 440 Hz 和歌词。
- tests/e2e/track-tools.mjs、behavior-ui.mjs、features.mjs、comments-ui.mjs、library-ui.mjs、metadata.mjs 通过。覆盖曲谱、MV 搜索、歌手切页、嵌套评论、收藏、主题、迁移、字幕、失效文件保护和七种标签格式。界面名称和操作入口变更后已修正测试并重跑。
- 开发版与成品通过多音轨 HLS、暂停定位、跨曲切换、均衡处理、FIR 静音与恢复。开发版重启恢复 7.340408 秒，成品恢复 9.11093 秒。成品通过 [56 种动效](data/folia-check.json)且错误为零，WASAPI 共享协商 48000 Hz F32LE。未做独占硬件、真实热插拔和逐帧同屏比对。
- [一万首列表](data/performance.json)首次显示 981 ms，跳到末行 220 ms。[开发版](data/timing.json)和[成品](data/timing-packaged.json)分别在 2204、2174 ms 内完成 20 次跳转。成品六次画面与频谱变化间隔 131 至 156 ms，包含编码、取样与刷新开销。
- 成品 ZIP 与源码 ZIP 摘要均在同名 .sha256 文件中。仅本机生成，无正式签名、发布源或线上升级验收。其他差异见[迁移进度](../planning/progress.md#剩余差异和复测入口)。

---

## <a name="detail-070-历史验收记录"></a>0.7.0 历史验收记录

2026-12-15，Windows x64，Electron 45.7.0，Node.js 26.15.0，npm 11.21.3。对照 LightMusic Java 3.1（5f2ce0fe）。版本包来自独立中文路径下的副本。临时测试库与日常曲库隔离。

## <a name="detail-构建和启动"></a>构建和启动

**实测结果**

- **npm ci、npm run typecheck、npm run lint、npm test、npm run build** 通过。23 个测试文件共 248 项，0 失败、0 跳过。安装时复用本机同版 Electron 运行时，跳过二进制重新下载。npm 提示部分依赖安装脚本未运行
- **npm run test:e2e -- --layout、node tests/e2e/dev.mjs** 通过。开发入口、预加载、React、440 Hz 和 880 Hz、暂停与定位、窄窗切换、8 种频谱、GStreamer、队列切换、FIR 静音与音调、偏好与重启。开发窗口恢复到 6.472803 秒
- **npm run dist:win、npm run smoke:packaged -- --layout --styles --wasapi** 通过。对生成的 ZIP 实际校验、解压、启动，临时升级保留既有测试数据。重启恢复到 8.840998 秒，WASAPI 共享 48000 Hz F32LE。未测独占硬件
- **动效检查** [56 种样式](data/folia-check.json)均加载，控制台错误 0，检查画布、正文、Shadow DOM 或内层窗口及外部请求。未逐帧对照原版
- **node scripts/source.mjs** 在不含 Java 工程的路径解压源码，用 npm ci 再次安装并完成类型、规范、248 项测试和完整构建。对比 app.asar 中 out 目录下 163 个 HTML、CSS、JS、CJS 文件，路径和字节全部一致。文档和验收数据随后补入源码包
- **工作区后续修改** 交付快照之后，桌面歌词、视频控制、弹窗、部分测试继续变化。23:31 的工作区通过类型、规范和 24 个测试文件共 252 项。该数字不计入交付包

## <a name="detail-交互及真实媒体"></a>交互及真实媒体

- `node tests/e2e/track-tools.mjs` 及 `--packaged` 在新配置中验证曲谱筛选、图片代理、翻页缩放、空预览，按歌名搜索视频、来源与翻页、迷你窗右侧停靠、菜单切换底部、宽度和偏好重启。数据为受控响应。另测 `--live` 的公开网易云曲谱列表返回 10 项，预览为空。
- `node tests/e2e/download-ui.mjs` 用 82687 字节合成 FLAC 与 LRC 验证下载、断网播放、440 Hz 解码、重新关联、批量清理保留文件。单测覆盖空闲超时、半包、独占创建碰撞、任务已移除、格式与大小不匹配。
- `node tests/e2e/metadata.mjs` 验证 WAV、MP3、FLAC、AIFF、Ogg、Opus、M4A 的标签回读、备份、混合值及移除。library-ui、behavior-ui、features 和 comments-ui 验证实际窗口操作。multitrack 在开发与解压版均通过本地 HLS 双音轨、双语字幕和暂停切换。
- 在原工作区运行 `node tests/reference/legacy-reader.mjs`，通过 Java 的 LibraryConfig 和 ThemeRepository 合成数据往返测试，Java 库有废弃方法警告。未读取个人配置。
- `node tests/live/stream-live.mjs` 的 [23 组报告](history/070/stream-check-070.json)中 11 组播放、6 组下载读到可识别首段。没有执行外部整首下载。独立副本用 `LM_TEST_PLAYLIST=7103425966566803470` 和 `node tests/e2e/public-streams.mjs MG QS` 关闭换源复测。咪咕时钟 2.49 秒、频谱峰值 1031 Hz，汽水时钟 2.31 秒、峰值 188 Hz。与[各站受限情况](../architecture/sources.md)分开统计。
- `node tests/e2e/timing.mjs --packaged` 记录[20 次快速切歌](data/timing-packaged.json)用时 2212 毫秒，进程总工作集从 848012 到 926116 KiB。主窗隐藏 3031 毫秒，时钟前进 3039 毫秒。隐藏期间 4 次 CPU 取样约 2.05% 至 2.27%。六次频谱变化晚于合成画面变色 129 至 165 毫秒，包含生成、采样及渲染开销。未测物理音画同步。开发版 `node tests/e2e/performance.mjs` 的[合成一万首曲库](data/performance.json)首行 981 毫秒，末行 324 毫秒，渲染及缓冲 15 行。

## <a name="detail-070-产物"></a>0.7.0 产物

- Windows ZIP 为 `dist/LightMusic-Next-win-x64.zip`，222609128 字节，SHA-256 为 `93cee192c886bd7715f5a9ebf5cd43f82a7d600de6de5947d85adb08b7389a0c`。本地副本解压在 `dist/0.7.0/win-unpacked/`。没有代码签名或正式更新源。
- 配套源码为 `dist/LightMusic-Next-source.zip`。两个 ZIP 的摘要见各自同名的 .sha256 文件。其他平台未实测。[未对齐项目](../planning/progress.md)仍含外部服务、设备、主题、窗口交互和升级场景。

---

## <a name="detail-060-历史验收记录"></a>0.6.0 历史验收记录

## <a name="detail-交付范围"></a>交付范围

在独立中文路径中安装锁定依赖、构建和打包，使用已有的 Electron 45.7.0 运行时。临时用户配置和测试生成的音频与日常曲库分开。源码包及便携包均不包含测试配置、登录会话或原版工程。

本版源码以打包时的独立副本为准，工作区后续收藏页和 Folia 变动不在这份构建内。核对源码重建结果时，读取便携包 resources/app.asar 的 out 目录中全部 34 个 HTML、CSS、JS 和 CJS 文件，逐个按路径比对字节。

已从完整源码压缩包重装依赖并重建。上述 34 个文件逐字节一致。后续工作区还在调整评论、音乐馆和收藏等模块。复现实测时请用与便携版配套的源码压缩包。

## <a name="detail-本版复验"></a>本版复验

**结果**

- **npm run typecheck、npm run lint、npm run build、npm test** 通过，21 个测试文件共 229 项
- **node tests/e2e/metadata.mjs** 合成 WAV、MP3、FLAC、AIFF、Ogg Vorbis、Opus 和 M4A 的 18 个字段和封面回读成功。验证原文件备份逐字节一致、批量混合值和移除部分字段
- **node tests/e2e/library-ui.mjs 和 --packaged** 开发、便携两种窗口中按目标歌单导入、排序、倒序、拖动、拒绝过期编辑、四页标签编辑、封面、校验、备份与清空列表后文件保留通过
- **node tests/e2e/public-streams.mjs QS** 用公开推荐歌单 7103425966566803470，46 首中 6 首未标为会员专享。关闭换源后直接解码，2.37 秒测到 188 Hz 峰值。额外观测持续至约 7 秒。列表随时间变化，测试可用 LM_TEST_PLAYLIST 指定公开歌单复测
- **node tests/live/stream-live.mjs** [23 组首段](history/060/stream-check-060.json)，12 组播放和 6 组下载请求有媒体字节。未保存整首外部音频或视频，李志站仍返回 403
- **npm run smoke:packaged -- --layout --styles --wasapi** ZIP 校验、临时目录升级保留数据、启动确认、重启、8 种频谱、窄窗和双栏封面、13 组设置、56 个歌词样式、GStreamer 和 WASAPI 共享 48000 Hz 通过。退出动效页出现一次已取消的请求，样式检查报告 0 个错误
- **node tests/e2e/multitrack.mjs --packaged** 本地 HLS 版本中，两条合成音轨及字幕切换通过
- **npm run test:e2e -- --layout、node tests/e2e/dev.mjs** 开发窗口自动化、窄窗切换、重启、预加载和 Vite 开发入口通过
- **node tests/e2e/timing.mjs --packaged、node tests/e2e/performance.mjs** [便携版](data/timing-packaged.json)在 2158 毫秒内连切 20 次，隐藏 3044 毫秒期间进度前进 3039 毫秒。6 次画面与频谱观测差值为 103 到 156 毫秒，包含采集和渲染延迟。[合成一万首](data/performance.json)从启动到首行 1987 毫秒，跳转末行 951 毫秒，渲染及缓冲共 15 行
- **下载与重播** 合成 FLAC 82687 字节和 LRC 通过，保存后再解码 440 Hz，批量操作和视频目录验证通过
- **features、behavior-ui、multitrack、comments-ui** 验证失败取消、列表导入、HLS 切换、字幕、多音轨、评论返回、迷你窗及主题操作。评论和部分页面导航使用受控响应
- **updater、legacy-reader、native** 临时目录替换和回滚、Java 读回歌单和主题、WASAPI 指定设备静音共享输出通过。兼容测试通过原工程的 target/classes 与 runtime-lib 加载 Java 类


## <a name="detail-050-测试基线及沿用记录"></a>0.5.0 测试基线及沿用记录

以下保留前版的范围和样本。新版复验以上表为准。

2026-12-15 · Windows x64 · Node.js 26.15.0 · npm 11.21.3 · Electron 45.7.0 · 原版 LightMusic Java 3.1，提交 5f2ce0fe。测试只使用独立配置、临时目录和合成文件。公开站点检查单列。

**结果与覆盖**

- **独立源码** 在中文及空格路径新建副本，不带 LightMusic-Java，使用 npm ci --prefer-offline 后执行类型、代码、单元测试和构建。跳过重复下载 Electron 二进制，在解压的便携包中单独验证运行时。npm 对部分依赖安装脚本给出提示
- **npm run typecheck、npm run lint、npm run build** 均通过。Rollup 对 zod 注解有非阻塞警告
- **npm test** 19 个文件，218 项通过，0 失败、0 跳过。包括模拟回收站的取消、当前曲目保护、确认后文件变化、19 组来源解析、来源与 ID 隔离、评论与关联推荐、下载权限和换源、队列、歌词、来源匹配、偏好、任务、归档、字幕、IPC 与 HLS 路径约束
- **npm run test:e2e、node tests/e2e/app.mjs --styles --wasapi** 真实静音 Electron 窗口通过。440、880 Hz 峰值，音调升八度到 1760 Hz，FIR 静音和恢复。拖动、暂停、失效定位、队列查找、连切、13 组设置、图片加载、快捷键和重启持久化通过。WAV 标签写回、备份、日语读音和繁体转换通过
- **歌词及频谱** 普通加 56 个动态样式共 57 项。全部动效逐个加载，报告记录 0 个错误。检查实际画布或文档节点，不能据此推断每帧视觉一致。卸载时事件流出现预期的 ERR_ABORTED。8 种频谱通过画布检查
- **npm run test:features** LMT、Java 自定义主题目录、收藏、归档、损坏 LMD 回退、重复导入、缺失曲目、失败上限、撤销停止、合成 WebM 与 SRT、损坏视频保留会话、本地 HLS fMP4、中英文设置即时切换均通过
- **npm run test:behavior** 使用隔离配置和合成 WAV、HLS。无效视频与列表导入保留播放，切歌取消失败定时器。触发结束事件后跳过坏视频并解码下一条，关闭视频恢复原歌。迷你窗选歌调音量、桌面歌词显隐、样式收藏及最近使用、固定音量重启通过。歌手页导航和分类记忆使用模拟响应
- **tests/unit/alignment.test.ts、tests/unit/recovery.test.ts** 原版 LyricDataChecks 场景、错位与缺译区分、普通文本、结束标记、罗马音、YRC 转 LML 随音频及单独保存通过。公开接口抽样未取到 YRC
- **npm run test:profiles** [歌手和用户](data/profile-check.json)共 13 个入口，10 个有实体。27 个子页中 18 个非空、3 个空、6 个受限或缺少字段。另 3 个入口未取得样本，具体站点见[对照表](../architecture/sources.md)
- **npm run test:legacy** JDK 25.0.5.1 加原仓库 target/classes 与 runtime-lib。用 LibraryConfig 和 ThemeRepository 读写生成的列表与带图主题，重复歌曲和 10000000000000001 字符串 ID 通过。仅此测试需要原仓库编译产物
- **npm run test:native** 44.1 kHz 双声道浮点转 48 kHz S24LE，得到 47965 帧，检测到 440 Hz。文件测试允许重采样器首尾合计 1 ms 的帧差
- node tests/integration/native.mjs --shared、追加 --device、node tests/e2e/app.mjs --wasapi 检出 4 个输出端点，静音默认设备和首个指定设备，以及应用内共享协商均报告 48000 Hz、F32LE，回到浏览器路径后恢复测试音。未测独占，不据此推断硬件位深
- **tests/unit/recovery.test.ts** 模拟响应、真实落盘。短包、206 拒绝、完整重试、取消活动和等待任务、批量重试、清除非活动、歌词保护、重启、同名改名、独立 MV 画质与目录、批量取消、清理期间任务身份变化、拒绝网页内容和磁盘写入失败通过
- **npm run test:tags** [5 个标签目录](data/tags-check.json)均能查到两页歌单，第二页各有 29 至 30 个新增条目，均能打开首个歌单。单个抽样不代表整站可用
- **npm run test:threads、npm run test:comments-ui** [分站翻页](data/threads-check.json)与隔离窗口测试分别记录。合成样本验证歌手和专辑直达、分类进入歌单、双层回复、地区时间、最新游标、热门翻页、上一页和退出。[评论界面](../screenshots/comments.png)
- **tests/unit/recording.test.ts、tests/unit/playlists.test.ts** 复现 Java 的 Zoo 和慢慢走样本，验证版本、多人演唱、繁简、日文补搜、时长与编号。覆盖分类外部 ID、汽水只读 POST、搜索建议标记和哔哩哔哩榜单
- **npm run test:components** 滑动选项、桌面歌词预览、动态效果开关、图形与参数均衡器、拖动撤销、键盘操作、长菜单和滚轮移动通过
- **npm run test:providers** [19 个入口](history/100/provider-check-100.json)中 11 个非空，8 个失败或受限。包含 4 条 QQ 搜索建议、FA 与 LZ 目录及非音频条目。NC 另有[辅助查询](data/discovery-check.json)
- **npm run test:catalog** [分类与详情](history/100/catalog-check-100.json)共 187 项，152 项非空、3 项为空、32 项错误。17 个来源至少有一项非空，包括 QS 的原版静态榜名。酷我视频、猫耳歌手查询和咪咕专辑详情为空。[逐站记录](../architecture/sources.md)列出响应差异
- **node tests/live/stream-live.mjs** 前版 20 组抽样，播放 10 组、下载 6 组成功。此版首段报告已更新，参见上表
- **npm run test:download** 使用 GStreamer 生成 440 Hz 测试音，隔离 Electron 内模拟 KG 服务，实测选目录、搜索、入队、落盘、任务来源与格式、同名歌词和下载管理。FLAC 文件 82687 字节与输入逐字节一致，Chromium 重新解码超过 4 秒。随后禁用测试网络，点击下载管理的播放按钮，确认从本地 FLAC 读出 440 Hz 并加载同名歌词。核对 MV 目录与重置、任务筛选、全选及移除确认，保留文件
- **npm run test:related** [评论](data/comments-check.json)共 28 项，19 项非空、4 项为空、5 项错误。9 个来源有评论或热评。[关联推荐](data/related-check.json)共 11 组，8 组非空，NC 相似歌手和 DB 电影受限，HK 相关视频未返回 JSON
- **npm run test:stations** 禁用自动换源与跳过失败歌曲后，KG、QQ、KW 均有新歌产生非零频谱，时钟超过 1 秒。榜单分别展示 56、30、31 项，ALL 共 206 项。收藏、打开详情、按原来源返回通过。HK、BI 视频画面均为 1280 × 720，FA 为 1080 × 1920
- **npm run test:online** 窗口实测 65 个榜单、10 张已加载封面、100 个列表条目、跨分类回退、Shift 连选、新歌 10 项、最新评论和热评切换、相关推荐及返回原曲目。音频时钟与频谱有输出。在线视频宽 1280，暂停后定位到第 3 秒并切换至 480p，确认保持暂停和位置后继续播放，关闭后恢复之前的会话
- **node tests/e2e/dev.mjs、node tests/e2e/performance.mjs** Vite 开发服务、预加载和 React 已启动。10000 条合成曲库首行 859 ms，跳到末行 227 ms，渲染与缓冲共 15 行。单次测量，进程工作集见 [原始记录](data/performance.json)
- **npm run test:updater** 回环 HTTP 和一次性 Ed25519 密钥验证通过。错误签名、损坏包、错误平台、Java 包与危险路径被拒绝，模拟启动失败恢复旧目录和数据
- **npm run dist:win、npm run smoke:packaged** 完整便携 ZIP 在含中文和空格的新目录中验证、替换、启动和确认成功，保留旧副本的数据样本。打包窗口验证播放、设置、Folia、标签、语言、转码和重启，使用 `npm run smoke:packaged -- --layout --styles --wasapi` 额外验证了窗口宽度切换、56 个打包动效和 WASAPI 共享协商。重启前后位置均为 15.081361 秒

## <a name="detail-050-打包后补测"></a>0.5.0 打包后补测

22 时 06 分，工作区完成类型检查、Lint、构建和 218 项单元测试。音乐馆分类入口现可折叠到“更多分类”。`node tests/e2e/comments-ui.mjs` 覆盖进入分类、歌手、专辑、评论翻页和返回。`node tests/e2e/download-ui.mjs` 复查完整 FLAC 文件、LRC、离线解码与取消删除。两项均通过。这部分界面修改晚于 ZIP 的构建时间。

22 时 09 分，在工作区运行 `node tests/e2e/multitrack.mjs` 和 `node tests/e2e/multitrack.mjs --packaged` 均通过。后者直接启动 `dist/win-unpacked/LightMusic.exe`。补测脚本在工作区，交付的源码快照早于本次补测。

- 使用随包 GStreamer 生成 6 秒 320 × 192 H.264 画面和两条合成 AAC 音轨，组成带中英文 WebVTT 的本地明文 HLS。两次均在真实窗口选轨，440 → 880 → 440 Hz 对应的频谱峰值为 422 → 891 → 422 Hz，误差均小于 40 Hz。
- 暂停期间，逐次读取显示中的字幕和当前字幕原文，确认“落日”切换为“Sunset”，关闭后无显示中的字幕，媒体时间保持不变。关闭视频后元素已移除。未测试网络多轨、加密 HLS 或其他容器的内嵌轨道。

## <a name="detail-连切隐藏窗口与音画观测"></a>连切、隐藏窗口与音画观测

执行 `node tests/e2e/timing.mjs` 与 `node tests/e2e/timing.mjs --packaged`。可用环境变量 `PACKAGED_EXE` 指向解压后的程序。测试仅用临时配置和合成媒体，静音播放。下表来自[开发构建](data/timing.json)和[解压后的便携包](data/timing-packaged.json)各一次测量。

| 样本 | 开发构建 | 便携包 |
| --- | --- | --- |
| 20 次下一首耗时 | 2211 ms | 2175 ms |
| 切换前后工作集总和 | 1107448 → 1156632 KiB | 912220 → 973952 KiB |
| 窗口显示或隐藏时平均 CPU | 1.68% / 1.54% | 1.00% / 0.94% |
| 隐藏后实测时钟 | 3061 ms 内前进 3039 ms | 3046 ms 内前进 3080 ms |

两首 WAV 的频率分别为 440 和 880 Hz。连切中每次主动等待 100 ms，上表时间包含等待。每一阶段间隔 750 ms，读取四次 Electron 各进程 CPU 占用之和。工作集加总可能含共享页，短时变化不能证明有无内存泄漏。隐藏以 BrowserWindow.isVisible() 为准，主窗允许后台播放，document.hidden 在本次隐藏时仍为 false。

在同一测试中，用 Chromium MediaRecorder 把两个频率与红蓝画面共同录成 VP8 和 Opus 的 WebM，切换六次。重播时每隔约 25 ms 检查解码的像素与应用报告的频谱峰值。两版均检测到六次变色和六次变调。频谱变化比画面晚 110 至 160 ms（开发构建）和 131 至 181 ms（便携包）。这包含录制、编码、频谱分析、窗口刷新和采样误差，不能直接当作扬声器与显示器的物理时差。仍需带时间码的长片、外部采集设备和独占模式实测。

## <a name="detail-普通播放页与原版截图对照"></a>普通播放页与原版截图对照

原仓库 docs/images/lightmusic-playback.png 为 1700 × 1063。使用 `node tests/e2e/app.mjs --layout` 在本机 125% 缩放下得到 [1700 × 1064 的对照画面](../screenshots/playback-compare.png) 和 [窄窗](../screenshots/playback-narrow.png)。实测从双栏缩小到 820 逻辑像素时切为上下布局，扩大到 850 时保留上下布局。扩大到 890 后回到双栏，再缩至 850 仍为双栏。多次调整后暂停封面宽高差均小于 1 个逻辑像素。

布局方向和控制分组相符。原图是有专辑封面、逐字及翻译的播放状态，测试图是合成单语歌曲、默认封面和暂停状态。Electron 的歌词左侧留白更宽，字号、字重、按钮间距和背景取色仍有差异。不能据此判定同内容的逐像素对齐。

## <a name="detail-java-版外观与动画"></a>Java 版外观与动画

2026-12-15 在 Windows x64 通过 `npm run test:components` 对应的构建和窗口测试。覆盖 790×490 主窗口、320×136 桌面歌词窗口、长句和双行译文、字号与背景切换、减少动画、两种均衡器、取消拖动、长按微调、输入清空、侧栏滚动和 22 个歌单的菜单导航。见[组件说明与截图](../guides/widgets.md#桌面歌词)。

2026-12-15 在 Windows x64 通过 `npm run test:widgets` 对应的构建和窗口测试。用两首合成曲目构造五条队列记录，验证菜单键盘导航、焦点恢复、双主题、分段切换、进度预览及取消、按键与拖放重排、去重撤销、浮窗与完整队列切换。另用离线样例复测下载文件解码、歌词与迷你模式。[操作与截图](../guides/widgets.md)。

用 `npm run test:appearance` 复测。2026-12-15 在 Windows x64 用独立目录、两首带不同内嵌封面的合成 WAV 和逐字 LML 通过。测试对比 11 种样式的画布像素，检查 7 种运动、暂停收敛、关闭频谱后的律动、切歌取色与渐变、封面缩放、减少动画和窄窗布局。[使用说明与实拍画面](../guides/appearance.md)列出了和 Java 版的差异。

## <a name="detail-历史交付物以下为旧构建"></a>历史交付物（以下为旧构建）

- `dist/win-unpacked/LightMusic.exe` 需要同目录运行库与资源。
- `dist/LightMusic-Next-win-x64.zip` 共 226704597 字节，SHA-256 为 `24ffac41ebce2991fb549c755bad7dffca821719e48e41e1c5fe6448858a0840`。
- `dist/LightMusic-Next-source.zip` 包含应用、依赖锁、离线资源、测试、截图、Folia 快照和文档。两个 ZIP 均附独立 .sha256 文件。源码与便携包按同一份应用代码生成。
- 界面截图按功能分组。下载页展示合成音频任务。

  | 场景 | 截图 |
  | --- | --- |
  | 初次启动 | [主界面](../screenshots/home.png)与[首次指南](../screenshots/guide.png) |
  | 播放页 | [普通播放](../screenshots/playback.png)与[Folia](../screenshots/folia.png) |
  | 窗口与外观 | [迷你模式](../screenshots/mini.png)与[主题](../screenshots/themes.png) |
  | 资源查找 | [搜索](../screenshots/search.png)与[下载管理](../screenshots/downloads.png) |
  | 榜单 | [分站榜单](../screenshots/sources.png)与[聚合榜单](../screenshots/multi-source.png) |
  | 视频 | [字幕](../screenshots/video.png) |

- [尚未对齐的细项与外部条件](../planning/progress.md) 和 [更新验证边界](../updating.md)。
