# Folia AI 移植与设备验证

[技术方案与操作路径](../planning/folia-ai.md) · [智能混音模型](../guides/automix.md) · [文档中心](../README.md)

环境为 Windows、Node.js 26、独立 Electron 资料目录和 NVIDIA GeForce RTX 5080 Laptop GPU。文本来自测试短句，音频为脚本合成的定时脉冲。文本模型服务及同步服务器使用本机回环响应，未向外部账号提交数据。

## 文本处理和配色

| 操作 | 实测结果 |
| --- | --- |
| 选择服务商 | 九个具名服务商共 15 个站点，逐项用固定响应核对请求地址、参数及正文解析。设置页另有自定义地址。切换站点清空密钥输入。求助预览只有通用引导和公开链接 |
| 模型分页与错误 | 三种协议均按各自的游标参数发出第二次请求。重复游标停止，忽略返回的外部链接。限流、推理没有正文及取消均无额外生成请求 |
| 分词 | 方向键移动，空格切换词界。用对话框测试替身选取临时路径，写出并重读 .fia。原文错误时拒绝保存，部分匹配须用户确认。重复行、斜杠、组合字符和逐字时间另由单测检查 |
| 主题 | 旧版单色响应仍可编辑。导入明暗双稿、切换外观、保存绑定后两套颜色均可回读。对比度不足拒绝自动应用，过滤非原文词与未知图标 |
| 同步和删除 | 主题压缩包保留配对。回环同步先确认读取，再确认覆盖或取消，验证上传不含关键词和图标。归档后确认删除会移除配对、绑定、收藏和最近记录 |
| OBS 与模组 | OBS 在配置生成层核对绑定颜色和默认回退。模组读取当前会话的副本，修改返回值不会改写宿主，旧快照切换后失效 |

[分词与设备单测](../../tests/unit/folia-ai-port.test.ts) · [回环同步](../../tests/unit/memory-sync.test.ts) · [删除](../../tests/unit/delete-theme.test.ts) · [Electron 编辑器](../../tests/e2e/folia-ai.mjs)

## 整曲推理和回退

[设备测试](../../tests/e2e/folia-analysis.mjs)把已安装的模型复制到临时目录，由应用执行完整性校验。每秒两个脉冲，每两秒第一个脉冲更强。音频中没有真人歌声，人声帧数只验证时间覆盖。

| 输入与路线 | 结果 |
| --- | --- |
| 未安装模型 | 默认关闭。暂停模型时等待，启用后提示缺少模型。关闭后移除会话结果 |
| 18 秒，禁用 GPU | CPU 拍点 36 个、强拍 9 个，MDX-Net 回退得到 180 帧人声包络，无鼓点数据。一次运行约 86 秒（同时运行单元测试） |
| 165 秒，CPU 拍点与 WebGPU 分轨 | 覆盖 0 至 165 秒，包括中段和尾段。拍点 330 个、强拍 83 个、鼓点 330 个、人声包络 1,650 帧。一次运行约 53 秒。每 500 毫秒采集整卡显存，起始 2,807 MiB、采样峰值 3,516 MiB，共 114 次读数。其他进程也占用显存，不能把差值视为应用独占峰值 |

旧逻辑直接使用强拍候选，同一长样本出现 266 个强拍。修复后仅在局部候选过密时复核相邻拍短时能量。三拍子、静音及稀疏候选有单独用例。

两个样本最初都多出一个普通拍点。末帧的中心落在音频结束时刻，已在模型结果和舞台快照两处排除终点。复测首拍均为 0 秒，末拍分别为 17.5 秒、164.5 秒。逐拍核对 0.5 秒间距的参考网格，未发现超出 100 毫秒容差的点、漏拍或重复拍。

## 复测

```sh
npm run typecheck
npm run lint -- --quiet
npm test -- --pool=forks --maxWorkers=3
npm run build
node tests/e2e/folia-ai.mjs
node tests/e2e/appearance.mjs --forms
node tests/e2e/folia-analysis.mjs
```

安装并校验 Beat This!、滤波器、HTDemucs、MDX-Net 后，将环境变量 `LIGHTMUSIC_TEST_MIX_DIR` 指向测试模型目录。依次运行 `node tests/e2e/folia-analysis.mjs --long` 和 `node tests/e2e/folia-analysis.mjs --cpu`。没有模型目录时脚本只验证缺模型路径。

