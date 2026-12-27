# Java 3.1 → 轻音 Next 0.23.0 尚可迁移的功能与 API

2026-12-20 · [Java 3.1 源码](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/app/SoftInfo.java#L10) · Next 工作区（含并行开发中的文件） · Windows、Node.js 26 · 匿名目录抽样

## API 接入与复测

2026-12-20 · 轻音 Next 工作区 · Windows、Node.js 26 · 未登录

**原清单的 21 条可用路径和千千首页专辑模块均已接入。** 在音乐馆先选来源和栏目，再选择下表分类。首页仍用原来的默认推荐。猫耳单集从节目搜索输入 `id:声音编号`，也可粘贴原站单集链接。

[逐项脚本](../../tests/live/java-feeds.mjs) 从[分类登记](../../src/shared/recommendations.ts)查找入口，调用 [discover](../../src/services/catalogue/discover.ts) 再进入详情。23 个分类、2 个缺字段的猫耳单集和 1 个独立声音全部通过目录检查。猫耳打赏榜的三个周期共用一条路径，单集反查单列。单页入口另查第二页应为空，固定榜单翻到末页，持续更新的分类抽取前两页。下表记录每页实际条数，均按资源编号检查重复。

- 来源与栏目 **网易云 · 新歌**
  - 分类或输入 推荐新歌
  - 实际请求 `personalized/newsong`
  - 页数与详情核对 30，内层歌曲编号回查一致
  - 播放 / 下载抽样 MPEG / MPEG
- 来源与栏目 **网易云 · 新碟**
  - 分类或输入 最新专辑
  - 实际请求 `discovery/newAlbum`
  - 页数与详情核对 12，首张 16 首
  - 播放 / 下载抽样 MPEG / MPEG
- 来源与栏目 **网易云 · 新碟**
  - 分类或输入 数字新碟
  - 实际请求 `vipmall/albumproduct/list`
  - 页数与详情核对 30 × 6 + 20，首张 2 首，用专辑编号打开
  - 播放 / 下载抽样 不可用 / 下载受限
- 来源与栏目 **网易云 · 节目**
  - 分类或输入 推荐节目
  - 实际请求 `personalized/djprogram`
  - 页数与详情核对 6，单集、音轨、电台编号相符
  - 播放 / 下载抽样 MPEG / MPEG
- 来源与栏目 **网易云 · 节目**
  - 分类或输入 24 小时节目榜
  - 实际请求 `djprogram/toplist/hours`
  - 页数与详情核对 30 × 3 + 10，首集回查一致
  - 播放 / 下载抽样 MPEG / MPEG
- 来源与栏目 **网易云 · 节目**
  - 分类或输入 节目榜
  - 实际请求 `program/toplist/v1`
  - 页数与详情核对 30 × 4 + 11，首集回查一致
  - 播放 / 下载抽样 MPEG / MPEG
- 来源与栏目 **网易云 · 新 MV**
  - 分类或输入 推荐 MV
  - 实际请求 `personalized/mv`
  - 页数与详情核对 2，首条详情有时长 · 播放 / 下载抽样 MP4 / MP4
- 来源与栏目 **网易云 · 新 MV**
  - 分类或输入 独家 MV
  - 实际请求 `mv/exclusive/rcmd`
  - 页数与详情核对 30 + 29，59 条均补出时长
  - 播放 / 下载抽样 MP4 / MP4
- 来源与栏目 **网易云 · 热门电台**
  - 分类或输入 热门电台
  - 实际请求 `djradio/hot/v1`
  - 页数与详情核对 29 + 26，首台第一页 30 集
  - 播放 / 下载抽样 MPEG / MPEG
- 来源与栏目 **网易云 · 热门电台**
  - 分类或输入 推荐电台
  - 实际请求 `djradio/recommend/v1`
  - 页数与详情核对 10，首台第一页 30 集
  - 播放 / 下载抽样 MPEG / MPEG
- 来源与栏目 **网易云 · 热门电台**
  - 分类或输入 付费电台榜
  - 实际请求 `djradio/toplist/pay`
  - 页数与详情核对 30 × 3 + 10，首台第一页 30 集
  - 播放 / 下载抽样 未购买，均拦截
- 来源与栏目 **网易云 · 热门电台**
  - 分类或输入 礼赠电台
  - 实际请求 `djradio/home/paygift/list`
  - 页数与详情核对 30 + 30，首台 14 集
  - 播放 / 下载抽样 未购买，均拦截
- 来源与栏目 **千千 · 新碟**
  - 分类或输入 首页专辑
  - 实际请求 `index` 的 `album` 模块
  - 页数与详情核对 8，首张 1 首
  - 播放 / 下载抽样 MPEG / MPEG
- 来源与栏目 **千千 · 新碟**
  - 分类或输入 秀动发行
  - 实际请求 `album/xdpublish`
  - 页数与详情核对 30 + 30，首张 5 首
  - 播放 / 下载抽样 MPEG / MPEG
- 来源与栏目 **猫耳 · 热门电台**
  - 分类或输入 打赏周榜
  - 实际请求 `reward/drama-reward-rank` 周期 1
  - 页数与详情核对 30 + 20，首剧第一页 30 集
  - 播放 / 下载抽样 均受保护
- 来源与栏目 **猫耳 · 热门电台**
  - 分类或输入 打赏月榜 · 实际请求 同上，周期 2
  - 页数与详情核对 30 + 20，首剧第一页 30 集
  - 播放 / 下载抽样 均受保护
- 来源与栏目 **猫耳 · 热门电台**
  - 分类或输入 打赏总榜 · 实际请求 同上，周期 3
  - 页数与详情核对 30 + 20，首剧第一页 30 集
  - 播放 / 下载抽样 均受保护
- 来源与栏目 **猫耳 · 热门电台**
  - 分类或输入 夏季专题
  - 实际请求 `dramaapi/summerdrama`
  - 页数与详情核对 22，保留分组，首剧 14 集
  - 播放 / 下载抽样 均受保护
- 来源与栏目 **猫耳 · 节目搜索**
  - 分类或输入 `id:984899`
  - 实际请求 `dramaapi/getdramabysound`
  - 页数与详情核对 补剧名和编号，返回剧集 27826 第 3 行
  - 播放 / 下载抽样 均受保护
- 来源与栏目 **猫耳 · 节目搜索**
  - 分类或输入 `id:8259033` · 实际请求 同上
  - 页数与详情核对 补剧名，保留编号 61608，定位第 26 行
  - 播放 / 下载抽样 均受单集权限限制
- 来源与栏目 **猫耳 · 节目搜索**
  - 分类或输入 `id:1893398` · 实际请求 同上
  - 页数与详情核对 独立声音，剧名和剧集编号仍为空
  - 播放 / 下载抽样 受保护 / 下载受限
- 来源与栏目 **酷狗 · 新歌**
  - 分类或输入 首页发现
  - 实际请求 `homediscoverrec/v1/client/home_discover_rec`
  - 页数与详情核对 30，录音编号回查一致 · 播放 / 下载抽样 均不可用
- 来源与栏目 **酷狗 · 推荐歌单**
  - 分类或输入 音效歌单
  - 实际请求 `pubsongs/v1/get_sound_effect_list`
  - 页数与详情核对 30 + 30，首个全局歌单编号可打开，曲目可翻页
  - 播放 / 下载抽样 均不可用
- 来源与栏目 **咪咕 · 推荐歌单**
  - 分类或输入 歌单广场
  - 实际请求 `pc/bmw/page-data/playlist-square-recommend/v1.0`
  - 页数与详情核对 30 × 4 + 3，首单第一页 30 首
  - 播放 / 下载抽样 MPEG / MPEG
- 来源与栏目 **哔哩哔哩 · 新 MV**
  - 分类或输入 入站必刷
  - 实际请求 `x/web-interface/popular/precious`
  - 页数与详情核对 30 × 3 + 8，首条分 P 归属同一 BV 号
  - 播放 / 下载抽样 MP4 / 下载受限
- 来源与栏目 **好看视频 · 新 MV**
  - 分类或输入 猜你喜欢
  - 实际请求 `videoui/api/Getvideolandfeed`
  - 页数与详情核对 12，首条详情编号和时长一致
  - 播放 / 下载抽样 MP4 / MP4

**如何读媒体结果**　对每个分类的第一条记录或首个容器内的第一首、第一集，以及三条猫耳声音，用原站适配器分别发起播放和下载请求。音频用 128 kbps，视频用 480p，范围请求为前 8 KiB。播放方向 14 项、下载方向 13 项读到可识别文件头。其余记录保留拒绝、受保护或未取得地址的结果。未做整曲解码、完整下载、登录后验证、收藏重启或真实设备播放。目录检查和媒体抽样分别计数，不能把首条结果推广到整个栏目。

- [网易云](../../src/services/sources/nc/feeds.ts) 数字新碟和节目榜实测忽略 `offset`，改为取前 200 条再本地分页。独家 MV 与热门电台按远端翻页标记续取，短页仍可继续。独家 MV 的零时长用同编号详情限时补齐，失败时保留原记录。[节目映射](../../src/services/sources/nc/program.ts) 遇到节目和电台均有收费标记且无购买凭据时阻止取流，内层音轨 `fee=0` 不能代替节目授权。
- [猫耳](../../src/services/sources/me/search.ts) 只在单集信息缺失时补查，剧集与分集双编号必须匹配。补查失败保留声音，调用方取消则停止。[其他分类](../../src/services/catalogue/recommendationFeeds.ts) 保留来源编号。咪咕按 `resType=2021` 筛选，保留栏目并去重后分页。不同批次得到 123 至 125 个歌单。整批返回的榜单和歌单使用[短期内存缓存](../../src/services/catalogue/tagResults.ts)，第一页刷新，清理目录缓存时失效。
- 酷狗另取两个分类的前五首对照，10 首的录音编号、专辑编号和文件哈希都与详情相符。首页发现这五首均未取得媒体，音效歌单第 4、5 首可读播放文件头，五首均未取得下载文件头。好看视频只接收核实过的封面路径，详情返回的 `id` 和 `vid` 若出现都必须与请求匹配。

```sh
npm test -- tests/unit/java-feeds.test.ts tests/unit/recommendation-matrix.test.ts tests/unit/spoken.test.ts
node tests/live/java-feeds.mjs
node tests/live/java-feeds.mjs --media
```

第二条只检查目录及详情，第三条另做媒体抽样。输出只含计数、公开样本编号和状态。下方保留迁移前的原始对照、暂缓项与复现条件。

## 迁移前排查记录

**第一批建议解决三件事。** 从猫耳单集找回所属剧集，补全网易云节目榜，补回千千首页专辑和秀动发行。其中猫耳已有可复现的字段缺失，网易云与千千能复用现有节目、专辑详情和分页组件。其余推荐源可独立、按需载入，避免拖慢所有人的首屏。

| 本次核对 | 结果 |
| --- | --- |
| Java 推荐请求 | 10 个调度类，192 处提交，按实现类和方法去重为 183 个方法。包含默认、分类及多来源分支，不能直接换算成未迁移接口数 |
| 联网 | 35 组目录样本。28 组有可识别的记录，2 组列表为空，5 组请求失败。含 3 组已接入的 QQ 榜单对照 |
| 适合补入 | 21 条当前未发现同用途调用、且返回了有效数据的目录路径，另有千千 `index` 已请求但未消费的专辑模块。猫耳三个周期按一条路径计算，重复用于电台和节目的网易云接口也只计一次 |
| 客户端 | 8 项可补体验，区分已有部分功能、可选的窗口行为和旧配置恢复 |
| 范围 | 这是迁移清单与只读复测。没有改动运行时、用户曲库或媒体权限。没有把目录命中视作能播放或下载，也没有测试登录后效果 |

| 核查范围 | 结论与依据 |
| --- | --- |
| 可迁移的目录 | [优先迁移](#优先迁移)与[其余可用目录](#其余可用目录) |
| 能否沿用现有实现 | [现有接口可复用](#现有接口可复用)与[客户端功能](#客户端功能) |
| 暂未覆盖的目录 | [暂缓和排除](#暂缓和排除)与[复现](#复现) |

## 优先迁移

### 1. 猫耳从声音找回剧集

[Java MeMusicInfoReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/music/info/impl/musicinfo/MeMusicInfoReq.java#L67) 对同一单集分别取声音详情和 `dramaapi/getdramabysound?sound_id=…`。[Next 单集直达](../../src/services/sources/me/search.ts) 仅消费 `sound/getsound` 返回的 `drama_id`、`drama_name`。从剧集进入单集时已有[分组读取](../../src/services/catalogue/stations.ts)，从单集反查剧集仍有缺口。

| 直接打开声音 | 本次 Next 实际结果 |
| --- | --- |
| `984899` | 缺剧名和剧集编号<br>**Java 补查路径**　`info.drama.id = 27826`，有剧名<br>**身份核验**　该剧集分集表中有同一 `sound_id`，行内 `drama_id` 一致 |
| `8259033` | 有 `61608`，缺剧名<br>**Java 补查路径**　同为 `61608`，有剧名<br>**身份核验**　分集表双编号相符 |

先在单集直达或打开资料且字段缺失时补一次。核验 `info.drama` 和 `episodes.episode / ft / music`，只填空值。遇到文字响应、已有编号冲突、跨季同名、超时或取消时保留原记录。验收时从上述单集进入剧集并定位原集，另测独立声音不产生虚假剧集。无需在整页搜索时逐首请求。

### 2. 网易云节目榜

[Java 调度](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/music/rcmd/RecommendProgramReq.java#L31) 合并四路，[Next 节目页](../../src/services/sources/nc/browse.ts) 默认读取 `program/recommend/v1`。已有的节目搜索和按电台取分集逻辑继续使用。下表路径相对网易云 `/api/`，复测用公开 GET，Java 中部分请求使用不同主机或请求方式。

- 新增用途 **节目推荐补充**
  - 路径 `personalized/djprogram`
  - 本次返回及字段 `result[].program` 共 6 条
- 新增用途 **24 小时节目榜**
  - 路径 `djprogram/toplist/hours`
  - 本次返回及字段 `data.list[].program` 首批 10 条
- 新增用途 **节目榜**
  - 路径 `program/toplist/v1`
  - 本次返回及字段 `toplist[].program` 首批 10 条

三组每条都具备 `program.id`、`mainSong.id`、`radio.id`。前者用于节目去重和评论，第二个用于音频，第三个用于返回电台。建议在节目页按榜切换，保留各榜顺序。单一接口失败不影响其他榜，跨榜综合结果按节目编号去重。若提取电台卡片，另按 `radio.id` 去重。测试中不合并计算三组的全局唯一数。

### 3. 千千新碟来源

[Java NewAlbumReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/album/rcmd/NewAlbumReq.java#L49) 的千千分支同时读取三路。[Next](../../src/services/sources/qi/browse.ts) 已有 `album/list` 和首页请求，可复用 [qiCards 与 qiPage](../../src/services/catalogue/qiCards.ts)。

- **`index` 的 `type=album` 模块**
  - 样本 8 张，与同批 `album/list` 首 12 张交集为 0
  - 可迁移内容 复用已取回的模块，按模块类型选取，不能依赖固定下标
- **`album/xdpublish`**
  - 样本 `type=showstart`，`module_name=秀动发行`，`moreApi=v1/album/xdpublish`。返回总数 1,757，前两页各 12 张，合计 24 个不同编号。第一页与普通新碟的 12 张重合 10 张
  - 可迁移内容 增加独立分类。首条专辑按 `albumAssetCode` 打开，编号一致，含 5 首曲目。合并展示时按编号去重，保留各自页码

[Java 的发行列表](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/album/rcmd/impl/QiNewAlbumReq.java#L36) 常量含双斜杠，本次通过项目现有 `qiDirectory` 用单斜杠路径取得数据。它能扩大新碟覆盖，仍无证据表明能恢复[返回 23010 的历史专辑](qi-api-audit.md#23010-复查与完整播放下载)。

## 其余可用目录

### 网易云

以下 9 条与上方 3 条节目路径合计 12 条。现有新歌速递、新碟、曲风、MV 分区和电台榜都可以继续保留，建议采取独立分类或单页补充。

- Java 入口 [新歌](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/music/rcmd/impl/newmusic/NcNewMusicReq.java#L47)
  - 路径及实测 `personalized/newsong` 返回 10 条 `result[].song`
  - Next 的差异与处理 现用 `discovery/new/songs` 和曲风标签。按内层歌曲编号映射，匿名结果不能标作账号专属
- Java 入口 [新碟](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/album/rcmd/impl/NcNewAlbumReq.java#L204)
  - 路径及实测 `discovery/newAlbum` 返回 12 张 `albums`
  - Next 的差异与处理 [现有地区与当月新碟](../../src/services/catalogue/taggedMusic.ts) 之外的最新专辑模块。首屏按专辑编号合并
- Java 入口 **数字专辑**
  - 路径及实测 `vipmall/albumproduct/list` 返回 10 条 `products`
  - Next 的差异与处理 现有 `vipmall/appalbum/album/style` 为语种风格馆。读取 `albumId/albumName`，商品编号不可用于专辑详情
- Java 入口 [推荐 MV](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/mv/rcmd/impl/NcRecommendMvReq.java#L194)
  - 路径及实测 `personalized/mv` 的 `result` 返回 2 条
  - Next 的差异与处理 保留单页。不可当成 `mv/first` 最新列表继续翻页
- Java 入口 **独家 MV**
  - 路径及实测 `mv/exclusive/rcmd` 的 `data` 返回 10 条
  - Next 的差异与处理 独家与排行分开。已使用远端 `offset` 时避免照搬 Java 再次按当前页切片的做法
- Java 入口 [热门电台](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/radio/rcmd/impl/hotradio/NcHotRadioReq.java#L123)
  - 路径及实测 `djradio/hot/v1`、`djradio/recommend/v1` 分别有 9、10 个 `djRadios`
  - Next 的差异与处理 当前有 `djradio/toplist` 和按分类的 `hot/recommend`。全站推荐与分类列表分别处理，热门与新电台页可共用请求
- Java 入口 [付费和礼赠电台](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/radio/rcmd/impl/newradio/NcNewRadioReq.java#L189)
  - 路径及实测 `djradio/toplist/pay`、`djradio/home/paygift/list` 的 `data.list` 各有 10 条
  - Next 的差异与处理 仅列为资料入口，显示付费条件。未取得授权时停止取流和下载，优先级低于免费目录

### 其他来源

- 优先级与来源 高 · [酷狗音效歌单](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/playlist/rcmd/impl/recommendplaylist/KgRecommendPlaylistReq.java#L242)
  - Java 路径与实际响应 <code>/pubsongs/v1/<wbr>get_sound_effect_list</code>，首批 10 条有 `global_collection_id` 和名称
  - Next 现状、接入位置与验收 [酷狗歌单](../../src/services/sources/kg/browse.ts) 已支持全局编号。保留该编号，和数字 `specialid` 分开。打开、翻页、收藏后重进应是同一歌单
- 优先级与来源 高 · [酷狗首页发现](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/music/rcmd/impl/newmusic/KgNewMusicReq.java#L108)
  - Java 路径与实际响应 `/homediscoverrec/v1/client/home_discover_rec`，10 条 `song_info_list` 有 `hash_128`、`album_audio_id`、歌名
  - Next 现状、接入位置与验收 复用 [kgCatalogue](../../src/services/catalogue/kgCatalogue.ts)。发现流和按类别新歌分开，不把录音 ID 当文件哈希。验证重复加载、临时错误与缺少档位
- 优先级与来源 高 · [咪咕歌单广场](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/playlist/rcmd/impl/recommendplaylist/MgRecommendPlaylistReq.java#L51)
  - Java 路径与实际响应 `pc/bmw/page-data/playlist-square-recommend/v1.0`，`templateVersion=2`。展开后 130 行，125 行有 `resType=2021`、数字 `resId` 与标题，两次整组复测均为 123 个不同编号
  - Next 现状、接入位置与验收 [当前推荐](../../src/services/sources/mg/browse.ts) 取音乐首页，另有热门、最新和标签。广场应跳过标题与非歌单项，保留栏目名，按 `resId` 去重。栏目可能刷新，不能写死行数
- 优先级与来源 高 · [哔哩哔哩入站必刷](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/mv/rcmd/impl/BiRecommendMvReq.java#L154)
  - Java 路径与实际响应 `x/web-interface/popular/precious` 返回 98 条，均有标题、`aid`、`bvid`、`cid`
  - Next 现状、接入位置与验收 [已有热门和分区](../../src/services/sources/bi/browse.ts)，[每周必看](../../src/services/catalogue/taggedMusic.ts) 另有实现。新增独立有限列表，按本地页切分，保留分 P、原站权限和上级视频编号
- 优先级与来源 中 · [猫耳剧集打赏榜](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/radio/rcmd/impl/hotradio/MeHotRadioReq.java#L46)
  - Java 路径与实际响应 `reward/drama-reward-rank` 的 `period=1/2/3` 分别对应周、月、总榜，`info.ranks.Datas` 各 10 条
  - Next 现状、接入位置与验收 [当前电台](../../src/services/sources/me/browse.ts) 用 `dramaapi/filter` 排序。单独展示打赏榜，按剧集 ID 进入，不混入播放量排名
- 优先级与来源 中 · [猫耳夏季专题](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/radio/rcmd/impl/newradio/MeNewRadioReq.java#L77)
  - Java 路径与实际响应 `dramaapi/summerdrama` 返回二维 `info`，展开后 22 条
  - Next 现状、接入位置与验收 作为专题候选，保留原分组，空结果隐藏。未核实运营期，不能标为当季最新
- 优先级与来源 中 · [好看视频推荐](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/mv/rcmd/impl/HkRecommendMvReq.java#L49)
  - Java 路径与实际响应 `videoui/api/Getvideolandfeed` 返回 12 条 `data.apiData`，均有 `id/title`
  - Next 现状、接入位置与验收 [当前实现](../../src/services/sources/hk/browse.ts) 有热榜和频道流。单独映射 `id`、`time_length`、封面与作者，不能直接按热榜 `vid` 解析。无可靠页码时不自动续页

## 现有接口可复用

- **热歌的组合方式**。[Java 调度](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/music/rcmd/HotMusicRecommendReq.java#L27) 同时取多个榜。[Next](../../src/services/catalogue/discover.ts) 的 `hotSongs` 对有 `hotChart` 的来源直接打开指定榜。另有飙升入口。网易云 `3778678 / 19723756`、酷狗 `8888 / 6666`、酷我 `16 / 93` 已有分开读取方式。若要恢复综合入口，保留榜名与来源，避免生成没有依据的跨榜排名。
- **QQ 音乐默认榜**。[Java](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/music/rcmd/impl/hotmusic/QqHotMusicRecommendReq.java#L37) 组合 `4` 与 `26`。[Next](../../src/services/sources/qq/browse.ts) 热歌选 `26`，飙升选 `62`。实际调用现有 `rankId` 读取 `4/26/62` 各有 30 首带编号和标题的歌曲。可补 `4` 的快捷入口或组合视图，不必新增请求方法。
- **千千首页专辑**和**网易云节目关联电台**都可从已请求的数据提取。先在同一响应内映射字段，缺项才做有边界的额外请求。首页和分类列表可能重叠，不能相加后当总数。
- **推荐与播放分开验收**。优先复用现有详情、身份校验和媒体策略。新品类接入后分别测空页、重复页、取消、弱网、受限记录、收藏重启、原站播放和下载资格。新目录在本报告中没有经过媒体交付测试。

## 客户端功能

按用户动作对照源码。这里只列有具体 Java 行为可对照的差异。已有的相近功能一并说明，便于判断是否值得恢复。

- 优先级 **高**
  - Java 行为 [资源列表指定页、首末页](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/catalog/PageControls.java#L17)
  - Next 已有能力与可补部分 [在线目录](../../src/renderer/src/features/catalogue/Discover.tsx) 以滚动续载为主。可先对总量可靠且按页读取的单一来源提供直接跳页
  - 建议验收 首页、末页、超界、返回与刷新。多源聚合、时间游标和未知总数时不提供虚假末页
- 优先级 **高**
  - Java 行为 [歌曲名、艺术家、专辑一键复制](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/shell/MainFrame.java#L4236)
  - Next 已有能力与可补部分 [曲目菜单](../../src/renderer/src/features/tracks/TrackTools.tsx) 和资料页可查看字段。可加入独立复制动作，保留已有歌词行复制
  - 建议验收 多作者顺序不变，缺专辑时禁用，复制完整未截断文本
- 优先级 **中**
  - Java 行为 [资源名称、标签和简介单独复制](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/shell/MainFrame.java#L5678)
  - Next 已有能力与可补部分 [资源工具](../../src/renderer/src/ui/ResourceTools.tsx) 和资料页已有图片操作与选取正文能力。还可补原字段快捷复制及一言复制
  - 建议验收 复制原文和换行，不混入按钮、链接令牌或占位文字
- 优先级 **中**
  - Java 行为 [图集输入序号直接跳图](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/widget/dialog/ImageViewDialog.java#L90)
  - Next 已有能力与可补部分 [图库](../../src/renderer/src/features/catalogue/Gallery.tsx) 已有方向键、Home/End、旋转和缩放。缺按指定序号跳转
  - 建议验收 支持输入第 37 张，超界不切换，跳图后重置缩放，关闭后归还焦点
- 优先级 **中**
  - Java 行为 [主题编辑器最近三色](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/theme/editor/CustomThemeDialog.java#L249)
  - Next 已有能力与可补部分 [颜色选择器](../../src/renderer/src/ui/ColorPicker.tsx) 有常用色和色值输入。可补会话内跨字段复用最近选色
  - 建议验收 确认后去重置顶，取消不写，第四种颜色淘汰最旧项
- 优先级 **中**
  - Java 行为 [视频详情复制摘要](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/playback/video/VideoDetailsDialog.java#L28)
  - Next 已有能力与可补部分 [视频统计](../../src/renderer/src/features/video/Video.tsx) 已有尺寸、帧率、缓冲与丢帧。可补一次复制完整快照
  - 建议验收 复制同一时刻的统计，未知值明确标注，排除文件路径和媒体地址
- 优先级 **低**
  - Java 行为 [旧主窗口位置和最大化](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/config/BehaviorConfig.java#L81)
  - Next 已有能力与可补部分 [行为映射](../../src/core/behavior.ts) 保留记忆开关，Next 会记本机窗口，旧 `screen/centerX/centerY/maximized` 未原样套用。可选恢复相对位置和最大化
  - 建议验收 屏幕失联、不同 DPI、旧值无效时回到可见工作区，不覆盖用户现有布局
- 优先级 **可选**
  - Java 行为 [独立视频窗](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/ui/playback/video/VideoDialog.java#L55)
  - Next 已有能力与可补部分 [Next 播放器](../../src/renderer/src/features/video/Video.tsx) 已支持内嵌、全屏、画中画和专注模式。若需要在副屏保留完整控件及队列，可评估独立窗口
  - 建议验收 只保留一个播放会话，关窗后恢复原曲，字幕、音量、焦点和快捷键不串窗

## 暂缓和排除

**空结果或失败。** 下列 7 组均未计入 21 条候选。它们只代表本次访问条件，不能直接认定接口永久失效。

- 来源与 Java 分支 **网易云 `djradio/home/today/perfered`**
  - 本次结果 业务码 200，`data` 为空
  - 建议 等待匿名有效样本，保留现有热门入口
- 来源与 Java 分支 **猫耳 `drama/site/recommend`**
  - 本次结果 HTTP 500 · 建议 保留现有筛选和新剧入口
- 来源与 Java 分支 **酷狗 `/everyday_song_recommend`**
  - 本次结果 用现有目录客户端返回 `200103`
  - 建议 客户端请求形式与 Java 不完全相同。暂缓每日推荐，和可用的首页发现分开处理
- 来源与 Java 分支 **咪咕 `MIGUM3.0/resource-dataloader/recommend-playlist/v1.0`**
  - 本次结果 `playLists` 为空 · 建议 优先使用已验证的歌单广场
- 来源与 Java 分支 **咪咕 `MIGUM2.0/v1.0/content/querycontentbyId.do`**
  - 本次结果 新碟榜 `23218151`、歌手榜 `22425062` 和 `22425072` 三组均为 `302001`
  - 建议 继续使用现有新碟栏目和歌手分类。不能将这三次失败计作三个可接入 API

**只看到 Java 调用，缺少可用性证据。** 另有 [B 站首页推荐](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/mv/rcmd/impl/BiRecommendMvReq.java#L56) `x/web-interface/wbi/index/top/feed/rcmd`，Java 读取 Cookie，本次未使用旧凭据。酷狗 [默认推荐词](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/music/search/impl/hotsearch/KgHotSearchReq.java#L67) `searchnofocus/v1/search_no_focus_word` 取 `ads`，不能直接并入自然热搜。[酷狗旧热门歌单](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/playlist/rcmd/impl/highqualityplaylist/KgHighQualityPlaylistReq.java#L259) `v5/special/recommend` 有固定旧客户端参数。网易云 [发现歌单网页](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/playlist/rcmd/impl/recommendplaylist/NcRecommendPlaylistReq.java#L53) `discover/playlist` 有页面解析成本，已有 `playlist/list` 可用。这几处先确认独有内容与维护成本。

**核对后不重复迁移。**

| 容易误判的范围 | 现有实现或边界 |
| --- | --- |
| 动态拼接的接口 | 不能只搜索完整 URL。下列功能均已有入口。<br>分类与榜单　[酷狗 IP 分类](../../src/services/catalogue/taggedKugou.ts)、[喜马拉雅分类榜](../../src/services/catalogue/radioGroups.ts)<br>成员与专辑　[猫耳社团成员](../../src/services/profiles/extendedProfile.ts)、[咪咕歌手专辑](../../src/services/profiles/profiles.ts)<br>曲目与歌单　[5sing 原创、翻唱及伴奏](../../src/services/integrations/fiveSing.ts)、[汽水歌单](../../src/services/sources/qs/browse.ts) |
| 同类入口或新旧站点差异 | [酷我歌单](../../src/services/sources/kw/directory.ts)、[B 站音频歌单](../../src/services/media/biliAudio.ts)已有歌单路径。<br>[堆糖图集](../../src/services/sources/dt/browse.ts)、[豆瓣、发姐及李志分类](../../src/services/catalogue/taggedOther.ts)也有对应入口。<br>HiFiTi、咕咕和音悦台本次未找到足以新增的有效目录证据，未逐条联网验证 |
| 导入、播放与界面 | [旧版语义页签](../../src/core/libraryPage.ts)、[背景场景](../../src/core/javaBackground.ts)、队列另存及反选、EQ 预设、FIR、桌面歌词位置、播放诊断、托盘音量和一言均已有实现。不要从[早期差异表](../parity/java-next-comparison.md)直接生成开发清单，结合[后续实测](../parity/java-next-implementation.md)复核 |
| Java 专属机制与外部条件 | Swing/JCEF 窗体、Java 插件管线、旧升级器、已注释或 `deprecated` 的解析服务不直接移植。仅有目录、试听、失效地址、付费标记或旧任务记录不能证明可取得完整媒体。既有媒体证据见[取链对照](resolver-parity.md)及[下载对照](download-parity.md) |

## 复现

[对照脚本](../../tests/live/java-catalogue-gaps.mjs) 有两种运行方式。第一条从同级 `LightMusic-Java` 或 `LIGHTMUSIC_JAVA_ROOT` 指定的工程读取 Java 源码，输出制表符分隔的调度文件、行号、来源、实现文件和方法名。第二条独立访问公开目录，不需要 Java 工程。仅输出状态、统计和本报告使用的公开剧集编号。

```sh
node tests/live/java-catalogue-gaps.mjs --inventory
node tests/live/java-catalogue-gaps.mjs
npm test -- tests/unit/source-parity.test.ts tests/unit/search-parity.test.ts tests/unit/settings-parity.test.ts tests/unit/online-parity.test.ts tests/unit/java-migration.test.ts tests/unit/java-media.test.ts tests/unit/resolver-parity.test.ts
```

调度统计来自 [sdk/service](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/SdkRecommendations.java) 下 `rcmd/*Req.java` 的有效单行 `executor.submit` 调用。按新碟、歌手、热歌、新歌、节目、MV、精选歌单、推荐歌单、热门电台、新电台依次为 23、17、26、21、9、26、18、24、19、9。仅用于定位实际调用，不包含搜索、资料补查和界面动作。另沿猫耳单集、热搜、资源详情、设置与窗口事件检查源码。未做全站所有端点的穷举或双客户端逐屏实操。

本次运行两轮完整目录脚本。`usable` 表示样本具备该分支需要的基本编号与名称等字段，`UNAVAILABLE` 单列请求失败。空列表不算有效命中。脚本允许单站不可用并继续检查后续来源，退出码不能替代逐行结果。既有 7 个对照测试文件共 498 项通过，属于离线行为验证。新候选仍需接入后做应用内交互和权限回归。
