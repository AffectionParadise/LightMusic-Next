# 音源配置与多格式导入实测

2026-12-28，在 Windows 的独立轻音资料中测试。[操作说明](../guides/lyrics-and-sources.md#lx-自定义音源) · [声库网站](https://hebijunge.github.io/musicfree-plugins/) · [仓库说明](https://github.com/hebijunge/musicfree-plugins)

## 样本与结论

读取当日公开清单和离线包，逐个比对脚本内容摘要、注册格式和重新启动后的列表。复测时请使用当日文件重新统计，页面标注可能滞后。清单中的同一音源在不同插件协议下分别计数。下表的「可启用」表示插件注册了解析入口，且平台标识能对应到轻音。没有请求歌曲媒体、验证实际播放或下载权限，也没有安装这些第三方播放器。

| 格式 | 公开脚本入库 | 离线包入库 | 可启用 | 取样入口 |
| --- | ---: | ---: | ---: | --- |
| MusicFree、MusicFreeDesktop、PrismAura 共用 | 59 | 58 | 6 | [完整清单](https://hebijunge.github.io/musicfree-plugins/plugins.json) |
| 洛雪 LX | 1 | 单独导入 JS | 1 | [六源合一](https://hebijunge.github.io/musicfree-plugins/lx-list.json) |
| 澜音 Ceru v2 | 55 | 55 | 6 | [v2 清单](https://hebijunge.github.io/musicfree-plugins/ceru-list.json) |
| 澜音 Ceru v3 | 55 | 55 | 6 | [v3 清单](https://hebijunge.github.io/musicfree-plugins/ceru-list-v3.json) |
| Baka V2 | 56 | 56 | 6 | [Provider 清单](https://hebijunge.github.io/musicfree-plugins/baka-list.json) |
| MyGo Music | 1 | 单独导入 JS | 0 | [仓库补充入口](https://github.com/hebijunge/mygo-music-plugin) |

MusicFree 完整清单额外含 Audius。Baka 页面标注 58，实取清单和完整包各含 56。在线文件集共 227 项，四个完整离线包加两份独立脚本共 226 项。两组均在新资料下重新打开应用，格式、顺序、摘要和启用状态一致。离线包版本可能和实时订阅不同。

25 个插件声明了可对应到内置平台的解析能力。其余 202 个保留在「仅管理」，包括需要聚合曲目编号的 MyGo。导入是一次性操作，不会创建定期下载任务。注册不代表原宿主的搜索、账号、加密辅助库等所有能力都能运行。

## 回归方法

1. 运行 `npm test -- tests/unit/source-packages.test.ts tests/unit/lx-import.test.ts`，核对订阅、完整性校验、大小边界、临时断线、取消和命令参数。运行 `npm run build`，再运行 `node tests/e2e/lx-ui.mjs`，用离线脚本复查设置及主菜单的入口、备份恢复和插件隔离。
2. 联网复查时使用独立的 `LIGHTMUSIC_PROFILE`。在「主菜单 → 音源配置 → 链接导入」依次选择上表预设，确认只导入可信脚本。按格式检索，与下载清单及版本核对。脚本有声明摘要时按原始字节校验。插件初始化可能对外请求，请勿使用含个人账号的资料。
3. 新建一份独立资料，用「导入文件」选择各完整 ZIP 和两份独立 JS。重新启动后核对所有条目。重复导入相同脚本时保留一份。导入过程中取消，复查原先启用项和已保存内容均未变化。
4. 在 100%、125%、150%、175%、200% 应用缩放下核对中英文，切换「全部」「可启用」「仅管理」，搜索、展开、重新校验并用 Esc 返回。最小模拟 CSS 视口为 430 × 270。未覆盖实体多屏、其他操作系统及安装包。

MyGo 原始文件主机发生过连接超时。仅该仓库的清单和入口脚本允许在临时错误后从 GitHub 官方内容接口读取同分支同路径。核对过两条路径的文件摘要一致。取消、地址不合规、摘要不匹配等情况不会切换下载地址。
