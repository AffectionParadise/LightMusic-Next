# Folia 动效在 macOS 的 GPU 验证

2026-12-26 · Electron 45.7.0 · Folia v0.8.4

## 结果和适用范围

在两代 macOS 的 Apple Silicon 执行机上，播放器默认启用 ANGLE Metal。系统和 Electron 均以 arm64 运行，未使用 Rosetta。系统枚举和 WebGL2 报告的设备均为 Apple Paravirtual device。验证覆盖虚拟化的 Metal 加速路径，未测具体型号的裸机、外接显示器、长时间负载或帧率上限。

[首次全量检查](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/51944808155)中，[macOS 15.8.3](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/51944808155/job/160603255443) 和 [macOS 26.7.3](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/51944808155/job/160603255031) 的 arm64 作业各通过 57 组。两台 Intel 虚拟机在创建上下文时返回 `BindToCurrentSequence failed`，因此该轮工作流总状态为失败。系统能枚举 Metal 设备不足以判断 Electron 能否使用它。

[修复后复测](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/51946199368)基于上一轮界面测试快照，加入本次改动。各项均使用完整播放器和临时资料目录。Windows 另在本地主分支快照上验证。

| 系统与架构 | 渲染环境 | 结果 |
| --- | --- | --- |
| [macOS 26.7.3 arm64](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/51946199368/job/160607635980) | ANGLE Metal | 57/57，28 组 WebGL2，无 GPU 进程退出 |
| [macOS 15.8.3 arm64](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/51946199368/job/160607635962) | ANGLE Metal | 57/57，28 组 WebGL2，无 GPU 进程退出 |
| [macOS 26.7.3 Intel](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/51947801696/job/160612607487) | WebGL2 不可用 | 单独复测 14/14 项降级检查 |
| [macOS 15.8.3 Intel](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/51946199368/job/160607636025) | WebGL2 不可用 | 14/14 项降级检查 |
| Windows x64 | NVIDIA GeForce RTX 5080 Laptop GPU，D3D11 | 57/57，28 组 WebGL2。关闭硬件及软件光栅化后，14/14 项降级检查 |

[原 macOS 26 Intel 作业](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/51946199368/job/160607635704)长时间停在构建步骤，无法从该步判断具体原因。补测只调整工作流，把依赖安装、Electron 准备和构建分开，使用相同的播放器代码与断言。表中 Intel 的通过项均为无 WebGL2 时的兼容验证，无法据此推断 Intel 物理显卡的硬件渲染结果。

Windows 播放测试在同一会话内切换镜台、莫奈、落日公路和镜台，核对歌词正文、播放时钟、原样式偏好及舞台连接。恢复 GPU 并使用同一份测试资料重启，镜台重新显示自己的画布。

## 哪些样式使用了 WebGL2

下表按默认参数和内置示例的实际绘制分类。两台 Apple Silicon 执行机复测均有 28 组提交 WebGL2 绘制。其余 29 组中，18 组在被测文档中检测到 canvas 元素，11 组未直接检测到画布。部分效果混用多种技术。未观察到 WebGL2 绘制的样式仍可能通过 GPU 合成。

| 本轮绘制路径 | 样式 |
| --- | --- |
| WebGL2，失去支持时临时使用云阶（12） | 镜台、52Hz、烟雨江南、落日公路、波普网点、体素街机、隧道远光、黑色电影、非欧传送门、水底教室、末日高架、字潮 |
| WebGL2，保留样式自带的兼容路径（16） | 调谐、商籁、凝彩、绘光、花火、町景、雾笺、隐喻、时计、积木字墙、雷暴云砧、运动路径、星轨跟拍、提示词、文闪、花笺 |
| 其他绘制路径（29） | 流光、心象、云阶、浮名、倾诉、回环、莫奈、群唱、IronTime、粒子歌词、星际歌词、余烬、CSS 立方体、电蚀刻痕、霜花结晶、生物荧光、纸页快闪、代码编辑器、立体掉落、动感波光、巨幕、已发送、房间、文字 PV、星潮·银河、活字印刷、甜甜歌词、黑胶唱片、跳一跳 |

## 发现的问题和处理

缺少 WebGL2 时，「镜台」和「字潮」可能整屏空白，部分三维样式仍显示计时器、背景或下一句，当前歌词却消失。「波普网点」只显示渲染器报错，「52Hz」的前景与背景接近同色。因此只检查文档加载、画布尺寸或像素变化会漏报。

[舞台选择逻辑](../../src/folia/graphics.ts)在进入受影响样式时创建一个 1×1 探测画布，随即释放上下文。创建失败时由「云阶」显示当前行。歌词样式预览会说明降级原因。参数面板、原样式偏好和播放时钟保持不变。恢复图形设备后，重新进入该样式或重启播放器即可重新检测。应用未强制启用软件渲染，也没有改动系统驱动限制。

## 如何复测

在仓库根目录完成 `npm ci`、`node scripts/runtime.mjs` 和 `npm run build`。使用独立的临时曲库，测试不会下载歌曲或读取个人曲库。

| 命令 | 验证内容 |
| --- | --- |
| `node tests/e2e/folia-gpu.mjs --hardware` | 必须识别到硬件加速。打开完整播放器的「歌词选项 → 歌词样式」，逐组检查全部 57 个预览 |
| `node tests/e2e/folia-gpu.mjs --allow-fallback` | 有 WebGL2 时运行全量预览。无 WebGL2 时只检查 12 组替代显示，以及云阶、粒子歌词两组对照 |
| `node tests/e2e/folia-gpu.mjs --no-webgl` | 在测试进程关闭 GPU 和软件光栅化，强制复现 14 项降级用例 |
| `node tests/e2e/folia-gpu-switch.mjs` | 在支持 WebGL2 的设备上，用静音合成信号验证播放中切换、偏好持久化和恢复硬件后重启 |

[设备与绘制探针](../../tests/helpers/folia-gpu.mjs)结合设备名称、渲染器、WebGL 与合成状态和像素读回识别后端。软件渲染单独标记。[预览测试](../../tests/e2e/folia-gpu.mjs)核对提交到舞台的样式，观察主文档和内嵌文档中的实际绘制、链接失败、上下文丢失及 GPU 进程退出。每组截取多帧预览，避开播放控件和圆角边缘。按 160 × 96 缩放，比对相邻帧，至少 20 个像素的 RGB 通道绝对差之和达到 24。28 组 WebGL2 样式还必须各自提交绘制。临时替代时额外检查提示与歌词正文。

[工作流](../../.github/workflows/player-ui.yml)可通过 `folia` 输入或测试分支提交正文中的 `[folia-gpu]` 启动。结果写入 `.scratch/runs/folia-gpu/` 下对应的硬件、软件或降级目录。每个作业提供逐组报告及内置示例截图，保留 7 天。自动检测可发现静止、空白和渲染路径异常，无法替代逐帧美术审看。
