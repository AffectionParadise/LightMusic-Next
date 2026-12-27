# 音源、资源关系和菜单差异

> 2026-12-17 · 见[迁移进度与逐项实测](java-next-implementation.md)中的在线交付结果、发姐首播修复与弱网数据。本表列出可调用的入口，实际返回受曲目、账号、网络与服务状态影响。

[回到主报告](java-next-comparison.md) · [播放和下载实测](../reports/mv-association-check.md)

核对某一音源时，比较 [Java 源能力表](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/catalog/source/SourceSupported.java)与 [Next 源注册](../../src/shared/sources.ts)，再沿[目录路由](../../src/shared/catalogue.ts)定位对应入口。

## 一、18 组原站入口

逐组取 Java 的 SourceSupported 数组，去掉虚拟聚合项 ALL，同 Next 已安装模块的 sourcesFor 结果比较。第一组按歌曲和节目两组求并集，喜马拉雅、猫耳在 Next 的节目入口。比较的是声明可到达的来源集合，不评价内部排序、筛选器语义、实际响应和可播放率。

| 入口 | Java 常量 |
| --- | --- |
| 歌曲及节目检索 | `NET_MUSIC_SEARCH` |
| 榜单 | `NET_RANK` |
| 歌单 | `NET_PLAYLIST_SEARCH` |
| 专辑 | `NET_ALBUM_SEARCH` |
| 歌手 | `NET_ARTIST_SEARCH` |
| 电台 | `NET_RADIO_SEARCH` |
| 视频 | `NET_MV_SEARCH` |
| 用户 | `NET_USER_SEARCH` |
| 推荐歌单 | `RECOMMEND_PLAYLIST` |
| 精选歌单 | `HIGH_QUALITY_PLAYLIST` |
| 热门歌曲 | `HOT_MUSIC` |
| 新歌 | `NEW_MUSIC` |
| 新碟 | `NEW_ALBUM` |
| 歌手榜 | `ARTIST_LIST` |
| 新晋电台 | `NEW_RADIO` |
| 热门电台 | `HOT_RADIO` |
| 推荐节目 | `RECOMMEND_PROGRAM` |
| 新 MV | `RECOMMEND_MV` |

| 入口 | Java 站点 | Next 数量 |
| --- | --- | ---: |
| 歌曲及节目检索 | NC、KG、QQ、KW、MG、QI、XM、ME、HF、GG、FS、QS | 12 |
| 榜单 | NC、KG、QQ、KW、MG、QI、ME、QS | 8 |
| 歌单 | NC、KG、QQ、KW、MG、FS、QS | 7 |
| 专辑 | NC、KG、QQ、KW、MG、QI、DB、DT、QS | 10 |
| 歌手 | NC、KG、QQ、KW、MG、QI、ME、DB、QS | 9 |
| 电台 | NC、XM、ME、DB | 4 |
| 视频 | NC、KG、QQ、KW、HK、BI、YY | 7 |
| 用户 | NC、QQ、XM、ME、FS、HK、DB、DT、BI | 9 |
| 推荐歌单 | NC、KG、QQ、KW、MG、QI、ME、FS、BI、QS | 10 |
| 精选歌单 | NC、KG、QQ、KW、MG、QI、ME、FS | 10 |
| 热门歌曲 | NC、KG、QQ、KW、MG、HF、GG、FS、FA | 9 |
| 新歌 | NC、KG、QQ、KW、MG、QI、HF、GG、FS | 9 |
| 新碟 | NC、KG、QQ、MG、QI、DT、DB、LZ | 8 |
| 歌手榜 | NC、KG、QQ、KW、MG、QI、ME | 7 |
| 新晋电台 | NC、QQ、MG、ME | 4 |
| 热门电台 | NC、MG、XM、ME、DB | 5 |
| 推荐节目 | NC、ME | 2 |
| 新 MV | NC、KG、QQ、KW、QI、FS、HK、BI、FA、LZ | 10 |

