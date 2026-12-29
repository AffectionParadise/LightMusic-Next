# 哔哩哔哩登录后 API 接入与验证

2026-12-24 · LightMusic 工作区 · Windows · Node.js 26

本报告记录登录后账户 API 的接入范围、验证证据和平台限制。账号写入类动作只做离线契约验证，真实账号复测保持只读。

## 接入范围

| 能力 | 主接口 | 轻音入口 |
| --- | --- | --- |
| 首页个性化推荐 | `api.bilibili.com/x/web-interface/wbi/index/top/feed/rcmd` | 哔哩哔哩账户页 → 推荐 → 首页推荐视频 |
| 关注动态 | `api.bilibili.com/x/polymer/web-dynamic/v1/feed/all` | 推荐 → 关注动态 |
| 最近更新 | `api.bilibili.com/x/polymer/web-dynamic/v1/portal` | 推荐 → 最近更新 |
| 关注直播 | `api.vc.bilibili.com/dynamic_svr/v1/dynamic_svr/w_live_users` | 推荐 → 关注直播 |
| 我的收藏夹 | `api.bilibili.com/x/v3/fav/folder/created/list-all` | 收藏 → 我的收藏夹 |
| 收藏的收藏夹 | `api.bilibili.com/x/v3/fav/folder/collected/list` | 收藏 → 收藏的收藏夹 |
| 音频收藏夹 | `www.bilibili.com/audio/music-service-c/web/collections/list` | 收藏 → 音频收藏夹 |
| 音频收藏同步 | `collections/songs-coll`、`medialist/gateway/coll/resource/deal` | 播放器收藏状态与同步预览 |
| 音频详情解析 | `audio/music-service-c/web/song/info` | 收藏同步、个人音频列表和播放解析 |
| 账号统计 | `api.bilibili.com/x/web-interface/nav/stat`、`vip/web/user/info` | 我的 → 账号统计 |
| 评论读取 | `api.bilibili.com/x/v2/reply/main` | 视频详情 → 评论 |
| 评论互动 | `api.bilibili.com/x/v2/reply/action`、`reply/add`、`reply/del` | 评论面板的点赞、发布、回复和删除 |
| Cookie 会话续期 | 官方 Cookie refresh / confirm refresh 流程 | 账户页 → 登录状态 → 续期登录 |

账户会话新增 refresh token 的安全保存和恢复，刷新后替换旧 token。B 站请求统一复用账户 Cookie、Referer 和主进程允许域名校验，动态直播域名 `api.vc.bilibili.com` 已加入白名单。

## 实测结果

| 场景 | 结果 |
| --- | --- |
| 已登录身份和头像 | 通过，账户页显示平台图标、头像、昵称和验证时间 |
| 首页个性化推荐 | 通过，真实账号加载 48 个视频 |
| 关注动态 | 通过，真实账号加载 39 项动态歌曲/视频行 |
| 最近更新 | 通过，真实账号加载 8 个关注对象 |
| 关注直播 | 通过，真实账号加载 1 个直播对象 |
| 收藏夹读取 | 通过，真实账号加载 14 个自有收藏夹，收藏的收藏夹和音频收藏夹空结果状态正确 |
| 评论详情入口 | 通过，可从视频详情打开评论入口，读取契约由带登录态的账户传输覆盖 |
| 会话续期 | 重新扫码后通过，账户页验证时间由 22:50:38 推进到 22:51:24 以后，续期结果回写到登录状态 |
| 评论点赞、取消、发布、回复、删除 | 离线契约通过，未对真实账号写入 |
| 收藏喜欢、取消喜欢 | 离线契约通过，未对真实账号写入 |

真实账号复测期间没有发布评论、点赞评论或修改收藏。本轮按授权清除了本机哔哩哔哩会话并重新扫码，测试结束后保留新会话，没有替用户退出平台账号。平台拒绝续期时不会清除本地登录信息，用户可重新验证或在平台会话失效后重新扫码。

## 第二轮真实复测

本轮先退出本机账号，再通过官方二维码重新登录。新会话显示用户“来自大山深处的Doge”，登录后保存了可验证的 `refresh_token`。从“登录状态”菜单执行续期后，账户页的验证时间从 22:50:38 更新到 22:51:24，随后继续保持更新，说明 Cookie refresh、confirm refresh 和本地凭据替换均已完成。之前旧会话显示的“平台未允许续期”来自缺少续期凭据，现已单独映射为 `renewMissingToken`。如果平台在具体阶段拒绝请求，应用会显示 `renewInfoRejected`、`renewChallengeRejected`、`renewRefreshRejected`、`renewTokenMissingAfterRefresh` 或 `renewConfirmRejected`，并指向重新扫码路径。

- 视频详情评论读取：选择带 2,514 条评论的视频，详情统计和评论入口均显示正确。打开评论后显示“评论暂时无法加载”，点击“重试”后仍保持该错误状态，未将失败伪装为空列表。未发布、点赞或删除评论。
- 收藏夹读取：加载 14 个自有收藏夹。收藏同步预览显示已匹配、可导入、可添加、暂缺详情均为 0，并保留“仅新增，不删除”说明。本轮未写入云端收藏。
- 个性化推荐：真实会话加载 48 个视频，推荐卡片包含封面、时长、播放量、标题、作者、更多操作和视频详情入口。
- 用户目录：用户、视频和收藏夹卡片均沿用已有目录的头像、标题、副信息、播放全部/加入队列和更多操作布局。此前真实会话的我的关注加载 60 人。
- 续期反馈：新会话续期成功后立即回显新的验证时间。退出本机账号、重新扫码、登录状态菜单和账户页状态互相同步。

## UI 交互

- 账户页按推荐、收藏、记录、我的分为一级分段控制器，登录后业务在账户页内展示。
- 推荐和收藏分类使用二级分段控制器，加载数量、缺失数量和空状态均有明确反馈。
- 视频详情提供播放、加入队列、评论、下载和重新读取入口，评论功能使用统一账户权限提示。
- 续期失败显示平台原因和恢复路径，避免把“当前会话仍有效”误判为退出。

## 自动化证据

```text
npm run typecheck
npm run lint
npm run test:source-modules
npx vitest run --config vitest.config.ts tests/unit/bilibili-account.test.ts tests/unit/comment-pages.test.ts tests/unit/source-accounts.test.ts --pool=threads --maxWorkers=1
npm run build
node scripts/check-docs.mjs
git diff --check
```

结果为类型检查、Lint、构建和文档检查通过，定向账户、评论和来源账户测试共 170 项通过，工作区差异检查通过。新增用例覆盖推荐和动态映射、收藏同步、BV 评论操作、账号统计、四种评论写入动作、Cookie 续期 token 替换及缺少 refresh token 的独立错误反馈。

## 参考资料

- [Bilibili API Collect · Cookie refresh](https://github.com/pskdje/bilibili-API-collect/blob/main/docs/login/cookie_refresh.md)
- [Bilibili API Collect · Dynamic content](https://github.com/bilibili-plugins/bilibili-api-collect/blob/master/docs/dynamic/content.md)
- [Bilibili Open Platform](https://open.bilibili.com/doc/)
