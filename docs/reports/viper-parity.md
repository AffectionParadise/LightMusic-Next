# ViPER 风格音效的九条播放路径实测

从底栏打开 **音效 → ViPER 风格**。先开启音效总开关，再选「经典」或打开「启用增强」。用同一段音乐切换「启用增强」比较前后变化，必要时先调「输出电平」使响度接近。DDC 单独开关。重置本页会清掉本级的方案选择及脉冲引用，保留设备校正和已导入的文件。

## 原版功能与测量项目

对照 [ViPER’s Audio 公开的 Android 4.x–5.x 控制面板](https://github.com/vipersaudio/viper4android_fx/tree/master/android_4.x-5.x)、[原版参数和预设表](https://github.com/vipersaudio/viper4android_fx/blob/master/android_4.x-5.x/res/values/arrays.xml)及[飞傲对 ViPER 音效的说明](https://www.fiio.com/newsinfo/7620.html)。原版面板提供档位和预设值，不能据此还原驱动内部的传递函数。表中测量项对应数据文件中去掉 `viper/` 前缀的项目。FET 和复古功放另按扩展项测试。本页保留校准前的功能和回归记录。后续取得的同输入驱动输出、校准开关及更新后的结果见[原版驱动实测报告](viper-driver.md)。

- 原版功能 **总开关、配置**
  - LightMusic 的实现及差异 音效总开关、ViPER 增强和 DDC 分开。六种快捷方案覆盖本级，旧预设缺少的字段恢复默认值。手动选设备模型时，强度为零会调到 33%
  - 测量项 `profile/*`、`master bypass`
- 原版功能 **ViPER-DDC**
  - LightMusic 的实现及差异 支持原版设备库与本地 VDC。44.1、48 kHz 使用文件中对应的双二阶系数，其他支持的采样率按本地规则换算。切换时交叉淡化两套滤波器
  - 测量项 `ddc filter`、`ddc compensated`、`ddc bypass`
- 原版功能 **频谱扩展 VSE**
  - LightMusic 的实现及差异 隔离频带后生成并过滤谐波，强度可连续调节。非线性支路在常用低采样率下做过采样，降低折叠分量
  - 测量项 `viperExciter`
- 原版功能 **FIREqualizer**
  - LightMusic 的实现及差异 录入原版 12 条十段曲线，另支持自定义。独立于主均衡。参考面板的相邻频段差值，用整体增益与高架滤波器级联近似。相同增益的十段不会重复放大
  - 测量项 `EQ *`、`dual equalizer`
- 原版功能 **卷积器**
  - LightMusic 的实现及差异 支持 WAV 和采用 RIFF/WAVE 容器的 IRS，最长 4 秒。仅对湿声进行 0–80% 跨声道混合，50% 等比混合。缺少样本时保留干声
  - 测量项 `convolver`、`convolver half`、`IR mono`、`IR reverse`
- 原版功能 **场环绕**
  - LightMusic 的实现及差异 声场宽度、纵深与中心分量独立于差分延时。控制面板的宽度和纵深成对变化，本地增加连续调节与低频收拢
  - 测量项 `viperField`、`center`、`viperMonoBass`、`mono spatial`
- 原版功能 **差分环绕**
  - LightMusic 的实现及差异 延迟侧声道的高频部分。切换时交叉淡化两个固定读头，避免滑动读头引入变调
  - 测量项 `space` 和快速切换
- 原版功能 **耳机环绕 VHS**
  - LightMusic 的实现及差异 原版五档映射为近场、录音室、舞台、大厅和影院。用耳间延迟和早期反射近似，未使用原驱动空间响应
  - 测量项 `near`、`studio`、`stage`、`hall`、`cinema`
- 原版功能 **数字混响**
  - LightMusic 的实现及差异 面积和宽度各 11 档，面积 25–1200 m²、宽度 5–36 m。四条反馈延迟线正交混合，阻尼和干湿电平分别可调
  - 测量项 `booth`、`lounge`、`auditorium`、`room dry`、`dual reverb`
- 原版功能 **回放增益控制 AGC**
  - LightMusic 的实现及差异 双声道能量共用增益检测，弱信号门控、缓升快降、目标电平和倍数可调。原版的无限增益档限制为最高 10 倍
  - 测量项 `auto gain`、`gain stack`
- 原版功能 **动态系统**
  - LightMusic 的实现及差异 保留三种通用调音，另录入原版 19 组六参数模型。分频、包络时间和权重的解释为本地近似
  - 测量项 `buds`、`phones`、`speaker`、`model1` 至 `model19`
- 原版功能 **场效应压缩 FET（扩展）**
  - LightMusic 的实现及差异 除门限、压缩比、启动与恢复外，加入拐点宽度、迟滞、补偿、峰均余量、自适应延长及四项自动控制。迟滞用时间常数表达，仅影响恢复
  - 测量项 `FET`、`FET *` 与同输入包络单测
- 原版功能 **ViPER Bass**
  - LightMusic 的实现及差异 自然、醇低音+、低音炮及本地鼓点、谐波。30–200 Hz，最高 17 dB。低频滤波与泛音合成分开处理
  - 测量项 `bass-*`
- 原版功能 **ViPER Clarity**
  - LightMusic 的实现及差异 自然、OZone+、XHiFi 及本地人声、空气感。最高 14.8 dB。高架、谐波与瞬态细节分别处理
  - 测量项 `clarity-*`
- 原版功能 **电子管、AnalogX（扩展）**
  - LightMusic 的实现及差异 非对称软饱和与模拟暖色独立调节，去除附加谐波中的直流偏移
  - 测量项 `tube`、`viperAnalog`
- 原版功能 **听觉保护 Cure**
  - LightMusic 的实现及差异 提供轻、中、强三档和连续交叉馈送，低通后延迟混入对侧。此功能只调声像，无法衡量耳机实际声压
  - 测量项 `Cure 30/60/100`、`crossfeed`
- 原版功能 **扬声器优化**
  - LightMusic 的实现及差异 低端高通和高端柔化，独立设置截止频率。暂停耳机环绕和交叉馈送，保留房间混响
  - 测量项 `small speaker`、`speaker priority`
- 原版功能 **输出电平、平衡、限幅**
  - LightMusic 的实现及差异 电平 −40 至 +6 dB，可单独平衡左右。ViPER 与总限幅共用最终双声道峰值保护，取更低的上限。总限幅开启时上限 −0.5 dBFS
  - 测量项 `output boost`、`trim`、`left/right balance`、`shared ceiling`、`guard priority`

Android 的驱动安装、系统全局接管、Root、兼容模式和蓝牙系统路由属于操作系统集成。本项目仅处理进入播放器本地音频图的流。受保护的独立播放器旁路本地音效，未计入测试通过数。未将第三方分支新增的模块算作原版功能。

## 如何避免叠加失真

- **低频和均衡** 若在两处提升同一频段，先降低 ViPER 输出电平再试听。限幅只能约束峰值，长时间工作会压缩动态。
- **动态处理** 曲目响度校正仍在前级。开启 AGC 后暂停 FET 自动补偿，手动补偿仍有效。两级压缩同时启用时面板会提示。建议从单级压缩开始。
- **空间处理** 先选择一种主要混响，再少量增加另一种湿声。数字混响的干声、湿声同时为零会静音。单声道会停用依赖左右差异的处理，卷积湿声折叠为中心。
- **切换和跳转** 均衡、卷积和房间变化采用交叉渐变。跳转时清除历史信号。恢复测试与跳转测试分开测量，避免把限幅器尚未释放的能量误当作跳转后的增益。

## 实测方法与结果

测试于 2026 年 12 月 19 日在 Windows 上进行，使用 48 kHz 双声道，固定音频处理版本 `48fb09e`。使用 [DSP](../../src/renderer/src/audio/signal.js)、[参数映射](../../src/renderer/src/audio/viper.ts) 和 [测试脚本](../../tests/e2e/effect-matrix.mjs) 运行。每个组合包含 111 项，含基准、旁路和叠加检查。详见[逐项数据](data/viper-parity.json)。

| 播放路径 | Web Audio |
| --- | --- |
| 本地 WAV 直放 | 111/111<br>**WASAPI 共享 F32LE**　111/111<br>**WASAPI 独占 S16LE**　111/111 |
| GStreamer 解码转 PCM | 111/111<br>**WASAPI 共享 F32LE**　111/111<br>**WASAPI 独占 S16LE**　111/111 |
| 本地 HLS / AAC | 111/111<br>**WASAPI 共享 F32LE**　111/111<br>**WASAPI 独占 S16LE**　111/111 |

| 叠加或切换 | 九条路径中的最大绝对采样值 |
| --- | --- |
| 两组均衡同时提升 | 0.630957<br>**观察结果**　保持在 −4 dBFS 以内 |
| DDC、独立均衡、FIR 叠加 | 0.707946<br>**观察结果**　保持在 −3 dBFS 以内 |
| 两个限幅同时开启 | 0.501187<br>**观察结果**　采用更低的 −6 dBFS 上限 |
| 总限幅优先 | 0.944061<br>**观察结果**　保持在 −0.5 dBFS 附近 |
| 总开关旁路 | 0.471324<br>**观察结果**　相对基准最大电平差 0.01471 dB |
| 高增益叠加后恢复 | 0.471150<br>**观察结果**　等待 1.05 秒后最大电平差 0.009651 dB |

快速切换测得的最大相邻采样差为 0.010514。以上结果限定于测试输入和输出位置。

- 每组输入由本地合成，包含左右差异的多频信号、瞬态段和合成脉冲。转码测试使首个直放 URL 失败，再由应用实际走 GStreamer。记录路由、采样率并拒绝回退。保护内容、在线网络稳定性和外置声卡未经本测试验证。
- Web Audio 在输出节点取样。WASAPI 确认真实设备模式后，在送入设备前采集浮点 PCM 并静音。未测量驱动量化、重采样后的模拟输出或耳机听感。这里的峰值均为采样峰值，不包含重建波形的采样间峰值。
- 数据中每行按 `routes` 顺序排列。五列分别为绝对采样峰值、均方根电平变化（dB）、各测试频点中最大的幅度变化（dB）、侧声道能量的均方根比和 10.4 kHz 幅度差。判定使用未舍入值。运行时响应以关闭效果为参照，参数级单测则固定整条链，只改变待测参数。
- 用 90 Hz 无损正弦快速切换 60 次，覆盖两个不同房间、差分延时、FET、AGC、FIR、主混响、平衡、单声道和旁路。相邻采样差的上限 0.022 只适用于此测试信号。三种输出的记录见 `transitions`。
- 初测中，Web Audio 转码与独占测试同时运行时出现基线漂移。串行重测通过。固定版本的共享转码有一次启动失败，未采到样本，单独重跑后再统计。共享转码的重复报错另作下述回归。

## 补充回归

共享转码失败时观察到原媒体连续发出两次错误事件。向旧构建注入第二次错误可以复现播放中断。修复后，在同一会话等待转码的过程中不会重新播放已失败的地址，也不会重复发起转码。新的 PCM 地址若确实加载失败，仍向用户报错。

对含低音炮共振控制的工作区构建，按同样九条路径各补测 8 项，合计 72 项通过。转码路径在回退时主动重复触发解码错误。30 Hz 下限和 85 Hz 强增益分别测量，后者叠加十段 +6 dB 均衡及 −3 dBFS 输出上限，最大采样峰值 0.707946。另测多级增益、旁路、恢复和瞬态响应。数据中的 `bassRegression` 与主表使用相同列和路径顺序，未混入上面的 999 项。

另行加载通过校验的原版 ViPERDDC.db，共识别 446 个设备条目。通过界面搜索 Bose TriPort IE 和 ATH-CKX35，验证选择、双频测试音的主峰切换、余量开关与重启恢复。仅对这两条原版曲线抽测，未逐型号实听。

## 复现

先运行 `npm run build`。以下命令在项目根目录的 PowerShell 执行。原生输出会打开默认设备，独占测试期间其他程序可能暂停，需串行运行。

```powershell
npm test -- tests/unit/viper.test.ts tests/unit/impulse.test.ts tests/unit/ddc.test.ts tests/unit/output-protection.test.ts
node tests/e2e/viper.mjs
foreach ($mode in 'browser', 'shared', 'exclusive') {
  node tests/e2e/effect-matrix.mjs $mode wav --sweep
  foreach ($format in 'wav', 'pcm', 'hls') {
    node tests/e2e/effect-matrix.mjs $mode $format --viper
    node tests/e2e/effect-matrix.mjs $mode $format --viper-bass
  }
}
```

[返回文档中心](../README.md) · [其他音效与输出路径](effect-matrix.md)
