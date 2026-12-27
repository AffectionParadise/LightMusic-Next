# 各音源上游、喜马拉雅登录与推荐页复测

2026-12-26，Windows，Node.js 26.15.1。按[内置来源清单](../../src/shared/sources.ts)逐源比对 GitHub 接口实现、轻音现有入口与平台返回。这里只移植请求与字段映射，未引入第三方服务、凭据导入或新运行依赖。第三方仓库是实现线索，平台可随时改变返回和访问条件。

## 使用入口

- 在侧栏选择 **登录音源 → 喜马拉雅 → 登录**，用喜马拉雅 App 扫描轻音内的二维码，在手机上核对并确认。需要重新取码时选择刷新，取消后也可选 **在官网登录**。官网入口从喜马拉雅首页进入，登录操作留在独立窗口内。
- 通过本人核验后，从 **推荐 → 个性推荐** 或侧栏账号进入 **推荐专辑**。从 **收藏** 查看 **订阅专辑** 和 **已购专辑**。点击专辑进入喜马拉雅原有节目详情。多个音源已登录时先选账号。账号栏目没有内容时保留空态。
- 普通推荐不需要登录。打开 **推荐**，选音源和栏目，较窄窗口可在 **更多筛选** 里找下表的选项。汽水的热门歌曲、新歌是一级栏目。
- 登录失败可取消后重试。退出账号会清除轻音保存的该音源会话，平台其他设备不受影响。登录和展示已购列表不会改变媒体策略，仍需平台允许播放或下载。

## 公开推荐实测

通过[目录实测脚本](../../tests/live/upstream-feeds.mjs)逐项调用实际 discover 路由，核对来源、编号、标题、分页和末页。31 个入口全部通过，共 1,795 个列表位置。不同栏目可能包含同一条目。表中加号表示连续页面。

| 音源与栏目 | 新筛选或入口 | 本轮返回及抽查 |
| --- | --- | --- |
| 网易云音乐 · 热门电台 | 分类精选电台 | 30 + 7 台。按原顺序合并分组，同编号仅展示一次。首台 18 期 |
| 咪咕 · 推荐歌单、热门歌曲 | 首页精选歌单、会员试听榜 | 6 张、30 首。首单 30 首，首曲版权编号与详情一致。简介不当作作者，试听列表不授权下载 |
| 酷我 · 新歌、推荐歌单、新 MV | 首页新单曲、首页推荐歌单、首页热门 MV | 6 首、6 张、5 条。首单 30 首，抽查单曲及 MV 关联录音的元数据。MV 要求两个录音编号相符 |
| 豆瓣 · 新碟 | 豆瓣新碟榜 | 10 张。只读音乐榜的唱片条目，保留艺人。榜单没给封面。沿用豆瓣资料卡 |
| 汽水音乐 · 新歌、热门歌曲 | 从榜单直接进入 | 各 50 首。两张榜首曲编号均与详情一致。复用榜单缺项和试听处理 |
| 5sing · 新歌 | 新歌首发 | 30 + 30 + 20 首 |
| 5sing · 新歌 | 原创精选、翻唱精选 | 各有 7 个风格，详见下表 |
| 5sing · 热门歌曲 | 原创榜、翻唱榜、粉丝榜、首页伴奏热榜、首页伴奏下载榜 | 80、78、50、10、10 首。榜名只说明排行依据 |
| 5sing · 推荐歌单、新 MV | 首页热门歌单、首页精选 MV | 15 张、10 条。首单 30 首 |

| 5sing 风格 | 原创精选 | 翻唱精选 |
| --- | --- | --- |
| 综合 | 30 + 30 + 30 + 8 | 30 + 30 + 30 + 4 |
| 古风 | 30 + 30 + 30 + 9 | 30 + 30 + 30 + 7 |
| 流行 | 30 + 30 + 30 + 9 | 30 + 30 + 30 + 5 |
| 民族与美声 | 30 + 30 + 27 | 30 + 30 + 1 |
| 摇滚 | 30 + 30 + 29 | 30 + 30 + 19 |
| 动漫/游戏 | 30 + 30 + 30 + 6 | 30 + 30 + 25 |
| 民谣 | 30 + 30 + 30 + 1 | 30 + 30 + 30 + 2 |

汽水的推荐歌单和精选歌单原先会因首批少于 30 张而停止。匿名连续请求各三次，每批各 8 张，推荐歌单分别新增 8、8、6 张，精选歌单分别新增 8、8、8 张。两者均为会变化的推荐流。现按平台的 has_more 决定是否续载，保留已有去重与停止规则，补充曲数，嵌套业务错误不会显示为正常空页。该抽样不计入上表。

