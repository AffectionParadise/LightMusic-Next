# 歌词格式补充与多轨同步实测

[最新换词与回跳复测](#intel-mac-换词与回跳复测) · [定位与加载复测](#intel-mac-定位与内嵌场景复测) · [查看 Intel Mac 与多轨全量复测](#intel-mac-五组动效与多轨复测) · [多轨边界与花火首帧](#多轨边界与花火首帧复测) · [上轮 24 组文件交叉复测](#新增格式与-57-组动效交叉复测)

## 如何使用

将配套文件放在歌曲或主歌词旁，使用同一文件名加角色或语言标记。以下是一组可识别的命名，主歌词只需选一份。

| 用途 | 示例 | 其他常见标记 |
| --- | --- | --- |
| 原文 | `示例.lrc`、`示例.ttml`、`示例.amll.ttml` | 手动打开时，以实际选中的文件为主 |
| 翻译 | `示例.trans.lrc`、`示例.zh-Hans.srt` | `translation`、`tlyric`、`ts`、`译文` |
| 罗马音、拼音 | `示例.romaji.lrc`、`示例.ja-Latn.lrc` | `roma`、`roman`、`pinyin`、`zh-Latn` |
| 假名 | `示例.kana.lrc`、`示例.ja-Hira.vtt` | `furigana`、`ruby`、`ja-Kana`、`ja-Hrkt` |
| QQ 配套 QRC | `示例_qm.qrc` | 配合 `示例_qmts.qrc` 和 `示例_qmRoma.qrc` 使用 |

原文和副轨的扩展名可以不同。手动打开主歌词也会查找配套文件。只读同一目录内文件名完整匹配的普通文件，跳过链接，不递归寻找副轨。外置译文、读音、假名各选择一个有效候选，文件内已明确归属的文本优先。语言标记遵循常见的[语言与文字子标签](https://www.w3.org/International/articles/language-tags/)，支持的标记见[角色识别表](../../src/services/lyrics/vocalTrack.ts)。只有语言代码时不能据此认定为罗马音。

在设置中分别打开翻译、罗马音和假名注音。启用逐字显示后，有时间的原词、翻译和罗马音可以在同一句中按不同速度扫过。常规播放页和桌面歌词可在对应字上方逐音节点亮假名。本报告的 57 组 Folia 动效使用独立字幕区，假名作为一行读音显示。内嵌歌词在曲库扫描时读取，旧曲目若先前只保存了一轨，需重新读取该文件的标签。

## 新识别的格式与方言

| 输入 | 识别条件和读取范围 | 参考 |
| --- | --- | --- |
| LDDC JSON v1 | 识别 `version`、`info`、`tags` 和 `lyrics`。优先 `orig`，可回退到 `orig_lrc`。分别读取 `ts` 和 `roma` 的毫秒级行、词时间。缺少词时保留整行，拒绝逆序区间和不支持的版本 | [读取器](https://github.com/chenmozhijin/LDDC/blob/main/LDDC/core/parser/json_lrc.py)和[写入器](https://github.com/chenmozhijin/LDDC/blob/main/LDDC/core/converter/__init__.py) |
| LDDC ASS | 根据导出标记及 `orig / ts / roma` 样式拆轨。普通 ASS 中同时出现的多条对白继续独立处理 | [ASS 解析器](https://github.com/chenmozhijin/LDDC/blob/main/LDDC/core/parser/ass.py) |
| Advanced LRC | 在 `.alrc`、`.lrc` 和文本中识别 `{@singer:…}`、`{#vocal:…}`、多时间标签及器乐段。保留伴唱和独立歌手。原有 JSON ALRC 和 LRC A2 仍走各自的解析入口 | [Advanced LRC](https://github.com/luxluth/alrc) |
| 单层 LAB | `.lab` 的三列起止时间及标签。小数按秒处理，整数文件中结束值超过 604800 时按 HTK 的 100 纳秒换算。静音符或长停顿分句。过短的纯整数样本时基有歧义，建议改为明确的十进制秒。混用小数秒和大刻度、重叠、倒序、全上下文特征串不接受 | [pyshiro 标注说明](https://github.com/wavtechyukky/pyshiro/blob/main/README.en.md) |

LAB 按原标签呈现，不能从孤立音素恢复汉字。以上是本地读取能力，未扩大网络下载允许的后缀。验证使用自行构造的最小样本，没有从音乐服务下载受保护音频。

## 同步规则和边界

1. **先认声部和语言。** [AMLL TTML](https://amll.dev/en/guides/lyric/ttml) 中按原句标识关联译文和转写，分开处理主唱及 `x-bg` 伴唱。多语言译文优先显示中文，其他明确标注的版本保存在工程的 `alternateTexts` 中。支持内联 `x-translation`、`x-roman` 与 [TTML ruby](https://www.w3.org/TR/ttml2/#style-attribute-ruby) 的常见结构。按底文的位置定位重复字。
2. **按时间补齐缺行。** 原文和副轨独立解析。LRC 的文件偏移只扣一次，副轨自带的偏移优先。先锁定同毫秒的主行和同刻声部，再在相邻时间锚点之间保持顺序配对，允许漏行。超过 2.5 秒的孤立偏差不自动归并。大区间采用双指针，限制内存。纯文本仅在行数相符时按位置关联，缺少时间不伪造词钟。
3. **谨慎拆分同刻文本。** 参考 [LDDC 的 LRC 解析](https://github.com/chenmozhijin/LDDC/blob/main/LDDC/core/parser/lrc.py)和[本地配套规则](https://github.com/chenmozhijin/LDDC/blob/main/LDDC/core/api/lyrics/local.py)。未标记三行只在假名或韩文、汉字及拉丁字母三类能够区分时自动分类。跨语言合唱仍可能有歧义，推荐显式分轨。KRC 读音仅在非空单元和主词一一对应时借用主词时间。QRC 按汉字分组和音节时间处理，LRCX 注音索引先关联再扣偏移。
4. **保留各轨自己的时钟。** [WebVTT](https://www.w3.org/TR/webvtt1/#webvtt-cue-text) 识别整行语言标记、多对底文与读音、行内时间。普通换行不自动当译文。AMLL JSON、FIA 和 TTML 可保留注音音节。单词校对只联动位置或时间明确对应的注音，整行校对同时变换已关联的各轨和伴唱。导出 FIA 保留可再编辑的时间，离线歌词包另可写出 `.kana.lrc`。
5. **内嵌标签按内容描述分轨。** [ID3v2.4 第 4.8、4.9 节](https://id3.org/id3v2.4.0-frames)允许 USLT 和 SYLT 带语言和内容描述。应用按明确的 `translation`、`romaji`、`假名` 等约定选轨。这些名称是应用约定，标准没有规定描述符一定表示角色。单凭标签语言不猜原文和译文。未知帧时基保留可读文字。

## 如何复核

[新增的 27 项单元测试](../../tests/unit/lyric-companions.test.ts)覆盖文件解析、自动查找和手选、稀疏副轨、重复字、偏移、音频标签、校时与回读。[播放器测试](../../tests/e2e/lyric-companions.mjs)使用独立临时曲库和 24 秒静音 WAV，检查已渲染的进度，不依赖网络。先在本地构建，或将环境变量 `LIGHTMUSIC_TEST_BUILD` 指向隔离的已构建项目根目录。

```sh
node node_modules/vitest/vitest.mjs run --config vitest.config.ts tests/unit/lyric-companions.test.ts
node tests/e2e/lyric-companions.mjs
node scripts/audit-lyric-formats.mjs --check
```

Windows 完整播放器实测覆盖同名 LRC 自动匹配与 TTML 手动导入。测试句从第 1 秒到第 5 秒，主词持续 4 秒，译文、罗马音、假名分别在第 4、3、2 秒切换到第二个单元。

| 播放时刻 | 主词进度 | 两个译文单元 | 两个罗马音单元 | 两个注音单元的不透明度 |
| --- | ---: | --- | --- | --- |
| 2.5 秒 | 38% | 50%、0% | 75%、0% | 100%、55% |
| 4.5 秒 | 88% | 100%、50% | 100%、75% | 100%、91% |

进度按百分比四舍五入，注音从 46% 不透明度逐渐点亮。暂停后复查进度不变，前跳后再回到 2.5 秒得到同一结果，恢复播放后各轨继续推进。桌面窗口复核两次定位和回退后的主词、译文、罗马音进度及注音显示。

四种新增格式也在独立播放器中逐一实测。用测试替身向系统文件选择器返回本地路径，实际执行打开歌词命令、文件解码和页面渲染。LDDC JSON、LDDC ASS、Advanced LRC、LAB 的测试词均从第 1 秒持续到第 5 秒。在第 2、4 秒各显示 25%、75%，恢复播放后继续推进。两种 LDDC 文件另查译文和读音进度，Advanced LRC 另查伴唱归属。这一节记录初测，跨平台动效复测见下方。样本未覆盖所有第三方创作软件版本。

## 已有格式复测

运行 `node scripts/audit-lyric-formats.mjs --corpus --check` 需要提前准备本地字幕工具和语料。使用本地合成文件，手选 159/159、同名关联 172/172、无后缀 79/79、内嵌标签 23/23 通过。错误封装反例和 5 份广播字幕的正文核对也通过。

349 份字幕各核对五句文本和起止时间，容差 55 毫秒。295 份直接通过。余下 54 份指定已知导入参数后通过，包含指定帧率 3 份、从行首补时长 48 份、从行尾倒推 3 份。这里的 2.5 秒仅为样本时长，实际文件需使用制作时的参数。其中一份连续写有多段 `[时:分:秒] 正文` 的单行 TXT 曾被误识别为日文卡拉 OK 的百分秒，现已恢复五个正确行首。该规则限于单行文本和递增时间，保留逐字 LRC 原有解析方式。

离线导出测试把三条副轨分别写入歌词包，解包再匹配后，译文、罗马音、假名的第二个单元仍从第 1.7、1.5、1.2 秒开始。工程往返另核对局部校时、语言标记和带时间的注音。

既有回读样本与需要指定帧率、时长的格式可参阅[格式审计](lyric-format-audit.md)和[修复后逐例结果](data/lyric-formats-fixed.md)。

## 歌词标注与多语言复测

2026-12-31 在 Windows 上使用 Node.js 26.15.1 和隔离构建的 Electron 播放器复测。以下输入来自公开说明和自行构造的诊断文本。解析只读取本地文件，无需登录或请求生成服务。

### 新增的读取路径

| 文件 | 支持范围 | 时间和边界 |
| --- | --- | --- |
| [Sonic Visualiser](https://www.sonicvisualiser.org/doc/reference/5.0.1/en/) 的 `.svl` | 独立的时间点、文本或区间标注层。按模型的 `dataset` 选择有标签的事件 | 根据[模型采样率](https://github.com/sonic-visualiser/svcore/blob/default/data/model/Model.cpp)和[事件帧](https://github.com/sonic-visualiser/svcore/blob/default/base/Event.h)换算。区间终点用起始帧加长度后一次取整。跳过空标签，不加载工程引用的媒体或插件。没有时长的点不推算真实尾音 |
| [SunoAPI 时间标注](https://docs.sunoapi.org/suno-api/get-timestamped-lyrics) `.json` | `data.alignedWords`、`alignedWords` 或独立词数组。空数组可回读同层的 `lrcText` | `startS`、`endS` 为秒。保留换行和词间空格，跳过单独成行的常见段名。该接口的导出约定不代表其他同名服务 |
| [ElevenLabs 字符计时](https://elevenlabs.io/docs/api-reference/text-to-speech/convert-with-timestamps)与[强制对齐](https://elevenlabs.io/docs/api-reference/forced-alignment/create) `.json` | 读取字符与起止秒数的三组等长数组，或读取 `characters` 内的计时对象。不重复叠加词数组 | 默认原文，原文轨为空值时才取规范化版本。数组不等长、逆序或跨轨错配时不拼接。只需导出对齐字段，不需要音频数据 |
| [aeneas 同步映射](https://github.com/readbeyond/aeneas/blob/master/aeneas/syncmap/smfjson.py) `.json` | 读取 `fragments` 与分层 `children`。按段落下的句子显示，原文内可定位的子词用于逐字高亮 | 保留标点及词间空白。子词不能在原句中顺序定位时保留行时间。无时间的歌词不能靠此功能生成真实音节 |
| [Aegisub 假名卡拉 OK](https://aegisub.org/docs/latest/furigana_karaoke/) `.ass`、`.ssa` | 读取逐音节的 `底文\|假名`，独立 `#` 延续上一主词，保留假名各自的起止，去掉读音前的排版标记 | [卡拉 OK 时间](https://aegisub.org/docs/latest/ass_tags/)按百分之一秒换算。只解析数据，不运行自动化模板，不改变视频字幕排版引擎 |

字符或逐词流优先按原文件换行。完全没有换行的流遇到至少 2 秒停顿时另起一行。原始单个音节若跨行，文件没有给出换行的实际时刻，两侧沿用该音节时间。为限制资源占用，单个文本文件仍受 4,000,000 字节上限约束。新入口不增加网络下载后缀。

### 同步问题与判定

- [OpenLyrics](https://docs.openlyrics.org/en/latest/dataformat.html) 同一段落的不同 `lang`、`translit` 分开处理。保留和弦包住的歌词，按 `br`、`repeat` 和演唱次序展开。原文未计时时只在同段行数一致时对齐，缺译不会连带影响下一段。
- [SXF](https://github.com/sonoxus/sxf) 保留多种译文和读音。Color Lyrics 的 `alternatives` 按[社区记录](https://github.com/librespot-org/librespot/issues/1262)兼容等长字符串数组，先对应原始索引再移除空事件。只在总长度匹配时按 Unicode 码点或 UTF-16 单位分词，避免拆开生僻字。
- [AMLL](https://amll.dev/en/guides/lyric/ttml) 与 FIA 中，整句和逐字内容不一致时保留完整文字，不把不完整或倒序的时钟送去高亮。按主唱和伴唱分别处理。TTML 逐词嵌套注音继承所在词的时间，[分组底文](https://www.w3.org/TR/ttml2/#style-attribute-ruby)与读音逐项对应。复合词仍可有多个假名音节。
- [WebVTT](https://www.w3.org/TR/webvtt1/#webvtt-cue-text) 原文没写语言时，同一句下带整行语言标记的翻译和读音也能分开。ASS 额外支持整份文件明确使用 `Original`、`Translation`、`Romaji`、`Kana` 等样式的约定。样式名不是 ASS 标准规定的角色。普通同刻对话和未声明的样式继续分行处理。
- 已绑定同一时刻第二声部的读音，可由内容相同的副轨补全字钟。主词只有行时间时，也可按完整假名与送假名匹配。单个读音音节跨过两个底文范围时，不强行切分。副轨可使用 `.amll.ttml`、`.amll.json`、`.lyricsfile.yaml`、`.lyricsfile.yml`、`.sxf`、`.jams` 和 `.svl`，普通 YAML 与其他歌曲版本不会自动混入。

### 实测结果

[新增用例](../../tests/unit/lyric-alignment-imports.test.ts)包含 31 项。运行下列命令可检查时钟、文本、声部、错误输入与同目录查找。完整播放器使用临时曲库和静音文件，文件选择对话框返回指定的测试路径。

```sh
node node_modules/vitest/vitest.mjs run --config vitest.config.ts tests/unit/lyric-alignment-imports.test.ts tests/unit/lyric-companions.test.ts
node scripts/audit-lyric-formats.mjs --check --corpus
node tests/e2e/lyric-companions.mjs
```

- [逐例回读](data/lyric-formats-fixed.md)新增 6 组。手动选择 165/165、同名查找 178/178、无后缀识别 84/84、标签 23/23 通过。各列复用样本。字幕语料 349 份中，295 份默认参数通过，3 份指定帧率、48 份补时长、3 份倒推起点后通过。另有 5 份广播字幕通过正文检查。
- [完整播放器](../../tests/e2e/lyric-companions.mjs)分别实测 LRC、TTML、JSON 主词配 Lyricsfile 译文和 SXF 罗马音及字符时间假名、带注音续音的 ASS、FIA、WebVTT。六组在播放页和桌面歌词均达到上文 2.5 秒与 4.5 秒的独立进度，暂停、前跳、回退与恢复播放通过。
- 另核对 AMLL 局部读音未截断整句，SVL 在两行之间往返和区间终点正确，aeneas 逐词时间在第 2、4 秒的高亮为 25%、75%。本节记录最初的 Windows 验证。跨平台结果见下方交叉复测。

## Intel Mac 换词与回跳复测

2027 年 1 月 1 日至 2 日（北京时间），在 macOS 15 和 26 的 Intel 执行机上，完整播放器分别通过 **57 组原动效 × 28 份歌词**。町景回跳时主字和罗马音、假名的进度一致，sonnet 与 rings 未再出现换稿超时。两代系统的 lizi-559 均在原时限内就绪，切入耗时仍有明显波动。两代 Intel 的 WebGL2 都由 SwiftShader 绘制，硬件加速尚未通过验证。

### 第十五轮 Intel 全量复测

[独立测试提交](https://github.com/AffectionParadise/LightMusic-Next/commit/3b3237ffbd6d73efb67caa444d29fd7a5a2f2751) · [两代 Intel 作业](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53156747782) · [逐组记录与图形探测](data/lyric-companions-20270101-r3.json)

针对第十四轮 tempera 恢复播放超时，给[软件播放](../../src/renderer/src/features/lyrics/Folia.tsx)使用与町景等全屏动效相同的每秒 15 帧上限。原上限是每秒 24 帧。更低的用户设置仍有效，硬件播放、壁纸、预览和制作工具不受这项调整影响。此轮在每代 Intel 上固定分为 14、14、14、15 组。每一批都启动完整播放器，按顺序切换批内所有动效。统计范围为每代 57 组，批次之间会重启播放器。

[macOS 26 Intel 原第三批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53156747782/job/164607954109)在准备 WebGL2 时达到 35 分钟的作业上限，未启动播放器。GitHub 将原流程标为已取消。另在[独立执行机补测](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53161637198)这 14 组，按原下标 28 至 41 计入下表。[提交差异](https://github.com/AffectionParadise/LightMusic-Next/compare/3b3237ffbd6d73efb67caa444d29fd7a5a2f2751...df378fbc7f8b24cdca87ca637aaf176e7fb74c9d)只有工作流的批次选择，播放器、样本、断言和时限一致。原作业不计入动效成绩或硬件探测。

| 环境 | 通过的原动效 | 文件组合 | 可见 WebGL2 | 基准采样 | 长句 |
| --- | ---: | ---: | ---: | ---: | ---: |
| macOS 15 Intel，SwiftShader | 57/57 | 1596/1596 | 17/17 | 399/399 | 57/57 |
| macOS 26 Intel，SwiftShader | 57/57 | 1596/1596 | 17/17 | 399/399 | 57/57 |

- [macOS 15 Intel 第一批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53156747782/job/164607954144)的町景在 12 和 471 毫秒内读到 4.5 秒和 2.5 秒的目标字序与分轨进度。[第三批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53156747782/job/164607954159)的 lizi-559 在 10,528 毫秒后就绪，其中写入页面到子文档脚本启动用了 8,379 毫秒，脚本启动至就绪用了 1,762 毫秒。
- [macOS 26 Intel 第一批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53156747782/job/164607954235)的町景在 500 和 339 毫秒内读到 4.5 秒和 2.5 秒的目标字序与分轨进度。[第三批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53161637198/job/164623305648)的 lizi-559 在 5,891 毫秒后就绪，其中写入页面到子文档脚本启动用了 2,888 毫秒，脚本启动至就绪用了 2,684 毫秒。
- 两代系统的普通页和桌面歌词检查都通过。逐文件最慢的成功定位分别为 1,578、1,335 毫秒，均未超过 2 秒。两端 tempera 和町景均完成恢复播放，重点五组的每一份文件都通过两处定位。

### 第十四轮全量结果

[独立测试提交](https://github.com/AffectionParadise/LightMusic-Next/commit/f0233c8a4c5aac3bb9d1477868e1348c9c0f6358) · [完整播放器作业](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53152499440) · [逐组记录与硬件探测](data/lyric-companions-20270101-r3.json)

每个环境使用同一份自建静音 WAV 和 28 份本地歌词。每组动效另测 7 次基准采样、长句换行和回跳。文件按奇偶次序交替从 2.5 秒或 4.5 秒开始，同一位置换稿后直接读取新内容。原词、译文、罗马音和假名按各文件实际包含的轨道核验。两个位置都通过才计一个文件组合，每个环境共 1,596 个组合、3,192 个文件定位点。17 组使用原动效可见画布的 WebGL2 绘制确认。

| 环境 | 通过的原动效 | 文件组合 | 可见 WebGL2 | 基准采样 | 长句 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Windows 本机，D3D11 | 57/57 | 1596/1596 | 17/17 | 399/399 | 57/57 |
| [Windows 托管，SwiftShader](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53152499440/job/164594631637) | 33/57 | 971/1596 | 15/17 | 272/399 | 37/57 |
| [macOS 26 ARM64，虚拟 Metal](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53152499440/job/164594631638) | 57/57 | 1596/1596 | 17/17 | 399/399 | 57/57 |
| [Linux X11，SwiftShader](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53152499440/job/164594631655) | 56/57 | 1568/1596 | 17/17 | 394/399 | 56/57 |
| [Linux Wayland，SwiftShader](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53152499440/job/164594631418) | 57/57 | 1596/1596 | 17/17 | 399/399 | 57/57 |
| macOS 15 Intel，SwiftShader | 56/57 | 1568/1596 | 17/17 | 397/399 | 56/57 |
| macOS 26 Intel，SwiftShader | 57/57 | 1596/1596 | 17/17 | 399/399 | 57/57 |

- 首次基准采样仍限 6.5 秒，后续每次限 2 秒，暂停前后音频读数各须偏差小于 20 毫秒，恢复时的绘制时钟最多超出前后音频读数区间 120 毫秒。设置生效后就绪时限仍为町景 21.5 秒、其他动效 16.5 秒。
- [macOS 15 Intel 第一批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53152499440/job/164594631654)唯一的失败是 tempera 恢复播放耗时 2,480 毫秒。最慢一读耗时 1,061 毫秒，其中进入文档前 1,057 毫秒，文档内 2 毫秒。读到时内容匹配。未进入该动效的 28 份文件测试。
- [Linux X11](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53152499440/job/164594631655)的文闪在定位 6.5 秒时用了 2,211 毫秒。进入文档前等待 2,208 毫秒，文档内用时 1 毫秒，读到时匹配。这次没执行文闪的 28 份文件。同轮 tune 首次定位曾短暂未找到副轨，在原时限内恢复。
- Windows 本机 D3D11 与另建的合并副本 SwiftShader 均通过 57 组、1,596 个组合和 17 组可见 WebGL2 绘制。两轮暂停读数最大偏差均为 0 毫秒，恢复时最大偏差均为 36 毫秒。合并副本使用 24 个逻辑处理器，不能代替四核托管机。
- [Windows 托管机](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53152499440/job/164594631637)有 7 组在读取音频、布局或副轨时超时。lizi-559 收到切换请求后 5,108 毫秒就绪，但恢复播放耗时 2,280 毫秒。lizi-629 恢复时单次采样耗时 31,185 毫秒，超过 24 秒样本长度。其后 17 组全部在首次 2.5 秒音频定位处超时。这轮没有记录失败时是否更换会话。该作业的逐组计时注释在 4,096 字符处截断，数据文件只保留可完整解析的计时条目，动效结果和逐文件统计来自另外两组完整摘要。

### 重播与追加验证

[补测提交](https://github.com/AffectionParadise/LightMusic-Next/commit/aab5c93941bb0782b451fa16cfdf02b3be9913aa) · [Windows 与 X11 补测](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53155837625)

单独把静音样本定位到 23.8 秒并恢复。播放到头后会话由 1 变为 2。向会话 1 发送定位到 2.5 秒的命令，音频仍停在约 1.10 秒。向会话 2 发送同一命令，音频到达 2.5 秒。播放器在[定位入口](../../src/main/playback/sessionTransport.ts)拒绝过期会话，避免前一首歌的命令改变当前时间。

[新的取样逻辑](../../tests/helpers/folia-companion-sample.mjs)保留失败组和截止时间。只有在上一组失败、下一组尚未开始，且核实当前歌曲、暂停状态、时长和基准歌词一致时，才允许用重播后的新会话继续。组内不会换会话或补记通过。

保持第十四轮的播放器代码，Linux X11 连续复测 57 组。四核 Windows 改为四个独立进程分批验证，不能与连续跑完 57 组直接比较。

| 环境 | 通过的原动效 | 文件组合 | 可见 WebGL2 | 基准采样 | 长句 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Windows x64，SwiftShader | 48/57 | 1417/1596 | 15/17 | 386/399 | 51/57 |
| [Linux X11，SwiftShader](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53155837625/job/164605110604) | 57/57 | 1596/1596 | 17/17 | 399/399 | 57/57 |

- X11 包括文闪在内全部通过。Windows 第一批通过。[第二批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53155837625/job/164605110579)的 cappella、lizi-001、002、010、031、067 超时。该批另有一次普通页与桌面歌词联合检查在 `locator.evaluate` 等待 10 秒后超时，单列为失败。
- [第三批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53155837625/job/164605110545)的 lizi-559 用 2,769 毫秒就绪，恢复时读取音频和布局超时，耗时 19,422 毫秒。lizi-621 的 WebVTT、ElevenLabs 和 forced 超时。[第四批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53155837625/job/164605110554)的zichao恢复时音频前读用时 3,949 毫秒。
- lizi-010 和 lizi-559 超时后都检测到会话变更，后续组继续采样。Windows 合计 6 组未进入文件循环，另有 3 组的 11 个文件组合超时。没有把两轮结果拼成一次通过。

### 同为 75% 的两个字

[舞台字幕](../../src/folia/CompanionCaptions.jsx)随同一个时钟回调写入主字下标和字内进度，并更新各副轨的实际显示样式。[播放器读取](../../tests/e2e/folia-companions.mjs)同时观察字序、字内百分比和分轨进度。这样能分清整帧仍在原位置与某条副轨未推进。[回归用例](../../tests/unit/folia-companion-sample.test.ts)覆盖两个字进度相同的回跳。

| TTML-complete | 主字下标 | 字内进度 | 罗马音进度 | 假名进度 |
| --- | ---: | ---: | --- | --- |
| 4.5 秒 | 1 | 75% | 100%、75% | 100%、83.33% |
| 2.5 秒 | 0 | 75% | 75%、0% | 100%、16.67% |

第十四轮两端的町景、sonnet、rings、lizi-552、lizi-559 都通过了 28 份文件。[macOS 15 Intel](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53152499440/job/164594631654)的町景两次取样分别用时 16 和 727 毫秒，[macOS 26 Intel](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53152499440/job/164594631565)分别用时 594 和 751 毫秒，均匹配上表。单独观察 75% 会漏掉主字下标变化，也不能用主字百分比替代罗马音、假名各自的时间轴。

### 软件绘制的切换开销

- **町景**在最多四个逻辑处理器的软件环境缩减场景离屏像素量。第十四轮又为这类设备关闭场景四重采样，将阴影纹理上限设为 512 像素。保留后期抗锯齿、用户原本更低的设置和外层字幕。上一帧实际等待过栅栏且耗时至少 100 毫秒时，[调度器](../../src/folia/retireContext.ts)给时钟和字幕留出至多 100 毫秒，再交付下一张场景画面。雾笺与镜台等采用同一队列的动效也保留这个间隔。首帧与单纯长时间暂停不触发额外等待，字幕保持原有布局和时钟。
- **sonnet、tempera、文闪和 rings** 的[换稿适配](../../src/folia/pixiSong.mjs)区分同曲换词与换歌。暂停换稿复用同主题的片尾和边框，sonnet 保留图标，tempera 还要检查封面配色。文闪内嵌了一份独立的蛋彩引擎，第十二轮起也共用这一判断。rings 复用 52Hz 画布，清除旧字形和波纹时间，重新读取词稿。相同行号、同一位置换稿和清空歌词分别有[用例](../../tests/unit/folia-pixi-song.test.ts)。
- **lizi-552 → lizi-559** 的[内嵌桥接](../../third-party/folia/lizi-adapter.mjs)在已有尺寸时直接挂载，零尺寸继续等布局。收到首稿并真实绘制后才发就绪通知。软件绘制离开子文档时释放 Three 资源，不额外同步强制丢失上下文。最多四个逻辑处理器的软件设备按距离调节[烟雨江南河岸细节](../../third-party/folia/lizi-river.mjs)，近景恢复全部方块，公路首次绘制与窗口缩放使用同一倍率。硬件播放和逐帧导出不采用这套软件预算。

下表单位为毫秒，从请求切换至目标可见，包含偏好交接时间。† 表示已就绪但随后有采样超时。最后一列是 lizi-559 从写入 srcdoc 到子文档脚本启动的时间。每行只有一次切换，各轮使用的执行机不同。

| 轮次 | Intel macOS | 町景 | sonnet | rings | lizi-552 | lizi-559 | 公路写入 → 子文档启动 |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | 15 | 4938† | 1092 | 1428 | 3970 | 13032 | 280 |
| 10 | 26 | 2887 | 547 | 2520 | 7529 | 未就绪 | 未记录 |
| 11 | 15 | 2927 | 719 | 1593 | 5998 | 8445 | 5643 |
| 11 | 26 | 2848 | 246 | 1495 | 6485 | 10481 | 8561 |
| 12 | 15 | 5397† | 1458 | 1271 | 4885 | 12177 | 10479 |
| 12 | 26 | 6421† | 891 | 1450 | 9895 | 10704 | 8889 |
| 13 | 15 | 5995† | 1370 | 1642 | 5902 | 10991 | 9126 |
| 13 | 26 | 9816† | 1613 | 1975 | 6652 | 8007 | 5490 |
| 14 | 15 | 4877 | 256 | 1560 | 7671 | 5915 | 4611 |
| 14 | 26 | 5907 | 1165 | 1486 | 4987 | 1893 | 347 |
| 15 | 15 | 6456 | 1277 | 1529 | 6630 | 10528 | 8379 |
| 15 | 26 | 4886 | 919 | 884 | 3501 | 5891 | 2888 |

lizi-559 在两代系统上从第十三轮的 10,991、8,007 毫秒变为第十四轮的 5,915、1,893 毫秒，第十五轮又升至 10,528、5,891 毫秒。第十五轮 macOS 15 上，从发起卸载到移除旧页面只用了 1 毫秒，写入 srcdoc 用了 2 毫秒，其后到新文档脚本启动仍等了 8,377 毫秒。现有计时可把这段等待与公路脚本执行、着色器编译分开，但不足以进一步区分浏览器调度、旧场景命令排空和合成等待。优化后仍有慢样本，不能据单轮最快值推断稳定提速。

### 第十三轮的换稿与构建

[独立测试提交](https://github.com/AffectionParadise/LightMusic-Next/commit/dc0af2cec092adba21a36ada6688b7272681a389) · [作业结果](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53151779663)

[甜词](../../src/folia/visualizerStartup.mjs)在软件播放时复用同曲画布，暂停且时刻、词稿、字形都未变化时，每 100 毫秒最多刷新一次装饰。换稿、清空、字号和窗口变化、字体就绪及恢复播放都重新绘制。恢复播放时如首次音频和画面尚未对齐，[采样程序](../../tests/helpers/folia-companion-sample.mjs)仍返回该次错误。只有文档身份核对通过才能保留连接，下一次重新读取音频、歌词、布局，沿用本次截止时间。

本机 Windows D3D11、macOS ARM64、Linux X11 和 Wayland 各通过 57 组、1,596 个组合。Intel 的 sonnet、rings、lizi-552、lizi-559、文闪、甜词、花笺均通过全部文件。

- [macOS 15 Intel 第一批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53151779663/job/164592386326)的町景在恢复播放时用了 3,549 毫秒，最慢一读进入舞台前等待 2,523 毫秒，内容匹配。未进入文件循环，合计通过 56 组、1,568 个组合。
- [macOS 26 Intel 第一批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53151779663/job/164592386330)的町景在 alignedWords、forced 分别用了 2,297、2,457 毫秒。TTML-complete 两点在 20 和 1,195 毫秒内完成，罗马音和假名进度符合预期。tempera 的 FIA-alternates、TTML-complete 分别耗时 3,992、3,644 毫秒。合计通过 55 组、1,592 个组合。
- [Windows 托管机](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53151779663/job/164592386436)成功解包并启动了播放器。lizi-621 有 15 个文件未通过，lizi-631 恢复播放时音频前读用时 11,984 毫秒。其后 16 组全部在首个 2.5 秒音频定位超时。四核 SwiftShader 这次仅通过 39 组、1,105 个组合。

### 第十二轮的失败样本

[独立测试提交](https://github.com/AffectionParadise/LightMusic-Next/commit/0a39ef04550c3eae8980e720f35337188bd299bd) · [作业结果](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53149887992)

macOS ARM64、Linux X11 和 Wayland 均通过全部 57 组、1,596 个组合。两代 Intel 的 sonnet、tempera、rings、lizi-552、lizi-559、文闪均通过全部文件。以下超时保留为失败。进入舞台前的等待包括跨进程调度，不能把全部等待时间当成屏幕上的错词时长。

- macOS 15 Intel 通过 54 组、1,566 个组合。[町景](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53149887992/job/164586448918)切到 TTML-nested 时用时 2,228 毫秒。最慢一读耗时 2,222 毫秒，其中进入文档前 2,218 毫秒，文档内 1 毫秒，读到时内容匹配。TTML-complete 两点的字序和分轨进度均正确。[甜词和花笺](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53149887992/job/164586448963)分别在 SVL-point 和恢复播放时超时。甜词用时 2,318 毫秒，单读在文档内花了 1,861 毫秒。花笺在获取舞台时用时 2,127 毫秒，未进入文件循环。
- [macOS 26 Intel 第一批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53149887992/job/164586448905)中，町景定位 7 秒和 nebbia 恢复播放分别耗时 2,225 和 3,938 毫秒，最慢一读进入文档前分别等待 2,079 和 3,917 毫秒。两组都未进入文件循环。metaphor 切到 LAB 用时 2,233 毫秒。三次读到的内容均匹配。四批合计通过 54 组、1,539 个组合。
- [Windows 托管机](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53149887992/job/164586448863)在解包 Folia 源码时失败，未运行歌词检查。本机复现 Git Bash 的 GNU tar 处理盘符路径时重复启动子进程。[构建脚本](../../scripts/folia.mjs)改为优先调用 Windows 系统 tar，并将河岸细节模块纳入缓存校验。保持 Git 工具目录优先时已能重编译舞台。

### 第十一轮的换词与加载

[独立测试提交](https://github.com/AffectionParadise/LightMusic-Next/commit/37344684bd22b0e2bc4aaff7bc30d68032d409c3) · [作业结果](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53148061387)

这轮仅统计远端。macOS 15 Intel、macOS ARM64、Linux X11 与 Wayland 均通过全部 57 组、1,596 个组合、399 个基准采样和 17 组可见 WebGL2 绘制。两代 Intel 的町景在 TTML-complete 的原位读数分别用时 14、11 毫秒，回跳分别用时 405、480 毫秒，字序及三组百分比都正确。

[macOS 26 Intel 第四批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53148061387/job/164580729981)的文闪（wenflash）切换 SVL-point 耗时 2,029 毫秒。单次读取 2,009 毫秒，其中进入文档前 1,984 毫秒，文档内 1 毫秒，返回 24 毫秒。读到时字幕匹配。这次记录只定位到文档外等待，不能据此断定屏幕错词持续了 2 秒，也不能证明等待全由场景重建造成。

macOS 26 Intel 合计 56/57 组、1,595/1,596 个组合。失败仅限上述一次。两代 Intel 的町景、sonnet、tempera、rings、lizi-552、lizi-559 本轮均通过 28 份文件。macOS 15 和 26 上，公路新文档从写入到脚本启动分别仍隔了 5,643 和 8,561 毫秒，期间无法只靠页面内计时区分浏览器调度、上一场景资源释放和合成等待。

### 第十轮的失败与中断

[第十轮提交](https://github.com/AffectionParadise/LightMusic-Next/commit/97b1bafd629f63d33a2664a6bd4b9cdf775c7c6b) · [作业结果](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53144986592)

Windows D3D11、macOS 26 ARM64、Linux X11 和 Wayland 均通过 57 组与 1,596 个组合。Linux 两个环境的 tune 在首个定位点一度未拿到字幕，均在原时限内恢复。远端 11 个作业中 9 个通过。两代 Intel 的 sonnet、rings 均通过，以下失败另外保留。

- [macOS 15 Intel 第一批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53144986592/job/164571041506)的 tempera 换入 FIA 时耗时 3,648 毫秒，町景恢复播放用时 2,187 毫秒。最慢一次读取进入舞台前分别等待 3,469 和 1,780 毫秒，文档内分别用时 3 和 1 毫秒。读到时两者内容均匹配。町景未进入文件循环，四批合计通过 55/57 组、1,567/1,596 个组合。
- [macOS 26 Intel 第一批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53144986592/job/164571041660)的町景在 13 和 258 毫秒内读到上述两组进度。[第三批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53144986592/job/164571041814)的 lizi-559 在 15,055 毫秒发生舞台重置，此前未记录到写入新子文档，随后等候目标超时。四批合计通过 56/57 组、1,568/1,596 个组合。
- Windows SwiftShader 先单独跑过 5 组、140 个组合。全量运行中 lizi-010 切入 ElevenLabs 样本时，音频前读用时 2,617 毫秒。进程中断前保存 28 组，27 组通过，剩余 29 组没有结果。两次运行不合并计数。

### 两代 Intel 的图形能力

第十五轮的 8 个有效作业在 Electron 中各测 12 种配置，共 96 次。72 次读回正确像素，全部是 SwiftShader。其余 24 次均禁用软件回退，均未绑定成功。8 个作业都通过了原生 Metal 计算和绘制检查。原先卡在准备阶段的作业没有产生探测结果。

第十至十五轮合计 48 个有效 Intel 作业、576 次探测。其中 431 次由 SwiftShader 读回像素，144 次严格要求硬件的路径未能绑定。另 1 次是[第十四轮 macOS 26 默认路径超时](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53152499440/job/164594631565)。没有一次读回像素的 WebGL2 上下文被识别为硬件加速。

[原生 Metal 探测](../../tests/helpers/folia-intel-metal.swift)分别计算和绘制。绘制时先清黑色，再用三角形覆盖 1 × 1 的目标，拷贝到可读缓冲区并核验 RGBA。两类原生测试都在虚拟 Metal 设备上通过。设备报告 Mac1，未报告 Mac2。原生 OpenGL 普通上下文能读回像素，但没有加速标记，严格要求加速时没有合适的像素格式。

[Electron 探测](../../tests/helpers/folia-webgl-probe.mjs)在系统默认、Metal 和 OpenGL 三种路径上禁止软件回退时，均在绑定上下文处失败。允许软件绘制时能正确读回像素，实际渲染器为 SwiftShader。因此 Intel 已验证的是软件路径上的原动效。上述结果不能证明 Intel 实体显卡的 WebGL2 可用性或性能，ARM64 上的虚拟 Metal 也不能替代这项验收。

### 合并与复核范围

远端作业使用独立测试分支。工作区还有并行改动，另用隔离副本运行 Windows 完整播放器。最后一次复制覆盖 3,793 个文件，复制前后基线均为 `d81a50b9`，内容摘要和文件差异记录见数据文件的 `intelRetest.mergedPlayer`。该副本保留了栅栏失效时直接恢复、按需查找影子 DOM 等并行调整，与远端测试提交有差异。

- 合并副本在 24 个逻辑处理器上用 SwiftShader 连续通过 57 组、1,596 个文件组合、399 个基准采样、57 组长句及 17 组可见 WebGL2 绘制。普通页和桌面歌词检查通过。暂停时最大音频偏差为 0 毫秒，恢复时最大偏差为 12 毫秒，成功的文件定位最慢为 417 毫秒。町景两次 TTML-complete 采样分别用了 20 和 11 毫秒，lizi-559 在 3,145 毫秒后就绪。
- 工作区的 58 个相关测试文件共 642 个用例通过。类型、静态检查、模块依赖与中文注释检查通过。另在工作区和测试分支逐一对照 192 种帧率条件，覆盖软件与硬件、播放与预览、用户指定更低帧率等情况。
- 复测使用本地静音样本，不访问歌曲服务。逐文件进度按音频时钟和可见字幕读取。测试可以识别错词、缺轨和超时，不能代替逐帧录像或测量实体 Intel 显卡的负载。

## Intel Mac 定位与内嵌场景复测

**2027 年 1 月 1 日第九轮**中，两代 Intel Mac 的 nebbia、diorama、lizi-552、lizi-559 均通过 28 份文件和 56 个定位点，町景仍有超时。Windows、macOS ARM64、Linux 的五种环境都通过了完整清单。[全量测试提交](https://github.com/AffectionParadise/LightMusic-Next/commit/b6436f6683d361d375eb4b7618a77954a3ad46bb) · [工作流和失败作业](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53139405823) · [三轮逐项数据](data/lyric-companions-20270101-r2.json)

### 第九轮全量结果

[完整播放器](../../tests/e2e/folia-companions.mjs)使用静音 WAV、临时曲库和 28 份自建歌词，检查原词、译文、罗马音、假名及逐字进度。每种环境计划测试 57 组原动效，每份文件在 2.5 秒和 4.5 秒各测一次。两个点全过才计一个组合，共 1,596 个组合、3,192 次文件定位。另测每组 7 个基准点、长句换行及 17 组原动效的可见 WebGL2 绘制。普通播放页和桌面歌词单独验证，七种环境均通过。

| 环境 | 通过的原动效 | 文件组合 | 可见 WebGL2 | 基准采样 | 长句 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Windows x64，D3D11 | 57/57 | 1596/1596 | 17/17 | 399/399 | 57/57 |
| Windows x64，SwiftShader | 57/57 | 1596/1596 | 17/17 | 399/399 | 57/57 |
| [macOS 26 ARM64，虚拟 Metal](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53139405823/job/164553499325) | 57/57 | 1596/1596 | 17/17 | 399/399 | 57/57 |
| [Linux X11，SwiftShader](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53139405823/job/164553499248) | 57/57 | 1596/1596 | 17/17 | 399/399 | 57/57 |
| [Linux Wayland，SwiftShader](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53139405823/job/164553499354) | 57/57 | 1596/1596 | 17/17 | 399/399 | 57/57 |
| macOS 15 Intel，SwiftShader | 56/57 | 1568/1596 | 17/17 | 398/399 | 57/57 |
| macOS 26 Intel，SwiftShader | 54/57 | 1586/1596 | 17/17 | 399/399 | 57/57 |

- 远程 11 个作业中 8 个通过，3 个在播放器同步步骤失败。Intel 每代分成 4 批，核对编号无遗漏、无重复。Windows 在本机另外运行。可见 WebGL2 表示当前画布实际提交绘制，硬件加速另行检查。
- 首次基准采样时限 6.5 秒，其余采样 2 秒。暂停定位要求两次宿主音频读数与目标相差都小于 20 毫秒，恢复时要求绘制时刻落在前后音频读数区间向两端各放宽 120 毫秒的范围内。目标就绪的等待从设置生效后开始，町景为 21.5 秒，其余为 16.5 秒。下表从发出切换请求开始计时，包含设置交接。
- Windows 的 D3D11 和 SwiftShader 暂停最大偏差均为 0 毫秒，恢复播放最大区间外偏差分别为 34 和 13 毫秒。ARM64 上 tune 首次定位曾短暂缺少内容，在原时限内恢复。保留初次读数异常记录。Linux X11 使用 Xvfb 与 Openbox，Wayland 使用 Weston，播放器原生连接 Wayland。

### 五组动效的三轮对照

两代执行机均为 4 个逻辑处理器，视口 1190 × 770，像素比为 1。每格按 macOS 15、macOS 26 顺序排列。每轮独立判定，未将各轮最好成绩合并。

| 动效 | 第七轮 15 / 26 | 第八轮 15 / 26 | 第九轮 15 / 26 | 第九轮就绪耗时，15 / 26 |
| --- | --- | --- | --- | --- |
| 町景 | 换词超时 / 恢复超时 | 定位超时 / 换词超时 | 回跳超时 / 换词超时 | 4403 ms / 6408 ms |
| nebbia | 通过 / 恢复超时 | 通过 / 通过 | 通过 / 通过 | 3279 ms / 4367 ms |
| diorama | 通过 / 通过 | 通过 / 通过 | 通过 / 通过 | 202 ms / 415 ms |
| lizi-552 | 通过 / 通过 | 载入超时 / 通过 | 通过 / 通过 | 9483 ms / 6985 ms |
| lizi-559 | 通过 / 通过 | 通过 / 通过 | 通过 / 通过 | 9032 ms / 14089 ms |

**第九轮未通过的项目**

- [macOS 15 第一批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53139405823/job/164553499016)中，町景通过长句换行，在从 22 秒回跳到 2.5 秒时耗时 3,249 毫秒。单次读取的 3,240 毫秒里，进入舞台文档前占 3,226 毫秒，文档内 10 毫秒，返回 4 毫秒。读取时内容匹配，但已超时。该组未进入文件循环，少计 28 个组合。
- [macOS 26 第一批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53139405823/job/164553499269)中，町景通过 7 次基准采样，文件部分通过 20/28 份、41/56 个定位点。未通过的文件为 alignedWords、aeneas、LDDC、LRC-punctuation、LDDC-ASS、LRC-overlap、ColorLyrics-UTF16 和 TTML-complete。前三份分别耗时 2,313、2,307、3,867 毫秒，读到时内容匹配。该组最慢单次读取消耗 4,564 毫秒，进入前、文档内和返回分别为 2,203、2,355 和 6 毫秒。作业摘要限制了逐条错误的长度，无法据此断定其余五份的超时阶段和内容状态。
- 同一批 sonnet 的 LRC-punctuation 耗时 2,030 毫秒。[第二批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53139405823/job/164553499367)中 rings 的 aeneas 耗时 2,557 毫秒。两次均在时限后才读到匹配内容。上述耗时包含跨进程等待，不能直接当作屏幕上歌词落后的时长。

**两个内嵌场景的交接**

[macOS 15 第三批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53139405823/job/164553499335)和 [macOS 26 第三批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53139405823/job/164553499298)都记录到先行场景 lizi-542 完成绘制。552、559 都省去了临时 WebGL2 探测。15 上两组首次绘制确认分别在请求后 9,080 和 8,650 毫秒。26 上 552 在第 333 毫秒写入子文档，第 6,831 毫秒确认绘制。559 到第 11,731 毫秒才写入子文档，第 14,001 毫秒才确认绘制。两个场景本轮都通过，559 的交接仍较慢，不能排除偶发超时。

### 同版播放器的町景补测

[补测提交](https://github.com/AffectionParadise/LightMusic-Next/commit/7751aff4500826970118922f5456a2f028f7882c)只在独立测试分支调整工作流和采样脚本。播放器、资源和依赖锁与第九轮一致。[补测工作流](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53141271988)按 sonnet、花火、町景、nebbia 的顺序逐组检查 28 份文件。仅在 sonnet 和町景记录与最慢单次读取重叠的浏览器长帧。沿用原时限，超时判为失败。部分暂停基准在迟到后若已匹配可以继续采集，原失败保留。补测不回填全量统计。

| 环境 | 动效 | 文件组合 | 町景文件定位 | 未通过的环节 |
| --- | ---: | ---: | ---: | --- |
| Windows SwiftShader | 4/4 | 112/112 | 56/56 | 无 |
| [macOS 15 Intel](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53141271988/job/164559348044) | 3/4 | 110/112 | 54/56 | 町景的 ASS、ElevenLabs 分别在 2,166 和 3,441 毫秒后读到匹配内容 |
| [macOS 26 Intel](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53141271988/job/164559348248) | 3/4 | 110/112 | 54/56 | 町景的 SVL-region 在 2,043 毫秒后匹配。TTML-complete 用时 2,401 毫秒，仍读到前一个位置的罗马音进度 |

两台 Intel 的町景都完成 7 次基准检查和 28 份文件的两次定位尝试。15 上最慢单读为 3,428 毫秒，进入舞台前占 3,423 毫秒。与其重叠的浏览器长帧只有一帧，持续 74 毫秒。26 上最慢单读为 2,396 毫秒，进入前占 2,383 毫秒，文档内 1 毫秒，返回 12 毫秒。最近 32 帧里没有捕获与这次读取重叠的长帧。时间分布显示主要等待在进入文档前，现有数据无法把等待进一步分摊到宿主调度、进程通信和软件合成，也不能排除超出记录范围的长帧。

**两次主词进度都是 75% 的回跳。** TTML-complete 的两个字各持续两秒。4.5 秒与 2.5 秒分别在第二个字和第一个字的 75% 处。罗马音应从 `[100, 75]` 回到 `[75, 0]`，假名从 `[100, 83.33]` 回到 `[100, 16.67]`。macOS 26 的超时读数仍是前一组罗马音数值。主词仅记录了百分比，未记录字序号，不能据此认定只有罗马音滞后。Windows 三份全量记录中，57 组都按预期更新。

在本地另用同一份文件，经过真实读取、解析、舞台时间轴、[时钟](../../src/folia/stageClock.ts)和[副轨绘制回调](../../src/folia/CompanionCaptions.jsx)。用内存对象接收样式写入，模拟已迟到 2,383 毫秒的暂停时钟，100 次往返收到新位置后均同步更新。另加[等进度回跳单测](../../tests/unit/folia-stage-clock.test.ts)。这能验证收到时钟后的计算，无法重现远端调度或测量屏幕可见时刻。**町景仍未通过两代 Intel 的时限验收。**

### 定位和加载做了哪些调整

- **町景、nebbia、diorama 和 metaphor。** [绘制调度](../../src/folia/retireContext.ts)用 WebGL 栅栏检查上一帧是否完成。软件绘制仍在排队时不再提交过期画面。确实阻塞过且耗时至少 120 毫秒的常规帧完成后，先让时钟和字幕处理积压的更新。首帧和主动刷新单独处理。暂停时没有常驻帧循环的场景会再次请求绘制。释放时只回收本上下文的栅栏。
- **町景。** [切换歌词](../../src/folia/songHandover.mjs)时识别跨窗口复制后内容相同的调校，避免先按旧词稿唤醒镜头。三套街景仍按当前时间重画歌词屏。
- **nebbia。** [雨滴与凝露的离屏纹理](../../src/folia/nebbiaAdapter.mjs)跟随实际画布大小。遮罩与字形继续用原坐标。逻辑处理器至多四个时，软件渲染的场景像素比上限沿用町景的 0.375。metaphor 在两道绘制都提交后才开始等下一帧。diorama 和 metaphor 在软件播放时最多每秒 15 帧，保留用户设置的更低上限。以上限制不改变硬件播放或导出画质。
- **lizi-552 和 lizi-559。** [内嵌场景适配器](../../third-party/folia/lizi-adapter.mjs)在软件模式按实际渲染目标批量提交着色器，分次检查链接状态并读取参数，保留失败诊断。首份词稿与首次绘制均确认后才交接画面。舞台切换时若[当前可见子窗口](../../src/folia/graphics.ts)已证明 WebGL2 可用，省去一次临时上下文创建。丢失上下文、退出文档、过期窗口和无有效信号时仍按原规则探测。新场景仍要独立通过可见绘制检查。

### 第七轮定位记录

[第七轮工作流](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53133357591)通过 9 个作业。Windows 两条渲染路径、macOS 26 ARM64、Linux X11 与 Wayland 各自通过全部 57 组和 1,596 个组合。以下两批失败都在播放器同步检查步骤，未更改复测时限。

- [macOS 15 Intel 第一批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53133357591/job/164534616095)中，町景切换 TTML-nested 时读到了匹配内容，总耗时 2,122 毫秒。合计 56/57 组、1,595/1,596 个组合。
- [macOS 26 Intel 第一批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53133357591/job/164534616055)中，町景、nebbia、metaphor 恢复播放分别耗时 5,215、3,872、2,223 毫秒。前两组单次读数分别在进入舞台文档前耗费 4,559 和 3,828 毫秒。町景和 metaphor 最后读到匹配内容，nebbia 的翻译进度仍停留在暂停值。三组未进入文件循环，合计 54/57 组、1,512/1,596 个组合。
- 两代系统的 diorama 和两个 lizi 场景都通过了。15 上的 552 请求后 13,164 毫秒才记录到子文档创建，26 上的 559 为 12,645 毫秒。另在合并副本中为 Windows 软件路径增加分段计时，发现仅临时 WebGL2 探测就分别占用 1,581 和 1,196 毫秒。因此第八轮加入可见子窗口的上下文确认，保留探测和真实绘制两类事件。

### 第八轮与前一场景的交接

[第八轮工作流](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53135963936)通过 7 个作业。Windows 两条路径、macOS 26 ARM64 和 Linux 两种桌面各自通过 57 组和 1,596 个组合。两代 Intel 的 nebbia、diorama 和 lizi-559 全部通过。每个失败作业都保留播放器原本的判定。

| 系统 | 通过的原动效 | 通过的组合 | 未通过项 |
| --- | ---: | ---: | --- |
| macOS 15 Intel | 55/57 | 1540/1596 | [町景](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53135963936/job/164542743434)定位 6.5 秒时用时 2,498 毫秒，其中 2,484 毫秒在进入文档前。读到时内容匹配。[lizi-552](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53135963936/job/164542743232)载入超时。两组均未进入文件循环 |
| macOS 26 Intel | 54/57 | 1592/1596 | [第一批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53135963936/job/164542743374)町景的 ColorLyrics-UTF16 用时 2,187 毫秒，tempera 的 YAML、ALRC 分别为 2,254、3,145 毫秒。[第四批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53135963936/job/164542743170)文闪的 LRC-kana 用时 2,073 毫秒。除 ALRC 尚在等暂停绘制外，其余三次在读到时已匹配 |

macOS 15 的 lizi-552 在切换请求后第 8 毫秒开始创建临时 WebGL2 上下文，第 6,881 毫秒返回。第 6,906 毫秒才收到内嵌画布可用事件。舞台在第 15,236 毫秒重建，在第 16,360 毫秒写入子文档，第 16,581 毫秒才记录到文档创建。这次未在就绪检查时限内确认目标场景。26 的 552 与 559 分别在 11,503 和 11,975 毫秒就绪，其中 559 直到第 10,187 毫秒才写入子文档。时间标记可以区分切入、加载、提交绘制，不能据此把整段等待都归因于着色器编译。

[雷暴云砧的上游实现](../../third-party/folia/mods/lizi/lizi-542-thunderhead/stage.mjs)先发出可接收消息的信号，随后异步初始化 Three。该场景在清单中紧邻 lizi-552。第九轮要求收到词稿并完成首次绘制才交接，保留场景原有的二维回退能力。软件模式下减小体积云的离屏缓冲，暂停时直接显示完整字形。雷暴、烟雨江南和落日公路在上一帧完成前只接收新的位置与词稿，退出时释放栅栏。另在[文闪](../../src/folia/pixiStartup.mjs)复用暂停绘制队列，在[町景](../../src/folia/songHandover.mjs)首次建立二维招牌画布时声明频繁读回用途。上游暂停换行的重复绘制已有构建适配处理，本轮补上了打包后方法的回归检查。

### 硬件 WebGL2 复核

在原有 11 种组合上增加禁止软件回退的 OpenGL 路径。每轮各 8 个 Intel 作业都运行 [12 组 Electron 探测](../../tests/helpers/folia-webgl-probe.mjs)、[原生 Metal 计算](../../tests/helpers/folia-intel-metal.swift)和[原生 OpenGL 读回](../../tests/helpers/folia-intel-gl.c)。从第八轮起，加速 CGL 检查还指定 `kCGLPFANoRecovery`，筛选条件见 [Apple 的 CGL 渲染器选择说明](https://developer.apple.com/library/archive/documentation/GraphicsImaging/Conceptual/OpenGL-MacProgGuide/opengl_pixelformats/opengl_pixelformats.html)。

三轮全量合计 288 次 Electron 探测，216 次成功读回目标像素，实际渲染器全部是 SwiftShader。其余 72 次为禁止软件回退的系统默认、Metal 和 OpenGL 路径，均未读回像素。**硬件 WebGL2 成功 0 次**。虚拟 Metal 设备能完成计算内核，支持 Mac1，不支持 Mac2、Apple1、Apple4。CGL 要求加速时返回 0 个格式及错误码 10002，允许软件渲染时可在 OpenGL 4.1 核心上下文读回目标像素，但 `accelerated=0`。独立四组补测另有 24 次探测，18 次软件读回，硬件通过 0 次。这些结论仅适用于本次托管执行机。实体 Intel Mac 的硬件加速仍未验证，原生硬件验收入口继续要求硬件渲染和合成。

### 本地合并验证

独立测试分支和主工作区有并行改动。第九轮在本机另取基于 `690dc19d` 的工作区快照，核对 3,768 个文件，另对 35 个相关文件按统一换行比较，7 个文件与独立分支有差异。差异路径和两份摘要见数据中的 `mergedPlayer`。在隔离目录重新构建后，Windows SwiftShader 再次通过 57 组、1,596 个组合和 17 组可见绘制，暂停最大偏差 0 毫秒，恢复最大区间外偏差 21 毫秒。此结果与上表分开。Windows 存在并行工作负载，计时仅用于核对本次功能时限。

主工作区通过 36 个文件的 459 项定向单测、28 项集成检查、类型、静态检查、依赖方向及中文注释检查。独立测试分支另通过 13 个文件的 144 项单测，部分用例与主工作区相同。全量前的 Windows 8 组定向检查及后续四组补测均单独保存。 加入等进度回跳测试后，重新运行时钟、副轨、采样器和歌词解析相关的 4 个测试文件，64 项全部通过。

## Intel Mac 五组动效与多轨复测

[2027 年 1 月 1 日测试提交](https://github.com/AffectionParadise/LightMusic-Next/commit/9387baf84f9c77199b57fc3254a1cbd208214d1e)与[工作流](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53129280528)使用同一版播放器。Windows 在本机另测 D3D11 和 SwiftShader。完整数据见[逐项统计与历史记录](data/lyric-companions-20270101.json)。

[完整播放器测试](../../tests/e2e/folia-companions.mjs)用临时曲库、静音 WAV 和 28 份自建文件测 57 组动效。每种环境计划检查 1,596 个文件组合、3,192 次文件定位、399 次基准采样和 57 次长句。四批 Intel 作业按动效编号合并，每个系统的清单必须互不重复且覆盖全部 57 组。其他环境每套各跑一次完整清单。Linux X11 用 Xvfb 和 Openbox，Wayland 用嵌套的 Weston，播放器进程清除 `DISPLAY` 后原生连接 Wayland。每个环境也检查[普通播放页和桌面歌词](../../tests/e2e/lyric-companions.mjs)，不把这两项计入动效数。

### 第六轮全量结果

Windows 两条路径、macOS 26 ARM64、Linux X11 与 Wayland 都通过完整清单。**两代 Intel 仍未全过**，11 个远程作业中 5 个在播放器同步检查步骤失败。所有环境的普通播放页与桌面歌词均通过。Windows 两条路径的暂停定位最大音频偏差均为 0 毫秒。恢复播放时，D3D11 和 SwiftShader 的绘制时钟超出前后音频读数区间最多分别为 34 和 21 毫秒。

| 环境 | 通过的原动效 | 文件组合 | 可见 WebGL2 | 基准采样 | 长句 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Windows x64，D3D11 | 57/57 | 1596/1596 | 17/17 | 399/399 | 57/57 |
| Windows x64，SwiftShader | 57/57 | 1596/1596 | 17/17 | 399/399 | 57/57 |
| [macOS 26 ARM64，虚拟 Metal](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53129280528/job/164521842444) | 57/57 | 1596/1596 | 17/17 | 399/399 | 57/57 |
| [Linux X11，SwiftShader](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53129280528/job/164521842407) | 57/57 | 1596/1596 | 17/17 | 399/399 | 57/57 |
| [Linux Wayland，SwiftShader](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53129280528/job/164521842413) | 57/57 | 1596/1596 | 17/17 | 399/399 | 57/57 |
| macOS 15 Intel，SwiftShader | 53/57 | 1537/1596 | 16/17 | 390/399 | 55/57 |
| macOS 26 Intel，SwiftShader | 55/57 | 1567/1596 | 16/17 | 392/399 | 56/57 |

### 两代 Intel 上的五组重点动效

表中时间从发出切换请求算到确认目标就绪，包含设置传送和等待。破折号表示没有在时限内确认就绪。每份文件检查两个位置，0/56 表示尚未进入文件循环。两代执行机都报告 4 个逻辑处理器，视口为 1190 × 770，缩放倍率为 1。

| 动效 | macOS 15 就绪 | 文件定位 | macOS 26 就绪 | 文件定位 |
| --- | ---: | ---: | ---: | ---: |
| 绘光 | 948 ms | 56/56 | 80 ms | 56/56 |
| 町景 | 5890 ms | 55/56 | 4871 ms | 55/56 |
| lizi-552 | 12920 ms | 56/56 | — | 0/56 |
| lizi-559 | — | 0/56 | 1856 ms | 56/56 |
| wenflash | 4199 ms | 56/56 | 1493 ms | 56/56 |

- **绘光和 wenflash** 在两代系统都通过了基准、长句与全部文件检查。两轮连续测试中这两组均通过。
- **町景** 两端均完成 7 次基准采样、可见画布检查和长句检查，各有 27 份文件完整通过。上轮两端都停在基准定位。[macOS 15](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53129280528/job/164521842305) 的 ColorLyrics-UTF16 总耗时 2,277 毫秒，[macOS 26](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53129280528/job/164521842420) 的 ElevenLabs 总耗时 6,854 毫秒。读取时内容已匹配，但都超过 2 秒。现有采样无法区分文字何时出现在屏幕上与自动化进程何时拿到结果。
- **两个内嵌场景** 分别在 [15 的 lizi-559](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53129280528/job/164521842519) 和 [26 的 lizi-552](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53129280528/job/164521842502) 超过 16.5 秒。上轮超时的场景恰好相反。失败后未读到可用的子帧自检信息，无法从空记录确定是未挂载、绘制阻塞还是已经重建。两个场景在另一代系统各自完成了 56 次文件定位，没有用另一代结果替补。
- **其余失败** 只出现在 macOS 15。nebbia 恢复播放时采样用时 2,371 毫秒。[diorama](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53129280528/job/164521842461) 的 SVL-region 和 SXF 分别为 2,060 和 2,018 毫秒，三次均在超时后读到了匹配内容。

15 上少通过的 59 个组合中，56 个因载入或基准中断未进入文件检查，另 3 个出现定位超时。26 上少通过的 29 个组合中，28 个未进入文件检查，1 个定位超时。对已执行的文件采样，本轮没有留下明确的正文、翻译、罗马音或假名错配记录。未完成的组合仍需复测。

### 绘制与换词改动

| 场景 | 处理方式 |
| --- | --- |
| [词稿交接](../../src/folia/songHandover.mjs) | 按整份歌词快照判断变化。首行相同但后文、读音或字时刻不同也会交接。软件模式下暂停换词与时钟在同一轮提交。 |
| [绘光](../../src/folia/stage.jsx) | 软件模式限制离屏后处理和辉光。不更改已存画质、硬件渲染或导出配置。 |
| [町景](../../src/folia/retireContext.ts) | 三种街景换词都丢弃旧行及待切换槽。软件后端等待首帧完成，后续定位合并到最新位置。暂停更换同曲词稿时保留天气和调色板，招牌取消多级贴图。逻辑处理器为 1 至 4 个时，软件三维画布像素比上限为 0.375。原布局坐标与外层字幕分辨率不变。 |
| [lizi-552、559、563](../../third-party/folia/lizi-adapter.mjs) | 只有当前子文档收到首稿、画布提交绘制后才解除等待。软件模式下 552 先画船、近岸、河面、倒影和歌词，按位移补入三段街道和波纹、雨雾、飞鸟。559 先画天空、夕阳、公路、立体歌词及后处理，再加入山体、星空、护栏和路侧设施。暂停也会补绘。硬件保留原场景加载方式。 |
| [wenflash](../../src/folia/pixiStartup.mjs) | 软件模式下同曲换词复用引擎，合并调校、元数据设置和替换歌曲时的重绘。即使位置不动，也提交最新词稿和字时刻。抵消引擎默认的 1.5 倍画布放大。 |
| [其他动效](../../src/folia/visualizerStartup.mjs) | 花笺换词时解除旧计划订阅。字潮各层使用相同的画布倍率。波光单独限制涟漪背景的分辨率和帧率。lizi-631 在初始化时接收定位时刻。 |

### 计时与判定

每组先做 7 次基准采样，包括前跳、回退、恢复播放及从 22 秒长句回跳。相邻文件在同一时刻交接，交替先测 2.5 或 4.5 秒，再跳到另一处。必须两次都通过才记为一个文件组合。暂停音频偏差须小于 20 毫秒，恢复播放时绘制时钟超出前后两次音频读数区间不得超过 120 毫秒。

[采样器](../../tests/helpers/folia-companion-sample.mjs)在读取音频前后核对舞台身份、字幕内容、进度、换行、边界与控件遮挡。获取就绪舞台时单次等待上限为 16.5 秒，町景为 21.5 秒。第一次基准采样限 6.5 秒，后续单次限 2 秒。遇到暂停前的旧行或旧进度时，监听同一文档的变化，最多等待 65 毫秒再复查。所有跨进程读数与复核均计入原时限。内容匹配但超时仍记失败。

17 组还要在可见画布检出真实 WebGL2 绘制，文字回退、替代动效和空白画布均不计入原动效通过数。检查覆盖原词时间、翻译、罗马音、假名、和声和字幕布局，未逐像素识别三维字形。加载超时后单独采集子帧状态和绘制次数，不采集自检接口中的歌词或错误原文。

### Intel 执行机的图形能力

[诊断程序](../../tests/helpers/folia-webgl-probe.mjs)检查原生 x64、Intel CPU 与转译状态。每个 Intel 作业都用独立 Electron 进程从系统默认、禁用软件光栅、显式 Metal、OpenGL 和 SwiftShader 等 11 种组合读取 WebGL2 像素、实际渲染器与合成状态。只有实际读回目标像素、渲染器非软件且 WebGL2 与合成均启用，才计为硬件路径。测试所用 Vulkan 加载器只在 CI 的临时 Electron 副本补入，不修改发行包启动参数。

SwiftShader 的渲染器名称可能不包含底层设备信息。早期报告只检查机型和渲染器时，会在虚拟设备上记录 `virtual=false`。[当前检查](../../tests/helpers/folia-machine.mjs)同时读取原生 Metal 设备列表，只在结果里保留是否检出虚拟设备的标记。ARM64 作业识别为 Apple Paravirtual，不能当作本地实体 GPU 的验证。

[原生 Metal 检查](../../tests/helpers/folia-intel-metal.swift)执行一个计算内核并读回固定测试值。两代 Intel 的 8 个作业都能完成计算，原生 Metal 设备名均带有虚拟化标记。设备报告支持 Mac1，不支持 Apple1、Apple4 和 Mac2。88 次独立探测中 72 次读回目标像素，硬件 WebGL2 为 0 次。系统默认与显式 Metal 禁止软件回退时都没有拿到可读回的上下文，允许回退时实际渲染器是 SwiftShader。即使某项状态为 `enabled` 也只能证明该功能已启用。[Chromium 的 SwiftShader 说明](https://chromium.googlesource.com/chromium/src/+/main/docs/gpu/swiftshader.md)

[Electron 45.7.0](https://releases.electronjs.org/release/v45.7.0) 对应 Chromium 156.0.8078.129。[Chromium 依赖版本](https://github.com/chromium/chromium/blob/156.0.8078.129/DEPS#L318)指向 ANGLE `71dd013c`。该版本[默认启用设备族检查](https://github.com/google/angle/blob/71dd013cb359b0e2847e4ae21f3a31248ced7085/src/libANGLE/renderer/metal/DisplayMtl.mm#L1199-L1201)，[初始化](https://github.com/google/angle/blob/71dd013cb359b0e2847e4ae21f3a31248ced7085/src/libANGLE/renderer/metal/DisplayMtl.mm#L130-L135)与[可用 ES 版本](https://github.com/google/angle/blob/71dd013cb359b0e2847e4ae21f3a31248ced7085/src/libANGLE/renderer/metal/DisplayMtl.mm#L400-L409)分别检查不同组合。从源码推断，这些设备不满足初始化时 Apple1 或 Mac2 至少支持一项的要求，与严格模式失败相符。未取得能直接归因到该条件的驱动日志。现有记录不能证明实体 Intel Mac 的硬件 WebGL2 兼容性。可在有受支持 GPU 的原生 Intel Mac 上执行 `node tests/e2e/folia-companions.mjs --intel-mac`，该入口要求硬件合成和硬件 WebGL2。

### 验证范围与并行改动

跨平台测试使用独立的 `test/lyric-stage-20261231-2023` 分支。工作区另有工具栏与字幕边距、OBS 会话、预览、内嵌窗口加载、图形探针可见性和构建缓存相关改动。另取以 `a46e4ff2` 为基线的本地源码快照，使用独立构建目录验证合并情况。数据文件的 `comparison` 和 `mergedPlayer` 记录文件摘要与差异范围。

合并快照在 Windows SwiftShader 上通过普通播放页、桌面歌词和 12 组关联动效，覆盖 336 个文件组合、672 次定位、84 个基准点和 12 次长句检查。本次额外检查的结果单独保留。测试分支 13 个文件共 132 项定向回归通过。合并工作区 32 个文件共 503 项回归、TypeScript 和相关文件 ESLint 通过。Windows 测试时还有其他本地任务运行，耗时仅用于判断是否满足本项时限。

### 之前五轮的失败与复现范围

下表的数字均为一次完整运行中通过的动效数与文件组合数。五轮工作流失败步骤都是「Verify synchronized lyrics in the player」。五轮的 Linux X11 和原生 Wayland 均通过 57/57 和 1596/1596。第一轮 ARM64 作业取消，后四轮通过，不能用后者补记前者。

| 运行 | macOS 15 Intel | macOS 26 Intel | 失败特征 |
| --- | --- | --- | --- |
| [52995846753](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52995846753) | 51/57，1535/1596 | 46/57，1441/1596 | 町景都卡在基准 4.5 秒，没进入文件循环。绘光在 26 恢复播放超时。wenflash 在两代系统分别有 2、3 份文件未通过 |
| [52998508291](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52998508291) | 53/57，1564/1596 | 53/57，1552/1596 | 町景完成基准，但分别有 26、10 份文件未通过。其余四个关注动效各完成全部 56 次文件定位。26 的 lizi-563 没有检出可见 WebGL2 绘制 |
| [53120685812](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53120685812) | 49/57，1451/1596 | 52/57，1506/1596 | 町景分别卡在 6.5 秒和 4.5 秒，15 的 559 和 26 的 552 加载超时，wenflash 各有 3 和 4 份文件超时。两个系统的 563 都未能确认有效画布 |
| [53123588442](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53123588442) | 52/57，1507/1596 | 53/57，1536/1596 | 绘光、559 和 563 均通过。町景分别在 6.5 秒和 7 秒超时，552 都未就绪，wenflash 各 3 份超时。另有 nebbia 和 wave-light 超时 |
| [53126653645](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/53126653645) | 52/57，1482/1596 | 52/57，1480/1596 | 绘光、wenflash 各完成 56 次定位。町景在 7 秒和 4.5 秒读到匹配内容，但分别用了 3459 和 2737 毫秒。15 的 552、26 的 559 载入超时 |

第二轮两代系统都检出花笺超时。15 还检出 lizi-631 换词后画面不可见及 sweet-lyrics 超时，26 还检出 rings 超时。第二、三轮 Windows 的 D3D11 和 SwiftShader 均通过 57/57、1596/1596 和 17/17 可见绘制。两轮暂停定位的最大音频偏差均为 0 毫秒。第二轮两条路径恢复时绘制时钟超出前后音频读数区间最多为 36 和 17 毫秒，第三轮均为 33 毫秒。

第四轮仅测了 Windows D3D11。并发负载较高，启动时采用较低进程优先级，随后恢复默认值。monet 和 cappella 共 14 份文件超时，pendolo 在恢复播放时超时，合计 54/57、1554/1596。该结果保留作稳定性记录，不能从中单独推断某种格式或显卡的性能。

第五轮 Windows 两条路径、macOS 26 ARM64 和 Linux 两种桌面各自通过 57/57、1596/1596 和 17/17 可见绘制，普通播放页和桌面歌词在全部作业都通过。Windows 恢复时两条路径超出前后音频读数区间最多分别为 34 和 26 毫秒，暂停定位最大偏差都是 0 毫秒。Intel 上 sonnet 两端都超时，15 还有 tempera 和 wave-light，26 还有花火和 nebbia。

## 多轨边界与花火首帧复测

[本轮首次测试提交](https://github.com/AffectionParadise/LightMusic-Next/commit/6faa4c11e5e4579bebd31064909019e15aab4c28)已纳入上轮结束后新增的五处解析文件改动。普通页和桌面歌词使用[窗口测试](../../tests/e2e/lyric-companions.mjs)，动效使用[完整播放器测试](../../tests/e2e/folia-companions.mjs)。每次启动使用临时曲库与自建的静音 WAV，文件选择器只提供本地路径。播放器负责导入、配套文件发现、解码、播放和切换。

每套完整矩阵保留原来的 24 组有时间轴的样本，新增 4 组。每组在 57 个动效中检查 2.5 秒和 4.5 秒两个位置，合计 1,596 个组合、3,192 次定位。另有 399 次基准采样，包含暂停、回跳、恢复和长句换行后的定位。每个动效还单独检查长句的换行、边界和三轨是否互相遮挡。

[限帧修复后的完整复测](#限帧修复后的完整播放器)覆盖三端播放器。Windows 两套、Apple Silicon、Linux X11 和 Wayland 均通过 57/57。Intel 软件 WebGL2 曾检出 17/17 组原动效的可见绘制，最后一次[定向复查](#町景暂停定位定向复查)中有 5 组未完整通过。另见 [Intel 独立启动对照](#intel-mac-连续切换与独立启动)与[花火首帧计时](#linux-x11-花火首次绘制)。

### 第五轮全量结果

[逐文件、逐动效与计时记录](data/lyric-companions-20261231-r2.json)保留各桌面的渲染器、验证计数和实际模式。花火用时从请求切换算到播放器确认就绪，含进程通信和轮询开销。文字与云阶两列只统计替代显示，均不计入原动效。

| 平台 | 渲染环境 | 文件组合通过 | 原动效 | 17 组实绘 | 纯文字 | 云阶 | 花火用时 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Windows x64 | RTX 5080 Laptop，D3D11 | 1596/1596 | 57/57 | 17/17 | 0 | 0 | 835 ms |
| Windows x64 | SwiftShader | 1596/1596 | 57/57 | 17/17 | 0 | 0 | 1312 ms |
| [macOS 26 ARM64](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52980801435/job/164039209713) | Apple 虚拟 GPU，Metal | 1596/1596 | 57/57 | 17/17 | 0 | 0 | 1360 ms |
| [Linux X11](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52980801435/job/164039209871) | Xvfb，SwiftShader | 1596/1596 | 57/57 | 17/17 | 0 | 0 | 1321 ms |
| [Linux Wayland](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52980801435/job/164039209932) | Weston，SwiftShader | 1596/1596 | 57/57 | 17/17 | 0 | 0 | 1327 ms |

[第五轮完整播放器](https://github.com/AffectionParadise/LightMusic-Next/commit/be9bfc0e6ff88504d45833c7c90a7a14e86c150f)使用 Electron 45.7.0。Windows 本地运行，macOS 与 Linux 的[工作流](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52980801435)逐个平台构建。Intel 四批分别启动应用，合并前按固定清单核对顺序、缺项、重复和替代模式，不能由此推断单个进程连续切换 57 组时的资源占用。Wayland 使用 Weston，播放器进程清空 `DISPLAY`，核对 Ozone 和 Wayland 套接字。

Windows 的 3,192 次文件定位中，宿主音频时钟与目标位置最大差值为 0 毫秒。恢复播放时，从主词进度反推的舞台时间超出前后两次音频时钟读数区间的最大距离为 32 毫秒。该距离用于检查时钟同步，不含显示器输出延迟。

首次测试提交还在 Windows 做了两套对照。SwiftShader 下 57 组原动效全部通过，禁用 WebGL 后 40 组保留原样、5 组使用文字、12 组切入云阶，两套都通过 1,596 个歌词组合。对照数据未计入上表。

本轮 Windows 硬件与软件、Apple Silicon、X11 和 Wayland 五套环境都通过普通播放页、桌面歌词和完整动效矩阵，共 7,980 个文件组合、15,960 次文件定位。五套均未记录到字幕节点缺失。X11 各轮从请求到就绪的耗时有波动，第四、五轮分别为 [812 毫秒](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52978370613/job/164031148186)和 [1,321 毫秒](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52980801435/job/164039209871)。首帧提交的专门对照见下文。

### Intel Mac 的 17 组原动效

[首次后端探测](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52964297249)中，Intel macOS 15 和 26 都能枚举 Apple 虚拟 Metal 设备，两台都无法创建 WebGL2 上下文。[独立启动的最小 Electron 窗口](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52966149537)也能复现。默认 Metal 路径无法初始化 EGL，显式 OpenGL 后端不在可用列表中，SwiftShader 报 Vulkan 初始化错误 `-3`。

临时 Electron 目录有 `libvk_swiftshader.dylib` 和驱动清单，缺少 `libvulkan.dylib`。参照[同类 Chromium 加载器问题](https://github.com/chromiumembedded/cef/issues/4230)和 [Chromium 的 SwiftShader 说明](https://chromium.googlesource.com/chromium/src/%2B/main/docs/gpu/swiftshader.md)，[工作流](../../.github/workflows/folia-companions.yml)优先从执行机已安装的 Chrome 中取加载器，校验 x86_64 架构后补入临时 Electron 目录，缺失时尝试 Homebrew 的 `vulkan-loader`。[探针](../../tests/helpers/folia-webgl-probe.mjs)核对处理器厂商、x64 架构与 Rosetta 状态，先试系统后端，再选择通过 WebGL2 像素读回的后端。仅在隔离测试中对自建输入使用软件渲染开关，未改动正式安装包或用户启动参数。

[首次可绘制的 Intel 复测](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52967870040/job/163996325353)中 17 组都有 WebGL2 绘制，完整矩阵只通过 1,537/1,596 个文件组合。Electron 使用 SwiftShader，合成状态却是 `disabled_software`。町景、`nebbia`、`wenflash` 曾在定位后仍显示旧进度或原词，`lizi-542`、`552`、`604`、`621` 切文件时会重建子画面，检查时没有可见内容。

- [歌词快照](../../src/folia/liziSession.ts)只在已核对初始化流程的动态场景复用。同一时刻更换歌词时，沿用当前画布，提交新歌词和字形。`lizi-001`、`002`、`010`、`031`、`067`、`083`、`099` 在 `init` 里将时钟重置为零，[桥接器](../../third-party/folia/lizi-adapter.mjs)在初始化后立即补回当前位置和暂停状态。按现有进度生成字形的场景先校准时钟再初始化。静态模式保留原挂载流程。
- 软件后端在[高密度屏](../../src/folia/sampling.js)按逻辑像素绘制场景，切出后恢复原设备倍率。町景、`nebbia`、`wenflash` 与花火的播放帧率上限为 15 帧/秒，用户指定的更低上限仍然生效。宿主音频时钟、字幕排版、硬件画质和导出保持不变。
- [第二轮四批 Intel 对照](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52973691329)中，强制 SwiftShader 接管合成后，渲染器显示 `enabled`，但多个窗口在等待定位或挂载时超时。57 组只有 27 组完整通过，17 组中仅 14 组检测到 WebGL2 实绘。后续优先硬件，其次沿用像素读回成功的系统路径，不再优先强制合成。测试限制和耗时针对临时运行环境，不能据此推断 Intel 实体显卡的帧率。

[实绘检查](../../tests/helpers/folia-gpu.mjs)按画布记录 WebGL2 绘制，检查舞台、子帧和 Shadow DOM 中仍可见的画布。只看模式编号、文字层或页面探针不足以判为通过。切换时忽略已卸载子帧和失去上下文的画布。

在支持硬件 WebGL2 的原生 Intel Mac 上，可以在构建后执行 `node tests/e2e/folia-companions.mjs --intel-mac` 单独严格检查这 17 组。该命令要求硬件合成与原生架构。常规全量入口仍跑 57 组，Intel CI 按固定清单顺序分 14、14、14、15 四批，工作流设置 `FOLIA_REQUIRE_WEBGL2=1`，禁止以降级画面计入原动效。

### macOS 的六行和声与首次定位

[第二轮 Apple Silicon 测试](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52973691329/job/164015590146)中，主唱独唱时三轨正常。4.5 秒同时显示主唱和和声时，`FIA-alternates` 在 57 组动效中都出现了假名与其他副轨文字范围相交，其余 27 份定时文件全部通过。所有动效共用[字幕层](../../src/folia/companionCaptions.css)。调整和声行高，在两个声部之间单独留出间隙，保留整组字幕的等比缩放。测试继续测量实际文本范围，重叠阈值和定位容差均未放宽。

[第二轮 Wayland 复测](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52973691329/job/164015590078)中，首个样式 `tune` 首次定位到 2.5 秒时，一次轮询未取得字幕节点，随后同一位置通过。测试在音频开始后暂停，第一句从 1 秒开始。音频时钟先到达目标位置，沙箱通过消息接收时间并挂载字幕。该次记录没有子帧提交时刻，无法判断空白是否实际呈现在屏幕上。下一轮相同 57 组的检查没有再记到缺失节点。统计只表示检查点的结果，不代表逐帧无闪烁。

### 复查暂停定位

[第三轮 Apple Silicon 复测](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52976135381/job/164023739269)中，56 组走完文件切换，未再报告和声重叠。另有一组 `sweet-lyrics` 在基准定位时仍显示上一位置，未进入定时文件检查。[Intel 第一批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52976135381/job/164023739294)的花火在长句回跳时仍显示长句，町景的音频已经定位到 4.5 秒，但读到的主词进度还是 2.5 秒时的 37.5%。

町景的自适应画质依赖连续播放帧，暂停定位不会触发这一逻辑。软件后端播放时沿用舞台的低分辨率，关掉阴影、倒影和辉光的额外绘制，保留场景和文字。该设置仅作用于本次舞台，不写入个人调校。硬件渲染、预览与导出不套用此项。

原测试在读到上一帧后，每次都先往返主进程，再查找已取得的窗口和舞台。修订后在同一子帧内复核暂停定位，保留前后的会话、播放状态和音频时钟检查。首次定位仍允许 6.5 秒，后续定位保持 2 秒的轮询期限。单次跨进程调用可能晚于期限才返回，因此最长探测时间可以超过 2 秒。恢复播放仍对每次采样单独检查时钟偏差。上述对照同时涉及渲染、采样和执行机变化，无法把每次超时归于同一原因。

[Intel 第四批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52976135381/job/164023738863)在 `wave-light`、`zichao`、`wenflash`、`sweet-lyrics` 和花笺中还记录了定位后显示旧词、旧进度或场景暂时不可见。第二、三批共 28 组完整通过。第三轮 Intel 合计 1,495/1,596 个文件组合通过，16/17 组检测到 WebGL2 实绘。

第四轮 Windows 首次运行时，`lizi-563` 旧子帧在取得元素前已卸载。浏览器先返回 `Frame has been detached`，Playwright 的本地帧树随后才更新。当时只有 56 组走完测试。[检测器](../../tests/helpers/folia-gpu.mjs)遇到这一明确错误后跳过离场子帧，在原有 3.5 秒内重新查找可见的当前画布。其余异常保留，[单测](../../tests/unit/folia-paused-frames.test.ts)覆盖了这两类情况。

[Wayland 的纸面场景](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52978370613/job/164031148249)在切入 `alignedWords` 时没有可见内容，该轮通过 1,595/1,596 个组合。后续把已核对初始化与字形刷新的 `lizi-561` 和 `628` 加入原位换词。另两组 `lizi-559` 和 `563` 在歌曲标识变化时清零，先初始化，再发送时间。Windows 硬件与 SwiftShader 在测试子帧修正后均完整通过。

[第四轮 Intel 第一批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52978370613/job/164031148221)记录到町景换歌词后仍显示旧词。`metaphor` 恢复播放时，舞台显示 8.467 秒，两次音频采样分别为 8.187 和 8.239 秒。在主线程繁忙期间，[舞台时钟](../../src/folia/stageClock.ts)原先允许按最近一次可信速度预测 350 毫秒。软件绘制现在只允许向前补足两次音频采样，按媒体时间计最多 80 毫秒。暂停和跳转不外推。该限制不会补偿已经发生的长帧，也不能保证所有设备的实测误差都小于 80 毫秒。

第四轮 Intel 后两批还出现了窗口超时或读取旧字幕，合计四批有 15 组未完整通过。第四批的附件上传因域名解析失败退出，相关统计取自工作流已上报的检查记录。

### 第五轮复查与 Intel 执行机对照

各桌面使用同一次提交和同一组自建文件。在[本轮 Intel macOS 26 验证](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52980801435)中，第二批安装依赖时退出，缺少的 14 组没有按通过计算。第一批和第三批分别检出 5 组和 9 组目标画布，第四批在核验目标画布前就出现了时钟偏差。第一批的町景和 `metaphor` 各有一个文件定位未通过。第三批虽通过全部 392 个文件组合，但 `lizi-559` 曾超时重建，仍判该动效失败。第四批的 `zichao` 恢复播放晚于音频读数，`wenflash` 和花笺还有换词延迟。后续[对照分支](https://github.com/AffectionParadise/LightMusic-Next/commit/61e580e7dc0a99dd75d1e071f9c47a44cf6b9548)仅改变独立分支的执行机和依赖安装重试，未改播放器、样本或断言。

Windows 软件后端首次运行至第 27 组时自动化连接关闭，临时目录仍被占用。原播放器进程尚在，未查到对应的应用崩溃记录。该次不完整的运行未纳入汇总。

### Intel Mac 连续切换与独立启动

[执行机与逐批记录](data/lyric-companions-20261231-intel.json)按请求样式编号核对 17 个 WebGL2 目标。执行机均使用原生 Intel x64 进程，窗口为 1190 × 770，缩放一倍，图形由 SwiftShader 软件绘制。以下三轮使用相同播放器和歌词样本。实绘一列只计算在可见画布上取得 WebGL2 绘制证据的目标。完整通过还要求定位、恢复、换词、长句和重建检查均通过。

| 执行环境 | 已检查动效 | 完整通过 | 目标实绘 | 通过的文件组合 / 计划 |
| --- | ---: | ---: | ---: | ---: |
| [macOS 26.7.3 分批切换](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52980801435) | 43/57 | 37/43 | 14/17 | 1168/1596 |
| [macOS 15.8.3 分批切换](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52983221297) | 57/57 | 53/57 | 17/17 | 1541/1596 |
| [macOS 15.8.3 每组新进程](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52986839276) | 17/17 | 13/17 | 14/17 | 364/476 |

macOS 15 分批切换时，町景和 `wenflash` 分别有 14、13 份文件检查未通过。音频回到 2.5 秒后，字幕层仍可能保留 4.5 秒对应的 87.5% 进度，预期为 37.5%。`lizi-542` 在长句回跳时等待音频定位超时，未进入 28 份文件检查。`lizi-559` 的 28 份文件全部通过，但日志中有初始化超时重建。旧脚本在末尾归并整组异常，其“文件切换”前缀不能证明初始化超时发生在换文件时。

逐组打开时，绘光和字潮在恢复播放时落后于音频，町景暂停定位后显示了旧进度。三者在检查画布之前就已失败。`lizi-552` 已检出 WebGL2 绘制，随后长句回跳超时。这四组没有执行文件检查，不能归类为 112 次格式解析错误。另有 `diorama` 首次定位时短暂未取到字幕节点，原时限内复查通过。[最初的冷启动脚本](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52985784103)引用了已删除的分组变量，未产出动效记录，未计入表格。

### 限帧与加载计时复查

换文件会重复发送包含帧率的舞台配置。上游限帧器每次设置都会重置上一帧时间戳，并取消和重排队列中待绘的回调。[舞台帧率](../../src/folia/foliumPacing.ts)现在每个实例只在初次应用和变档时设置，卸载仍解除限帧。[单元测试](../../tests/unit/folia-endurance.test.ts)覆盖同档换词、变档、解除和新实例。[宿主加载计时](../../src/renderer/src/features/lyrics/Folia.tsx)使用当次[舞台](../../src/folia/stage.jsx)报告的渲染方式。常规、软件渲染、町景仍分别为 10、15、20 秒。测试记录控制台异常时标明接收阶段。

用随项目归档的 Folia 0.8.6 `createFrameRateLimitedRaf` 做可重复的队列对照。向持续申请下一帧的回调依次输入 120 个时间戳，每次递增 1000/120 毫秒。在第 2、6、10 至 110 帧前重复设置同一档位，共 28 次。修复前待绘回调被取消并重排 28 次，修复后为 0 次。15、24、30 帧档的回调次数分别从 30、31、31 次恢复为 15、24、30 次，与不重复设置的基线逐帧一致。这是模拟时间戳的调度测试，不能当作显示器帧率，也不能单凭它判断 Intel 上每次超时的原因。

### 限帧修复后的完整播放器

[本次播放器提交](https://github.com/AffectionParadise/LightMusic-Next/commit/033ca3d534518076f9152a10c384d61322e65eb9)保留上轮的 28 个定时文件、57 组动效和全部定位断言。[逐项统计](data/lyric-companions-20261231-r3.json)按执行环境列出每个文件、每个动效的结果。表中花火用时为发出样式请求至检测到就绪，和下文的首帧提交对照分别计时。

| 平台 | 原动效完整通过 | WebGL2 目标实绘 | 通过的文件组合 | 花火就绪 |
| --- | ---: | ---: | ---: | ---: |
| Windows x64，D3D11 | 57/57 | 17/17 | 1596/1596 | 828 ms |
| Windows x64，SwiftShader | 57/57 | 17/17 | 1596/1596 | 830 ms |
| [macOS 26 ARM64，虚拟 Metal](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52989107596/job/164066895907) | 57/57 | 17/17 | 1596/1596 | 1371 ms |
| [Linux X11，SwiftShader](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52989107596/job/164066896095) | 57/57 | 17/17 | 1596/1596 | 833 ms |
| [Linux Wayland，SwiftShader](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52989107596/job/164066896114) | 57/57 | 17/17 | 1596/1596 | 807 ms |
| [macOS 15 Intel，SwiftShader](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52989107596) | 51/57 | 16/17 | 1552/1596 | 1154 ms |

六套环境的普通播放页和桌面歌词通过。前五套完整通过 7,980 个组合、15,960 次文件定位和 1,995 次基准采样，所有目标都使用原动效。Windows 两个后端每次文件定位的音频读数均与目标相同，恢复播放时舞台读数超出前后两次音频采样区间的最大距离分别为 29 和 22 毫秒。两个 Linux 桌面首次将 `tune` 定位到 2.5 秒时各记录过一次字幕节点缺失，均在原期限内取得了正确字幕。未逐帧采集屏幕，无法据此断定是否有肉眼可见的空白。

Intel 上有六组未全部通过。町景换文件后有 6 份仍读到旧原词或旧进度，包括 AMLL 假名在 4.5 秒显示 16.67%，预期为 83.33%。`wave-light` 与 `wenflash` 合计 8 份未通过，涉及扩展汉字、译文和假名。`lizi-542` 和 `lizi-631` 在 `alignedWords` 分别遇到超时和原画面不可见。`lizi-559` 在恢复播放时超时，未进入画布确认和 28 份文件检查。因此总计 44 份未通过或未测，不能将每个缺口都归因于解析。各轮使用不同托管机，不能根据一次升降判断修复效果。

### 町景暂停定位定向复查

[町景适配](../../scripts/folia.mjs)原来在切换暂停状态和请求补绘时清除上一帧的绘制栅栏。删除栅栏不会取消已经提交的命令。软件渲染连续定位时，现在由[绘制调度](../../src/folia/retireContext.ts)保留栅栏，主动提交命令并以零超时检查状态，在原有循环里使用最新时间补绘。保留 500 毫秒失效恢复、上下文丢失与卸载清理，硬件、预览和导出继续允许立即刷新。[单元测试](../../tests/unit/folia-transition.test.ts)模拟连续 28 次刷新请求，确认上一帧未完成时不会放行重复绘制。

[定向测试提交](https://github.com/AffectionParadise/LightMusic-Next/commit/ec524509355e91115a643cf07d59e41757d73510)只在独立测试分支缩小动效清单，选中后使用完整的 28 份定时文件和上述时钟、换行、布局及画布检查。Windows、Apple Silicon、X11 和 Wayland 选取绘光、花火、町景、`nebbia`、`wave-light`、`wenflash`。Intel 按原清单顺序检查 17 个 WebGL2 目标和上轮另四组异常场景，分成 5、5、5、6 四批。下表单独计数，不能替换完整矩阵中曾经失败的结果。

| 定向复查 | 完整通过 | 目标实绘 | 文件组合 |
| --- | ---: | ---: | ---: |
| Windows 硬件与 SwiftShader 各自运行 | 各 6/6 | 各 3/3 | 各 168/168 |
| [Apple Silicon](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52992129528/job/164077085788) | 6/6 | 3/3 | 168/168 |
| [Linux X11](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52992129528/job/164077085826) | 6/6 | 3/3 | 168/168 |
| [Linux Wayland](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52992129528/job/164077085951) | 6/6 | 3/3 | 168/168 |
| [macOS 15 Intel 四批](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52992129528) | 16/21 | 15/17 | 523/588 |

[定向记录](data/lyric-companions-20261231-r3.json)在 `focused` 字段中。Wayland 首次将绘光定位到 2.5 秒时未取得字幕，复查通过。X11 的花火从请求到就绪为 818 毫秒。Windows 并行有其他播放器进程，定向数据只用于验证功能。

Intel 的 17 个 WebGL2 目标中有 13 个通过全部检查，另外 4 个非目标场景中有 3 个通过。町景本次通过 27/28，仍有一个文件未通过。各批起始样式、执行机和进程负载不同，不能把前后差值全部归因于栅栏修复。

| 未通过的动效 | 发生阶段 | 结果 |
| --- | --- | --- |
| [绘光](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52992129528/job/164077085429) | 恢复播放 | 舞台 9.090 秒，前后音频读数为 9.300 与 9.371 秒，未到达画布和文件检查 |
| [町景](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52992129528/job/164077085429) | ALRC 暂停定位 | 4.5 秒读到 37.5%，预期 87.5% |
| [`lizi-552`](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52992129528/job/164077085870) | `alignedWords` | 等待超时，其他 27 份通过 |
| [`lizi-559`](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52992129528/job/164077085870) | 载入 | 16.5 秒内未取得就绪舞台，未到达画布和文件检查 |
| [`wenflash`](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52992129528/job/164077085855) | 换文件 | 7 份未通过，出现旧进度或旧原词 |

Intel 的 65 个组合缺口中，56 个在样式准备或基准检查时中断，另 9 个在文件检查内未通过。确认的是软件 WebGL2 实绘和上述采样点。托管执行机未提供可用的 Intel 硬件 WebGL2 路径，实体显卡兼容性和这五组在负载下的稳定性仍待验证。

### Windows 舞台时钟与并行窗口复核

2026 年 12 月 31 日在 Windows x64 的 Electron 45.7.0 中使用独立资料和本地静音时钟。每种舞台切换 28 份副轨文件，同时检查暂停、播放、长句、回跳和原位换词。下表只统计原舞台完整通过的项目。

| 绘制路径 | 舞台 | 文件组合 |
| --- | ---: | ---: |
| NVIDIA GeForce RTX 5080 Laptop GPU，Direct3D 11 | 57 / 57 | 1596 / 1596 |
| SwiftShader，选测 17 个粒子场景、花火、町景、`nebbia` 与 `wenflash` | 21 / 21 | 588 / 588 |

[副轨采样](../../tests/helpers/folia-companion-sample.mjs)在读取字幕和时钟前后核对就绪的舞台文档。切换期间若旧文档脱离，丢弃该读数，再从新文档配对音频。首组与后续采样仍分别限时 6.5 秒和 2 秒。另用[跳转回归](../../tests/e2e/folia-seek.mjs)核验音频输出停滞、短跳、回拖、恢复和暂停。

并行运行[歌词回归](../../tests/e2e/appearance.mjs)时曾出现控制端页面和上下文同时关闭，主进程与原窗口仍存活。通过[主进程复核](../../tests/helpers/electron-session.mjs)区分断连和真实关窗。仅单独运行 `--lyrics` 且能核实原窗口、文档、渲染进程均正常时，才允许在原进程及管道关闭后换新资料完整重跑一次。人为断开本机渲染控制连接后成功重跑，无干预并行测试也完整通过。未确认最初断连的底层原因。该机制不重试断言失败、超时、崩溃或实际关窗。

### Linux X11 花火首次绘制

上轮的 11,396 ms 是宿主观察到就绪的时间。重新计时时发现，外层容器就绪的那一帧可能连花火画布都还没挂载。[首次采样](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52965162317/job/163987353315)中直接打开和从绘光切入都出现过空画布列表。因此下面的对照统一从发出样式切换请求算到花火第一次调用渲染器提交完成。该时刻不包含屏幕扫描输出。

| 路径 | [修复前](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52966149537/job/163990609488) | [修复后](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52967039687/job/163993576178) |
| --- | ---: | ---: |
| 五组顺序切换，绘光进入花火 | 14,723 ms | 670 ms |
| 其中，进入花火运行时前 | 13,340 ms | 142 ms |
| 其中，创建上下文和启用扩展 | 777 ms | 116 ms |
| 其中，首次提交渲染调用 | 475 ms | 358 ms |
| 新进程直接选择花火 | 3,415 ms | 1,812 ms |

两次均使用 Xvfb、X11、SwiftShader 和 595 × 385 的花火画布，每个入口依次切换同一批 28 组文件。每条路径在两个版本上各跑一次，托管执行机可能不同。直接打开还包含首次初始化舞台、加载 Pixi 等开销，不能把两条路径相减当作单个函数的执行时间。

修复前，绘光的最后 10 次暂停重绘请求集中在约 162 ms，运行时已在切换后 36 ms 开始释放，花火仍要等到第 13,340 ms 才能进入创建流程。拖动、调校和换文件会在很短时间内重复提交同一画面的不同版本。软件渲染不能及时消化这些全屏绘制。

[暂停绘制队列](../../src/folia/pixiPausedFrames.ts)合并同一帧内的更新。上一帧仍在处理时，用零超时查询绘制栅栏，下一次只取当前时间、尺寸和内容。恢复播放和卸载时取消待绘任务、释放栅栏。[运行时适配](../../src/folia/visualizerStartup.mjs)只接入采用相同暂停绘制流程的商籁、凝彩、绘光和花火。硬件渲染、预览和导出保留同步绘制。[舞台就绪判断](../../src/folia/stageStatus.jsx)要求花火自己的画布已挂载且可见，或运行时明确切入文字回退。全量测试去掉了临时计时标记，还会等暂停更新提交后再读取画面。

### 新解析用例

| 输入 | 完整播放器检查 |
| --- | --- |
| ColorLyrics 有效 UTF-16 分界 | “𠮷野”按两个 UTF-16 码元和一个码元分割，保留源文件音节时钟和三条配套轨 |
| ColorLyrics 错位分界 | “𠮷田”的第一个字符被错误切开。保留原字、丢弃无效源音节，舞台按完整分段模拟进度 |
| FIA 语言候选与和声 | 英文在前，中文使用 `zho-Hans`，第一份假名为空白。检查主唱和和声都选中完整译文、罗马音和假名。2.5 秒看主唱三行，4.5 秒同时看和声三行，检查是否重叠或越界 |
| TTML 原词和整行译文 | `zh-hans` 的局部译文“大山”与 `zh-Hans` 的完整译文“大山河川”并存时，保留后者，不给它套用前者的局部时间 |
| OpenLyrics 空行及反复 | 没有时间轴，单独在普通播放页核对两次反复的原文、空位和两处译文，不计入定时文件组合 |

### 同一批代码的格式回归

[歌曲入口审计](../../scripts/audit-lyric-formats.mjs)通过手选 165/165、同名关联 178/178、无后缀 84/84、内嵌标签 23/23，另核对 5 种错误封装与 5 份广播样本。独立的 349 份合成字幕各有五句，起止容差为 55 毫秒。默认从歌曲入口读取时 295 份直接通过。余下 54 份中，3 份指定帧率，48 份从行首补时长，3 份从行尾倒推，按已知制作参数复测均通过。

[字幕引擎单测](../../tests/unit/caption-corpus.test.ts)预先将 `PhoenixSubtitle.pjs` 按 25 帧每秒的帧号读取，所以首轮是 296 份，后续另有 53 份需要参数。两种计数来自同一批文件，不能相加。没有生成样本的 31 项不计入通过数。无时间信息的内容仍需制作时的帧率或时长，测试中的 2.5 秒只适用于这批样本。

[独立测试提交](https://github.com/AffectionParadise/LightMusic-Next/commit/6faa4c11e5e4579bebd31064909019e15aab4c28)在 Windows 使用项目本地 .NET 10 SDK、NuGet 缓存和锁文件中的 Pixi.js 8.21.0。首次准备字幕引擎时未找到正确的 SDK，随后发现隔离副本缺少一份按相对路径读取的 Pixi.js 源文件。补齐测试环境后全量重跑，465 个测试文件共 6,191 项通过。第二轮加入场景复用和高密度屏检查后通过 6,196 项，第三轮补全七个清零场景测试的输入字段后，466 个测试文件共 6,203 项通过。最终完整播放器版本的单测首次启动时，GStreamer 插件扫描超过原设置的 10 秒。未修改时限，在同一隔离副本重跑，466 个文件共 6,210 项全部通过。当前工作区另跑了 109 项相关测试，确认与本机其他修改共同运行时这些单测仍通过。主工作区另有并行改动，未并入本次跨平台测试分支。

## 新增格式与 57 组动效交叉复测

本轮使用[完整播放器](https://github.com/AffectionParadise/LightMusic-Next/commit/e00e5f8eda129fbfe28c0bc80f2e87c73c060fc4)、[同一批自建文件](../../tests/helpers/lyric-companion-files.mjs)和 24 秒静音 WAV。Windows 在隔离目录运行，macOS 和 Linux 由[独立分支工作流](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52960495772)编译。每个系统都使用临时曲库，测试替身只向文件选择框提供路径。播放器自行查找配套文件、解码、切换动效并执行音频命令。

### 从复现到修复

- 带助词的「海へ」有独立读音「うみえ」。原先舞台把汉字上标与原文尾字拼成「うみへ」，同时丢失独立时间。带标点的「夜へ！」也曾把「ヨルエ」显示成「よるへ！」。[读音匹配](../../src/core/japanese.ts)兼容假名书写差异与助词发音，[舞台](../../src/core/foliaCaptions.ts)核对整轨后保留文件中的实际字形和时间。只列出汉字读音的文件仍补回原句其余文字，未计时部分保持常亮。常规播放页和桌面上标只绑定所属汉字的音节。
- 重叠样本的两个译文音节分别为 1 至 5 秒和 4 至 5 秒。4.5 秒时，常规页显示 100% 和 50%，动效原先显示 87.5% 和 50%。[统一进度计算](../../src/core/wordProgress.ts)保持前一音节原有的扫动速度，从后一个音节开始时补齐前一个。[动效字幕](../../src/folia/CompanionCaptions.jsx)按轨取后继，不把下一行首字或无时间的文字当作本行终点。
- [X11 首轮](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52958492281/job/163965258297)在花火的 SVL 时间点回跳中读到旧位置，媒体已到 2.5 秒，主词仍为 4.5 秒的进度。[Wayland 首轮](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52958492281/job/163965258471)的花火首帧超时。软件渲染下花火使用内置低负载档位，关闭全屏辉光，舞台帧率上限为 15 帧每秒。该设置限于普通播放舞台的本次运行，字幕沿用独立时钟，用户画质偏好和硬件渲染不变。
- 两个 Linux 桌面的首轮测试还分别在 `mod:lizi-542-thunderhead:stage` 和 `mod:lizi-628-paperflash:stage` 切换第一份短文件时读到空画面。当时刚测完 22 秒的长句，短文件在该位置没有任何歌词。[复测](../../tests/e2e/folia-companions.mjs)先核验 22 秒回跳到 2.5 秒，再保持时刻切换文件，直接核验新内容，随后向前或向后定位。每次仍核对舞台可见内容、实际模式、音频会话和进度，没有放宽时限。这项调整区分两个操作，无法据此保证任意瞬间都没有过渡帧。

### 输入与判定

每个入口实测 24 组计时输入，共 1,368 个组合。每个组合检查 2.5 秒和 4.5 秒，合计 2,736 次定位读数。每组动效还用基准 TTML 做七次进度检查，包括跨行、回跳、恢复播放与长句后的回跳，另核对三轨长句完整换行、边界和控件遮挡。检查真实舞台的主词标识、当前词进度、字幕文字和着色进度。画布内的艺术字没有逐帧 OCR，测试也不衡量外部音频设备延迟。

| 输入 | 数量 | 主要核对内容 |
| --- | ---: | --- |
| SunoAPI 对齐词、ElevenLabs 字符数组及强制对齐、aeneas | 4 | 换行、秒数、分层对齐。第一组同时读取 Lyricsfile 译文、SXF 罗马音和 ElevenLabs 假名 |
| Sonic Visualiser | 3 | 时间点、文本、区间，按 48 kHz 采样帧换算 |
| ASS、SSA、LDDC ASS、LDDC JSON | 4 | 假名续音、独立样式、译文和罗马音各自的分界 |
| FIA、WebVTT、SXF、Color Lyrics、AMLL | 5 | 多语言择轨、内联时间、整行副轨、局部罗马音不截断全文 |
| TTML | 2 | 逐词嵌套读音及分组注音，重复底文分别着色 |
| LRC | 3 | 助词、片假名与标点、三条副轨重叠时间 |
| Lyricsfile YAML、Advanced LRC、LAB | 3 | 主文件导入、歌手标记、100 纳秒单位 |

单轨文件使用同名副轨，未提供音节时间的译文或读音只核对整行及显示区间。无时间轴的 OpenLyrics 在常规页检查两行原文、译文、罗马音和假名，保留未同步状态，单列于计时组合之外。[普通播放页及桌面歌词](../../tests/e2e/lyric-companions.mjs)另核对七组独立扫词样本的暂停、前进、回退与恢复播放，检查桌面注音和副轨进度。

### 本轮完整播放器结果

[逐文件与逐动效记录](data/lyric-companions-20261231.json)按运行环境保留实测计数和实际模式。表中每个组合都核验主词与三条副轨，纯文字和云阶单独计数。表内的花火就绪时间包含加载、调度及绘制。最长检查用时从读取舞台状态算到通过校验，包含跨进程通信与等待，不含打开文件的耗时，也不代表音频偏移。

| 运行环境 | 渲染方式 | 文件组合通过 | 原动效 | 纯文字 | 云阶替代 | 花火就绪 | 单次文件检查最长用时 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Windows x64 | NVIDIA RTX 5080 Laptop，D3D11 | 1368/1368 | 57 | 0 | 0 | 169 ms | 429 ms |
| [macOS 26 ARM64](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52960495772/job/163971912863) | 虚拟 Apple GPU，Metal | 1368/1368 | 57 | 0 | 0 | 142 ms | 392 ms |
| [macOS 26 Intel](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52960495772/job/163971912823) | 虚拟机无 WebGL2 | 1368/1368 | 40 | 5 | 12 | 91 ms | 1889 ms |
| [Linux X11](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52960495772/job/163971912540) | Xvfb，SwiftShader | 1368/1368 | 57 | 0 | 0 | 11396 ms | 1937 ms |
| [Linux Wayland](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52960495772/job/163971912796) | Weston，SwiftShader | 1368/1368 | 57 | 0 | 0 | 4825 ms | 1372 ms |
| Windows 无 WebGL | 禁用 GPU 和软件光栅化 | 1368/1368 | 40 | 5 | 12 | 41 ms | 1333 ms |

- 六种运行环境各自通过 1,368 个计时组合的双点验证、399 次基准检查和 57 次三轨换行检查。表中的原动效、纯文字和云阶三列相加为 57。记录中的 `pass`、`text`、`partita` 分别对应这三列，字段顺序见 `columns`。
- 常规播放页、桌面歌词和 OpenLyrics 正文检查均通过。Windows 硬件渲染的 2,736 个定位读数中，取样的宿主时钟与目标相符。恢复播放时，主词进度反推的时刻到宿主前后两次采样区间的最大距离约 31 毫秒。另用静音播放器检查输出阻塞、拖动、跨句短跳、倒退和恢复，均通过。
- Apple Silicon 使用托管虚拟 Metal。Linux 使用 SwiftShader，其中 Wayland 运行在 Weston 下，客户端未设置 `DISPLAY`。Wayland 首次定位调谐时记录到一次字幕层尚未挂载，随后在原时限内显示正确，其他环境没有记录到同类读数。X11 的花火首帧仍偏慢，最长单次文件检查也接近两秒，结果不代表独立显卡的性能或连续播放帧率。
- Intel 执行机未提供可用的 WebGL2。该环境的 5 组纯文字和 12 组云阶替代画面与 Windows 无 WebGL 对照一致。缺少同架构且有 WebGL2 的真实设备，不能据此认定这 17 组在 Intel Mac 上原画面通过。
- 工作区回归通过 463 个测试文件、6,205 项单元测试。类型、ESLint、架构与简体中文注释检查通过。手选 165 项、同名查找 178 项、无后缀 84 项、内嵌标签 23 项回读通过。349 份历史字幕中默认参数直接匹配 295 份，另 54 份沿用前文所述的帧率或起止时间辅助选项。
- 三端同版对照使用 `e00e5f8e`。另外以本轮测试期间更新的主分支 [`406baf28`](https://github.com/AffectionParadise/LightMusic-Next/commit/406baf28ba16ca90ee1b1d212820d60087535835) 为底，在 Windows 独立副本中叠加同样的歌词改动，验证 Folium 时钟变动。普通播放页、桌面歌词及 57 个原动效的 1,368 个组合通过。该集成构建只在 Windows 测试。
- 完整播放器测试结束后，工作区另有 OpenLyrics 空行、扩展汉字分界、FIA 语言优先级和 TTML 语言标记的并行改动。保留这些改动后再次检查类型及 9 个相关测试文件，249 项通过。这些后续改动未计入上表的三端实测提交。

### 复测范围与复现

在源码根目录完成构建后，依次执行下面两项。不要在测试期间重建同一份产物。完整测试会核对清单中的全部 57 个入口。Windows 可单独设置 `FOLIA_TEST_NO_GL=1` 复核无 WebGL 的显示结果，设置 `FOLIA_SOFTWARE=1` 可使用 SwiftShader。Linux 需要可用的桌面会话，工作流通过[桌面启动脚本](../../tests/helpers/folia-companion-desktop.sh)分别启动 X11 或原生 Wayland 客户端。

```sh
node tests/e2e/lyric-companions.mjs
node tests/e2e/folia-companions.mjs
```

下方保留此前基准文件试验的详细记录，包含旧版动效名称、备用画面和历史构建的验证结果。

## Folia 动效中的三条副轨

本节为历史基准测试记录，保留当时的版本与统计口径。

要同时查看假名、罗马音和译文，先在歌词设置中开启相应选项，再在动效设置中打开「显示底部字幕」，将「字幕排版」和「副轨偏好」都设为「自动」。自定义排版按用户指定的顺序显示。动效的独立译文开关可能影响自动模式。缺少某条副轨时不占空行，没有可靠音节时间时保留完整文字。

### 修复范围

- 原先部分动效读取单个字幕字段，另一些从候选文本恢复副轨，导致合行、漏行或重复。现在[舞台时间轴](../../src/core/foliaCaptions.ts)按主词索引发送独立的正文与音节。场景文字仅接收所需的单轨，底部字幕跟随同一个播放时钟。快速切换动效时一起保留尚未提交的主副轨，切歌和显式清空时不继承旧内容。
- [声部区间](../../src/folia/captionIntervals.ts)保留同刻合唱、单独起止的和声及句尾暂停。假名保留上标之间的原文和标点。逐词正文不匹配时显示整行，避免使用错误的音节分界。
- [字幕层](../../src/folia/CompanionCaptions.jsx)在独立的舞台文档中随实际可用宽高换行和缩放，避开宿主播放栏。已唱和未唱文字用亮度区分。软件渲染限制的是动效画布开销，字幕仍按窗口分辨率绘制。

### 验收方法

用[历史清单](../../tests/fixtures/folia-57.json)锁定原报告的 57 组，来自 `964ebca8` 的目录，不按当前目录截取前 57 项。每组都在完整 Electron 播放器内打开本地静音 WAV 和配套 TTML。确认实际挂载的动效编号、舞台内容、音频会话、主词索引、三条副轨的正文与逐音节着色。原模式验收不接受替代动效。没有 WebGL 的环境另测文字与备用画面的字幕，两种验收都不允许舞台意外重建或缺轨。

1. 暂停定位到 2.5、4.5、6.5 秒，回跳至 2.5 秒，再定位至 7 秒。与前文相同，第一句的三个副轨分界分别在 4、3、2 秒。第二句从 6 秒延续到 20 秒，分界为 8、7.5、7 秒。定位时宿主媒体时钟与目标相差须小于 20 毫秒，音节进度允许 1.2 个百分点的误差。
2. 恢复播放，确认音频实际前进至少 0.3 秒。用当前帧主词的进度反算时间，逐条比对副轨进度，并检查其落在前后两次宿主采样区间内或距该区间不超过 120 毫秒。跨进程采样不是外部音频延迟测量。
3. 定位至 22 秒，核对 60 个假名、155 个罗马音字符（含空格）和 60 个译文字符的完整内容、换行、可见区域及与播放栏的位置。短句另逐个检查音节命中点。动画本身会预告、变形或渐隐主词，自动检查不对每一帧的画布文字做 OCR。

```sh
node node_modules/vitest/vitest.mjs run --config vitest.config.ts tests/unit/folia-companions.test.ts
npm run build
node tests/e2e/folia-companions.mjs
```

[播放器脚本](../../tests/e2e/folia-companions.mjs)支持 `LIGHTMUSIC_TEST_BUILD` 指向隔离构建。结果写入 `.scratch/runs/folia-companions.json`。需要截图时可设 `FOLIA_LOCAL_SAMPLES=1`，仅供本地查看。[测试工作流](../../.github/workflows/folia-companions.yml)仅对专用测试分支运行，上传逐项 JSON，不上传截图或个人曲库。

### 问题复现与复测记录

- Windows 首轮 56/57。心象（`cadenza`）四次定位正确，恢复播放时未读到字幕。首轮未记录缺失帧的音频时间，不能据此认定原因。后续将恢复播放放在长句内，在同一帧读回各轨进度并与实际音频互证。隐喻（`metaphor`）曾在切换中超时，后改为核对当前活动舞台的实际模式和首帧。代码编辑器把正文放在 Shadow DOM，检查现已覆盖其内部内容。
- [Linux 首轮](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52503653559)中 X11 通过 52/57，Wayland 通过 51/57。两者都出现了启动超时和重建。ANGLE 在 SwiftShader 上也能报告合成已启用，播放器现识别显式软件渲染参数，限制画布分辨率与帧率，切换时不同时运转两套动效。Windows 以 SwiftShader 和 800×511 内容区补测调谐、凝彩、花火、雾笺、落日公路、字潮，6/6 通过。
- [第二轮](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52504899574)中 X11 通过 57/57，Wayland 通过 56/57。花笺（`mod:huajian:stage`）在 Wayland 报告渲染器初始化失败并重建。检查发现宿主已延长时限，舞台仍按 4.2 秒或 180 帧判定失败。修复后两处使用同一加载时限，常规 10 秒、软件渲染 15 秒，内部为回报预留 0.8 秒。超时、意外重建和回退仍算失败。
- 首轮 macOS 15 在构建时返回 134，未执行播放测试。该退出码不足以断定内存耗尽。后续为构建指定 6 GiB 的 Node 老生代堆上限，并在失败时输出原始错误摘要。
- [macOS 15 Apple Silicon 复测](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52504899574/job/162435897443)在 Apple Paravirtual Metal 下原模式通过 57/57。随后[macOS 26 Apple Silicon](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52506137029/job/162440140735)有 56 组通过，町景在首个定位点没有可见画面。对照实现发现，町景先挂载隐藏的画布，首次绘制后才显示。现在等待当前画布可见或上游明确显示纯文字，副轨与本次选择序号匹配才显示。町景加载上限单独设为 20 秒。实测另检查原画布可见性，不能由副轨或旧画布代替。
- [macOS 26 Intel 初测](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52506137029/job/162440140701)没有可用的 WebGL2，12 组切至云阶，另有 5 组记录 WebGL 初始化失败。后续分开验证原模式、内置纯文字和云阶。即使选中和实际显示的是两种模式，仍要求每次选择的编号、实际模式、主词和三轨进度正确。Windows 关闭 WebGL 后另做全套对照，不能用这份记录替代原动效的结果。
- Windows 在调谐中另测关闭逐字、只保留假名、关闭全部副轨、按「当前句、译文、罗马音」手动排版、恢复自动、5.5 秒间奏清空和 5 秒句尾暂停，均符合预期。

### 各桌面实测结果

本轮复测使用 Electron 45.7.0 和[独立测试分支的播放器代码](https://github.com/AffectionParadise/LightMusic-Next/commit/ff83eff65926313380f02afe7d4b8f4129b7630f)。Windows 在本机运行，其他平台使用 GitHub 托管执行机。macOS 26 ARM64 有一轮因执行机分配失败而未启动，后续[两代 ARM64 复测](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52511091855)仅更改调度和结果文件名，播放器代码及断言相同。这里不包含工作区中其他会话尚未提交的调整。

| 运行环境 | 实测渲染后端 | 字幕通过 | 原模式 | 进度采样 | 三轨均换行 |
| --- | --- | ---: | ---: | ---: | ---: |
| Windows x64 | NVIDIA RTX 5080 Laptop，ANGLE D3D11 | 57/57 | 57/57 | 342 | 57/57 |
| [macOS 26 ARM64](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52511091855/job/162456811304) | Apple Paravirtual，ANGLE Metal | 57/57 | 57/57 | 342 | 57/57 |
| [macOS 15 ARM64](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52511091855/job/162456811747) | Apple Paravirtual，ANGLE Metal | 57/57 | 57/57 | 342 | 57/57 |
| [macOS 26 Intel](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52508388688/job/162447595603) | 虚拟机未提供可用的 WebGL2 | 57/57 | 40/57 | 342 | 57/57 |
| [Linux X11](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52508388688/job/162447595597) | Xvfb，ANGLE SwiftShader | 57/57 | 57/57 | 342 | 57/57 |
| [Linux Wayland](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/52508388688/job/162447595580) | Weston，原生 Wayland 客户端，ANGLE SwiftShader | 57/57 | 57/57 | 342 | 57/57 |
| Windows 无 WebGL | 显式禁用 GPU 和软件光栅化 | 57/57 | 40/57 | 342 | 57/57 |

- **原模式**要求实际渲染的编号与所选动效一致，且未触发已知的纯文字替代。Apple Silicon 使用虚拟 Metal，Linux 使用 SwiftShader，结果不代表物理显卡的峰值性能。Wayland 测试在 Weston 中启动，播放器使用 Wayland 后端，未设置 `DISPLAY`。
- **备用画面**仍须通过全部字幕检查。Intel 执行机尝试 SwiftShader 和 SwiftShader WebGL 后仍无可用的 WebGL2。其 5 组纯文字、12 组云阶与 Windows 无 WebGL 对照完全一致。缺少支持 WebGL2 的 Intel Mac 环境，这 17 组的原始画面尚未在此架构上验证。
- **首帧**记录从请求切换到主舞台就绪的墙钟时间。町景在 macOS 15、26 ARM64 上分别为 6.546、5.961 秒，花笺在 Wayland 上为 5.325 秒。这里包含加载和调度时间，不能用作单帧耗时。Windows 硬件加速下，恢复播放的 57 次检查中，按主词进度反算的时刻距宿主两次采样区间最远约 15 毫秒。
- **回归**通过 397 个文件、5,502 项单测。类型检查、ESLint、架构及注释检查通过。可在 Windows 设置 `FOLIA_TEST_NO_GL=1` 复核无 WebGL 路径。该选项只影响测试进程。

### 逐动效明细

「通过」表示原模式和字幕均通过。「文字」表示动效内置的纯文字主词及副轨通过。「云阶」表示该入口切至云阶（`partita`）后主词及副轨通过。三类都核对了请求编号、真实模式、六次进度采样和一次长句换行。

| 序号 | 动效 | Windows x64 | macOS 26 ARM64 | macOS 15 ARM64 | macOS 26 Intel | Linux X11 | Linux Wayland | Windows 无 WebGL |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 调谐 | 通过 | 通过 | 通过 | 文字 | 通过 | 通过 | 文字 |
| 2 | 商籁 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 3 | 凝彩 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 4 | 绘光 | 通过 | 通过 | 通过 | 文字 | 通过 | 通过 | 文字 |
| 5 | 花火 | 通过 | 通过 | 通过 | 文字 | 通过 | 通过 | 文字 |
| 6 | 町景 | 通过 | 通过 | 通过 | 文字 | 通过 | 通过 | 文字 |
| 7 | 雾笺 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 8 | 隐喻 | 通过 | 通过 | 通过 | 文字 | 通过 | 通过 | 文字 |
| 9 | 流光 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 10 | 心象 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 11 | 云阶 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 12 | 浮名 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 13 | 倾诉 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 14 | 回环 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 15 | 莫奈 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 16 | 时计 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 17 | 群唱 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 18 | 镜台 | 通过 | 通过 | 通过 | 云阶 | 通过 | 通过 | 云阶 |
| 19 | 52Hz | 通过 | 通过 | 通过 | 云阶 | 通过 | 通过 | 云阶 |
| 20 | IronTime | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 21 | 粒子歌词 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 22 | 星际歌词 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 23 | 余烬 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 24 | CSS 立方体 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 25 | 电蚀刻痕 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 26 | 霜花结晶 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 27 | 生物荧光 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 28 | 积木字墙 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 29 | 雷暴云砧 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 30 | 烟雨江南 | 通过 | 通过 | 通过 | 云阶 | 通过 | 通过 | 云阶 |
| 31 | 落日公路 | 通过 | 通过 | 通过 | 云阶 | 通过 | 通过 | 云阶 |
| 32 | 波普网点 | 通过 | 通过 | 通过 | 云阶 | 通过 | 通过 | 云阶 |
| 33 | 体素街机 | 通过 | 通过 | 通过 | 云阶 | 通过 | 通过 | 云阶 |
| 34 | 隧道远光 | 通过 | 通过 | 通过 | 云阶 | 通过 | 通过 | 云阶 |
| 35 | 黑色电影 | 通过 | 通过 | 通过 | 云阶 | 通过 | 通过 | 云阶 |
| 36 | 非欧传送门 | 通过 | 通过 | 通过 | 云阶 | 通过 | 通过 | 云阶 |
| 37 | 水底教室 | 通过 | 通过 | 通过 | 云阶 | 通过 | 通过 | 云阶 |
| 38 | 末日高架 | 通过 | 通过 | 通过 | 云阶 | 通过 | 通过 | 云阶 |
| 39 | 纸页快闪 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 40 | 运动路径 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 41 | 星轨跟拍 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 42 | 代码编辑器 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 43 | 立体掉落 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 44 | 动感波光 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 45 | 字潮 | 通过 | 通过 | 通过 | 云阶 | 通过 | 通过 | 云阶 |
| 46 | 巨幕 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 47 | 已发送 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 48 | 房间 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 49 | 提示词 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 50 | 文字 PV | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 51 | 文闪 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 52 | 星潮·银河 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 53 | 活字印刷 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 54 | 甜甜歌词 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 55 | 花笺 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 56 | 黑胶唱片 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
| 57 | 跳一跳 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 | 通过 |
