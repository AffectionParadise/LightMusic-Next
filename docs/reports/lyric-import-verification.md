# 歌词导入与时间轴逐项实测

2026-12-21 · Windows · Node.js 26.15.1 · 参照[原调查及各格式规范](lyric-format-landscape.md)

> 此处保留首轮测试结果。末节中 PK2、RLF、さくら、LRCv2 及 Encore! Lyric 的后续进展见[工程原件与时间轴复测](lyric-projects.md)。

在播放页歌词菜单选择「打开歌词文件」。自动匹配按[本地后缀清单](../../src/shared/lyricFiles.ts)尝试同名文件。歌库、配置、专用歌声工程和 Guitar Pro 谱面请手动选择。多曲歌库按当前曲名匹配，忽略首尾空格和大小写，重名或找不到时停止。可改用单曲导出。取消或读取失败时保留原歌词。文件导入不更改下载格式、歌曲标签和原文件。

**验证分为三层。** [回归探针](../../scripts/probe-lyric-gaps.mjs)经文件入口检查原调查的 17 组缺口及对照文件。[单元测试](../../tests/unit/lyric-imports.test.ts)用独立构造的字节、文档、工程和目录验证可读子集与错误输入。[联网回读](../../tests/live/lyric-imports.mjs)对照公开原件的时间和文字，另有下文注明的临时抽样。所有时间按解析后的秒数或换算回的整数毫秒断言。未用原制作软件逐版本来回保存，未做桌面音画同步或发行件验收。

## 原调查的 17 组缺口