| 入口 | Java 有而 Next 未登记 | Next 增加 |
| --- | --- | --- |
| 歌曲及节目检索 | — | — |
| 榜单 | — | — |
| 歌单 | — | — |
| 专辑 | — | LZ |
| 歌手 | — | — |
| 电台 | — | — |
| 视频 | — | — |
| 用户 | — | — |
| 推荐歌单 | — | — |
| 精选歌单 | — | BI、QS |
| 热门歌曲 | — | — |
| 新歌 | — | — |
| 新碟 | — | — |
| 歌手榜 | — | — |
| 新晋电台 | — | — |
| 热门电台 | — | — |
| 推荐节目 | — | — |
| 新 MV | — | — |

共计 137 个 Java 入口与来源组合，Next 对应 140 个。同一站点跨入口重复计数。额外入口还有歌词检索（NC、KG、QQ、MG）、节目检索（NC、XM、ME）、飙升（NC、KG、QQ、KW）、全部歌单（BI）、热搜（NC、KG、QQ、KW、MG）、输入建议（NC、KG、QQ、KW、MG、QI、QS）。聚合结果仍需核实子站缺页、去重和游标恢复。

## 二、19 站实际分工与复测顺序

源名链接到各自模块。能力列取自 sourceManifest 的 playable、lyrics、video，反映适配器参与的处理链。评论类型和相关推荐另读 [评论配置](../../src/shared/comments.ts) 与 [关联配置](../../src/shared/related.ts)，避免只看静态目录漏判。song 为歌曲，program 为节目，video 为视频，playlist 为歌单，radio 为电台，rank 为榜单。单曲关联 MV 仅计可按原站歌曲明确标识构造视频的入口。

