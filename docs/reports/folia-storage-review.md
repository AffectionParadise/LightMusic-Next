# Folia 设置复核 · 分享、曲库、缓存与同步

核对基线为 [Folia 20381e2](https://github.com/chthollyphile/folia-major/tree/20381e2ad5faa65f5effd6419c918ab10c8d1761)。下表沿用[差异清单](folia-settings-gap.md)编号。对照文件的 Git blob 已逐一与该提交的目录索引核验。

## 功能与兼容边界

- 编号与上游实现 A9 [ConfigTransferRows.tsx](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/components/modal/settings/pages/storage/ConfigTransferRows.tsx) · [appearanceCodec.ts](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/utils/appearanceCodec.ts)
  - 轻音中的入口与改动 存储与备份 → 导入与备份 → 分享与分组迁移。分享码与文件分区。复制时可附带内置主题，使用自定义主题时标明不附带。粘贴后按 Enter 预览，Esc 清空，取消后回到触发控件
  - 兼容边界 继续生成轻音 LM1。新增读取 `folia-theme://` 和外观 JSON，按兼容性映射舞台模式、透明度、字号比例、翻译、随机效果、跟随系统及歌曲卡片。将卡片的[相对坐标](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/utils/nowPlayingCardPosition.ts)转换成百分比，显示时长沿用播放器范围。跳过 OBS 发布开关、Folia 专用主题、字体、网络资源和未映射参数
- 编号与上游实现 B4 [IgnoreRulesGroup.tsx](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/components/modal/settings/pages/localLibrary/IgnoreRulesGroup.tsx)
  - 轻音中的入口与改动 本地曲库 → 登记目录 → 忽略规则 → 磁盘规则文件。可选择登记目录下的子目录，新建或编辑其 `.foliaignore`。取消有改动的草稿需确认。写入前重新核对文件版本，单独确认是否移出已入库歌曲
  - 兼容边界 仅接受根规则、上次扫描发现的文件或系统目录选择器选定的子目录。拒绝越界路径和硬链接。预览基于现有曲库，保留原文件与其他歌单
- 编号与上游实现 B5 [AllSettingsImportDialog.tsx](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/components/modal/settings/pages/storage/AllSettingsImportDialog.tsx) · [settingDestinations.ts](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/services/settingsTransfer/settingDestinations.ts)
  - 轻音中的入口与改动 分享与分组迁移 → 选择导出分组。常规宽度三列两行，窄屏两列或一列。整卡多选，支持全选、取消全选和空选择禁用。差异预览只展示实际变化，独立保存导出的勾选状态
  - 兼容边界 保留轻音显示偏好和分组设置 JSON。读取 Folia `folia-settings` v1 的兼容字段。按[显式映射](../../src/main/preferences/foliaPreferences.ts)识别分组和类型，跳过网络、凭据、插件、历史保留策略和其他不兼容项。预览 10 分钟有效，所选项改变后重新预览
- 编号与上游实现 B11 [SourcesPage.tsx](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/components/modal/settings/pages/SourcesPage.tsx)
  - 轻音中的入口与改动 存储与备份 → 空间占用 → 按音源查看。支持筛选名称、仅看有记录和共享计数。清理某一来源后，其他来源正在加载的歌词仍可按策略进入缓存
  - 兼容边界 统计可归属的目录、详情和歌词记录。模块加载状态不代表网络可访问。共享记录和登录状态不随单个来源清理。未引入 Folia 的模组安装器
- 编号与上游实现 B12 [storage/options.ts](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/components/modal/settings/pages/storage/options.ts)
  - 轻音中的入口与改动 空间占用 → 独立清理。在线歌单、在线歌词、AutoMix 特征分别清理。音频分析行明确说明清理的是曲库中未使用的响度测量。封面和音频沿用现有磁盘与内存类别
  - 兼容边界 歌词仅计算可复用文本的序列化大小。没有独立容量的项目按记录数统计。保留当前混音衔接、已应用响度和播放标记
- 编号与上游实现 C5 [useSyncServer.ts](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/components/modal/settings/pages/integration/useSyncServer.ts) · [syncArchive.ts](https://github.com/chthollyphile/folia-major/blob/20381e2ad5faa65f5effd6419c918ab10c8d1761/src/services/sync/syncArchive.ts)
  - 轻音中的入口与改动 连接与集成 → 同步与动态 → Folia 主题同步库。可读 ZIP 和 JSON，导出 ZIP。重复记录取最新有效时间，预览标明已有绑定和超出容量的数量。发送曲目标识与写入远端各需确认
  - 兼容边界 支持可唯一匹配的本地歌曲和网易云单曲。按当前明暗模式导入配色。导入离线库不会自动推送。在线操作仅针对当前歌曲，未实现全库自动双向同步

## 验证与复现

本轮定向单测与两轮 Electron 桌面验证通过。第二轮检查中文 3 × 2 分组、英文最窄窗口 2 × 3 分组、键盘多选与焦点归还，并核对了导出范围、预览取消、子目录写入和同步库往返。

- `npm test -- tests/unit/portable-settings.test.ts tests/unit/local-library.test.ts tests/unit/storage.test.ts tests/unit/memory-sync.test.ts` 覆盖分享码、设置文件、分组选择、旧配置、子目录范围、硬链接、规则覆盖顺序、缓存过期与在途清理、重复主题、归档和同步确认。网络部分使用回环 HTTP 服务和测试数据。
- 按[开发说明](../development.md)构建后，运行 `node tests/e2e/portable-settings.mjs`。脚本创建独立资料目录，使用合成曲目，以系统文件选择器替身指定临时路径。可将 `LIGHTMUSIC_SHOTS` 设为截图目录，对照中文常规宽度与英文 690 × 490 窗口。生成分享码时直接读取命令结果，保留系统剪贴板。
- 这些检查不覆盖真实远端同步账号、全部 Folia 版本、发行安装包或系统剪贴板权限。操作和恢复见[存储与备份](../guides/storage.md)、[本地曲库](../guides/local-library.md)与[连接](../guides/connections.md)。
