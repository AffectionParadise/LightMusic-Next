# 音悦台域名、1102 和公开悦单复测

2026-12-26 在 Windows、Node.js 26 和独立 Electron 访客资料下复测。只读公开页面和目录数据，未登录个人账号，未播放或下载媒体。移动端核对了官方分享网页和上架资料，未在 Android 或 iOS 真机上操作原生客户端。

## 官网会话和关键词搜索追加验证

2026-12-26 在同一平台用全新的访客分区复测。**官网频道悦单可以读取，账号服务仍不可用。** 不需要登录即可试用以下入口。

| 轻音入口 | 可观察的结果 | 范围 |
| --- | --- | --- |
| 推荐 → 音悦台 → 精选悦单 → 韩语 · 官网会话 | 8 张公开悦单 | 由[官网韩语频道](https://www.yinyuetai.com/channel/6998475633361805312)本次加载的卡片决定 |
| 推荐 → 音悦台 → 精选悦单 → 音悦人 · 官网会话 | 12 张公开悦单 | 由[官网音悦人频道](https://www.yinyuetai.com/channel/7005423896983887872)本次加载的卡片决定 |
| 搜索 → MV → 音悦台 | `aespa` 7 条、`房东的猫` 1 条、`音乐` 1 条 | 全站入口解析失败或返回 1102 时，在热门、韩语、音悦人三个频道各取前 100 条，按视频编号去重，匹配标题与艺人。无匹配时保留原服务错误 |
| 搜索 → 歌单 → 音悦台 | `KCON` 4 张 | 只匹配精选悦单标题。用采样时的标题缩小候选范围，再实时校验编号、标题、公开状态。改名和新增的悦单可能无法按新名检索，可粘贴分享链接 |
| 推荐 → 音悦台 → 热门 MV → 本地收藏悦单里的 MV | 临时收藏一张公开悦单后显示 30 条，移除后为空 | 每页取一张本地收藏悦单的前 30 条，排除已收藏 MV 及页内重复。仅请求当前悦单的公开编号，不上传收藏列表 |
| 设置 → 音源 → 管理官网会话 | 能打开个人页，在未登录状态下显示官网登录入口 | 未取得可验证的本人资料。应用内账号、平台个性化推荐、云端收藏和我的悦单仍不可用 |

### 官网能读，接口为何仍报 1102

正常浏览频道时，官网自行完成跨域预检并建立请求上下文。直接请求 `explore/channelPlaylists` 仍收到 1102，官网页面在同一网络下可正常展示悦单。这只能证明官网流程有效，无法据此推断服务端具体检查了哪一个字段。

- 仅在单独选择音悦台的「官网会话」分类时，轻音复用独立官网分区，创建临时沙箱窗口。它只允许指定频道页、必要静态资源及两个公开频道接口的只读请求和预检。网站自己处理会话，轻音不复制登录参数，不读取令牌。测试核对分区、隔离设置和窗口销毁。
- [官网卡片](https://webcdn.yinyuetai.com/_nuxt/PlaylistCard.6f45fe66.js)通过新窗口打开详情。轻音阻止实际弹窗，只取严格匹配官网悦单路径的编号，最多 24 个。再通过公开分享接口复核，按每页 4 张显示。读取失败时可切回「默认分类」，默认和聚合推荐都不启动官网窗口。
- 频道编号只在内存保留两分钟。匿名 MV 目录完整读入后在内存复用三分钟。清理目录缓存或退出应用可释放。搜索结果标明「目录匹配」。应用不以公开目录替代登录验证，也不在收到访问拒绝时重试其他接口。

### 账号与搜索替代入口

- 对照[主站](https://www.yinyuetai.com/profile)、[备用站](https://index.yinyuetai.com/profile)、[裸域名](https://yinyuetai.com/profile)与[官网搜索页](https://www.yinyuetai.com/search/?keyword=aespa)。网页入口可达，但都依赖相同的本人和搜索服务。已支持不带 www 的公开 MV 和悦单链接。旧[搜索入口记录](https://github.com/hoothin/SearchJumper/discussions/64)涉及的 `so.yinyuetai.com` 也返回 NXDOMAIN。
- [会员站](https://member.yinyuetai.com/)能解析，但 Electron 返回 ERR_HTTP2_PROTOCOL_ERROR，Node 请求也未取得有效页面。会员 API 与登录、本人、互动、搜索域名均未解析。手机分享页可读公开目录，未找到替代本人接口。第三方[链接解析说明](https://daoyouapi.com/doc/272)要求已有作品链接，未接入或传送个人数据。
- 复测用 `node tests/live/yinyuetai.mjs --compare-dns` 核对域名、匿名协议码和目录检索。CATALOGUE 表示公开目录命中。构建后运行 `node tests/live/yinyuetai-desktop.mjs` 检查官网频道、关键词搜索和本地收藏。真实账号、云端读写、原生移动客户端及音视频播放均未验证。

## 首轮公开接口实测

以下保留最初的接口条件和样本。当前的关键词检索与官网会话入口以上文为准。

### 在轻音里使用

- **推荐 → 音悦台 → 热门 MV** 可切换默认、韩语、音悦人。点 **本地收藏艺人的 MV**，按轻音收藏中每条音悦台 MV 首位有编号的艺人查找其他作品。每页查询一位艺人，取至多 20 条，排除已收藏视频和页内重复。只请求公开艺人编号，不发送收藏清单。没有可用的艺人信息时显示空状态。
- **推荐 → 音悦台 → 精选悦单** 展示从官网[韩语](https://www.yinyuetai.com/channel/6998475633361805312)、[音悦人](https://www.yinyuetai.com/channel/7005423896983887872)频道选取的公开悦单。轻音只预选编号，每次从来源读取详情时核对编号和公开状态。标题、作者、封面和内容随来源更新。可在本地收藏或取消收藏。
- **搜索** 可粘贴官网 [MV](https://www.yinyuetai.com/watch/7054020379878215680)、[悦单](https://www.yinyuetai.com/playlist/7098204220213551104)或手机分享的 [MV](https://share.yinyuetai.com/#/home?id=7054020379878215680)、[悦单](https://share.yinyuetai.com/#/plshatre?id=7098204220213551104)链接。手机悦单路径沿用官网拼写 `plshatre`。轻音提取编号，忽略额外的分享参数。关键词搜索遇到域名错误时，可改用这些链接。
- **设置 → 音源 → 管理官网会话** 仍可打开[官网个人页](https://www.yinyuetai.com/profile)。本轮无法核验当前用户，未开放轻音内音悦台账号、云端个人推荐、收藏同步、本人创建的悦单和发布视频。本地收藏不会改动官网账号。

### DNS 与协议对照

| 检查项 | 本轮结果 | 影响 |
| --- | --- | --- |
| 主站、备用站、移动分享页、视频 API | `www`、`index`、`share`、`video-api` 可达 | 个人页框架可打开，公开视频和悦单可读 |
| 账号、本人资料、互动、会员与搜索 | `account-api`、`person-api`、`interaction-api`、`member-api`、`search-api` 返回 ENOTFOUND | 登录、本人核验、收藏列表和关键词搜索不可用 |
| 旧移动入口 | `m`、`h5`、`mapi` 解析失败 | 旧客户端接口不可替代当前服务 |
| 直接请求视频服务 | `list`、`playlist/listByScene`、`playlist/listByUser`、`listByUser`、`listByPlaylist`、`explore/channels`、`explore/channelPlaylists` 均为 HTTP 200，业务码 1102，提示「缺少协议信息」 | 服务已应答，不能据此判定无收藏或无作品 |
| 访客正常打开官网 | 官网请求 `explore/channels` 返回两个频道，`explore/channelPlaylists` 读到 8 和 12 张卡片，`listByPlaylist` 可取预览。场景悦单与新歌列表业务码为 0，样本为空 | 有官网请求上下文时部分接口可用，未证明个人服务可用 |

表内域名均以 `.yinyuetai.com` 结尾，视频路径均在 `video-api.yinyuetai.com/video/` 下。对五个服务域名交叉检查系统解析、A、AAAA、CNAME，以及 223.5.5.5 和 119.29.29.29 的 A 查询。阿里公共 DNS 的 HTTPS 查询返回状态 3（NXDOMAIN）和区域 SOA，同批主站与视频服务返回状态 0。Google 与 Cloudflare 的查询超时或连接中断，未计为否定证据。多路解析结果一致，未改动系统 DNS 或 hosts。域名状态会变化，恢复后应先核验本人接口，再测个人栏目。

对照[官网请求模块](https://webcdn.yinyuetai.com/_nuxt/useCustomFetch.8b8dbbb1.js)与[个人页](https://webcdn.yinyuetai.com/_nuxt/profile.45bc6850.js)，官网请求带有额外客户端上下文。轻音区分提示域名失败与 1102，未复制登录态或模拟协议校验。公开数据改走[移动首页](https://shareh5cdn.yinyuetai.com/static/js/home.33a9bcc7.js)和[悦单分享页](https://shareh5cdn.yinyuetai.com/static/js/playlistshare.b39584c3.js)可匿名读取的接口。

### 联网逐项结果

| 路径或操作 | 实测 |
| --- | --- |
| `explore/channelVideos` | 热门、韩语各读两页 40 条，音悦人 19 条。各栏目内编号无重复 |
| `get`、`listByArtist` | 桌面和手机链接均定位到同一条 MV。样本作为本地收藏后返回 13 条同艺人作品，排除原视频，与相关推荐一致 |
| `playlist/get` 卡片 | 5 页共 20 个不同编号，均有标题和封面地址 |
| `playlist/get` 详情 | [样本一](https://www.yinyuetai.com/playlist/7098204220213551104)共 94 条、4 页，[样本二](https://www.yinyuetai.com/playlist/7063457841679544320)共 13 条、1 页。逐页拼接编号与单次读取的顺序一致 |
| 隔离桌面回归 | 实际点击推荐页分类、从搜索框提交两种手机链接，滚动加载并核对全部 94 张 MV 卡片。通过应用接口验证无收藏、收藏 MV 和悦单、重启恢复、取消收藏及再次查询，无旧结果残留 |

悦单接口按请求数量从头返回。轻音按每页 30 条顺序切分，额外读一条判断下一页，最多读取前 500 条。详情摘要在来源未给出总数且样本读满时保留未知状态。未验证超长悦单、真人账号、云端写入、媒体播放或下载资格。

### 上游与复现

[官方产品介绍](https://www.yinyuetai.com/about/Production.html)、[App Store](https://apps.apple.com/cn/app/id1615339036)与[手机分享入口](https://share.yinyuetai.com/)用于核对产品和网页入口。GitHub 上的 [YinYueTai 旧版接口表](https://github.com/yangxiufeng666/YinYueTai/blob/master/app/src/main/java/com/github/yinyuetai/util/URLProviderUtil.java)依赖旧移动域名。[Yinyuetai-app](https://github.com/YuemT/Yinyuetai-app) 和 [videodl 的音悦台适配](https://github.com/CharlesPikachu/videodl/blob/master/videodl/modules/sources/yinyuetai.py)未提供本轮可独立验证的账号接口。另见[此前三站排查](community-accounts.md)。

1. `npm test -- tests/unit/yinyuetai.test.ts tests/unit/recommendation-matrix.test.ts` 检查长编号、来源校验、空结果、错误分类、访问限制、取消和分页。
2. `node tests/live/yinyuetai.mjs` 检查系统解析、关键词搜索、匿名接口业务码、目录及顺序。加上 `--compare-dns` 可另向阿里公共 DNS 与 DNSPod 查询上述公开域名，不改变应用的解析方式。BLOCKED 表示该入口不可验证，RECHECK 提示重新检查已恢复的接口。官网访客页面为本轮另行抽样。
3. `npm run build` 完成后运行 `node tests/live/yinyuetai-desktop.mjs`。脚本使用临时资料，关闭后清理。两项联网测试受来源内容变化影响。
