# 歌词格式逐例回读

[排查报告](../lyric-format-audit.md) · [样本与期望值](../../../tests/fixtures/lyric-format-cases.mjs) · [复测脚本](../../../scripts/audit-lyric-formats.mjs)

采用合成数据。单元格列出与样本期望不符的字段。通过只覆盖所列特征。拒读表示读取器抛错，未命中表示没有返回候选，— 表示不适用或未测。副轨行只测同目录自动关联。

## 文件与无后缀载荷

打开文件可选 250 种后缀，同名候选列表 184 种，下载允许 29 种。字幕扩展引擎可用。

仅在手动列表内的后缀有 `rlf`、`pk2`、`cur`、`lyr`、`ccst`、`nn`、`xvsq`、`vspx`、`ace`、`acep`、`acet`、`aisp`、`ds`、`dspx`、`tlp`、`tlpx`、`vvproj`、`vfp`、`vprx`、`ps_project`、`vog`、`y77`、`mtp`、`vshp`、`svip`、`svip3`、`vxf`、`tsmsln`、`tssprj`、`toml`、`edn`、`gp`、`gp4`、`gp5`、`gpx`、`krn`、`hum`、`nwctxt`、`onsong`、`tex`、`songpro`、`usr`、`bin`、`sng`、`foil`、`ppl`、`song`、`pro4`、`pro5`、`pro6`、`ptf`、`sbsong`、`wsg`、`wow-song`、`ews`、`ewsx`、`sqlite`、`db`、`mdb`、`yaml`、`yml`、`c`、`dat`、`dv`、`htm`、`html`、`ini`、`xmp`。复合后缀也计入同名候选。

### LRC、语言轨与编码

| 样本与后缀 | 核对目标与结果 |
| --- | --- |
| 普通 LRC<br>`lrc` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| 重复行首<br>`lrc` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| 增强 LRC 词首<br>`elrc` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| 词尾角标<br>`lrc` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| EsLyric 方括号<br>`eslrc` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| LRC A2<br>`alrc` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| Salt Player<br>`spl` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| 带小时的行首<br>`lrc` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| 分钟超过 59<br>`lrc` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 — |
| 逗号小数<br>`lrc` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 — |
| 冒号小数<br>`lrc` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 — |
| 文件头偏移<br>`lrc` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 — |
| 文件尾全局偏移<br>`lrc` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 — |
| 同刻双行，按独立译轨核对<br>`lrc` | 逐行+译<br>手动 通过 · 同名 通过 · 无后缀 — |
| AirLyrics 斜线译文<br>`lrc` | 逐行+译<br>手动 通过 · 同名 通过 · 无后缀 — |
| LyricsX 译文附件<br>`lrcx` | 逐行+译<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| LyricsX 时标附件<br>`lrcx` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| LyricsX 注音附件<br>`lrcx` | 逐行+注音<br>手动 通过 · 同名 通过 · 无后缀 — |
| LyricsX 罗马音附件<br>`lrcx` | 逐行+音<br>手动 通过 · 同名 通过 · 无后缀 — |
| wshowlyrics 行首加方括号词首<br>`lrcx` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| wshowlyrics 花括号注音<br>`lrc` | 逐行+注音<br>手动 通过 · 同名 通过 · 无后缀 — |
| 同一歌词重复再唱<br>`lrc` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 — |
| 波斯文与零宽不连字<br>`lrc` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 — |
| 空格分隔 offset<br>`lrc` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 — |
| 小时数的增强词时标<br>`elrc` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 — |
| 遗留 LML<br>`lml` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 — |
| UTF-16LE 有 BOM<br>`lrc` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 — |
| UTF-16BE 有 BOM<br>`lrc` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 — |
| UTF-16LE 无 BOM<br>`lrc` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 — |
| UTF-32LE 有 BOM<br>`lrc` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 — |
| GB18030<br>`lrc` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 — |
| Big5<br>`lrc` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 — |
| Shift_JIS<br>`lrc` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 — |
| EUC-KR<br>`lrc` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 — |
| Windows-1252<br>`lrc` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 — |
| Windows-1251<br>`lrc` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 — |
| 伴随 .trans.lrc<br>`lrc` | 逐行+译<br>手动 — · 同名 通过 · 无后缀 — |
| 伴随 .translation.lrc<br>`lrc` | 逐行+译<br>手动 — · 同名 通过 · 无后缀 — |
| 伴随 .t.lrc<br>`lrc` | 逐行+译<br>手动 — · 同名 通过 · 无后缀 — |
| 伴随 .roma.lrc<br>`lrc` | 逐行+音<br>手动 — · 同名 通过 · 无后缀 — |
| 伴随 .romaji.lrc<br>`lrc` | 逐行+音<br>手动 — · 同名 通过 · 无后缀 — |
| 伴随 .kana.lrc<br>`lrc` | 逐行+假名<br>手动 — · 同名 通过 · 无后缀 — |
| 伴随 .furigana.lrc<br>`lrc` | 逐行+假名<br>手动 — · 同名 通过 · 无后缀 — |
| 伴随 .en.lrc<br>`lrc` | 逐行+译<br>手动 — · 同名 通过 · 无后缀 — |
| 伴随 .zh-Hans.lrc<br>`lrc` | 逐行+译<br>手动 — · 同名 通过 · 无后缀 — |
| 伴随 .tlyric.lrc<br>`lrc` | 逐行+译<br>手动 — · 同名 通过 · 无后缀 — |
| 伴随 .trans.txt<br>`lrc` | 逐行+译<br>手动 — · 同名 通过 · 无后缀 — |
| 伴随 .romalrc.lrc<br>`lrc` | 逐行+音<br>手动 — · 同名 通过 · 无后缀 — |
| 伴随 .trans.ttml<br>`lrc` | 逐行+译<br>手动 — · 同名 通过 · 无后缀 — |

