# 音源账号接口排查与实测

2026-12-23 · Windows · Node.js 26 · 轻音 Electron 本地构建

- **身份与权限**　按[账号操作与退出](source-account-verification.md#从哪里进入)复核流程，对照[会话与权限设计](../architecture/account-media.md)确认数据边界。
- **栏目与入口**　将[可用栏目登记](../../src/shared/sourceAccounts.ts)与[界面分组](../../src/renderer/src/features/accounts/sections.ts)对照，定位缺失的操作。

## 使用与恢复

在主界面侧栏点 **登录音源**，也可从 **设置 → 音源 → 音源账号** 进入。两个入口共享登录进度。核验成功后，从侧栏 **已登录音源** 选择账号，进入该音源提供的 **推荐、收藏、记录、我的**。设置页只管理登录。

- 哔哩哔哩使用哔哩哔哩客户端扫码。二维码过期可手动刷新。旧码的确认结果不能激活新会话。
- 网易云音乐和咪咕音乐选择 **在官网登录**。QQ 音乐可直接选该按钮，若已在扫码，请先点 **取消**。在独立窗口中完成官方验证，等待轻音核验本人并自动关闭窗口。提前关闭会取消此次登录。
- 汽水音乐提示 1049 时已停止轮询。请先核对手机提示。若平台要求等待，应遵守该时间。这个返回码本身不足以判定限频、拒绝或账号异常。
- 在 **登录状态** 或设置中点 **退出账号**，清除轻音保存的对应登录。已导入的本地内容会保留。旧版咪咕网站分区未迁入新账号，首次使用需在新窗口登录。酷我仍只提供 **管理官网会话**。

## 真实账号只读抽样

用户在独立测试资料中自行完成扫码或官网登录。以下为本次返回条数，分页用加号分隔。空列表只能证明当前账号收到有效空结果。离线样本用于检查非空字段、异常输入与边界，不能证明相同内容已在真实账号上读通。

| 来源 | 本轮新增栏目 | 真实结果及限制 |
| --- | --- | --- |
| 哔哩哔哩 | 首页推荐视频、我的收藏夹、稍后再看、最近视频、我的关注、我的粉丝 | 扫码和本人核验通过。推荐 12 + 12，收藏夹 14，打开首个收藏夹得到 1 项。稍后再看 0，历史、关注和粉丝各 30 + 30。上述样本均未报告缺项 |
| 咪咕音乐 | 每日推荐、喜欢的歌曲、自建歌单、收藏歌单 | 官网登录与本人核验通过，日推 62 首，自建与收藏歌单均为 0。喜欢入口实际返回「喜欢的音乐」「0首」，没有歌单编号，旧解析报不可用。修复后用相同结构离线验证了空结果。非空喜欢、歌单成员和修复后的真实回读待验证 |
| 网易云音乐 | 推荐节目、收藏歌单、已购专辑 | 手机确认后出现 8821，按已有提示转官网并核验成功。推荐节目 6，收藏歌单及已购专辑均为 0。原有日推 31，歌单 1，打开后 0 首 |
| QQ 音乐 | 会员状态、不喜欢的歌曲、不喜欢的歌手、不喜欢的风格 | 手机报告二维码无效或不支持，手动取消。独立官网登录两次均通过。会员状态 1，雷达推荐 5 + 5，收藏歌单 0。三类偏好初次报错，修复后再次登录均正确返回 0。应用内取码、换码、取消已另行复测通过，尚未验证手机确认新码 |
| 酷狗音乐 | 近七天排行、所有时间排行 | 扫码和本人核验通过。两种榜单均为 0，非空排序与次数由离线样本覆盖。原有日推 30，最近播放 1 + 0，会员状态 1 |
| 汽水音乐 | 熟悉的旋律 | 取码并进入等待，两轮均在确认阶段收到 HTTP 200 和业务码 1049。未建立本人会话。新增推荐、目录翻页及错误分类仅通过离线测试 |

本轮没有提交评论、点赞、订阅、收藏修改或推荐反馈。新栏目均为读取。视频、歌曲仍由各来源的媒体策略单独核验权限。未对本次账号执行完整播放和下载，不能由会员状态、目录可见性或列表中的媒体编号推断资格。

## 适配依据与差异

- **哔哩哔哩**
  - 参考的上游实现 登录<br>[扫码](https://github.com/bilibili-plugins/bilibili-api-collect/blob/master/docs/login/login_action/QR.md)<br>个人内容<br>[收藏夹](https://github.com/bilibili-plugins/bilibili-api-collect/blob/master/docs/fav/info.md)、[历史](https://github.com/huang3292/bilibili-API-collect-save/blob/master/docs/historytoview/history.md)<br>参考实现<br>[music-lib](https://github.com/guohuiyuan/music-lib/blob/20bd7ae341d764ae8771ea56f795ce377eed51fa/bilibili/login.go)
  - 轻音的处理 [适配器](../../src/services/sources/bi/account.ts)兼容实测的新版扫码页和旧版路径，核对官方域名、参数和本次取码标识。通过本人接口后才加载个人栏目。收藏夹校验所属用户，历史仅续载时间向前的有效视频游标，失效或不支持的条目计入缺项
- **咪咕音乐**
  - 参考的上游实现 [MiguGo 网页接口](https://github.com/ChenL-eon/MiguGo/blob/793e11e5160ce010433c1bbe71dafc26e96f6eed/lib/services/api/migu_music_api.dart) · [账号目录模型](https://github.com/ChenL-eon/MiguGo/blob/793e11e5160ce010433c1bbe71dafc26e96f6eed/lib/models/account_library.dart)
  - 轻音的处理 [适配器](../../src/services/sources/mg/account.ts)以本人接口识别登录。游客资料返回 290001，日推返回 200205。只取显示所需的公开字段。喜欢列表须唯一匹配，明确为零时显示空状态，其他情况需有效编号。歌单明细只请求固定的官方接口
- **网易云音乐**
  - 参考的上游实现 [api-enhanced](https://github.com/laoshuikaixue/api-enhanced/tree/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module) 中的 personalized_djprogram、user_playlist_collect 和 digitalAlbum_purchased
  - 轻音的处理 [适配器](../../src/services/sources/nc/account.ts)区分推荐节目和推荐电台，分列收藏歌单与原有歌单，分别处理已购专辑和单曲。节目按原有节目规则解析
- **QQ 音乐**
  - 参考的上游实现 [QQMusicApi 用户模块](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/user.py) · [登录模块](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/login.py)
  - 轻音的处理 [偏好和会员](../../src/services/sources/qq/account.ts)检查业务码和对应数组。实测 GetDislikeList 空页返回 Page=0，改为按歌曲、歌手、风格分别记录末项编号。更新[取码参数](../../src/services/sources/qq/qr.ts)，保留手动官网入口。匿名换码曾出现连接中断，重试通过
- **酷狗音乐**
  - 参考的上游实现 [KuGouMusicApi 听歌排行](https://github.com/MakcRe/KuGouMusicApi/blob/ea838d367cd13650920448e4777c52fabbbc72f3/module/user_listen.js)
  - 轻音的处理 [排行和最近播放](../../src/services/sources/kg/feeds.ts)分别读取周榜、总榜，核对账号，分页解析歌曲，保留有依据的播放次数。最近播放遇到曾出现的游标停止续载
- **汽水音乐**
  - 参考的上游实现 [SodaMusic-Download 推荐](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/server/apis/recommend-song-tab.js) · [lxserver 模式参数](https://github.com/XCQ0607/lxserver/blob/7d41097cadb86afb20a52a6867531067d8423085/src/server/discover/qishuiClient.ts)
  - 轻音的处理 [推荐与目录](../../src/services/sources/qs/accountTracks.ts)区分 fresh 与 familiar。后者来自兼容实现，PC 账号实测仍待完成。自建歌单与混合收藏需要明确的后续页标记和新游标。嵌套业务错误优先于空列表

[酷我上游](https://github.com/qyhqiu/kuwoMusicApi/tree/e8e720b90b4d7e3052078a3380906f2b3349e388)和跨平台项目中的[酷我](https://github.com/guohuiyuan/music-lib/blob/20bd7ae341d764ae8771ea56f795ce377eed51fa/kuwo/user_playlist.go)、[千千](https://github.com/guohuiyuan/music-lib/blob/20bd7ae341d764ae8771ea56f795ce377eed51fa/qianqian/user_playlist.go)未提供本次能验证的完整本人登录与私有歌单读取流程。另查阅了 [5sing](https://github.com/i5sing/5sing-mobile-api)、[喜马拉雅](https://github.com/sld272/Ximalaya-Downloader) 等候选项目。当前未接入这些来源的新个人栏目。后续接入应分别验证用户主动登录、本人识别、实际业务读取和退出。仅有公开目录、下载工具或需要导入他处登录凭据的实现不足以完成这组验证。

### 目录跳转与翻页

咪咕日推与歌单明细沿用[账号页跳转校验](../../src/main/integrations/accountTargets.ts)。带有效专辑编号时可进入专辑，只有唯一歌手且编号有效时才提供歌手入口。汽水查找喜欢列表时只认平台返回的专用类型，最多查看五页本人目录。遇到重复游标、多个候选或账号不符会停止。找到歌单后从第一页读取歌曲，目录游标不会传给歌曲接口。这两条路径均通过离线样本验证。

## 复现与回归

为避开工作区中同时进行的其他改动，本轮按提交 `6c176d3` 对应的代码在独立副本中验证。构建、类型检查、静态检查和音源拆分均通过。全量单测 3423 项通过、18 项跳过。七组桌面脚本通过，覆盖六个模拟账号的重启恢复和退出清理，以及 88 个栏目在 100%、125%、150%、200% 缩放下的 352 组布局。网络抽样与这些模拟用例分开统计。

- 运行 `npm run typecheck`、`npm run lint`、`npm test -- --maxWorkers=4`、`npm run test:source-modules` 和 `npm run build`。按[个人栏目用例](../../tests/unit/personal-feeds.test.ts)、[哔哩哔哩用例](../../tests/unit/bilibili-account.test.ts)、[汽水用例](../../tests/unit/qishui-account.test.ts)核查身份不符、合法空页、坏数据和游标重复。
- 构建完成后依次运行 `node tests/e2e/source-session-restart.mjs`、`node tests/e2e/source-login-dialog.mjs`、`node tests/e2e/source-account-avatars.mjs`、`node tests/e2e/source-accounts.mjs`、`node tests/e2e/source-account-layout.mjs`、`node tests/e2e/netease-login.mjs` 和 `node tests/e2e/comment-actions.mjs`。这些桌面用例使用独立资料与模拟响应，验证重启恢复、退出清理、焦点归还、中英文、头像回退和多档缩放。评论用例不会发送真实评论。
- 如需联网复测，先征得账号本人同意。[只读脚本](../../tests/live/source-account-read.mjs)用 `node tests/live/source-account-read.mjs BI --cancel` 检查匿名取码和刷新，将 BI 替换为 QQ、KG 或 QS 可检查其他扫码来源。网易云使用 `node tests/live/source-account-read.mjs NC --login` 进入官网。使用 `--login` 时请在独立窗口亲自完成登录。咪咕运行 `node tests/live/source-account-read.mjs MG --login`，QQ 官网运行 `node tests/live/source-account-read.mjs QQ --website`。验证后断开测试会话，测试资料与日常使用的轻音资料分开。

## 账号实体与播放队列复测

2026-12-23，在 Windows 独立轻音资料中通过 QQ 音乐官网登录，两轮均只读。第一轮用 `node tests/live/source-account-read.mjs QQ --website --coverage` 检查 18 个栏目和抽取的歌单明细，修复后用 `node tests/live/source-account-read.mjs QQ --website --lists` 复查歌单与封面。结果按返回行统计，同一首歌可能出现在多个栏目。

| 检查对象 | 观察结果与处理 |
| --- | --- |
| 歌曲 | 172 行都有歌名、歌手文本、专辑名、时长、专辑入口及封面引用。封面引用存在不代表图片一定能解码。32 行没有单一歌手入口，不能据此判定歌手信息缺失。合作曲详情现按有效编号分别提供歌手入口，缺少编号时保留文本。新增入口用离线样本验证。 |
| 歌单 | 首轮 40 条推荐歌单的信息齐全，首页 1 条和自建 2 条缺少作者及曲数。现在每页最多为 4 条信息不足的歌单查询详情，核对歌单编号及访问状态后才补缺。复测 43 条都有标题、作者、曲数和播放量。41 条有封面，其中抽取的 9 张均在 Electron 内解码成功。另 2 条是零首歌的自建歌单，上游未提供封面和简介，保留空态。 |
| 好友和其他收藏 | 60 条好友记录均有名称及头像引用，未返回简介。该账号的喜欢、收藏歌单、专辑、视频和部分关注栏目返回空列表，无法验证这些栏目的非空数据。 |

[实体样本](../../tests/unit/account-metadata.test.ts)还覆盖网易云歌单中未列出的曲目、酷狗的嵌套专辑和歌手、汽水的专辑与歌手编号、咪咕歌单作者及哔哩哔哩收藏夹计数。其余五个平台本轮未重新登录。账号歌曲复用对应音源的资料补全逻辑，排除云盘、节目、视频和本地文件。补充请求失败时仍显示原始列表。

### 从列表中间开始播放

原来账号页只传被点中的行，主进程用单首歌曲替换队列。双击歌名还可能触发浏览器自动选词，导致行操作被当作拖选。现在在账号页双击歌曲、聚焦歌曲后按回车或打开歌曲详情点播放，都会按显示顺序提交同类媒体，并从选中行开始。歌单中重复出现同一首歌时，按所在行定位。

保持列表打开时，歌单、喜欢、历史等有末页的列表在起播后继续翻页。分页使用一次性标识，遇到重复页、手动改队列、切换栏目或读取失败时停止追加。自动续载以 1500 项为界按页停止。私人 FM 等持续生成内容的栏目只播放已加载项。多选、下一首播放、追加和下载仍按原有操作范围执行。

[队列单测](../../tests/unit/account-playback.test.ts)覆盖失效条目、混合来源、重复歌曲和翻页重叠。构建后依次运行 `node tests/e2e/source-account-layout.mjs`、`node tests/e2e/source-session-restart.mjs` 和 `node tests/e2e/source-accounts.mjs`。桌面模拟覆盖 352 组布局和三个播放入口。三页喜欢列表无需滚动即可从 30 项续载至 62 项。使用模拟咪咕响应经过真实主进程队列，点中第 3 行与第 1 行同曲的记录后，队列由 30 项扩至 32 项，原顺序、当前行和播放会话均未改变。本轮没有验证真实音频播放或下载，也未修改云端收藏。
