# 轻音尚未适配的歌词格式调查

> 下文保留调查时的结果。后续接入范围、逐项回读和仍需原生样本的格式见[歌词导入实测](lyric-import-verification.md)。

2026-12-21 · LightMusic-Next `f7d689d` · Windows，Node.js 26.15.1 · 范围为本地读取、同名文件和内嵌歌词

如果目标是让更多歌曲正确显示逐词高亮，建议先做 **Lyrics Next、Kengwang ALRC、SXF、日本时间标签与注音、KOK、VividLyrics**。前五项有可复现的入口或解析缺口，最后一项有独立读写实现。**同时应修已经能打开却显示错误的文件**，尤其是 UltraStar 相对时间、Frets on Fire、Jamendo 逐词表和嵌套转录 JSON。错误的时间轴还会让点击歌词跳到错误位置。

这份调查把“能支持”限定为能找到字段规范、样本或现成读取实现，且能从用户有权使用的文件中提取正文或同步信息。检索覆盖中、英、日、泰国卡拉 OK 项目及多语言歌本、游戏和制谱生态。没有全球统一的歌词格式登记表，未公开的内部格式、只有名称的后缀和未取得样本的变体无法穷尽。下文按结构分组，不把软件数量、文件后缀数和支持率相加。

## 怎么判断遗漏

