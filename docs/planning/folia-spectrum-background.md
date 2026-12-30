# Folia 频谱与背景联动架构调研与轻音移植方案

## 文档目的

本文面向轻音的频谱、背景、Folia 舞台和设置预览维护者，记录对 Folia 上游实现的源码级调研结果，并给出可在轻音现有架构内落地的优化方案。文档只描述契约、数据流、生命周期、性能预算和验收方法，本轮没有修改运行时代码。

本文的核心结论如下。

1. 频谱只能有一个音频图拥有者。分析器应挂在最终可听混音之后，由一个共享帧时钟采样，再把只读快照广播给背景、歌词效果、设置预览和外部舞台。
2. 背景是频谱的消费者。背景参数可以改变频谱映射方式，但不能在逐帧路径上写回频谱源，也不能让主题、背景和频谱形成循环依赖。
3. 高频数据应停留在 `MotionValue`、引用对象、CSS 变量、Canvas 或 WebGL uniform 中。React 状态只承载调色板、模式、设置和资源生命周期，不能每帧触发组件树更新。
4. 音频信号、包络平滑、场景过渡和绘制调度要分层。每层只负责一种时间尺度，避免多处重复平滑造成迟滞，也避免用原始 FFT 峰值直接驱动整屏背景。
5. 轻音已经具备共享分析器、`SpectrumEnergy`、包络、帧时隙和预算降级机制。优先迁移 Folia 的数据契约与背景生命周期，而不是复制其内部实现或另起一套逐帧循环。

## 调研范围与版本

### 上游来源

本次以 Folia 主仓库当前源码为主要参考，同时检查仓库内登记的 v0.8.6 本地快照。主仓库和关键入口如下。