## 未覆盖范围

- 未用真实计费模型或远程同步账号，未连接独立 OBS 客户端。模型权限、服务商参数兼容性和真实跨设备冲突仍需验证。
- 未用真实人声、多种曲风或不同显卡测准确率，未测显卡运行中丢失和持续高负载。关闭整曲分析可恢复原有频谱响应。
- 上述首轮只验证了整曲分析。后续播放链路、笔顺和原生运行库分别记录如下。

## 分轨调音台与笔顺复测

同一台 Windows 设备。使用 [Electron 分析脚本](../../tests/e2e/folia-analysis.mjs) 生成 44.1 kHz 脉冲和三行测试文字，独立资料目录内运行 [交互检查](../../tests/e2e/folia-inference.mjs)。应用测试时静音，不改变系统音量。检测了 Web Audio 中实际排程的缓冲和包络，未做外部扬声器听测。

| 检查项目 | 结果与局限 |
| --- | --- |
| 四路推理与交接 | 45 秒样本，在播放中打开调音台。初版一次测得约 8.8 秒后进入分轨。改为 44.1 kHz PCM WAV 直接读取、并行校验权重后，连续两次为 3.223 秒和 2.920 秒。准备期间保留原曲。检测到三组共 12 路已排程缓冲，第一组四路均有非零采样，同组开始时刻一致。前两组重叠 50 毫秒。单测逐帧核对原曲与四路求和的差值小于 0.000001，包含立体声、短尾和重叠部分 |
| 操作与异常 | 伴奏、人声独听、原曲、拖动、暂停恢复通过。测试在 Worker 入口暂扣下一块，界面回到原曲，释放后重新进入分轨。倍速时禁用，恢复原速后维持原曲。英文切换、键盘收起和 Esc 关闭通过。未验证物理拔插音频设备 |
| 设备不可用 | 初版无 GPU 时仍先解码和传输权重，曾在 12 秒检查点仍显示准备中。改为预检显卡，禁用 GPU 后显示分轨失败并保留原曲。初版启用 GPU 时也出现过 12 秒内尚未向 Worker 发送首块的情况，上述输入优化后复测通过。其他格式仍走通用解码器。首次耗时受设备负载影响 |
| 笔顺 | 从作者固定版本取未修改原文件用于本地技术验证，未加入源码和发布包。取消、重复选择同一文件和正确选择均按预期处理。full6、own2 先试写「十」，雾笺再收到 12 个测试字符的非空轨迹，共缓存 13 个字形。首批改为单个字形优先返回，后续最多四个。关闭后清空，禁用 GPU 时回退。未对照书法标准评价笔顺正确率 |
| 原生 MNN | 隔离进程入口和调用代码已构建。预检返回 `spawnSync cmake ENOENT`，本机未检出 MSVC、Windows SDK 和可用 WSL，未生成或签名原生库。没有 MNN 时，18 秒样本仍可通过 WebGPU 取得 36 个鼓点和 180 帧包络，禁用 GPU 后由 MDX-Net 得到 180 帧包络，均保留 36 个拍点和 9 个强拍。未报告 MNN 推理通过 |

复测时保留上面的模型目录环境变量，将 `LIGHTMUSIC_TEST_INK_DIR` 指向含有两份获授权的原版 `.bin` 文件的目录。按顺序执行以下命令。

```sh
npm test -- tests/unit/folia tests/unit/autoMix tests/unit/mixModels --pool=forks --maxWorkers=2
node tests/e2e/folia-analysis.mjs --mixer
node tests/e2e/folia-analysis.mjs --mixer --cpu
node tests/e2e/folia-analysis.mjs --ink
node tests/e2e/folia-analysis.mjs --ink --cpu
node scripts/folia-native.mjs --check
```