| 来源 | 声明的处理能力 |
| --- | --- |
| [NC 网易云](../../src/services/sources/nc/manifest.ts) | 播放、歌词、视频<br>**歌曲关联 MV**　已接入<br>**评论对象**　song、video、playlist、rank、album、radio、program<br>**相关推荐起点**　song、playlist、artist、video<br>**优先复测**　ID 与 mlog 分离。相关视频、乐谱、歌单订阅者和节目评论分别测空页及回退。 |
| [KG 酷狗](../../src/services/sources/kg/manifest.ts) | 播放、歌词、视频<br>**歌曲关联 MV**　已接入<br>**评论对象**　song、playlist、album<br>**相关推荐起点**　artist<br>**优先复测**　哈希与音频 ID 分离，测多档、镜像、签名失效与限流。跨接口保留同一首。 |
| [QQ QQ 音乐](../../src/services/sources/qq/manifest.ts) | 播放、歌词、视频<br>**歌曲关联 MV**　已接入<br>**评论对象**　song、video、rank、playlist、album<br>**相关推荐起点**　artist、song、video<br>**优先复测**　核对 VID、按档响应码及空地址。区分无地址、下载拒绝和音频授权。 |
| [KW 酷我](../../src/services/sources/kw/manifest.ts) | 播放、歌词、视频<br>**歌曲关联 MV**　已接入<br>**评论对象**　song、video、rank、playlist<br>**相关推荐起点**　—<br>**优先复测**　单独请求歌曲关联 MV。检查 play、down、实测音质及从队列下载的权限。 |
| [MG 咪咕](../../src/services/sources/mg/manifest.ts) | 播放、歌词<br>**歌曲关联 MV**　仅编号<br>**评论对象**　song<br>**相关推荐起点**　—<br>**优先复测**　有 MV 编号和规格仍缺可靠视频地址，先补公开接口样本。注意歌词和音频版权 ID。 |
| [XM 喜马拉雅](../../src/services/sources/xm/manifest.ts) | 播放<br>**歌曲关联 MV**　未接入<br>**评论对象**　song、radio<br>**相关推荐起点**　—<br>**优先复测**　[单期或公开专辑](java-next-spoken.md) 可直达，已实测两期解码与续播。关键词仍受限。 |
| [QI 千千音乐](../../src/services/sources/qi/manifest.ts) | 播放、歌词、视频<br>**歌曲关联 MV**　未接入<br>**评论对象**　—<br>**相关推荐起点**　—<br>**优先复测**　视频榜与歌曲分开。覆盖 MP4、HLS、分段中断及可下载形态。 |
| [ME 猫耳](../../src/services/sources/me/manifest.ts) | 播放<br>**歌曲关联 MV**　未接入<br>**评论对象**　song、playlist<br>**相关推荐起点**　song、radio<br>**优先复测**　[节目实测](java-next-spoken.md) 覆盖分类及两种音质顺序。15 个原站样本受保护，明文 HLS 使用隔离媒体测试。 |
| [HK 好看视频](../../src/services/sources/hk/manifest.ts) | 播放、视频<br>**歌曲关联 MV**　未接入<br>**评论对象**　video<br>**相关推荐起点**　video<br>**优先复测**　作者作品、相关推荐和评论分开。核实列表缺失时的错误及清晰度回退。 |
| [DB 豆瓣](../../src/services/sources/db/manifest.ts) | 目录<br>**歌曲关联 MV**　未接入<br>**评论对象**　album、radio<br>**相关推荐起点**　album、radio<br>**优先复测**　按音乐、影视、图书、游戏分流。保留资料页、图片、演职人员和原站链接。 |
| [DT 堆糖](../../src/services/sources/dt/manifest.ts) | 目录<br>**歌曲关联 MV**　未接入<br>**评论对象**　—<br>**相关推荐起点**　—<br>**优先复测**　图集、用户作品、关注和粉丝，测试无封面、长图与失效链接。 |
| [BI 哔哩哔哩](../../src/services/sources/bi/manifest.ts) | 播放、歌词、视频<br>**歌曲关联 MV**　未接入<br>**评论对象**　song、video<br>**相关推荐起点**　video<br>**优先复测**　分 P 保留独立身份，共用父视频评论。核实收藏视频、弹出播放及下载许可。 |
| [HF HiFiTi](../../src/services/sources/hf/manifest.ts) | 播放、歌词<br>**歌曲关联 MV**　未接入<br>**评论对象**　song<br>**相关推荐起点**　song<br>**优先复测**　帖子、正文和附件分开验证。标签不作可交付音质证明，处理登录和空正文。 |
| [GG 咕咕音乐](../../src/services/sources/gg/manifest.ts) | 播放、歌词<br>**歌曲关联 MV**　未接入<br>**评论对象**　song<br>**相关推荐起点**　song<br>**优先复测**　实测媒体格式和码率，核实相关推荐、帖子评论和无直链状态。 |
| [FS 5sing](../../src/services/sources/fs/manifest.ts) | 播放、视频<br>**歌曲关联 MV**　未接入<br>**评论对象**　song、playlist、video<br>**相关推荐起点**　—<br>**优先复测**　区分原创、翻唱、伴奏、视频列表。核对文件级与画质级下载标识。 |
| [YY 音悦台](../../src/services/sources/yy/manifest.ts) | 播放、视频<br>**歌曲关联 MV**　未接入<br>**评论对象**　—<br>**相关推荐起点**　—<br>**优先复测**　既有报告中搜索域名解析失败，历史编号缺少详情。保留明确失败和可复测样本。 |
| [FA 发姐](../../src/services/sources/fa/manifest.ts) | 播放、视频<br>**歌曲关联 MV**　未接入<br>**评论对象**　—<br>**相关推荐起点**　—<br>**优先复测**　验证歌曲榜和独立视频列表。网页结构变化时检查禁止下载标记。 |
| [LZ 李志](../../src/services/sources/lz/manifest.ts) | 播放、歌词、视频<br>**歌曲关联 MV**　未接入<br>**评论对象**　song、album、video<br>**相关推荐起点**　—<br>**优先复测**　专辑、歌词、视频分集的标识分开。测试会话时效、登录提示和免费集。 |
| [QS 汽水音乐](../../src/services/sources/qs/manifest.ts) | 播放、歌词<br>**歌曲关联 MV**　未接入<br>**评论对象**　song<br>**相关推荐起点**　—<br>**优先复测**　核实授权与音质逐档矩阵、纯音乐时长、目录匹配及无损偏好。 |

