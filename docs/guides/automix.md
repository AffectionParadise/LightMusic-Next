# 智能混音 AutoMix

在「设置 → 播放控制 → 输出与衔接 → 歌曲衔接」选择「智能混音」。也可在命令面板搜索 AutoMix。原有偏好保持不变。选择「普通」「无缝」或「交叉淡化」即可离开智能混音。

## 使用建议

- 将两首可播放的歌曲加入队列，正常速度播放第一首，等待自动衔接。手动点击「下一首」会直接切换。状态卡显示本曲混出起点、下一曲起点、计划重叠时长、可用 BPM 和启用的模型结果。起点使用各自的媒体时间，变速时实际经过的秒数会稍有不同。播放引擎中的最近一次衔接显示实际采用的方式。
- 「自然」优先短衔接，「均衡」兼顾节奏和乐句，「DJ」更偏好对拍。「最长重叠」限制候选乐句，「回退淡化」控制分析不可用时的常规交叉淡化。缓冲不足会缩短淡化。
- 可分别开启「屏幕圆环」和「歌曲卡片描边」。自动切歌时动画跟随混音进度。衔接不足 2 秒、同专辑无缝切换或预读失败时，下一首实际开始播放后显示 2 秒。动画不改变混音时长。按任意键可隐藏，手动切歌或开启「减少控件动效」时不显示。
- 默认保留下一首前奏。开启「允许跳过部分前奏」后，允许从靠前的小节进入。希望完整听完现场专辑时，可以开启「同专辑连续播放」。同专辑两曲边界静音合计小于 0.4 秒时会优先无缝接续。
- 「保持音调对拍」允许在限定幅度内调速。开启「平滑过渡到下一曲速度」后，足够长的衔接会同时改变两路速度。短过渡会在下一曲中逐渐恢复速度。
- 人声避让参考当前歌词、下一曲已有歌词与可选的人声分析。副歌保护使用已有的副歌和高潮标记，标记缺失时无法保证唱段完整。声音过于拥挤时可关闭「延迟与混响尾音」或减少重叠时长。
- 可听重叠的中点更新曲目和进度。拖动进度、暂停、切换模式或换歌会退出当前混音。移除或替换尚未接管播放的队列项会取消旧计划。

### Folia 的原生节拍与分轨

带有 MNN 的版本会在「设置 → 播放 → 智能混音」的模型列表中多出「Beat This! · MNN」。选择「获取」，或通过「导入文件」同时选择 `beat_this-wgsl.bin` 与 `mel-filterbank.bin`。已有 HTDemucs 可以直接复用。两种节拍模型共用滤波器，移除其中一个会保留另一份模型所需的滤波器。

