# PK2、RLF、LRCv2 与日文歌词卡实测

> 保留本轮样本和测试条件。后续已取得真实 RLF 工程，并验证了 JoyHack、EnCore! 明文及 PowerKaraoke 导出，见[第三方工程与官方样本复测](rhythmica-projects.md)。

2026-12-21 · Windows · Node.js 26.15.1 · [上轮结果](lyric-import-verification.md) · [格式指南](../guides/lyrics-subtitle-formats.md)

在播放页歌词菜单选「打开歌词文件」可读取 `.pk2`、`.rlf` 和 `.lrc2`。只有 `.lrc2` 新增同名自动匹配。工程文件始终手动选择，不加载工程引用的音频、图片或脚本，不修改原文件，也不增加下载后缀。遇到不兼容的版本，可另选带时间的文本。取消或读取失败时保留当前歌词。

## 公开原件

五份原件经 [readLyrics](../../src/services/lyrics/localLyrics.ts) 读入，再经 [parseLyric](../../src/core/lyrics.ts) 获取播放器使用的行和词。对照原件检查毫秒、正文与声部。还在 Electron 的 Node 模式下回读了同一批文件。以下记录文件时间轴，未用配套录音逐句听校，未做界面自动化。原件和音频不随仓库分发。

**`mary.pk2`**

- **时间轴**　476 条字符记录，16 行，91 个计时片段，9.365 至 66.640 秒
- **修正**　分离演示事件和歌词，保留最后一个片段的结束时间

**`nobody knows you.pk2`**

- **时间轴**　661 条记录，16 行，128 个片段，12.946 至 95.128 秒。逐行匹配配套 TXT 的 16 行
- **修正**　软件自动折行会落在词中，按作者换行还原正文

**`Full Song Word-by-Word.lrc2`**

- **时间轴**　70 行，1.200 至 175.310 秒。450 个片段逐个比对正文、起点、终点
- **修正**　分别读取成对标签，保留相邻词之间的空隙

**`FullSong-meaning with-hyperlink_&_Per_line_sync.lrc2`**

- **时间轴**　40 行，11.450 至 226.740 秒。核对全部行起点，排除两条纯器乐时间标记
- **修正**　释义与链接不进正文。第 148.780 秒的原件结束标记为 147.780 秒，保留起点并将终点留空

**`Multi_Singer.lrc2`**

- **时间轴**　41 行及 41 个声部标注，首行 0 秒，末行起点 152 秒，末行无结束标记
- **修正**　同在 18 秒起唱的两行分别保留，合唱行在 20 秒结束。以开头的声部标注为准