Java 有 YyCommentReq，但在 [CommentReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/comment/CommentReq.java) 的分发分支中已注释。Next 未列 YY 评论，无需把未启用的类当作上线缺失。Next 的评论配置有 15 个来源，仍须按资源类型验证热评、楼层回复和游标。详见 [评论对照](comments-parity.md)。

## 三、详情二级入口

按 [profiles.ts](../../src/shared/profiles.ts) 的子页逐项列站。主详情页本身也可能承载作品。好看用户视频、豆瓣与堆糖用户专辑等应检查 userId 的内容，不能仅凭没有独立子页推断缺失。猫耳组织与个人按 ID 分流，以下为声明上限。

| 资源或关系 | 路由 |
| --- | --- |
| 歌单收藏者 | `playlistSubscribersId`<br>**来源**　NC |
| 电台简介 | `radioDescId`<br>**来源**　XM |
| 海报 | `radioPostersId`<br>**来源**　DB |
| 演职员或配音 | `radioArtistsId`<br>**来源**　ME、DB |
| 电台订阅者 | `radioSubscribersId`<br>**来源**　NC |
| 用户周榜 | `userWeekId`<br>**来源**　NC |
| 用户总榜 | `userAllId`<br>**来源**　NC |
| 用户简介 | `userDescId`<br>**来源**　XM |
| 用户热门作品 | `userHotId`<br>**来源**　ME、BI |
| 用户视频 | `userVideosId`<br>**来源**　BI |
| 按播放排序 | `userVideosPlayedId`<br>**来源**　BI |
| 按收藏排序 | `userVideosSavedId`<br>**来源**　BI |
| 用户关注 | `userFollowsId`<br>**来源**　NC、ME、BI、DT、XM、FS |
| 用户粉丝 | `userFansId`<br>**来源**　NC、ME、BI、DT、XM、FS |
| 用户翻唱 | `userCoversId`<br>**来源**　FS |
| 用户伴奏 | `userBackingId`<br>**来源**　FS |
| 歌手粉丝 | `artistFansId`<br>**来源**　NC、ME、DB |
| 合作人 | `artistPartnersId`<br>**来源**　ME、DB |
| 歌手照片 | `artistPhotosId`<br>**来源**　DB |
| 歌手专辑 | `artistAlbumsId`<br>**来源**　NC、KG、QQ、KW、MG、QI、QS |
| 歌手视频 | `artistVideosId`<br>**来源**　NC、KG、QQ、KW |
| 用户创建 | `userCreatedId`<br>**来源**　QQ、ME |
| 用户收藏 | `userSavedId`<br>**来源**　QQ、ME |
| 用户专辑 | `userAlbumsId`<br>**来源**　QQ |
| 用户电台 | `userRadiosId`<br>**来源**　NC、ME、DB、XM |
| 用户订阅 | `userSubscriptionsId`<br>**来源**　ME、XM |

## 四、Java 右键菜单的逐站核对入口

下表以 Java 服务实现类中声明的公开方法为核对单位。列出 Next 中应去检查的流程，不能据此认定每个返回字段和翻页行为相同。建议为每种关系固定一个有效编号、一个空结果、一个失效编号。取首屏与第二页，返回后检查搜索词、分类、滚动位置及重复链接。

- Java 服务 [DbAlbumMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/album/menu/impl/DbAlbumMenuReq.java)
  - Java 菜单动作 相似专辑
  - Next 对照入口 相似专辑、Gallery
- Java 服务 [DtAlbumMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/album/menu/impl/DtAlbumMenuReq.java)
  - Java 菜单动作 专辑照片
  - Next 对照入口 相似专辑、Gallery
- Java 服务 [DbArtistMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/artist/menu/impl/DbArtistMenuReq.java)
  - Java 菜单动作 歌手照片、歌手粉丝、合作人、歌手电台或作品
  - Next 对照入口 歌手详情、作品与关联推荐
