import { javaRoot } from '../../scripts/java-root.mjs'
import { createServer } from 'vite'
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve, delimiter } from 'node:path'
import assert from 'node:assert/strict'
const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
const dir = mkdtempSync(join(tmpdir(), '轻音 兼容-'))
try {
  const { backup, decode } = await server.ssrLoadModule('/src/core/legacy.ts')
  const { writeTheme, readTheme } = await server.ssrLoadModule('/src/core/theme.ts')
  const catalog = JSON.parse(readFileSync('src/shared/catalog.json', 'utf8'))
  const t = catalog.themes.find((a) => a.image)
  writeFileSync(
    join(dir, 'input.lmt'),
    writeTheme(t, readFileSync(join('resources/theme/images', t.image)))
  )
  const { defaults } = await server.ssrLoadModule('/src/shared/model.ts')
  const changed = {
    transition: 'crossfade',
    crossfadeSeconds: 8,
    fadeStop: true,
    preload: true,
    bufferMiB: 11,
    bufferSeconds: 6,
    diskCache: false,
    pageSize: 25,
    commentPageSize: 15
  }
  const remote = { id: '10000000000000001', name: '海岸', artist: '测试', source: 0, duration: 182 }
  writeFileSync(
    join(dir, 'input.json'),
    backup(
      [{ kind: 'collection', id: 'liked', title: '测试', ids: ['a', 'a'] }],
      { a: { remote } },
      {},
      [],
      { ...defaults, ...changed }
    )
  )
  writeFileSync(
    join(dir, 'ReadBack.java'),
    `
 import java.nio.file.*;
 import com.alibaba.fastjson2.JSONObject;
 import net.doge.ui.theme.resource.ThemeRepository;
 import net.doge.config.LibraryConfig;
 import net.doge.config.PlaybackConfig;
 import net.doge.config.BehaviorConfig;
 class ReadBack {
 public static void main(String[] args) throws Exception {
 var raw=JSONObject.parseObject(Files.readString(Path.of("input.json")));
 var lists=LibraryConfig.playlists(raw,false,local->{});
 if(lists.size()!=1||lists.get(0).getTracks().size()!=2)throw new Exception("playlist or track count");
 var out=new JSONObject();
 LibraryConfig.savePlaylists(out,false,lists);
 var playback=PlaybackConfig.read(raw);
 var behavior=BehaviorConfig.read(raw);
 if(!playback.preferences.transition.name().equals("CROSSFADE")||playback.preferences.fadeSeconds!=8||
    !playback.preferences.fadeStop||!playback.preferences.preload)throw new Exception("transition");
 if(playback.network.bufferMiB!=11||playback.network.bufferSeconds!=6||playback.network.diskCache)
    throw new Exception("network buffers");
 if(behavior.pageSize!=25||behavior.comments!=15)throw new Exception("page size");
 playback.write(out);
 behavior.write(out);
 Files.writeString(Path.of("output.json"),out.toJSONString());
 var theme=ThemeRepository.importTheme(Path.of("input.lmt"));
 ThemeRepository.exportTheme(theme,Path.of("output.lmt"));
 System.exit(0);
 }
 }`
  )
  const cp = ['classes', 'runtime-lib/*']
    .map((file) => resolve(javaRoot(), 'target', file))
    .join(delimiter)
  execFileSync(process.env.LM_JAVA || 'java', ['-Djava.awt.headless=true', '-cp', cp, 'ReadBack.java'], {
    cwd: dir,
    windowsHide: true,
    timeout: 30000,
    stdio: 'inherit'
  })
  const result = decode(readFileSync(join(dir, 'output.json')), false)
  for (const [key, value] of Object.entries(changed)) assert.equal(result.prefs[key], value, key)
  assert.equal(result.lists[0].ids.length, 2)
  assert.equal(result.tracks[result.lists[0].ids[0]].remote.id, remote.id)
  const { theme, image } = readTheme(readFileSync(join(dir, 'output.lmt')), 'new')
  assert.equal(theme.zh, t.zh)
  assert.ok(image.length)
  console.log(
    'PASS Electron → Java LibraryConfig + PlaybackConfig + BehaviorConfig + ThemeRepository → Electron'
  )
} finally {
  await server.close()
}
