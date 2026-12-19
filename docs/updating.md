# 跨平台更新与回滚

从 0.19.1 开始，启动约 12 秒后自动检查稳定版。有可用更新时，主窗口显示当前版本、目标版本和说明。最小化或托盘启动不会弹出对话框。也可以在「设置 → 关于」手动检查。0.19.1 支持 Windows x64。从 0.20.0 开始支持 Windows、macOS 和 Linux 的 x64 和 ARM64 发行包。开发环境关闭安装功能。

「常规 → 语言与更新」可关闭启动检查，或选择自动下载。默认仅检查。开启自动下载后，启动检查找到新版会在后台下载并校验，安装前仍需确认。选择「稍后安装」可在下一次检查同一签名版本时复用已校验的包。关闭启动检查后只能手动检查。

旧客户端对文件名和包类型有严格限制，请从发行页手动迁移一次。完全退出程序后先[备份资料](guides/backup.md)。Windows 运行安装向导，macOS 和 Linux 解压完整应用。确认曲库和下载记录无误后再处理旧目录。

## 发布与信任

[固定配置](../resources/update.json) 内置 Ed25519 公钥与 GitHub 仓库地址。主进程读取 main 分支的 `docs/latest-<平台>-<架构>.json`（win、mac 或 linux，x64 或 arm64）。仅接受签名匹配、平台和架构一致、比当前版本新的包。下载路径由签名版本和固定文件名组成，精确指向该版本的 Release。清单不接受重定向，文件允许一次跳转到 GitHub 指定的 HTTPS 资源域名。不会用页面或清单提供的任意链接替换下载源。

发行包与清单统一使用 `LightMusic-Next-` 前缀。Windows 更新复用同一份 NSIS 安装包，先验证清单签名、文件大小和 SHA-256，再将应用提取到临时目录，供辅助进程切换及回滚。

### 发布者操作

1. 同步 package.json、package-lock.json 和 [发布说明](release.md)，完成类型检查、单元测试、更新器测试和安装包及归档验收。正式版本号应未被使用，例如 `v0.22.0`。
2. 推送发行标签或在 main 更新 `.github/release-request.txt` 触发[发布工作流](../.github/workflows/release.yml)。每种平台执行原生编译、签名与回滚演练、实际启动和 LX 播放测试。六项任务全部成功后发布六个应用包、源码归档及校验文件。从 main 发布时由工作流在验收后创建标签。macOS Intel 使用 macOS 26，Apple Silicon 使用上次发布通过验收的 macOS 15。若执行机不足，在 Actions 重新运行失败任务时分别切换到 macOS 15 和 macOS 26 的同架构镜像。
3. 验证 Release 和运行记录后，发布者可在保存私钥的电脑执行 `npm run update:sign -- --published`。它读取官方 API 的文件大小和 SHA-256，并验证配套散列文件的摘要。也可将全部正式应用归档与散列文件放到同版本源码目录的 dist 后执行 `npm run update:sign`。将六个已验签的 `docs/latest-*.json` 一次提交到 main。推送会触发[正式包升级实测](../.github/workflows/verify-updates.yml)。不向 Actions 提供发布密钥。
4. 发布私钥由 Windows DPAPI 绑定到发布账户，存放于 `%LOCALAPPDATA%\LightMusic-Next\publisher\update-ed25519.dpapi`。请妥善备份发布账户及其密钥恢复环境。单独复制密文不能保证异机恢复。不要把私钥文件放进仓库、工作流或安装包。更换公钥需要由旧密钥签发过渡版本。若丢失旧密钥，已有客户端需手动迁移。