安装后切回普通切歌，解除模型暂停，再开启 Folia 整曲分析。没有可用 WebGPU 时，轻音会用 MNN 在本机分析鼓点与人声。较长歌曲可能需要几分钟。实时调音台优先使用 WebGPU。带 MNN 的版本在没有可用 WebGPU 或推理中断时会自动尝试 CPU。若校验失败，可在「模型目录」中核对文件，备份异常文件后再获取，详见[构建与回退](../planning/folia-ai.md#分轨调音台笔顺与原生推理)。

打开 Folia 播放页的「分轨调音台」，选「伴奏」「人声独听」或调节四路音量。使用普通切歌、标准输出和 1 倍速，播放 12 秒至 20 分钟的非受限本地音频。超过 8 分钟的 44.1 kHz 16 位 PCM WAV 按需读取，其余格式仍受本地解码文件大小和超时限制。后台节拍分析与自动混音的时长限制不变。调音台只需 HTDemucs。状态栏显示实际使用的 WebGPU 或 MNN CPU。准备中、缓冲不足或设备过慢时会播放原曲。如果系统靠 CPU 绘制画面，分轨时会暂时降低歌词舞台的帧率和渲染精度，背景也会进入节能模式。点「原曲」可停止分轨、释放模型并恢复原有显示设置。切歌后需要重新选择。

### 分轨混音和诊断

开启分轨混音后可调「换鼓滚奏强度」。默认值 0 表示关闭。对拍交接前，轻音从即将结束的声部提取短促打击声，间隔从半拍缩短至四分之一拍或八分之一拍。强度达到 75% 时加入反向尾音。重叠太短或没有明显起音时跳过。实时估算可能带入伴奏，调回 0 会从下一次衔接起关闭。

- 在智能混音选项里开启「分轨混音 · 人声、鼓点、低频与伴奏」。默认关闭，开启后无需下载模型就能使用。人声避让控制人声冲突处理，低频交接控制低频让位。想保留完整人声时可先关闭人声避让。
- 如需神经网络分轨，打开「分轨混音」，保留「HTDemucs · 神经网络分轨（WebGPU）」勾选。勾选「缺少 HTDemucs 时自动下载（91.84 MB）」后，模型缺失时会在后台获取。自动下载默认关闭，暂停模型推理时不会自动发起。取消或失败后，切歌不会触发反复下载，可从模型清单手动重试。移除模型会关闭自动下载。
- 也可以单独点击 HTDemucs 旁的「下载」，或用「校验并下载」一起获取启用的模型。已有兼容的 `htdemucs-wgsl.bin` 时可直接「导入」。LightMusic 校验并复制权重，不需要启动其他客户端。
- 播放时在最近一次衔接中查看「分轨 · HTDemucs」。它表示本次实际使用了神经网络滤波器。文件大小只表示目录清单，完整性在导入及读取时核验。WebGPU 不可用、暂停推理、音频不完整或来不及计算时，播放器沿用已有的分轨估算或原曲混合。无需等候推理才能切歌。
- 安装并开启 MDX-Net 后，交接区域可使用更细的人声频带估计。实时分离可能把吉他或居中的乐器误认为人声。遇到人声变薄或鼓点力度不足时，可关闭分轨，保留智能选点、对拍和响度补偿。
- 设置页列出本次候选数量、主要淘汰原因和最多三种不同方案的分数。分数仅在同一对歌曲间比较。最近一次实际交接另行显示，便于分辨是否使用了模型掩码，或因缓冲不足、启动延迟和解码中断回退。

## 可选本地模型

内置算法无需额外下载。对于下表中的 ONNX 模型，开启需要的模型后，选择 Hugging Face、HF-Mirror 或兼容的 HTTPS 镜像，再点击「校验并下载」，下载中可取消。也可点击「模型目录」，将文件放在打开的 AutoMix 目录下，再重新开启对应选项。只读取固定名称、大小和 SHA-256 均符合[目录清单](../../src/services/analysis/mixCatalog.ts)的文件。已有异常文件不会被覆盖。

| 选项 | 文件及来源 |
| --- | --- |
| Beat This! | [beat_this.onnx 和 mel-filterbank.bin](https://huggingface.co/musetric/beat-this-onnx/tree/main)<br>**用途**　辅助节拍和小节线识别 |
| S-KEY | [skey.onnx](https://huggingface.co/aaatmy/skey-onnx/tree/main)<br>**用途**　调性匹配 |
| MDX-Net | [UVR-MDX-NET-Voc_FT.onnx](https://huggingface.co/Blane187/all_public_uvr_models/tree/main)<br>**用途**　估算交接附近的人声活动，CPU、内存消耗最高 |
| HTDemucs | [htdemucs-wgsl.bin](https://github.com/chthollyphile/folia-major/releases/tag/models-v1)<br>**用途**　WebGPU 四分轨。内置站点均从 Folia 的 GitHub 发布资产获取，支持接受分段请求的自定义 HTTPS 镜像及整包响应 |

HTDemucs 自定义镜像需提供路径 `/HUAI4236/folia-models/resolve/main/htdemucs-wgsl.bin`。下载中断时在当前任务内尝试续传。取消会清理临时文件，重新下载将从头开始。

模型在本机运行。下载时只请求模型，不上传音频。内置分析先给出方案，推理完成后可更新计划。临近混出点时锁定，避免迟到结果挪动交接点。MDX-Net 只分析所需一端的约 21 秒，超过 8 分钟会跳过。

HTDemucs 使用 WebGPU 自行选择硬件，和 Beat This! 的 DirectML 适配器设置相互独立。单首最长 8 分钟，分析仅使用能从两侧边界取得的交接片段，计划重叠不超过 25 秒。分离结果只用于交接，不能导出人声或伴奏文件。

### GPU 加速和适配器

开启「Beat This! · 节拍」并安装模型，保留「GPU 加速」开启，在「GPU 适配器」中选择自动或具体显卡。自动模式优先专用显存较大的兼容设备。手选设备暂时消失时，保留选择并改用 CPU。重新进入智能混音会刷新适配器列表。显存数值表示专用显存，集成显卡还可使用共享内存。

- Windows x64 和 ARM64 构建包含 [ONNX Runtime Node](https://onnxruntime.ai/docs/get-started/with-javascript/node.html) 的本机运行库，适配器编号来自 [DirectML 的 DXGI 顺序](https://onnxruntime.ai/docs/execution-providers/DirectML-ExecutionProvider.html)。过滤软件设备和重复项后编号可能不连续。缓存按模型目录、模型选择、设备与音频身份隔离。
- 与 HyPlayer 一样，只有 Beat This! 使用 DirectML。调性和人声模型仍在 CPU 上运行。每曲默认 3 个 CPU 线程，保留已有设置，范围 1 至 8。原生节拍和调性推理最多各用 2 个线程。两曲可以同时分析。
- 播放两首连续歌曲时，状态卡会分别标出本曲和下一曲节拍结果来自 DirectML、CPU、WASM 还是内置分析。仅列出显卡不能确认加速生效。DirectML 失败会重试 CPU，原生进程不可用时可退回 WASM。其他平台使用 WASM。
- 可暂停全部推理或按模型单独启用。启用开关与本地文件分开管理。清单显示已找到的文件大小，点击「校验」或发起推理时检查摘要。Beat This! 需要同时具备模型和滤波器。单项获取或全选校验均只下载缺失文件，下载中可查看速率或取消。
- 「导入文件」可多选本地 ONNX 与配套 BIN，支持识别已重命名的相同内容。「选择目录」使用已有文件。「复制并切换目录」将可识别的模型复制到新目录，原件保留。目标目录的已有文件不会被覆盖。移除前会列出目录并二次确认，校验通过才交给系统回收站。清单外模型、摘要不匹配的版本和不可信的自定义推理图均不加载。

### 交接时序

节拍模型输出的拍点会在实际重叠区重新配对，检查共同覆盖、半速或倍速节拍以及局部漂移。对拍证据不足时使用自然收尾等其他方案。仅用内置算法时，通过宽频起音区分快拍中的强弱拍，降低偏重低音反拍的影响。

人声避让会跳过署名和间奏占位符，限制异常行尾，兼顾最后一句的持续高能量尾音。开启在线歌词且下一曲没有现成歌词时，可预取该音源的直接歌词。不会为分析搜索其他歌曲版本。两首都有强人声时可缩短实际重叠。下一曲有静音片头时，旧曲保持响度直至新曲开始有声，曲目信息在可听重叠的中点切换。

接管时沿用下一路的媒体时钟。已在正常推进的解码器即使晚起播也只做小幅速度修正。拖动、暂停、失效的队列项和实际解码停滞仍会取消相应的过渡。

## 可用范围与回退

| 条件 | 处理方式 |
| --- | --- |
| 本地音频或完整磁盘缓存 | 读取已验证的普通文件，最多 128 MiB。分析 12 至 900 秒的录音。在线歌曲缺少时长时可在完整文件解码后测量，忽略时长明显不匹配的样本 |
| 在线普通文件 | 复用本次播放或预读的完整响应。内存分析要求长度已知，两首歌衔接时每首最多 32 MiB，单曲循环时同一份录音最多 64 MiB。不会为了分析额外请求整首歌。暂停后继续播放同一组曲目时可沿用已开始的分析 |
| 单曲循环 | 将队列设为「单曲循环」，选择「交叉淡化」或「智能混音」，等待自动衔接。常速交叉淡化在完整录音末尾持续低声时提前开始，保留设定的淡化时长和下一轮前奏。智能混音从同一份录音提取曲尾和曲首。拖动进度错过对拍点或缓冲不足时，回退淡化也会利用已测得的低声尾段。若无法测量，仍按文件时长衔接。换源或调整音质后，下一轮预读当前播放的版本，队列保留原曲目。手动切歌会结束这次循环 |
| 下一曲预读失败 | 在设置的「换源与重试」中开启「播放失败时自动换源」，可在下一首在线歌曲取流失败时提前匹配同一录音。队列保留原条目，播放来源以实际接管的录音为准。仍预读失败时，智能混音卡片会提示本次无法混音，当前曲目继续播放 |
| 未取得完整音频、分段流、非常速播放或分析晚到 | 按两路解码及缓冲情况尝试常规交叉淡化。缓冲不足时可缩短或在自然结束后切歌 |
| 视频、直播、练习循环、定点停止或缺少下一曲 | 遵循原播放规则，跳过智能重叠 |
| 旧版 Java 偏好导出 | Java 没有对应模式，导出为交叉淡化。当前应用内的选项保留 |

## 实现与验证

[AutoMix 技术文档](../architecture/automix.md)介绍 Folia 和 HyPlayer 的实现差异、七种衔接方案、可听中点接管及[可复算的例子](../architecture/automix.md#可复算的例子)。

参考 [HyPlayer Nightday 的规划器](https://github.com/HyPlayer/HyPlayer/tree/4705590c460b1074e8409f4f5db64cd087246123/HyPlayer/Features/Playback/AutoMix) 和[过渡控制器](https://github.com/HyPlayer/HyPlayer/blob/4705590c460b1074e8409f4f5db64cd087246123/HyPlayer/Features/Playback/Transitions/AutoMixTransition.cs)，按 Electron 的双播放器架构实现。平台差异包括 Chromium 保调变速、媒体时钟校准、Web Audio 滤波与尾音、进程内分析缓存和隔离的原生推理进程。未引入 WinUI、Signalsmith 或独立 PCM 副本的波形对齐。不同设备、录音和负载下的输出不会逐样本相同。

1. [音频分析](../../src/core/mixAnalysis.ts)计算首尾起音、四拍网格、调性、分段能量和变化点。[本地推理](../../src/services/analysis/mixModels.ts)分阶段更新特征。
2. [方案选择](../../src/core/autoMix.ts)对专辑无缝、节拍同步、整小节滤波、短拍滤波、自然收尾、混响收尾和交叉淡化打分。考虑半速与倍速关系、速度稳定性、调性、人声、截断、段落变化和上一方案。
3. [队列协调](../../src/main/playback/autoMix.ts)按会话和下一队列项隔离任务。[实际播放](../../src/renderer/src/audio/smartBlend.ts)使用同一对解码器，经过低频交接、响度补偿、软限幅和既有音效链送至系统共享或 WASAPI。接管时复用正在发声的播放器，避免重新解码。
4. 运行 `npm run build` 后执行下表命令。基础样本为脚本生成的节拍和正弦波，模拟网络使用隔离响应。真实音源测试需要显式运行。它们能验证衔接时序和输出，无法代替不同音乐类型的主观试听。

**验证点**

- **`npm test -- tests/unit/autoMix.test.ts`** 速度、调性、保护规则、模型频谱与偏好
- **`node tests/e2e/output-transitions.mjs browser mix --stems`** 检查双路分轨、提前排程与峰值保护。追加 `--pcm-mix` 可强制两路转码，首参数也可选 `shared` 或 `exclusive`
- **`node tests/e2e/output-transitions.mjs browser mix`** 双频 PCM、进度、拖动、专辑无缝、变速回退
- **`node tests/e2e/output-transitions.mjs browser mix --network-fixture`** 本地曲目接在线曲目，关闭磁盘缓存
- **`node tests/e2e/output-transitions.mjs browser mix --online-pair`** 连续在线曲目，检查两路 PCM 重叠。附加 `--no-replay --unknown-current --unknown-duration --pause-preload` 验证无缓存、无标称时长、暂停与恢复。单独附加 `--fail-preload` 验证预读失败时当前曲目继续播放
- `node tests/e2e/output-transitions.mjs browser mix --repeat --switch-current --long --disk` 使用首尾频率不同的合成音和模拟响应，验证 QQ 自动换源后两种衔接各连续循环两轮，再手动切歌。将 `--switch-current` 改为 `--qq` 验证直连，改为 `--manual` 验证手动换源。去掉 `--disk` 并附加 `--no-replay` 验证无缓存
- **`node tests/e2e/output-transitions.mjs browser mix --repeat --qq --lossless`** 在本机 HTTP 服务上验证约 185 秒、超过 32 MiB 的双声道 FLAC。可将 `--lossless` 换成 `--mp3=320 --long` 或 `--aac=192 --continuous`。后者不拖动进度条，两种衔接各自然循环四轮。平台接口均为模拟响应
- `node tests/e2e/output-transitions.mjs browser mix --repeat --manual --aac=128 --downgrade --disk` 首选 320 kbps，换源后实际收到低码率 AAC。核对两路声音重叠、旧播放器退出，以及缓存有效期内未重复读取整曲
- `node tests/e2e/output-transitions.mjs browser mix --repeat --qq --long --quiet-outro --disk` 测试音末尾静音 3 秒。检查交叉淡化是否提前开始、两路有效信号是否重叠，以及智能混音是否仍独立选点。将 `--qq --disk` 换成 `--mp3=320 --unknown-current --no-replay` 检查无缓存、时长晚到时的首轮衔接
- `node tests/e2e/output-transitions.mjs exclusive mix --repeat --qq --long --quiet-outro --miss-plan --disk` Windows 独占输出，使用本机 HTTP 测试音，主动拖过智能混音起点。检查回退淡化的双频重叠、旧解码器退出、PCM 会话连续且未重开设备。换成 `shared` 可检查共享输出。进入设备前静音，独占期间其他应用可能暂时无法使用该设备
- `node tests/e2e/output-transitions.mjs browser mix --repeat --qq --long --quiet-outro --no-replay --retry-preload` 模拟 QQ 目录和本机 HTTP 音频，每种衔接的首次预读返回一次 503。关闭回放缓存后，检查两轮循环只多读一次，淡化和对拍都能接续。服务端指定等待时间时不立即重试
- `node tests/e2e/output-transitions.mjs browser mix --repeat --manual --long --quiet-outro --no-replay` 模拟换源后立即拖到距曲尾 55 秒处，检查备用播放器能及时提供新版本的完整分析输入，下一轮复用结果
- **`node tests/e2e/output-transitions.mjs browser mix --online-pair --switch-preload`** 模拟下一首取流失败、切换自动换源开关、排除同名不同歌手、核对实际音源、缓存和连续三首交接
- `node tests/e2e/output-transitions.mjs shared mix` 和 `node tests/e2e/output-transitions.mjs exclusive mix` Windows 两种 WASAPI 模式的混合 PCM 与输出连续性。测试在送入设备前静音
- **`node tests/e2e/playback-controls.mjs`** 中英文设置、选项联动、窄窗口与旧模式
- **`node tests/e2e/automix-neural.mjs`** 检查分轨选项、窄窗、中英文及无效文件。指定 `LIGHTMUSIC_TEST_MIX_DIR` 后还检查权重导入、取消与模拟移除
- **`node tests/integration/automix-neural.mjs A.wav B.wav C.wav --matrix`** 先构建并将 `LIGHTMUSIC_TEST_MIX_DIR` 指向含 Beat This!、配套滤波器和 HTDemucs 的目录。选三段适合重叠的实曲，逐对验证两路滤波器。缺少分轨或不适用时测试会失败。省略 `--matrix` 仅跑系统共享直解，完整矩阵会短时独占声卡
- **`node tests/integration/automix-stem-quality.mjs <目录> 12`** 用独立分轨验证模型和实时处理器。设定同一个模型目录，提供偶数首、每首约 6.8 秒的本地素材。要求 WebGPU，读取规则见[测试报告](../reports/automix.md)
- **`node tests/integration/automix-models.mjs <模型目录>`** 使用预先准备的四个文件验证实际模型推理与分阶段结果
- **`node tests/integration/automix-models.mjs <模型目录> 1`** 指定 DXGI 编号。用 `99 cpu` 替换编号可检查无效设备回退
- `node tests/e2e/output-transitions.mjs browser mix --network-fixture --unknown-duration --late-deck` 缺少时长的下一曲，额外延迟 210 毫秒启动
- **`node tests/live/automix.mjs NC KW KG QQ --matrix --replay`** 显式联网获取临时样本，计算组合并在 Electron 中按来源抽样回放。省略音源代码会尝试已接入的歌曲和节目源

[实测脚本](../../tests/live/automix.mjs)可通过 `LIGHTMUSIC_TEST_MIX_DIR` 指向已准备好的模型目录。未指定时只测内置分析。使用 `LIGHTMUSIC_TEST_BINARY` 指定 Windows 解包版可执行文件，`LIGHTMUSIC_TEST_PROVIDER` 可要求两侧均为指定后端，例如 `DirectML #0`。脚本会在退出时清理测试资料和缓存。线上曲库及可播放性会变化。

见[真实歌曲、DirectML 与打包回归](../reports/automix.md)。
