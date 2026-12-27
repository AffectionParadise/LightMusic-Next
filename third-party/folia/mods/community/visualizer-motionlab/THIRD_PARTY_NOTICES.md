# 第三方代码说明

## Yura.js（yurayura）

| 项 | 值 |
| --- | --- |
| 项目 | Yura.js — Make the web move |
| 版本 | yurayura 0.4.0（本模组 `yura.js` 为 dist/index.js 原样引用） |
| 来源 | https://github.com/tacyan/Yura.js |
| 许可 | MIT License（见 `LICENSE-yura.txt`） |
| 版权 | © Yura.js authors |

本模组只使用其中的 DOM 层能力：歌词编排（`kineticLyrics`）、配方表（`kineticMoods`）、文字处理（`treatments`）、
舞台（`lyricStage` / `planStage`）及其主题（`stageThemes`）、装饰（`stageDecor`）、屏幕特效（`screenFx`）、底纹（`backdrops`），
以及 3D 世界（`stageWorlds` / `createStageWorld`）。
不使用 WebGPU 粒子渲染、影片（`film`）、投影映射（`projectionMapping`）与站点动效（`yuraSite`）。

## three.js

| 项 | 值 |
| --- | --- |
| 项目 | three.js — JavaScript 3D Library |
| 版本 | r160（本模组 `three.js` 为 `three.module.min.js` 摊成全局 `THREE` 的构建产物） |
| 来源 | https://github.com/mrdoob/three.js |
| 许可 | MIT License |
| 版权 | © 2010-2024 three.js authors |

仅用于 Yura 舞台的 12 个 3D 世界（`stageWorlds`）渲染；不引入 three 的编辑器、加载器与示例资源。
