// 只改已核对过主循环和消息格式的舞台。普通回调仍是唯一的动画循环，补绘只进入绘制函数一次。
const redrawStages = new Map([
    ['lizi-582-tunnel', 'gotInit && THREE_OK'],
    ['lizi-614-portal', 'gotInit && glReady'],
    ['lizi-674-neon-alley', 'GL_OK && readySent'],
    ['lizi-581-spatial-glass', 'initSeen && glReady && renderer && scene && camera'],
]);

export function adaptRedraw(id, source, replace) {
    const ready = redrawStages.get(id);
    if (!ready) return source;
    let html = source.replaceAll('\r\n', '\n');
    const tunnel = id === 'lizi-582-tunnel';
    const glass = id === 'lizi-581-spatial-glass';
    const start = html.match(/function frame\(now\) ?\{\n +var js0 = [^;]+;/)?.[0];
    const end = html.match(/S\.js = [^;]+;\n +requestAnimationFrame\(frame\);/)?.[0];
    if (!start || !end) throw new Error(id + ' 的绘制边界已变化');
    html = replace(html, end, end.split('\n')[0]);
    // 前一个包可能被跨文档传输耽搁，后一个包紧跟着到达。源端间隔足够的相邻补绘仍容忍 8 毫秒误差。
    // 更近时只等剩余间隔，不积压帧。常规绘制、换曲、时钟恢复或新频段到达都使待绘位置失效。
    const guard = 'if (!d || d.__c100 !== 1) return;';
    html = replace(html, guard, `${guard}
    if (ev.source === parent && (d.type === "tick" || d.type === "init" || d.type === "live")) cancelSignal();
    if (ev.source === parent && (d.type === "tick" || d.type === "init")) resetSignalBudget();`);
    html = replace(html, start, `var lastDraw = performance.now(), signalDraw = -Infinity, lastSignal = null;
  var delayedSignal = null;
  function cancelSignal() {
    if (delayedSignal !== null) clearTimeout(delayedSignal);
    delayedSignal = null;
  }
  // 实测常规帧中断超过三秒时，双侧约在第 1.7 秒开始积压旧包。仅在连续补绘满一秒后检查上一帧的完成标记。
  // 不在正常帧和短暂停顿时插入标记。只在下一份新频谱到达时零等待查询一次，繁忙期间不追加绘制或重试。
  var signalSince = null, pendingGpu = null;
  function releaseGpu() {
    if (!pendingGpu) return;
    var pending = pendingGpu;
    pendingGpu = null;
    if (!pending.gl.isContextLost()) pending.gl.deleteSync(pending.sync);
  }
  function resetSignalBudget() {
    signalSince = null;
    releaseGpu();
  }
  function stopSignals() {
    cancelSignal();
    resetSignalBudget();
  }
  addEventListener("pagehide", stopSignals);
  addEventListener("visibilitychange", stopSignals);
  addEventListener("webglcontextlost", stopSignals, true);
  function drawSignal(redraw) {
    if (pendingGpu) {
      var gl = pendingGpu.gl;
      var status = gl.clientWaitSync(pendingGpu.sync, 0, 0);
      if (status === gl.TIMEOUT_EXPIRED) return;
      releaseGpu();
      // 查询失败或没有 WebGL2 时，本轮停绘沿用原有频率限制。正常帧恢复后才重新尝试。
      if (status === gl.WAIT_FAILED) signalSince = Infinity;
      var age = Date.now() - redraw.sent;
      if (gl.isContextLost() || age < 0 || age >= 100) return;
    }
    signalDraw = performance.now();
    lastSignal = redraw;
    if (signalSince === null) signalSince = signalDraw;
    drawStage(signalDraw, redraw.time);
    if (signalDraw - signalSince < 1000) return;
    var context = renderer && renderer.getContext && renderer.getContext();
    var sync = context && context.fenceSync && context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) {
      signalSince = Infinity;
      return;
    }
    pendingGpu = { gl: context, sync: sync };
    context.flush();
  }
  function requestSignal(redraw) {
    var gap = performance.now() - lastDraw;
    // 宿主先发现短停顿，子画布可能已经恢复。提前绘制只认本周期的新包。
    // 跨文档传输后已满 80 毫秒时按常规补绘核验，不能丢掉仍在有效期内的首包。
    if (redraw.early && gap < 80) {
      if (gap >= 40 && lastDraw !== signalDraw && Date.now() - redraw.sent < 40) drawSignal(redraw);
      return;
    }
    // 到达时间、系统时间和宿主时钟有不同的精度与起点。旧包没有单调时刻时才用两次采样时间作比较。
    var consecutive = lastDraw === signalDraw && lastSignal &&
      (Number.isFinite(redraw.issuedAt) && Number.isFinite(lastSignal.issuedAt)
        ? redraw.issuedAt - lastSignal.issuedAt : redraw.sent - lastSignal.sent) >= 80;
    if (gap >= 80 || (consecutive && gap >= 72)) return drawSignal(redraw);
    var wait = Math.ceil(80 - gap);
    if (!consecutive || Date.now() - redraw.sent + wait >= 100) return;
    var timer = setTimeout(function() {
      if (delayedSignal !== timer) return;
      delayedSignal = null;
      var age = Date.now() - redraw.sent;
      if (document.hidden || !S.playing || !(${ready}) || !(age >= 0 && age < 100) ||
          performance.now() - lastDraw < 72) return;
      drawSignal(redraw);
    }, wait);
    delayedSignal = timer;
  }
  function frame(now) {
    cancelSignal();
    if (signalSince !== null) resetSignalBudget();
    if (now - signalDraw >= 8) drawStage(now);
    requestAnimationFrame(frame);
  }

  function drawStage(now, position) {
    ${start.split('\n')[1].trim()}
    lastDraw = position === undefined ? js0 : now;
    if (position !== undefined) {
      S.t = position;${glass ? '\n      lastTickAt = now;' : ''}
    }`);
    // 隧道平时自行推进时钟。补绘已经对齐当前包，不能再加一次动画步长。
    if (tunnel) html = replace(html, 'if (S.playing) S.t += dt;', 'if (position === undefined && S.playing) S.t += dt;');
    // 中继发送至少相隔 80 毫秒。玻璃视窗若仍按 60 毫秒截断，镜头和文字会持续落后。
    // 仅在频谱有效期内按实际间隔推进，常规帧和长时间挂起后沿用上游的步长保护。
    if (glass) html = replace(html, 'if (dt > 0.06) dt = 0.06;',
        'if (dt > 0.06 && (position === undefined || dt > 0.35)) dt = 0.06;');
    const live = tunnel ? '} else if (d.type === "live") {' : '} else if (d.type === "live"){';
    const playing = 'if (typeof p.playing === "boolean") S.playing = p.playing;';
    const at = html.indexOf(live);
    const until = html.indexOf(playing, at);
    if (at < 0 || until < 0) throw new Error(id + ' 的实时频段协议已变化');
    const update = html.slice(at + live.length, until);
    return replace(html, live + update + playing, `${live}
        var redraw = p.lmRedraw;
        if (redraw) {
          var age = Date.now() - redraw.sent;
          if (ev.source !== parent || document.hidden || !S.playing || !p.playing ||
              !Number.isFinite(redraw.time) || !(age >= 0 && age < 100)) return;
        }${update}${playing}
        if (redraw && ${ready}) requestSignal(redraw);`);
}
