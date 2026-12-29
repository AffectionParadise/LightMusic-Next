import type { HelpSection } from './keys'

export const effectsHelp = {
  resetEffects: [
    '恢复原速，重置均衡器、场景、DDC 和设备调音，停用个人耳纹。保留设备库、脉冲样本、耳纹和音效预设。',
    'Reset speed, EQ, scenes, DDC and device tuning. Personal tuning is disabled. Device libraries, impulses, curves and presets are kept.'
  ],
  mixMirror:[
    '选择 Hugging Face、HF-Mirror 或填写兼容的 HTTPS 镜像地址。仅在点击获取模型时连接，文件须通过大小和 SHA-256 校验。',
    'Select Hugging Face, HF-Mirror or a compatible HTTPS base URL. Downloads start on request and must pass size and SHA-256 checks.'
  ],
  mixGpu: [
    '在 Windows 上使用 DirectML 加速已启用的 Beat This! 节拍分析。驱动异常时自动改用 CPU，调性和人声模型始终使用 CPU。',
    'Accelerate Beat This! with DirectML on Windows when the model is enabled. If the driver fails, analysis falls back to CPU. Key and vocal analysis always use CPU.'
  ],
  mixAdapter: [
    '自动选择专用显存最大的兼容显卡，也可指定集成或独立显卡。设备断开时保留选择并使用 CPU。更换设备后重新进入智能混音可刷新列表。',
    'Auto selects the compatible GPU with the most dedicated memory. A missing selection is remembered while CPU takes over. Switch back to AutoMix to refresh the list.'
  ],
  mixSuspend: [
    '保留已选模型和安装文件，暂时只用内置算法分析。',
    'Keep model files and selections while using built-in analysis only.',
  ],
  mixThreads: [
    '每首歌最多使用指定数量的 CPU 线程。两首歌可能同时分析，较高设置会增加耗电。',
    'Limit CPU threads per track. Two tracks may run at once. Higher values can increase power use.',
  ],
  mixStyle: [
    '自然模式偏好短衔接，均衡模式兼顾节奏与完整度，DJ 模式更偏好对拍。',
    'Natural favors short transitions. Balanced preserves phrasing. DJ favors matched beats.',
  ],
  mixMax: [
    '在此上限内选择完整乐句，短曲最多重叠约一半。',
    'Choose whole phrases within this limit and keep at least half the recording outside the transition.',
  ],
  mixStretch: [
    '在不改变音高的情况下微调速度。关闭时只匹配节奏极接近的歌曲。',
    'Adjust speed while preserving pitch. With this off, only nearly identical tempos match.',
  ],
  mixDeviation: [
    '限制对拍时允许的速度偏差。较低的值可减少音色变化。',
    'Limit the speed difference. A smaller range reduces stretching artifacts.',
  ],
  mixGlide: [
    '过渡足够长时同步调整两首歌的速度。短过渡在交接后逐步恢复原速。',
    'Shift both decks together on long transitions. Short ones settle back to normal speed after handover.',
  ],
  mixVocals: [
    '根据歌词时间轴和声音分析减少两段演唱同时出现的时间。',
    'Use timed lyrics and audio activity to reduce competing vocals.',
  ],
  mixNeuralAuto: [
    '开启智能过渡与神经分轨后，每次启动最多自动尝试一次。内置站点使用 Folia 的 GitHub 发布文件，自定义站点使用所填镜像。校验通过后生效，可随时取消。',
    'When AutoMix and neural stems are on, try once per session. Built-in hosts use the Folia GitHub release. A custom mirror overrides it. Cancel anytime. Only verified files are used.'
  ],
  mixNeural: [
    '下载或导入经过校验的 HTDemucs 权重后，在 WebGPU 上分离鼓、贝斯、伴奏与人声。只分析交接附近，准备未完成时自动使用实时估算。',
    'Download or import the verified HTDemucs weights to separate drums, bass, backing and vocals on WebGPU. Only the transition is analyzed. Realtime estimation takes over if needed.'
  ],
  mixRoll: [
    '默认关闭。分轨对拍时，交接前重复渐快的打击声，75% 起加入反向尾音。实时提取可能带入伴奏，时间不足或缺少清晰鼓点时跳过。修改从下一次衔接生效。',
    'Off by default. Accelerates percussion before a beat-matched handoff and adds a reverse tail at 75%. Some backing may bleed through. Short overlaps or weak attacks skip the effect. Changes apply on the next transition.',
  ],
  mixStems: [
    '在交接时分别调节人声、鼓点、低频和其余伴奏。实时估算可能串音，启用 MDX-Net 可细化人声判断。分轨不可用时保留原曲混合。',
    'Blend estimated vocals, percussion, bass and backing separately. Some bleed is possible. MDX-Net refines the vocal estimate. The full mix remains available as a fallback.',
  ],
  mixProtect: [
    '优先保留已标记或识别出的副歌与高潮，避免过早淡出。',
    'Preserve known or detected chorus and climax sections before fading out.',
  ],
  mixAlbum: [
    '同张专辑的前后两曲首尾静音合计不足 0.4 秒时，采用无缝播放。',
    'Use gapless playback for the same album when combined boundary silence is below 0.4 s.',
  ],
  mixSkipIntro: [
    '可从下一曲的合适小节开始。想听完整前奏时请保持关闭。',
    'Allow a later downbeat for entry. Leave this off to keep the full intro.',
  ],
  mixBass: [
    '交接时分开两首歌的低频，避免鼓声叠加。',
    'Hand over bass separately to keep two kick drums from competing.',
  ],
  mixLevel: [
    '结合全曲和衔接处的响度临时调整下一曲，最大增减 6 dB，随后恢复。',
    'Use local and overall level to adjust the incoming track by up to 6 dB, then release.',
  ],
  mixTail: [
    '按所选衔接方式加入节拍回声或短混响。',
    'Allow rhythmic echoes or a reverb tail when the transition calls for it.',
  ],
  mixBeatModel: [
    '使用本机模型识别节拍和小节线。需模型和配套梅尔滤波器。',
    'Detect beats and downbeats locally. Requires the model and matching mel filter bank.',
  ],
  mixKeyModel: [
    '在本机推理调性，降低不和谐的长重叠概率。',
    'Estimate musical key locally to avoid long dissonant overlaps.',
  ],
  mixVocalModel: [
    '在本机分离首尾人声，运算和内存开销较大。超过 8 分钟回退到常规分析。',
    'Separate boundary vocals locally. Uses extra CPU and memory. Tracks longer than 8 minutes use standard analysis.',
  ],
  adaptiveMix: [
    '根据两曲 BPM，在时长上限内按前曲每四拍一小节安排重叠。速度相差大时缩短过渡，缺少 BPM 时沿用固定时长。不会改变播放速度。',
    'Use both tempos to fit four-beat bars of the outgoing track under the overlap limit. Dissimilar tempos shorten the overlap. Missing BPM uses the fixed duration. Speed stays unchanged.'
  ],
  mixRing: [
    '自动切歌时，光束沿屏幕中央的圆环流动，颜色随两曲封面渐变。智能混音短衔接也会显示，交叉淡化需准备好至少 5 秒重叠。按任意键隐藏。',
    'The ring changes color with the covers on automatic track changes. AutoMix includes short transitions. Crossfade requires at least 5 s of prepared overlap. Press any key to dismiss.'
  ],
  mixCard: [
    '自动衔接时，光束沿播放栏的歌曲卡片或播放页的曲目信息流动。在 Folia 中可打开右下角的播放选项查看描边，也可开启悬浮歌曲卡片。按任意键隐藏。',
    'During an automatic mix, light traces the track in the player bar or on the playback page. In Folia, open playback options at the bottom right or enable the floating track card. Press any key to dismiss.'
  ],
  smartGain: [
    '配合 ReplayGain 使用。优先使用已测响度，其次读取单曲标签，仅降低过响的歌曲。',
    'With ReplayGain, use measured loudness or the track tag to attenuate loud songs only.'
  ],
  smartTarget: [
    '智能模式的响度上限。数值越低，衰减越多。单独设置的曲目或专辑响度目标优先。',
    'A lower ceiling attenuates loud tracks more. Custom track and album targets take priority.'
  ],
  transition: [
    '智能混音分析相邻曲目，条件不足时尝试交叉淡化。无缝播放提前解码下一首，交叉淡化会在曲尾混合两首歌。支持系统共享、WASAPI 共享与独占、可预读的点播音频分段流。视频、直播或预备失败时采用普通切歌。',
    'AutoMix analyzes adjacent tracks and falls back to a fade if needed. Gapless prepares the next track. Crossfade mixes it with the ending track. Works with Shared, both WASAPI modes and on-demand HLS audio. Video, live streams and unavailable tracks use normal transitions.'
  ],
  crossfadeCurve: [
    '等功率适合不同歌曲，重叠时响度更稳定。等增益让两首歌的增益之和保持为 1，适合同一演出或担心叠加峰值过高的录音。',
    'Equal power keeps unrelated songs at a more even loudness. Equal gain keeps the two gains summing to one for related recordings or to reduce peaks during overlap.'
  ],
  crossfadeSeconds: [
    '两首歌重叠播放的时间。较短的曲目会缩短重叠，避免跳过开头或结尾。按实际播放秒数计算。',
    'Overlap in seconds of playback. Short tracks use a shorter overlap to preserve both songs.'
  ],
  soundScene: ['选择场景会载入四项增强参数，保留均衡器、变调和设备适配。','Scenes load four enhancement controls and preserve EQ, pitch and device tuning.'],
  fidelity: ['适当收敛低中频并提亮细节。过高时齿音可能变强，无法恢复已丢失的频率。','Reduces low-mid masking and adds presence and air. High levels can emphasize sibilance.'],
  subBass: ['加强 80 Hz 以下的低频，智能音效会根据低音能量减少过量提升。','Lifts bass below 80 Hz. Smart mode backs off when bass is already strong.'],
  surround: ['利用中侧声道和短反射扩展双声道声场。单声道时停用，极端左右平衡会减弱效果。','Expands stereo with mid/side and early reflections. Mono disables it and hard panning reduces it.'],
  punch: ['突出短促起音并收敛持续的强音。高强度可能使响度起伏更明显。','Emphasizes attacks and controls sustained peaks. High values can make level changes more audible.'],
  deviceVoice: ['按设备类型选择通用调音曲线。仅影响声音，不切换输出设备。','Select a general voicing by device type. The output device stays unchanged.'],
  seatMode: ['耳机模拟偏离中心的听感，音箱补偿两侧声程差。选择关闭可对照原声。单声道时暂停。', 'Headphones simulate a different seat. Speakers compensate for unequal distances. Select Off to bypass. Inactive in mono.'],
  seatPosition: ['以间距 2 米的双音箱为参考。横向每格 32 厘米，三排深度为 1.25、2.15 和 3.05 米。属于模拟听感。', 'Simulates speakers 2 m apart. Seats are 32 cm apart and the rows are 1.25, 2.15 and 3.05 m away.'],
  earEnabled: ['独立启用左右耳的个人偏好曲线。关闭后仍保留数据。','Apply the two personal curves independently of music presets. Switching off keeps the data.'],
  earCurve: ['左右耳各六段，每段可调 ±4 dB。曲线保存在本机，可在声学适配中清除。','Six bands per ear with ±4 dB adjustment. Stored locally and removable in Acoustic tuning.'],
  ddcEnabled: [
    '用所选耳机型号的滤波器校正频响。受音效总开关控制，独立于 ViPER 音色和歌曲预设。更换耳机后请重新核对型号。',
    'Corrects the selected headphones. Follows the effects master switch, independently of ViPER tone and song presets. Check the model after changing headphones.'
  ],
  ddcId: [
    '按品牌和型号选择。原库提供 44.1 和 48 kHz 两组系数，更高采样率使用换算曲线。缺少设备数据时保留原声。',
    'Choose the exact brand and model. The original library has 44.1 and 48 kHz coefficients. Higher rates use adapted curves. Missing data bypasses correction.'
  ],
  ddcHeadroom: [
    '根据整条校正曲线的最大提升自动降低输入电平，减少叠加增强时的削波。它不会改变各频段的相对增益。',
    'Attenuates the input by the estimated maximum boost to reduce clipping. Relative gains across the correction curve stay unchanged.'
  ],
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
  ],
  effectsOn: [
    '关闭时保留参数，暂停均衡器、混响等处理。切换开关可对比处理前后的声音。',
    'Bypass the audio effects without losing your settings. Toggle to compare the processed and original sound.'
  ],
  speed: [
    '1× 为正常速度。默认尽量保持原调，开启磁带模式后音调随速度变化。',
    '1× is normal speed. Pitch stays steady unless tape mode is on.'
  ],
  tape: [
    '开启后，音调随播放速度升降，暂停独立变调。关闭后会恢复之前的半音设置。',
    'Pitch follows playback speed in tape mode. Turn it off to restore your previous semitone setting.'
  ],
  pitch: [
    '在当前速度下移调。正值升调，负值降调，12 个半音为一个八度。',
    'Transpose without changing speed. Positive values raise pitch and negative values lower it. Twelve semitones make an octave.'
  ],
  stereo: [
    '增强左右声道的差异，让声场更宽。人声变薄或定位模糊时可调低。',
    'Emphasize differences between channels for a wider image. Reduce it if vocals sound thin or unfocused.'
  ],
  pan: [
    '0 为居中，向左或向右拖动使声音偏向对应声道。',
    'Zero centers the sound. Drag toward the channel you want to emphasize.'
  ],
  mono: [
    '将左右声道合并，单耳听歌时也能听到两侧的内容。',
    'Mix both channels together so you can hear both sides with one earbud.'
  ],
  tapeDrive: ['增强软削波产生的谐波，零为旁路。','Increase soft clipping harmonics. Zero bypasses the effect.'],
  tapeCrush: ['逐步减少量化级数，零保留原始样本。','Reduce the number of amplitude steps. Zero keeps the original samples.'],
  tapeWow: ['用左右声道同步的周期延迟模拟磁带抖晃，不改变曲目时长。','Modulate stereo delay together without changing track length.'],
  tapeNoise: ['播放时混入低电平底噪，暂停或关闭后停止。','Add low-level hiss during playback. Stops on pause or bypass.'],
  karaoke: [
    '衰减左右声道共有的声音，常能减弱居中的人声，也可能削弱鼓和贝斯。',
    'Reduce sounds common to both channels. Centered vocals may fade along with some drums and bass.'
  ],
  high: [
    '衰减截止频率以下的低频。提高数值可减少低沉噪声，过高会削弱低音。',
    'Attenuate frequencies below the cutoff. Raise it to reduce rumble, or lower it to restore bass.'
  ],
  low: [
    '衰减截止频率以上的高频。降低数值可柔化尖锐声，过低会使声音发闷。',
    'Attenuate frequencies above the cutoff. Lower it to soften harsh treble. Very low settings dull the sound.'
  ],
  compress: [
    '左右声道一起衰减强音，保留声像。降低阈值或提高压缩比会让强音更轻，处理后不自动补响。',
    'Reduce loud passages on both channels together, without automatic make-up gain. Lower the threshold or raise the ratio for more compression.'
  ],
  threshold: [
    '在阈值上下各 3 dB 的范围内平滑进入压缩。阈值越低，受压缩的片段越多。',
    'Compression fades in over a 6 dB range centered on the threshold. Lower the threshold to compress more of the music.'
  ],
  ratio: [
    '控制超过阈值部分的压缩力度。设为 4 时，输入每增加 4 dB，输出约增加 1 dB。',
    'Set compression above the threshold. At 4, a 4 dB increase at the input adds about 1 dB to the output.'
  ],
  limiter: [
    '预读 128 帧，同步调节左右声道并保留约 0.5 dB 峰值余量。关闭后仍保护已处理的音频，未加音效的音频保持原始电平。',
    'Look ahead 128 frames and link both channels for about 0.5 dB of headroom. With the limiter off, processed audio retains protection while dry playback keeps its original level.'
  ],
  echo: [
    '调整重复声音的音量。设为 0 时听不到回声，间隔与次数由延迟和反馈控制。',
    'Set the volume of repeats. Zero silences the echo. Delay and feedback shape the repeats.'
  ],
  echoDelay: [
    '设置原声和每次回声之间的毫秒数。值越大，重复声间隔越长。',
    'Set the time in milliseconds between echoes. Higher values space the repeats farther apart.'
  ],
  echoFeedback: [
    '把部分回声送回延迟器。回声开启时，数值越高，重复声衰减越慢。',
    'Feed some echo back into the delay. Higher values make repeats last longer when echo is audible.'
  ],
  reverb: [
    '混入模拟空间反射声。少量可增加空间感，过多会掩盖人声细节。',
    'Blend in simulated reflections. A little adds space, while too much can obscure vocals.'
  ],
  room: [
    '改变混响中反射声到达的间隔。开启混响后，较大值听起来像更宽阔的房间。',
    'Space out reflections in the reverb. With reverb on, higher settings suggest a larger room.'
  ],
  reverbFeedback: [
    '控制混响尾音衰减的速度。调高能延长余韵，调低可让密集段落更清晰。',
    'Higher feedback sustains the reverb tail. Lower it for clearer, faster passages.'
  ],
  replay: [
    '智能模式按已有响度分析或标签衰减，单曲和专辑模式读取 ReplayGain 标签。专辑标签缺失时使用单曲标签。自定义响度目标优先。',
    'Smart uses analysis or tags to attenuate. Album falls back to the track ReplayGain tag. Custom loudness targets take priority.'
  ],
  albumGain: [
    '启用 ReplayGain 后优先使用专辑增益，保留同一专辑内的强弱对比。缺失时使用单曲增益。',
    'With ReplayGain on, prefer album gain to preserve dynamics between tracks. Fall back to track gain if needed.'
  ],
  parametric: [
    '十段模式调节固定频段。参数模式可分别指定五组中心频率、带宽和增益。切换会保留两套数值。',
    'Graphic EQ has ten fixed bands. Parametric EQ controls five adjustable bands. Switching modes retains both sets of values.'
  ],
  eq: [
    '从左到右依次为低音、中音和高音。每段以 0 dB 为原点，向上增强、向下衰减。',
    'Bands run from bass to treble, left to right. Raise a band above 0 dB to boost it or lower it to cut.'
  ],
  centers: [
    '选定每一段需要调整的中心频率。低值针对低音，高值针对高音。',
    'Choose the center of each EQ band in hertz. Lower frequencies target bass and higher ones target treble.'
  ],
  widths: [
    '决定中心频率两侧受影响的范围。窄带适合修正共振，宽带适合调整音色。',
    'Set the affected range around the center. Narrow bands target resonances and wider bands shape tone.'
  ],
  peaks: [
    '设置每段中心频率的增益。正值增强，负值衰减，0 dB 不改变该段。',
    'Boost or cut at each center frequency. Positive values boost, negative values cut, and 0 dB leaves the band unchanged.'
  ],
  fir: [
    '用一组系数对相邻采样加权，改变频率响应。尝试新滤波器前，建议先调低音量。',
    'Shape the frequency response with a weighted sum of audio samples. Turn the volume down before testing a new filter.'
  ],
  firLatency: [
    '按音频上下文采样率校正播放时钟和歌词，补偿 FIR 滤波器引入的延迟。范围为 0 到系数个数减一。',
    'Offset the playback clock and lyrics by the FIR delay in samples. Maximum is the tap count minus one.'
  ],
  taps: [
    '按顺序输入系数，用逗号或空格分隔，点击应用生效。单独输入 1 可恢复直通。',
    'Enter coefficients in order, separated by commas or spaces, then apply. A single 1 passes the signal through.'
  ],
  fade: [
    '普通切歌时在曲首渐入、曲尾渐出。单位为毫秒，0 表示关闭。连续衔接时自动停用。',
    'Fade in and out in normal mode. Set the duration in milliseconds or use 0 to turn it off. Gapless playback and crossfade disable this effect.'
  ],
  autoRate: [
    '让音频引擎自动选择处理采样率。关闭后可指定固定值，重启应用生效。',
    'Let the audio engine choose its processing rate. Turn off to use a fixed rate. Restart to apply.'
  ],
  rate: [
    '重启后按此采样率处理音频。WASAPI 会立即尝试所选输出采样率，设备不支持时可能改用其他采样率。',
    'The processing rate applies after restart. WASAPI tries the requested output rate immediately and may use a different rate if the device requires it.'
  ],
  eqPreset: [
    '24 组内置曲线可切换到十段均衡器。手动修改后显示为自定义。也可以只载入已保存音效中的均衡器，保留变调、速度和其他音效。',
    'Choose one of 24 graphic curves or load just the equalizer from a saved effect. Manual edits show as Custom. Pitch, speed and other effects stay unchanged.'
  ],
  effectPreset: [
    '保存当前音效组合，同名保存会覆盖旧预设。点击名称可替换当前音效参数。',
    'Save the current effects. Reusing a name replaces the old preset. Select a preset to apply its settings.'
  ]
} satisfies HelpSection
