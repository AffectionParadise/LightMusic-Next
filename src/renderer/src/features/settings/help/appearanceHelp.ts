import type { HelpSection } from './keys'
import { windowHelp } from './windowHelp'
import { sceneHelp } from './sceneHelp'

export const appearanceHelp = {
  resetSpectrum: [
    '恢复频谱显示、样式和动画参数的默认值，保留音效设置。',
    'Restore default spectrum visibility, style and motion. Audio effects are unchanged.'
  ],
  wallpaper: [
    '选择 PNG、JPEG 或 WebP 图片作为当前场景背景。LightMusic 会保存一份副本，单张图片最多 32 MiB、3500 万像素。',
    'Use a PNG, JPEG or WebP image for this scene. LightMusic saves a copy. Images are limited to 32 MiB and 35 megapixels.'
  ],
  designs: [
    '将当前场景的背景参数保存为预设，同名保存会覆盖原预设。点击名称可应用到正在编辑的场景，删除预设会保留已应用的效果。',
    'Save the current scene as a preset. Reusing a name replaces the old preset. Select a name to apply it to the current scene. Deleting a preset leaves applied backgrounds in place.'
  ],
  resetScene: [
    '恢复主界面的默认背景。沿用主界面背景的场景也会随之更新。',
    'Restore the default home background. Scenes that follow Home will update too.'
  ],
  inheritScene: [
    '移除此场景的独立背景设置。之后主界面背景改变时，这里也会更新。',
    'Remove the custom background for this scene so it follows future changes to Home.'
  ],
  importTheme: [
    '选择一个 .lmt 主题文件。导入成功后会立即应用该主题。',
    'Choose a .lmt theme file. LightMusic applies it as soon as the import succeeds.'
  ],
  themeFolder: [
    '选择包含 theme.json 的目录，或包含多个 custom- 子目录的主题目录。导入后会应用第一个成功读取的主题。',
    'Choose a folder containing theme.json or a folder of custom theme directories. LightMusic applies the first theme it imports.'
  ],
  exportFolder: [
    '在所选目录中新建主题子目录，保存当前使用的主题配置和附带图片。',
    'Create a subfolder for the active theme and any bundled image.'
  ],
  exportTheme: [
    '将当前使用的主题保存为 .lmt 文件。归档预览不会改变导出内容。',
    'Save the active theme as a .lmt file. Previewing an archived theme does not affect the export.'
  ],
  archiveTheme: [
    '将自定义主题移到「已归档」，可随时恢复。归档正在使用的主题时，会切换到默认主题。',
    'Move a custom theme to Archive. You can restore it later. Archiving the active theme switches to the default.'
  ],
  deleteTheme: [
    '选择已归档的主题，确认后将永久删除。仍在使用的背景图片会保留。',
    'Select an archived theme and confirm to permanently delete it. Background images still in use are kept.'
  ],
  restoreTheme: [
    '将主题移回可用列表。回到「全部」单击它即可启用。',
    'Return the theme to the available list. Click it under All to use it.'
  ],
  windowSize: [
    '选择后会按当前屏幕的可用空间调整主窗口。启用「记住主窗口位置和大小」后，下次启动优先恢复上次的尺寸。',
    'Fits the window to the current display. If you remember window bounds, the last size takes priority at startup.'
  ],
  followSystemMotion: ["系统要求减少动态效果时，暂停各区域的装饰动画。原有开关保留，系统恢复后继续使用。","Respect the system’s reduced motion preference without overwriting individual choices."],
  staticLyrics: ["歌词仍随歌曲逐行切换。简化逐字上浮、弹簧滚动及 Folia 场景，播放速度不变。","Keep lyrics in sync while simplifying word motion, scrolling and Folia scenes."],
  stillHome: ["曲库、搜索和推荐保留背景图，停止流动、视差和音乐律动。播放页仍可使用动态背景。","Freeze library, search and discovery backgrounds independently of Now Playing."],
  reduceBackground: ["停止各场景的背景运动和换图淡入。保留已选图片、颜色和纹理。","Freeze motion and artwork fades across scenes. Images, colors and textures are kept."],
  reduceOverlays: ["侧栏切页时立即显示内容，跳过播放页、菜单和对话框的缩放与进出场过渡。","Switch sidebar pages instantly and skip entrance, resizing and exit animations for Now Playing, menus and dialogs."],
  reduceCollections: ["关闭详情封面的移动过渡及封面浏览器跟随动画，跳转目标不变。减少列表动画也会关闭这些过渡。","Skip artwork transitions and cover browser movement. Reduce list motion also disables them."],
  reduceFeedback: ["按钮、选项卡和底栏直接切换状态。仍会显示悬停、选中和键盘焦点。","Switch buttons, tabs and the player bar immediately. Hover, selection and focus remain visible."],
  reduceSettingsScroll: ["切换设置分区或搜索定位时直接跳到目标，不平滑滚动或闪烁提示。","Jump to a setting immediately without smooth scrolling or a highlight pulse."],
  visualizerFps: ["限制 Folia 舞台每秒请求的画面数。实际帧率还取决于屏幕和样式。节能模式最多 30 FPS，背景与频谱另行设置。","Limit Folia frames. Display refresh and style also matter. Power saving caps at 30 FPS. Backgrounds and spectrum have separate limits."],
  lyricRenderScale: ["调整支持该选项的 Folia 画布像素密度，不改变字号。2× 的目标像素数约为 1× 的四倍。样式的单独设置优先。","Set pixel density, not font size, on compatible Folia canvases. 2× targets four times as many pixels. Per-style overrides take priority."],
  lyricAntialias: ["自动沿用各样式默认值。开启可平滑部分 WebGL 图形边缘，可能增加显存占用。单个样式的覆盖优先。","Auto uses each style’s default. Smoothing WebGL edges can use more graphics memory. Style overrides take priority."],
  glowQuantize: ["限制发光半径的变化，减轻部分系统长时间播放时的字形缓存压力。自动仅在 Linux 开启，边缘可能略有变化。","Limit changes to glow radii to reduce glyph cache pressure during long sessions. Auto enables this on Linux. Glow edges can change slightly."],
  backgroundThrottling: ['主窗口隐藏或最小化时允许系统降低计时和绘制频率。迷你模式播放时保留音频时钟，暂停隐藏主窗口的进度和歌词动画。', 'Allow system throttling when hidden or minimized. Mini playback keeps audio timing active and suspends progress and lyric animation in the hidden main window.'],
  gpuPreference: ["选择下次启动时向 Windows 请求的图形处理器。请从托盘退出后重开。系统指定的显卡和启动参数可能优先。","Request a GPU on the next Windows launch. Quit from the tray and reopen. System graphics settings or launch flags can take priority."],
  reduceListMotion: [
    '跳过曲库换页、队列与下载分类、列表行和详情封面的过渡。歌词和背景仍按各自设置显示。',
    'Skip library, queue and download view transitions, row motion and detail cover animations. Lyrics and backgrounds keep their own settings.'
  ],
  reduce: [
    '减少界面过渡和动态背景的运动。需要更安静的画面时可以开启。',
    'Limit transitions and background motion for a steadier interface.'
  ],
  miniHideDelay: [
    '鼠标离开已停靠的窗口后，等待这段时间再收起。打开面板或使用键盘时，窗口会保持展开。',
    'Wait this long after the pointer leaves a docked player. Open panels and keyboard use keep it visible.'
  ],
  miniPeekSize: [
    '收起后在屏幕边缘保留一条可见区域。把指针移到这里即可展开。屏幕交界处不会自动收起。',
    'Leave a strip at the edge to hover over and reopen the player. The player stays open along adjoining displays.'
  ],
  miniLyricSize: [
    '只调整迷你窗口当前歌词的字号。没有可显示的歌词时，第二行仍以原字号显示歌曲信息。',
    'Adjust only the current lyric in the mini player. Track details keep their usual size when lyrics are unavailable.'
  ],
  miniVolumeStep: [
    '在迷你播放条上滚动一次调整的音量百分点。设为 0 可关闭滚轮调音，仍可点击音量按钮。',
    'Percentage points per wheel step over the mini bar. Set to 0 to disable the wheel and keep using the volume button.'
  ],
  miniQueueRows: [
    '展开播放队列时最多显示的歌曲行数。可用空间不足时会缩短面板，滚动可查看其余歌曲。',
    'Maximum visible queue rows. The panel adapts to available screen space. Scroll to see more tracks.'
  ],
  miniHide: [
    '将迷你窗口拖到屏幕边缘，移开指针后窗口会收起。把指针移回边缘即可展开。',
    'Dock the mini player at the screen edge. It collapses when you move away and opens when you return.'
  ],
  spectrum: [
    '播放音乐时用图形展示各频段的强弱。关闭后可减少持续绘制的开销。',
    'Visualize the strength of each frequency band during playback. Turn off to save rendering work.'
  ],
  spectrumResponse: [
    '平缓模式减小频带抖动，敏捷模式更快跟随鼓点。只影响绘制，不改变声音。',
    'Smooth reduces jitter. Fast follows transients more closely. The audio is unchanged.'
  ],
  spectrumGradient: [
    '让频谱的填充色逐渐变透明。单独选择渐变配色时保留横向色彩过渡。',
    'Fade the spectrum fill vertically. The separate gradient palette retains its horizontal color blend.'
  ],
  annualTabEnabled: [
    '控制侧栏是否显示听歌报告。隐藏后仍可从播放历史查看报告，历史与统计数据会保留。',
    'Show the report in the sidebar. You can still open it from playback history when hidden. History and statistics are kept.'
  ],
  recommendTabEnabled: [
    '在侧栏显示推荐首页。隐藏入口不会影响搜索和收藏。',
    'Show Discover in the sidebar. Search and favorites remain available when hidden.'
  ],
  rankTabEnabled: [
    '在侧栏直接打开榜单，优先使用支持该分类的上次推荐音源。',
    'Jump straight to charts on the last compatible Discover source.'
  ],
  playlistTabEnabled: [
    '从侧栏浏览在线精选歌单，不影响自己创建的歌单。',
    'Browse curated online playlists from the sidebar. Your own playlists are unchanged.'
  ],
  albumTabEnabled: ['从侧栏直接浏览最新专辑。', 'Open new album releases directly from the sidebar.'],
  artistTabEnabled: [
    '在侧栏添加热门歌手入口，点击歌手可查看作品。',
    'Browse popular artists and open their catalogs from the sidebar.'
  ],
  radioTabEnabled: [
    '从侧栏直接浏览热门电台。原音源不支持时使用网易云。',
    'Jump to popular radio stations. Use NetEase when the current source has no radio section.'
  ],
  mvTabEnabled: [
    '从侧栏直接浏览最新音乐视频和封面。',
    'Browse the latest music videos and their covers directly from the sidebar.'
  ],
  userTabEnabled: [
    '直接进入用户搜索，可按昵称查找公开主页。',
    'Open user search to find public profiles by name.'
  ],
  spectrumType: [
    '选择频谱的排列方式。预览随音乐变化，暂停时使用示例数据。',
    'Choose how frequency bands are arranged. The preview uses live audio during playback and sample data when paused.'
  ],
  spectrumMax: [
    '只绘制此频率以下的频谱。降低上限可以看清中低频变化。',
    'Show frequencies up to this limit. Lower it to focus on bass and midrange.'
  ],
  spectrumStep: [
    '调小可让频带排得更密，调大可让画面更简洁。',
    'Reduce spacing for denser bands or increase it for a simpler display.'
  ],
  spectrumPeak: [
    '短暂标记每个频带的峰值，便于观察鼓点。减少动效时暂时隐藏标记，原设置保留。',
    'Briefly mark peaks in each band to highlight drum hits. Reduced motion hides these markers without changing your preference.'
  ],
  spectrumAlpha: [
    '调整频谱与背景的混合程度。调低可减少对歌词阅读的干扰。',
    'Lower the opacity to let the background show through and keep lyrics easy to read.'
  ],
  spectrumFps: [
    '跟随屏幕可利用高刷新率。设置较低上限可减少绘制负载，节能和减少动画优先。',
    'Match the display for smooth motion or cap the frame rate to reduce load. Power saving and reduced motion take priority.'
  ],
  powerSave: [
    '将频谱限制在每秒 12 帧，Folia 动效限制在每秒 30 帧以内。关闭后恢复各自的帧率设置。',
    'Limit the spectrum to 12 FPS and Folia effects to at most 30 FPS. Turn off to restore their individual limits.'
  ],
  theme: [
    '单击主题立即切换并保存，双击还会关闭窗口。选择「复制并编辑」可自定义配色。已归档的主题只能预览，恢复后即可使用。',
    'Click a theme to apply and save it. Double-click to also close this window. Edit a copy to customize the colors. Restore archived themes to use them after previewing.'
  ],
  cardMode:['切换歌曲时显示曲名与歌手。按住卡片拖动可保存位置。','Show the current title and artist. Drag to remember a position.'],
  cardSeconds:['切歌后卡片停留的时间。鼠标悬停或键盘聚焦时暂停倒计时，移开后继续。','Set how long the card stays after a track change. Hover or focus it with the keyboard to pause the countdown.'],
  cardX:['0% 靠左，100% 靠右。聚焦卡片后按左右方向键，每次移动 2 个百分点。','0% is left and 100% is right. Focus the card and press Left or Right to move it by two percentage points.'],
  cardY:['0% 靠上，100% 靠下。聚焦卡片后按上下方向键，每次移动 2 个百分点。','0% is top and 100% is bottom. Focus the card and press Up or Down to move it by two percentage points.'],
  cardOnHome:['浏览曲库和列表时浮动显示当前歌曲，播放页的显示可单独设置。','Show the current track while browsing the library and lists. The player has a separate switch.'],
  cardInPlayer:['在音乐播放页叠加曲名和歌手。播放视频时自动隐藏。','Overlay the title and artist on the music player. The card hides during video playback.'],
  cardInObs:['将卡片显示在已启用曲目信息的 OBS 浏览器源中。','Show the card in OBS when track information is enabled.'],
  songThemeMode:['固定主题时，切歌不会套用已绑定的颜色、封面强调色或自动生成新主题。关闭时保留独立的封面取色偏好。自动生成优先用已有绑定，最多保留 256 首。','Fixed keeps the chosen theme and suspends bindings, cover accents and automatic theme creation. Off still allows cover accents. Generate uses existing bindings first. Up to 256 tracks are stored.'],
  songThemes:['仅记住本曲的主题编号或封面主色。移除关联会恢复基础配色。','Store the theme ID or cover color for this track. Remove to restore the base theme.'],
  wallFollow:['切换歌曲时将当前封面滚到可视区域。','Scroll to the playing cover on track changes.'],
  wallRemember:['分开记住各列表的封面和索引。重启恢复遵循浏览记忆设置，保存关键词需开启「恢复页内筛选文字」。关闭此项或进入隐私播放会清除封面选歌记忆。','Remember covers and index views per list. Restart follows browsing settings. Enable Restore text filters for keywords. Turning this off or entering private playback clears cover browsing data.'],
  wallCard:['网格中在封面下方显示歌名，关闭后只显示封面。','Show song titles under grid covers. Turn off for artwork alone.'],
  wallSuite:['切换封面网格、布拉维信息缝、海报或电台。','Switch between grid, Bravais, poster and radio views.'],
  wallRadioHide:['仅在电台浏览播放队列时隐藏「接下来」的条目，保留当前曲。逐次随机只隐藏已排定的条目。曲库、歌单和播放顺序不受影响。','In Radio, hide scheduled Up next entries in the queue while keeping the current track. With per-track shuffle, only scheduled entries are hidden. The library, playlists and playback order stay unchanged.'],
  wallLook:['实墙连续排列封面，留窗在封面之间露出背景，通透会淡化未选中的封面。三种构图都保留全部曲目。','Solid fills the wall, Windows leaves gaps for the backdrop, and Clear dims unselected covers. All three keep every track.'],
  wallFinite:['关闭后，布拉维队列可循环浏览。搜索和指定歌单始终只展示一轮，不改变播放顺序。','Turn off to scroll the Bravais queue continuously. Search and playlists remain finite. Playback order stays unchanged.'],
  wallWindows:['选择「留窗」后，每 12 格可留空 1 至 6 格，让背景从封面之间透出。','With Windows selected, leave 1 to 6 of every 12 tiles open to reveal the backdrop.'],
  wallStack:['将布拉维墙两端的封面向中间叠放。鼠标悬停或用键盘选中时，封面移到前层。','Overlap the outer covers toward the middle of the Bravais wall. Hover or focus a cover with the keyboard to bring it to the front.'],
  wallWide:['展开时加宽纵向信息缝或加高横向信息缝，封面可用空间相应缩小。收起时尺寸不变。','Give the expanded strip more width when vertical or more height when horizontal, leaving less space for covers. The folded size stays the same.'],
  wallTilt:['浏览曲库、收藏或歌单时让封面交替倾斜。播放队列中的封面保持正向。','Tilt alternating covers in the library, favorites and playlists. Queue covers stay upright.'],
  wallDirection:['自动模式在宽窗口用纵向信息缝，在窄长窗口改用横向。选「自动反向」可对调这两种布局。','Auto uses a vertical strip in wide windows and a horizontal strip in tall windows. Reverse auto swaps the two.'],
  wallClear:['移除信息缝的底纹，保留歌曲信息。关闭后恢复上次选择的材质。','Remove the strip background while keeping track details visible. Turn off to restore the previous material.'],
  wallStyle:['设置歌曲信息下方的底纹。开启透明信息缝时暂时停用。','Choose the texture under the track details. A transparent strip temporarily hides it.'],
  wallLyrics:['有歌词时在布拉维墙后显示当前行。搭配「留窗」或「通透」更容易看到底景。','Show the current lyric behind the Bravais wall when lyrics are available. Windows and Clear make the backdrop easier to see.'],
  wallBlur:['只模糊布拉维墙后的歌词。信息缝和播放页的歌词仍保持清晰。','Blur just the lyric behind the Bravais wall. The strip and player lyrics stay sharp.'],
  wallBadge:['在海报和电台中隐藏其他曲目的序号，保留当前曲的播放状态。关闭后恢复序号。','Hide other track numbers in Poster and Radio while keeping the playback indicator on the current track. Turn off to restore the numbers.'],
  wallVignette:['压暗海报和电台边缘，保留焦点提示。','Shade the edges of poster and radio views.'],
  wallTint:['海报和电台共用着色方式。选择「原图」会停用叠色，海报下方仍保留便于阅读歌名的渐变。','Poster and Radio share a tint mode. Original removes the tint but keeps the title gradient at the bottom of posters.'],
  wallColor:['选择海报和电台共用的叠色。切换到其他着色方式后，自选颜色仍会保留。','Pick the overlay color for Poster and Radio. Switching tint modes keeps your custom color for later.'],
  wallTintAmount:['0% 不叠色，100% 会完全遮住封面。选择「原图」会保留当前强度，重新着色时生效。','At 0% the tint is invisible. At 100% it covers the artwork. Original keeps the strength for the next time you enable tinting.'],
  wallBleed:['缩小卡片间距，让封面铺满网格。','Reduce gaps in the cover grid.'],
  wallSquare:['仅将封面选歌中的封面改为直角，曲库和播放页仍沿用原有圆角设置。','Use square corners in the cover browser. The library and player keep their own corner settings.'],
  wallMinSize:['越靠近边缘，封面越接近此比例。','Scale covers near the edges to this percentage.'],
  wallMinOpacity:['降低边缘封面亮度，中心封面保持清晰。','Fade peripheral covers, keeping central ones clear.'],
  wallShortcut:['仅在封面选歌中启用，输入文字或打开弹窗时不生效。','Only in Cover browser. Suspended while typing or using dialogs.'],
  wallShortcutKey:['选择一个字母，按下时执行下方操作。','Choose one letter to trigger the selected action.'],
  wallAction:['在封面墙聚焦筛选框或打开命令面板。','Focus the wall filter or open the command palette.'],
  wallGesture:['在封面墙空白处向左滑动以快速打开搜索或命令。','Swipe left on the empty wall to open search or commands.'],
  ...windowHelp,
  material: [
    '启用后使用系统材质替代应用背景。可在下方调节通透度，模糊和背景细节由系统决定。',
    'Replace the app background with a system material. Adjust transparency below. The system controls blur and background detail.'
  ],
  glassTint: [
    '0% 显示纯主题底色，100% 最大程度透出系统材质。主窗和播放页的原生模糊共用此设置，文字、按钮和透明播放页不受影响。',
    '0% shows a solid theme color. 100% reveals as much of the system material as possible. This also applies to native player blur. Text, controls and the transparent player are unaffected.'
  ],
  cardMaterial: [
    '默认的经典材质沿用原设置页的半透明底色和轻阴影。磨砂玻璃柔化背景，液态玻璃更通透，边缘带有高光。极光渐变跟随强调色，纯色完全遮住背景。卡片和播放底栏分别设置，封面、图表和海报不受影响。',
    'Classic, the default, uses the original settings cards’ translucent fill and subtle shadow. Frosted softens the background. Liquid glass lets more color through and highlights the edges. Aurora follows the accent. Solid blocks the background. The player bar, covers, charts and exported posters are independent.'
  ],
  cardTint: [
    '调整卡片透出背景的程度。背景复杂时可选浓郁。纯色会保留这项选择，切回其他材质时恢复。',
    'Control how much of the background shows through cards. Choose Dense for busy artwork. Solid keeps this choice for when you switch back.'
  ],
  barStyle: [
    '选择常规底栏和 Folia 紧凑底栏的背景。液态玻璃的折射、高光与阴影随背景变化。滑过相邻按钮时玻璃会短暂融合，按下时伸展，松开后回弹。弹窗沿用常规样式。进度和音量滑块会放大下方轨道。减少动效会关闭指针跟随和回弹，省电时仅保留柔化和静态高光。极光渐变跟随强调色，纯色完全遮住背景。封面下的侧栏控件保持透明。',
    'Style the full and compact Folia bars. Liquid glass adapts refraction, highlights and shadows to the backdrop. Glass joins briefly as you move between neighboring buttons, stretches on press and springs back on release. Popups keep their standard appearance. Seek and volume thumbs magnify the track. Reduced motion turns off pointer tracking and bounce. Power saver uses blur and static highlights. Aurora follows the accent. Solid blocks the background. Controls under the cover stay transparent.'
  ],
  barGlass: [
    '调整播放底栏的主题底色浓度。背景复杂时可选浓郁。纯色模式下此设置保留，切回其他样式后生效。',
    'Set the player bar tint. Dense improves contrast over busy artwork. Solid ignores the tint and keeps it for other styles.'
  ],
  readable: [
    '允许背景根据画面明暗调整可读性。可在各场景中单独控制自适应。',
    'Allow readability adjustments based on the background. Each scene can control adaptation separately.'
  ],
  spectrumColor: [
    '选择频谱从主题、封面还是固定色彩方案取色，独立于歌词配色。',
    'Choose a theme, cover or dedicated palette for the spectrum independently of lyric colors.'
  ],
  appearanceMode: [
    '跟随主题使用主题自带明暗。自动根据主题图片亮度调整，使用封面配色时参考封面。跟随系统会响应系统外观变化，也可固定浅色或深色。',
    'Use the theme default, adjust to the brightness of the theme image or album artwork, follow your system, or choose a fixed light or dark appearance.'
  ],
  blendCover: [
    '混合主题和封面强调色，保留主题底色。从命令面板开启时会同时启用封面取色，关闭融合后恢复封面模式。',
    'Mix the theme and cover accents over the theme background. Enabling this command also enables cover colors. Turning it off restores Cover mode.'
  ],
  followOS: [
    '让应用的深浅外观随系统变化。希望固定当前外观时请关闭。',
    'Follow the system light or dark appearance. Turn off to keep your chosen look.'
  ],
  coverAccent: [
    '封面模式从当前封面提取背景色和强调色。融合模式只混合强调色，保留主题底色。没有封面时沿用主题配色。',
    'Cover uses artwork for the background and accent. Blend mixes the accents and keeps the theme background. Missing artwork falls back to theme colors.'
  ],
  blur: [
    '柔化背景图细节。增强模糊能减少文字背后的杂乱纹理。',
    'Soften image details to reduce visual clutter behind text.'
  ],
  videoBackdrop: ['静音播放本地视频，与歌曲同步。视频较短时循环。选择的文件保留在原位置，移除只会忘记本机引用。', 'Play a muted local video in sync with the song. Short clips loop. Removing the reference keeps your original file.'],
  backdropFit: ['铺满会裁切边缘，完整显示会保留原始画幅。', 'Fill crops the edges. Fit preserves the entire frame.'],
  backdropOpacity: ['调整静音视频在原有背景上的覆盖程度。调低可减轻对歌词阅读的干扰。', 'Adjust how strongly the video covers the background. Lower it to improve lyric contrast.'],
  shade: [
    '在背景上叠加遮罩。提高强度可让前景文字和控件更突出。',
    'Increase the overlay to separate text and controls from the background.'
  ],
  immersiveCover: [
    '在普通播放页铺开封面，将曲目信息和播放控件叠在封面下方。窄窗口可在封面和歌词之间切换。沉浸时暂停缩放和指针倾斜暂不生效。',
    'Fill the artwork area in the standard player and overlay track details and controls. Switch between artwork and lyrics in narrow windows. Pause scaling and pointer tilt are suspended in this layout.'
  ],
  coverBounce: [
    '暂停时略微缩小封面，恢复播放时回到原尺寸。',
    'Shrink the artwork slightly on pause and restore it when playback resumes.'
  ],
  coverTilt: [
    '让播放页封面随鼠标位置轻微倾斜，移开时复位。',
    'Tilt player artwork with the pointer and return it to rest when the pointer leaves.'
  ],
  shadow: [
    '为主窗口和迷你窗口边缘添加阴影。透明的桌面歌词窗口始终不使用系统阴影。',
    'Add a shadow around the main and mini windows. The transparent desktop lyrics window always stays shadow-free.'
  ],
  corners: [
    '选择界面元素的圆角幅度，影响按钮、卡片等控件的外观。',
    'Adjust corner rounding across interface elements such as buttons and cards.'
  ],
  ...sceneHelp,
  themeMode: [
    '指定主题适用的深浅外观，影响默认控件与文字的明暗。',
    "Set the light or dark appearance used for the theme's default controls and text."
  ],
  themeImage: [
    '保留原主题的背景图片。关闭后使用编辑后的底色。',
    'Keep the original background image or turn it off to use the edited base color.'
  ],
  background: [
    '选择主题底色，影响窗口背景和缺少背景图片时的显示。',
    'Choose the base color shown behind the window and when no image is available.'
  ],
  textPrimary: [
    '为主要文字选择与底色反差清晰的颜色。',
    'Choose a primary text color with strong contrast against the background.'
  ],
  accent: [
    '设置选中状态、按钮和进度等控件的强调颜色。',
    'Choose the accent for selections, buttons and progress indicators.'
  ],
  lyricHighlight: [
    '设置播放页当前演唱行的高亮颜色。部分歌词样式会使用自己的配色。',
    'Set the active lyric color. Some lyric styles use their own palette.'
  ],
  themeSpectrum: [
    '当频谱配色选择主题时，使用这里指定的颜色。',
    'Use this color when the spectrum palette is set to Theme.'
  ],
  themeContrast: [
    '比值越高，文字越容易与底色区分。AAA 要求正文至少达到 7:1，强调色至少达到 4.5:1。AA 的要求分别为 4.5:1 和 3:1。背景图片和动效可能改变实际对比度。',
    'Higher ratios make text easier to distinguish from the base color. AAA requires at least 7:1 for text and 4.5:1 for accents. AA requires 4.5:1 and 3:1 respectively. Background images and motion can change the contrast you see.'
  ]
} satisfies HelpSection
