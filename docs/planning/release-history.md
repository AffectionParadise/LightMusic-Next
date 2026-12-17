# 早期版本记录 · Earlier releases

这里保留原首页的分版说明，便于查找一次行为变化始于哪个版本。旧菜单名称、当时的网络抽样和兼容范围仅适用于对应记录。当前操作见[使用指南](../../README.md#使用指南)，已发布版本见[发行说明](../release.md)。

For current instructions, see the [English guide](../../README.en.md#user-guide). These notes describe the releases in which a feature appeared.

## 中文

### 0.21.0 曲库迁移、节目播放与评论

Java 曲库支持预览、合并和完整恢复。改进跨曲缓冲、歌词与字幕、视频统计和列表续载。新增喜马拉雅公开订阅、猫耳授权播放控制、评论作者资料与头像预览。详见[迁移实测](../parity/java-next-implementation.md)、[节目说明](../parity/java-next-spoken.md)和[评论说明](../parity/comments-parity.md)。

### 0.20.0 六个平台与多份 LX 音源

Windows、macOS、Linux 分别提供 x64 和 ARM64 包。更新按平台和处理器验签，支持后台下载、安装前确认和启动失败回滚。LX 支持批量导入文件、从 HTTPS 链接添加、切换、禁用和移除脚本。

### 0.18.0 从歌曲播放和下载 MV

网易云、酷狗、QQ 音乐与酷我提供关联编号的歌曲，在搜索结果和推荐列表中会显示 **MV**。单击标记即可播放。右键歌曲，或打开曲目更多菜单，选择「播放歌曲 MV」或「下载歌曲 MV」。在视频信息中可查看原站返回的发行日期和播放次数。视频与歌曲分别保留收藏、下载记录和资源编号。没有绑定编号时仍可使用「查找 MV」。

音乐馆聚合查询共用 15 秒，保留已返回的站点。原站可能单独限制视频的播放或下载。运行 `npm run test:linked-video` 验证合成视频的桌面播放与保存，`node tests/live/linked-video-live.mjs` 和 `node tests/live/hall-live.mjs` 分别核对四站关联和推荐目录。

[分站数据](../architecture/sources.md#electron-0180-分站验收) · [Java 功能对照](../parity/parity.md#0180-歌曲绑定-mv-与音乐馆聚合) · [实测记录](../reports/verification.md)

### 0.17.0 节目分类和跨页重试

在「搜索 → 节目」选择「全部音源」，默认查询网易云、喜马拉雅和猫耳。选猫耳专属分类会从该站第 1 页开始，选「全部分类」恢复聚合。翻页后仍可补查早先失败的站点。多页失败时，每次重试最早缺失的一页。

猫耳按音质偏好读取公开音轨。非加密分段流可以播放和定位，具有下载许可且能拼成单文件的音频可保存。受保护的音轨请在原站收听。`npm run test:me-audio` 使用合成节目验证定位、写盘和离线回放。`node tests/live/program-live.mjs` 匿名抽查原站，不保存媒体。

[19 站实测](../architecture/sources.md#electron-0170-分站验收) · [功能对照](../parity/parity.md#0170-节目分类和跨页重试) · [版本验收](../reports/verification.md)

### 0.16.0 歌曲相关视频和推荐

在网易云或 QQ 音乐的歌曲上打开「更多操作 → 相关视频」。视频卡片可以继续查看相关推荐、收藏、播放和下载。原站的相关列表为空时，应用会查找这首歌明确关联的官方 MV。网易云歌单新增「收藏者」和「相似歌单」。

猫耳的声优和社团分别展示。进入社团可浏览广播剧、声优、职员。喜马拉雅专辑可切换正序与倒序。哔哩哔哩作者的视频可按发布时间、播放量或收藏量查看。部分站点需要验证或限制下载。

[19 站结果](../architecture/sources.md#electron-0160-分站验收) · [功能对照](../parity/parity.md#0160-歌曲相关视频与推荐) · [播放和下载记录](../reports/verification.md)。`npm run test:related-ui` 使用固定响应核对桌面流程。`node tests/live/related-pages-live.mjs` 抽查公开目录。

### 0.15.0 用户资料和作品

在「搜索 → 用户 ID」粘贴用户主页链接，或先选音源再输入编号。支持网易云、QQ 音乐、猫耳、喜马拉雅、哔哩哔哩、5sing、堆糖、豆瓣、好看视频、HiFiTi 和咕咕。链接在本地解析，历史只保存音源和编号。

从网易云用户页打开公开歌单或听歌排行，从哔哩哔哩和猫耳切换到最多播放。5sing 可分别查看原创、翻唱和伴奏。点击返回可继续搜索。各站提供的资料与作品权限不同，QQ 音乐使用搜索卡片，公开列表目前受限。

[用户页截图](../screenshots/user-info.png) · [19 站实测](../architecture/sources.md#electron-0150-分站验收) · [便携包验收](../reports/verification.md)。运行 `npm run test:user-ui` 检查固定响应下的窗口交互，运行 `npm run check:users` 检查公开来源。

### 0.14.0 电台、节目和视频

进入「搜索 → 电台 ID」，粘贴网易云电台、喜马拉雅专辑或猫耳广播剧链接，或选好音源后输入编号。QQ 音乐和咪咕电台支持数字编号。豆瓣电影、图书和游戏链接继续进入对应的图集。历史记录只保存来源和编号。

资料和节目列表可分别重试。网易云可从节目进入所属电台和主播，猫耳按正剧、访谈、音乐排序，还能浏览相似广播剧。QQ 音乐电台每次提供一批随机曲目，咪咕按返回的下一页标记续载。电台资料里的总期数可能包含目前没有公开的节目。

[电台窗口](../screenshots/radio-info.png) · [19 站逐项实测](../architecture/sources.md#electron-0140-分站验收) · [便携版下载与回放](../reports/verification.md)。运行 `npm run test:radio-ui` 验证电台窗口，`npm run check:radios` 检查五站公开目录。酷狗更新了歌手 MV 媒体主机识别，支持新的双段 MP4 文件名。

### 0.13.0 歌手与作品

打开「推荐」里的歌手，或在「搜索 → 歌手 ID」粘贴网易云、酷狗、QQ 音乐、酷我、千千音乐、猫耳的歌手链接。咪咕和汽水可输入数字编号，豆瓣影人链接进入影人页。历史只保留来源和编号。

可以收藏歌手、展开简介、切换当前来源支持的作品分类，或从相似歌手继续浏览。猫耳先列出参演的广播剧，再打开分集。资料和作品独立加载，某一项失败时可以单独重试。各站提供的数量、简介和可播放曲目会有差异。

[歌手页截图](../screenshots/artist-info.png) · [19 个来源实测](../architecture/sources.md#electron-0130-分站验收) · [验收与限制](../reports/verification.md)。运行 `npm run test:artist-ui` 检查本地窗口，运行 `npm run check:artists` 刷新八站公开歌手样本。

### 0.12.0 专辑与在线搜索

在「搜索」选择「专辑 ID」，输入编号或粘贴完整专辑链接。网易云、酷狗、QQ 音乐、酷我、咪咕、千千音乐和李志站可从常用链接识别来源，汽水使用数字 ID。堆糖链接进入图集。应用只记录来源和编号，会去掉分享参数。打开专辑后可以收藏、查看发行资料、跳到支持的歌手页，滚动到底部可继续加载歌曲。

[专辑窗口](../screenshots/album-info.png) · [分站实测和限制](../architecture/sources.md#electron-0120-分站验收) · [验证步骤](../reports/verification.md)。下载需要来源为对应媒体提供权限。程序不会将试听片段、登录页面或不完整的响应保存为完整歌曲。

### 0.11.0 歌单与在线播放

在「搜索」选择「歌单 ID」，输入所选平台的 ID，也可以粘贴网易云、QQ 音乐、酷狗、酷我、哔哩哔哩、咪咕、5sing 等站点的完整歌单链接。程序只保留音源与 ID，不访问粘贴的任意网址。汽水请使用数字 ID。通过推荐、收藏或搜索进入歌单后，可展开简介、收藏、查看支持的创建者和滚动加载后续曲目。资料与曲目可以分别重试。

![歌单资料与收藏，使用窗口测试数据](../screenshots/playlist-info.png)

千千音乐已支持搜索、歌词、公开歌曲与点播 MV。酷我和 QQ 音乐按权限筛选待播列表。查看[逐站实测](../architecture/sources.md#electron-0110-分站验收)了解受限入口和下载条件。

### 0.10.0 播放与歌词

- 「换源与重试」中的第三方解析默认开启，可在设置中关闭。网易云、酷狗、QQ 音乐和酷我可能向第三方发送曲目 ID 或哈希值及音质。查看 [musicdl 备用接口与换源验证](../guides/musicdl.md)和[各来源实播与下载验证](../reports/resolver-parity.md)。
- 在「设置 → 播放 → LX 音源」选择本地文件或粘贴 HTTPS 直链，导入可信的 UTF-8 `.js` 脚本，支持批量添加、搜索、重新校验、切换、停用、移除、导出脚本与整库备份。切换后当前在线播放将按原进度重新取流。脚本会在导入时运行，播放时可通过 HTTP 或 HTTPS 将匹配的在线歌曲信息发送至公网域名或 IPv4 地址。使用前请阅读[兼容范围与隐私说明](../guides/lyrics-and-sources.md)。
- 歌曲列表、队列和音频信息沿用 Java 版的五档音质图标。悬停可查看音源标注、实际播放或本地文件信息。未知音质显示为「音质 –」。
- 预置 HarmonyOS Sans、MiSans、思源黑体和缝合像素，可读取系统字体或批量导入外部字体，界面与歌词字体可以分别选择。详见[字体来源与许可](../../resources/fonts/README.md)。
- 点击底栏播放队列旁的四格图标打开「[选歌](../screenshots/cover-browser.png)」。可切换播放队列、本地音乐、收藏和自建歌单。按 Ctrl+F 搜索歌名、歌手或专辑，回车播放第一项，方向键可在封面间移动。搜索保留原有播放顺序。点击搜索框旁的「定位当前歌曲」，可以让封面墙回到正在播放的那一项。当前歌单里没有这首歌时会切回播放队列。右键点击大封面或缩略图，可在[歌曲菜单](../screenshots/cover-menu.png)里收藏、加入歌单或安排下一首。按 Esc 先清空搜索，再返回播放页。
- 播放在线歌曲时，点击底栏的[音质图标](../screenshots/quick-quality.png)可直接切换当前录音的音质。菜单只显示本次实测可用的档位，单曲选择不修改设置里的默认音质。
- 滚动歌词在前奏和有明确时间边界的间奏显示[等待呼吸点](../screenshots/interlude.png)，暂停和拖动进度时跟随播放时钟。
- 「设置 → [关于](../screenshots/about.png)」展示应用版本、使用指南、项目源码、Java 原版、更新状态、许可和反馈入口。

## English

### 0.21.0 Library migration, podcasts and comments

Preview, merge or restore a Java library. This version improves transitions, subtitle handling and list loading, and adds video statistics, public Ximalaya feeds, authorized Missevan playback controls, comment profiles and avatar previews.

### 0.20.0 Six desktop targets and multiple LX sources

Windows, macOS and Linux each gained x64 and ARM64 builds. Signed updates select the matching target, support background downloads and roll back failed starts. LX supports multiple local files, HTTPS imports and switching or disabling scripts.

### Linked music videos in 0.18.0

When NetEase, KuGou, QQ Music or Kuwo identifies a music video for a song, select **MV** in the results to watch it. Open the track menu to play or download the linked video. Videos keep their own media ID, permissions and download history. If a song has no video reference, use Find music videos to search by title.

Aggregated recommendations retain results received within a shared 15-second deadline. Run `npm run test:linked-video` for the desktop test with generated media. See the [provider results](../architecture/sources.md#electron-0180-分站验收) and [verification notes](../reports/verification.md).

### Programme categories and page retries in 0.17.0

Search for shows across NetEase, Ximalaya and MissEvan. Selecting a MissEvan category starts at page one. Restore All categories to search the three services again. A site retry fetches its earliest missing page, even after scrolling.

MissEvan supports seeking in clear on-demand HLS. Saving requires explicit permission and compatible audio segments. Protected streams require the original service. Run `npm run test:me-audio` to check playback, seeking and offline file integrity with generated audio. See the [per-site results](../architecture/sources.md#electron-0170-分站验收) and [verification report](../reports/verification.md).

### Related videos and recommendations in 0.16.0

Open **More actions → Related videos** on a NetEase or QQ Music song. An empty feed can still lead to an official video linked by the provider. NetEase playlists now include subscribers and similar playlists. The Haokan video menu loads recommendations for the current video.

Explore MissEvan groups, cast and staff separately from individual voice actors. Switch episode order on Ximalaya and video order on Bilibili. Provider restrictions can limit playback, downloads and public lists.

See the [19 providers](../architecture/sources.md#electron-0160-分站验收), [parity notes](../parity/parity.md#0160-歌曲相关视频与推荐) and [test results](../reports/verification.md). Run `npm run test:related-ui` for the desktop flow or `node tests/live/related-pages-live.mjs` for public catalogue checks.

### Profiles and public tracks in 0.15.0

Select User ID in Search and paste a supported profile link, or choose a service and enter the ID. Only the ID and service are kept in search history. NetEase has weekly and all-time listening charts. Bilibili and MissEvan offer a most-played view. 5sing separates originals, covers and backing tracks. Use Back to return to the search field. QQ Music uses its search card and currently restricts public lists.

See the [profile window](../screenshots/user-info.png), [provider results](../architecture/sources.md#electron-0150-分站验收) and [packaged tests](../reports/verification.md). Run `npm run test:user-ui` for the window test or `npm run check:users` for public services.

### Radio and episodes in 0.14.0

Open Radio ID search and paste a NetEase station, Ximalaya album or MissEvan drama link. QQ Music and Migu accept numeric station IDs. Station information loads independently, so you can still see the title and description when a provider restricts the episode list. Select a host when available, save a station or explore related dramas. MissEvan lists episodes, interviews and music in that order.

KuGou artist videos now support the new MP4 filenames served by the provider. See the [radio window](../screenshots/radio-info.png), [provider results](../architecture/sources.md#electron-0140-分站验收) and [download and local replay checks](../reports/history/140/native-download-140.json). Run `npm run test:radio-ui` for the window test and `npm run check:radios` for live catalogue checks.

### Artists in 0.13.0

Open a recommended artist or paste a supported link into the artist ID search. NetEase, Kugou, QQ Music, Kuwo, Qianqian and MissEvan accept artist links. Migu and Soda Music accept numeric IDs. Douban celebrity links open a separate filmography view. Search history keeps the provider and ID without sharing parameters.

Artist details and works load independently. Save a favorite, view available albums or videos, or open a related artist. MissEvan lists dramas before episodes. See the [artist window](../screenshots/artist-info.png) and [per-provider results](../architecture/sources.md#electron-0130-分站验收).

The third-party resolver option in recovery settings defaults to on. For NetEase, Kugou and QQ Music it can send the track ID or hash and requested quality to external services. Our direct playback checks turn this option and automatic provider switching off.

### Albums in 0.12.0

Select **Album ID** in Search, then enter the ID or paste an album URL from NetEase, Kugou, QQ Music, Kuwo, Migu, Qianqian or the Li Zhi archive. Use a numeric ID for Qishui. Duitang links open photo albums. Search history stores only the source and identifier. From an [album page](../screenshots/album-info.png) you can save the release, read the credits, open supported artist profiles and scroll through the track list. Availability varies by provider and release. See the [source checks](../architecture/sources.md#electron-0120-分站验收).

### Playlists in 0.11.0

Choose **Playlist ID** in Search and enter the provider's ID or paste a supported playlist link. The app keeps just the provider and ID. Open a playlist from Search, Discover or Favorites to see its description, tags and creator where available. Scroll to load more songs. You can retry details and songs independently.

Qianqian now supports search, lyrics, public audio and unencrypted on-demand videos. Playback and download permissions are checked separately. See the [provider results](../architecture/sources.md#electron-0110-分站验收).
