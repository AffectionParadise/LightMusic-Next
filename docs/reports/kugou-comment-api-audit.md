# 酷狗评论 API 实体排查与接入

2026-12-24 · LightMusic 工作区 · MakcRe/KuGouMusicApi 对照

## 上游结论

上游仓库的[功能说明](https://github.com/MakcRe/KuGouMusicApi/blob/main/README.md)和 [`module` 目录](https://github.com/MakcRe/KuGouMusicApi/tree/main/module)列出的评论实体只有歌曲、专辑和歌单。对应模块分别是 [`comment_music.js`](https://github.com/MakcRe/KuGouMusicApi/blob/main/module/comment_music.js)、[`comment_album.js`](https://github.com/MakcRe/KuGouMusicApi/blob/main/module/comment_album.js) 和 [`comment_playlist.js`](https://github.com/MakcRe/KuGouMusicApi/blob/main/module/comment_playlist.js)。目录中没有 `comment_mv.js`、`comment_artist.js`、`comment_radio.js` 或 `comment_rank.js`，因此没有可靠的上游依据为这些实体拼接评论请求。

同一评论模块组还提供评论数量、楼中楼、歌曲分类和歌曲热词入口。楼中楼模块明确支持歌曲、专辑和歌单资源，歌曲分类和热词仍然是歌曲专用筛选接口。评论数量接口支持歌曲 `hash` 或集合 `special_id` 查询，但实体评论列表已经返回 `count`，无需为每一页额外发起请求。

## 轻音接入范围

| 实体 | 列表读取 | 热词与分类 | 楼中楼 | 登录后写入 |
| --- | --- | --- | --- | --- |
| 歌曲 | `mcomment/v1/cmtlist`，匿名回退 `r/v1/rank/newest` / `topliked` | 已接入 | 已接入 | 发布、回复、删除 |
| 专辑 | `m.comment.service/v1/cmtlist` | 已接入 | 已接入 | 发布、回复、删除 |
| 歌单 | `m.comment.service/v1/cmtlist`，自动解析集合 ID | 已接入 | 已接入 | 发布、回复、删除 |

实现沿用统一评论模型和 `comments` 目录入口。专辑、歌单列表请求继续携带 `show_classify=1` 与 `show_hotword_list=1`，现在会消费返回的 `classify_list` 和 `hot_word_list`，在评论面板显示分类和热词。登录列表读取复用账号会话和来源校验，写入前重新读取评论并校验资源、评论作者与评论池，避免把外部评论 ID 当成歌曲或集合 ID。

## 明确未接入的接口

- `comment_count.js` 只提供数量查询。列表响应已有可信 `count` 时不重复请求，避免每次翻页增加一次网络调用。
- `comment_music_classify.js` 与 `comment_music_hotword.js` 只针对歌曲筛选。当前界面展示上游返回的筛选元数据，但没有把筛选词伪装成新的实体评论页。
- 官方 `module` 目录没有 MV、歌手、电台、榜单评论模块。轻音不会用歌曲评论接口猜测这些实体的 ID 或请求格式。

## 验证

```text
npm run typecheck
npm run lint
npx vitest run --config vitest.config.ts --pool=threads --maxWorkers=1 --no-file-parallelism tests/unit/comment-pages.test.ts tests/unit/kugou.test.ts tests/unit/kugou-account.test.ts
```

定向评论、酷狗目录和酷狗账号测试通过。新增用例验证专辑和歌单返回的热词、分类、评论列表及 `childrenid` 绑定。未进行真实账号写入，联网平台的评论数量、内容和权限仍以请求时返回为准。
