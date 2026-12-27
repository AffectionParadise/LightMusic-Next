# 音源账号、下载歌词与家庭媒体库

连接服务器或保存文件时，先看[连接操作](../guides/connections.md)与[下载管理](../guides/playback.md#下载管理)。

排查兼容性时，对照[历次账号验收](../reports/source-account-verification.md)和[本轮测试记录](../reports/account-media-verification.md)，确认协议与部署版本。

## 使用入口

| 目标 | 在轻音中操作 | 结果与恢复 |
| --- | --- | --- |
| 登录音源 | 设置 → 音源，或主界面的账号登录入口 | 本人核验成功后从侧栏进入推荐、收藏、记录和我的。退出后该账号的临时列表操作失效 |
| 让歌词随音频携带 | 设置 → 下载 → 音质与歌词 → 将歌词嵌入音频文件 | 新下载的歌曲会尝试写入原文。关闭后不再写入，已保存文件不变 |
| 接入自建服务 | 主菜单 → 家庭媒体库，或设置 → 连接与集成 → 音乐服务 → 家庭媒体库 → 管理 | 先选协议再填地址与凭证。切换类型会清空草稿。可断开、清除保存的凭证，导入的音频保留 |

## 应用内扫码

侧栏、设置和评论区共用[二维码控件](../../src/renderer/src/features/accounts/AccountQr.tsx)与[会话状态](../../src/renderer/src/features/accounts/session.tsx)。只有取码和换码请求返回图片。主进程为每次扫码建立独立的临时分区。刷新时撤销旧分区、检查任务和连接，按会话版本丢弃迟到结果。已验证的账号和启动恢复中的账号不能换码。酷狗在同一次登录中沿用已确认的设备登记，汽水保留限频等待。

- [网易云](../../src/services/sources/nc/account.ts)通过现有请求客户端取码，用 uqr 在本机编码登录网址。[扫码状态参考](https://github.com/darknessomi/musicbox/blob/master/NEMbox/api.py)
  - 手机确认后若出现 8821，轻音会停止检查并收起二维码。点「在官网登录」，在新窗口完成网易云的登录与验证，保留窗口直到轻音自动关闭。关闭窗口可取消。侧栏和设置里也可选「重新扫码」。
  - 只有取码或检查二维码时收到 8821 才提供此入口。旧分区随即销毁。用户点击后才用新临时分区加载固定的网易云官网，忽略响应里的链接和文案。登录前的未认证状态继续等待，只有本人资料核验成功才接入账号和保存登录。重启恢复不会打开网页。
  - 构建后运行 `node tests/e2e/netease-login.mjs`，用离线样本检查停止轮询、取消重试、窗口隔离、身份核验和中英文布局。
- [QQ 音乐](../../src/services/sources/qq/qr.ts)使用音乐 App 扫码，收到状态订阅确认后才显示图片。mqtt-packet 负责 MQTT 5 编解码。服务迁移时只向固定的官方域名限次重连。扫码确认后再核验本人。两项新增依赖随主进程构建打包，无需安装本地服务或原生扩展。[移动端扫码参考](https://github.com/L-1124/QQMusicApi/blob/main/qqmusic_api/modules/login.py) · [MQTT 5 状态码](https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html)

- [哔哩哔哩](../../src/services/sources/bi/account.ts)只接受指定官方扫码页面，检查参数和本次取码标识。手机确认后，用本人资料再次核验登录状态和身份。收藏夹、历史游标和用户主页分别校验所属账号、时间方向和目标类型。
- [咪咕音乐](../../src/services/sources/mg/account.ts)只提供官网登录。QQ 音乐也可在开始扫码前或取消扫码后选择「在官网登录」。用户主动打开的[独立平台窗口](../../src/main/integrations/platformWindow.ts)只加载允许的站点。官网显示已登录后，轻音仍需通过该来源的本人接口，关闭窗口可以取消等待。

QQ 音乐的本人主页有时只提供非数字用户标识。仅在本人核验成功后允许将该标识作为 QQ 音乐的会话所有者，沿用原加密记录、保留周期和退出清理流程。旧数字编号仍可读取。重启时必须重新核验为同一身份。

构建后运行 `node tests/e2e/source-session-restart.mjs` 检查模拟确认、加密保存与重启。运行 `node tests/live/source-account-read.mjs NC --cancel` 可联网检查取码、等待、手动刷新及取消。来源参数也可用 QQ、KG、QS 或 BI。该检查不扫码、不访问个人目录。

## 登录后业务

各平台新增栏目、官网登录条件、真实空列表与离线样本的区别见[账号接口排查和实测](../reports/account-api-audit.md)。

账号页顶部的「登录状态」在分类上方展开，所有栏目共用同一入口。目录复用公共封面卡片、人物头像、视频海报和歌曲行。歌单详情返回时按条目键恢复焦点与滚动位置。高度不足时页头和目录一起滚动，避免固定页头挡住内容。

[目录字段解析](../../src/services/integrations/accountCards.ts)只提取展示所需的文本、封面和统计。未知计数留空，明确的零值保留。网易云关注与粉丝的用户编号留在主进程，点击时通过会话键解析到公开主页。视频按来源明确返回的编号类型接入原播放流程，最近观看记录不授予收藏操作。构建后运行 `node tests/e2e/source-account-layout.mjs` 检查模拟账号在多档缩放下的布局及键盘交互。

[来源账号声明](../../src/shared/sourceAccounts.ts)定义允许的栏目。[账户管理器](../../src/main/integrations/sourceAccounts.ts)在读取前确认本人和会话版本。前端只能请求当前来源声明的栏目，打开歌单需要本会话签发的条目键。封面由内部句柄提供。业务数据、帐号 ID 和响应结构按来源解析，不把上游签名地址或令牌作为列表字段传给界面。

| 来源 | 本次扩充与修复 |
| --- | --- |
| 网易云音乐 | 历史日推先取日期，再逐日取曲目。关注歌手新歌和新 MV 分别记录时间游标。另接入推荐电台、推荐 MV、收藏专栏和收到的评论<br>**业务边界和上游依据**　[日推日期](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/history_recommend_songs.js)、[新歌](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/artist_new_song.js)、[评论收件列表](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/msg_comments.js)。收到的评论与本人发出的评论分开。新栏目只读，不自动标记已读或做反馈 |
| QQ 音乐 | 新歌推荐通过 `get_new_song_info` 读取最新频道，好友通过 `GetFriendList` 使用从零开始的页号。收藏视频有可信 VID 时可作为媒体项打开<br>**业务边界和上游依据**　[推荐模块](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/recommend.py)、[用户模块](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/user.py)。新歌是频道推荐。个性化内容仍从猜你喜欢、雷达和首页获取。喜欢歌曲沿用官网确认并回读 |
| 酷狗音乐 | 独立好友列表。收藏和赞过的视频只在明确给出有效 MV 哈希时升级为媒体项。避免统计值为零时误丢非空好友或粉丝数组<br>**业务边界和上游依据**　[好友接口](https://github.com/MakcRe/KuGouMusicApi/blob/ea838d367cd13650920448e4777c52fabbbc72f3/module/user_friends.js)使用关系服务。按本人核对响应，保留关注、粉丝、日推、私人 FM 和云盘原有入口 |
| 汽水音乐 | 从本人歌单的类型标记识别喜欢列表，复用歌单明细游标。混合收藏按明确类型处理歌曲、歌单、专辑和歌手。扫码业务错误结束轮询并提示<br>**业务边界和上游依据**　[PC 歌单](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/server/apis/me-playlists.js)、[混合收藏](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/server/apis/me-collection-mixed.js)、[类型标记参考](https://github.com/XCQ0607/lxserver/blob/7d41097cadb86afb20a52a6867531067d8423085/src/server/discover/qishuiClient.ts)。喜欢类型来自兼容实现，真实 PC 账号尚未验证。未启用全量双向同步 |

网易云最近声音的实际响应将节目放在 <code>data.list[].data.<wbr>pubDJProgramData</code>。先用[节目适配器](../../src/services/sources/nc/program.ts)检查节目和音频编号及付费标记，缺少可靠编号时保留节目名、电台和封面。不能用音频编号推断付费节目已授权。推荐 MV、收藏视频进入原有媒体请求流程，播放和下载分别核权。

登录状态与业务权限分开处理。空列表、未登录、权限受限、结构不符和分页失效需要分别判断。翻页游标留在对应会话内，遇到重复、不合法或倒退方向错误的游标会停止续载。汽水扫码保留频率限制、未确认和拒绝的独立提示，其他明确的业务失败归为 `qrFailed`。网络错误和平台明确拒绝分开处理。

### 各音源的操作权限

| 来源 | 云端收藏 | 评论 | 其他主动操作 |
| --- | --- | --- | --- |
| 网易云音乐 | 喜欢歌曲同步、歌单与专辑等订阅、可编辑歌单成员管理 | 对已支持的资源提供原有互动操作 | 每日推荐与私人 FM 反馈、会话续期与平台退出 |
| QQ 音乐 | 歌曲喜欢走官网确认，使用当前账号回读 | 歌曲评论，受平台返回的本人及可操作状态约束 | 断开本地会话 |
| 酷狗音乐 | 歌曲喜欢与同步，读取受限时不以空歌单覆盖本地 | 按酷狗适配器支持的目标及动作执行 | 会话续期、断开本地会话 |
| 汽水音乐 | 本轮只开放可识别的收藏目录和喜欢列表读取路径 | 没有可验证的评论写入路径 | 断开本地会话 |
| 哔哩哔哩 | 只读本人收藏夹、稍后再看 | 未接入写入 | 断开本地会话 |
| 咪咕音乐 | 只读本人的喜欢、自建和收藏歌单 | 未接入写入 | 断开本地会话 |

评论写入、喜欢、订阅和推荐反馈仍由各音源声明能力并由用户主动触发。本次没有实测账号写入。酷我只提供官网入口。未将需要独立凭据、特殊客户端环境或没有稳定身份回读的接口列为已支持。服务返回成功后仍要核对账号和最终收藏状态。

## 下载歌词与文件安全

`embedLyrics` 默认关闭。旧配置缺字段时采用默认值，“歌词文件”设置组可以恢复默认。开启后针对新下载的音频尝试替换歌词标签，不批量改写本地文件，不处理单独下载的歌词或 MV。

| 随歌曲下载歌词 | 将歌词嵌入音频文件 | 会得到什么 |
| --- | --- | --- |
| 关 | 关 | 保留原文件中的歌词标签，不主动取词 |
| 开 | 关 | 使用既有侧车文件规则。逐字、译文和罗马音按原设置处理 |
| 关 | 开 | 仅把原文写入音频标签，不另存歌词 |
| 开 | 开 | 两者共享一次取词流程。侧车文件与标签分别报告结果 |

[下载队列](../../src/main/downloads/downloads.ts)沿用换源时的候选录音顺序和取词总时限。嵌入内容来自已解析原文，保留行时间，去除内部逐字时间标记。空内容、空字符和超过[标签长度上限](../../src/shared/tags.ts)的内容不写入。需要逐字效果、译文或罗马音时请同时保留独立歌词文件。外部播放器是否能按时间滚动取决于其对歌词标签内 LRC 的支持。

[标签写入](../../src/main/downloads/downloadTags.ts)复用已有的 node-taglib-sharp 和元数据工作线程。支持 MP3、FLAC、普通 M4A、WAV、AIFF、Ogg Vorbis 和 Opus。裸 AAC、分片 M4A 跳过。每次尝试都使用新的临时副本，回读标签并检查采样率、声道等信息。失败时回退到可写入的组合。最终文件大小和摘要在标签处理后计算。

任务详情区分“已嵌入歌词”和“歌词未嵌入”。未启用或历史记录没有结果时不推断状态。故障报告会记录相关任务的 `embeddedLyrics` 结果。普通下载记录导出不含这一字段，两种导出均不含歌词正文。移除下载记录不会清除已经写入音频的内容。如需去掉已嵌入歌词，可用本地标签编辑器清空歌词字段并核对备份。

## 家庭媒体库协议与兼容性

使用可信的 **HTTPS** 基地址，保留反向代理前缀。地址不接受内嵌凭证、查询串或片段，不跟随重定向。每次只连接一台服务器。原来单独的 Navidrome 快速导入入口继续使用其独立设置。新入口使用[统一协议表](../../src/shared/home.ts)、[连接管理](../../src/main/library/homeLibrary.ts)及[服务端请求与文件发布](../../src/services/library/homeServer.ts)。

| 选择项 | 凭证与地址 |
| --- | --- |
| Jellyfin | 本人访问令牌，填服务根地址<br>**请求与能力**　`Users/Me`、`Items`，支持搜索、分页、获权下载和本人会话遥控。参见 [Jellyfin 下载接口](https://github.com/jellyfin/jellyfin/blob/master/Jellyfin.Api/Controllers/LibraryController.cs) |
| Emby | 用户访问令牌，通常填带 `/emby/` 的 API 基地址。可填本人用户 ID<br>**请求与能力**　未填 ID 时请求 `Users/Me`，填写后通过[用户详情](https://dev.emby.media/reference/RestAPI/UserService/getUsersById.html)核对响应 ID。使用[账号曲库](https://dev.emby.media/reference/RestAPI/ItemsService/getUsersByUseridItems.html)、[文件下载](https://dev.emby.media/reference/RestAPI/LibraryService/getItemsByIdDownload.html)及会话接口。遵守用户策略与单项下载限制 |
| Plex | Plex Media Server 基地址和本人令牌，勿填网页播放器地址<br>**请求与能力**　[PMS 接口](https://developer.plex.tv/pms/)列出音乐分区，按 `type=10` 读取曲目，跨分区翻页。只接受同一服务器指定格式的单文件部件路径，使用 `download=1` 请求原文件。遇到 403 停止 |
| Subsonic / Navidrome | 服务根地址、用户名、密码或服务专用密码<br>**请求与能力**　按 [Subsonic REST](https://www.subsonic.org/pages/api.jsp)每次请求使用新盐值。先以 1.16.1 探测，只有服务版本过低的错误码 30 才回退至 1.13.0。不会降级成明文密码参数 |
| OpenSubsonic · API Key | 本人用户名和服务器签发的 API Key<br>**请求与能力**　按[密钥扩展](https://opensubsonic.github.io/docs/extensions/apikeyauth/)单独认证。用户名仅用于查询本人下载角色。密钥作为查询参数发送，应关闭代理和服务端查询串日志并可随时撤销密钥 |
| WebDAV | 指向音乐文件夹的 HTTPS 地址、用户名和应用密码<br>**请求与能力**　按 [WebDAV](https://www.rfc-editor.org/rfc/rfc4918) 使用 `PROPFIND Depth: 1` 读取直接子项。进入子目录后按文件名筛选当前层，用 GET 读取文件，不遍历整个服务器、不写入远端 |

Subsonic 两种模式均通过 [search3](https://opensubsonic.github.io/docs/endpoints/search3/) 搜索歌曲。仅在 [getUser](https://opensubsonic.github.io/docs/endpoints/getuser/) 返回同一用户并明确给出下载角色时开放 [download](https://opensubsonic.github.io/docs/endpoints/download/)。未提供用户查询的实现仍可浏览。旧服务器如不支持空搜索，请输入实际关键词。

### 可按协议尝试的服务

以下项目有相应协议或客户端说明。兼容性仍取决于部署版本、认证方式和开放端点。已完成的协议测试和未覆盖的部署环境见[验收范围](../reports/account-media-verification.md)。

- **有音乐索引服务**　从 [Subsonic](https://www.subsonic.org/pages/api.jsp) 入口尝试连接。部分部署要求单独启用兼容 API 或申请专用密码。
- **只有文件目录**　对 [Nextcloud Files](https://docs.nextcloud.com/server/latest/developer_manual/client_apis/WebDAV/basic.html)、ownCloud Files 和启用标准 WebDAV 的 NAS，直接填写账号音乐目录的 DAV 地址。此入口不依赖音乐索引服务，也不提供服务器的歌单、评分或设备遥控。

<details>
<summary>Subsonic 兼容服务的配置参考</summary>

- **服务器项目**　[Navidrome](https://www.navidrome.org/)、[Gonic](https://github.com/sentriz/gonic)
- **其他服务端实现**　[Airsonic Advanced](https://github.com/airsonic-advanced/airsonic-advanced)、[Supysonic](https://github.com/spl0k/supysonic)
- **兼容接口配置**　[LMS](https://github.com/epoupon/lms/blob/master/SUBSONIC.md)、[Ampache](https://ampache.org/docs/configuration/subsonic/)
- **专用密码**　[Funkwhale](https://docs.funkwhale.audio/develop/user/subsonic/password/request.html)
- **云盘音乐应用**　[Nextcloud / ownCloud Music](https://github.com/nc-music/oc-music)

</details>

### 限制与故障定位

- 连接成功且首页可读后才替换当前会话。只在勾选“记住连接”后将协议、地址、用户名与凭证一起通过系统密钥库加密保存在 `home-account.bin`。旧记录按 Jellyfin 读取。保存内容保留到替换或清除，重启后需要主动重连。密钥库不可用时可取消勾选。
- 元数据单次最多 4 MiB，限时 15 秒。普通曲库每页最多 40 条。设备遥控仅在 Jellyfin 和 Emby 可用，发送命令前再次核对本人和可控状态。WebDAV 地址不返回渲染层，目录切换后旧条目键失效。拒绝跨站资源、越级路径和带文档类型或实体声明的目录 XML。
- “保存到本地”以当前目录的可下载项为准。音频最多 512 MiB，先用临时文件写入，拒绝异常状态码、已知长度不符和不支持的媒体类型。通用二进制响应还须识别音频容器头。保存至资料目录的 `home-library` 后加入本地音乐。断开连接与清除凭证都不删除音频。
- 搜索成功但无法保存时，先核对用户下载策略、文件大小、格式与服务器是否返回重定向。WebDAV 首次连接过大时可缩小到专辑子目录。服务器不支持某项能力时不要改用播放流替代下载。
