// 把 Zilux2 的失真频道静态资源（stage.bin 与 6 张贴图）内嵌成 data URL 模块。
// 用法：node tools/make-signal-assets.mjs [源目录] [输出文件]
// 源目录默认是 ck/Zilux2/web/public/signal-v5；它不随模组分发，生成物
// src/signalAssets.js 会打进 vendor/signal-engine.mjs，运行时不再请求网络或相对路径。
import { createHash } from 'node:crypto';
import { readFile, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const source = path.resolve(process.argv[2] ?? path.join(here, '..', '..', '..', '..', 'Zilux2', 'web', 'public', 'signal-v5'));
const output = path.resolve(process.argv[3] ?? path.join(here, '..', 'src', 'signalAssets.js'));
const manifestPath = path.resolve(process.argv[4] ?? path.join(here, '..', '..', 'asset-manifest.json'));

const textures = ['AvatarPlatform-D', 'AvatarPlatform-M', 'AvatarPlatform-N', 'TV-D', 'TV-M', 'TV-N'];
// Folia 版先用 tools/optimize-stage.py 把 GLB 内嵌 PNG 重编码为 1024px JPEG（约 6.6 MB），
// 以满足模组市场 16 MB 源码上限；不再要求上游原始 stage.bin 的 10 MB 下限。
const required = { 'stage.bin': 5 * 1024 * 1024 };
for (const name of textures) required[`${name}.png`] = 100 * 1024;

const manifest = [];
let total = 0;
for (const [name, minBytes] of Object.entries(required)) {
    const file = path.join(source, name);
    let info;
    try {
        info = await stat(file);
    } catch {
        throw new Error(`缺少失真频道资源 ${file}（Zilux2 web/public/signal-v5）`);
    }
    if (!info.isFile() || info.size < minBytes) throw new Error(`${name}: ${info.size} 字节，应至少 ${minBytes}`);
    const bytes = await readFile(file);
    manifest.push({
        name,
        bytes: bytes.length,
        sha256: createHash('sha256').update(bytes).digest('hex'),
        embeddedBytes: Buffer.byteLength(bytes.toString('base64'), 'ascii'),
    });
    total += bytes.length;
}

const url = (name, mime) => {
    const file = path.join(source, name);
    return readFile(file).then((bytes) => `data:${mime};base64,${bytes.toString('base64')}`);
};

const stageUrl = await url('stage.bin', 'application/octet-stream');
const textureUrls = {};
for (const name of textures) textureUrls[name] = await url(`${name}.png`, 'image/png');

const lines = [];
lines.push('// 本文件由 web/tools/make-signal-assets.mjs 生成，请勿手改。');
lines.push('// 资源来自 Zilux2 v1.3.18 的 web/public/signal-v5/（AGPL-3.0）；GLB 内嵌贴图重编码以适配 Folia 模组市场体积上限，生成后随引擎内嵌，运行时无额外请求。');
lines.push('export const signalAssets = {');
lines.push(`  source: ${JSON.stringify('Zilux2 v1.3.18 web/public/signal-v5 (Folia size-optimized GLB)')},`);
lines.push(`  stageUrl: ${JSON.stringify(stageUrl)},`);
lines.push('  textures: {');
for (const name of textures) lines.push(`    ${JSON.stringify(name)}: ${JSON.stringify(textureUrls[name])},`);
lines.push('  },');
lines.push('};');
lines.push('');
lines.push('export const signalAssetDigest = ' + JSON.stringify(Object.fromEntries(manifest.map((m) => [m.name, m.sha256])), null, 2) + ';');
lines.push('');
await writeFile(output, lines.join('\n'), 'utf8');

const summary = {
    source: 'Zilux2 v1.3.18 web/public/signal-v5 (Folia size-optimized GLB)',
    generatedAt: new Date().toISOString(),
    totalSourceBytes: total,
    embeddedModuleBytes: (await stat(output)).size,
    files: manifest,
};
await writeFile(manifestPath, JSON.stringify(summary, null, 2) + '\n', 'utf8');
console.log(`[signal-assets] wrote ${path.relative(process.cwd(), output)} (${summary.embeddedModuleBytes} bytes)`);
console.log(`[signal-assets] source total ${total} bytes; manifest -> ${manifestPath}`);