### 对齐标注与多语言歌词

| 样本与后缀 | 核对目标与结果 |
| --- | --- |
| SunoAPI 逐词导出<br>`json` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| ElevenLabs 字符时钟<br>`json` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| aeneas 词边界<br>`json` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| Sonic Visualiser 区间层<br>`svl` | 区间<br>手动 通过 · 同名 通过 · 无后缀 — |
| Aegisub 注音续音与分轨<br>`ass` | 逐字+译+音+注音<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| OpenLyrics 转写和翻译<br>`xml` | 文本+译+音+假名<br>手动 通过 · 同名 通过 · 无后缀 通过 |

### 逐字歌词与平台封装

| 样本与后缀 | 核对目标与结果 |
| --- | --- |
| 网易云 YRC<br>`yrc` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| QQ QRC 明文<br>`qrc` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| 酷狗 KRC 明文<br>`krc` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| 酷我 LRCX<br>`lrcx` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| 咪咕 MRC 明文<br>`mrc` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| 整句长于末音节<br>`qrc` | 逐字及行尾<br>手动 通过 · 同名 通过 · 无后缀 — |
| 整句长于末音节<br>`krc` | 逐字及行尾<br>手动 通过 · 同名 通过 · 无后缀 — |
| 整句长于末音节<br>`yrc` | 逐字及行尾<br>手动 通过 · 同名 通过 · 无后缀 — |
| 整句长于末音节<br>`mrc` | 逐字及行尾<br>手动 通过 · 同名 通过 · 无后缀 — |
| TRC<br>`trc` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| KSC<br>`ksc` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| KSC 组合字符<br>`ksc` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 — |
| Lyricify Syllable<br>`lys` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| Lyricify Lines<br>`lyl` | 区间<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| Lyricify Quick Export<br>`lqe` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| QRC 多个 LyricContent<br>`qrc` | 逐字+译<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| 带 language 的 KRC<br>`krc` | 逐字+译<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| 带 language 的 KRC<br>`lrc` | 逐字+译<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| 网易云原词与译音<br>`json` | 逐字+译+音<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| LX 常规与逐字并存<br>`json` | 逐字+译<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| 酷我 lrclist<br>`json` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| 李志 lines<br>`json` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| LRCLIB 同步及纯文本<br>`json` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| LRCLIB 仅纯文本<br>`json` | 文本<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| Lyricsfile 1.0 草案<br>`lyricsfile.yaml` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| LRCLIB 含 Lyricsfile<br>`json` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| 歌词字符串数组<br>`json` | 文本<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| 网易云嵌套 data<br>`json` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| 逐字为空时保留普通歌词<br>`json` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| Spotify Color Lyrics 外层<br>`json` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| Spotify lines 内层<br>`json` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| Spotify 无同步正文<br>`json` | 文本<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| Musixmatch 歌词体<br>`json` | 文本<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| Musixmatch 字幕体<br>`json` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| Musixmatch RichSync 数组<br>`json` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| Musixmatch RichSync 字符串<br>`json` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| QQ Base64 歌词字段<br>`json` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| QQ 三轨 Base64<br>`json` | 逐行+译+音<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| 酷狗 content 外层<br>`json` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| 汽水 Web 歌词外层<br>`json` | 逐字+译<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| QRC 单层 XML<br>`qrc` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| 对象内嵌 TTML<br>`json` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| 嵌套 data.lyric<br>`json` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| subtitles 与纯词并存<br>`json` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| Musixmatch 接口消息外层<br>`json` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| 无歌词的状态对象<br>`json` | 应拒绝<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| 秒区间数组<br>`json` | 区间<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| 毫秒区间数组<br>`json` | 区间<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| JSON Lines 单条<br>`jsonl` | 区间<br>手动 通过 · 同名 通过 · 无后缀 通过 |

