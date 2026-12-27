// Folium 模组只从随包清单加载。离线适配和修改过的入口见 README.md。
import {readFile, readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {checkModInventory, isLiziStage, legacyLizi} from './inventory.mjs';
import {fileURLToPath} from 'node:url';

const mods = fileURLToPath(new URL('./mods/', import.meta.url));
const community = join(mods, 'community');
const lizi = join(mods, 'lizi');
export const liziPath = lizi.replaceAll('\\', '/') + '/';
export const clients = new Map();
export const notices = new Map();

// 统一校验注册 ID 和入口，构建清单仅保留可移植的元数据。
async function register(root, id, stage, license, version) {
    const mod = JSON.parse(await readFile(join(root, 'mod.json'), 'utf8'));
    if (clients.has(id) || mod.id !== id || !stage || !mod.version || mod.client !== 'client.mjs'
        || (version && mod.version !== version)) throw new Error('Invalid Folium manifest: ' + id);
    if (!notices.has(license)) throw new Error('Missing license: ' + id);
    clients.set(id, {entry: join(root, mod.client), stage, version: mod.version, license,
        data: mod.permissions?.includes('filesystem.data') === true,
        scene: mod.permissions?.includes('visualizer.scene') === true});
}

// 社区模组按来源清单加载，不扫描无关目录。
const {sources, additions, legacy, market, reviewLizi} = checkModInventory();
notices.set('folium/sources.json', sources);
notices.set('folium/market.json', additions);
notices.set('folium/MARKET-NOTICE.md', await readFile(join(mods, 'MARKET-NOTICE.md')));
for (const [id, source] of [...Object.entries(legacy), ...Object.entries(market)]) {
    if (!/^[a-z0-9-]+$/.test(id) || !/^[a-z0-9-]+$/.test(source.stage))
        throw Error('Invalid visualizer id: ' + id);
    if (source.source === 'LightMusic' || isLiziStage(id)) continue;
    const root = join(community, id);
    for (const file of await readdir(root, {recursive: true})) {
        if (/(?:LICENSE|NOTICE|OFL)/i.test(file))
            notices.set('folium/' + id + '/' + file.replaceAll('\\', '/'), await readFile(join(root, file)));
    }
    await register(root, id, source.stage, 'folium/' + id + '/LICENSE', source.version);
}

// 52Hz 随上游快照提供，IronTime 和 LIZI 保留各自的授权文件。
const rings = join(mods, 'visualizer52hz');
notices.set('pixi-52hz.txt', await readFile(join(rings, 'vendor/PIXI-LICENSE')));
notices.set('folia.txt', await readFile(fileURLToPath(new URL('../../resources/folia/LICENSE', import.meta.url))));
await register(rings, 'visualizer52hz', 'rings', 'folia.txt');
const iron = join(mods, 'iron-time');
notices.set('iron-time.txt', await readFile(join(iron, 'LICENSE')));
await register(iron, 'iron-time', 'iron-time', 'iron-time.txt');
notices.set('lizi-mods.txt', await readFile(join(lizi, 'LICENSE')));
notices.set('lizi-three.txt', await readFile(join(lizi, 'THREE-LICENSE.txt')));
const liziSources = await readFile(join(mods, 'lizi-sources.json'));
notices.set('folium/lizi-sources.json', liziSources);
const original = JSON.parse(liziSources);
for (const id of legacyLizi) {
    const item = original[id];
    if (!item?.version || item.distribution !== 'unconfirmed' || item.licenseScope !== 'bridge')
        throw Error('Missing LIZI source or redistribution status: ' + id);
    await register(join(lizi, id), id, 'stage', 'lizi-mods.txt', item.version);
}
for (const id of reviewLizi)
    await register(join(lizi, id), id, 'stage', 'lizi-mods.txt', market[id].version);
for (const file of ['lizi-514-heavy-type/CANNON-LICENSE.txt', 'lizi-664-deep-specimen/assets/664-credits.json'])
    notices.set('folium/' + file, await readFile(join(lizi, file)));

notices.set('lightmusic.txt', await readFile(new URL('../../LICENSE', import.meta.url)));
const extensions = join(mods, 'extensions');
const extensionSources = await readFile(join(extensions, 'sources.json'));
const records = JSON.parse(extensionSources);
notices.set('folium/extensions.json', extensionSources);
export const tools = new Map();
for (const [id, record] of Object.entries(records)) {
    if (!/^[a-z0-9-]+$/.test(id) || !record.version || clients.has(id))
        throw Error('Invalid Folium extension: ' + id);
    if (record.license === 'MIT')
        notices.set('folium/' + id + '/LICENSE', await readFile(join(extensions, id, 'LICENSE')));
    if (id.startsWith('lyrics-motion-')) {
        const stage = record.role;
        if (id !== 'lyrics-motion-' + stage || !['picker', 'custom'].includes(stage)) throw Error(id);
        const entry = fileURLToPath(new URL('../../src/folia/motion/' + stage + '.mjs', import.meta.url));
        clients.set(id, {entry, stage, version: record.version, license: 'lightmusic.txt'});
    } else {
        tools.set(id, record);
    }
}
notices.set('folium/lyrics-motion/UPSTREAM-LICENSE.txt',
    await readFile(join(extensions, 'lyrics-motion-custom/UPSTREAM-LICENSE.txt')));
for (const stage of ['flow', 'poster']) {
    const id = 'lightmusic-' + stage;
    const entry = fileURLToPath(new URL('../../src/folia/motion/' + stage + '.mjs', import.meta.url));
    clients.set(id, {entry, stage, version: market[id].version, license: 'lightmusic.txt'});
}

// Catch a missing folder or a stale menu entry before publishing a broken lazy import.
const {styles} = JSON.parse(await readFile(new URL('../../src/shared/catalog.json', import.meta.url)));
const modes = new Set(styles.filter(s => s.id.startsWith('mod:')).map(s => s.id));
for (const [id, source] of Object.entries(market)) {
    if (clients.get(id)?.stage !== source.stage || clients.get(id)?.version !== source.version)
        throw Error('Missing or outdated market stage: ' + id);
}
for (const [id, {stage}] of clients) {
    if (!modes.delete('mod:' + id + ':' + stage)) throw Error('Missing lyric style: ' + id);
}
if (modes.size) throw Error('Unregistered lyric styles: ' + [...modes].join(', '));

const catalog = Array.from(clients, ([id, {stage, version, license}]) => [id, {stage, version, license}]);
notices.set('folium/catalog.json', JSON.stringify(Object.fromEntries(catalog), null, 2));

export function adaptVisualizer(path, code) {
    if (path.endsWith('/huayu/vendor/huayu-engine.mjs')) {
        // The canvas paints one line and handles Enter itself. Keep IME,
        // caret and selection support without a native textarea resize grip.
        const input = 'const input = document.createElement("textarea");';
        if (!code.includes(input)) throw Error('Unknown Huayu composer');
        return code.replace(input, 'const input = document.createElement("input");')
            .replace('input.rows = 1;', 'input.type = "text";')
            .replace('if (event.key === "Enter" && !event.shiftKey)',
                'if (event.key === "Enter" && !event.isComposing && !event.shiftKey)');
    }
    if (path.endsWith('/huayu/client.mjs')) {
        code = code.replace('.huayu-input{position:absolute;',
            '.huayu-input:focus-visible{outline:2px solid var(--folia-accent, Highlight);outline-offset:2px}\n' +
            '.huayu-host .lyrics-stage.is-huayu .huayu-input{appearance:none;position:absolute;');
    }
    // The chat layout draws dark ink on a light cover. Its transparent preset
    // otherwise loses contrast over a dark player background.
    if (path.endsWith('/huayu/settings.mjs')) {
        return code.replace("bgMode: 'off',", "bgMode: 'cover',")
            .replace("boolField('transparentBackground', TOGGLES.transparentBackground, true)",
                "boolField('transparentBackground', TOGGLES.transparentBackground, false)");
    }
    // Let the common inspector render the original schemas with LightMusic controls.
    if (path.endsWith('/client.mjs') && code.includes('settingsPanel: mountSettingsPanel,')) {
        return code.replace("import { mountSettingsPanel } from './panel.mjs';", '')
            .replace('settingsPanel: mountSettingsPanel,', '');
    }
    // Folium 1.x 的旧时钟和订阅方法在导出环境中没有兼容别名。
    if (/\/(miside-drop|cinerama|sweet-lyrics)\/client\.mjs$/.test(path)) {
        return code.replaceAll("ctx.currentTime.on('change', ", 'ctx.onLyricTime(')
            .replaceAll("typeof ctx.currentTime.on", "typeof ctx.onLyricTime")
            .replaceAll('ctx.currentTime', 'ctx.lyricTime')
            .replaceAll('ctx.subscribe(', 'ctx.onChange(');
    }
    if (path.endsWith('/zichao/skin.mjs')) {
        return code.replace('let.slotLive ? (state.line.upcoming.out',
            'let.slotLive && !isNull(state.line.upcoming) ? (state.line.upcoming.out');
    }
    if (path.endsWith('/visualizer-prompt/client.mjs')) {
        // 正常播放时限流，暂停、恢复和拖动进度时立即转发最终时钟。
        code = code.replace('let lastPush = 0;', 'let lastPush = 0, lastTime = -1;')
            .replace('if (now - lastPush < 100) return;',
                'if (!ctx.isPaused() && now - lastPush < 100 && Math.abs(t - lastTime) < 0.2) return; lastTime = t;')
            .replace('ctx.onChange(() => {', 'ctx.onChange(() => { lastPush = 0; time(ctx.lyricTime.get());');
        code = code.replace(/const STAGE_BASE = .*?;/, "const STAGE_BASE = 'about:blank';")
            .replace(/const FONT_CSS = [\s\S]*?const FONT_JS =/, "const FONT_CSS = '';\nconst FONT_JS =")
            .replace("'allow-scripts allow-same-origin'", "'allow-scripts'")
            .replace('frame.srcdoc = withBase(stageHtml);', () =>
                `frame.srcdoc = withBase(stageHtml.replace('<script src="./stage.js"></script>', () =>
                    '<script>' + stageCode.replace(/<\\/script/gi, '<\\\\/script') + '</script>'));`);
        return "import stageCode from './stage/stage.js?raw';\n" + code;
    }
    if (path.endsWith('/visualizer-kinetic/client.mjs')) {
        code = code.replace(/import \{\s*mountEditorOverlay\s*\} from '\.\/editorPage\.mjs';/,
            "const mountEditorOverlay = () => {};")
            .replace(/const JIZURA_BASE = .*?;/, "const JIZURA_BASE = 'about:blank';")
            .replace(/enginePromise \?\?= fetch\([\s\S]*?\.then\(\(code\)/,
                "enginePromise ??= Promise.resolve(engineCodeSource).then((code)")
            .replace('return installOmakaseChip(folium);', 'return () => {};');
        return "import engineCodeSource from './jizura/jizura.engine.js?raw';\n" + code;
    }
    return code;
}