模型来源、原生构建前提和失败后恢复路径见[调音台、笔顺与原生推理](../planning/folia-ai.md#分轨调音台笔顺与原生推理)。

## 原生 MNN 与本地歌曲复测

Windows x64，2026-12-26。测试使用独立资料目录、静音 Electron 窗口及本机轻音已收录的歌曲。没有修改原音频、系统音量或个人设置。应用从 `96decd9` 的隔离快照加本轮补丁构建，排除了并行开发中的其他未提交改动。

### 构建和打包

- 通过签名校验的 [Visual Studio Build Tools 2022](https://learn.microsoft.com/en-us/visualstudio/install/workload-component-id-vs-build-tools?view=vs-2022) 安装 MSVC 14.44、Windows SDK 10.0.26100 和 CMake 3.31.6。生成器为 Visual Studio 17 2022，MSVC 编译器版本为 19.44.35230。GitHub 连接不稳，使用 [MNN 源码镜像](https://gitee.com/mirrors/MNN) 取得上游锁定提交 `d407447ed56c4121a11ccbd266dc184ca1ead0c2`，核对 Git 对象、应用 UTF-8 路径补丁后编译。未替换为预制 DLL。锁定版 MNN 在 MSVC 下有格式串、宏重定义和 INT8 路径的未初始化变量警告。当前两张图使用浮点推理，未验证 INT8 模型。
- 从 [Folia 官方发布](https://github.com/chthollyphile/folia-major/releases/tag/models-v1) 分段取得 Beat This!，复用本地 HTDemucs 和滤波器。按[目录清单](../../src/services/mixCatalog.ts)核对长度和 SHA-256。ABI 2 返回 `avx2+fma`。HTDemucs 输入 1×2×172032，输出 1×4×2×172032。Beat This! 输入 1500×128，两个输出各 1500 帧。两图均产生有限、非全零结果。
- 首轮同进程加载 DLL 后，Windows 拒绝清理临时目录，返回 `EPERM`。将[冒烟测试](../../scripts/folia-native-smoke.mjs)迁至独立进程。退出后可清理，重新构建和复用缓存都通过。
- 初版按默认压缩生成 NSIS。修复版使用 `--config.compression=store` 生成未签名的验证包，未执行覆盖安装。解开载荷，7-Zip 校验 1,228 个文件。解出的主程序、ASAR 和 DLL 分别与启动测试的文件一致。DLL 共 2,934,784 字节，文件摘要 SHA-256 为 `74511b51a015861cf580474db12b59b4c139914e6dd2734c0701824499393f81`。ASAR 中包含身份清单、运行绑定、MNN 许可证和子进程入口，不含权重。未签名、未发布，未在其他平台或全新 Windows 环境验证。
- 模型页在 690 × 490 窗口下检查了中英文、导入、重新校验、移除确认和 Esc 取消。自动化使用临时目录，HTDemucs 的回收站调用由测试拦截。单测覆盖两种节拍后端移除顺序、共用滤波器保留、已修改文件拒绝删除及下载地址切换。

### 实测分轨

实时调音台和后台 MNN 分开验证。前者使用硬件 WebGPU，后者禁用 GPU 且移除 ONNX 备选权重，以 `device=mnn`、`provider=MNN`、`status=ready` 为完整通过条件。每首歌静音检查调音台四路滑块、伴奏、人声独听、原曲、暂停恢复、拖动、缺块回退与恢复、倍速禁用、英文和键盘收起。前台测试从约 40 秒位置开始，整曲分析覆盖全部解码音频。

| 样本 | 实时首组四轨 RMS，鼓、贝斯、其他、人声 | 整曲拍点 / 强拍 | 鼓击 / 人声帧 |
| --- | --- | --- | --- |
| A · MP3，44.1 kHz，101.51 秒 | 0.000566 / 0.000310 / 0.233078 / 0.156168 | 191 / 48 | 0 / 1016 |
| B · MP3，44.1 kHz，180.14 秒 | 0.168815 / 0.071857 / 0.157168 / 0.000285 | 342 / 83 | 553 / 1801 |
| C · M4A，48 kHz，268.39 秒 | 0.451555 / 0.193571 / 0.120043 / 0.068929 | 570 / 143 | 1126 / 2684 |

- 三首实时分轨从请求到就绪分别为 6.397、6.030、8.466 秒，准备阶段继续原曲。各自观察到 12 个排程缓冲，同组开始时刻一致，相邻组交叠 50 毫秒。测试逐采样核对双声道，四轨单位增益求和与输入的最大绝对差约为 2.98 × 10⁻⁸。「其他」包含残差，重建准确度只能证明混音还原。没有独立母带分轨作为参考，未测 SDR、串音率或外放听感。
- 原生 HTDemucs 额外在五首本地歌曲各取 42 秒和 72 秒两处窗口。A 在两处的鼓轨 RMS 为 0.00080 和 0.00126，均无鼓击，和实时路径的弱鼓结果一致。首轮要求所有歌曲都有鼓击的假设不适用于此样本。针对 A 明确校验鼓击列表为空，其他有鼓样本仍要求实际检出鼓击。B 在两处人声 RMS 从 0.00031 变为 0.09001。C 两处分别有 5 和 12 个鼓击。另外两首 MP3 分别检出 13 / 12 和 13 / 11 个鼓击。仅输出聚合指标。
- C 首次整曲测试只返回拍点，分轨子进程持续工作却撞到原先的单次 120 秒时限。现在每个音频窗口都上报偏移和摘要，按顺序校验后累计。任何窗口超过 30 秒无进展会停止，全曲仍限 300 秒。复测耗时 174.203 秒，尾帧与 268.346 秒的实际解码长度相符。低速设备或更长音频仍可能回退。工作线程仅在隔离进程内优先使用高性能核心，最多 4 线程。
- A 的最终原生复测耗时 95.219 秒。B 与完整测试及回退测试并发时，300 秒总时限生效，本次未得到完整结果。停止并行测试后，同一包、同一模型、同一文件及相同时限下用时 127.796 秒，得到 1,801 帧包络。高负载下的完成时间没有保证。
- 最终包禁用 GPU，测试资料只放 MNN 所需的两份权重和滤波器。18 秒等间隔脉冲得到 36 个拍点、9 个强拍、36 个鼓击和 180 帧包络，首尾拍点为 0 和 17.5 秒。单独运行耗时 19.494 秒。
- 将两份原生模型替换成等长的全零文件，仅修改测试副本。校验拒绝后，原有 CPU 拍点和 MDX-Net 仍输出 36 个拍点、9 个强拍、180 帧包络，没有误报原生分轨或鼓点。
- 139 项 Folia 和混音定向测试、类型检查与 lint 通过。打包快照的完整套件通过 3,893 项，跳过 15 项。共享开发目录首次全量测试中，喜马拉雅会话用例收到游客数据。并行开发更新后，该文件单独复跑 30 项均通过。本轮未修改喜马拉雅代码。

### 复测步骤

准备 [Folia 的两份模型](https://github.com/chthollyphile/folia-major/releases/tag/models-v1) 与智能混音的滤波器。回退测试另需 `beat_this.onnx` 和 `UVR-MDX-NET-Voc_FT.onnx`。在 PowerShell 将 `LIGHTMUSIC_TEST_MIX_DIR` 指向模型目录，然后按以下顺序执行。打包前需按[开发说明](../development.md)准备 Windows 媒体组件。

```powershell
$env:LIGHTMUSIC_BUILD_MNN = '1'
npm run build
node scripts/folia-native.mjs --check
node tests/e2e/folia-analysis.mjs --mnn
node node_modules/electron-builder/cli.js --win nsis --x64 --publish never
node tests/integration/folia-native-package.mjs dist/win-unpacked/resources
$env:LIGHTMUSIC_TEST_EXE = (Resolve-Path dist/win-unpacked/LightMusic.exe).Path
node tests/e2e/automix-neural.mjs --mnn
node tests/e2e/folia-analysis.mjs --mnn
node tests/e2e/folia-analysis.mjs --cpu --corrupt-models
```

设置 `LIGHTMUSIC_TEST_SONG` 为已获授权的本地歌曲路径，选取 80 秒以上、有鼓击和人声的歌曲，再运行 `node tests/e2e/folia-analysis.mjs --mnn` 和 `node tests/e2e/folia-analysis.mjs --mixer`。对已独立确认整曲没有可判定鼓击的对照样本使用 `--mnn --no-drum-hits`，此用例要求鼓击列表严格为空。测试结束后清除测试使用的环境变量。测试只在临时目录创建测试资料和模型副本。
