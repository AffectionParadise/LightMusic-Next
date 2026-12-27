# Apple Music 风格歌词实现手册

面向 LightMusic-Next · 2026-12-16 · 播放页、桌面歌词与独立播放器

> **版本说明**　本手册和离线示例保留初版参数。当前播放器的柔边、失焦层次、长音和滚动曲线已依据原生录屏调整。请以[原生录屏校准记录](lyrics-native.md)和[逐帧数据](../reports/data/lyrics-native-frames.csv)为准。

**先校准时间，再校准位置，最后调光。** 在 10.700 秒暂停，确认“风掠过山海”中只有“山”扫到一半。保持暂停，检查“山”是否清晰上浮、相邻两字是否轻微跟起、远处歌词是否仍能辨认。最后恢复播放，观察下一行能否平顺地接住视线。

[打开离线交互手册](apple-music-lyrics.html) · [项目歌词格式与导入说明](lyrics-and-sources.md) · [逐项验收记录](../parity/lyrics-parity.md)

## 01　复现目标和边界

本手册以桌面横屏播放页为主，提取 Apple Music 同步歌词与 Sing 的公开行为，给出一套可运行、可测量的 Electron 实现。可以按本文复现项目的视觉和交互基线。要声称与某个 Apple 客户端逐帧一致，还需要同版本、同设备、同音频的参考录屏与误差报告。

| 标记 | 依据 | 实现时如何使用 |
| --- | --- | --- |
| 官方行为 | Apple 的使用手册、发布说明与歌词交付规范 | 确认功能、角色与输入语义。平台之间可能不同。 |
| 项目基线 | 当前仓库的 TypeScript、CSS 和自动化测试 | 下文所有未特别标明的像素、时长和曲线均来自这套实现。 |
| 扩展建议 | 面向独立实现的工程取舍 | 目标设备的测量容差、性能预算等需要自行验证。 |

