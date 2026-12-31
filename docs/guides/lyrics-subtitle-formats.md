# 全球歌词与字幕格式指南

这份指南按用途、时间轴和存储方式整理公开标准、常见厂商格式与历史方言。需要查具体软件或陌生后缀时，请打开[字幕格式与扩展名检索表](subtitle-format-index.md)，可按 Ctrl+F 检索。索引含 407 个解析器条目和 101 种扩展名，另在本页补充音乐平台、音频标签、广播协议、容器轨道与研究标注。

**范围说明**　目前没有一份注册表能覆盖全球私有格式、未公开的服务端数据和每个历史版本。一个标准可有多种封装，同一个后缀也可能指完全不同的格式。索引中单列未定名样本和仅能按布局识别的 JSON，避免将样本编号计为独立标准。下列每组列出常见名称和交互时需要保留的信息，收录不代表轻音能直接播放或无损转换。

## 轻音现在能打开什么

原文、译文、罗马音或假名分开保存时，参阅[配套文件命名与同步实测](../reports/lyric-companion-sync.md)。其中列出 LDDC JSON v1、LDDC ASS、Advanced LRC 和单层 LAB 的识别方法与限制。有关对齐文件、Aegisub 续音和多语种标注，参阅[新增格式及实测](../reports/lyric-companion-sync.md#歌词标注与多语言复测)。

遇到歌词能打开却缺译文、逐字时间不对或同名文件未被选中的情况，可以查看[按入口排查的格式缺口和临时处理方法](../reports/lyric-format-audit.md)与[逐例回读表](../reports/data/lyric-formats-fixed.md)。

| 场景 | 可选文件 |
| --- | --- |
| 歌曲旁的歌词、手动加载歌词 | `.ttml .amll .lqe .yrc .qrc .krc .lrcx .mrc .lys .alrc .eslrc .spl .lyl .elrc .ksc .trc .dfxp .xml .json .lrc .srt .vtt .webvtt .sbv .smi .sami .ass .ssa .txt`<br>**处理范围**　优先逐字、逐行、纯文本，同档按列表顺序选择。通用 JSON/XML 需包含可识别的歌词结构 |
| 歌词制作与标注 | `.lab` 三列单层标签，支持 HTK 刻度或秒。LDDC 可用 `.json` 或 `.ass`，Advanced LRC 可用 `.alrc` 或 `.lrc`。Sonic Visualiser 独立时间点、文本和区间标注层用 `.svl` |
| 对齐工具导出 | `.json` 支持 SunoAPI 逐词时间、ElevenLabs 字符计时及强制对齐、aeneas 分层同步映射。只读取时间和文本，不要求提供音频 |
| 卡拉 OK 与乐谱歌词 | `.mid .midi .kar .txt .jsonl .cho .chordpro .chopro .musicxml .mxl .mei .ly .abc .cdg .zip`<br>**处理范围**　读取常见歌词事件、音节或谱面文字。CD+G 与单份 CDG 压缩包按音频时钟绘制图形 |
| 遗留歌词文件 | `.lml`<br>**处理范围**　兼容旧文件的只读后备入口 |
| 视频页「播放工具 → 字幕」 | SRT、VTT、ASS、SSA、TTML、SAMI、SBV、逐字歌词、表格、时间线、转录标注和其他文本方言<br>**处理范围**　双轨叠加、单句校对、偏移与漂移修正、另存 SRT / WebVTT / LRC。ASS 等按文本级呈现 |
| 扩展引擎 | 检索表中的 101 个后缀均可选择，另有 SUP、IDX + SUB、MKV、MP4 等<br>**处理范围**　自动判断内容，位图转为定时 PNG。后缀可选不保证每种内容可读，详见[逐格式实测表](../parity/caption-compatibility.md) |
| 音频内嵌歌词 | 由标签读取器返回的歌词<br>**处理范围**　比较内嵌与同名歌词的时间精度，同一档优先同名文件。都不可用时可选择联网匹配 |
| 其他同名歌词 | `.lrcn .lrc2 .elyr .sxf .jams .kra .kok .jb .chart .vl .emk .kleproj`<br>**处理范围**　可读音节、标注或节奏事件。Kengwang ALRC 与 LRC A2 共用 `.alrc`，按内容识别 |
| 手动选择的工程与歌本 | [PK2 与 RLF](../reports/lyric-projects.md)、[其他工程、乐谱、投影文件和歌库](../reports/lyric-import-verification.md)<br>**处理范围**　通过播放页歌词菜单的「打开歌词文件」加载。没有时间的歌本仅显示文字。多曲歌库需与当前曲名唯一匹配 |

把 `曲名.lrc2` 或 `曲名.elyr` 放在歌曲旁可自动匹配。RhythmicaLyrics 的带检查标记时间标签、SSP 和 CROW 歌词卡可按 TXT 打开。工程文件请手动选择，已测范围为 PowerKaraoke 的 PK2 第 11 版字符表和 RhythmicaLyrics 6.4 的 RLF 存储布局。仅读歌词和标注，不执行脚本。若工程版本不兼容，可改选原软件导出的定时文本。

NCN 请把同名 `.mid .cur .lyr` 放在一起。Vocal Rhythm 选择和 MIDI 同名的 TXT。Jamendo 逐词表选择 `曲名.csv`，把每行一个词的 `曲名.words.txt` 放在旁边。缺少配套文件、词数不符或歌库重名时，请改选该曲单独导出的歌词。StepMania 可用同名 `.sm`、`.ssc` 或颜色标签标明竖线代表换行。普通 LRC 保留竖线。

把字幕当歌词导入时主要保留文字和时间，字体、描边、图形和多层位置可能变化。导入步骤见[媒体功能使用说明](../architecture/media-implementation.md)，编码和限制见[歌词、音质与 LX 音源](lyrics-and-sources.md)。

<details>
<summary>排查文件识别与时间轴问题</summary>

| 处理阶段 | 实现 |
| --- | --- |
| 识别格式 | [后缀清单](../../src/shared/lyricFiles.ts)和[视频文件选择](../../src/main/index.ts) |
| 读取与解析 | [平台歌词读取](../../src/services/lyrics/lyricFormats.ts)和[歌词时间轴](../../src/core/lyrics.ts) |

</details>

### 卡拉 OK 编辑器导入

在播放页歌词菜单选择「打开歌词文件」。原工程与导出文件的可用内容不同，详见[逐项复测](../reports/rhythmica-projects.md)。

| 来源 | 选择文件 |
| --- | --- |
| EnCore! | 明文 ELYR<br>**能看到什么**　按音节同步，两种斜线均可标记新行。受保护的 Lyric 与 PRO+ 工程不适用 |
| PowerKaraoke | 选择导出的带时间 TXT 或 LRC<br>**能看到什么**　TXT 用空格或制表符分隔时间与歌词，行尾用字面量 `\n`。全整数时间列按毫秒处理，秒数请带小数点。只有起点时不推算最后一个词的终点 |
| JoyHack Rec | 2.x TXT<br>**能看到什么**　按每秒 60 帧读取词时及全局校正。完全未打时的行只显示文字 |
| RhythmicaLyrics | RLF、日文 LRC、RLDATA XML、带读音的 JSON 或 HTML<br>**能看到什么**　保留注音和词间停顿。支持带独立括号时间的重叠和声。HTML 仅显示文字和读音 |

## 收到文件时的快速判断

- 看到的特征 **`[01:23.45]` 后接文字**
  - 优先检查 LRC，有内联时间时再看增强方言
  - 常见误判 `[123][145]` 可能是 MPL2，数值单位不同
- 看到的特征 **`00:00:01,000 --> 00:00:03,000`**
  - 优先检查 SRT，通常带编号和空行
  - 常见误判 箭头在 WebVTT 也出现，继续检查文件头和小数点
- 看到的特征 **`WEBVTT`、`[Script Info]`、`<SAMI>`**
  - 优先检查 依次为 WebVTT、SSA/ASS、SAMI
  - 常见误判 扩展名被改为 TXT 后仍应按结构判断
- 看到的特征 **`<tt>`、`<transcript>`、`<timedtext>`、`<BDN>`**
  - 优先检查 依次核验命名空间、版本、时间单位和是否引用图片
  - 常见误判 XML 只描述语法，不决定是哪类字幕
- 看到的特征 **`.sub`**
  - 优先检查 先看是否有配对 IDX，再看有无帧号、时间或二进制包
  - 常见误判 VobSub、MicroDVD、SubViewer 可共用后缀
- 看到的特征 **`.stl`**
  - 优先检查 读取文件头和可打印文本比例
  - 常见误判 EBU 二进制、Spruce 文本、DVD Studio Pro 脚本和三维网格文件相互不同
- 看到的特征 **`.sup .cap .scc .txt .xml .json`**
  - 优先检查 向提供者确认导出工具、帧率、字符集和配套资源
  - 常见误判 直接改名可能使时间、颜色、说话人或字体信息消失
- 看到的特征 **无独立文件**
  - 优先检查 检查媒体轨、音频标签、流清单与画面本身
  - 常见误判 画面中已烧录的内容没有可直接抽出的独立文字轨

## 一、歌曲、逐字歌词与卡拉 OK

| 家族及名称 | 常见文件或字段 |
| --- | --- |
| 纯文本、分段歌单、和弦歌词 | TXT、UTF-8 文本、ChordPro `.cho .chopro .chordpro`<br>**时间和表现**　行、段落、和弦位置为主。无固定播放时刻，需另外对齐录音 |
| 普通 LRC、LRC v1、重复时间标签 | `.lrc`<br>**时间和表现**　行起点、歌名等元数据和总偏移。空行、同一行多个时间、秒的小数位需要保留 |
| Enhanced LRC、ELRC、ESLyric 等扩展 | `.lrc .elrc`<br>**时间和表现**　在一行中插入词或音节时标，需确认时标指向前一词的结束还是下一词的开始 |
| 多语 LRC、独立翻译与音译 | `.trans.lrc .roma.lrc` 等命名约定<br>**时间和表现**　同时刻多行或多个文件，需按语言和时间对齐，不能仅按行号压合 |
| 网易云 YRC、YRC 的译文或读音伴随字段、历史 K 歌词 | `.yrc`、YRC/KLYRIC、JSON<br>**时间和表现**　行、词的起点与时长，平台响应可能同时含普通 LRC 和多条副轨 |
| QQ 音乐 QRC | `.qrc`、LyricContent、XML<br>**时间和表现**　歌词文本后可带词组时间信息。文件封装和接口返回值有差异 |
| 酷狗 KRC | `.krc`、krc1<br>**时间和表现**　行内相对起点、持续时间和附加语言数据。已解出的文本与封装文件应分别识别 |
| 酷我 LRCX、平台歌词列表 | `.lrcx`、lrclist、JSON<br>**时间和表现**　包含文本与时间，部分客户端使用响应封装 |
| 咪咕 MRC 及相关文本 | `.mrc`、平台响应<br>**时间和表现**　逐字数据可能以文本或编码后的载荷出现，导入前按版本核验 |
| AMLL | `.amll .json .ttml`<br>**时间和表现**　[歌词行数组、翻译、音译、和声和对唱](lyrics-and-sources.md#amll-与-lyricify) |
| LRC A2、EsLyric、SPL | `.alrc .eslrc .spl`<br>**时间和表现**　行内时间标记 |
| Lyricify Lines、Quick Export | `.lyl .lqe`<br>**时间和表现**　逐行歌词或带多轨的快速导出 |
| Lyricify Syllable、LYS | `.lys`<br>**时间和表现**　音节位置、时长和声部标记，转为单轨时会丢失人声关系 |
| KSC、TRC | `.ksc .trc`<br>**时间和表现**　KSC 以行区间、文字组和时长列表组织，TRC 可附逐字时长。组合字符不能按字节切分 |
| Apple Music 歌词、AMLL 生态 TTML | `.ttml .xml`<br>**时间和表现**　行、词、音节、演唱者、背景人声、翻译和音译。某些扩展只在特定应用间互通 |
| 应用自定义 JSON 歌词 | JSON、JSONL、LX 字段、平台原始响应<br>**时间和表现**　时间可为浮点秒、整数毫秒或文本。保存原字段名、服务及版本 |
| ASS / SSA 卡拉 OK 特效 | `.ass .ssa`<br>**时间和表现**　卡拉 OK 标签可表示按音节着色和持续时间，变形、裁剪、矢量描绘需要相应渲染器 |
| MIDI 歌词、KAR | `.mid .midi .kar`<br>**时间和表现**　歌词或文本事件按音乐节拍定位，转绝对时间必须应用速度变化和时间基准 |
| CD+G、MP3+G、压缩歌包 | `.cdg` 搭配音频，常见同名 MP3 或 ZIP<br>**时间和表现**　图形指令随音频播放，保留配套文件。彩色描字无法直接作为可搜索文本 |
| UltraStar、Vocaluxe 等歌唱游戏谱面 | `.txt` 加音频、视频<br>**时间和表现**　节拍、音高、时长、歌词与对唱分部，移除音高会失去演唱评分依据 |
| MusicXML、MEI、LilyPond、ABC | `.musicxml .mxl .mei .ly .abc`<br>**时间和表现**　文字绑定音符或乐句。反复记号、多段歌词、延音和实际录音速度都影响对齐 |

厂商字段以样本及公开实现为线索。下列材料分别用于核对交付要求、实现方式和示例文件，逆向观察不代表正式规范。

| 用途 | 参考材料 |
| --- | --- |
| 交付要求 | [Apple Music 交付说明](https://help.apple.com/itc/musicspec/en.lproj/static.html) |
| 逐字与多轨 | [AMLL 歌词实现](https://github.com/amll-dev/applemusic-like-lyrics/tree/main/packages/lyric)与[AMLL 歌词库](https://github.com/amll-dev/amll-ttml-db) |
| 歌词工具 | [LDDC](https://github.com/chenmozhijin/LDDC)与[Lyricify 说明](https://github.com/Lyricify/Lyricify-Docs) |
| 卡拉 OK 和乐谱 | [UltraStar 歌曲文件说明](https://github.com/rakuri255/Ultrastar_txt_documentation)与[MusicXML 歌词元素](https://www.w3.org/2021/06/musicxml40/musicxml-reference/elements/lyric/) |

## 二、嵌入音频的歌词与同步文字

- 标签或存储方式 **ID3v2 USLT、SYLT，旧版本 ULT、SLT**
  - 常见宿主 MP3、带 ID3 块的音频
  - 应保留的区别 非同步与同步分开。同步帧还需读时间单位、语言、内容类型和描述
- 标签或存储方式 **Lyrics3 v1、Lyrics3 v2**
  - 常见宿主 历史 MP3 文件尾部
  - 应保留的区别 可能含时间标签，并可与 ID3 共存。读写前检查标签边界
- 标签或存储方式 **Vorbis Comment、FLAC 标签、OpusTags**
  - 常见宿主 FLAC、Ogg Vorbis、Opus
  - 应保留的区别 LYRICS、UNSYNCEDLYRICS、SYNCEDLYRICS 等命名受工具约定影响，值可能是纯文本或 LRC
- 标签或存储方式 **MP4 / iTunes 元数据**
  - 常见宿主 M4A、MP4 的 ©lyr 或自定义字段
  - 应保留的区别 文本元数据和独立定时字幕轨应分别列出
- 标签或存储方式 **APEv2、ASF / Windows Media**
  - 常见宿主 APE、WavPack、WMA 等
  - 应保留的区别 常见 Lyrics、WM/Lyrics 等，需保留实际键名、文字编码和语言
- 标签或存储方式 **音频或视频容器中的独立文字轨**
  - 常见宿主 MKV、MKA、MP4、MOV
  - 应保留的区别 可切换的轨道和随文件附着的标签要分开扫描

参见 [ID3v2.4 帧定义](https://github.com/id3/ID3v2.4/blob/master/id3v2.4.0-frames.txt)、[getID3 的 Lyrics3 解析实现](https://github.com/JamesHeinrich/getID3/blob/master/getid3/module.tag.lyrics3.php)及[跨格式歌词标签整理](https://github.com/Zeugma440/atldotnet/wiki/Focus-on-lyrics-metadata)。

## 三、通用字幕、网络平台与历史桌面格式

| 家族 | 常用标识 |
| --- | --- |
| SubRip、Unicode SubRip | SRT、WSRT<br>**关键差异**　起止时间加文本。少量样式标签由播放器选择性解释 |
| WebVTT | VTT、WEBVTT<br>**关键差异**　语音标签、注释、区域、对齐、行内时间、样式。亦可承载章节和元数据 |
| SubStation Alpha、Advanced SubStation Alpha | SSA v4、ASS v4+、v4++<br>**关键差异**　样式、层级、边距、定位、覆盖指令和字体。跨引擎不要假定像素一致 |
| SAMI、SAMI Modern、SAMI YouTube、AVDicPlayer | SMI、SAMI<br>**关键差异**　SYNC 时刻和分语言类名，结束时刻可能需由下一条或空白事件推导 |
| MicroDVD、MPL、MPL2、MPSub | SUB、TXT、MPSUB<br>**关键差异**　帧号、十分之一秒或相对时间等多种约定，先判语法再换算 |
| SubViewer 1.0、2.0、SubViewer 方言 | SUB、SBV<br>**关键差异**　文字与成对时间，换行标记和头部元数据因实现而异 |
| YouTube SBV、SubViewer、在线定时文本 | SBV、XML、SRV1/2/3、JSON3<br>**关键差异**　上传文件、接口响应与播放器内部格式分别管理。内部格式可能随服务变化 |
| RealText、QuickTime Text、SMIL | RT、QT、TXT、SMI、SMIL<br>**关键差异**　媒体或片段可通过外部资源关联，时间容器可能顺序或并行 |
| JACOsub、AQTitle、PJS、VPlayer、SubViewer、SubStation 旧方言 | JSS、AQT、PJS、TXT、SUB<br>**关键差异**　旧播放器脚本、帧号、时间表达式和转义规则不同 |
| TMPlayer、MPlayer2、DVDSubtitle、SubSonic、SubCreator、SonicDVD、PowerDivX、DKS、LRC、PhoenixSub | TXT、SUB、DKS、LRC 等<br>**关键差异**　旧式文本行、区间或帧时标。不同程序可能使用完全相同后缀 |
| USF、XSub、OGM 文本 | USF/XML、DivX 位图、Ogg/OGM 轨<br>**关键差异**　XML 样式文本、图形与容器内事件需要不同解码路径 |
| 平台转录和直播 | TED、Captionate、Audacity Labels、带时间的 CSV / TSV / JSON<br>**关键差异**　平台可能保存说话人、置信度和增量修正。直播临时结果需要按事件标识更新 |

- **文件格式**　核对[美国国会图书馆 SubRip 资料](https://wwws.loc.gov/preservation/digital/formats/fdd/fdd000569.shtml)与 [WebVTT](https://www.w3.org/TR/webvtt/)。
- **渲染与解复用**　参考 [libass](https://github.com/libass/libass) 和 [FFmpeg 格式手册](https://ffmpeg.org/ffmpeg-formats.html)。
- **平台交付**　[YouTube 接收格式](https://support.google.com/youtube/answer/2734698?hl=en-GB)说明允许上传的文件种类。播放端实际返回什么格式，需要另查原始响应。

## 四、TTML、广播、影院与专业制播

| 制作或分发家族 | 形式 |
| --- | --- |
| W3C TTML1、TTML2、早期 DFXP / Timed Text 草案 | TTML、DFXP、XML<br>**工程要点**　命名空间、继承样式、区域、相对时间、帧率、tickRate 和时间基准都影响渲染 |
| IMSC 1、1.1、1.2 | TTML 的文字、图像等配置<br>**工程要点**　确认具体版本和配置。图像配置要求保留图片及定位，文字配置另有布局约束 |
| EBU-TT Part 1、EBU-TT-D、EBU-TT Live | XML、TTML、直播文档序列<br>**工程要点**　制作交换、分发和直播有不同约束。直播要处理序列、替换和时钟 |
| SMPTE-TT、SMPTE ST 2052 系列 | TTML 扩展<br>**工程要点**　广播字幕迁移时可能有图像或兼容载荷，转换应记录未支持的扩展 |
| iTunes Timed Text、平台 TTML 交付配置 | ITT、TTML、DFXP、XML<br>**工程要点**　iTunes 视频交付和 Apple Music 逐字歌词用途不同。片头时码、强制显示与语言要按交付要求检查 |
| 电影 DCP Interop、SMPTE DCP Timed Text | CineCanvas / DCSubtitle XML、MXF、字体及图像资源<br>**工程要点**　以卷、剪辑速率和包内资源定位。单独取出一份 XML 可能无法复原完整字幕 |
| EBU STL | 二进制 STL<br>**工程要点**　全局头、文本块、字符集、时码与显示控制。与后缀相同的光盘制作脚本区分 |
| CEA/EIA-608、CEA-708 | 模拟行 21 数据、数字字幕包、视频内嵌数据<br>**工程要点**　区分频道与服务。滚动、弹出、窗口和控制码依赖历史状态，随机跳转需要重新建立状态 |
| Scenarist Closed Captions、MacCaption | SCC、MCC<br>**工程要点**　字幕数据和时码交换。区分实际帧率与丢帧时码编号，保留频道和非显示命令 |
| 广播 VANC、字幕分发包、原始字幕流 | CDP、SMPTE ST 334、CCD、BIN、RCWT 等<br>**工程要点**　数据包和采集封装需结合视频制式与时间来源处理 |
| ATSC 3.0 字幕 | A/343 约束的定时文本<br>**工程要点**　信息服务与分发包关联，需要检查分段边界和可访问性标识 |
| 欧洲及其他地区图文电视 | Teletext、DVB Teletext、OP-47、TTI 等<br>**工程要点**　页码、子页、国家字符表、颜色、隐藏文字和字幕页标识 |
| DVB Subtitling | DVB 传输流中的图形字幕<br>**工程要点**　页面、区域、颜色表和对象共同决定最终画面，独立片段可能缺少前置状态 |
| 日本数字广播、巴西等地区的相关制式 | ARIB STD-B24、ISDB 系列、ABNT NBR 15606 相关字幕规范<br>**工程要点**　文字集、外字、竖排、注音和定位需按地区实现，不能仅当普通 UTF-8 解码 |
| 历史专业字幕机 | PAC、FPC、Cavena 890、Cheetah、CAP、CHK、SPT、TSB4、EZTitles、Ayato、Ultech<br>**工程要点**　多为工具专有文件，读取前核对版本、国家字表、帧率和二进制标识。详见[具名与二进制条目](subtitle-format-index.md) |

| 规范类别 | 参考材料 |
| --- | --- |
| 定时文本 | [TTML2](https://www.w3.org/TR/ttml2/) 与 [IMSC 1.2](https://www.w3.org/TR/ttml-imsc1.2/) |
| 广播与电视 | [EBU-TT-D](https://tech.ebu.ch/docs/tech/tech3360.pdf) 与 [ATSC A/343](https://www.atsc.org/wp-content/uploads/2025/08/A343-2025-07-Captions-and-Subtitles.pdf) |
| 广播字幕 | [ETSI EN 300 743](https://www.etsi.org/deliver/etsi_EN/300700_300799/300743/01.06.01_60/en_300743v010601p.pdf) 与 [ARIB STD-B24](https://www.arib.or.jp/english/html/overview/doc/6-STD-B24v5_1-1p3-E2.pdf) |
| 影院发行 | [数字影院分发包](https://wwws.loc.gov/preservation/digital/formats/fdd/fdd000200.shtml) |

## 五、光盘、图形字幕与后期制作

| 家族 | 常见文件 |
| --- | --- |
| DVD-Video SPU、VobSub | VOB、IFO、SUB + IDX<br>**需要一起保存**　字幕包、索引、调色板、语言、强制显示和时间偏移。SUB 文件单独存在时可能无法完整还原 |
| Blu-ray PGS、HD-DVD 图形字幕 | SUP、M2TS 中的图形轨<br>**需要一起保存**　图像对象、调色板、窗口、画布尺寸与显示事件。SUP 需识别实际载荷 |
| BDN XML、Scenarist 图形脚本、DVD Author | XML、SST、SON、SPU、PNG、BMP、TIFF<br>**需要一起保存**　图像序列、引用路径、帧率、画布坐标与时间清单 |
| Spruce、DVD Studio Pro、Adobe Encore、Sonic DVD Producer、DOST | STL、TXT、DOST 等<br>**需要一起保存**　文本方言、分隔符、行号、帧时间、换行和调色板。检查制式与首帧时码 |
| Final Cut Pro 7、Final Cut Pro X、Premiere、After Effects | XML、FCPXML、CSV、TXT 等<br>**需要一起保存**　时间线速率、片段起点、标题模板和时间变换。标题对象可能没有字幕语义 |
| DaVinci Resolve、Avid、剪辑标记交换 | EDL、CSV、STL、标记文本<br>**需要一起保存**　区分源素材时间和成片时间，单点标记可能没有结束时间 |
| 画内硬字幕 | 已合成的视频像素<br>**需要一起保存**　只能从画面检测、OCR 或人工重录。应保留原视频以及待复核的识别结果 |

参考 [VobSub 文件说明](https://www.loc.gov/preservation/digital/formats/fdd/fdd000571.shtml)与 [Matroska 字幕封装说明](https://www.matroska.org/technical/subtitles.html)。具体工具的文本变体可在[扩展名索引](subtitle-format-index.md)按名称对照。

## 六、嵌入轨、流媒体和实时传输

- **MP4、MOV、3GP、分片 MP4**
  - 常见轨道、样本项或信令 tx3g、旧 QuickTime text、wvtt、stpp、c608、c708
  - 解复用后仍需处理 样本时长、轨道时间基准、样式描述、初始化段与编辑列表。stpp 仍需识别具体 XML 配置
- **Matroska、WebM**
  - 常见轨道、样本项或信令 S_TEXT/UTF8、S_TEXT/ASS、S_TEXT/SSA、S_TEXT/WEBVTT、S_VOBSUB、S_HDMV/PGS、S_DVBSUB
  - 解复用后仍需处理 先确认容器子集允许的编码，提取轨道私有数据、附件字体、语言及默认/强制标识
- **MPEG-TS、广播录制**
  - 常见轨道、样本项或信令 DVB、图文电视、内嵌 608/708、PGS 等
  - 解复用后仍需处理 识别服务、PID、节目切换、时间戳回绕与不连续点
- **HLS**
  - 常见轨道、样本项或信令 M3U8 中的 SUBTITLES、CLOSED-CAPTIONS，WebVTT 分段、视频内字幕
  - 解复用后仍需处理 依据清单选择语言，应用时间映射。跨段延续的同一句要避免重复
- **MPEG-DASH、CMAF**
  - 常见轨道、样本项或信令 MPD、初始化段、分片中的 TTML / WebVTT 等
  - 解复用后仍需处理 时间线、片段偏移、表示切换与多周期拼接。不要将 MPD 当字幕正文读取
- **实时会议、ASR 与直播推送**
  - 常见轨道、样本项或信令 平台事件、WebSocket JSON、增量转录或 TTML 序列
  - 解复用后仍需处理 分离暂定与最终文本。处理修订、乱序和断线重放，保留说话人标识

可核对 [Matroska 编码映射](https://www.matroska.org/technical/codec_specs.html)及 [HLS 字幕与媒体清单](https://www.rfc-editor.org/rfc/rfc8216.html)。MKV、MP4、TS 说明媒体装在哪，HLS 和 DASH 说明如何分发，解码能力由实际轨道决定。

## 七、语音研究、翻译与辅助交换

| 类别 | 常见格式 | 转成字幕前的工作 |
| --- | --- | --- |
| 语音转录与对齐 | Whisper 等工具的 TXT、VTT、SRT、TSV、JSON，CTM、STM、RTTM | 区分词时间、语段、说话人轮次和置信度。RTTM 可能只有说话区间 |
| 多层语言学标注 | Praat TextGrid、ELAN EAF、EXMARaLDA EXB、Transcriber TRS、CHAT / CHA、TEI XML | 选择要展示的层，保留点、区间、说话人重叠及引用关系 |
| 本地化和交付 | XLIFF、TMX、PO、双语 CSV、XLSX、JSON | 译文与原文靠稳定标识关联。翻译记忆通常缺少完整媒体时间 |
| 章节与提示点 | CUE、Matroska Chapters XML、OGM Chapters、ID3 CHAP/CTOC、WebVTT Chapters | 章节或分轨只有起点时，需要下一点或媒体总时长确定区间 |

[Praat TextGrid](https://www.fon.hum.uva.nl/praat/manual/TextGrid_file_formats.html)展示了点和区间的区别。SDH、CC、强制字幕、解说、翻译、罗马音和双语描述轨道用途。同一种用途可由不同格式承载。

## 八、转换与播放器实现建议

| 任务 | 建议 | 转换损失或前置条件 |
| --- | --- | --- |
| 轻音听歌 | 逐字、对唱和副轨保留来源文件，另存一份普通 LRC 兼容旧播放器 | 普通 LRC 难以表达词尾、重叠和声部，不能用兼容副本覆盖原件 |
| 轻音看视频 | 优先尝试独立 UTF-8 SRT 或 VTT，先校准偏移 | 完整 ASS 特效、电视控制码和图形需要另行处理 |
| 网站及多语交付 | WebVTT 或交付方要求的 TTML 配置 | 核对浏览器、语言方向、样式与片段时间。验收需看最终渲染 |
| 电视或影院归档 | 保存原母版、附加字体、位图、清单和时码参数 | 导出可检索文本作为附属产物，图像字幕的 OCR 要人工校对 |
| 缺时间、逐渐漂移或换片源 | 先查帧率与剪辑版本，再做常量偏移或双点校准 | 恒定偏差可平移，线性漂移可用两个同步点求比例，中间有删剪则需分段校准 |

实现时建议保留原始字节、文件哈希、语言、时间单位、有理帧率、起止时刻、样式与区域、文字或位图、说话人、读音、翻译、默认和强制标志。保留原始时基到最终输出，避免多次四舍五入。帧计数转秒时用实际帧率，丢帧时码应先还原连续帧号。

新增格式的回归样本至少包括空白、零时间、重复时间、重叠、多语言、组合字符、表情、阿拉伯文、长行、损坏数据和超过一小时的节目。对压缩包、图片和 XML 设大小与深度限制，禁止外部实体、越目录资源和未经确认的远程引用。转换前明确列出会丢失的字段，导出到新文件并回读检查。
