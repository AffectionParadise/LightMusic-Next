# ViPER4Android 对照实测 · PCM 启动、快速切换与叠加波形

2026 年 12 月 19 日 · [逐段波形误差与参数](data/viper-stack.json) · [启动事件和九条实播路径](data/viper-stack-routes.json) · [上轮报告](viper-space.md)

## 共享模式偶发启动失败

上轮在 WASAPI 共享模式下有一次转码后的 PCM 未能启动，只留下了通用错误。本轮使用全新配置重跑旧版 `847e245`，强制原始地址解码失败并重复通知，8 次都成功转码和播放。**没有自然复现当时的偶发故障**。以下两条风险通过事件顺序和受控故障验证。

- 输出设备就绪时，媒体元素可能已经报告解码失败。此时重新调用播放或快速切歌，可能导致同一曲目重复发起转码，旧会话的回调还可能晚于新会话。现在同曲目共用尚未完成的转码任务，每次装载只接受当前会话、媒体元素和这一代请求的结果。暂停时不抢播，切歌或销毁后忽略旧结果。
- 模拟首次转码文件读取失败时，旧版在 3920 ms 发出第一次 PCM 请求，随后报“无法播放，请检查文件或音源可用性”，没有第二次请求。新版在未开始播放且转码已完成时，等待 120 ms 后以新的地址重开同一文件一次。已经播出的 PCM 不回到开头，转码失败和转码后读取失败各有独立提示。

### 怎样验证启动

用 48 kHz 双声道合成多音生成 30 秒 AIFF，走真实播放会话、GStreamer 转码和 `light://pcm` 协议。每次使用独立的临时资料和文件缓存。复测分三组。

1. 原始 AIFF 直接交给浏览器，要求先看到可信的解码错误，再由播放器转码。脚本不替换媒体地址。
2. 冷启动时让原始地址返回无效数据，再重复派发解码错误，验证同一装载只请求一次生成后的 PCM。
3. 在第二组基础上，首次打开 PCM 时也返回无效数据。要求只追加一次读取，不能切换输出或新建播放会话。

每次都要求先读到元数据、进入播放、两次采集取得新数据，且第二个 100 ms 窗口 RMS 大于 0.02、样本峰值低于 1、进度增加、无报错或设备回退。浏览器的采样节点接在播放开始之后，挂接后等待 350 ms 再取第一个窗口。开始时两次浏览器试运行都在挂接后立即取样，因缓冲区未满失败，已修正采集时机并重跑。

| 输出 | 真实 AIFF | 重复错误冷启动 |
| --- | ---: | ---: |
| Web Audio | 1/1 | 1/1 |
| WASAPI 共享 | 3/3 | 8/8 |
| WASAPI 独占 | 1/1 | 1/1 |

| 输出 | 首读失败恢复 | 实测两次读取间隔，ms |
| --- | ---: | ---: |
| Web Audio | 1/1 | 123 |
| WASAPI 共享 | 3/3 | 121 至 126 |
| WASAPI 独占 | 1/1 | 132 |

以上只覆盖这台 Windows 设备和受控的首次读取故障，不能从通过次数推算真实用户的故障率。旧版没有保留导致上次失败的完整事件，无法确认它只由上述某一种时序引起。

## 快速切换时的相邻采样差

测试信号为 48 kHz、峰值 0.13 的 90 Hz 正弦，右声道相差 1.23 弧度。单声道原始波形的最大相邻采样差约为 0.00153。测试交替应用录音室、关闭虚拟耳机、关闭 ViPER 三组设置，同时改变均衡、延迟、混响、左右平衡和压缩等参数。共发送 60 次变化，前 12 次间隔 120 ms，后 48 次间隔 16 ms，取两声道各自连续采样差绝对值的最大值。

