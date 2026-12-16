# 歌词、音质与 LX 音源 · Lyrics, quality and LX sources

[中文首页](../README.md) · [English overview](../README.en.md) · [English guide](#english)

## 歌词文件

把 `雨季.ttml` 放在 `雨季.flac` 旁即可自动加载。多个文件同时存在时，按下表从上到下、从左到右尝试。没有可用的同名歌词时，播放器仍可读取音频标签中的歌词。右键播放页歌词或点击空白页的「打开歌词文件」，可为本次播放临时选择其他文件，原始文件不变。

| 扩展名 | 读取内容 |
| --- | --- |
| LML、LRC | Java 版逐字偏移、普通行时间、重复时间标签、偏移量及增强 LRC |
| TTML | 常见绝对时间、逐字 span、结束时间、翻译和罗马音、按 `ttm:agent` 分侧的对唱、`x-bg` 和声。[样本和验收结果](./lyrics-parity.md) |
| YRC、QRC、KRC、LRCX、MRC | 对应平台的逐字文本或已支持的编码封装，详见下文 |
| LYS、ELRC、KSC、TRC | 词起点和时长、绝对时间、KSC 字组和 TRC 逐字时长 |
| WEBVTT、SBV、SMI、SAMI、DFXP | WebVTT 别名、SBV 和 SAMI 字幕、TTML 兼容的 DFXP |
| SRT、VTT、ASS、SSA | 字幕起止时间、VTT 行内时标、ASS 卡拉 OK 计时。SRT 和 VTT 的后续文本行显示为副歌词 |
| XML、JSON、TXT | TTML 或 QQ 歌词 XML，含网易云或 LX 歌词字段的 JSON，无时间轴文本 |

- 单文件最多 4,000,000 字节。文本支持 UTF-8、带字节序标记的 UTF-16 和 GB18030。可另存 `雨季.trans.lrc` 和 `雨季.roma.lrc`，与原文时间对齐。文件已有翻译或罗马音时优先使用内置内容。
- KRC 支持明文与 `krc1` 数据，LRCX 支持 `tp=content` 响应，MRC 支持明文和十六进制数据，QRC 支持明文、LyricContent XML、已支持的十六进制载荷及响应 XML。不同客户端的私有二进制封装可能无法解码。TTML 暂不还原完整排版、重叠声部和逐帧时间码。
- 首句在第 3 秒或之后开始时显示前奏点。歌词行或最后一个词有结束时间，且距下一句至少 4 秒时显示间奏点。点的亮度和呼吸跟随播放时钟。只有行起点时不猜测拖音长度。开启「减少动画」可关闭脉动。
- 逐字时间存在时直接使用。普通 LRC 可以按字宽模拟。无时间轴的纯文本可手动滚动。下载输出为 LML 或 LRC。

![间奏中的等待点](screenshots/interlude.png)

## 音质与 Java 版对照

| 项目 | 迁移情况 |
| --- | --- |
| 音质 | 沿用 [Java 版](https://github.com/AffectionParadise/LightMusic) 的 LQ、MQ、HQ、SQ 图标。HR 显示为 Hi-Res（高解析音频），至臻全景声和至臻母带分别使用环绕声波和金色皇冠图标。七档均适配深浅主题。本地按音频编码、采样率、位深与码率判断。在线曲目优先显示当前播放响应的音质，其次显示音源标注的最高档位，再次显示上次播放记录。悬停可区分来源。资料不足时显示「音质 –」。全景声和母带仍为独立偏好。 |
| 歌词 | 保留原版 LML、LRC 优先顺序，支持翻译、罗马音、繁体转换和桌面歌词。等待点只在滚动列表上渲染，导出文件保留原时间轴。 |
| 数据 | 在「设置 → 本地音乐」导入旧版目录、LMD 或 JSON。先备份数据。旧版歌单保留兼容信息，本地文件仍指向原路径。 |
| 关于 | 独立展示应用与 Electron 版本、源码、反馈、使用指南、协议和致谢。更新检查仍依赖签名发布源。 |
| 播放 | Electron 使用浏览器音频和独立 GStreamer 进程，无需安装 Java。具体限制见[功能对照](parity.md)。 |

![关于页面](screenshots/about.png)

## 无损偏好与手动换源

在「设置 → 播放」选择无损。播放在线歌曲时，更改实际生效的音质会从当前位置重新取流。酷我会先请求 FLAC。QQ 音乐若未返回无损地址，会尝试 320 kbps，再尝试默认档位。若 LX 或 Java 解析服务只返回有损流，播放器会短暂检查同一曲目的内置接口，有可用的 FLAC 时优先采用。

开启「播放失败时自动换源」后，播放器先按歌名、歌手、版本、专辑和时长匹配。匹配度相同时，目录音质用于安排检查顺序，播放器按实际返回的音频优先选择偏好档位。若没有同分音源达到偏好，会保留最接近的可播放档位。只有这一组都不可用时才尝试下一组。

「设置 → 播放 → 音质 → 音质不足时自动换源」默认关闭，可单独开启。当原曲能播放且实际音质低于偏好时，播放器在后台匹配歌名、歌手和专辑相同、时长相差不超过 1 秒的录音。播放器在后台解码新音源，确认音质、缓冲和播放进度后，用约 85 毫秒交叉淡化完成切换。若在准备期间拖动进度条，播放器会取消本次切换。无法确认音质、找不到合适版本或手动选定音源时，保留当前播放。

从当前歌曲的「更多操作 → 歌曲信息 → 手动换源」进入。播放器逐档请求音频片段，按实际返回的音质去重，并标出本次[实测最高音质、格式和估算码率](screenshots/source-probes.png)。例如请求 320 kbps 和 128 kbps 都返回普通音质时，下拉框只列出一次 128 kbps。无法确定档位的响应不会变为可选项。网络、授权和检测超时都会影响结果，可点击「重新检测」。

每个候选版本默认选中实测最高档位，也可指定其他已验证的档位，再点击「切换音源」或双击候选项。顶部音质菜单直接调整当前音源，恢复原音源时也可选档。只想切换当前歌曲音质时，可直接点击[底栏音质图标](screenshots/quick-quality.png)，无需搜索其他音源。单次选档只对当前播放生效，全局偏好保持不变。部分音源可能降档，播放后的实际音质以顶部显示为准。

播放中切换和恢复都会先静音缓冲新音源，对齐进度后再交叉淡化。若准备失败或中途取消，原音源继续播放。暂停时换源会保留暂停状态。下载权限不受播放偏好影响。

## LX 自定义音源

1. 在「设置 → 播放 → LX 音源」选择「导入脚本」打开本地文件，或选择「链接导入」粘贴 HTTPS 直链。请使用原始脚本地址，避开代码预览页。链接只在导入时下载一次，不会自动更新。仅使用可信、获授权的 UTF-8 `.js` 文件，最大 1 MiB。脚本在导入时会执行初始化，可访问外部服务。
2. 初始化成功后显示名称、版本和平台。可一次选择多份本地脚本，也可以逐个添加 HTTPS 链接。内容相同的脚本去重，同名脚本用摘要区分。最后导入的脚本会启用。单击「切换使用」切换音源，当前在线歌曲会从原进度重新取流。移除当前脚本后其他脚本保持停用。导入失败时保留原列表。
3. 支持 [LX 桌面端脚本协议](https://lxmusic.toside.cn/desktop/custom-source) 的 `inited`、`request`、`musicUrl`、`lx.utils.crypto.md5` 及部分缓冲区工具。已映射网易云 wy、QQ 音乐 tx、酷狗 kg、酷我 kw 和咪咕 mg。按声明的音质匹配 128k、320k、flac、flac24bit。脚本无法解析时回退内置音源。下载、本地文件和视频继续走原有路径。
4. 脚本在隔离 Worker 中运行。匹配的在线歌曲名称、歌手、专辑、平台编号等会提供给脚本。脚本下载和初始化仅允许使用公网域名的 HTTPS 服务。播放解析和音频流支持公网域名或公网 IPv4，使用 HTTP 80 或 HTTPS 443。HTTP 流量未加密，请留意歌曲信息泄露和内容被篡改的风险。脚本可使用 GET、HEAD、POST 和有限请求头。若解析失败，播放器会尝试内置音源。在「音频信息 → 播放与输出 → LX 解析」可查看本次实际使用的脚本或回退状态。依赖私网、Node.js、其他加密辅助函数、更新接口或 `local` 扩展的脚本可能不兼容。仓库不附带第三方音源。
5. 脚本存放在用户数据目录的 `lx-source.json`，其中可能包含密钥。请勿随问题报告或公开备份分享。

## English

Place a matching file such as `Rain.ttml` next to `Rain.flac`. The first readable file wins in the order shown below. Embedded lyrics remain a fallback. Right-click the lyrics or use **Open lyrics file** on the empty lyrics screen for a temporary override during the current playback session.

| Formats | What the reader accepts |
| --- | --- |
| LML, LRC | Java word offsets, repeated timestamps, global offsets and enhanced LRC |
| TTML | Absolute clocks, timed spans, line ends, translations, romanization, `ttm:agent` duet alignment and `x-bg` backing vocals |
| YRC, QRC, KRC, LRCX, MRC | Provider text and supported payloads, including KRC1, LRCX content responses, QRC XML or hex and MRC hex |
| LYS, ELRC, KSC, TRC | Word offsets, absolute inline timestamps, KSC groups or TRC durations |
| WEBVTT, SBV, SMI, SAMI, DFXP | WebVTT alias, SBV and SAMI cues and TTML-compatible DFXP |
| SRT, VTT, ASS, SSA | Cue boundaries, inline VTT timestamps and ASS karaoke tags. Additional SRT/VTT lines become secondary text |
| XML, JSON, TXT | TTML or QQ XML, NetEase or LX lyric fields and unsynchronized text |

Files are limited to 4,000,000 bytes. Text may be UTF-8, UTF-16 with a byte-order mark or GB18030. Add `Rain.trans.lrc` and `Rain.roma.lrc` for separate translations and romanization. Some proprietary binary wrappers, TTML layout, overlapping parts and frame clocks are unsupported. Downloads use LML or LRC.

Intro dots appear when the first cue starts at three seconds or later. Interlude dots appear for gaps of at least four seconds after a known line or word ending. Pausing freezes them, seeking recomputes their progress and reduced motion disables the pulse. Manual scrolling, word highlighting, translated lines and desktop lyrics remain available.

**Java migration.** Import an existing folder or LMD/JSON under **Settings → Local music** after making a backup. Paths remain unchanged. The original Java LQ, MQ, HQ and SQ icons are joined by a Hi-Res badge for HR, a surround waveform for Atmosphere and a gold crown for Master. All seven levels have light and dark variants. Local badges use available audio properties. Online badges depend on the delivered format and estimated bitrate. The About page links to the original project, credits and license.

**Lossless playback and manual switching.** Changing the effective quality reopens an online track at its current position. Kuwo requests FLAC first for lossless playback. If QQ Music returns no lossless address, the player tries 320 kbps before the default tier. When an LX or Java resolver delivers a lossy stream, the player briefly checks the built-in provider for FLAC on the same recording.

**Automatic switching.** The player matches title, artists, version, album and duration first. For ties, catalogue quality guides the order of checks. The player prefers a stream that delivers your selected quality and keeps the closest playable tier as a fallback. It tries a weaker match only if the entire group fails.

**Switch sources for better quality** is an independent option under **Settings → Playback → Quality**, off by default. When the current stream falls below your preference, playback continues while the player checks recordings with the same title, artists and album and a duration within one second. The player decodes the new stream in the background and checks its quality, buffer and position before an 85 ms crossfade. Seeking during preparation cancels the switch. Unknown quality, unmatched recordings and manual selections leave playback unchanged.

Open **More actions → Track details → Switch source**. The player samples all supported tiers for each recording. A quality menu lists only the tiers actually delivered, with duplicates and unverified tiers removed. The [results](screenshots/source-probes.png) show the best stream found, its format and the estimated bitrate. Network conditions, permissions and timeouts affect the results. Choose **Recheck quality** to refresh them.

Each recording defaults to its highest verified tier. Choose another tier before switching, or use the [quality badge](screenshots/quick-quality.png) on the bottom bar to switch the current recording without searching other providers. You can also pick a tier when switching back to the original. This choice applies to the current playback only. A provider may deliver a lower tier. The top card shows the actual stream. The player buffers the new recording in silence, aligns the playheads and crossfades. Failed or cancelled switches leave playback unchanged. Switching while paused keeps playback paused. Download permissions are unchanged.

**LX playback.** Under **Settings → Playback → LX source**, choose a trusted local UTF-8 `.js` file up to 1 MiB or select **Import from URL** and paste a direct HTTPS link. Use the raw script URL. Keep several scripts and select one at a time. Repeating an import with identical content selects the existing copy. Removing the active script disables LX until you select another entry. Initialization executes code and can contact external services. Failed replacement keeps the previous script. Disable, re-enable or remove the script for subsequent playback requests.

The [LX desktop interface](https://lxmusic.toside.cn/desktop/custom-source) subset covers `inited`, `request`, `musicUrl`, `lx.utils.crypto.md5` and basic buffer helpers for wy, tx, kg, kw and mg. The player chooses among the declared 128k, 320k, flac and flac24bit tiers. Failed resolution falls back to built-in playback. Local tracks, videos and downloads keep their existing paths.

A sandboxed worker receives matching online track details and platform IDs. Script downloads and initialization require public HTTPS domains. Playback requests and audio streams support public domains and public IPv4 addresses on HTTP port 80 or HTTPS port 443. HTTP traffic is unencrypted and may expose track information or be modified in transit. The request bridge supports GET, HEAD and POST with limited headers. On resolution failure the player tries built-in sources. Check **Track information → Playback and output → LX resolution** for the actual source or fallback status. Scripts requiring private hosts, Node.js, additional crypto helpers, update APIs or the LX `local` extension may be incompatible. Keep the profile’s `lx-source.json` private because scripts can contain credentials.
