# 第三方许可（vendor/candy-engine.mjs）

这个模组整体按 **GNU Affero General Public License v3.0** 发布（见上一层 `LICENSE`）。
`vendor/candy-engine.mjs` 包含 Zilux2 的糖果飞行渲染代码和 Three.js；前者按 AGPL-3.0 分发，后者按 MIT 分发。

## Zilux2

来源：https://github.com/KaFuuChino2006/Zilux2 ，commit `bd7de60`（v1.3.16），AGPL-3.0，Copyright (c) 2026 KaFuuChino2006。

打包进本模组的是 `web/src/ui/candyWorld.ts`、`candyScore.ts`、`candyPrint.ts`、`candyArt.ts`、`candyDepth.ts`、
`candyDesign.ts`、`candyDrop.ts`、`candyEdition.ts`、`candyFloat.ts`、`candyGuide.ts`、`candyJewels.ts`、
`candyLayout.ts`、`candyMotion.ts`、`candyMurals.ts`、`candyPalette.ts`、`candyPhrasing.ts`、`candyRoute.ts`、
`candySky.ts`、`candySolo.ts`、`candyTheatre.ts`、`candyTunnel.ts`，以及模组为独立打包写的入口和字体替身。

相对上游的修改：

- 新增 `candyEngineEntry.ts` 作为独立入口，不经过 Zilux2 的应用外壳。
- `candyPrint.ts` 直接 import `../candyFont` 作为字体替身（字体由 Folia 传入，不读写宿主 localStorage）。
- 本模组 1.1.0 为 Folia 的「透明背景」模式修改了 `candyWorld.ts`、`candySolo.ts`、`candySky.ts`：
  alpha 通道、隐藏天空与全部场景装饰、只保留字形/糖衣外壳/译文胶囊、运行中可切换；具体见 `README.md`。
- 本模组 1.3.0 为主题色与关键词着色修改了 `candyWorld.ts`、`candyPalette.ts`、`candyPrint.ts`，并新增
  `candyFolia.ts`：配色池 ID 5 使用 Folia 主题四色，`wordColors` 按 Folia 的匹配规则逐词换色；具体见 `README.md`。
- 其余渲染模块未改。入口、字体替身、构建配置和修改过的上游源文件都在 `build/` 目录里；重建步骤见 `README.md`。

关键词色区间匹配的语义与 Folia（`folia-major` 的 `wordColoring.ts`，AGPL-3.0）一致。

Zilux2 的许可证全文与本模组的 `LICENSE` 相同（AGPL-3.0）。

## Three.js

来源：https://github.com/mrdoob/three.js ，版本 0.180.0，MIT。

```
The MIT License

Copyright © 2010-2025 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

许可证全文另见 `LICENSE-THREE.txt`。
