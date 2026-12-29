import type { Shared } from '../../lib/appContract'
import { Icon } from '../../ui/Controls'
import { Choice, MenuButton } from '../../ui/Popups'
import { displayChord } from '../../../../shared/commandKeys'

type MainMenuProps = Pick<Shared, 's' | 'en' | 'send' | 'open'> & {
  launchPalette: () => void
  paletteShortcut: string | false | undefined
}

export function MainMenu({ s, en, send, open, launchPalette, paletteShortcut }: MainMenuProps) {
  const p = s.prefs
  const cn = (zh: string, eng: string) => en ? eng : zh
  return (
    <MenuButton
      title={cn('主菜单', 'Main menu')}
      menuClass="main-menu"
      content={
        <>
          <Choice icon="commandPalette" click={() => launchPalette()}>
            {cn('命令面板', 'Command palette')}
            {paletteShortcut && <kbd aria-hidden>{displayChord(paletteShortcut)}</kbd>}
          </Choice>
          <hr />
          <div className="menu-heading">{cn('本地音乐', 'Local music')}</div>
          <Choice icon="file" click={() => send({ type: 'files' })}>
            {cn('添加歌曲文件', 'Add files')}
          </Choice>
          <Choice icon="addFolder" click={() => send({ type: 'folder' })}>
            {cn('添加文件夹', 'Add folder')}
          </Choice>
          <Choice icon="homeLibrary" click={() => open('homeLibrary')}>
            {cn('家庭媒体库', 'Home library')}
          </Choice>
          <Choice icon="podcast" click={() => open('podcast')}>
            {cn('播客订阅', 'Podcasts')}
          </Choice>
          <hr />
          <div className="menu-heading">{cn('播放与显示', 'Playback and display')}</div>
          <Choice
            icon="musicIsland"
            active={!!s.island}
            toggle
            click={() => send({ type: 'island' })}
          >
            {cn('音乐岛', 'Music Island')}
          </Choice>
          <Choice icon="findIsland" click={() => send({ type: 'islandPosition', action: 'find' })}>
            {cn('找回音乐岛', 'Move Music Island to this display')}
          </Choice>
          <Choice icon="desktop" active={s.desktop} toggle click={() => send({ type: 'desktop' })}>
            {cn('桌面歌词', 'Desktop lyrics')}
            {p.shortcutsOn && p.keyDesktop && <kbd aria-hidden>{displayChord(p.keyDesktop)}</kbd>}
          </Choice>
          <Choice icon="mini" click={() => send({ type: 'mini' })}>
            {cn('迷你模式', 'Mini player')}
            {p.shortcutsOn && p.keyMini && <kbd aria-hidden>{displayChord(p.keyMini)}</kbd>}
          </Choice>
          <Choice icon="mainLock" disabled={!s.windowing?.tray || s.windowing.wayland}
            hint={s.windowing?.wayland ? cn('原生 Wayland 不支持点击穿透。', 'Unavailable on native Wayland.') :
              !s.windowing?.tray ? cn('需要可用的系统托盘。', 'A working tray is required.') :
                cn('在顶部中央控制播放。按 Esc 或从托盘打开主窗口可解锁。', 'Control playback at the top center. Press Esc or open from the tray to unlock.')}
            click={() => send({type:'mainClickThrough',enabled:true})}>
            {cn('主窗口点击穿透', 'Main window click-through')}
          </Choice>
          <hr />
          <div className="menu-heading">{cn('应用与帮助', 'App and help')}</div>
          <Choice icon="settings" click={() => open('settings')}>
            {cn('设置', 'Settings')}
          </Choice>
          <Choice icon="sourceConfig" click={() => open('sourceConfig')}>
            {cn('音源配置', 'Source configuration')}
          </Choice>
          <Choice icon="users" click={() => open('settings:sources')}>
            {cn('音源账号', 'Music accounts')}
          </Choice>
          <Choice icon="updateApp" click={() => send({ type: 'updates' })}>
            {cn('检查更新', 'Check for updates')}
          </Choice>
          <Choice icon="donate" click={() => open('donate')}>
            {cn('捐赠', 'Donate')}
          </Choice>
          <Choice icon="settingsGuide" click={() => open('guide')}>
            {cn('首次使用指南', 'Quick start')}
          </Choice>
        </>
      }
    >
      <Icon name="menu" />
    </MenuButton>
  )
}