### AMLL、TTML 与定时副轨

| 样本与后缀 | 核对目标与结果 |
| --- | --- |
| AMLL 数组<br>`amll` | 逐字+译+音<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| AMLL 双后缀<br>`amll.json` | 逐字+译+音<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| AMLL data.lines<br>`json` | 逐字+译+音<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| AMLL 双人及和声<br>`json` | 逐字+译+音+声部+和声<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| TTML 基本区间<br>`ttml` | 区间<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| TTML 基本区间<br>`amll` | 区间<br>手动 通过 · 同名 通过 · 无后缀 — |
| TTML 基本区间<br>`amll.ttml` | 区间<br>手动 通过 · 同名 通过 · 无后缀 — |
| TTML 基本区间<br>`xml` | 区间<br>手动 通过 · 同名 通过 · 无后缀 — |
| TTML 基本区间<br>`dfxp` | 区间<br>手动 通过 · 同名 通过 · 无后缀 — |
| TTML 基本区间<br>`itt` | 区间<br>手动 通过 · 同名 通过 · 无后缀 — |
| TTML 基本区间<br>`tt` | 区间<br>手动 通过 · 同名 通过 · 无后缀 — |
| TTML 基本区间<br>`ismt` | 区间<br>手动 通过 · 同名 通过 · 无后缀 — |
| TTML 基本区间<br>`lrc` | 区间<br>手动 通过 · 同名 通过 · 无后缀 — |
| 任意合法 XML 前缀<br>`ttml` | 区间<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| TTML 帧时钟<br>`ttml` | 区间<br>手动 通过 · 同名 通过 · 无后缀 — |
| TTML tick 时钟<br>`ttml` | 区间<br>手动 通过 · 同名 通过 · 无后缀 — |
| 父容器相对时钟<br>`ttml` | 区间<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| 顺序容器 seq<br>`ttml` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 — |
| TTML 相对音节<br>`ttml` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 — |
| 音乐 TTML 绝对音节<br>`ttml` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| AMLL 内联多轨<br>`ttml` | 逐行+译+音+和声<br>手动 通过 · 同名 通过 · 无后缀 — |
| 同句两种翻译，期望保留中文<br>`ttml` | 逐行+译<br>手动 通过 · 同名 通过 · 无后缀 — |
| 日语 ruby<br>`ttml` | 逐行+注音<br>手动 通过 · 同名 通过 · 无后缀 — |
| 拼音 ruby<br>`ttml` | 逐行+注音<br>手动 通过 · 同名 通过 · 无后缀 — |

### 字幕与转写中的歌词

| 样本与后缀 | 核对目标与结果 |
| --- | --- |
| SRT 双行译文<br>`srt` | 区间+译<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| WebVTT 行内时标<br>`vtt` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| WebVTT 长后缀<br>`webvtt` | 区间<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| SBV 逗号区间<br>`sbv` | 区间<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| SSA Marked 字段<br>`ssa` | 区间<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| SAMI 长后缀<br>`sami` | 区间<br>手动 通过 · 同名 通过 · 无后缀 — |
| SRT 同语跨行不作译文<br>`srt` | 区间<br>手动 通过 · 同名 通过 · 无后缀 — |
| Podcast 字幕分段<br>`json` | 区间<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| WebVTT ruby<br>`vtt` | 逐行+注音<br>手动 通过 · 同名 通过 · 无后缀 — |
| ASS k 与 kf<br>`ass` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| ASS 绝对 kt<br>`ass` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 — |
| SAMI 多语言<br>`smi` | 区间+译<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| YouTube SRV3 的分段偏移<br>`srv3` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| YouTube JSON3 的分段偏移<br>`json3` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| B 站 BCC<br>`bcc` | 区间<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| Whisper 句内词级区间<br>`json` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| WhisperX word_segments<br>`json` | 区间<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| 纯文本带换行<br>`txt` | 文本<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| 无歌词错误页<br>`lrc` | 应拒绝<br>手动 通过 · 同名 通过 · 无后缀 通过 |
| 无正文时间戳<br>`lrc` | 应拒绝<br>手动 通过 · 同名 通过 · 无后缀 通过 |