录音室卷积从空历史开始时，输入第一个非零样本产生台阶。约在第 1728 至 1729 帧的强反射会把台阶带回来，届时输出淡化已经结束。离线定位时，保留原链路的最大差约 0.01481，旁路耳机卷积后约 0.00153。现在为新接入的滤波器增加 **12 ms 输入渐入**，用三次平滑曲线让两端斜率为零，并保留输出端的预热和交叉淡化。播放起点、拖动后重置和稳态响应不套用这个切换包络。

| 输出 | 上轮最大差 |
| --- | --- |
| Web Audio | 0.011712<br>**本轮最大差**　0.001752<br>**降幅**　85.0%<br>**本轮样本峰值**　0.14988 |
| WASAPI 共享 | 0.011572<br>**本轮最大差**　0.001770<br>**降幅**　84.7%<br>**本轮样本峰值**　0.14909 |
| WASAPI 独占 | 0.011105<br>**本轮最大差**　0.001763<br>**降幅**　84.1%<br>**本轮样本峰值**　0.14853 |

旧值取[上轮同一套脚本](data/viper-space-routes.json)，本轮修改前另测 Web Audio 得到 0.010725。各次控制消息落在不同音频帧，数值会随相位略变。0.003 是该低频信号的回归门槛，不能拿来判断任意高频音乐是否有爆音。另用 44.1、48 和 96 kHz 在波峰开启五档声场，再关闭，逐声道检查。

## 与原版驱动的波形差异

