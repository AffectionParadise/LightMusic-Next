import type { HelpSection } from './keys'

export const viperHelp = {
  viperEq: [
    '独立十段均衡，可与主均衡器同时工作。重复提升同一频段可能使限幅频繁介入。',
    'An independent ten-band EQ. Boosting the same band in both equalizers can trigger limiting.'
  ],
  viperBands: [
    '31 Hz 至 16 kHz 的十段增益。相邻频段之间平滑过渡。所有频段设为同一数值时，只改变整体电平。',
    'Ten levels from 31 Hz to 16 kHz with smooth transitions. A uniform curve changes only the overall level.'
  ],
  viperBalance: [
    '衰减对侧声道。中间位置保持两侧电平，单声道时暂停。',
    'Attenuates the opposite channel. Center leaves both sides unchanged. Inactive in mono.'
  ],
  viperSpeaker: [
    '为小音箱衰减极低频并柔化高频。耳机虚拟空间与交叉馈送会暂时旁路。',
    'Roll off deep bass and soften treble for small speakers. Headphone room and crossfeed pause while enabled.'
  ],
  viperSpeakerLow: [
    '衰减低于此频率的信号，减少小音箱的低频负担。',
    'Reduce energy below this cutoff on small speakers.'
  ],
  viperSpeakerHigh: [
    '从此频率起轻微衰减高频，缓和尖锐感。',
    'Start a gentle treble cut at this frequency.'
  ],
  viperIrCross: [
    '将卷积湿声送到对侧。原版响应校准会保留本侧音量，叠加时请留出余量。关闭校准后，50% 会混为单声道。单声道输出时暂停此调节。',
    'Send wet audio to the opposite ear. Calibration keeps the direct return, so allow headroom. Without calibration 50% blends to mono. Inactive in mono.'
  ],
  viperVerb: [
    '校准模式按原版生成立体声混响。与主混响或回声同时开启时自动预留峰值余量。大房间建议先减小湿声。',
    'Calibrated stereo reverb reserves peak headroom when layered with main reverb or echo. Start with less wet signal in large rooms.'
  ],
  viperArea: [
    '在校准模式下，面积越大，反射声衰减越慢。原有调音还会改变反射时间。',
    'With calibration, larger rooms decay more slowly. Legacy tuning also changes reflection timing.'
  ],
  viperRoomWidth: [
    '校准模式下，宽度控制两侧反射声的分离程度。设为零时两侧湿声相同。',
    'With calibration, width sets the separation between reflected channels. At zero both wet channels match.'
  ],
  viperDamping: [
    '让高频在连续反射中衰减。值越大，尾音越柔和。',
    'Absorb more high frequencies on each reflection for a darker tail.'
  ],
  viperReverbWet: [
    '调整反射声电平，与卷积器湿声独立。',
    'Set the level of room reflections independently of the convolver.'
  ],
  viperDry: [
    '校准模式下 50% 为单位增益，100% 可增加约 6 dB。干湿声同时为零会静音。',
    'With reference tuning, 50% gives unity gain and 100% adds about 6 dB. Setting dry and wet to zero mutes this stage.'
  ],
  viperKnee: [
    '压缩门限附近的过渡宽度。零为硬拐点，宽拐点让压缩逐渐介入。',
    'Width around the threshold. Zero gives a hard knee, higher values ease into compression.'
  ],
  viperKneeGain: [
    '增加门限附近的增益迟滞，减轻电平反复越过门限时的波动。',
    'Add gain hysteresis near the knee to reduce chatter at the threshold.'
  ],
  viperMakeup: [
    '在 FET 压缩后补偿电平，默认不补偿。过高可能再次触发限幅。',
    'Output compensation following FET compression. Excessive gain can trigger the final limiter.'
  ],
  viperCrest: [
    '选择允许峰值高于平均电平的幅度。零保留峰值检测，较大值保留更多短促起音。',
    'Allow peaks above the average level. Zero uses peak detection. Higher settings let short attacks through.'
  ],
  viperAdapt: [
    '根据信号持续时间自动延长恢复，减轻连续重拍带来的抽吸感。零使用固定恢复时间。',
    'Extend release on sustained passages. Zero keeps the selected release time fixed.'
  ],
  viperAutoAttack: [
    '根据峰均比调整启动时间。短促起音会保留更多冲击力。',
    'Vary attack with crest factor to preserve transient impact.'
  ],
  viperAutoRelease: [
    '信号回落后加快恢复，持续强音时放缓，减少电平晃动。',
    'Release faster after short sounds and slower during sustained peaks.'
  ],
  viperAutoKnee: [
    '根据压缩比自动设置拐点宽度，关闭后恢复手动值。',
    'Derive knee width from compression ratio. Turn off to restore the manual width.'
  ],
  viperAutoGain: [
    '按门限和压缩比计算补偿，自动补偿最多 6 dB。开启自动增益时不额外自动补偿。',
    'Estimate make-up gain from threshold and ratio, up to 6 dB. Automatic gain control takes priority.'
  ],
  viperLatency: [
    '默认保持低延迟。开启后对齐原版实测主峰，并重建录音室的前置响应。虚拟耳机约增加 80 至 100 毫秒，播放时钟会相应补偿。',
    'Off by default. Align the measured main peak and restore Studio’s pre-peak response. Headphone modes add about 80–100 ms with clock compensation.'
  ],
  viperReference: [
    '根据 ViPER4Android 2.3.4.0 的输出调整频响、动态和空间处理。保留低延迟和峰值保护。关闭后使用原有调音，切换前建议先调低音量。',
    'Tune the response, dynamics and space against ViPER4Android 2.3.4.0. Low latency and peak protection remain active. Turn off for the previous tuning. Reduce volume before switching.'
  ],
  viperEnabled: [
    '只开关本页增强，保留参数，便于对比。快速方案会开启本页，音效总开关仍优先。轻音独立调音，无需安装 ViPER 驱动。',
    'Bypass this stage to compare without losing adjustments. Quick profiles enable this stage only. The effects master switch remains in control. An independent implementation with no driver.'
  ],
  viperBassMode: [
    '自然提升整体低频，醇低音+结合基频和泛音。低音炮突出深低音，持续强音时收回部分增强。鼓点强调中心频率，谐波适合小扬声器。',
    'Natural lifts the bass shelf. Pure Bass+ blends fundamentals and overtones. Sub eases its boost on sustained loud bass. Punch emphasizes the center. Harmonic suits small speakers.'
  ],
  viperBassHz: [
    '自然、醇低音+和谐波以此划分低频。鼓点以此为中心，低音炮的峰值位于它下方。越低越突出深低音。',
    'Sets the shelf cutoff for Natural, Pure+ and Harmonic. Punch peaks here and Sub peaks below it. Lower settings favor deeper bass.'
  ],
  viperBass: [
    '从小幅提升开始。谐波模式还会随强度增加泛音。出现轰鸣或失真时，请降低强度或增加输出衰减。',
    'Start with a small boost. Harmonic mode also increases overtones. Reduce the amount or trim the output if the bass sounds boomy or distorted.'
  ],
  viperClarityMode: [
    '自然提亮中高频，醇氧+增加高频泛音，XHiFi 在高频较弱时突出细节。人声强调咬字，空气感提升高频。',
    'Natural adds presence. OZone+ adds upper harmonics. XHiFi emphasizes quiet details. Vocal brings out articulation and Air lifts the top end.'
  ],
  viperClarity: [
    '调整选定频段的提升量。若齿音、底噪或镲片过于突出，可降低强度。',
    'Boosts the selected band. Reduce it if sibilance, hiss or cymbals become distracting.'
  ],
  viperTube: [
    '原版响应校准下，50% 对应实测近乎透明的标准档。超过 50% 可逐步增加本地软饱和。调到零关闭。',
    'With calibration on, 50% matches the nearly transparent driver setting. Increase above 50% to add local soft saturation. Zero disables it.'
  ],
  viperSurround: [
    '校准模式下 50% 对应原版右声道延时，更高时额外扩展声场。关闭校准仅延迟侧声道。单声道停用。',
    'At 50%, reference tuning delays the right channel. Higher settings add width. With calibration off only the side signal is delayed. Inactive in mono.'
  ],
  viperDelay: [
    '差分环绕开启时生效。时间越长，反射越容易分辨。若声像松散，尝试缩短延迟。',
    'Controls the short reflection when differential surround is active. Shorten it if the image feels unfocused.'
  ],
  viperCrossfeed: [
    '将一侧的低频轻微延迟后送到另一耳，减弱左右分离感。适合耳机和早期硬分轨录音。单声道停用。',
    'Blends a delayed, low-passed signal into the opposite ear. Useful with headphones and hard-panned recordings. Disabled in mono.'
  ],
  viperAnalog: [
    '模拟复古功放的圆润听感。柔化高频，给中低频加入轻微饱和。强度为零时关闭。',
    'Inspired by AnalogX. Softens treble and gently saturates the body of the sound. Zero disables it.'
  ],
  viperExciter: [
    '从中高频合成泛音，重点补充 7.6 kHz 以上的亮度。不能还原丢失的原始信号。若镲片刺耳，请降低强度。',
    'Synthesizes overtones from the upper mids, focusing on frequencies above 7.6 kHz. Lost content cannot be recovered. Reduce it if cymbals sound harsh.'
  ],
  viperField: [
    '联动声场宽度和纵深。校准模式下加入约 34 毫秒的侧向反射。单声道时停用。',
    'Adjust width and depth together. Reference tuning adds lateral reflections at about 34 ms. Inactive in mono.'
  ],
  viperCenter: [
    '单独调节左右声道的共同成分。可将中央人声向前推，或为左右乐器留出空间。单声道时停用。',
    'Moves the shared center signal forward or back relative to the sides. Inactive in mono.'
  ],
  viperMonoBass: [
    '逐步将约 135 Hz 以下的低频集中到中央，减少偏向一侧的鼓声。单声道时停用。',
    'Narrows bass below about 135 Hz toward the center. Inactive in mono.'
  ],
  viperRoom: [
    '校准模式分别模拟两耳的相位、频响和反射。近场额外保留约 2.7 毫秒的前置响应。单声道及扬声器优化会暂停耳机声场。',
    'Model phase, frequency response and reflections for each ear. Near keeps a 2.7 ms lead before the main peak. Inactive in mono or with speaker optimization.'
  ],
  viperMonitor: [
    '可选择三种通用调音或 19 组设备参数。选择设备模型后，动态强度若为零将调至 33%。',
    'Choose a general voicing or one of 19 device models. Selecting a model raises a zero dynamic level to 33%.'
  ],
  viperDynamic: [
    '低频较弱时增加厚度，低频较强时自动收回增益。可从 33% 开始。零为关闭。',
    'Adds weight when bass is quiet and backs off on strong notes. Try 33%. Zero disables dynamic bass.'
  ],
  viperAgc: [
    '实时跟随双声道平均电平，提起安静段并压低响段。强度越大，调整越快。与响度匹配叠加时请留意音量。零为关闭。',
    'Tracks stereo RMS and rides gain between quiet and loud passages. Stronger settings act faster. Check levels when combining with loudness matching. Zero disables AGC.'
  ],
  viperMaxGain: [
    '限制回放增益对安静段的最大放大倍数。太高可能放大底噪。',
    'Caps the gain applied to quiet passages. High settings can make background noise more audible.'
  ],
  viperTarget: [
    '回放增益跟随的平均电平，以数字满幅为参考。数值越低，目标响度越小。',
    'Average level for playback gain control in dBFS RMS. Lower values aim for a quieter output.'
  ],
  viperFet: [
    '用快速峰值检测和软拐点压缩突出瞬态。只作用于本页，和「动态与滤波」中的压缩器可叠加。',
    'A fast, stereo-linked soft-knee compressor for peaks. It can stack with the compressor in Dynamics & filters.'
  ],
  viperThreshold: [
    '峰值靠近门限时逐渐压缩。门限越低，越多声音会受影响。',
    'Compression starts gradually near the threshold. Lower it to affect more of the recording.'
  ],
  viperRatio: [
    '超过门限后的输入与输出变化之比。例如 4∶1 时输入增加 4 dB，输出约增加 1 dB。',
    'Sets the ratio above the knee. At 4 to 1, a 4 dB input rise adds about 1 dB to the output.'
  ],
  viperAttack: [
    '缩短启动时间会更快压住鼓点，延长则保留更多起音。',
    'Shorter attacks catch peaks earlier. Longer attacks preserve the onset of a note.'
  ],
  viperRelease: [
    '控制峰值过去后压缩器恢复的速度。声音忽大忽小时尝试延长。',
    'Controls recovery after peaks. Increase it to reduce pumping.'
  ],
  viperCeiling: [
    '两声道共用增益，限制采样点与采样间的估算峰值。音效处理保留约 0.5 dB 余量，ViPER 混响叠加主混响或回声时保留约 1.5 dB。更低的设置优先。',
    'Both channels share gain reduction for sample and estimated intersample peaks. Processing reserves about 0.5 dB, or 1.5 dB when ViPER reverb is layered with main reverb or echo. A lower setting takes priority.'
  ],
  viperImpulse: [
    '导入 WAV 或使用 WAV 容器的 IRS。仅在本机资料中保存副本，预设只引用样本。缺少样本时自动旁路卷积。',
    'Import WAV or RIFF/WAVE-based IRS. Copies stay in this local profile. Presets reference the sample. Missing files bypass convolution.'
  ],
  viperWet: [
    '控制卷积信号与原声的比例。100% 只听卷积，零旁路。切换时自动平滑过渡。',
    'Blends the impulse response with the original signal. 100% is fully wet. Zero bypasses convolution. Changes crossfade automatically.'
  ],
  viperTrim: [
    '调整本级输出电平。叠加均衡或其他增强时建议适当衰减，避免频繁触发最终限幅。',
    'Set the stage output level. Attenuate stacked boosts to keep the final limiter from working continuously.'
  ]
} satisfies HelpSection