### 歌唱游戏、曲谱与和弦

| 样本与后缀 | 核对目标与结果 |
| --- | --- |
| UltraStar TXT<br>`txt` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 — |
| UltraStar 对唱 P2<br>`txt` | 逐字+声部<br>手动 通过 · 同名 通过 · 无后缀 — |
| UltraStar 仅金色说唱 G<br>`txt` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 — |
| SingStar XML<br>`xml` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 — |
| Happy Lyrics 明文记法<br>`hrc` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 — |
| ChordPro<br>`cho` | 文本<br>手动 通过 · 同名 通过 · 无后缀 — |
| ChordPro<br>`chopro` | 文本<br>手动 通过 · 同名 通过 · 无后缀 — |
| ChordPro<br>`chordpro` | 文本<br>手动 通过 · 同名 通过 · 无后缀 — |
| ChordPro<br>`crd` | 文本<br>手动 通过 · 同名 通过 · 无后缀 — |
| ChordPro<br>`chord` | 文本<br>手动 通过 · 同名 通过 · 无后缀 — |
| ChordPro<br>`pro` | 文本<br>手动 通过 · 同名 通过 · 无后缀 — |
| ChordPro<br>`txt` | 文本<br>手动 通过 · 同名 通过 · 无后缀 — |
| LilyPond<br>`ly` | 文本<br>手动 通过 · 同名 通过 · 无后缀 — |
| ABC<br>`abc` | 文本<br>手动 通过 · 同名 通过 · 无后缀 — |
| MEI<br>`mei` | 文本<br>手动 通过 · 同名 通过 · 无后缀 — |
| MusicXML partwise<br>`musicxml` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 — |
| MusicXML timewise<br>`musicxml` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 — |
| MusicXML 第二段也保留<br>`musicxml` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 — |
| MXL 单谱<br>`mxl` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 — |
| MXL 主谱与额外 XML<br>`mxl` | 逐字<br>手动 通过 · 同名 通过 · 无后缀 — |
| OpenLyrics XML<br>`xml` | 文本<br>手动 通过 · 同名 通过 · 无后缀 — |
| OpenSong XML<br>`xml` | 文本<br>手动 通过 · 同名 通过 · 无后缀 — |
| CD+G 指令识别<br>`cdg` | 图形<br>手动 通过 · 同名 通过 · 无后缀 — |
| ZIP 单 CDG<br>`zip` | 图形<br>手动 通过 · 同名 通过 · 无后缀 — |
| ZIP 多 CDG 主动拒绝<br>`zip` | 应拒绝<br>手动 通过 · 同名 通过 · 无后缀 — |
| SMF 0 Lyric 事件<br>`mid` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 — |
| KAR Text 事件<br>`kar` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 — |
| SMF 1 Lyric 事件<br>`midi` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 — |
| SMF 2 独立序列<br>`midi` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 — |
| RIFF RMID<br>`rmi` | 逐行<br>手动 通过 · 同名 通过 · 无后缀 — |

手动共 165 项，通过 165。

同名共 178 项，通过 178。

无后缀共 84 项，通过 84。

## 音频标签

使用最小媒体样本，通过 music-metadata、扫描器 fileLyrics 和关闭联网的 resolveLyrics。样本名下的标签数为 common.lyrics 条目数。

| 样本与标签数 | 核对目标与结果 |
| --- | --- |
| ID3 USLT<br>1 | 逐行<br>结果 通过 |
| ID3 ULT<br>0 | 逐行<br>结果 通过 |
| ID3 SYLT<br>1 | 逐行<br>结果 通过 |
| ID3 SLT<br>0 | 逐行<br>结果 通过 |
| ID3 SYLT 每音节无空白<br>1 | 逐行<br>结果 通过 |
| ID3 TXXX LYRICS<br>0 | 逐行<br>结果 通过 |
| Lyrics3 v1<br>0 | 文本<br>结果 通过 |
| Lyrics3 v2<br>0 | 逐行<br>结果 通过 |
| FLAC LYRICS<br>1 | 逐行<br>结果 通过 |
| FLAC UNSYNCEDLYRICS<br>1 | 逐行<br>结果 通过 |
| FLAC SYNCEDLYRICS<br>0 | 逐行<br>结果 通过 |
| FLAC LYRICS-eng<br>0 | 逐行<br>结果 通过 |
| FLAC LYRICS:eng<br>0 | 逐行<br>结果 通过 |
| FLAC LYRICS 全局偏移<br>1 | 逐行<br>结果 通过 |
| FLAC LYRICS 增强逐字<br>1 | 逐字<br>结果 通过 |
| FLAC LYRICS 多重行首<br>1 | 逐行<br>结果 通过 |
| FLAC LYRICS TTML<br>1 | 区间<br>结果 通过 |
| FLAC LYRICS YRC<br>1 | 逐字<br>结果 通过 |
| FLAC LYRICS TRC<br>1 | 逐字<br>结果 通过 |
| ID3 SYLT MPEG 帧<br>1 | 逐行<br>结果 通过 |
| ID3 SYLT 同步换行<br>1 | 逐行<br>结果 通过 |
| M4A ©lyr<br>1 | 逐行<br>结果 通过 |
| WAV ID3 USLT<br>1 | 逐行<br>结果 通过 |

