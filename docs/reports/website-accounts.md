# 官网账号、个人推荐和收藏实测

后续已接入酷我、好看视频和咕咕音乐。三站的新入口、旧会话退出方法和仍受限的站点见[六站复测](website-sessions.md)。下文保留首轮测试时的范围。

2026-12-26，Windows，Node.js 26.15.1。接续[上轮逐源比对](upstream-recommendations.md)，复核当时未能在轻音内确认本人身份的音源。现行登记见[账号清单](../../src/shared/sourceAccounts.ts)和[官网窗口配置](../../src/main/integrations/platformWindow.ts)。

## 从哪里进入

- 在侧栏 **登录音源** 选择音源，点 **在官网登录**。在该站的独立窗口操作，必要时先点页面上的登录。保持窗口打开，轻音确认身份后会自动关闭。没有完成时可关窗取消或在轻音点 **检查登录**。不要把短信、密码或 Cookie 发给他人。
- 从侧栏账号打开个人栏目。已登录且提供个性内容时也可在 **推荐 → 个性推荐** 选择该音源。账号只有收藏时，请从账号页进入。重新选择栏目可刷新列表。
- 本轮新增项目只读。想增删云端收藏时请在官网操作。轻音复用已有详情、队列和权限判断，不凭账号、收藏或已购标记授予播放、下载权限。
- 退出账号可清除轻音保存的该站登录。本人核验通过才保存系统加密的会话。不能加密时按临时会话处理。恢复后须再次核对同一账号。账号变化、服务拒绝和断网不作为有效空列表。
- **设置 → 音源 → 管理官网会话** 供仅支持独立网站的音源使用。网站登录保存在各自的浏览器分区，请从相应网站退出。它们没有轻音账号侧栏或个人推荐。关闭窗口不会自动退出该网站。

## 本轮新增的账号栏目

