# LX 音源逐项验证

2026 年 12 月 17 日在 Windows 的隔离播放器中验证 [pdone/lx-music-source 的 2792bff 快照](https://github.com/pdone/lx-music-source/tree/2792bff97ef92fbc8239e1a46d782f71a646ed2e)。仓库中有 46 个 JS 文件。按原始字节的 SHA-256 去重后得到 27 份不同脚本，其中 19 份 `latest.js` 与同目录的版本文件完全一致。

| 范围 | 脚本数 | 导入和恢复成功 | 至少一个平台解码成功 | 成功解码的组合 / 实测组合 |
| --- | ---: | ---: | ---: | ---: |
| 当前版本 | 17 | 16 | 11 | 20 / 73 |
| 归档版本 | 2 | 1 | 0 | 0 / 2 |
| 其他历史版本 | 8 | 7 | 2 | 3 / 35 |
| 合计 | 27 | 24 | 13 | 23 / 110 |

**管理通过**表示播放器实际完成导入、停用、重新选用和 JS 导出，导出文件与原文件逐字节一致。随后导出整个库、移除所有项目并从 JSON 以停用状态重新导入，逐项比对脚本 ID。脚本通过初始化只代表它声明了可用平台和音质。

**播放通过**要求当前歌曲和会话匹配，LX 返回正在使用的脚本，播放器保持播放、时间超过 2 秒、音频频谱有信号，且未切换到其他音源。关闭自动换源、磁盘音频缓存和失败跳曲，选择 128 kbps 偏好。只计算 LX 本身的成功记录。表中数字是解析过程中记录的 HTTP 错误码，可能来自其中一个镜像。「失败」表示本次没有拿到可用的 LX 音频流且没有记录到 HTTP 错误码。「—」表示未声明支持或未完成初始化。

各平台用「茉莉花」检索一次，复用同一条平台内的歌曲样本。网易云为儿歌大全，QQ 音乐为宋祖英，酷狗为贝乐虎儿歌，酷我为儿歌，咪咕为银临与黄诗扶。每个平台都至少有一个脚本实际解码成功。结果仅适用于本次曲目、网络和测试时段，不能代表整库或所有音质。LX 接管在线歌曲播放解析，下载、视频和本地文件仍使用播放器原有流程。

## 当前音源

| 仓库目录与版本 | 管理 |
| --- | --- |
| [changqing · 1.3.0](https://github.com/pdone/lx-music-source/blob/2792bff97ef92fbc8239e1a46d782f71a646ed2e/changqing/latest.js) | 通过<br>**网易云**　失败<br>**QQ 音乐**　失败<br>**酷狗**　失败<br>**酷我**　失败<br>**咪咕**　失败 |
| [feichangdao · 5](https://github.com/pdone/lx-music-source/blob/2792bff97ef92fbc8239e1a46d782f71a646ed2e/feichangdao/latest.js) | 通过<br>**网易云**　**通过**<br>**QQ 音乐**　400<br>**酷狗**　400<br>**酷我**　**通过**<br>**咪咕**　404 |
| [fish · 1.9.0](https://github.com/pdone/lx-music-source/blob/2792bff97ef92fbc8239e1a46d782f71a646ed2e/fish/latest.js) | 通过<br>**网易云**　**通过**<br>**QQ 音乐**　失败<br>**酷狗**　**通过**<br>**酷我**　失败<br>**咪咕**　失败 |
| [flower · 1](https://github.com/pdone/lx-music-source/blob/2792bff97ef92fbc8239e1a46d782f71a646ed2e/flower/latest.js) | 通过<br>**网易云**　**通过**<br>**QQ 音乐**　**通过**<br>**酷狗**　400<br>**酷我**　**通过**<br>**咪咕**　**通过** |
| [grass · 1](https://github.com/pdone/lx-music-source/blob/2792bff97ef92fbc8239e1a46d782f71a646ed2e/grass/latest.js) | 通过<br>**网易云**　—<br>**QQ 音乐**　—<br>**酷狗**　—<br>**酷我**　**通过**<br>**咪咕**　— |
| [helloworld · 260925](https://github.com/pdone/lx-music-source/blob/2792bff97ef92fbc8239e1a46d782f71a646ed2e/helloworld/latest.js) | 通过<br>**网易云**　**通过**<br>**QQ 音乐**　502<br>**酷狗**　502<br>**酷我**　**通过**<br>**咪咕**　失败 |
| [huanyin · 3](https://github.com/pdone/lx-music-source/blob/2792bff97ef92fbc8239e1a46d782f71a646ed2e/huanyin/latest.js) | 通过<br>**网易云**　失败<br>**QQ 音乐**　失败<br>**酷狗**　—<br>**酷我**　失败<br>**咪咕**　失败 |
| [huibq · 1.2.0](https://github.com/pdone/lx-music-source/blob/2792bff97ef92fbc8239e1a46d782f71a646ed2e/huibq/latest.js) | 通过<br>**网易云**　失败<br>**QQ 音乐**　失败<br>**酷狗**　失败<br>**酷我**　失败<br>**咪咕**　失败 |
| [hyw · 1.2.0](https://github.com/pdone/lx-music-source/blob/2792bff97ef92fbc8239e1a46d782f71a646ed2e/hyw/latest.js) | 通过<br>**网易云**　502<br>**QQ 音乐**　502<br>**酷狗**　502<br>**酷我**　502<br>**咪咕**　502 |
| [jiexiang · 2.3.0](https://github.com/pdone/lx-music-source/blob/2792bff97ef92fbc8239e1a46d782f71a646ed2e/jiexiang/latest.js) | 通过<br>**网易云**　**通过**<br>**QQ 音乐**　失败<br>**酷狗**　429<br>**酷我**　404<br>**咪咕**　404 |
| [juhe · 3](https://github.com/pdone/lx-music-source/blob/2792bff97ef92fbc8239e1a46d782f71a646ed2e/juhe/latest.js) | 初始化 429<br>**网易云**　—<br>**QQ 音乐**　—<br>**酷狗**　—<br>**酷我**　—<br>**咪咕**　— |
| [qdy · 9.3](https://github.com/pdone/lx-music-source/blob/2792bff97ef92fbc8239e1a46d782f71a646ed2e/qdy/latest.js) | 通过<br>**网易云**　**通过**<br>**QQ 音乐**　400<br>**酷狗**　400<br>**酷我**　**通过**<br>**咪咕**　400 |
| [qingliang · 2.1.0](https://github.com/pdone/lx-music-source/blob/2792bff97ef92fbc8239e1a46d782f71a646ed2e/qingliang/latest.js) | 通过<br>**网易云**　**通过**<br>**QQ 音乐**　**通过**<br>**酷狗**　410<br>**酷我**　410<br>**咪咕**　— |
| [suyin · 1](https://github.com/pdone/lx-music-source/blob/2792bff97ef92fbc8239e1a46d782f71a646ed2e/suyin/latest.js) | 通过<br>**网易云**　失败<br>**QQ 音乐**　404<br>**酷狗**　—<br>**酷我**　**通过**<br>**咪咕**　失败 |
| [xinghai · 3.2.23](https://github.com/pdone/lx-music-source/blob/2792bff97ef92fbc8239e1a46d782f71a646ed2e/xinghai/latest.js) | 通过<br>**网易云**　**通过**<br>**QQ 音乐**　失败<br>**酷狗**　失败<br>**酷我**　**通过**<br>**咪咕**　失败 |
| [xinglan · 4.0.2](https://github.com/pdone/lx-music-source/blob/2792bff97ef92fbc8239e1a46d782f71a646ed2e/xinglan/latest.js) | 通过<br>**网易云**　404<br>**QQ 音乐**　502<br>**酷狗**　404<br>**酷我**　410<br>**咪咕**　502 |
| [yuningxi · 1.2.5](https://github.com/pdone/lx-music-source/blob/2792bff97ef92fbc8239e1a46d782f71a646ed2e/yuningxi/latest.js) | 通过<br>**网易云**　410<br>**QQ 音乐**　403<br>**酷狗**　失败<br>**酷我**　**通过**<br>**咪咕**　失败 |

## 归档音源

| 仓库目录与版本 | 管理 |
| --- | --- |
| [archive/ikun · 22](https://github.com/pdone/lx-music-source/blob/2792bff97ef92fbc8239e1a46d782f71a646ed2e/archive/ikun/latest.js) | 通过<br>**网易云**　失败<br>**QQ 音乐**　—<br>**酷狗**　—<br>**酷我**　失败<br>**咪咕**　— |
| [archive/sixyin · 1.2.1](https://github.com/pdone/lx-music-source/blob/2792bff97ef92fbc8239e1a46d782f71a646ed2e/archive/sixyin/latest.js) | 初始化地址受限<br>**网易云**　—<br>**QQ 音乐**　—<br>**酷狗**　—<br>**酷我**　—<br>**咪咕**　— |

## 其他历史版本

| 仓库目录与版本 | 管理 |
| --- | --- |
| [archive/ikun · 6](https://github.com/pdone/lx-music-source/blob/2792bff97ef92fbc8239e1a46d782f71a646ed2e/archive/ikun/6.js) | 通过<br>**网易云**　失败<br>**QQ 音乐**　失败<br>**酷狗**　失败<br>**酷我**　失败<br>**咪咕**　失败 |
| [archive/sixyin · 1.2.0](https://github.com/pdone/lx-music-source/blob/2792bff97ef92fbc8239e1a46d782f71a646ed2e/archive/sixyin/1.2.0.js) | 初始化地址受限<br>**网易云**　—<br>**QQ 音乐**　—<br>**酷狗**　—<br>**酷我**　—<br>**咪咕**　— |
| [xinghai · 2.3.15](https://github.com/pdone/lx-music-source/blob/2792bff97ef92fbc8239e1a46d782f71a646ed2e/xinghai/2.3.15.js) | 通过<br>**网易云**　**通过**<br>**QQ 音乐**　失败<br>**酷狗**　失败<br>**酷我**　失败<br>**咪咕**　失败 |
| [xinghai · 3.2.17](https://github.com/pdone/lx-music-source/blob/2792bff97ef92fbc8239e1a46d782f71a646ed2e/xinghai/3.2.17.js) | 通过<br>**网易云**　失败<br>**QQ 音乐**　失败<br>**酷狗**　失败<br>**酷我**　失败<br>**咪咕**　失败 |
| [xinghai · 3.2.18](https://github.com/pdone/lx-music-source/blob/2792bff97ef92fbc8239e1a46d782f71a646ed2e/xinghai/3.2.18.js) | 通过<br>**网易云**　失败<br>**QQ 音乐**　失败<br>**酷狗**　失败<br>**酷我**　失败<br>**咪咕**　失败 |
| [xinghai · 3.2.20](https://github.com/pdone/lx-music-source/blob/2792bff97ef92fbc8239e1a46d782f71a646ed2e/xinghai/3.2.20.js) | 通过<br>**网易云**　失败<br>**QQ 音乐**　失败<br>**酷狗**　失败<br>**酷我**　失败<br>**咪咕**　失败 |
| [xinghai · 3.2.22](https://github.com/pdone/lx-music-source/blob/2792bff97ef92fbc8239e1a46d782f71a646ed2e/xinghai/3.2.22.js) | 通过<br>**网易云**　失败<br>**QQ 音乐**　失败<br>**酷狗**　失败<br>**酷我**　失败<br>**咪咕**　失败 |
| [yuningxi · 1.2.2](https://github.com/pdone/lx-music-source/blob/2792bff97ef92fbc8239e1a46d782f71a646ed2e/yuningxi/1.2.2.js) | 通过<br>**网易云**　**通过**<br>**QQ 音乐**　403<br>**酷狗**　404<br>**酷我**　**通过**<br>**咪咕**　失败 |

## 复测方法

先构建项目，再对照上方快照运行以下命令。保留仓库的原始换行，部分脚本会校验源码摘要。本轮在 Windows 自动转换为 CRLF 的副本中观察到野花和野草初始化失败，原始 LF 副本均可初始化。脚本由应用隔离环境加载，初始化和播放会访问第三方服务，只使用可信脚本。聚合脚本在本轮初始化时收到 HTTP 429，六音的两个版本在初始化时请求了受限的网络地址。测试保留了播放器的公网 HTTPS 初始化限制。

```powershell
git -c core.autocrlf=false clone https://github.com/pdone/lx-music-source.git .scratch/lx-fixtures
git -C .scratch/lx-fixtures checkout --detach 2792bff97ef92fbc8239e1a46d782f71a646ed2e
npm.cmd run build
node tests/e2e/lx-ui.mjs
node tests/live/lx-matrix.mjs .scratch/lx-fixtures --live --history
```

[本地回归用例](../../tests/e2e/lx-ui.mjs)覆盖单项与整库导出、脚本去重、BOM、部分失败、取消移除、搜索、手动重新校验、启停、切换、重启恢复、网络限制和播放中的切换。[在线复测脚本](../../tests/live/lx-matrix.mjs)将每份脚本的摘要、重复文件、支持平台、解码结果和恢复结果写入 `LIGHTMUSIC_SHOTS` 指定目录的 `lx-matrix.json`，默认使用 `.scratch/next-ui`。不传 `--live` 时仍然执行脚本初始化及管理测试。
