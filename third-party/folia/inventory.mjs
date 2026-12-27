// Keep the original scenes separate from the additional imports. Only explicitly
// listed directories may enter the renderer or the recursive source archive.
import {readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

export const legacyLizi = [
    'lizi-001-particles', 'lizi-002-starfield', 'lizi-010-embers', 'lizi-031-cube',
    'lizi-067-etch', 'lizi-083-frost', 'lizi-099-bioluma', 'lizi-510-blockwall',
    'lizi-542-thunderhead', 'lizi-552-rainpavilion', 'lizi-559-highway', 'lizi-561-popart',
    'lizi-563-arcade', 'lizi-582-tunnel', 'lizi-604-noir', 'lizi-614-portal',
    'lizi-617-underwater', 'lizi-621-overpass', 'lizi-628-paperflash', 'lizi-629-motionpath',
    'lizi-631-startrack'
];

export const isLiziStage = id => /^lizi-\d+-/.test(id);

export function checkModInventory(root = fileURLToPath(new URL('./mods/', import.meta.url))) {
    function check(directory, allowed) {
        const pending = new Set(allowed);
        for (const item of readdirSync(join(root, directory), {withFileTypes: true})) {
            if (item.isSymbolicLink() || !pending.delete(item.name))
                throw Error('Unregistered Folium item: ' + directory + '/' + item.name);
        }
        if (pending.size) throw Error('Missing Folium item: ' + [...pending].join(', '));
    }

    const sources = readFileSync(join(root, 'community/sources.json'));
    const additions = readFileSync(join(root, 'market.json'));
    const legacy = JSON.parse(sources);
    const market = JSON.parse(additions);
    const reviewLizi = Object.keys(market).filter(isLiziStage);
    for (const id of [...reviewLizi, 'signal-channel']) {
        const entry = market[id];
        if (entry?.distribution !== 'unconfirmed' || entry.licenseScope !== (isLiziStage(id) ? 'bridge' : 'engine'))
            throw Error('Missing redistribution status: ' + id);
    }
    check('lizi', ['LICENSE', 'THREE-LICENSE.txt', 'shared', ...legacyLizi, ...reviewLizi]);
    check('lizi/shared', ['bridge.mjs']);
    const external = Object.keys(market).filter(id => !isLiziStage(id) && market[id].source !== 'LightMusic');
    check('community', ['sources.json', ...Object.keys(legacy), ...external]);
    check('extensions', ['sources.json', 'k3panel', 'antialias-ssaa-msaa', 'bpm-style-director',
        'lyrics-motion-custom', 'random-pool-plus']);
    check('extensions/k3panel', ['mod.json', 'client.mjs']);
    check('extensions/lyrics-motion-custom', ['UPSTREAM-LICENSE.txt']);
    check('extensions/bpm-style-director', ['LICENSE', 'estimator.mjs', 'estimator.d.mts']);
    for (const id of ['random-pool-plus', 'antialias-ssaa-msaa'])
        check('extensions/' + id, ['LICENSE']);
    return {sources, additions, legacy, market, reviewLizi};
}
