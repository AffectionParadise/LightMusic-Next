# 轻音歌词格式缺口与实测样本

2026-12-20 · Windows · Node.js 26.15.0

后续补充见[歌词格式与副轨同步实测](lyric-companion-sync.md)，含四类格式、配套命名、多个内嵌标签及常规播放页和桌面注音的验证。下文统计保留原审计批次的范围。

比较[排查时逐例回读表](data/lyric-formats.md)和[修复后复测](#修复后复测)，确认哪些文件已能正常读取。复现时使用同一批[合成样本](../../tests/fixtures/lyric-format-cases.mjs)与[复测脚本](../../scripts/audit-lyric-formats.mjs)。

**优先处理能打开却显示错误的文件。** 同一份酷狗逐字歌词用 `.krc` 保存能读到译文，改成 `.lrc` 后逐字仍在，译文却消失。QQ 三轨 JSON 的 Base64 字符串会进入正文。遇到这两类问题，单看“加载成功”或行数都会漏报。

## 范围和结果

本轮检查歌曲的手动选择、同名自动匹配、无文件名载荷、音频标签和公开音源原格式回读。终点是 [parseLyric](../../src/core/lyrics.ts) 返回的正文、时间和声部。扩展引擎已安装。没有逐一测试桌面歌词、迷你窗口的像素表现、编辑导出和各客户端私有缓存。

| 入口 | 样本 | 符合预期 | 差异 |
| --- | ---: | ---: | --- |
| 手动打开 | 159 | 99 | 42 组字段有差异，11 组拒读，7 组无选择入口 |
| 同名自动选取，含 13 组伴随文件 | 172 | 109 | 46 组字段有差异，17 组未命中 |
| 无文件名载荷 | 79 | 50 | 22 组字段有差异，7 组拒读 |
| 内嵌标签 | 23 | 12 | 8 组无候选，3 组字段有差异 |
| 字幕语料经歌曲入口 | 349 | 237 | 66 份正文或行数差异，14 份行首偏差，31 份行尾缺失或偏差，1 份拒读 |
| 另行生成的广播样本 | 5 | 5 | 仅比对两句正文 |

前三行复用 **172 组样本**，共 73 组至少有一个入口与预期不符。按组计数，同一方言的不同特征会分开测试。包含 4 个应拒绝的对照组。单元格中的“行首”比较整组时间序列，额外行也会引起差异。多个译文选哪一种、同刻双行是否为翻译等需要用户偏好。`.lml` 只读后备也是有意限制。因此不能把差异数直接当作未支持的格式种数或故障率。

- [文件选择](../../src/main/index.ts)合并 `songFileExtensions` 和 `readableLyrics`，共 147 种后缀。[播放时同名查找](../../src/services/lyrics/localLyrics.ts)的主列表有 140 种，另认 `.amll.json`、`.amll.ttml` 和后备 `.lml`。[下载格式表](../../src/shared/lyricFiles.ts)的 29 种后缀都有正向样本。
- 只有手动列表包含 `c dat dv htm html ini xmp`。保留对配置、脚本和网页的自动查找限制。[曲库扫描](../../src/services/workers/scan.ts)标记同名歌词时漏掉播放入口可选的 `mid midi kar abc ly mxl cdg zip`，也未按双后缀识别 AMLL。此处按代码比对，未操作用户曲库。
- 手动列同时检查后缀白名单和真实 `readLyrics`，没有自动点击系统文件选择器。同名列实际写临时文件后调用 `sidecar`。无后缀列走 [sourceLyrics](../../src/services/lyrics/sourceLyrics.ts)，不传类型，也不运行站点预处理。公开音源另测。

## 第一批建议修复

- 缺口 **LRCLIB 与 Lyricsfile**
  - 可观察的失败 `syncedLyrics`、`plainLyrics` 已能读。若同时有更精确的 `lyricsfile` 字段，仍只读出逐行。`.lyricsfile.yaml` 没有入口
  - 修复与验收重点 按 [Lyricsfile 1.0 草案](https://github.com/tranxuanthang/lyricsfile/blob/main/SPECIFICATION.md)保留 `start_ms/end_ms`、词和重叠行。不要把所有 YAML 自动当歌词
- 缺口 **QQ、酷狗、汽水接口外层**
  - 可观察的失败 QQ 的 `lyric/trans/roma` 编码原文冒充歌词，酷狗 `content`、汽水 `lyric.content` 拒读。网易云顶层 `yrc/ytlrc/yromalrc` 及嵌套 `data.yrc` 通过
  - 修复与验收重点 对照 [QQ](../../src/services/sources/qq/lyrics.ts)、[酷狗](../../src/services/sources/kg/lyrics.ts)、[汽水](../../src/services/sources/qs/lyrics.ts)的现有字段提取逻辑。只在匹配结构后解包，复用大小、文本质量与错误页检查。禁止跟随文件内的远端链接
- 缺口 **Spotify 与 Musixmatch**
  - 可观察的失败 Spotify 逐行和无同步、Musixmatch 的 `lyrics_body`、`subtitle_body` 与消息外层样本通过。`richsync_body` 和独立 RichSync 数组不保真，Spotify 音节级计时仍待原始样本
  - 修复与验收重点 [Lyricify 解析范围](https://github.com/WXRIW/Lyricify-Lyrics-Helper)、[Spotify 公开结构样本](https://gist.github.com/roderickvd/ad84e5cd28cc5d036307090a7c4624ae)、[RichSync 字段示例](https://github.com/sydlexius/canticle/issues/613)。前者用毫秒，后者行首和词偏移按秒。仅查离线数据结构，未登录服务
- 缺口 **同后缀异构**
  - 可观察的失败 酷我 LRCX 通过。[LyricsX](https://github.com/ddddxxx/LyricsKit#lrcx-file) 的 `[tr:en]`、`[tt]`、`[fu]`、`[ro]` 被当作额外正文。[wshowlyrics](https://github.com/wshowlyrics/wshowlyrics) 多方括号词首及花括号注音也有差异
  - 修复与验收重点 先识别附件标记，再区分酷我、EsLyric 和重复行首。用两次重复演唱、日语注音和两种译文交叉验收
- 缺口 **歌词行尾**
  - 可观察的失败 [QRC、YRC](https://github.com/Lyricify/Lyricify-Docs/blob/main/src/content/docs/lyrics/guide.md)、KRC、MRC 的 `[1000,1500]` 行在 2 秒唱完最后一个字，显式行尾 2.5 秒丢失
  - 修复与验收重点 [平台归一化](../../src/services/lyrics/lyricFormats.ts)与 [YRC 转换](../../src/core/neteaseLyrics.ts)要独立保留行尾、词尾和下一行起点，尤其是间奏与叠唱
- 缺口 **转码与时间识别**
  - 可观察的失败 UTF-8、带 BOM 的 UTF-16 双端序、GB18030 通过。无 BOM UTF-16LE、带 BOM UTF-32LE 拒读。Big5、Shift_JIS、EUC-KR、Windows-1251/1252 样本保留时标却出现乱码
  - 修复与验收重点 比较[视频字幕编码入口](../../src/services/lyrics/captionFile.ts)。用户显式选择编码优先。短文本无法可靠判断编码时保留预览与重选机会

### 现在就能用的处理办法

1. 手动加载可走播放页歌词菜单的「打开歌词文件」。旧版本若打不开 LRCLIB 原包，可提取 `syncedLyrics` 字符串的实际内容，按 UTF-8 另存为同名 `.lrc`。仅有纯词时用 `plainLyrics` 另存 `.txt`。保留原包以便日后取回逐字信息。
2. 原文、译文和读音分开保存时，优先使用 `歌名.lrc`、`歌名.trans.lrc`、`歌名.roma.lrc`、`歌名.kana.lrc`。`.en.lrc`、`.zh-Hans.lrc`、`.tlyric.lrc`、`.romalrc.lrc` 本轮未自动关联。不要把正文和伴随文件同时改成相同文件名。
3. 出现乱码时用源编码打开，确认字符正确后另存 UTF-8。带小时的 LRC 可把 `[01:00:01.000]` 写成 `[60:01.000]`。小数用点，偏移放在第一句前，例如 `[offset:250]`。保留原始多轨文件，普通 LRC 无法完整还原声部。

## 已能读取的格式还缺什么

| 家族 | 已核对 |
| --- | --- |
| LRC 及扩展 | 普通、重复行首、增强词首、角标词尾、EsLyric、LRC A2、SPL、超过 59 分钟、波斯文零宽不连字通过<br>**仍需适配或明确选择**　小时行首、逗号小数、文件末尾偏移、冒号后空格的偏移有偏差。[AirLyrics](https://github.com/AirLyrics/AirLyrics/blob/main/docs/LYRICS_FORMAT.md) 的斜线和同刻双行没有转成独立译轨。相同时间也可能是合唱 |
| KRC、QRC 与 KSC | KRC 语言轨、QRC 单层 XML、普通 KSC 和 TRC 文件通过<br>**仍需适配或明确选择**　KRC 置于 `.lrc` 丢语言轨。多个 `LyricContent` 只取首个，需凭轨道信息选择。KSC 的组合重音字符按码点切分后丢词时。无文件名 TRC 和 KSC 会混入标记 |
| Lyricify 与 AMLL | LYL、LYS、LQE、AMLL 双后缀、对唱和背景人声通过<br>**仍需适配或明确选择**　[AMLL TTML](https://github.com/amll-dev/amll-ttml-db/blob/main/instructions/ttml-specification-en.md) 同句多个翻译只保留一份。日语假名 ruby 通过，拼音 ruby 未保留。缺少按语言选主副轨的模型 |
| TTML 时钟 | 绝对音节、帧和 tick 通过<br>**仍需适配或明确选择**　[TTML2](https://www.w3.org/TR/ttml2/) 父容器起点 5 秒、子段起点 1 秒应落在 6 秒，当前只取 1 秒。顺序容器 `seq`、父段相对音节也不保真。非 `tt:` 前缀在文件入口可回退，无后缀路径失败。不能全局改成相对时钟，否则会破坏音乐 TTML |
| 网络字幕和转写 | BCC、[Podcast 分段](https://github.com/Podcastindex-org/podcast-namespace/blob/main/docs/examples/transcripts/transcripts.md)、秒或毫秒数组、JSONL 单条可从文件读取<br>**仍需适配或明确选择**　相同数据无后缀时失败或当作文本。YouTube SRV3、JSON3 的片段偏移和 Whisper 句内词时丢失，WhisperX 仅 `word_segments` 拒读 |
| 视频歌词 | SRT 双行译文、WebVTT 行内时标、ASS 的 `\k` 与 `\kf`、SSA、SAMI、SBV 基本样本通过<br>**仍需适配或明确选择**　SRT 同一种语言的第二行也会被移到译轨。WebVTT 的 `rt` 读音混入原词。ASS 的 `\kt` 独立起点丢失。这里检查的是文字转换，未评价视频的 ASS 图形渲染 |
| 乐谱和歌唱游戏 | UltraStar 歌词、P2、G 音符，SMF 0/1、KAR、MusicXML partwise、单主谱 MXL、ABC、MEI、LilyPond、单 CDG 识别通过<br>**仍需适配或明确选择**　[MusicXML timewise](https://www.w3.org/2021/06/musicxml40/musicxml-reference/elements/score-timewise/) 拒读，多段歌词仅取第一段。[MXL](https://www.w3.org/2021/06/musicxml40/tutorial/compressed-mxl-files/) 额外 XML 触发拒读。SMF 2 独立序列及 [SingStar XML](https://github.com/performous/performous/wiki/SingStar-XML-format) 拒读。`.rmi` 无入口。多 CDG 包保持拒绝，直到能明确选择配套文件 |
| 和弦及投影歌本 | `.cho .chopro .chordpro` 读出无时间正文<br>**仍需适配或明确选择**　[ChordPro](https://www.chordpro.org/chordpro/chordpro-introduction/) 常用别名 `.crd .chord .pro` 无入口，改成 `.txt` 会保留控制符。[OpenLyrics](https://github.com/openlyrics/openlyrics/blob/master/docs/source/dataformat.rst) 和 [OpenSong](https://opensong.org/development/file-formats/) XML 已读出最小样本正文。分节、反复顺序和语言仍待专门验证 |

### 内嵌歌词

用最小 MP3、FLAC、M4A、WAV 测试文件走 `music-metadata → embeddedLyrics → resolveLyrics`，关闭联网。仅测试容器和标签，不具备完整播放或发行件验证含义。参见[跨容器标签对照](https://github.com/Zeugma440/atldotnet/wiki/Focus-on-lyrics-metadata)与[项目标签选择逻辑](../../src/services/lyrics/embeddedLyrics.ts)。

- 标准 USLT、SYLT 毫秒及 MPEG 帧、换行、WAV ID3、M4A `©lyr`、FLAC `LYRICS` 与 `UNSYNCEDLYRICS` 均有成功对照。
- ID3v2.2 的 ULT、SLT，TXXX 自定义 LYRICS，Lyrics3 v1/v2，FLAC 的 `SYNCEDLYRICS`、`LYRICS-eng`、`LYRICS:eng` 在 `common.lyrics` 均为零条。优先排查标签映射和旧标签边界。自定义键的语义依赖写入软件。
- 另有三组在拿到标签以后出现偏差。无空格和换行的 SYLT 音节被当作多行，FLAC 内 LRC 偏移未保留，FLAC 内 TRC 没有还原逐字。需要保留原始文本与时间单位，避免对全部无空格文本强制拼行。

### 字幕回读的 112 份偏差

[视频字幕兼容报告](../parity/caption-compatibility.md)使用视频页校时选项。本次经歌曲入口读同一套五句样本，行首、行尾各容差 55 毫秒，先比正文、再比行首、最后比行尾。[逐项名单](data/lyric-formats.md)按首个不符项分组。

- 并行更新前有 241 份通过。更新后 OpenLyrics 和 OpenSong 歌本可读，但 `FilmEditXml.xml`、`UnknownSubtitle13.xml` 新增正文差异，`ESubXf.xml`、`SubtitleEditorProject.xml` 新增行首偏差。建议保留这四份对照，检查无时标文本回退是否抢先于字幕引擎命中。
- `SamiAvDicPlayer.smi` 写入的是 AVDicPlayer 专用元素，歌曲分支只分割 `<sync`，该样本直接拒读。
- `YouTubeTranscript.txt` 把时刻和正文放在上下两行。普通文本回退会让时刻成为正文。`WhisperRaw2.txt`、`AvidLocationMarkers.txt` 等也落入正文或行数不符组。
- `PhoenixSubtitle.pjs` 的样本使用帧号。`UtxFrames.utx` 需要 24 fps。`LrcNoEndTime.lrc` 本身没有行尾。需区分时间单位误判、输入没有终点和转换丢失终点，不能把全部 112 份都计为缺少解析器。
- 通用生成器另有 31 个名称无五句样本。其中 EBU、DVB 图文、MCC、两种 SCC 有独立广播正文测试，均通过。其余包括 KaraokeCdgCreatorText、JsonArchtime 和图像类格式，仍缺对照。

## 联网抽样

两轮调用[音源原格式回读](../../tests/live/lyric-formats-live.mjs)，均为 12 个来源中 11 个有结果。每源取首份可用样本，比对在线解析和保留原格式及副轨后的回读。样本随推荐和检索返回变化。下表使用第二轮。QI 的 62 行是纯文本，不能计为同步歌词。BI 两轮均无歌词，无法据此判断格式支持。

| 来源及格式 | 解析行数 | 逐字词项数 |
| --- | ---: | ---: |
| QQ QRC | 71 | 632 |
| NC YRC | 42 | 479 |
| KG KRC | 84 | 607 |
| QS KRC | 37 | 319 |
| KW LRCX | 71 | 632 |
| HF LRCX | 67 | 603 |
| GG LRCX | 43 | 356 |
| MG MRC | 77 | 591 |
| ME LRC | 301 | 0 |
| LZ JSON | 30 | 0 |
| QI TXT | 62 | 0 |

另查两个公开语料来源，仅保留编号和统计。

- [AMLL 公开库](https://github.com/amll-dev/amll-ttml-db)的 `ncm-lyrics` 下，编号 0、101126、101818、108406、108463、108468、108485、108503 的 TTML 共 437 个正文段，解出 437 行带时钟正文，426 行含词时。108485 唯一译文挂在和声上，已核实背景声部保留了该译文。行数相同无法证明每个词都准确。
- [LRCLIB](https://lrclib.net/docs) 的 `GET /api/get/{id}`，编号 1 到 5，第一轮整包读取失败，提取 `syncedLyrics` 即可读取。工作区并行更新后再次实测，整包与提取字段均得到 60、59、68、68、70 行同步正文。表内采用后一次结果。

## 还需要收集的原始样本

下列条目来自公开文档、实现和项目入口核对。没有真实文件的条目不计入实测。优先收集制作者可分享的最短导出文件、软件版本、编码、对应一句的正确起止点及声部。保留同一内容的普通 LRC 或纯文本作对照。

| 类别 | 仍需样本 |
| --- | --- |
| 旧播放器 | [Happy Lyrics](https://zhangliangming.github.io/) 的 `.hrc` 和 `.lrcwy`<br>**先核对什么**　HRC 已按明文记法验证无选择入口，仍缺原生文件。LRCWY 要区分接口导出中的普通、动态与翻译轨 |
| 客户端变体 | [Soda JSON](https://github.com/HChenX/SuperLyric/releases)、[酷我 KDTX](https://github.com/2979208016/AstraGalaxy)、不同客户端导出的 QRC、KRC、LRCX、MRC<br>**先核对什么**　名称只作线索。确认是否为独立语法、现有格式别名或应用专用封装。仅用公开明文、受支持的导出或已获授权的样本 |
| 卡拉 OK 工程 | [Karaoke Builder Studio KBP](https://github.com/ItMightBeKaraoke/kbputils)、[KaraFun KFN](https://github.com/mazsibazsi/kfn-rs)、[Karaoke Mugen](https://github.com/karamoe/karaokebase) 的 `.kara.json`<br>**先核对什么**　先区分含词工程和引用独立 ASS 的清单。只测试本地配套资源，图形高亮另计 |
| 歌声合成与乐谱工程 | [UtaFormatix 格式清单](https://github.com/sdercolin/utaformatix3)的 VSQ、VSQX、VPR、UST、[USTX](https://github.com/openutau/OpenUtau/wiki/USTX-file-format)、CCS、SVP、S5P、DV、PPSF、TSSLN、UFData，以及 [MSCX、MSCZ](https://github.com/shoogle/mscore-utils)<br>**先核对什么**　从速度图和音符位置还原字音。不能凭 `.mid`、`.dv` 或 `.xml` 已可选就判定支持对应工程 |
| 内嵌与配套 | OpusTags、Ogg/Vorbis、APEv2、ASF、MP4 自定义字段、多语言 ID3、容器独立文字轨、外置语言标记及设备导出编码<br>**先核对什么**　分别确认媒体扫描后缀、标签是否进入通用字段、轨道选择、语言和时间基准。视频可选轨与歌曲可显示歌词分别验收 |

## 复测步骤

使用项目锁文件和 Node.js 26。实测基于 `70d3791` 上的工作区，含当时并行开发的无时间歌词和平台 JSON 处理。关键源文件 Git 对象前缀为 `localLyrics.ts 5dfc96280`、`lyrics.ts 44fb55355`、`lyricText.ts 6afcdf195`、`sourceLyrics.ts d8eb177bf`、`extraText.ts 3eadf4ef0`。源码变化后应重跑，表内数字只对应这次采样。

```sh
node scripts/audit-lyric-formats.mjs
npm run test:caption-corpus
node scripts/audit-lyric-formats.mjs --corpus
node tests/live/lyric-formats-live.mjs
```

首行可独立运行，输出 Markdown 到标准输出。完整对照需先按[开发说明](../development.md)准备字幕引擎和语料，已有生成物可直接执行第三行。最后一行联网，只输出统计。复测程序用独立临时目录，结束后释放，不写用户曲库。诊断脚本列出偏差，退出成功只代表完成采样。回归断言以现有单元测试为准。

## 修复后复测

2026-12-20，Windows，Node.js 26.15.0。上文与[原表](data/lyric-formats.md)保留排查时的条件。本节保留当日[文件及标签样本](../../tests/fixtures/lyric-format-cases.mjs)的结果，未修改原有输入或期望。[修复后逐例表](data/lyric-formats-fixed.md)在 2026-12-31 的[歌词标注与多语言复测](lyric-companion-sync.md#歌词标注与多语言复测)中新增了 6 组，因此总数有所增加。文件三列有重叠，不能将三列相加作为格式种数。

| 入口 | 先前通过 |
| --- | ---: |
| 手动选择 | 99/159 |
| 同名关联 | 109/172 |
| 无后缀 | 50/79 |
| 音频标签 | 12/23 |
| 歌曲入口导入字幕 | 237/349 |
| 指定参数重试 | 未测 |
| 广播字幕 | 5/5 |

| 入口 | 修复后通过 | 验证范围 |
| --- | ---: | --- |
| 手动选择 | 159/159 | 含旧 LML 只读导入和应拒绝的反例 |
| 同名关联 | 172/172 | 按实际候选顺序读取，包含语言和读音副轨 |
| 无后缀 | 79/79 | 按内容判断平台外层、时标和格式 |
| 音频标签 | 23/23 | 最小媒体文件经 music-metadata、扫描器和本地播放取词。保留通用字段条目数，缺项从原始标签及有界文件头尾补读 |
| 歌曲入口导入字幕 | 295/349 | 首次读取核对五句正文及起止时间，容差 55 毫秒 |
| 指定参数重试 | 54/54 | 2 份指定 24 fps，Phoenix PJS 指定 25 fps 并按帧。48 份从开始时间补 2.5 秒，3 份 F4 从结束时间倒推 2.5 秒 |
| 广播字幕 | 5/5 | 歌曲入口比对两句正文，独立字幕测试另查时间 |

五种错标封装的 `corrupt` 反例仍全部拒收。通用字幕生成器没有产出文件的 31 项仍单列，不能计作已测。固定时长是本语料的已知条件，不能推定其他文件也使用 2.5 秒。打开真实文件的操作和恢复方法见[本地歌词说明](../guides/lyrics-and-sources.md#本地歌曲怎么选歌词)。

### 真实载荷

- [来源原格式回读](../../tests/live/lyric-formats-live.mjs)抽测 12 个来源。KG、NC、QQ、KW、MG、ME、HF、LZ、GG、QS 返回同步数据，QI 返回纯文本，BI 没有歌词。只计取词及回读，不据此推断播放和下载权限。
- [公开文档复测](../../tests/live/public-lyric-documents.mjs)沿用上文的 8 个 AMLL 编号。437 个正文段均保留行时，426 行带词时，108485 的和声译文仍在。这里只比段数、同步及指定和声特征。
- LRCLIB 编号 1 到 5 的 Lyricsfile 分别是 60、59、56、56、52 行。后四份有词时。对照 YAML 原字段逐行核对正文、起止毫秒及逐词文字与时间，差异均为零。独立的普通 LRC 轨各有 60、59、68、68、70 行，与各自原文的行首、正文一致。同一编号两份出版稿可能分行不同，不能按行号拼合。
- 联网回归只记录计数和校验结果，不入库歌词、签名链接或账号数据。在线文件以后可能变化。

### 新增的工程样本及边界

[独立测试](../../tests/unit/vocal-projects.test.ts)使用自行构造的最小输入，覆盖变速音符、并行轨道、前奏、归档、重复段落、导入参数、越界和截断拒绝等。未用所有创作软件逐一导出验证。

- 参照 [UtaFormatix](https://github.com/sdercolin/utaformatix3) 和 [USTX 格式](https://github.com/openutau/OpenUtau/wiki/USTX-file-format)，从 UST、USTX、UFData、VSQ、VSQX 3/4、VPR、CCS、SVP、S5P、PPSF、DeepVocal 5、VoiSona TSSolution、MSCX 和 MSCZ 读取可辨识音符和速度。只读歌声数据，不加载插件。连音、复杂反复、移速曲线、拍号变化下的预备小节、编辑器私有字段和其他版本仍需实际工程核对。
- 对照 [HPLyrics](https://github.com/smtcrms/HPLyrics)、[KBP 工具](https://pypi.org/project/kbputils/)和 [KaraFun 目录布局](https://www.ulduzsoft.com/2012/10/reverse-engineering-the-karafun-file-format-part-2-the-directory/)。HRC 明文和压缩、LRCWY 普通及动态轨、KBP 文本、含明文 Song.ini 的 KFN 使用合成样本。Karaoke Mugen 清单只认所选目录内的普通歌词文件，忽略外部路径。KDTX 只按已知酷我或明文时标识别。未知二进制、受保护内容、图片识字、跨目录资源、Spotify 实际音节导出、Soda 其他变体和更多设备标签仍缺独立实物。
- 同刻及斜线分隔的跨文字系统双行、短 SYLT 音节、无声明的旧编码、秒与毫秒共用字段名均需启发式判断。多译轨优先中文，原 TTML 保留其他语言。并非所有语种、重唱与混合编码都能唯一判断。CD+G 只检查指令，未做画面验收。

### 修复后的回归命令

```sh
npm test -- tests/unit/vocal-projects.test.ts tests/unit/lyric-files.test.ts tests/unit/media-tools.test.ts
node scripts/audit-lyric-formats.mjs --check
node scripts/audit-lyric-formats.mjs --check --corpus
node tests/live/lyric-formats-live.mjs
node tests/live/public-lyric-documents.mjs
```

第三行要求本地字幕工具链及语料，最后两行联网。加上 `--check` 后，脚本会对文件、标签、错误载荷、字幕和广播样本的差异返回失败状态。直接通过和指定参数后通过分别列出。YAML 用锁文件已有的 js-yaml 直接声明依赖，采用 JSON schema，限制嵌套并拒绝别名。它随主进程打包，无需另装系统组件。