如果仅 Apple Silicon 因 GitHub 无可用执行机而失败，可在原任务的产物过期前，将该次 main 推送的工作流 ID 和完整提交 SHA 写入 [.github/resume-release.json](../.github/resume-release.json) 并推送，或在配置未变时手动运行[定向重试](../.github/workflows/resume.yml)。重试请求可通过 `runner` 在 `macos-26`（默认）、`macos-15` 和 `xcode-27` 三种 Apple Silicon 执行机之间切换。工作流核对仓库、分支、提交、其他五项成功记录、零执行步骤和 GitHub 的机器分配失败注释，随后在同一提交重测 Apple Silicon。六项均通过、14 个文件完整且校验一致后才创建 Release。编译、签名或播放测试失败需要先修复，再走完整构建流程。

更新清单签名与 Windows 可执行文件签名相互独立。仅本机回环测试允许 127.0.0.1 的 HTTP 服务。

服务端返回 UTF-8 JSON，字段 payload 是原始清单字节的 Base64，signature 是对同一字节序列的 Ed25519 签名再编码为 Base64。清单内容须包含以下字段。

| 字段 | 约束 |
| --- | --- |
| appId | org.lightmusic.desktop.electron |
| kind | Windows 使用 `electron-nsis`，macOS 与 Linux 使用 `electron-portable` |
| platform、arch | win32、darwin 或 linux，x64 或 arm64，必须与当前进程一致 |
| version | 三段数字版本，必须高于本地版本 |
| file | 固定平台和架构文件名。Windows 使用 EXE，macOS 与 Linux 使用 tar.gz |
| size、sha256 | 实际字节数，低于 1 GiB，以及 64 位小写十六进制 SHA-256 |
| notes | 字符串更新说明，最长 8000 字符 |

检查清单时限制 32 KiB，拒绝重定向。下载时校验长度和散列。下载失败时清理未完成的压缩包。安装前再次验证内容以及归档入口，拒绝路径越界、未授权链接、JAR、缺少应用文件和自带用户数据的包。

## 替换与恢复

需要安装目录的上级目录可写。macOS 保留应用框架内部链接，解压后校验应用签名。Linux 保留原有权限位。三种系统的配置都保存在用户目录。程序把新版本和辅助进程放在同卷新建的 `.lightmusic-*` 目录中。辅助进程等主进程退出，保留旧程序到 previous，切换目录，然后启动新程序。主界面加载后写入该次启动的随机确认标记。45 秒内未确认或提前退出会尝试恢复旧目录和数据。文件锁、断电及磁盘失败可能阻止自动恢复。程序不会自动删除 previous、失败副本或未完成的临时目录。

如遇启动失败，先退出所有轻音进程，将安装目录和对应暂存目录完整备份，核对 `broker/failure.log`、previous、failed 以及各自的 LightMusic Data。保留含有最新曲库的数据副本，用旧程序和已确认的数据在另一个可写目录恢复。用户自己指定的下载位置不随安装目录移动。

## 验证范围

- `npm run test:updater` 使用内存临时密钥和仅本机测试服务，覆盖版本、签名、格式、架构、路径、损坏、保留数据、失败回滚和成功替换。
- `npm run smoke:packaged` 在新建的临时目录中用本地产物和一次性密钥执行归档验证与替换，再启动真实应用并检查版本确认标记。原安装位置使用测试目录。
- `npm run test:platform` 在六种目标上分别解压真实产物、拒绝其他架构的清单、验证失败回滚和重启确认，并测试 LX 选择与播放。测试使用临时配置，未对用户真实安装执行进程接管，也未模拟断电。
- [正式包升级实测](../tests/integration/release-update.mjs) 只在一次性 GitHub 托管环境运行。首次切换文件名时，旧客户端无法自动升级，测试改为核对两份签名清单，下载、提取并启动新包，使用包内模块检查公开更新源。此后的同格式升级用发行标签中保留的上一份签名清单安装上一正式版，通过原程序开启自动下载，等启动检查读取公开地址，再用旧版更新模块校验、解压和替换。测试启动新版，验证原配置、启动确认和再次检查的结果。测试脚本负责关闭、重启应用，不操作用户的安装确认弹窗。单独重测时传入包含上一版已签名清单的提交 SHA。