标签共 23 项，通过 23。

## 错标载荷

向 sourceLyrics 显式传入指定格式和字符串 `corrupt`，按现有拒收测试核对。

- `yrc` 通过
- `qrc` 通过
- `krc` 通过
- `lrcx` 通过
- `mrc` 通过

## 字幕样本从歌曲入口读取

按[字幕语料用例](../../../tests/unit/caption-corpus.test.ts)的五句正文与起止时间核对，容差 55 毫秒。未套用视频页的帧率或推算选项。每个文件只列第一项偏差。

### 行尾缺失或偏差 · 48

`AvidLocationMarkers.txt`、`FfmpegMetadataChapters.ffmeta`、`JsonType11.json`、`JsonType15.json`、`JsonType6.json`、`LrcNoEndTime.lrc`、`MatroskaChaptersXml.xml`、`NVivoTranscript.txt`、`NciTimedRollUpCaptions.flc`、`OgmChapters.txt`、`OpenDvt.xml`、`Oresme.txt`、`OtterAi.txt`、`SubViewer10.sub`、`TMPlayer.txt`、`UnknownSubtitle1.txt`、`UnknownSubtitle102.txt`、`UnknownSubtitle103.txt`、`UnknownSubtitle104.txt`、`UnknownSubtitle106.txt`、`UnknownSubtitle11.sub`、`UnknownSubtitle27.txt`、`UnknownSubtitle33.txt`、`UnknownSubtitle34.txt`、`UnknownSubtitle40.txt`、`UnknownSubtitle43.xml`、`UnknownSubtitle46.pst`、`UnknownSubtitle47.txt`、`UnknownSubtitle53.txt`、`UnknownSubtitle59.txt`、`UnknownSubtitle60.txt`、`UnknownSubtitle61.txt`、`UnknownSubtitle65.txt`、`UnknownSubtitle67.xml`、`UnknownSubtitle72.txt`、`UnknownSubtitle74.txt`、`UnknownSubtitle8.txt`、`UnknownSubtitle85.txt`、`UnknownSubtitle86.txt`、`UnknownSubtitle88.txt`、`UnknownSubtitle89.txt`、`UnknownSubtitle94.txt`、`UnknownSubtitle97.txt`、`UnknownSubtitle98.rtf`、`UnknownSubtitle99.rtf`、`YouTubeChapters.txt`、`YouTubeTranscript.txt`、`YouTubeTranscriptOneLine.txt`

### 行首 · 6

`F4Rtf.rtf`、`F4Text.txt`、`F4Xml.xml`、`PhoenixSubtitle.pjs`、`UnknownSubtitle70.txt`、`UtxFrames.utx`

### 通过 · 295

