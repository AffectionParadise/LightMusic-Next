import type { HelpSection } from './keys'
import { mixHelp } from './mixHelp'
import { viperHelp } from './viperHelp'

export const effectsHelp = {
  resetEffects: [
    '恢复原速，重置均衡器、场景、DDC 和设备调音，停用个人耳纹。保留设备库、脉冲样本、耳纹和音效预设。',
    'Reset speed, EQ, scenes, DDC and device tuning. Personal tuning is disabled. Device libraries, impulses, curves and presets are kept.'
  ],
  ...mixHelp,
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
    '交叉淡化与智能混音的回退淡化共用此值。按实际播放秒数计算，重叠不超过较短曲目播放时长的一半。',
    'Crossfade and the AutoMix fallback share this duration. The overlap is capped at half the playing time of the shorter track.'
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
  ...viperHelp,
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
    '开启后由音频引擎选择处理采样率，WASAPI 自动协商输出采样率。关闭后可指定固定值。输出采样率在播放时立即协商，处理采样率重启后更新。',
    'Let the engine choose its processing rate and WASAPI negotiate the output rate. Turn off to request a fixed rate. Output changes during playback. Restart to change the processing rate.'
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
