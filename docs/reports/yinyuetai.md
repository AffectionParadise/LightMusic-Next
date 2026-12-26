# 音悦台域名、1102 和公开悦单复测

2026-12-26 在 Windows、Node.js 26 和独立 Electron 访客资料下复测。只读公开页面和目录数据，未登录个人账号，未播放或下载媒体。移动端核对了官方分享网页和上架资料，未在 Android 或 iOS 真机上操作原生客户端。

## 在轻音里使用

- **推荐 → 音悦台 → 热门 MV** 可切换默认、韩语、音悦人。点 **本地收藏艺人的 MV**，按轻音收藏中每条音悦台 MV 首位有编号的艺人查找其他作品。每页查询一位艺人，取至多 20 条，排除已收藏视频和页内重复。只请求公开艺人编号，不发送收藏清单。没有可用的艺人信息时显示空状态。
- **推荐 → 音悦台 → 精选悦单** 展示从官网[韩语](https://www.yinyuetai.com/channel/6998475633361805312)、[音悦人](https://www.yinyuetai.com/channel/7005423896983887872)频道选取的公开悦单。轻音只预选编号，每次从来源读取详情时核对编号和公开状态。标题、作者、封面和内容随来源更新。可在本地收藏或取消收藏。
- **搜索** 可粘贴官网 [MV](https://www.yinyuetai.com/watch/7054020379878215680)、[悦单](https://www.yinyuetai.com/playlist/7098204220213551104)或手机分享的 [MV](https://share.yinyuetai.com/#/home?id=7054020379878215680)、[悦单](https://share.yinyuetai.com/#/plshatre?id=7098204220213551104)链接。手机悦单路径沿用官网拼写 `plshatre`。轻音提取编号，忽略额外的分享参数。关键词搜索遇到域名错误时，可改用这些链接。
- **设置 → 音源 → 管理官网会话** 仍可打开[官网个人页](https://www.yinyuetai.com/profile)。本轮无法核验当前用户，未开放轻音内音悦台账号、云端个人推荐、收藏同步、本人创建的悦单和发布视频。本地收藏不会改动官网账号。

## DNS 与协议对照

| 检查项 | 本轮结果 | 影响 |
| --- | --- | --- |
| 主站、备用站、移动分享页、视频 API | `www`、`index`、`share`、`video-api` 可达 | 个人页框架可打开，公开视频和悦单可读 |
| 账号、本人资料、互动、会员与搜索 | `account-api`、`person-api`、`interaction-api`、`member-api`、`search-api` 返回 ENOTFOUND | 登录、本人核验、收藏列表和关键词搜索不可用 |
| 旧移动入口 | `m`、`h5`、`mapi` 解析失败 | 旧客户端接口不可替代当前服务 |
| 直接请求视频服务 | `list`、`playlist/listByScene`、`playlist/listByUser`、`listByUser`、`listByPlaylist`、`explore/channels`、`explore/channelPlaylists` 均为 HTTP 200，业务码 1102，提示「缺少协议信息」 | 服务已应答，不能据此判定无收藏或无作品 |
| 访客正常打开官网 | 官网请求 `explore/channels` 返回两个频道，`explore/channelPlaylists` 读到 8 和 12 张卡片，`listByPlaylist` 可取预览。场景悦单与新歌列表业务码为 0，样本为空 | 有官网请求上下文时部分接口可用，未证明个人服务可用 |

表内域名均以 `.yinyuetai.com` 结尾，视频路径均在 `video-api.yinyuetai.com/video/` 下。对五个服务域名交叉检查系统解析、A、AAAA、CNAME，以及 223.5.5.5 和 119.29.29.29 的 A 查询。阿里公共 DNS 的 HTTPS 查询返回状态 3（NXDOMAIN）和区域 SOA，同批主站与视频服务返回状态 0。Google 与 Cloudflare 的查询超时或连接中断，未计为否定证据。多路解析结果一致，未改动系统 DNS 或 hosts。域名状态会变化，恢复后应先核验本人接口，再测个人栏目。

对照[官网请求模块](https://webcdn.yinyuetai.com/_nuxt/useCustomFetch.8b8dbbb1.js)与[个人页](https://webcdn.yinyuetai.com/_nuxt/profile.45bc6850.js)，官网请求带有额外客户端上下文。轻音区分提示域名失败与 1102，未复制登录态或模拟协议校验。公开数据改走[移动首页](https://shareh5cdn.yinyuetai.com/static/js/home.33a9bcc7.js)和[悦单分享页](https://shareh5cdn.yinyuetai.com/static/js/playlistshare.b39584c3.js)可匿名读取的接口。

## 联网逐项结果

| 路径或操作 | 实测 |
| --- | --- |
| `explore/channelVideos` | 热门、韩语各读两页 40 条，音悦人 19 条。各栏目内编号无重复 |
| `get`、`listByArtist` | 桌面和手机链接均定位到同一条 MV。样本作为本地收藏后返回 13 条同艺人作品，排除原视频，与相关推荐一致 |
| `playlist/get` 卡片 | 5 页共 20 个不同编号，均有标题和封面地址 |
| `playlist/get` 详情 | [样本一](https://www.yinyuetai.com/playlist/7098204220213551104)共 94 条、4 页，[样本二](https://www.yinyuetai.com/playlist/7063457841679544320)共 13 条、1 页。逐页拼接编号与单次读取的顺序一致 |
| 隔离桌面回归 | 实际点击推荐页分类、从搜索框提交两种手机链接，滚动加载并核对全部 94 张 MV 卡片。通过应用接口验证无收藏、收藏 MV 和悦单、重启恢复、取消收藏及再次查询，无旧结果残留 |

悦单接口按请求数量从头返回。轻音按每页 30 条顺序切分，额外读一条判断下一页，最多读取前 500 条。详情摘要在来源未给出总数且样本读满时保留未知状态。未验证超长悦单、真人账号、云端写入、媒体播放或下载资格。

## 上游与复现

[官方产品介绍](https://www.yinyuetai.com/about/Production.html)、[App Store](https://apps.apple.com/cn/app/id1615339036)与[手机分享入口](https://share.yinyuetai.com/)用于核对产品和网页入口。GitHub 上的 [YinYueTai 旧版接口表](https://github.com/yangxiufeng666/YinYueTai/blob/master/app/src/main/java/com/github/yinyuetai/util/URLProviderUtil.java)依赖旧移动域名。[Yinyuetai-app](https://github.com/YuemT/Yinyuetai-app) 和 [videodl 的音悦台适配](https://github.com/CharlesPikachu/videodl/blob/master/videodl/modules/sources/yinyuetai.py)未提供本轮可独立验证的账号接口。另见[此前三站排查](community-accounts.md)。

1. `npm test -- tests/unit/yinyuetai.test.ts tests/unit/recommendation-matrix.test.ts` 检查长编号、来源校验、空结果、错误分类、访问限制、取消和分页。
2. `node tests/live/yinyuetai.mjs` 检查系统解析、关键词搜索、匿名接口业务码、目录及顺序。加上 `--compare-dns` 可另向阿里公共 DNS 与 DNSPod 查询上述公开域名，不改变应用的解析方式。BLOCKED 表示该入口不可验证，RECHECK 提示重新检查已恢复的接口。官网访客页面为本轮另行抽样。
3. `npm run build` 完成后运行 `node tests/live/yinyuetai-desktop.mjs`。脚本使用临时资料，关闭后清理。两项联网测试受来源内容变化影响。
