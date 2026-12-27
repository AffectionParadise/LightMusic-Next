# 命令面板和全局快捷键实测

2026-12-19，Electron 45.7.0。参见[英文命令速查](../guides/playback.md#英文命令速查)和[自定义按键](../guides/playback.md#自定义命令快捷键)。

## 完整播放器

[跨平台工作流](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/50505881121)在独立测试分支构建完整播放器，使用临时资料、合成 WAV 和静音输出。主窗口隐藏、所有播放器窗口均失焦后，测试向操作系统发送按键。通过条件包括实际静音状态变化、重新绑定后恢复音量、旧组合释放、后台唤起面板、执行英文 `mute`、再次失焦唤起和关闭快捷键后注销。测试还检查播放进度和按键接收记录。详见[测试脚本](../../tests/e2e/player-shortcuts.mjs)。

| 桌面环境 | 按键与验证方式 |
| --- | --- |
| Windows 本机 | [完整面板测试](../../tests/e2e/command-palette.mjs)中使用系统事件发送 Ctrl+F8<br>**结果**　后台静音、接收记录与解绑通过 |
| macOS 15 | CoreGraphics 发送 ⌘⇧K，改绑为 ⌘F8，再将 ⌘⇧K 绑定到面板<br>**结果**　通过 |
| Ubuntu 22.04 X11 | Xvfb 和 Openbox，xdotool 发送 Ctrl+Shift+K、Ctrl+Shift+J<br>**结果**　通过 |
| Debian 13 KDE Plasma 6 Wayland | 嵌套 KWin，按键与 X11 任务相同，检查桌面门户激活信号<br>**结果**　通过，门户至少发出四次激活信号 |
| [Ubuntu 24.04 KDE Plasma 5.27 Wayland](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/50504162781) | 门户返回成功状态，但分配的快捷键列表为空<br>**结果**　后台静音未触发 |

Wayland 任务只让宿主的 Xvfb 承载嵌套桌面和输入事件。播放器进程移除 `DISPLAY` 并指定 `--ozone-platform=wayland`，通过 KDE 的 GlobalShortcuts 门户接收按键。[测试桌面配置](../../tests/helpers/wayland-shortcuts.sh)使用独立的会话总线、配置目录和桌面入口。这里覆盖的是合成键盘事件、开发构建及上述桌面，未验证实体键盘、签名安装包、GNOME 或其他合成器的授权流程。

## 故障判断

- 设置中显示「等待首次按键」时，关闭设置、切到其他应用再试按。看到「本次启动已收到系统按键」表示系统回调确实到达。命令自身还需满足播放、选中曲目等条件。重新绑定、停用或重启后接收记录清除。
- Linux 启动时使用与安装入口一致的 `org.lightmusic.desktop.electron.desktop`。参见 [Electron 的 Linux 全局快捷键说明](https://www.electronjs.org/docs/latest/api/global-shortcut#usage-on-linux)。在 Wayland 上请确认桌面支持全局快捷键门户，并按系统提示确认。旧环境可检查系统设置中的按键分配，升级桌面门户或使用 X11 会话。不要仅凭 Electron 报告已注册就判定成功。
- macOS 如需使用功能键，请检查系统的 Fn 设置。自动化使用完整的修饰键按下及释放事件，功能键附带 SecondaryFn 标记。
- [独立注册模块测试](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/50502790003)另外覆盖注册冲突、前台释放、应用内按键隔离、重绑和退出清理。

## 命令覆盖范围

对照 Folia 0.8.4，将稍后再听、歌曲笔记、可视化样式、歌单操作、列表排序和音频输出接入项目现有控件。稍后再听保存为本地歌单，笔记保存为时间书签。保留原有单键映射，`:j` 打开队列，`:s` 收藏，`:u` 暂存，`:i` 写笔记，`:z` 选择样式。没有复刻 Folia 的侧边抽屉、私人 FM 服务和 Mod 市场。

- [命令注册表](../../src/shared/commandKeys.ts)管理可绑定的稳定标识。[单元测试](../../tests/unit/command-shortcuts.test.ts)检查英文名称、冲突、旧配置、重绑后失效回调和参数解析。
- 完整面板测试逐项比对命令和快捷键设置，另测中英文、窄窗口、按键录制、输入框、滑块、输入法组合状态和按住不放。检查条目和命名覆盖全部命令，实际执行测试选取代表性操作。

## 复测

在隔离桌面安装依赖后运行 `npm run build`。macOS 使用 `node tests/e2e/player-shortcuts.mjs mac`，需要允许测试进程发出键盘事件。Linux X11 需要 xdotool 和窗口管理器，使用 `node tests/e2e/player-shortcuts.mjs x11`。Wayland 使用测试分支的[完整工作流](https://github.com/AffectionParadise/LightMusic-Next/blob/ec3fa85aa2e244952b1231b26e1dd30a06f8fa29/.github/workflows/native-shortcuts.yml)在临时桌面内运行。不要在日常会话直接启动嵌套桌面脚本。

运行 `npm run test:commands` 检查命令面板。在 Windows 将环境变量 `LIGHTMUSIC_NATIVE_KEYS` 临时设为 `1` 可附加后台按键测试。单独验证系统注册模块可运行 `npm run test:shortcuts:native`。