[PowerKaraoke 文件说明](https://docs.powerkaraoke.com/books/karaoke-cdg-creator/page/file)与[官方下载页](https://www.powerkaraoke.com/src/dnl_eval.php)用于确认产品和文件类型。样本取自 [AI Karaoke CD+G Creator 发行包](https://cfi.powerkaraoke.com/ai-karaoke-cdg-creator-setup.exe) 的 `Examples/Legacy`。只静态提取示例，未启动安装程序。本次安装包 SHA-256 为 `6e3f3cfac6179d3dae37c9c3c158adb7ff89d110f59cca1e742afec4866e1ad9`。确认的范围为两份原件使用的第 11 版字符表。读取双精度秒数，四舍五入至毫秒。通过独立扫描记录得到的全片段起止时间摘要校验两个结果。未验证其他版本、未同步的 PK2 或全部排版事件。

[LRCv2 作者示例](https://github.com/marz1877/LRCv2/tree/b6a2e840d6ae71253db398f5c349203e03d82911/Example)固定到同一提交。接入前这三份文件分别被当作 72、65、61 行无时间文本。现在识别该[提案](https://github.com/marz1877/LRCv2/blob/b6a2e840d6ae71253db398f5c349203e03d82911/README.md)的尖括号时间标记，保留同行译文、音译，跳过和弦名与章节名。其他 LRC 和 TXT 需要版本头与时间标签同时命中。普通增强 LRC 沿用原解析。行内译文、音译及和弦用自制例句验证，未实现样式和伴奏显示。

## RhythmicaLyrics 的验证边界

[作者发布的 6.4 源码](https://suwa.pupu.jp/RhythmicaLyrics.html)中，`@RhythmicaLyrics.hsp` 的 `hensu_Hozon` 依序写入 26 个变量。发布包、源码包中都没找到现成的 RLF，也未取得可核实来源的第三方成品。依据作者的写入顺序和 [HSPDA 存储实现](https://github.com/onitama/OpenHSP/blob/3dbb8729dad53ee876fc681696c8fe542698860b/src/plugins/win32/hspda/Hspda.cpp#L542-L568)，用 [HSP 3.7](https://hsp.tv/make/downlist.html) 运行[独立写入样例](../../tests/fixtures/rhythmica-writer.hsp)。验证了带变量名与匿名变量两种原生存储文件。样例歌词自制，尚待用编辑器实际保存的用户工程交叉验证。

| 样本 | 核对内容与实际结果 |
| --- | --- |
| RLF，保留变量名 | Shift_JIS、Unicode 转义、两种数组方向、读音以及 0 与 1 的区别<br>**结果**　「海」0 至 1.250 秒，读音 umi。「風」1.250 至 2.100 秒。「BC」3 至 4.750 秒，未单独标时的 C 并入 B |
| RLF，匿名变量 | 仅对 26 项目录按作者顺序识别，继续校验类型、维度和块长度<br>**结果**　同上，两行三个片段完全一致 |
| RLF，全未标时 | 自制数组的所有时间值为 0<br>**结果**　两行文字均保留，时间为 -1，不生成同步行 |
| 带检查标记的时间标签 | `[1\|00:01:25]` 等，忽略检查序号<br>**结果**　两字起点 1.250、1.750 秒，终点 2.500 秒 |
| さくら SSP 歌词卡 | 清零后取绝对毫秒值，忽略表情切换<br>**结果**　同上，等待值倒退的样本拒读 |
| さくら CROW 歌词卡 | 累加相对等待，跳过控制指令<br>**结果**　同上，指令不进入歌词 |

后三种是对照[导出说明](https://suwa.pupu.jp/Howto/RhythmicaLyrics/manual/doc/function/saveas.html)和源码中 `TO_TIMETAG_SAKURA2` 编写的短样本，仅支持带行首时间的常见写法。RLF 的计时值 0 表示未标记，1 表示零秒，其余按百分之一秒换算。RLF 按数组存储，文件上限为 32,000,000 字节。PK2、LRCv2 仍限 4,000,000 字节。损坏目录、过大数组和非法时间另有[拒读回归](../../tests/unit/lyric-projects.test.ts)。

## 未接入项

- **PK3**。同一官方包的三个 Bit Bangers 工程 `Living here and now`、`Miles Between Us`、`Off-key love` 逐一试读均返回 `Invalid text`。其结构与 PK2 不同，未找到可交叉核对的字符记录和时间单位。未登记后缀。
- **Encore! Lyric**。查阅了 [EnCore! 产品页](https://www.encore.lg-karaoke.ru/?oper=download)及[格式列表](https://github.com/gyunaev/spivak)。原生文件有加密保护，未接入。没找到能独立验证的公开明文歌词样本，未作时间轴通过结论。与同名的 Adobe Encore 字幕分开处理。

## 复测

在仓库根目录运行。第一项使用自制边界样本，第二项联网读三份 LRCv2 原件。第三项另查两份 PK2、配套 TXT 与本地生成的 RLF。最后一项用事先保存的三份原始 LRCv2 文件离线复测，保留原文件名和换行。两条路径均核对公开原件 SHA-256 和结果摘要。

```sh
npm test -- tests/unit/lyric-projects.test.ts
node tests/live/lyric-projects.mjs
node tests/live/lyric-projects.mjs "<Legacy 目录>" "<native.rlf 路径>"
node tests/live/lyric-projects.mjs "<Legacy 目录>" "<native.rlf 路径>" "<LRCv2 的 Example 目录>"
```

生成测试文件时，先将 `rhythmica-writer.hsp` 复制到含 HSP 3.7 命令行工具和 HSPDA 的独立测试目录。依次运行 `hspcmp -d rhythmica-writer.hsp`、`hsp3cl rhythmica-writer.ax`，生成 `native.rlf`。另测匿名目录时用一份副本，将 `#cmpopt varname 1` 改为 `#cmpopt varname 0`，更换输出文件名并去掉编译参数 `-d`。
