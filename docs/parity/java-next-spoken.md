# 喜马拉雅与猫耳节目播放复核

2026-12-18 · Windows 开发构建 0.20.0 · Java 3.1（5f2ce0fe）

[迁移进度](java-next-implementation.md) · [19 站能力](java-next-sources.md) · [用户操作](../guides/library.md)

**喜马拉雅可播放原站公开订阅中的部分免费节目。猫耳的 15 条固定样本全部提供受保护音轨。** 两站的付费提示、播放限制和网络故障分开记录。未使用个人账号、Cookie 或其他来源替代这些节目。

## 使用入口

- 打开「搜索 → 节目」，粘贴 [喜马拉雅单期](https://www.ximalaya.com/sound/886263989) 或 [猫耳单期](https://www.missevan.com/sound/player?id=984899) 链接。只有编号时先选音源，再输入 `id:886263989`。纯数字仍可以作为关键词。
- 「搜索 → 电台 ID」可打开 [喜马拉雅专辑](https://www.ximalaya.com/album/96978008) 或同站的 `/album/96978008.xml` 订阅地址。滚动时继续加载。整张专辑的总集数可能超过订阅公开的期数。
- 猫耳节目点击播放即可。普通 HLS 和直链沿用原来的解码流程，受保护的节目在主播放栏切换到官方授权播放。遇到访问限制可主动选择「到原站收听」。手动打开单期链接时只保留原站和编号，丢弃分享参数。
- 公共订阅仅用于收听。音源明确拒绝或标为受保护时停止自动按歌名寻找替代版本。自动提质不替换节目音源及有明确节目编号的电台录音。

## Java 实现和复测

用 [MediaReference.java](../../tests/reference/MediaReference.java) 在独立工作目录直接调用旧仓库已编译的类，JDK 25。按序号归并并发结果，日志不包含媒体地址。Java 代码和用户配置均未改动。

- **分派**
  - 原实现 [MusicUrlReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/music/info/MusicUrlReq.java#L112) 分别调用两站解析器
  - 同一批编号的结果 喜马拉雅只传节目，猫耳另传请求音质
- **喜马拉雅**
  - 原实现 [XmMusicUrlReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/music/info/impl/musicurl/XmMusicUrlReq.java#L23) 请求 `revision/play/v1/audio`，传 `ptype=1` 和 `id`，读取 `data.src`
  - 同一批编号的结果 886263989、808625256、1026360152、446127266 均为 `empty`。旧样本的网页取链请求实测 HTTP 404。详情仍可读取
- **猫耳**
  - 原实现 [MeMusicUrlReq](https://github.com/IceBearUniverse/LightMusic/blob/5f2ce0fec9e13a5bde3bfbe765e17e12b6195700/src/main/java/net/doge/sdk/service/music/info/impl/musicurl/MeMusicUrlReq.java#L36) 从 `sound/getsound` 的 `info.sound` 取地址。标准档优先 `soundurl_128`，其他档优先 `soundurl`，首选不可用时检查另一条。HLS 检查开头 16 KiB，识别受保护清单
  - 同一批编号的结果 标准档 3326856、984899、1032953 全部抛出 `InvalidResourceException`。未发现 Java 另有可播放这三条的明文接口

## 喜马拉雅实测

[网页适配](../../src/services/sources/xm/playback.ts) 对已有专辑编号的节目直接核对详情与[原站公开订阅](../../src/services/sources/xm/podcast.ts)。仅有单期编号的旧记录仍兼容原接口，原接口返回 HTTP 404 或 410 时重新查找节目所属订阅。公开下载还会刷新附件、核对完整单集标记与发布状态，并校验保存的音频时长。详见[同曲下载复测](../reports/download-center-live.md)。网页列表返回业务码 407 时，电台也可从公开订阅取列表。没有为付费或未授权音轨生成地址。

1. 检查 `revision/track/simple` 返回的节目编号、专辑、免费标志、授权、试听与受限状态。订阅使用原站专辑编号，拒绝第三方订阅地址。
2. 对照频道链接、单期链接、可识别的 GUID 和附件域。重复编号、时长不符、预览链接、站外附件均不进入播放。时长误差上限取 3 秒与 2% 中较大值。节目表中不保存附件地址。
3. 从同一公开订阅按每批 30 条顺序或反向读取，后续批次沿用订阅来源。网页第二页实测返回业务码 401，要求登录。已取得的公开列表独立分页。临时媒体地址保存在内存，不随历史导出。
4. 用原生播放路径、临时曲库和静音输出核验。关闭自动换源、自动提质、预载、磁盘缓存和外部解析。每个读数要求会话一致、播放时钟前进且峰值大于零。下表给出一次采样，数值因缓冲时序有少量波动。

| 专辑及节目 | 公开列表 |
| --- | --- |
| 96978008 · [01、国清寺求子](https://www.ximalaya.com/sound/886263989) | 共 66 期，前两批各 30 期<br>**原站实际解码**　777 秒，M4A 约 65 kbps<br>**初播、拖到 37 秒、暂停续播时钟（秒）**　1.025 → 37.360 → 38.059<br>**对应峰值**　94、94、94 |
| 84674973 · [海上仙山](https://www.ximalaya.com/sound/808625256) | 共 53 期，前两批 30、23 期<br>**原站实际解码**　437 秒，MP3 约 192 kbps<br>**初播、拖到 37 秒、暂停续播时钟（秒）**　1.120 → 37.379 → 38.048<br>**对应峰值**　188、188、281 |

另用空白曲库先从聚合节目入口粘贴单期链接 886263989，尚未打开任何电台时就得到 M4A 音频，采样时钟 0.900 秒、峰值 94。两条音频均返回 206。第二条的附件扩展名为 M4A，实测码流为 MP3，按数据识别。1026360152 详情要求付费，开启自动换源后仍提示授权。446127266 仅复核了旧站取链，不计入成功样本。专辑 291718 的 RSS 返回 204，没有可用订阅。关键词「音乐」请求在喜马拉雅返回风险限制，公开订阅无法代替全站搜索。

## 猫耳《三年三天》的地址与授权播放

2026-12-18 在 Windows 开发构建中，将[节目链接](https://www.missevan.com/sound/player?id=5883161)粘贴到「搜索 → 节目」，直接点击结果旁的播放按钮。Electron 检测到音频输出，窗口数量不变。在主播放栏暂停，定位到约第 42 秒，以 1.5 倍速恢复后，主播放栏进度超过第 44 秒且再次检测到音频输出。静音时进度仍在推进。选择「播完暂停」，定位到末尾前约 4 秒，待节目自然结束，后台播放组件释放，进度归零。再次点击播放可以从头开始。实测覆盖上述片段。

### 如何读取地址

[节目信息接口](https://www.missevan.com/sound/getsound?soundid=5883161)返回的 `info.sound` 中，时长为 192809 毫秒，`download` 为 0。下列地址包含有时效的签名，失效后需重新查询。应用只保存节目编号和来源。

**字段 · 本次观察**

- **`soundurl`、`soundurl_128`** 对应 64 和 128 两档 HLS 播放清单，路径均为 `/x/sound/hls.m3u8`
- **`dash.audio[].base_url`** 对应 DASH 分段音轨，编码为 `mp4a.40.2`，按字节范围读取

在 PowerShell 临时查看当前地址时，可执行以下命令。请勿将带签名的完整输出写入日志或提交到仓库。

```powershell
$sound = (Invoke-RestMethod -Uri 'https://www.missevan.com/sound/getsound?soundid=5883161').info.sound
$sound.soundurl_128
$sound.dash.audio | Select-Object id, base_url
```

### 播放器在哪一步解密

两档 HLS 清单都包含 `EXT-X-MAP` 和 `EXT-X-KEY`。其中 `METHOD=SAMPLE-AES` 表示加密作用于媒体样本。两个 `KEYFORMAT` 分别声明 FairPlay 和 Widevine。它们标识可用的内容保护系统，无法用这些标识直接解密音频。参见 [Apple 的 HLS 内容保护说明](https://developer.apple.com/documentation/http-live-streaming/using-content-protection-systems-with-hls)。

这次桌面端官网实际请求了 BiliDRM 授权服务，并从 CDN 取得 `.m4s` 字节范围响应（HTTP 206）。播放器在获准后处理受保护的样本，再解码输出。地址签名负责媒体访问，播放许可负责受保护内容的使用。仅凭这些网络响应无法判定 BiliDRM 内部使用的具体算法，也不能认定官网实际使用了 HLS 中声明的某一种系统。

### 公开接口能否直接连接本地引擎

2026-12-18 复核了 17 个节目编号，其中 8259033 有收听限制，停止检查。其余 16 个节目的 29 份 HLS 清单头都声明了 `SAMPLE-AES`，29 条 DASH 音轨都有 `bilidrm_uri`。样本中没有可供原引擎直接解码的完整音轨。结果仅代表这批节目。

《三年三天》两档 DASH 均为 AAC。单独请求两档初始化段的前 984 字节都得到 HTTP 403，未获得可解码样本。官方播放器请求授权时得到 HTTP 200，媒体分片请求得到 HTTP 206。这些状态码只反映各次请求结果，不能据此推断授权接口向第三方开放。

在本机 Windows 的 Electron 主界面中，[只读检测脚本](../../tests/live/me-capabilities.mjs)确认 MSE 支持 `audio/mp4; codecs="mp4a.40.2"`。Widevine 的 `cenc`、`cbcs` 和 FairPlay 的 `sinf`、`skd` 初始化配置在临时会话检测中均返回 `NotSupportedError`。Clear Key 可用，但未在公开响应中发现对应许可。脚本不创建授权会话，不下载音频分片，不输出签名地址。

要把受保护的节目送进本地音效和独占输出，还需要平台允许客户端取得解码后的 PCM。即使客户端支持某种内容保护系统，也要确认平台如何发放许可、是否允许音频处理。[Google 的 Widevine 说明](https://developers.google.com/widevine/drm/overview)描述了服务方代理如何验证授权请求。[W3C EME 第 7.4 节](https://www.w3.org/TR/encrypted-media-1/#media-element-restrictions)允许受保护的媒体数据对 Web Audio 不可用。本次未找到猫耳公开提供的第三方解码与 PCM 输出接口。

### 未加密 DASH 如何播放

[音轨解析器](../../src/services/media/meAudio.ts)优先使用可播放的直链或 HLS。若同一节目响应还提供独立的未加密 AAC 音轨，[DASH 解析器](../../src/services/media/meDash.ts)检查节目编号、收听资格、音轨标记、来源及字节范围，读取初始化段和单层 `sidx` 索引，核对总时长。遇到授权拒绝会停止请求。只允许播放，不因此开放下载。

主进程将索引转换成临时的本地播放清单。渲染进程用临时标识按需读取[分段 MP4](https://www.w3.org/TR/mse-byte-stream-format-isobmff/)，复用现有解码、均衡器、频谱与输出设备设置。带签名的媒体地址留在主进程。

[隔离测试](../../tests/e2e/me-audio-ui.mjs)使用 GStreamer 合成 587 Hz 测试音，无需加载猫耳页面。主播放器识别为 DASH，拖动后继续播放。多次测试的峰值落在测试音两侧相邻的 FFT 频点，分别约为 563 Hz 和 609 Hz。独占模式协商到 WASAPI 48 kHz、16 位。将均衡器各频段调至 −9 dB 后，送往输出端的浮点样本均方根值从约 0.00434 降至 0.00112。测试在测量后将数据置零，设备接收静音。这些结果验证合成音轨的处理流程，未验证《三年三天》能使用本地音效。

### 主播放栏如何控制受保护的音轨

1. [音轨解析器](../../src/services/media/meAudio.ts)检查来源、收听资格与可用音轨。只有当前猫耳音轨返回 `protected` 时，才进入授权播放。付费限制、网络错误以及后台预加载不会触发这一过程。
2. [主进程](../../src/main/playback/mePlayer.ts)使用未挂载到窗口的 [WebContentsView](https://www.electronjs.org/docs/latest/api/web-contents-view)，按节目编号加载官方播放页，独立内存会话禁用弹窗、下载和应用接口。原站完成授权、解密和解码。LightMusic 只传递播放控制参数，读取时间、时长和播放状态。
3. 官方播放器使用未插入文档的媒体元素。[专用预加载脚本](../../src/preload/meTransport.ts)在首次播放时绑定该元素，立即恢复标准播放方法。确认页面当前节目编号后，主播放栏接管播放、暂停、定位、音量和倍速。主进程同步进度、播放历史与队列，切歌和停止时销毁播放组件。猫耳页面结构变化可能需要更新适配。
4. 此模式走系统输出。应用不读取内容密钥或解密后的音频数据，因此本地音效、频谱、独占输出、交叉淡化和离线下载不可用。原站仍决定是否允许收听。

完成 `npm run build` 后，可运行 [`node tests/live/me-official.mjs`](../../tests/live/me-official.mjs) 复测。脚本会联网并短暂发声。离线回归使用 [`node tests/e2e/me-audio-ui.mjs`](../../tests/e2e/me-audio-ui.mjs)，覆盖播放控制、自动下一首、切歌释放和原站不可用时的提示。

同日以静音模式复测了 [984899](https://www.missevan.com/sound/player?id=984899) 和「音乐」节目搜索的一个候选。两次都收到 Chromium 媒体开始播放事件，主播放栏时钟持续前进。此模式中主播放器的频谱峰值为 0，测试单独检查官方播放组件的状态。需要授权的 8259033 保持停止状态并显示提示。

## 猫耳清单抽样（2026-12-17，接入授权播放前）

[节目解析器](../../src/services/media/meAudio.ts) 对比同一节目两档地址，校验节目编号、权限和清单。对保护指令进行增量检查，遇到受保护清单立即结束传输。保留未加密清单大小上限、分段域名限制及音频容器检查。不读取密钥，不请求受保护音轨的片段。

| 抽样类别 | 节目编号 |
| --- | --- |
| 音乐 | 3326856、984899、1032953<br>**各期去重后清单数**　1、2、2<br>**观察**　SAMPLE-AES |
| 朗读 | 144796、11326256、4010182<br>**各期去重后清单数**　2、2、2<br>**观察**　SAMPLE-AES |
| 钢琴曲 | 80180、224805、5911789<br>**各期去重后清单数**　2、2、1<br>**观察**　SAMPLE-AES |
| 白噪音 | 6733589、6733630、1310094<br>**各期去重后清单数**　2、2、2<br>**观察**　SAMPLE-AES |
| 有声书 | 13548539、11415699、1689161<br>**各期去重后清单数**　2、2、1<br>**观察**　SAMPLE-AES |

- 本次共 15 条、27 份不同档位清单。11 条的 `download=1`，其余 4 条为 0。该字段不能证明能够解码或下载完整音频。984899 在 Electron 中显示受保护提示和原站入口，播放状态为停止，时钟为零。一次切换时仍读到上一节目的最后一个峰值，因此判定播放成功要同时核对播放状态、会话、时钟和峰值。实际点击通知按钮，用测试替身核对传给浏览器的原站链接与节目编号，未打开个人浏览器。8259033 明确要求授权，另列为付费样本。
- 白噪音 1310094 时长约 8 小时。修复前两档均先触发 1 MiB 上限。修复后逐块检查跨块指令，带保护的长清单在读取开头时即停止。完整未加密清单仍做全量检查，拒绝中途切换密钥。
- 真实聚合关键词「音乐」返回网易云 19 条、猫耳 30 条、喜马拉雅失败。猫耳目录有 32 个分类，「原创音乐」前两批各 30 条，后一批新增 30 条。另抽 5 条分别测试两档播放和标准下载，4 条均为受保护，1 条无授权。
- [隔离 Electron 用例](../../tests/e2e/me-audio-ui.mjs) 使用 GStreamer 生成 107866 字节的分段 M4A，检查分片文件、同文件字节范围、拖动、直链、下载后逐字节比较、断网重播及保护分支。它验证了未加密路径，未取得可在公网上播放或下载的无保护猫耳样本。

## 如何重跑

在 Next 根目录执行，联网脚本会请求原站，结果随站点调整而变化。原始 Java 结果可用 [Java 参考程序](../../tests/reference/MediaReference.java) 的 `--indexed` 模式输入上表的 `XM.song` 和 `ME.song` 编号。

```powershell
npm run build
npm test -- tests/unit/spoken.test.ts tests/unit/me-audio.test.ts tests/unit/me-dash.test.ts tests/unit/radio-pages.test.ts
node tests/e2e/radio-ui.mjs
node tests/e2e/search-lazy.mjs
node tests/e2e/me-audio-ui.mjs
node tests/live/me-capabilities.mjs 5883161 984899 3326856 1032953 144796 11326256 4010182 80180 224805 5911789 6733589 6733630 1310094 13548539 11415699 1689161 8259033
node tests/live/me-official.mjs
node tests/e2e/public-streams.mjs ME:programSearch
node tests/live/spoken-live.mjs
node tests/live/program-live.mjs --samples
```

Windows 下可另行运行 `node tests/e2e/me-audio-ui.mjs --exclusive`。此项会短暂独占默认设备，其他应用的声音可能中断。

[播放实测](../../tests/live/spoken-live.mjs) 会检查两个公开电台、单期定位、声学峰值、拖动续播、保护和授权提示。[节目抽样](../../tests/live/program-live.mjs) 将分类计数与状态写入本机 `.scratch/runs/reports/program-check.json`。固定样本按标准档调用，只有两条候选均无可用音频且已识别保护时，才按保护结束检测。
