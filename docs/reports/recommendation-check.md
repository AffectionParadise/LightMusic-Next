# 推荐标签移植核验

核验时间为 2026/12/16 18:17:05（北京时间），Java 参考版本为 `5f2ce0fe`。动态目录和条数会随音源更新。

## 检查范围

- 按 Java 的 TagModule 与九份标签文件核对 719 个非空标签组合、742 条模块参数、41 条默认参数。空格和复合参数逐字比较。按 TagLoader 的注册顺序核对 47 个动态入口。
- 联网成功加载 34 份共享目录。按栏目、音源和标签名去重后有 7050 个可选组合，包含保留的 5sing 分类和酷狗“全部频道”。同名标签在不同音源中分别计数。
- 拦截实际适配器生成的请求，逐项检查 7173 组参数，发现 0 组不匹配。一个标签可以触发多个模块，QQ 的 MV 地区和版本共用一次请求。分组数据还会核对本地选中的字段。
- 按模块和参数形式选择 89 个样例联网请求首页，其中 87 个返回有效条目。下表数字仅代表样例，未逐个向服务器请求所有标签。
- 哔哩哔哩分区排行和每周必看的公开列表返回访问限制（-352）。目录可以读取，模拟响应已验证结果解析和翻页。联网断言保留失败状态，便于后续复测。

酷狗新 MV 默认仍按发布日期展示音乐视频。Java 的频道 0 可通过“全部频道”选择。酷狗旧歌单目录沿用 Java 的 HTTP 地址，限定站点与数字参数，不携带凭据，不跟随重定向。

## 各栏目可选标签

| 栏目 | 合计 | 音源及数量 |
| --- | ---: | --- |
| 推荐歌单 | 877 | 网易云 648、酷狗 82、QQ 音乐 73、猫耳 13、5sing 61 |
| 精选歌单 | 560 | 网易云 73、酷狗 104、QQ 音乐 73、酷我 85、咪咕 62、猫耳 32、千千音乐 70、5sing 61 |
| 热门歌曲 | 1026 | 网易云 648、酷狗 360、咕咕音乐 11、HiFiTi 1、5sing 6 |
| 新歌 | 794 | 网易云 652、酷狗 81、QQ 音乐 6、咕咕音乐 7、5sing 48 |
| 新碟 | 1166 | 网易云 652、酷狗 47、QQ 音乐 6、豆瓣 132、堆糖 329 |
| 热门歌手 | 971 | 网易云 698、酷狗 70、QQ 音乐 66、酷我 40、咪咕 9、猫耳 27、千千音乐 61 |
| 热门电台 | 934 | 网易云 20、咪咕 8、猫耳 39、豆瓣 104、喜马拉雅 763 |
| 节目 | 56 | 猫耳 56 |
| 新 MV | 666 | 网易云 8、酷狗 54、QQ 音乐 13、酷我 8、哔哩哔哩 532、李志 8、发姐 20、好看视频 23 |

## 联网样例