**官方行为。** [Windows 版使用手册](https://support.apple.com/zh-cn/guide/music-windows/musf438ffc97/windows)说明同步歌词可滚动并选句跳转。[Apple Music Sing 发布说明](https://www.apple.com/newsroom/2022/12/apple-introduces-apple-music-sing/)说明逐节拍动画、独立伴唱和对唱分侧。[iPhone 与 iPad 歌词说明](https://support.apple.com/zh-cn/105076)说明按可用性显示翻译、发音，缺少同步歌词时可能显示完整文本。人声音量调节属于音频处理系统，本文只实现显示和控制播放位置。

**建议按四步验收。** 先用一条固定时间轴通过暂停、跳播、倍速测试。再加静态排版和多行定位。第三步加入逐字遮罩、上浮和光晕。最后接入多声部、手动阅读、桌面窗口与性能降级。每步保留能关闭后续效果的开关。

## 02　输入、规范化与同一条样本

### 时间轴只有一个内部单位

项目的 `Line.time`、`Word.startTime`、`Word.endTime` 和播放器时间都是**绝对秒**。增强 LRC 样本使用绝对时间，播放器解析后按词起止时间绘制。`wordMotion` 的入参使用毫秒，CSS 位移用 em，模糊半径用 CSS px。跨边界转换一次，在同一层里不要混用单位。

```ts
type Word = { text: string; startTime: number; endTime: number }
type Line = {
  time: number
  endTime?: number
  text: string
  words: Word[]
  sub?: string
  roman?: string
}
```

| 输入 | 转换 | 必须保留的细节 |
| --- | --- | --- |
| TTML | 以 p 分行，以带时间的叶子 span 分词 | 词间空格、行尾、注释、声部、原始顺序。导出时保留源数据。 |
| 增强 LRC、YRC、QRC、KRC 等 | 各自解码，经统一标记转换为绝对秒 | 不同格式里的第二个数字可能是时长。先确认格式，再求结束时间。 |
| 行级 LRC | 行起点加可选结束时间 | 允许按字宽估计，必须能关掉模拟逐字。 |
| 无时间文本 | `time = -1`，按原顺序显示 | 禁止自动滚动和定位，允许浏览、复制、重新导入。 |
| 空内容或坏文件 | 尝试已有备选，缺失时显示空态 | 清除上一首的行、菜单和动画，保留打开歌词文件入口。 |

### 可直接保存为 UTF-8 的增强 LRC 样本（山海.elrc）

```text
[00:04.000]<00:04.000>云<00:04.400>从<00:04.900>窗<00:05.300>前<00:05.900>走<00:06.500>
[00:06.500]<00:06.500>灯<00:06.900>沿<00:07.300>着<00:07.700>桥<00:08.300>开<00:09.000>
[00:09.000]<00:09.000>风<00:09.300>掠<00:09.600>过<00:10.100>山<00:11.300>海<00:12.100>
[00:12.100]<00:12.100>把<00:12.500>夜<00:12.850>色<00:13.200>推<00:13.900>开<00:14.900>
[00:19.500]<00:19.500>天<00:20.000>光<00:20.400>落<00:20.800>进<00:21.300>来<00:22.100>
[00:22.100]<00:22.100>我<00:22.600>在<00:23.050>这<00:23.450>里<00:24.000>等<00:25.100>
[00:25.100]
```

**走查。** 首行在 4.000 s，前奏满足等待提示条件。第三行“山”从 10.100 唱到 11.300。第四行末字在 14.900 唱完，第五行从 19.500 开始，中间有 4.600 s 间奏。最后的空时间标签给出终止点。交互版使用同一组时间，另加演示译文。

### 同一句的 TTML 表示

```xml
<?xml version="1.0" encoding="UTF-8"?>
<tt xmlns="http://www.w3.org/ns/ttml"
    xmlns:ttm="http://www.w3.org/ns/ttml#metadata" xml:lang="zh-Hans">
  <body><div>
    <p begin="00:09.000" end="00:12.100"><span begin="00:09.000" end="00:09.300">风</span><span begin="00:09.300" end="00:09.600">掠</span><span begin="00:09.600" end="00:10.100">过</span><span begin="00:10.100" end="00:11.300">山</span><span begin="00:11.300" end="00:12.100">海</span></p>
  </div></body>
</tt>
```

这是本地解析夹具。Apple 的歌词交付采用带扩展的 TTML，逐拍片段可以落在单词内部。结构和交付要求见 [Apple Video and Audio Asset Guide 的 TTML File Format 章节](https://help.apple.com/itc/videoaudioassetguide/en.lproj/static.html)。项目 `localLyrics.ts` 支持常见绝对时间写法，不能据此假定支持通用 TTML 的全部继承、帧率和时间容器语义。

**解析顺序。** 先识别命名空间、行 ID、角色和注释。抽出翻译和发音，再遍历歌词叶节点，保留中间的文本节点。优先采用显式 end，缺失时尝试 begin + dur、下一个片段起点、行尾。若仍无可用时间，将该段视为无独立时长，不让 NaN 进入样式。文本只通过 textContent 或 React 文本节点输出。

**异常输入。** 同一声部按起点稳定排序，保留相同时间的原顺序。负时长压到零，零时长标点跟随相邻音节。重复副歌有相同正文也保留各自的时间和 ID。先按行键关联译文，再按时间匹配，只有无时间且行数相同才按索引配对。缺译留空，禁止让余下的译文整体错一行。

## 03　媒体时钟、偏移和精确定位

### 三个时间坐标

```text
lineStart = parsedTimestamp - fileOffsetMs / 1000
lyricTime = mediaTimeSeconds + userOffsetSeconds
seekTime  = clamp(lineStart - userOffsetSeconds, 0, knownDuration)
```

计算示例。原始行标 09.000 s，文件头 `[offset:200]`，用户偏移 +0.300 s。解析后该行在 8.800 s，媒体播到 8.500 s 时该行应出现。点定位也跳到 8.500 s。文件偏移已经在解析时扣过，渲染时不要再减。项目菜单支持 ±0.1 s、±0.5 s、重置和 ±60 s 夹限。

### 连续帧与离散事件分开

[timeupdate](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/timeupdate_event) 的触发频率会受系统负载影响。让媒体对象提供时间，让 [requestAnimationFrame](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame) 提供绘制机会。每帧重算绝对位置，不能用固定 16.67 ms 累加播放时间。`currentTime` 已包含播放速率的影响。

| 状态 | 可信时间 | 画面规则 |
| --- | --- | --- |
| 正常播放 | 媒体当前位置或已校准的音频时钟 | 允许局部逐帧刷新。音频卡住时文字不能继续唱。 |
| 暂停、缓冲 | 最后可信位置 | 停止推进，保留已唱比例和长音高度。 |
| 进度条预览 | 指针指示的候选秒数 | 可双向预览，禁止旧媒体采样覆盖预览。松手只提交一次。 |
| seek 或循环回绕 | 目标位置，随后用实际落点校正 | 允许倒退，丢弃原行残余进度。大跨度取消旧弹簧。 |
| 切歌、换源、异步歌词到达 | 当前 session 的最新结果 | 过期结果丢弃。关闭旧菜单并重置阅读状态。 |
| 从后台恢复 | 重读媒体时钟 | 一帧重建当前行与单词状态，跳过后台错过的动画。 |

**项目基线。** 主窗口约每 40 ms 更新播放快照。活动行可在两次快照间采样媒体，只有新时间领先快照且差值不超过 `0.055 × playbackRate` 秒时才采纳。暂停、拖动预览和减少动态时不做这层补帧。跨窗口外推规则见第 12 节。

### 定位当前行

```ts
function currentLine(lines: Line[], t: number) {
  if (lines[0]?.time < 0) return -1
  let lo = 0, hi = lines.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (lines[mid].time <= t) lo = mid + 1
    else hi = mid
  }
  return lo - 1
}
```

这是一次上界查找，代价 O(log n)。空列表、无时间轴和尚无已开始行返回 −1。同起点时选最后一条，所以它只适合单主线。项目的行尾从显式 endTime、下一个不同的行起点、媒体总长加偏移依次取值。最后一句唱完可以留在画面上，逐字动效应归零。多声部另建活动集合。

## 04　版式与字形稳定性

### 先确保换行不会跳

播放页左右并排时，封面列宽度限制为 300–440 px，基准 31vw，列间距 `clamp(12px, 2.2vw, 42px)`。歌词区占余下空间，设 `flex: 1; min-width: 0; min-height: 0`。视口高度 H 指歌词滚动容器的 clientHeight。所有锚点和遮罩按这块视口算，不能直接拿屏幕高度。

| 项目 | 基线 | 默认值下的结果 |
| --- | --- | --- |
| 主字号 F | 设置值 B × 1.2，B 默认 28，范围 16–52 px | 33.6 px |
| 主行 | 字重 700，行高 1.32，字距 −0.012em | 行框约 44.35 px |
| 每行内边距 | 上下各 clamp(0.38em, 3.1cqh, 0.76em)，左右各 0.42em | H = 600 时上下各 18.6 px |
| 副行 | 字号 0.59em，字重 500，行高 1.48，顶距 0.32em | 字号 19.82 px，行框约 29.34 px |
| 对齐 | 默认靠左，允许居中、靠右 | 缩放原点跟随对齐边，纵向取中心 |
| 时间戳 | 48 × 32 px，11 px 等宽数字 | 绝对定位到正文左侧，出现时不挤正文 |

**渲染层次。** 容器负责滚动与边缘蒙版，行外壳负责弹簧位移和交互，正文层负责清晰度、放缩与透明度，词层负责扫色、上浮和光晕。把四类变换写给同一个 transform 会互相覆盖。待唱、激活与已唱状态用同一字号和字重，视觉大小变化用 scale。

```text
viewport  [原生 scrollTop、mask、手动阅读]
└─ row    [布局高度、弹簧 translate、跳转目标]
   ├─ stamp
   └─ body  [blur、opacity、scale、整体轻移]
      ├─ primary [dir=auto]
      │  └─ token → timed fragments
      ├─ roman
      └─ translation
```

**文字细节。** 用 [Intl.Segmenter](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/Segmenter) 按字素簇切分，避免拆开组合音标、变体选择符和家庭 emoji。英文单词外层不可随意断行，内部可按音节着色。中日韩保留自然断行。阿拉伯语、连字和复杂书写系统要先整段塑形，再按视觉片段裁切覆盖层。不能逐字符 inline-block 后假定连接关系仍然正确。

**重排。** 字体及备用字体加载、显示译文、DPI 变化、窗口缩放都会改变行高。用 [document.fonts.ready](https://developer.mozilla.org/en-US/docs/Web/API/FontFaceSet/ready) 和 [ResizeObserver](https://developer.mozilla.org/en-US/docs/Web/API/ResizeObserver) 重新测量。读布局时使用未变换的 offsetTop 和 offsetHeight，按整行含译文计算中心。长单词跨多行时要按各视觉片段的累计宽度分配进度，避免两行同时从左向右扫。

## 05　焦点、远近模糊和边缘淡出

把行距离定义成 `d = min(4, abs(rowIndex - activeIndex))`。先让当前句不带滤镜，再衰减邻句。顶部、底部淡出使用单独的容器蒙版。这样行靠近视口边缘时会逐渐消失，不必把字模糊到无法辨认。

| 行距 d | 正文层透明度 |
| --- | ---: |
| 0 | 1.00 |
| 1 | 0.66 |
| 2 | 0.49 |
| 3 | 0.40 |
| ≥4 | 0.34 |

| 行距 d | filter 半径 | F = 33.6 px 的半径 |
| --- | --- | ---: |
| 0 | none | 0 |
| 1 | clamp(0.45px, 0.024em, 1.15px) | 0.806 px |
| 2 | clamp(1px, 0.058em, 2.6px) | 1.949 px |
| 3 | min(0.085em, 3.8px) | 2.856 px |
| ≥4 | min(0.11em, 4.6px) | 3.696 px |

非活动行正文平移 +0.055em、缩放 0.94。当前行平移 −0.055em、缩放 1。两者相差约 3.70 px，叠加在整行滚动之外。悬停、键盘聚焦和时间戳聚焦都让相应行恢复清晰。阅读时取消行模糊和行变换，普通行透明度 0.78。减少动态时普通行透明度 0.56，当前行保持清楚。副行在活动和非活动时分别用 0.90 和 0.78，再乘父层透明度。

```css
.viewport {
  overflow-y: auto;
  overflow-anchor: none;
  scrollbar-width: none;
  mask-image: linear-gradient(to bottom,
    transparent 0%, #0009 11%, #000 24%, #000 74%, #000a 88%, transparent 100%);
}
.body {
  transform-origin: var(--align, left) center;
  transition: filter 440ms ease, opacity 380ms ease,
              transform 540ms cubic-bezier(.22, 1.15, .32, 1);
}
```

**背景衬托。** 项目从主题取得前景、歌词强调色与可选高亮色。没有显式高亮时，已唱色为前景 80% 混入歌词色，其上再以 45% 已唱色混入白色获得暗色主题亮边。浅色主题改用 72% 已唱色混入歌词色。检查最亮封面、纯白、接近黑色和高饱和背景。若对比不足，优先给歌词底部加稳定明暗遮罩。避免背景亮度与每个音节同步闪烁。

## 06　逐字进度和柔边扫色

### 进度函数

```ts
function progress(words: Word[], i: number, t: number) {
  const w = words[i]
  if (t < w.startTime) return 0
  const next = words[i + 1]?.startTime ?? Infinity
  if (t >= w.endTime || t >= next) return 1
  return (t - w.startTime) / (w.endTime - w.startTime)
}
```

区间左闭右开。等于起点时正常音节为 0，零时长标点直接为 1。相邻词重叠时，下一词一开始就让前词完成，以保持同一声部只有一个推进的边缘。两个歌手共唱不能套用这个截断规则。遇到停顿时已唱部分保持点亮，尚未开始的部分不要提前扫色。

### 让光带经过一个字

```css
.word {
  display: inline-block;
  white-space: pre-wrap;
  color: transparent;
  background-image: linear-gradient(var(--sweep, 90deg),
    var(--sung) 40%, var(--shine) 46%,
    color-mix(in srgb, var(--fg) 55%, transparent) 60%);
  background-size: 250% 100%;
  background-position: calc(100% - var(--progress)) 0;
  background-clip: text;
  transform-origin: center 75%;
}
.primary:dir(rtl) .word {
  --sweep: 270deg;
  background-position: var(--progress) 0;
}
```

JS 写入 `--progress: 50%` 这样的百分数。[CSS 背景位置](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/background-position) 的百分比按容器与背景图的尺寸差计算。设字框宽 W，进度 p 取 0–1，背景宽 2.5W，左边界是 −1.5W(1−p)。渐变上位置 g 在字框中的横坐标为 `x/W = 2.5g - 1.5(1-p)`。

| p | 40% 已唱区终点 |
| --- | ---: |
| 0 | −0.50W |
| 0.25 | −0.125W |
| 0.50 | 0.25W |
| 0.75 | 0.625W |
| 1 | 1.00W |

| p | 46% 亮边中心 | 60% 未唱区起点 |
| --- | ---: | ---: |
| 0 | −0.35W | 0 |
| 0.25 | 0.025W | 0.375W |
| 0.50 | 0.40W | 0.75W |
| 0.75 | 0.775W | 1.125W |
| 1 | 1.15W | 1.50W |

这解释了为什么 50% 的时间进度对应 40% 的亮边位置。首尾两端分别纯暗和纯亮，柔边宽度是字框的 50%。若一个时间片承载整个英文短语，光带就可能过宽。**扩展建议**可改成固定像素柔边，按词长将亮带宽度限制在 0.25–0.65em，并重新计算首尾越界距离。文本着色不受支持时退回实色，防止透明字完全消失。

### 真实逐字与估算逐字

优先使用真实音节时间。只有行级时间时，可按实际字体用 Canvas measureText 测量音节宽度。以 `start + (end-start) × cumulativeWidth / totalWidth` 求每个边界，保证最后一段精确抵达行尾。字素簇切分之后，保持英文词的换行约束。项目长度超过 4096、行无时间或行尾不晚于行首时跳过估算。

模拟逐字只能表达视觉进展。停顿、拖腔和抢拍无法从字宽可靠推导。弱化模拟的上浮和光晕，不要将估算值回写成原始时间数据。复杂连写可用整段文字的分段遮罩保存塑形。典型回归样本包括不同字宽的 W 和 i、带重音的 e、ZWJ 表情、日文假名以及 RTL 混排数字。

## 07　上浮、发光、放大与邻字联动

**三个独立量。** 扫色由真实进度 p 决定。位移由带预备和收尾的包络决定。亮度从实际发声起点爬升，长音持续更久。对同一字，允许出现“已经开始抬起、还没有点亮”以及“已经唱完、光晕仍在消散”两种状态。

### 可移植的列表动效函数

下列代码使用毫秒，输出 y 为 em 且向上为负，g 为 0–1。`real` 表示有真实词时间。归一化平滑函数在两端的一阶与二阶导数均为零，适合字形起落。

```ts
function S(x: number) {
  x = Math.max(0, Math.min(1, x))
  return x*x*x*(10 + x*(6*x - 15))
}
function motion(t: number, D: number, real = true) {
  if (D <= 0 || t <= -110 || t >= D + 350) return { y: 0, g: 0 }
  const k = S((D - 120) / 920)
  const lead = real ? 90 : 68
  const attack = Math.min(380, 110 + 0.26*D)
  const release = Math.max(attack, D - 92 - 95*k)
  const end = Math.max(attack + 210, D + 270 + 76*k)
  let rise = S((t + lead) / (attack + lead))
  if (release > attack) {
    const drift = 0.22*k*S((release - attack) / 300)
    rise *= 1 - drift + drift*S((t - attack) / (release - attack))
  }
  const height = rise*(1 - S((t - release) / (end - release)))
  const strength = real ? 0.45 + 0.55*k : 0.36 + 0.25*k
  const g = strength*S(t / Math.min(320, 65 + 0.22*D))*S((D + 230 - t) / 300)
  return { y: -(real ? 1 : 0.7)*(0.05 + 0.083*k)*height, g }
}
```

| 真词时长 | 最深上浮 |
| --- | ---: |
| 100 ms | 0.0500em |
| 250 ms | 0.0519em |
| 500 ms | 0.0782em |
| 1200 ms | 0.1330em |

| 真词时长 | 默认字号的位移幅度 | 峰值 glow 约值 |
| --- | ---: | ---: |
| 100 ms | 1.68 px | 0.432 |
| 250 ms | 1.74 px | 0.462 |
| 500 ms | 2.63 px | 0.637 |
| 1200 ms | 4.47 px | 1.000 |

表中为独立词每毫秒采样的峰值，未叠加行首尾衰减。长音的最大位移不一定出现在时间中点。

### 邻字仅借一点动作

先计算全行原始运动，再统一做邻接计算。不要一边遍历一边覆盖原数组，否则能量会沿行传播。零时长标点优先借同起点下一字的位移，否则借上一字，不产生自己的光晕。以下 L、C、R 分别指时间顺序的前、当前和下一音节，缺失邻居用零值。

```text
edge      = 1 - S(C.g / 0.42)
softness  = max(L.g × 0.031, R.g × 0.018) × edge
lift      = min(C.y, L.y × 0.24, R.y × 0.16)
envelope  = min(clamp01((now - lineStart) / 0.070),
                clamp01((lineEnd - now) / 0.140))
translate = lift × envelope                         [em]
blur      = min(1.3, softness × B × 1.2) × envelope [px]
scale     = 1 + C.g² × min(0.052, 0.115 / text.length)
```

envelope 这两项输入是秒，B 是设置字号。项目以 text.length 限制长片段的放大，跨语言重写时可按字素簇个数调节。当前字 glow 达到 0.42 就不再承受邻字虚焦。字边柔化与行远近模糊作用于不同层。亮字发虚时先检查祖先节点有没有残留 filter。

```css
.word {
  --glow: 0;
  text-shadow:
    0 0 0.15em color-mix(in srgb, var(--shine) calc(42% * var(--glow)), transparent),
    0 0 0.48em color-mix(in srgb, var(--lyric) calc(82% * var(--glow)), transparent);
}
```

项目在播放时给背景位置、模糊和阴影 42 ms 线性平滑，位移 35 ms，缩放 40 ms。暂停和跳播时去除这层过渡再取样。若引擎已经按帧插值，先关闭这些过渡测量时间误差，重复平滑会把高亮拖到节拍之后。

## 08　整行滚动与弹簧错峰

### 将当前行放在视口高度的 46%

滚动区上方留 46cqh，下方留 54cqh，左右留时间戳和呼吸空间。设歌词区为 size 容器，cqh 才会按歌词区计算。首句和末句都必须能到达锚点。若窄屏容器只有 min-height，实测 cqh 可能得到 0。可为视口指定明确高度，在其内部用 ::before 和 ::after 两个块级占位，分别设 height 为 46% 和 54%。播放页与离线示例均采用这一做法。长行高度取主行、发音与译文的总高度。H = 600，行顶 760，整行高 96 时，目标 scrollTop = 760 + 48 − 276 = 532 px。

```ts
function centerRow(el: HTMLElement, row: HTMLElement) {
  const before = el.scrollTop
  const center = row.offsetTop + row.offsetHeight / 2
  el.scrollTop = center - el.clientHeight * 0.46
  return el.scrollTop - before
}
```

先把布局放到最终位置，再给每一行一个反向视觉补偿。实际 scrollTop 可能被夹限，所以要读回实际差值。向后滚动 90 px 时，内容在屏幕上已向上移 90 px，给它加 +90 px 抵消，然后让补偿逐渐归零。首帧不闪，最后一帧也无需再次修正位置。

### 经验证的 109 个关键帧

```ts
function makeSpring() {
  let y = 1, v = 0
  const samples = [y]
  for (let n = 0; n < 108; n++) {
    v += (-135*y - 17.5*v) / 120
    y += v / 120
    samples.push(y)
  }
  samples[108] = 0
  return samples
}
const spring = makeSpring()
function cascade(el: HTMLElement, target: number, delta: number) {
  const frames = spring.map(y => ({ translate: '0 ' + delta*y + 'px' }))
  const animations: Animation[] = []
  const first = Math.max(0, target-10)
  const last = Math.min(el.children.length-1, target+10)
  for (let i = first; i <= last; i++) {
    const rank = (i-target)*Math.sign(delta) + 1
    animations.push(el.children[i].animate(frames, {
      duration: 820, delay: Math.min(170, Math.max(0, rank)*42),
      fill: 'backwards', composite: 'add', easing: 'linear'
    }))
  }
  return animations
}
```

这里用半隐式欧拉积分，先更新速度再更新位移。按 120 Hz 积分 108 步产生的轨迹经过时间缩放，在 820 ms 内播放。不要把 900 ms 的积分时间直接当成播放时长。向下跟随时，上一行、当前行、下两行的延迟依次为 0、42、84、126 ms，再往下依次为 168、170 ms。反向滚动时镜像排列。

| 样本序号 | 剩余位移比例 |
| --- | --- |
| 0 | 1 |
| 12 | .59628 |
| 24 | .18733 |
| 36 | .01630 |
| 48 | −.01901 |
| 60 | −.01324 |
| 72 | −.00464 |
| 84 | −.00064 |
| 96 | .00034 |
| 108 | 0 |

最大反向超调约 1.927%，在第 50 个样本附近。移动 90 px 时，越过目标约 1.73 px。各行用 backwards 在延迟期保持起始补偿，用 add 继承上一句尚未释放的位移。避免同时启用 CSS 平滑滚动。

**中断策略。** 切歌、禁用动态、跨越超过一屏的跳播直接定位，小于 1 px 的差值不启动新动画。进入手动阅读、打开菜单或卸载时取消动画并断开观察器。正常连续换行允许残余位移叠加，完成后从运行集合移除。若快速换行发生堆叠，可在中断时先读取当前视觉位置，重建一次补偿，限制同时活动的动画数。

## 09　前奏、间奏、拖腔和尾奏

项目在首句起点 ≥3 s 时添加前奏点。间奏只在上一句已有可信结束点，且下一句开始与其相差 ≥4 s 时生成。取显式行尾和所有真实音节结束时间的最大值。普通行时间 LRC 只有两句相距很远，无法确认歌手是否还在拖长音，不能直接认定有间奏。

等待行在非活动时用 visibility 隐藏并保留高度，活动时显示 3 个圆点。默认直径 0.34em，间隔 0.29em。下面 t 为间奏已过秒数，T 为间奏总长，i 为 0、1、2。末尾 380 ms 提前淡出，让视线移向下一句。

```text
fill  = 3 × min(1, t / max(0.1, T - 0.38))
beat  = clamp01(fill - i)
pulse = 0.5 - 0.5 × cos(3.4 × t - 0.78 × i)
fade  = clamp01((T - t) / 0.38)
点透明度 = 0.28 + 0.56 × beat + 0.16 × pulse
点缩放   = 0.76 + 0.26 × beat + 0.19 × pulse
点位移   = -0.075em × pulse
组透明度 = fade
组缩放   = 0.72 + 0.28 × fade
```

减少动态时 pulse 置零、fade 置一。暂停冻结点亮位置。到达下一句时移交给新行，尾奏无下一句就不添加倒计时。项目用 `kind: 'instrumental'`，防止歌词正文中的省略号被误判。派生行不参与翻译对齐、文件下载和原始序号计算。

## 10　对唱、和声、翻译与发音

**多声部已接入播放页和桌面歌词。** [Apple 对伴唱和对唱的说明](https://www.apple.com/newsroom/2022/12/apple-introduces-apple-music-sing/)允许和声与主唱同时运动，歌手分侧。本项目在 `Line` 上记录歌手、对齐侧和独立伴唱。主唱和伴唱各自保留译文、发音与逐字时间。下方是等价的建模示意。

```ts
type Part = Line & {
  id: string
  role: 'lead' | 'background'
  agent?: string
  side: 'start' | 'end'
  groupId: string
  endTime: number
}
type Group = { id: string; lead: Part; backing: Part[] }
```

1. **读入。** 在展平文本前先提取 `ttm:agent`，将 `ttm:role="x-bg"` 的嵌套片段单独建轨。保留和声的绝对起止时间，允许早于主唱起点。没有可靠的角色信息时，不要仅依靠括号或奇偶行推断歌手。
2. **分侧。** 同一首歌内建立稳定的 agent 到左、右映射。双人时主唱靠起始侧，回应靠另一侧。三人以上采用固定映射或角色标志。对齐方向控制行位置，文字书写方向由各段的 dir 决定。
3. **查询。** 顺播时按起点将新片段加入活动集合，按 endTime 删除已结束片段。跳播时用区间索引重建，测试 `start ≤ t < end`。如果只二分查最后一个起点，持续中的长和声会漏掉。
4. **锚点。** 一组主唱与伴唱只触发一次整体滚动。主唱在唱时优先锚定主唱，独立伴唱进入时不能抢走焦点。两位主唱重叠且合计高度在可读区域内，可瞄准共同包围盒中心。超出视口时优先保留当前主句。
5. **排版。** 建议伴唱字号取主唱的 0.72–0.82 倍并预留高度，未激活时减弱。译文与发音属于相应声部，只有其自身有词级时间时才独立扫色。缺失一项不占空白行。

**最小测试。** A 在 [9.000,12.100) 唱主句，B 在 [10.600,11.800) 唱和声，C 在 [11.900,14.900) 接唱。10.700 时 A 与 B 都发光，11.800 时仅 A，12.000 时 A 与 C，12.100 时仅 C。直接跳到 10.700 的活动集合必须与从零顺播一致。

## 11　交互状态与防误操作

**把“正在唱哪一句”和“用户正在看哪一句”分开。** 手动阅读只暂停自动定位，媒体和逐字时钟继续走。返回时根据最新媒体时间决定目标行，不回放阅读期间错过的滚动。

| 事件 | 状态与副作用 |
| --- | --- |
| 滚轮、方向键、可见键盘焦点 | 进入阅读，显示“回到当前行”，重置空闲计时。 |
| 主指针按下 | 记录 pointerId 和起点并捕获指针。累计纵向位移达到 3 px 后进入拖动。 |
| 拖动、释放、取消、丢失捕获 | 用上一帧 y 减当前 y 更新 scrollTop。释放后抑制本次物理点击与双击，重新开始空闲计时。 |
| 全文长按、拖选、双击 | 列表及行禁用 user-select，禁止原生拖放。双击正文定位，时间戳单击定位，防止两条路径重复触发。 |
| 右键或键盘菜单 | 保存行 ID 和 session，暂停自动回位。菜单提供定位、文件操作、逐字开关及偏移调整。 |
| Enter、Home、PageUp / PageDown | Enter 定位，Home 回到播放行，无时间文本则回顶。翻页键每次移动视口 80%。 |
| Ctrl / Cmd + C | 优先复制焦点行，否则复制当前行。按正文、发音、已开启的译文逐行拼接。 |
| 阅读空闲 | 默认 5 s，可配 0–30 s，0 表示关闭自动回位。菜单开启或手指仍在拖动时不计时。 |
| 切歌、换源交接、开始跳播 | 清空旧指针、阅读状态和旧菜单，防止旧 session 的定位作用到新歌。 |

**项目取舍。** 若目标平台要求单击正文跳转，可将双击替换为单击，并保留拖动抑制。当前项目按桌面习惯使用双击正文和单击时间戳。播放页歌词区禁用原生文本选择，保留快捷键复制当前句。打开歌词文件视图后可自由选择文本。仅在完整接管触摸拖动时设 touch-action: none，切勿把禁选样式扩散到搜索框等输入控件。

**可访问性。** 提供可聚焦的逐行操作、aria-current、清晰焦点轮廓和时间标签。独立实现可用单一行按钮或 roving tabindex，避免嵌套按钮。不要每帧触发屏幕阅读器播报。尊重[减少动态效果偏好](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion)，保留文本、进度、手动阅读和定位，停用弹簧、呼吸、微缩放及邻字模糊。

## 12　桌面歌词与播放器共用时钟

桌面歌词共用词时间、偏移、进度函数和歌单会话。屏幕外浮窗的背景由用户决定，需要独立的描边和对比策略。整页歌词的远近模糊不宜套在桌面字幕上。

| 维度 | 播放页 | 桌面歌词 |
| --- | --- | --- |
| 同步 | 媒体采样与播放快照 | 以收到的时间快照为锚点，限时外推 |
| 布局 | 多行，允许折行，纵向跟随 | 主行加译文、发音或下一句，声部重叠时优先显示第二声部 |
| 点亮 | 250% 宽的三色渐变 | 进度点前后各 0.13em 的双色过渡，可按方向反转 |
| 上浮 | 真词 0.05–0.133em，邻字跟随 | 真词 0.075–0.134em，模拟幅度乘 0.65 |
| 光晕 | 短音也可发亮 | 时长 ≥1000 ms 才启用，半径 0.18em × glow |
| 可辨认性 | 行聚焦、边缘蒙版、亮字 | 默认描边 0.027em，强对比模式用上下投影并关闭字滤镜 |

项目桌面浮窗每次收到快照时重新锚定。运行中用 `snapshot + min(elapsedMs, 64) × speed / 1000` 补帧。暂停、更换 session、时间回退或相邻快照增量大于 0.3 s 时重置。外推结果与快照差距达到 0.14 s 时回退到快照。不同进程不能直接相减各自的 performance.now()，应以接收端本地到达时间计时。

双语模式下，静态副行太长时在接近半宽的分词边界断开。带逐字时间的副行横向跟随当前词。单行模式保留一个声部。重新测量应依据用户请求的字号，避免缩小后刚好不用换行、放大后又必须换行的循环。锁定、自动隐藏工具栏和窗口穿透只影响交互。移动窗口及换屏后重测几何，不能重置歌曲时间。

## 13　渲染开销、降级和故障排查

### 建议的更新频率

| 触发 | 重新计算 | 避免 |
| --- | --- | --- |
| 新歌或新歌词 | 解析、角色归组、注释对齐、稳定 ID | 每帧解析文件，按正文去重 |
| 字体、容器、语言变化 | 测宽、行高、前缀和、锚点 | 在写入每个字后立即查询布局 |
| 跨行 | 新旧活动行、距离等级、弹簧关键帧 | 重建整棵页面，重置阅读滚动 |
| 播放帧 | 活动音节、仍有余辉的邻字、等待点 | 给远处数百行加永久 GPU 图层 |
| 暂停、页面不可见、销毁 | 冻结或清除时钟、动画、观察器和监听器 | 并行保留多个 RAF 循环 |

**扩展建议。** 60 Hz 每帧约 16.67 ms，120 Hz 约 8.33 ms。建议先给歌词脚本与布局预留不超过单帧四分之一的时间，分别记录中位数、P95 和最慢帧。用目标设备实测，再按顺序减小远行模糊、削减阴影、关闭邻字柔化、缩小动画窗口、最后关闭弹簧。保留定位、文字和正确的时间进度。超长列表使用高度前缀和与上下占位，覆盖可见区及动画所需的前后行，键盘焦点行不可突然卸载。

| 现象 | 最快的诊断方法 | 修复方向 |
| --- | --- | --- |
| 整首固定提前 | 对照媒体秒数、文件偏移和用户偏移 | 只应用一次，反向定位时扣除用户偏移 |
| 越唱越慢 | 比较副歌前后同一时刻的媒体秒数 | 取消固定步长累加，检查音频版本与速率重复应用 |
| 切换当前行时跳两次 | 记录三次 scrollTop 和两次行高 | 关闭浏览器滚动锚定，字体就绪后合批定位 |
| 字亮了却发虚 | 逐级关闭祖先 filter 和文字投影 | 远行模糊放在正文层，活动字微模糊归零 |
| 词尾仍发灰 | 取 p = 0 和 1 的端点截图 | 检查渐变尺寸、方向、CSS 百分比和透明文字回退 |
| 上浮被截掉 | 暂时去掉单词及行上的 overflow | 在正文上方保留余量，边缘遮罩只挂视口 |
| 英文换行或阿拉伯文断开 | 比较激活前后的字形与包围盒 | 外层保持单词或整段塑形，内层做裁切高亮 |
| 拖动后误跳播 | 记录 pointerId、移动阈值和 click.detail | 清理 capture，吞掉同一次指针操作派生的点击 |
| 切歌后闪旧词 | 给解析、菜单、定位请求打印 session | 丢弃过期异步返回和延迟动画 |

## 14　逐帧校准与验收

### 先跑固定帧

取第 02 节样本，用户偏移为 0，B = 28 px，F = 33.6 px，关闭系统减少动态，等待布局和 CSS 过渡稳定后读取值。10.700 s 正好位于“山”的长音中点。下表位移只计算词层，不含父层整体上移及行弹簧。

| 字 | 时间区间 s | 进度 |
| --- | --- | ---: |
| 风 | 9.000–9.300 | 100% |
| 掠 | 9.300–9.600 | 100% |
| 过 | 9.600–10.100 | 100% |
| 山 | 10.100–11.300 | 50% |
| 海 | 11.300–12.100 | 0% |

| 字 | 纵向位移 em | 微模糊 px |
| --- | ---: | ---: |
| 风 | 0 | 0 |
| 掠 | 0 | 0 |
| 过 | −0.01768 | 0.6048 |
| 山 | −0.11051 | 0 |
| 海 | −0.02652 | 1.0416 |

| 字 | glow | scale |
| --- | ---: | ---: |
| 风 | 0 | 1 |
| 掠 | 0 | 1 |
| 过 | 0 | 1 |
| 山 | 1 | 1.052 |
| 海 | 0 | 1 |

独立数值断言建议容差为进度 0.001、位移 0.0001em、模糊 0.01px。视觉截图比较应另定容差。浏览器计算后的缩放、抗锯齿和字体差异会影响像素边界。

### 再跑边界

| 用例 | 预期 |
| --- | --- |
| 0 / 3.620 / 4.000 s | 前奏等待、开始退出、第一句激活 |
| 9.000 / 10.100 / 10.700 / 11.300 s | 第三句开始、“山”起唱、唱到一半、“海”起唱 |
| 12.099 → 12.100 s | 正好跨入下一行。上一行恢复远近层级。 |
| 14.900 / 19.120 / 19.500 s | 进入间奏、开始退出、第五句接唱 |
| 从 22 s 回跳 10.700 s | 无旧光晕或残余滚动。和直接定位得到相同静态结果。 |
| 暂停 5 s 再播放 | 进度不偷跑。恢复后从真实位置继续。 |
| 0.5× / 1× / 2× | 同一媒体时间得到相同扫色和位移，墙钟播放时长随倍率变化。 |
| 拖动超过回位时限 | 手指未放开不能抢滚动。释放后延迟回位，选区为空。 |
| 切换译文、字体、缩放 | 以新高度复位，首尾行可到锚点，长行不裁切。 |
| 无时间、空歌词、坏数据 | 无伪造时钟，页面可读，可重新导入。 |

### 对照目标 Apple 客户端

1. 记录设备、系统版本、应用版本、视口、显示缩放、帧率、语言、字体大小、翻译开关、减少动态设置和音频版本。先固定一个目标，避免混用 iPhone、Windows 和网页版的画面。
2. 用相同录音版本选出快嘴、长音、连续短句、合唱和间奏五个片段。让参考录屏和候选录屏按同一音频瞬态对齐。先校正录屏延迟，再估算歌词偏移。
3. 逐帧标记主行中心 y/H、字形上沿相对基线的位移、当前字亮边 x/W、相邻行启动时差、滚动超调、光晕峰值与消退时间。测位置时先减去整行位移，测光晕时先减去同位置的背景亮度。
4. 只调一类参数。先校时间和字体，再校锚点与弹簧，再校距离模糊，最后调亮边、光晕与上浮。用未参与拟合的另一首歌做盲测。
5. 建议首轮验收目标为稳定锚点误差 ≤1% H，起唱偏差中位数 ≤1 个参考视频帧，长音峰值位移误差 ≤0.025em。它们是工程目标。没有目标端同条件测量时，不应报告达到这些误差。

```text
片段,时间s,参考帧,目标行,参考y/H,实测y/H,参考x/W,实测x/W,位移em,光晕,备注
长音,10.700,,山,,,,,,,先冻结整行滚动
```

## 15　代码索引与复测命令

以下路径相对于 LightMusic-Next。项目渲染器使用自己的动效和布局逻辑。可另参考开源 [Apple Music Like Lyrics](https://github.com/amll-dev/applemusic-like-lyrics) 的多格式和多声部设计，它与 Apple 官方客户端是不同实现。

**关键职责**

- **[src/services/lyrics/localLyrics.ts](../../src/services/lyrics/localLyrics.ts)** 外部文件、TTML、字幕和行尾标记
- **[src/core/lyrics.ts](../../src/core/lyrics.ts)** parseLyric、currentLine、wordProgress、lyricWords、withInterludes
- **[src/core/alignment.ts](../../src/core/alignment.ts)** 译文、发音与原文的配对
- **[src/core/motion.ts](../../src/core/motion.ts)** rowSpring、wordMotion、wordFocus
- [src/renderer/src/features/lyrics/lyrics.tsx](../../src/renderer/src/features/lyrics/lyrics.tsx) LyricClock、TextLine、WaitingDots、滚动与输入事件
- **[src/renderer/src/style.css](../../src/renderer/src/style.css)** .lyric-scroll、.line-body、.word、.lyric-count
- [src/renderer/src/features/lyrics/DesktopLyrics.tsx](../../src/renderer/src/features/lyrics/DesktopLyrics.tsx) 和 [desktop.css](../../src/renderer/src/features/lyrics/desktop.css) 桌面外推时钟、横向渐显、双语与高对比
- [src/shared/model.ts](../../src/shared/model.ts) 和 [src/main/preferences/preferences.ts](../../src/main/preferences/preferences.ts) 默认值与参数范围
- [tests/unit/lyrics.test.ts](../../tests/unit/lyrics.test.ts) 和 [tests/e2e/lyrics-ui.mjs](../../tests/e2e/lyrics-ui.mjs) 文件解析、定点进度、交互与回归

在已有依赖的项目根目录用 PowerShell 运行。界面测试使用独立配置和后台窗口。以下命令用于检查项目当前行为，未对 Apple 客户端进行自动化采样。

```powershell
npm test -- tests/unit/lyrics.test.ts tests/unit/lyric-vocals.test.ts
npm run test:lyrics
npm run test:desktop
```

**交互版的范围。** 离线示例自带原创文字和合成时钟，复用项目的进度、弹簧与列表词动效函数。它演示颜色、位移、前后景、间奏和回跳，无需媒体文件，也不会播放声音。多声部、系统浮窗与真实解码器要在宿主程序内单独验收。
