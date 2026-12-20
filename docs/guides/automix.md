# 智能混音 AutoMix

在「设置 → 播放控制 → 输出与衔接 → 歌曲衔接」选择「智能混音」。也可在命令面板搜索 AutoMix。原有偏好保持不变。选择「普通」「无缝」或「交叉淡化」即可离开智能混音。

## 使用建议

- 将两首可播放的歌曲加入队列，正常速度播放第一首。状态卡显示本曲混出起点、下一曲起点、计划重叠时长、可用 BPM 和启用的模型结果。起点使用各自的媒体时间，变速时实际经过的秒数会稍有不同。播放引擎中的最近一次衔接显示实际采用的方式。
- 「自然」优先短衔接，「均衡」兼顾节奏和乐句，「DJ」更偏好对拍。「最长重叠」限制候选乐句，「回退淡化」控制分析不可用时的常规交叉淡化。缓冲不足会缩短淡化。
- 默认保留下一首前奏。开启「允许跳过部分前奏」后，允许从靠前的小节进入。希望完整听完现场专辑时，可以开启「同专辑连续播放」。同专辑两曲边界静音合计小于 0.4 秒时会优先无缝接续。
- 「保持音调对拍」允许在限定幅度内调速。开启「平滑过渡到下一曲速度」后，足够长的衔接会同时改变两路速度。短过渡会在下一曲中逐渐恢复速度。
- 人声避让参考当前歌词、下一曲已有歌词与可选的人声分析。副歌保护使用已有的副歌和高潮标记，标记缺失时无法保证唱段完整。声音过于拥挤时可关闭「延迟与混响尾音」或减少重叠时长。
- 交接中点更新曲目和进度。拖动进度、暂停、切换模式或换歌会退出当前混音。移除或替换尚未接管播放的队列项会取消旧计划。

## 可选本地模型

内置算法无需额外下载。开启需要的模型后，选择 Hugging Face 或 HF-Mirror 获取文件，下载中可取消。也可点击「模型目录」，将文件放在打开的 AutoMix 目录下，再重新开启对应选项。只读取固定名称、大小和 SHA-256 均符合[目录清单](../../src/services/mixCatalog.ts)的文件。已有异常文件不会被覆盖。

| 选项 | 文件及来源 | 用途 |
| --- | --- | --- |
| Beat This! | [beat_this.onnx 和 mel-filterbank.bin](https://huggingface.co/musetric/beat-this-onnx/tree/main) | 辅助节拍和小节线识别 |
| S-KEY | [skey.onnx](https://huggingface.co/aaatmy/skey-onnx/tree/main) | 调性匹配 |
| MDX-Net | [UVR-MDX-NET-Voc_FT.onnx](https://huggingface.co/Blane187/all_public_uvr_models/tree/main) | 估算交接附近的人声活动，CPU、内存消耗最高 |

模型在本地工作线程通过 ONNX Runtime Web 的 WASM 后端执行。每曲默认使用 1 个线程，可设置 1 至 8 个，受可用 CPU 限制。「暂停模型推理」会保留已经选择的模型。可切换本地模型目录，原文件保留在原处。模型文件独立获取，未打入安装包。下载时只请求模型，不上传音频。内置结果先发布，已启用且及时完成的模型可以更新方案。临近混出点会锁定计划。MDX-Net 只分析所需一端的约 21 秒，超过 8 分钟的曲目跳过这一步。缺少文件、校验失败或计算超时可继续使用内置分析。低功耗设备建议先用内置算法。

## 可用范围与回退

| 条件 | 处理方式 |
| --- | --- |
| 本地音频或完整磁盘缓存 | 读取已验证的普通文件，最多 128 MiB。分析 12 至 900 秒的录音，忽略时长明显不匹配的样本 |
| 在线普通文件 | 复用本次播放或预读的完整响应。未写入缓存时只接收长度已知、完整且不超过 32 MiB 的响应。不会为了分析额外请求整首歌 |
| 未取得完整音频、分段流、非常速播放或分析晚到 | 按两路解码及缓冲情况尝试常规交叉淡化。缓冲不足时可缩短或在自然结束后切歌 |
| 视频、直播、练习循环、定点停止或缺少下一曲 | 遵循原播放规则，跳过智能重叠 |
| 旧版 Java 偏好导出 | Java 没有对应模式，导出为交叉淡化。当前应用内的选项保留 |

## 实现与验证

参考 [HyPlayer Nightday 的规划器](https://github.com/HyPlayer/HyPlayer/tree/4705590c460b1074e8409f4f5db64cd087246123/HyPlayer/Features/Playback/AutoMix) 和[过渡控制器](https://github.com/HyPlayer/HyPlayer/blob/4705590c460b1074e8409f4f5db64cd087246123/HyPlayer/Features/Playback/Transitions/AutoMixTransition.cs)，按 Electron 的双播放器架构实现。平台差异包括 Chromium 保调变速、媒体时钟校准、Web Audio 滤波与尾音、进程内分析缓存和 CPU 推理。未引入 WinUI、Windows 专用 GPU 执行器、Signalsmith 或独立 PCM 副本的波形对齐。不同设备、录音和负载下的输出不会逐样本相同。

1. [音频分析](../../src/core/mixAnalysis.ts)计算首尾起音、四拍网格、调性、分段能量和变化点。[本地推理](../../src/services/mixModels.ts)分阶段更新特征。
2. [方案选择](../../src/core/autoMix.ts)对专辑无缝、节拍同步、整小节滤波、短拍滤波、自然收尾、混响收尾和交叉淡化打分。考虑半速与倍速关系、速度稳定性、调性、人声、截断、段落变化和上一方案。
3. [队列协调](../../src/main/playback/autoMix.ts)按会话和下一队列项隔离任务。[实际播放](../../src/renderer/src/audio/smartBlend.ts)使用同一对解码器，经过低频交接、响度补偿、软限幅和既有音效链送至系统共享或 WASAPI。接管时复用正在发声的播放器，避免重新解码。
4. 运行 `npm run build` 后执行下表命令。样本为脚本生成的节拍和正弦波，网络用例使用隔离的模拟响应。它们能验证衔接时序和输出，无法代替不同音乐类型的主观试听。

| 命令 | 验证点 |
| --- | --- |
| `npm test -- tests/unit/autoMix.test.ts` | 速度、调性、保护规则、模型频谱与偏好 |
| `node tests/e2e/output-transitions.mjs browser mix` | 双频 PCM、进度、拖动、专辑无缝、变速回退 |
| `node tests/e2e/output-transitions.mjs browser mix --network-fixture` | 关闭磁盘缓存后的在线响应复用 |
| `node tests/e2e/output-transitions.mjs shared mix` 和 `node tests/e2e/output-transitions.mjs exclusive mix` | Windows 两种 WASAPI 模式的混合 PCM 与输出连续性。测试在送入设备前静音 |
| `node tests/e2e/playback-controls.mjs` | 中英文设置、选项联动、窄窗口与旧模式 |
| `node tests/integration/automix-models.mjs <模型目录>` | 使用预先准备的四个文件验证实际模型推理与分阶段结果 |
