// Keep the existing scenes fixed until the upstream redistribution scope is clear.
// Both the renderer and the recursive source archive must check this boundary.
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

export function checkModInventory(root = fileURLToPath(new URL('./mods/', import.meta.url))) {
    function check(directory, allowed) {
        const pending = new Set(allowed);
        for (const item of readdirSync(join(root, directory), {withFileTypes: true})) {
            if (item.isSymbolicLink() || !pending.delete(item.name))
                throw Error('Unregistered Folium item: ' + directory + '/' + item.name);
        }
        if (pending.size) throw Error('Missing Folium item: ' + [...pending].join(', '));
    }

    check('lizi', ['LICENSE', 'THREE-LICENSE.txt', ...legacyLizi]);
    const sources = readFileSync(join(root, 'community/sources.json'));
    const additions = readFileSync(join(root, 'market.json'));
    const legacy = JSON.parse(sources);
    const market = JSON.parse(additions);
    const external = Object.keys(market).filter(id => market[id].source !== 'LightMusic');
    check('community', ['sources.json', ...Object.keys(legacy), ...external]);
    return {sources, additions, legacy, market};
}
