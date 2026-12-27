# ViPER4Android FX 预设转换对照与信号验证

[使用入口](../guides/playback.md#viper-风格) · [信号链](../architecture/media-implementation.md) · [九条路径实测](viper-parity.md)

对照范围为 ViPER’s Audio 早期 Android 4.x–5.x 控制面板的[耳机专家模式](https://github.com/vipersaudio/viper4android_fx/blob/4a48d8a4ce24aefd2444c3f1e65a2ad498012968/android_4.x-5.x/res/xml/headset_preferences_l2.xml)和[扬声器专家模式](https://github.com/vipersaudio/viper4android_fx/blob/4a48d8a4ce24aefd2444c3f1e65a2ad498012968/android_4.x-5.x/res/xml/speaker_preferences_l2.xml)。同一版本的蓝牙、USB 和耳机使用相同的专家设置清单。[选项表](https://github.com/vipersaudio/viper4android_fx/blob/4a48d8a4ce24aefd2444c3f1e65a2ad498012968/android_4.x-5.x/res/values/arrays.xml)提供档位、曲线和模型数值，[控制服务](https://github.com/vipersaudio/viper4android_fx/blob/4a48d8a4ce24aefd2444c3f1e65a2ad498012968/android_4.x-5.x/src/com/vipercn/viper4android_v2/service/ViPER4AndroidService.java)说明每个参数的传递方式。这些资料能核对操作与输入值，不能证明驱动内部的传递函数或主观听感相同。

## 原版预设逐项对照

[转换器](../../src/renderer/src/audio/v4aProfile.ts)读取旧式 [PRF](https://github.com/vipersaudio/viper4android_fx/blob/4a48d8a4ce24aefd2444c3f1e65a2ad498012968/android_4.x-5.x/src/com/vipercn/viper4android_v2/activity/Utils.java) 和[单设备 XML](https://github.com/vipersaudio/viper4android_fx/blob/4a48d8a4ce24aefd2444c3f1e65a2ad498012968/android_4.x-5.x/src/com/vipercn/viper4android_v2/activity/ViPER4Android.java)。下表列出原版参数如何进入轻音。与[九条路径实测](viper-parity.md)分开记录，便于区分输入格式兼容性与播放链验证。

| 原版项目 | 转换方式 |
| --- | --- |
| 总开关与输出设备 | 单次读取耳机、蓝牙、USB 或扬声器配置。保留原文件的增强开关，缺省时按开启预览<br>**仍有的差异**　不切换物理设备，不改音效总开关。[按输出自动切换](../guides/playback.md#设备切换与-v4a-导出)只影响轻音，不启用系统级强制处理 |
| Playback Gain Control | 三档强度映射到 25%、50%、100%。输出比例换算为 dB 后以 −16 dBFS 为基准确定本地目标<br>**仍有的差异**　目标采用 RMS 模型，最大 10 倍 |
| ViPER-DDC | 检测启用标志，提示手动核对耳机<br>**仍有的差异**　本机 DDC 保持原选择，不读取手机 VDC 路径 |
| Spectrum Extension | 原版 0.1–1.0 对应 10%–100%，以 7.6 kHz 为参考做高通<br>**仍有的差异**　泛音生成与醇氧+的叠加强度由轻音控制 |
| FIREqualizer | 读取十段增益和自定义曲线。按[原版预览](https://github.com/vipersaudio/viper4android_fx/blob/4a48d8a4ce24aefd2444c3f1e65a2ad498012968/android_4.x-5.x/src/com/vipercn/viper4android_v2/preference/EqualizerSurface.java)采用首段增益和九个相邻增益差<br>**仍有的差异**　按实际采样率计算高架滤波器。未验证原驱动相位和时延 |
| Convolver | 保留启用时的跨声道百分比，清除当前脉冲引用<br>**仍有的差异**　需从本机样本库重新选择。支持的格式见[卷积器说明](../guides/playback.md#viper-风格) |
| Field Surround | 原九对参数映射到 20%–100%，中央声像比例换算为 dB<br>**仍有的差异**　宽度与纵深联动，增加 2.3 和 8.1 毫秒的侧向反射。时刻和权重为本地模型 |
| Differential Surround | 延迟值除以 100 得到毫秒数<br>**仍有的差异**　原版开关开启时取 50% 强度 |
| Headphone Surround+ | 五级空间依次映射为近场、录音室、舞台、大厅和影院<br>**仍有的差异**　耳间延迟、串音与反射为近似模型 |
| Reverberation | 面积和宽度分别映射到 11 档，保留阻尼及干湿比例<br>**仍有的差异**　左右声道各经两级全通扩散，再由四条反馈延迟线生成尾音。未校准原驱动的反射密度 |
| Dynamic System | 按完整六元组匹配 19 组设备模型，保留动态低音百分比<br>**仍有的差异**　分频、时间和权重是本地解释。动态低音为零时旁路此级 |
| 6N1J Tube | 原开关开启时映射到 50% 暖色<br>**仍有的差异**　用非对称软饱和模拟，未校准到实体电子管 |
| ViPER Bass | 自然、醇低音+、低音炮按模式索引映射，增益按面板分贝表换算。可保留 66 和 78 Hz<br>**仍有的差异**　低音炮模式只对增加的谐振分量做动态衰减，避免持续低音压低其他频段 |
| ViPER Clarity | 自然、醇氧+、XHiFi 按模式索引映射，增益按面板分贝表换算<br>**仍有的差异**　XHiFi 联动双声道检测。零增益时不提升细节 |
| Cure System | 三档馈送对应 30%、60%、100%<br>**仍有的差异**　只调整声像，未验证原版滤波参数 |
| Speaker Optimization | 扬声器文件按开关选择小音箱调音，暂停耳机环绕及交叉馈送<br>**仍有的差异**　低频截止和高频柔化使用本地默认值 |
| 输出、平衡、限幅 | 输出与限幅的百分比换算为幅度 dB，平衡保留左右方向<br>**仍有的差异**　共用双声道样本峰值保护，未对重建后的真峰值作保证 |

载入会替换 ViPER 增强参数，未启用项目回到旁路状态。原版全局配置、额外分支的 FET 和复古功放参数不参与转换。导入时保留原文件。建议在离开导入页前试听，或先把原有调整保存为轻音预设。

## 输出绑定和导出边界

- [设备配置](../../src/main/preferences/deviceEffects.ts)使用输出标识保存快照。渲染端[监听输出变化](../../src/renderer/src/audio/deviceRoute.ts)，只在同一次枚举内用分组标识匹配系统默认设备。显式 WASAPI 端点使用 Windows 标识。多个候选或无法确认时不根据名称猜测。主进程核对当前输出和回退状态，丢弃过期回报。
- [导出器](../../src/shared/v4aExport.ts)使用早期控制面板的键名和档位。原版按名称载入目录时会依次打开蓝牙、耳机、扬声器和 USB 四个 XML，因此[完整导出](../../src/main/preferences/v4aFolder.ts)保留四份文件。三种耳机类输出共用当前参数。只想更新某一路可导出单份 XML。旧式 PRF 使用 UTF-8，第一条有效记录为预设名称，其他记录为带类型的键值对。
- 导出会舍入到可表示的档位。场宽最低 20%，中央增益不能为负，低音中心频率最高 100 Hz。电子管和差分环绕在原版由开关启用，重新导入按 50% 强度还原。DDC 仅传原版型号编号，导入轻音时仍需手动核对。卷积开关在导出时关闭，避免载入其他设备的路径。
- [往返测试](../../tests/unit/v4a-profile.test.ts)覆盖四类目标的 XML 和 PRF。桌面测试用模拟端点切换、保存与重启，核对完整目录、同名保护、取消和单文件内容。另将 `LIGHTMUSIC_V4A_RES` 指向上述版本的 `android_4.x-5.x/res` 目录，可直接对照专家面板与 `arrays.xml`。六种内置音色和两组边界参数分别导出四类 XML，覆盖 47 个键名和 27 项枚举。尚未在 Android 真机上验证原版载入。

## 数字信号验证

使用 [AudioWorklet 实现](../../src/renderer/src/audio/signal.js)离线处理 0.2 秒合成正弦信号，取后 0.1 秒整周期做单频幅度测量。每次只开启目标效果，输出增益为 0 dB。表中混叠值为指定折叠频点的幅度相对输入基频幅度的分贝数，数值越负，该分量越弱。它不代表整个频带的失真率。

| 测试条件 | 调整前 | 调整后 |
| --- | ---: | ---: |
| 48 kHz，十段均为 +6 dB，输入 1 kHz | +8.80 dB | +6.00 dB |
| 44.1 kHz，电子管 100%，输入 14 kHz，检测 16.1 kHz | −24.67 dB | −51.56 dB |
| 48 kHz，电子管 100%，输入 14 kHz，检测 20 kHz | −24.67 dB | −84.40 dB |
| 48 kHz，复古功放 100%，输入 13 kHz，检测 9 kHz | −45.85 dB | −64.31 dB |
| 48 kHz，频谱扩展 100%，输入 7.8 kHz，检测 16.8 kHz | −45.68 dB | −78.46 dB |

均衡测试输入峰值为 0.1，电子管和功放为 0.6，频谱扩展为 0.5。标准采样率下只对非线性支路进行两倍过采样。测量对比的是轻音本轮调整前后，未采集原版驱动输出。

### 调参和电平变化

以下对照关闭「原版响应校准」，用同一套工作线程代码分别在 44.1 和 48 kHz 处理双声道合成输入。两种采样率的结果在表中精度下一致。测量值仅用于回归。

| 条件 | 调整前 | 调整后 |
| --- | ---: | ---: |
| 房间面积第 8 档、阻尼 22%、干声 0，输入幅度 0.4 的单个脉冲。第 8192 帧将湿声从 80% 降至 40%，从第 12544 帧起计算相对恒定湿声的左声道尾音能量 | 接近零 | 25% |
| 回放增益 100%、上限 6 倍、目标 −18 dBFS。持续 1 秒的 0.025 电平升至 0.35，30 毫秒后测量输出幅度 | 0.197 | 0.133 |
| 以上测试再输入 1 秒的 0.025 电平后降至 0.0002，150 毫秒后测量增益 | 5.41 倍 | 1.00 倍 |

同一房间保留延迟线和扩散器状态，干湿、阻尼等参数用 20 毫秒平滑过渡。房间几何改变时仍在两个房间间交叉淡化。自动增益同时检测 8 毫秒和 75 毫秒的双声道均方值，短时检测器负责强音起始和静段回落。开启「原版响应校准」后，目标电平与时间常数不同。同一输入下，强音进入 30 毫秒后幅度为 0.239，静段增益仍回到 1 倍，湿声减半后尾音能量仍为 25%。

运行 `npm test -- tests/unit/device-effects.test.ts tests/unit/viper.test.ts tests/unit/v4a-profile.test.ts tests/unit/ddc.test.ts` 复查信号边界与预设转换。运行 `npm run test:sound` 在独立资料目录用双频样本检查实际播放器、频谱、导入与撤销、导出和设备配置。运行 `npm run test:output-devices` 在模拟插拔时检查播放会话、断连回退和恢复。设备库完整性测试需另行指定已校验的 `LIGHTMUSIC_DDC_DB`。本次测试在 Windows 上打开系统共享、WASAPI 共享与独占输出，模拟设备插拔及输出失败，向 WASAPI 发送前清零样本。实体插拔、耳机听感和原驱动响度匹配盲测仍需单独验证。
