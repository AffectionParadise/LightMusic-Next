import type { HelpSection } from './keys'

export const windowHelp = {
  cursorMode:['仅在音乐播放页空闲时生效，移动指针即可恢复。','On the music page, move the pointer to reveal it again.'],
  hideAudioProgress:['播放页隐藏时间条。仍可使用快捷键定位。','Hide the audio timeline. Seek shortcuts remain available.'],
  hideAudioTools:['在播放页隐藏右侧工具，仍可从命令面板操作。','Hide the right tools in the player. Commands remain available.'],
  persistentTransport:['Folia 底栏自动收起时保留播放和切歌键。','Keep transport controls visible while the Folia bar fades.'],
  persistentBack:['关闭后返回按钮随 Folia 播放栏隐藏，移动指针或按 Esc 即可返回。','When off, Back fades with the Folia bar. Move the pointer to reveal it or press Esc to return.'],
  barLayout: [
    '拖动或用方向键排序。曲目快捷操作显示在歌名旁，其他工具按顺序排列在工具行。分隔项后的按钮在悬停或键盘聚焦所在区域时显示。',
    'Drag or use the arrow keys to reorder. Track shortcuts sit beside the title. Other tools stay in the tool row. Hover or focus each group to reveal items after the divider.'
  ],
  barLift: [
    '拖动底栏上沿的手柄，或聚焦后按上下键。上移距离不超过窗口高度的一半，最多 2048 像素。窗口过矮时底栏会暂时下移，放大后恢复。按 Esc 取消拖动。',
    'Drag the top grip or focus it and use Up or Down. The bar can move up by half the window height, up to 2048 px. Short windows temporarily lower the bar. Enlarge the window to restore its position. Esc cancels a drag.'
  ],
  uiFont: [
    '为菜单、列表和设置选择预设、系统或导入字体。缺少的字形由系统字体补足。',
    'Choose a preset, installed or imported font for menus, lists and settings. System fonts supply missing characters.'
  ],
  uiZoomEnabled: ['仅改变主窗口内的字号、间距和控件大小。关闭后回到 100%，保留上次选择。','Scale text, spacing and controls in the main window. Turning this off restores 100% and keeps the last preset.'],
  uiZoomStep: ['小窗口会限制放大比例，拉大窗口即可恢复。迷你窗口与桌面歌词保持原来的大小。','Small windows limit magnification. Enlarge the window to restore your selection. The mini player and floating lyrics keep their size.'],
  minimizeToTray: ['最小化时将主窗口收进托盘。双击托盘图标或选择「打开 LightMusic」即可返回。','Hide the main window in the tray when minimized. Double-click its icon or choose Open LightMusic to return.'],
  mainTop: ['使主窗口保持在其他普通窗口上方，也可从托盘菜单切换。迷你窗口、桌面歌词和任务栏图标不受影响。Wayland 下不可用。','Keep the main window above normal windows. You can also toggle this in the tray menu. Mini player, desktop lyrics and taskbar visibility are independent. Unavailable on Wayland.'],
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
  ]
} satisfies HelpSection
