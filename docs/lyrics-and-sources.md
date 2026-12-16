# 歌词、音质与 LX 音源 · Lyrics, quality and LX sources

[中文首页](../README.md) · [English overview](../README.en.md) · [English guide](#english)

## 歌词文件

把 `雨季.ttml` 放在 `雨季.flac` 旁即可自动加载。多个文件同时存在时，按下表从上到下、从左到右尝试。没有可用的同名歌词时，播放器仍可读取音频标签中的歌词。右键播放页歌词或点击空白页的「打开歌词文件」，可为本次播放临时选择其他文件，原始文件不变。

| 扩展名 | 读取内容 |
| --- | --- |
| LML、LRC | Java 版逐字偏移、普通行时间、重复时间标签、偏移量及增强 LRC |
| TTML | 常见绝对时间、逐字 span、结束时间、行内翻译和罗马音 |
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
| 音质 | 沿用 [Java 版](https://github.com/AffectionParadise/LightMusic) 的 LQ、MQ、HQ、SQ、HR 深浅色图标。本地根据格式、采样率、位深和码率判断，在线播放依据响应格式与估算码率显示。元数据不足时留空。全景声和母带仍为独立偏好。 |
| 歌词 | 保留原版 LML、LRC 优先顺序，支持翻译、罗马音、繁体转换和桌面歌词。等待点只在滚动列表上渲染，导出文件保留原时间轴。 |
| 数据 | 在「设置 → 本地音乐」导入旧版目录、LMD 或 JSON。先备份数据。旧版歌单保留兼容信息，本地文件仍指向原路径。 |
| 关于 | 独立展示应用与 Electron 版本、源码、反馈、使用指南、协议和致谢。更新检查仍依赖签名发布源。 |
| 播放 | Electron 使用浏览器音频和独立 GStreamer 进程，无需安装 Java。具体限制见[功能对照](parity.md)。 |

![关于页面](screenshots/about.png)

## LX 自定义音源

1. 在「设置 → 播放 → LX 自定义音源」选择「导入脚本」。仅使用可信、获授权的 UTF-8 `.js` 文件，最大 1 MiB。脚本在导入时会执行初始化，可访问外部服务。
2. 初始化成功后显示名称、版本和平台。一次保存一份脚本。替换失败会保留上一份。可以停用、重新启用或移除。停用和移除会影响后续的播放请求。
3. 支持 [LX 桌面端脚本协议](https://lxmusic.toside.cn/desktop/custom-source) 的 `inited`、`request`、`musicUrl` 及部分缓冲区工具。已映射网易云 wy、QQ 音乐 tx、酷狗 kg、酷我 kw 和咪咕 mg。按声明的音质匹配 128k、320k、flac、flac24bit。脚本无法解析时回退内置音源。下载、本地文件和视频继续走原有路径。
4. 脚本在隔离 Worker 中运行。匹配的在线歌曲名称、歌手、专辑、平台编号等会提供给脚本。网络接口限公网域名的 HTTPS 标准端口和 IPv4，支持 GET、HEAD、POST 和有限请求头。依赖 HTTP、私网、Node.js、专用加密辅助函数、更新接口或 `local` 扩展的脚本可能不兼容。仓库不附带第三方音源。
5. 脚本存放在用户数据目录的 `lx-source.json`，其中可能包含密钥。请勿随问题报告或公开备份分享。

## English

Place a matching file such as `Rain.ttml` next to `Rain.flac`. The first readable file wins in the order shown below. Embedded lyrics remain a fallback. Right-click the lyrics or use **Open lyrics file** on the empty lyrics screen for a temporary override during the current playback session.

| Formats | What the reader accepts |
| --- | --- |
| LML, LRC | Java word offsets, repeated timestamps, global offsets and enhanced LRC |
| TTML | Common absolute clocks, timed spans, line ends, inline translations and romanization |
| YRC, QRC, KRC, LRCX, MRC | Provider text and supported payloads, including KRC1, LRCX content responses, QRC XML or hex and MRC hex |
| LYS, ELRC, KSC, TRC | Word offsets, absolute inline timestamps, KSC groups or TRC durations |
| WEBVTT, SBV, SMI, SAMI, DFXP | WebVTT alias, SBV and SAMI cues and TTML-compatible DFXP |
| SRT, VTT, ASS, SSA | Cue boundaries, inline VTT timestamps and ASS karaoke tags. Additional SRT/VTT lines become secondary text |
| XML, JSON, TXT | TTML or QQ XML, NetEase or LX lyric fields and unsynchronized text |

Files are limited to 4,000,000 bytes. Text may be UTF-8, UTF-16 with a byte-order mark or GB18030. Add `Rain.trans.lrc` and `Rain.roma.lrc` for separate translations and romanization. Some proprietary binary wrappers, TTML layout, overlapping parts and frame clocks are unsupported. Downloads use LML or LRC.

Intro dots appear when the first cue starts at three seconds or later. Interlude dots appear for gaps of at least four seconds after a known line or word ending. Pausing freezes them, seeking recomputes their progress and reduced motion disables the pulse. Manual scrolling, word highlighting, translated lines and desktop lyrics remain available.

**Java migration.** Import an existing folder or LMD/JSON under **Settings → Local music** after making a backup. Paths remain unchanged. The Java edition supplied the light and dark LQ, MQ, HQ, SQ and HR artwork. Local badges use available audio properties. Online badges depend on the delivered format and estimated bitrate. The About page links to the original project, credits and license.

**LX playback.** Under **Settings → Playback**, import one trusted UTF-8 `.js` file up to 1 MiB. Initialization executes code and can contact external services. Failed replacement keeps the previous script. Disable, re-enable or remove the script for subsequent playback requests.

The [LX desktop interface](https://lxmusic.toside.cn/desktop/custom-source) subset covers `inited`, `request`, `musicUrl` and basic buffer helpers for wy, tx, kg, kw and mg. The player chooses among the declared 128k, 320k, flac and flac24bit tiers. Failed resolution falls back to built-in playback. Local tracks, videos and downloads keep their existing paths.

A sandboxed worker receives matching online track details and platform IDs. The request bridge supports GET, HEAD and POST to public IPv4 domains over standard HTTPS with limited headers. Scripts requiring HTTP, private hosts, Node.js, additional crypto helpers, update APIs or the LX `local` extension may be incompatible. Keep the profile’s `lx-source.json` private because scripts can contain credentials.