| 栏目 | 音源 | 请求模块及参数形式 | 样例标签 | 结果数 |
| --- | --- | --- | --- | ---: |
| 推荐歌单 | 网易云 | `STYLE_PLAYLIST_NC` | 流行 | 30 |
| 推荐歌单 | 酷狗 | `RECOMMEND_CAT_PLAYLIST_KG` | 精选 | 40 |
| 推荐歌单 | QQ 音乐 | `NEW_PLAYLIST_QQ` | 官方歌单 | 30 |
| 推荐歌单 | 猫耳 | `NEW_PLAYLIST_ME` | 热血 | 30 |
| 推荐歌单 | 5sing | `NEW_PLAYLIST_FS` | 流行 | 16 |
| 精选歌单 | 网易云 | `HIGH_QUALITY_PLAYLIST_NC` | 华语 | 30 |
| 精选歌单 | 网易云 | `PICKED_PLAYLIST_NC` | 华语 | 30 |
| 精选歌单 | 酷狗 | `TOP_PLAYLIST_KG` | 精选 | 44 |
| 精选歌单 | 酷狗 | `IP_PLAYLIST_KG` | 网络 | 30 |
| 精选歌单 | QQ 音乐 | `CAT_PLAYLIST_QQ` | 官方歌单 | 30 |
| 精选歌单 | 酷我 | `CAT_PLAYLIST_KW special` | 经典老歌专区 | 22 |
| 精选歌单 | 酷我 | `CAT_PLAYLIST_KW category` | 短视频 | 29 |
| 精选歌单 | 咪咕 | `CAT_PLAYLIST_MG` | 网络热歌 | 30 |
| 精选歌单 | 猫耳 | `CAT_PLAYLIST_ME` | 热血 | 10 |
| 精选歌单 | 猫耳 | `EXP_PLAYLIST_ME` | 热血 | 5 |
| 精选歌单 | 千千音乐 | `CAT_PLAYLIST_QI` | 华语 | 30 |
| 精选歌单 | 5sing | `HOT_PLAYLIST_FS` | 流行 | 16 |
| 热门歌曲 | 网易云 | `STYLE_HOT_SONG_NC` | 流行 | 30 |
| 热门歌曲 | 酷狗 | `CARD_SONG_KG` | 精选好歌随心听 | 30 |
| 热门歌曲 | 酷狗 | `THEME_SONG_KG` | 国语流行佳作 | 30 |
| 热门歌曲 | 酷狗 | `FM_SONG_KG` | 散步 | 5 |
| 热门歌曲 | 酷狗 | `IP_SONG_KG` | 经典老歌 | 30 |
| 热门歌曲 | 咕咕音乐 | `HOT_MUSIC_GG` | 热门 | 20 |
| 热门歌曲 | HiFiTi | `HOT_MUSIC_HF` | 周下载榜 | 35 |
| 热门歌曲 | 5sing | `DIRECTORY_FS` | 原唱 - 推广 | 50 |
| 新歌 | 网易云 | `FAST_NEW_SONG_NC` | 华语 | 30 |
| 新歌 | 网易云 | `STYLE_NEW_SONG_NC` | 流行 | 30 |
| 新歌 | 酷狗 | `RECOMMEND_NEW_SONG_KG` | 华语 | 30 |
| 新歌 | 酷狗 | `STYLE_SONG_KG` | 华语流行 | 30 |
| 新歌 | 酷狗 | `THEME_PLAYLIST_SONG_KG` | 一起去兜风 | 30 |
| 新歌 | QQ 音乐 | `RECOMMEND_NEW_SONG_QQ` | 华语 | 30 |
| 新歌 | 咕咕音乐 | `RECOMMEND_NEW_SONG_GG` | 华语 | 20 |
| 新歌 | 5sing | `DIRECTORY_FS` | 原唱 - 最新上传 | 20 |
| 新歌 | 5sing | `RECOMMEND_NEW_SONG_FS language` | 华语 | 117 |
| 新歌 | 5sing | `RECOMMEND_NEW_SONG_FS style` | 古风 | 117 |
| 新碟 | 网易云 | `NEW_ALBUM_NC` | 华语 | 40 |
| 新碟 | 网易云 | `LANG_DI_ALBUM_NC` | 华语 | 30 |
| 新碟 | 网易云 | `STYLE_ALBUM_NC` | 流行 | 30 |
| 新碟 | 酷狗 | `NEW_ALBUM_KG` | 华语 | 3 |
| 新碟 | 酷狗 | `IP_ALBUM_KG` | 欧美 | 30 |
| 新碟 | QQ 音乐 | `NEW_ALBUM_QQ` | 内地 | 30 |
| 新碟 | 豆瓣 | `CAT_ALBUM_DB` | OST | 20 |
| 新碟 | 堆糖 | `CAT_ALBUM_DT` | 家居生活 | 10 |
| 热门歌手 | 网易云 | `CAT_ARTIST_NC category` | 男 | 30 |
| 热门歌手 | 网易云 | `ARTIST_RANK_LIST_NC` | 华语 | 30 |
| 热门歌手 | 网易云 | `STYLE_ARTIST_NC` | 流行 | 30 |
| 热门歌手 | 网易云 | `CAT_ARTIST_NC index` | A | 30 |
| 热门歌手 | 酷狗 | `HOT_ARTIST_LIST_KG` | 男 | 57 |
| 热门歌手 | 酷狗 | `IP_ARTIST_KG` | 欧美 | 30 |
| 热门歌手 | QQ 音乐 | `ARTIST_RANK_QQ category` | 男 | 80 |
| 热门歌手 | QQ 音乐 | `ARTIST_RANK_QQ genre` | 流行 | 80 |
| 热门歌手 | QQ 音乐 | `ARTIST_RANK_QQ index` | A | 80 |
| 热门歌手 | 酷我 | `ARTIST_LIST_KW` | 组合 | 30 |
| 热门歌手 | 酷我 | `ALL_ARTIST_KW category` | 华语男 | 30 |
| 热门歌手 | 酷我 | `ALL_ARTIST_KW index` | A | 30 |
| 热门歌手 | 咪咕 | `CAT_ARTIST_MG` | 华语男 | 30 |
| 热门歌手 | 猫耳 | `CAT_CV_ME` | A | 32 |
| 热门歌手 | 千千音乐 | `CAT_ARTIST_QI category` | 男 | 30 |
| 热门歌手 | 千千音乐 | `CAT_ARTIST_QI index` | A | 30 |
| 热门电台 | 网易云 | `CAT_HOT_RADIO_NC` | 情感 | 31 |
| 热门电台 | 网易云 | `CAT_REC_RADIO_NC` | 情感 | 10 |
| 热门电台 | 咪咕 | `CAT_RADIO_MG` | 热门 | 7 |
| 热门电台 | 猫耳 | `CAT_RADIO_ME 0` | 全一期 | 30 |
| 热门电台 | 猫耳 | `CAT_RADIO_ME 1` | 言情 | 30 |
| 热门电台 | 猫耳 | `CAT_RADIO_ME 2` | 现代 | 30 |
| 热门电台 | 猫耳 | `CAT_RADIO_ME 3` | 甜 | 30 |
| 热门电台 | 豆瓣 | `CAT_RADIO_DB` | 剧情 | 30 |
| 热门电台 | 豆瓣 | `CAT_GAME_RADIO_DB genre` | 动作 | 20 |
| 热门电台 | 豆瓣 | `CAT_GAME_RADIO_DB platform` | PC | 20 |
| 热门电台 | 喜马拉雅 | `CHANNEL_RADIO_XM` | 小说 | 30 |
| 热门电台 | 喜马拉雅 | `CAT_RADIO_XM` | 儿童 | 30 |
| 热门电台 | 喜马拉雅 | `RANK_RADIO_XM` | 新品榜 - 有声书 | 30 |
| 节目 | 猫耳 | `EXP_PROGRAM_ME` | M站经典 | 20 |
| 节目 | 猫耳 | `INDEX_CAT_PROGRAM_ME` | 有声漫画 | 40 |
| 新 MV | 网易云 | `MV_RANK_NC` | 内地 | 60 |
| 新 MV | 网易云 | `ALL_MV_NC` | 内地 | 90 |
| 新 MV | 酷狗 | `RECOMMEND_MV_KG all` | 全部频道 | 30 |
| 新 MV | 酷狗 | `RECOMMEND_MV_KG channel` | MV | 30 |
| 新 MV | 酷狗 | `IP_MV_KG` | 儿童 | 30 |
| 新 MV | QQ 音乐 | `NEW_MV_QQ` | 精选 | 30 |
| 新 MV | QQ 音乐 | `RECOMMEND_MV_QQ region` | 内地 | 30 |
| 新 MV | QQ 音乐 | `RECOMMEND_MV_QQ version` | MV | 30 |
| 新 MV | 酷我 | `RECOMMEND_MV_KW` | 欧美 | 29 |
| 新 MV | 哔哩哔哩 | `CAT_RANK_VIDEO_BI` | 影视 | 访问受限 |
| 新 MV | 哔哩哔哩 | `POP_SERIES_VIDEO_BI` | 哈利波特烦恼 | 访问受限 |
| 新 MV | 李志 | `VIDEO_LZ` | B哥夜话 | 2 |
| 新 MV | 发姐 | `VIDEO_FA video` | Vlog | 5 |
| 新 MV | 发姐 | `VIDEO_FA live` | 花絮和片段 | 88 |
| 新 MV | 好看视频 | `RECOMMEND_VIDEO_HK` | 影视 | 28 |

