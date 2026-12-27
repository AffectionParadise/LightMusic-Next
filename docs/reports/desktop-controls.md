# 桌面控件跨平台核查

本轮核查对象是播放器自己绘制的控件。通过条件是悬停只出现一份主题提示，展开菜单时不遮住选项，指针操作不留下浏览器焦点框，按 Tab 或方向键仍可辨认当前控件，关闭浮层后焦点有去处。

## 回归入口

构建前先运行 `npm run lint` 与 `npm test -- tests/unit/themed-controls.test.ts`。构建后可在隔离的播放器资料上按表复测。测试生成本地素材，不需要登录或下载歌曲。

- **各窗口**
  - 运行方式 `node tests/e2e/window-controls.mjs`
  - 观察点 主菜单、异步 SVG、搜索下拉、迷你模式、桌面歌词与显示选项、音乐岛条形窗与展开卡及位置菜单、视频画中画
- **提示和表单**
  - 运行方式 `node tests/e2e/tooltips.mjs --controls-only`
  - 观察点 键盘提示、辅助名称、菜单互斥、动态标题、首个无效项和 Folia 参数文档
- **焦点**
  - 运行方式 `node tests/e2e/focus-rings.mjs`
  - 观察点 鼠标关闭、Esc、Tab 和 Shift+Tab、深浅色、强制颜色、搜索重试、封面选择及对话框焦点恢复
- **主界面**
  - 运行方式 `node tests/e2e/browser-ui.mjs`
  - 观察点 15 个导航入口，100%、125%、150%、200% 应用缩放，中英文和主题切换
- **设置**
  - 运行方式 `node tests/e2e/appearance.mjs --settings-ui`
  - 观察点 690 × 490 内容区下逐页检查中英文按钮、标签、说明、滑块与分段选择器
- **动效参数**
  - 运行方式 `node tests/e2e/studio.mjs --all`
  - 观察点 57 组参数页和预览文档、嵌套舞台、数值编辑、焦点与保存重启

[测试工作流](../../.github/workflows/player-ui.yml)使用完整 Electron 构建。[桌面启动脚本](../../tests/helpers/ui-desktop.sh)只用于隔离的 CI 桌面。X11 使用 Xvfb 和 Openbox。Wayland 使用 Weston，外层 Xvfb 仅承载合成器。启动播放器之前移除 `DISPLAY`，指定 Wayland 套接字，窗口用例还校验 Electron 的 Ozone 参数。作业摘要记录运行后端和 WebGL2 能力。macOS 的动效参数测试请求软件渲染，缺少 WebGL2 时会明确警告并继续检查文档控件。

## 复现与修复

- 在桌面歌词展开“显示选项”，停在分段按钮上。弹层内外的普通提示均应让位给选择面板。搜索候选列表遵循同一规则。
- 鼠标停在先显示图形、稍后插入 SVG 标题的按钮上。标题转为应用提示，保留已有辅助名称。只跟踪当前操作目标内的新增节点，避免遍历歌词和图表的每一帧。
- 将语言切为英文，在最小窗口进入“歌词”。桌面歌词的背景选择器曾占用 419 像素，超过 407 像素的可用宽度。调整后分段按钮可按可用宽度排版，长标签可换行。
- 在原生 Wayland 启动主窗口、切换迷你窗口、打开视频画中画。部分合成器在窗口显示前不会发送帧回调。主窗口同时监听页面加载完成，迷你窗口在实际控件挂载后设置显示兜底，画中画由发起窗口确认样式和画布已经就绪。原有托盘启动、关闭及会话检查继续生效。
- 粒子歌词在预览内还会打开一个沙箱文档。构建时将调参图标的原生 `title` 转为 `aria-label`，保留可访问名称和原版源码。
- 在 Folia 参数页点击数值，等待嵌套预览启动。预览造成的短暂失焦可以恢复，主动点击空白、按 Tab 或切到其他控件时不抢回焦点。

## 实测记录

测试快照基于 `6f594e2` 的播放器源码，叠加控件修复和测试。[提交 3dc71aa 的三端作业](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/51942433197)全部通过。测试仅在 `test/player-ui-20261226-181450` 分支运行，使用独立资料。窗口巡检直接启动完整 Electron 应用，不涉及安装包与系统更新。

| 桌面 | 实测环境 |
| --- | --- |
| Windows | 本机 x64，Electron 45.7.0<br>**结果**　七组窗口、提示与显示区域、下拉框和焦点、15 个页面、设置、托盘、表单、通用组件、57 组动效和重启保存通过 |
| macOS | [macOS 26 Intel 执行机](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/51942433197/job/160595804266)<br>**结果**　主要窗口、焦点、提示、下拉框和嵌套文档通过。执行机未提供 WebGL2，无法验证 GPU 特效绘制 |
| Linux X11 | [Ubuntu 22.04 与 Openbox](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/51942433197/job/160595804561)<br>**结果**　全部控件组与 57 组动效通过，确认连续打开选色器、直接保存和重启后的参数 |
| Linux Wayland | [Ubuntu 22.04 与 Weston](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/51942433197/job/160595804538)<br>**结果**　主窗口和迷你窗口首次显示、画中画、全部控件组与 57 组动效通过 |

[早期 X11 测试](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/51937461600/job/160580317982) 重新打开粒子舞台时未等待预览就绪，点击读数后未找到输入框。回归现将首次加载中的键盘编辑与渲染就绪后的鼠标操作分开验证。先用 Enter 激活输入框，确认预览载入后原节点仍持有焦点，再退出并用鼠标编辑、保存、重新打开和核对数值。[X11 复测](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/51938684988/job/160584010740)通过。

[同轮 Wayland](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/51938684988/job/160584010707) 在保存参数后等待样式列表超时。测试现在先等待读数与预览值都提交，再验证返回列表。对商籁额外模拟一次参数读取失败，检查数值保留、保存按钮可用以及再次保存后重启读回。测试不自动重试失败作业。

[X11 的直接保存检查](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/51940002072/job/160588164475)还复现过输入 73% 后保存的仍是 61%。父窗口发出保存请求时，内嵌文档可能还没收到失焦事件。参数页现在主动读取并提交当前输入值，随后到达的失焦事件不会重复提交。测试同时覆盖鼠标点保存与保持输入焦点直接触发保存。

[选色器复测](https://github.com/AffectionParadise/LightMusic-Next/actions/runs/51941177666/job/160591878466)发现，关闭父窗口中的选色器后，参数页通过独立消息接收取消结果。第二次点击前需检查按钮已收起、退出图层已清理，同时核对取消不改变原色、确认提交新色。

后续的 [Folia 动效与 WebGL2 验证](folia-macos-gpu.md)分别记录了 Apple Silicon 的实际绘制和 Intel 虚拟机无法创建上下文时的歌词显示结果。

## 范围边界

macOS 和 Linux 托盘菜单由系统提供。系统文件选择器、权限对话框和第三方登录页不注入播放器样式。OBS 输出与桌面背景只显示内容，隐藏的字体检查、脚本宿主与解码视图没有交互控件。虚拟桌面不能代表所有物理显卡、不同的 Wayland 合成器、多显示器或实际辅助功能设备。Windows 的窗口移动、最大化和缩放测试可另运行 `node tests/e2e/tooltips.mjs`。
