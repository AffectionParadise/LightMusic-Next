// 只给能交接本机会话的玻璃视窗异步换图。上游缩略图转换和来源校验仍由父文档负责，
// 不把曲库标识或原始封面地址发给子文档。歌词、时钟和频谱无需等待图片加载。
export function adaptGlassCover(code, replace) {
    code = replace(code, 'let coverDataResolved = config.coverData !== true;',
        'let coverDataResolved = config.coverData !== true || !!ctx.readLiziCover;');
    code = replace(code, 'if (config.coverData === true) {', 'if (config.coverData === true && !ctx.readLiziCover) {');
    code = replace(code, 'const next = recompute();', `const next = recompute();
                if (state.started && ctx.readLiziCover && ctx.readLiziSong() === content) refreshCover(true);`);
    const begin = 'const initialize = (next = ctx.readLiziSong?.() ?? ctx, seconds) => {';
    return replace(code, begin, `let coverRevision = 0, currentCover = '';
            function refreshCover(clear) {
                const source = ctx.readLiziCover();
                if (source === currentCover) return;
                const revision = ++coverRevision;
                currentCover = source;
                state.coverData = '';
                if (clear) send('lm-cover', { id: content.songKey, cover: '' });
                if (!source) return;
                readCoverDataUrl(source).then(data => {
                    if (disposed || revision !== coverRevision || !data || !/^data:image\\//i.test(data)) return;
                    state.coverData = data;
                    if (ctx.readLiziSong() === content && ctx.readLiziCover() === source)
                        send('lm-cover', { id: content.songKey, cover: data });
                }).catch(() => { /* 读取失败时保留舞台内置封面。 */ });
            }
            ${begin}
                if (ctx.readLiziCover) refreshCover(false);`);
}

// 保留场景、几何体和常驻的备用纹理。前后切回相同图片时，不能只用网址识别旧回调。
export function adaptGlassStage(html, replace) {
    html = replace(html, 'function updateCover(url){', `var glassSong, textureRevision = 0;
function updateCover(url){`);
    html = replace(html, '  if (!pendingCover){', `  if (pendingCover === coverUrlSeen) return;
  var request = ++textureRevision;
  var previous = coverMat.map;
  coverMat.map = fallbackTex;
  if (previous && previous !== fallbackTex) previous.dispose();
  if (!pendingCover){`);
    html = replace(html, '  if (pendingCover === coverUrlSeen) return;\n  coverUrlSeen = pendingCover;',
        '  coverUrlSeen = pendingCover;');
    html = replace(html, 'loader.load(pendingCover, function(tex){', `loader.load(pendingCover, function(tex){
      if (request !== textureRevision){ tex.dispose(); return; }`);
    html = replace(html, '}, undefined, function(){ /* keep procedural fallback */ });', `}, undefined, function(){
      if (request === textureRevision) coverUrlSeen = "";
    });`);
    html = replace(html, '      initSeen = true;', `      var songId = p.song && p.song.id;
      if (songId !== glassSong){
        glassSong = songId;
        live.bass = live.mid = live.treble = live.level = live.bpm = 0;
        live.spectrum = null;
        spectrumSmooth.fill(0);
        beatPulse = beatFlash = sweepCursor = camPush = 0;
        for (var panel of panels) panel.energy = 0;
      }
      initSeen = true;`);
    return replace(html, '    } else if (d.type === "tick"){', `    } else if (d.type === "lm-cover"){
      if (ev.source === parent && p.id === glassSong && (p.cover === "" || /^data:image\\//i.test(p.cover))) updateCover(p.cover);
    } else if (d.type === "tick"){`);
}