| 输入 | 实测结果 |
| --- | --- |
| Lyrics Next `.lrcn`、有标记的 LRC | 1.250～2.500 秒，第二词 1.750 秒。另测行 ID 关联译文、音译、背景声，以及声明为 QRC、Lyricify Syllable 的毫秒时长。 |
| Kengwang ALRC v1 `.alrc .json` | [ALRC 原件](https://github.com/kengwang/ALRC/tree/9f5afe5ba3/examples/csharp/ALRC/ALRC.Tests/Case/alrc)中有 28 行有效唱词，179 个词的文字、起止毫秒逐项相等。保留原 LRC A2 文本入口。 |
| Sonoxus SXF v1 `.sxf .json` | [官方示例](https://github.com/sonoxus/sxf/blob/00d43ca62e/examples/02-line-synced-translations.sxf)的 3 行正文、行译文与起止时间相等。另测逐词、多人、背景角色和无时间正文。 |
| 日文时间标签 `.kra .lrc` | 同一句只出现一次，收尾标签给出终点。单独检查 `@Ruby` 只作用于指定复唱区间。 |
| Spivak KOK `.kok .txt` | 小数逗号解析为秒，两个词从 1.250 和 1.750 秒开始。末词缺少终点时不推算歌曲长度。 |
| PowerKaraoke 文本导出 | 两列时间按秒读，去掉行尾标记并合并词内连字符。 |
| 泰国 NCN | 同名 MID、LYR、CUR 分别作为入口都读出 8 个同步单元。另测泰文组合符、缺失配套文件及光标终点。 |
| Rocksmith、Rocksmith 2014 XML | `time + length` 得到词尾，另测加号分句。 |
| Guitar Praise XML | 显示和移除毫秒得到 1.250～2.500 秒，唱词只取 text。 |
| Clone Hero `.chart` 和同结构 TXT | 由分辨率、速度、偏移及乐句边界得到一行两词。 |
| Frets on Fire `script.txt` | 起始与时长按毫秒读，结果 1.250～2.500 秒，类型列不再入词。 |
| UltraStar 旧版相对模式 | 对每个声部累计分句偏移。第二句从误读的 0.250 秒移至 2.250 秒，晚于第一句的 1.250 秒。 |
| StepMania LRC | 同名 SM 或 SSC、颜色标记识别方言。样本竖线换行，普通 LRC 的竖线和复唱时间均保留。 |
| JAMS `.jams .json` | 歌词命名空间的起点与时长得到 1.250～2.500 秒，无唱词时拒读。 |
| OpenSVIP JSON | 从歌声轨与速度表得到两词，英文词间空格保留。 |
| Lyrics Transcriber JSON | 选择校对后的整句，两个词只出现在行内，原先的三行变为一行。 |
| JamendoLyrics CSV | [公开样本](https://github.com/f90/jamendolyrics/tree/f093b7a74e/annotations)逐行表 42 行和逐词表 189 词的文字与起止毫秒分别逐项相等，逐词表重组为 42 行。同名 `.words.txt` 优先，也接受逐词的同名 TXT。缺文件、错行数和末行未闭合均拒绝配对。 |

## 其他同步歌词和谱面

| 输入 | 验证范围 |
| --- | --- |
| VividLyrics `.vl`、JamBand `.jb`、Karaoke Lyrics Editor `.kleproj` | 分别构造 VL2 文本块与同步区、音符与 ENDFILE、编辑器新旧两种歌词键。四例均得到 1.000～1.500 秒。 |
| Vocal Rhythm、Rock Band、FoFiX | 同名 TXT 选定 MIDI 吉他轨，数量不符时报错。人声与 HARM 轨按音符起止读，另测文本事件、舞台提示和延音。 |
| Nomad Karaoke TOML、clj-karaoke JSON 和 EDN | 百分之一秒加偏移及帧内毫秒偏移都得到 1.000 秒。同步点数量不符、EDN 求值表达式拒读。 |
| Spicy Lyrics、DALI | 仅核对音节对象和行级标注的纯 JSON 子集，测试以秒为单位，结果 1.000～1.500 秒。未把内部结构认作稳定交换标准，不载入 Python 对象。 |
| [RhythmicaLyrics 文本导出](https://suwa.pupu.jp/Howto/RhythmicaLyrics/manual/doc/function/saveas.html) | 自制 txt2ass 的括号注音、春日带时间的注音、含表情控制符的时间标签文本。保留正文和注音位置，不执行脚本。假名没有单独的高亮轨。 |
| EMK | 构造 SFDS 目录和三份独立压缩数据，和 NCN 同样得到 1.000～1.500 秒的泰文组合字。 |
| [Windows Media 同步属性](https://learn.microsoft.com/en-us/windows/win32/api/mfidl/ns-mfidl-asf_flat_synchronised_lyrics) | 构造 ASF 文件头和二进制 `WM/Lyrics_Synchronised`，经过 music-metadata 后取回 1.000、1.500 秒两个词。仅测毫秒文本，无实际音频流。 |
| Guitar Pro | [alphaTab 公开测试谱](https://github.com/CoderLine/alphaTab/tree/7e56b9ff5a/packages/alphatab/test-data)的 GP5、GP7、GP8 分别读到 29、6、4 个有时长的音节。GP4 在空白谱的歌词槽写入两个自制词。GPX 把 GP7 的 GPIF 重封为 BCFS，逐个对比六个音节。无词模板拒读。未验证复杂反复与实际演出顺序，拍上文字可能包含演奏提示。 |
| Humdrum `.krn .hum`、NoteWorthy `.nwctxt` | 自制固定节奏列、单谱表的休止后音符均为 1.000～1.500 秒。NWC 无法一一对齐时留文字，不还原复杂谱面。 |

## 歌声工程

以下每项都用[工程样本](../../tests/unit/lyric-imports.test.ts)调用本地解码和播放器解析函数，逐个断言正文「海」、开始 1.000 秒、词尾 1.500 秒。按[原调查](lyric-format-landscape.md)的 25 个读取器分组。ACE Studio 另测模板，因此有 26 个正向输入。这里只确认构造样本中的结构，未收集到每个软件的原生工程。

| 工程 | 实际输入与覆盖字段 |
| --- | --- |
| ACE 移动版 | `.ace` 明文音符的开始、结束和正文 |
| ACE Studio | `.acep` 压缩 JSON、`.acet` 的 ACEP2 头与压缩 CBOR |
| AISingers | `.aisp` 头与数据两部分，叠加片段和音符位置 |
| CeVIO | `.ccst` 单轨 XML 的速度、Clock、Duration |
| DiffSinger | `.ds` 带正文的两个连音音符合成一词 |
| DiffScope | `.dspx` 片段起点与内部裁剪位置 |
| OpenSVIP | `.json` 歌声轨与速度表，另有上表的双词用例 |
| MUTA | `.mtp` 二进制速度、起始小节与唱词记录 |
| 袅袅 | `.nn` 版本 19 的字、读音和时值 |
| Pocket Singer | `.ps_project` 无保护的 config.json，按字素索引合并延音 |
| 旧版 X Studio | `.svip` 受限数据记录读取，不实例化工程对象 |
| 网易云音乐·X Studio | `.svip3` protobuf 歌声轨和片段 |
| TuneLab | `.tlp` JSON，另测变速跨越长音后结束于 1.750 秒，以及带读音的延音 |
| TuneLab 新版 | `.tlpx` CBOR 的轨道和片段 |
| VoiSona Mobile | `.tsmsln` 移动版嵌套声部 |
| VoiSona | `.tssprj` 单独的工程数据 |
| VOX Factory | `.vfp` 包内 project.json，片段偏移及音符名称 |
| Vogen | `.vog` 包内 chart.json 的速度和音符 |
| VOCALOID | `.vprx` 包内 Project/sequence.json 的速度、片段和实际歌词 |
| VocalShifter | `.vshp` 含文字标签的时间区间，仅能确定标签内容 |
| VocalSharp | `.vspx` XML 的分辨率与 Note |
| VOICEVOX | `.vvproj` song 对象的歌唱轨 |
| VX-β | `.vxf` 音符和按索引关联的歌词事件 |
| Cadencii | `.xvsq` 音符和 LyricHandle 的 Phrase |
| Yuan77 | `.y77` 歌词与音符长度 |

## 歌本、投影与数据库

[OpenLP 公共样本库](https://gitlab.com/openlp/openlp/-/tree/master/tests/resources/songs)的测试文件仅保存在临时目录。下表的「匹配」指与对应 JSON 的 verses 顺序拼接后，忽略大小写并仅保留字母和数字，逐字比较通过。只列行数的项目确认提取出非空正文，没有同文件的逐字金标准。歌本无时钟时不生成虚构时间。

| 文件 | 验证结果 |
| --- | --- |
| OnSong、SongPro 开放文本、LaTeX Songs | 自制 `.onsong .songpro .tex`，过滤元信息、和弦与结构标记。另测 LaTeX 多曲选曲，不执行 TeX。 |
| CCLI / SongSelect | 自制 USR、BIN 核对换行。公开 TXT 8 行匹配，BIN 8 行。 |
| DreamBeam、EasySlides、Foilpresenter | 自制 XML、FOIL 校验正文元素。公开 EasySlides 18 行，另测多曲按标题筛选。 |
| LyriX、Singing the Faith、SongPro 投影导出 | 公开 TXT 分别读取 20、4、24 行。后两份匹配。 |
| PowerPraise、PowerSong、两种 SNG | 公开 PPL 24 行、PresentationManager 20 行匹配。SongBeamer 20 行。自制 PowerSong 的 TITLE 和 PART 分离。 |
| Songs of Fellowship | 自制 RTF 过滤样式和元信息，核对两行。只验证单曲文本，未验证整本复杂排版。 |
| ProPresenter | 公开 PRO4、PRO5、PRO6 各 28 行匹配。PRO7 依[社区结构](https://github.com/greyshirtguy/ProPresenter7-Proto)构造嵌套 RTF，单独识别二进制 `.pro`，保留 ChordPro。 |
| EasyWorship 演示稿 | 公开 EWS 和 EWSX 各取出 36 行。旧 EWS 仅接受单份可识别的 RTF。 |
| SongShow Plus、SundayPlus、Datasoul | 公开 SBSONG、PTF、SONG 分别为 20、16、16 行，均匹配。 |
| VideoPsalm、Words of Worship | 公开 JSON 36 行，WSG 9 行，WOW-SONG 24 行匹配。 |
| OpenLP、LiveWorship | 公开 SQLite 24 行匹配。公开 XML 转储按两个曲名分别得到 16 和 20 行。 |
| EasyWorship 歌库 | 公开 Paradox Songs.DB 与 Songs.MB 配对，按曲名得到 16、16、36 行。另构造新版 SQLite Songs.db 与 SongWords.db，验证歌曲关联。 |
| MediaShout、OPS Pro、WorshipCenter Pro | 用 Jackcess 4.0.7 分别生成三个无密码 Access 2000 文件，验证 Verses 排序、Lyrics 版本选择、`__SONGDATA` 换行。三个实际 MDB 均只返回预期的两行。未验证供应商原库。 |
| Worship Assistant、ZionWorx | 公开 CSV 分别 24 和 17 行，均匹配。另测找不到曲名时拒绝拼接其他曲目。 |

## 复测与边界

```sh
node scripts/probe-lyric-gaps.mjs --check
npm test -- tests/unit/lyric-imports.test.ts
node scripts/audit-lyric-formats.mjs --check
node tests/live/lyric-imports.mjs
```

- 本次 29 份探针和 94 个单测通过，旧回读审计通过。Electron 45.7.0 内置 Node.js 24.23.0 以 Node 模式重跑探针与公开谱面、歌本抽样。联网脚本覆盖 ALRC、SXF、Jamendo、Guitar Pro 和六份 OpenLP 文件，其余公开歌本和三份 MDB 为本次单独抽样。联网需要访问 GitHub、GitLab，样本下载失败时不能据此判定解析失败。
- 全量测试通过 2,906 项，跳过 14 项。类型检查、Lint 和生产构建通过。新增 alphaTab、mdb-reader、smol-toml、cbor2 分别用于谱面、Access、TOML、CBOR，按需加载，无需用户安装原制作软件。构建生成的 alphaTab 主进程分块约 2.57 MB，第三方说明由[清单脚本](../../scripts/notices.mjs)生成。
- 普通导入文件沿用 4,000,000 字节上限，超大工程、含采样音频的包或大型数据库可能需要先导出单曲。自动匹配不扫描旁边的 MDB、SQLite、DB 或 TOML。导入只为展示歌词，无工程写回、整库迁移或乐器音频合成。
- 尚无足够依据承诺原生读取 RhythmicaLyrics 编辑工程 `.rlf`、完整的さくら脚本语法、PK2、Encore! Lyric、XML LRCv2 提案和私有缓存。可用相应软件导出带时间的文本。受保护工程、Python 序列化对象、没有可对齐唱词的音素轨和从位图猜词均不在此次支持范围。
