# 六个音源的登录与账号接口

[返回轻音 · 六个音源的登录、账号功能与媒体授权验收方案](source-account-integration.md)。本页是 2026-12-22 方案的第 5 节。按平台核查登录、读写范围和验收条件。已实现的行为另见[账号实测](../reports/source-account-verification.md)。

### <a name="detail-51-网易云音乐-nc"></a>5.1 网易云音乐 NC

[轻音取流实现](../../src/services/sources/nc/playback.ts) · [既有接口排查](../reports/netease-api-audit.md) · [匿名验证边界](../reports/netease-api-verification.md)

| 用户能力 | 上游实现及动作 |
| --- | --- |
| 扫码与续期 | [login_qr_key](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/login_qr_key.js) → [login_qr_create](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/login_qr_create.js) → [login_qr_check](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/login_qr_check.js) → [login_status](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/login_status.js)、`user_account`，续期 [login_refresh](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/login_refresh.js)，退出 `logout`<br>**在轻音中的落点和验收重点**　以扫码响应内层状态区分等待、确认、失效和成功。读取本人账号和资料 ID，处理新用户缺资料。外层成功不能直接设为已登录 |
| 个人推荐 | [recommend_songs](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/recommend_songs.js)、`recommend_songs_v1`、`recommend_resource`、[personal_fm](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/personal_fm.js)<br>**在轻音中的落点和验收重点**　每日歌曲、推荐歌单、私人 FM 分卡呈现。按真实歌曲 ID 去重，保留推荐理由。播放下一首与 `fm_trash`、`recommend_songs_dislike` 分开，后两者为主动反馈 |
| 喜欢与歌单 | [likelist](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/likelist.js) 与 [like](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/like.js)、`like_v1`，`user_playlist`、`playlist_detail`、`playlist_track_all`、[playlist_tracks](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/playlist_tracks.js)、`playlist_subscribe`<br>**在轻音中的落点和验收重点**　本人 UID 取喜欢 ID，再分批补详情。歌单按所有者分自建及收藏。增删曲传目标歌单和原生曲目 ID，重读成员确认。审查上游多次调用路径，避免重复写 |
| 订阅与个人资料 | `album_sublist / album_sub`、`artist_sublist / artist_sub`、`mv_sublist / mv_sub`、`dj_sublist / dj_sub`、`record_recent_song / record_recent_video`、[user_cloud](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/user_cloud.js)、`user_cloud_detail`<br>**在轻音中的落点和验收重点**　各资源独立分页和取消订阅。云盘文件、最近播放与喜欢分栏，首版只读，不并入本地播放统计。账号未授权访问的详情保留占位 |
| 评论 | [comment_new](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/comment_new.js)、`comment_floor`、[comment_add](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/comment_add.js)、[comment_reply](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/comment_reply.js)、`comment_like`、`comment_delete`、`user_comment_history`<br>**在轻音中的落点和验收重点**　由实际资源类型解析线程。发送时带正文，回复绑定父评论，点赞带目标状态，删除只允许本人。先在歌曲验证，再逐类开放 MV、歌单、专辑、电台与节目 |
| 歌曲与视频 | `vip_info`、`song_purchased`、`check_music` 提供线索。[song_url_v1](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/song_url_v1.js) 与 [song_download_url_v1](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/song_download_url_v1.js) 分用途。[mv_url](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/mv_url.js) 和 [video_url](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/video_url.js) 分对象<br>**在轻音中的落点和验收重点**　歌曲按 `id + level` 请求并记录实际档位和时长，核验试听、版权和下载授权。MV 用 MV ID，普通视频另用视频标识，不拿封面或预告算成功。禁用上游替代音源选项 |

**先做的对照**　历史匿名报告记录下载专用接口出现业务码 `301`。复测时分别记录会话重验、播放地址、下载地址及限权响应。不能把某个接口的 `301` 统一解释为整个平台登录失效。准备本人已喜欢和明确未喜欢的歌曲各一首，核对列表分页、切换状态、官方客户端回读与撤销。私人 FM 的下一批不能因网络重试产生额外的“不喜欢”。

