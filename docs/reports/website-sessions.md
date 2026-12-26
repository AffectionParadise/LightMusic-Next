# 六个独立官网会话的账号接入复测

2026-12-26，Windows，Node.js 26.15.1。接续[第一轮官网实测](website-accounts.md)。下表区分了本人登录、公开响应和模拟账号。接口可能随网站更新。

后续变更见 [HiFiTi、发姐与音悦台复测](community-accounts.md)。下文保留首轮验证时的入口和结果。

## 使用方法

在侧栏 **登录音源** 选择酷我、好看视频或咕咕音乐，点 **在官网登录**。在独立窗口完成操作。轻音收到可识别的本人资料后自动关窗，账号出现在侧栏。若没有通过核验，可点 **检查登录** 或关窗取消。没有账户时可以继续浏览公共目录。

- **酷我音乐**。进入账号的收藏分区，打开 **我喜欢的音乐** 或 **我的公开歌单**。点击公开歌单可以查看曲目。隐藏、私密和无法确认归属的内容不会自动开放。
- **好看视频**。在 **推荐 → 个性推荐** 选择好看视频，查看 **首页推荐视频** 和 **关注动态**。在账号中还可打开 **近期更新的关注**，显示官网侧栏提供的至多五位创作者。推荐沿用登录后的首页，个性化程度由官网决定。
- **咕咕音乐**。从账号打开 **收藏的音乐帖** 和 **发布的音乐帖**。列表按官网顺序显示可识别的单曲，跳过站务、求歌等非单曲帖子。打开后的媒体限制与公共目录一致。

本轮只读。增删收藏仍需在官网进行。轻音不会通过账号接入放宽试听、播放或下载条件。**退出账号** 清除轻音保存的该账号登录信息。升级前用过独立窗口时，可在 **设置 → 音源 → 旧官网会话** 打开原窗口，在网站上退出。两种登录互相隔离，旧分区不会自动导入新账号。HiFiTi、发姐和音悦台继续从 **设置 → 音源 → 管理官网会话** 进入。

## 分项结果

六站均在独立临时资料中尝试打开官网。仅酷我完成本人登录，核验结束后清理会话。未复制浏览器资料，未保存身份、凭据或个人条目。真人核验在接入前通过隔离窗口完成，接入后的桌面重启及非空个人列表采用模拟账号。

