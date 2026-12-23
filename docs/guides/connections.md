# 连接与集成

在 **设置 → 连接与集成** 中选择直播输出、歌词接口、舞台输入、音乐服务或同步与动态。也可以搜索 OBS、PlayerCap、Navidrome 或 Discord。选项以随项目提供的 [Folia 0.8.4](../../third-party/folia/README.md) 桌面版为参考。

## 直播输出

1. 启用 **OBS 浏览器源**，确认显示「已就绪」。点击「打开实时预览」可以在独立窗口检查实际画面。预览也计为一个客户端。
2. 点击「复制地址」。在同一台电脑的 OBS 中添加浏览器来源，关闭「本地文件」并粘贴完整地址。请勿公开含令牌的链接。
3. 单行歌词可从 1920 × 320 开始。选择「当前与下一行」时建议增加高度。选择 Folia 时建议 1920 × 1080，样式和调节参数跟随播放页。普通样式或缺少时间轴时回退到单行。
4. 按需设置透明背景、暂停隐藏、文字颜色、翻译或罗马音。普通布局支持 18 至 144 像素字号、对齐和曲目信息。画面比伴奏快时将补偿延迟调为正值，范围为 ±5000 毫秒，只影响直播画面。

开启「直播时保持主窗口动画」可以在有客户端时临时关闭后台节流，最后一个客户端断开后恢复。此选项默认关闭。

直播仅输出画面。音频请在直播软件中独立选择。Folia 在浏览器来源内独立绘制，主窗口无需停留在播放页。不会向浏览器发送音频文件、封面地址或本机字体路径，依赖封面的特效与播放器可能有差异。外部输入没有音频频谱。

## 本机接口

三个服务默认关闭，只监听 `127.0.0.1`。端口可选 1024 至 65535。数字框按 Enter 或移开焦点生效。端口占用时可修改端口，或在释放后点击重试。关闭服务会停止监听。重置访问令牌会立即使旧的 OBS 地址或 Stage 令牌失效。

| 服务 | 默认地址 | 访问方式 |
| --- | --- | --- |
| OBS | `http://127.0.0.1:32110/obs` | 使用「复制地址」得到含令牌的完整链接 |
| 歌词接口 | `GET http://127.0.0.1:32109/v1/lyric` | 本机程序可免令牌读取。拒绝其他网页来源的请求 |
| Stage API | `http://127.0.0.1:32111` | 每次请求携带 `Authorization: Bearer <令牌>` |

歌词接口在没有歌词时返回 JSON `null`。有歌词时返回曲名、歌手、`offset`、`clipStartMs`、`wordByWord` 和 `lines`。行和字的起止时间以秒计，偏移以毫秒计，正值为延后。可独立关闭逐字时间与翻译、罗马音输出。

## 外部舞台

输入只影响直播输出和歌词接口。清空后恢复本机歌词，不会中断当前歌曲或更改队列。

- **Stage API** 支持歌词和时钟推送。可使用 `GET /stage/health` 和 `GET /stage/status` 检查状态。向 `POST /stage/lyrics` 发送 UTF-8 JSON，单次不超过 1 MiB。
- **Now Playing** 默认连接本机 9863 端口的 `/api/ws/lyric`，接收歌曲、歌词、进度与暂停消息。
- **PlayerCap** 默认连接本机 8765 端口，自动读取支持的播放器列表。可跟随默认播放器或指定一个播放器。选择 `play_time` 使用修正后的时间，选择 `timestamp` 使用原始时间。开启「保留最后的歌词」后，清空或断开时保持当前行。两个 WebSocket 来源断开后均会自动重连。

Stage API 示例使用本地 LRC 文本，时间单位为毫秒。

```json
{
  "title": "晚风",
  "artist": "示例乐队",
  "durationMs": 90000,
  "positionMs": 1200,
  "paused": false,
  "lyricSource": {
    "type": "local",
    "lrcContent": "[00:00.00]沿着河岸走\n[00:03.00]等待风起"
  }
}
```

推送 AMLL 时，将歌词内容作为字符串传给 `lyricSource.textContent`。使用 `lyricSource.formatHint` 指定 `amll`、`ttml` 或 `json`。也可指定 `lqe`、`lyl`、`lys`、`alrc`、`eslrc`、`elrc` 或 `spl`。AMLL 的逐字时间使用绝对毫秒数，外部歌词时钟独立于播放队列。

后续用 `POST /stage/lyrics/clock` 提交 `{"positionMs":3800,"paused":true}` 即可暂停或定位。发送 `DELETE /stage/state` 清空。仅实现歌词推送相关接口，不接受音频上传、文件路径或远程播放控制。

## 音乐服务与同步

- **Navidrome** 使用自己的服务器、用户名和密码连接。通过 [Subsonic API](https://www.subsonic.org/pages/api.jsp) 搜索歌曲，每次最多展示 24 条。点击「导入」会将获准下载的音频保存到资料目录中的 `home-library` 并加入本地音乐。断开或忘记账号会保留已导入的音频。
- **家庭媒体库** 通过「管理」进入，选择 Jellyfin、Emby、Plex、Subsonic / Navidrome、OpenSubsonic 或 WebDAV。填写可信的 HTTPS 地址和本人凭证，连接后可搜索、浏览并将获权音频保存到本地。WebDAV 按当前文件夹搜索。设备遥控限 Jellyfin 和 Emby。勾选记住后可手动重连，选择「清除保存的凭证」可删除记录。参见[协议、权限与兼容清单](../architecture/account-media.md)和[实测范围](../reports/account-media-verification.md)。
- **Folia 同步服务器** 使用兼容的 `/health` 和 `/settings` 接口。点击上传或应用并确认后，同步双方支持的动效、缩放、不透明度和翻译开关。上传会先读取服务器设置并保留其他视觉字段。不会上传本地曲库、歌词或账号。主题包和整库同步不在此接口的范围内。
- **Discord Rich Presence** 需运行桌面客户端，并提供自己的 Discord 应用 ID。通过[本机 RPC](https://docs.discord.com/developers/topics/rpc)发送当前曲名，可选附带歌手、专辑和已播时间。暂停时清除状态。不需要 Discord 用户令牌。只有在希望向其他人分享听歌动态时才启用。

连接设置立即保存，独立于曲库备份。端口、显示偏好、Discord 应用 ID 和本机访问令牌在资料目录的 `connections.json` 中，请勿共享此文件。关闭监听会保留端口与令牌，泄露后应重置。Navidrome 和同步服务接受 HTTPS 地址或本机 HTTP 地址，默认退出即断开。选择记住连接会使用系统密钥库加密登录资料，保存在 `integration-navidrome.bin` 或 `integration-sync.bin`。重启后需手动重连。在相应服务下选择「忘记已保存的连接」可删除保存的登录资料。