| 来源 | 轻音内可读内容 | 本轮实际验证 |
| --- | --- | --- |
| [猫耳 FM](https://www.missevan.com/member/login) | 猜你喜欢、专属推荐音单和剧集、喜欢的声音、订阅的剧集、创建和收藏的音单、关注、粉丝、我的剧集 | 真人登录通过。两个空页的修复在脱敏样本上复测，见下表 |
| [李志音乐站 aboutBB](https://www.lizhinb.com/account/login/) | 收藏歌曲、我的歌单、歌单曲目 | 真人登录通过，收藏和歌单均为空。非空、翻页及私人歌单用模拟数据 |
| [5sing](https://5sing.kugou.com/login/) | 歌曲收藏、歌单收藏、关注、粉丝 | 登录窗口打开，未完成真人核验。以首页公开音乐人验证上述四栏，分别为 7、0、25、40 项，粉丝有下一页。这些是公开列表，不包含设为私密的内容 |
| [堆糖](https://www.duitang.com/) | 从推荐图文提取创作者、我的专辑、关注、粉丝 | 直接访问登录网址返回 HTTP 418，改用首页。窗口在核验前关闭。以模拟响应验证创作者去重、详情目标和会话间分页隔离 |
| [豆瓣音乐](https://music.douban.com/) | 听过、想听、在听 | 匿名验证及模拟账号通过。用同一账号的导航栏核对每一页，只接受音乐条目。轻音没有豆瓣唱片曲目详情，显示资料卡 |
| [千千音乐](https://music.91q.com/) | 收藏歌曲、专辑、歌手、歌单和 MV，我的歌单、已购歌曲与已购专辑 | 匿名验证及模拟账号通过。只把可识别的曲目、视频、专辑、歌手和歌单编号交给已有目录 |

5sing、堆糖、豆瓣和千千音乐的真人登录后字段、非空分页及恢复仍待验证。请以站点实际返回为准。本人核验未通过或登录失败时，可取消并继续使用公共目录。

## 猫耳真人验证

经本人同意，在独立临时资料中通过官网登录。仅记录字段存在性、分页和计数。各次结束均断开连接并清除临时资料。以下为测试时点的列表位置，可能随平台更新。

| 操作 | 本次结果 |
| --- | --- |
| 读取本人并进入账号 | 通过。退出后回到游客 |
| 猜你喜欢 | 6 条，有标题、封面和时长。接口缺少作者及专辑，不推测关联实体 |
| 专属推荐音单 | 21 张，取前 4 张封面均可解码。抽查首张详情返回 4 条 |
| 专属推荐剧集 | 18 部，复用剧集详情。未提供集数的保留未知 |
| 创建的音单 | 2 张，封面均可解码。抽查首张详情返回 2 条 |
| 订阅的剧集、我的剧集 | 分别为 0 和 1 部 |
| 关注、粉丝 | 分别为 7 和 4 个可识别用户 |
| 喜欢的声音 | 初次误用了收到点赞通知的接口。改为个人主页 getuserlike，实测 HTTP 200、业务成功、0 项 |
| 收藏的音单 | getuseralbum 的 type=1 实测 HTTP 200、业务成功、0 项 |

后两栏的本人响应均为第 0 页、共 0 页、总数 0、每页 30 和空数组，轻音原来将它们显示为请求失败。现仅在请求首页且这些零值和空数组同时成立时接受页码 0。已用相同结构回放，也验证了第二页错位和非空第 0 页仍会被拒绝。修复后未再要求本人登录。通知条数不计入喜欢的声音。

## 官网与 GitHub 对照

只采用能与官网或原有目录核对的字段和流程。未引入额外运行依赖。没有要求用户导出凭据、读取浏览器本地存储或运行第三方脚本。

| 来源 | 依据与边界 |
| --- | --- |
| ME | 对照 [missevan_download](https://github.com/610yilingliu/missevan_download) 和[猫耳主页](https://www.missevan.com/)。本人接口为 account/userinfo，个性入口由 get-persona 返回当前标识，再分别获取声音和分组推荐。剧集和音单使用不同目标。[实现](../../src/services/sources/me/account.ts) |
| FS | [5sing-mobile-api](https://github.com/i5sing/5sing-mobile-api) 的旧移动协议不足以确认网页账号。改用官网 checkstatus。音乐盒解析须与当前本人编号相符，保留原创、翻唱、伴奏编号前缀。自定义主页跳转只读公开页。[实现](../../src/services/sources/fs/account.ts) |
| LZ | [lizhi-app](https://github.com/haibins/lizhi-app) 提供作品浏览思路。本站为李志音乐站，按[官方个人中心](https://www.lizhinb.com/account/)和[我的音乐](https://www.lizhinb.com/library/)的 session、favorites 和 playlists 返回实现。[实现](../../src/services/sources/lz/account.ts) |
| DT | [DuiTang](https://github.com/aimerneige/DuiTang) 可对照图册数据。官网头部的 USER.ID 与用户名用于核验。推荐图文与专辑编号不同，只使用发送者编号。专辑与关系翻页沿用 next_start。[实现](../../src/services/sources/dt/account.ts) |
| DB | [豆瓣音乐目录导出](https://github.com/BrainEno/douban-books-movies-music-exporter)和[多类别导出](https://github.com/byJming/douban-movie-exporter)可对照音乐收藏页。官网匿名 mine 返回 403，改从站点个人导航识别账号，保留自定义主页标识。[实现](../../src/services/sources/db/account.ts) |
| QI | [music-lib](https://github.com/guohuiyuan/music-lib/blob/cd52402dbd1575adca80284039bf81f45f0192f4/qianqian/user_playlist.go) 未实现用户歌单。按[官网个人页](https://music.91q.com/user)、[我的歌单](https://music.91q.com/user/mysong)和[已购](https://music.91q.com/user/purchased)读取。本人和八个栏目均在匿名请求时返回 23001。视频单独指定 restype=video，购买列表使用 totalNumber 续页。[实现](../../src/services/sources/qi/account.ts) |
| KW | [酷我官网](https://www.kuwo.cn/)和 [kuwoMusicApi](https://github.com/qyhqiu/kuwoMusicApi) 可对照登录及公共歌单。未找到能独立核实本人且稳定读取收藏的完整流程，保留官网管理 |
| HK | [好看视频](https://haokan.baidu.com/)首页有登录状态。[公开样例](https://github.com/menglike/baidu_haokan_api)侧重视频。匿名访问个人中心重定向到 HTTP，未跟随降级跳转。只接 HTTPS 首页 |
| HF、GG | [HiFiTi](https://www.hifiti.net/user/login)和[咕咕音乐](https://www.gggmusic.com/user-login.htm)的登录页均有表单。[Xiuno 插件](https://github.com/xiulab/xn_plugins)不能证明两站部署了相同的收藏接口。分开管理官网会话 |
| FA | [发姐官网](https://www.chatcyf.com/login/)可登录。[旧版来源](https://github.com/AffectionParadise/LightMusic)的公共歌曲目录没有给出可核验的本人收藏，未把帖子当作歌曲 |
| YY | [音悦台](https://www.yinyuetai.com/)的[个人页](https://www.yinyuetai.com/profile)包含收藏 MV、歌单及发布视频。页面依赖自身存储的登录状态和设备上下文。[旧版来源](https://github.com/AffectionParadise/LightMusic)的视频搜索没有对应会话，继续使用官网 |

## 可复现检查

- `node tests/live/website-accounts.mjs` 只访问匿名接口、公开列表及官网。六个本人接口均拒绝游客。六个独立官网入口均返回 HTTP 200，其中三个论坛或社区登录页检出表单。该检查不能证明真人登录成功。
- `npm test -- tests/unit/website-accounts.test.ts` 检查本人身份、缺失和非法字段、账号错配、分页、取消、下载限制与目录目标。
- `npm run build` 后依次执行 `node tests/e2e/source-session-restart.mjs` 和 `node tests/e2e/source-accounts.mjs`。使用模拟网站验证加密会话、断线恢复、退出清理、网站分区独立、键盘、语言与多档缩放。未用真人资料跨重启。
- 需要本人参与时单独运行 `node tests/live/source-account-read.mjs ME --login --coverage`，替换为待测音源代号。先征得本人同意。脚本只统计列表和缺项，不输出个人条目、会话内容或身份标识。

本轮未实播、下载、购买、发帖、修改云端收藏或重测其他既有账号的真人登录。