- Java 服务 [KgArtistMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/artist/menu/impl/KgArtistMenuReq.java)
  - Java 菜单动作 歌手专辑、歌手 MV、相似歌手
  - Next 对照入口 歌手详情、作品与关联推荐
- Java 服务 [KwArtistMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/artist/menu/impl/KwArtistMenuReq.java)
  - Java 菜单动作 歌手专辑、歌手 MV
  - Next 对照入口 歌手详情、作品与关联推荐
- Java 服务 [MeArtistMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/artist/menu/impl/MeArtistMenuReq.java)
  - Java 菜单动作 歌手粉丝、合作人、歌手电台或作品
  - Next 对照入口 歌手详情、作品与关联推荐
- Java 服务 [MgArtistMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/artist/menu/impl/MgArtistMenuReq.java)
  - Java 菜单动作 歌手专辑
  - Next 对照入口 歌手详情、作品与关联推荐
- Java 服务 [NcArtistMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/artist/menu/impl/NcArtistMenuReq.java)
  - Java 菜单动作 歌手专辑、歌手 MV、相似歌手、歌手粉丝
  - Next 对照入口 歌手详情、作品与关联推荐
- Java 服务 [QiArtistMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/artist/menu/impl/QiArtistMenuReq.java)
  - Java 菜单动作 歌手专辑
  - Next 对照入口 歌手详情、作品与关联推荐
- Java 服务 [QqArtistMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/artist/menu/impl/QqArtistMenuReq.java)
  - Java 菜单动作 歌手专辑、歌手 MV、相似歌手
  - Next 对照入口 歌手详情、作品与关联推荐
- Java 服务 [QsArtistMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/artist/menu/impl/QsArtistMenuReq.java)
  - Java 菜单动作 歌手专辑
  - Next 对照入口 歌手详情、作品与关联推荐
- Java 服务 [GgMusicMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/music/menu/impl/GgMusicMenuReq.java)
  - Java 菜单动作 相似歌曲
  - Next 对照入口 TrackTools、相关推荐与相关歌单
- Java 服务 [HfMusicMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/music/menu/impl/HfMusicMenuReq.java)
  - Java 菜单动作 相似歌曲
  - Next 对照入口 TrackTools、相关推荐与相关歌单
- Java 服务 [MeMusicMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/music/menu/impl/MeMusicMenuReq.java)
  - Java 菜单动作 相似歌曲、推荐电台
  - Next 对照入口 TrackTools、相关推荐与相关歌单
- Java 服务 [NcMusicMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/music/menu/impl/NcMusicMenuReq.java)
  - Java 菜单动作 相似歌曲、相关歌单
  - Next 对照入口 TrackTools、相关推荐与相关歌单
- Java 服务 [QqMusicMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/music/menu/impl/QqMusicMenuReq.java)
  - Java 菜单动作 相似歌曲、相关歌单
  - Next 对照入口 TrackTools、相关推荐与相关歌单
- Java 服务 [BiMvMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/mv/menu/impl/BiMvMenuReq.java)
  - Java 菜单动作 相似视频、分集 · Next 对照入口 相关视频、分集
- Java 服务 [HkMvMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/mv/menu/impl/HkMvMenuReq.java)
  - Java 菜单动作 相似视频 · Next 对照入口 相关视频、分集
- Java 服务 [NcMvMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/mv/menu/impl/NcMvMenuReq.java)
  - Java 菜单动作 相关 MV、相似视频 · Next 对照入口 相关视频、分集
- Java 服务 [QqMvMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/mv/menu/impl/QqMvMenuReq.java)
  - Java 菜单动作 相关 MV、相似视频 · Next 对照入口 相关视频、分集
- Java 服务 [NcPlaylistMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/playlist/menu/impl/NcPlaylistMenuReq.java)
  - Java 菜单动作 相似歌单、歌单收藏者 · Next 对照入口 相似歌单与收藏者