| 关注点 | 上游源码 |
| --- | --- |
| Folium 背景与音频 API | [Folium API](https://github.com/chthollyphile/folia-major/blob/main/docs/folium/api.md) |
| 音频图和单一分析器 | [usePlaybackAudioBridge.ts](https://github.com/chthollyphile/folia-major/blob/main/src/components/app/playback/bridges/usePlaybackAudioBridge.ts) |
| 播放时钟和频谱发布 | [usePlaybackVisualizerBridge.ts](https://github.com/chthollyphile/folia-major/blob/main/src/components/app/playback/bridges/usePlaybackVisualizerBridge.ts) |
| 稳定的高频信号对象 | [motionSignals.ts](https://github.com/chthollyphile/folia-major/blob/main/src/stores/motionSignals.ts) |
| 背景渲染契约 | [backgrounds/definition.ts](https://github.com/chthollyphile/folia-major/blob/main/src/components/visualizer/backgrounds/definition.ts) |
| 背景注册和发现 | [backgrounds/registry.tsx](https://github.com/chthollyphile/folia-major/blob/main/src/components/visualizer/backgrounds/registry.tsx) |
| 背景与歌词外壳 | [VisualizerBackdrop.tsx](https://github.com/chthollyphile/folia-major/blob/main/src/components/visualizer/VisualizerBackdrop.tsx) |
| 背景切换过渡 | [VisualizerBackgroundTransition.tsx](https://github.com/chthollyphile/folia-major/blob/main/src/components/visualizer/styleTransition/VisualizerBackgroundTransition.tsx) |
| Latent 频谱背景 | [LatentBackground.tsx](https://github.com/chthollyphile/folia-major/blob/main/src/components/visualizer/backgrounds/latent/LatentBackground.tsx) |
| 颜色缓动 | [useBlendedColors.ts](https://github.com/chthollyphile/folia-major/blob/main/src/components/visualizer/backgrounds/useBlendedColors.ts) |
| Common 背景入口 | [common/entry.tsx](https://github.com/chthollyphile/folia-major/blob/main/src/components/visualizer/backgrounds/common/entry.tsx) |
| 背景高负载讨论 | [Discussion #41](https://github.com/chthollyphile/folia-major/discussions/41) |
| 音频响应与节拍模型讨论 | [Issue #238](https://github.com/chthollyphile/folia-major/issues/238) |

本地快照由 `third-party/folia/folia-v0.8.6.tar.gz` 登记，抽取时的上游提交为 `770fe5c925249bd1ae43b91cf067cfd819c777ed`。主分支会继续变化，因此后续实现必须在提交或版本号上固定来源，不能把“当前主分支”当成永久 API。

### 许可与移植边界

Folia 源码使用 AGPL 许可。轻音若直接复制上游实现，需要在第三方清单中保留版权和许可文本，登记固定提交、改动范围和重新分发边界。本文推荐首先复用公开的行为契约和数据形状，用轻音自己的适配器重写运行时代码。只有必须使用上游原件时，才把原件放入 `src/folia/` 的第三方维护区，并让 `third-party/folia/README.md` 记录来源。

## Folia 的实现拆解

### 音频图只保留一个可见分析器

`usePlaybackAudioBridge.ts` 将多个播放 deck 汇入同一混音点，再经过均衡器、效果器和音量，最后连接到一个 `AnalyserNode` 和音频输出。这样得到的频谱对应用户真正听到的信号，自动混音的两首歌交接也不会出现“背景只看见上一首”或“分析器只看见下一首”的空窗。

这个位置有两个值得迁移的原则。

- 分析器应在最终响度和效果处理之后。若把分析器放在某一路媒体元素上，淡入淡出、均衡和分轨会与听感脱节。
- `createMediaElementSource` 和分析器属于音频图生命周期，应该由音频桥接层持有。背景组件不创建媒体源，也不销毁分析器。

Folia 使用一个 `AnalyserNode`，`fftSize` 固定为 2048，`smoothingTimeConstant` 为 0.6。它让原始频谱具有基础稳定性，之后再由视觉端处理包络。这个方案简单可靠，但固定的频率分辨率并不适合所有采样率，轻音应保留动态频段计算能力。

### 一个共享帧时钟发布播放状态

`usePlaybackVisualizerBridge.ts` 使用一条 `requestAnimationFrame` 循环同时处理歌词时钟、音频当前时间、频谱、节拍和自动混音交接。背景、歌词和 beat FX 读取同一帧的快照，不分别创建自己的 rAF。

该循环有几个重要的边界。

- 只有当前音频路由真的在输出时才发布实时频谱。
- 自动混音交接期间，正在听到的预备 deck 仍被视作有声信号，避免背景在交接的一帧退回静音。
- 播放暂停、定位和元数据变化使用事件同步时钟，暂停时不强行保持每帧计算。
- 背景被隐藏或最小化时不停止状态所有权，而是降到较低的 tick 频率。恢复时立即重新调度。
- 非播放状态使用缓慢的呼吸信号维持预览的可见性，但清空原始频谱，避免把伪信号误认为正在播放。

### 频段契约

Folium API 对外暴露 `getPower()`、`getBands()` 和 `getSpectrum()`。`FoliumAudioBands` 分成五个归一化频段，边界是 20 到 150 Hz 的 bass、150 到 400 Hz 的 lowMid、400 到 1200 Hz 的 mid、1000 到 3500 Hz 的 vocal，以及 3500 Hz 以上的 treble。`getBands()` 复用同一对象并更新其字段，`getSpectrum()` 复用宿主的 `Uint8Array`，没有分析器时返回空值。

上游播放桥内部曾将频段保存为 0 到 255，再由 Latent 背景除以 255。这个做法兼容已有 MotionValue，但会让公开 API 和消费端承担额外的归一化。轻音迁移时应把共享契约直接定为 0 到 1，并把原始字节数组作为可选的诊断数据，避免背景直接依赖 8 位显示刻度。

上游播放桥还使用固定的 21.5 Hz bin 宽度来换算频段。这个数值只适合约 48 kHz 采样率与 2048 FFT。44.1 kHz、96 kHz 或改变 `fftSize` 后，频段边界会漂移。轻音已有的 `readEnergy` 按采样率和 bin 数计算边界，这一点应作为正式契约保留。

### 背景外壳与注册表

`VisualizerBackdrop.tsx` 将背景和视频层放在歌词样式之外。歌词样式切换时，背景不会跟着歌词组件卸载，因而不会重新创建 WebGL 上下文，也不会产生一帧白屏。背景渲染属性包含主题、封面、`audioPower`、五个音频频段、随机种子、静态模式、暂停状态和歌曲交接进度。

背景注册表由 `backgrounds/*/entry.tsx` 组成，每个条目声明模式、名称、图标、渲染函数、设置面板、快捷控制、重置行为和可选的 beat FX。背景本身不被页面硬编码。这个注册方式让设置预览、播放页、导出和模组宿主复用同一个背景契约。

### `song()` 决定资源是否重建

背景条目可以声明 `song()`，返回会导致背景内容整体重建的歌曲属性。没有声明时，换歌只在已有背景实例内更新封面颜色和参数。

Latent 有意不声明 `song()`。封面颜色在同一个 WebGL 实例内异步提取并缓动，避免切歌时同时存在两个昂贵的 WebGL 上下文。需要完整重建的背景才应返回稳定的歌曲键，并由过渡外壳控制最多两个层。

### 首帧门控与背景过渡

`VisualizerBackgroundTransition.tsx` 在新背景首次提交前保持旧背景完整可见。新背景有首帧后再开始淡出旧层，最长等待一秒。两个背景层同时存在的时间被限定在过渡窗口，避免每次设置改变都无期限累积上下文。

背景模式改变、歌曲导致的 `song()` 键改变和同一背景参数改变有不同路径。

| 变化 | 处理方式 |
| --- | --- |
| 模式或 `song()` 键改变 | 创建新层，等待首帧，再淡出旧层 |
| 同一背景的颜色和参数改变 | 保留实例，直接更新 uniform 或 CSS 变量 |
| 仅歌词样式改变 | 背景保持挂载，歌词层单独过渡 |
| 设置预览滚入视区 | 使用静态或合成输入，不连接真实播放分析器 |
| 导出或截图 | 固定静态模式和随机种子，禁止持续运动依赖实时音频 |

### Latent 的视觉信号处理

Latent 的音频响应不是把 bass 值直接乘到颜色上，而是经过多层低通和限速。

1. 将五个频段加权合成为 broadband energy。bass、lowMid、mid、vocal、treble 的权重分别约为 0.22、0.18、0.22、0.28、0.10。
2. 计算当前能量相对于上一帧的增量，形成 onset pulse。脉冲每帧衰减，新的增量只能有限地提高目标值。
3. broadband 和 onset 组合成 beat 响应，再生成 shader 速度目标。目标值被限制到有限区间，避免异常输入造成速度爆炸。
4. 播放暂停时，将速度缓慢过渡到暂停比例，而不是立刻冻结或突然跳变。静态模式则立即把 shader 速度设为 0。
5. 封面取色和背景调色板在独立的异步流程中完成。颜色使用缓动过渡，音频帧只更新已存在的 uniform 和 CSS 样式。
6. 渲染像素数受上限约束，不能因为窗口放大就无限提高 WebGL 负载。背景将 shader uniform、CSS opacity、filter 和 transform 直接写入已缓存的 DOM 或渲染对象，避免每帧触发 React 重新渲染。

这套分层说明了背景联动的合理时间尺度。频谱采样可以与播放帧同步，包络响应应在几十到数百毫秒内平滑，颜色和场景过渡应在几百毫秒内完成，而资源加载必须由首帧门控控制。

### Beat FX 与频谱的关系

Folia 的背景注册表支持 beat FX，但当前 Latent 的强脉冲效果已经退役。上游 issue #238 提到未来可用 beat model 和鼓轨分析驱动图像响应。这个方向应该独立于基础频谱。没有模型时，基础频谱仍应提供可预测的响应，模型只对节拍或鼓点提供附加权重，不能取代或阻塞普通背景绘制。

## 轻音现有实现对照

轻音已经对双界面、长帧和高负载做过多轮实测，当前实现集中在以下入口。

| 轻音模块 | 当前职责 | 与 Folia 的对应关系 | 结论 |
| --- | --- | --- | --- |
| `src/renderer/src/audio/spectrumBus.ts` | 管理分析器、共享 `Uint8Array`、按帧缓存 FFT 和能量 | 对应单一分析器与共享信号 | 已有 ref-count 和迟到图校验，建议补充正式 `SpectrumFrame` 契约 |
| `src/core/spectrumEnergy.ts` | 按实际采样率计算 bass、body、air | 对应 Folium bands | 已避免固定 bin 宽度，建议增加五频段视图而不是删除三频段兼容字段 |
| `src/core/ambientMotion.ts` | 包络平滑、公共帧时隙和持续超支降档 | 对应背景消费者的缓动与预算 | 方向正确，后续应让所有背景共用同一帧预算 |
| `src/renderer/src/lib/ambientLink.ts` | 连接会话、复用频谱、暂停与静音回退 | 对应播放桥向背景的只读发布 | 已区分会话和回退，建议把 source 状态并入快照 |
| `src/renderer/src/ui/Ambient.tsx` | Canvas、纹理 worker、光晕、缩放和高负载降级 | 对应背景渲染层 | 已有单 in-flight worker，后续应统一为背景调度器 |
| 设置页预览 | 在进入视区后绘制预览 | 对应 Folia static/preview 模式 | 需要显式标注合成信号，不能把预览当成真实音频证据 |
| Folia 舞台入口 | 读取共享状态并绘制舞台 | 对应 Folium host | 应只订阅快照，禁止再次创建分析器或独立追赶时钟 |

轻音目前使用 `SpectrumEnergy` 的三频段结果来控制背景，而 Folia 对外提供五频段。两者不需要强行统一显示字段。建议保留三频段作为稳定背景参数，并在共享快照中增加五频段和原始数据的可选字段。旧背景继续读取 `bass/body/air`，新背景可读取 `bass/lowMid/mid/vocal/treble`。

## 架构差异与风险判断

### 应迁移的设计

#### 单一分析器与最终混音位置

轻音现有 `spectrumBus` 已能共享一个分析器，但分析器的拥有者和最终音频路由需要在文档契约中明确。播放图、自动混音、分轨和音量变化都应在同一个可听混音点之后采样。背景不得通过创建第二个 `AnalyserNode` 绕过 `spectrumBus`。

#### 共享帧快照

Folium 的 `onFrame` 让所有背景在同一个宿主帧中读取数据。轻音的 `openFrameSource` 已按 `now` 缓存 FFT 和能量，`ambientFrameDue` 已对齐两个 Canvas 的时间槽。下一步应把这些行为提升为窗口级 `SpectrumFrameScheduler`，让普通背景、Folia 舞台、设置预览和任务栏歌词都读取同一帧序号，而不是各自比较 `performance.now()`。

#### 消费端直接更新

保留 `ambientEnvelope` 这种纯计算对象，将计算出的包络通过 CSS 变量、Canvas 状态、worker 消息或 WebGL uniform 写入渲染层。React 只在配置、会话、主题和资源变化时更新。Folia Latent 的 `WeakMap` 样式写入保护可作为 DOM 消费端的参考，避免重复写相同值。

#### 资源生命周期和背景过渡

轻音背景需要采用与 Folia 相同的“首帧门控”语义。新背景首帧未完成时保持旧层，成功后再淡出旧层，超过上限则展示可用的降级背景。常驻背景在同一模式内换歌时优先更新颜色和 uniform，不要重复创建 WebGL 上下文。

### 不应直接复制的实现

#### 固定 21.5 Hz 的频段换算

轻音已经按实际采样率计算 bin 边界。直接复制固定 bin 宽度会让高采样率和不同 FFT 配置下的响应失真。

#### 每帧分配 `Uint8Array`

Folia 当前播放桥每帧创建新的频谱数组。这个做法便于避免引用复用问题，但在高负载和双界面下会增加 GC 抖动。轻音的预分配数组和“当前帧只读”约束更适合本项目。若将原始数组暴露给外部模组，必须以只读视图或复制到明确的诊断通道，不能让消费者缓存宿主数组。

#### 内部 0 到 255 的公开契约

轻音应统一对外提供 0 到 1 的能量值，并在边界处注明单位。只有原始频谱诊断才使用 0 到 255。这样可以避免背景、预览和无障碍状态条各自除以 255。

#### 每个背景自己的 RAF

Latent 仍有自己的动画循环，这在上游背景数量较少时可工作，但会造成多背景、多预览和播放页并存时的相位漂移与调度竞争。轻音应优先使用窗口级共享时钟。背景可以在共享帧内决定自己是否因预算而跳帧，不能再建立无法取消的追赶循环。

### 需特别防护的场景

1. **设置预览与播放页同屏**。预览使用合成信号或静态模式，不能再次读取真实 FFT，也不能让预览的主题配置改变播放页的频谱状态。
2. **快速定位**。定位期间保留最新帧序号，丢弃过期 worker 结果，不把旧纹理或旧颜色写回当前歌曲。
3. **暂停与恢复**。暂停进入平滑退场，恢复从当前播放会话重新取得频谱。暂停期间不靠旧数组继续推进纹理动画。
4. **切歌和自动混音**。共享快照需携带会话号和输出路由。新歌曲接管前，旧歌曲的迟到结果不能改变背景。
5. **隐藏和最小化**。保持资源所有权但降低 tick 频率，恢复时先补齐状态，再恢复正常绘制。隐藏状态不能让 worker 持续堆积。
6. **无分析器或设备切换**。回退到零能量或低频呼吸信号，界面应显示“频谱不可用”状态供诊断，但不能把异常值放大成整屏闪烁。
7. **减少动效与系统省电**。减少动效应降低速度和帧率，不应改变歌曲或频谱语义。省电模式必须有明确的 12 或 15 帧上限，并记录实际降级状态。
8. **高 DPI 和超大窗口**。WebGL 和 Canvas 必须受像素预算约束，CSS 尺寸可以扩大，绘制像素不能无限扩大。

## 面向轻音的可移植契约

### `SpectrumFrame` 建议形状

下面的形状用于后续实现设计，不代表本轮已经加入代码。字段名称可以按现有共享契约调整，但语义应保持稳定。

```ts
type SpectrumBands = {
  bass: number
  lowMid: number
  mid: number
  vocal: number
  treble: number
}

type SpectrumFrame = {
  session: number
  frameId: number
  timestamp: number
  sampleRate: number
  fftSize: number
  power: number
  bands: SpectrumBands
  energy: SpectrumEnergy
  bins?: Uint8Array
  source: 'live' | 'preview' | 'fallback' | 'silent'
  playing: boolean
  paused: boolean
  degraded: boolean
}
```

契约约束如下。

- `power` 和所有 band 均为 0 到 1。超过范围的外部输入先裁剪。
- `frameId` 只在共享采样成功或明确发布回退帧时递增。消费者不得用本地 rAF 次数代替它。
- `timestamp` 使用窗口共享时钟，不能混用音频当前时间和墙上时间来决定是否绘制。
- `bins` 只供分析面板和需要完整频谱的背景使用。普通背景只读取归一化字段。
- `source` 明确区分真实播放、设置预览、无分析器回退和静音。预览不能伪装成 live。
- `session` 绑定播放会话或预览会话。迟到的 worker、旧窗口和旧音频图都必须核对它。
- `degraded` 表示预算降级或设备能力不足，不代表歌曲本身无声。

### 计算和发布分层

建议采用以下五层，每层只承担单一职责。

| 层 | 输入 | 输出 | 时序要求 |
| --- | --- | --- | --- |
| 音频源 | 最终混音节点 | 原始 FFT 与采样元数据 | 音频图生命周期 |
| 频谱归一化 | FFT、采样率、FFT 大小 | 五频段、三频段、power | 每共享帧至多一次 |
| 包络层 | 归一化频段、设置响应 | 平滑能量、onset、速度目标 | 真实时间，限制长帧 |
| 场景层 | 包络、主题、封面、歌曲会话 | uniform、CSS 变量、Canvas 参数 | 可按背景预算跳帧 |
| 绘制层 | 场景参数和资源 | Canvas、WebGL、DOM | 与窗口帧时钟同步 |

主题只能在场景层声明权重、响应曲线、颜色和降级偏好。主题不得直接修改音频源、FFT、共享帧时间戳或包络的历史状态。

### 平滑策略

建议将平滑分为三类，并为每类记录单位。

1. **源层平滑**。分析器的 `smoothingTimeConstant` 只负责抑制 FFT 读取的随机噪声。建议保持一个全局值，避免每个背景设置自己的音频平滑。
2. **包络层平滑**。按照背景响应设置使用 attack、release 和最大变化率。计算使用真实时间，并对长帧限制最大 `dt`，禁止卡顿后跨越整个量程。
3. **场景层平滑**。颜色、镜头、滤镜和 shader 速度使用独立的过渡时长。场景层不能重复读取原始频谱，也不能再加一个无上限的指数追赶。

每个背景只应有一个包络消费者。多个视觉元素读取同一包络，不能各自以相同频谱重新平滑。

## 建议的迁移路线

后续实现与逐项证据见 [P0 至 P4 复核与 Folium 兼容性实测](../reports/folium-p0-p4-validation.md)。帧号由窗口调度器统一分配，音频总线只管理音频图和 FFT。真实播放、只读背景预览与独立合成的工作室分别核验。音乐岛通过原时钟接收帧号和五个兼容电平。

### P0 记录契约与指标

目标是先固定现有行为，不改变视觉结果。

- 在 `src/shared/` 登记 `SpectrumFrame`、五频段和 source 状态的类型。
- 在 `spectrumBus.ts` 增加 frameId、会话和来源状态的内部记录，保留现有 `SpectrumEnergy` 兼容字段。
- 把预览和真实播放的输入标记分开，禁止设置预览伪造 live 状态。
- 将测试记录扩展为采样率、FFT 大小、共享读取次数、消费者数量、帧间隔 P95、最大间隔和降级持续时间。

验收条件是现有三频段背景、Folia 舞台、任务栏歌词和设置预览的视觉结果不变，单个 rAF 时间点最多发生一次 FFT 读取。

### P1 引入窗口级共享调度器

目标是替换各背景自行追赶的动画循环。

- 在 `src/renderer/src/audio/` 或 `src/renderer/src/lib/` 放置窗口级调度器，拥有唯一 rAF 和可取消的订阅集合。
- 消费者通过 `subscribeSpectrumFrame` 读取同一个不可变快照或只读引用。
- 让 `Ambient.tsx`、Folia 舞台、设置预览和任务栏歌词共用同一 frameId。
- 消费者自己声明目标帧率，但不能建立第二个音频采样循环。
- 在窗口隐藏、最小化和无消费者时，调度器进入暂停或低频模式。

验收条件是双界面同屏时 FFT 读取数不随消费者线性增长，快速切歌和关闭预览后没有迟到回调写回。

### P2 统一背景生命周期

目标是减少 WebGL 重建、首帧白屏和切歌抖动。

- 增加背景条目的 `songKey` 语义，默认同一背景原地换歌。
- 对需要重建的背景采用“旧层保持、新层首帧、限时回退、再淡出”的过渡状态机。
- 将封面取色、主题解析、WebGL 资源和音频参数拆成独立生命周期。
- 设置预览使用静态或合成输入，禁止创建真实播放分析器。
- 让普通 Canvas、流体 worker 和 Folia WebGL 共享取消、会话和资源淘汰规则。

验收条件是换歌词样式不重建背景，普通换歌不创建两个长期 WebGL 上下文，资源超时后仍有可见旧层或明确的基础背景。

### P3 分离节拍模型和基础频谱

实现入口、复现命令与实测数据见[背景首帧和可选节拍增强验收](../reports/spectrum-beat-validation.md)。

目标是让 AI 或本地节拍模型成为可选增强，而不是背景的硬依赖。

- 保持基础五频段和三频段始终可用。
- 节拍模型输出只增加 `beatConfidence`、`onset` 或鼓点权重，不能直接写 shader。
- 模型不可用、超时、取消或高负载时，退回频谱包络。
- 模型结果绑定播放会话和音频时间，旧歌曲结果不可复用到新歌。
- 预览和导出不启动不可复现的实时模型，除非用户明确开启并固定输入。

验收条件是关闭模型后基础背景仍连续，模型回退不产生明显跳变，模型计算不会阻塞播放和歌词绘制。

### P4 对外 Folium 兼容层

已接入固定版本的音频和挂载接口。参见[接口差异](../../third-party/folia/README.md#folium-音频与挂载回调)与[双画布实测](../reports/folium-compatibility.md)。

目标是让舞台和未来模组使用稳定的只读能力。

- 实现 `getPower`、`getBands`、`getSpectrum` 的轻音适配层，内部仍使用 `SpectrumFrame`。
- 实现一次每窗口帧的 `onFrame`，在回调前复核会话、窗口和取消状态。
- 提供 `onResize`、`isPaused` 和静态模式标志，禁止模组直接访问 AudioContext、AnalyserNode 或账号数据。
- 将每个模组的更新异常隔离，单个模组过慢时只降级该模组，不阻塞共享帧。
- 在 `third-party/folia/README.md` 登记与上游 API 的差异和版本。

验收条件是 Folia 舞台、普通背景、设置预览和导出都能读取同一契约，任何模组不能增加分析器或改变全局频谱状态。

## 性能、降级与可访问性设计

### 预算分级

建议为背景消费者定义四级预算，而不是用一个布尔开关控制所有效果。

| 级别 | 适用场景 | 频谱 | 绘制 | 允许的效果 |
| --- | --- | --- | --- | --- |
| full | 空闲播放页 | 每共享帧 | 30 或 60 帧 | 流体、光晕、颜色和轻微镜头 |
| reduced | 设置预览、窗口较小或持续超支 | 每 2 帧或 30 帧 | 15 或 30 帧 | 保留颜色和低频缩放，减少纹理更新 |
| power-save | 系统省电或用户主动开启 | 低频采样 | 12 帧 | 只保留低成本 Canvas 或 CSS |
| static | 导出、截图、隐藏页面或减少动效 | 固定快照 | 单帧或按需 | 静态颜色和封面，不运行实时模型 |

每次降级和恢复都应记录原因、开始时间、持续时间和恢复条件。降级必须有迟滞，不能在临界负载下每帧来回切换。

### 合成提交等待

Folia 讨论 #41 记录了动态几何背景和页面模糊叠加时 GPU 压力上升。轻音已有 WebGL 预览超时和背景负载记录，后续应进一步把合成提交等待作为独立指标。

- 记录脚本计算、WebGL 提交、worker 返回和浏览器合成的时间段，不把它们合成一个“背景慢”。
- 大面积 `filter`、backdrop blur、透明叠层和高分辨率纹理应各自有开关或预算。
- 固定 WebGL 最大像素数，窗口扩大只增加 CSS 覆盖，不无上限放大绘制目标。
- 同屏预览和播放页优先共享频谱与调色板，不能共享同一个可见 WebGL canvas。
- 连续定位期间只保留最新请求，旧请求完成后必须因 frameId 或 session 不匹配而丢弃。

### 可访问性

- 频谱联动不得承载唯一的信息含义。歌词、播放状态和错误必须有文本或语义状态。
- 提供“关闭背景联动”“减少动效”和“省电”入口，且设置预览与实际播放使用同一配置。
- 高频闪烁、强对比白闪和大幅镜头缩放应有上限。节拍模型只能改变有限的参数，不得触发整屏快速反转。
- 系统减少动效时，保留主题颜色和静态封面，停止持续纹理和镜头动画。
- Canvas 和 WebGL 失败时显示稳定的基础背景，不让黑屏、旧纹理或不可点击遮罩覆盖歌词。

## 逐项验证方案

### 基础输入矩阵

至少用本地真实歌曲覆盖 44.1 kHz、48 kHz 和 96 kHz 之一。每首歌都要验证有声段、静音段、长音、密集鼓点、跨段落和结尾。设置预览使用独立的合成输入，不能以实时歌曲结果代替预览测试。

### 交互矩阵

| 场景 | 观察重点 | 通过条件 |
| --- | --- | --- |
| 播放页单独渲染 | 首响、帧间隔、包络稳定 | 无明显闪烁，p95 不超过目标预算 |
| 设置预览和播放页同时渲染 | FFT 读取次数、frameId 对齐、合成等待 | 共享一次采样，两个消费者无明显相位漂移 |
| 快速连续定位 | 旧帧、旧纹理和旧颜色回写 | 只显示最后一次有效定位结果 |
| 暂停和恢复 | 退场速度、恢复首帧和音频会话 | 不继续推进旧纹理，恢复后无突跳 |
| 切歌和自动混音 | session、预备轨、背景过渡 | 不出现旧歌迟到回写，交接不闪静音 |
| 隐藏和恢复 | 低频 tick、worker 积压 | 隐藏不堆积，恢复先同步再升档 |
| 固定 CPU 负载 | 长帧、降级迟滞、恢复 | 降级可见、稳定，负载解除后自动恢复 |
| WebGL 编译或链接超时 | 旧层、基础背景、取消 | 不黑屏，不留下不可见点击层 |
| 设备或分析器不可用 | fallback、状态提示 | 背景稳定，播放和歌词不受阻塞 |
| 减少动效和省电 | 动效关闭范围 | 无后台持续动画，文本和控件仍完整 |

### 建议记录的指标

- 共享 FFT 读取次数与 `SpectrumFrame` 发布次数
- 每个消费者的 frameId 缺口和迟到回调数
- 首个有效频谱到背景可见响应的延迟
- 帧间隔 P50、P95、最大值和超过 100 毫秒的次数
- WebGL 编译、首帧提交、worker 返回和浏览器合成等待的分段耗时
- 降级进入和恢复次数、持续时间、恢复后的首个稳定帧
- 双界面同时渲染时的 CPU、GPU、内存和 WebGL context 数量
- 定位、暂停、恢复和切歌后仍被丢弃的旧 session 结果数量

单次短段通过不能代替整曲验收。空闲和固定高负载要分开记录。系统采样只能说明环境，不能替代单项计时。真实母带或线上授权资源缺失时，应在报告中注明使用本地歌曲或自制信号，不能把合成信号标成真实分轨质量。

## 结论与取舍

### 首选方案

轻音应沿用现有 `spectrumBus`、`readEnergy`、`ambientEnvelope`、`ambientFrameDue` 和 `ambientBudget`，新增统一 `SpectrumFrame` 与窗口级调度器。背景、歌词、Folia 舞台和预览都只订阅快照。背景主题只提供权重、颜色、响应曲线和降级偏好。歌曲切换默认原地更新，确需重建时由首帧门控过渡层负责。

### 不纳入本轮实现的内容

- 不直接复制 Folia 现有 Latent 的每帧 RAF。
- 不把固定 21.5 Hz bin 换算带入轻音。
- 不把节拍模型作为基础频谱的前置依赖。
- 不让主题或背景设置直接改写音频图和全局分析器。
- 不在设置预览中调用真实播放会话或启动线上模型。
- 不把 WebGL 或浏览器合成等待简单归因于频谱计算。

### 实施顺序

先完成 P0 的契约和指标，再完成 P1 的共享调度器。只有双界面、快速定位、暂停恢复、切歌和固定负载通过后，才进入 P2 的背景生命周期改造。P3 的节拍模型和 P4 的 Folium 兼容层都必须建立在前两阶段稳定的会话和帧序号上。

本调研不改变现有运行代码。后续每个阶段都应单独提交、单独构建和单独记录实测证据，避免把视觉改动、音频图改动和性能结论混在同一轮回归中。
