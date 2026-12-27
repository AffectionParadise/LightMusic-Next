# 真实 RLF 工程、JoyHack、EnCore! 和 PowerKaraoke 的歌词实测

2026-12-21 · Windows · Node.js 26.15.1 · [上轮测试](lyric-projects.md) · [打开文件与自动匹配](../guides/lyrics-subtitle-formats.md)

播放页歌词菜单的「打开歌词文件」可手动加载工程及导出文件。新增的 ELYR 也可以和音频同名放在一起。所有读取在本地完成，播放器不会向编辑器网站提交内容。导入不改写源文件、下载白名单或音频标签。取消或读取失败保留原歌词。

## 11 份第三方 RLF

来自 [yao-lu61/nicokara_project 固定版本](https://github.com/yao-lu61/nicokara_project/tree/f8386a68bed80f9502dad08afafea7742746bf24)。按该提交的 Git 对象编号核验 11 份 RLF 和 13 份同曲 LRC。原件均来自实际制作项目。部分作品同时有备份、不同分轨和不同完成度的文件。

通过 [readLyrics](../../src/services/lyrics/localLyrics.ts) 和 [parseLyric](../../src/core/lyrics.ts) 回读，另按工程内的文字及原始时间数组独立核对。表中计时片段包括和声，未标终点的词只核对其起点，末行缺终点不补造时长。与同版 LRC 对照的 9 组逐项比较主唱、和声、文本、行起止、词起止和注音区间，4803 个片段、1160 处读音均一致。

| 工程 | 主行 | 片段 |
| --- | ---: | ---: |
| Graceful Anomaly | 46 | 503 |
| Re-promise | 40 | 418 |
| Sugar Ripple / backup.rlf | 49 | 485 |
| Sugar Ripple / 主工程 | 51 | 485 |
| きらきらエブリディ | 45 | 416 |
| なかよし!〇!なかよし! | 71 | 646 |
| ユメウツツ→ハッピータイム | 64 | 629 |
| 夢と色でできている | 64 | 607 |
| 思い出のカケラ / main.rlf | 50 | 506 |
| 思い出のカケラ / music.rlf | 35 | 351 |
| 恋と魔法のセカイで | 54 | 593 |

| 工程 | 注音 | 首行起点至末行终点（秒） |
| --- | ---: | --- |
| Graceful Anomaly | 159 | 14.460 至 227.100 |
| Re-promise | 89 | 15.480 至 246.660 |
| Sugar Ripple / backup.rlf | 100 | 7.530 至 277.790 |
| Sugar Ripple / 主工程 | 100 | 7.530 至 277.510 |
| きらきらエブリディ | 93 | 2.580 至 207.990 |
| なかよし!〇!なかよし! | 107 | 0.680 至末行起点 199.030 |
| ユメウツツ→ハッピータイム | 83 | 13.000 至 254.580 |
| 夢と色でできている | 192 | 19.670 至 257.910 |
| 思い出のカケラ / main.rlf | 163 | 2.500 至 270.170 |
| 思い出のカケラ / music.rlf | 117 | 2.500 至末行起点 163.550 |
| 恋と魔法のセカイで | 174 | 17.470 至 287.480 |

| 工程 | 对照文件或特殊情况 |
| --- | --- |
| Graceful Anomaly | 同名 LRC，17 个间隙标记 |
| Re-promise | main.lrc |
| Sugar Ripple / backup.rlf | 备份的分行与时刻不同，按自身字符表复核 |
| Sugar Ripple / 主工程 | 同名合并 LRC，另有主唱和和声两份独立导出 |
| きらきらエブリディ | audio.lrc |
| なかよし!〇!なかよし! | all.lrc，另有两行重叠和声，末行终点未知 |
| ユメウツツ→ハッピータイム | MV.lrc，另有不带注音的版本 |
| 夢と色でできている | main.lrc |
| 思い出のカケラ / main.rlf | ruby.lrc |
| 思い出のカケラ / music.rlf | 另有 15 行尚未标时，全文与完成版一致，保留未计时原文 |
| 恋と魔法のセカイで | all.lrc |

初次读取时，Graceful Anomaly 报 `Invalid RLF character`。现按[编辑器源码](https://suwa.pupu.jp/RhythmicaLyrics.html)在 Shift_JIS 解码前识别单字节停顿，保留前词终点与下词起点之间的空档。重叠和声样本和其配套 LRC 原先均报 `Invalid word clock`。修复后第一句主唱为 135.890 至 139.230 秒，和声为 137.780 至 140.390 秒。第二句分别为 139.750 至 143.040 秒和 141.640 至 143.880 秒。分声部只匹配具有独立计时空格、括号及重叠时钟的写法。

对照还发现首个标记前的引号、小假名会在 LRC 丢失。同一字的读音规则可能从行中某一词才生效。现在前缀并入第一片段，按字所在片段的起点匹配 `@Ruby` 生效区间。

## 新接入和补齐的输入

| 文件与依据 | 验证材料 |
| --- | --- |
| [JoyHack Rec](https://desireforwealth.com/joyhack/rec.shtml) 2.1.0 TXT | [Windows 官方包](https://desireforwealth.com/software/joyhack_win.zip) 和 [Mac 官方包](https://desireforwealth.com/software/joyhack.zip) 的两份完成版<br>**实测**　每份 7 行、21 个片段。10.050 至 56.383 秒。按每秒 60 帧独立换算，`00:41:60` 为 42 秒。空格位不延长前词 |
| 同两包的未完成版 | 两份官方练习文件<br>**实测**　每份 2 个同步行、10 个片段，10.050 至 31.383 秒。另有 5 行无计时文字，不加入跳转索引 |
| [EnCore! CreatePRO](https://encore.su/CreatePRO/) 明文 `.elyr` | 官网导入预览实测两组自制输入，共 12 个片段。另对照[公开的明文写入格式](https://github.com/MadLord80/KFN_Viewer/blob/f9b8e53998a49cb5c2becf5bf513cf666cb9dc61/KFN_Viewer/KFN.cs#L439-L481)<br>**实测**　识别毫秒起止、正反斜线换行，零时长保留，空格和等号原样保留。首组 3 行，1.250 至 4.900 秒。次组 4 行，0 至 1.800 秒，末两行重叠。只向预览发送临时测试字符，未上传本地文件。未取得独立发布的成品 ELYR |
| [PowerKaraoke 官方定时 TXT](https://docs.powerkaraoke.com/books/ai-karaoke-cdg-creator-user-manual/page/advanced-lyrics-import) | 官方示例及自制变体<br>**实测**　示例 2 行、7 词，16.540 至 19.521 秒，逐词核对文本与起止。补测起点单列、双列、整数毫秒、小数秒、分秒、制表符和词内连字符 |
| [RhythmicaLyrics 内部数据导出](https://suwa.pupu.jp/Howto/RhythmicaLyrics/manual/doc/function/saveas.html) | 按 6.4 随附 Lua 输出语法自制 RLDATA，分别以 XML、TXT 打开<br>**实测**　读取字符、读音与行尾。1.250 至 1.750 秒后停顿，2.000 至 2.500 秒恢复。忽略表情与控制脚本 |
| [RhythmicaLyrics JSON 扩展](https://github.com/takatasan1/Rhythmicalyrics_json/tree/5c8ba78c9f52cc81fec38a47e766c58e86596992) | 按导出器写法构造 JSON、TXT，含数组尾逗号<br>**实测**　1.250 至 1.650 秒、1.750 至 2.500 秒，按文本区间还原读音 |
| [RhythmicaLyrics HTML 扩展](https://github.com/Sedimentary-Rock/RhythmicaLyrics_Export_Scripts/tree/1d6775e488b20e9018fe917363474d6e01ee6725) | 按静态段落及 ruby 结构构造 HTML<br>**实测**　两行原文、一个注音区间。格式没有时钟，保持未同步，不执行脚本 |

## 原生文件的边界

- **PK3**。重新从 [PowerKaraoke 公开发行包](https://www.powerkaraoke.com/src/dnl_eval.php) 静态提取示例并核对包内摘要。三个原生工程均返回 `Invalid text`，没有可靠的原生计时字段依据，未注册 `.pk3`。另外单独读取了同名原唱 MP3 的 ID3 标签，逐行比对 USLT。Living here and now 为 34 行，Miles Between Us 为 38 行，Off-key love 为 47 行。三个原唱都没有同步时标，三个伴奏都没有歌词。已有的曲库内嵌歌词入口能显示这些文字。需要同步时可用 [Tools 菜单](https://docs.powerkaraoke.com/books/ai-karaoke-cdg-creator-user-manual/page/tools)导出带时间 TXT 或 LRC。本轮未取得同一工程的 XML 导出原件。
- **Encore! Lyric**。受保护的原生 Lyric 与 PRO+ 未接入。本轮明确支持的是官网编辑器接受的 ELYR 纯文本，不将两种格式混用。

## 复测

运行下列命令。第二条使用固定提交下的原始目录结构，只需准备[脚本](../../tests/live/rhythmica.mjs)列出的工程和对应 LRC。最后两个参数传入 JoyHack 的原始 ZIP。脚本只读取示例文本，不启动软件。RLF 和 JoyHack 还在 Electron 的 Node 模式下回读通过。验证范围为歌词解析与时间轴，没有进行音频听校或桌面交互测试。

```sh
npm test -- tests/unit/rhythmica.test.ts tests/unit/lyric-projects.test.ts
node tests/live/rhythmica.mjs "<nicokara_project 根目录>" "<joyhack_win.zip>" "<joyhack.zip>"
```

[定时与错误输入测试](../../tests/unit/rhythmica.test.ts)使用自制内容。原件、音频、发行包和临时下载均不随源码分发。