| 来源 | 实际网络结果 | 应用内验证及限制 |
| --- | --- | --- |
| [酷我音乐](https://www.kuwo.cn/) | 本人资料的 UID 与官网会话一致。本人歌单列表请求成功，0 项。游客请求也可能返回业务码 200，资料为 null。公开作者分别返回 15、865 项，第二位有一条空占位。第一位“我喜欢”首批返回 30 条曲目资料 | 本人核验、错号和空响应拒绝、空歌单、隐藏与私有项过滤、歌单详情及退出恢复均有用例。第二位作者实测前两页各 50 项且无重复。未用本人验证非空收藏 |
| [好看视频](https://haokan.baidu.com/) | 匿名首页 12 条视频。关注作者接口返回登录状态 -1，关注动态返回 0。收藏和历史共用的[个人中心](https://haokan.baidu.com/videoui/page/pc/ucenter)在游客状态下 302 到 HTTP，未跟随 | 合成已登录响应验证三个栏目、超长视频编号、付费标记、作者详情和会话隔离。仍需确认真实登录后的本人字段与续页。未接收藏、历史，未将匿名首页当成本人测试 |
| [咕咕音乐](https://www.gggmusic.com/) | 官网帖子中可见收藏插件。游客请求收藏、发帖两页均 302 到登录窗口。用公共首页同类列表解析 20 条 | 模拟核验两栏、翻页、站务过滤、账号变化和空列表。仍需确认真实登录后的导航、本人标识和列表布局 |
| [HiFiTi](https://www.hifiti.net/user/login) | 登录表单可以打开。两次请求首页、音乐目录和个人栏目均出现维护提示，HTTP 200 | 不把维护提示解析成空收藏。恢复后需重新确认本站的个人菜单和路由，不能套用咕咕音乐的插件路径 |
| [发姐](https://www.chatcyf.com/login/) | [个人页](https://www.chatcyf.com/user/)匿名返回 302 到登录页。[WordPress 本人接口](https://www.chatcyf.com/wp-json/wp/v2/users/me)匿名返回 401 | 主题有文章收藏动作。[电台](https://www.chatcyf.com/radio/)的歌曲目录没有发现与这些文章对应的单曲收藏编号。尚未核验本站会员身份与个人歌曲列表 |
| [音悦台](https://www.yinyuetai.com/profile) | 个人页可达，登录、本人资料和收藏域名在本次网络中重复出现 DNS 解析失败。视频列表接口匿名返回协议错误 1102 | 官网展示收藏 MV、歌单和发布视频入口。未确认登录链路，保留官网会话。网络结果仅代表本次测试环境 |

## 官网与 GitHub 对照

- 酷我对照 [kuwoMusicApi](https://github.com/qyhqiu/kuwoMusicApi)、[Mineradio 的歌单接入](https://github.com/XxHuberrr/Mineradio-paused/pull/198) 和[酷我官网会员资料代码](https://vip1.kuwo.cn/vip/added/vip_2016/js/userinfo.js)。仅借鉴歌单字段和类型，用 HTTPS 本人接口确认身份。主进程仅向固定的本人资料接口补充当前分区的会话信息，歌单目录请求不带登录凭据。getlistbyuid 会忽略请求条数，按一次响应在本地切页。同一登录的后续页面可复用一分钟内的快照。MYFAVORITE 类型、所有者和曲目数同时符合空占位特征才剔除。对照 [KMusic](https://github.com/yhsj0919/KMusic/blob/master/KuwoMusic.md) 的推荐接口，游客与公开作者抽样均返回歌单、榜单及电台组合，缺少证明本人专属的依据。[代码](../../src/services/sources/kw/account.ts)
- 好看视频对照 [baidu_haokan_api](https://github.com/menglike/baidu_haokan_api)、[首页](https://haokan.baidu.com/)和[关注动态](https://haokan.baidu.com/videoui/page/subscribefeed)。按官网登录状态及本人标识识别账号，从首页视频和订阅动态读取目录字段，关注创作者使用第三方作者编号。分页参数仅对当前会话、账号和下一页有效。[代码](../../src/services/sources/hk/account.ts)
- 咕咕音乐和 HiFiTi 对照 [Xiuno 个人页](https://github.com/CalmXin/xiunobbs-4.0.4/blob/master/route/my.php)、[Haya 收藏插件](https://github.com/FullStackPark/XiunoBBS4-Plugins/tree/master/haya_favorite)和[其他 Xiuno 插件](https://github.com/xiulab/xn_plugins)。咕咕音乐使用站点配置中的本人编号，每页重新核对。帖子作者编号和游客可见的“我的”链接均不能作为身份证明。[代码](../../src/services/sources/gg/account.ts)
- 发姐对照[旧版轻音](https://github.com/AffectionParadise/LightMusic)和 [WordPress 本人接口](https://github.com/WordPress/wordpress-develop/blob/trunk/src/wp-includes/rest-api/endpoints/class-wp-rest-users-controller.php)。音悦台对照旧版轻音和 [videodl 的音悦台模块](https://github.com/CharlesPikachu/videodl/blob/master/videodl/modules/sources/yinyuetai.py)。公开资源解析无法证明本人身份。没有移植口令收集、媒体取链或第三方登录服务。

## 复测

1. `node tests/live/website-accounts.mjs` 核验游客拒绝与官网入口。`node tests/live/upgraded-accounts.mjs` 抽查公开列表、游客响应与其余站点可达性。输出中的 OBSERVED 和 UNREACHABLE 仅记录环境结果。
2. `npm test -- tests/unit/upgraded-accounts.test.ts tests/unit/website-accounts.test.ts tests/unit/source-accounts.test.ts` 回归身份、分页、取消、媒体权限和数据映射。
3. `npm run build` 后依次运行 `node tests/e2e/source-login-dialog.mjs`、`node tests/e2e/source-session-restart.mjs`、`node tests/e2e/source-accounts.mjs`。模拟站点配合真实 Electron 分区、系统加密、账号生命周期及中英文界面。
4. 只有本人愿意参与时才运行 `node tests/live/source-account-read.mjs KW --login --coverage`，按需替换为 HK 或 GG。本人在官网输入凭据。验证中不要把页面、响应正文、账号或会话内容写入日志。

没有实播、下载、购买、发帖或修改云端数据。