[桌面实测](../../tests/live/upstream-recommendations.mjs)另用独立临时资料和静音窗口，从推荐页实际切换音源、一级栏目和溢出菜单。抽查 5sing 翻唱精选民谣、原创榜、首页热门歌单，酷我新单曲和热门 MV，咪咕首页歌单，网易云分类电台，豆瓣新碟榜及汽水两个新栏目。10 条路径均选中预期栏目且显示结果。桌面可见行数受虚拟列表与页面大小影响。

## 喜马拉雅实测

参考 [xmlydownloader 的扫码与本人查询](https://github.com/jing332/xmlydownloader/blob/e06fefae2d7f766fbc78aac12b3f61937fd36cc6/core.go)及[响应字段](https://github.com/jing332/xmlydownloader/blob/e06fefae2d7f766fbc78aac12b3f61937fd36cc6/types.go)，另核对 [Ximalaya-Downloader](https://github.com/sld272/Ximalaya-Downloader/blob/11451fb48995514ba449e55eb442d6eb97d00b29/main.py) 和[官网订阅页](https://www.ximalaya.com/my/subscribed)（桌面端需登录，手机网页可能返回首页）。[接入实现](../../src/services/sources/xm/account.ts)只在主进程使用平台会话。二维码检查返回 32000 时等待，32001 时过期，0 时还须请求本人接口。若确认响应提供用户编号，须与本人编号一致。

**环节 · 实际观察**

- **匿名请求** main/getCurrentUser、my/getCurrentUserInfo、推荐、订阅、已购均返回需登录。取码、检查等待、换码、旧请求失效和取消通过
- **官网** 最初直达订阅页时未能完成登录。备用入口改为首页，只验证了模拟窗口流程，未验证官网真人登录
- **真实扫码** 本人使用手机确认，客户端进入已验证状态。my/getRecommendAlbum、my/getSubscriptionBySubAt、my/getHasBroughtAlbums 均成功返回 0 项，缺项均为 0。测试结束断开连接，临时资料清除
- **非空与恢复** [单测](../../tests/unit/ximalaya-account.test.ts)覆盖身份错配、非法页、取消、重复条目和详情编号。[独立桌面测试](../../tests/e2e/source-session-restart.mjs)用模拟响应验证保存、重启、三个栏目显示、订阅条目指向 radioId 及退出清理。未用真实账号验证非空列表与重启

## 逐源比对

同一功能已能通过现有入口访问时沿用原实现。没有找到可核验的本人身份和私有读取流程时保持公开模式。下表列出实际核对的候选，不代表平台只提供这些能力。

| 来源 | 上游与取舍 |
| --- | --- |
| NC | [api-enhanced](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/dj_category_recommend.js) 的分类电台返回分组。本轮补齐。个性歌单、节目推荐、电台排行已有入口 |
| KG | [KuGouMusicApi](https://github.com/MakcRe/KuGouMusicApi/tree/ea838d367cd13650920448e4777c52fabbbc72f3/module) 的首页发现、音效歌单、听书、曲谱和日推已有入口。概念版新歌流需要另一套设备上下文和连续会话，本轮未接 |
| QQ | [QQMusicApi 推荐模块](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/recommend.py) 的首页、猜你喜欢、雷达、推荐歌单和新歌已分别进入公开或账号栏目 |
| KW | [KMusic 的 PC 首页](https://github.com/yhsj0919/KMusic/blob/master/KuwoMusic.md)补三个列表。新碟为空，专题无可验证的歌单编号。[kuwoMusicApi](https://github.com/qyhqiu/kuwoMusicApi/tree/e8e720b90b4d7e3052078a3380906f2b3349e388/app)与 [music-lib](https://github.com/guohuiyuan/music-lib/blob/cd52402dbd1575adca80284039bf81f45f0192f4/kuwo/user_playlist.go) 未补足本人核验，继续保留独立官网入口 |
| MG | [MiguGo](https://github.com/ChenL-eon/MiguGo/tree/793e11e5160ce010433c1bbe71dafc26e96f6eed/lib/services) 已覆盖官网登录与基础账号目录。[miguMusic-api-enhanced](https://github.com/Domdkw/miguMusic-api-enhanced/tree/cd4cf4f6ba6555d1a9b1d86f694106063ca75012/src/modules) 补首页歌单和会员试听。匿名日推返回 200205，私人 FM 返回 299999，未当作公开内容 |
| XM | 本轮新增扫码和三个账号栏目，见上节。专辑走现有喜马拉雅节目路由 |
| QI | [music-lib](https://github.com/guohuiyuan/music-lib/blob/cd52402dbd1575adca80284039bf81f45f0192f4/qianqian/user_playlist.go) 明确未实现用户歌单。保留千千首页、随机电台、精选视频与歌手 |
| ME | [missevan_download](https://github.com/610yilingliu/missevan_download/blob/6a5401aa378770ec367e4068c4fb282cb0a66bad/downloader.py) 的剧集接口已有。匿名访问官网本轮遇 HTTP 412，未继续尝试受限请求 |
| HK | [baidu_haokan_api](https://github.com/menglike/baidu_haokan_api/tree/4ecc60d05579aa687090877bc9de82deaeaff431) 的公开视频方向与已有推荐、分类和用户页重合。未发现可靠的本人曲库 |
| DB | [豆瓣音乐 Top 250](https://github.com/mashukui/douban_music_top250/tree/e77ac11e24f12350311e88f9d9b4d603a7f87fff) 已有，补[官网新碟榜](https://music.douban.com/chart)。未接电影条目到音乐推荐 |
| DT | [DuiTang](https://github.com/aimerneige/DuiTang/blob/f5f231b2374906544af8bdad09e652d91fb23f3b/main.py) 提供图片搜索和图册详情。保持图册入口 |
| BI | [热门与每周榜](https://github.com/pskdje/bilibili-API-collect/blob/271b123a083698bf576101c21f534b3418768a43/docs/video_ranking/popular.md) 对应现有动态标签。匿名期号列表可读，抽取一期详情返回 -352，未增设重复入口 |
| HF | [Java 版 HiFiTi 热门](https://github.com/AffectionParadise/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/music/rcmd/impl/hotmusic/HfHotMusicRecommendReq.java) 与当前周榜和热门入口对应。没找到独立本人接口 |
| GG | [Java 版咕咕热门](https://github.com/AffectionParadise/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/music/rcmd/impl/hotmusic/GgHotMusicRecommendReq.java) 的周期榜和版块分页已有处理 |
| FS | [5sing-mobile-api](https://github.com/i5sing/5sing-mobile-api/blob/a174d95757a0fdf91644af207bb0868cbb0c0f81/README.md) 的旧移动接口未连通，[用户歌单](https://github.com/guohuiyuan/music-lib/blob/cd52402dbd1575adca80284039bf81f45f0192f4/fivesing/user_playlist.go)未实现。转用[官网首页](https://5sing.kugou.com/index.html)的固定 JSON 表，只解析数据。原唱、翻唱、伴奏各保留自己的编号前缀 |
| YY | [Java 来源登记](https://github.com/AffectionParadise/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/catalog/source/SourceSupported.java)与现有音悦台 MV 搜索一致。没有找到当前可验证的公开推荐榜 |
| FA | [发姐电台](https://github.com/AffectionParadise/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/music/rcmd/impl/hotmusic/FaHotMusicRecommendReq.java) 与已有热门歌曲对应，保留官网媒体编号 |
| LZ | [lizhi-app](https://github.com/diyijienigui/lizhi-app/tree/602edaadba68f7b5173cc7839372c5344656e312/src/pages) 以作品浏览为主。轻音已有专辑和视频，不引入其他站的媒体链接 |
| QS | [music-lib 汽水榜单](https://github.com/guohuiyuan/music-lib/blob/cd52402dbd1575adca80284039bf81f45f0192f4/soda/toplist.go) 与现有四榜编号一致，复用热歌和新歌两榜并完善歌单续载。[SodaMusic-Download](https://github.com/XL1126/SodaMusic-Download/blob/6cbe03fb68c16473a4f773f6850bbe3b205c18fc/server/apis/recommend-song-tab.js) 的账号推荐仍走已有账号路径 |

## 复现

1. 离线运行 `npm test -- tests/unit/upstream-feeds.test.ts tests/unit/ximalaya-account.test.ts tests/unit/recommendation-matrix.test.ts` 和 `npm run test:source-modules`。
2. 运行 `node tests/live/upstream-feeds.mjs` 检查公开列表与匿名身份。末尾可加单个源代码，例如 `FS`。
3. 运行 `npm run build` 后，依次运行 `node tests/live/upstream-recommendations.mjs`、`node tests/e2e/source-session-restart.mjs` 和 `node tests/e2e/source-accounts.mjs`。后两项使用模拟账号。
4. 匿名取码验证用 `node tests/live/source-account-read.mjs XM --cancel`。征得本人同意后，用 `node tests/live/source-account-read.mjs XM --login --coverage` 打开独立窗口扫码。备用官网流程使用 `--website` 替代 `--login`。不要把登录状态、二维码、个人资料或原始响应写入报告。

以上检查只涉及目录和账号。未实播、下载、提交评论、购买或写入云端收藏，也未重测其余平台的真实登录。