## Electron 窗口实测

使用临时配置和静音窗口，在界面内切换音源、栏目和标签。网易云“流行”还验证了翻至第二页后保留选中项。豆瓣“动作”同时显示电影和游戏。八组场景均未出现页面脚本错误。

| 音源 | 栏目 | 标签 | 首屏列表条数 |
| --- | --- | --- | ---: |
| 网易云 | 新歌 | 流行 | 30 |
| 酷狗 | 推荐歌单 | 学习 | 40 |
| 酷我 | 热门歌手 | 华语女 | 30 |
| 猫耳 | 热门电台 | 全一期 | 30 |
| QQ 音乐 | 新 MV | 综艺 | 30 |
| 豆瓣 | 电影与游戏 | 动作 | 50 |
| 喜马拉雅 | 热门电台 | 新品榜 - 有声书 | 30 |
| 全部音源 | 新碟 | 华语 | 92 |

## 复测

在项目根目录执行。存在 LightMusic-Java 源码时，第一条命令会自动比对 Java 标签与动态入口。应用运行和打包均不依赖 Java。

```powershell
npm.cmd test -- tests/unit/recommendation-matrix.test.ts
$env:LIGHTMUSIC_LIVE_TAGS = '1'
npm.cmd test -- tests/unit/recommendation-matrix.test.ts
Remove-Item Env:LIGHTMUSIC_LIVE_TAGS
npm.cmd run build
node tests/e2e/recommendation-ui.mjs
```

联网模式将逐项记录写入 `.scratch/recommendation-tags.json`，将目录数量和联网结果写入 `.scratch/recommendation-check.json`。目录缺失、返回空列表或访问受限都会触发测试失败。