- Java 服务 [DbRadioMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/radio/menu/impl/DbRadioMenuReq.java)
  - Java 菜单动作 相似电台、演职员 · Next 对照入口 电台和广播剧详情
- Java 服务 [MeRadioMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/radio/menu/impl/MeRadioMenuReq.java)
  - Java 菜单动作 相似电台、演职员 · Next 对照入口 电台和广播剧详情
- Java 服务 [NcRadioMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/radio/menu/impl/NcRadioMenuReq.java)
  - Java 菜单动作 订阅者 · Next 对照入口 电台和广播剧详情
- Java 服务 [BiUserMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/user/menu/impl/BiUserMenuReq.java)
  - Java 菜单动作 用户视频、关注、粉丝
  - Next 对照入口 用户详情、作品及关系标签
- Java 服务 [DbUserMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/user/menu/impl/DbUserMenuReq.java)
  - Java 菜单动作 用户专辑、用户电台
  - Next 对照入口 用户详情、作品及关系标签
- Java 服务 [DtUserMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/user/menu/impl/DtUserMenuReq.java)
  - Java 菜单动作 用户专辑、关注、粉丝
  - Next 对照入口 用户详情、作品及关系标签
- Java 服务 [FsUserMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/user/menu/impl/FsUserMenuReq.java)
  - Java 菜单动作 关注、粉丝
  - Next 对照入口 用户详情、作品及关系标签
- Java 服务 [HkUserMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/user/menu/impl/HkUserMenuReq.java)
  - Java 菜单动作 用户视频
  - Next 对照入口 用户详情、作品及关系标签
- Java 服务 [MeUserMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/user/menu/impl/MeUserMenuReq.java)
  - Java 菜单动作 用户歌单、用户电台、关注、粉丝
  - Next 对照入口 用户详情、作品及关系标签
- Java 服务 [NcUserMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/user/menu/impl/NcUserMenuReq.java)
  - Java 菜单动作 用户歌单、用户电台、关注、粉丝
  - Next 对照入口 用户详情、作品及关系标签
- Java 服务 [QqUserMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/user/menu/impl/QqUserMenuReq.java)
  - Java 菜单动作 用户歌单、用户专辑
  - Next 对照入口 用户详情、作品及关系标签
- Java 服务 [XmUserMenuReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/user/menu/impl/XmUserMenuReq.java)
  - Java 菜单动作 用户电台、关注、粉丝
  - Next 对照入口 用户详情、作品及关系标签

重点核对三类语义差异。第一，歌手电台在猫耳和豆瓣常落到作品或人物关联，需要比对实际 ID。第二，歌曲自带的 MV、相关视频列表和按名查找 MV 对应不同操作。第三，用户资料可打开不代表其关注、订阅、热门作品都可访问。复查 [关系服务](../../src/services/catalogue/related.ts)、[资料适配](../../src/services/profiles/extendedProfile.ts)、[视频关联](../../src/services/media/songVideos.ts) 与 [当前站点实现](../architecture/source-modules.md)。

## 五、验收判据

1. 目录记录来源、资源类型、ID、排序、页号、上游总数及去重后数量。区分无结果、需登录、接口变化、限流、网络错误。
2. 新增适配器先验证名称和活动状态，再接入详情、关联页和图标。禁用单个适配器后其他来源和历史编号必须保持稳定。
3. 播放和下载从同一候选独立取证。播放核实最终来源、时长、解码帧和实际音质。下载核实字节数、完成状态和离线解码。不要把自动换源后的成功归给原站。
4. 评论、图片和字幕仅渲染允许的结构，失败留在当前页面。导出能力需要单独核验来源许可与本地文件冲突。

本轮重新核对了声明与分发代码。网络成功率引用 [歌曲与 MV 核查](../reports/mv-association-check.md)、[解析对照](../reports/resolver-parity.md)、[搜索核查](../reports/search-check.md) 和 [推荐核查](../reports/recommendation-check.md) 各自的样本日期，不将其推算为全站可用率。
