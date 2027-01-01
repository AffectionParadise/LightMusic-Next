# 歌词、音质与音源配置 · Lyrics, quality and source configuration

[文档中心](../README.md) · [播放与下载](playback.md) · [设置](settings.md)

For English instructions, see the [overview](../../README.en.md) or open the [user guide](#english).

## 歌词文件

- **识别文件**　了解不同用途可查[全球歌词与字幕格式指南](lyrics-subtitle-formats.md)。已有文件名时，从[扩展名索引](subtitle-format-index.md)查起。
- **视频字幕**　在 **播放工具 → 字幕** 中加载文字、位图或容器内嵌轨。支持范围见[使用说明](../architecture/media-implementation.md)与[兼容性实测](../parity/caption-compatibility.md)。

启动时，播放器会预缓冲上次的在线歌曲并单独加载歌词。关闭「启动时自动继续播放」仍会使用网络流量，歌曲保持暂停，点击播放时复用已缓冲的数据。开启「记住播放进度」会从上次停下的位置继续。暂停恢复的视频和直播不提前连接。

开启「显示罗马音」后优先保留音源读音。播放器根据整首原文判断是否为日语，为缺失读音的日语行与和声补全罗马音，包括纯汉字行。自动识别会跳过明显的中文行和独立译文。全汉字歌曲可为本曲指定「日语」，也可选「仅原有」停用自动转写。词典和本曲整行修正保存在本机，不改写歌词文件。详见[设置与实测](../architecture/java-runtime.md)。

### 本地歌曲怎么选歌词

在播放页的歌词菜单选「打开歌词文件」。可手动打开旧版 `.lml`，下载格式保持不变。Lyricsfile 自动关联用 `歌名.lyricsfile.yaml` 或 `歌名.lyricsfile.yml`。译文还可用 `歌名.tlyric.lrc`、`歌名.zh-Hans.lrc` 或 `歌名.en.lrc`，罗马音可用 `歌名.romalrc.lrc`。想明确指定一份译文时优先使用 `歌名.trans.lrc`。旧曲库缺少内嵌歌词时，重新扫描文件以读取原始标签。

原文和读音可以使用不同文件格式。例如把 `歌名.json`、`歌名.zh-Hans.lyricsfile.yaml`、`歌名.ja-Latn.sxf`、`歌名.ja-Hira.json` 放在歌曲旁，分别作为主词、译文、罗马音和假名。在歌词显示选项中开启需要的轨道。主词只有行时间时，逐音节假名也能按完整读音匹配到对应汉字。支持的对齐文件和示例见[多轨同步实测](../reports/lyric-companion-sync.md#歌词标注与多语言复测)。

帧计数或只有一个时间点的字幕，可先在「播放工具 → 字幕 → 下次导入时生效」指定编码、导入帧率、固定时长及倒推方向，再手动打开。PJS 默认用十分之一秒，导出软件用帧时勾选「PJS / 方括号按帧」。测试后把固定时长恢复为 0、帧率恢复为 25、编码恢复为自动，并取消额外勾选。自动同名查找仍用默认参数，不改写原文件。详见[格式复测及限制](../reports/lyric-format-audit.md#修复后复测)。

1. 在播放页中手动选择的文件优先，仅对本次播放生效。切换歌曲会取消旧的网络请求和注音转换。
2. 把 `雨季.ttml` 等文件放在 `雨季.flac` 旁。播放器按同名查找，忽略扩展名大小写，跳过空文件、只有元数据的歌词和无法识别的封装。歌曲标签中的同步歌词和纯文本也参与选择。优先级为逐字、逐行或同步图形、纯文本，同一档优先同名文件。多份同级文件按[读取列表](../../src/shared/lyricFiles.ts)排序，旧版 `.lml` 仅在其他同名文件不可用时读取。
3. 优先保留文件内的翻译、音译和假名。可另放 `雨季.trans.lrc`、`雨季.roma.yrc`、`雨季.kana.lrc`，按各轨时间匹配。没有时间时仅在行数一致的情况下按行对齐。
4. 在「设置 → 本地曲库 → 歌词来源」选择匹配顺序。默认本地优先，缺失时联网。选在线优先时，匹配失败会回到本地。先尝试曲目已有的音源标识，再按 QQ 音乐、网易云音乐、酷狗、酷我、咪咕依次在时限内查询。只用歌名和歌手搜索，缺失必要信息时跳过。版本、歌手或时长不合适时跳过候选，已知时长相差超过 3 秒会排除。结果只用于当前播放，不写回音频或歌词。关闭此项可停止本地歌曲在线查词。

### 在普通播放页跟唱和阅读

双击有时间的歌词，或用方向键选中后按 `Enter`，播放进度会立即定位，列表会平滑移到目标行。手动阅读后点「回到当前行」或按 `Home` 即可恢复跟随。移动途中可以重新定位或接手滚动。拖动进度条时歌词直接跟随指针，开启「减少动效」时直接到达目标位置。

当前样式为「普通」时，在底栏或播放页打开 **歌词选项 → 普通歌词参数**。入口右侧显示「经典」「舒展」或「自定义」。迷你窗从 **更多操作 → 歌词 → 普通歌词参数** 进入。使用其他样式时，在 **歌词选项 → 歌词样式** 中点「普通」右侧的调节图标。

按 `Ctrl+F`（macOS 用 `⌘F`）查找参数。输入「字号」「对唱」或英文名称会自动展开对应分组。按 `Enter` 定位下一项，`Shift+Enter` 返回上一项。也可以在设置中直接搜索「歌词字号」等参数名。

面板可预览字号、对齐和副歌词顺序，设置滚动后的恢复跟随时间。播放带时间轴的歌曲时，左侧显示「跟随播放」，与播放页使用相同的进度、倍速、歌词偏移和高亮色。跟随期间暂停歌曲，预览也会停下，此时调整播放位置，两处一起定位。点「继续预览」可以单独试看，恢复歌曲播放后自动重新跟随。若打开面板时歌曲已经暂停，默认先独立预览。主动点「暂停预览」只暂停左侧，歌曲继续播放。只有纯文本歌词时，预览显示原文，可直接滚动阅读。没有歌词时才循环显示示例。

在预览里滚动可试用恢复跟随时间和跟随按钮位置，双击歌词不会跳播。参数列表较长时，点击查找框右侧的向上箭头可回到参数顶部。

预览与播放页按各自可用宽度折行。长句超出可视高度时，跟随正在演唱的字。对唱或和声同时响起时，优先保留两边正在唱的行，空间不足才收起其余文字。滚动或按 `PageDown` 可查看完整原文和副行，按 `Home` 恢复跟随。

「经典」沿用原有的歌词位置与弹簧换行。「舒展」把当前行向上移动，增大行距，换成平滑滚动、轻柔长音和对唱分栏。切换预设会保留字号、对齐、罗马音优先、隐藏原文和恢复跟随。点「自定义」可找回最近一套进阶调整，即使保存了内置预设并重启也能找回。再次修改进阶参数会更新这套自定义值。

| 进阶调整 | 可以调整的内容 |
| --- | --- |
| 文字细节 | 主歌词字重、字间距、行高、副歌词比例与间距 |
| 布局与留白 | 宽屏分栏、歌词栏宽度、行距、当前行距顶部的位置、间奏留白及跟随按钮位置 |
| 层次与淡出 | 上下淡出范围、非当前行的模糊、亮度与缩放、聚焦上移和过渡时长 |
| 换行动画 | 在弹簧与平滑之间切换，调整时长与相邻行延迟。换行时长设为 0 可直接切换 |
| 逐字与长音 | 未唱文字亮度、高亮边缘羽化、上浮、辉光、放大、长音风格和判定时长。长音效果需要逐字时间轴 |
| 对唱与交接 | 识别独立且成对的男声、女声标签，合唱居中。可设置位置、行距、换行时长与停留。原有声部标注优先，交接不改变演唱时间 |

点击滑块旁的数值可精确输入。在小窗口和长歌词下，播放器会优先保证当前句可见。「减少动画」会限制动效，已保存的参数保留。宽屏分栏需在左右分栏的播放页查看。

使用其他样式时，点「仅保存」可保留当前样式，点「保存并使用」可切换到普通歌词。点「恢复默认」重置整个普通歌词面板，保存后才生效并清除自定义值。返回或关闭会放弃未保存的调整。旧版设置自动沿用。Folia 中的「阅读歌词」也使用这套列表的对齐、副歌词顺序和恢复跟随时间，字号由阅读面板适配。

- 在「歌词选项」顶部查看当前主文的时间来源。右键某个声部可看该声部的时间。「逐行时间 · 模拟逐字中」表示按行时长估算进度。关闭「普通歌词模拟逐字」可只给有真实词时的句子扫色。关闭「逐字高亮」则全部按行显示。
- 鼠标单击正文后按 Ctrl+C 或 Cmd+C 复制。双击正文、单击左侧时间戳或触屏轻点正文可以定位。正文按命中的主唱或和声跳转，时间戳始终定位到主唱。拖动阅读不会跳播。
- 按 Tab 进入列表，用 ↑、↓ 在主唱、和声和未定时段落之间移动。Enter 或空格定位到有时间的声部。PageUp、PageDown 翻页，End 到末句。按 Home、阅读时按 Esc 或点「回到当前行」恢复跟随。在「普通」参数面板把「恢复跟随」设为 0 后需要手动返回。
- 在「设置 → 歌词 → 显示」打开「显示罗马音」后，可到「普通」参数面板勾选「罗马音优先显示」。需要只读副行时，打开翻译或罗马音并勾选「有译文或罗马音时隐藏原文」。每句独立判断，缺少已开启的副行时仍显示原文。两项默认关闭，取消勾选即可恢复。文件内容和桌面歌词不变。
- 开关表示长期偏好。菜单提示「本曲暂无」时，换到有对应文字的歌曲会自动显示。「正在生成读音」期间可以继续阅读。来源失败或暂不可用时，仍可用「打开歌词文件」导入本地文件。

### 歌词没有时间轴时

- 普通模式可直接滚动阅读。Folia 模式保留所选效果，用歌名、歌手和专辑名轮换占位，缺失或重复的内容会跳过。开启减少动效后保留歌名。没有歌词时，点左上角「打开」可选择歌词文件。
- 全文都没有时间时，点左上角「阅读」查看歌词，按 Esc 返回舞台。部分歌词带时间时，舞台继续显示能同步的句子，点「部分歌词未同步」旁的「定位」可检查其余行。
- 整首都没有时间轴时，解锁桌面歌词或展开音乐岛，在歌词上滚动，或聚焦后按 ↑、↓、Home、End 阅读。翻行不会改变播放进度。迷你播放器和「同步歌词」壁纸显示首行。
- 播放器不会为纯文本补造时间戳。想恢复同步，可从歌词菜单打开带有效时间的文件。

### 在 Folia 查找和补齐未同步的行

1. **查找。** 输入歌词片段，或输入 `#8` 查第 8 行。行号按阅读顺序计算，跳过文件头、空行和播放器生成的间奏。点筛选图标可只看缺少时间的正文，暂时隐藏段落名和其他标签。
2. **核对。** 按 F3 或 Shift + F3 在结果间切换。窄窗口点选结果或按 Enter 看详情。切到「全文阅读」会标出选中的那一行，即使有重复句也能找到。浏览不会改变进度，点前后带时间的歌词才会跳转。
3. **补时。** 在句子开始时点「取当前时间」，或输入 `01:24.500`。预览会考虑歌词偏移。核对对应播放时间后点「应用」。起点要在歌曲范围内，并严格位于已有的前后两句起点之间。改动仅用于当前歌词，重新导入或切歌后失效，原文件不变。

带明确时间的写法如 `【００：０１，２０】`、`[0:00:04,200]` 会自动识别。缺少行时间时，可用行首的绝对逐字时间如 `<00:01.200>` 恢复起点。`<0,200>` 只有相对位置和时长，无法单独确定起点。`[Verse]`、`[副歌]` 等段落名可以保留为阅读标记，无需逐一补时。

### 导出透明歌词视频

打开带时间轴歌词的歌曲，建议先暂停。在「设置 → 歌词 → 透明歌词视频」点预览中的播放键，确认字幕、逐字高亮和翻译。棋盘格表示透明区域，预览和离线导出都不会启动播放器。

1. **定范围。** 默认导出整首，保留前奏和尾奏。时长未知时显示「全部歌词」，仅导出至末句后 2 秒。要保留完整尾奏，请等待歌曲时长读取成功。选「从当前位置」会记下点选时的播放进度。「从首句开始」可跳过前奏。「自选片段」可按 0.1 秒调整起点和时长，到曲尾自动截断。没有带时间的歌词或范围内没有歌词时无法导出。单次最长 6 小时。
2. **配音轨。** 默认无声，适合叠在已有音轨上。「当前歌曲」使用可用的本地原曲。「选择文件」在导出时打开系统文件选择器，请选择有权使用且与歌词对齐的本地音频。在线歌曲不会从播放地址或缓存取音。没有可用的解码器时仍可导出无声视频。
3. **排字幕。** 选择横屏或竖屏、720p 或 1080p、24、30 或 60 FPS，再选上方、居中或下方。预览沿用歌词偏移和字体。导出的 MOV 或 WebM 只有透明字幕层，不含封面、背景或 Folia 舞台特效。文件可能超过 1 GB，首次使用可先试导一段。
4. **选编码。** 默认 QTRLE 使用无损 QuickTime Animation。剪辑时可选 ProRes 4444，这两种都保存为 MOV。选 VP9 导出透明 WebM，适合在支持透明视频的浏览器中叠加。轻音分别试编并解码透明度样本，检测通过才启用相应选项。若检测失败，可点「重新检测」或改用 QTRLE。导出 ProRes 需为中间文件和成品同时预留空间，VP9 还需为单独的透明度视频预留空间。
5. **保存。** 点「导出透明视频」选择保存位置。音频与画面从同一时刻裁切，MOV 使用 48 kHz、16 位立体声 PCM，WebM 将同一段音频转为有损 Opus。播放音量、速度和音效不会写进文件。音频超长时截断，末尾相差不超过 250 毫秒时用静音补齐。差距更大时停止保存，请缩短片段或更换音频。

导出期间请留在歌词设置页。点击「取消导出」、切歌或离开本页会结束任务并清理临时文件。成功封装后才会替换你确认覆盖的目标文件。可在支持透明通道的剪辑软件中把视频放在素材上方。若导入 WebM 后出现黑底，请改用 MOV 并检查编辑器的透明通道设置。

### AMLL 与 Lyricify

在播放页打开歌词菜单，选择「打开歌词文件」，或把 `雨季.amll.json`、`雨季.amll.ttml`、`雨季.amll`、`雨季.json` 或 `雨季.ttml` 放在 `雨季.flac` 旁。双后缀文件与单后缀文件一样参与精度比较，同等精度先查找双后缀。扩展名 `.amll` 用于识别 TTML 或 JSON 内容，下载仍保留音源文件原格式。

AMLL JSON 可直接提供歌词行数组，也可放在 `lines` 或 `lyricLines` 中。每行的 `words` 包含 `word`、`startTime` 和 `endTime`，时间为从歌曲开头算起的毫秒数。支持整行翻译和音译、逐字音译、注音、对唱及独立计时的和声。可在歌词显示选项中分别开关译文、罗马音和假名。

Lyricify 快速导出文件可同时包含音节、译文和读音。逐行文件只提供行级时间，不能恢复原唱的真实逐字时间。[上游格式说明](https://github.com/amll-dev/applemusic-like-lyrics/blob/main/packages/docs/src/content/docs/en/guides/lyric/quickstart.mdx)

### 假名和音源

假名可独立于罗马音显示。先使用 QRC 的 `[kana:]` 和 TTML 的 ruby 注音，再匹配假名轨、带时间的音译和整行音译，最后由本地词典补缺。整首 QRC 的汉字计数不符时不套用这份标记，避免后续各行错位。自动推断可能误读人名、特殊唱法和多音字。

| 音源 | 实际读取与抽查情况 |
| --- | --- |
| QQ 音乐 | 《Lemon》和《夜に駆ける》均返回 QRC 原生假名，分别对齐到 51 和 62 行。读音轨与注音可以分开显示 |
| 网易云音乐、酷狗 | 相同两首歌返回了音译。网易云读取 `yromalrc` 或 `romalrc`，酷狗从 KRC 的 `language` 读取音译。罗马音转写为假名时按时间和原文中的假名核对 |
| 猫耳 FM | 与 Java 版一致，按接口顺序取前 300 条弹幕，使用各自的发送时间生成逐行 LRC。播放时按时间排列，支持随节目下载或单独保存。弹幕是听众留言，可能与台词不同，没有独立的译文或罗马音轨 |
| 酷我、咪咕 | 《Lemon》样本有正文，未获得独立读音轨 |
| 汽水音乐、哔哩哔哩、李志、千千音乐 | 未在抽查中确认独立的原生假名。汽水音乐可复用 KRC 的语言轨 |
| HiFiTi、咕咕音乐 | 有内嵌播放器时跟随对应音源，其他情况读取帖子提供的歌词。抽查的两份 LRCX 均未提供独立音译轨 |

样本只说明当次返回的版本。音源接口、地区和发行版本均可能影响结果。

### 支持的文件

**扩展名 · 读取内容**

- **AMLL、JSON** AMLL 行数组、逐字时间、对唱与和声。AMLL 的 TTML 也可直接打开
- **ALRC、ESLRC、SPL** LRC A2、EsLyric 和 SPL。普通 LRC 中的方括号行内时间也会识别
- **LYL、LQE** Lyricify Lines 逐行时间和 Quick Export 音节、翻译与音译
- **LRC** 普通行时间、重复时间标签、偏移量及增强 LRC
- **TTML** 常见绝对时间、逐字 span、结束时间、翻译和罗马音、按 `ttm:agent` 分侧的对唱、`x-bg` 和声。[样本和验收结果](../parity/lyrics-parity.md)
- **YRC、QRC、KRC、LRCX、MRC** 对应平台的逐字文本或已支持的编码封装，详见下文
- **LYS、ELRC、KSC、TRC** 词起点和时长、绝对时间、KSC 字组和 TRC 逐字时长
- **WEBVTT、SBV、SMI、SAMI、DFXP** WebVTT 别名、SBV 和 SAMI 字幕、TTML 兼容的 DFXP
- **PJS、MPL2** `15,35,"Hello"` 和 `[15][35]Hello` 默认都在 1.5 至 3.5 秒显示。开启「PJS / 方括号按帧」并按 25 帧/秒重新导入后，同一条在 0.6 至 1.4 秒显示
- **SRT、VTT、ASS、SSA** 字幕起止时间、VTT 行内时标、ASS 卡拉 OK 计时。SRT 和 VTT 的后续文本行显示为副歌词
- **XML、JSON、TXT** TTML、QQ 歌词 XML、OpenLyrics 和 OpenSong 的歌词正文，网易云、LX、李志 `lines`、酷我 `lrclist`、LRCLIB、Spotify `lines`、Musixmatch `lyrics_body` 和 `subtitle_body` 等 JSON 字段，无时间轴文本
- **JSONL、CHO、CHOPRO、CHORDPRO** 逐行 JSON 时间与文字，和弦谱的歌词正文
- **MID、MIDI、KAR、歌唱谱 TXT** 标准 MIDI 0、1 类的歌词或文本事件，处理变速和 SMPTE 时基。歌唱谱识别常用 UltraStar、Vocaluxe 音节、节拍、间隔和分部，不做评分
- **MUSICXML、MXL、MEI、LY、ABC** MusicXML 按首个含词声部第一段的音符、速度和休止计算，MXL 读取单份压缩谱。MEI、LilyPond 和 ABC 提取常见歌词文字。复杂反复、不同录音的速度和完整谱面排版需要手动校对
- **CDG、ZIP** 播放页按音频时间绘制 [CD+G](https://jbum.com/cdg_revealed.html) 调色板、图块、异或和滚动。ZIP 需只含一份 CDG。音频须另行导入，图形没有可复制或注音的文字

- 文本和乐谱文件最多 4,000,000 字节，CDG 最多 12,000,000 字节，图形歌包最多 32,000,000 字节。文本支持 UTF-8、带字节序标记的 UTF-16 和 GB18030。独立译文和罗马音按各自的格式另存，例如 `雨季.trans.lrc` 和 `雨季.roma.yrc`，可分别携带逐字时间。文件已有翻译或罗马音时优先使用内置内容。
- KRC 支持明文与 `krc1` 数据，LRCX 支持 `tp=content` 响应，MRC 支持明文和十六进制数据，QRC 支持明文、LyricContent XML、已支持的十六进制载荷及响应 XML。不同客户端的私有二进制封装可能无法解码。TTML 支持独立计时的和声、帧和时钟单位，不还原完整排版。
- 首句在第 3 秒或之后开始时显示前奏点。歌词行或最后一个词有结束时间，且距下一句至少 4 秒时显示间奏点。点的亮度和呼吸跟随播放时钟。只有行起点时不猜测拖音长度。开启「减少动画」可关闭脉动。
- 逐字时间存在时直接使用。普通 LRC 可以按字宽模拟。无时间轴的纯文本可手动滚动。单独下载与随音乐下载都保留音源实际提供的歌词格式。可在下载设置中关闭独立副轨，或开启「额外保存逐行 LRC」。旧文件不改写。详见[分站实测及限制](../parity/java-audit.md)。

![间奏中的等待点](../screenshots/interlude.png)

## 音质与 Java 版对照

| 项目 | 迁移情况 |
| --- | --- |
| 音质 | 沿用 [Java 版](https://github.com/AffectionParadise/LightMusic) 的 LQ、MQ、HQ、SQ 图标。HR 显示为 Hi-Res（高解析音频），至臻全景声和至臻母带分别使用环绕声波和金色皇冠图标。七档均适配深浅主题。本地按音频编码、采样率、位深与码率判断。在线曲目优先显示当前播放响应的音质，其次显示音源标注的最高档位，再次显示上次播放记录。悬停可区分来源。资料不足时显示「音质 –」。全景声和母带仍为独立偏好。 |
| 歌词 | 下载保留音源格式，支持翻译、罗马音、繁体转换和桌面歌词。等待点只在滚动列表上渲染，导出文件保留原时间轴。 |
| 数据 | 从「设置 → 存储与备份 → 导入与备份」选择旧目录、LMD 或 BAK。完整导入会替换队列与历史，提供只合并列表与收藏的选项。JSON 仅合并。保留最近两次导入前快照。详见[迁移指南](../parity/java-next-fields.md) |
| 关于 | 独立展示应用与 Electron 版本、源码、反馈、使用指南、协议和致谢。更新检查仍依赖签名发布源。 |
| 播放 | Electron 使用浏览器音频和独立 GStreamer 进程，无需安装 Java。具体限制见[功能对照](../parity/parity.md)。 |

![关于页面](../screenshots/about.png)

## 无损偏好与手动换源

[查看 15 个内置音频来源的无损偏好与自动换源实测](../reports/quality-verification.md)

在「设置 → 播放控制 → 音质」选择无损。播放在线歌曲时，更改实际生效的音质会从当前位置重新取流。酷我会先请求 FLAC。QQ 音乐若未返回无损地址，会尝试 320 kbps，再尝试默认档位。若 LX 或 Java 解析服务只返回有损流，播放器会短暂检查同一曲目的内置接口，有可用的 FLAC 时优先采用。

开启「设置 → 音源 → 换源与重试 → 播放失败时自动换源」后，歌曲和点播节目遇到空地址、仅限试听、登录或会员限制、受保护音轨、缓冲超时或解码失败时，轻音会尝试从其他来源匹配可独立播放的完整版本。队列保留原条目，播放栏显示实际音源。关闭此项可停止正在进行的失败匹配。

播放器按标题、歌手或主播、版本、专辑和时长匹配。同等匹配下优先选择实际音质符合偏好的版本，整组不可用时再尝试下一组。节目进入歌曲目录前需能核实同版专辑和时长。未匹配到时，支持原站播放的猫耳和喜马拉雅节目仍会尝试原站播放器。直播和视频不参与录音匹配。

「设置 → 音源 → 换源与重试 → 音质不足时自动换源」默认开启。升级后沿用已保存的开关状态。当原曲能播放且实际音质低于偏好时，播放器在后台匹配歌名、歌手和专辑相同、时长相差不超过 1 秒的录音。

例如，偏好 SQ、当前播放 LQ 时，播放器优先找 SQ。没有 SQ 时，其他来源实测可播的 HQ 也能接替 LQ。只有目录标注、实测同档或更低、无法确认是同一录音，或已手动选定音源时，保留当前播放。

新音源在后台解码，确认音质、缓冲和进度后，用约 85 毫秒交叉淡化完成切换。预热期间拖动进度条会取消旧位置的预热，停止拖动后按新位置复核。切换成功后，拖动和暂停恢复沿用已选录音及请求档位，队列保留原曲。

从当前歌曲的「更多操作 → 歌曲信息 → 手动换源」进入。播放器逐档请求音频片段，按实际返回的音质去重，并标出本次[实测最高音质、格式和估算码率](../screenshots/source-probes.png)。例如请求 320 kbps 和 128 kbps 都返回普通音质时，下拉框只列出一次 128 kbps。无法确定档位的响应不会变为可选项。网络、授权和检测超时都会影响结果，可点击「重新检测」。

每个候选版本默认选中实测最高档位，也可指定其他已验证的档位，再点击「切换音源」或双击候选项。顶部音质菜单直接调整当前音源，恢复原音源时也可选档。只想切换当前歌曲音质时，可直接点击[底栏音质图标](../screenshots/quick-quality.png)，无需搜索其他音源。单次选档只对当前播放生效，全局偏好保持不变。部分音源可能降档，播放后的实际音质以顶部显示为准。

播放中切换和恢复都会先静音缓冲新音源，对齐进度后再交叉淡化。若准备失败或中途取消，原音源继续播放。暂停时换源会保留暂停状态。下载权限不受播放偏好影响。

## LX 自定义音源

[多格式导入实测](../reports/source-packages.md) · [LX 脚本与平台逐项验证记录](../reports/lx-source-audit.md)

从主窗口右上角「主菜单 → 音源配置」或「设置 → 音源 → 音源配置 → 配置」打开同一弹窗。主题和频谱仍可在各自的设置中调整。

选择「链接导入」可填入[声库](https://hebijunge.github.io/musicfree-plugins/)的 MusicFree、LX、澜音 Ceru v2 / v3、Baka V2 或 MyGo 链接。选择预设只会填入地址并切换为「仅导入」。核对后再提交。订阅按导入当时的清单读取，需要更新时重新导入。

1. 「导入文件」支持多选 UTF-8 JS、订阅 JSON、离线 ZIP 和轻音备份。链接也支持公网 HTTPS 直链。只导入可信脚本，校验时会在隔离环境执行初始化。单个脚本限 5 MiB，ZIP 限 16 MiB，音源库限 256 项、64 MiB。失败项会列出原因，其余有效脚本会保存。导入过程中点「取消导入」可放弃本批更改。
2. 按名称、协议或平台筛选。「平台解析」用于匹配的内置平台，勾选「导入后启用最后一个兼容音源」只会自动启用此类脚本。要使用「独立曲库」，点「启用并搜索」，在弹窗顶部输入关键词，选择搜索结果即可播放。它使用插件自己的编号，播放失败时不会换成其他平台的同号歌曲。能否搜到或播放取决于原服务、脚本和账号授权。仅有搜索或解析能力的独立插件保留在「仅管理」，可查看详情、重新校验、导出或移除。

   同时只能启用一项。移除或停用后会恢复内置解析。独立曲目需要重新选中原脚本才能播放。进入队列的曲目只保存显示信息与标识摘要，不保存原始搜索结果或播放链接。再次播放时如需重新查询，会核对插件与曲目标识。此类曲目不提供下载。「导出全部」仅保存脚本和显示名称。恢复时重新校验并按脚本内容去重。

   在音源库点[「批量管理」](../architecture/lx-batch.md)。勾选不会切换播放音源。按住 Shift 点复选框可连续选择。全选和反选只影响当前结果，更改搜索词或分类会保留已有选择。点底部「已选」核对全部目标，包括筛选外的项目。按 Esc 返回音源配置，搜索框中有文字时先清空搜索。

   - 「校验」依次初始化所选脚本，检查插件能力。失败项保留原配置，可点「重试失败项」。执行期间取消校验会放弃这批校验结果。通过校验仍需平台授权和服务可用才能播放。
   - 「导出」将所选脚本和名称保存为一个 JSON 备份，可用「导入文件」恢复。备份可能含密钥，请妥善保管。
   - 「移除」会列出待移除的音源，确认后从音源库移除，保留原始文件。包含使用中的音源时，播放解析会恢复为内置方式。

3. 支持 [LX 桌面端脚本协议](https://lxmusic.toside.cn/desktop/custom-source) 的 `inited`、`request`、`musicUrl`、`lx.utils.crypto.md5` 及部分缓冲区工具。已映射网易云 wy、QQ 音乐 tx、酷狗 kg、酷我 kw、咪咕 mg 和汽水音乐 qs。按声明的音质匹配 128k、320k、flac、flac24bit。脚本无法解析时回退内置音源。下载、本地文件和视频继续走原有路径。
4. 脚本在隔离 Worker 中运行。匹配的在线歌曲名称、歌手、专辑、平台编号等会提供给脚本。脚本下载和初始化仅允许使用公网域名的 HTTPS 服务。播放解析和音频流支持公网域名或公网 IPv4，使用 HTTP 80 或 HTTPS 443。HTTP 流量未加密，请留意歌曲信息泄露和内容被篡改的风险。脚本可使用 GET、HEAD、POST 和有限请求头。若解析失败，播放器会尝试内置音源。在「音频信息 → 播放与输出 → LX 解析」可查看本次实际使用的脚本或回退状态。依赖私网、Node.js、其他加密辅助函数、更新接口或 `local` 扩展的脚本可能不兼容。仓库不附带第三方音源。
5. 脚本存放在用户数据目录的 `lx-source.json`，其中可能包含密钥。请勿随问题报告或公开备份分享。

## English

With **Normal** selected, open **Lyric options → Normal lyric controls** in the bottom bar or player. In the mini player, open **More actions → Lyrics → Controls**. Use `Ctrl+F` (`⌘F` on macOS) to find a control, including those in collapsed sections. Press `Enter` or `Shift+Enter` to move between matches. Save to apply your changes or close to discard them.

**Classic** and **Spacious** keep your general settings. **Custom** recalls your latest advanced edits even after you save a built-in preset and restart. Further advanced edits replace that set. **Reset** clears it only after you save.

On the playback page, double-click a timed line or select it with the arrow keys and press `Enter`. Playback seeks immediately and the list scrolls smoothly to the line. Press `Home` or click **Follow** to return to the current line. You can interrupt the scroll at any time. Scrubbing and reduced motion use immediate positioning.

Scroll the preview to try the return button and follow delay without seeking. Untimed lyrics display as scrollable text. The sample appears only when there are no lyrics. Use the up arrow next to the search box to return to the top of the controls.

Scroll to read lyrics without timestamps. When a track mixes timed and untimed lines, only timed lines highlight, seek or set practice loops. The player temporarily uses the regular lyrics layout and keeps your preferred effects. To restore sync, open a timed file from the lyrics menu.

For fully untimed lyrics, scroll over unlocked desktop lyrics or the expanded Music Island, or focus the text and use ↑, ↓, Home and End. Reading leaves playback unchanged. The mini player and wallpaper show the first line when lyrics are enabled.

A paused track loads lyrics independently of audio. Supplied readings take priority. The player checks the full original text before generating readings for Japanese lines, including kanji-only lines and backing vocals. Clear Chinese phrases and translations are skipped. Use **Japanese** for a song without kana or **Provided only** to disable generation. A personal dictionary and track-specific line corrections are saved locally and leave the lyric file unchanged.

Place a matching file such as `Rain.ttml` next to `Rain.flac`. Manual selections take priority for the current session. Word timing takes precedence over line timing and synchronized graphics, followed by plain text. Files win ties with embedded tags. Legacy `.lml` is a read-only fallback. Add `Rain.kana.lrc` for a separate kana track. QRC kana and TTML ruby take priority over matched pronunciation tracks and dictionary readings, even when romanization is hidden.

**Settings → Local library → Lyrics** lets you choose local or online lyrics first, or disable online lookup. Local first is the default. When local files and audio tags have no usable lyrics, the player tries the linked provider or searches by title and artist. It checks recording versions and duration and keeps the match in memory. Disable this option for offline local lyric lookup.

For MissEvan, the player converts the first 300 timed comments in response order to LRC, as in the Java version. The text comes from listeners and may differ from the dialogue. Comments can be saved with the audio or downloaded separately.

| Formats | What the reader accepts |
| --- | --- |
| AMLL, JSON | AMLL TTML or a JSON array of lines, optionally under `lines` or `lyricLines`. Word times are absolute milliseconds. Matching `Rain.amll.json` and `Rain.amll.ttml` files work too |
| ALRC, ESLRC, SPL | LRC A2, EsLyric and SPL inline word clocks |
| LYL, LQE | Lyricify Lines and Quick Export with syllables, translation and pronunciation when provided |
| LRC | Line clocks, repeated timestamps, global offsets and enhanced LRC |
| TTML | Absolute clocks, timed spans, line ends, translations, romanization, `ttm:agent` duet alignment and `x-bg` backing vocals |
| YRC, QRC, KRC, LRCX, MRC | Provider text and supported payloads, including KRC1, LRCX content responses, QRC XML or hex and MRC hex |
| LYS, ELRC, KSC, TRC | Word offsets, absolute inline timestamps, KSC groups or TRC durations |
| WEBVTT, SBV, SMI, SAMI, DFXP | WebVTT alias, SBV and SAMI cues and TTML-compatible DFXP |
| SRT, VTT, ASS, SSA | Cue boundaries, inline VTT timestamps and ASS karaoke tags. Additional SRT/VTT lines become secondary text |
| XML, JSON, TXT | TTML or QQ XML, NetEase, LX, Li Zhi or Kuwo lyric fields and unsynchronized text |
| JSONL, ChordPro, MIDI/KAR, UltraStar TXT | Text cues, chord sheet lyrics, tempo-aware MIDI lyrics and timed singing notes |
| MusicXML, MXL, MEI, LY, ABC | Basic timing for partwise MusicXML and a single compressed score, text extraction for other scores. Repeats and alternative verses may need manual alignment |
| CDG, ZIP | Synchronized CD+G graphics in the player. A ZIP may contain one CDG file. Load the audio separately. Graphics do not provide searchable text |

Text and score files are limited to 4,000,000 bytes. CDG graphics and ZIP archives are limited to 12,000,000 and 32,000,000 bytes respectively. Text may be UTF-8, UTF-16 with a byte-order mark or GB18030. Add `Rain.trans.lrc` and `Rain.roma.lrc` for separate translations and romanization. Some proprietary binary wrappers, TTML styling is not reproduced. Frame clocks and independently timed backing parts are supported. Downloads keep each provider document in its own format. Independent tracks can have different formats, such as `Rain.roma.yrc`. Turn off secondary files or enable an additional line-timed LRC copy in download settings. Embedded annotations remain in the original.

Intro dots appear when the first cue starts at three seconds or later. Interlude dots appear for gaps of at least four seconds after a known line or word ending. Pausing freezes them, seeking recomputes their progress and reduced motion disables the pulse. Manual scrolling, word highlighting, translated lines and desktop lyrics remain available.

**Java migration.** Back up your data before opening **Settings → Storage & backup → Import & backup**. For an old folder, LMD or BAK, full import replaces the queue and history. Choose lists and favorites only to keep playback and settings. JSON always merges lists. The two latest pre-import snapshots are retained. Local files stay in place. The original Java LQ, MQ, HQ and SQ icons are joined by a Hi-Res badge for HR, a surround waveform for Atmosphere and a gold crown for Master. All seven levels have light and dark variants. Local badges use available audio properties. Online badges depend on the delivered format and estimated bitrate. The About page links to the original project, credits and license.

**Lossless playback and manual switching.** Changing the effective quality reopens an online track at its current position. Kuwo requests FLAC first for lossless playback. If QQ Music returns no lossless address, the player tries 320 kbps before the default tier. When an LX or Java resolver delivers a lossy stream, the player briefly checks the built-in provider for FLAC on the same recording.

**Automatic switching.** If a song or on-demand episode has no full stream, the player looks for an independently playable copy. This includes previews, sign-in or membership requirements, protected audio, timeouts and decoding failures. The original stays in the queue. Turning off automatic switching on failure cancels a pending search.

The player matches title, artist or host, version, album and duration. Ties favour your preferred quality. A weaker group is tried only if the entire group fails. Episodes need matching release and duration details to switch to a song. If no match works, supported episodes can still use the Missevan or Ximalaya player. Live radio and videos are excluded.

[Playback checks for 15 built-in audio providers (Chinese)](../reports/quality-verification.md)

**Switch sources for better quality** is an independent option under **Settings → Sources → Recovery**. It is on by default. Updates preserve saved preferences. When the current stream falls below your preference, playback continues while the player checks recordings with the same title, artists and album and a duration within one second. The player decodes the new stream in the background and checks its quality, buffer and position before an 85 ms crossfade. Seeking during preparation cancels the switch. Unknown quality, unmatched recordings and manual selections leave playback unchanged.

Open **More actions → Track details → Switch source**. The player samples all supported tiers for each recording. A quality menu lists only the tiers actually delivered, with duplicates and unverified tiers removed. The [results](../screenshots/source-probes.png) show the best stream found, its format and the estimated bitrate. Network conditions, permissions and timeouts affect the results. Choose **Recheck quality** to refresh them.

Each recording defaults to its highest verified tier. Choose another tier before switching, or use the [quality badge](../screenshots/quick-quality.png) on the bottom bar to switch the current recording without searching other providers. You can also pick a tier when switching back to the original. This choice applies to the current playback only. A provider may deliver a lower tier. The top card shows the actual stream. The player buffers the new recording in silence, aligns the playheads and crossfades. Failed or cancelled switches leave playback unchanged. Switching while paused keeps playback paused. Download permissions are unchanged.

**Source configuration.** Open the main menu or go to **Settings → Sources → Source configuration → Configure**. A preset fills the URL and selects **Import only**. Confirm to read the current MusicFree, LX, Ceru v2 / v3, Baka V2 or MyGo package. Import again to refresh. You can also import trusted JS files (5 MiB each), ZIP archives (16 MiB each), JSON subscriptions and LightMusic backups. The library holds up to 256 scripts and 64 MiB. Scripts initialize during import. Cancelling discards the batch.

Filter the library by platform or name. **Resolvers** handle matching built-in platforms and support automatic activation at import. For **Catalogs**, choose **Use catalog**, search at the top of the dialog and select a track. Each catalog uses its own IDs. These tracks require the original plugin and do not support downloads. The library stores display metadata and identifiers derived from the plugin and track. Raw results and playback URLs stay in memory. Service access and authorization still apply.

**Manage only** entries can be inspected, verified, exported and removed. Removing or disabling a resolver restores built-in resolution. **Export all** saves scripts and names in a private JSON backup. Import validates them again and merges duplicates.

Choose [**Bulk manage**](../screenshots/lx-batch.png) to work with several scripts. Shift-click a checkbox to select a range. **Select results** and **Invert** apply to the visible results. Selections survive filter changes. Use the selection count to review the full set. **Check** initializes scripts in sequence. Failed scripts keep their previous settings and can be retried. Cancelling a check discards the batch. **Export** saves the selection as one private JSON backup. **Remove** lists the affected scripts before confirmation and keeps the original files. Removing the active source restores built-in resolution.

The [LX desktop interface](https://lxmusic.toside.cn/desktop/custom-source) subset covers `inited`, `request`, `musicUrl`, `lx.utils.crypto.md5` and basic buffer helpers for wy, tx, kg, kw, mg and qs. The player chooses among the declared 128k, 320k, flac and flac24bit tiers. Failed resolution falls back to built-in playback. Local tracks, videos and downloads keep their existing paths.

A sandboxed worker receives matching online track details and platform IDs. Script downloads and initialization require public HTTPS domains. Playback requests and audio streams support public domains and public IPv4 addresses on HTTP port 80 or HTTPS port 443. HTTP traffic is unencrypted and may expose track information or be modified in transit. The request bridge supports GET, HEAD and POST with limited headers. On resolution failure the player tries built-in sources. Check **Track information → Playback and output → LX resolution** for the actual source or fallback status. Scripts requiring private hosts, Node.js, additional crypto helpers, update APIs or the LX `local` extension may be incompatible. Keep the profile’s `lx-source.json` private because scripts can contain credentials.