- **能否选中文件**　先查[手动选择与同名匹配清单](../../src/shared/lyricFiles.ts)。能选择 `.xml` 或 `.json` 只能说明扩展名允许通过。
- **能否读到歌词**　外部文件看[实际文件读取](../../src/services/lyrics/localLyrics.ts)和[结构化歌词](../../src/services/lyrics/structuredLyrics.ts)，音频文件看[内嵌标签](../../src/services/lyrics/embeddedLyrics.ts)。
- **能否正确展示**　核对[最终显示行](../../src/core/lyrics.ts)。
- **实测**指下表中的自制输入或公开样例经过当前版本读取。**实现对照**指外部有读取器或规范，本地未找到对应专用逻辑，可能已有通用解析器能取到部分文字。**待样本**仅作线索。工程中的音符、投影页和正文歌本分开评价。
- 只评估导入和歌词语义。下载白名单、音源取词、导出、播放授权和原软件视觉效果分别处理。已收录格式参见[使用指南](../guides/lyrics-subtitle-formats.md)和[上次修复后复测](lyric-format-audit.md#修复后复测)，字幕格式另见[字幕索引](../guides/subtitle-format-index.md)。

## 本地回读结果

29 个自制文件覆盖普通 LRC 对照、改名副本、配套文件和 **17 组可复现的缺口**。其中 11 组未能得到可用的同步歌词，另外 6 组有时间但内容或时序错误，包括日文注音、Frets on Fire、UltraStar、StepMania、Lyrics Transcriber 和 Jamendo 逐词表。下表每组只计一次。

在仓库根目录运行 `node scripts/probe-lyric-gaps.mjs`。使用[自制样本](../../scripts/probe-lyric-gaps.mjs)，不联网，不接触用户资料。运行时字幕引擎可用。脚本先检查与歌曲歌词选择器相同的后缀集合，允许的文件再调用 `readLyrics` 和 `parseLyric`。附带的改名副本只用于判断底层是否碰巧能读。加载失败只针对当前输入，不代表所有版本都失败。

除另注外，测试句从 1.25 秒开始，结束时间存在时为 2.50 秒，两个词的分界在 1.75 秒。独立工程只构造歌词相关字段，未用各创作软件逐一导出。

- 样本和依据 **对照组 `control.lrc`**
  - 当前可观察结果 一行，1.25 秒，正文正确
  - 应保留的数据 普通逐行 LRC 保持原样
- 样本和依据 **[Lyrics Next v2.3](https://github.com/MiaowCham/ttml-lrcn) `.lrcn`**
  - 当前可观察结果 选择器无此后缀，改为 `.lrc` 后出现 6 行普通文本，没有同步行
  - 应保留的数据 行起止、两个词时、演唱者和行 ID。通过行 ID 关联翻译及音译
- 样本和依据 **[Kengwang ALRC v1](https://github.com/kengwang/ALRC/blob/9f5afe5ba3/schemas/v1.json)**
  - 当前可观察结果 `.alrc` 和 `.json` 均读取失败。现有 [ALRC 入口](../../src/services/lyrics/amllLyrics.ts) 调用的是 LRC A2 解析器
  - 应保留的数据 JSON 的 `l[].w[]` 及毫秒 `f/t`，保留原 A2 语法
- 样本和依据 **[SXF v1](https://github.com/sonoxus/sxf/blob/main/SPECIFICATION.md)**
  - 当前可观察结果 `.sxf` 无入口，改为 `.json` 读取失败
  - 应保留的数据 `lyrics[].segments` 的逐词毫秒、行译文和歌手
- 样本和依据 **[日本时间标签 Ruby 扩展](https://zenn.dev/shinta0806/articles/time-tag-standard)**
  - 当前可观察结果 `.kra` 无入口。相同内容作 `.lrc` 时，“青空”在 1.25 和 2.50 秒重复出现，`@Ruby1` 跟在第二行后
  - 应保留的数据 一句的首尾、假名及适用时间范围，区分普通 LRC 的多次复唱
- 样本和依据 [Spivak KOK](https://github.com/gyunaev/spivak/blob/master/libkaraokelyrics/lyricsparser_kok.cpp)
  - 当前可观察结果 `.kok` 无入口。改为 `.txt` 后连分隔符一起显示，时间为 -1
  - 应保留的数据 每行按文字和起始秒交替读取，兼容小数逗号，末词结束时间可未知
- 样本和依据 [PowerKaraoke 文本导出](https://github.com/gyunaev/karlyriceditor/blob/1d5e095cc6/src/project.cpp)
  - 当前可观察结果 两个时间列和换行标记均出现在正文，两个词变成两行普通文本
  - 应保留的数据 解析首列秒数，处理词内连字符和显式行尾。独立的 PK2 工程另验
- 样本和依据 **[泰国 NCN](https://github.com/zw/ncn-to-kar/blob/25abf77dfd/ncn-to-kar.pl)**
  - 当前可观察结果 同目录放同名的三件套，`.mid` 不含歌词事件时读取失败，`.lyr .cur` 都无入口
  - 应保留的数据 MIDI 速度、正文和光标位置联合计算。样本仅验证组合入口，未验证泰文字形
- 样本和依据 [Rocksmith 唱词 XML](https://github.com/rscustom/rocksmith-custom-song-toolkit/blob/master/RocksmithToolkitLib/XML/Vocals.cs)
  - 当前可观察结果 `vocals/vocal` 读取失败
  - 应保留的数据 `time` 加 `length` 得到结束秒，`lyric` 提供音节
- 样本和依据 [Guitar Praise XML](https://github.com/raynebc/editor-on-fire/blob/master/src/foflc/XML_parse.c)
  - 当前可观察结果 `lyrics/show/text/remove` 最小结构读取失败
  - 应保留的数据 出现与消失时间、整句正文
- 样本和依据 **[Clone Hero 谱面](https://github.com/jpdown/clone-hero-lyric-adder)**
  - 当前可观察结果 `.chart` 无入口，改为 `.txt` 得到 17 行普通文本
  - 应保留的数据 按分辨率、速度事件和偏移换算 `lyric`，由乐句事件分组
- 样本和依据 [Frets on Fire](https://github.com/raynebc/editor-on-fire/blob/master/src/foflc/Script_parse.c) `script.txt`
  - 当前可观察结果 读成 1250～1253 **秒**，正文多出 `text`
  - 应保留的数据 起始与时长均为毫秒，第三列是类型。此句应为 1.25～2.50 秒
- 样本和依据 [UltraStar 旧版相对模式](https://github.com/UltraStar-Deluxe/format/blob/main/The%20UltraStar%20File%20Format%20%28Unversioned%29.md)
  - 当前可观察结果 两句顺序颠倒。第二句被读成从 0.25 秒开始，第一句在 1.25 秒
  - 应保留的数据 `#RELATIVE:YES` 且 `- 15 16` 后，第二句应从第 18 拍格即 2.25 秒开始。各声部分别累加
- 样本和依据 [StepMania LRC](https://github.com/stepmania/stepmania/blob/5_1-new/src/LyricsLoader.cpp)
  - 当前可观察结果 显示时间正确，两个词间显示原始竖线
  - 应保留的数据 该方言用竖线换行，另有颜色指令。不要全局改变普通 LRC 的竖线含义
- 样本和依据 [OpenSVIP JSON](https://github.com/SoulMelody/LibreSVIP/blob/bbba98f10c/libresvip/model/base.py)
  - 当前可观察结果 一条歌声轨、两个音符读取失败
  - 应保留的数据 `TrackList/NoteList/Lyric` 与节拍位置、时长、速度图
- 样本和依据 [JAMS lyrics](https://github.com/marl/jams/blob/main/jams/schemata/namespaces/lyrics/lyrics.json)
  - 当前可观察结果 `.jams` 无入口，改为 `.json` 读取失败
  - 应保留的数据 仅选 `lyrics` 命名空间，读取 `time/duration/value`。不要把和弦或词袋作为唱词
- 样本和依据 [Lyrics Transcriber](https://github.com/nomadkaraoke/python-lyrics-transcriber/blob/aacd886f92/lyrics_transcriber/types.py) 校对结果片段
  - 当前可观察结果 一句含两词的 `corrected_segments` 变成 3 个同步行，句子和单词重复，均无词时
  - 应保留的数据 选定校对后的轨道，保留父行并把 `words` 挂到行内。区分秒字段 `start_time` 和 `end_time`
- 样本和依据 **[JamendoLyrics](https://github.com/f90/jamendolyrics)**
  - 当前可观察结果 逐行 CSV 正确。逐词 CSV 把 `nan` 和 `2.5` 当作歌词，旁边的 TXT 单独读成无时间正文
  - 应保留的数据 逐词表只有时间与断句信息，要配对每行一词的 `.words.txt`。缺文件或词数不符时停止配对，保留可用的逐行版本

### 公开样本交叉检查

从下列固定版本读取四个公开文件，在独立临时目录用同一套读取函数复查。只记录计数，未把原歌词放进仓库。离线脚本不下载这些文件。

| 原始文件 | 输入 | 当前回读 |
| --- | --- | --- |
| [ALRC 作者测试文件](https://github.com/kengwang/ALRC/blob/9f5afe5ba3/examples/csharp/ALRC/ALRC.Tests/Case/alrc/sayonarahikari.alrc) | 40 个行对象，包含间奏 | 原后缀和 JSON 副本都读取失败 |
| [SXF 多语言示例](https://github.com/sonoxus/sxf/blob/00d43ca62e/examples/02-line-synced-translations.sxf) | 3 个行对象 | JSON 副本读取失败 |
| [Jamendo 逐行表](https://github.com/f90/jamendolyrics/blob/f093b7a74e/annotations/lines/Avercage_-_Embers.csv) | 42 行 | 42 个有时间的显示行，未逐字校勘 |
| [同曲逐词表](https://github.com/f90/jamendolyrics/blob/f093b7a74e/annotations/words/Avercage_-_Embers.csv) | 189 行 | 189 个有时间的显示行，**全部**为数字或 `nan`。仅统计同步行数会误报成功 |

## 还值得接入的同步格式与容器

这部分是实现对照，尚未逐项使用原生文件验证。普通歌词可以直接按时间显示，工程、谱面和多文件组合则要先恢复时间轴。来源列给出核对入口。

- 生态与依据 [VividLyrics Editor](https://github.com/raynebc/editor-on-fire/blob/master/src/foflc/VL_parse.c)
  - 文件或字段 `.vl`
  - 能取回什么，限制在哪里 二进制文本块与同步点，可细到音节。要从文本区间恢复词时，校验长度、索引和偏移单位
- 生态与依据 **[JamBand](https://github.com/raynebc/editor-on-fire/blob/master/src/foflc/JB_parse.c)**
  - 文件或字段 `.jb`
  - 能取回什么，限制在哪里 文本音符、音节和时间，注意音高标记和 `ENDFILE`
- 生态与依据 [Vocal Rhythm](https://github.com/raynebc/editor-on-fire/blob/master/src/foflc/readme.txt)
  - 文件或字段 节奏 MIDI + 带音高的歌词 TXT
  - 能取回什么，限制在哪里 音符提供开始和持续，文本按次序配对。两边个数不一致时禁止默默错位
- 生态与依据 [Rock Band / FoFiX](https://github.com/raynebc/editor-on-fire/blob/master/src/foflc/Midi_parse.c)
  - 文件或字段 游戏 MIDI 的唱词轨
  - 能取回什么，限制在哪里 [通用 MIDI 读取](../../src/services/lyrics/extraText.ts)能取文本事件，还需按人声轨、乐句、延音和音符长度解释，排除舞台事件
- 生态与依据 [Rocksmith 2014](https://github.com/raynebc/editor-on-fire/blob/master/src/foflc/RS_parse.c)
  - 文件或字段 `.xml` 的 RS2 变体
  - 能取回什么，限制在哪里 与前表 Rocksmith 同一族，另处理表示分句的加号。不要套用到所有 XML
- 生态与依据 [Karaoke Lyrics Editor](https://github.com/gyunaev/karlyriceditor/blob/master/src/project.cpp)
  - 文件或字段 `.kleproj`
  - 能取回什么，限制在哪里 工程中的新、旧歌词块。限定版本和键，避免加载其中的音视频或其他工程资源
- 生态与依据 [Nomad Karaoke CDG 作曲配置](https://github.com/nomadkaraoke/karaoke-gen/blob/8099269a1a/karaoke_gen/lyrics_transcriber/output/cdgmaker/config.py)
  - 文件或字段 `.toml`
  - 能取回什么，限制在哪里 `lyrics` 内有文本、歌手和同步数组。[写出实现](https://github.com/nomadkaraoke/karaoke-gen/blob/8099269a1a/karaoke_gen/lyrics_transcriber/output/cdg.py)用百分之一秒。可读制作稿，避免从 CD+G 画面猜字
- 生态与依据 [clj-karaoke-lyrics](https://github.com/baskeboler/clj-karaoke-lyrics/blob/0da49be15c/src/clj_karaoke/song_data_specs.cljc)
  - 文件或字段 JSON、EDN
  - 能取回什么，限制在哪里 `frames → events` 的分段、偏移、tick 和文本。优先 JSON，EDN 只读数据子集
- 生态与依据 [Spicy Lyrics 内部结构](https://github.com/Spikerko/spicy-lyrics/blob/710ce3fdce/src/utils/Lyrics/lyrics.ts)
  - 文件或字段 结构化对象
  - 能取回什么，限制在哪里 有前景音节、起止和背景声部。待确认稳定的用户导出样本和单位，内部接口暂不列为通用文件标准
- 生态与依据 [Windows Media 属性表](https://learn.microsoft.com/en-us/windows/win32/wmformat/attribute-list)及[标签映射](https://learn.microsoft.com/en-us/windows/win32/wmformat/id3-tag-support)
  - 文件或字段 ASF/WMA 的 `WM/Lyrics_Synchronised`
  - 能取回什么，限制在哪里 独立二进制同步属性。当前文本入口和 `WM/Lyrics` 映射不足以证明已读此字段，要先用含该属性的文件验证底层标签库
- 生态与依据 [RhythmicaLyrics](https://suwa.pupu.jp/Howto/RhythmicaLyrics/manual/doc/function/saveas.html)
  - 文件或字段 `.rlf`、txt2ass 用 `.kra`、さくら及春日 TXT
  - 能取回什么，限制在哪里 编辑工程与不同输出方言各需样例。[两种注音语法](https://github.com/keisuke-okb/lrc2exo-python)应分开识别。只取文字和时间，忽略嵌入脚本
- 生态与依据 **[泰国 EMK](https://github.com/sullerandras/karaoke)**
  - 文件或字段 `.emk`
  - 能取回什么，限制在哪里 有播放器实现，需核对具体版本和合法导出的可读样本。与 NCN 三件套分开处理，受保护内容不纳入
- 生态与依据 **[DALI](https://github.com/gabolsgabs/DALI)**
  - 文件或字段 多层时间标注
  - 能取回什么，限制在哪里 有音符、词、行和段落层次。只建议接入可核验的纯数据导出，不直接反序列化外部 Python 对象

### 同名和同后缀容易混淆的情形

- [Lyrics Next 转换器](https://github.com/MiaowCham/ttml-lrcn/blob/2143455666/ttml_to_lrcn.py)允许多种括号、前置及后置时间，也可输出兼容记法。前置标签中的第二项可以是结束时间，后置变体可以是时长。先按版本和声明区分，再核对同一词的终点。
- `.alrc` 需先区分具备 `$schema`、行数组和合法字段的 Kengwang JSON，再走现有 A2 文本路径。仅把 `.alrc` 加到后缀清单不会解决重名。`.kra` 也可能是绘图工程，必须拒绝无时间标签的二进制。
- 日文 `@Ruby` 有适用时间范围。同一词在两段唱法不同时，不能做全局替换。保留原文位置和读音，可接到现有 `furigana` 字段。若要单独给假名做逐拍高亮，需额外保留假名时间。
- 同一首歌可能同时有逐行、逐词、翻译和和声版。先按结构验证歌词，再评估时间精度。把列名、数字标记和整段 JSON 当歌词，会让错误文件在同名匹配时盖过正确的 LRC。

## 可从歌声合成工程提取的 25 项候选

逐个核对了 [LibreSVIP 的插件目录](https://github.com/SoulMelody/LibreSVIP/tree/bbba98f10c/libresvip/plugins)、插件声明和下表链接的读取代码，对照轻音的[歌声工程读取](../../src/services/lyrics/vocalProjects.ts)、[二进制读取](../../src/services/lyrics/binaryVocals.ts)及[回归用例](../../tests/unit/vocal-projects.test.ts)。一行代表一个输入插件，同一插件的模板合并计算。这里的 25 项包含前表的 OpenSVIP JSON，**不能当作 25 种独立同步歌词标准**。

建议先接收用户主动选择的单曲工程。对同一轨按速度变化分段换算，校正前置小节、片段偏移、连音和重叠声部。工程时间与成品录音可能有剪辑差，要保留用户校时能力。除 OpenSVIP JSON 最小字段外均为实现对照，未逐款检查原生文件。

| 读取实现 | 输入 |
| --- | --- |
| [ACE 虚拟歌姬（移动版）](https://github.com/SoulMelody/LibreSVIP/blob/bbba98f10c/libresvip/plugins/ace/ace_parser.py) | `.ace`<br>**提取要点**　仅考虑可读的原始工程，选择文本唱词 |
| [ACE Studio](https://github.com/SoulMelody/LibreSVIP/blob/bbba98f10c/libresvip/plugins/acep/ace_studio_parser.py) | `.acep .acet`<br>**提取要点**　工程与模板同族，区分歌词、拼音和延音 |
| [AISingers](https://github.com/SoulMelody/LibreSVIP/blob/bbba98f10c/libresvip/plugins/aisp/aisingers_parser.py) | `.aisp`<br>**提取要点**　歌声音符上的歌词和起止 |
| [CeVIO 单轨](https://github.com/SoulMelody/LibreSVIP/blob/bbba98f10c/libresvip/plugins/ccst/ccst_parser.py) | `.ccst`<br>**提取要点**　读取单轨音符和歌词，单独核验起始位置。区别于已有 CCS 工程 |
| [DiffSinger](https://github.com/SoulMelody/LibreSVIP/blob/bbba98f10c/libresvip/plugins/ds/diffsinger_parser.py) | `.ds`<br>**提取要点**　仅在存在可对齐正文时提取。连音、音素、休止需分别处理 |
| [DiffScope DSPX](https://github.com/SoulMelody/LibreSVIP/blob/bbba98f10c/libresvip/plugins/dspx/dspx_parser.py) | `.dspx`<br>**提取要点**　将片段起点与音符位置合并，多段不能都从零开始 |
| [OpenSVIP 标准模型](https://github.com/SoulMelody/LibreSVIP/blob/bbba98f10c/libresvip/plugins/json/jsonsvip_converter.py) | `.json`<br>**提取要点**　先识别歌声轨和速度表。前表有自制样本 |
| [MUTA](https://github.com/SoulMelody/LibreSVIP/blob/bbba98f10c/libresvip/plugins/mtp/muta_parser.py) | `.mtp`<br>**提取要点**　区分歌词字符和发音数据 |
| [袅袅 NIAONiao](https://github.com/SoulMelody/LibreSVIP/blob/bbba98f10c/libresvip/plugins/nn/niaoniao_parser.py) | `.nn`<br>**提取要点**　歌词、音高和相对时值 |
| [Pocket Singer](https://github.com/SoulMelody/LibreSVIP/blob/bbba98f10c/libresvip/plugins/ps_project/pocket_singer_parser.py) | `.ps_project`<br>**提取要点**　按字素索引找正文，一字多音符时去重 |
| [X Studio 旧版](https://github.com/SoulMelody/LibreSVIP/blob/bbba98f10c/libresvip/plugins/svip/binsvip_parser.py) | `.svip`<br>**提取要点**　二进制歌声轨，需要受限的字段读取器 |
| [网易云音乐·X Studio](https://github.com/SoulMelody/LibreSVIP/blob/bbba98f10c/libresvip/plugins/svip3/svip3_parser.py) | `.svip3`<br>**提取要点**　与旧版分开处理，保存歌词和读音 |
| [TuneLab 早期工程](https://github.com/SoulMelody/LibreSVIP/blob/bbba98f10c/libresvip/plugins/tlp/tunelab_parser.py) | `.tlp`<br>**提取要点**　音符位置、唱词和读音 |
| [TuneLab 新版工程](https://github.com/SoulMelody/LibreSVIP/blob/bbba98f10c/libresvip/plugins/tlpx/tunelab_parser.py) | `.tlpx`<br>**提取要点**　轨道、片段、唱词和发音，与旧版分别验证 |
| [VoiSona Mobile](https://github.com/SoulMelody/LibreSVIP/blob/bbba98f10c/libresvip/plugins/tsmsln/voisona_mobile_parser.py) | `.tsmsln`<br>**提取要点**　移动工程内音符的歌词、音素和速度 |
| [VoiSona 工程](https://github.com/SoulMelody/LibreSVIP/blob/bbba98f10c/libresvip/plugins/tssprj/voisona_parser.py) | `.tssprj`<br>**提取要点**　工程结构单独识别，不与已支持的 TSSolution 混同 |
| [VOX Factory](https://github.com/SoulMelody/LibreSVIP/blob/bbba98f10c/libresvip/plugins/vfp/vox_factory_parser.py) | `.vfp`<br>**提取要点**　检查音符名称是否为唱词，过滤空轨 |
| [Vogen](https://github.com/SoulMelody/LibreSVIP/blob/bbba98f10c/libresvip/plugins/vog/vogen_parser.py) | `.vog`<br>**提取要点**　字词与发音、轨道起点和音符长度 |
| [VOCALOID VPRX](https://github.com/SoulMelody/LibreSVIP/blob/bbba98f10c/libresvip/plugins/vprx/vprx_parser.py) | `.vprx`<br>**提取要点**　提取实际填写的唱词，排除读取器补出的默认音节 |
| [VocalShifter](https://github.com/SoulMelody/LibreSVIP/blob/bbba98f10c/libresvip/plugins/vshp/vocalshifter_parser.py) | `.vshp`<br>**提取要点**　有含义的标签才可作为唱词，需要核对原工程 |
| [VocalSharp](https://github.com/SoulMelody/LibreSVIP/blob/bbba98f10c/libresvip/plugins/vspx/vspx_parser.py) | `.vspx`<br>**提取要点**　音符歌词、歌词对应时值和节拍 |
| [VOICEVOX](https://github.com/SoulMelody/LibreSVIP/blob/bbba98f10c/libresvip/plugins/vvproj/voicevox_parser.py) | `.vvproj`<br>**提取要点**　只考虑含有歌词音符的歌唱轨 |
| [VX-β](https://github.com/SoulMelody/LibreSVIP/blob/bbba98f10c/libresvip/plugins/vxf/vx_beta_parser.py) | `.vxf`<br>**提取要点**　歌词事件与音符按序号匹配 |
| [Cadencii](https://github.com/SoulMelody/LibreSVIP/blob/bbba98f10c/libresvip/plugins/xvsq/cadencii_parser.py) | `.xvsq`<br>**提取要点**　读取歌词句柄中的正文，区分音素 |
| [Yuan77](https://github.com/SoulMelody/LibreSVIP/blob/bbba98f10c/libresvip/plugins/y77/y77_parser.py) | `.y77`<br>**提取要点**　从音符读出唱词，核验读音和时长 |

### 另有唱词的乐谱

| 来源 | 适配边界 |
| --- | --- |
| [Guitar Pro 旧式谱](https://github.com/CoderLine/alphaTab/blob/7e56b9ff5a/packages/alphatab/src/importer/Gp3To5Importer.ts)及 [GPIF](https://github.com/CoderLine/alphaTab/blob/7e56b9ff5a/packages/alphatab/src/importer/GpifParser.ts) | 先核对含歌词的 GP4、GP5、GPX、GP。按起始小节和发声音符对齐，多节歌词和反复记号分开处理 |
| [Humdrum 的歌词与文字](https://www.humdrum.org/Humdrum/guide27.html) | `.krn .hum` 等按列解释 `**text` 与同谱的节奏列，避免把分析注释一同导入 |
| [NoteWorthy Composer](https://github.com/musescore/nwc2musicxml) | 优先 `.nwctxt` 的歌词段，按乐谱分配音节。已有转换器可用于与 MusicXML 对照，旧二进制版本另验 |

## 能提供正文的歌本、排练和投影文件

这些格式适合手动导入、逐行阅读与二次打轴。大多数可恢复段落、合唱、和弦或排练顺序，缺少与某个录音绑定的精确演唱时间。不能用幻灯片序号、拍号或平均句长编造时间。现有 TXT、RTF 和通用 XML 可能已能抽出部分文字，尚需逐款验证段落保真度。

**文件族与依据 · 可读范围及需要保留的结构**

- **[OnSong](https://www.onsongapp.com/docs/2023/features/formats/onsong/)** `.onsong` 文本，区分曲目信息、段落、和弦、歌词与编排
- **[SongPro 开放文本](https://songspro.github.io/)** 识别标题、段落、行内和弦和正文。与同名投影软件的文本导出分开核验
- **[LaTeX Songs](https://songs.sourceforge.net/)** 静态提取歌曲、主歌、副歌与和弦标记，禁止执行 TeX 或加载外部文件
- **[OpenLP 的歌曲导入器](https://gitlab.com/openlp/openlp/-/blob/master/openlp/plugins/songs/lib/importer.py)登记的单曲与歌本** CCLI/SongSelect `.usr .txt .bin`、DreamBeam XML、EasySlides XML、Foilpresenter `.foil`、LyriX TXT、PowerPraise `.ppl`、PowerSong 1.0、PresentationManager 和 SongBeamer 两种 `.sng`、Singing the Faith TXT、SongPro TXT、Songs of Fellowship RTF
- **[OpenLP 导入说明](https://manual.openlp.org/songs.html)与[导入器清单](https://gitlab.com/openlp/openlp/-/blob/master/openlp/plugins/songs/lib/importer.py)中的演示稿** EasyWorship `.ews .ewsx`、ProPresenter `.pro4 .pro5 .pro6`、SongShow Plus `.sbsong`、SundayPlus `.ptf`、VideoPsalm JSON、Words of Worship `.wsg .wow-song`、Datasoul `.song`。选定歌曲后再提取歌词，过滤页脚和操作提示
- **[ProPresenter 7 社区结构](https://github.com/greyshirtguy/ProPresenter7-Proto)** 新一代结构需单独验证。`.pro` 与轻音已有的 ChordPro 后缀冲突，不能直接按纯文本兜底
- **[OpenLP 歌库和导出表](https://gitlab.com/openlp/openlp/-/blob/master/openlp/plugins/songs/lib/importer.py)** OpenLP SQLite、EasyWorship 2007/2009 与 6/7 数据库、LiveWorship XML 转储、MediaShout、OPS Pro、WorshipCenter Pro 的 MDB、Worship Assistant 和 ZionWorx CSV。只适合用户主动选择的批量迁移，不应扫描歌曲旁的数据库

## 应排除和继续核实的项目

- **已有读取路径。** 常规 LRC、LRC A2、QRC、KRC、YRC、TTML、AMLL、Lyricify、Lyricsfile YAML、Spotify 和 Musixmatch 的部分 JSON、OpenLyrics、OpenSong、ChordPro、SingStar、常规 UltraStar、MIDI/KAR、MusicXML、MEI、ABC、LilyPond 均不能整体列为缺失。不同版本与方言仍需按字段测试。
- **曾经缺失，现已部分支持。** [上次复测](lyric-format-audit.md#修复后复测)已有 HRC、LRCWY、KBP、含明文 Song.ini 的 KFN、Karaoke Mugen 清单、已知 KDTX 载荷及多种歌声工程。VSQ、VSQX、VPR、UST、USTX、UFData、CCS、SVP、S5P、PPSF、DeepVocal 5、VoiSona TSSolution、MuseScore MSCX 和 MSCZ 不重复统计。
- **位图与引用文件。** CD+G 和图形字幕可以保留图形时间，不等于可搜索、可逐字复制的歌词。只引用另一份 ASS、LRC 或 TTML 的清单要检查引用是否能安全定位，不能当成新的词时语法。
- **待样本。** [PowerKaraoke 的 PK2 工程](https://www.powerkaraoke.com/help/karaokecdgcreator/file.html)、[早期编辑器提到的导入格式](https://github.com/gyunaev/karlyriceditor)、[Encore! Lyric](https://github.com/gyunaev/spivak)及不同客户端的专用缓存，先核对软件版本、合法导出方式和明文样本。受保护的内容不在本调查的可接入结论内。
- **提案与别名。** [XML 风格的 LRCv2 提案](https://github.com/marz1877/LRCv2)与常见增强 LRC 未必相同。不能仅凭名为 LRCv2、ALRC、Karaoke XML、LYR 就认定是同一种语法。普通 TXT 换后缀、编码不同、同一格式放进 ZIP 均不独立计数。

## 建议接入顺序与验收

1. **先修静默误读。** 把前表中会倒序、错位、重复和显示数字的输入变成回归测试。重点检查最终正文、首尾毫秒、词边界、假名、声部及点击定位。缺少配套文件时应给出明确原因，并允许继续使用原有逐行歌词。
2. **再扩充独立歌词。** 先做 Lyrics Next、Kengwang ALRC、SXF、日文注音和 KOK，再处理 VL。给 JSON、TXT、XML 添加明确的结构识别条件，准备同后缀其他格式作反例。导入、同名匹配和下载各自决定是否开放。
3. **再做游戏和制作稿。** Rocksmith、Guitar Praise、Clone Hero、NCN、JAMS 和歌声工程按来源分别验证。至少覆盖变速、休止、连音、重唱、偏移、组合字符、缺少配套文件与空轨。只处理选中目录内的配套文件，限制压缩展开量、对象数量和嵌套深度。
4. **最后考虑歌本迁移。** 没有时间信息的文件进入正文模式。公开实现只能证明存在可参考的读取方法，正式接入前仍需核对许可和真实导出文件。本次调查未更改应用行为，未做外部编辑器往返测试、播放器画面或音频同步验收。
