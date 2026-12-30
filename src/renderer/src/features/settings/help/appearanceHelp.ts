import type { HelpSection } from './keys'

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
  cardSeconds:['切歌后保留卡片的秒数，指针悬停时保持显示。','Seconds after a track change. Hover to keep the card visible.'],
  cardX:['在窗口可用宽度内水平定位。','Position within the available width.'],
  cardY:['在窗口可用高度内垂直定位。','Position within the available height.'],
  cardOnHome:['在曲库和浏览列表时显示。','Show over the library.'],
  cardInPlayer:['在音乐播放页显示。','Show over the music player.'],
  cardInObs:['将卡片显示在已启用曲目信息的 OBS 浏览器源中。','Show the card in OBS when track information is enabled.'],
  songThemeMode:['固定主题时，切歌不会套用已绑定的颜色、封面强调色或自动生成新主题。关闭时保留独立的封面取色偏好。自动生成优先用已有绑定，最多保留 256 首。','Fixed keeps the chosen theme and suspends bindings, cover accents and automatic theme creation. Off still allows cover accents. Generate uses existing bindings first. Up to 256 tracks are stored.'],
  songThemes:['仅记住本曲的主题编号或封面主色。移除关联会恢复基础配色。','Store the theme ID or cover color for this track. Remove to restore the base theme.'],
  wallFollow:['切换歌曲时将当前封面滚到可视区域。','Scroll to the playing cover on track changes.'],
  wallRemember:['分开记住各列表的封面和索引。重启恢复遵循浏览记忆设置，保存关键词需开启「恢复页内筛选文字」。关闭此项或进入隐私播放会清除封面选歌记忆。','Remember covers and index views per list. Restart follows browsing settings. Enable Restore text filters for keywords. Turning this off or entering private playback clears cover browsing data.'],
  wallCard:['网格中在封面下方显示歌名，关闭后只显示封面。','Show song titles under grid covers. Turn off for artwork alone.'],
  wallSuite:['切换封面网格、布拉维信息缝、海报或电台。','Switch between grid, Bravais, poster and radio views.'],
  wallRadioHide:['电台隐藏队列「接下来」中的曲目，保留当前播放项。逐次随机仅隐藏已确定的待播项，不改变播放顺序。','Hide entries in Up next from the Radio view, keeping the current track. With per-track shuffle, only scheduled entries are hidden. Playback order is unchanged.'],
  wallLook:['留窗会重新排列封面，保留所有曲目。','Leave gaps in the mosaic without losing any tracks.'],
  wallFinite:['关闭后，布拉维队列可循环浏览。搜索和指定歌单始终只展示一轮，不改变播放顺序。','Turn off to scroll the Bravais queue continuously. Search and playlists remain finite. Playback order stays unchanged.'],
  wallWindows:['每组中留空 1 至 6 格显示底景。','Reserve 1–6 slots per block for the backdrop.'],
  wallStack:['压叠两侧的封面，聚焦时抬起。','Overlap edge covers and raise the focused one.'],
  wallWide:['展开时为歌曲信息留出更多空间。','Allow extra room for track information.'],
  wallTilt:['让歌单封面交替倾斜。','Tilt alternating covers in a collection.'],
  wallDirection:['自动模式在竖屏时切换到横向。','Automatic uses a horizontal strip in portrait.'],
  wallClear:['透出背景并保留文字。','Keep the strip transparent.'],
  wallStyle:['在不透明时显示选定材质。','Choose the material for an opaque strip.'],
  wallLyrics:['在墙后显示当前歌词。','Show the current lyric behind the wall.'],
  wallBlur:['柔化墙后文字，前景歌词保持清晰。','Soften only the backdrop lyrics.'],
  wallBadge:['隐藏其他海报和电台卡片的序号。','Hide other badges in poster and radio views.'],
  wallVignette:['压暗海报和电台边缘，保留焦点提示。','Shade the edges of poster and radio views.'],
  wallTint:['使用主题色、背景色、自选颜色或原始封面。','Use accent, surface, a custom color or original artwork.'],
  wallColor:['海报和电台共用的封面叠色。','Overlay color for poster and radio covers.'],
  wallTintAmount:['调节海报叠色比例。','Set the poster overlay strength.'],
  wallBleed:['缩小卡片间距，让封面铺满网格。','Reduce gaps in the cover grid.'],
  wallSquare:['使用直角封面。','Use square corners.'],
  wallMinSize:['越靠近边缘，封面越接近此比例。','Scale covers near the edges to this percentage.'],
  wallMinOpacity:['降低边缘封面亮度，中心封面保持清晰。','Fade peripheral covers, keeping central ones clear.'],
  wallShortcut:['仅在封面选歌中启用，输入文字或打开弹窗时不生效。','Only in Cover browser. Suspended while typing or using dialogs.'],
  wallShortcutKey:['选择一个字母，按下时执行下方操作。','Choose one letter to trigger the selected action.'],
  wallAction:['在封面墙聚焦筛选框或打开命令面板。','Focus the wall filter or open the command palette.'],
  wallGesture:['在封面墙空白处向左滑动以快速打开搜索或命令。','Swipe left on the empty wall to open search or commands.'],
  cursorMode:['仅在音乐播放页空闲时生效，移动指针即可恢复。','On the music page, move the pointer to reveal it again.'],
  hideAudioProgress:['播放页隐藏时间条。仍可使用快捷键定位。','Hide the audio timeline. Seek shortcuts remain available.'],
  hideAudioTools:['在播放页隐藏右侧工具，仍可从命令面板操作。','Hide the right tools in the player. Commands remain available.'],
  persistentTransport:['Folia 底栏自动收起时保留播放和切歌键。','Keep transport controls visible while the Folia bar fades.'],
  persistentBack:['关闭后返回按钮随 Folia 播放栏隐藏，移动指针或按 Esc 即可返回。','When off, Back fades with the Folia bar. Move the pointer to reveal it or press Esc to return.'],
  barLayout: [
    '拖动或用方向键排序。曲目快捷操作显示在歌名旁，其他工具按顺序排列在工具行。分隔项后的按钮在悬停或键盘聚焦所在区域时显示。',
    'Drag or use the arrow keys to reorder. Track shortcuts sit beside the title. Other tools stay in the tool row. Hover or focus each group to reveal items after the divider.'
  ],
  barLift:['也可拖动底栏上沿的手柄，或聚焦后按上、下键。最多上移半个窗口，Esc 取消拖动。','Drag the grip at the top of the bar or focus it and use Up and Down. Limited to half the window. Esc cancels.'],
  uiFont: [
    '为菜单、列表和设置选择预设、系统或导入字体。缺少的字形由系统字体补足。',
    'Choose a preset, installed or imported font for menus, lists and settings. System fonts supply missing characters.'
  ],
  uiZoomEnabled: ['仅改变主窗口内的字号、间距和控件大小。关闭后回到 100%，保留上次选择。','Scale text, spacing and controls in the main window. Turning this off restores 100% and keeps the last preset.'],
  uiZoomStep: ['小窗口会限制放大比例，拉大窗口即可恢复。迷你窗口与桌面歌词保持原来的大小。','Small windows limit magnification. Enlarge the window to restore your selection. The mini player and floating lyrics keep their size.'],
  minimizeToTray: ['最小化时将主窗口收进托盘。双击托盘图标或选择「打开 LightMusic」即可返回。','Hide the main window in the tray when minimized. Double-click its icon or choose Open LightMusic to return.'],
  mainTop: ['保持主窗口位于其他普通窗口上方，独立于迷你窗口和任务栏图标。','Keep the main window above normal windows independently of the mini player and taskbar visibility.'],
  hideTaskbarIcon: ['隐藏主窗口的任务栏入口。最小化时自动收进托盘，未检测到托盘时保留任务栏入口。','Remove the main taskbar entry and minimize to the tray. The entry stays visible when no tray is available.'],
  titlebarSide: ['调整最小化、最大化和关闭按钮的位置，不改变侧栏方向。','Move minimize, maximize and close controls without moving the sidebar.'],
  mainCornerCompatibility: [
    '普通窗口仍是直角时开启，由应用裁出圆角，系统阴影可能减弱。关闭后恢复自动判断。最大化、全屏和分屏时保留直角。',
    'Turn on if the restored window still has square corners. App rounding may reduce the system shadow. Turn off for automatic detection. Maximized, full-screen and snapped windows stay square.'
  ],
  hideFullscreenButton: ['精简标题栏。仍可用已启用的全屏快捷键进入全屏，退出按钮在全屏时保留。','Simplify the title bar. The fullscreen shortcut still works when enabled and the exit button remains available in fullscreen.'],
  nativeMacTrafficLights: ['使用系统的红黄绿窗口按钮，位置由 macOS 决定。','Use the standard macOS traffic lights, positioned by the system.'],
  nativeMacFullscreen: ['轻音的全屏命令使用独立空间。关闭后在当前空间铺满屏幕，系统绿灯仍遵循 macOS 行为。','Use a separate Space for the app fullscreen command. Turn off to fill the current Space. The system green button keeps its macOS behavior.'],
  wallpaperMode: ['在桌面图标下显示当前歌曲，主窗口仍可独立使用。停止壁纸后恢复原桌面，不改写系统壁纸文件。','Show the current song behind desktop icons while keeping the player usable. Turning this off reveals your original wallpaper.'],
  wallpaperStyle: [
    '跟随播放页时沿用已选的 Folia 效果和参数，没有同步歌词时用歌曲信息占位。同步歌词模式显示当前行和译文或下一行，无时间轴时显示首行，无歌词时显示歌曲信息。',
    'Follow keeps the selected Folia effect and uses track details without synced lyrics. Lyrics shows the current line with a translation or the next line, the first untimed line, or track details if no lyrics are available.'
  ],
  wallpaperShade: ['调高后压暗整个壁纸画面，使桌面文件名更易辨认。','Darken the wallpaper to improve the contrast of desktop icon labels.'],
  wallpaperIdle: ['暂停时保留画面、淡化内容，或隐藏整个壁纸窗口。继续播放后自动恢复。','Keep the frame, dim the content or hide the entire wallpaper while paused. Playback restores it automatically.'],
  wallpaperDisplay: ['自动模式在 Windows 跟随主窗口，其他系统使用主屏幕。指定屏幕断开后暂用自动模式，接回时恢复。','Auto follows the window on Windows and uses the primary display elsewhere. Disconnected choices revert to Auto until they return.'],
  wallpaperMacDock: ['仅在壁纸可见并能使用托盘时隐藏轻音的 Dock 图标，不修改系统 Dock 偏好。','Hide only the LightMusic Dock icon while the wallpaper is visible and the tray is available. System Dock preferences are unchanged.'],
  scratchHandle: [
    '在列表右侧显示速记簿。跨页暂存当前或选中曲目，打开「稍后再听」批量整理。关闭浮签或移出歌曲都保留笔记。',
    'Collect the current track or selection across pages. Open Listen later to organize tracks together. Hiding the handle or removing tracks keeps notes.'
  ],
  scratchPosition: ['调整浮签在内容区的高度，0 靠上、100 靠下。也可以在列表边缘上下拖动浮签。', 'Move the handle from the top (0) to the bottom (100). You can also drag it along the edge of the list.'],
  playerMaterial: [
    '只在展开音频播放页时改变窗口背景，返回曲库自动恢复主窗口材质。透明窗口需重启生效。',
    'Override the background on the audio player page. Returning restores the main material. Transparent windows require a restart.'
  ],
  miniClickThrough: [
    '点击会落到迷你窗口下方。可从托盘解锁，或回到主窗口后在命令面板解锁。托盘不可用时保持可点击。',
    'Clicks pass through the mini player. Unlock it from the tray or the command palette in the main window. Requires the tray.'
  ],
  miniSkipTaskbar: ['只隐藏迷你窗口图标。托盘不可用时保留任务栏入口。', 'Hide only the mini player icon. It stays visible if the tray is unavailable.'],
  miniNext: ['指针移出后显示下一句。播放到最后一句时自动收起。', 'Show the next line when idle. It disappears at the end of the lyrics.'],
  miniCurrentRow: ['没有所选内容时回到当前句原文。', 'Fall back to the current original line if unavailable.'],
  miniCurrentExtra: ['自动跟随歌词设置，优先译文，其次音译。仅显示一组时，缺失的自动副行可显示下一句。重复文字只显示一次。', 'Auto uses enabled translations, then romaji. With one pair, the next lyric can fill an empty Auto row. Duplicate text is hidden.'],
  miniNextRow: ['下一句的主要文字。没有所选内容时回到原文。', 'Main text for the upcoming line. Falls back to the original.'],
  miniNextExtra: ['自动跟随歌词设置，优先译文，其次音译。缺失或与主行重复时收起。', 'Auto uses enabled translations, then romaji. Missing or repeated text is hidden.'],
  miniTextShade: ['为闲置时的歌词增加深色底衬，提高亮色背景下的可读性。', 'Add a dark backing behind idle lyrics for contrast on bright artwork.'],
  miniExpandCover: ['移开指针后放大封面，指针移回或按 Tab 时恢复控制区。', 'Enlarge artwork when idle. Move the pointer back or press Tab to restore controls.'],
  showSongPlays: [
    '在搜索、推荐、详情列表、曲库和播放队列显示音源提供的歌曲播放量。没有统计时留空，歌曲信息页仍可查看已有数据。',
    'Show available song plays in search, recommendations, detail lists, the library and queue. Missing values stay blank. Track details always show available counts.'
  ],
  showTabText: [
    '在侧栏图标旁显示名称。关闭可为主内容留出更多宽度。',
    'Label sidebar icons with their names. Hide labels to give the main view more space.'
  ],
  remaining: [
    '在进度条旁显示距歌曲结束的时间，再次切换可查看总时长。',
    'Show the time left in the song instead of its total duration.'
  ],
  miniCompatibility: [
    '如果只出现任务栏图标，开启后重新进入迷你模式。小窗将使用不透明背景并关闭原生裁切动画，不改变主窗口的硬件加速设置。关闭后恢复自动选择。',
    'If only the taskbar icon appears, enable this and reopen the mini player. Uses an opaque window without native clipping. Hardware acceleration elsewhere is unchanged. Turn off for automatic selection.'
  ],
  miniTop: [
    '让迷你播放器浮在其他普通窗口上方，方便随时控制播放。',
    'Keep the mini player above regular windows for quick playback access.'
  ],
  miniEdge: [
    '记录迷你播放器停靠的屏幕边缘。拖离边缘即可自由摆放。',
    'Remember the edge where the mini player docks. Drag away to position it freely.'
  ],
  miniPosition: [
    '沿停靠边缘从左到右或从上到下调整。双击滑块回到 50% 居中，也可直接拖动窗口。',
    'Adjust along the edge from left to right or top to bottom. Double-click the slider to center, or drag the player directly.'
  ],
  islandRemember: [
    '只在本机记住播放条、横卡和竖卡的位置、方向、锁定和贴靠。重新打开仍从轻音开始。',
    'Keep the strip, both card positions, orientation, lock and docking on this device. Reopening starts with LightMusic.'
  ],
  islandLock: [
    '防止误拖播放条和卡片。仍能控制播放、找回或重置音乐岛。',
    'Prevent accidental moves. Playback, recovery and reset remain available.'
  ],
  islandLyricOnly: [
    '贴靠任务栏时隐藏封面、控制按钮和频谱，只保留当前歌词文字。点击歌词仍可展开音乐卡片，展开卡片的内容不变。',
    'When docked to the taskbar, hide the cover, controls and visualizer and keep only the current lyric text. Click the lyric to expand the Music Island card. The expanded card is unchanged.'
  ],
  islandLyricAlign: [
    '只影响任务栏歌词文字模式。选择文字在音乐岛内靠左、居中或靠右显示，展开音乐卡片后恢复卡片布局。',
    'Only affects lyrics-only taskbar mode. Align the lyric text left, center or right inside the strip. The expanded Music Island card keeps its own layout.'
  ],
  islandLyricBackground: [
    '控制任务栏歌词文字模式的圆角背景和边框。关闭后只保留歌词文字，展开音乐卡片后仍使用卡片背景。',
    'Controls the rounded background and border in lyrics-only taskbar mode. Turn it off to keep only the lyric text. The expanded Music Island card keeps its background.'
  ],
  islandLyricSize: [
    '只影响任务栏歌词文字模式。调整当前歌词的字号，范围为 11 至 22 像素，展开音乐卡片后恢复卡片字号。',
    'Only affects lyrics-only taskbar mode. Adjust the current lyric size from 11 to 22 pixels. The expanded Music Island card keeps its own type scale.'
  ],
  miniWidth: [
    '加宽迷你窗口可显示更长的曲名和歌词，缩窄可减少遮挡。',
    'Widen the mini player for longer titles and lyrics or narrow it to cover less of the screen.'
  ],
  miniLyric: [
    '在迷你窗口中显示当前演唱的歌词，随播放进度更新。歌词没有时间轴时显示首行。',
    'Follow the current lyric line in the mini player. Untimed lyrics show the first line.'
  ],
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
  scene: [
    '先选要编辑的界面。未单独设置的场景沿用主界面背景。',
    'Select the view to edit. Scenes without overrides inherit the main background.'
  ],
  recipes: [
    '将一组背景参数应用到当前场景。可以继续微调，并在下方保存为个人预设。',
    'Apply a group of background settings to this scene. Fine-tune it and save your own preset below.'
  ],
  source: [
    '决定背景使用的图像或颜色。选择封面时，背景会随播放歌曲变化。',
    'Choose the image or color for the backdrop. Cover art follows the current track.'
  ],
  color: ['指定纯色背景的底色。', 'Choose the base color for a solid background.'],
  texture: [
    '选择如何处理背景素材。原图保留细节，取色与渐变强调色彩。',
    'Choose how the source is rendered. Original preserves detail, while sampled colors and gradients emphasize the palette.'
  ],
  motion: [
    '选择基础运动。音乐律动仅跟随音频，其他动态效果可叠加频谱联动。选择静止会关闭联动。',
    'Audio follows the music alone. Other motion styles can also react to sound. Still turns the link off.'
  ],
  spectrumLink: [
    '按场景使用当前播放的频谱，隐藏频谱条也能生效。静止时开启会切到音乐律动，关闭后恢复静止。暂停、静音片段或缺少数据时平滑回落。',
    'Uses playback audio even when the spectrum is hidden. Enabling it on Still selects Audio. Turning it off restores Still. The effect settles during pauses, silence or missing data.'
  ],
  linkStyle: [
    '柔光只改变边缘色光。律动只用低频带动轻微缩放和纹理流速。融合同时使用两者。需要稳定画面时选择柔光。',
    'Glow changes only edge light. Pulse uses bass for a subtle zoom and texture speed. Blend combines both. Choose Glow to avoid extra movement.'
  ],
  linkAmount: [
    '只调整声音带来的变化，不改变音量和频谱样式。设为零停止联动，保留原有基础运动。',
    'Adjust how strongly sound affects the background. Zero stops the response without changing base motion, volume or spectrum style.'
  ],
  linkResponse: [
    '舒缓适合阅读歌词，灵敏更快跟随鼓点。所有档位都限制变化速度，避免单次尖峰引发闪烁。',
    'Gentle suits reading lyrics. Quick follows beats sooner. All modes limit sudden changes to soften isolated peaks.'
  ],
  adaptive: [
    '根据画面亮度调整文字与背景的对比度，需要同时启用全局可读性选项。',
    'Adapt contrast to the scene brightness. The global readability setting must also be on.'
  ],
  saturation: [
    '100 保留原色，调低趋近灰度，调高让色彩更鲜艳。',
    '100 keeps the original colors. Lower values approach grayscale, higher values intensify colors.'
  ],
  hue: [
    '沿色环旋转背景颜色。0 和 360 度均保留原来的色相。',
    'Rotate background colors around the color wheel. Both 0 and 360 degrees keep the original hue.'
  ],
  brightness: [
    '100 为原始亮度。调低让背景更暗，调高让暗部更明亮。',
    '100 keeps the original brightness. Lower it to darken the image or raise it to brighten shadows.'
  ],
  contrast: [
    '增加明暗差异可突出层次，降低差异能让背景更柔和。',
    'Increase the difference between light and dark areas or reduce it for a softer image.'
  ],
  temperature: [
    '改变背景的冷暖倾向。以 0 为中性，便于和当前主题配色协调。',
    'Shift the image toward cooler or warmer tones to match the theme. Zero is neutral.'
  ],
  vignette: [
    '压暗画面边缘，将视线引向中央。0 关闭暗角。',
    'Darken the edges to draw attention to the center. Zero removes the vignette.'
  ],
  grain: [
    '叠加细微颗粒，缓解大面积渐变过于平滑的观感。0 关闭颗粒。',
    'Add fine grain to smooth gradients. Set to zero for a clean image.'
  ],
  zoom: [
    '放大背景以突出主体，画面边缘会相应裁切。',
    'Magnify the background to emphasize its subject, cropping more from the edges.'
  ],
  motionSpeed: [
    '改变背景动画的快慢，100 为常速。仅影响背景运动。',
    'Set background animation speed. 100 is normal. Playback speed stays the same.'
  ],
  strength: [
    '改变背景运动的幅度。调低能减轻阅读歌词时的视觉干扰。',
    'Set how far background elements move. Lower it for less distraction behind lyrics.'
  ],
  motionFade: [
    '设置切换背景时的过渡时长。单位为毫秒，0 表示立即切换。',
    'Set the transition between backgrounds in milliseconds. Zero switches immediately.'
  ],
  fps: [
    '限制动态背景的刷新率。降低可减少资源占用，频谱帧率单独设置。',
    'Limit background frames per second to reduce load. The spectrum has its own limit.'
  ],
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
