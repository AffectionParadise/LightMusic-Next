# 内置音源的拆装与验证

[音源目录](../../src/services/sources/)按平台分组。默认构建含 19 个模块。目录名使用小写，平台代码、持久化 ID 和接口参数保留大写。修改目录后重新构建，运行中的播放器不会扫描磁盘或执行用户放入的代码。导入的 LX 脚本继续由原有脚本环境管理。

## 目录和职责

| 文件 | 负责的内容 |
| --- | --- |
| [shared/sources.ts](../../src/shared/sources.ts) | 保留源代码、名称和旧版数字编号。只把已安装音源的清单提供给界面和设置 |
| [manifest.ts](../../src/services/sources/kg/manifest.ts) | 纯数据，声明搜索分组、目录页类型、展示顺序、播放、视频、歌词及可选热榜编号 |
| [index.ts](../../src/services/sources/kg/index.ts) | 将该平台支持的实现按 [SourceAdapter](../../src/services/sources/contract.ts) 组合成一个适配器 |
| search.ts、browse.ts、hints.ts | 平台搜索、字段转换、目录、热词和联想。各平台按能力提供文件 |
| lyrics.ts、playback.ts | 原生歌词、地址解析、音质和可用性判断。论坛模块共用嵌入媒体及歌词处理 |
| [registry.ts](../../src/services/sources/registry.ts) | 主进程通过 Vite 收集入口，检查声明与实现的播放、歌词能力是否一致 |
| [mediaPolicy.ts](../../src/services/media/mediaPolicy.ts) | 集中处理媒体主机和路径、访问限制、试听拒绝及同档备用地址 |

## 减少构建所含的音源

1. 在用于构建的源码副本中，排除目标平台的完整子目录。例如排除 `src/services/sources/kg/` 可去掉酷狗。只删入口、遗漏清单会触发启动校验。
2. 保留 [channels](../../src/shared/sources.ts) 中的旧身份及顺序。曾导入的歌曲仍保留来源字段。恢复相同目录并重新构建可再次使用该平台。
3. 运行 `npm run typecheck` 和 `npm run build`。搜索、推荐目录、歌词与播放都会按剩余清单分派。旧来源无法解析时仍可使用其他已安装音源的换源功能，前提是能找到匹配曲目。
4. 默认完整源码可运行 `npm run test:source-modules`。测试在临时副本中分别排除 7 个、12 个和全部 19 个目录，验证 Vite 模块装载、旧编号、分类、搜索、链接、歌词及播放拒绝。临时副本使用服务层和共享模块，不会修改原目录。完整平台的接口用例应在完整源码中运行。

## 接入一个平台

- 在稳定身份表末尾增加唯一代码。新增对应目录和只读清单，沿用现有分组并设置独立的目录排序值。
- 入口通过 `satisfies SourceAdapter` 校验类型。搜索和目录返回标准曲目或实体，未实现的可选能力保持缺省。请求沿用调用方的 AbortSignal。不要在另一个音源目录中直接引用此平台。
- 映射歌曲时保留曲目 ID、艺人、专辑、时长、音质和各编码的文件标识，忽略目录的会员、计费和下载标志。旧歌单携带这些字段时，请求档位和换源候选应与新歌单一致。
- 纯地址用 media，带分段清单、交付格式或增强音质信息的流用 link。媒体接口明确返回的试听、付费或下载限制需要原样传递。新增媒体域名时同时补上允许和拒绝用例。
- 为图标、实体跳转、扩展资料、评论等需要平台标识的共享功能补充映射。运行类型检查、单元测试、移除测试和所接平台的真实接口检查。

## 共享范围

跨源排序和匹配、曲库兼容、评论和资料扩展、部分签名请求、缓存、HLS、Java 解析器与 LX 接入仍是共享服务。按目录移除可关闭平台入口和相应的请求分派。共享服务可能保留平台协议和标识。该测试不衡量包体积，也不代表外部平台当前在线。

## English summary

Each built-in provider lives under `src/services/sources/<lowercase-id>/`. Vite collects data-only manifests for the UI and typed adapters for the main process. Omit an entire provider directory from a build copy and rebuild. Keep the legacy ID table in its original order. Restore the folder to re-enable it. The player does not load provider folders at runtime.

Run `npm run test:source-modules` in a full checkout to exercise three reduced configurations. The checks use temporary copies and make no live API availability claims. Matching, access policy, some platform helpers, metadata extensions and LX integration remain shared.