用 [ViPER4Android FX 2.3.4.0 Beautiful](https://github.com/vipersaudio/viper4android_fx/tree/4a48d8a4ce24aefd2444c3f1e65a2ad498012968) 的 ARM32 NEON 普通音质版。参考驱动 SHA-256 为 `dae7110bc8843c99dbc9a3040ff01885de10876651be99323e64e0fe8d21df0b`。通过 unidbg 执行原驱动的音效接口，按每块 512 帧发送双声道 S16LE。项目使用相同字节除以 32768，每块 128 帧运行播放器实际的浮点处理器。

三组输入各有 147456 帧，采样率 48 kHz。分别为左声道单脉冲，40 Hz 至 19.1 kHz 的 18 频多音，以及移动声像、瞬态与噪声后接同相和反相 12 kHz 信号。多音在 1 秒处同时改变幅度和耳间相位。每组均跑 13 种设置，取得 **39 份原版输出、117 份本地输出**。对照包括旧版、调整后的默认低延迟和开启“匹配原版延迟”三组，均启用原版响应校准，额外低音、清晰度、输出增益和可选限幅关闭。

### 调整峰值后的增益恢复

旧版无论峰值大小，一律保持 45 ms 再以 140 ms 时间常数恢复。短促峰值因此压低了后面的乐音。新版双声道仍然共用增益，按所需衰减在两套时间之间平滑过渡。剩余增益至少 0.84 时用 8 ms 保持和 32 ms 释放，低至 0.50 时沿用原先的慢速设置。前瞻长度、重建滤波器、用户上限和双混响保护余量不变。

按每组左声道脉冲主峰对齐，再取两秒双声道波形。残差用误差平方和除以原版平方和，取 10 倍常用对数，越负越接近原版。电平差为本地能量相对原版的 dB 值。保留原有电平、直流分量和两声道相位关系，没有做归一化或二次拟合。匹配模式下 13 组主峰帧位置全部与驱动一致。无耳机为 255，近场为 3967，录音室为 4862，舞台、大厅、影院为 3839。

下表以 dB 为单位。低电平列为新版默认模式的残差，移动声像列分别列出三次本地渲染结果。

| 设置 | 脉冲 | 多音 |
| --- | ---: | ---: |
| 关闭三项 | −53.14 | −52.34 |
| 仅最大房间 | −29.09 | −51.32 |
| 仅大厅耳机 | −36.65 | −40.44 |
| 大厅与最大房间 | −20.72 | −41.09 |
| 近场三项叠加 | −22.55 | −38.98 |
| 录音室三项叠加 | −21.81 | −46.87 |
| 舞台三项叠加 | −20.57 | −42.74 |
| 大厅三项叠加 | −20.72 | −41.09 |
| 影院三项叠加 | −19.83 | −41.16 |
| 录音室小房间 | −19.34 | −46.81 |
| 影院均衡 | −18.54 | −41.16 |
| 近场宽声场 | −22.71 | −39.17 |
| 舞台高湿声 | −17.40 | −42.67 |

| 设置 | 移动声像旧版 | 移动声像默认 |
| --- | ---: | ---: |
| 关闭三项 | −53.94 | −53.94 |
| 仅最大房间 | −22.73 | −26.92 |
| 仅大厅耳机 | −40.35 | −40.35 |
| 大厅与最大房间 | −23.01 | −26.51 |
| 近场三项叠加 | −18.86 | −21.44 |
| 录音室三项叠加 | −23.04 | −26.46 |
| 舞台三项叠加 | −24.16 | −27.46 |
| 大厅三项叠加 | −23.01 | −26.51 |
| 影院三项叠加 | −23.77 | −25.48 |
| 录音室小房间 | −36.07 | −36.07 |
| 影院均衡 | −42.23 | −42.23 |
| 近场宽声场 | −24.34 | −28.05 |
| 舞台高湿声 | −45.83 | −45.83 |

| 设置 | 移动声像匹配 | 移动声像电平差，旧版 → 默认 |
| --- | ---: | ---: |
| 关闭三项 | −53.94 | 0.017 → 0.017 |
| 仅最大房间 | −26.92 | −0.481 → −0.086 |
| 仅大厅耳机 | −40.35 | −0.041 → −0.041 |
| 大厅与最大房间 | −26.51 | −0.460 → −0.037 |
| 近场三项叠加 | −21.44 | −0.785 → −0.184 |
| 录音室三项叠加 | −26.73 | −0.434 → −0.070 |
| 舞台三项叠加 | −27.45 | −0.349 → −0.002 |
| 大厅三项叠加 | −26.51 | −0.460 → −0.037 |
| 影院三项叠加 | −25.47 | −0.369 → −0.121 |
| 录音室小房间 | −48.98 | 0.009 → 0.009 |
| 影院均衡 | −42.23 | −0.003 → −0.003 |
| 近场宽声场 | −28.05 | −0.344 → −0.048 |
| 舞台高湿声 | −45.83 | 0.013 → 0.013 |

“最大房间”指面积 10、宽度 10、阻尼 30、湿声 40、直达声 75。五档三项叠加均加上电子管 50。另四组同样启用电子管，面积、宽度、阻尼、湿声、直达声依次为小房间 2/3/65/22/50，均衡 6/7/45/32/55，宽声场 9/10/10/50/45，湿声 8/4/25/65/20。各组驱动命令与本地设置保存在 `commands` 和 `patch`。

- 脉冲与低电平多音共 26 项，调整前后残差变化均不足 0.00001 dB。脉冲后的长静音会放大相对误差，建议结合绝对误差看。例如大厅三项叠加的脉冲 RMS 误差为 1.21 个 16 位量化单位，平均偏差为 1.11 个单位。
- 移动声像中，五档三项叠加的总残差均下降。按 50 ms 窗口看，大厅 40 个窗口中 29 个改善、2 个变差，其余没有明显变化。近场的波形相关系数从 0.99696 变为 0.99656，影院从 0.99871 变为 0.99866。仍有局部形状偏差。这里的相关系数比较本地和原版的双声道波形，与左右耳之间的相关性含义不同。
- 采样间峰值覆盖整个文件，包括末段高频。大厅三项叠加时，原版样本峰值为 0.99802，16 倍 sinc 重建峰值为 1.23618，新版分别为 0.94404 和 0.94437。新版两种延迟模式下所有移动声像输出的最高读数为 0.94477。保留峰值余量会改变部分波形，未追求逐样本相同。

## 九条实际播放路径

用包含 `5079f4f` 和 `18242a3` 的隔离构建复测，输出采样率均为 48 kHz。WASAPI 共享协商为 F32LE，独占为 S16LE。隐藏窗口运行真实播放器。Web Audio 在音效链末端采集，WASAPI 在写入前采集浮点缓冲区，采集后静音。没有测量设备最后的量化、系统重采样、数模转换或扬声器发声，也没有拔插设备。外部服务独立播放的受保护内容未纳入。

各路径使用相同源信号生成本地 WAV、AIFF 和分片 AAC。HLS 包含有损编码，解码后样本会有差别。每条路径检查 44 组音效，包括电子管、五档耳机的两种延迟、11 档混响面积、双混响、回声、输出保护优先级、单声道、扬声器、旁路和高频压力信号。每项取至少 100 ms 已进入播放的窗口，记录实际采样峰值、四相 FIR 及 16 倍 sinc 重建值。下表峰值取 44 组中三种读数的最大值。

| 输入 | 输出 |
| --- | --- |
| 本地 WAV | Web Audio<br>**音效**　44/44<br>**最高峰值**　0.944418<br>**响度**　4/4<br>**中断**　3/3 |
| 本地 WAV | WASAPI 共享<br>**音效**　44/44<br>**最高峰值**　0.944419<br>**响度**　4/4<br>**中断**　3/3 |
| 本地 WAV | WASAPI 独占<br>**音效**　44/44<br>**最高峰值**　0.944409<br>**响度**　4/4<br>**中断**　3/3 |
| GStreamer PCM | Web Audio<br>**音效**　44/44<br>**最高峰值**　0.944182<br>**响度**　4/4<br>**中断**　3/3 |
| GStreamer PCM | WASAPI 共享<br>**音效**　44/44<br>**最高峰值**　0.944182<br>**响度**　4/4<br>**中断**　3/3 |
| GStreamer PCM | WASAPI 独占<br>**音效**　44/44<br>**最高峰值**　0.944335<br>**响度**　4/4<br>**中断**　3/3 |
| HLS 分片 AAC | Web Audio<br>**音效**　44/44<br>**最高峰值**　0.944427<br>**响度**　4/4<br>**中断**　3/3 |
| HLS 分片 AAC | WASAPI 共享<br>**音效**　44/44<br>**最高峰值**　0.944438<br>**响度**　4/4<br>**中断**　3/3 |
| HLS 分片 AAC | WASAPI 独占<br>**音效**　44/44<br>**最高峰值**　0.944434<br>**响度**　4/4<br>**中断**　3/3 |

响度检查覆盖标签增益、关闭音效后的曲目目标与专辑目标，以及取消校正后回到原电平。中断检查模拟第一次恢复时设备忙、时钟停滞和用户主动暂停。恢复项要求在原会话和原输出上重新取得音频、进度增加。主动暂停须保持暂停。

396 项音效、36 项响度、27 项中断检查均通过。音效窗口的最大值为 0.944438（−0.497 dBTP），响度测试的最大值为 0.944169。跨九条路径检查 12 kHz 信号，增益、用户上限和双混响三组最高读数依次为 0.944335、0.501323、0.841401。

[实播数据](data/viper-stack-routes.json)中，`startup` 记录从页面初始化开始计时的媒体事件，`switching` 为连续切换，`recovery` 和 `levels` 分别为中断和响度结果。每个 `cases` 条目下九行的顺序见 `routes`，列顺序见 `columns`。与驱动逐样本比较的是前文三组相同的离线输入。实播检查验证播放器接线、效果变化与峰值，不能用这些窗口推断整首歌曲的最大值。

## 复测步骤

使用 Windows、项目依赖、支持直接加载 TypeScript 和 `node:module.registerHooks` 的 Node.js、JDK 25、Maven 与本地 Git 历史。先按[原版驱动准备说明](viper-driver.md#复测方法)设置 `$driver`，将原驱动放入单独的临时目录。下面的命令从项目根目录运行，输出为 `$work/mix.json`。

```powershell
$bench = (Resolve-Path 'tests/audio/viper-reference').Path
$work = (New-Item -ItemType Directory -Path (Join-Path '.scratch' ([guid]::NewGuid().ToString()))).FullName
if ((Get-FileHash -LiteralPath $driver).Hash -ne 'dae7110bc8843c99dbc9a3040ff01885de10876651be99323e64e0fe8d21df0b') { throw 'Driver mismatch' }
Copy-Item -LiteralPath $driver -Destination "$work/reference.so"
git archive --format=tar --output="$work/before.tar" 847e245 src/renderer/src/audio/signal.js src/renderer/src/audio/viper.ts src/renderer/src/audio/headphoneModel.json
if ($LASTEXITCODE) { throw 'Baseline unavailable' }
tar -xf "$work/before.tar" -C $work
$old = Join-Path $work 'src/renderer/src/audio'
mvn -f "$bench/pom.xml" dependency:copy-dependencies "-DoutputDirectory=$work/lib"
if ($LASTEXITCODE) { throw 'Dependencies unavailable' }
javac -cp "$work/lib/*" -d $work "$bench/Reference.java"
if ($LASTEXITCODE) { throw 'Build failed' }
Push-Location $work
try {
  node "$bench/stack-setup.mjs"
  if ($LASTEXITCODE) { throw 'Input generation failed' }
  foreach ($set in @('mix-hit','mix-tones','mix-moving')) {
    Push-Location $set
    try {
      for ($i = 0; $i -lt 13; $i += 5) {
        java --enable-native-access=ALL-UNNAMED -cp "$work;$work/lib/*" Reference $i 5
        if ($LASTEXITCODE) { throw "Driver failed in $set" }
      }
      node "$bench/focus-render.mjs" before . "$old"
      if ($LASTEXITCODE) { throw "Old render failed in $set" }
      foreach ($mode in @('after','matched')) {
        node "$bench/focus-render.mjs" $mode
        if ($LASTEXITCODE) { throw "Render failed in $set $mode" }
      }
    } finally { Pop-Location }
  }
  node "$bench/stack-report.mjs"
  if ($LASTEXITCODE) { throw 'Comparison failed' }
} finally { Pop-Location }
```

实播在独立构建目录中进行。独占测试会短暂占用默认设备。真实 AIFF 用例要求 Chromium 无法直接解码该文件，若将来浏览器已能原生播放，该用例会明确失败，需改用仍要经过转码的格式。其他两组启动测试用固定的失败注入确保命中转码路径。

```powershell
$env:LIGHTMUSIC_TEST_WINDOWS = 'hidden'
$base = '.scratch/runs/effect-matrix'
npm.cmd run build
if ($LASTEXITCODE) { throw 'Build failed' }
foreach ($out in @('shared','browser','exclusive')) {
  node tests/e2e/effect-matrix.mjs $out wav --sweep
  if ($LASTEXITCODE) { throw "Switching failed on $out" }
  foreach ($mode in @('live','cold','retry')) {
    $flag = if ($mode -eq 'retry') { '--pcm-start' } else { "--pcm-$mode" }
    $count = if ($out -ne 'shared') { 1 } elseif ($mode -eq 'cold') { 8 } else { 3 }
    for ($i = 0; $i -lt $count; $i++) {
      node tests/e2e/effect-matrix.mjs $out pcm $flag --quick
      if ($LASTEXITCODE) { throw "Startup failed on $out $mode $i" }
      if ($out -eq 'shared') {
        Copy-Item -LiteralPath "$base/pcm-shared-$mode-quick.json" -Destination "$base/shared-$mode-$i.json"
      }
    }
  }
  foreach ($format in @('pcm','wav','hls')) {
    foreach ($scenario in @('--viper-space','--viper-level','--viper-interrupt')) {
      node tests/e2e/effect-matrix.mjs $out $format $scenario
      if ($LASTEXITCODE) { throw "Playback failed on $out $format $scenario" }
    }
  }
}
node tests/audio/viper-reference/stack-routes.mjs
if ($LASTEXITCODE) { throw 'Playback checks failed' }
```
