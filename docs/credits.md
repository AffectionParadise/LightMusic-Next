# 项目来源、鸣谢与许可

[文档中心](README.md) · [English overview](../README.en.md)

核对发行包中的署名和许可条件时，请查阅[随包声明](../resources/legal/NOTICE.md)与[许可证正文](../LICENSE)。

轻音（LightMusic）最初采用 Java 实现。[Java 版](https://github.com/AffectionParadise/LightMusic)为 Next 提供了产品设计、服务实现、配置格式、主题和图形素材的参考。感谢参与原版、Next、翻译、测试和问题报告的贡献者。

## 取得与发行件对应的源码

1. 在「关于」确认版本。在 [LightMusic-Next Releases](https://github.com/AffectionParadise/LightMusic-Next/releases) 中选择同一版本，保留标签与提交号。
2. 下载该发布对应的源码归档，或检出同一提交。默认分支可能已有后续改动。按[构建指南](development.md)安装锁定依赖、构建应用与本地动效。
3. 项目按 GNU Affero General Public License 第 3 版（`AGPL-3.0-only`）分发。历史版本的 [Apache 2.0 文本](../resources/legal/APACHE-2.0.txt)及原版权说明随附保留。涉及修改版网络交互时请阅读[第 13 条](https://www.gnu.org/licenses/agpl-3.0.html#section13)，向相关用户提供运行版本的对应源码。

## 歌词、画面与字体

| 内容 | 来源和贡献 |
| --- | --- |
| Folia 渲染器、官方 52Hz 及模组接口 | [Folia](https://github.com/chthollyphile/folia-major) · [Folium Compound](https://github.com/chthollyphile/folium-compound)<br>**许可与出处** [本地源码与构建](../third-party/folia/README.md)，渲染器和 52Hz 沿用 AGPL，PixiJS 使用 MIT |
| 社区动画 | [Folium Compound 社区](https://folium-compound.cielaniska.top/?c=visualizer) 的模组作者<br>**许可与出处** [按样式查作者和许可证](../third-party/folia/README.md#community-visualizers) · [固定版本清单](../third-party/folia/mods/community/sources.json) |
| 新增歌词舞台 | [市场模组作者、上游作品和适配说明](reports/folium-market.md) · [固定版本与原包摘要](../third-party/folia/mods/market.json) |
| IronTime 逐字锻打 | [voidkio/iron-time](https://github.com/voidkio/iron-time)<br>**许可与出处** MIT，保留原作者声明 |
| LIZI 场景与桥接 | [woshi32s/liziair](https://github.com/woshi32s/liziair) 原作 · [furry-maimai-fork/lizi-mods](https://github.com/furry-maimai-fork/lizi-mods) 移植<br>**许可与出处** 桥接代码沿用 AGPL，场景内 three.js 使用 MIT，原场景另见[分发核查与待确认范围](reports/folium-market.md#lizi-原场景) |
| 预置字体 | HarmonyOS Sans、MiSans、思源黑体和缝合像素<br>**许可与出处** 前两款使用厂商条款，后两款使用 SIL OFL 1.1。参阅[具体字重、来源与许可文件](../resources/fonts/README.md) |
| 音质图标与配色 | Java 版的深浅色素材与主题<br>**许可与出处** [音质资源](../resources/icon/quality/) · [主题预设](../resources/theme/presets.json) |
| 捐赠收款码 | [LightMusic Java 版的两张收款图](https://github.com/IceBearUniverse/LightMusic/tree/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/icon/payment)<br>**许可与出处** [微信支付与支付宝原图](../resources/payment/) 随应用提供，未重新编码 |

## 音源与工具参考

Java 版鸣谢的以下项目为接口设计、格式理解和实现思路提供了参考。实际集成范围以 [Next 的音源声明](architecture/source-matrix.md)、[依赖清单](../package.json)和随包声明为准。

**领域 · 参考项目**

- **网易云音乐** [Binaryify/NeteaseCloudMusicApi](https://github.com/Binaryify/NeteaseCloudMusicApi)
- **酷狗** [ecitlm/Kugou-api](https://github.com/ecitlm/Kugou-api) · [MakcRe/KuGouMusicApi](https://github.com/MakcRe/KuGouMusicApi) · [热搜榜请求](https://github.com/MakcRe/KuGouMusicApi/blob/main/module/search_hot.js)
- **QQ 音乐、酷我、咪咕** [jsososo/QQMusicApi](https://github.com/jsososo/QQMusicApi) · [qyhqiu/kuwoMusicApi](https://github.com/qyhqiu/kuwoMusicApi) · [jsososo/MiguMusicApi](https://github.com/jsososo/MiguMusicApi)
- **哔哩哔哩** [SocialSisterYi/bilibili-API-collect](https://github.com/SocialSisterYi/bilibili-API-collect)
- **音源脚本、解析与下载** [lyswhut/lx-music-source](https://github.com/lyswhut/lx-music-source) · [QiuChenlyOpenSource/MusicDownload](https://github.com/QiuChenlyOpenSource/MusicDownload) · [CharlesPikachu/musicdl](https://github.com/CharlesPikachu/musicdl)

## 运行时与外部内容

- JavaScript 依赖见[锁文件](../package-lock.json)和[第三方声明](../resources/legal/JS-NOTICES.txt)。不同平台的媒体组件、GStreamer 插件与 FFmpeg 库来源见[媒体声明](../resources/legal/NOTICE.md#media-playback)。该声明同时保留了 Java 版本的历史说明，Next 的输出方式见[运行架构](architecture/architecture.md)。
- [歌词及字幕工具](architecture/media-implementation.md)涉及独立组件。再分发前请分别核对所选工具、词典、字体、模型和素材的条款。
- 音乐、歌词、视频、封面与服务数据的权利归各自权利人。请使用有权访问和保存的内容，遵守来源服务的使用条件。