### <a name="detail-52-酷狗音乐-kg"></a>5.2 酷狗音乐 KG

**实施记录 · 2026-12-22**　[账号适配器](../../src/services/sources/kg/account.ts) 已接入「设置 → 音源 → 音源账号」。[分项结果](../reports/source-account-verification.md#酷狗媒体与汽水扫码复测) 区分真实账号、空列表、离线契约和被拒请求。下方上游清单还列出了待实施的能力。

**环节 · 已实现的处理与限制**

- **二维码** 复用账号面板。调用 HTTPS 的 `/v2/qrcode` 取得官方 PNG，使用同一临时会话轮询 `/v2/get_userinfo_qrcode`。补齐请求公共参数后，原有 20010 不再复现。1 等待、2 待手机确认、4 进入本人复核、0 过期。取消、超时、退出后中止请求，销毁会话
- **身份** 原计划中的 `user_info` 在当前网络下证书主机名不匹配。改用 [user_detail](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/user_detail.js) 对应的 HTTPS 网关 `/v3/get_my_info`。扫码确认的用户编号绑定本次会话。本人响应有编号时必须一致，缺少编号时要求同会话授权请求成功且昵称和扫码结果一致。单凭昵称、公开资料或扫码状态均不能登录
- **每日推荐** [everyday_recommend](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/everyday_recommend.js) 读取 `song_list`。复用酷狗歌曲映射，保留发行版本与音频哈希，播放仍按原有媒体策略核验
- **推荐与账号资料** [栏目适配器](../../src/services/sources/kg/feeds.ts) 接入私人 FM、风格推荐、历史日推、最近播放、会员状态、已购歌曲与专辑、关注和粉丝。历史日推按日期和分组名二次读取，最近播放按当前会话保存分页位置。视频收藏、赞过的视频和云盘仅展示列表。会员信息不参与放行判断
- **歌单与喜欢** [同步实现](../../src/services/sources/kg/likes.ts) 按系统角色、创建者、类型和删除标志确认“我喜欢”，要求成员数完整。通过原生曲目编号对比，添加时重新核对发行版本和哈希，移除必须取得唯一的云端文件编号。本人目录刚确认的零计数只用于展示和只读预览，打开空歌单时重新核对目录。非空预览与所有写入仍需完整成员。收到 20028 或 34139 暂停重复请求并清除旧预览
- **续期和设备** 使用 HTTPS 网关调用登录服务。返回凭据后重新核验本人。未证明延期时保留原状态并提示。普通扫码不登记设备。「登记设备并登录」单独确认后才尝试[上游设备登记](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/register_dev.js)，仅发送随机实例标识与应用名称，不克隆手机参数。本轮未做真实登记，不能保证解除 20028
- **评论** [评论适配器](../../src/services/integrations/kgComments.ts) 按歌曲、专辑和歌单分池。最新列表使用授权会话，热门列表继续公开阅读。回复和删除都重新读取已查看的原页，删除另核对本人身份。只展示平台提供的本人点赞状态，上游缺少可确认的赞与撤销接口
- **歌曲和 MV** 凭据只在当前账号的酷狗 HTTPS 媒体请求中使用。歌曲按用途取址，视频逐次检查与资源相符的许可。退出时终止账号请求，播放地址不写入曲库。两个公开样本的游客和登录对照均已完成
- **回归** `node tests/live/source-account-read.mjs KG --cancel` 验证撤销，`KG --login` 在轻音内显示二维码并由本人确认。[真实结果及限制](../reports/source-account-verification.md#酷狗媒体与汽水扫码复测) 单独登记

[轻音授权判断](../../src/services/sources/kg/availability.ts) · [取流实现](../../src/services/sources/kg/playback.ts) · [历史验证](../reports/kugou-api-verification.md)

- 用户能力 **酷狗扫码**
  - 上游实现及动作 [login_qr_key](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/login_qr_key.js) → `login_qr_create` → [login_qr_check](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/login_qr_check.js) → [user_info](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/user_info.js)，[login_token](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/login_token.js) 刷新
  - 在轻音中的落点和验收重点 上游注释为 1 等待、2 待手机确认、4 授权成功、0 过期，先做状态样本再实测。状态 4 后核对本人 ID。微信及 QQ 通道单独评审，不能复用 QQ 音乐会话。禁止代用户授权
- 用户能力 **推荐与权益说明**
  - 上游实现及动作 [everyday_recommend](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/everyday_recommend.js)、`everyday_history`、`personal_fm`、`user_history`、`user_vip_detail`、`user_purchased_songs`、`user_purchased_albums`
  - 在轻音中的落点和验收重点 日推、往期、私人 FM、最近播放和已购分区。会员及购买用于解释结果，不能单独授予文件访问
- 用户能力 **歌单与喜欢**
  - 上游实现及动作 [user_playlist](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/user_playlist.js)、[playlist_track_all_new](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/playlist_track_all_new.js)<br>[playlist_add](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/playlist_add.js)、[playlist_del](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/playlist_del.js)<br>[playlist_tracks_add](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/playlist_tracks_add.js)、`playlist_tracks_del`<br>`playlist_tracks_sort`、`playlist_update`
  - 在轻音中的落点和验收重点 保留所有者、平台列表 ID、全局收藏 ID、专题 ID 和成员标识。先证明默认喜欢列表角色，不按标题硬猜。收藏歌单、取消收藏、编辑自建列表、移出单曲各用不同命令。排序先核对完整版本
- 用户能力 **其他收藏**
  - 上游实现及动作 `user_video_collect`、[mv_collect](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/mv_collect.js)、`mv_collect_del`、`artist_follow / artist_unfollow`、`user_cloud / user_cloud_url`
  - 在轻音中的落点和验收重点 MV 收藏与歌手关注分别验证，云盘只展示本人资源，不将私有链接保存到收藏元数据
- 用户能力 **评论**
  - 上游实现及动作 `comment_music`、[comment_music_send](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/comment_music_send.js)、[comment_floor_send](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/comment_floor_send.js)、`comment_music_del`、`comment_playlist_send`、`comment_album_send`
  - 在轻音中的落点和验收重点 保留曲目哈希、评论所属资源和父层标识。歌曲主评、楼中楼、歌单、专辑分别解释返回码。视频弹幕不并入评论。未确认删除能力的类型不显示删除操作
- 用户能力 **歌曲与 MV**
  - 上游实现及动作 [privilege_lite](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/privilege_lite.js)、`song_url`、[song_url_auth](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/song_url_auth.js)、[song_url_new](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/song_url_new.js)，[video_privilege](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/video_privilege.js) 和 [video_url](https://github.com/MakcRe/KuGouMusicApi/blob/4fa0ab271129a02b677bfd95b7d4619a090f2d44/module/video_url.js)
  - 在轻音中的落点和验收重点 按曲目哈希、发行版本和档位绑定。根据已验证契约选一条取址实现，禁止授权拒绝后轮询其他实现。视频按 `play / download` 分别验证授权，再核对文件哈希、大小及清晰度

**先做的对照**　既有报告的 `32155307` 在匿名请求下被拒绝，可作为候选负例，先确认今天仍指向同一资源。另选一首确定获权的歌曲与对应 MV 对照。旧报告仅取得部分 HTTP 206 首段，仍需实际连续解码和单独下载。会话刷新后检查原歌单所有者与成员 ID，避免把取消收藏误写为删除自建歌单。

### <a name="detail-53-qq-音乐-qq"></a>5.3 QQ 音乐 QQ

**实施记录 · 2026-12-22**　[账号适配器](../../src/services/sources/qq/account.ts) 拆分推荐、收藏和我的栏目。[实测报告](../reports/source-account-verification.md#qq-音乐与酷狗登录复测) 记录各接口、样本、原状态和恢复结果。

- 猜你喜欢使用登录后的私人电台。雷达、首页歌单和推荐歌单请求携带当前会话。首页按已见楼层续页，推荐歌单使用平台返回的位置。旧版每日推荐和私人 FM 请求均返回 500003，保留失败记录。
- 歌曲评论按会话读取，不复用游客缓存。回复、删除或投票先核对本会话读过的评论、所在歌曲与当前服务端状态。真实账号验证了赞和取消赞，发布、回复、本人删除仅通过离线样本。
- 喜欢目录使用 201，按原生 MID 与本地同源歌曲比较，详情按 MID 对齐。重复、缺页、被过滤或归属不符会中止同步。网页直写返回业务码 80105，轻音使用当前隔离会话打开官网歌曲页，由本人确认。每次只打开一首，关窗后重新验证身份并回读状态。预览、导入、官网确认和恢复均已实测。
- 歌曲与 MV 在登录前后都验证了同一资源的连续解码。缺少下载授权时不保存文件。MV 的整体和分档许可同时生效，显式拒绝优先，详见[媒体对照](../reports/source-account-verification.md#qq-音乐媒体对照)。未验证会员专属档位和真实下载成品。

[轻音取流实现](../../src/services/sources/qq/playback.ts) · [已有 QQ 接口排查](../reports/qq-api-audit.md)

四个仓库共享一份轻音账号视图。优先以一个已获准且能完成全流程的实现为主线，其他版本用于核对字段含义和补足用例。禁止把不同应用、登录通道或用户的授权材料拼在同一次请求中。

- 上游 **jsososo**
  - 可复用的业务线索 [用户路由](https://github.com/jsososo/QQMusicApi/blob/13b08afd3180cc74d76fff208956b77a560abd22/routes/user.js) 的 `detail / songlist / collect/songlist / collect/album`，[歌单路由](https://github.com/jsososo/QQMusicApi/blob/13b08afd3180cc74d76fff208956b77a560abd22/routes/songlist.js) 的 `add / remove / create / delete / collect`，[推荐路由](https://github.com/jsososo/QQMusicApi/blob/13b08afd3180cc74d76fff208956b77a560abd22/routes/recommend.js) 的 `daily`
  - 取舍 用于核对旧数据和动作语义。旧版全局 Cookie 及读写接口会混淆多账号归属，禁止移植。按网页找日推的方案需要重新验证
- 上游 **Rain120**
  - 可复用的业务线索 [路由表](https://github.com/Rain120/qq-music-api/blob/d05420bf098bd2769866eba81cfd48a6d0c6f50c/src/routes/router.ts) 中 `/getRecommend`、[getMusicPlay](https://github.com/Rain120/qq-music-api/blob/d05420bf098bd2769866eba81cfd48a6d0c6f50c/src/controllers/getMusicPlay.ts)、[getMvPlay](https://github.com/Rain120/qq-music-api/blob/d05420bf098bd2769866eba81cfd48a6d0c6f50c/src/controllers/getMvPlay.ts)
  - 取舍 用于区分歌曲 `songmid`、播放路径 `purl` 和 MV 的 `vid`。`getCookie/setCookie` 无法证明本人登录，不开放给渲染进程
- 上游 **sansenjian**
  - 可复用的业务线索 [接口清单](https://github.com/sansenjian/qq-music-api/blob/45d0d275b590d8c3f99270e7f74135873172c71a/src/routes/api-metadata.ts)、[getQQLoginQr](https://github.com/sansenjian/qq-music-api/blob/45d0d275b590d8c3f99270e7f74135873172c71a/src/services/apis/user/getQQLoginQr.ts) / `checkQQLoginQr`、`getWXLoginQr` / [checkWXLoginQr](https://github.com/sansenjian/qq-music-api/blob/45d0d275b590d8c3f99270e7f74135873172c71a/src/services/apis/user/checkWXLoginQr.ts)、[getUserLikedSongs](https://github.com/sansenjian/qq-music-api/blob/45d0d275b590d8c3f99270e7f74135873172c71a/src/services/apis/user/getUserLikedSongs.ts)、`getUserPlaylists / getUserCollections / getUserFavMv`
  - 取舍 对照 TypeScript 的扫码和读取接口。喜欢列表实现仍读取全局会话，须改成绑定当前用户的请求。[歌曲控制器](https://github.com/sansenjian/qq-music-api/blob/45d0d275b590d8c3f99270e7f74135873172c71a/src/controllers/getMusicPlay.ts) 处理请求会话，[MV 控制器](https://github.com/sansenjian/qq-music-api/blob/45d0d275b590d8c3f99270e7f74135873172c71a/src/controllers/getMvPlay.ts) 需单独证明同一身份确实随请求生效
- 上游 **L-1124**
  - 可复用的业务线索 身份与资料<br>[登录与续期](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/login.py)、[用户数据](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/user.py)<br>写入操作<br>[歌单写入](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/songlist.py)、[专辑收藏](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/album.py)、[评论写入](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/comment.py)<br>内容读取<br>[推荐](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/recommend.py)、[歌曲](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/song.py)、[MV](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/mv.py)
  - 取舍 用于确认会话生命周期和读写配对。只移植经授权且通过契约测试的业务语义。Python 类型和占位身份不直接带入轻音

**具体操作与验证**

1. **登录。** QQ 和微信各走一次获取二维码、扫码、拒绝、成功、过期、刷新、退出。对照 `get_qrcode / check_qrcode / check_expired / refresh_credential / logout`。手机号与移动端扫码是独立通道，首版不开放短信输入。用授权返回的主体与可信本人接口交叉核对，`getUserDetail / get_homepage` 必须排除查到任意公开主页的情况。数字账号、加密用户标识和微信映射分别保存，不按昵称或头像合并。
2. **个性化。** [getDailyRecommend](https://github.com/sansenjian/qq-music-api/blob/45d0d275b590d8c3f99270e7f74135873172c71a/src/services/apis/recommend/getDailyRecommend.ts)、[getPersonalRecommend](https://github.com/sansenjian/qq-music-api/blob/45d0d275b590d8c3f99270e7f74135873172c71a/src/services/apis/recommend/getPersonalRecommend.ts) 和 `get_home_feed / get_guess_recommend / get_radar_recommend` 对应每日、猜你喜欢和雷达。上游有可选会话与 `login: 0` 路径。只有确认真实身份参与且结果符合本人受控样本才标“为我推荐”。无法确认时显示公共推荐。`getListeningCalendar`、`get_music_gene` 和 `get_dislike_list` 单独申请读取。
3. **收藏。** 用 `get_fav_song / get_created_songlist / get_fav_songlist / get_fav_album / get_fav_mv` 对照分页。喜欢用 `like_song / unlike_song`，收藏歌单用 `fav_songlist / unfav_songlist`，收藏专辑用 `fav_album / del_fav_album`。自建歌单的 `create / add_songs / del_songs / reorder_songs / delete` 按所有者与目录 ID 验证。MV 有读取证据，写入仍待补证。记录 `songid` 与 `songmid` 的真实对应，禁止把一个强转为另一个。
4. **评论。** `get_hot_comments / get_new_comments` 复用现有阅读。用 `add_comment / delete_comment` 先验证一条本人歌曲评论的发出、回读、删除。逐类确认父评论、点赞与视频资源的参数，未证实的动作保持关闭。
5. **取址。** 将 `get_song_urls` 与 `CgiGetVkey` 的每项结果对齐到原曲及真实文件档位。`get_mv_urls / GetMvUrls` 核验 `vid` 和清晰度。历史《晴天》样本出现 `104003`，另外覆盖 `104004`、`104013`、地址为空、带地址但明确拒绝、试听与媒体错配。业务拒绝优先于地址。若无独立下载授权依据，只报告播放结果。

### <a name="detail-54-汽水音乐-qs"></a>5.4 汽水音乐 QS

**实施跟踪 · 2026-12-22**　[汽水适配器](../../src/services/sources/qs/account.ts) 对照[上游扫码配置](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/server/config/qishui-auth.js) 补齐二维码创建与检查参数，兼容秒、毫秒时间戳和相对秒数，单独处理 2156。只接受本次独立会话中由平台设置的登录状态，不读取本机其他应用的数据。明确确认后还需通过本人查询，未通过时不开放个人栏目。

| 阶段 | 当前可验证结果 | 下一步验收 |
| --- | --- | --- |
| 登录 | 取码、等待、取消和回到游客通过。复测确认 7 可伴随频率限制，弹窗和设置同步停止轮询并等待手动重试。未确认本人 | 扫码观察手机确认及本人查询，区分服务拒绝、超时、主动取消和账号切换 |
| 推荐 | 仅首页传两项首屏标志为真，按平台续页标记加载。已覆盖嵌套卡片，未取得本人的真实返回 | 统计曲目条数、缺失量和时长，核对首条可播放项目，不上报模拟播放 |
| 歌单与混合收藏 | [个人栏目](../../src/services/sources/qs/accountTracks.ts) 按会话、账号和歌单隔离详情游标，校验自建歌单归属和详情编号。混合收藏不能作为完整的喜欢清单 | 对照本人列表、空列表、非歌曲条目、跨页去重和断开再登录。未授权本轮写入 |
| 媒体 | 暂无本轮登录态播放或下载证据 | 先确认载体和授权范围，对同一首歌分开验证播放、下载。视频载体不能单独证明存在 MV |

复测见[账号记录](../reports/source-account-verification.md#酷狗媒体与汽水扫码复测)。下表列出当前固定版本的上游实现和后续目标。

[轻音来源声明](../../src/services/sources/qs/manifest.ts) 当前 `video: false`，[取流实现](../../src/services/sources/qs/playback.ts) 按歌曲 ID 和实际档位校验。上游下载工具里的“视频”需要先确定资源含义。

- 证据 实现 · [auth-qrcode](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/server/apis/auth-qrcode.js)、[auth-qrcode-status](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/server/apis/auth-qrcode-status.js)、[auth-profile](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/server/apis/auth-profile.js)
  - 拟接入方式 对应扫码创建、状态和 `/luna/pc/me`。将 `new / scanned / confirmed` 映射到统一状态，再读取本人
  - 验收重点 确认主体、拒绝、失效、换号。未证实安全续期前要求重登。排除文件导入登录和明文会话保存
- 证据 实现 · [me-playlists](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/server/apis/me-playlists.js)、[playlist-detail](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/server/apis/playlist-detail.js)、[me-collection-mixed](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/server/apis/me-collection-mixed.js)
  - 拟接入方式 歌单索引、详情和 `/luna/pc/me/collection/mixed` 分别分页
  - 验收重点 混合结果按类型拆分，未知项只占位。区分歌单归属、曲目收藏及其他收藏，未遍历全部类型时禁止反推删除
- 证据 实现 · [recommend-song-tab](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/server/apis/recommend-song-tab.js)、[recommend-like](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/server/apis/recommend-like.js)
  - 拟接入方式 推荐页与歌曲喜欢。`like` 和 `unlike` 对应 `/luna/me/collection/track` 与其 `/delete` 操作
  - 验收重点 以曲目 ID 确认一次变更，回读本人收藏。[recommend-play-report](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/server/apis/recommend-play-report.js) 涉及行为上报，独立征得同意，禁止模拟播放或在预加载时上报
- 证据 实现 · [track-v2](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/server/apis/track-v2.js)、[video-v2](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/server/apis/video-v2.js)
  - 拟接入方式 `/luna/pc/track_v2` 用于曲目与版本信息，`/luna/pc/video_v2` 作为媒体元数据证据
  - 验收重点 核验 track、载体、音轨与时长。只有明确可播放的公开格式或平台允许的交付才接入。受保护内容保持受限，无独立 MV 身份时不开放 MV
- 证据 文档线索 · [歌单与收藏](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/docs/汽水音乐API接口文档/用户歌单与收藏接口.md)、[评论与社交](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/docs/汽水音乐API接口文档/评论商业化与社交接口.md)
  - 拟接入方式 以 `/luna/pc/comments` 为列表入口。以下子路径分别对应楼层、发送、删除和互动。<br>`/{comment_id}/replies` · `/create` · `/delete` · `/action`
  - 验收重点 先保留轻音现有歌曲评论。逐个证明父评论、主体、操作状态及可回读性，再开放写操作。不得仅凭文档路径宣称可用

### <a name="detail-55-酷我音乐-kw"></a>5.5 酷我音乐 KW

- **请求从哪里发出**　对照[上游路由](https://github.com/qyhqiu/kuwoMusicApi/blob/e8e720b90b4d7e3052078a3380906f2b3349e388/app/router.ts)与[请求服务](https://github.com/qyhqiu/kuwoMusicApi/blob/e8e720b90b4d7e3052078a3380906f2b3349e388/app/service/BaseService.ts)。
- **资源如何返回**　分别看[歌曲](https://github.com/qyhqiu/kuwoMusicApi/blob/e8e720b90b4d7e3052078a3380906f2b3349e388/app/service/playUrl.ts)、[MV](https://github.com/qyhqiu/kuwoMusicApi/blob/e8e720b90b4d7e3052078a3380906f2b3349e388/app/service/mv.ts)和[评论](https://github.com/qyhqiu/kuwoMusicApi/blob/e8e720b90b4d7e3052078a3380906f2b3349e388/app/service/comment.ts)。
- **现有行为**　比较[轻音实现](../../src/services/sources/kw/playback.ts)与[历史排查](../reports/kuwo-api-audit.md)。

- **保留**　`/kuwo/url`、<samp>/kuwo/mv_url</samp>、`/kuwo/comment`、`/kuwo/musicList`、`/kuwo/rec_gedan`、`/kuwo/playList` 可对照公开取址、评论和歌单。轻音原有区域判断、`MUSIC_` 前缀规范化、付费、试听、占位地址及版本核对继续有效。热门推荐不能标为个人日推。
- **缺口**　指定路由未构成“登录 → 当前用户 → 私有列表 → 续期或退出”。公共请求所需的站点会话不代表本人授权。设置只显示可用范围及说明，账号状态不伪装为“登录失败”。
- **后续接入条件**　取得平台允许的授权通道与本人查询后，先用已知私有歌单确认读权限。分别以 `rid` 复核歌曲与 MV 的用户绑定、档位及下载许可。自建歌单成员、喜欢、评论写入需另找明确接口和配套回读。确认前只跑游客及离线拒绝用例。

### <a name="detail-56-咪咕音乐-mg"></a>5.6 咪咕音乐 MG

- **请求从哪里发出**　对照[上游入口](https://github.com/jsososo/MiguMusicApi/blob/2b269488bdf8f7f1c511b02ba9cf7002995410e8/routes/index.ts)与[请求封装](https://github.com/jsososo/MiguMusicApi/blob/2b269488bdf8f7f1c511b02ba9cf7002995410e8/util/request.ts)。
- **公共目录**　分别看[歌曲路由](https://github.com/jsososo/MiguMusicApi/blob/2b269488bdf8f7f1c511b02ba9cf7002995410e8/routes/song.ts)、[歌单路由](https://github.com/jsososo/MiguMusicApi/blob/2b269488bdf8f7f1c511b02ba9cf7002995410e8/routes/playlist.ts)和[推荐路由](https://github.com/jsososo/MiguMusicApi/blob/2b269488bdf8f7f1c511b02ba9cf7002995410e8/routes/recommend.ts)。
- **现有行为**　对照[轻音歌曲](../../src/services/sources/mg/playback.ts)和[轻音 MV](../../src/services/sources/mg/video.ts)，核查[历史验证](../reports/migu-api-verification.md)。

- **保留**　上游歌曲 `/url`、歌单、推荐 `/playlist` 可用于公共接口对照。该快照未提供与轻音当前 MV 对应的登录闭环，不替换现有播放链路。本人推荐、喜欢、评论发送、云端歌单和下载授权均待补证。
- **优先复测**　旧报告中 8 支标有 SQ 的 MV 返回 `000001` 并提示登录，HQ 只核验到首个 TS 包。保留原 MV 的 `contentId / copyrightId` 和档位，确认完整提示与无地址、无订购或次数信息等条件均匹配时，才沿用现有允许的同视频 HQ/PQ 独立请求。单凭 `000001` 不降档、不推断会员身份。
- **后续接入条件**　取得可用身份契约后，按同一 MV 的 SQ、HQ、PQ 逐一核对。验证响应身份、业务结果、订购状态、清单、首尾分段与下载权。歌曲侧分别保留版权 ID、内容 ID、真实码率和版本。明确被拒绝、仅试听、缺少密钥许可的内容停止，不以其他档位成功替代原结果。
