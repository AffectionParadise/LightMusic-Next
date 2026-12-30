import type { HelpSection } from './keys'

export const mixHelp = {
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
  ]
} satisfies HelpSection