`AQTitle.aqt`、`AbcIViewer.xml`、`AdobeAfterEffectsFTME.xml`、`AdobeEncore.txt`、`AdobeEncoreLineTabNewLine.txt`、`AdobeEncoreLineTabs.txt`、`AdobeEncoreTabs.txt`、`AdobeEncoreWithLineNumbers.txt`、`AdobeEncoreWithLineNumbersNtsc.txt`、`AdobePremiereMarkersCsv.csv`、`AdvancedSubStationAlpha.ass`、`AudacityLabels.txt`、`AvidCaption.txt`、`AvidCaptionDropFrame.txt`、`AvidDvd.txt`、`AwsTranscribeJson.json`、`BdnXml.xml`、`BelleNuitSubtitler.stp`、`Bilibili.bcc`、`Cappella.detx`、`CaptionAssistant.cac`、`Captionate.xml`、`CaptionateMs.xml`、`CaraokeXml.crk`、`CcExtractorTimedTranscript.ttxt`、`CheetahCaptionAsc.asc`、`Csv.csv`、`Csv2.csv`、`Csv3.csv`、`Csv4.csv`、`Csv5.csv`、`CsvDaVinci.csv`、`CsvExcel.csv`、`CsvNuendo.csv`、`DCinemaInterop.xml`、`DCinemaSmpte2007.xml`、`DCinemaSmpte2010.xml`、`DCinemaSmpte2014.xml`、`DaVinciResolveMarkerEdl.edl`、`DfxpBasic.dfxp`、`DigiBeta.txt`、`Drtic.dtc`、`DvSubtitle.dv`、`DvdStudioPro.stl`、`DvdStudioProSpace.stl`、`DvdStudioProSpaceOne.stl`、<samp>DvdStudioProSpaceOneSemicolon.stl</samp>、`DvdSubtitle.sub`、`DvdSubtitleSystem.txt`、`ESubXf.xml`、`EZTSubtitlesProject.eztxml`、`EbuTt.xml`、`EbuTtD.xml`、`Edius4Frames.xml`、`Edius4Ms.xml`、`EdiusMarkerList2Frames.csv`、`EdiusMarkerList2Ms.csv`、`EdiusMarkerList3Frames.csv`、`EdiusMarkerList3Ms.csv`、`Edl.edl`、`Eeg708.xml`、`ElrPrint.txt`、`FLVCoreCuePoints.xml`、`FabSubtitler.txt`、`FilmEditXml.xml`、`FinalCutProTest2Xml.xml`、`FinalCutProTestXml.xml`、`FinalCutProXCM.fcpxml`、`FinalCutProXXml.fcpxml`、`FinalCutProXml.xml`、`FinalCutProXml110.fcpxml`、`FinalCutProXml111.fcpxml`、`FinalCutProXml112.fcpxml`、`FinalCutProXml113.fcpxml`、`FinalCutProXml114.fcpxml`、`FinalCutProXml13.fcpxml`、`FinalCutProXml14.fcpxml`、`FinalCutProXml14Text.fcpxml`、`FinalCutProXml15.fcpxml`、`FinalCutProXml16.fcpxml`、`FinalCutProXml17.fcpxml`、`FinalCutProXml18.fcpxml`、`FinalCutProXml19.fcpxml`、`FinalCutProXmlCaptions.fcpxml`、`FinalCutProXmlGap.fcpxml`、`FinalCutProXmlName.fcpxml`、`FlashXml.xml`、`Footage.txt`、`GooglePlayJson.json`、`GpacTtxt.ttxt`、`Gremots.gst`、`Grid608.g608`、`HollyStarJson.json`、`ImageLogicAutocaption.rtf`、`InqScribe.inqscr`、`IssXml.ats`、`ItunesTimedText.itt`、`JacoSub.jss`、`Json.json`、`JsonAeneas.json`、`JsonTed.json`、`JsonType10.json`、`JsonType12.json`、`JsonType13.json`、`JsonType14.json`、`JsonType16.json`、`JsonType17.json`、`JsonType18.json`、`JsonType19.json`、`JsonType2.json`、`JsonType20.json`、`JsonType21.json`、`JsonType22.json`、`JsonType23.json`、`JsonType24.json`、`JsonType3.json`、`JsonType4.json`、`JsonType5.json`、`JsonType7.json`、`JsonType8.json`、`JsonType8b.json`、`JsonType9.json`、`KanopyHtml.html`、`LambdaCap.cap`、`Lrc.lrc`、`Lrc3DigitsMs.lrc`、`MPlayer2.txt`、`MacSub.txt`、`MagicVideoTitler.mvt`、`MediaTransData.imtpro`、`MicroDvd.sub`、`MidwayInscriberCGX.txt`、`MsOfficeWorkbook.xml`、`NetflixImsc11Japanese.xml`、`NetflixTimedText.dfxp`、`NinsightXml.xml`、`NkhCuePoints.xml`、`OresmeDocXDocument.xml`、`PListCaption.caption`、`Pe2.txt`、`PinnacleImpression.txt`、`PodcastIndexer.json`、`ProjectionSubtitleList.psl`、`QubeMasterImport.txt`、`QuickTimeText.txt`、`RealTime.rt`、`RhozetHarmonic.xml`、`Rtf1.rtf`、`Rtf2.rtf`、`RxMarker.txt`、`Sami.smi`、`SamiAvDicPlayer.smi`、`SamiModern.smi`、`SamiYouTube.smi`、`Scenarist.txt`、`SmartTitler.tek`、`SmilTimesheetData.html`、`SmpteTt2052.xml`、`SoftNiSub.sub`、`SoftNicolonSub.sub`、`SonicDvdProducer.txt`、`SonyDVDArchitect.sub`、`SonyDVDArchitectExplicitDuration.sub`、`SonyDVDArchitectLineAndDuration.txt`、<samp>SonyDVDArchitectLineDurationLength.txt</samp>、`SonyDVDArchitectTabs.sub`、`SonyDVDArchitectWithLineNumbers.sub`、`Spc.spc`、`Speechmatics.txt`、`Spruce.stl`、`SpruceWithSpace.stl`、`StructuredTitles.txt`、`SubRip.srt`、`SubStationAlpha.ssa`、`SubUrbia.json`、`SubViewer20.sub`、`SubtitleEditorProject.xml`、`SwiftInterchange2.sif`、`SwiftText.txt`、`SwiftTextLineNOAndDur.txt`、`SwiftTextLineNumber.txt`、`TimeXml.xml`、`TimeXml2.xml`、`TimedText.xml`、`TimedText10.xml`、`TimedText200604.xml`、`TimedText200604CData.xml`、`TimedText200604Ooyala.dfxp`、`TimedTextImsc11.xml`、`TimedTextImscRosetta.imscr`、`TimedTextNoNs.xml`、`TitleExchangePro.txt`、`Titra.txt`、`TmpegEncAW5.xsubtitle`、`TmpegEncText.subtitle`、`TmpegEncXml.xsubtitle`、`Tmx14.tmx`、`TranscriberXml.trs`、`Tsv1.tsv`、`Tsv2.tsv`、`TurboTitler.tts`、`TwentyThreeJson.json`、`TwentyThreeJsonEmbed.json`、`TwentyThreeJsonEmbedWebSrt.json`、`UTSubtitleXml.xml`、`UleadSubtitleFormat.txt`、`UniversalSubtitleFormat.usf`、`UnknownSubtitle10.txt`、`UnknownSubtitle100.vid`、`UnknownSubtitle101.rtf`、`UnknownSubtitle105.html`、`UnknownSubtitle107.txt`、`UnknownSubtitle12.txt`、`UnknownSubtitle13.xml`、`UnknownSubtitle14.xml`、`UnknownSubtitle15.xml`、`UnknownSubtitle16.cip`、`UnknownSubtitle17.txt`、`UnknownSubtitle18.txt`、`UnknownSubtitle19.xml`、`UnknownSubtitle2.txt`、`UnknownSubtitle20.c`、`UnknownSubtitle21.rtf`、`UnknownSubtitle22.txt`、`UnknownSubtitle23.rtf`、`UnknownSubtitle24.rtf`、`UnknownSubtitle25.sub`、`UnknownSubtitle26.txt`、`UnknownSubtitle28.xml`、`UnknownSubtitle29.txt`、`UnknownSubtitle3.txt`、`UnknownSubtitle30.asc`、`UnknownSubtitle31.txt`、`UnknownSubtitle32.txt`、`UnknownSubtitle35.txt`、`UnknownSubtitle36.txt`、`UnknownSubtitle37.rtf`、`UnknownSubtitle38.txt`、`UnknownSubtitle39.rtf`、`UnknownSubtitle4.sub`、`UnknownSubtitle41.txt`、`UnknownSubtitle42.txt`、`UnknownSubtitle44.txt`、`UnknownSubtitle45.rtf`、`UnknownSubtitle48.txt`、`UnknownSubtitle49.txt`、`UnknownSubtitle5.xml`、`UnknownSubtitle50.txt`、`UnknownSubtitle51.txt`、`UnknownSubtitle52.txt`、`UnknownSubtitle54.txt`、`UnknownSubtitle55.rtf`、`UnknownSubtitle56.txt`、`UnknownSubtitle57.txt`、`UnknownSubtitle58.rtf`、`UnknownSubtitle6.titl`、`UnknownSubtitle62.txt`、`UnknownSubtitle63.txt`、`UnknownSubtitle64.txt`、`UnknownSubtitle66.txt`、`UnknownSubtitle68.txt`、`UnknownSubtitle69.txt`、`UnknownSubtitle7.txt`、`UnknownSubtitle73.txt`、`UnknownSubtitle75.txt`、`UnknownSubtitle76.xml`、`UnknownSubtitle77.txt`、`UnknownSubtitle78.xml`、`UnknownSubtitle79.txt`、`UnknownSubtitle80.txt`、`UnknownSubtitle81.txt`、`UnknownSubtitle83.rtf`、`UnknownSubtitle84.txt`、`UnknownSubtitle87.txt`、`UnknownSubtitle9.html`、`UnknownSubtitle90.ctm`、`UnknownSubtitle91.xml`、`UnknownSubtitle92.xml`、`UnknownSubtitle93.txt`、`UnknownSubtitle95.txt`、`UnknownSubtitle96.txt`、`Utx.utx`、`VideoIndexerJson.json`、`VocapiaSplit.xml`、`WebVTT.vtt`、`WebVTTFileWithLineNumber.vtt`、`WhisperRaw.txt`、`WhisperRaw2.txt`、`WistiaJson.json`、`Xif.xif`、`Xmp.xmp`、`YouTubeAnnotations.xml`、`YouTubeSbv.sbv`、`YouTubeTimedText.ytt`、`ZeroG.zeg`

