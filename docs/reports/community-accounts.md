# HiFiTi、发姐和音悦台的账号入口复测

2026-12-26，Windows，Node.js 26.15.1。接续[六站首轮实测](website-sessions.md)。本轮没有真人登录。下表将联网结果和使用合成账号的回归分开记录。

| 音源 | 轻音入口和范围 | 本轮联网结果 |
| --- | --- | --- |
| HiFiTi | **登录音源 → 在官网登录**，试验性支持本人识别、收藏和发布的音乐帖、收藏帖相关推荐 | [登录页](https://www.hifiti.net/user/login)有表单。[首页](https://www.hifiti.net/)、个人中心、我的帖子和音乐详情均返回 HTTP 200 维护页。当前无法完成本人核验 |
| 发姐 | **登录音源 → 在官网登录**，试验性支持本人识别、收藏的视频、收藏视频相关推荐 | [登录页](https://www.chatcyf.com/login/)有表单。[会员中心](https://www.chatcyf.com/user/)匿名跳转登录，REST 临时校验值请求返回 400 和 0，本人请求返回 401。[公开视频样本](https://www.chatcyf.com/topics/7968/)实测得到 6 个不同的相关视频。会员菜单及真实收藏待验证 |
| 音悦台 | **设置 → 音源 → 管理官网会话**，直接打开[个人页](https://www.yinyuetai.com/profile)，保留独立会话 | 主站和[备用站](https://index.yinyuetai.com/profile)都返回页面框架。本次网络下登录、本人资料、收藏服务的域名均解析失败。创建的悦单和发布视频接口均返回 1102，缺少协议信息 |

音悦台后续复测见[域名解析、1102 和公开悦单](yinyuetai.md)。下文保留本轮条件。

## 登录和查看

在官网窗口由本人操作。只有主进程核验本人后才会在侧栏显示账号。可以点击 **检查登录** 或关闭窗口取消。HiFiTi 出现维护提示时请等网站恢复。会员列表缺少有效入口或无法识别时，轻音显示读取限制。原有独立会话仍可在 **设置 → 音源 → 旧官网会话** 进入并在网站上退出。它与应用内账号分开保存，断开应用内账号不会清除旧官网会话。

两个试验性账号都只读取数据。在账号的收藏分区查看列表，在推荐分区查看相关内容。每页选取首条能识别的收藏作为起点，读取该详情页公开的相关推荐，剔除本页已收藏的项目。空收藏没有推荐，未用热门榜单填充。结果可能随分页和官网内容变化。尚未找到可核验的本人专属推荐接口，也没有开启远端收藏写入。

## 接口依据和边界

- [HiFiTi 适配](../../src/services/sources/hf/account.ts)对照[本站脚本](https://www.hifiti.net/view/js/bbs.js)、[Xiuno 个人页](https://github.com/CalmXin/xiunobbs-4.0.4/blob/master/route/my.php)和[旧站脚本](https://github.com/nayunfeng/hifiti-save/blob/main/src/app.js)。旧站使用不同域名和路由。轻音仅使用当前 HTTPS 主站，在论坛配置和顶部导航中核对访问者，检查个人菜单实际给出的入口，只保留音乐详情编号。维护、账号变化、菜单缺失与明确的空列表分别处理。当前维护期间，登录后的菜单路径和列表结构只能用合成页面测试。
- [发姐适配](../../src/services/sources/fa/account.ts)对照 [WordPress 会话认证](https://developer.wordpress.org/rest-api/using-the-rest-api/authentication/)、[临时校验值实现](https://github.com/WordPress/wordpress-develop/blob/trunk/src/wp-admin/includes/ajax-actions.php)、[本人接口](https://github.com/WordPress/wordpress-develop/blob/trunk/src/wp-includes/rest-api/endpoints/class-wp-rest-users-controller.php)和[站点会员页样式](https://www.chatcyf.com/wp-content/themes/modown/static/css/user.css)。每次核验只向本站本人接口附加 REST 校验值，仅取编号和显示名。通过会员菜单中的同源收藏链接读取列表，复核本人编号，再按文章编号、公开状态、详情链接和[视频分类](https://www.chatcyf.com/video/)及直接子分类筛选。只查父分类会漏项。普通文章、草稿和电台曲目不作为收藏视频。按作者查询投稿及评论的匿名探测跳回首页，未开放对应栏目。
- 音悦台对照[个人页代码](https://webcdn.yinyuetai.com/_nuxt/profile.45bc6850.js)、[请求模块](https://webcdn.yinyuetai.com/_nuxt/useCustomFetch.8b8dbbb1.js)、[旧移动端项目](https://github.com/YuemT/Yinyuetai-app)和 [videodl](https://github.com/CharlesPikachu/videodl/blob/master/videodl/modules/sources/yinyuetai.py)。官网提供手机或密码登录、本人资料、收藏 MV 与悦单、创建的悦单、发布视频等入口。未找到能独立核验当前用户的可用替代接口。公开资料、缓存昵称、能打开个人页均不能据此登录轻音。

## 复测

1. `node tests/live/community-accounts.mjs` 和 `node tests/live/website-accounts.mjs` 只用匿名请求。BLOCKED 表示该项无法验证，不能算作登录成功。公开结果条数会变化。
2. `npm test -- tests/unit/community-accounts.test.ts` 使用合成响应，覆盖游客、换号、维护、混合列表、分页、越站链接、取消和推荐去重。
3. `npm run build` 后依次运行 `node tests/e2e/source-session-restart.mjs`、`node tests/e2e/source-login-dialog.mjs` 和 `node tests/e2e/source-accounts.mjs`。模拟官网响应，使用真实 Electron 隔离分区和临时资料，检查登录、读列表、重启恢复、退出、旧会话隔离、中英文和键盘焦点。
4. 未来有本人参与且网站正常时，可单独运行 `node tests/live/source-account-read.mjs FA --login --coverage`，或将 FA 换成 HF。需核对真实菜单、收藏和推荐条目以及下一页。本轮未运行这一步。

没有提交登录凭据、发帖、购买、变更收藏或验证媒体播放与下载。