## 指定导入参数后重试

仅重试上面的差异项。按已知样本设置 24 或 25 fps 帧计数，或 2.5 秒固定时长，单列结果，不计入直接通过数。

### 指定帧率 · 3

`PhoenixSubtitle.pjs`、`UnknownSubtitle70.txt`、`UtxFrames.utx`

### 按尾补时 · 3

`F4Rtf.rtf`、`F4Text.txt`、`F4Xml.xml`

### 按首补时 · 48

`AvidLocationMarkers.txt`、`FfmpegMetadataChapters.ffmeta`、`JsonType11.json`、`JsonType15.json`、`JsonType6.json`、`LrcNoEndTime.lrc`、`MatroskaChaptersXml.xml`、`NVivoTranscript.txt`、`NciTimedRollUpCaptions.flc`、`OgmChapters.txt`、`OpenDvt.xml`、`Oresme.txt`、`OtterAi.txt`、`SubViewer10.sub`、`TMPlayer.txt`、`UnknownSubtitle1.txt`、`UnknownSubtitle102.txt`、`UnknownSubtitle103.txt`、`UnknownSubtitle104.txt`、`UnknownSubtitle106.txt`、`UnknownSubtitle11.sub`、`UnknownSubtitle27.txt`、`UnknownSubtitle33.txt`、`UnknownSubtitle34.txt`、`UnknownSubtitle40.txt`、`UnknownSubtitle43.xml`、`UnknownSubtitle46.pst`、`UnknownSubtitle47.txt`、`UnknownSubtitle53.txt`、`UnknownSubtitle59.txt`、`UnknownSubtitle60.txt`、`UnknownSubtitle61.txt`、`UnknownSubtitle65.txt`、`UnknownSubtitle67.xml`、`UnknownSubtitle72.txt`、`UnknownSubtitle74.txt`、`UnknownSubtitle8.txt`、`UnknownSubtitle85.txt`、`UnknownSubtitle86.txt`、`UnknownSubtitle88.txt`、`UnknownSubtitle89.txt`、`UnknownSubtitle94.txt`、`UnknownSubtitle97.txt`、`UnknownSubtitle98.rtf`、`UnknownSubtitle99.rtf`、`YouTubeChapters.txt`、`YouTubeTranscript.txt`、`YouTubeTranscriptOneLine.txt`

### 通用生成器未提供样本 · 31

`ClqttJson`、`CombinedXml`、`DlDd`、`Dost`、`DvbTeletext`、`Ebu`、`FinalCutProImage`、`Fte`、`JsonArchtime`、`JsonTypeOnlyLoad1`、`JsonTypeOnlyLoad2`、`JsonTypeOnlyLoad3`、`JsonTypeOnlyLoad4`、`JsonTypeOnlyLoad5`、`JsonTypeOnlyLoad6`、`KaraokeCdgCreatorText`、`MacCaption10`、`Rdf1`、`ScenaristClosedCaptions`、`ScenaristClosedCaptionsDropFrame`、`SeImageHtmlIndex`、`SpuImage`、`Ted20`、`TimeLineAscii`、`TimeLineFootageAscii`、`TimedImagesXml`、`TimedTextImage`、`TranscriptiveJson`、`UnknownSubtitle71`、`VidIcelandic`、`Wsb`

另有广播样本，独立核对两句正文，未计入上面的五句对照。

- `Ebu.stl` 通过
- `DvbTeletext.dvbttx` 通过
- `MacCaption10.mcc` 通过
- `ScenaristClosedCaptions.scc` 通过
- `ScenaristClosedCaptionsDropFrame.scc` 通过
