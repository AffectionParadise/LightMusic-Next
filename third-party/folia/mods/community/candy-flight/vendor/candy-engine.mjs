const rr = (i) => i.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
function ll(i, t) {
  const e = i.map((n, r) => ({ key: rr(n.text), g: n, k: r })).filter((n) => n.key);
  for (let n = 0; n < e.length; n++)
    for (let r = 1; r <= 6 && n + 2 * r <= e.length; r++) {
      let s = r;
      for (; n + s < e.length && e[n + s].key === e[n + s % r].key && e[n + s].g.onset - e[n + s - 1].g.end < 820; )
        s++;
      const a = Math.floor(s / r);
      if (a < 2) continue;
      const o = e[n].g, c = e[n + a * r - 1].g;
      if (r === 1 && a === 2 && o.onset === c.onset && e[n].key.length === 1 && !/[啊啦哈嘿哦哒哇喵咚]/u.test(o.text))
        continue;
      const l = Math.min(t, e[n + a * r]?.g.onset ?? 1 / 0, c.end), u = c.onset === o.onset && l - o.onset >= a * 80, f = o.onset;
      for (let d = 0; d < a; d++) {
        const p = { group: e[n].k, beat: d, count: a }, v = e[n + r * d].k, E = e[n + r * (d + 1)]?.k ?? i.length;
        for (let g = v; g < E; g++) {
          const m = i[g];
          m.repeat = p, u && (m.onset = f + (l - f) * d / a, m.end = f + (l - f) * (d + 1) / a, m.time = m.onset + Math.min(42, (g - v) * 18));
        }
      }
      n += a * r - 1;
      break;
    }
}
function iu(i, t, e, n) {
  const r = [], s = [];
  let a = "";
  for (const p of i) {
    let v = s.at(-1);
    (!v || v.mark.start !== p.onset || v.mark.repeat !== p.repeat) && (v = {
      mark: { start: p.onset, end: p.end, repeat: p.repeat, key: !1, held: !1, explicit: !1 },
      text: "",
      timed: !1,
      units: 0,
      offset: a.length
    }, s.push(v)), v.text += p.text, rr(p.text) && (a += rr(p.text), v.units++, v.timed ||= p.timed, v.mark.end = Math.max(v.mark.end, p.end)), r.push(v.mark);
  }
  const o = t.split(/[,，、;；|\n]+/).map(rr).filter(Boolean), c = rr(e), l = s.filter((p) => p.timed && p.units).map((p) => (p.mark.end - p.mark.start) / p.units).sort((p, v) => p - v), u = Math.min(520, l[Math.floor((l.length - 1) / 2)] ?? 350);
  let f, d = 1.48;
  for (const [p, v] of s.entries()) {
    const { mark: E } = v;
    if (!v.units) continue;
    const g = s[p + 1]?.mark.start ?? n;
    E.end = Math.max(E.start + 65, Math.min(E.end, g, n));
    const m = E.end - E.start, b = m / v.units, T = rr(v.text), y = p ? E.start - s[p - 1].mark.end : 0, h = /[！!？?]/.test(v.text);
    if (E.held = v.timed && m >= 840 && b >= Math.max(398, u * 1.08), E.explicit = o.some((x) => {
      const A = a.indexOf(x, Math.max(0, v.offset - x.length + 1));
      return A >= 0 && A < v.offset + T.length;
    }), E.explicit) {
      E.key = !0;
      continue;
    }
    if (E.repeat || E.held || /^(的|了|着|和|与|得|地|是|在|the|a|of|to|and|は|の|が)$/.test(T)) continue;
    const _ = (h ? 1.2 : 0) + (T.length >= 2 && c.includes(T) ? 1.32 : 0) + (v.timed ? Math.min(1.42, b / Math.max(130, u) * 0.68) : 0.26) + (y >= 135 ? 0.6 : 0) + (g < 1 / 0 && g - E.end >= 145 ? 0.36 : 0) + (T.length > 1 ? 0.27 : 0);
    _ > d && (f = E, d = _);
  }
  return f && !r.some((p) => p.explicit) && (f.key = !0), r;
}
const Bt = (i) => Math.max(0, Math.min(1, i)), mn = (i, t, e) => i + (t - i) * e;
function pt(i) {
  const t = Bt(i);
  return t * t * t * (10 + t * (-15 + 6 * t));
}
function ru(i) {
  const t = [], e = (r, s) => ({
    text: i.title.trim() || "♫",
    translation: i.artist,
    timeMs: r,
    durationMs: s,
    words: []
  }), n = i.lines.filter((r) => r.text.trim() && Number.isFinite(r.timeMs)).sort((r, s) => r.timeMs - s.timeMs);
  (!n.length || n[0].timeMs > 1700) && t.push(e(0, n[0]?.timeMs || i.durationMs || 5e3));
  for (const r of n) {
    const s = t.at(-1);
    if (s && r.timeMs - s.timeMs < 80) {
      t[t.length - 1] = {
        ...s,
        text: s.text + "  " + r.text,
        translation: [s.translation, r.translation].filter(Boolean).join("  "),
        words: [...s.words, ...r.words]
      };
      continue;
    }
    const a = s?.words.at(-1), o = s && (a && a.endMs > s.timeMs ? a.endMs : s.timeMs + s.durationMs);
    s && o && s.durationMs > 0 && r.timeMs - o > 5500 && t.push(e(o + 400, r.timeMs - o - 400)), t.push(r);
  }
  return t;
}
const su = new Intl.Segmenter(void 0, { granularity: "grapheme" }), Bs = (i) => Array.from(su.segment(i), (t) => t.segment), Qo = new RegExp("^(?:[\\p{Script=Latin}\\p{N}'’\\-]\\p{M}*)+$", "u");
function au(i) {
  const t = Bs(i.text.trim()), e = i.words.flatMap((c) => {
    const l = Bs(c.text).filter((f) => f.trim()), u = Math.max(1, c.endMs - c.startMs);
    return l.map((f, d) => ({
      c: f,
      time: c.startMs + u * d / l.length,
      onset: c.startMs,
      end: c.endMs
    }));
  }), n = Math.max(200, i.durationMs || 3e3), r = [];
  let s = 0, a = 0, o = !1;
  return t.forEach((c, l) => {
    const u = s;
    if (s += c.length, !c.trim()) {
      o = !0;
      return;
    }
    const f = e.slice(a, a + 4).findIndex((E) => E.c === c), d = f < 0 ? i.timeMs + n * l / t.length : e[a + f].time, p = f < 0 ? null : e[a + f];
    f >= 0 && (a += f + 1);
    const v = r.at(-1);
    v && !o && Qo.test(c) && Qo.test(v.text) ? (v.text += c, v.end = Math.max(v.end, p?.end ?? d)) : r.push({
      text: c,
      time: d,
      gap: o,
      onset: p?.onset ?? d,
      end: p?.end ?? d,
      timed: !!p,
      offset: u
    }), o = !1;
  }), r;
}
const ul = new Intl.Segmenter("zh", { granularity: "word" }), Do = /* @__PURE__ */ new WeakMap();
function zs(i) {
  const t = Do.get(i);
  if (t) return t;
  const e = au(i), n = [...ul.segment(i.text.trim())], r = i.words.length >= 3 && i.words.every(
    (l, u, f) => Bs(l.text).length === 1 && Math.abs(l.startMs - (i.timeMs + i.durationMs * u / f.length)) < 2
  ), s = !i.words.length || r;
  let a = 0;
  const o = Math.max(
    150,
    Math.min(i.durationMs || 3e3, s ? Math.min(6500, 850 + e.length * 325) : 1 / 0)
  ), c = e.map((l, u) => {
    for (; a + 1 < n.length && n[a + 1].index <= l.offset; ) a++;
    const f = /^[\p{P}]+$/u.test(l.text), d = s ? i.timeMs + o * 0.81 * n[a].index / Math.max(1, i.text.trim().length) : l.onset;
    return f && u > 0 ? l.onset = e[u - 1].onset : l.onset = d, { ...l, timed: l.timed && !s, end: s ? 0 : l.end };
  });
  for (let l = 0; l < c.length; ) {
    let u = l + 1;
    for (; u < c.length && c[u].onset === c[l].onset; ) u++;
    const f = c[u]?.onset ?? i.timeMs + o;
    for (let d = l; d < u; d++) {
      const p = c[d];
      p.end <= p.onset && (p.end = Math.max(p.onset + 90, f)), p.time = p.onset + Math.min(48, (d - l) * 19);
    }
    l = u;
  }
  return ll(c, i.timeMs + o), c;
}
function ou(i, t, e, n, r) {
  const s = Math.min(t, i.timeMs + (i.durationMs || 3e3)), a = 940;
  if (n <= 0 || s - i.timeMs < a * 2) return [i];
  let o = 2166136261;
  for (const g of e + "|" + i.timeMs + "|" + i.text) o = Math.imul(o ^ g.charCodeAt(0), 16777619);
  const c = () => ((o = Math.imul(o, 1664525) + 1013904223) >>> 0) / 4294967296;
  if (c() >= n) return [i];
  const l = i.text.trim(), u = zs(i), f = new Set(Array.from(ul.segment(l), (g) => g.index)), d = u.map((g, m) => ({ k: m, time: g.onset, offset: g.offset })).filter(
    ({ k: g, time: m }) => g > 0 && m > u[g - 1].onset && m < s && !(u[g].repeat && u[g].repeat?.group === u[g - 1].repeat?.group)
  ), p = Math.min(r, d.length + 1, Math.floor((s - i.timeMs) / a));
  if (p < 2) return [i];
  const v = 2 + Math.floor(c() * (p - 1)), E = [{ k: 0, time: i.timeMs, offset: 0 }];
  for (let g = 1; g < v; g++) {
    const m = E.at(-1), b = m.time + (s - m.time) / (v - g + 1);
    let T, y = 1 / 0;
    for (const h of d) {
      if (h.time - m.time < a || s - h.time < a || h.k <= m.k) continue;
      const _ = l.slice(m.offset, h.offset).trim(), x = l.slice(h.offset).trim();
      if (!/[\p{L}\p{N}]/u.test(_) || !/[\p{L}\p{N}]/u.test(x)) continue;
      const A = Math.max(0, h.time - u[h.k - 1].end), S = Math.abs(h.time - b) + c() * 135 - (f.has(h.offset) ? 240 : 0) - Math.min(280, A) - (/[，,。.!！?？、；;]$/u.test(_) ? 350 : 0) + (_.length === 1 || x.length === 1 ? 390 : 0);
      S < y && (T = h, y = S);
    }
    if (!T) break;
    E.push(T);
  }
  return E.length < 2 ? [i] : E.map((g, m) => {
    const b = E[m + 1] ?? { k: u.length, time: s, offset: l.length }, T = u.slice(g.k, b.k), y = {
      ...i,
      timeMs: g.time,
      durationMs: b.time - g.time,
      text: l.slice(g.offset, b.offset).trim(),
      words: T.map((h) => ({ text: h.text, startMs: h.onset, endMs: h.end, spaceBefore: h.gap }))
    };
    return Do.set(y, T), y;
  });
}
function cu(i, t = 0, e = 3) {
  const n = [];
  let r = "", s = -1 / 0;
  for (const o of ru(i)) {
    const c = n.at(-1), l = o.text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""), u = l.length > 0 && l.length <= 6 && l === r && o.timeMs - s < 1350;
    if (r = l, s = o.timeMs, c && (o.timeMs - c.timeMs < 870 || u && o.timeMs - c.timeMs < 3420) && c.text.length + o.text.length < 58) {
      const f = zs(c), d = zs(o), p = [
        ...f.map((v) => ({ ...v })),
        ...d.map((v, E) => ({ ...v, gap: !E || v.gap, offset: v.offset + c.text.trim().length + 2 }))
      ];
      ll(p, o.timeMs + o.durationMs), n[n.length - 1] = {
        ...c,
        text: c.text.trim() + "  " + o.text.trim(),
        words: p.map((v) => ({ text: v.text, startMs: v.onset, endMs: v.end, spaceBefore: v.gap })),
        translation: [c.translation, o.translation].filter(Boolean).join("  "),
        durationMs: o.timeMs - c.timeMs + o.durationMs
      }, Do.set(n[n.length - 1], p);
    } else n.push(o);
  }
  if (!t) return n;
  const a = new Set(i.lines.map((o) => o.timeMs));
  return n.flatMap(
    (o, c) => a.has(o.timeMs) ? ou(o, n[c + 1]?.timeMs ?? 1 / 0, i.trackKey, t, e) : [o]
  );
}
function lu(i, t, e, n, r = 0.8) {
  let s = 0, a = i.length;
  for (; s + 1 < a; ) {
    const u = s + a >> 1;
    i[u].timeMs <= t ? s = u : a = u;
  }
  let o = s, c = 0;
  for (let u = s; u >= 1; u--) {
    const f = t - i[u].timeMs;
    if (f > 3700) break;
    o += l(u, f) - 1;
  }
  for (let u = s + 1; u < i.length; u++) {
    const f = t - i[u].timeMs;
    if (f < -3700) break;
    o += l(u, f);
  }
  function l(u, f) {
    const d = Math.min(i[u].timeMs - i[u - 1].timeMs, (i[u + 1]?.timeMs ?? 1 / 0) - i[u].timeMs), p = n?.[u - 1]?.deep, v = n?.[u - 1]?.drop, E = n?.[u - 1]?.float, g = Math.max(
      420,
      Math.min(
        d * (v ? 0.56 : E ? 0.63 : p ? 0.595 : 0.54),
        e * (v ? 0.97 : E ? 0.94 : p ? 0.84 / r : 0.56)
      )
    ), m = p || E || v ? i[u - 1].words.at(-1) : null, b = m ? Bt((m.startMs - i[u].timeMs + 520) / 360) : 0, T = Math.max(335, g * (1 - 0.52 * b)), y = v ? Math.min(d * 0.31, T * (0.56 - 0.34 * b)) : Math.min(E ? 172 : p ? 148 : 96, T * 0.17) - b * T * 0.18;
    if (u === s && d > 460) {
      const _ = (v ? 0.74 : 0.91) * T - y, x = Math.min(920, 535 + 0.39 * T, 0.92 * d - _);
      if (f < _) c = pt(v ? f / _ : (f + y - 0.21 * T) / (0.7 * T));
      else if (f < _ + x) {
        const A = (f - _) / x, S = A * 5.25;
        c = Math.exp(-0.74 * S) * (Math.cos(S) + 0.74 * Math.sin(S)) * (1 - pt((A - 0.56) / 0.44));
      }
      c *= pt((x - 145) / 255) * (0.55 + 0.45 * pt((d - 840) / 930));
    }
    const h = Math.max(T, Math.min(3400, d * 1.13));
    if (v) {
      const _ = Bt(0.5 + (f + y) / (T * 2));
      return 0.9 * _ * _ * (3 - 2 * _) + 0.1 * pt(0.5 + (f + y) / (h * 2));
    }
    return 0.85 * pt(0.5 + (f + y) / (T * 2)) + 0.15 * pt(0.5 + (f + y) / (h * 2));
  }
  return { position: Math.max(0, Math.min(i.length - 1, o)), active: s, settling: c };
}
function uu(i, t, e, n) {
  const r = e - i[t].timeMs, s = i[t + 1]?.timeMs ?? 1 / 0, a = Math.min(n * 0.73, t ? (i[t].timeMs - i[t - 1].timeMs) * 0.83 : 500), o = s - i[t].timeMs;
  return {
    enter: Bt(t === 0 ? 0.81 + Math.max(0, e) / 510 : (r + a) / (a * 1.27)),
    detail: Bt(r / Math.min(1900, o * 0.78)),
    exit: Bt((e - s + 130) / Math.min(1210, n * 1.08))
  };
}
function hu(i, t) {
  let e = 0, n = 0, r = 0, s = 0;
  for (const o of i) {
    const c = pt(0.5 + (t + 70 - o.onset) / 1180) - pt(0.5 + (t + 70 - o.end) / 1180);
    c <= 0 || (r += c, e += o.x * c, n += o.y * c, s += c * pt((o.end - o.onset - 350) / 620) * pt((t - o.onset + 140) / 780));
  }
  const a = Math.sqrt(0.55 + r * r);
  return { x: e / a, y: n / a, sustain: s / a };
}
function fu(i, t, e) {
  let n = 0, r = 0, s = 0, a = 0, o = 0, c = 0, l = 0, u = 0;
  for (const { x: d, y: p, mark: v } of i) {
    const { held: E, repeat: g, key: m } = v, b = t - v.start, T = v.end - v.start, y = E ? T : Math.min(g ? 400 : 640, Math.max(240, T));
    if (b <= -235 || b >= y + 600) continue;
    const h = pt((b + 235) / 530) * (1 - pt((b - y + 135) / 635)), _ = pt((b + 160) / 515) * (1 - pt((b - y + 85) / 685)), x = Math.PI * pt((b + 180) / (y + 530));
    l += h, u += _, n += d * h * (g ? 0.115 : 0.17), r += p * h * 0.21, c += _ * (E ? 74 : m ? 120 : 52), o += h * (g ? g.beat % 2 ? -0.028 : 0.028 : 0.036 * Math.sin(x)), a += h * (E ? 0.068 * Math.sin(x) : g ? 0.044 * Math.sin(x) : -0.028), s += h * (E ? 0.112 * Math.cos(x) : m ? 0.072 * (e % 2 ? 1 : -1) : 0);
  }
  const f = (1 + l ** 4) ** -0.25;
  return {
    x: n * f,
    y: r * f,
    yaw: s * f,
    pitch: a * f,
    roll: o * f,
    zoom: c * (1 + u ** 4) ** -0.25,
    strength: l * f
  };
}
const hl = ["自动编排", "贴字滑轨", "跳糖接力", "环绕侧拍", "呼吸推拉"], { sin: pi, cos: ea, PI: Hi, tanh: $n } = Math;
function du(i, t, e) {
  const n = Math.hypot((t.x - i.x) / e, (t.y - i.y) / 1e3), r = i.row !== t.row || t.x - i.x < -e * 0.17, s = Bt((t.onset - i.onset) / 500), a = 490 + 470 * Bt(n * 1.35) + (r ? 185 + 195 * s : 0), o = r ? 390 + 158 * s : 265;
  return { duration: a, hopTime: o, turn: r, dx: (t.x - i.x) / e, dy: (t.y - i.y) / 1e3 };
}
function pu(i, t, e, n, r) {
  const s = [...i].sort((E, g) => E.onset - g.onset), a = s.slice(1).map((E, g) => du(s[g], E, t)), o = s.map((E, g) => {
    const m = a[g - 1], b = a[g], T = s[g + 1], y = T ? Math.min(T.onset, Math.max(E.onset + 100, E.end) + 340) : E.end + 118, h = Math.max(265, m?.hopTime ?? 0, b?.hopTime ?? 0), _ = Math.max(120, E.end - E.onset), x = Math.max(m?.duration ?? 0, b?.duration ?? 0, 560), A = Bt((y - E.onset - 110) / 400), S = Math.min(E.span * 0.34, t * 0.185) * pt((_ - 300) / 650), M = Bt(E.span / t);
    return { a: E, stop: y, duration: _, window: x, hopTime: h, pace: A, travel: S, size: M, lead: 42 + 55 * A };
  }), c = n === 2, l = n === 3, u = n === 4, f = s[0]?.onset ?? 0, d = Math.max(620, (s.at(-1)?.end ?? 0) - f);
  function p(E) {
    let g = 0, m = 0, b = 0, T = 0, y = 0, h = 0, _ = 0;
    const x = pt((E - f + 200) / (d + 400)), A = r * (2 * x - 1);
    for (const { a: U, stop: z, duration: F, window: Q, pace: D, travel: O, size: G, lead: Z } of o) {
      const B = E - U.onset, $ = pt(0.5 + (B + Z) / Q) - pt(0.5 + (E - z + Z) / Q);
      if ($ <= 0) continue;
      const Y = pt((B + 130) / (F + 290)), ht = pi(Hi * Y), q = U.held || F > 840, et = q ? r * ea(Hi * Y) : 0, gt = O * (Y * 2 - 1), Lt = U.x + gt * ea(U.angle), at = U.y + gt * pi(U.angle), dt = $n(U.depth / 180), Rt = (1 - 0.64 * G) * (0.69 + 0.31 * D);
      m += $ * (Lt * (n === 1 ? 0.56 : l ? 0.42 : 0.47) + t * (0.032 * et + (l ? 0.048 : 0.017) * A)), b += $ * (at * (c ? 0.58 : 0.49) + (q ? 36 * ht : 0) + (l ? r * 39 * pi(Hi * x) : 0)), h += $ * (Lt / t * 0.22 + (l ? 0.29 : 0.091) * A + 0.113 * et), _ += $ * (at * 32e-5 + (l ? 0.141 * r * pi(2 * Hi * x) : 0.041 * dt) + (q ? 0.064 * ht : 0)), y += $ * (0.26 * U.angle + (l ? 0.109 : 0.039) * A + 0.034 * et);
      const L = pt((B + 82) / (F * 0.7 + 250)) * (1 - pt((B - F + 100) / 520));
      T += $ * (Rt * ((u ? 84 : 69) + (u ? 109 : 38) * L) + dt * 24 + (q ? 29 * ht : 0)), g += $;
    }
    const S = (0.22 + g ** 4) ** -0.25, M = g * S;
    m *= S, b *= S, T *= S, y *= S, h *= S, _ *= S;
    let R = 0, P = 0, N = 0;
    for (const [U, z] of a.entries()) {
      const F = E - s[U + 1].onset, Q = Bt(0.5 + (F + 76) / z.duration);
      if (Q <= 0 || Q >= 1) continue;
      const D = pi(Hi * Q) ** 2, O = Bt(Math.hypot(z.dx, z.dy) * 3.4);
      R += D * O * (z.turn ? 72 : c ? 51 : 16), P += D * $n(z.dx * 4) * (c ? 0.083 : 0.045), N += D * (z.turn ? 136 : (u ? 79 : 37) * O);
    }
    return {
      strength: M,
      x: t * 0.26 * $n(m / (t * 0.26)),
      y: 211 * $n((b + M * 93 * $n(R / 93)) / 211),
      zoom: T - M * 141 * $n(N / 141),
      yaw: h,
      pitch: _,
      roll: y + M * 0.098 * $n(P / 0.098)
    };
  }
  function v(E) {
    let g = 0, m = 0, b = 0, T = 0;
    for (const { a: _, stop: x, duration: A, travel: S, hopTime: M } of o) {
      const R = E - _.onset, P = pt(0.59 + R / M) - pt(0.59 + (E - x) / M);
      if (P <= 0) continue;
      const N = pt(R / A), U = S * (2 * N - 1);
      g += P * (_.x + U * ea(_.angle)), m += P * (_.y + U * pi(_.angle) + e * 0.64), T += P * (_.featured ? 0.42 : 1), b += P;
    }
    if (!b) return null;
    let y = 0;
    for (const [_, x] of a.entries()) {
      const A = Bt(0.59 + (E - s[_ + 1].onset) / x.hopTime);
      y += pi(Hi * A) ** 2 * (x.turn ? 1.45 : 1);
    }
    const h = $n(y);
    return {
      x: g / b,
      y: Math.min(414, m / b + e * h * (c ? 0.49 : 0.29)),
      z: 45 + 109 * h,
      alpha: Bt(T),
      jump: h
    };
  }
  return { frame: p, tip: v };
}
const { sin: jo, PI: tc } = Math, Hn = 27, fl = 28, Io = 29, Uo = 30, dl = 31, mu = 32, Nr = 33, gu = ["失重上浮", "绕月滑行", "羽毛慢落", "云中侧翻", "潮汐回荡", "星海漫步", "失重漫游"], No = (i) => i >= Hn && i < Nr, za = ["浮空阶梯", "弦月星轨", "落羽信笺", "双子星桥", "潮汐丝带", "星尘透镜"], bi = 40;
function _u(i) {
  return [
    [0.17, 697, -214],
    [0.54, 158, -274],
    [0.13, -686, 133],
    [0.47, 342, -116],
    [0.58, -127, 167],
    [0.23, 196, -776]
  ][i - Hn];
}
function vu(i, t, e, n) {
  const r = jo(tc * e), s = jo(2 * tc * e);
  switch (i) {
    case Hn:
      return { x: -t * n * 0.079 * r, y: 0, z: 86 * s };
    case fl:
      return { x: 0, y: 267 * r, z: 264 * r };
    case Io:
      return { x: t * n * 0.093 * s, y: 0, z: 124 * r };
    case Uo:
      return { x: t * n * 0.065 * r, y: -173 * r, z: 132 * r };
    case dl:
      return { x: 0, y: 154 * s, z: -122 * r };
    default:
      return { x: t * n * 0.106 * r, y: -106 * s, z: 0 };
  }
}
function xu(i, t, e, n) {
  switch (i) {
    case Hn:
      return { twist: -0.16 * e, tilt: 0.22 * e, swivel: t * 0.12 * n, pull: 94 * e, wide: 1.3 * e };
    case fl:
      return { twist: 0.19 * n, tilt: 0.16 * e, swivel: -t * 0.52 * e, pull: 146 * e, wide: 0 };
    case Io:
      return { twist: 0.24 * n, tilt: -0.17 * e, swivel: t * 0.17 * n, pull: 118 * e, wide: 0 };
    case Uo:
      return { twist: 0.83 * e, tilt: 0.13 * n, swivel: t * 0.23 * e, pull: 204 * e, wide: 1.6 * e };
    case dl:
      return { twist: -0.23 * e, tilt: 0.16 * n, swivel: t * 0.2 * n, pull: 127 * n, wide: 0 };
    default:
      return { twist: -0.28 * e, tilt: -0.11 * n, swivel: t * 0.24 * e, pull: 58 * n, wide: 3.2 * e };
  }
}
function ec(i, t) {
  const e = Math.floor(t), n = t - e;
  return i[e].float ? 1 : n < 0.5 && i[e - 1]?.float ? 1 - pt(n * 2.6) : i[e + 1]?.float ? pt(1 - (1 - n) * 2.6) : 0;
}
const Fo = "180", Mu = 0, nc = 1, yu = 2, pl = 1, Su = 2, On = 3, ui = 0, We = 1, zn = 2, ci = 0, cr = 1, ic = 2, rc = 3, sc = 4, Eu = 5, Ti = 100, bu = 101, Tu = 102, Au = 103, wu = 104, Ru = 200, Cu = 201, Pu = 202, Lu = 203, ka = 204, Ha = 205, Du = 206, Iu = 207, Uu = 208, Nu = 209, Fu = 210, Ou = 211, Bu = 212, zu = 213, ku = 214, Ga = 0, Va = 1, Wa = 2, ur = 3, Xa = 4, qa = 5, Ya = 6, $a = 7, ml = 0, Hu = 1, Gu = 2, li = 0, Vu = 1, Wu = 2, Xu = 3, qu = 4, Yu = 5, $u = 6, Ku = 7, gl = 300, hr = 301, fr = 302, Ka = 303, Za = 304, qs = 306, Ja = 1e3, wi = 1001, ks = 1002, Ze = 1003, Zu = 1004, cs = 1005, bn = 1006, na = 1007, Ri = 1008, Vn = 1009, _l = 1010, vl = 1011, Wr = 1012, Oo = 1013, Li = 1014, Tn = 1015, es = 1016, Bo = 1017, zo = 1018, Xr = 1020, xl = 35902, Ml = 35899, yl = 1021, Sl = 1022, Mn = 1023, qr = 1026, Yr = 1027, ko = 1028, Ho = 1029, El = 1030, Go = 1031, Vo = 1033, Ds = 33776, Is = 33777, Us = 33778, Ns = 33779, Qa = 35840, ja = 35841, to = 35842, eo = 35843, no = 36196, io = 37492, ro = 37496, so = 37808, ao = 37809, oo = 37810, co = 37811, lo = 37812, uo = 37813, ho = 37814, fo = 37815, po = 37816, mo = 37817, go = 37818, _o = 37819, vo = 37820, xo = 37821, Mo = 36492, yo = 36494, So = 36495, Eo = 36283, bo = 36284, To = 36285, Ao = 36286, Ju = 3200, Qu = 3201, ju = 0, th = 1, ii = "", He = "srgb", dr = "srgb-linear", Hs = "linear", ce = "srgb", Gi = 7680, ac = 519, eh = 512, nh = 513, ih = 514, bl = 515, rh = 516, sh = 517, ah = 518, oh = 519, oc = 35044, Fr = 35048, cc = "300 es", An = 2e3, Gs = 2001;
class Mr {
  /**
   * Adds the given event listener to the given event type.
   *
   * @param {string} type - The type of event to listen to.
   * @param {Function} listener - The function that gets called when the event is fired.
   */
  addEventListener(t, e) {
    this._listeners === void 0 && (this._listeners = {});
    const n = this._listeners;
    n[t] === void 0 && (n[t] = []), n[t].indexOf(e) === -1 && n[t].push(e);
  }
  /**
   * Returns `true` if the given event listener has been added to the given event type.
   *
   * @param {string} type - The type of event.
   * @param {Function} listener - The listener to check.
   * @return {boolean} Whether the given event listener has been added to the given event type.
   */
  hasEventListener(t, e) {
    const n = this._listeners;
    return n === void 0 ? !1 : n[t] !== void 0 && n[t].indexOf(e) !== -1;
  }
  /**
   * Removes the given event listener from the given event type.
   *
   * @param {string} type - The type of event.
   * @param {Function} listener - The listener to remove.
   */
  removeEventListener(t, e) {
    const n = this._listeners;
    if (n === void 0) return;
    const r = n[t];
    if (r !== void 0) {
      const s = r.indexOf(e);
      s !== -1 && r.splice(s, 1);
    }
  }
  /**
   * Dispatches an event object.
   *
   * @param {Object} event - The event that gets fired.
   */
  dispatchEvent(t) {
    const e = this._listeners;
    if (e === void 0) return;
    const n = e[t.type];
    if (n !== void 0) {
      t.target = this;
      const r = n.slice(0);
      for (let s = 0, a = r.length; s < a; s++)
        r[s].call(this, t);
      t.target = null;
    }
  }
}
const Le = ["00", "01", "02", "03", "04", "05", "06", "07", "08", "09", "0a", "0b", "0c", "0d", "0e", "0f", "10", "11", "12", "13", "14", "15", "16", "17", "18", "19", "1a", "1b", "1c", "1d", "1e", "1f", "20", "21", "22", "23", "24", "25", "26", "27", "28", "29", "2a", "2b", "2c", "2d", "2e", "2f", "30", "31", "32", "33", "34", "35", "36", "37", "38", "39", "3a", "3b", "3c", "3d", "3e", "3f", "40", "41", "42", "43", "44", "45", "46", "47", "48", "49", "4a", "4b", "4c", "4d", "4e", "4f", "50", "51", "52", "53", "54", "55", "56", "57", "58", "59", "5a", "5b", "5c", "5d", "5e", "5f", "60", "61", "62", "63", "64", "65", "66", "67", "68", "69", "6a", "6b", "6c", "6d", "6e", "6f", "70", "71", "72", "73", "74", "75", "76", "77", "78", "79", "7a", "7b", "7c", "7d", "7e", "7f", "80", "81", "82", "83", "84", "85", "86", "87", "88", "89", "8a", "8b", "8c", "8d", "8e", "8f", "90", "91", "92", "93", "94", "95", "96", "97", "98", "99", "9a", "9b", "9c", "9d", "9e", "9f", "a0", "a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8", "a9", "aa", "ab", "ac", "ad", "ae", "af", "b0", "b1", "b2", "b3", "b4", "b5", "b6", "b7", "b8", "b9", "ba", "bb", "bc", "bd", "be", "bf", "c0", "c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8", "c9", "ca", "cb", "cc", "cd", "ce", "cf", "d0", "d1", "d2", "d3", "d4", "d5", "d6", "d7", "d8", "d9", "da", "db", "dc", "dd", "de", "df", "e0", "e1", "e2", "e3", "e4", "e5", "e6", "e7", "e8", "e9", "ea", "eb", "ec", "ed", "ee", "ef", "f0", "f1", "f2", "f3", "f4", "f5", "f6", "f7", "f8", "f9", "fa", "fb", "fc", "fd", "fe", "ff"], ia = Math.PI / 180, wo = 180 / Math.PI;
function ns() {
  const i = Math.random() * 4294967295 | 0, t = Math.random() * 4294967295 | 0, e = Math.random() * 4294967295 | 0, n = Math.random() * 4294967295 | 0;
  return (Le[i & 255] + Le[i >> 8 & 255] + Le[i >> 16 & 255] + Le[i >> 24 & 255] + "-" + Le[t & 255] + Le[t >> 8 & 255] + "-" + Le[t >> 16 & 15 | 64] + Le[t >> 24 & 255] + "-" + Le[e & 63 | 128] + Le[e >> 8 & 255] + "-" + Le[e >> 16 & 255] + Le[e >> 24 & 255] + Le[n & 255] + Le[n >> 8 & 255] + Le[n >> 16 & 255] + Le[n >> 24 & 255]).toLowerCase();
}
function te(i, t, e) {
  return Math.max(t, Math.min(e, i));
}
function ch(i, t) {
  return (i % t + t) % t;
}
function ra(i, t, e) {
  return (1 - e) * i + e * t;
}
function wr(i, t) {
  switch (t.constructor) {
    case Float32Array:
      return i;
    case Uint32Array:
      return i / 4294967295;
    case Uint16Array:
      return i / 65535;
    case Uint8Array:
      return i / 255;
    case Int32Array:
      return Math.max(i / 2147483647, -1);
    case Int16Array:
      return Math.max(i / 32767, -1);
    case Int8Array:
      return Math.max(i / 127, -1);
    default:
      throw new Error("Invalid component type.");
  }
}
function ze(i, t) {
  switch (t.constructor) {
    case Float32Array:
      return i;
    case Uint32Array:
      return Math.round(i * 4294967295);
    case Uint16Array:
      return Math.round(i * 65535);
    case Uint8Array:
      return Math.round(i * 255);
    case Int32Array:
      return Math.round(i * 2147483647);
    case Int16Array:
      return Math.round(i * 32767);
    case Int8Array:
      return Math.round(i * 127);
    default:
      throw new Error("Invalid component type.");
  }
}
class Yt {
  /**
   * Constructs a new 2D vector.
   *
   * @param {number} [x=0] - The x value of this vector.
   * @param {number} [y=0] - The y value of this vector.
   */
  constructor(t = 0, e = 0) {
    Yt.prototype.isVector2 = !0, this.x = t, this.y = e;
  }
  /**
   * Alias for {@link Vector2#x}.
   *
   * @type {number}
   */
  get width() {
    return this.x;
  }
  set width(t) {
    this.x = t;
  }
  /**
   * Alias for {@link Vector2#y}.
   *
   * @type {number}
   */
  get height() {
    return this.y;
  }
  set height(t) {
    this.y = t;
  }
  /**
   * Sets the vector components.
   *
   * @param {number} x - The value of the x component.
   * @param {number} y - The value of the y component.
   * @return {Vector2} A reference to this vector.
   */
  set(t, e) {
    return this.x = t, this.y = e, this;
  }
  /**
   * Sets the vector components to the same value.
   *
   * @param {number} scalar - The value to set for all vector components.
   * @return {Vector2} A reference to this vector.
   */
  setScalar(t) {
    return this.x = t, this.y = t, this;
  }
  /**
   * Sets the vector's x component to the given value
   *
   * @param {number} x - The value to set.
   * @return {Vector2} A reference to this vector.
   */
  setX(t) {
    return this.x = t, this;
  }
  /**
   * Sets the vector's y component to the given value
   *
   * @param {number} y - The value to set.
   * @return {Vector2} A reference to this vector.
   */
  setY(t) {
    return this.y = t, this;
  }
  /**
   * Allows to set a vector component with an index.
   *
   * @param {number} index - The component index. `0` equals to x, `1` equals to y.
   * @param {number} value - The value to set.
   * @return {Vector2} A reference to this vector.
   */
  setComponent(t, e) {
    switch (t) {
      case 0:
        this.x = e;
        break;
      case 1:
        this.y = e;
        break;
      default:
        throw new Error("index is out of range: " + t);
    }
    return this;
  }
  /**
   * Returns the value of the vector component which matches the given index.
   *
   * @param {number} index - The component index. `0` equals to x, `1` equals to y.
   * @return {number} A vector component value.
   */
  getComponent(t) {
    switch (t) {
      case 0:
        return this.x;
      case 1:
        return this.y;
      default:
        throw new Error("index is out of range: " + t);
    }
  }
  /**
   * Returns a new vector with copied values from this instance.
   *
   * @return {Vector2} A clone of this instance.
   */
  clone() {
    return new this.constructor(this.x, this.y);
  }
  /**
   * Copies the values of the given vector to this instance.
   *
   * @param {Vector2} v - The vector to copy.
   * @return {Vector2} A reference to this vector.
   */
  copy(t) {
    return this.x = t.x, this.y = t.y, this;
  }
  /**
   * Adds the given vector to this instance.
   *
   * @param {Vector2} v - The vector to add.
   * @return {Vector2} A reference to this vector.
   */
  add(t) {
    return this.x += t.x, this.y += t.y, this;
  }
  /**
   * Adds the given scalar value to all components of this instance.
   *
   * @param {number} s - The scalar to add.
   * @return {Vector2} A reference to this vector.
   */
  addScalar(t) {
    return this.x += t, this.y += t, this;
  }
  /**
   * Adds the given vectors and stores the result in this instance.
   *
   * @param {Vector2} a - The first vector.
   * @param {Vector2} b - The second vector.
   * @return {Vector2} A reference to this vector.
   */
  addVectors(t, e) {
    return this.x = t.x + e.x, this.y = t.y + e.y, this;
  }
  /**
   * Adds the given vector scaled by the given factor to this instance.
   *
   * @param {Vector2} v - The vector.
   * @param {number} s - The factor that scales `v`.
   * @return {Vector2} A reference to this vector.
   */
  addScaledVector(t, e) {
    return this.x += t.x * e, this.y += t.y * e, this;
  }
  /**
   * Subtracts the given vector from this instance.
   *
   * @param {Vector2} v - The vector to subtract.
   * @return {Vector2} A reference to this vector.
   */
  sub(t) {
    return this.x -= t.x, this.y -= t.y, this;
  }
  /**
   * Subtracts the given scalar value from all components of this instance.
   *
   * @param {number} s - The scalar to subtract.
   * @return {Vector2} A reference to this vector.
   */
  subScalar(t) {
    return this.x -= t, this.y -= t, this;
  }
  /**
   * Subtracts the given vectors and stores the result in this instance.
   *
   * @param {Vector2} a - The first vector.
   * @param {Vector2} b - The second vector.
   * @return {Vector2} A reference to this vector.
   */
  subVectors(t, e) {
    return this.x = t.x - e.x, this.y = t.y - e.y, this;
  }
  /**
   * Multiplies the given vector with this instance.
   *
   * @param {Vector2} v - The vector to multiply.
   * @return {Vector2} A reference to this vector.
   */
  multiply(t) {
    return this.x *= t.x, this.y *= t.y, this;
  }
  /**
   * Multiplies the given scalar value with all components of this instance.
   *
   * @param {number} scalar - The scalar to multiply.
   * @return {Vector2} A reference to this vector.
   */
  multiplyScalar(t) {
    return this.x *= t, this.y *= t, this;
  }
  /**
   * Divides this instance by the given vector.
   *
   * @param {Vector2} v - The vector to divide.
   * @return {Vector2} A reference to this vector.
   */
  divide(t) {
    return this.x /= t.x, this.y /= t.y, this;
  }
  /**
   * Divides this vector by the given scalar.
   *
   * @param {number} scalar - The scalar to divide.
   * @return {Vector2} A reference to this vector.
   */
  divideScalar(t) {
    return this.multiplyScalar(1 / t);
  }
  /**
   * Multiplies this vector (with an implicit 1 as the 3rd component) by
   * the given 3x3 matrix.
   *
   * @param {Matrix3} m - The matrix to apply.
   * @return {Vector2} A reference to this vector.
   */
  applyMatrix3(t) {
    const e = this.x, n = this.y, r = t.elements;
    return this.x = r[0] * e + r[3] * n + r[6], this.y = r[1] * e + r[4] * n + r[7], this;
  }
  /**
   * If this vector's x or y value is greater than the given vector's x or y
   * value, replace that value with the corresponding min value.
   *
   * @param {Vector2} v - The vector.
   * @return {Vector2} A reference to this vector.
   */
  min(t) {
    return this.x = Math.min(this.x, t.x), this.y = Math.min(this.y, t.y), this;
  }
  /**
   * If this vector's x or y value is less than the given vector's x or y
   * value, replace that value with the corresponding max value.
   *
   * @param {Vector2} v - The vector.
   * @return {Vector2} A reference to this vector.
   */
  max(t) {
    return this.x = Math.max(this.x, t.x), this.y = Math.max(this.y, t.y), this;
  }
  /**
   * If this vector's x or y value is greater than the max vector's x or y
   * value, it is replaced by the corresponding value.
   * If this vector's x or y value is less than the min vector's x or y value,
   * it is replaced by the corresponding value.
   *
   * @param {Vector2} min - The minimum x and y values.
   * @param {Vector2} max - The maximum x and y values in the desired range.
   * @return {Vector2} A reference to this vector.
   */
  clamp(t, e) {
    return this.x = te(this.x, t.x, e.x), this.y = te(this.y, t.y, e.y), this;
  }
  /**
   * If this vector's x or y values are greater than the max value, they are
   * replaced by the max value.
   * If this vector's x or y values are less than the min value, they are
   * replaced by the min value.
   *
   * @param {number} minVal - The minimum value the components will be clamped to.
   * @param {number} maxVal - The maximum value the components will be clamped to.
   * @return {Vector2} A reference to this vector.
   */
  clampScalar(t, e) {
    return this.x = te(this.x, t, e), this.y = te(this.y, t, e), this;
  }
  /**
   * If this vector's length is greater than the max value, it is replaced by
   * the max value.
   * If this vector's length is less than the min value, it is replaced by the
   * min value.
   *
   * @param {number} min - The minimum value the vector length will be clamped to.
   * @param {number} max - The maximum value the vector length will be clamped to.
   * @return {Vector2} A reference to this vector.
   */
  clampLength(t, e) {
    const n = this.length();
    return this.divideScalar(n || 1).multiplyScalar(te(n, t, e));
  }
  /**
   * The components of this vector are rounded down to the nearest integer value.
   *
   * @return {Vector2} A reference to this vector.
   */
  floor() {
    return this.x = Math.floor(this.x), this.y = Math.floor(this.y), this;
  }
  /**
   * The components of this vector are rounded up to the nearest integer value.
   *
   * @return {Vector2} A reference to this vector.
   */
  ceil() {
    return this.x = Math.ceil(this.x), this.y = Math.ceil(this.y), this;
  }
  /**
   * The components of this vector are rounded to the nearest integer value
   *
   * @return {Vector2} A reference to this vector.
   */
  round() {
    return this.x = Math.round(this.x), this.y = Math.round(this.y), this;
  }
  /**
   * The components of this vector are rounded towards zero (up if negative,
   * down if positive) to an integer value.
   *
   * @return {Vector2} A reference to this vector.
   */
  roundToZero() {
    return this.x = Math.trunc(this.x), this.y = Math.trunc(this.y), this;
  }
  /**
   * Inverts this vector - i.e. sets x = -x and y = -y.
   *
   * @return {Vector2} A reference to this vector.
   */
  negate() {
    return this.x = -this.x, this.y = -this.y, this;
  }
  /**
   * Calculates the dot product of the given vector with this instance.
   *
   * @param {Vector2} v - The vector to compute the dot product with.
   * @return {number} The result of the dot product.
   */
  dot(t) {
    return this.x * t.x + this.y * t.y;
  }
  /**
   * Calculates the cross product of the given vector with this instance.
   *
   * @param {Vector2} v - The vector to compute the cross product with.
   * @return {number} The result of the cross product.
   */
  cross(t) {
    return this.x * t.y - this.y * t.x;
  }
  /**
   * Computes the square of the Euclidean length (straight-line length) from
   * (0, 0) to (x, y). If you are comparing the lengths of vectors, you should
   * compare the length squared instead as it is slightly more efficient to calculate.
   *
   * @return {number} The square length of this vector.
   */
  lengthSq() {
    return this.x * this.x + this.y * this.y;
  }
  /**
   * Computes the  Euclidean length (straight-line length) from (0, 0) to (x, y).
   *
   * @return {number} The length of this vector.
   */
  length() {
    return Math.sqrt(this.x * this.x + this.y * this.y);
  }
  /**
   * Computes the Manhattan length of this vector.
   *
   * @return {number} The length of this vector.
   */
  manhattanLength() {
    return Math.abs(this.x) + Math.abs(this.y);
  }
  /**
   * Converts this vector to a unit vector - that is, sets it equal to a vector
   * with the same direction as this one, but with a vector length of `1`.
   *
   * @return {Vector2} A reference to this vector.
   */
  normalize() {
    return this.divideScalar(this.length() || 1);
  }
  /**
   * Computes the angle in radians of this vector with respect to the positive x-axis.
   *
   * @return {number} The angle in radians.
   */
  angle() {
    return Math.atan2(-this.y, -this.x) + Math.PI;
  }
  /**
   * Returns the angle between the given vector and this instance in radians.
   *
   * @param {Vector2} v - The vector to compute the angle with.
   * @return {number} The angle in radians.
   */
  angleTo(t) {
    const e = Math.sqrt(this.lengthSq() * t.lengthSq());
    if (e === 0) return Math.PI / 2;
    const n = this.dot(t) / e;
    return Math.acos(te(n, -1, 1));
  }
  /**
   * Computes the distance from the given vector to this instance.
   *
   * @param {Vector2} v - The vector to compute the distance to.
   * @return {number} The distance.
   */
  distanceTo(t) {
    return Math.sqrt(this.distanceToSquared(t));
  }
  /**
   * Computes the squared distance from the given vector to this instance.
   * If you are just comparing the distance with another distance, you should compare
   * the distance squared instead as it is slightly more efficient to calculate.
   *
   * @param {Vector2} v - The vector to compute the squared distance to.
   * @return {number} The squared distance.
   */
  distanceToSquared(t) {
    const e = this.x - t.x, n = this.y - t.y;
    return e * e + n * n;
  }
  /**
   * Computes the Manhattan distance from the given vector to this instance.
   *
   * @param {Vector2} v - The vector to compute the Manhattan distance to.
   * @return {number} The Manhattan distance.
   */
  manhattanDistanceTo(t) {
    return Math.abs(this.x - t.x) + Math.abs(this.y - t.y);
  }
  /**
   * Sets this vector to a vector with the same direction as this one, but
   * with the specified length.
   *
   * @param {number} length - The new length of this vector.
   * @return {Vector2} A reference to this vector.
   */
  setLength(t) {
    return this.normalize().multiplyScalar(t);
  }
  /**
   * Linearly interpolates between the given vector and this instance, where
   * alpha is the percent distance along the line - alpha = 0 will be this
   * vector, and alpha = 1 will be the given one.
   *
   * @param {Vector2} v - The vector to interpolate towards.
   * @param {number} alpha - The interpolation factor, typically in the closed interval `[0, 1]`.
   * @return {Vector2} A reference to this vector.
   */
  lerp(t, e) {
    return this.x += (t.x - this.x) * e, this.y += (t.y - this.y) * e, this;
  }
  /**
   * Linearly interpolates between the given vectors, where alpha is the percent
   * distance along the line - alpha = 0 will be first vector, and alpha = 1 will
   * be the second one. The result is stored in this instance.
   *
   * @param {Vector2} v1 - The first vector.
   * @param {Vector2} v2 - The second vector.
   * @param {number} alpha - The interpolation factor, typically in the closed interval `[0, 1]`.
   * @return {Vector2} A reference to this vector.
   */
  lerpVectors(t, e, n) {
    return this.x = t.x + (e.x - t.x) * n, this.y = t.y + (e.y - t.y) * n, this;
  }
  /**
   * Returns `true` if this vector is equal with the given one.
   *
   * @param {Vector2} v - The vector to test for equality.
   * @return {boolean} Whether this vector is equal with the given one.
   */
  equals(t) {
    return t.x === this.x && t.y === this.y;
  }
  /**
   * Sets this vector's x value to be `array[ offset ]` and y
   * value to be `array[ offset + 1 ]`.
   *
   * @param {Array<number>} array - An array holding the vector component values.
   * @param {number} [offset=0] - The offset into the array.
   * @return {Vector2} A reference to this vector.
   */
  fromArray(t, e = 0) {
    return this.x = t[e], this.y = t[e + 1], this;
  }
  /**
   * Writes the components of this vector to the given array. If no array is provided,
   * the method returns a new instance.
   *
   * @param {Array<number>} [array=[]] - The target array holding the vector components.
   * @param {number} [offset=0] - Index of the first element in the array.
   * @return {Array<number>} The vector components.
   */
  toArray(t = [], e = 0) {
    return t[e] = this.x, t[e + 1] = this.y, t;
  }
  /**
   * Sets the components of this vector from the given buffer attribute.
   *
   * @param {BufferAttribute} attribute - The buffer attribute holding vector data.
   * @param {number} index - The index into the attribute.
   * @return {Vector2} A reference to this vector.
   */
  fromBufferAttribute(t, e) {
    return this.x = t.getX(e), this.y = t.getY(e), this;
  }
  /**
   * Rotates this vector around the given center by the given angle.
   *
   * @param {Vector2} center - The point around which to rotate.
   * @param {number} angle - The angle to rotate, in radians.
   * @return {Vector2} A reference to this vector.
   */
  rotateAround(t, e) {
    const n = Math.cos(e), r = Math.sin(e), s = this.x - t.x, a = this.y - t.y;
    return this.x = s * n - a * r + t.x, this.y = s * r + a * n + t.y, this;
  }
  /**
   * Sets each component of this vector to a pseudo-random value between `0` and
   * `1`, excluding `1`.
   *
   * @return {Vector2} A reference to this vector.
   */
  random() {
    return this.x = Math.random(), this.y = Math.random(), this;
  }
  *[Symbol.iterator]() {
    yield this.x, yield this.y;
  }
}
class is {
  /**
   * Constructs a new quaternion.
   *
   * @param {number} [x=0] - The x value of this quaternion.
   * @param {number} [y=0] - The y value of this quaternion.
   * @param {number} [z=0] - The z value of this quaternion.
   * @param {number} [w=1] - The w value of this quaternion.
   */
  constructor(t = 0, e = 0, n = 0, r = 1) {
    this.isQuaternion = !0, this._x = t, this._y = e, this._z = n, this._w = r;
  }
  /**
   * Interpolates between two quaternions via SLERP. This implementation assumes the
   * quaternion data are managed  in flat arrays.
   *
   * @param {Array<number>} dst - The destination array.
   * @param {number} dstOffset - An offset into the destination array.
   * @param {Array<number>} src0 - The source array of the first quaternion.
   * @param {number} srcOffset0 - An offset into the first source array.
   * @param {Array<number>} src1 -  The source array of the second quaternion.
   * @param {number} srcOffset1 - An offset into the second source array.
   * @param {number} t - The interpolation factor in the range `[0,1]`.
   * @see {@link Quaternion#slerp}
   */
  static slerpFlat(t, e, n, r, s, a, o) {
    let c = n[r + 0], l = n[r + 1], u = n[r + 2], f = n[r + 3];
    const d = s[a + 0], p = s[a + 1], v = s[a + 2], E = s[a + 3];
    if (o === 0) {
      t[e + 0] = c, t[e + 1] = l, t[e + 2] = u, t[e + 3] = f;
      return;
    }
    if (o === 1) {
      t[e + 0] = d, t[e + 1] = p, t[e + 2] = v, t[e + 3] = E;
      return;
    }
    if (f !== E || c !== d || l !== p || u !== v) {
      let g = 1 - o;
      const m = c * d + l * p + u * v + f * E, b = m >= 0 ? 1 : -1, T = 1 - m * m;
      if (T > Number.EPSILON) {
        const h = Math.sqrt(T), _ = Math.atan2(h, m * b);
        g = Math.sin(g * _) / h, o = Math.sin(o * _) / h;
      }
      const y = o * b;
      if (c = c * g + d * y, l = l * g + p * y, u = u * g + v * y, f = f * g + E * y, g === 1 - o) {
        const h = 1 / Math.sqrt(c * c + l * l + u * u + f * f);
        c *= h, l *= h, u *= h, f *= h;
      }
    }
    t[e] = c, t[e + 1] = l, t[e + 2] = u, t[e + 3] = f;
  }
  /**
   * Multiplies two quaternions. This implementation assumes the quaternion data are managed
   * in flat arrays.
   *
   * @param {Array<number>} dst - The destination array.
   * @param {number} dstOffset - An offset into the destination array.
   * @param {Array<number>} src0 - The source array of the first quaternion.
   * @param {number} srcOffset0 - An offset into the first source array.
   * @param {Array<number>} src1 -  The source array of the second quaternion.
   * @param {number} srcOffset1 - An offset into the second source array.
   * @return {Array<number>} The destination array.
   * @see {@link Quaternion#multiplyQuaternions}.
   */
  static multiplyQuaternionsFlat(t, e, n, r, s, a) {
    const o = n[r], c = n[r + 1], l = n[r + 2], u = n[r + 3], f = s[a], d = s[a + 1], p = s[a + 2], v = s[a + 3];
    return t[e] = o * v + u * f + c * p - l * d, t[e + 1] = c * v + u * d + l * f - o * p, t[e + 2] = l * v + u * p + o * d - c * f, t[e + 3] = u * v - o * f - c * d - l * p, t;
  }
  /**
   * The x value of this quaternion.
   *
   * @type {number}
   * @default 0
   */
  get x() {
    return this._x;
  }
  set x(t) {
    this._x = t, this._onChangeCallback();
  }
  /**
   * The y value of this quaternion.
   *
   * @type {number}
   * @default 0
   */
  get y() {
    return this._y;
  }
  set y(t) {
    this._y = t, this._onChangeCallback();
  }
  /**
   * The z value of this quaternion.
   *
   * @type {number}
   * @default 0
   */
  get z() {
    return this._z;
  }
  set z(t) {
    this._z = t, this._onChangeCallback();
  }
  /**
   * The w value of this quaternion.
   *
   * @type {number}
   * @default 1
   */
  get w() {
    return this._w;
  }
  set w(t) {
    this._w = t, this._onChangeCallback();
  }
  /**
   * Sets the quaternion components.
   *
   * @param {number} x - The x value of this quaternion.
   * @param {number} y - The y value of this quaternion.
   * @param {number} z - The z value of this quaternion.
   * @param {number} w - The w value of this quaternion.
   * @return {Quaternion} A reference to this quaternion.
   */
  set(t, e, n, r) {
    return this._x = t, this._y = e, this._z = n, this._w = r, this._onChangeCallback(), this;
  }
  /**
   * Returns a new quaternion with copied values from this instance.
   *
   * @return {Quaternion} A clone of this instance.
   */
  clone() {
    return new this.constructor(this._x, this._y, this._z, this._w);
  }
  /**
   * Copies the values of the given quaternion to this instance.
   *
   * @param {Quaternion} quaternion - The quaternion to copy.
   * @return {Quaternion} A reference to this quaternion.
   */
  copy(t) {
    return this._x = t.x, this._y = t.y, this._z = t.z, this._w = t.w, this._onChangeCallback(), this;
  }
  /**
   * Sets this quaternion from the rotation specified by the given
   * Euler angles.
   *
   * @param {Euler} euler - The Euler angles.
   * @param {boolean} [update=true] - Whether the internal `onChange` callback should be executed or not.
   * @return {Quaternion} A reference to this quaternion.
   */
  setFromEuler(t, e = !0) {
    const n = t._x, r = t._y, s = t._z, a = t._order, o = Math.cos, c = Math.sin, l = o(n / 2), u = o(r / 2), f = o(s / 2), d = c(n / 2), p = c(r / 2), v = c(s / 2);
    switch (a) {
      case "XYZ":
        this._x = d * u * f + l * p * v, this._y = l * p * f - d * u * v, this._z = l * u * v + d * p * f, this._w = l * u * f - d * p * v;
        break;
      case "YXZ":
        this._x = d * u * f + l * p * v, this._y = l * p * f - d * u * v, this._z = l * u * v - d * p * f, this._w = l * u * f + d * p * v;
        break;
      case "ZXY":
        this._x = d * u * f - l * p * v, this._y = l * p * f + d * u * v, this._z = l * u * v + d * p * f, this._w = l * u * f - d * p * v;
        break;
      case "ZYX":
        this._x = d * u * f - l * p * v, this._y = l * p * f + d * u * v, this._z = l * u * v - d * p * f, this._w = l * u * f + d * p * v;
        break;
      case "YZX":
        this._x = d * u * f + l * p * v, this._y = l * p * f + d * u * v, this._z = l * u * v - d * p * f, this._w = l * u * f - d * p * v;
        break;
      case "XZY":
        this._x = d * u * f - l * p * v, this._y = l * p * f - d * u * v, this._z = l * u * v + d * p * f, this._w = l * u * f + d * p * v;
        break;
      default:
        console.warn("THREE.Quaternion: .setFromEuler() encountered an unknown order: " + a);
    }
    return e === !0 && this._onChangeCallback(), this;
  }
  /**
   * Sets this quaternion from the given axis and angle.
   *
   * @param {Vector3} axis - The normalized axis.
   * @param {number} angle - The angle in radians.
   * @return {Quaternion} A reference to this quaternion.
   */
  setFromAxisAngle(t, e) {
    const n = e / 2, r = Math.sin(n);
    return this._x = t.x * r, this._y = t.y * r, this._z = t.z * r, this._w = Math.cos(n), this._onChangeCallback(), this;
  }
  /**
   * Sets this quaternion from the given rotation matrix.
   *
   * @param {Matrix4} m - A 4x4 matrix of which the upper 3x3 of matrix is a pure rotation matrix (i.e. unscaled).
   * @return {Quaternion} A reference to this quaternion.
   */
  setFromRotationMatrix(t) {
    const e = t.elements, n = e[0], r = e[4], s = e[8], a = e[1], o = e[5], c = e[9], l = e[2], u = e[6], f = e[10], d = n + o + f;
    if (d > 0) {
      const p = 0.5 / Math.sqrt(d + 1);
      this._w = 0.25 / p, this._x = (u - c) * p, this._y = (s - l) * p, this._z = (a - r) * p;
    } else if (n > o && n > f) {
      const p = 2 * Math.sqrt(1 + n - o - f);
      this._w = (u - c) / p, this._x = 0.25 * p, this._y = (r + a) / p, this._z = (s + l) / p;
    } else if (o > f) {
      const p = 2 * Math.sqrt(1 + o - n - f);
      this._w = (s - l) / p, this._x = (r + a) / p, this._y = 0.25 * p, this._z = (c + u) / p;
    } else {
      const p = 2 * Math.sqrt(1 + f - n - o);
      this._w = (a - r) / p, this._x = (s + l) / p, this._y = (c + u) / p, this._z = 0.25 * p;
    }
    return this._onChangeCallback(), this;
  }
  /**
   * Sets this quaternion to the rotation required to rotate the direction vector
   * `vFrom` to the direction vector `vTo`.
   *
   * @param {Vector3} vFrom - The first (normalized) direction vector.
   * @param {Vector3} vTo - The second (normalized) direction vector.
   * @return {Quaternion} A reference to this quaternion.
   */
  setFromUnitVectors(t, e) {
    let n = t.dot(e) + 1;
    return n < 1e-8 ? (n = 0, Math.abs(t.x) > Math.abs(t.z) ? (this._x = -t.y, this._y = t.x, this._z = 0, this._w = n) : (this._x = 0, this._y = -t.z, this._z = t.y, this._w = n)) : (this._x = t.y * e.z - t.z * e.y, this._y = t.z * e.x - t.x * e.z, this._z = t.x * e.y - t.y * e.x, this._w = n), this.normalize();
  }
  /**
   * Returns the angle between this quaternion and the given one in radians.
   *
   * @param {Quaternion} q - The quaternion to compute the angle with.
   * @return {number} The angle in radians.
   */
  angleTo(t) {
    return 2 * Math.acos(Math.abs(te(this.dot(t), -1, 1)));
  }
  /**
   * Rotates this quaternion by a given angular step to the given quaternion.
   * The method ensures that the final quaternion will not overshoot `q`.
   *
   * @param {Quaternion} q - The target quaternion.
   * @param {number} step - The angular step in radians.
   * @return {Quaternion} A reference to this quaternion.
   */
  rotateTowards(t, e) {
    const n = this.angleTo(t);
    if (n === 0) return this;
    const r = Math.min(1, e / n);
    return this.slerp(t, r), this;
  }
  /**
   * Sets this quaternion to the identity quaternion; that is, to the
   * quaternion that represents "no rotation".
   *
   * @return {Quaternion} A reference to this quaternion.
   */
  identity() {
    return this.set(0, 0, 0, 1);
  }
  /**
   * Inverts this quaternion via {@link Quaternion#conjugate}. The
   * quaternion is assumed to have unit length.
   *
   * @return {Quaternion} A reference to this quaternion.
   */
  invert() {
    return this.conjugate();
  }
  /**
   * Returns the rotational conjugate of this quaternion. The conjugate of a
   * quaternion represents the same rotation in the opposite direction about
   * the rotational axis.
   *
   * @return {Quaternion} A reference to this quaternion.
   */
  conjugate() {
    return this._x *= -1, this._y *= -1, this._z *= -1, this._onChangeCallback(), this;
  }
  /**
   * Calculates the dot product of this quaternion and the given one.
   *
   * @param {Quaternion} v - The quaternion to compute the dot product with.
   * @return {number} The result of the dot product.
   */
  dot(t) {
    return this._x * t._x + this._y * t._y + this._z * t._z + this._w * t._w;
  }
  /**
   * Computes the squared Euclidean length (straight-line length) of this quaternion,
   * considered as a 4 dimensional vector. This can be useful if you are comparing the
   * lengths of two quaternions, as this is a slightly more efficient calculation than
   * {@link Quaternion#length}.
   *
   * @return {number} The squared Euclidean length.
   */
  lengthSq() {
    return this._x * this._x + this._y * this._y + this._z * this._z + this._w * this._w;
  }
  /**
   * Computes the Euclidean length (straight-line length) of this quaternion,
   * considered as a 4 dimensional vector.
   *
   * @return {number} The Euclidean length.
   */
  length() {
    return Math.sqrt(this._x * this._x + this._y * this._y + this._z * this._z + this._w * this._w);
  }
  /**
   * Normalizes this quaternion - that is, calculated the quaternion that performs
   * the same rotation as this one, but has a length equal to `1`.
   *
   * @return {Quaternion} A reference to this quaternion.
   */
  normalize() {
    let t = this.length();
    return t === 0 ? (this._x = 0, this._y = 0, this._z = 0, this._w = 1) : (t = 1 / t, this._x = this._x * t, this._y = this._y * t, this._z = this._z * t, this._w = this._w * t), this._onChangeCallback(), this;
  }
  /**
   * Multiplies this quaternion by the given one.
   *
   * @param {Quaternion} q - The quaternion.
   * @return {Quaternion} A reference to this quaternion.
   */
  multiply(t) {
    return this.multiplyQuaternions(this, t);
  }
  /**
   * Pre-multiplies this quaternion by the given one.
   *
   * @param {Quaternion} q - The quaternion.
   * @return {Quaternion} A reference to this quaternion.
   */
  premultiply(t) {
    return this.multiplyQuaternions(t, this);
  }
  /**
   * Multiplies the given quaternions and stores the result in this instance.
   *
   * @param {Quaternion} a - The first quaternion.
   * @param {Quaternion} b - The second quaternion.
   * @return {Quaternion} A reference to this quaternion.
   */
  multiplyQuaternions(t, e) {
    const n = t._x, r = t._y, s = t._z, a = t._w, o = e._x, c = e._y, l = e._z, u = e._w;
    return this._x = n * u + a * o + r * l - s * c, this._y = r * u + a * c + s * o - n * l, this._z = s * u + a * l + n * c - r * o, this._w = a * u - n * o - r * c - s * l, this._onChangeCallback(), this;
  }
  /**
   * Performs a spherical linear interpolation between quaternions.
   *
   * @param {Quaternion} qb - The target quaternion.
   * @param {number} t - The interpolation factor in the closed interval `[0, 1]`.
   * @return {Quaternion} A reference to this quaternion.
   */
  slerp(t, e) {
    if (e === 0) return this;
    if (e === 1) return this.copy(t);
    const n = this._x, r = this._y, s = this._z, a = this._w;
    let o = a * t._w + n * t._x + r * t._y + s * t._z;
    if (o < 0 ? (this._w = -t._w, this._x = -t._x, this._y = -t._y, this._z = -t._z, o = -o) : this.copy(t), o >= 1)
      return this._w = a, this._x = n, this._y = r, this._z = s, this;
    const c = 1 - o * o;
    if (c <= Number.EPSILON) {
      const p = 1 - e;
      return this._w = p * a + e * this._w, this._x = p * n + e * this._x, this._y = p * r + e * this._y, this._z = p * s + e * this._z, this.normalize(), this;
    }
    const l = Math.sqrt(c), u = Math.atan2(l, o), f = Math.sin((1 - e) * u) / l, d = Math.sin(e * u) / l;
    return this._w = a * f + this._w * d, this._x = n * f + this._x * d, this._y = r * f + this._y * d, this._z = s * f + this._z * d, this._onChangeCallback(), this;
  }
  /**
   * Performs a spherical linear interpolation between the given quaternions
   * and stores the result in this quaternion.
   *
   * @param {Quaternion} qa - The source quaternion.
   * @param {Quaternion} qb - The target quaternion.
   * @param {number} t - The interpolation factor in the closed interval `[0, 1]`.
   * @return {Quaternion} A reference to this quaternion.
   */
  slerpQuaternions(t, e, n) {
    return this.copy(t).slerp(e, n);
  }
  /**
   * Sets this quaternion to a uniformly random, normalized quaternion.
   *
   * @return {Quaternion} A reference to this quaternion.
   */
  random() {
    const t = 2 * Math.PI * Math.random(), e = 2 * Math.PI * Math.random(), n = Math.random(), r = Math.sqrt(1 - n), s = Math.sqrt(n);
    return this.set(
      r * Math.sin(t),
      r * Math.cos(t),
      s * Math.sin(e),
      s * Math.cos(e)
    );
  }
  /**
   * Returns `true` if this quaternion is equal with the given one.
   *
   * @param {Quaternion} quaternion - The quaternion to test for equality.
   * @return {boolean} Whether this quaternion is equal with the given one.
   */
  equals(t) {
    return t._x === this._x && t._y === this._y && t._z === this._z && t._w === this._w;
  }
  /**
   * Sets this quaternion's components from the given array.
   *
   * @param {Array<number>} array - An array holding the quaternion component values.
   * @param {number} [offset=0] - The offset into the array.
   * @return {Quaternion} A reference to this quaternion.
   */
  fromArray(t, e = 0) {
    return this._x = t[e], this._y = t[e + 1], this._z = t[e + 2], this._w = t[e + 3], this._onChangeCallback(), this;
  }
  /**
   * Writes the components of this quaternion to the given array. If no array is provided,
   * the method returns a new instance.
   *
   * @param {Array<number>} [array=[]] - The target array holding the quaternion components.
   * @param {number} [offset=0] - Index of the first element in the array.
   * @return {Array<number>} The quaternion components.
   */
  toArray(t = [], e = 0) {
    return t[e] = this._x, t[e + 1] = this._y, t[e + 2] = this._z, t[e + 3] = this._w, t;
  }
  /**
   * Sets the components of this quaternion from the given buffer attribute.
   *
   * @param {BufferAttribute} attribute - The buffer attribute holding quaternion data.
   * @param {number} index - The index into the attribute.
   * @return {Quaternion} A reference to this quaternion.
   */
  fromBufferAttribute(t, e) {
    return this._x = t.getX(e), this._y = t.getY(e), this._z = t.getZ(e), this._w = t.getW(e), this._onChangeCallback(), this;
  }
  /**
   * This methods defines the serialization result of this class. Returns the
   * numerical elements of this quaternion in an array of format `[x, y, z, w]`.
   *
   * @return {Array<number>} The serialized quaternion.
   */
  toJSON() {
    return this.toArray();
  }
  _onChange(t) {
    return this._onChangeCallback = t, this;
  }
  _onChangeCallback() {
  }
  *[Symbol.iterator]() {
    yield this._x, yield this._y, yield this._z, yield this._w;
  }
}
class V {
  /**
   * Constructs a new 3D vector.
   *
   * @param {number} [x=0] - The x value of this vector.
   * @param {number} [y=0] - The y value of this vector.
   * @param {number} [z=0] - The z value of this vector.
   */
  constructor(t = 0, e = 0, n = 0) {
    V.prototype.isVector3 = !0, this.x = t, this.y = e, this.z = n;
  }
  /**
   * Sets the vector components.
   *
   * @param {number} x - The value of the x component.
   * @param {number} y - The value of the y component.
   * @param {number} z - The value of the z component.
   * @return {Vector3} A reference to this vector.
   */
  set(t, e, n) {
    return n === void 0 && (n = this.z), this.x = t, this.y = e, this.z = n, this;
  }
  /**
   * Sets the vector components to the same value.
   *
   * @param {number} scalar - The value to set for all vector components.
   * @return {Vector3} A reference to this vector.
   */
  setScalar(t) {
    return this.x = t, this.y = t, this.z = t, this;
  }
  /**
   * Sets the vector's x component to the given value
   *
   * @param {number} x - The value to set.
   * @return {Vector3} A reference to this vector.
   */
  setX(t) {
    return this.x = t, this;
  }
  /**
   * Sets the vector's y component to the given value
   *
   * @param {number} y - The value to set.
   * @return {Vector3} A reference to this vector.
   */
  setY(t) {
    return this.y = t, this;
  }
  /**
   * Sets the vector's z component to the given value
   *
   * @param {number} z - The value to set.
   * @return {Vector3} A reference to this vector.
   */
  setZ(t) {
    return this.z = t, this;
  }
  /**
   * Allows to set a vector component with an index.
   *
   * @param {number} index - The component index. `0` equals to x, `1` equals to y, `2` equals to z.
   * @param {number} value - The value to set.
   * @return {Vector3} A reference to this vector.
   */
  setComponent(t, e) {
    switch (t) {
      case 0:
        this.x = e;
        break;
      case 1:
        this.y = e;
        break;
      case 2:
        this.z = e;
        break;
      default:
        throw new Error("index is out of range: " + t);
    }
    return this;
  }
  /**
   * Returns the value of the vector component which matches the given index.
   *
   * @param {number} index - The component index. `0` equals to x, `1` equals to y, `2` equals to z.
   * @return {number} A vector component value.
   */
  getComponent(t) {
    switch (t) {
      case 0:
        return this.x;
      case 1:
        return this.y;
      case 2:
        return this.z;
      default:
        throw new Error("index is out of range: " + t);
    }
  }
  /**
   * Returns a new vector with copied values from this instance.
   *
   * @return {Vector3} A clone of this instance.
   */
  clone() {
    return new this.constructor(this.x, this.y, this.z);
  }
  /**
   * Copies the values of the given vector to this instance.
   *
   * @param {Vector3} v - The vector to copy.
   * @return {Vector3} A reference to this vector.
   */
  copy(t) {
    return this.x = t.x, this.y = t.y, this.z = t.z, this;
  }
  /**
   * Adds the given vector to this instance.
   *
   * @param {Vector3} v - The vector to add.
   * @return {Vector3} A reference to this vector.
   */
  add(t) {
    return this.x += t.x, this.y += t.y, this.z += t.z, this;
  }
  /**
   * Adds the given scalar value to all components of this instance.
   *
   * @param {number} s - The scalar to add.
   * @return {Vector3} A reference to this vector.
   */
  addScalar(t) {
    return this.x += t, this.y += t, this.z += t, this;
  }
  /**
   * Adds the given vectors and stores the result in this instance.
   *
   * @param {Vector3} a - The first vector.
   * @param {Vector3} b - The second vector.
   * @return {Vector3} A reference to this vector.
   */
  addVectors(t, e) {
    return this.x = t.x + e.x, this.y = t.y + e.y, this.z = t.z + e.z, this;
  }
  /**
   * Adds the given vector scaled by the given factor to this instance.
   *
   * @param {Vector3|Vector4} v - The vector.
   * @param {number} s - The factor that scales `v`.
   * @return {Vector3} A reference to this vector.
   */
  addScaledVector(t, e) {
    return this.x += t.x * e, this.y += t.y * e, this.z += t.z * e, this;
  }
  /**
   * Subtracts the given vector from this instance.
   *
   * @param {Vector3} v - The vector to subtract.
   * @return {Vector3} A reference to this vector.
   */
  sub(t) {
    return this.x -= t.x, this.y -= t.y, this.z -= t.z, this;
  }
  /**
   * Subtracts the given scalar value from all components of this instance.
   *
   * @param {number} s - The scalar to subtract.
   * @return {Vector3} A reference to this vector.
   */
  subScalar(t) {
    return this.x -= t, this.y -= t, this.z -= t, this;
  }
  /**
   * Subtracts the given vectors and stores the result in this instance.
   *
   * @param {Vector3} a - The first vector.
   * @param {Vector3} b - The second vector.
   * @return {Vector3} A reference to this vector.
   */
  subVectors(t, e) {
    return this.x = t.x - e.x, this.y = t.y - e.y, this.z = t.z - e.z, this;
  }
  /**
   * Multiplies the given vector with this instance.
   *
   * @param {Vector3} v - The vector to multiply.
   * @return {Vector3} A reference to this vector.
   */
  multiply(t) {
    return this.x *= t.x, this.y *= t.y, this.z *= t.z, this;
  }
  /**
   * Multiplies the given scalar value with all components of this instance.
   *
   * @param {number} scalar - The scalar to multiply.
   * @return {Vector3} A reference to this vector.
   */
  multiplyScalar(t) {
    return this.x *= t, this.y *= t, this.z *= t, this;
  }
  /**
   * Multiplies the given vectors and stores the result in this instance.
   *
   * @param {Vector3} a - The first vector.
   * @param {Vector3} b - The second vector.
   * @return {Vector3} A reference to this vector.
   */
  multiplyVectors(t, e) {
    return this.x = t.x * e.x, this.y = t.y * e.y, this.z = t.z * e.z, this;
  }
  /**
   * Applies the given Euler rotation to this vector.
   *
   * @param {Euler} euler - The Euler angles.
   * @return {Vector3} A reference to this vector.
   */
  applyEuler(t) {
    return this.applyQuaternion(lc.setFromEuler(t));
  }
  /**
   * Applies a rotation specified by an axis and an angle to this vector.
   *
   * @param {Vector3} axis - A normalized vector representing the rotation axis.
   * @param {number} angle - The angle in radians.
   * @return {Vector3} A reference to this vector.
   */
  applyAxisAngle(t, e) {
    return this.applyQuaternion(lc.setFromAxisAngle(t, e));
  }
  /**
   * Multiplies this vector with the given 3x3 matrix.
   *
   * @param {Matrix3} m - The 3x3 matrix.
   * @return {Vector3} A reference to this vector.
   */
  applyMatrix3(t) {
    const e = this.x, n = this.y, r = this.z, s = t.elements;
    return this.x = s[0] * e + s[3] * n + s[6] * r, this.y = s[1] * e + s[4] * n + s[7] * r, this.z = s[2] * e + s[5] * n + s[8] * r, this;
  }
  /**
   * Multiplies this vector by the given normal matrix and normalizes
   * the result.
   *
   * @param {Matrix3} m - The normal matrix.
   * @return {Vector3} A reference to this vector.
   */
  applyNormalMatrix(t) {
    return this.applyMatrix3(t).normalize();
  }
  /**
   * Multiplies this vector (with an implicit 1 in the 4th dimension) by m, and
   * divides by perspective.
   *
   * @param {Matrix4} m - The matrix to apply.
   * @return {Vector3} A reference to this vector.
   */
  applyMatrix4(t) {
    const e = this.x, n = this.y, r = this.z, s = t.elements, a = 1 / (s[3] * e + s[7] * n + s[11] * r + s[15]);
    return this.x = (s[0] * e + s[4] * n + s[8] * r + s[12]) * a, this.y = (s[1] * e + s[5] * n + s[9] * r + s[13]) * a, this.z = (s[2] * e + s[6] * n + s[10] * r + s[14]) * a, this;
  }
  /**
   * Applies the given Quaternion to this vector.
   *
   * @param {Quaternion} q - The Quaternion.
   * @return {Vector3} A reference to this vector.
   */
  applyQuaternion(t) {
    const e = this.x, n = this.y, r = this.z, s = t.x, a = t.y, o = t.z, c = t.w, l = 2 * (a * r - o * n), u = 2 * (o * e - s * r), f = 2 * (s * n - a * e);
    return this.x = e + c * l + a * f - o * u, this.y = n + c * u + o * l - s * f, this.z = r + c * f + s * u - a * l, this;
  }
  /**
   * Projects this vector from world space into the camera's normalized
   * device coordinate (NDC) space.
   *
   * @param {Camera} camera - The camera.
   * @return {Vector3} A reference to this vector.
   */
  project(t) {
    return this.applyMatrix4(t.matrixWorldInverse).applyMatrix4(t.projectionMatrix);
  }
  /**
   * Unprojects this vector from the camera's normalized device coordinate (NDC)
   * space into world space.
   *
   * @param {Camera} camera - The camera.
   * @return {Vector3} A reference to this vector.
   */
  unproject(t) {
    return this.applyMatrix4(t.projectionMatrixInverse).applyMatrix4(t.matrixWorld);
  }
  /**
   * Transforms the direction of this vector by a matrix (the upper left 3 x 3
   * subset of the given 4x4 matrix and then normalizes the result.
   *
   * @param {Matrix4} m - The matrix.
   * @return {Vector3} A reference to this vector.
   */
  transformDirection(t) {
    const e = this.x, n = this.y, r = this.z, s = t.elements;
    return this.x = s[0] * e + s[4] * n + s[8] * r, this.y = s[1] * e + s[5] * n + s[9] * r, this.z = s[2] * e + s[6] * n + s[10] * r, this.normalize();
  }
  /**
   * Divides this instance by the given vector.
   *
   * @param {Vector3} v - The vector to divide.
   * @return {Vector3} A reference to this vector.
   */
  divide(t) {
    return this.x /= t.x, this.y /= t.y, this.z /= t.z, this;
  }
  /**
   * Divides this vector by the given scalar.
   *
   * @param {number} scalar - The scalar to divide.
   * @return {Vector3} A reference to this vector.
   */
  divideScalar(t) {
    return this.multiplyScalar(1 / t);
  }
  /**
   * If this vector's x, y or z value is greater than the given vector's x, y or z
   * value, replace that value with the corresponding min value.
   *
   * @param {Vector3} v - The vector.
   * @return {Vector3} A reference to this vector.
   */
  min(t) {
    return this.x = Math.min(this.x, t.x), this.y = Math.min(this.y, t.y), this.z = Math.min(this.z, t.z), this;
  }
  /**
   * If this vector's x, y or z value is less than the given vector's x, y or z
   * value, replace that value with the corresponding max value.
   *
   * @param {Vector3} v - The vector.
   * @return {Vector3} A reference to this vector.
   */
  max(t) {
    return this.x = Math.max(this.x, t.x), this.y = Math.max(this.y, t.y), this.z = Math.max(this.z, t.z), this;
  }
  /**
   * If this vector's x, y or z value is greater than the max vector's x, y or z
   * value, it is replaced by the corresponding value.
   * If this vector's x, y or z value is less than the min vector's x, y or z value,
   * it is replaced by the corresponding value.
   *
   * @param {Vector3} min - The minimum x, y and z values.
   * @param {Vector3} max - The maximum x, y and z values in the desired range.
   * @return {Vector3} A reference to this vector.
   */
  clamp(t, e) {
    return this.x = te(this.x, t.x, e.x), this.y = te(this.y, t.y, e.y), this.z = te(this.z, t.z, e.z), this;
  }
  /**
   * If this vector's x, y or z values are greater than the max value, they are
   * replaced by the max value.
   * If this vector's x, y or z values are less than the min value, they are
   * replaced by the min value.
   *
   * @param {number} minVal - The minimum value the components will be clamped to.
   * @param {number} maxVal - The maximum value the components will be clamped to.
   * @return {Vector3} A reference to this vector.
   */
  clampScalar(t, e) {
    return this.x = te(this.x, t, e), this.y = te(this.y, t, e), this.z = te(this.z, t, e), this;
  }
  /**
   * If this vector's length is greater than the max value, it is replaced by
   * the max value.
   * If this vector's length is less than the min value, it is replaced by the
   * min value.
   *
   * @param {number} min - The minimum value the vector length will be clamped to.
   * @param {number} max - The maximum value the vector length will be clamped to.
   * @return {Vector3} A reference to this vector.
   */
  clampLength(t, e) {
    const n = this.length();
    return this.divideScalar(n || 1).multiplyScalar(te(n, t, e));
  }
  /**
   * The components of this vector are rounded down to the nearest integer value.
   *
   * @return {Vector3} A reference to this vector.
   */
  floor() {
    return this.x = Math.floor(this.x), this.y = Math.floor(this.y), this.z = Math.floor(this.z), this;
  }
  /**
   * The components of this vector are rounded up to the nearest integer value.
   *
   * @return {Vector3} A reference to this vector.
   */
  ceil() {
    return this.x = Math.ceil(this.x), this.y = Math.ceil(this.y), this.z = Math.ceil(this.z), this;
  }
  /**
   * The components of this vector are rounded to the nearest integer value
   *
   * @return {Vector3} A reference to this vector.
   */
  round() {
    return this.x = Math.round(this.x), this.y = Math.round(this.y), this.z = Math.round(this.z), this;
  }
  /**
   * The components of this vector are rounded towards zero (up if negative,
   * down if positive) to an integer value.
   *
   * @return {Vector3} A reference to this vector.
   */
  roundToZero() {
    return this.x = Math.trunc(this.x), this.y = Math.trunc(this.y), this.z = Math.trunc(this.z), this;
  }
  /**
   * Inverts this vector - i.e. sets x = -x, y = -y and z = -z.
   *
   * @return {Vector3} A reference to this vector.
   */
  negate() {
    return this.x = -this.x, this.y = -this.y, this.z = -this.z, this;
  }
  /**
   * Calculates the dot product of the given vector with this instance.
   *
   * @param {Vector3} v - The vector to compute the dot product with.
   * @return {number} The result of the dot product.
   */
  dot(t) {
    return this.x * t.x + this.y * t.y + this.z * t.z;
  }
  // TODO lengthSquared?
  /**
   * Computes the square of the Euclidean length (straight-line length) from
   * (0, 0, 0) to (x, y, z). If you are comparing the lengths of vectors, you should
   * compare the length squared instead as it is slightly more efficient to calculate.
   *
   * @return {number} The square length of this vector.
   */
  lengthSq() {
    return this.x * this.x + this.y * this.y + this.z * this.z;
  }
  /**
   * Computes the  Euclidean length (straight-line length) from (0, 0, 0) to (x, y, z).
   *
   * @return {number} The length of this vector.
   */
  length() {
    return Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z);
  }
  /**
   * Computes the Manhattan length of this vector.
   *
   * @return {number} The length of this vector.
   */
  manhattanLength() {
    return Math.abs(this.x) + Math.abs(this.y) + Math.abs(this.z);
  }
  /**
   * Converts this vector to a unit vector - that is, sets it equal to a vector
   * with the same direction as this one, but with a vector length of `1`.
   *
   * @return {Vector3} A reference to this vector.
   */
  normalize() {
    return this.divideScalar(this.length() || 1);
  }
  /**
   * Sets this vector to a vector with the same direction as this one, but
   * with the specified length.
   *
   * @param {number} length - The new length of this vector.
   * @return {Vector3} A reference to this vector.
   */
  setLength(t) {
    return this.normalize().multiplyScalar(t);
  }
  /**
   * Linearly interpolates between the given vector and this instance, where
   * alpha is the percent distance along the line - alpha = 0 will be this
   * vector, and alpha = 1 will be the given one.
   *
   * @param {Vector3} v - The vector to interpolate towards.
   * @param {number} alpha - The interpolation factor, typically in the closed interval `[0, 1]`.
   * @return {Vector3} A reference to this vector.
   */
  lerp(t, e) {
    return this.x += (t.x - this.x) * e, this.y += (t.y - this.y) * e, this.z += (t.z - this.z) * e, this;
  }
  /**
   * Linearly interpolates between the given vectors, where alpha is the percent
   * distance along the line - alpha = 0 will be first vector, and alpha = 1 will
   * be the second one. The result is stored in this instance.
   *
   * @param {Vector3} v1 - The first vector.
   * @param {Vector3} v2 - The second vector.
   * @param {number} alpha - The interpolation factor, typically in the closed interval `[0, 1]`.
   * @return {Vector3} A reference to this vector.
   */
  lerpVectors(t, e, n) {
    return this.x = t.x + (e.x - t.x) * n, this.y = t.y + (e.y - t.y) * n, this.z = t.z + (e.z - t.z) * n, this;
  }
  /**
   * Calculates the cross product of the given vector with this instance.
   *
   * @param {Vector3} v - The vector to compute the cross product with.
   * @return {Vector3} The result of the cross product.
   */
  cross(t) {
    return this.crossVectors(this, t);
  }
  /**
   * Calculates the cross product of the given vectors and stores the result
   * in this instance.
   *
   * @param {Vector3} a - The first vector.
   * @param {Vector3} b - The second vector.
   * @return {Vector3} A reference to this vector.
   */
  crossVectors(t, e) {
    const n = t.x, r = t.y, s = t.z, a = e.x, o = e.y, c = e.z;
    return this.x = r * c - s * o, this.y = s * a - n * c, this.z = n * o - r * a, this;
  }
  /**
   * Projects this vector onto the given one.
   *
   * @param {Vector3} v - The vector to project to.
   * @return {Vector3} A reference to this vector.
   */
  projectOnVector(t) {
    const e = t.lengthSq();
    if (e === 0) return this.set(0, 0, 0);
    const n = t.dot(this) / e;
    return this.copy(t).multiplyScalar(n);
  }
  /**
   * Projects this vector onto a plane by subtracting this
   * vector projected onto the plane's normal from this vector.
   *
   * @param {Vector3} planeNormal - The plane normal.
   * @return {Vector3} A reference to this vector.
   */
  projectOnPlane(t) {
    return sa.copy(this).projectOnVector(t), this.sub(sa);
  }
  /**
   * Reflects this vector off a plane orthogonal to the given normal vector.
   *
   * @param {Vector3} normal - The (normalized) normal vector.
   * @return {Vector3} A reference to this vector.
   */
  reflect(t) {
    return this.sub(sa.copy(t).multiplyScalar(2 * this.dot(t)));
  }
  /**
   * Returns the angle between the given vector and this instance in radians.
   *
   * @param {Vector3} v - The vector to compute the angle with.
   * @return {number} The angle in radians.
   */
  angleTo(t) {
    const e = Math.sqrt(this.lengthSq() * t.lengthSq());
    if (e === 0) return Math.PI / 2;
    const n = this.dot(t) / e;
    return Math.acos(te(n, -1, 1));
  }
  /**
   * Computes the distance from the given vector to this instance.
   *
   * @param {Vector3} v - The vector to compute the distance to.
   * @return {number} The distance.
   */
  distanceTo(t) {
    return Math.sqrt(this.distanceToSquared(t));
  }
  /**
   * Computes the squared distance from the given vector to this instance.
   * If you are just comparing the distance with another distance, you should compare
   * the distance squared instead as it is slightly more efficient to calculate.
   *
   * @param {Vector3} v - The vector to compute the squared distance to.
   * @return {number} The squared distance.
   */
  distanceToSquared(t) {
    const e = this.x - t.x, n = this.y - t.y, r = this.z - t.z;
    return e * e + n * n + r * r;
  }
  /**
   * Computes the Manhattan distance from the given vector to this instance.
   *
   * @param {Vector3} v - The vector to compute the Manhattan distance to.
   * @return {number} The Manhattan distance.
   */
  manhattanDistanceTo(t) {
    return Math.abs(this.x - t.x) + Math.abs(this.y - t.y) + Math.abs(this.z - t.z);
  }
  /**
   * Sets the vector components from the given spherical coordinates.
   *
   * @param {Spherical} s - The spherical coordinates.
   * @return {Vector3} A reference to this vector.
   */
  setFromSpherical(t) {
    return this.setFromSphericalCoords(t.radius, t.phi, t.theta);
  }
  /**
   * Sets the vector components from the given spherical coordinates.
   *
   * @param {number} radius - The radius.
   * @param {number} phi - The phi angle in radians.
   * @param {number} theta - The theta angle in radians.
   * @return {Vector3} A reference to this vector.
   */
  setFromSphericalCoords(t, e, n) {
    const r = Math.sin(e) * t;
    return this.x = r * Math.sin(n), this.y = Math.cos(e) * t, this.z = r * Math.cos(n), this;
  }
  /**
   * Sets the vector components from the given cylindrical coordinates.
   *
   * @param {Cylindrical} c - The cylindrical coordinates.
   * @return {Vector3} A reference to this vector.
   */
  setFromCylindrical(t) {
    return this.setFromCylindricalCoords(t.radius, t.theta, t.y);
  }
  /**
   * Sets the vector components from the given cylindrical coordinates.
   *
   * @param {number} radius - The radius.
   * @param {number} theta - The theta angle in radians.
   * @param {number} y - The y value.
   * @return {Vector3} A reference to this vector.
   */
  setFromCylindricalCoords(t, e, n) {
    return this.x = t * Math.sin(e), this.y = n, this.z = t * Math.cos(e), this;
  }
  /**
   * Sets the vector components to the position elements of the
   * given transformation matrix.
   *
   * @param {Matrix4} m - The 4x4 matrix.
   * @return {Vector3} A reference to this vector.
   */
  setFromMatrixPosition(t) {
    const e = t.elements;
    return this.x = e[12], this.y = e[13], this.z = e[14], this;
  }
  /**
   * Sets the vector components to the scale elements of the
   * given transformation matrix.
   *
   * @param {Matrix4} m - The 4x4 matrix.
   * @return {Vector3} A reference to this vector.
   */
  setFromMatrixScale(t) {
    const e = this.setFromMatrixColumn(t, 0).length(), n = this.setFromMatrixColumn(t, 1).length(), r = this.setFromMatrixColumn(t, 2).length();
    return this.x = e, this.y = n, this.z = r, this;
  }
  /**
   * Sets the vector components from the specified matrix column.
   *
   * @param {Matrix4} m - The 4x4 matrix.
   * @param {number} index - The column index.
   * @return {Vector3} A reference to this vector.
   */
  setFromMatrixColumn(t, e) {
    return this.fromArray(t.elements, e * 4);
  }
  /**
   * Sets the vector components from the specified matrix column.
   *
   * @param {Matrix3} m - The 3x3 matrix.
   * @param {number} index - The column index.
   * @return {Vector3} A reference to this vector.
   */
  setFromMatrix3Column(t, e) {
    return this.fromArray(t.elements, e * 3);
  }
  /**
   * Sets the vector components from the given Euler angles.
   *
   * @param {Euler} e - The Euler angles to set.
   * @return {Vector3} A reference to this vector.
   */
  setFromEuler(t) {
    return this.x = t._x, this.y = t._y, this.z = t._z, this;
  }
  /**
   * Sets the vector components from the RGB components of the
   * given color.
   *
   * @param {Color} c - The color to set.
   * @return {Vector3} A reference to this vector.
   */
  setFromColor(t) {
    return this.x = t.r, this.y = t.g, this.z = t.b, this;
  }
  /**
   * Returns `true` if this vector is equal with the given one.
   *
   * @param {Vector3} v - The vector to test for equality.
   * @return {boolean} Whether this vector is equal with the given one.
   */
  equals(t) {
    return t.x === this.x && t.y === this.y && t.z === this.z;
  }
  /**
   * Sets this vector's x value to be `array[ offset ]`, y value to be `array[ offset + 1 ]`
   * and z value to be `array[ offset + 2 ]`.
   *
   * @param {Array<number>} array - An array holding the vector component values.
   * @param {number} [offset=0] - The offset into the array.
   * @return {Vector3} A reference to this vector.
   */
  fromArray(t, e = 0) {
    return this.x = t[e], this.y = t[e + 1], this.z = t[e + 2], this;
  }
  /**
   * Writes the components of this vector to the given array. If no array is provided,
   * the method returns a new instance.
   *
   * @param {Array<number>} [array=[]] - The target array holding the vector components.
   * @param {number} [offset=0] - Index of the first element in the array.
   * @return {Array<number>} The vector components.
   */
  toArray(t = [], e = 0) {
    return t[e] = this.x, t[e + 1] = this.y, t[e + 2] = this.z, t;
  }
  /**
   * Sets the components of this vector from the given buffer attribute.
   *
   * @param {BufferAttribute} attribute - The buffer attribute holding vector data.
   * @param {number} index - The index into the attribute.
   * @return {Vector3} A reference to this vector.
   */
  fromBufferAttribute(t, e) {
    return this.x = t.getX(e), this.y = t.getY(e), this.z = t.getZ(e), this;
  }
  /**
   * Sets each component of this vector to a pseudo-random value between `0` and
   * `1`, excluding `1`.
   *
   * @return {Vector3} A reference to this vector.
   */
  random() {
    return this.x = Math.random(), this.y = Math.random(), this.z = Math.random(), this;
  }
  /**
   * Sets this vector to a uniformly random point on a unit sphere.
   *
   * @return {Vector3} A reference to this vector.
   */
  randomDirection() {
    const t = Math.random() * Math.PI * 2, e = Math.random() * 2 - 1, n = Math.sqrt(1 - e * e);
    return this.x = n * Math.cos(t), this.y = e, this.z = n * Math.sin(t), this;
  }
  *[Symbol.iterator]() {
    yield this.x, yield this.y, yield this.z;
  }
}
const sa = /* @__PURE__ */ new V(), lc = /* @__PURE__ */ new is();
class Zt {
  /**
   * Constructs a new 3x3 matrix. The arguments are supposed to be
   * in row-major order. If no arguments are provided, the constructor
   * initializes the matrix as an identity matrix.
   *
   * @param {number} [n11] - 1-1 matrix element.
   * @param {number} [n12] - 1-2 matrix element.
   * @param {number} [n13] - 1-3 matrix element.
   * @param {number} [n21] - 2-1 matrix element.
   * @param {number} [n22] - 2-2 matrix element.
   * @param {number} [n23] - 2-3 matrix element.
   * @param {number} [n31] - 3-1 matrix element.
   * @param {number} [n32] - 3-2 matrix element.
   * @param {number} [n33] - 3-3 matrix element.
   */
  constructor(t, e, n, r, s, a, o, c, l) {
    Zt.prototype.isMatrix3 = !0, this.elements = [
      1,
      0,
      0,
      0,
      1,
      0,
      0,
      0,
      1
    ], t !== void 0 && this.set(t, e, n, r, s, a, o, c, l);
  }
  /**
   * Sets the elements of the matrix.The arguments are supposed to be
   * in row-major order.
   *
   * @param {number} [n11] - 1-1 matrix element.
   * @param {number} [n12] - 1-2 matrix element.
   * @param {number} [n13] - 1-3 matrix element.
   * @param {number} [n21] - 2-1 matrix element.
   * @param {number} [n22] - 2-2 matrix element.
   * @param {number} [n23] - 2-3 matrix element.
   * @param {number} [n31] - 3-1 matrix element.
   * @param {number} [n32] - 3-2 matrix element.
   * @param {number} [n33] - 3-3 matrix element.
   * @return {Matrix3} A reference to this matrix.
   */
  set(t, e, n, r, s, a, o, c, l) {
    const u = this.elements;
    return u[0] = t, u[1] = r, u[2] = o, u[3] = e, u[4] = s, u[5] = c, u[6] = n, u[7] = a, u[8] = l, this;
  }
  /**
   * Sets this matrix to the 3x3 identity matrix.
   *
   * @return {Matrix3} A reference to this matrix.
   */
  identity() {
    return this.set(
      1,
      0,
      0,
      0,
      1,
      0,
      0,
      0,
      1
    ), this;
  }
  /**
   * Copies the values of the given matrix to this instance.
   *
   * @param {Matrix3} m - The matrix to copy.
   * @return {Matrix3} A reference to this matrix.
   */
  copy(t) {
    const e = this.elements, n = t.elements;
    return e[0] = n[0], e[1] = n[1], e[2] = n[2], e[3] = n[3], e[4] = n[4], e[5] = n[5], e[6] = n[6], e[7] = n[7], e[8] = n[8], this;
  }
  /**
   * Extracts the basis of this matrix into the three axis vectors provided.
   *
   * @param {Vector3} xAxis - The basis's x axis.
   * @param {Vector3} yAxis - The basis's y axis.
   * @param {Vector3} zAxis - The basis's z axis.
   * @return {Matrix3} A reference to this matrix.
   */
  extractBasis(t, e, n) {
    return t.setFromMatrix3Column(this, 0), e.setFromMatrix3Column(this, 1), n.setFromMatrix3Column(this, 2), this;
  }
  /**
   * Set this matrix to the upper 3x3 matrix of the given 4x4 matrix.
   *
   * @param {Matrix4} m - The 4x4 matrix.
   * @return {Matrix3} A reference to this matrix.
   */
  setFromMatrix4(t) {
    const e = t.elements;
    return this.set(
      e[0],
      e[4],
      e[8],
      e[1],
      e[5],
      e[9],
      e[2],
      e[6],
      e[10]
    ), this;
  }
  /**
   * Post-multiplies this matrix by the given 3x3 matrix.
   *
   * @param {Matrix3} m - The matrix to multiply with.
   * @return {Matrix3} A reference to this matrix.
   */
  multiply(t) {
    return this.multiplyMatrices(this, t);
  }
  /**
   * Pre-multiplies this matrix by the given 3x3 matrix.
   *
   * @param {Matrix3} m - The matrix to multiply with.
   * @return {Matrix3} A reference to this matrix.
   */
  premultiply(t) {
    return this.multiplyMatrices(t, this);
  }
  /**
   * Multiples the given 3x3 matrices and stores the result
   * in this matrix.
   *
   * @param {Matrix3} a - The first matrix.
   * @param {Matrix3} b - The second matrix.
   * @return {Matrix3} A reference to this matrix.
   */
  multiplyMatrices(t, e) {
    const n = t.elements, r = e.elements, s = this.elements, a = n[0], o = n[3], c = n[6], l = n[1], u = n[4], f = n[7], d = n[2], p = n[5], v = n[8], E = r[0], g = r[3], m = r[6], b = r[1], T = r[4], y = r[7], h = r[2], _ = r[5], x = r[8];
    return s[0] = a * E + o * b + c * h, s[3] = a * g + o * T + c * _, s[6] = a * m + o * y + c * x, s[1] = l * E + u * b + f * h, s[4] = l * g + u * T + f * _, s[7] = l * m + u * y + f * x, s[2] = d * E + p * b + v * h, s[5] = d * g + p * T + v * _, s[8] = d * m + p * y + v * x, this;
  }
  /**
   * Multiplies every component of the matrix by the given scalar.
   *
   * @param {number} s - The scalar.
   * @return {Matrix3} A reference to this matrix.
   */
  multiplyScalar(t) {
    const e = this.elements;
    return e[0] *= t, e[3] *= t, e[6] *= t, e[1] *= t, e[4] *= t, e[7] *= t, e[2] *= t, e[5] *= t, e[8] *= t, this;
  }
  /**
   * Computes and returns the determinant of this matrix.
   *
   * @return {number} The determinant.
   */
  determinant() {
    const t = this.elements, e = t[0], n = t[1], r = t[2], s = t[3], a = t[4], o = t[5], c = t[6], l = t[7], u = t[8];
    return e * a * u - e * o * l - n * s * u + n * o * c + r * s * l - r * a * c;
  }
  /**
   * Inverts this matrix, using the [analytic method]{@link https://en.wikipedia.org/wiki/Invertible_matrix#Analytic_solution}.
   * You can not invert with a determinant of zero. If you attempt this, the method produces
   * a zero matrix instead.
   *
   * @return {Matrix3} A reference to this matrix.
   */
  invert() {
    const t = this.elements, e = t[0], n = t[1], r = t[2], s = t[3], a = t[4], o = t[5], c = t[6], l = t[7], u = t[8], f = u * a - o * l, d = o * c - u * s, p = l * s - a * c, v = e * f + n * d + r * p;
    if (v === 0) return this.set(0, 0, 0, 0, 0, 0, 0, 0, 0);
    const E = 1 / v;
    return t[0] = f * E, t[1] = (r * l - u * n) * E, t[2] = (o * n - r * a) * E, t[3] = d * E, t[4] = (u * e - r * c) * E, t[5] = (r * s - o * e) * E, t[6] = p * E, t[7] = (n * c - l * e) * E, t[8] = (a * e - n * s) * E, this;
  }
  /**
   * Transposes this matrix in place.
   *
   * @return {Matrix3} A reference to this matrix.
   */
  transpose() {
    let t;
    const e = this.elements;
    return t = e[1], e[1] = e[3], e[3] = t, t = e[2], e[2] = e[6], e[6] = t, t = e[5], e[5] = e[7], e[7] = t, this;
  }
  /**
   * Computes the normal matrix which is the inverse transpose of the upper
   * left 3x3 portion of the given 4x4 matrix.
   *
   * @param {Matrix4} matrix4 - The 4x4 matrix.
   * @return {Matrix3} A reference to this matrix.
   */
  getNormalMatrix(t) {
    return this.setFromMatrix4(t).invert().transpose();
  }
  /**
   * Transposes this matrix into the supplied array, and returns itself unchanged.
   *
   * @param {Array<number>} r - An array to store the transposed matrix elements.
   * @return {Matrix3} A reference to this matrix.
   */
  transposeIntoArray(t) {
    const e = this.elements;
    return t[0] = e[0], t[1] = e[3], t[2] = e[6], t[3] = e[1], t[4] = e[4], t[5] = e[7], t[6] = e[2], t[7] = e[5], t[8] = e[8], this;
  }
  /**
   * Sets the UV transform matrix from offset, repeat, rotation, and center.
   *
   * @param {number} tx - Offset x.
   * @param {number} ty - Offset y.
   * @param {number} sx - Repeat x.
   * @param {number} sy - Repeat y.
   * @param {number} rotation - Rotation, in radians. Positive values rotate counterclockwise.
   * @param {number} cx - Center x of rotation.
   * @param {number} cy - Center y of rotation
   * @return {Matrix3} A reference to this matrix.
   */
  setUvTransform(t, e, n, r, s, a, o) {
    const c = Math.cos(s), l = Math.sin(s);
    return this.set(
      n * c,
      n * l,
      -n * (c * a + l * o) + a + t,
      -r * l,
      r * c,
      -r * (-l * a + c * o) + o + e,
      0,
      0,
      1
    ), this;
  }
  /**
   * Scales this matrix with the given scalar values.
   *
   * @param {number} sx - The amount to scale in the X axis.
   * @param {number} sy - The amount to scale in the Y axis.
   * @return {Matrix3} A reference to this matrix.
   */
  scale(t, e) {
    return this.premultiply(aa.makeScale(t, e)), this;
  }
  /**
   * Rotates this matrix by the given angle.
   *
   * @param {number} theta - The rotation in radians.
   * @return {Matrix3} A reference to this matrix.
   */
  rotate(t) {
    return this.premultiply(aa.makeRotation(-t)), this;
  }
  /**
   * Translates this matrix by the given scalar values.
   *
   * @param {number} tx - The amount to translate in the X axis.
   * @param {number} ty - The amount to translate in the Y axis.
   * @return {Matrix3} A reference to this matrix.
   */
  translate(t, e) {
    return this.premultiply(aa.makeTranslation(t, e)), this;
  }
  // for 2D Transforms
  /**
   * Sets this matrix as a 2D translation transform.
   *
   * @param {number|Vector2} x - The amount to translate in the X axis or alternatively a translation vector.
   * @param {number} y - The amount to translate in the Y axis.
   * @return {Matrix3} A reference to this matrix.
   */
  makeTranslation(t, e) {
    return t.isVector2 ? this.set(
      1,
      0,
      t.x,
      0,
      1,
      t.y,
      0,
      0,
      1
    ) : this.set(
      1,
      0,
      t,
      0,
      1,
      e,
      0,
      0,
      1
    ), this;
  }
  /**
   * Sets this matrix as a 2D rotational transformation.
   *
   * @param {number} theta - The rotation in radians.
   * @return {Matrix3} A reference to this matrix.
   */
  makeRotation(t) {
    const e = Math.cos(t), n = Math.sin(t);
    return this.set(
      e,
      -n,
      0,
      n,
      e,
      0,
      0,
      0,
      1
    ), this;
  }
  /**
   * Sets this matrix as a 2D scale transform.
   *
   * @param {number} x - The amount to scale in the X axis.
   * @param {number} y - The amount to scale in the Y axis.
   * @return {Matrix3} A reference to this matrix.
   */
  makeScale(t, e) {
    return this.set(
      t,
      0,
      0,
      0,
      e,
      0,
      0,
      0,
      1
    ), this;
  }
  /**
   * Returns `true` if this matrix is equal with the given one.
   *
   * @param {Matrix3} matrix - The matrix to test for equality.
   * @return {boolean} Whether this matrix is equal with the given one.
   */
  equals(t) {
    const e = this.elements, n = t.elements;
    for (let r = 0; r < 9; r++)
      if (e[r] !== n[r]) return !1;
    return !0;
  }
  /**
   * Sets the elements of the matrix from the given array.
   *
   * @param {Array<number>} array - The matrix elements in column-major order.
   * @param {number} [offset=0] - Index of the first element in the array.
   * @return {Matrix3} A reference to this matrix.
   */
  fromArray(t, e = 0) {
    for (let n = 0; n < 9; n++)
      this.elements[n] = t[n + e];
    return this;
  }
  /**
   * Writes the elements of this matrix to the given array. If no array is provided,
   * the method returns a new instance.
   *
   * @param {Array<number>} [array=[]] - The target array holding the matrix elements in column-major order.
   * @param {number} [offset=0] - Index of the first element in the array.
   * @return {Array<number>} The matrix elements in column-major order.
   */
  toArray(t = [], e = 0) {
    const n = this.elements;
    return t[e] = n[0], t[e + 1] = n[1], t[e + 2] = n[2], t[e + 3] = n[3], t[e + 4] = n[4], t[e + 5] = n[5], t[e + 6] = n[6], t[e + 7] = n[7], t[e + 8] = n[8], t;
  }
  /**
   * Returns a matrix with copied values from this instance.
   *
   * @return {Matrix3} A clone of this instance.
   */
  clone() {
    return new this.constructor().fromArray(this.elements);
  }
}
const aa = /* @__PURE__ */ new Zt();
function Tl(i) {
  for (let t = i.length - 1; t >= 0; --t)
    if (i[t] >= 65535) return !0;
  return !1;
}
function Vs(i) {
  return document.createElementNS("http://www.w3.org/1999/xhtml", i);
}
function lh() {
  const i = Vs("canvas");
  return i.style.display = "block", i;
}
const uc = {};
function $r(i) {
  i in uc || (uc[i] = !0, console.warn(i));
}
function uh(i, t, e) {
  return new Promise(function(n, r) {
    function s() {
      switch (i.clientWaitSync(t, i.SYNC_FLUSH_COMMANDS_BIT, 0)) {
        case i.WAIT_FAILED:
          r();
          break;
        case i.TIMEOUT_EXPIRED:
          setTimeout(s, e);
          break;
        default:
          n();
      }
    }
    setTimeout(s, e);
  });
}
const hc = /* @__PURE__ */ new Zt().set(
  0.4123908,
  0.3575843,
  0.1804808,
  0.212639,
  0.7151687,
  0.0721923,
  0.0193308,
  0.1191948,
  0.9505322
), fc = /* @__PURE__ */ new Zt().set(
  3.2409699,
  -1.5373832,
  -0.4986108,
  -0.9692436,
  1.8759675,
  0.0415551,
  0.0556301,
  -0.203977,
  1.0569715
);
function hh() {
  const i = {
    enabled: !0,
    workingColorSpace: dr,
    /**
     * Implementations of supported color spaces.
     *
     * Required:
     *	- primaries: chromaticity coordinates [ rx ry gx gy bx by ]
     *	- whitePoint: reference white [ x y ]
     *	- transfer: transfer function (pre-defined)
     *	- toXYZ: Matrix3 RGB to XYZ transform
     *	- fromXYZ: Matrix3 XYZ to RGB transform
     *	- luminanceCoefficients: RGB luminance coefficients
     *
     * Optional:
     *  - outputColorSpaceConfig: { drawingBufferColorSpace: ColorSpace, toneMappingMode: 'extended' | 'standard' }
     *  - workingColorSpaceConfig: { unpackColorSpace: ColorSpace }
     *
     * Reference:
     * - https://www.russellcottrell.com/photo/matrixCalculator.htm
     */
    spaces: {},
    convert: function(r, s, a) {
      return this.enabled === !1 || s === a || !s || !a || (this.spaces[s].transfer === ce && (r.r = Gn(r.r), r.g = Gn(r.g), r.b = Gn(r.b)), this.spaces[s].primaries !== this.spaces[a].primaries && (r.applyMatrix3(this.spaces[s].toXYZ), r.applyMatrix3(this.spaces[a].fromXYZ)), this.spaces[a].transfer === ce && (r.r = lr(r.r), r.g = lr(r.g), r.b = lr(r.b))), r;
    },
    workingToColorSpace: function(r, s) {
      return this.convert(r, this.workingColorSpace, s);
    },
    colorSpaceToWorking: function(r, s) {
      return this.convert(r, s, this.workingColorSpace);
    },
    getPrimaries: function(r) {
      return this.spaces[r].primaries;
    },
    getTransfer: function(r) {
      return r === ii ? Hs : this.spaces[r].transfer;
    },
    getToneMappingMode: function(r) {
      return this.spaces[r].outputColorSpaceConfig.toneMappingMode || "standard";
    },
    getLuminanceCoefficients: function(r, s = this.workingColorSpace) {
      return r.fromArray(this.spaces[s].luminanceCoefficients);
    },
    define: function(r) {
      Object.assign(this.spaces, r);
    },
    // Internal APIs
    _getMatrix: function(r, s, a) {
      return r.copy(this.spaces[s].toXYZ).multiply(this.spaces[a].fromXYZ);
    },
    _getDrawingBufferColorSpace: function(r) {
      return this.spaces[r].outputColorSpaceConfig.drawingBufferColorSpace;
    },
    _getUnpackColorSpace: function(r = this.workingColorSpace) {
      return this.spaces[r].workingColorSpaceConfig.unpackColorSpace;
    },
    // Deprecated
    fromWorkingColorSpace: function(r, s) {
      return $r("THREE.ColorManagement: .fromWorkingColorSpace() has been renamed to .workingToColorSpace()."), i.workingToColorSpace(r, s);
    },
    toWorkingColorSpace: function(r, s) {
      return $r("THREE.ColorManagement: .toWorkingColorSpace() has been renamed to .colorSpaceToWorking()."), i.colorSpaceToWorking(r, s);
    }
  }, t = [0.64, 0.33, 0.3, 0.6, 0.15, 0.06], e = [0.2126, 0.7152, 0.0722], n = [0.3127, 0.329];
  return i.define({
    [dr]: {
      primaries: t,
      whitePoint: n,
      transfer: Hs,
      toXYZ: hc,
      fromXYZ: fc,
      luminanceCoefficients: e,
      workingColorSpaceConfig: { unpackColorSpace: He },
      outputColorSpaceConfig: { drawingBufferColorSpace: He }
    },
    [He]: {
      primaries: t,
      whitePoint: n,
      transfer: ce,
      toXYZ: hc,
      fromXYZ: fc,
      luminanceCoefficients: e,
      outputColorSpaceConfig: { drawingBufferColorSpace: He }
    }
  }), i;
}
const re = /* @__PURE__ */ hh();
function Gn(i) {
  return i < 0.04045 ? i * 0.0773993808 : Math.pow(i * 0.9478672986 + 0.0521327014, 2.4);
}
function lr(i) {
  return i < 31308e-7 ? i * 12.92 : 1.055 * Math.pow(i, 0.41666) - 0.055;
}
let Vi;
class fh {
  /**
   * Returns a data URI containing a representation of the given image.
   *
   * @param {(HTMLImageElement|HTMLCanvasElement)} image - The image object.
   * @param {string} [type='image/png'] - Indicates the image format.
   * @return {string} The data URI.
   */
  static getDataURL(t, e = "image/png") {
    if (/^data:/i.test(t.src) || typeof HTMLCanvasElement > "u")
      return t.src;
    let n;
    if (t instanceof HTMLCanvasElement)
      n = t;
    else {
      Vi === void 0 && (Vi = Vs("canvas")), Vi.width = t.width, Vi.height = t.height;
      const r = Vi.getContext("2d");
      t instanceof ImageData ? r.putImageData(t, 0, 0) : r.drawImage(t, 0, 0, t.width, t.height), n = Vi;
    }
    return n.toDataURL(e);
  }
  /**
   * Converts the given sRGB image data to linear color space.
   *
   * @param {(HTMLImageElement|HTMLCanvasElement|ImageBitmap|Object)} image - The image object.
   * @return {HTMLCanvasElement|Object} The converted image.
   */
  static sRGBToLinear(t) {
    if (typeof HTMLImageElement < "u" && t instanceof HTMLImageElement || typeof HTMLCanvasElement < "u" && t instanceof HTMLCanvasElement || typeof ImageBitmap < "u" && t instanceof ImageBitmap) {
      const e = Vs("canvas");
      e.width = t.width, e.height = t.height;
      const n = e.getContext("2d");
      n.drawImage(t, 0, 0, t.width, t.height);
      const r = n.getImageData(0, 0, t.width, t.height), s = r.data;
      for (let a = 0; a < s.length; a++)
        s[a] = Gn(s[a] / 255) * 255;
      return n.putImageData(r, 0, 0), e;
    } else if (t.data) {
      const e = t.data.slice(0);
      for (let n = 0; n < e.length; n++)
        e instanceof Uint8Array || e instanceof Uint8ClampedArray ? e[n] = Math.floor(Gn(e[n] / 255) * 255) : e[n] = Gn(e[n]);
      return {
        data: e,
        width: t.width,
        height: t.height
      };
    } else
      return console.warn("THREE.ImageUtils.sRGBToLinear(): Unsupported image type. No color space conversion applied."), t;
  }
}
let dh = 0;
class Wo {
  /**
   * Constructs a new video texture.
   *
   * @param {any} [data=null] - The data definition of a texture.
   */
  constructor(t = null) {
    this.isSource = !0, Object.defineProperty(this, "id", { value: dh++ }), this.uuid = ns(), this.data = t, this.dataReady = !0, this.version = 0;
  }
  /**
   * Returns the dimensions of the source into the given target vector.
   *
   * @param {(Vector2|Vector3)} target - The target object the result is written into.
   * @return {(Vector2|Vector3)} The dimensions of the source.
   */
  getSize(t) {
    const e = this.data;
    return typeof HTMLVideoElement < "u" && e instanceof HTMLVideoElement ? t.set(e.videoWidth, e.videoHeight, 0) : e instanceof VideoFrame ? t.set(e.displayHeight, e.displayWidth, 0) : e !== null ? t.set(e.width, e.height, e.depth || 0) : t.set(0, 0, 0), t;
  }
  /**
   * When the property is set to `true`, the engine allocates the memory
   * for the texture (if necessary) and triggers the actual texture upload
   * to the GPU next time the source is used.
   *
   * @type {boolean}
   * @default false
   * @param {boolean} value
   */
  set needsUpdate(t) {
    t === !0 && this.version++;
  }
  /**
   * Serializes the source into JSON.
   *
   * @param {?(Object|string)} meta - An optional value holding meta information about the serialization.
   * @return {Object} A JSON object representing the serialized source.
   * @see {@link ObjectLoader#parse}
   */
  toJSON(t) {
    const e = t === void 0 || typeof t == "string";
    if (!e && t.images[this.uuid] !== void 0)
      return t.images[this.uuid];
    const n = {
      uuid: this.uuid,
      url: ""
    }, r = this.data;
    if (r !== null) {
      let s;
      if (Array.isArray(r)) {
        s = [];
        for (let a = 0, o = r.length; a < o; a++)
          r[a].isDataTexture ? s.push(oa(r[a].image)) : s.push(oa(r[a]));
      } else
        s = oa(r);
      n.url = s;
    }
    return e || (t.images[this.uuid] = n), n;
  }
}
function oa(i) {
  return typeof HTMLImageElement < "u" && i instanceof HTMLImageElement || typeof HTMLCanvasElement < "u" && i instanceof HTMLCanvasElement || typeof ImageBitmap < "u" && i instanceof ImageBitmap ? fh.getDataURL(i) : i.data ? {
    data: Array.from(i.data),
    width: i.width,
    height: i.height,
    type: i.data.constructor.name
  } : (console.warn("THREE.Texture: Unable to serialize Texture."), {});
}
let ph = 0;
const ca = /* @__PURE__ */ new V();
class Ue extends Mr {
  /**
   * Constructs a new texture.
   *
   * @param {?Object} [image=Texture.DEFAULT_IMAGE] - The image holding the texture data.
   * @param {number} [mapping=Texture.DEFAULT_MAPPING] - The texture mapping.
   * @param {number} [wrapS=ClampToEdgeWrapping] - The wrapS value.
   * @param {number} [wrapT=ClampToEdgeWrapping] - The wrapT value.
   * @param {number} [magFilter=LinearFilter] - The mag filter value.
   * @param {number} [minFilter=LinearMipmapLinearFilter] - The min filter value.
   * @param {number} [format=RGBAFormat] - The texture format.
   * @param {number} [type=UnsignedByteType] - The texture type.
   * @param {number} [anisotropy=Texture.DEFAULT_ANISOTROPY] - The anisotropy value.
   * @param {string} [colorSpace=NoColorSpace] - The color space.
   */
  constructor(t = Ue.DEFAULT_IMAGE, e = Ue.DEFAULT_MAPPING, n = wi, r = wi, s = bn, a = Ri, o = Mn, c = Vn, l = Ue.DEFAULT_ANISOTROPY, u = ii) {
    super(), this.isTexture = !0, Object.defineProperty(this, "id", { value: ph++ }), this.uuid = ns(), this.name = "", this.source = new Wo(t), this.mipmaps = [], this.mapping = e, this.channel = 0, this.wrapS = n, this.wrapT = r, this.magFilter = s, this.minFilter = a, this.anisotropy = l, this.format = o, this.internalFormat = null, this.type = c, this.offset = new Yt(0, 0), this.repeat = new Yt(1, 1), this.center = new Yt(0, 0), this.rotation = 0, this.matrixAutoUpdate = !0, this.matrix = new Zt(), this.generateMipmaps = !0, this.premultiplyAlpha = !1, this.flipY = !0, this.unpackAlignment = 4, this.colorSpace = u, this.userData = {}, this.updateRanges = [], this.version = 0, this.onUpdate = null, this.renderTarget = null, this.isRenderTargetTexture = !1, this.isArrayTexture = !!(t && t.depth && t.depth > 1), this.pmremVersion = 0;
  }
  /**
   * The width of the texture in pixels.
   */
  get width() {
    return this.source.getSize(ca).x;
  }
  /**
   * The height of the texture in pixels.
   */
  get height() {
    return this.source.getSize(ca).y;
  }
  /**
   * The depth of the texture in pixels.
   */
  get depth() {
    return this.source.getSize(ca).z;
  }
  /**
   * The image object holding the texture data.
   *
   * @type {?Object}
   */
  get image() {
    return this.source.data;
  }
  set image(t = null) {
    this.source.data = t;
  }
  /**
   * Updates the texture transformation matrix from the from the properties {@link Texture#offset},
   * {@link Texture#repeat}, {@link Texture#rotation}, and {@link Texture#center}.
   */
  updateMatrix() {
    this.matrix.setUvTransform(this.offset.x, this.offset.y, this.repeat.x, this.repeat.y, this.rotation, this.center.x, this.center.y);
  }
  /**
   * Adds a range of data in the data texture to be updated on the GPU.
   *
   * @param {number} start - Position at which to start update.
   * @param {number} count - The number of components to update.
   */
  addUpdateRange(t, e) {
    this.updateRanges.push({ start: t, count: e });
  }
  /**
   * Clears the update ranges.
   */
  clearUpdateRanges() {
    this.updateRanges.length = 0;
  }
  /**
   * Returns a new texture with copied values from this instance.
   *
   * @return {Texture} A clone of this instance.
   */
  clone() {
    return new this.constructor().copy(this);
  }
  /**
   * Copies the values of the given texture to this instance.
   *
   * @param {Texture} source - The texture to copy.
   * @return {Texture} A reference to this instance.
   */
  copy(t) {
    return this.name = t.name, this.source = t.source, this.mipmaps = t.mipmaps.slice(0), this.mapping = t.mapping, this.channel = t.channel, this.wrapS = t.wrapS, this.wrapT = t.wrapT, this.magFilter = t.magFilter, this.minFilter = t.minFilter, this.anisotropy = t.anisotropy, this.format = t.format, this.internalFormat = t.internalFormat, this.type = t.type, this.offset.copy(t.offset), this.repeat.copy(t.repeat), this.center.copy(t.center), this.rotation = t.rotation, this.matrixAutoUpdate = t.matrixAutoUpdate, this.matrix.copy(t.matrix), this.generateMipmaps = t.generateMipmaps, this.premultiplyAlpha = t.premultiplyAlpha, this.flipY = t.flipY, this.unpackAlignment = t.unpackAlignment, this.colorSpace = t.colorSpace, this.renderTarget = t.renderTarget, this.isRenderTargetTexture = t.isRenderTargetTexture, this.isArrayTexture = t.isArrayTexture, this.userData = JSON.parse(JSON.stringify(t.userData)), this.needsUpdate = !0, this;
  }
  /**
   * Sets this texture's properties based on `values`.
   * @param {Object} values - A container with texture parameters.
   */
  setValues(t) {
    for (const e in t) {
      const n = t[e];
      if (n === void 0) {
        console.warn(`THREE.Texture.setValues(): parameter '${e}' has value of undefined.`);
        continue;
      }
      const r = this[e];
      if (r === void 0) {
        console.warn(`THREE.Texture.setValues(): property '${e}' does not exist.`);
        continue;
      }
      r && n && r.isVector2 && n.isVector2 || r && n && r.isVector3 && n.isVector3 || r && n && r.isMatrix3 && n.isMatrix3 ? r.copy(n) : this[e] = n;
    }
  }
  /**
   * Serializes the texture into JSON.
   *
   * @param {?(Object|string)} meta - An optional value holding meta information about the serialization.
   * @return {Object} A JSON object representing the serialized texture.
   * @see {@link ObjectLoader#parse}
   */
  toJSON(t) {
    const e = t === void 0 || typeof t == "string";
    if (!e && t.textures[this.uuid] !== void 0)
      return t.textures[this.uuid];
    const n = {
      metadata: {
        version: 4.7,
        type: "Texture",
        generator: "Texture.toJSON"
      },
      uuid: this.uuid,
      name: this.name,
      image: this.source.toJSON(t).uuid,
      mapping: this.mapping,
      channel: this.channel,
      repeat: [this.repeat.x, this.repeat.y],
      offset: [this.offset.x, this.offset.y],
      center: [this.center.x, this.center.y],
      rotation: this.rotation,
      wrap: [this.wrapS, this.wrapT],
      format: this.format,
      internalFormat: this.internalFormat,
      type: this.type,
      colorSpace: this.colorSpace,
      minFilter: this.minFilter,
      magFilter: this.magFilter,
      anisotropy: this.anisotropy,
      flipY: this.flipY,
      generateMipmaps: this.generateMipmaps,
      premultiplyAlpha: this.premultiplyAlpha,
      unpackAlignment: this.unpackAlignment
    };
    return Object.keys(this.userData).length > 0 && (n.userData = this.userData), e || (t.textures[this.uuid] = n), n;
  }
  /**
   * Frees the GPU-related resources allocated by this instance. Call this
   * method whenever this instance is no longer used in your app.
   *
   * @fires Texture#dispose
   */
  dispose() {
    this.dispatchEvent({ type: "dispose" });
  }
  /**
   * Transforms the given uv vector with the textures uv transformation matrix.
   *
   * @param {Vector2} uv - The uv vector.
   * @return {Vector2} The transformed uv vector.
   */
  transformUv(t) {
    if (this.mapping !== gl) return t;
    if (t.applyMatrix3(this.matrix), t.x < 0 || t.x > 1)
      switch (this.wrapS) {
        case Ja:
          t.x = t.x - Math.floor(t.x);
          break;
        case wi:
          t.x = t.x < 0 ? 0 : 1;
          break;
        case ks:
          Math.abs(Math.floor(t.x) % 2) === 1 ? t.x = Math.ceil(t.x) - t.x : t.x = t.x - Math.floor(t.x);
          break;
      }
    if (t.y < 0 || t.y > 1)
      switch (this.wrapT) {
        case Ja:
          t.y = t.y - Math.floor(t.y);
          break;
        case wi:
          t.y = t.y < 0 ? 0 : 1;
          break;
        case ks:
          Math.abs(Math.floor(t.y) % 2) === 1 ? t.y = Math.ceil(t.y) - t.y : t.y = t.y - Math.floor(t.y);
          break;
      }
    return this.flipY && (t.y = 1 - t.y), t;
  }
  /**
   * Setting this property to `true` indicates the engine the texture
   * must be updated in the next render. This triggers a texture upload
   * to the GPU and ensures correct texture parameter configuration.
   *
   * @type {boolean}
   * @default false
   * @param {boolean} value
   */
  set needsUpdate(t) {
    t === !0 && (this.version++, this.source.needsUpdate = !0);
  }
  /**
   * Setting this property to `true` indicates the engine the PMREM
   * must be regenerated.
   *
   * @type {boolean}
   * @default false
   * @param {boolean} value
   */
  set needsPMREMUpdate(t) {
    t === !0 && this.pmremVersion++;
  }
}
Ue.DEFAULT_IMAGE = null;
Ue.DEFAULT_MAPPING = gl;
Ue.DEFAULT_ANISOTROPY = 1;
class ve {
  /**
   * Constructs a new 4D vector.
   *
   * @param {number} [x=0] - The x value of this vector.
   * @param {number} [y=0] - The y value of this vector.
   * @param {number} [z=0] - The z value of this vector.
   * @param {number} [w=1] - The w value of this vector.
   */
  constructor(t = 0, e = 0, n = 0, r = 1) {
    ve.prototype.isVector4 = !0, this.x = t, this.y = e, this.z = n, this.w = r;
  }
  /**
   * Alias for {@link Vector4#z}.
   *
   * @type {number}
   */
  get width() {
    return this.z;
  }
  set width(t) {
    this.z = t;
  }
  /**
   * Alias for {@link Vector4#w}.
   *
   * @type {number}
   */
  get height() {
    return this.w;
  }
  set height(t) {
    this.w = t;
  }
  /**
   * Sets the vector components.
   *
   * @param {number} x - The value of the x component.
   * @param {number} y - The value of the y component.
   * @param {number} z - The value of the z component.
   * @param {number} w - The value of the w component.
   * @return {Vector4} A reference to this vector.
   */
  set(t, e, n, r) {
    return this.x = t, this.y = e, this.z = n, this.w = r, this;
  }
  /**
   * Sets the vector components to the same value.
   *
   * @param {number} scalar - The value to set for all vector components.
   * @return {Vector4} A reference to this vector.
   */
  setScalar(t) {
    return this.x = t, this.y = t, this.z = t, this.w = t, this;
  }
  /**
   * Sets the vector's x component to the given value
   *
   * @param {number} x - The value to set.
   * @return {Vector4} A reference to this vector.
   */
  setX(t) {
    return this.x = t, this;
  }
  /**
   * Sets the vector's y component to the given value
   *
   * @param {number} y - The value to set.
   * @return {Vector4} A reference to this vector.
   */
  setY(t) {
    return this.y = t, this;
  }
  /**
   * Sets the vector's z component to the given value
   *
   * @param {number} z - The value to set.
   * @return {Vector4} A reference to this vector.
   */
  setZ(t) {
    return this.z = t, this;
  }
  /**
   * Sets the vector's w component to the given value
   *
   * @param {number} w - The value to set.
   * @return {Vector4} A reference to this vector.
   */
  setW(t) {
    return this.w = t, this;
  }
  /**
   * Allows to set a vector component with an index.
   *
   * @param {number} index - The component index. `0` equals to x, `1` equals to y,
   * `2` equals to z, `3` equals to w.
   * @param {number} value - The value to set.
   * @return {Vector4} A reference to this vector.
   */
  setComponent(t, e) {
    switch (t) {
      case 0:
        this.x = e;
        break;
      case 1:
        this.y = e;
        break;
      case 2:
        this.z = e;
        break;
      case 3:
        this.w = e;
        break;
      default:
        throw new Error("index is out of range: " + t);
    }
    return this;
  }
  /**
   * Returns the value of the vector component which matches the given index.
   *
   * @param {number} index - The component index. `0` equals to x, `1` equals to y,
   * `2` equals to z, `3` equals to w.
   * @return {number} A vector component value.
   */
  getComponent(t) {
    switch (t) {
      case 0:
        return this.x;
      case 1:
        return this.y;
      case 2:
        return this.z;
      case 3:
        return this.w;
      default:
        throw new Error("index is out of range: " + t);
    }
  }
  /**
   * Returns a new vector with copied values from this instance.
   *
   * @return {Vector4} A clone of this instance.
   */
  clone() {
    return new this.constructor(this.x, this.y, this.z, this.w);
  }
  /**
   * Copies the values of the given vector to this instance.
   *
   * @param {Vector3|Vector4} v - The vector to copy.
   * @return {Vector4} A reference to this vector.
   */
  copy(t) {
    return this.x = t.x, this.y = t.y, this.z = t.z, this.w = t.w !== void 0 ? t.w : 1, this;
  }
  /**
   * Adds the given vector to this instance.
   *
   * @param {Vector4} v - The vector to add.
   * @return {Vector4} A reference to this vector.
   */
  add(t) {
    return this.x += t.x, this.y += t.y, this.z += t.z, this.w += t.w, this;
  }
  /**
   * Adds the given scalar value to all components of this instance.
   *
   * @param {number} s - The scalar to add.
   * @return {Vector4} A reference to this vector.
   */
  addScalar(t) {
    return this.x += t, this.y += t, this.z += t, this.w += t, this;
  }
  /**
   * Adds the given vectors and stores the result in this instance.
   *
   * @param {Vector4} a - The first vector.
   * @param {Vector4} b - The second vector.
   * @return {Vector4} A reference to this vector.
   */
  addVectors(t, e) {
    return this.x = t.x + e.x, this.y = t.y + e.y, this.z = t.z + e.z, this.w = t.w + e.w, this;
  }
  /**
   * Adds the given vector scaled by the given factor to this instance.
   *
   * @param {Vector4} v - The vector.
   * @param {number} s - The factor that scales `v`.
   * @return {Vector4} A reference to this vector.
   */
  addScaledVector(t, e) {
    return this.x += t.x * e, this.y += t.y * e, this.z += t.z * e, this.w += t.w * e, this;
  }
  /**
   * Subtracts the given vector from this instance.
   *
   * @param {Vector4} v - The vector to subtract.
   * @return {Vector4} A reference to this vector.
   */
  sub(t) {
    return this.x -= t.x, this.y -= t.y, this.z -= t.z, this.w -= t.w, this;
  }
  /**
   * Subtracts the given scalar value from all components of this instance.
   *
   * @param {number} s - The scalar to subtract.
   * @return {Vector4} A reference to this vector.
   */
  subScalar(t) {
    return this.x -= t, this.y -= t, this.z -= t, this.w -= t, this;
  }
  /**
   * Subtracts the given vectors and stores the result in this instance.
   *
   * @param {Vector4} a - The first vector.
   * @param {Vector4} b - The second vector.
   * @return {Vector4} A reference to this vector.
   */
  subVectors(t, e) {
    return this.x = t.x - e.x, this.y = t.y - e.y, this.z = t.z - e.z, this.w = t.w - e.w, this;
  }
  /**
   * Multiplies the given vector with this instance.
   *
   * @param {Vector4} v - The vector to multiply.
   * @return {Vector4} A reference to this vector.
   */
  multiply(t) {
    return this.x *= t.x, this.y *= t.y, this.z *= t.z, this.w *= t.w, this;
  }
  /**
   * Multiplies the given scalar value with all components of this instance.
   *
   * @param {number} scalar - The scalar to multiply.
   * @return {Vector4} A reference to this vector.
   */
  multiplyScalar(t) {
    return this.x *= t, this.y *= t, this.z *= t, this.w *= t, this;
  }
  /**
   * Multiplies this vector with the given 4x4 matrix.
   *
   * @param {Matrix4} m - The 4x4 matrix.
   * @return {Vector4} A reference to this vector.
   */
  applyMatrix4(t) {
    const e = this.x, n = this.y, r = this.z, s = this.w, a = t.elements;
    return this.x = a[0] * e + a[4] * n + a[8] * r + a[12] * s, this.y = a[1] * e + a[5] * n + a[9] * r + a[13] * s, this.z = a[2] * e + a[6] * n + a[10] * r + a[14] * s, this.w = a[3] * e + a[7] * n + a[11] * r + a[15] * s, this;
  }
  /**
   * Divides this instance by the given vector.
   *
   * @param {Vector4} v - The vector to divide.
   * @return {Vector4} A reference to this vector.
   */
  divide(t) {
    return this.x /= t.x, this.y /= t.y, this.z /= t.z, this.w /= t.w, this;
  }
  /**
   * Divides this vector by the given scalar.
   *
   * @param {number} scalar - The scalar to divide.
   * @return {Vector4} A reference to this vector.
   */
  divideScalar(t) {
    return this.multiplyScalar(1 / t);
  }
  /**
   * Sets the x, y and z components of this
   * vector to the quaternion's axis and w to the angle.
   *
   * @param {Quaternion} q - The Quaternion to set.
   * @return {Vector4} A reference to this vector.
   */
  setAxisAngleFromQuaternion(t) {
    this.w = 2 * Math.acos(t.w);
    const e = Math.sqrt(1 - t.w * t.w);
    return e < 1e-4 ? (this.x = 1, this.y = 0, this.z = 0) : (this.x = t.x / e, this.y = t.y / e, this.z = t.z / e), this;
  }
  /**
   * Sets the x, y and z components of this
   * vector to the axis of rotation and w to the angle.
   *
   * @param {Matrix4} m - A 4x4 matrix of which the upper left 3x3 matrix is a pure rotation matrix.
   * @return {Vector4} A reference to this vector.
   */
  setAxisAngleFromRotationMatrix(t) {
    let e, n, r, s;
    const c = t.elements, l = c[0], u = c[4], f = c[8], d = c[1], p = c[5], v = c[9], E = c[2], g = c[6], m = c[10];
    if (Math.abs(u - d) < 0.01 && Math.abs(f - E) < 0.01 && Math.abs(v - g) < 0.01) {
      if (Math.abs(u + d) < 0.1 && Math.abs(f + E) < 0.1 && Math.abs(v + g) < 0.1 && Math.abs(l + p + m - 3) < 0.1)
        return this.set(1, 0, 0, 0), this;
      e = Math.PI;
      const T = (l + 1) / 2, y = (p + 1) / 2, h = (m + 1) / 2, _ = (u + d) / 4, x = (f + E) / 4, A = (v + g) / 4;
      return T > y && T > h ? T < 0.01 ? (n = 0, r = 0.707106781, s = 0.707106781) : (n = Math.sqrt(T), r = _ / n, s = x / n) : y > h ? y < 0.01 ? (n = 0.707106781, r = 0, s = 0.707106781) : (r = Math.sqrt(y), n = _ / r, s = A / r) : h < 0.01 ? (n = 0.707106781, r = 0.707106781, s = 0) : (s = Math.sqrt(h), n = x / s, r = A / s), this.set(n, r, s, e), this;
    }
    let b = Math.sqrt((g - v) * (g - v) + (f - E) * (f - E) + (d - u) * (d - u));
    return Math.abs(b) < 1e-3 && (b = 1), this.x = (g - v) / b, this.y = (f - E) / b, this.z = (d - u) / b, this.w = Math.acos((l + p + m - 1) / 2), this;
  }
  /**
   * Sets the vector components to the position elements of the
   * given transformation matrix.
   *
   * @param {Matrix4} m - The 4x4 matrix.
   * @return {Vector4} A reference to this vector.
   */
  setFromMatrixPosition(t) {
    const e = t.elements;
    return this.x = e[12], this.y = e[13], this.z = e[14], this.w = e[15], this;
  }
  /**
   * If this vector's x, y, z or w value is greater than the given vector's x, y, z or w
   * value, replace that value with the corresponding min value.
   *
   * @param {Vector4} v - The vector.
   * @return {Vector4} A reference to this vector.
   */
  min(t) {
    return this.x = Math.min(this.x, t.x), this.y = Math.min(this.y, t.y), this.z = Math.min(this.z, t.z), this.w = Math.min(this.w, t.w), this;
  }
  /**
   * If this vector's x, y, z or w value is less than the given vector's x, y, z or w
   * value, replace that value with the corresponding max value.
   *
   * @param {Vector4} v - The vector.
   * @return {Vector4} A reference to this vector.
   */
  max(t) {
    return this.x = Math.max(this.x, t.x), this.y = Math.max(this.y, t.y), this.z = Math.max(this.z, t.z), this.w = Math.max(this.w, t.w), this;
  }
  /**
   * If this vector's x, y, z or w value is greater than the max vector's x, y, z or w
   * value, it is replaced by the corresponding value.
   * If this vector's x, y, z or w value is less than the min vector's x, y, z or w value,
   * it is replaced by the corresponding value.
   *
   * @param {Vector4} min - The minimum x, y and z values.
   * @param {Vector4} max - The maximum x, y and z values in the desired range.
   * @return {Vector4} A reference to this vector.
   */
  clamp(t, e) {
    return this.x = te(this.x, t.x, e.x), this.y = te(this.y, t.y, e.y), this.z = te(this.z, t.z, e.z), this.w = te(this.w, t.w, e.w), this;
  }
  /**
   * If this vector's x, y, z or w values are greater than the max value, they are
   * replaced by the max value.
   * If this vector's x, y, z or w values are less than the min value, they are
   * replaced by the min value.
   *
   * @param {number} minVal - The minimum value the components will be clamped to.
   * @param {number} maxVal - The maximum value the components will be clamped to.
   * @return {Vector4} A reference to this vector.
   */
  clampScalar(t, e) {
    return this.x = te(this.x, t, e), this.y = te(this.y, t, e), this.z = te(this.z, t, e), this.w = te(this.w, t, e), this;
  }
  /**
   * If this vector's length is greater than the max value, it is replaced by
   * the max value.
   * If this vector's length is less than the min value, it is replaced by the
   * min value.
   *
   * @param {number} min - The minimum value the vector length will be clamped to.
   * @param {number} max - The maximum value the vector length will be clamped to.
   * @return {Vector4} A reference to this vector.
   */
  clampLength(t, e) {
    const n = this.length();
    return this.divideScalar(n || 1).multiplyScalar(te(n, t, e));
  }
  /**
   * The components of this vector are rounded down to the nearest integer value.
   *
   * @return {Vector4} A reference to this vector.
   */
  floor() {
    return this.x = Math.floor(this.x), this.y = Math.floor(this.y), this.z = Math.floor(this.z), this.w = Math.floor(this.w), this;
  }
  /**
   * The components of this vector are rounded up to the nearest integer value.
   *
   * @return {Vector4} A reference to this vector.
   */
  ceil() {
    return this.x = Math.ceil(this.x), this.y = Math.ceil(this.y), this.z = Math.ceil(this.z), this.w = Math.ceil(this.w), this;
  }
  /**
   * The components of this vector are rounded to the nearest integer value
   *
   * @return {Vector4} A reference to this vector.
   */
  round() {
    return this.x = Math.round(this.x), this.y = Math.round(this.y), this.z = Math.round(this.z), this.w = Math.round(this.w), this;
  }
  /**
   * The components of this vector are rounded towards zero (up if negative,
   * down if positive) to an integer value.
   *
   * @return {Vector4} A reference to this vector.
   */
  roundToZero() {
    return this.x = Math.trunc(this.x), this.y = Math.trunc(this.y), this.z = Math.trunc(this.z), this.w = Math.trunc(this.w), this;
  }
  /**
   * Inverts this vector - i.e. sets x = -x, y = -y, z = -z, w = -w.
   *
   * @return {Vector4} A reference to this vector.
   */
  negate() {
    return this.x = -this.x, this.y = -this.y, this.z = -this.z, this.w = -this.w, this;
  }
  /**
   * Calculates the dot product of the given vector with this instance.
   *
   * @param {Vector4} v - The vector to compute the dot product with.
   * @return {number} The result of the dot product.
   */
  dot(t) {
    return this.x * t.x + this.y * t.y + this.z * t.z + this.w * t.w;
  }
  /**
   * Computes the square of the Euclidean length (straight-line length) from
   * (0, 0, 0, 0) to (x, y, z, w). If you are comparing the lengths of vectors, you should
   * compare the length squared instead as it is slightly more efficient to calculate.
   *
   * @return {number} The square length of this vector.
   */
  lengthSq() {
    return this.x * this.x + this.y * this.y + this.z * this.z + this.w * this.w;
  }
  /**
   * Computes the  Euclidean length (straight-line length) from (0, 0, 0, 0) to (x, y, z, w).
   *
   * @return {number} The length of this vector.
   */
  length() {
    return Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z + this.w * this.w);
  }
  /**
   * Computes the Manhattan length of this vector.
   *
   * @return {number} The length of this vector.
   */
  manhattanLength() {
    return Math.abs(this.x) + Math.abs(this.y) + Math.abs(this.z) + Math.abs(this.w);
  }
  /**
   * Converts this vector to a unit vector - that is, sets it equal to a vector
   * with the same direction as this one, but with a vector length of `1`.
   *
   * @return {Vector4} A reference to this vector.
   */
  normalize() {
    return this.divideScalar(this.length() || 1);
  }
  /**
   * Sets this vector to a vector with the same direction as this one, but
   * with the specified length.
   *
   * @param {number} length - The new length of this vector.
   * @return {Vector4} A reference to this vector.
   */
  setLength(t) {
    return this.normalize().multiplyScalar(t);
  }
  /**
   * Linearly interpolates between the given vector and this instance, where
   * alpha is the percent distance along the line - alpha = 0 will be this
   * vector, and alpha = 1 will be the given one.
   *
   * @param {Vector4} v - The vector to interpolate towards.
   * @param {number} alpha - The interpolation factor, typically in the closed interval `[0, 1]`.
   * @return {Vector4} A reference to this vector.
   */
  lerp(t, e) {
    return this.x += (t.x - this.x) * e, this.y += (t.y - this.y) * e, this.z += (t.z - this.z) * e, this.w += (t.w - this.w) * e, this;
  }
  /**
   * Linearly interpolates between the given vectors, where alpha is the percent
   * distance along the line - alpha = 0 will be first vector, and alpha = 1 will
   * be the second one. The result is stored in this instance.
   *
   * @param {Vector4} v1 - The first vector.
   * @param {Vector4} v2 - The second vector.
   * @param {number} alpha - The interpolation factor, typically in the closed interval `[0, 1]`.
   * @return {Vector4} A reference to this vector.
   */
  lerpVectors(t, e, n) {
    return this.x = t.x + (e.x - t.x) * n, this.y = t.y + (e.y - t.y) * n, this.z = t.z + (e.z - t.z) * n, this.w = t.w + (e.w - t.w) * n, this;
  }
  /**
   * Returns `true` if this vector is equal with the given one.
   *
   * @param {Vector4} v - The vector to test for equality.
   * @return {boolean} Whether this vector is equal with the given one.
   */
  equals(t) {
    return t.x === this.x && t.y === this.y && t.z === this.z && t.w === this.w;
  }
  /**
   * Sets this vector's x value to be `array[ offset ]`, y value to be `array[ offset + 1 ]`,
   * z value to be `array[ offset + 2 ]`, w value to be `array[ offset + 3 ]`.
   *
   * @param {Array<number>} array - An array holding the vector component values.
   * @param {number} [offset=0] - The offset into the array.
   * @return {Vector4} A reference to this vector.
   */
  fromArray(t, e = 0) {
    return this.x = t[e], this.y = t[e + 1], this.z = t[e + 2], this.w = t[e + 3], this;
  }
  /**
   * Writes the components of this vector to the given array. If no array is provided,
   * the method returns a new instance.
   *
   * @param {Array<number>} [array=[]] - The target array holding the vector components.
   * @param {number} [offset=0] - Index of the first element in the array.
   * @return {Array<number>} The vector components.
   */
  toArray(t = [], e = 0) {
    return t[e] = this.x, t[e + 1] = this.y, t[e + 2] = this.z, t[e + 3] = this.w, t;
  }
  /**
   * Sets the components of this vector from the given buffer attribute.
   *
   * @param {BufferAttribute} attribute - The buffer attribute holding vector data.
   * @param {number} index - The index into the attribute.
   * @return {Vector4} A reference to this vector.
   */
  fromBufferAttribute(t, e) {
    return this.x = t.getX(e), this.y = t.getY(e), this.z = t.getZ(e), this.w = t.getW(e), this;
  }
  /**
   * Sets each component of this vector to a pseudo-random value between `0` and
   * `1`, excluding `1`.
   *
   * @return {Vector4} A reference to this vector.
   */
  random() {
    return this.x = Math.random(), this.y = Math.random(), this.z = Math.random(), this.w = Math.random(), this;
  }
  *[Symbol.iterator]() {
    yield this.x, yield this.y, yield this.z, yield this.w;
  }
}
class mh extends Mr {
  /**
   * Render target options.
   *
   * @typedef {Object} RenderTarget~Options
   * @property {boolean} [generateMipmaps=false] - Whether to generate mipmaps or not.
   * @property {number} [magFilter=LinearFilter] - The mag filter.
   * @property {number} [minFilter=LinearFilter] - The min filter.
   * @property {number} [format=RGBAFormat] - The texture format.
   * @property {number} [type=UnsignedByteType] - The texture type.
   * @property {?string} [internalFormat=null] - The texture's internal format.
   * @property {number} [wrapS=ClampToEdgeWrapping] - The texture's uv wrapping mode.
   * @property {number} [wrapT=ClampToEdgeWrapping] - The texture's uv wrapping mode.
   * @property {number} [anisotropy=1] - The texture's anisotropy value.
   * @property {string} [colorSpace=NoColorSpace] - The texture's color space.
   * @property {boolean} [depthBuffer=true] - Whether to allocate a depth buffer or not.
   * @property {boolean} [stencilBuffer=false] - Whether to allocate a stencil buffer or not.
   * @property {boolean} [resolveDepthBuffer=true] - Whether to resolve the depth buffer or not.
   * @property {boolean} [resolveStencilBuffer=true] - Whether  to resolve the stencil buffer or not.
   * @property {?Texture} [depthTexture=null] - Reference to a depth texture.
   * @property {number} [samples=0] - The MSAA samples count.
   * @property {number} [count=1] - Defines the number of color attachments . Must be at least `1`.
   * @property {number} [depth=1] - The texture depth.
   * @property {boolean} [multiview=false] - Whether this target is used for multiview rendering.
   */
  /**
   * Constructs a new render target.
   *
   * @param {number} [width=1] - The width of the render target.
   * @param {number} [height=1] - The height of the render target.
   * @param {RenderTarget~Options} [options] - The configuration object.
   */
  constructor(t = 1, e = 1, n = {}) {
    super(), n = Object.assign({
      generateMipmaps: !1,
      internalFormat: null,
      minFilter: bn,
      depthBuffer: !0,
      stencilBuffer: !1,
      resolveDepthBuffer: !0,
      resolveStencilBuffer: !0,
      depthTexture: null,
      samples: 0,
      count: 1,
      depth: 1,
      multiview: !1
    }, n), this.isRenderTarget = !0, this.width = t, this.height = e, this.depth = n.depth, this.scissor = new ve(0, 0, t, e), this.scissorTest = !1, this.viewport = new ve(0, 0, t, e);
    const r = { width: t, height: e, depth: n.depth }, s = new Ue(r);
    this.textures = [];
    const a = n.count;
    for (let o = 0; o < a; o++)
      this.textures[o] = s.clone(), this.textures[o].isRenderTargetTexture = !0, this.textures[o].renderTarget = this;
    this._setTextureOptions(n), this.depthBuffer = n.depthBuffer, this.stencilBuffer = n.stencilBuffer, this.resolveDepthBuffer = n.resolveDepthBuffer, this.resolveStencilBuffer = n.resolveStencilBuffer, this._depthTexture = null, this.depthTexture = n.depthTexture, this.samples = n.samples, this.multiview = n.multiview;
  }
  _setTextureOptions(t = {}) {
    const e = {
      minFilter: bn,
      generateMipmaps: !1,
      flipY: !1,
      internalFormat: null
    };
    t.mapping !== void 0 && (e.mapping = t.mapping), t.wrapS !== void 0 && (e.wrapS = t.wrapS), t.wrapT !== void 0 && (e.wrapT = t.wrapT), t.wrapR !== void 0 && (e.wrapR = t.wrapR), t.magFilter !== void 0 && (e.magFilter = t.magFilter), t.minFilter !== void 0 && (e.minFilter = t.minFilter), t.format !== void 0 && (e.format = t.format), t.type !== void 0 && (e.type = t.type), t.anisotropy !== void 0 && (e.anisotropy = t.anisotropy), t.colorSpace !== void 0 && (e.colorSpace = t.colorSpace), t.flipY !== void 0 && (e.flipY = t.flipY), t.generateMipmaps !== void 0 && (e.generateMipmaps = t.generateMipmaps), t.internalFormat !== void 0 && (e.internalFormat = t.internalFormat);
    for (let n = 0; n < this.textures.length; n++)
      this.textures[n].setValues(e);
  }
  /**
   * The texture representing the default color attachment.
   *
   * @type {Texture}
   */
  get texture() {
    return this.textures[0];
  }
  set texture(t) {
    this.textures[0] = t;
  }
  set depthTexture(t) {
    this._depthTexture !== null && (this._depthTexture.renderTarget = null), t !== null && (t.renderTarget = this), this._depthTexture = t;
  }
  /**
   * Instead of saving the depth in a renderbuffer, a texture
   * can be used instead which is useful for further processing
   * e.g. in context of post-processing.
   *
   * @type {?DepthTexture}
   * @default null
   */
  get depthTexture() {
    return this._depthTexture;
  }
  /**
   * Sets the size of this render target.
   *
   * @param {number} width - The width.
   * @param {number} height - The height.
   * @param {number} [depth=1] - The depth.
   */
  setSize(t, e, n = 1) {
    if (this.width !== t || this.height !== e || this.depth !== n) {
      this.width = t, this.height = e, this.depth = n;
      for (let r = 0, s = this.textures.length; r < s; r++)
        this.textures[r].image.width = t, this.textures[r].image.height = e, this.textures[r].image.depth = n, this.textures[r].isArrayTexture = this.textures[r].image.depth > 1;
      this.dispose();
    }
    this.viewport.set(0, 0, t, e), this.scissor.set(0, 0, t, e);
  }
  /**
   * Returns a new render target with copied values from this instance.
   *
   * @return {RenderTarget} A clone of this instance.
   */
  clone() {
    return new this.constructor().copy(this);
  }
  /**
   * Copies the settings of the given render target. This is a structural copy so
   * no resources are shared between render targets after the copy. That includes
   * all MRT textures and the depth texture.
   *
   * @param {RenderTarget} source - The render target to copy.
   * @return {RenderTarget} A reference to this instance.
   */
  copy(t) {
    this.width = t.width, this.height = t.height, this.depth = t.depth, this.scissor.copy(t.scissor), this.scissorTest = t.scissorTest, this.viewport.copy(t.viewport), this.textures.length = 0;
    for (let e = 0, n = t.textures.length; e < n; e++) {
      this.textures[e] = t.textures[e].clone(), this.textures[e].isRenderTargetTexture = !0, this.textures[e].renderTarget = this;
      const r = Object.assign({}, t.textures[e].image);
      this.textures[e].source = new Wo(r);
    }
    return this.depthBuffer = t.depthBuffer, this.stencilBuffer = t.stencilBuffer, this.resolveDepthBuffer = t.resolveDepthBuffer, this.resolveStencilBuffer = t.resolveStencilBuffer, t.depthTexture !== null && (this.depthTexture = t.depthTexture.clone()), this.samples = t.samples, this;
  }
  /**
   * Frees the GPU-related resources allocated by this instance. Call this
   * method whenever this instance is no longer used in your app.
   *
   * @fires RenderTarget#dispose
   */
  dispose() {
    this.dispatchEvent({ type: "dispose" });
  }
}
class Di extends mh {
  /**
   * Constructs a new 3D render target.
   *
   * @param {number} [width=1] - The width of the render target.
   * @param {number} [height=1] - The height of the render target.
   * @param {RenderTarget~Options} [options] - The configuration object.
   */
  constructor(t = 1, e = 1, n = {}) {
    super(t, e, n), this.isWebGLRenderTarget = !0;
  }
}
class Al extends Ue {
  /**
   * Constructs a new data array texture.
   *
   * @param {?TypedArray} [data=null] - The buffer data.
   * @param {number} [width=1] - The width of the texture.
   * @param {number} [height=1] - The height of the texture.
   * @param {number} [depth=1] - The depth of the texture.
   */
  constructor(t = null, e = 1, n = 1, r = 1) {
    super(null), this.isDataArrayTexture = !0, this.image = { data: t, width: e, height: n, depth: r }, this.magFilter = Ze, this.minFilter = Ze, this.wrapR = wi, this.generateMipmaps = !1, this.flipY = !1, this.unpackAlignment = 1, this.layerUpdates = /* @__PURE__ */ new Set();
  }
  /**
   * Describes that a specific layer of the texture needs to be updated.
   * Normally when {@link Texture#needsUpdate} is set to `true`, the
   * entire data texture array is sent to the GPU. Marking specific
   * layers will only transmit subsets of all mipmaps associated with a
   * specific depth in the array which is often much more performant.
   *
   * @param {number} layerIndex - The layer index that should be updated.
   */
  addLayerUpdate(t) {
    this.layerUpdates.add(t);
  }
  /**
   * Resets the layer updates registry.
   */
  clearLayerUpdates() {
    this.layerUpdates.clear();
  }
}
class gh extends Ue {
  /**
   * Constructs a new data array texture.
   *
   * @param {?TypedArray} [data=null] - The buffer data.
   * @param {number} [width=1] - The width of the texture.
   * @param {number} [height=1] - The height of the texture.
   * @param {number} [depth=1] - The depth of the texture.
   */
  constructor(t = null, e = 1, n = 1, r = 1) {
    super(null), this.isData3DTexture = !0, this.image = { data: t, width: e, height: n, depth: r }, this.magFilter = Ze, this.minFilter = Ze, this.wrapR = wi, this.generateMipmaps = !1, this.flipY = !1, this.unpackAlignment = 1;
  }
}
class Fi {
  /**
   * Constructs a new bounding box.
   *
   * @param {Vector3} [min=(Infinity,Infinity,Infinity)] - A vector representing the lower boundary of the box.
   * @param {Vector3} [max=(-Infinity,-Infinity,-Infinity)] - A vector representing the upper boundary of the box.
   */
  constructor(t = new V(1 / 0, 1 / 0, 1 / 0), e = new V(-1 / 0, -1 / 0, -1 / 0)) {
    this.isBox3 = !0, this.min = t, this.max = e;
  }
  /**
   * Sets the lower and upper boundaries of this box.
   * Please note that this method only copies the values from the given objects.
   *
   * @param {Vector3} min - The lower boundary of the box.
   * @param {Vector3} max - The upper boundary of the box.
   * @return {Box3} A reference to this bounding box.
   */
  set(t, e) {
    return this.min.copy(t), this.max.copy(e), this;
  }
  /**
   * Sets the upper and lower bounds of this box so it encloses the position data
   * in the given array.
   *
   * @param {Array<number>} array - An array holding 3D position data.
   * @return {Box3} A reference to this bounding box.
   */
  setFromArray(t) {
    this.makeEmpty();
    for (let e = 0, n = t.length; e < n; e += 3)
      this.expandByPoint(hn.fromArray(t, e));
    return this;
  }
  /**
   * Sets the upper and lower bounds of this box so it encloses the position data
   * in the given buffer attribute.
   *
   * @param {BufferAttribute} attribute - A buffer attribute holding 3D position data.
   * @return {Box3} A reference to this bounding box.
   */
  setFromBufferAttribute(t) {
    this.makeEmpty();
    for (let e = 0, n = t.count; e < n; e++)
      this.expandByPoint(hn.fromBufferAttribute(t, e));
    return this;
  }
  /**
   * Sets the upper and lower bounds of this box so it encloses the position data
   * in the given array.
   *
   * @param {Array<Vector3>} points - An array holding 3D position data as instances of {@link Vector3}.
   * @return {Box3} A reference to this bounding box.
   */
  setFromPoints(t) {
    this.makeEmpty();
    for (let e = 0, n = t.length; e < n; e++)
      this.expandByPoint(t[e]);
    return this;
  }
  /**
   * Centers this box on the given center vector and sets this box's width, height and
   * depth to the given size values.
   *
   * @param {Vector3} center - The center of the box.
   * @param {Vector3} size - The x, y and z dimensions of the box.
   * @return {Box3} A reference to this bounding box.
   */
  setFromCenterAndSize(t, e) {
    const n = hn.copy(e).multiplyScalar(0.5);
    return this.min.copy(t).sub(n), this.max.copy(t).add(n), this;
  }
  /**
   * Computes the world-axis-aligned bounding box for the given 3D object
   * (including its children), accounting for the object's, and children's,
   * world transforms. The function may result in a larger box than strictly necessary.
   *
   * @param {Object3D} object - The 3D object to compute the bounding box for.
   * @param {boolean} [precise=false] - If set to `true`, the method computes the smallest
   * world-axis-aligned bounding box at the expense of more computation.
   * @return {Box3} A reference to this bounding box.
   */
  setFromObject(t, e = !1) {
    return this.makeEmpty(), this.expandByObject(t, e);
  }
  /**
   * Returns a new box with copied values from this instance.
   *
   * @return {Box3} A clone of this instance.
   */
  clone() {
    return new this.constructor().copy(this);
  }
  /**
   * Copies the values of the given box to this instance.
   *
   * @param {Box3} box - The box to copy.
   * @return {Box3} A reference to this bounding box.
   */
  copy(t) {
    return this.min.copy(t.min), this.max.copy(t.max), this;
  }
  /**
   * Makes this box empty which means in encloses a zero space in 3D.
   *
   * @return {Box3} A reference to this bounding box.
   */
  makeEmpty() {
    return this.min.x = this.min.y = this.min.z = 1 / 0, this.max.x = this.max.y = this.max.z = -1 / 0, this;
  }
  /**
   * Returns true if this box includes zero points within its bounds.
   * Note that a box with equal lower and upper bounds still includes one
   * point, the one both bounds share.
   *
   * @return {boolean} Whether this box is empty or not.
   */
  isEmpty() {
    return this.max.x < this.min.x || this.max.y < this.min.y || this.max.z < this.min.z;
  }
  /**
   * Returns the center point of this box.
   *
   * @param {Vector3} target - The target vector that is used to store the method's result.
   * @return {Vector3} The center point.
   */
  getCenter(t) {
    return this.isEmpty() ? t.set(0, 0, 0) : t.addVectors(this.min, this.max).multiplyScalar(0.5);
  }
  /**
   * Returns the dimensions of this box.
   *
   * @param {Vector3} target - The target vector that is used to store the method's result.
   * @return {Vector3} The size.
   */
  getSize(t) {
    return this.isEmpty() ? t.set(0, 0, 0) : t.subVectors(this.max, this.min);
  }
  /**
   * Expands the boundaries of this box to include the given point.
   *
   * @param {Vector3} point - The point that should be included by the bounding box.
   * @return {Box3} A reference to this bounding box.
   */
  expandByPoint(t) {
    return this.min.min(t), this.max.max(t), this;
  }
  /**
   * Expands this box equilaterally by the given vector. The width of this
   * box will be expanded by the x component of the vector in both
   * directions. The height of this box will be expanded by the y component of
   * the vector in both directions. The depth of this box will be
   * expanded by the z component of the vector in both directions.
   *
   * @param {Vector3} vector - The vector that should expand the bounding box.
   * @return {Box3} A reference to this bounding box.
   */
  expandByVector(t) {
    return this.min.sub(t), this.max.add(t), this;
  }
  /**
   * Expands each dimension of the box by the given scalar. If negative, the
   * dimensions of the box will be contracted.
   *
   * @param {number} scalar - The scalar value that should expand the bounding box.
   * @return {Box3} A reference to this bounding box.
   */
  expandByScalar(t) {
    return this.min.addScalar(-t), this.max.addScalar(t), this;
  }
  /**
   * Expands the boundaries of this box to include the given 3D object and
   * its children, accounting for the object's, and children's, world
   * transforms. The function may result in a larger box than strictly
   * necessary (unless the precise parameter is set to true).
   *
   * @param {Object3D} object - The 3D object that should expand the bounding box.
   * @param {boolean} precise - If set to `true`, the method expands the bounding box
   * as little as necessary at the expense of more computation.
   * @return {Box3} A reference to this bounding box.
   */
  expandByObject(t, e = !1) {
    t.updateWorldMatrix(!1, !1);
    const n = t.geometry;
    if (n !== void 0) {
      const s = n.getAttribute("position");
      if (e === !0 && s !== void 0 && t.isInstancedMesh !== !0)
        for (let a = 0, o = s.count; a < o; a++)
          t.isMesh === !0 ? t.getVertexPosition(a, hn) : hn.fromBufferAttribute(s, a), hn.applyMatrix4(t.matrixWorld), this.expandByPoint(hn);
      else
        t.boundingBox !== void 0 ? (t.boundingBox === null && t.computeBoundingBox(), ls.copy(t.boundingBox)) : (n.boundingBox === null && n.computeBoundingBox(), ls.copy(n.boundingBox)), ls.applyMatrix4(t.matrixWorld), this.union(ls);
    }
    const r = t.children;
    for (let s = 0, a = r.length; s < a; s++)
      this.expandByObject(r[s], e);
    return this;
  }
  /**
   * Returns `true` if the given point lies within or on the boundaries of this box.
   *
   * @param {Vector3} point - The point to test.
   * @return {boolean} Whether the bounding box contains the given point or not.
   */
  containsPoint(t) {
    return t.x >= this.min.x && t.x <= this.max.x && t.y >= this.min.y && t.y <= this.max.y && t.z >= this.min.z && t.z <= this.max.z;
  }
  /**
   * Returns `true` if this bounding box includes the entirety of the given bounding box.
   * If this box and the given one are identical, this function also returns `true`.
   *
   * @param {Box3} box - The bounding box to test.
   * @return {boolean} Whether the bounding box contains the given bounding box or not.
   */
  containsBox(t) {
    return this.min.x <= t.min.x && t.max.x <= this.max.x && this.min.y <= t.min.y && t.max.y <= this.max.y && this.min.z <= t.min.z && t.max.z <= this.max.z;
  }
  /**
   * Returns a point as a proportion of this box's width, height and depth.
   *
   * @param {Vector3} point - A point in 3D space.
   * @param {Vector3} target - The target vector that is used to store the method's result.
   * @return {Vector3} A point as a proportion of this box's width, height and depth.
   */
  getParameter(t, e) {
    return e.set(
      (t.x - this.min.x) / (this.max.x - this.min.x),
      (t.y - this.min.y) / (this.max.y - this.min.y),
      (t.z - this.min.z) / (this.max.z - this.min.z)
    );
  }
  /**
   * Returns `true` if the given bounding box intersects with this bounding box.
   *
   * @param {Box3} box - The bounding box to test.
   * @return {boolean} Whether the given bounding box intersects with this bounding box.
   */
  intersectsBox(t) {
    return t.max.x >= this.min.x && t.min.x <= this.max.x && t.max.y >= this.min.y && t.min.y <= this.max.y && t.max.z >= this.min.z && t.min.z <= this.max.z;
  }
  /**
   * Returns `true` if the given bounding sphere intersects with this bounding box.
   *
   * @param {Sphere} sphere - The bounding sphere to test.
   * @return {boolean} Whether the given bounding sphere intersects with this bounding box.
   */
  intersectsSphere(t) {
    return this.clampPoint(t.center, hn), hn.distanceToSquared(t.center) <= t.radius * t.radius;
  }
  /**
   * Returns `true` if the given plane intersects with this bounding box.
   *
   * @param {Plane} plane - The plane to test.
   * @return {boolean} Whether the given plane intersects with this bounding box.
   */
  intersectsPlane(t) {
    let e, n;
    return t.normal.x > 0 ? (e = t.normal.x * this.min.x, n = t.normal.x * this.max.x) : (e = t.normal.x * this.max.x, n = t.normal.x * this.min.x), t.normal.y > 0 ? (e += t.normal.y * this.min.y, n += t.normal.y * this.max.y) : (e += t.normal.y * this.max.y, n += t.normal.y * this.min.y), t.normal.z > 0 ? (e += t.normal.z * this.min.z, n += t.normal.z * this.max.z) : (e += t.normal.z * this.max.z, n += t.normal.z * this.min.z), e <= -t.constant && n >= -t.constant;
  }
  /**
   * Returns `true` if the given triangle intersects with this bounding box.
   *
   * @param {Triangle} triangle - The triangle to test.
   * @return {boolean} Whether the given triangle intersects with this bounding box.
   */
  intersectsTriangle(t) {
    if (this.isEmpty())
      return !1;
    this.getCenter(Rr), us.subVectors(this.max, Rr), Wi.subVectors(t.a, Rr), Xi.subVectors(t.b, Rr), qi.subVectors(t.c, Rr), Kn.subVectors(Xi, Wi), Zn.subVectors(qi, Xi), mi.subVectors(Wi, qi);
    let e = [
      0,
      -Kn.z,
      Kn.y,
      0,
      -Zn.z,
      Zn.y,
      0,
      -mi.z,
      mi.y,
      Kn.z,
      0,
      -Kn.x,
      Zn.z,
      0,
      -Zn.x,
      mi.z,
      0,
      -mi.x,
      -Kn.y,
      Kn.x,
      0,
      -Zn.y,
      Zn.x,
      0,
      -mi.y,
      mi.x,
      0
    ];
    return !la(e, Wi, Xi, qi, us) || (e = [1, 0, 0, 0, 1, 0, 0, 0, 1], !la(e, Wi, Xi, qi, us)) ? !1 : (hs.crossVectors(Kn, Zn), e = [hs.x, hs.y, hs.z], la(e, Wi, Xi, qi, us));
  }
  /**
   * Clamps the given point within the bounds of this box.
   *
   * @param {Vector3} point - The point to clamp.
   * @param {Vector3} target - The target vector that is used to store the method's result.
   * @return {Vector3} The clamped point.
   */
  clampPoint(t, e) {
    return e.copy(t).clamp(this.min, this.max);
  }
  /**
   * Returns the euclidean distance from any edge of this box to the specified point. If
   * the given point lies inside of this box, the distance will be `0`.
   *
   * @param {Vector3} point - The point to compute the distance to.
   * @return {number} The euclidean distance.
   */
  distanceToPoint(t) {
    return this.clampPoint(t, hn).distanceTo(t);
  }
  /**
   * Returns a bounding sphere that encloses this bounding box.
   *
   * @param {Sphere} target - The target sphere that is used to store the method's result.
   * @return {Sphere} The bounding sphere that encloses this bounding box.
   */
  getBoundingSphere(t) {
    return this.isEmpty() ? t.makeEmpty() : (this.getCenter(t.center), t.radius = this.getSize(hn).length() * 0.5), t;
  }
  /**
   * Computes the intersection of this bounding box and the given one, setting the upper
   * bound of this box to the lesser of the two boxes' upper bounds and the
   * lower bound of this box to the greater of the two boxes' lower bounds. If
   * there's no overlap, makes this box empty.
   *
   * @param {Box3} box - The bounding box to intersect with.
   * @return {Box3} A reference to this bounding box.
   */
  intersect(t) {
    return this.min.max(t.min), this.max.min(t.max), this.isEmpty() && this.makeEmpty(), this;
  }
  /**
   * Computes the union of this box and another and the given one, setting the upper
   * bound of this box to the greater of the two boxes' upper bounds and the
   * lower bound of this box to the lesser of the two boxes' lower bounds.
   *
   * @param {Box3} box - The bounding box that will be unioned with this instance.
   * @return {Box3} A reference to this bounding box.
   */
  union(t) {
    return this.min.min(t.min), this.max.max(t.max), this;
  }
  /**
   * Transforms this bounding box by the given 4x4 transformation matrix.
   *
   * @param {Matrix4} matrix - The transformation matrix.
   * @return {Box3} A reference to this bounding box.
   */
  applyMatrix4(t) {
    return this.isEmpty() ? this : (Cn[0].set(this.min.x, this.min.y, this.min.z).applyMatrix4(t), Cn[1].set(this.min.x, this.min.y, this.max.z).applyMatrix4(t), Cn[2].set(this.min.x, this.max.y, this.min.z).applyMatrix4(t), Cn[3].set(this.min.x, this.max.y, this.max.z).applyMatrix4(t), Cn[4].set(this.max.x, this.min.y, this.min.z).applyMatrix4(t), Cn[5].set(this.max.x, this.min.y, this.max.z).applyMatrix4(t), Cn[6].set(this.max.x, this.max.y, this.min.z).applyMatrix4(t), Cn[7].set(this.max.x, this.max.y, this.max.z).applyMatrix4(t), this.setFromPoints(Cn), this);
  }
  /**
   * Adds the given offset to both the upper and lower bounds of this bounding box,
   * effectively moving it in 3D space.
   *
   * @param {Vector3} offset - The offset that should be used to translate the bounding box.
   * @return {Box3} A reference to this bounding box.
   */
  translate(t) {
    return this.min.add(t), this.max.add(t), this;
  }
  /**
   * Returns `true` if this bounding box is equal with the given one.
   *
   * @param {Box3} box - The box to test for equality.
   * @return {boolean} Whether this bounding box is equal with the given one.
   */
  equals(t) {
    return t.min.equals(this.min) && t.max.equals(this.max);
  }
  /**
   * Returns a serialized structure of the bounding box.
   *
   * @return {Object} Serialized structure with fields representing the object state.
   */
  toJSON() {
    return {
      min: this.min.toArray(),
      max: this.max.toArray()
    };
  }
  /**
   * Returns a serialized structure of the bounding box.
   *
   * @param {Object} json - The serialized json to set the box from.
   * @return {Box3} A reference to this bounding box.
   */
  fromJSON(t) {
    return this.min.fromArray(t.min), this.max.fromArray(t.max), this;
  }
}
const Cn = [
  /* @__PURE__ */ new V(),
  /* @__PURE__ */ new V(),
  /* @__PURE__ */ new V(),
  /* @__PURE__ */ new V(),
  /* @__PURE__ */ new V(),
  /* @__PURE__ */ new V(),
  /* @__PURE__ */ new V(),
  /* @__PURE__ */ new V()
], hn = /* @__PURE__ */ new V(), ls = /* @__PURE__ */ new Fi(), Wi = /* @__PURE__ */ new V(), Xi = /* @__PURE__ */ new V(), qi = /* @__PURE__ */ new V(), Kn = /* @__PURE__ */ new V(), Zn = /* @__PURE__ */ new V(), mi = /* @__PURE__ */ new V(), Rr = /* @__PURE__ */ new V(), us = /* @__PURE__ */ new V(), hs = /* @__PURE__ */ new V(), gi = /* @__PURE__ */ new V();
function la(i, t, e, n, r) {
  for (let s = 0, a = i.length - 3; s <= a; s += 3) {
    gi.fromArray(i, s);
    const o = r.x * Math.abs(gi.x) + r.y * Math.abs(gi.y) + r.z * Math.abs(gi.z), c = t.dot(gi), l = e.dot(gi), u = n.dot(gi);
    if (Math.max(-Math.max(c, l, u), Math.min(c, l, u)) > o)
      return !1;
  }
  return !0;
}
const _h = /* @__PURE__ */ new Fi(), Cr = /* @__PURE__ */ new V(), ua = /* @__PURE__ */ new V();
class rs {
  /**
   * Constructs a new sphere.
   *
   * @param {Vector3} [center=(0,0,0)] - The center of the sphere
   * @param {number} [radius=-1] - The radius of the sphere.
   */
  constructor(t = new V(), e = -1) {
    this.isSphere = !0, this.center = t, this.radius = e;
  }
  /**
   * Sets the sphere's components by copying the given values.
   *
   * @param {Vector3} center - The center.
   * @param {number} radius - The radius.
   * @return {Sphere} A reference to this sphere.
   */
  set(t, e) {
    return this.center.copy(t), this.radius = e, this;
  }
  /**
   * Computes the minimum bounding sphere for list of points.
   * If the optional center point is given, it is used as the sphere's
   * center. Otherwise, the center of the axis-aligned bounding box
   * encompassing the points is calculated.
   *
   * @param {Array<Vector3>} points - A list of points in 3D space.
   * @param {Vector3} [optionalCenter] - The center of the sphere.
   * @return {Sphere} A reference to this sphere.
   */
  setFromPoints(t, e) {
    const n = this.center;
    e !== void 0 ? n.copy(e) : _h.setFromPoints(t).getCenter(n);
    let r = 0;
    for (let s = 0, a = t.length; s < a; s++)
      r = Math.max(r, n.distanceToSquared(t[s]));
    return this.radius = Math.sqrt(r), this;
  }
  /**
   * Copies the values of the given sphere to this instance.
   *
   * @param {Sphere} sphere - The sphere to copy.
   * @return {Sphere} A reference to this sphere.
   */
  copy(t) {
    return this.center.copy(t.center), this.radius = t.radius, this;
  }
  /**
   * Returns `true` if the sphere is empty (the radius set to a negative number).
   *
   * Spheres with a radius of `0` contain only their center point and are not
   * considered to be empty.
   *
   * @return {boolean} Whether this sphere is empty or not.
   */
  isEmpty() {
    return this.radius < 0;
  }
  /**
   * Makes this sphere empty which means in encloses a zero space in 3D.
   *
   * @return {Sphere} A reference to this sphere.
   */
  makeEmpty() {
    return this.center.set(0, 0, 0), this.radius = -1, this;
  }
  /**
   * Returns `true` if this sphere contains the given point inclusive of
   * the surface of the sphere.
   *
   * @param {Vector3} point - The point to check.
   * @return {boolean} Whether this sphere contains the given point or not.
   */
  containsPoint(t) {
    return t.distanceToSquared(this.center) <= this.radius * this.radius;
  }
  /**
   * Returns the closest distance from the boundary of the sphere to the
   * given point. If the sphere contains the point, the distance will
   * be negative.
   *
   * @param {Vector3} point - The point to compute the distance to.
   * @return {number} The distance to the point.
   */
  distanceToPoint(t) {
    return t.distanceTo(this.center) - this.radius;
  }
  /**
   * Returns `true` if this sphere intersects with the given one.
   *
   * @param {Sphere} sphere - The sphere to test.
   * @return {boolean} Whether this sphere intersects with the given one or not.
   */
  intersectsSphere(t) {
    const e = this.radius + t.radius;
    return t.center.distanceToSquared(this.center) <= e * e;
  }
  /**
   * Returns `true` if this sphere intersects with the given box.
   *
   * @param {Box3} box - The box to test.
   * @return {boolean} Whether this sphere intersects with the given box or not.
   */
  intersectsBox(t) {
    return t.intersectsSphere(this);
  }
  /**
   * Returns `true` if this sphere intersects with the given plane.
   *
   * @param {Plane} plane - The plane to test.
   * @return {boolean} Whether this sphere intersects with the given plane or not.
   */
  intersectsPlane(t) {
    return Math.abs(t.distanceToPoint(this.center)) <= this.radius;
  }
  /**
   * Clamps a point within the sphere. If the point is outside the sphere, it
   * will clamp it to the closest point on the edge of the sphere. Points
   * already inside the sphere will not be affected.
   *
   * @param {Vector3} point - The plane to clamp.
   * @param {Vector3} target - The target vector that is used to store the method's result.
   * @return {Vector3} The clamped point.
   */
  clampPoint(t, e) {
    const n = this.center.distanceToSquared(t);
    return e.copy(t), n > this.radius * this.radius && (e.sub(this.center).normalize(), e.multiplyScalar(this.radius).add(this.center)), e;
  }
  /**
   * Returns a bounding box that encloses this sphere.
   *
   * @param {Box3} target - The target box that is used to store the method's result.
   * @return {Box3} The bounding box that encloses this sphere.
   */
  getBoundingBox(t) {
    return this.isEmpty() ? (t.makeEmpty(), t) : (t.set(this.center, this.center), t.expandByScalar(this.radius), t);
  }
  /**
   * Transforms this sphere with the given 4x4 transformation matrix.
   *
   * @param {Matrix4} matrix - The transformation matrix.
   * @return {Sphere} A reference to this sphere.
   */
  applyMatrix4(t) {
    return this.center.applyMatrix4(t), this.radius = this.radius * t.getMaxScaleOnAxis(), this;
  }
  /**
   * Translates the sphere's center by the given offset.
   *
   * @param {Vector3} offset - The offset.
   * @return {Sphere} A reference to this sphere.
   */
  translate(t) {
    return this.center.add(t), this;
  }
  /**
   * Expands the boundaries of this sphere to include the given point.
   *
   * @param {Vector3} point - The point to include.
   * @return {Sphere} A reference to this sphere.
   */
  expandByPoint(t) {
    if (this.isEmpty())
      return this.center.copy(t), this.radius = 0, this;
    Cr.subVectors(t, this.center);
    const e = Cr.lengthSq();
    if (e > this.radius * this.radius) {
      const n = Math.sqrt(e), r = (n - this.radius) * 0.5;
      this.center.addScaledVector(Cr, r / n), this.radius += r;
    }
    return this;
  }
  /**
   * Expands this sphere to enclose both the original sphere and the given sphere.
   *
   * @param {Sphere} sphere - The sphere to include.
   * @return {Sphere} A reference to this sphere.
   */
  union(t) {
    return t.isEmpty() ? this : this.isEmpty() ? (this.copy(t), this) : (this.center.equals(t.center) === !0 ? this.radius = Math.max(this.radius, t.radius) : (ua.subVectors(t.center, this.center).setLength(t.radius), this.expandByPoint(Cr.copy(t.center).add(ua)), this.expandByPoint(Cr.copy(t.center).sub(ua))), this);
  }
  /**
   * Returns `true` if this sphere is equal with the given one.
   *
   * @param {Sphere} sphere - The sphere to test for equality.
   * @return {boolean} Whether this bounding sphere is equal with the given one.
   */
  equals(t) {
    return t.center.equals(this.center) && t.radius === this.radius;
  }
  /**
   * Returns a new sphere with copied values from this instance.
   *
   * @return {Sphere} A clone of this instance.
   */
  clone() {
    return new this.constructor().copy(this);
  }
  /**
   * Returns a serialized structure of the bounding sphere.
   *
   * @return {Object} Serialized structure with fields representing the object state.
   */
  toJSON() {
    return {
      radius: this.radius,
      center: this.center.toArray()
    };
  }
  /**
   * Returns a serialized structure of the bounding sphere.
   *
   * @param {Object} json - The serialized json to set the sphere from.
   * @return {Box3} A reference to this bounding sphere.
   */
  fromJSON(t) {
    return this.radius = t.radius, this.center.fromArray(t.center), this;
  }
}
const Pn = /* @__PURE__ */ new V(), ha = /* @__PURE__ */ new V(), fs = /* @__PURE__ */ new V(), Jn = /* @__PURE__ */ new V(), fa = /* @__PURE__ */ new V(), ds = /* @__PURE__ */ new V(), da = /* @__PURE__ */ new V();
class vh {
  /**
   * Constructs a new ray.
   *
   * @param {Vector3} [origin=(0,0,0)] - The origin of the ray.
   * @param {Vector3} [direction=(0,0,-1)] - The (normalized) direction of the ray.
   */
  constructor(t = new V(), e = new V(0, 0, -1)) {
    this.origin = t, this.direction = e;
  }
  /**
   * Sets the ray's components by copying the given values.
   *
   * @param {Vector3} origin - The origin.
   * @param {Vector3} direction - The direction.
   * @return {Ray} A reference to this ray.
   */
  set(t, e) {
    return this.origin.copy(t), this.direction.copy(e), this;
  }
  /**
   * Copies the values of the given ray to this instance.
   *
   * @param {Ray} ray - The ray to copy.
   * @return {Ray} A reference to this ray.
   */
  copy(t) {
    return this.origin.copy(t.origin), this.direction.copy(t.direction), this;
  }
  /**
   * Returns a vector that is located at a given distance along this ray.
   *
   * @param {number} t - The distance along the ray to retrieve a position for.
   * @param {Vector3} target - The target vector that is used to store the method's result.
   * @return {Vector3} A position on the ray.
   */
  at(t, e) {
    return e.copy(this.origin).addScaledVector(this.direction, t);
  }
  /**
   * Adjusts the direction of the ray to point at the given vector in world space.
   *
   * @param {Vector3} v - The target position.
   * @return {Ray} A reference to this ray.
   */
  lookAt(t) {
    return this.direction.copy(t).sub(this.origin).normalize(), this;
  }
  /**
   * Shift the origin of this ray along its direction by the given distance.
   *
   * @param {number} t - The distance along the ray to interpolate.
   * @return {Ray} A reference to this ray.
   */
  recast(t) {
    return this.origin.copy(this.at(t, Pn)), this;
  }
  /**
   * Returns the point along this ray that is closest to the given point.
   *
   * @param {Vector3} point - A point in 3D space to get the closet location on the ray for.
   * @param {Vector3} target - The target vector that is used to store the method's result.
   * @return {Vector3} The closest point on this ray.
   */
  closestPointToPoint(t, e) {
    e.subVectors(t, this.origin);
    const n = e.dot(this.direction);
    return n < 0 ? e.copy(this.origin) : e.copy(this.origin).addScaledVector(this.direction, n);
  }
  /**
   * Returns the distance of the closest approach between this ray and the given point.
   *
   * @param {Vector3} point - A point in 3D space to compute the distance to.
   * @return {number} The distance.
   */
  distanceToPoint(t) {
    return Math.sqrt(this.distanceSqToPoint(t));
  }
  /**
   * Returns the squared distance of the closest approach between this ray and the given point.
   *
   * @param {Vector3} point - A point in 3D space to compute the distance to.
   * @return {number} The squared distance.
   */
  distanceSqToPoint(t) {
    const e = Pn.subVectors(t, this.origin).dot(this.direction);
    return e < 0 ? this.origin.distanceToSquared(t) : (Pn.copy(this.origin).addScaledVector(this.direction, e), Pn.distanceToSquared(t));
  }
  /**
   * Returns the squared distance between this ray and the given line segment.
   *
   * @param {Vector3} v0 - The start point of the line segment.
   * @param {Vector3} v1 - The end point of the line segment.
   * @param {Vector3} [optionalPointOnRay] - When provided, it receives the point on this ray that is closest to the segment.
   * @param {Vector3} [optionalPointOnSegment] - When provided, it receives the point on the line segment that is closest to this ray.
   * @return {number} The squared distance.
   */
  distanceSqToSegment(t, e, n, r) {
    ha.copy(t).add(e).multiplyScalar(0.5), fs.copy(e).sub(t).normalize(), Jn.copy(this.origin).sub(ha);
    const s = t.distanceTo(e) * 0.5, a = -this.direction.dot(fs), o = Jn.dot(this.direction), c = -Jn.dot(fs), l = Jn.lengthSq(), u = Math.abs(1 - a * a);
    let f, d, p, v;
    if (u > 0)
      if (f = a * c - o, d = a * o - c, v = s * u, f >= 0)
        if (d >= -v)
          if (d <= v) {
            const E = 1 / u;
            f *= E, d *= E, p = f * (f + a * d + 2 * o) + d * (a * f + d + 2 * c) + l;
          } else
            d = s, f = Math.max(0, -(a * d + o)), p = -f * f + d * (d + 2 * c) + l;
        else
          d = -s, f = Math.max(0, -(a * d + o)), p = -f * f + d * (d + 2 * c) + l;
      else
        d <= -v ? (f = Math.max(0, -(-a * s + o)), d = f > 0 ? -s : Math.min(Math.max(-s, -c), s), p = -f * f + d * (d + 2 * c) + l) : d <= v ? (f = 0, d = Math.min(Math.max(-s, -c), s), p = d * (d + 2 * c) + l) : (f = Math.max(0, -(a * s + o)), d = f > 0 ? s : Math.min(Math.max(-s, -c), s), p = -f * f + d * (d + 2 * c) + l);
    else
      d = a > 0 ? -s : s, f = Math.max(0, -(a * d + o)), p = -f * f + d * (d + 2 * c) + l;
    return n && n.copy(this.origin).addScaledVector(this.direction, f), r && r.copy(ha).addScaledVector(fs, d), p;
  }
  /**
   * Intersects this ray with the given sphere, returning the intersection
   * point or `null` if there is no intersection.
   *
   * @param {Sphere} sphere - The sphere to intersect.
   * @param {Vector3} target - The target vector that is used to store the method's result.
   * @return {?Vector3} The intersection point.
   */
  intersectSphere(t, e) {
    Pn.subVectors(t.center, this.origin);
    const n = Pn.dot(this.direction), r = Pn.dot(Pn) - n * n, s = t.radius * t.radius;
    if (r > s) return null;
    const a = Math.sqrt(s - r), o = n - a, c = n + a;
    return c < 0 ? null : o < 0 ? this.at(c, e) : this.at(o, e);
  }
  /**
   * Returns `true` if this ray intersects with the given sphere.
   *
   * @param {Sphere} sphere - The sphere to intersect.
   * @return {boolean} Whether this ray intersects with the given sphere or not.
   */
  intersectsSphere(t) {
    return t.radius < 0 ? !1 : this.distanceSqToPoint(t.center) <= t.radius * t.radius;
  }
  /**
   * Computes the distance from the ray's origin to the given plane. Returns `null` if the ray
   * does not intersect with the plane.
   *
   * @param {Plane} plane - The plane to compute the distance to.
   * @return {?number} Whether this ray intersects with the given sphere or not.
   */
  distanceToPlane(t) {
    const e = t.normal.dot(this.direction);
    if (e === 0)
      return t.distanceToPoint(this.origin) === 0 ? 0 : null;
    const n = -(this.origin.dot(t.normal) + t.constant) / e;
    return n >= 0 ? n : null;
  }
  /**
   * Intersects this ray with the given plane, returning the intersection
   * point or `null` if there is no intersection.
   *
   * @param {Plane} plane - The plane to intersect.
   * @param {Vector3} target - The target vector that is used to store the method's result.
   * @return {?Vector3} The intersection point.
   */
  intersectPlane(t, e) {
    const n = this.distanceToPlane(t);
    return n === null ? null : this.at(n, e);
  }
  /**
   * Returns `true` if this ray intersects with the given plane.
   *
   * @param {Plane} plane - The plane to intersect.
   * @return {boolean} Whether this ray intersects with the given plane or not.
   */
  intersectsPlane(t) {
    const e = t.distanceToPoint(this.origin);
    return e === 0 || t.normal.dot(this.direction) * e < 0;
  }
  /**
   * Intersects this ray with the given bounding box, returning the intersection
   * point or `null` if there is no intersection.
   *
   * @param {Box3} box - The box to intersect.
   * @param {Vector3} target - The target vector that is used to store the method's result.
   * @return {?Vector3} The intersection point.
   */
  intersectBox(t, e) {
    let n, r, s, a, o, c;
    const l = 1 / this.direction.x, u = 1 / this.direction.y, f = 1 / this.direction.z, d = this.origin;
    return l >= 0 ? (n = (t.min.x - d.x) * l, r = (t.max.x - d.x) * l) : (n = (t.max.x - d.x) * l, r = (t.min.x - d.x) * l), u >= 0 ? (s = (t.min.y - d.y) * u, a = (t.max.y - d.y) * u) : (s = (t.max.y - d.y) * u, a = (t.min.y - d.y) * u), n > a || s > r || ((s > n || isNaN(n)) && (n = s), (a < r || isNaN(r)) && (r = a), f >= 0 ? (o = (t.min.z - d.z) * f, c = (t.max.z - d.z) * f) : (o = (t.max.z - d.z) * f, c = (t.min.z - d.z) * f), n > c || o > r) || ((o > n || n !== n) && (n = o), (c < r || r !== r) && (r = c), r < 0) ? null : this.at(n >= 0 ? n : r, e);
  }
  /**
   * Returns `true` if this ray intersects with the given box.
   *
   * @param {Box3} box - The box to intersect.
   * @return {boolean} Whether this ray intersects with the given box or not.
   */
  intersectsBox(t) {
    return this.intersectBox(t, Pn) !== null;
  }
  /**
   * Intersects this ray with the given triangle, returning the intersection
   * point or `null` if there is no intersection.
   *
   * @param {Vector3} a - The first vertex of the triangle.
   * @param {Vector3} b - The second vertex of the triangle.
   * @param {Vector3} c - The third vertex of the triangle.
   * @param {boolean} backfaceCulling - Whether to use backface culling or not.
   * @param {Vector3} target - The target vector that is used to store the method's result.
   * @return {?Vector3} The intersection point.
   */
  intersectTriangle(t, e, n, r, s) {
    fa.subVectors(e, t), ds.subVectors(n, t), da.crossVectors(fa, ds);
    let a = this.direction.dot(da), o;
    if (a > 0) {
      if (r) return null;
      o = 1;
    } else if (a < 0)
      o = -1, a = -a;
    else
      return null;
    Jn.subVectors(this.origin, t);
    const c = o * this.direction.dot(ds.crossVectors(Jn, ds));
    if (c < 0)
      return null;
    const l = o * this.direction.dot(fa.cross(Jn));
    if (l < 0 || c + l > a)
      return null;
    const u = -o * Jn.dot(da);
    return u < 0 ? null : this.at(u / a, s);
  }
  /**
   * Transforms this ray with the given 4x4 transformation matrix.
   *
   * @param {Matrix4} matrix4 - The transformation matrix.
   * @return {Ray} A reference to this ray.
   */
  applyMatrix4(t) {
    return this.origin.applyMatrix4(t), this.direction.transformDirection(t), this;
  }
  /**
   * Returns `true` if this ray is equal with the given one.
   *
   * @param {Ray} ray - The ray to test for equality.
   * @return {boolean} Whether this ray is equal with the given one.
   */
  equals(t) {
    return t.origin.equals(this.origin) && t.direction.equals(this.direction);
  }
  /**
   * Returns a new ray with copied values from this instance.
   *
   * @return {Ray} A clone of this instance.
   */
  clone() {
    return new this.constructor().copy(this);
  }
}
class me {
  /**
   * Constructs a new 4x4 matrix. The arguments are supposed to be
   * in row-major order. If no arguments are provided, the constructor
   * initializes the matrix as an identity matrix.
   *
   * @param {number} [n11] - 1-1 matrix element.
   * @param {number} [n12] - 1-2 matrix element.
   * @param {number} [n13] - 1-3 matrix element.
   * @param {number} [n14] - 1-4 matrix element.
   * @param {number} [n21] - 2-1 matrix element.
   * @param {number} [n22] - 2-2 matrix element.
   * @param {number} [n23] - 2-3 matrix element.
   * @param {number} [n24] - 2-4 matrix element.
   * @param {number} [n31] - 3-1 matrix element.
   * @param {number} [n32] - 3-2 matrix element.
   * @param {number} [n33] - 3-3 matrix element.
   * @param {number} [n34] - 3-4 matrix element.
   * @param {number} [n41] - 4-1 matrix element.
   * @param {number} [n42] - 4-2 matrix element.
   * @param {number} [n43] - 4-3 matrix element.
   * @param {number} [n44] - 4-4 matrix element.
   */
  constructor(t, e, n, r, s, a, o, c, l, u, f, d, p, v, E, g) {
    me.prototype.isMatrix4 = !0, this.elements = [
      1,
      0,
      0,
      0,
      0,
      1,
      0,
      0,
      0,
      0,
      1,
      0,
      0,
      0,
      0,
      1
    ], t !== void 0 && this.set(t, e, n, r, s, a, o, c, l, u, f, d, p, v, E, g);
  }
  /**
   * Sets the elements of the matrix.The arguments are supposed to be
   * in row-major order.
   *
   * @param {number} [n11] - 1-1 matrix element.
   * @param {number} [n12] - 1-2 matrix element.
   * @param {number} [n13] - 1-3 matrix element.
   * @param {number} [n14] - 1-4 matrix element.
   * @param {number} [n21] - 2-1 matrix element.
   * @param {number} [n22] - 2-2 matrix element.
   * @param {number} [n23] - 2-3 matrix element.
   * @param {number} [n24] - 2-4 matrix element.
   * @param {number} [n31] - 3-1 matrix element.
   * @param {number} [n32] - 3-2 matrix element.
   * @param {number} [n33] - 3-3 matrix element.
   * @param {number} [n34] - 3-4 matrix element.
   * @param {number} [n41] - 4-1 matrix element.
   * @param {number} [n42] - 4-2 matrix element.
   * @param {number} [n43] - 4-3 matrix element.
   * @param {number} [n44] - 4-4 matrix element.
   * @return {Matrix4} A reference to this matrix.
   */
  set(t, e, n, r, s, a, o, c, l, u, f, d, p, v, E, g) {
    const m = this.elements;
    return m[0] = t, m[4] = e, m[8] = n, m[12] = r, m[1] = s, m[5] = a, m[9] = o, m[13] = c, m[2] = l, m[6] = u, m[10] = f, m[14] = d, m[3] = p, m[7] = v, m[11] = E, m[15] = g, this;
  }
  /**
   * Sets this matrix to the 4x4 identity matrix.
   *
   * @return {Matrix4} A reference to this matrix.
   */
  identity() {
    return this.set(
      1,
      0,
      0,
      0,
      0,
      1,
      0,
      0,
      0,
      0,
      1,
      0,
      0,
      0,
      0,
      1
    ), this;
  }
  /**
   * Returns a matrix with copied values from this instance.
   *
   * @return {Matrix4} A clone of this instance.
   */
  clone() {
    return new me().fromArray(this.elements);
  }
  /**
   * Copies the values of the given matrix to this instance.
   *
   * @param {Matrix4} m - The matrix to copy.
   * @return {Matrix4} A reference to this matrix.
   */
  copy(t) {
    const e = this.elements, n = t.elements;
    return e[0] = n[0], e[1] = n[1], e[2] = n[2], e[3] = n[3], e[4] = n[4], e[5] = n[5], e[6] = n[6], e[7] = n[7], e[8] = n[8], e[9] = n[9], e[10] = n[10], e[11] = n[11], e[12] = n[12], e[13] = n[13], e[14] = n[14], e[15] = n[15], this;
  }
  /**
   * Copies the translation component of the given matrix
   * into this matrix's translation component.
   *
   * @param {Matrix4} m - The matrix to copy the translation component.
   * @return {Matrix4} A reference to this matrix.
   */
  copyPosition(t) {
    const e = this.elements, n = t.elements;
    return e[12] = n[12], e[13] = n[13], e[14] = n[14], this;
  }
  /**
   * Set the upper 3x3 elements of this matrix to the values of given 3x3 matrix.
   *
   * @param {Matrix3} m - The 3x3 matrix.
   * @return {Matrix4} A reference to this matrix.
   */
  setFromMatrix3(t) {
    const e = t.elements;
    return this.set(
      e[0],
      e[3],
      e[6],
      0,
      e[1],
      e[4],
      e[7],
      0,
      e[2],
      e[5],
      e[8],
      0,
      0,
      0,
      0,
      1
    ), this;
  }
  /**
   * Extracts the basis of this matrix into the three axis vectors provided.
   *
   * @param {Vector3} xAxis - The basis's x axis.
   * @param {Vector3} yAxis - The basis's y axis.
   * @param {Vector3} zAxis - The basis's z axis.
   * @return {Matrix4} A reference to this matrix.
   */
  extractBasis(t, e, n) {
    return t.setFromMatrixColumn(this, 0), e.setFromMatrixColumn(this, 1), n.setFromMatrixColumn(this, 2), this;
  }
  /**
   * Sets the given basis vectors to this matrix.
   *
   * @param {Vector3} xAxis - The basis's x axis.
   * @param {Vector3} yAxis - The basis's y axis.
   * @param {Vector3} zAxis - The basis's z axis.
   * @return {Matrix4} A reference to this matrix.
   */
  makeBasis(t, e, n) {
    return this.set(
      t.x,
      e.x,
      n.x,
      0,
      t.y,
      e.y,
      n.y,
      0,
      t.z,
      e.z,
      n.z,
      0,
      0,
      0,
      0,
      1
    ), this;
  }
  /**
   * Extracts the rotation component of the given matrix
   * into this matrix's rotation component.
   *
   * Note: This method does not support reflection matrices.
   *
   * @param {Matrix4} m - The matrix.
   * @return {Matrix4} A reference to this matrix.
   */
  extractRotation(t) {
    const e = this.elements, n = t.elements, r = 1 / Yi.setFromMatrixColumn(t, 0).length(), s = 1 / Yi.setFromMatrixColumn(t, 1).length(), a = 1 / Yi.setFromMatrixColumn(t, 2).length();
    return e[0] = n[0] * r, e[1] = n[1] * r, e[2] = n[2] * r, e[3] = 0, e[4] = n[4] * s, e[5] = n[5] * s, e[6] = n[6] * s, e[7] = 0, e[8] = n[8] * a, e[9] = n[9] * a, e[10] = n[10] * a, e[11] = 0, e[12] = 0, e[13] = 0, e[14] = 0, e[15] = 1, this;
  }
  /**
   * Sets the rotation component (the upper left 3x3 matrix) of this matrix to
   * the rotation specified by the given Euler angles. The rest of
   * the matrix is set to the identity. Depending on the {@link Euler#order},
   * there are six possible outcomes. See [this page]{@link https://en.wikipedia.org/wiki/Euler_angles#Rotation_matrix}
   * for a complete list.
   *
   * @param {Euler} euler - The Euler angles.
   * @return {Matrix4} A reference to this matrix.
   */
  makeRotationFromEuler(t) {
    const e = this.elements, n = t.x, r = t.y, s = t.z, a = Math.cos(n), o = Math.sin(n), c = Math.cos(r), l = Math.sin(r), u = Math.cos(s), f = Math.sin(s);
    if (t.order === "XYZ") {
      const d = a * u, p = a * f, v = o * u, E = o * f;
      e[0] = c * u, e[4] = -c * f, e[8] = l, e[1] = p + v * l, e[5] = d - E * l, e[9] = -o * c, e[2] = E - d * l, e[6] = v + p * l, e[10] = a * c;
    } else if (t.order === "YXZ") {
      const d = c * u, p = c * f, v = l * u, E = l * f;
      e[0] = d + E * o, e[4] = v * o - p, e[8] = a * l, e[1] = a * f, e[5] = a * u, e[9] = -o, e[2] = p * o - v, e[6] = E + d * o, e[10] = a * c;
    } else if (t.order === "ZXY") {
      const d = c * u, p = c * f, v = l * u, E = l * f;
      e[0] = d - E * o, e[4] = -a * f, e[8] = v + p * o, e[1] = p + v * o, e[5] = a * u, e[9] = E - d * o, e[2] = -a * l, e[6] = o, e[10] = a * c;
    } else if (t.order === "ZYX") {
      const d = a * u, p = a * f, v = o * u, E = o * f;
      e[0] = c * u, e[4] = v * l - p, e[8] = d * l + E, e[1] = c * f, e[5] = E * l + d, e[9] = p * l - v, e[2] = -l, e[6] = o * c, e[10] = a * c;
    } else if (t.order === "YZX") {
      const d = a * c, p = a * l, v = o * c, E = o * l;
      e[0] = c * u, e[4] = E - d * f, e[8] = v * f + p, e[1] = f, e[5] = a * u, e[9] = -o * u, e[2] = -l * u, e[6] = p * f + v, e[10] = d - E * f;
    } else if (t.order === "XZY") {
      const d = a * c, p = a * l, v = o * c, E = o * l;
      e[0] = c * u, e[4] = -f, e[8] = l * u, e[1] = d * f + E, e[5] = a * u, e[9] = p * f - v, e[2] = v * f - p, e[6] = o * u, e[10] = E * f + d;
    }
    return e[3] = 0, e[7] = 0, e[11] = 0, e[12] = 0, e[13] = 0, e[14] = 0, e[15] = 1, this;
  }
  /**
   * Sets the rotation component of this matrix to the rotation specified by
   * the given Quaternion as outlined [here]{@link https://en.wikipedia.org/wiki/Rotation_matrix#Quaternion}
   * The rest of the matrix is set to the identity.
   *
   * @param {Quaternion} q - The Quaternion.
   * @return {Matrix4} A reference to this matrix.
   */
  makeRotationFromQuaternion(t) {
    return this.compose(xh, t, Mh);
  }
  /**
   * Sets the rotation component of the transformation matrix, looking from `eye` towards
   * `target`, and oriented by the up-direction.
   *
   * @param {Vector3} eye - The eye vector.
   * @param {Vector3} target - The target vector.
   * @param {Vector3} up - The up vector.
   * @return {Matrix4} A reference to this matrix.
   */
  lookAt(t, e, n) {
    const r = this.elements;
    return $e.subVectors(t, e), $e.lengthSq() === 0 && ($e.z = 1), $e.normalize(), Qn.crossVectors(n, $e), Qn.lengthSq() === 0 && (Math.abs(n.z) === 1 ? $e.x += 1e-4 : $e.z += 1e-4, $e.normalize(), Qn.crossVectors(n, $e)), Qn.normalize(), ps.crossVectors($e, Qn), r[0] = Qn.x, r[4] = ps.x, r[8] = $e.x, r[1] = Qn.y, r[5] = ps.y, r[9] = $e.y, r[2] = Qn.z, r[6] = ps.z, r[10] = $e.z, this;
  }
  /**
   * Post-multiplies this matrix by the given 4x4 matrix.
   *
   * @param {Matrix4} m - The matrix to multiply with.
   * @return {Matrix4} A reference to this matrix.
   */
  multiply(t) {
    return this.multiplyMatrices(this, t);
  }
  /**
   * Pre-multiplies this matrix by the given 4x4 matrix.
   *
   * @param {Matrix4} m - The matrix to multiply with.
   * @return {Matrix4} A reference to this matrix.
   */
  premultiply(t) {
    return this.multiplyMatrices(t, this);
  }
  /**
   * Multiples the given 4x4 matrices and stores the result
   * in this matrix.
   *
   * @param {Matrix4} a - The first matrix.
   * @param {Matrix4} b - The second matrix.
   * @return {Matrix4} A reference to this matrix.
   */
  multiplyMatrices(t, e) {
    const n = t.elements, r = e.elements, s = this.elements, a = n[0], o = n[4], c = n[8], l = n[12], u = n[1], f = n[5], d = n[9], p = n[13], v = n[2], E = n[6], g = n[10], m = n[14], b = n[3], T = n[7], y = n[11], h = n[15], _ = r[0], x = r[4], A = r[8], S = r[12], M = r[1], R = r[5], P = r[9], N = r[13], U = r[2], z = r[6], F = r[10], Q = r[14], D = r[3], O = r[7], G = r[11], Z = r[15];
    return s[0] = a * _ + o * M + c * U + l * D, s[4] = a * x + o * R + c * z + l * O, s[8] = a * A + o * P + c * F + l * G, s[12] = a * S + o * N + c * Q + l * Z, s[1] = u * _ + f * M + d * U + p * D, s[5] = u * x + f * R + d * z + p * O, s[9] = u * A + f * P + d * F + p * G, s[13] = u * S + f * N + d * Q + p * Z, s[2] = v * _ + E * M + g * U + m * D, s[6] = v * x + E * R + g * z + m * O, s[10] = v * A + E * P + g * F + m * G, s[14] = v * S + E * N + g * Q + m * Z, s[3] = b * _ + T * M + y * U + h * D, s[7] = b * x + T * R + y * z + h * O, s[11] = b * A + T * P + y * F + h * G, s[15] = b * S + T * N + y * Q + h * Z, this;
  }
  /**
   * Multiplies every component of the matrix by the given scalar.
   *
   * @param {number} s - The scalar.
   * @return {Matrix4} A reference to this matrix.
   */
  multiplyScalar(t) {
    const e = this.elements;
    return e[0] *= t, e[4] *= t, e[8] *= t, e[12] *= t, e[1] *= t, e[5] *= t, e[9] *= t, e[13] *= t, e[2] *= t, e[6] *= t, e[10] *= t, e[14] *= t, e[3] *= t, e[7] *= t, e[11] *= t, e[15] *= t, this;
  }
  /**
   * Computes and returns the determinant of this matrix.
   *
   * Based on the method outlined [here]{@link http://www.euclideanspace.com/maths/algebra/matrix/functions/inverse/fourD/index.html}.
   *
   * @return {number} The determinant.
   */
  determinant() {
    const t = this.elements, e = t[0], n = t[4], r = t[8], s = t[12], a = t[1], o = t[5], c = t[9], l = t[13], u = t[2], f = t[6], d = t[10], p = t[14], v = t[3], E = t[7], g = t[11], m = t[15];
    return v * (+s * c * f - r * l * f - s * o * d + n * l * d + r * o * p - n * c * p) + E * (+e * c * p - e * l * d + s * a * d - r * a * p + r * l * u - s * c * u) + g * (+e * l * f - e * o * p - s * a * f + n * a * p + s * o * u - n * l * u) + m * (-r * o * u - e * c * f + e * o * d + r * a * f - n * a * d + n * c * u);
  }
  /**
   * Transposes this matrix in place.
   *
   * @return {Matrix4} A reference to this matrix.
   */
  transpose() {
    const t = this.elements;
    let e;
    return e = t[1], t[1] = t[4], t[4] = e, e = t[2], t[2] = t[8], t[8] = e, e = t[6], t[6] = t[9], t[9] = e, e = t[3], t[3] = t[12], t[12] = e, e = t[7], t[7] = t[13], t[13] = e, e = t[11], t[11] = t[14], t[14] = e, this;
  }
  /**
   * Sets the position component for this matrix from the given vector,
   * without affecting the rest of the matrix.
   *
   * @param {number|Vector3} x - The x component of the vector or alternatively the vector object.
   * @param {number} y - The y component of the vector.
   * @param {number} z - The z component of the vector.
   * @return {Matrix4} A reference to this matrix.
   */
  setPosition(t, e, n) {
    const r = this.elements;
    return t.isVector3 ? (r[12] = t.x, r[13] = t.y, r[14] = t.z) : (r[12] = t, r[13] = e, r[14] = n), this;
  }
  /**
   * Inverts this matrix, using the [analytic method]{@link https://en.wikipedia.org/wiki/Invertible_matrix#Analytic_solution}.
   * You can not invert with a determinant of zero. If you attempt this, the method produces
   * a zero matrix instead.
   *
   * @return {Matrix4} A reference to this matrix.
   */
  invert() {
    const t = this.elements, e = t[0], n = t[1], r = t[2], s = t[3], a = t[4], o = t[5], c = t[6], l = t[7], u = t[8], f = t[9], d = t[10], p = t[11], v = t[12], E = t[13], g = t[14], m = t[15], b = f * g * l - E * d * l + E * c * p - o * g * p - f * c * m + o * d * m, T = v * d * l - u * g * l - v * c * p + a * g * p + u * c * m - a * d * m, y = u * E * l - v * f * l + v * o * p - a * E * p - u * o * m + a * f * m, h = v * f * c - u * E * c - v * o * d + a * E * d + u * o * g - a * f * g, _ = e * b + n * T + r * y + s * h;
    if (_ === 0) return this.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    const x = 1 / _;
    return t[0] = b * x, t[1] = (E * d * s - f * g * s - E * r * p + n * g * p + f * r * m - n * d * m) * x, t[2] = (o * g * s - E * c * s + E * r * l - n * g * l - o * r * m + n * c * m) * x, t[3] = (f * c * s - o * d * s - f * r * l + n * d * l + o * r * p - n * c * p) * x, t[4] = T * x, t[5] = (u * g * s - v * d * s + v * r * p - e * g * p - u * r * m + e * d * m) * x, t[6] = (v * c * s - a * g * s - v * r * l + e * g * l + a * r * m - e * c * m) * x, t[7] = (a * d * s - u * c * s + u * r * l - e * d * l - a * r * p + e * c * p) * x, t[8] = y * x, t[9] = (v * f * s - u * E * s - v * n * p + e * E * p + u * n * m - e * f * m) * x, t[10] = (a * E * s - v * o * s + v * n * l - e * E * l - a * n * m + e * o * m) * x, t[11] = (u * o * s - a * f * s - u * n * l + e * f * l + a * n * p - e * o * p) * x, t[12] = h * x, t[13] = (u * E * r - v * f * r + v * n * d - e * E * d - u * n * g + e * f * g) * x, t[14] = (v * o * r - a * E * r - v * n * c + e * E * c + a * n * g - e * o * g) * x, t[15] = (a * f * r - u * o * r + u * n * c - e * f * c - a * n * d + e * o * d) * x, this;
  }
  /**
   * Multiplies the columns of this matrix by the given vector.
   *
   * @param {Vector3} v - The scale vector.
   * @return {Matrix4} A reference to this matrix.
   */
  scale(t) {
    const e = this.elements, n = t.x, r = t.y, s = t.z;
    return e[0] *= n, e[4] *= r, e[8] *= s, e[1] *= n, e[5] *= r, e[9] *= s, e[2] *= n, e[6] *= r, e[10] *= s, e[3] *= n, e[7] *= r, e[11] *= s, this;
  }
  /**
   * Gets the maximum scale value of the three axes.
   *
   * @return {number} The maximum scale.
   */
  getMaxScaleOnAxis() {
    const t = this.elements, e = t[0] * t[0] + t[1] * t[1] + t[2] * t[2], n = t[4] * t[4] + t[5] * t[5] + t[6] * t[6], r = t[8] * t[8] + t[9] * t[9] + t[10] * t[10];
    return Math.sqrt(Math.max(e, n, r));
  }
  /**
   * Sets this matrix as a translation transform from the given vector.
   *
   * @param {number|Vector3} x - The amount to translate in the X axis or alternatively a translation vector.
   * @param {number} y - The amount to translate in the Y axis.
   * @param {number} z - The amount to translate in the z axis.
   * @return {Matrix4} A reference to this matrix.
   */
  makeTranslation(t, e, n) {
    return t.isVector3 ? this.set(
      1,
      0,
      0,
      t.x,
      0,
      1,
      0,
      t.y,
      0,
      0,
      1,
      t.z,
      0,
      0,
      0,
      1
    ) : this.set(
      1,
      0,
      0,
      t,
      0,
      1,
      0,
      e,
      0,
      0,
      1,
      n,
      0,
      0,
      0,
      1
    ), this;
  }
  /**
   * Sets this matrix as a rotational transformation around the X axis by
   * the given angle.
   *
   * @param {number} theta - The rotation in radians.
   * @return {Matrix4} A reference to this matrix.
   */
  makeRotationX(t) {
    const e = Math.cos(t), n = Math.sin(t);
    return this.set(
      1,
      0,
      0,
      0,
      0,
      e,
      -n,
      0,
      0,
      n,
      e,
      0,
      0,
      0,
      0,
      1
    ), this;
  }
  /**
   * Sets this matrix as a rotational transformation around the Y axis by
   * the given angle.
   *
   * @param {number} theta - The rotation in radians.
   * @return {Matrix4} A reference to this matrix.
   */
  makeRotationY(t) {
    const e = Math.cos(t), n = Math.sin(t);
    return this.set(
      e,
      0,
      n,
      0,
      0,
      1,
      0,
      0,
      -n,
      0,
      e,
      0,
      0,
      0,
      0,
      1
    ), this;
  }
  /**
   * Sets this matrix as a rotational transformation around the Z axis by
   * the given angle.
   *
   * @param {number} theta - The rotation in radians.
   * @return {Matrix4} A reference to this matrix.
   */
  makeRotationZ(t) {
    const e = Math.cos(t), n = Math.sin(t);
    return this.set(
      e,
      -n,
      0,
      0,
      n,
      e,
      0,
      0,
      0,
      0,
      1,
      0,
      0,
      0,
      0,
      1
    ), this;
  }
  /**
   * Sets this matrix as a rotational transformation around the given axis by
   * the given angle.
   *
   * This is a somewhat controversial but mathematically sound alternative to
   * rotating via Quaternions. See the discussion [here]{@link https://www.gamedev.net/articles/programming/math-and-physics/do-we-really-need-quaternions-r1199}.
   *
   * @param {Vector3} axis - The normalized rotation axis.
   * @param {number} angle - The rotation in radians.
   * @return {Matrix4} A reference to this matrix.
   */
  makeRotationAxis(t, e) {
    const n = Math.cos(e), r = Math.sin(e), s = 1 - n, a = t.x, o = t.y, c = t.z, l = s * a, u = s * o;
    return this.set(
      l * a + n,
      l * o - r * c,
      l * c + r * o,
      0,
      l * o + r * c,
      u * o + n,
      u * c - r * a,
      0,
      l * c - r * o,
      u * c + r * a,
      s * c * c + n,
      0,
      0,
      0,
      0,
      1
    ), this;
  }
  /**
   * Sets this matrix as a scale transformation.
   *
   * @param {number} x - The amount to scale in the X axis.
   * @param {number} y - The amount to scale in the Y axis.
   * @param {number} z - The amount to scale in the Z axis.
   * @return {Matrix4} A reference to this matrix.
   */
  makeScale(t, e, n) {
    return this.set(
      t,
      0,
      0,
      0,
      0,
      e,
      0,
      0,
      0,
      0,
      n,
      0,
      0,
      0,
      0,
      1
    ), this;
  }
  /**
   * Sets this matrix as a shear transformation.
   *
   * @param {number} xy - The amount to shear X by Y.
   * @param {number} xz - The amount to shear X by Z.
   * @param {number} yx - The amount to shear Y by X.
   * @param {number} yz - The amount to shear Y by Z.
   * @param {number} zx - The amount to shear Z by X.
   * @param {number} zy - The amount to shear Z by Y.
   * @return {Matrix4} A reference to this matrix.
   */
  makeShear(t, e, n, r, s, a) {
    return this.set(
      1,
      n,
      s,
      0,
      t,
      1,
      a,
      0,
      e,
      r,
      1,
      0,
      0,
      0,
      0,
      1
    ), this;
  }
  /**
   * Sets this matrix to the transformation composed of the given position,
   * rotation (Quaternion) and scale.
   *
   * @param {Vector3} position - The position vector.
   * @param {Quaternion} quaternion - The rotation as a Quaternion.
   * @param {Vector3} scale - The scale vector.
   * @return {Matrix4} A reference to this matrix.
   */
  compose(t, e, n) {
    const r = this.elements, s = e._x, a = e._y, o = e._z, c = e._w, l = s + s, u = a + a, f = o + o, d = s * l, p = s * u, v = s * f, E = a * u, g = a * f, m = o * f, b = c * l, T = c * u, y = c * f, h = n.x, _ = n.y, x = n.z;
    return r[0] = (1 - (E + m)) * h, r[1] = (p + y) * h, r[2] = (v - T) * h, r[3] = 0, r[4] = (p - y) * _, r[5] = (1 - (d + m)) * _, r[6] = (g + b) * _, r[7] = 0, r[8] = (v + T) * x, r[9] = (g - b) * x, r[10] = (1 - (d + E)) * x, r[11] = 0, r[12] = t.x, r[13] = t.y, r[14] = t.z, r[15] = 1, this;
  }
  /**
   * Decomposes this matrix into its position, rotation and scale components
   * and provides the result in the given objects.
   *
   * Note: Not all matrices are decomposable in this way. For example, if an
   * object has a non-uniformly scaled parent, then the object's world matrix
   * may not be decomposable, and this method may not be appropriate.
   *
   * @param {Vector3} position - The position vector.
   * @param {Quaternion} quaternion - The rotation as a Quaternion.
   * @param {Vector3} scale - The scale vector.
   * @return {Matrix4} A reference to this matrix.
   */
  decompose(t, e, n) {
    const r = this.elements;
    let s = Yi.set(r[0], r[1], r[2]).length();
    const a = Yi.set(r[4], r[5], r[6]).length(), o = Yi.set(r[8], r[9], r[10]).length();
    this.determinant() < 0 && (s = -s), t.x = r[12], t.y = r[13], t.z = r[14], fn.copy(this);
    const l = 1 / s, u = 1 / a, f = 1 / o;
    return fn.elements[0] *= l, fn.elements[1] *= l, fn.elements[2] *= l, fn.elements[4] *= u, fn.elements[5] *= u, fn.elements[6] *= u, fn.elements[8] *= f, fn.elements[9] *= f, fn.elements[10] *= f, e.setFromRotationMatrix(fn), n.x = s, n.y = a, n.z = o, this;
  }
  /**
     * Creates a perspective projection matrix. This is used internally by
     * {@link PerspectiveCamera#updateProjectionMatrix}.

     * @param {number} left - Left boundary of the viewing frustum at the near plane.
     * @param {number} right - Right boundary of the viewing frustum at the near plane.
     * @param {number} top - Top boundary of the viewing frustum at the near plane.
     * @param {number} bottom - Bottom boundary of the viewing frustum at the near plane.
     * @param {number} near - The distance from the camera to the near plane.
     * @param {number} far - The distance from the camera to the far plane.
     * @param {(WebGLCoordinateSystem|WebGPUCoordinateSystem)} [coordinateSystem=WebGLCoordinateSystem] - The coordinate system.
     * @param {boolean} [reversedDepth=false] - Whether to use a reversed depth.
     * @return {Matrix4} A reference to this matrix.
     */
  makePerspective(t, e, n, r, s, a, o = An, c = !1) {
    const l = this.elements, u = 2 * s / (e - t), f = 2 * s / (n - r), d = (e + t) / (e - t), p = (n + r) / (n - r);
    let v, E;
    if (c)
      v = s / (a - s), E = a * s / (a - s);
    else if (o === An)
      v = -(a + s) / (a - s), E = -2 * a * s / (a - s);
    else if (o === Gs)
      v = -a / (a - s), E = -a * s / (a - s);
    else
      throw new Error("THREE.Matrix4.makePerspective(): Invalid coordinate system: " + o);
    return l[0] = u, l[4] = 0, l[8] = d, l[12] = 0, l[1] = 0, l[5] = f, l[9] = p, l[13] = 0, l[2] = 0, l[6] = 0, l[10] = v, l[14] = E, l[3] = 0, l[7] = 0, l[11] = -1, l[15] = 0, this;
  }
  /**
     * Creates a orthographic projection matrix. This is used internally by
     * {@link OrthographicCamera#updateProjectionMatrix}.

     * @param {number} left - Left boundary of the viewing frustum at the near plane.
     * @param {number} right - Right boundary of the viewing frustum at the near plane.
     * @param {number} top - Top boundary of the viewing frustum at the near plane.
     * @param {number} bottom - Bottom boundary of the viewing frustum at the near plane.
     * @param {number} near - The distance from the camera to the near plane.
     * @param {number} far - The distance from the camera to the far plane.
     * @param {(WebGLCoordinateSystem|WebGPUCoordinateSystem)} [coordinateSystem=WebGLCoordinateSystem] - The coordinate system.
     * @param {boolean} [reversedDepth=false] - Whether to use a reversed depth.
     * @return {Matrix4} A reference to this matrix.
     */
  makeOrthographic(t, e, n, r, s, a, o = An, c = !1) {
    const l = this.elements, u = 2 / (e - t), f = 2 / (n - r), d = -(e + t) / (e - t), p = -(n + r) / (n - r);
    let v, E;
    if (c)
      v = 1 / (a - s), E = a / (a - s);
    else if (o === An)
      v = -2 / (a - s), E = -(a + s) / (a - s);
    else if (o === Gs)
      v = -1 / (a - s), E = -s / (a - s);
    else
      throw new Error("THREE.Matrix4.makeOrthographic(): Invalid coordinate system: " + o);
    return l[0] = u, l[4] = 0, l[8] = 0, l[12] = d, l[1] = 0, l[5] = f, l[9] = 0, l[13] = p, l[2] = 0, l[6] = 0, l[10] = v, l[14] = E, l[3] = 0, l[7] = 0, l[11] = 0, l[15] = 1, this;
  }
  /**
   * Returns `true` if this matrix is equal with the given one.
   *
   * @param {Matrix4} matrix - The matrix to test for equality.
   * @return {boolean} Whether this matrix is equal with the given one.
   */
  equals(t) {
    const e = this.elements, n = t.elements;
    for (let r = 0; r < 16; r++)
      if (e[r] !== n[r]) return !1;
    return !0;
  }
  /**
   * Sets the elements of the matrix from the given array.
   *
   * @param {Array<number>} array - The matrix elements in column-major order.
   * @param {number} [offset=0] - Index of the first element in the array.
   * @return {Matrix4} A reference to this matrix.
   */
  fromArray(t, e = 0) {
    for (let n = 0; n < 16; n++)
      this.elements[n] = t[n + e];
    return this;
  }
  /**
   * Writes the elements of this matrix to the given array. If no array is provided,
   * the method returns a new instance.
   *
   * @param {Array<number>} [array=[]] - The target array holding the matrix elements in column-major order.
   * @param {number} [offset=0] - Index of the first element in the array.
   * @return {Array<number>} The matrix elements in column-major order.
   */
  toArray(t = [], e = 0) {
    const n = this.elements;
    return t[e] = n[0], t[e + 1] = n[1], t[e + 2] = n[2], t[e + 3] = n[3], t[e + 4] = n[4], t[e + 5] = n[5], t[e + 6] = n[6], t[e + 7] = n[7], t[e + 8] = n[8], t[e + 9] = n[9], t[e + 10] = n[10], t[e + 11] = n[11], t[e + 12] = n[12], t[e + 13] = n[13], t[e + 14] = n[14], t[e + 15] = n[15], t;
  }
}
const Yi = /* @__PURE__ */ new V(), fn = /* @__PURE__ */ new me(), xh = /* @__PURE__ */ new V(0, 0, 0), Mh = /* @__PURE__ */ new V(1, 1, 1), Qn = /* @__PURE__ */ new V(), ps = /* @__PURE__ */ new V(), $e = /* @__PURE__ */ new V(), dc = /* @__PURE__ */ new me(), pc = /* @__PURE__ */ new is();
class Wn {
  /**
   * Constructs a new euler instance.
   *
   * @param {number} [x=0] - The angle of the x axis in radians.
   * @param {number} [y=0] - The angle of the y axis in radians.
   * @param {number} [z=0] - The angle of the z axis in radians.
   * @param {string} [order=Euler.DEFAULT_ORDER] - A string representing the order that the rotations are applied.
   */
  constructor(t = 0, e = 0, n = 0, r = Wn.DEFAULT_ORDER) {
    this.isEuler = !0, this._x = t, this._y = e, this._z = n, this._order = r;
  }
  /**
   * The angle of the x axis in radians.
   *
   * @type {number}
   * @default 0
   */
  get x() {
    return this._x;
  }
  set x(t) {
    this._x = t, this._onChangeCallback();
  }
  /**
   * The angle of the y axis in radians.
   *
   * @type {number}
   * @default 0
   */
  get y() {
    return this._y;
  }
  set y(t) {
    this._y = t, this._onChangeCallback();
  }
  /**
   * The angle of the z axis in radians.
   *
   * @type {number}
   * @default 0
   */
  get z() {
    return this._z;
  }
  set z(t) {
    this._z = t, this._onChangeCallback();
  }
  /**
   * A string representing the order that the rotations are applied.
   *
   * @type {string}
   * @default 'XYZ'
   */
  get order() {
    return this._order;
  }
  set order(t) {
    this._order = t, this._onChangeCallback();
  }
  /**
   * Sets the Euler components.
   *
   * @param {number} x - The angle of the x axis in radians.
   * @param {number} y - The angle of the y axis in radians.
   * @param {number} z - The angle of the z axis in radians.
   * @param {string} [order] - A string representing the order that the rotations are applied.
   * @return {Euler} A reference to this Euler instance.
   */
  set(t, e, n, r = this._order) {
    return this._x = t, this._y = e, this._z = n, this._order = r, this._onChangeCallback(), this;
  }
  /**
   * Returns a new Euler instance with copied values from this instance.
   *
   * @return {Euler} A clone of this instance.
   */
  clone() {
    return new this.constructor(this._x, this._y, this._z, this._order);
  }
  /**
   * Copies the values of the given Euler instance to this instance.
   *
   * @param {Euler} euler - The Euler instance to copy.
   * @return {Euler} A reference to this Euler instance.
   */
  copy(t) {
    return this._x = t._x, this._y = t._y, this._z = t._z, this._order = t._order, this._onChangeCallback(), this;
  }
  /**
   * Sets the angles of this Euler instance from a pure rotation matrix.
   *
   * @param {Matrix4} m - A 4x4 matrix of which the upper 3x3 of matrix is a pure rotation matrix (i.e. unscaled).
   * @param {string} [order] - A string representing the order that the rotations are applied.
   * @param {boolean} [update=true] - Whether the internal `onChange` callback should be executed or not.
   * @return {Euler} A reference to this Euler instance.
   */
  setFromRotationMatrix(t, e = this._order, n = !0) {
    const r = t.elements, s = r[0], a = r[4], o = r[8], c = r[1], l = r[5], u = r[9], f = r[2], d = r[6], p = r[10];
    switch (e) {
      case "XYZ":
        this._y = Math.asin(te(o, -1, 1)), Math.abs(o) < 0.9999999 ? (this._x = Math.atan2(-u, p), this._z = Math.atan2(-a, s)) : (this._x = Math.atan2(d, l), this._z = 0);
        break;
      case "YXZ":
        this._x = Math.asin(-te(u, -1, 1)), Math.abs(u) < 0.9999999 ? (this._y = Math.atan2(o, p), this._z = Math.atan2(c, l)) : (this._y = Math.atan2(-f, s), this._z = 0);
        break;
      case "ZXY":
        this._x = Math.asin(te(d, -1, 1)), Math.abs(d) < 0.9999999 ? (this._y = Math.atan2(-f, p), this._z = Math.atan2(-a, l)) : (this._y = 0, this._z = Math.atan2(c, s));
        break;
      case "ZYX":
        this._y = Math.asin(-te(f, -1, 1)), Math.abs(f) < 0.9999999 ? (this._x = Math.atan2(d, p), this._z = Math.atan2(c, s)) : (this._x = 0, this._z = Math.atan2(-a, l));
        break;
      case "YZX":
        this._z = Math.asin(te(c, -1, 1)), Math.abs(c) < 0.9999999 ? (this._x = Math.atan2(-u, l), this._y = Math.atan2(-f, s)) : (this._x = 0, this._y = Math.atan2(o, p));
        break;
      case "XZY":
        this._z = Math.asin(-te(a, -1, 1)), Math.abs(a) < 0.9999999 ? (this._x = Math.atan2(d, l), this._y = Math.atan2(o, s)) : (this._x = Math.atan2(-u, p), this._y = 0);
        break;
      default:
        console.warn("THREE.Euler: .setFromRotationMatrix() encountered an unknown order: " + e);
    }
    return this._order = e, n === !0 && this._onChangeCallback(), this;
  }
  /**
   * Sets the angles of this Euler instance from a normalized quaternion.
   *
   * @param {Quaternion} q - A normalized Quaternion.
   * @param {string} [order] - A string representing the order that the rotations are applied.
   * @param {boolean} [update=true] - Whether the internal `onChange` callback should be executed or not.
   * @return {Euler} A reference to this Euler instance.
   */
  setFromQuaternion(t, e, n) {
    return dc.makeRotationFromQuaternion(t), this.setFromRotationMatrix(dc, e, n);
  }
  /**
   * Sets the angles of this Euler instance from the given vector.
   *
   * @param {Vector3} v - The vector.
   * @param {string} [order] - A string representing the order that the rotations are applied.
   * @return {Euler} A reference to this Euler instance.
   */
  setFromVector3(t, e = this._order) {
    return this.set(t.x, t.y, t.z, e);
  }
  /**
   * Resets the euler angle with a new order by creating a quaternion from this
   * euler angle and then setting this euler angle with the quaternion and the
   * new order.
   *
   * Warning: This discards revolution information.
   *
   * @param {string} [newOrder] - A string representing the new order that the rotations are applied.
   * @return {Euler} A reference to this Euler instance.
   */
  reorder(t) {
    return pc.setFromEuler(this), this.setFromQuaternion(pc, t);
  }
  /**
   * Returns `true` if this Euler instance is equal with the given one.
   *
   * @param {Euler} euler - The Euler instance to test for equality.
   * @return {boolean} Whether this Euler instance is equal with the given one.
   */
  equals(t) {
    return t._x === this._x && t._y === this._y && t._z === this._z && t._order === this._order;
  }
  /**
   * Sets this Euler instance's components to values from the given array. The first three
   * entries of the array are assign to the x,y and z components. An optional fourth entry
   * defines the Euler order.
   *
   * @param {Array<number,number,number,?string>} array - An array holding the Euler component values.
   * @return {Euler} A reference to this Euler instance.
   */
  fromArray(t) {
    return this._x = t[0], this._y = t[1], this._z = t[2], t[3] !== void 0 && (this._order = t[3]), this._onChangeCallback(), this;
  }
  /**
   * Writes the components of this Euler instance to the given array. If no array is provided,
   * the method returns a new instance.
   *
   * @param {Array<number,number,number,string>} [array=[]] - The target array holding the Euler components.
   * @param {number} [offset=0] - Index of the first element in the array.
   * @return {Array<number,number,number,string>} The Euler components.
   */
  toArray(t = [], e = 0) {
    return t[e] = this._x, t[e + 1] = this._y, t[e + 2] = this._z, t[e + 3] = this._order, t;
  }
  _onChange(t) {
    return this._onChangeCallback = t, this;
  }
  _onChangeCallback() {
  }
  *[Symbol.iterator]() {
    yield this._x, yield this._y, yield this._z, yield this._order;
  }
}
Wn.DEFAULT_ORDER = "XYZ";
class wl {
  /**
   * Constructs a new layers instance, with membership
   * initially set to layer `0`.
   */
  constructor() {
    this.mask = 1;
  }
  /**
   * Sets membership to the given layer, and remove membership all other layers.
   *
   * @param {number} layer - The layer to set.
   */
  set(t) {
    this.mask = (1 << t | 0) >>> 0;
  }
  /**
   * Adds membership of the given layer.
   *
   * @param {number} layer - The layer to enable.
   */
  enable(t) {
    this.mask |= 1 << t | 0;
  }
  /**
   * Adds membership to all layers.
   */
  enableAll() {
    this.mask = -1;
  }
  /**
   * Toggles the membership of the given layer.
   *
   * @param {number} layer - The layer to toggle.
   */
  toggle(t) {
    this.mask ^= 1 << t | 0;
  }
  /**
   * Removes membership of the given layer.
   *
   * @param {number} layer - The layer to enable.
   */
  disable(t) {
    this.mask &= ~(1 << t | 0);
  }
  /**
   * Removes the membership from all layers.
   */
  disableAll() {
    this.mask = 0;
  }
  /**
   * Returns `true` if this and the given layers object have at least one
   * layer in common.
   *
   * @param {Layers} layers - The layers to test.
   * @return {boolean } Whether this and the given layers object have at least one layer in common or not.
   */
  test(t) {
    return (this.mask & t.mask) !== 0;
  }
  /**
   * Returns `true` if the given layer is enabled.
   *
   * @param {number} layer - The layer to test.
   * @return {boolean } Whether the given layer is enabled or not.
   */
  isEnabled(t) {
    return (this.mask & (1 << t | 0)) !== 0;
  }
}
let yh = 0;
const mc = /* @__PURE__ */ new V(), $i = /* @__PURE__ */ new is(), Ln = /* @__PURE__ */ new me(), ms = /* @__PURE__ */ new V(), Pr = /* @__PURE__ */ new V(), Sh = /* @__PURE__ */ new V(), Eh = /* @__PURE__ */ new is(), gc = /* @__PURE__ */ new V(1, 0, 0), _c = /* @__PURE__ */ new V(0, 1, 0), vc = /* @__PURE__ */ new V(0, 0, 1), xc = { type: "added" }, bh = { type: "removed" }, Ki = { type: "childadded", child: null }, pa = { type: "childremoved", child: null };
class Xe extends Mr {
  /**
   * Constructs a new 3D object.
   */
  constructor() {
    super(), this.isObject3D = !0, Object.defineProperty(this, "id", { value: yh++ }), this.uuid = ns(), this.name = "", this.type = "Object3D", this.parent = null, this.children = [], this.up = Xe.DEFAULT_UP.clone();
    const t = new V(), e = new Wn(), n = new is(), r = new V(1, 1, 1);
    function s() {
      n.setFromEuler(e, !1);
    }
    function a() {
      e.setFromQuaternion(n, void 0, !1);
    }
    e._onChange(s), n._onChange(a), Object.defineProperties(this, {
      /**
       * Represents the object's local position.
       *
       * @name Object3D#position
       * @type {Vector3}
       * @default (0,0,0)
       */
      position: {
        configurable: !0,
        enumerable: !0,
        value: t
      },
      /**
       * Represents the object's local rotation as Euler angles, in radians.
       *
       * @name Object3D#rotation
       * @type {Euler}
       * @default (0,0,0)
       */
      rotation: {
        configurable: !0,
        enumerable: !0,
        value: e
      },
      /**
       * Represents the object's local rotation as Quaternions.
       *
       * @name Object3D#quaternion
       * @type {Quaternion}
       */
      quaternion: {
        configurable: !0,
        enumerable: !0,
        value: n
      },
      /**
       * Represents the object's local scale.
       *
       * @name Object3D#scale
       * @type {Vector3}
       * @default (1,1,1)
       */
      scale: {
        configurable: !0,
        enumerable: !0,
        value: r
      },
      /**
       * Represents the object's model-view matrix.
       *
       * @name Object3D#modelViewMatrix
       * @type {Matrix4}
       */
      modelViewMatrix: {
        value: new me()
      },
      /**
       * Represents the object's normal matrix.
       *
       * @name Object3D#normalMatrix
       * @type {Matrix3}
       */
      normalMatrix: {
        value: new Zt()
      }
    }), this.matrix = new me(), this.matrixWorld = new me(), this.matrixAutoUpdate = Xe.DEFAULT_MATRIX_AUTO_UPDATE, this.matrixWorldAutoUpdate = Xe.DEFAULT_MATRIX_WORLD_AUTO_UPDATE, this.matrixWorldNeedsUpdate = !1, this.layers = new wl(), this.visible = !0, this.castShadow = !1, this.receiveShadow = !1, this.frustumCulled = !0, this.renderOrder = 0, this.animations = [], this.customDepthMaterial = void 0, this.customDistanceMaterial = void 0, this.userData = {};
  }
  /**
   * A callback that is executed immediately before a 3D object is rendered to a shadow map.
   *
   * @param {Renderer|WebGLRenderer} renderer - The renderer.
   * @param {Object3D} object - The 3D object.
   * @param {Camera} camera - The camera that is used to render the scene.
   * @param {Camera} shadowCamera - The shadow camera.
   * @param {BufferGeometry} geometry - The 3D object's geometry.
   * @param {Material} depthMaterial - The depth material.
   * @param {Object} group - The geometry group data.
   */
  onBeforeShadow() {
  }
  /**
   * A callback that is executed immediately after a 3D object is rendered to a shadow map.
   *
   * @param {Renderer|WebGLRenderer} renderer - The renderer.
   * @param {Object3D} object - The 3D object.
   * @param {Camera} camera - The camera that is used to render the scene.
   * @param {Camera} shadowCamera - The shadow camera.
   * @param {BufferGeometry} geometry - The 3D object's geometry.
   * @param {Material} depthMaterial - The depth material.
   * @param {Object} group - The geometry group data.
   */
  onAfterShadow() {
  }
  /**
   * A callback that is executed immediately before a 3D object is rendered.
   *
   * @param {Renderer|WebGLRenderer} renderer - The renderer.
   * @param {Object3D} object - The 3D object.
   * @param {Camera} camera - The camera that is used to render the scene.
   * @param {BufferGeometry} geometry - The 3D object's geometry.
   * @param {Material} material - The 3D object's material.
   * @param {Object} group - The geometry group data.
   */
  onBeforeRender() {
  }
  /**
   * A callback that is executed immediately after a 3D object is rendered.
   *
   * @param {Renderer|WebGLRenderer} renderer - The renderer.
   * @param {Object3D} object - The 3D object.
   * @param {Camera} camera - The camera that is used to render the scene.
   * @param {BufferGeometry} geometry - The 3D object's geometry.
   * @param {Material} material - The 3D object's material.
   * @param {Object} group - The geometry group data.
   */
  onAfterRender() {
  }
  /**
   * Applies the given transformation matrix to the object and updates the object's position,
   * rotation and scale.
   *
   * @param {Matrix4} matrix - The transformation matrix.
   */
  applyMatrix4(t) {
    this.matrixAutoUpdate && this.updateMatrix(), this.matrix.premultiply(t), this.matrix.decompose(this.position, this.quaternion, this.scale);
  }
  /**
   * Applies a rotation represented by given the quaternion to the 3D object.
   *
   * @param {Quaternion} q - The quaternion.
   * @return {Object3D} A reference to this instance.
   */
  applyQuaternion(t) {
    return this.quaternion.premultiply(t), this;
  }
  /**
   * Sets the given rotation represented as an axis/angle couple to the 3D object.
   *
   * @param {Vector3} axis - The (normalized) axis vector.
   * @param {number} angle - The angle in radians.
   */
  setRotationFromAxisAngle(t, e) {
    this.quaternion.setFromAxisAngle(t, e);
  }
  /**
   * Sets the given rotation represented as Euler angles to the 3D object.
   *
   * @param {Euler} euler - The Euler angles.
   */
  setRotationFromEuler(t) {
    this.quaternion.setFromEuler(t, !0);
  }
  /**
   * Sets the given rotation represented as rotation matrix to the 3D object.
   *
   * @param {Matrix4} m - Although a 4x4 matrix is expected, the upper 3x3 portion must be
   * a pure rotation matrix (i.e, unscaled).
   */
  setRotationFromMatrix(t) {
    this.quaternion.setFromRotationMatrix(t);
  }
  /**
   * Sets the given rotation represented as a Quaternion to the 3D object.
   *
   * @param {Quaternion} q - The Quaternion
   */
  setRotationFromQuaternion(t) {
    this.quaternion.copy(t);
  }
  /**
   * Rotates the 3D object along an axis in local space.
   *
   * @param {Vector3} axis - The (normalized) axis vector.
   * @param {number} angle - The angle in radians.
   * @return {Object3D} A reference to this instance.
   */
  rotateOnAxis(t, e) {
    return $i.setFromAxisAngle(t, e), this.quaternion.multiply($i), this;
  }
  /**
   * Rotates the 3D object along an axis in world space.
   *
   * @param {Vector3} axis - The (normalized) axis vector.
   * @param {number} angle - The angle in radians.
   * @return {Object3D} A reference to this instance.
   */
  rotateOnWorldAxis(t, e) {
    return $i.setFromAxisAngle(t, e), this.quaternion.premultiply($i), this;
  }
  /**
   * Rotates the 3D object around its X axis in local space.
   *
   * @param {number} angle - The angle in radians.
   * @return {Object3D} A reference to this instance.
   */
  rotateX(t) {
    return this.rotateOnAxis(gc, t);
  }
  /**
   * Rotates the 3D object around its Y axis in local space.
   *
   * @param {number} angle - The angle in radians.
   * @return {Object3D} A reference to this instance.
   */
  rotateY(t) {
    return this.rotateOnAxis(_c, t);
  }
  /**
   * Rotates the 3D object around its Z axis in local space.
   *
   * @param {number} angle - The angle in radians.
   * @return {Object3D} A reference to this instance.
   */
  rotateZ(t) {
    return this.rotateOnAxis(vc, t);
  }
  /**
   * Translate the 3D object by a distance along the given axis in local space.
   *
   * @param {Vector3} axis - The (normalized) axis vector.
   * @param {number} distance - The distance in world units.
   * @return {Object3D} A reference to this instance.
   */
  translateOnAxis(t, e) {
    return mc.copy(t).applyQuaternion(this.quaternion), this.position.add(mc.multiplyScalar(e)), this;
  }
  /**
   * Translate the 3D object by a distance along its X-axis in local space.
   *
   * @param {number} distance - The distance in world units.
   * @return {Object3D} A reference to this instance.
   */
  translateX(t) {
    return this.translateOnAxis(gc, t);
  }
  /**
   * Translate the 3D object by a distance along its Y-axis in local space.
   *
   * @param {number} distance - The distance in world units.
   * @return {Object3D} A reference to this instance.
   */
  translateY(t) {
    return this.translateOnAxis(_c, t);
  }
  /**
   * Translate the 3D object by a distance along its Z-axis in local space.
   *
   * @param {number} distance - The distance in world units.
   * @return {Object3D} A reference to this instance.
   */
  translateZ(t) {
    return this.translateOnAxis(vc, t);
  }
  /**
   * Converts the given vector from this 3D object's local space to world space.
   *
   * @param {Vector3} vector - The vector to convert.
   * @return {Vector3} The converted vector.
   */
  localToWorld(t) {
    return this.updateWorldMatrix(!0, !1), t.applyMatrix4(this.matrixWorld);
  }
  /**
   * Converts the given vector from this 3D object's word space to local space.
   *
   * @param {Vector3} vector - The vector to convert.
   * @return {Vector3} The converted vector.
   */
  worldToLocal(t) {
    return this.updateWorldMatrix(!0, !1), t.applyMatrix4(Ln.copy(this.matrixWorld).invert());
  }
  /**
   * Rotates the object to face a point in world space.
   *
   * This method does not support objects having non-uniformly-scaled parent(s).
   *
   * @param {number|Vector3} x - The x coordinate in world space. Alternatively, a vector representing a position in world space
   * @param {number} [y] - The y coordinate in world space.
   * @param {number} [z] - The z coordinate in world space.
   */
  lookAt(t, e, n) {
    t.isVector3 ? ms.copy(t) : ms.set(t, e, n);
    const r = this.parent;
    this.updateWorldMatrix(!0, !1), Pr.setFromMatrixPosition(this.matrixWorld), this.isCamera || this.isLight ? Ln.lookAt(Pr, ms, this.up) : Ln.lookAt(ms, Pr, this.up), this.quaternion.setFromRotationMatrix(Ln), r && (Ln.extractRotation(r.matrixWorld), $i.setFromRotationMatrix(Ln), this.quaternion.premultiply($i.invert()));
  }
  /**
   * Adds the given 3D object as a child to this 3D object. An arbitrary number of
   * objects may be added. Any current parent on an object passed in here will be
   * removed, since an object can have at most one parent.
   *
   * @fires Object3D#added
   * @fires Object3D#childadded
   * @param {Object3D} object - The 3D object to add.
   * @return {Object3D} A reference to this instance.
   */
  add(t) {
    if (arguments.length > 1) {
      for (let e = 0; e < arguments.length; e++)
        this.add(arguments[e]);
      return this;
    }
    return t === this ? (console.error("THREE.Object3D.add: object can't be added as a child of itself.", t), this) : (t && t.isObject3D ? (t.removeFromParent(), t.parent = this, this.children.push(t), t.dispatchEvent(xc), Ki.child = t, this.dispatchEvent(Ki), Ki.child = null) : console.error("THREE.Object3D.add: object not an instance of THREE.Object3D.", t), this);
  }
  /**
   * Removes the given 3D object as child from this 3D object.
   * An arbitrary number of objects may be removed.
   *
   * @fires Object3D#removed
   * @fires Object3D#childremoved
   * @param {Object3D} object - The 3D object to remove.
   * @return {Object3D} A reference to this instance.
   */
  remove(t) {
    if (arguments.length > 1) {
      for (let n = 0; n < arguments.length; n++)
        this.remove(arguments[n]);
      return this;
    }
    const e = this.children.indexOf(t);
    return e !== -1 && (t.parent = null, this.children.splice(e, 1), t.dispatchEvent(bh), pa.child = t, this.dispatchEvent(pa), pa.child = null), this;
  }
  /**
   * Removes this 3D object from its current parent.
   *
   * @fires Object3D#removed
   * @fires Object3D#childremoved
   * @return {Object3D} A reference to this instance.
   */
  removeFromParent() {
    const t = this.parent;
    return t !== null && t.remove(this), this;
  }
  /**
   * Removes all child objects.
   *
   * @fires Object3D#removed
   * @fires Object3D#childremoved
   * @return {Object3D} A reference to this instance.
   */
  clear() {
    return this.remove(...this.children);
  }
  /**
   * Adds the given 3D object as a child of this 3D object, while maintaining the object's world
   * transform. This method does not support scene graphs having non-uniformly-scaled nodes(s).
   *
   * @fires Object3D#added
   * @fires Object3D#childadded
   * @param {Object3D} object - The 3D object to attach.
   * @return {Object3D} A reference to this instance.
   */
  attach(t) {
    return this.updateWorldMatrix(!0, !1), Ln.copy(this.matrixWorld).invert(), t.parent !== null && (t.parent.updateWorldMatrix(!0, !1), Ln.multiply(t.parent.matrixWorld)), t.applyMatrix4(Ln), t.removeFromParent(), t.parent = this, this.children.push(t), t.updateWorldMatrix(!1, !0), t.dispatchEvent(xc), Ki.child = t, this.dispatchEvent(Ki), Ki.child = null, this;
  }
  /**
   * Searches through the 3D object and its children, starting with the 3D object
   * itself, and returns the first with a matching ID.
   *
   * @param {number} id - The id.
   * @return {Object3D|undefined} The found 3D object. Returns `undefined` if no 3D object has been found.
   */
  getObjectById(t) {
    return this.getObjectByProperty("id", t);
  }
  /**
   * Searches through the 3D object and its children, starting with the 3D object
   * itself, and returns the first with a matching name.
   *
   * @param {string} name - The name.
   * @return {Object3D|undefined} The found 3D object. Returns `undefined` if no 3D object has been found.
   */
  getObjectByName(t) {
    return this.getObjectByProperty("name", t);
  }
  /**
   * Searches through the 3D object and its children, starting with the 3D object
   * itself, and returns the first with a matching property value.
   *
   * @param {string} name - The name of the property.
   * @param {any} value - The value.
   * @return {Object3D|undefined} The found 3D object. Returns `undefined` if no 3D object has been found.
   */
  getObjectByProperty(t, e) {
    if (this[t] === e) return this;
    for (let n = 0, r = this.children.length; n < r; n++) {
      const a = this.children[n].getObjectByProperty(t, e);
      if (a !== void 0)
        return a;
    }
  }
  /**
   * Searches through the 3D object and its children, starting with the 3D object
   * itself, and returns all 3D objects with a matching property value.
   *
   * @param {string} name - The name of the property.
   * @param {any} value - The value.
   * @param {Array<Object3D>} result - The method stores the result in this array.
   * @return {Array<Object3D>} The found 3D objects.
   */
  getObjectsByProperty(t, e, n = []) {
    this[t] === e && n.push(this);
    const r = this.children;
    for (let s = 0, a = r.length; s < a; s++)
      r[s].getObjectsByProperty(t, e, n);
    return n;
  }
  /**
   * Returns a vector representing the position of the 3D object in world space.
   *
   * @param {Vector3} target - The target vector the result is stored to.
   * @return {Vector3} The 3D object's position in world space.
   */
  getWorldPosition(t) {
    return this.updateWorldMatrix(!0, !1), t.setFromMatrixPosition(this.matrixWorld);
  }
  /**
   * Returns a Quaternion representing the position of the 3D object in world space.
   *
   * @param {Quaternion} target - The target Quaternion the result is stored to.
   * @return {Quaternion} The 3D object's rotation in world space.
   */
  getWorldQuaternion(t) {
    return this.updateWorldMatrix(!0, !1), this.matrixWorld.decompose(Pr, t, Sh), t;
  }
  /**
   * Returns a vector representing the scale of the 3D object in world space.
   *
   * @param {Vector3} target - The target vector the result is stored to.
   * @return {Vector3} The 3D object's scale in world space.
   */
  getWorldScale(t) {
    return this.updateWorldMatrix(!0, !1), this.matrixWorld.decompose(Pr, Eh, t), t;
  }
  /**
   * Returns a vector representing the ("look") direction of the 3D object in world space.
   *
   * @param {Vector3} target - The target vector the result is stored to.
   * @return {Vector3} The 3D object's direction in world space.
   */
  getWorldDirection(t) {
    this.updateWorldMatrix(!0, !1);
    const e = this.matrixWorld.elements;
    return t.set(e[8], e[9], e[10]).normalize();
  }
  /**
   * Abstract method to get intersections between a casted ray and this
   * 3D object. Renderable 3D objects such as {@link Mesh}, {@link Line} or {@link Points}
   * implement this method in order to use raycasting.
   *
   * @abstract
   * @param {Raycaster} raycaster - The raycaster.
   * @param {Array<Object>} intersects - An array holding the result of the method.
   */
  raycast() {
  }
  /**
   * Executes the callback on this 3D object and all descendants.
   *
   * Note: Modifying the scene graph inside the callback is discouraged.
   *
   * @param {Function} callback - A callback function that allows to process the current 3D object.
   */
  traverse(t) {
    t(this);
    const e = this.children;
    for (let n = 0, r = e.length; n < r; n++)
      e[n].traverse(t);
  }
  /**
   * Like {@link Object3D#traverse}, but the callback will only be executed for visible 3D objects.
   * Descendants of invisible 3D objects are not traversed.
   *
   * Note: Modifying the scene graph inside the callback is discouraged.
   *
   * @param {Function} callback - A callback function that allows to process the current 3D object.
   */
  traverseVisible(t) {
    if (this.visible === !1) return;
    t(this);
    const e = this.children;
    for (let n = 0, r = e.length; n < r; n++)
      e[n].traverseVisible(t);
  }
  /**
   * Like {@link Object3D#traverse}, but the callback will only be executed for all ancestors.
   *
   * Note: Modifying the scene graph inside the callback is discouraged.
   *
   * @param {Function} callback - A callback function that allows to process the current 3D object.
   */
  traverseAncestors(t) {
    const e = this.parent;
    e !== null && (t(e), e.traverseAncestors(t));
  }
  /**
   * Updates the transformation matrix in local space by computing it from the current
   * position, rotation and scale values.
   */
  updateMatrix() {
    this.matrix.compose(this.position, this.quaternion, this.scale), this.matrixWorldNeedsUpdate = !0;
  }
  /**
   * Updates the transformation matrix in world space of this 3D objects and its descendants.
   *
   * To ensure correct results, this method also recomputes the 3D object's transformation matrix in
   * local space. The computation of the local and world matrix can be controlled with the
   * {@link Object3D#matrixAutoUpdate} and {@link Object3D#matrixWorldAutoUpdate} flags which are both
   * `true` by default.  Set these flags to `false` if you need more control over the update matrix process.
   *
   * @param {boolean} [force=false] - When set to `true`, a recomputation of world matrices is forced even
   * when {@link Object3D#matrixWorldAutoUpdate} is set to `false`.
   */
  updateMatrixWorld(t) {
    this.matrixAutoUpdate && this.updateMatrix(), (this.matrixWorldNeedsUpdate || t) && (this.matrixWorldAutoUpdate === !0 && (this.parent === null ? this.matrixWorld.copy(this.matrix) : this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix)), this.matrixWorldNeedsUpdate = !1, t = !0);
    const e = this.children;
    for (let n = 0, r = e.length; n < r; n++)
      e[n].updateMatrixWorld(t);
  }
  /**
   * An alternative version of {@link Object3D#updateMatrixWorld} with more control over the
   * update of ancestor and descendant nodes.
   *
   * @param {boolean} [updateParents=false] Whether ancestor nodes should be updated or not.
   * @param {boolean} [updateChildren=false] Whether descendant nodes should be updated or not.
   */
  updateWorldMatrix(t, e) {
    const n = this.parent;
    if (t === !0 && n !== null && n.updateWorldMatrix(!0, !1), this.matrixAutoUpdate && this.updateMatrix(), this.matrixWorldAutoUpdate === !0 && (this.parent === null ? this.matrixWorld.copy(this.matrix) : this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix)), e === !0) {
      const r = this.children;
      for (let s = 0, a = r.length; s < a; s++)
        r[s].updateWorldMatrix(!1, !0);
    }
  }
  /**
   * Serializes the 3D object into JSON.
   *
   * @param {?(Object|string)} meta - An optional value holding meta information about the serialization.
   * @return {Object} A JSON object representing the serialized 3D object.
   * @see {@link ObjectLoader#parse}
   */
  toJSON(t) {
    const e = t === void 0 || typeof t == "string", n = {};
    e && (t = {
      geometries: {},
      materials: {},
      textures: {},
      images: {},
      shapes: {},
      skeletons: {},
      animations: {},
      nodes: {}
    }, n.metadata = {
      version: 4.7,
      type: "Object",
      generator: "Object3D.toJSON"
    });
    const r = {};
    r.uuid = this.uuid, r.type = this.type, this.name !== "" && (r.name = this.name), this.castShadow === !0 && (r.castShadow = !0), this.receiveShadow === !0 && (r.receiveShadow = !0), this.visible === !1 && (r.visible = !1), this.frustumCulled === !1 && (r.frustumCulled = !1), this.renderOrder !== 0 && (r.renderOrder = this.renderOrder), Object.keys(this.userData).length > 0 && (r.userData = this.userData), r.layers = this.layers.mask, r.matrix = this.matrix.toArray(), r.up = this.up.toArray(), this.matrixAutoUpdate === !1 && (r.matrixAutoUpdate = !1), this.isInstancedMesh && (r.type = "InstancedMesh", r.count = this.count, r.instanceMatrix = this.instanceMatrix.toJSON(), this.instanceColor !== null && (r.instanceColor = this.instanceColor.toJSON())), this.isBatchedMesh && (r.type = "BatchedMesh", r.perObjectFrustumCulled = this.perObjectFrustumCulled, r.sortObjects = this.sortObjects, r.drawRanges = this._drawRanges, r.reservedRanges = this._reservedRanges, r.geometryInfo = this._geometryInfo.map((o) => ({
      ...o,
      boundingBox: o.boundingBox ? o.boundingBox.toJSON() : void 0,
      boundingSphere: o.boundingSphere ? o.boundingSphere.toJSON() : void 0
    })), r.instanceInfo = this._instanceInfo.map((o) => ({ ...o })), r.availableInstanceIds = this._availableInstanceIds.slice(), r.availableGeometryIds = this._availableGeometryIds.slice(), r.nextIndexStart = this._nextIndexStart, r.nextVertexStart = this._nextVertexStart, r.geometryCount = this._geometryCount, r.maxInstanceCount = this._maxInstanceCount, r.maxVertexCount = this._maxVertexCount, r.maxIndexCount = this._maxIndexCount, r.geometryInitialized = this._geometryInitialized, r.matricesTexture = this._matricesTexture.toJSON(t), r.indirectTexture = this._indirectTexture.toJSON(t), this._colorsTexture !== null && (r.colorsTexture = this._colorsTexture.toJSON(t)), this.boundingSphere !== null && (r.boundingSphere = this.boundingSphere.toJSON()), this.boundingBox !== null && (r.boundingBox = this.boundingBox.toJSON()));
    function s(o, c) {
      return o[c.uuid] === void 0 && (o[c.uuid] = c.toJSON(t)), c.uuid;
    }
    if (this.isScene)
      this.background && (this.background.isColor ? r.background = this.background.toJSON() : this.background.isTexture && (r.background = this.background.toJSON(t).uuid)), this.environment && this.environment.isTexture && this.environment.isRenderTargetTexture !== !0 && (r.environment = this.environment.toJSON(t).uuid);
    else if (this.isMesh || this.isLine || this.isPoints) {
      r.geometry = s(t.geometries, this.geometry);
      const o = this.geometry.parameters;
      if (o !== void 0 && o.shapes !== void 0) {
        const c = o.shapes;
        if (Array.isArray(c))
          for (let l = 0, u = c.length; l < u; l++) {
            const f = c[l];
            s(t.shapes, f);
          }
        else
          s(t.shapes, c);
      }
    }
    if (this.isSkinnedMesh && (r.bindMode = this.bindMode, r.bindMatrix = this.bindMatrix.toArray(), this.skeleton !== void 0 && (s(t.skeletons, this.skeleton), r.skeleton = this.skeleton.uuid)), this.material !== void 0)
      if (Array.isArray(this.material)) {
        const o = [];
        for (let c = 0, l = this.material.length; c < l; c++)
          o.push(s(t.materials, this.material[c]));
        r.material = o;
      } else
        r.material = s(t.materials, this.material);
    if (this.children.length > 0) {
      r.children = [];
      for (let o = 0; o < this.children.length; o++)
        r.children.push(this.children[o].toJSON(t).object);
    }
    if (this.animations.length > 0) {
      r.animations = [];
      for (let o = 0; o < this.animations.length; o++) {
        const c = this.animations[o];
        r.animations.push(s(t.animations, c));
      }
    }
    if (e) {
      const o = a(t.geometries), c = a(t.materials), l = a(t.textures), u = a(t.images), f = a(t.shapes), d = a(t.skeletons), p = a(t.animations), v = a(t.nodes);
      o.length > 0 && (n.geometries = o), c.length > 0 && (n.materials = c), l.length > 0 && (n.textures = l), u.length > 0 && (n.images = u), f.length > 0 && (n.shapes = f), d.length > 0 && (n.skeletons = d), p.length > 0 && (n.animations = p), v.length > 0 && (n.nodes = v);
    }
    return n.object = r, n;
    function a(o) {
      const c = [];
      for (const l in o) {
        const u = o[l];
        delete u.metadata, c.push(u);
      }
      return c;
    }
  }
  /**
   * Returns a new 3D object with copied values from this instance.
   *
   * @param {boolean} [recursive=true] - When set to `true`, descendants of the 3D object are also cloned.
   * @return {Object3D} A clone of this instance.
   */
  clone(t) {
    return new this.constructor().copy(this, t);
  }
  /**
   * Copies the values of the given 3D object to this instance.
   *
   * @param {Object3D} source - The 3D object to copy.
   * @param {boolean} [recursive=true] - When set to `true`, descendants of the 3D object are cloned.
   * @return {Object3D} A reference to this instance.
   */
  copy(t, e = !0) {
    if (this.name = t.name, this.up.copy(t.up), this.position.copy(t.position), this.rotation.order = t.rotation.order, this.quaternion.copy(t.quaternion), this.scale.copy(t.scale), this.matrix.copy(t.matrix), this.matrixWorld.copy(t.matrixWorld), this.matrixAutoUpdate = t.matrixAutoUpdate, this.matrixWorldAutoUpdate = t.matrixWorldAutoUpdate, this.matrixWorldNeedsUpdate = t.matrixWorldNeedsUpdate, this.layers.mask = t.layers.mask, this.visible = t.visible, this.castShadow = t.castShadow, this.receiveShadow = t.receiveShadow, this.frustumCulled = t.frustumCulled, this.renderOrder = t.renderOrder, this.animations = t.animations.slice(), this.userData = JSON.parse(JSON.stringify(t.userData)), e === !0)
      for (let n = 0; n < t.children.length; n++) {
        const r = t.children[n];
        this.add(r.clone());
      }
    return this;
  }
}
Xe.DEFAULT_UP = /* @__PURE__ */ new V(0, 1, 0);
Xe.DEFAULT_MATRIX_AUTO_UPDATE = !0;
Xe.DEFAULT_MATRIX_WORLD_AUTO_UPDATE = !0;
const dn = /* @__PURE__ */ new V(), Dn = /* @__PURE__ */ new V(), ma = /* @__PURE__ */ new V(), In = /* @__PURE__ */ new V(), Zi = /* @__PURE__ */ new V(), Ji = /* @__PURE__ */ new V(), Mc = /* @__PURE__ */ new V(), ga = /* @__PURE__ */ new V(), _a = /* @__PURE__ */ new V(), va = /* @__PURE__ */ new V(), xa = /* @__PURE__ */ new ve(), Ma = /* @__PURE__ */ new ve(), ya = /* @__PURE__ */ new ve();
class xn {
  /**
   * Constructs a new triangle.
   *
   * @param {Vector3} [a=(0,0,0)] - The first corner of the triangle.
   * @param {Vector3} [b=(0,0,0)] - The second corner of the triangle.
   * @param {Vector3} [c=(0,0,0)] - The third corner of the triangle.
   */
  constructor(t = new V(), e = new V(), n = new V()) {
    this.a = t, this.b = e, this.c = n;
  }
  /**
   * Computes the normal vector of a triangle.
   *
   * @param {Vector3} a - The first corner of the triangle.
   * @param {Vector3} b - The second corner of the triangle.
   * @param {Vector3} c - The third corner of the triangle.
   * @param {Vector3} target - The target vector that is used to store the method's result.
   * @return {Vector3} The triangle's normal.
   */
  static getNormal(t, e, n, r) {
    r.subVectors(n, e), dn.subVectors(t, e), r.cross(dn);
    const s = r.lengthSq();
    return s > 0 ? r.multiplyScalar(1 / Math.sqrt(s)) : r.set(0, 0, 0);
  }
  /**
   * Computes a barycentric coordinates from the given vector.
   * Returns `null` if the triangle is degenerate.
   *
   * @param {Vector3} point - A point in 3D space.
   * @param {Vector3} a - The first corner of the triangle.
   * @param {Vector3} b - The second corner of the triangle.
   * @param {Vector3} c - The third corner of the triangle.
   * @param {Vector3} target - The target vector that is used to store the method's result.
   * @return {?Vector3} The barycentric coordinates for the given point
   */
  static getBarycoord(t, e, n, r, s) {
    dn.subVectors(r, e), Dn.subVectors(n, e), ma.subVectors(t, e);
    const a = dn.dot(dn), o = dn.dot(Dn), c = dn.dot(ma), l = Dn.dot(Dn), u = Dn.dot(ma), f = a * l - o * o;
    if (f === 0)
      return s.set(0, 0, 0), null;
    const d = 1 / f, p = (l * c - o * u) * d, v = (a * u - o * c) * d;
    return s.set(1 - p - v, v, p);
  }
  /**
   * Returns `true` if the given point, when projected onto the plane of the
   * triangle, lies within the triangle.
   *
   * @param {Vector3} point - The point in 3D space to test.
   * @param {Vector3} a - The first corner of the triangle.
   * @param {Vector3} b - The second corner of the triangle.
   * @param {Vector3} c - The third corner of the triangle.
   * @return {boolean} Whether the given point, when projected onto the plane of the
   * triangle, lies within the triangle or not.
   */
  static containsPoint(t, e, n, r) {
    return this.getBarycoord(t, e, n, r, In) === null ? !1 : In.x >= 0 && In.y >= 0 && In.x + In.y <= 1;
  }
  /**
   * Computes the value barycentrically interpolated for the given point on the
   * triangle. Returns `null` if the triangle is degenerate.
   *
   * @param {Vector3} point - Position of interpolated point.
   * @param {Vector3} p1 - The first corner of the triangle.
   * @param {Vector3} p2 - The second corner of the triangle.
   * @param {Vector3} p3 - The third corner of the triangle.
   * @param {Vector3} v1 - Value to interpolate of first vertex.
   * @param {Vector3} v2 - Value to interpolate of second vertex.
   * @param {Vector3} v3 - Value to interpolate of third vertex.
   * @param {Vector3} target - The target vector that is used to store the method's result.
   * @return {?Vector3} The interpolated value.
   */
  static getInterpolation(t, e, n, r, s, a, o, c) {
    return this.getBarycoord(t, e, n, r, In) === null ? (c.x = 0, c.y = 0, "z" in c && (c.z = 0), "w" in c && (c.w = 0), null) : (c.setScalar(0), c.addScaledVector(s, In.x), c.addScaledVector(a, In.y), c.addScaledVector(o, In.z), c);
  }
  /**
   * Computes the value barycentrically interpolated for the given attribute and indices.
   *
   * @param {BufferAttribute} attr - The attribute to interpolate.
   * @param {number} i1 - Index of first vertex.
   * @param {number} i2 - Index of second vertex.
   * @param {number} i3 - Index of third vertex.
   * @param {Vector3} barycoord - The barycoordinate value to use to interpolate.
   * @param {Vector3} target - The target vector that is used to store the method's result.
   * @return {Vector3} The interpolated attribute value.
   */
  static getInterpolatedAttribute(t, e, n, r, s, a) {
    return xa.setScalar(0), Ma.setScalar(0), ya.setScalar(0), xa.fromBufferAttribute(t, e), Ma.fromBufferAttribute(t, n), ya.fromBufferAttribute(t, r), a.setScalar(0), a.addScaledVector(xa, s.x), a.addScaledVector(Ma, s.y), a.addScaledVector(ya, s.z), a;
  }
  /**
   * Returns `true` if the triangle is oriented towards the given direction.
   *
   * @param {Vector3} a - The first corner of the triangle.
   * @param {Vector3} b - The second corner of the triangle.
   * @param {Vector3} c - The third corner of the triangle.
   * @param {Vector3} direction - The (normalized) direction vector.
   * @return {boolean} Whether the triangle is oriented towards the given direction or not.
   */
  static isFrontFacing(t, e, n, r) {
    return dn.subVectors(n, e), Dn.subVectors(t, e), dn.cross(Dn).dot(r) < 0;
  }
  /**
   * Sets the triangle's vertices by copying the given values.
   *
   * @param {Vector3} a - The first corner of the triangle.
   * @param {Vector3} b - The second corner of the triangle.
   * @param {Vector3} c - The third corner of the triangle.
   * @return {Triangle} A reference to this triangle.
   */
  set(t, e, n) {
    return this.a.copy(t), this.b.copy(e), this.c.copy(n), this;
  }
  /**
   * Sets the triangle's vertices by copying the given array values.
   *
   * @param {Array<Vector3>} points - An array with 3D points.
   * @param {number} i0 - The array index representing the first corner of the triangle.
   * @param {number} i1 - The array index representing the second corner of the triangle.
   * @param {number} i2 - The array index representing the third corner of the triangle.
   * @return {Triangle} A reference to this triangle.
   */
  setFromPointsAndIndices(t, e, n, r) {
    return this.a.copy(t[e]), this.b.copy(t[n]), this.c.copy(t[r]), this;
  }
  /**
   * Sets the triangle's vertices by copying the given attribute values.
   *
   * @param {BufferAttribute} attribute - A buffer attribute with 3D points data.
   * @param {number} i0 - The attribute index representing the first corner of the triangle.
   * @param {number} i1 - The attribute index representing the second corner of the triangle.
   * @param {number} i2 - The attribute index representing the third corner of the triangle.
   * @return {Triangle} A reference to this triangle.
   */
  setFromAttributeAndIndices(t, e, n, r) {
    return this.a.fromBufferAttribute(t, e), this.b.fromBufferAttribute(t, n), this.c.fromBufferAttribute(t, r), this;
  }
  /**
   * Returns a new triangle with copied values from this instance.
   *
   * @return {Triangle} A clone of this instance.
   */
  clone() {
    return new this.constructor().copy(this);
  }
  /**
   * Copies the values of the given triangle to this instance.
   *
   * @param {Triangle} triangle - The triangle to copy.
   * @return {Triangle} A reference to this triangle.
   */
  copy(t) {
    return this.a.copy(t.a), this.b.copy(t.b), this.c.copy(t.c), this;
  }
  /**
   * Computes the area of the triangle.
   *
   * @return {number} The triangle's area.
   */
  getArea() {
    return dn.subVectors(this.c, this.b), Dn.subVectors(this.a, this.b), dn.cross(Dn).length() * 0.5;
  }
  /**
   * Computes the midpoint of the triangle.
   *
   * @param {Vector3} target - The target vector that is used to store the method's result.
   * @return {Vector3} The triangle's midpoint.
   */
  getMidpoint(t) {
    return t.addVectors(this.a, this.b).add(this.c).multiplyScalar(1 / 3);
  }
  /**
   * Computes the normal of the triangle.
   *
   * @param {Vector3} target - The target vector that is used to store the method's result.
   * @return {Vector3} The triangle's normal.
   */
  getNormal(t) {
    return xn.getNormal(this.a, this.b, this.c, t);
  }
  /**
   * Computes a plane the triangle lies within.
   *
   * @param {Plane} target - The target vector that is used to store the method's result.
   * @return {Plane} The plane the triangle lies within.
   */
  getPlane(t) {
    return t.setFromCoplanarPoints(this.a, this.b, this.c);
  }
  /**
   * Computes a barycentric coordinates from the given vector.
   * Returns `null` if the triangle is degenerate.
   *
   * @param {Vector3} point - A point in 3D space.
   * @param {Vector3} target - The target vector that is used to store the method's result.
   * @return {?Vector3} The barycentric coordinates for the given point
   */
  getBarycoord(t, e) {
    return xn.getBarycoord(t, this.a, this.b, this.c, e);
  }
  /**
   * Computes the value barycentrically interpolated for the given point on the
   * triangle. Returns `null` if the triangle is degenerate.
   *
   * @param {Vector3} point - Position of interpolated point.
   * @param {Vector3} v1 - Value to interpolate of first vertex.
   * @param {Vector3} v2 - Value to interpolate of second vertex.
   * @param {Vector3} v3 - Value to interpolate of third vertex.
   * @param {Vector3} target - The target vector that is used to store the method's result.
   * @return {?Vector3} The interpolated value.
   */
  getInterpolation(t, e, n, r, s) {
    return xn.getInterpolation(t, this.a, this.b, this.c, e, n, r, s);
  }
  /**
   * Returns `true` if the given point, when projected onto the plane of the
   * triangle, lies within the triangle.
   *
   * @param {Vector3} point - The point in 3D space to test.
   * @return {boolean} Whether the given point, when projected onto the plane of the
   * triangle, lies within the triangle or not.
   */
  containsPoint(t) {
    return xn.containsPoint(t, this.a, this.b, this.c);
  }
  /**
   * Returns `true` if the triangle is oriented towards the given direction.
   *
   * @param {Vector3} direction - The (normalized) direction vector.
   * @return {boolean} Whether the triangle is oriented towards the given direction or not.
   */
  isFrontFacing(t) {
    return xn.isFrontFacing(this.a, this.b, this.c, t);
  }
  /**
   * Returns `true` if this triangle intersects with the given box.
   *
   * @param {Box3} box - The box to intersect.
   * @return {boolean} Whether this triangle intersects with the given box or not.
   */
  intersectsBox(t) {
    return t.intersectsTriangle(this);
  }
  /**
   * Returns the closest point on the triangle to the given point.
   *
   * @param {Vector3} p - The point to compute the closest point for.
   * @param {Vector3} target - The target vector that is used to store the method's result.
   * @return {Vector3} The closest point on the triangle.
   */
  closestPointToPoint(t, e) {
    const n = this.a, r = this.b, s = this.c;
    let a, o;
    Zi.subVectors(r, n), Ji.subVectors(s, n), ga.subVectors(t, n);
    const c = Zi.dot(ga), l = Ji.dot(ga);
    if (c <= 0 && l <= 0)
      return e.copy(n);
    _a.subVectors(t, r);
    const u = Zi.dot(_a), f = Ji.dot(_a);
    if (u >= 0 && f <= u)
      return e.copy(r);
    const d = c * f - u * l;
    if (d <= 0 && c >= 0 && u <= 0)
      return a = c / (c - u), e.copy(n).addScaledVector(Zi, a);
    va.subVectors(t, s);
    const p = Zi.dot(va), v = Ji.dot(va);
    if (v >= 0 && p <= v)
      return e.copy(s);
    const E = p * l - c * v;
    if (E <= 0 && l >= 0 && v <= 0)
      return o = l / (l - v), e.copy(n).addScaledVector(Ji, o);
    const g = u * v - p * f;
    if (g <= 0 && f - u >= 0 && p - v >= 0)
      return Mc.subVectors(s, r), o = (f - u) / (f - u + (p - v)), e.copy(r).addScaledVector(Mc, o);
    const m = 1 / (g + E + d);
    return a = E * m, o = d * m, e.copy(n).addScaledVector(Zi, a).addScaledVector(Ji, o);
  }
  /**
   * Returns `true` if this triangle is equal with the given one.
   *
   * @param {Triangle} triangle - The triangle to test for equality.
   * @return {boolean} Whether this triangle is equal with the given one.
   */
  equals(t) {
    return t.a.equals(this.a) && t.b.equals(this.b) && t.c.equals(this.c);
  }
}
const Rl = {
  aliceblue: 15792383,
  antiquewhite: 16444375,
  aqua: 65535,
  aquamarine: 8388564,
  azure: 15794175,
  beige: 16119260,
  bisque: 16770244,
  black: 0,
  blanchedalmond: 16772045,
  blue: 255,
  blueviolet: 9055202,
  brown: 10824234,
  burlywood: 14596231,
  cadetblue: 6266528,
  chartreuse: 8388352,
  chocolate: 13789470,
  coral: 16744272,
  cornflowerblue: 6591981,
  cornsilk: 16775388,
  crimson: 14423100,
  cyan: 65535,
  darkblue: 139,
  darkcyan: 35723,
  darkgoldenrod: 12092939,
  darkgray: 11119017,
  darkgreen: 25600,
  darkgrey: 11119017,
  darkkhaki: 12433259,
  darkmagenta: 9109643,
  darkolivegreen: 5597999,
  darkorange: 16747520,
  darkorchid: 10040012,
  darkred: 9109504,
  darksalmon: 15308410,
  darkseagreen: 9419919,
  darkslateblue: 4734347,
  darkslategray: 3100495,
  darkslategrey: 3100495,
  darkturquoise: 52945,
  darkviolet: 9699539,
  deeppink: 16716947,
  deepskyblue: 49151,
  dimgray: 6908265,
  dimgrey: 6908265,
  dodgerblue: 2003199,
  firebrick: 11674146,
  floralwhite: 16775920,
  forestgreen: 2263842,
  fuchsia: 16711935,
  gainsboro: 14474460,
  ghostwhite: 16316671,
  gold: 16766720,
  goldenrod: 14329120,
  gray: 8421504,
  green: 32768,
  greenyellow: 11403055,
  grey: 8421504,
  honeydew: 15794160,
  hotpink: 16738740,
  indianred: 13458524,
  indigo: 4915330,
  ivory: 16777200,
  khaki: 15787660,
  lavender: 15132410,
  lavenderblush: 16773365,
  lawngreen: 8190976,
  lemonchiffon: 16775885,
  lightblue: 11393254,
  lightcoral: 15761536,
  lightcyan: 14745599,
  lightgoldenrodyellow: 16448210,
  lightgray: 13882323,
  lightgreen: 9498256,
  lightgrey: 13882323,
  lightpink: 16758465,
  lightsalmon: 16752762,
  lightseagreen: 2142890,
  lightskyblue: 8900346,
  lightslategray: 7833753,
  lightslategrey: 7833753,
  lightsteelblue: 11584734,
  lightyellow: 16777184,
  lime: 65280,
  limegreen: 3329330,
  linen: 16445670,
  magenta: 16711935,
  maroon: 8388608,
  mediumaquamarine: 6737322,
  mediumblue: 205,
  mediumorchid: 12211667,
  mediumpurple: 9662683,
  mediumseagreen: 3978097,
  mediumslateblue: 8087790,
  mediumspringgreen: 64154,
  mediumturquoise: 4772300,
  mediumvioletred: 13047173,
  midnightblue: 1644912,
  mintcream: 16121850,
  mistyrose: 16770273,
  moccasin: 16770229,
  navajowhite: 16768685,
  navy: 128,
  oldlace: 16643558,
  olive: 8421376,
  olivedrab: 7048739,
  orange: 16753920,
  orangered: 16729344,
  orchid: 14315734,
  palegoldenrod: 15657130,
  palegreen: 10025880,
  paleturquoise: 11529966,
  palevioletred: 14381203,
  papayawhip: 16773077,
  peachpuff: 16767673,
  peru: 13468991,
  pink: 16761035,
  plum: 14524637,
  powderblue: 11591910,
  purple: 8388736,
  rebeccapurple: 6697881,
  red: 16711680,
  rosybrown: 12357519,
  royalblue: 4286945,
  saddlebrown: 9127187,
  salmon: 16416882,
  sandybrown: 16032864,
  seagreen: 3050327,
  seashell: 16774638,
  sienna: 10506797,
  silver: 12632256,
  skyblue: 8900331,
  slateblue: 6970061,
  slategray: 7372944,
  slategrey: 7372944,
  snow: 16775930,
  springgreen: 65407,
  steelblue: 4620980,
  tan: 13808780,
  teal: 32896,
  thistle: 14204888,
  tomato: 16737095,
  turquoise: 4251856,
  violet: 15631086,
  wheat: 16113331,
  white: 16777215,
  whitesmoke: 16119285,
  yellow: 16776960,
  yellowgreen: 10145074
}, jn = { h: 0, s: 0, l: 0 }, gs = { h: 0, s: 0, l: 0 };
function Sa(i, t, e) {
  return e < 0 && (e += 1), e > 1 && (e -= 1), e < 1 / 6 ? i + (t - i) * 6 * e : e < 1 / 2 ? t : e < 2 / 3 ? i + (t - i) * 6 * (2 / 3 - e) : i;
}
class ee {
  /**
   * Constructs a new color.
   *
   * Note that standard method of specifying color in three.js is with a hexadecimal triplet,
   * and that method is used throughout the rest of the documentation.
   *
   * @param {(number|string|Color)} [r] - The red component of the color. If `g` and `b` are
   * not provided, it can be hexadecimal triplet, a CSS-style string or another `Color` instance.
   * @param {number} [g] - The green component.
   * @param {number} [b] - The blue component.
   */
  constructor(t, e, n) {
    return this.isColor = !0, this.r = 1, this.g = 1, this.b = 1, this.set(t, e, n);
  }
  /**
   * Sets the colors's components from the given values.
   *
   * @param {(number|string|Color)} [r] - The red component of the color. If `g` and `b` are
   * not provided, it can be hexadecimal triplet, a CSS-style string or another `Color` instance.
   * @param {number} [g] - The green component.
   * @param {number} [b] - The blue component.
   * @return {Color} A reference to this color.
   */
  set(t, e, n) {
    if (e === void 0 && n === void 0) {
      const r = t;
      r && r.isColor ? this.copy(r) : typeof r == "number" ? this.setHex(r) : typeof r == "string" && this.setStyle(r);
    } else
      this.setRGB(t, e, n);
    return this;
  }
  /**
   * Sets the colors's components to the given scalar value.
   *
   * @param {number} scalar - The scalar value.
   * @return {Color} A reference to this color.
   */
  setScalar(t) {
    return this.r = t, this.g = t, this.b = t, this;
  }
  /**
   * Sets this color from a hexadecimal value.
   *
   * @param {number} hex - The hexadecimal value.
   * @param {string} [colorSpace=SRGBColorSpace] - The color space.
   * @return {Color} A reference to this color.
   */
  setHex(t, e = He) {
    return t = Math.floor(t), this.r = (t >> 16 & 255) / 255, this.g = (t >> 8 & 255) / 255, this.b = (t & 255) / 255, re.colorSpaceToWorking(this, e), this;
  }
  /**
   * Sets this color from RGB values.
   *
   * @param {number} r - Red channel value between `0.0` and `1.0`.
   * @param {number} g - Green channel value between `0.0` and `1.0`.
   * @param {number} b - Blue channel value between `0.0` and `1.0`.
   * @param {string} [colorSpace=ColorManagement.workingColorSpace] - The color space.
   * @return {Color} A reference to this color.
   */
  setRGB(t, e, n, r = re.workingColorSpace) {
    return this.r = t, this.g = e, this.b = n, re.colorSpaceToWorking(this, r), this;
  }
  /**
   * Sets this color from RGB values.
   *
   * @param {number} h - Hue value between `0.0` and `1.0`.
   * @param {number} s - Saturation value between `0.0` and `1.0`.
   * @param {number} l - Lightness value between `0.0` and `1.0`.
   * @param {string} [colorSpace=ColorManagement.workingColorSpace] - The color space.
   * @return {Color} A reference to this color.
   */
  setHSL(t, e, n, r = re.workingColorSpace) {
    if (t = ch(t, 1), e = te(e, 0, 1), n = te(n, 0, 1), e === 0)
      this.r = this.g = this.b = n;
    else {
      const s = n <= 0.5 ? n * (1 + e) : n + e - n * e, a = 2 * n - s;
      this.r = Sa(a, s, t + 1 / 3), this.g = Sa(a, s, t), this.b = Sa(a, s, t - 1 / 3);
    }
    return re.colorSpaceToWorking(this, r), this;
  }
  /**
   * Sets this color from a CSS-style string. For example, `rgb(250, 0,0)`,
   * `rgb(100%, 0%, 0%)`, `hsl(0, 100%, 50%)`, `#ff0000`, `#f00`, or `red` ( or
   * any [X11 color name]{@link https://en.wikipedia.org/wiki/X11_color_names#Color_name_chart} -
   * all 140 color names are supported).
   *
   * @param {string} style - Color as a CSS-style string.
   * @param {string} [colorSpace=SRGBColorSpace] - The color space.
   * @return {Color} A reference to this color.
   */
  setStyle(t, e = He) {
    function n(s) {
      s !== void 0 && parseFloat(s) < 1 && console.warn("THREE.Color: Alpha component of " + t + " will be ignored.");
    }
    let r;
    if (r = /^(\w+)\(([^\)]*)\)/.exec(t)) {
      let s;
      const a = r[1], o = r[2];
      switch (a) {
        case "rgb":
        case "rgba":
          if (s = /^\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*(\d*\.?\d+)\s*)?$/.exec(o))
            return n(s[4]), this.setRGB(
              Math.min(255, parseInt(s[1], 10)) / 255,
              Math.min(255, parseInt(s[2], 10)) / 255,
              Math.min(255, parseInt(s[3], 10)) / 255,
              e
            );
          if (s = /^\s*(\d+)\%\s*,\s*(\d+)\%\s*,\s*(\d+)\%\s*(?:,\s*(\d*\.?\d+)\s*)?$/.exec(o))
            return n(s[4]), this.setRGB(
              Math.min(100, parseInt(s[1], 10)) / 100,
              Math.min(100, parseInt(s[2], 10)) / 100,
              Math.min(100, parseInt(s[3], 10)) / 100,
              e
            );
          break;
        case "hsl":
        case "hsla":
          if (s = /^\s*(\d*\.?\d+)\s*,\s*(\d*\.?\d+)\%\s*,\s*(\d*\.?\d+)\%\s*(?:,\s*(\d*\.?\d+)\s*)?$/.exec(o))
            return n(s[4]), this.setHSL(
              parseFloat(s[1]) / 360,
              parseFloat(s[2]) / 100,
              parseFloat(s[3]) / 100,
              e
            );
          break;
        default:
          console.warn("THREE.Color: Unknown color model " + t);
      }
    } else if (r = /^\#([A-Fa-f\d]+)$/.exec(t)) {
      const s = r[1], a = s.length;
      if (a === 3)
        return this.setRGB(
          parseInt(s.charAt(0), 16) / 15,
          parseInt(s.charAt(1), 16) / 15,
          parseInt(s.charAt(2), 16) / 15,
          e
        );
      if (a === 6)
        return this.setHex(parseInt(s, 16), e);
      console.warn("THREE.Color: Invalid hex color " + t);
    } else if (t && t.length > 0)
      return this.setColorName(t, e);
    return this;
  }
  /**
   * Sets this color from a color name. Faster than {@link Color#setStyle} if
   * you don't need the other CSS-style formats.
   *
   * For convenience, the list of names is exposed in `Color.NAMES` as a hash.
   * ```js
   * Color.NAMES.aliceblue // returns 0xF0F8FF
   * ```
   *
   * @param {string} style - The color name.
   * @param {string} [colorSpace=SRGBColorSpace] - The color space.
   * @return {Color} A reference to this color.
   */
  setColorName(t, e = He) {
    const n = Rl[t.toLowerCase()];
    return n !== void 0 ? this.setHex(n, e) : console.warn("THREE.Color: Unknown color " + t), this;
  }
  /**
   * Returns a new color with copied values from this instance.
   *
   * @return {Color} A clone of this instance.
   */
  clone() {
    return new this.constructor(this.r, this.g, this.b);
  }
  /**
   * Copies the values of the given color to this instance.
   *
   * @param {Color} color - The color to copy.
   * @return {Color} A reference to this color.
   */
  copy(t) {
    return this.r = t.r, this.g = t.g, this.b = t.b, this;
  }
  /**
   * Copies the given color into this color, and then converts this color from
   * `SRGBColorSpace` to `LinearSRGBColorSpace`.
   *
   * @param {Color} color - The color to copy/convert.
   * @return {Color} A reference to this color.
   */
  copySRGBToLinear(t) {
    return this.r = Gn(t.r), this.g = Gn(t.g), this.b = Gn(t.b), this;
  }
  /**
   * Copies the given color into this color, and then converts this color from
   * `LinearSRGBColorSpace` to `SRGBColorSpace`.
   *
   * @param {Color} color - The color to copy/convert.
   * @return {Color} A reference to this color.
   */
  copyLinearToSRGB(t) {
    return this.r = lr(t.r), this.g = lr(t.g), this.b = lr(t.b), this;
  }
  /**
   * Converts this color from `SRGBColorSpace` to `LinearSRGBColorSpace`.
   *
   * @return {Color} A reference to this color.
   */
  convertSRGBToLinear() {
    return this.copySRGBToLinear(this), this;
  }
  /**
   * Converts this color from `LinearSRGBColorSpace` to `SRGBColorSpace`.
   *
   * @return {Color} A reference to this color.
   */
  convertLinearToSRGB() {
    return this.copyLinearToSRGB(this), this;
  }
  /**
   * Returns the hexadecimal value of this color.
   *
   * @param {string} [colorSpace=SRGBColorSpace] - The color space.
   * @return {number} The hexadecimal value.
   */
  getHex(t = He) {
    return re.workingToColorSpace(De.copy(this), t), Math.round(te(De.r * 255, 0, 255)) * 65536 + Math.round(te(De.g * 255, 0, 255)) * 256 + Math.round(te(De.b * 255, 0, 255));
  }
  /**
   * Returns the hexadecimal value of this color as a string (for example, 'FFFFFF').
   *
   * @param {string} [colorSpace=SRGBColorSpace] - The color space.
   * @return {string} The hexadecimal value as a string.
   */
  getHexString(t = He) {
    return ("000000" + this.getHex(t).toString(16)).slice(-6);
  }
  /**
   * Converts the colors RGB values into the HSL format and stores them into the
   * given target object.
   *
   * @param {{h:number,s:number,l:number}} target - The target object that is used to store the method's result.
   * @param {string} [colorSpace=ColorManagement.workingColorSpace] - The color space.
   * @return {{h:number,s:number,l:number}} The HSL representation of this color.
   */
  getHSL(t, e = re.workingColorSpace) {
    re.workingToColorSpace(De.copy(this), e);
    const n = De.r, r = De.g, s = De.b, a = Math.max(n, r, s), o = Math.min(n, r, s);
    let c, l;
    const u = (o + a) / 2;
    if (o === a)
      c = 0, l = 0;
    else {
      const f = a - o;
      switch (l = u <= 0.5 ? f / (a + o) : f / (2 - a - o), a) {
        case n:
          c = (r - s) / f + (r < s ? 6 : 0);
          break;
        case r:
          c = (s - n) / f + 2;
          break;
        case s:
          c = (n - r) / f + 4;
          break;
      }
      c /= 6;
    }
    return t.h = c, t.s = l, t.l = u, t;
  }
  /**
   * Returns the RGB values of this color and stores them into the given target object.
   *
   * @param {Color} target - The target color that is used to store the method's result.
   * @param {string} [colorSpace=ColorManagement.workingColorSpace] - The color space.
   * @return {Color} The RGB representation of this color.
   */
  getRGB(t, e = re.workingColorSpace) {
    return re.workingToColorSpace(De.copy(this), e), t.r = De.r, t.g = De.g, t.b = De.b, t;
  }
  /**
   * Returns the value of this color as a CSS style string. Example: `rgb(255,0,0)`.
   *
   * @param {string} [colorSpace=SRGBColorSpace] - The color space.
   * @return {string} The CSS representation of this color.
   */
  getStyle(t = He) {
    re.workingToColorSpace(De.copy(this), t);
    const e = De.r, n = De.g, r = De.b;
    return t !== He ? `color(${t} ${e.toFixed(3)} ${n.toFixed(3)} ${r.toFixed(3)})` : `rgb(${Math.round(e * 255)},${Math.round(n * 255)},${Math.round(r * 255)})`;
  }
  /**
   * Adds the given HSL values to this color's values.
   * Internally, this converts the color's RGB values to HSL, adds HSL
   * and then converts the color back to RGB.
   *
   * @param {number} h - Hue value between `0.0` and `1.0`.
   * @param {number} s - Saturation value between `0.0` and `1.0`.
   * @param {number} l - Lightness value between `0.0` and `1.0`.
   * @return {Color} A reference to this color.
   */
  offsetHSL(t, e, n) {
    return this.getHSL(jn), this.setHSL(jn.h + t, jn.s + e, jn.l + n);
  }
  /**
   * Adds the RGB values of the given color to the RGB values of this color.
   *
   * @param {Color} color - The color to add.
   * @return {Color} A reference to this color.
   */
  add(t) {
    return this.r += t.r, this.g += t.g, this.b += t.b, this;
  }
  /**
   * Adds the RGB values of the given colors and stores the result in this instance.
   *
   * @param {Color} color1 - The first color.
   * @param {Color} color2 - The second color.
   * @return {Color} A reference to this color.
   */
  addColors(t, e) {
    return this.r = t.r + e.r, this.g = t.g + e.g, this.b = t.b + e.b, this;
  }
  /**
   * Adds the given scalar value to the RGB values of this color.
   *
   * @param {number} s - The scalar to add.
   * @return {Color} A reference to this color.
   */
  addScalar(t) {
    return this.r += t, this.g += t, this.b += t, this;
  }
  /**
   * Subtracts the RGB values of the given color from the RGB values of this color.
   *
   * @param {Color} color - The color to subtract.
   * @return {Color} A reference to this color.
   */
  sub(t) {
    return this.r = Math.max(0, this.r - t.r), this.g = Math.max(0, this.g - t.g), this.b = Math.max(0, this.b - t.b), this;
  }
  /**
   * Multiplies the RGB values of the given color with the RGB values of this color.
   *
   * @param {Color} color - The color to multiply.
   * @return {Color} A reference to this color.
   */
  multiply(t) {
    return this.r *= t.r, this.g *= t.g, this.b *= t.b, this;
  }
  /**
   * Multiplies the given scalar value with the RGB values of this color.
   *
   * @param {number} s - The scalar to multiply.
   * @return {Color} A reference to this color.
   */
  multiplyScalar(t) {
    return this.r *= t, this.g *= t, this.b *= t, this;
  }
  /**
   * Linearly interpolates this color's RGB values toward the RGB values of the
   * given color. The alpha argument can be thought of as the ratio between
   * the two colors, where `0.0` is this color and `1.0` is the first argument.
   *
   * @param {Color} color - The color to converge on.
   * @param {number} alpha - The interpolation factor in the closed interval `[0,1]`.
   * @return {Color} A reference to this color.
   */
  lerp(t, e) {
    return this.r += (t.r - this.r) * e, this.g += (t.g - this.g) * e, this.b += (t.b - this.b) * e, this;
  }
  /**
   * Linearly interpolates between the given colors and stores the result in this instance.
   * The alpha argument can be thought of as the ratio between the two colors, where `0.0`
   * is the first and `1.0` is the second color.
   *
   * @param {Color} color1 - The first color.
   * @param {Color} color2 - The second color.
   * @param {number} alpha - The interpolation factor in the closed interval `[0,1]`.
   * @return {Color} A reference to this color.
   */
  lerpColors(t, e, n) {
    return this.r = t.r + (e.r - t.r) * n, this.g = t.g + (e.g - t.g) * n, this.b = t.b + (e.b - t.b) * n, this;
  }
  /**
   * Linearly interpolates this color's HSL values toward the HSL values of the
   * given color. It differs from {@link Color#lerp} by not interpolating straight
   * from one color to the other, but instead going through all the hues in between
   * those two colors. The alpha argument can be thought of as the ratio between
   * the two colors, where 0.0 is this color and 1.0 is the first argument.
   *
   * @param {Color} color - The color to converge on.
   * @param {number} alpha - The interpolation factor in the closed interval `[0,1]`.
   * @return {Color} A reference to this color.
   */
  lerpHSL(t, e) {
    this.getHSL(jn), t.getHSL(gs);
    const n = ra(jn.h, gs.h, e), r = ra(jn.s, gs.s, e), s = ra(jn.l, gs.l, e);
    return this.setHSL(n, r, s), this;
  }
  /**
   * Sets the color's RGB components from the given 3D vector.
   *
   * @param {Vector3} v - The vector to set.
   * @return {Color} A reference to this color.
   */
  setFromVector3(t) {
    return this.r = t.x, this.g = t.y, this.b = t.z, this;
  }
  /**
   * Transforms this color with the given 3x3 matrix.
   *
   * @param {Matrix3} m - The matrix.
   * @return {Color} A reference to this color.
   */
  applyMatrix3(t) {
    const e = this.r, n = this.g, r = this.b, s = t.elements;
    return this.r = s[0] * e + s[3] * n + s[6] * r, this.g = s[1] * e + s[4] * n + s[7] * r, this.b = s[2] * e + s[5] * n + s[8] * r, this;
  }
  /**
   * Returns `true` if this color is equal with the given one.
   *
   * @param {Color} c - The color to test for equality.
   * @return {boolean} Whether this bounding color is equal with the given one.
   */
  equals(t) {
    return t.r === this.r && t.g === this.g && t.b === this.b;
  }
  /**
   * Sets this color's RGB components from the given array.
   *
   * @param {Array<number>} array - An array holding the RGB values.
   * @param {number} [offset=0] - The offset into the array.
   * @return {Color} A reference to this color.
   */
  fromArray(t, e = 0) {
    return this.r = t[e], this.g = t[e + 1], this.b = t[e + 2], this;
  }
  /**
   * Writes the RGB components of this color to the given array. If no array is provided,
   * the method returns a new instance.
   *
   * @param {Array<number>} [array=[]] - The target array holding the color components.
   * @param {number} [offset=0] - Index of the first element in the array.
   * @return {Array<number>} The color components.
   */
  toArray(t = [], e = 0) {
    return t[e] = this.r, t[e + 1] = this.g, t[e + 2] = this.b, t;
  }
  /**
   * Sets the components of this color from the given buffer attribute.
   *
   * @param {BufferAttribute} attribute - The buffer attribute holding color data.
   * @param {number} index - The index into the attribute.
   * @return {Color} A reference to this color.
   */
  fromBufferAttribute(t, e) {
    return this.r = t.getX(e), this.g = t.getY(e), this.b = t.getZ(e), this;
  }
  /**
   * This methods defines the serialization result of this class. Returns the color
   * as a hexadecimal value.
   *
   * @return {number} The hexadecimal value.
   */
  toJSON() {
    return this.getHex();
  }
  *[Symbol.iterator]() {
    yield this.r, yield this.g, yield this.b;
  }
}
const De = /* @__PURE__ */ new ee();
ee.NAMES = Rl;
let Th = 0;
class Ys extends Mr {
  /**
   * Constructs a new material.
   */
  constructor() {
    super(), this.isMaterial = !0, Object.defineProperty(this, "id", { value: Th++ }), this.uuid = ns(), this.name = "", this.type = "Material", this.blending = cr, this.side = ui, this.vertexColors = !1, this.opacity = 1, this.transparent = !1, this.alphaHash = !1, this.blendSrc = ka, this.blendDst = Ha, this.blendEquation = Ti, this.blendSrcAlpha = null, this.blendDstAlpha = null, this.blendEquationAlpha = null, this.blendColor = new ee(0, 0, 0), this.blendAlpha = 0, this.depthFunc = ur, this.depthTest = !0, this.depthWrite = !0, this.stencilWriteMask = 255, this.stencilFunc = ac, this.stencilRef = 0, this.stencilFuncMask = 255, this.stencilFail = Gi, this.stencilZFail = Gi, this.stencilZPass = Gi, this.stencilWrite = !1, this.clippingPlanes = null, this.clipIntersection = !1, this.clipShadows = !1, this.shadowSide = null, this.colorWrite = !0, this.precision = null, this.polygonOffset = !1, this.polygonOffsetFactor = 0, this.polygonOffsetUnits = 0, this.dithering = !1, this.alphaToCoverage = !1, this.premultipliedAlpha = !1, this.forceSinglePass = !1, this.allowOverride = !0, this.visible = !0, this.toneMapped = !0, this.userData = {}, this.version = 0, this._alphaTest = 0;
  }
  /**
   * Sets the alpha value to be used when running an alpha test. The material
   * will not be rendered if the opacity is lower than this value.
   *
   * @type {number}
   * @readonly
   * @default 0
   */
  get alphaTest() {
    return this._alphaTest;
  }
  set alphaTest(t) {
    this._alphaTest > 0 != t > 0 && this.version++, this._alphaTest = t;
  }
  /**
   * An optional callback that is executed immediately before the material is used to render a 3D object.
   *
   * This method can only be used when rendering with {@link WebGLRenderer}.
   *
   * @param {WebGLRenderer} renderer - The renderer.
   * @param {Scene} scene - The scene.
   * @param {Camera} camera - The camera that is used to render the scene.
   * @param {BufferGeometry} geometry - The 3D object's geometry.
   * @param {Object3D} object - The 3D object.
   * @param {Object} group - The geometry group data.
   */
  onBeforeRender() {
  }
  /**
   * An optional callback that is executed immediately before the shader
   * program is compiled. This function is called with the shader source code
   * as a parameter. Useful for the modification of built-in materials.
   *
   * This method can only be used when rendering with {@link WebGLRenderer}. The
   * recommended approach when customizing materials is to use `WebGPURenderer` with the new
   * Node Material system and [TSL]{@link https://github.com/mrdoob/three.js/wiki/Three.js-Shading-Language}.
   *
   * @param {{vertexShader:string,fragmentShader:string,uniforms:Object}} shaderobject - The object holds the uniforms and the vertex and fragment shader source.
   * @param {WebGLRenderer} renderer - A reference to the renderer.
   */
  onBeforeCompile() {
  }
  /**
   * In case {@link Material#onBeforeCompile} is used, this callback can be used to identify
   * values of settings used in `onBeforeCompile()`, so three.js can reuse a cached
   * shader or recompile the shader for this material as needed.
   *
   * This method can only be used when rendering with {@link WebGLRenderer}.
   *
   * @return {string} The custom program cache key.
   */
  customProgramCacheKey() {
    return this.onBeforeCompile.toString();
  }
  /**
   * This method can be used to set default values from parameter objects.
   * It is a generic implementation so it can be used with different types
   * of materials.
   *
   * @param {Object} [values] - The material values to set.
   */
  setValues(t) {
    if (t !== void 0)
      for (const e in t) {
        const n = t[e];
        if (n === void 0) {
          console.warn(`THREE.Material: parameter '${e}' has value of undefined.`);
          continue;
        }
        const r = this[e];
        if (r === void 0) {
          console.warn(`THREE.Material: '${e}' is not a property of THREE.${this.type}.`);
          continue;
        }
        r && r.isColor ? r.set(n) : r && r.isVector3 && n && n.isVector3 ? r.copy(n) : this[e] = n;
      }
  }
  /**
   * Serializes the material into JSON.
   *
   * @param {?(Object|string)} meta - An optional value holding meta information about the serialization.
   * @return {Object} A JSON object representing the serialized material.
   * @see {@link ObjectLoader#parse}
   */
  toJSON(t) {
    const e = t === void 0 || typeof t == "string";
    e && (t = {
      textures: {},
      images: {}
    });
    const n = {
      metadata: {
        version: 4.7,
        type: "Material",
        generator: "Material.toJSON"
      }
    };
    n.uuid = this.uuid, n.type = this.type, this.name !== "" && (n.name = this.name), this.color && this.color.isColor && (n.color = this.color.getHex()), this.roughness !== void 0 && (n.roughness = this.roughness), this.metalness !== void 0 && (n.metalness = this.metalness), this.sheen !== void 0 && (n.sheen = this.sheen), this.sheenColor && this.sheenColor.isColor && (n.sheenColor = this.sheenColor.getHex()), this.sheenRoughness !== void 0 && (n.sheenRoughness = this.sheenRoughness), this.emissive && this.emissive.isColor && (n.emissive = this.emissive.getHex()), this.emissiveIntensity !== void 0 && this.emissiveIntensity !== 1 && (n.emissiveIntensity = this.emissiveIntensity), this.specular && this.specular.isColor && (n.specular = this.specular.getHex()), this.specularIntensity !== void 0 && (n.specularIntensity = this.specularIntensity), this.specularColor && this.specularColor.isColor && (n.specularColor = this.specularColor.getHex()), this.shininess !== void 0 && (n.shininess = this.shininess), this.clearcoat !== void 0 && (n.clearcoat = this.clearcoat), this.clearcoatRoughness !== void 0 && (n.clearcoatRoughness = this.clearcoatRoughness), this.clearcoatMap && this.clearcoatMap.isTexture && (n.clearcoatMap = this.clearcoatMap.toJSON(t).uuid), this.clearcoatRoughnessMap && this.clearcoatRoughnessMap.isTexture && (n.clearcoatRoughnessMap = this.clearcoatRoughnessMap.toJSON(t).uuid), this.clearcoatNormalMap && this.clearcoatNormalMap.isTexture && (n.clearcoatNormalMap = this.clearcoatNormalMap.toJSON(t).uuid, n.clearcoatNormalScale = this.clearcoatNormalScale.toArray()), this.sheenColorMap && this.sheenColorMap.isTexture && (n.sheenColorMap = this.sheenColorMap.toJSON(t).uuid), this.sheenRoughnessMap && this.sheenRoughnessMap.isTexture && (n.sheenRoughnessMap = this.sheenRoughnessMap.toJSON(t).uuid), this.dispersion !== void 0 && (n.dispersion = this.dispersion), this.iridescence !== void 0 && (n.iridescence = this.iridescence), this.iridescenceIOR !== void 0 && (n.iridescenceIOR = this.iridescenceIOR), this.iridescenceThicknessRange !== void 0 && (n.iridescenceThicknessRange = this.iridescenceThicknessRange), this.iridescenceMap && this.iridescenceMap.isTexture && (n.iridescenceMap = this.iridescenceMap.toJSON(t).uuid), this.iridescenceThicknessMap && this.iridescenceThicknessMap.isTexture && (n.iridescenceThicknessMap = this.iridescenceThicknessMap.toJSON(t).uuid), this.anisotropy !== void 0 && (n.anisotropy = this.anisotropy), this.anisotropyRotation !== void 0 && (n.anisotropyRotation = this.anisotropyRotation), this.anisotropyMap && this.anisotropyMap.isTexture && (n.anisotropyMap = this.anisotropyMap.toJSON(t).uuid), this.map && this.map.isTexture && (n.map = this.map.toJSON(t).uuid), this.matcap && this.matcap.isTexture && (n.matcap = this.matcap.toJSON(t).uuid), this.alphaMap && this.alphaMap.isTexture && (n.alphaMap = this.alphaMap.toJSON(t).uuid), this.lightMap && this.lightMap.isTexture && (n.lightMap = this.lightMap.toJSON(t).uuid, n.lightMapIntensity = this.lightMapIntensity), this.aoMap && this.aoMap.isTexture && (n.aoMap = this.aoMap.toJSON(t).uuid, n.aoMapIntensity = this.aoMapIntensity), this.bumpMap && this.bumpMap.isTexture && (n.bumpMap = this.bumpMap.toJSON(t).uuid, n.bumpScale = this.bumpScale), this.normalMap && this.normalMap.isTexture && (n.normalMap = this.normalMap.toJSON(t).uuid, n.normalMapType = this.normalMapType, n.normalScale = this.normalScale.toArray()), this.displacementMap && this.displacementMap.isTexture && (n.displacementMap = this.displacementMap.toJSON(t).uuid, n.displacementScale = this.displacementScale, n.displacementBias = this.displacementBias), this.roughnessMap && this.roughnessMap.isTexture && (n.roughnessMap = this.roughnessMap.toJSON(t).uuid), this.metalnessMap && this.metalnessMap.isTexture && (n.metalnessMap = this.metalnessMap.toJSON(t).uuid), this.emissiveMap && this.emissiveMap.isTexture && (n.emissiveMap = this.emissiveMap.toJSON(t).uuid), this.specularMap && this.specularMap.isTexture && (n.specularMap = this.specularMap.toJSON(t).uuid), this.specularIntensityMap && this.specularIntensityMap.isTexture && (n.specularIntensityMap = this.specularIntensityMap.toJSON(t).uuid), this.specularColorMap && this.specularColorMap.isTexture && (n.specularColorMap = this.specularColorMap.toJSON(t).uuid), this.envMap && this.envMap.isTexture && (n.envMap = this.envMap.toJSON(t).uuid, this.combine !== void 0 && (n.combine = this.combine)), this.envMapRotation !== void 0 && (n.envMapRotation = this.envMapRotation.toArray()), this.envMapIntensity !== void 0 && (n.envMapIntensity = this.envMapIntensity), this.reflectivity !== void 0 && (n.reflectivity = this.reflectivity), this.refractionRatio !== void 0 && (n.refractionRatio = this.refractionRatio), this.gradientMap && this.gradientMap.isTexture && (n.gradientMap = this.gradientMap.toJSON(t).uuid), this.transmission !== void 0 && (n.transmission = this.transmission), this.transmissionMap && this.transmissionMap.isTexture && (n.transmissionMap = this.transmissionMap.toJSON(t).uuid), this.thickness !== void 0 && (n.thickness = this.thickness), this.thicknessMap && this.thicknessMap.isTexture && (n.thicknessMap = this.thicknessMap.toJSON(t).uuid), this.attenuationDistance !== void 0 && this.attenuationDistance !== 1 / 0 && (n.attenuationDistance = this.attenuationDistance), this.attenuationColor !== void 0 && (n.attenuationColor = this.attenuationColor.getHex()), this.size !== void 0 && (n.size = this.size), this.shadowSide !== null && (n.shadowSide = this.shadowSide), this.sizeAttenuation !== void 0 && (n.sizeAttenuation = this.sizeAttenuation), this.blending !== cr && (n.blending = this.blending), this.side !== ui && (n.side = this.side), this.vertexColors === !0 && (n.vertexColors = !0), this.opacity < 1 && (n.opacity = this.opacity), this.transparent === !0 && (n.transparent = !0), this.blendSrc !== ka && (n.blendSrc = this.blendSrc), this.blendDst !== Ha && (n.blendDst = this.blendDst), this.blendEquation !== Ti && (n.blendEquation = this.blendEquation), this.blendSrcAlpha !== null && (n.blendSrcAlpha = this.blendSrcAlpha), this.blendDstAlpha !== null && (n.blendDstAlpha = this.blendDstAlpha), this.blendEquationAlpha !== null && (n.blendEquationAlpha = this.blendEquationAlpha), this.blendColor && this.blendColor.isColor && (n.blendColor = this.blendColor.getHex()), this.blendAlpha !== 0 && (n.blendAlpha = this.blendAlpha), this.depthFunc !== ur && (n.depthFunc = this.depthFunc), this.depthTest === !1 && (n.depthTest = this.depthTest), this.depthWrite === !1 && (n.depthWrite = this.depthWrite), this.colorWrite === !1 && (n.colorWrite = this.colorWrite), this.stencilWriteMask !== 255 && (n.stencilWriteMask = this.stencilWriteMask), this.stencilFunc !== ac && (n.stencilFunc = this.stencilFunc), this.stencilRef !== 0 && (n.stencilRef = this.stencilRef), this.stencilFuncMask !== 255 && (n.stencilFuncMask = this.stencilFuncMask), this.stencilFail !== Gi && (n.stencilFail = this.stencilFail), this.stencilZFail !== Gi && (n.stencilZFail = this.stencilZFail), this.stencilZPass !== Gi && (n.stencilZPass = this.stencilZPass), this.stencilWrite === !0 && (n.stencilWrite = this.stencilWrite), this.rotation !== void 0 && this.rotation !== 0 && (n.rotation = this.rotation), this.polygonOffset === !0 && (n.polygonOffset = !0), this.polygonOffsetFactor !== 0 && (n.polygonOffsetFactor = this.polygonOffsetFactor), this.polygonOffsetUnits !== 0 && (n.polygonOffsetUnits = this.polygonOffsetUnits), this.linewidth !== void 0 && this.linewidth !== 1 && (n.linewidth = this.linewidth), this.dashSize !== void 0 && (n.dashSize = this.dashSize), this.gapSize !== void 0 && (n.gapSize = this.gapSize), this.scale !== void 0 && (n.scale = this.scale), this.dithering === !0 && (n.dithering = !0), this.alphaTest > 0 && (n.alphaTest = this.alphaTest), this.alphaHash === !0 && (n.alphaHash = !0), this.alphaToCoverage === !0 && (n.alphaToCoverage = !0), this.premultipliedAlpha === !0 && (n.premultipliedAlpha = !0), this.forceSinglePass === !0 && (n.forceSinglePass = !0), this.wireframe === !0 && (n.wireframe = !0), this.wireframeLinewidth > 1 && (n.wireframeLinewidth = this.wireframeLinewidth), this.wireframeLinecap !== "round" && (n.wireframeLinecap = this.wireframeLinecap), this.wireframeLinejoin !== "round" && (n.wireframeLinejoin = this.wireframeLinejoin), this.flatShading === !0 && (n.flatShading = !0), this.visible === !1 && (n.visible = !1), this.toneMapped === !1 && (n.toneMapped = !1), this.fog === !1 && (n.fog = !1), Object.keys(this.userData).length > 0 && (n.userData = this.userData);
    function r(s) {
      const a = [];
      for (const o in s) {
        const c = s[o];
        delete c.metadata, a.push(c);
      }
      return a;
    }
    if (e) {
      const s = r(t.textures), a = r(t.images);
      s.length > 0 && (n.textures = s), a.length > 0 && (n.images = a);
    }
    return n;
  }
  /**
   * Returns a new material with copied values from this instance.
   *
   * @return {Material} A clone of this instance.
   */
  clone() {
    return new this.constructor().copy(this);
  }
  /**
   * Copies the values of the given material to this instance.
   *
   * @param {Material} source - The material to copy.
   * @return {Material} A reference to this instance.
   */
  copy(t) {
    this.name = t.name, this.blending = t.blending, this.side = t.side, this.vertexColors = t.vertexColors, this.opacity = t.opacity, this.transparent = t.transparent, this.blendSrc = t.blendSrc, this.blendDst = t.blendDst, this.blendEquation = t.blendEquation, this.blendSrcAlpha = t.blendSrcAlpha, this.blendDstAlpha = t.blendDstAlpha, this.blendEquationAlpha = t.blendEquationAlpha, this.blendColor.copy(t.blendColor), this.blendAlpha = t.blendAlpha, this.depthFunc = t.depthFunc, this.depthTest = t.depthTest, this.depthWrite = t.depthWrite, this.stencilWriteMask = t.stencilWriteMask, this.stencilFunc = t.stencilFunc, this.stencilRef = t.stencilRef, this.stencilFuncMask = t.stencilFuncMask, this.stencilFail = t.stencilFail, this.stencilZFail = t.stencilZFail, this.stencilZPass = t.stencilZPass, this.stencilWrite = t.stencilWrite;
    const e = t.clippingPlanes;
    let n = null;
    if (e !== null) {
      const r = e.length;
      n = new Array(r);
      for (let s = 0; s !== r; ++s)
        n[s] = e[s].clone();
    }
    return this.clippingPlanes = n, this.clipIntersection = t.clipIntersection, this.clipShadows = t.clipShadows, this.shadowSide = t.shadowSide, this.colorWrite = t.colorWrite, this.precision = t.precision, this.polygonOffset = t.polygonOffset, this.polygonOffsetFactor = t.polygonOffsetFactor, this.polygonOffsetUnits = t.polygonOffsetUnits, this.dithering = t.dithering, this.alphaTest = t.alphaTest, this.alphaHash = t.alphaHash, this.alphaToCoverage = t.alphaToCoverage, this.premultipliedAlpha = t.premultipliedAlpha, this.forceSinglePass = t.forceSinglePass, this.visible = t.visible, this.toneMapped = t.toneMapped, this.userData = JSON.parse(JSON.stringify(t.userData)), this;
  }
  /**
   * Frees the GPU-related resources allocated by this instance. Call this
   * method whenever this instance is no longer used in your app.
   *
   * @fires Material#dispose
   */
  dispose() {
    this.dispatchEvent({ type: "dispose" });
  }
  /**
   * Setting this property to `true` indicates the engine the material
   * needs to be recompiled.
   *
   * @type {boolean}
   * @default false
   * @param {boolean} value
   */
  set needsUpdate(t) {
    t === !0 && this.version++;
  }
}
class Ii extends Ys {
  /**
   * Constructs a new mesh basic material.
   *
   * @param {Object} [parameters] - An object with one or more properties
   * defining the material's appearance. Any property of the material
   * (including any property from inherited materials) can be passed
   * in here. Color values can be passed any type of value accepted
   * by {@link Color#set}.
   */
  constructor(t) {
    super(), this.isMeshBasicMaterial = !0, this.type = "MeshBasicMaterial", this.color = new ee(16777215), this.map = null, this.lightMap = null, this.lightMapIntensity = 1, this.aoMap = null, this.aoMapIntensity = 1, this.specularMap = null, this.alphaMap = null, this.envMap = null, this.envMapRotation = new Wn(), this.combine = ml, this.reflectivity = 1, this.refractionRatio = 0.98, this.wireframe = !1, this.wireframeLinewidth = 1, this.wireframeLinecap = "round", this.wireframeLinejoin = "round", this.fog = !0, this.setValues(t);
  }
  copy(t) {
    return super.copy(t), this.color.copy(t.color), this.map = t.map, this.lightMap = t.lightMap, this.lightMapIntensity = t.lightMapIntensity, this.aoMap = t.aoMap, this.aoMapIntensity = t.aoMapIntensity, this.specularMap = t.specularMap, this.alphaMap = t.alphaMap, this.envMap = t.envMap, this.envMapRotation.copy(t.envMapRotation), this.combine = t.combine, this.reflectivity = t.reflectivity, this.refractionRatio = t.refractionRatio, this.wireframe = t.wireframe, this.wireframeLinewidth = t.wireframeLinewidth, this.wireframeLinecap = t.wireframeLinecap, this.wireframeLinejoin = t.wireframeLinejoin, this.fog = t.fog, this;
  }
}
const Me = /* @__PURE__ */ new V(), _s = /* @__PURE__ */ new Yt();
let Ah = 0;
class an {
  /**
   * Constructs a new buffer attribute.
   *
   * @param {TypedArray} array - The array holding the attribute data.
   * @param {number} itemSize - The item size.
   * @param {boolean} [normalized=false] - Whether the data are normalized or not.
   */
  constructor(t, e, n = !1) {
    if (Array.isArray(t))
      throw new TypeError("THREE.BufferAttribute: array should be a Typed Array.");
    this.isBufferAttribute = !0, Object.defineProperty(this, "id", { value: Ah++ }), this.name = "", this.array = t, this.itemSize = e, this.count = t !== void 0 ? t.length / e : 0, this.normalized = n, this.usage = oc, this.updateRanges = [], this.gpuType = Tn, this.version = 0;
  }
  /**
   * A callback function that is executed after the renderer has transferred the attribute
   * array data to the GPU.
   */
  onUploadCallback() {
  }
  /**
   * Flag to indicate that this attribute has changed and should be re-sent to
   * the GPU. Set this to `true` when you modify the value of the array.
   *
   * @type {number}
   * @default false
   * @param {boolean} value
   */
  set needsUpdate(t) {
    t === !0 && this.version++;
  }
  /**
   * Sets the usage of this buffer attribute.
   *
   * @param {(StaticDrawUsage|DynamicDrawUsage|StreamDrawUsage|StaticReadUsage|DynamicReadUsage|StreamReadUsage|StaticCopyUsage|DynamicCopyUsage|StreamCopyUsage)} value - The usage to set.
   * @return {BufferAttribute} A reference to this buffer attribute.
   */
  setUsage(t) {
    return this.usage = t, this;
  }
  /**
   * Adds a range of data in the data array to be updated on the GPU.
   *
   * @param {number} start - Position at which to start update.
   * @param {number} count - The number of components to update.
   */
  addUpdateRange(t, e) {
    this.updateRanges.push({ start: t, count: e });
  }
  /**
   * Clears the update ranges.
   */
  clearUpdateRanges() {
    this.updateRanges.length = 0;
  }
  /**
   * Copies the values of the given buffer attribute to this instance.
   *
   * @param {BufferAttribute} source - The buffer attribute to copy.
   * @return {BufferAttribute} A reference to this instance.
   */
  copy(t) {
    return this.name = t.name, this.array = new t.array.constructor(t.array), this.itemSize = t.itemSize, this.count = t.count, this.normalized = t.normalized, this.usage = t.usage, this.gpuType = t.gpuType, this;
  }
  /**
   * Copies a vector from the given buffer attribute to this one. The start
   * and destination position in the attribute buffers are represented by the
   * given indices.
   *
   * @param {number} index1 - The destination index into this buffer attribute.
   * @param {BufferAttribute} attribute - The buffer attribute to copy from.
   * @param {number} index2 - The source index into the given buffer attribute.
   * @return {BufferAttribute} A reference to this instance.
   */
  copyAt(t, e, n) {
    t *= this.itemSize, n *= e.itemSize;
    for (let r = 0, s = this.itemSize; r < s; r++)
      this.array[t + r] = e.array[n + r];
    return this;
  }
  /**
   * Copies the given array data into this buffer attribute.
   *
   * @param {(TypedArray|Array)} array - The array to copy.
   * @return {BufferAttribute} A reference to this instance.
   */
  copyArray(t) {
    return this.array.set(t), this;
  }
  /**
   * Applies the given 3x3 matrix to the given attribute. Works with
   * item size `2` and `3`.
   *
   * @param {Matrix3} m - The matrix to apply.
   * @return {BufferAttribute} A reference to this instance.
   */
  applyMatrix3(t) {
    if (this.itemSize === 2)
      for (let e = 0, n = this.count; e < n; e++)
        _s.fromBufferAttribute(this, e), _s.applyMatrix3(t), this.setXY(e, _s.x, _s.y);
    else if (this.itemSize === 3)
      for (let e = 0, n = this.count; e < n; e++)
        Me.fromBufferAttribute(this, e), Me.applyMatrix3(t), this.setXYZ(e, Me.x, Me.y, Me.z);
    return this;
  }
  /**
   * Applies the given 4x4 matrix to the given attribute. Only works with
   * item size `3`.
   *
   * @param {Matrix4} m - The matrix to apply.
   * @return {BufferAttribute} A reference to this instance.
   */
  applyMatrix4(t) {
    for (let e = 0, n = this.count; e < n; e++)
      Me.fromBufferAttribute(this, e), Me.applyMatrix4(t), this.setXYZ(e, Me.x, Me.y, Me.z);
    return this;
  }
  /**
   * Applies the given 3x3 normal matrix to the given attribute. Only works with
   * item size `3`.
   *
   * @param {Matrix3} m - The normal matrix to apply.
   * @return {BufferAttribute} A reference to this instance.
   */
  applyNormalMatrix(t) {
    for (let e = 0, n = this.count; e < n; e++)
      Me.fromBufferAttribute(this, e), Me.applyNormalMatrix(t), this.setXYZ(e, Me.x, Me.y, Me.z);
    return this;
  }
  /**
   * Applies the given 4x4 matrix to the given attribute. Only works with
   * item size `3` and with direction vectors.
   *
   * @param {Matrix4} m - The matrix to apply.
   * @return {BufferAttribute} A reference to this instance.
   */
  transformDirection(t) {
    for (let e = 0, n = this.count; e < n; e++)
      Me.fromBufferAttribute(this, e), Me.transformDirection(t), this.setXYZ(e, Me.x, Me.y, Me.z);
    return this;
  }
  /**
   * Sets the given array data in the buffer attribute.
   *
   * @param {(TypedArray|Array)} value - The array data to set.
   * @param {number} [offset=0] - The offset in this buffer attribute's array.
   * @return {BufferAttribute} A reference to this instance.
   */
  set(t, e = 0) {
    return this.array.set(t, e), this;
  }
  /**
   * Returns the given component of the vector at the given index.
   *
   * @param {number} index - The index into the buffer attribute.
   * @param {number} component - The component index.
   * @return {number} The returned value.
   */
  getComponent(t, e) {
    let n = this.array[t * this.itemSize + e];
    return this.normalized && (n = wr(n, this.array)), n;
  }
  /**
   * Sets the given value to the given component of the vector at the given index.
   *
   * @param {number} index - The index into the buffer attribute.
   * @param {number} component - The component index.
   * @param {number} value - The value to set.
   * @return {BufferAttribute} A reference to this instance.
   */
  setComponent(t, e, n) {
    return this.normalized && (n = ze(n, this.array)), this.array[t * this.itemSize + e] = n, this;
  }
  /**
   * Returns the x component of the vector at the given index.
   *
   * @param {number} index - The index into the buffer attribute.
   * @return {number} The x component.
   */
  getX(t) {
    let e = this.array[t * this.itemSize];
    return this.normalized && (e = wr(e, this.array)), e;
  }
  /**
   * Sets the x component of the vector at the given index.
   *
   * @param {number} index - The index into the buffer attribute.
   * @param {number} x - The value to set.
   * @return {BufferAttribute} A reference to this instance.
   */
  setX(t, e) {
    return this.normalized && (e = ze(e, this.array)), this.array[t * this.itemSize] = e, this;
  }
  /**
   * Returns the y component of the vector at the given index.
   *
   * @param {number} index - The index into the buffer attribute.
   * @return {number} The y component.
   */
  getY(t) {
    let e = this.array[t * this.itemSize + 1];
    return this.normalized && (e = wr(e, this.array)), e;
  }
  /**
   * Sets the y component of the vector at the given index.
   *
   * @param {number} index - The index into the buffer attribute.
   * @param {number} y - The value to set.
   * @return {BufferAttribute} A reference to this instance.
   */
  setY(t, e) {
    return this.normalized && (e = ze(e, this.array)), this.array[t * this.itemSize + 1] = e, this;
  }
  /**
   * Returns the z component of the vector at the given index.
   *
   * @param {number} index - The index into the buffer attribute.
   * @return {number} The z component.
   */
  getZ(t) {
    let e = this.array[t * this.itemSize + 2];
    return this.normalized && (e = wr(e, this.array)), e;
  }
  /**
   * Sets the z component of the vector at the given index.
   *
   * @param {number} index - The index into the buffer attribute.
   * @param {number} z - The value to set.
   * @return {BufferAttribute} A reference to this instance.
   */
  setZ(t, e) {
    return this.normalized && (e = ze(e, this.array)), this.array[t * this.itemSize + 2] = e, this;
  }
  /**
   * Returns the w component of the vector at the given index.
   *
   * @param {number} index - The index into the buffer attribute.
   * @return {number} The w component.
   */
  getW(t) {
    let e = this.array[t * this.itemSize + 3];
    return this.normalized && (e = wr(e, this.array)), e;
  }
  /**
   * Sets the w component of the vector at the given index.
   *
   * @param {number} index - The index into the buffer attribute.
   * @param {number} w - The value to set.
   * @return {BufferAttribute} A reference to this instance.
   */
  setW(t, e) {
    return this.normalized && (e = ze(e, this.array)), this.array[t * this.itemSize + 3] = e, this;
  }
  /**
   * Sets the x and y component of the vector at the given index.
   *
   * @param {number} index - The index into the buffer attribute.
   * @param {number} x - The value for the x component to set.
   * @param {number} y - The value for the y component to set.
   * @return {BufferAttribute} A reference to this instance.
   */
  setXY(t, e, n) {
    return t *= this.itemSize, this.normalized && (e = ze(e, this.array), n = ze(n, this.array)), this.array[t + 0] = e, this.array[t + 1] = n, this;
  }
  /**
   * Sets the x, y and z component of the vector at the given index.
   *
   * @param {number} index - The index into the buffer attribute.
   * @param {number} x - The value for the x component to set.
   * @param {number} y - The value for the y component to set.
   * @param {number} z - The value for the z component to set.
   * @return {BufferAttribute} A reference to this instance.
   */
  setXYZ(t, e, n, r) {
    return t *= this.itemSize, this.normalized && (e = ze(e, this.array), n = ze(n, this.array), r = ze(r, this.array)), this.array[t + 0] = e, this.array[t + 1] = n, this.array[t + 2] = r, this;
  }
  /**
   * Sets the x, y, z and w component of the vector at the given index.
   *
   * @param {number} index - The index into the buffer attribute.
   * @param {number} x - The value for the x component to set.
   * @param {number} y - The value for the y component to set.
   * @param {number} z - The value for the z component to set.
   * @param {number} w - The value for the w component to set.
   * @return {BufferAttribute} A reference to this instance.
   */
  setXYZW(t, e, n, r, s) {
    return t *= this.itemSize, this.normalized && (e = ze(e, this.array), n = ze(n, this.array), r = ze(r, this.array), s = ze(s, this.array)), this.array[t + 0] = e, this.array[t + 1] = n, this.array[t + 2] = r, this.array[t + 3] = s, this;
  }
  /**
   * Sets the given callback function that is executed after the Renderer has transferred
   * the attribute array data to the GPU. Can be used to perform clean-up operations after
   * the upload when attribute data are not needed anymore on the CPU side.
   *
   * @param {Function} callback - The `onUpload()` callback.
   * @return {BufferAttribute} A reference to this instance.
   */
  onUpload(t) {
    return this.onUploadCallback = t, this;
  }
  /**
   * Returns a new buffer attribute with copied values from this instance.
   *
   * @return {BufferAttribute} A clone of this instance.
   */
  clone() {
    return new this.constructor(this.array, this.itemSize).copy(this);
  }
  /**
   * Serializes the buffer attribute into JSON.
   *
   * @return {Object} A JSON object representing the serialized buffer attribute.
   */
  toJSON() {
    const t = {
      itemSize: this.itemSize,
      type: this.array.constructor.name,
      array: Array.from(this.array),
      normalized: this.normalized
    };
    return this.name !== "" && (t.name = this.name), this.usage !== oc && (t.usage = this.usage), t;
  }
}
class Cl extends an {
  /**
   * Constructs a new buffer attribute.
   *
   * @param {(Array<number>|Uint16Array)} array - The array holding the attribute data.
   * @param {number} itemSize - The item size.
   * @param {boolean} [normalized=false] - Whether the data are normalized or not.
   */
  constructor(t, e, n) {
    super(new Uint16Array(t), e, n);
  }
}
class Pl extends an {
  /**
   * Constructs a new buffer attribute.
   *
   * @param {(Array<number>|Uint32Array)} array - The array holding the attribute data.
   * @param {number} itemSize - The item size.
   * @param {boolean} [normalized=false] - Whether the data are normalized or not.
   */
  constructor(t, e, n) {
    super(new Uint32Array(t), e, n);
  }
}
class Se extends an {
  /**
   * Constructs a new buffer attribute.
   *
   * @param {(Array<number>|Float32Array)} array - The array holding the attribute data.
   * @param {number} itemSize - The item size.
   * @param {boolean} [normalized=false] - Whether the data are normalized or not.
   */
  constructor(t, e, n) {
    super(new Float32Array(t), e, n);
  }
}
let wh = 0;
const en = /* @__PURE__ */ new me(), Ea = /* @__PURE__ */ new Xe(), Qi = /* @__PURE__ */ new V(), Ke = /* @__PURE__ */ new Fi(), Lr = /* @__PURE__ */ new Fi(), Ae = /* @__PURE__ */ new V();
class cn extends Mr {
  /**
   * Constructs a new geometry.
   */
  constructor() {
    super(), this.isBufferGeometry = !0, Object.defineProperty(this, "id", { value: wh++ }), this.uuid = ns(), this.name = "", this.type = "BufferGeometry", this.index = null, this.indirect = null, this.attributes = {}, this.morphAttributes = {}, this.morphTargetsRelative = !1, this.groups = [], this.boundingBox = null, this.boundingSphere = null, this.drawRange = { start: 0, count: 1 / 0 }, this.userData = {};
  }
  /**
   * Returns the index of this geometry.
   *
   * @return {?BufferAttribute} The index. Returns `null` if no index is defined.
   */
  getIndex() {
    return this.index;
  }
  /**
   * Sets the given index to this geometry.
   *
   * @param {Array<number>|BufferAttribute} index - The index to set.
   * @return {BufferGeometry} A reference to this instance.
   */
  setIndex(t) {
    return Array.isArray(t) ? this.index = new (Tl(t) ? Pl : Cl)(t, 1) : this.index = t, this;
  }
  /**
   * Sets the given indirect attribute to this geometry.
   *
   * @param {BufferAttribute} indirect - The attribute holding indirect draw calls.
   * @return {BufferGeometry} A reference to this instance.
   */
  setIndirect(t) {
    return this.indirect = t, this;
  }
  /**
   * Returns the indirect attribute of this geometry.
   *
   * @return {?BufferAttribute} The indirect attribute. Returns `null` if no indirect attribute is defined.
   */
  getIndirect() {
    return this.indirect;
  }
  /**
   * Returns the buffer attribute for the given name.
   *
   * @param {string} name - The attribute name.
   * @return {BufferAttribute|InterleavedBufferAttribute|undefined} The buffer attribute.
   * Returns `undefined` if not attribute has been found.
   */
  getAttribute(t) {
    return this.attributes[t];
  }
  /**
   * Sets the given attribute for the given name.
   *
   * @param {string} name - The attribute name.
   * @param {BufferAttribute|InterleavedBufferAttribute} attribute - The attribute to set.
   * @return {BufferGeometry} A reference to this instance.
   */
  setAttribute(t, e) {
    return this.attributes[t] = e, this;
  }
  /**
   * Deletes the attribute for the given name.
   *
   * @param {string} name - The attribute name to delete.
   * @return {BufferGeometry} A reference to this instance.
   */
  deleteAttribute(t) {
    return delete this.attributes[t], this;
  }
  /**
   * Returns `true` if this geometry has an attribute for the given name.
   *
   * @param {string} name - The attribute name.
   * @return {boolean} Whether this geometry has an attribute for the given name or not.
   */
  hasAttribute(t) {
    return this.attributes[t] !== void 0;
  }
  /**
   * Adds a group to this geometry.
   *
   * @param {number} start - The first element in this draw call. That is the first
   * vertex for non-indexed geometry, otherwise the first triangle index.
   * @param {number} count - Specifies how many vertices (or indices) are part of this group.
   * @param {number} [materialIndex=0] - The material array index to use.
   */
  addGroup(t, e, n = 0) {
    this.groups.push({
      start: t,
      count: e,
      materialIndex: n
    });
  }
  /**
   * Clears all groups.
   */
  clearGroups() {
    this.groups = [];
  }
  /**
   * Sets the draw range for this geometry.
   *
   * @param {number} start - The first vertex for non-indexed geometry, otherwise the first triangle index.
   * @param {number} count - For non-indexed BufferGeometry, `count` is the number of vertices to render.
   * For indexed BufferGeometry, `count` is the number of indices to render.
   */
  setDrawRange(t, e) {
    this.drawRange.start = t, this.drawRange.count = e;
  }
  /**
   * Applies the given 4x4 transformation matrix to the geometry.
   *
   * @param {Matrix4} matrix - The matrix to apply.
   * @return {BufferGeometry} A reference to this instance.
   */
  applyMatrix4(t) {
    const e = this.attributes.position;
    e !== void 0 && (e.applyMatrix4(t), e.needsUpdate = !0);
    const n = this.attributes.normal;
    if (n !== void 0) {
      const s = new Zt().getNormalMatrix(t);
      n.applyNormalMatrix(s), n.needsUpdate = !0;
    }
    const r = this.attributes.tangent;
    return r !== void 0 && (r.transformDirection(t), r.needsUpdate = !0), this.boundingBox !== null && this.computeBoundingBox(), this.boundingSphere !== null && this.computeBoundingSphere(), this;
  }
  /**
   * Applies the rotation represented by the Quaternion to the geometry.
   *
   * @param {Quaternion} q - The Quaternion to apply.
   * @return {BufferGeometry} A reference to this instance.
   */
  applyQuaternion(t) {
    return en.makeRotationFromQuaternion(t), this.applyMatrix4(en), this;
  }
  /**
   * Rotates the geometry about the X axis. This is typically done as a one time
   * operation, and not during a loop. Use {@link Object3D#rotation} for typical
   * real-time mesh rotation.
   *
   * @param {number} angle - The angle in radians.
   * @return {BufferGeometry} A reference to this instance.
   */
  rotateX(t) {
    return en.makeRotationX(t), this.applyMatrix4(en), this;
  }
  /**
   * Rotates the geometry about the Y axis. This is typically done as a one time
   * operation, and not during a loop. Use {@link Object3D#rotation} for typical
   * real-time mesh rotation.
   *
   * @param {number} angle - The angle in radians.
   * @return {BufferGeometry} A reference to this instance.
   */
  rotateY(t) {
    return en.makeRotationY(t), this.applyMatrix4(en), this;
  }
  /**
   * Rotates the geometry about the Z axis. This is typically done as a one time
   * operation, and not during a loop. Use {@link Object3D#rotation} for typical
   * real-time mesh rotation.
   *
   * @param {number} angle - The angle in radians.
   * @return {BufferGeometry} A reference to this instance.
   */
  rotateZ(t) {
    return en.makeRotationZ(t), this.applyMatrix4(en), this;
  }
  /**
   * Translates the geometry. This is typically done as a one time
   * operation, and not during a loop. Use {@link Object3D#position} for typical
   * real-time mesh rotation.
   *
   * @param {number} x - The x offset.
   * @param {number} y - The y offset.
   * @param {number} z - The z offset.
   * @return {BufferGeometry} A reference to this instance.
   */
  translate(t, e, n) {
    return en.makeTranslation(t, e, n), this.applyMatrix4(en), this;
  }
  /**
   * Scales the geometry. This is typically done as a one time
   * operation, and not during a loop. Use {@link Object3D#scale} for typical
   * real-time mesh rotation.
   *
   * @param {number} x - The x scale.
   * @param {number} y - The y scale.
   * @param {number} z - The z scale.
   * @return {BufferGeometry} A reference to this instance.
   */
  scale(t, e, n) {
    return en.makeScale(t, e, n), this.applyMatrix4(en), this;
  }
  /**
   * Rotates the geometry to face a point in 3D space. This is typically done as a one time
   * operation, and not during a loop. Use {@link Object3D#lookAt} for typical
   * real-time mesh rotation.
   *
   * @param {Vector3} vector - The target point.
   * @return {BufferGeometry} A reference to this instance.
   */
  lookAt(t) {
    return Ea.lookAt(t), Ea.updateMatrix(), this.applyMatrix4(Ea.matrix), this;
  }
  /**
   * Center the geometry based on its bounding box.
   *
   * @return {BufferGeometry} A reference to this instance.
   */
  center() {
    return this.computeBoundingBox(), this.boundingBox.getCenter(Qi).negate(), this.translate(Qi.x, Qi.y, Qi.z), this;
  }
  /**
   * Defines a geometry by creating a `position` attribute based on the given array of points. The array
   * can hold 2D or 3D vectors. When using two-dimensional data, the `z` coordinate for all vertices is
   * set to `0`.
   *
   * If the method is used with an existing `position` attribute, the vertex data are overwritten with the
   * data from the array. The length of the array must match the vertex count.
   *
   * @param {Array<Vector2>|Array<Vector3>} points - The points.
   * @return {BufferGeometry} A reference to this instance.
   */
  setFromPoints(t) {
    const e = this.getAttribute("position");
    if (e === void 0) {
      const n = [];
      for (let r = 0, s = t.length; r < s; r++) {
        const a = t[r];
        n.push(a.x, a.y, a.z || 0);
      }
      this.setAttribute("position", new Se(n, 3));
    } else {
      const n = Math.min(t.length, e.count);
      for (let r = 0; r < n; r++) {
        const s = t[r];
        e.setXYZ(r, s.x, s.y, s.z || 0);
      }
      t.length > e.count && console.warn("THREE.BufferGeometry: Buffer size too small for points data. Use .dispose() and create a new geometry."), e.needsUpdate = !0;
    }
    return this;
  }
  /**
   * Computes the bounding box of the geometry, and updates the `boundingBox` member.
   * The bounding box is not computed by the engine; it must be computed by your app.
   * You may need to recompute the bounding box if the geometry vertices are modified.
   */
  computeBoundingBox() {
    this.boundingBox === null && (this.boundingBox = new Fi());
    const t = this.attributes.position, e = this.morphAttributes.position;
    if (t && t.isGLBufferAttribute) {
      console.error("THREE.BufferGeometry.computeBoundingBox(): GLBufferAttribute requires a manual bounding box.", this), this.boundingBox.set(
        new V(-1 / 0, -1 / 0, -1 / 0),
        new V(1 / 0, 1 / 0, 1 / 0)
      );
      return;
    }
    if (t !== void 0) {
      if (this.boundingBox.setFromBufferAttribute(t), e)
        for (let n = 0, r = e.length; n < r; n++) {
          const s = e[n];
          Ke.setFromBufferAttribute(s), this.morphTargetsRelative ? (Ae.addVectors(this.boundingBox.min, Ke.min), this.boundingBox.expandByPoint(Ae), Ae.addVectors(this.boundingBox.max, Ke.max), this.boundingBox.expandByPoint(Ae)) : (this.boundingBox.expandByPoint(Ke.min), this.boundingBox.expandByPoint(Ke.max));
        }
    } else
      this.boundingBox.makeEmpty();
    (isNaN(this.boundingBox.min.x) || isNaN(this.boundingBox.min.y) || isNaN(this.boundingBox.min.z)) && console.error('THREE.BufferGeometry.computeBoundingBox(): Computed min/max have NaN values. The "position" attribute is likely to have NaN values.', this);
  }
  /**
   * Computes the bounding sphere of the geometry, and updates the `boundingSphere` member.
   * The engine automatically computes the bounding sphere when it is needed, e.g., for ray casting or view frustum culling.
   * You may need to recompute the bounding sphere if the geometry vertices are modified.
   */
  computeBoundingSphere() {
    this.boundingSphere === null && (this.boundingSphere = new rs());
    const t = this.attributes.position, e = this.morphAttributes.position;
    if (t && t.isGLBufferAttribute) {
      console.error("THREE.BufferGeometry.computeBoundingSphere(): GLBufferAttribute requires a manual bounding sphere.", this), this.boundingSphere.set(new V(), 1 / 0);
      return;
    }
    if (t) {
      const n = this.boundingSphere.center;
      if (Ke.setFromBufferAttribute(t), e)
        for (let s = 0, a = e.length; s < a; s++) {
          const o = e[s];
          Lr.setFromBufferAttribute(o), this.morphTargetsRelative ? (Ae.addVectors(Ke.min, Lr.min), Ke.expandByPoint(Ae), Ae.addVectors(Ke.max, Lr.max), Ke.expandByPoint(Ae)) : (Ke.expandByPoint(Lr.min), Ke.expandByPoint(Lr.max));
        }
      Ke.getCenter(n);
      let r = 0;
      for (let s = 0, a = t.count; s < a; s++)
        Ae.fromBufferAttribute(t, s), r = Math.max(r, n.distanceToSquared(Ae));
      if (e)
        for (let s = 0, a = e.length; s < a; s++) {
          const o = e[s], c = this.morphTargetsRelative;
          for (let l = 0, u = o.count; l < u; l++)
            Ae.fromBufferAttribute(o, l), c && (Qi.fromBufferAttribute(t, l), Ae.add(Qi)), r = Math.max(r, n.distanceToSquared(Ae));
        }
      this.boundingSphere.radius = Math.sqrt(r), isNaN(this.boundingSphere.radius) && console.error('THREE.BufferGeometry.computeBoundingSphere(): Computed radius is NaN. The "position" attribute is likely to have NaN values.', this);
    }
  }
  /**
   * Calculates and adds a tangent attribute to this geometry.
   *
   * The computation is only supported for indexed geometries and if position, normal, and uv attributes
   * are defined. When using a tangent space normal map, prefer the MikkTSpace algorithm provided by
   * {@link BufferGeometryUtils#computeMikkTSpaceTangents} instead.
   */
  computeTangents() {
    const t = this.index, e = this.attributes;
    if (t === null || e.position === void 0 || e.normal === void 0 || e.uv === void 0) {
      console.error("THREE.BufferGeometry: .computeTangents() failed. Missing required attributes (index, position, normal or uv)");
      return;
    }
    const n = e.position, r = e.normal, s = e.uv;
    this.hasAttribute("tangent") === !1 && this.setAttribute("tangent", new an(new Float32Array(4 * n.count), 4));
    const a = this.getAttribute("tangent"), o = [], c = [];
    for (let A = 0; A < n.count; A++)
      o[A] = new V(), c[A] = new V();
    const l = new V(), u = new V(), f = new V(), d = new Yt(), p = new Yt(), v = new Yt(), E = new V(), g = new V();
    function m(A, S, M) {
      l.fromBufferAttribute(n, A), u.fromBufferAttribute(n, S), f.fromBufferAttribute(n, M), d.fromBufferAttribute(s, A), p.fromBufferAttribute(s, S), v.fromBufferAttribute(s, M), u.sub(l), f.sub(l), p.sub(d), v.sub(d);
      const R = 1 / (p.x * v.y - v.x * p.y);
      isFinite(R) && (E.copy(u).multiplyScalar(v.y).addScaledVector(f, -p.y).multiplyScalar(R), g.copy(f).multiplyScalar(p.x).addScaledVector(u, -v.x).multiplyScalar(R), o[A].add(E), o[S].add(E), o[M].add(E), c[A].add(g), c[S].add(g), c[M].add(g));
    }
    let b = this.groups;
    b.length === 0 && (b = [{
      start: 0,
      count: t.count
    }]);
    for (let A = 0, S = b.length; A < S; ++A) {
      const M = b[A], R = M.start, P = M.count;
      for (let N = R, U = R + P; N < U; N += 3)
        m(
          t.getX(N + 0),
          t.getX(N + 1),
          t.getX(N + 2)
        );
    }
    const T = new V(), y = new V(), h = new V(), _ = new V();
    function x(A) {
      h.fromBufferAttribute(r, A), _.copy(h);
      const S = o[A];
      T.copy(S), T.sub(h.multiplyScalar(h.dot(S))).normalize(), y.crossVectors(_, S);
      const R = y.dot(c[A]) < 0 ? -1 : 1;
      a.setXYZW(A, T.x, T.y, T.z, R);
    }
    for (let A = 0, S = b.length; A < S; ++A) {
      const M = b[A], R = M.start, P = M.count;
      for (let N = R, U = R + P; N < U; N += 3)
        x(t.getX(N + 0)), x(t.getX(N + 1)), x(t.getX(N + 2));
    }
  }
  /**
   * Computes vertex normals for the given vertex data. For indexed geometries, the method sets
   * each vertex normal to be the average of the face normals of the faces that share that vertex.
   * For non-indexed geometries, vertices are not shared, and the method sets each vertex normal
   * to be the same as the face normal.
   */
  computeVertexNormals() {
    const t = this.index, e = this.getAttribute("position");
    if (e !== void 0) {
      let n = this.getAttribute("normal");
      if (n === void 0)
        n = new an(new Float32Array(e.count * 3), 3), this.setAttribute("normal", n);
      else
        for (let d = 0, p = n.count; d < p; d++)
          n.setXYZ(d, 0, 0, 0);
      const r = new V(), s = new V(), a = new V(), o = new V(), c = new V(), l = new V(), u = new V(), f = new V();
      if (t)
        for (let d = 0, p = t.count; d < p; d += 3) {
          const v = t.getX(d + 0), E = t.getX(d + 1), g = t.getX(d + 2);
          r.fromBufferAttribute(e, v), s.fromBufferAttribute(e, E), a.fromBufferAttribute(e, g), u.subVectors(a, s), f.subVectors(r, s), u.cross(f), o.fromBufferAttribute(n, v), c.fromBufferAttribute(n, E), l.fromBufferAttribute(n, g), o.add(u), c.add(u), l.add(u), n.setXYZ(v, o.x, o.y, o.z), n.setXYZ(E, c.x, c.y, c.z), n.setXYZ(g, l.x, l.y, l.z);
        }
      else
        for (let d = 0, p = e.count; d < p; d += 3)
          r.fromBufferAttribute(e, d + 0), s.fromBufferAttribute(e, d + 1), a.fromBufferAttribute(e, d + 2), u.subVectors(a, s), f.subVectors(r, s), u.cross(f), n.setXYZ(d + 0, u.x, u.y, u.z), n.setXYZ(d + 1, u.x, u.y, u.z), n.setXYZ(d + 2, u.x, u.y, u.z);
      this.normalizeNormals(), n.needsUpdate = !0;
    }
  }
  /**
   * Ensures every normal vector in a geometry will have a magnitude of `1`. This will
   * correct lighting on the geometry surfaces.
   */
  normalizeNormals() {
    const t = this.attributes.normal;
    for (let e = 0, n = t.count; e < n; e++)
      Ae.fromBufferAttribute(t, e), Ae.normalize(), t.setXYZ(e, Ae.x, Ae.y, Ae.z);
  }
  /**
   * Return a new non-index version of this indexed geometry. If the geometry
   * is already non-indexed, the method is a NOOP.
   *
   * @return {BufferGeometry} The non-indexed version of this indexed geometry.
   */
  toNonIndexed() {
    function t(o, c) {
      const l = o.array, u = o.itemSize, f = o.normalized, d = new l.constructor(c.length * u);
      let p = 0, v = 0;
      for (let E = 0, g = c.length; E < g; E++) {
        o.isInterleavedBufferAttribute ? p = c[E] * o.data.stride + o.offset : p = c[E] * u;
        for (let m = 0; m < u; m++)
          d[v++] = l[p++];
      }
      return new an(d, u, f);
    }
    if (this.index === null)
      return console.warn("THREE.BufferGeometry.toNonIndexed(): BufferGeometry is already non-indexed."), this;
    const e = new cn(), n = this.index.array, r = this.attributes;
    for (const o in r) {
      const c = r[o], l = t(c, n);
      e.setAttribute(o, l);
    }
    const s = this.morphAttributes;
    for (const o in s) {
      const c = [], l = s[o];
      for (let u = 0, f = l.length; u < f; u++) {
        const d = l[u], p = t(d, n);
        c.push(p);
      }
      e.morphAttributes[o] = c;
    }
    e.morphTargetsRelative = this.morphTargetsRelative;
    const a = this.groups;
    for (let o = 0, c = a.length; o < c; o++) {
      const l = a[o];
      e.addGroup(l.start, l.count, l.materialIndex);
    }
    return e;
  }
  /**
   * Serializes the geometry into JSON.
   *
   * @return {Object} A JSON object representing the serialized geometry.
   */
  toJSON() {
    const t = {
      metadata: {
        version: 4.7,
        type: "BufferGeometry",
        generator: "BufferGeometry.toJSON"
      }
    };
    if (t.uuid = this.uuid, t.type = this.type, this.name !== "" && (t.name = this.name), Object.keys(this.userData).length > 0 && (t.userData = this.userData), this.parameters !== void 0) {
      const c = this.parameters;
      for (const l in c)
        c[l] !== void 0 && (t[l] = c[l]);
      return t;
    }
    t.data = { attributes: {} };
    const e = this.index;
    e !== null && (t.data.index = {
      type: e.array.constructor.name,
      array: Array.prototype.slice.call(e.array)
    });
    const n = this.attributes;
    for (const c in n) {
      const l = n[c];
      t.data.attributes[c] = l.toJSON(t.data);
    }
    const r = {};
    let s = !1;
    for (const c in this.morphAttributes) {
      const l = this.morphAttributes[c], u = [];
      for (let f = 0, d = l.length; f < d; f++) {
        const p = l[f];
        u.push(p.toJSON(t.data));
      }
      u.length > 0 && (r[c] = u, s = !0);
    }
    s && (t.data.morphAttributes = r, t.data.morphTargetsRelative = this.morphTargetsRelative);
    const a = this.groups;
    a.length > 0 && (t.data.groups = JSON.parse(JSON.stringify(a)));
    const o = this.boundingSphere;
    return o !== null && (t.data.boundingSphere = o.toJSON()), t;
  }
  /**
   * Returns a new geometry with copied values from this instance.
   *
   * @return {BufferGeometry} A clone of this instance.
   */
  clone() {
    return new this.constructor().copy(this);
  }
  /**
   * Copies the values of the given geometry to this instance.
   *
   * @param {BufferGeometry} source - The geometry to copy.
   * @return {BufferGeometry} A reference to this instance.
   */
  copy(t) {
    this.index = null, this.attributes = {}, this.morphAttributes = {}, this.groups = [], this.boundingBox = null, this.boundingSphere = null;
    const e = {};
    this.name = t.name;
    const n = t.index;
    n !== null && this.setIndex(n.clone());
    const r = t.attributes;
    for (const l in r) {
      const u = r[l];
      this.setAttribute(l, u.clone(e));
    }
    const s = t.morphAttributes;
    for (const l in s) {
      const u = [], f = s[l];
      for (let d = 0, p = f.length; d < p; d++)
        u.push(f[d].clone(e));
      this.morphAttributes[l] = u;
    }
    this.morphTargetsRelative = t.morphTargetsRelative;
    const a = t.groups;
    for (let l = 0, u = a.length; l < u; l++) {
      const f = a[l];
      this.addGroup(f.start, f.count, f.materialIndex);
    }
    const o = t.boundingBox;
    o !== null && (this.boundingBox = o.clone());
    const c = t.boundingSphere;
    return c !== null && (this.boundingSphere = c.clone()), this.drawRange.start = t.drawRange.start, this.drawRange.count = t.drawRange.count, this.userData = t.userData, this;
  }
  /**
   * Frees the GPU-related resources allocated by this instance. Call this
   * method whenever this instance is no longer used in your app.
   *
   * @fires BufferGeometry#dispose
   */
  dispose() {
    this.dispatchEvent({ type: "dispose" });
  }
}
const yc = /* @__PURE__ */ new me(), _i = /* @__PURE__ */ new vh(), vs = /* @__PURE__ */ new rs(), Sc = /* @__PURE__ */ new V(), xs = /* @__PURE__ */ new V(), Ms = /* @__PURE__ */ new V(), ys = /* @__PURE__ */ new V(), ba = /* @__PURE__ */ new V(), Ss = /* @__PURE__ */ new V(), Ec = /* @__PURE__ */ new V(), Es = /* @__PURE__ */ new V();
class ye extends Xe {
  /**
   * Constructs a new mesh.
   *
   * @param {BufferGeometry} [geometry] - The mesh geometry.
   * @param {Material|Array<Material>} [material] - The mesh material.
   */
  constructor(t = new cn(), e = new Ii()) {
    super(), this.isMesh = !0, this.type = "Mesh", this.geometry = t, this.material = e, this.morphTargetDictionary = void 0, this.morphTargetInfluences = void 0, this.count = 1, this.updateMorphTargets();
  }
  copy(t, e) {
    return super.copy(t, e), t.morphTargetInfluences !== void 0 && (this.morphTargetInfluences = t.morphTargetInfluences.slice()), t.morphTargetDictionary !== void 0 && (this.morphTargetDictionary = Object.assign({}, t.morphTargetDictionary)), this.material = Array.isArray(t.material) ? t.material.slice() : t.material, this.geometry = t.geometry, this;
  }
  /**
   * Sets the values of {@link Mesh#morphTargetDictionary} and {@link Mesh#morphTargetInfluences}
   * to make sure existing morph targets can influence this 3D object.
   */
  updateMorphTargets() {
    const e = this.geometry.morphAttributes, n = Object.keys(e);
    if (n.length > 0) {
      const r = e[n[0]];
      if (r !== void 0) {
        this.morphTargetInfluences = [], this.morphTargetDictionary = {};
        for (let s = 0, a = r.length; s < a; s++) {
          const o = r[s].name || String(s);
          this.morphTargetInfluences.push(0), this.morphTargetDictionary[o] = s;
        }
      }
    }
  }
  /**
   * Returns the local-space position of the vertex at the given index, taking into
   * account the current animation state of both morph targets and skinning.
   *
   * @param {number} index - The vertex index.
   * @param {Vector3} target - The target object that is used to store the method's result.
   * @return {Vector3} The vertex position in local space.
   */
  getVertexPosition(t, e) {
    const n = this.geometry, r = n.attributes.position, s = n.morphAttributes.position, a = n.morphTargetsRelative;
    e.fromBufferAttribute(r, t);
    const o = this.morphTargetInfluences;
    if (s && o) {
      Ss.set(0, 0, 0);
      for (let c = 0, l = s.length; c < l; c++) {
        const u = o[c], f = s[c];
        u !== 0 && (ba.fromBufferAttribute(f, t), a ? Ss.addScaledVector(ba, u) : Ss.addScaledVector(ba.sub(e), u));
      }
      e.add(Ss);
    }
    return e;
  }
  /**
   * Computes intersection points between a casted ray and this line.
   *
   * @param {Raycaster} raycaster - The raycaster.
   * @param {Array<Object>} intersects - The target array that holds the intersection points.
   */
  raycast(t, e) {
    const n = this.geometry, r = this.material, s = this.matrixWorld;
    r !== void 0 && (n.boundingSphere === null && n.computeBoundingSphere(), vs.copy(n.boundingSphere), vs.applyMatrix4(s), _i.copy(t.ray).recast(t.near), !(vs.containsPoint(_i.origin) === !1 && (_i.intersectSphere(vs, Sc) === null || _i.origin.distanceToSquared(Sc) > (t.far - t.near) ** 2)) && (yc.copy(s).invert(), _i.copy(t.ray).applyMatrix4(yc), !(n.boundingBox !== null && _i.intersectsBox(n.boundingBox) === !1) && this._computeIntersections(t, e, _i)));
  }
  _computeIntersections(t, e, n) {
    let r;
    const s = this.geometry, a = this.material, o = s.index, c = s.attributes.position, l = s.attributes.uv, u = s.attributes.uv1, f = s.attributes.normal, d = s.groups, p = s.drawRange;
    if (o !== null)
      if (Array.isArray(a))
        for (let v = 0, E = d.length; v < E; v++) {
          const g = d[v], m = a[g.materialIndex], b = Math.max(g.start, p.start), T = Math.min(o.count, Math.min(g.start + g.count, p.start + p.count));
          for (let y = b, h = T; y < h; y += 3) {
            const _ = o.getX(y), x = o.getX(y + 1), A = o.getX(y + 2);
            r = bs(this, m, t, n, l, u, f, _, x, A), r && (r.faceIndex = Math.floor(y / 3), r.face.materialIndex = g.materialIndex, e.push(r));
          }
        }
      else {
        const v = Math.max(0, p.start), E = Math.min(o.count, p.start + p.count);
        for (let g = v, m = E; g < m; g += 3) {
          const b = o.getX(g), T = o.getX(g + 1), y = o.getX(g + 2);
          r = bs(this, a, t, n, l, u, f, b, T, y), r && (r.faceIndex = Math.floor(g / 3), e.push(r));
        }
      }
    else if (c !== void 0)
      if (Array.isArray(a))
        for (let v = 0, E = d.length; v < E; v++) {
          const g = d[v], m = a[g.materialIndex], b = Math.max(g.start, p.start), T = Math.min(c.count, Math.min(g.start + g.count, p.start + p.count));
          for (let y = b, h = T; y < h; y += 3) {
            const _ = y, x = y + 1, A = y + 2;
            r = bs(this, m, t, n, l, u, f, _, x, A), r && (r.faceIndex = Math.floor(y / 3), r.face.materialIndex = g.materialIndex, e.push(r));
          }
        }
      else {
        const v = Math.max(0, p.start), E = Math.min(c.count, p.start + p.count);
        for (let g = v, m = E; g < m; g += 3) {
          const b = g, T = g + 1, y = g + 2;
          r = bs(this, a, t, n, l, u, f, b, T, y), r && (r.faceIndex = Math.floor(g / 3), e.push(r));
        }
      }
  }
}
function Rh(i, t, e, n, r, s, a, o) {
  let c;
  if (t.side === We ? c = n.intersectTriangle(a, s, r, !0, o) : c = n.intersectTriangle(r, s, a, t.side === ui, o), c === null) return null;
  Es.copy(o), Es.applyMatrix4(i.matrixWorld);
  const l = e.ray.origin.distanceTo(Es);
  return l < e.near || l > e.far ? null : {
    distance: l,
    point: Es.clone(),
    object: i
  };
}
function bs(i, t, e, n, r, s, a, o, c, l) {
  i.getVertexPosition(o, xs), i.getVertexPosition(c, Ms), i.getVertexPosition(l, ys);
  const u = Rh(i, t, e, n, xs, Ms, ys, Ec);
  if (u) {
    const f = new V();
    xn.getBarycoord(Ec, xs, Ms, ys, f), r && (u.uv = xn.getInterpolatedAttribute(r, o, c, l, f, new Yt())), s && (u.uv1 = xn.getInterpolatedAttribute(s, o, c, l, f, new Yt())), a && (u.normal = xn.getInterpolatedAttribute(a, o, c, l, f, new V()), u.normal.dot(n.direction) > 0 && u.normal.multiplyScalar(-1));
    const d = {
      a: o,
      b: c,
      c: l,
      normal: new V(),
      materialIndex: 0
    };
    xn.getNormal(xs, Ms, ys, d.normal), u.face = d, u.barycoord = f;
  }
  return u;
}
class ss extends cn {
  /**
   * Constructs a new box geometry.
   *
   * @param {number} [width=1] - The width. That is, the length of the edges parallel to the X axis.
   * @param {number} [height=1] - The height. That is, the length of the edges parallel to the Y axis.
   * @param {number} [depth=1] - The depth. That is, the length of the edges parallel to the Z axis.
   * @param {number} [widthSegments=1] - Number of segmented rectangular faces along the width of the sides.
   * @param {number} [heightSegments=1] - Number of segmented rectangular faces along the height of the sides.
   * @param {number} [depthSegments=1] - Number of segmented rectangular faces along the depth of the sides.
   */
  constructor(t = 1, e = 1, n = 1, r = 1, s = 1, a = 1) {
    super(), this.type = "BoxGeometry", this.parameters = {
      width: t,
      height: e,
      depth: n,
      widthSegments: r,
      heightSegments: s,
      depthSegments: a
    };
    const o = this;
    r = Math.floor(r), s = Math.floor(s), a = Math.floor(a);
    const c = [], l = [], u = [], f = [];
    let d = 0, p = 0;
    v("z", "y", "x", -1, -1, n, e, t, a, s, 0), v("z", "y", "x", 1, -1, n, e, -t, a, s, 1), v("x", "z", "y", 1, 1, t, n, e, r, a, 2), v("x", "z", "y", 1, -1, t, n, -e, r, a, 3), v("x", "y", "z", 1, -1, t, e, n, r, s, 4), v("x", "y", "z", -1, -1, t, e, -n, r, s, 5), this.setIndex(c), this.setAttribute("position", new Se(l, 3)), this.setAttribute("normal", new Se(u, 3)), this.setAttribute("uv", new Se(f, 2));
    function v(E, g, m, b, T, y, h, _, x, A, S) {
      const M = y / x, R = h / A, P = y / 2, N = h / 2, U = _ / 2, z = x + 1, F = A + 1;
      let Q = 0, D = 0;
      const O = new V();
      for (let G = 0; G < F; G++) {
        const Z = G * R - N;
        for (let B = 0; B < z; B++) {
          const $ = B * M - P;
          O[E] = $ * b, O[g] = Z * T, O[m] = U, l.push(O.x, O.y, O.z), O[E] = 0, O[g] = 0, O[m] = _ > 0 ? 1 : -1, u.push(O.x, O.y, O.z), f.push(B / x), f.push(1 - G / A), Q += 1;
        }
      }
      for (let G = 0; G < A; G++)
        for (let Z = 0; Z < x; Z++) {
          const B = d + Z + z * G, $ = d + Z + z * (G + 1), Y = d + (Z + 1) + z * (G + 1), ht = d + (Z + 1) + z * G;
          c.push(B, $, ht), c.push($, Y, ht), D += 6;
        }
      o.addGroup(p, D, S), p += D, d += Q;
    }
  }
  copy(t) {
    return super.copy(t), this.parameters = Object.assign({}, t.parameters), this;
  }
  /**
   * Factory method for creating an instance of this class from the given
   * JSON object.
   *
   * @param {Object} data - A JSON object representing the serialized geometry.
   * @return {BoxGeometry} A new instance.
   */
  static fromJSON(t) {
    return new ss(t.width, t.height, t.depth, t.widthSegments, t.heightSegments, t.depthSegments);
  }
}
function pr(i) {
  const t = {};
  for (const e in i) {
    t[e] = {};
    for (const n in i[e]) {
      const r = i[e][n];
      r && (r.isColor || r.isMatrix3 || r.isMatrix4 || r.isVector2 || r.isVector3 || r.isVector4 || r.isTexture || r.isQuaternion) ? r.isRenderTargetTexture ? (console.warn("UniformsUtils: Textures of render targets cannot be cloned via cloneUniforms() or mergeUniforms()."), t[e][n] = null) : t[e][n] = r.clone() : Array.isArray(r) ? t[e][n] = r.slice() : t[e][n] = r;
    }
  }
  return t;
}
function Fe(i) {
  const t = {};
  for (let e = 0; e < i.length; e++) {
    const n = pr(i[e]);
    for (const r in n)
      t[r] = n[r];
  }
  return t;
}
function Ch(i) {
  const t = [];
  for (let e = 0; e < i.length; e++)
    t.push(i[e].clone());
  return t;
}
function Ll(i) {
  const t = i.getRenderTarget();
  return t === null ? i.outputColorSpace : t.isXRRenderTarget === !0 ? t.texture.colorSpace : re.workingColorSpace;
}
const Ph = { clone: pr, merge: Fe };
var Lh = `void main() {
	gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`, Dh = `void main() {
	gl_FragColor = vec4( 1.0, 0.0, 0.0, 1.0 );
}`;
class on extends Ys {
  /**
   * Constructs a new shader material.
   *
   * @param {Object} [parameters] - An object with one or more properties
   * defining the material's appearance. Any property of the material
   * (including any property from inherited materials) can be passed
   * in here. Color values can be passed any type of value accepted
   * by {@link Color#set}.
   */
  constructor(t) {
    super(), this.isShaderMaterial = !0, this.type = "ShaderMaterial", this.defines = {}, this.uniforms = {}, this.uniformsGroups = [], this.vertexShader = Lh, this.fragmentShader = Dh, this.linewidth = 1, this.wireframe = !1, this.wireframeLinewidth = 1, this.fog = !1, this.lights = !1, this.clipping = !1, this.forceSinglePass = !0, this.extensions = {
      clipCullDistance: !1,
      // set to use vertex shader clipping
      multiDraw: !1
      // set to use vertex shader multi_draw / enable gl_DrawID
    }, this.defaultAttributeValues = {
      color: [1, 1, 1],
      uv: [0, 0],
      uv1: [0, 0]
    }, this.index0AttributeName = void 0, this.uniformsNeedUpdate = !1, this.glslVersion = null, t !== void 0 && this.setValues(t);
  }
  copy(t) {
    return super.copy(t), this.fragmentShader = t.fragmentShader, this.vertexShader = t.vertexShader, this.uniforms = pr(t.uniforms), this.uniformsGroups = Ch(t.uniformsGroups), this.defines = Object.assign({}, t.defines), this.wireframe = t.wireframe, this.wireframeLinewidth = t.wireframeLinewidth, this.fog = t.fog, this.lights = t.lights, this.clipping = t.clipping, this.extensions = Object.assign({}, t.extensions), this.glslVersion = t.glslVersion, this;
  }
  toJSON(t) {
    const e = super.toJSON(t);
    e.glslVersion = this.glslVersion, e.uniforms = {};
    for (const r in this.uniforms) {
      const a = this.uniforms[r].value;
      a && a.isTexture ? e.uniforms[r] = {
        type: "t",
        value: a.toJSON(t).uuid
      } : a && a.isColor ? e.uniforms[r] = {
        type: "c",
        value: a.getHex()
      } : a && a.isVector2 ? e.uniforms[r] = {
        type: "v2",
        value: a.toArray()
      } : a && a.isVector3 ? e.uniforms[r] = {
        type: "v3",
        value: a.toArray()
      } : a && a.isVector4 ? e.uniforms[r] = {
        type: "v4",
        value: a.toArray()
      } : a && a.isMatrix3 ? e.uniforms[r] = {
        type: "m3",
        value: a.toArray()
      } : a && a.isMatrix4 ? e.uniforms[r] = {
        type: "m4",
        value: a.toArray()
      } : e.uniforms[r] = {
        value: a
      };
    }
    Object.keys(this.defines).length > 0 && (e.defines = this.defines), e.vertexShader = this.vertexShader, e.fragmentShader = this.fragmentShader, e.lights = this.lights, e.clipping = this.clipping;
    const n = {};
    for (const r in this.extensions)
      this.extensions[r] === !0 && (n[r] = !0);
    return Object.keys(n).length > 0 && (e.extensions = n), e;
  }
}
class Dl extends Xe {
  /**
   * Constructs a new camera.
   */
  constructor() {
    super(), this.isCamera = !0, this.type = "Camera", this.matrixWorldInverse = new me(), this.projectionMatrix = new me(), this.projectionMatrixInverse = new me(), this.coordinateSystem = An, this._reversedDepth = !1;
  }
  /**
   * The flag that indicates whether the camera uses a reversed depth buffer.
   *
   * @type {boolean}
   * @default false
   */
  get reversedDepth() {
    return this._reversedDepth;
  }
  copy(t, e) {
    return super.copy(t, e), this.matrixWorldInverse.copy(t.matrixWorldInverse), this.projectionMatrix.copy(t.projectionMatrix), this.projectionMatrixInverse.copy(t.projectionMatrixInverse), this.coordinateSystem = t.coordinateSystem, this;
  }
  /**
   * Returns a vector representing the ("look") direction of the 3D object in world space.
   *
   * This method is overwritten since cameras have a different forward vector compared to other
   * 3D objects. A camera looks down its local, negative z-axis by default.
   *
   * @param {Vector3} target - The target vector the result is stored to.
   * @return {Vector3} The 3D object's direction in world space.
   */
  getWorldDirection(t) {
    return super.getWorldDirection(t).negate();
  }
  updateMatrixWorld(t) {
    super.updateMatrixWorld(t), this.matrixWorldInverse.copy(this.matrixWorld).invert();
  }
  updateWorldMatrix(t, e) {
    super.updateWorldMatrix(t, e), this.matrixWorldInverse.copy(this.matrixWorld).invert();
  }
  clone() {
    return new this.constructor().copy(this);
  }
}
const ti = /* @__PURE__ */ new V(), bc = /* @__PURE__ */ new Yt(), Tc = /* @__PURE__ */ new Yt();
class rn extends Dl {
  /**
   * Constructs a new perspective camera.
   *
   * @param {number} [fov=50] - The vertical field of view.
   * @param {number} [aspect=1] - The aspect ratio.
   * @param {number} [near=0.1] - The camera's near plane.
   * @param {number} [far=2000] - The camera's far plane.
   */
  constructor(t = 50, e = 1, n = 0.1, r = 2e3) {
    super(), this.isPerspectiveCamera = !0, this.type = "PerspectiveCamera", this.fov = t, this.zoom = 1, this.near = n, this.far = r, this.focus = 10, this.aspect = e, this.view = null, this.filmGauge = 35, this.filmOffset = 0, this.updateProjectionMatrix();
  }
  copy(t, e) {
    return super.copy(t, e), this.fov = t.fov, this.zoom = t.zoom, this.near = t.near, this.far = t.far, this.focus = t.focus, this.aspect = t.aspect, this.view = t.view === null ? null : Object.assign({}, t.view), this.filmGauge = t.filmGauge, this.filmOffset = t.filmOffset, this;
  }
  /**
   * Sets the FOV by focal length in respect to the current {@link PerspectiveCamera#filmGauge}.
   *
   * The default film gauge is 35, so that the focal length can be specified for
   * a 35mm (full frame) camera.
   *
   * @param {number} focalLength - Values for focal length and film gauge must have the same unit.
   */
  setFocalLength(t) {
    const e = 0.5 * this.getFilmHeight() / t;
    this.fov = wo * 2 * Math.atan(e), this.updateProjectionMatrix();
  }
  /**
   * Returns the focal length from the current {@link PerspectiveCamera#fov} and
   * {@link PerspectiveCamera#filmGauge}.
   *
   * @return {number} The computed focal length.
   */
  getFocalLength() {
    const t = Math.tan(ia * 0.5 * this.fov);
    return 0.5 * this.getFilmHeight() / t;
  }
  /**
   * Returns the current vertical field of view angle in degrees considering {@link PerspectiveCamera#zoom}.
   *
   * @return {number} The effective FOV.
   */
  getEffectiveFOV() {
    return wo * 2 * Math.atan(
      Math.tan(ia * 0.5 * this.fov) / this.zoom
    );
  }
  /**
   * Returns the width of the image on the film. If {@link PerspectiveCamera#aspect} is greater than or
   * equal to one (landscape format), the result equals {@link PerspectiveCamera#filmGauge}.
   *
   * @return {number} The film width.
   */
  getFilmWidth() {
    return this.filmGauge * Math.min(this.aspect, 1);
  }
  /**
   * Returns the height of the image on the film. If {@link PerspectiveCamera#aspect} is greater than or
   * equal to one (landscape format), the result equals {@link PerspectiveCamera#filmGauge}.
   *
   * @return {number} The film width.
   */
  getFilmHeight() {
    return this.filmGauge / Math.max(this.aspect, 1);
  }
  /**
   * Computes the 2D bounds of the camera's viewable rectangle at a given distance along the viewing direction.
   * Sets `minTarget` and `maxTarget` to the coordinates of the lower-left and upper-right corners of the view rectangle.
   *
   * @param {number} distance - The viewing distance.
   * @param {Vector2} minTarget - The lower-left corner of the view rectangle is written into this vector.
   * @param {Vector2} maxTarget - The upper-right corner of the view rectangle is written into this vector.
   */
  getViewBounds(t, e, n) {
    ti.set(-1, -1, 0.5).applyMatrix4(this.projectionMatrixInverse), e.set(ti.x, ti.y).multiplyScalar(-t / ti.z), ti.set(1, 1, 0.5).applyMatrix4(this.projectionMatrixInverse), n.set(ti.x, ti.y).multiplyScalar(-t / ti.z);
  }
  /**
   * Computes the width and height of the camera's viewable rectangle at a given distance along the viewing direction.
   *
   * @param {number} distance - The viewing distance.
   * @param {Vector2} target - The target vector that is used to store result where x is width and y is height.
   * @returns {Vector2} The view size.
   */
  getViewSize(t, e) {
    return this.getViewBounds(t, bc, Tc), e.subVectors(Tc, bc);
  }
  /**
   * Sets an offset in a larger frustum. This is useful for multi-window or
   * multi-monitor/multi-machine setups.
   *
   * For example, if you have 3x2 monitors and each monitor is 1920x1080 and
   * the monitors are in grid like this
   *```
   *   +---+---+---+
   *   | A | B | C |
   *   +---+---+---+
   *   | D | E | F |
   *   +---+---+---+
   *```
   * then for each monitor you would call it like this:
   *```js
   * const w = 1920;
   * const h = 1080;
   * const fullWidth = w * 3;
   * const fullHeight = h * 2;
   *
   * // --A--
   * camera.setViewOffset( fullWidth, fullHeight, w * 0, h * 0, w, h );
   * // --B--
   * camera.setViewOffset( fullWidth, fullHeight, w * 1, h * 0, w, h );
   * // --C--
   * camera.setViewOffset( fullWidth, fullHeight, w * 2, h * 0, w, h );
   * // --D--
   * camera.setViewOffset( fullWidth, fullHeight, w * 0, h * 1, w, h );
   * // --E--
   * camera.setViewOffset( fullWidth, fullHeight, w * 1, h * 1, w, h );
   * // --F--
   * camera.setViewOffset( fullWidth, fullHeight, w * 2, h * 1, w, h );
   * ```
   *
   * Note there is no reason monitors have to be the same size or in a grid.
   *
   * @param {number} fullWidth - The full width of multiview setup.
   * @param {number} fullHeight - The full height of multiview setup.
   * @param {number} x - The horizontal offset of the subcamera.
   * @param {number} y - The vertical offset of the subcamera.
   * @param {number} width - The width of subcamera.
   * @param {number} height - The height of subcamera.
   */
  setViewOffset(t, e, n, r, s, a) {
    this.aspect = t / e, this.view === null && (this.view = {
      enabled: !0,
      fullWidth: 1,
      fullHeight: 1,
      offsetX: 0,
      offsetY: 0,
      width: 1,
      height: 1
    }), this.view.enabled = !0, this.view.fullWidth = t, this.view.fullHeight = e, this.view.offsetX = n, this.view.offsetY = r, this.view.width = s, this.view.height = a, this.updateProjectionMatrix();
  }
  /**
   * Removes the view offset from the projection matrix.
   */
  clearViewOffset() {
    this.view !== null && (this.view.enabled = !1), this.updateProjectionMatrix();
  }
  /**
   * Updates the camera's projection matrix. Must be called after any change of
   * camera properties.
   */
  updateProjectionMatrix() {
    const t = this.near;
    let e = t * Math.tan(ia * 0.5 * this.fov) / this.zoom, n = 2 * e, r = this.aspect * n, s = -0.5 * r;
    const a = this.view;
    if (this.view !== null && this.view.enabled) {
      const c = a.fullWidth, l = a.fullHeight;
      s += a.offsetX * r / c, e -= a.offsetY * n / l, r *= a.width / c, n *= a.height / l;
    }
    const o = this.filmOffset;
    o !== 0 && (s += t * o / this.getFilmWidth()), this.projectionMatrix.makePerspective(s, s + r, e, e - n, t, this.far, this.coordinateSystem, this.reversedDepth), this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
  }
  toJSON(t) {
    const e = super.toJSON(t);
    return e.object.fov = this.fov, e.object.zoom = this.zoom, e.object.near = this.near, e.object.far = this.far, e.object.focus = this.focus, e.object.aspect = this.aspect, this.view !== null && (e.object.view = Object.assign({}, this.view)), e.object.filmGauge = this.filmGauge, e.object.filmOffset = this.filmOffset, e;
  }
}
const ji = -90, tr = 1;
class Ih extends Xe {
  /**
   * Constructs a new cube camera.
   *
   * @param {number} near - The camera's near plane.
   * @param {number} far - The camera's far plane.
   * @param {WebGLCubeRenderTarget} renderTarget - The cube render target.
   */
  constructor(t, e, n) {
    super(), this.type = "CubeCamera", this.renderTarget = n, this.coordinateSystem = null, this.activeMipmapLevel = 0;
    const r = new rn(ji, tr, t, e);
    r.layers = this.layers, this.add(r);
    const s = new rn(ji, tr, t, e);
    s.layers = this.layers, this.add(s);
    const a = new rn(ji, tr, t, e);
    a.layers = this.layers, this.add(a);
    const o = new rn(ji, tr, t, e);
    o.layers = this.layers, this.add(o);
    const c = new rn(ji, tr, t, e);
    c.layers = this.layers, this.add(c);
    const l = new rn(ji, tr, t, e);
    l.layers = this.layers, this.add(l);
  }
  /**
   * Must be called when the coordinate system of the cube camera is changed.
   */
  updateCoordinateSystem() {
    const t = this.coordinateSystem, e = this.children.concat(), [n, r, s, a, o, c] = e;
    for (const l of e) this.remove(l);
    if (t === An)
      n.up.set(0, 1, 0), n.lookAt(1, 0, 0), r.up.set(0, 1, 0), r.lookAt(-1, 0, 0), s.up.set(0, 0, -1), s.lookAt(0, 1, 0), a.up.set(0, 0, 1), a.lookAt(0, -1, 0), o.up.set(0, 1, 0), o.lookAt(0, 0, 1), c.up.set(0, 1, 0), c.lookAt(0, 0, -1);
    else if (t === Gs)
      n.up.set(0, -1, 0), n.lookAt(-1, 0, 0), r.up.set(0, -1, 0), r.lookAt(1, 0, 0), s.up.set(0, 0, 1), s.lookAt(0, 1, 0), a.up.set(0, 0, -1), a.lookAt(0, -1, 0), o.up.set(0, -1, 0), o.lookAt(0, 0, 1), c.up.set(0, -1, 0), c.lookAt(0, 0, -1);
    else
      throw new Error("THREE.CubeCamera.updateCoordinateSystem(): Invalid coordinate system: " + t);
    for (const l of e)
      this.add(l), l.updateMatrixWorld();
  }
  /**
   * Calling this method will render the given scene with the given renderer
   * into the cube render target of the camera.
   *
   * @param {(Renderer|WebGLRenderer)} renderer - The renderer.
   * @param {Scene} scene - The scene to render.
   */
  update(t, e) {
    this.parent === null && this.updateMatrixWorld();
    const { renderTarget: n, activeMipmapLevel: r } = this;
    this.coordinateSystem !== t.coordinateSystem && (this.coordinateSystem = t.coordinateSystem, this.updateCoordinateSystem());
    const [s, a, o, c, l, u] = this.children, f = t.getRenderTarget(), d = t.getActiveCubeFace(), p = t.getActiveMipmapLevel(), v = t.xr.enabled;
    t.xr.enabled = !1;
    const E = n.texture.generateMipmaps;
    n.texture.generateMipmaps = !1, t.setRenderTarget(n, 0, r), t.render(e, s), t.setRenderTarget(n, 1, r), t.render(e, a), t.setRenderTarget(n, 2, r), t.render(e, o), t.setRenderTarget(n, 3, r), t.render(e, c), t.setRenderTarget(n, 4, r), t.render(e, l), n.texture.generateMipmaps = E, t.setRenderTarget(n, 5, r), t.render(e, u), t.setRenderTarget(f, d, p), t.xr.enabled = v, n.texture.needsPMREMUpdate = !0;
  }
}
class Il extends Ue {
  /**
   * Constructs a new cube texture.
   *
   * @param {Array<Image>} [images=[]] - An array holding a image for each side of a cube.
   * @param {number} [mapping=CubeReflectionMapping] - The texture mapping.
   * @param {number} [wrapS=ClampToEdgeWrapping] - The wrapS value.
   * @param {number} [wrapT=ClampToEdgeWrapping] - The wrapT value.
   * @param {number} [magFilter=LinearFilter] - The mag filter value.
   * @param {number} [minFilter=LinearMipmapLinearFilter] - The min filter value.
   * @param {number} [format=RGBAFormat] - The texture format.
   * @param {number} [type=UnsignedByteType] - The texture type.
   * @param {number} [anisotropy=Texture.DEFAULT_ANISOTROPY] - The anisotropy value.
   * @param {string} [colorSpace=NoColorSpace] - The color space value.
   */
  constructor(t = [], e = hr, n, r, s, a, o, c, l, u) {
    super(t, e, n, r, s, a, o, c, l, u), this.isCubeTexture = !0, this.flipY = !1;
  }
  /**
   * Alias for {@link CubeTexture#image}.
   *
   * @type {Array<Image>}
   */
  get images() {
    return this.image;
  }
  set images(t) {
    this.image = t;
  }
}
class Uh extends Di {
  /**
   * Constructs a new cube render target.
   *
   * @param {number} [size=1] - The size of the render target.
   * @param {RenderTarget~Options} [options] - The configuration object.
   */
  constructor(t = 1, e = {}) {
    super(t, t, e), this.isWebGLCubeRenderTarget = !0;
    const n = { width: t, height: t, depth: 1 }, r = [n, n, n, n, n, n];
    this.texture = new Il(r), this._setTextureOptions(e), this.texture.isRenderTargetTexture = !0;
  }
  /**
   * Converts the given equirectangular texture to a cube map.
   *
   * @param {WebGLRenderer} renderer - The renderer.
   * @param {Texture} texture - The equirectangular texture.
   * @return {WebGLCubeRenderTarget} A reference to this cube render target.
   */
  fromEquirectangularTexture(t, e) {
    this.texture.type = e.type, this.texture.colorSpace = e.colorSpace, this.texture.generateMipmaps = e.generateMipmaps, this.texture.minFilter = e.minFilter, this.texture.magFilter = e.magFilter;
    const n = {
      uniforms: {
        tEquirect: { value: null }
      },
      vertexShader: (
        /* glsl */
        `

				varying vec3 vWorldDirection;

				vec3 transformDirection( in vec3 dir, in mat4 matrix ) {

					return normalize( ( matrix * vec4( dir, 0.0 ) ).xyz );

				}

				void main() {

					vWorldDirection = transformDirection( position, modelMatrix );

					#include <begin_vertex>
					#include <project_vertex>

				}
			`
      ),
      fragmentShader: (
        /* glsl */
        `

				uniform sampler2D tEquirect;

				varying vec3 vWorldDirection;

				#include <common>

				void main() {

					vec3 direction = normalize( vWorldDirection );

					vec2 sampleUV = equirectUv( direction );

					gl_FragColor = texture2D( tEquirect, sampleUV );

				}
			`
      )
    }, r = new ss(5, 5, 5), s = new on({
      name: "CubemapFromEquirect",
      uniforms: pr(n.uniforms),
      vertexShader: n.vertexShader,
      fragmentShader: n.fragmentShader,
      side: We,
      blending: ci
    });
    s.uniforms.tEquirect.value = e;
    const a = new ye(r, s), o = e.minFilter;
    return e.minFilter === Ri && (e.minFilter = bn), new Ih(1, 10, this).update(t, a), e.minFilter = o, a.geometry.dispose(), a.material.dispose(), this;
  }
  /**
   * Clears this cube render target.
   *
   * @param {WebGLRenderer} renderer - The renderer.
   * @param {boolean} [color=true] - Whether the color buffer should be cleared or not.
   * @param {boolean} [depth=true] - Whether the depth buffer should be cleared or not.
   * @param {boolean} [stencil=true] - Whether the stencil buffer should be cleared or not.
   */
  clear(t, e = !0, n = !0, r = !0) {
    const s = t.getRenderTarget();
    for (let a = 0; a < 6; a++)
      t.setRenderTarget(this, a), t.clear(e, n, r);
    t.setRenderTarget(s);
  }
}
class Ci extends Xe {
  constructor() {
    super(), this.isGroup = !0, this.type = "Group";
  }
}
const Nh = { type: "move" };
class Ta {
  /**
   * Constructs a new XR controller.
   */
  constructor() {
    this._targetRay = null, this._grip = null, this._hand = null;
  }
  /**
   * Returns a group representing the hand space of the XR controller.
   *
   * @return {Group} A group representing the hand space of the XR controller.
   */
  getHandSpace() {
    return this._hand === null && (this._hand = new Ci(), this._hand.matrixAutoUpdate = !1, this._hand.visible = !1, this._hand.joints = {}, this._hand.inputState = { pinching: !1 }), this._hand;
  }
  /**
   * Returns a group representing the target ray space of the XR controller.
   *
   * @return {Group} A group representing the target ray space of the XR controller.
   */
  getTargetRaySpace() {
    return this._targetRay === null && (this._targetRay = new Ci(), this._targetRay.matrixAutoUpdate = !1, this._targetRay.visible = !1, this._targetRay.hasLinearVelocity = !1, this._targetRay.linearVelocity = new V(), this._targetRay.hasAngularVelocity = !1, this._targetRay.angularVelocity = new V()), this._targetRay;
  }
  /**
   * Returns a group representing the grip space of the XR controller.
   *
   * @return {Group} A group representing the grip space of the XR controller.
   */
  getGripSpace() {
    return this._grip === null && (this._grip = new Ci(), this._grip.matrixAutoUpdate = !1, this._grip.visible = !1, this._grip.hasLinearVelocity = !1, this._grip.linearVelocity = new V(), this._grip.hasAngularVelocity = !1, this._grip.angularVelocity = new V()), this._grip;
  }
  /**
   * Dispatches the given event to the groups representing
   * the different coordinate spaces of the XR controller.
   *
   * @param {Object} event - The event to dispatch.
   * @return {WebXRController} A reference to this instance.
   */
  dispatchEvent(t) {
    return this._targetRay !== null && this._targetRay.dispatchEvent(t), this._grip !== null && this._grip.dispatchEvent(t), this._hand !== null && this._hand.dispatchEvent(t), this;
  }
  /**
   * Connects the controller with the given XR input source.
   *
   * @param {XRInputSource} inputSource - The input source.
   * @return {WebXRController} A reference to this instance.
   */
  connect(t) {
    if (t && t.hand) {
      const e = this._hand;
      if (e)
        for (const n of t.hand.values())
          this._getHandJoint(e, n);
    }
    return this.dispatchEvent({ type: "connected", data: t }), this;
  }
  /**
   * Disconnects the controller from the given XR input source.
   *
   * @param {XRInputSource} inputSource - The input source.
   * @return {WebXRController} A reference to this instance.
   */
  disconnect(t) {
    return this.dispatchEvent({ type: "disconnected", data: t }), this._targetRay !== null && (this._targetRay.visible = !1), this._grip !== null && (this._grip.visible = !1), this._hand !== null && (this._hand.visible = !1), this;
  }
  /**
   * Updates the controller with the given input source, XR frame and reference space.
   * This updates the transformations of the groups that represent the different
   * coordinate systems of the controller.
   *
   * @param {XRInputSource} inputSource - The input source.
   * @param {XRFrame} frame - The XR frame.
   * @param {XRReferenceSpace} referenceSpace - The reference space.
   * @return {WebXRController} A reference to this instance.
   */
  update(t, e, n) {
    let r = null, s = null, a = null;
    const o = this._targetRay, c = this._grip, l = this._hand;
    if (t && e.session.visibilityState !== "visible-blurred") {
      if (l && t.hand) {
        a = !0;
        for (const E of t.hand.values()) {
          const g = e.getJointPose(E, n), m = this._getHandJoint(l, E);
          g !== null && (m.matrix.fromArray(g.transform.matrix), m.matrix.decompose(m.position, m.rotation, m.scale), m.matrixWorldNeedsUpdate = !0, m.jointRadius = g.radius), m.visible = g !== null;
        }
        const u = l.joints["index-finger-tip"], f = l.joints["thumb-tip"], d = u.position.distanceTo(f.position), p = 0.02, v = 5e-3;
        l.inputState.pinching && d > p + v ? (l.inputState.pinching = !1, this.dispatchEvent({
          type: "pinchend",
          handedness: t.handedness,
          target: this
        })) : !l.inputState.pinching && d <= p - v && (l.inputState.pinching = !0, this.dispatchEvent({
          type: "pinchstart",
          handedness: t.handedness,
          target: this
        }));
      } else
        c !== null && t.gripSpace && (s = e.getPose(t.gripSpace, n), s !== null && (c.matrix.fromArray(s.transform.matrix), c.matrix.decompose(c.position, c.rotation, c.scale), c.matrixWorldNeedsUpdate = !0, s.linearVelocity ? (c.hasLinearVelocity = !0, c.linearVelocity.copy(s.linearVelocity)) : c.hasLinearVelocity = !1, s.angularVelocity ? (c.hasAngularVelocity = !0, c.angularVelocity.copy(s.angularVelocity)) : c.hasAngularVelocity = !1));
      o !== null && (r = e.getPose(t.targetRaySpace, n), r === null && s !== null && (r = s), r !== null && (o.matrix.fromArray(r.transform.matrix), o.matrix.decompose(o.position, o.rotation, o.scale), o.matrixWorldNeedsUpdate = !0, r.linearVelocity ? (o.hasLinearVelocity = !0, o.linearVelocity.copy(r.linearVelocity)) : o.hasLinearVelocity = !1, r.angularVelocity ? (o.hasAngularVelocity = !0, o.angularVelocity.copy(r.angularVelocity)) : o.hasAngularVelocity = !1, this.dispatchEvent(Nh)));
    }
    return o !== null && (o.visible = r !== null), c !== null && (c.visible = s !== null), l !== null && (l.visible = a !== null), this;
  }
  /**
   * Returns a group representing the hand joint for the given input joint.
   *
   * @private
   * @param {Group} hand - The group representing the hand space.
   * @param {XRJointSpace} inputjoint - The hand joint data.
   * @return {Group} A group representing the hand joint for the given input joint.
   */
  _getHandJoint(t, e) {
    if (t.joints[e.jointName] === void 0) {
      const n = new Ci();
      n.matrixAutoUpdate = !1, n.visible = !1, t.joints[e.jointName] = n, t.add(n);
    }
    return t.joints[e.jointName];
  }
}
class Fh extends Xe {
  /**
   * Constructs a new scene.
   */
  constructor() {
    super(), this.isScene = !0, this.type = "Scene", this.background = null, this.environment = null, this.fog = null, this.backgroundBlurriness = 0, this.backgroundIntensity = 1, this.backgroundRotation = new Wn(), this.environmentIntensity = 1, this.environmentRotation = new Wn(), this.overrideMaterial = null, typeof __THREE_DEVTOOLS__ < "u" && __THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("observe", { detail: this }));
  }
  copy(t, e) {
    return super.copy(t, e), t.background !== null && (this.background = t.background.clone()), t.environment !== null && (this.environment = t.environment.clone()), t.fog !== null && (this.fog = t.fog.clone()), this.backgroundBlurriness = t.backgroundBlurriness, this.backgroundIntensity = t.backgroundIntensity, this.backgroundRotation.copy(t.backgroundRotation), this.environmentIntensity = t.environmentIntensity, this.environmentRotation.copy(t.environmentRotation), t.overrideMaterial !== null && (this.overrideMaterial = t.overrideMaterial.clone()), this.matrixAutoUpdate = t.matrixAutoUpdate, this;
  }
  toJSON(t) {
    const e = super.toJSON(t);
    return this.fog !== null && (e.object.fog = this.fog.toJSON()), this.backgroundBlurriness > 0 && (e.object.backgroundBlurriness = this.backgroundBlurriness), this.backgroundIntensity !== 1 && (e.object.backgroundIntensity = this.backgroundIntensity), e.object.backgroundRotation = this.backgroundRotation.toArray(), this.environmentIntensity !== 1 && (e.object.environmentIntensity = this.environmentIntensity), e.object.environmentRotation = this.environmentRotation.toArray(), e;
  }
}
class Oh extends Ue {
  /**
   * Constructs a new data texture.
   *
   * @param {?TypedArray} [data=null] - The buffer data.
   * @param {number} [width=1] - The width of the texture.
   * @param {number} [height=1] - The height of the texture.
   * @param {number} [format=RGBAFormat] - The texture format.
   * @param {number} [type=UnsignedByteType] - The texture type.
   * @param {number} [mapping=Texture.DEFAULT_MAPPING] - The texture mapping.
   * @param {number} [wrapS=ClampToEdgeWrapping] - The wrapS value.
   * @param {number} [wrapT=ClampToEdgeWrapping] - The wrapT value.
   * @param {number} [magFilter=NearestFilter] - The mag filter value.
   * @param {number} [minFilter=NearestFilter] - The min filter value.
   * @param {number} [anisotropy=Texture.DEFAULT_ANISOTROPY] - The anisotropy value.
   * @param {string} [colorSpace=NoColorSpace] - The color space.
   */
  constructor(t = null, e = 1, n = 1, r, s, a, o, c, l = Ze, u = Ze, f, d) {
    super(null, a, o, c, l, u, r, s, f, d), this.isDataTexture = !0, this.image = { data: t, width: e, height: n }, this.generateMipmaps = !1, this.flipY = !1, this.unpackAlignment = 1;
  }
}
class Ac extends an {
  /**
   * Constructs a new instanced buffer attribute.
   *
   * @param {TypedArray} array - The array holding the attribute data.
   * @param {number} itemSize - The item size.
   * @param {boolean} [normalized=false] - Whether the data are normalized or not.
   * @param {number} [meshPerAttribute=1] - How often a value of this buffer attribute should be repeated.
   */
  constructor(t, e, n, r = 1) {
    super(t, e, n), this.isInstancedBufferAttribute = !0, this.meshPerAttribute = r;
  }
  copy(t) {
    return super.copy(t), this.meshPerAttribute = t.meshPerAttribute, this;
  }
  toJSON() {
    const t = super.toJSON();
    return t.meshPerAttribute = this.meshPerAttribute, t.isInstancedBufferAttribute = !0, t;
  }
}
const er = /* @__PURE__ */ new me(), wc = /* @__PURE__ */ new me(), Ts = [], Rc = /* @__PURE__ */ new Fi(), Bh = /* @__PURE__ */ new me(), Dr = /* @__PURE__ */ new ye(), Ir = /* @__PURE__ */ new rs();
class zh extends ye {
  /**
   * Constructs a new instanced mesh.
   *
   * @param {BufferGeometry} [geometry] - The mesh geometry.
   * @param {Material|Array<Material>} [material] - The mesh material.
   * @param {number} count - The number of instances.
   */
  constructor(t, e, n) {
    super(t, e), this.isInstancedMesh = !0, this.instanceMatrix = new Ac(new Float32Array(n * 16), 16), this.instanceColor = null, this.morphTexture = null, this.count = n, this.boundingBox = null, this.boundingSphere = null;
    for (let r = 0; r < n; r++)
      this.setMatrixAt(r, Bh);
  }
  /**
   * Computes the bounding box of the instanced mesh, and updates {@link InstancedMesh#boundingBox}.
   * The bounding box is not automatically computed by the engine; this method must be called by your app.
   * You may need to recompute the bounding box if an instance is transformed via {@link InstancedMesh#setMatrixAt}.
   */
  computeBoundingBox() {
    const t = this.geometry, e = this.count;
    this.boundingBox === null && (this.boundingBox = new Fi()), t.boundingBox === null && t.computeBoundingBox(), this.boundingBox.makeEmpty();
    for (let n = 0; n < e; n++)
      this.getMatrixAt(n, er), Rc.copy(t.boundingBox).applyMatrix4(er), this.boundingBox.union(Rc);
  }
  /**
   * Computes the bounding sphere of the instanced mesh, and updates {@link InstancedMesh#boundingSphere}
   * The engine automatically computes the bounding sphere when it is needed, e.g., for ray casting or view frustum culling.
   * You may need to recompute the bounding sphere if an instance is transformed via {@link InstancedMesh#setMatrixAt}.
   */
  computeBoundingSphere() {
    const t = this.geometry, e = this.count;
    this.boundingSphere === null && (this.boundingSphere = new rs()), t.boundingSphere === null && t.computeBoundingSphere(), this.boundingSphere.makeEmpty();
    for (let n = 0; n < e; n++)
      this.getMatrixAt(n, er), Ir.copy(t.boundingSphere).applyMatrix4(er), this.boundingSphere.union(Ir);
  }
  copy(t, e) {
    return super.copy(t, e), this.instanceMatrix.copy(t.instanceMatrix), t.morphTexture !== null && (this.morphTexture = t.morphTexture.clone()), t.instanceColor !== null && (this.instanceColor = t.instanceColor.clone()), this.count = t.count, t.boundingBox !== null && (this.boundingBox = t.boundingBox.clone()), t.boundingSphere !== null && (this.boundingSphere = t.boundingSphere.clone()), this;
  }
  /**
   * Gets the color of the defined instance.
   *
   * @param {number} index - The instance index.
   * @param {Color} color - The target object that is used to store the method's result.
   */
  getColorAt(t, e) {
    e.fromArray(this.instanceColor.array, t * 3);
  }
  /**
   * Gets the local transformation matrix of the defined instance.
   *
   * @param {number} index - The instance index.
   * @param {Matrix4} matrix - The target object that is used to store the method's result.
   */
  getMatrixAt(t, e) {
    e.fromArray(this.instanceMatrix.array, t * 16);
  }
  /**
   * Gets the morph target weights of the defined instance.
   *
   * @param {number} index - The instance index.
   * @param {Mesh} object - The target object that is used to store the method's result.
   */
  getMorphAt(t, e) {
    const n = e.morphTargetInfluences, r = this.morphTexture.source.data.data, s = n.length + 1, a = t * s + 1;
    for (let o = 0; o < n.length; o++)
      n[o] = r[a + o];
  }
  raycast(t, e) {
    const n = this.matrixWorld, r = this.count;
    if (Dr.geometry = this.geometry, Dr.material = this.material, Dr.material !== void 0 && (this.boundingSphere === null && this.computeBoundingSphere(), Ir.copy(this.boundingSphere), Ir.applyMatrix4(n), t.ray.intersectsSphere(Ir) !== !1))
      for (let s = 0; s < r; s++) {
        this.getMatrixAt(s, er), wc.multiplyMatrices(n, er), Dr.matrixWorld = wc, Dr.raycast(t, Ts);
        for (let a = 0, o = Ts.length; a < o; a++) {
          const c = Ts[a];
          c.instanceId = s, c.object = this, e.push(c);
        }
        Ts.length = 0;
      }
  }
  /**
   * Sets the given color to the defined instance. Make sure you set the `needsUpdate` flag of
   * {@link InstancedMesh#instanceColor} to `true` after updating all the colors.
   *
   * @param {number} index - The instance index.
   * @param {Color} color - The instance color.
   */
  setColorAt(t, e) {
    this.instanceColor === null && (this.instanceColor = new Ac(new Float32Array(this.instanceMatrix.count * 3).fill(1), 3)), e.toArray(this.instanceColor.array, t * 3);
  }
  /**
   * Sets the given local transformation matrix to the defined instance. Make sure you set the `needsUpdate` flag of
   * {@link InstancedMesh#instanceMatrix} to `true` after updating all the colors.
   *
   * @param {number} index - The instance index.
   * @param {Matrix4} matrix - The local transformation.
   */
  setMatrixAt(t, e) {
    e.toArray(this.instanceMatrix.array, t * 16);
  }
  /**
   * Sets the morph target weights to the defined instance. Make sure you set the `needsUpdate` flag of
   * {@link InstancedMesh#morphTexture} to `true` after updating all the influences.
   *
   * @param {number} index - The instance index.
   * @param {Mesh} object -  A mesh which `morphTargetInfluences` property containing the morph target weights
   * of a single instance.
   */
  setMorphAt(t, e) {
    const n = e.morphTargetInfluences, r = n.length + 1;
    this.morphTexture === null && (this.morphTexture = new Oh(new Float32Array(r * this.count), r, this.count, ko, Tn));
    const s = this.morphTexture.source.data.data;
    let a = 0;
    for (let l = 0; l < n.length; l++)
      a += n[l];
    const o = this.geometry.morphTargetsRelative ? 1 : 1 - a, c = r * t;
    s[c] = o, s.set(n, c + 1);
  }
  updateMorphTargets() {
  }
  /**
   * Frees the GPU-related resources allocated by this instance. Call this
   * method whenever this instance is no longer used in your app.
   */
  dispose() {
    this.dispatchEvent({ type: "dispose" }), this.morphTexture !== null && (this.morphTexture.dispose(), this.morphTexture = null);
  }
}
const Aa = /* @__PURE__ */ new V(), kh = /* @__PURE__ */ new V(), Hh = /* @__PURE__ */ new Zt();
class Si {
  /**
   * Constructs a new plane.
   *
   * @param {Vector3} [normal=(1,0,0)] - A unit length vector defining the normal of the plane.
   * @param {number} [constant=0] - The signed distance from the origin to the plane.
   */
  constructor(t = new V(1, 0, 0), e = 0) {
    this.isPlane = !0, this.normal = t, this.constant = e;
  }
  /**
   * Sets the plane components by copying the given values.
   *
   * @param {Vector3} normal - The normal.
   * @param {number} constant - The constant.
   * @return {Plane} A reference to this plane.
   */
  set(t, e) {
    return this.normal.copy(t), this.constant = e, this;
  }
  /**
   * Sets the plane components by defining `x`, `y`, `z` as the
   * plane normal and `w` as the constant.
   *
   * @param {number} x - The value for the normal's x component.
   * @param {number} y - The value for the normal's y component.
   * @param {number} z - The value for the normal's z component.
   * @param {number} w - The constant value.
   * @return {Plane} A reference to this plane.
   */
  setComponents(t, e, n, r) {
    return this.normal.set(t, e, n), this.constant = r, this;
  }
  /**
   * Sets the plane from the given normal and coplanar point (that is a point
   * that lies onto the plane).
   *
   * @param {Vector3} normal - The normal.
   * @param {Vector3} point - A coplanar point.
   * @return {Plane} A reference to this plane.
   */
  setFromNormalAndCoplanarPoint(t, e) {
    return this.normal.copy(t), this.constant = -e.dot(this.normal), this;
  }
  /**
   * Sets the plane from three coplanar points. The winding order is
   * assumed to be counter-clockwise, and determines the direction of
   * the plane normal.
   *
   * @param {Vector3} a - The first coplanar point.
   * @param {Vector3} b - The second coplanar point.
   * @param {Vector3} c - The third coplanar point.
   * @return {Plane} A reference to this plane.
   */
  setFromCoplanarPoints(t, e, n) {
    const r = Aa.subVectors(n, e).cross(kh.subVectors(t, e)).normalize();
    return this.setFromNormalAndCoplanarPoint(r, t), this;
  }
  /**
   * Copies the values of the given plane to this instance.
   *
   * @param {Plane} plane - The plane to copy.
   * @return {Plane} A reference to this plane.
   */
  copy(t) {
    return this.normal.copy(t.normal), this.constant = t.constant, this;
  }
  /**
   * Normalizes the plane normal and adjusts the constant accordingly.
   *
   * @return {Plane} A reference to this plane.
   */
  normalize() {
    const t = 1 / this.normal.length();
    return this.normal.multiplyScalar(t), this.constant *= t, this;
  }
  /**
   * Negates both the plane normal and the constant.
   *
   * @return {Plane} A reference to this plane.
   */
  negate() {
    return this.constant *= -1, this.normal.negate(), this;
  }
  /**
   * Returns the signed distance from the given point to this plane.
   *
   * @param {Vector3} point - The point to compute the distance for.
   * @return {number} The signed distance.
   */
  distanceToPoint(t) {
    return this.normal.dot(t) + this.constant;
  }
  /**
   * Returns the signed distance from the given sphere to this plane.
   *
   * @param {Sphere} sphere - The sphere to compute the distance for.
   * @return {number} The signed distance.
   */
  distanceToSphere(t) {
    return this.distanceToPoint(t.center) - t.radius;
  }
  /**
   * Projects a the given point onto the plane.
   *
   * @param {Vector3} point - The point to project.
   * @param {Vector3} target - The target vector that is used to store the method's result.
   * @return {Vector3} The projected point on the plane.
   */
  projectPoint(t, e) {
    return e.copy(t).addScaledVector(this.normal, -this.distanceToPoint(t));
  }
  /**
   * Returns the intersection point of the passed line and the plane. Returns
   * `null` if the line does not intersect. Returns the line's starting point if
   * the line is coplanar with the plane.
   *
   * @param {Line3} line - The line to compute the intersection for.
   * @param {Vector3} target - The target vector that is used to store the method's result.
   * @return {?Vector3} The intersection point.
   */
  intersectLine(t, e) {
    const n = t.delta(Aa), r = this.normal.dot(n);
    if (r === 0)
      return this.distanceToPoint(t.start) === 0 ? e.copy(t.start) : null;
    const s = -(t.start.dot(this.normal) + this.constant) / r;
    return s < 0 || s > 1 ? null : e.copy(t.start).addScaledVector(n, s);
  }
  /**
   * Returns `true` if the given line segment intersects with (passes through) the plane.
   *
   * @param {Line3} line - The line to test.
   * @return {boolean} Whether the given line segment intersects with the plane or not.
   */
  intersectsLine(t) {
    const e = this.distanceToPoint(t.start), n = this.distanceToPoint(t.end);
    return e < 0 && n > 0 || n < 0 && e > 0;
  }
  /**
   * Returns `true` if the given bounding box intersects with the plane.
   *
   * @param {Box3} box - The bounding box to test.
   * @return {boolean} Whether the given bounding box intersects with the plane or not.
   */
  intersectsBox(t) {
    return t.intersectsPlane(this);
  }
  /**
   * Returns `true` if the given bounding sphere intersects with the plane.
   *
   * @param {Sphere} sphere - The bounding sphere to test.
   * @return {boolean} Whether the given bounding sphere intersects with the plane or not.
   */
  intersectsSphere(t) {
    return t.intersectsPlane(this);
  }
  /**
   * Returns a coplanar vector to the plane, by calculating the
   * projection of the normal at the origin onto the plane.
   *
   * @param {Vector3} target - The target vector that is used to store the method's result.
   * @return {Vector3} The coplanar point.
   */
  coplanarPoint(t) {
    return t.copy(this.normal).multiplyScalar(-this.constant);
  }
  /**
   * Apply a 4x4 matrix to the plane. The matrix must be an affine, homogeneous transform.
   *
   * The optional normal matrix can be pre-computed like so:
   * ```js
   * const optionalNormalMatrix = new THREE.Matrix3().getNormalMatrix( matrix );
   * ```
   *
   * @param {Matrix4} matrix - The transformation matrix.
   * @param {Matrix4} [optionalNormalMatrix] - A pre-computed normal matrix.
   * @return {Plane} A reference to this plane.
   */
  applyMatrix4(t, e) {
    const n = e || Hh.getNormalMatrix(t), r = this.coplanarPoint(Aa).applyMatrix4(t), s = this.normal.applyMatrix3(n).normalize();
    return this.constant = -r.dot(s), this;
  }
  /**
   * Translates the plane by the distance defined by the given offset vector.
   * Note that this only affects the plane constant and will not affect the normal vector.
   *
   * @param {Vector3} offset - The offset vector.
   * @return {Plane} A reference to this plane.
   */
  translate(t) {
    return this.constant -= t.dot(this.normal), this;
  }
  /**
   * Returns `true` if this plane is equal with the given one.
   *
   * @param {Plane} plane - The plane to test for equality.
   * @return {boolean} Whether this plane is equal with the given one.
   */
  equals(t) {
    return t.normal.equals(this.normal) && t.constant === this.constant;
  }
  /**
   * Returns a new plane with copied values from this instance.
   *
   * @return {Plane} A clone of this instance.
   */
  clone() {
    return new this.constructor().copy(this);
  }
}
const vi = /* @__PURE__ */ new rs(), Gh = /* @__PURE__ */ new Yt(0.5, 0.5), As = /* @__PURE__ */ new V();
class Ul {
  /**
   * Constructs a new frustum.
   *
   * @param {Plane} [p0] - The first plane that encloses the frustum.
   * @param {Plane} [p1] - The second plane that encloses the frustum.
   * @param {Plane} [p2] - The third plane that encloses the frustum.
   * @param {Plane} [p3] - The fourth plane that encloses the frustum.
   * @param {Plane} [p4] - The fifth plane that encloses the frustum.
   * @param {Plane} [p5] - The sixth plane that encloses the frustum.
   */
  constructor(t = new Si(), e = new Si(), n = new Si(), r = new Si(), s = new Si(), a = new Si()) {
    this.planes = [t, e, n, r, s, a];
  }
  /**
   * Sets the frustum planes by copying the given planes.
   *
   * @param {Plane} [p0] - The first plane that encloses the frustum.
   * @param {Plane} [p1] - The second plane that encloses the frustum.
   * @param {Plane} [p2] - The third plane that encloses the frustum.
   * @param {Plane} [p3] - The fourth plane that encloses the frustum.
   * @param {Plane} [p4] - The fifth plane that encloses the frustum.
   * @param {Plane} [p5] - The sixth plane that encloses the frustum.
   * @return {Frustum} A reference to this frustum.
   */
  set(t, e, n, r, s, a) {
    const o = this.planes;
    return o[0].copy(t), o[1].copy(e), o[2].copy(n), o[3].copy(r), o[4].copy(s), o[5].copy(a), this;
  }
  /**
   * Copies the values of the given frustum to this instance.
   *
   * @param {Frustum} frustum - The frustum to copy.
   * @return {Frustum} A reference to this frustum.
   */
  copy(t) {
    const e = this.planes;
    for (let n = 0; n < 6; n++)
      e[n].copy(t.planes[n]);
    return this;
  }
  /**
   * Sets the frustum planes from the given projection matrix.
   *
   * @param {Matrix4} m - The projection matrix.
   * @param {(WebGLCoordinateSystem|WebGPUCoordinateSystem)} coordinateSystem - The coordinate system.
   * @param {boolean} [reversedDepth=false] - Whether to use a reversed depth.
   * @return {Frustum} A reference to this frustum.
   */
  setFromProjectionMatrix(t, e = An, n = !1) {
    const r = this.planes, s = t.elements, a = s[0], o = s[1], c = s[2], l = s[3], u = s[4], f = s[5], d = s[6], p = s[7], v = s[8], E = s[9], g = s[10], m = s[11], b = s[12], T = s[13], y = s[14], h = s[15];
    if (r[0].setComponents(l - a, p - u, m - v, h - b).normalize(), r[1].setComponents(l + a, p + u, m + v, h + b).normalize(), r[2].setComponents(l + o, p + f, m + E, h + T).normalize(), r[3].setComponents(l - o, p - f, m - E, h - T).normalize(), n)
      r[4].setComponents(c, d, g, y).normalize(), r[5].setComponents(l - c, p - d, m - g, h - y).normalize();
    else if (r[4].setComponents(l - c, p - d, m - g, h - y).normalize(), e === An)
      r[5].setComponents(l + c, p + d, m + g, h + y).normalize();
    else if (e === Gs)
      r[5].setComponents(c, d, g, y).normalize();
    else
      throw new Error("THREE.Frustum.setFromProjectionMatrix(): Invalid coordinate system: " + e);
    return this;
  }
  /**
   * Returns `true` if the 3D object's bounding sphere is intersecting this frustum.
   *
   * Note that the 3D object must have a geometry so that the bounding sphere can be calculated.
   *
   * @param {Object3D} object - The 3D object to test.
   * @return {boolean} Whether the 3D object's bounding sphere is intersecting this frustum or not.
   */
  intersectsObject(t) {
    if (t.boundingSphere !== void 0)
      t.boundingSphere === null && t.computeBoundingSphere(), vi.copy(t.boundingSphere).applyMatrix4(t.matrixWorld);
    else {
      const e = t.geometry;
      e.boundingSphere === null && e.computeBoundingSphere(), vi.copy(e.boundingSphere).applyMatrix4(t.matrixWorld);
    }
    return this.intersectsSphere(vi);
  }
  /**
   * Returns `true` if the given sprite is intersecting this frustum.
   *
   * @param {Sprite} sprite - The sprite to test.
   * @return {boolean} Whether the sprite is intersecting this frustum or not.
   */
  intersectsSprite(t) {
    vi.center.set(0, 0, 0);
    const e = Gh.distanceTo(t.center);
    return vi.radius = 0.7071067811865476 + e, vi.applyMatrix4(t.matrixWorld), this.intersectsSphere(vi);
  }
  /**
   * Returns `true` if the given bounding sphere is intersecting this frustum.
   *
   * @param {Sphere} sphere - The bounding sphere to test.
   * @return {boolean} Whether the bounding sphere is intersecting this frustum or not.
   */
  intersectsSphere(t) {
    const e = this.planes, n = t.center, r = -t.radius;
    for (let s = 0; s < 6; s++)
      if (e[s].distanceToPoint(n) < r)
        return !1;
    return !0;
  }
  /**
   * Returns `true` if the given bounding box is intersecting this frustum.
   *
   * @param {Box3} box - The bounding box to test.
   * @return {boolean} Whether the bounding box is intersecting this frustum or not.
   */
  intersectsBox(t) {
    const e = this.planes;
    for (let n = 0; n < 6; n++) {
      const r = e[n];
      if (As.x = r.normal.x > 0 ? t.max.x : t.min.x, As.y = r.normal.y > 0 ? t.max.y : t.min.y, As.z = r.normal.z > 0 ? t.max.z : t.min.z, r.distanceToPoint(As) < 0)
        return !1;
    }
    return !0;
  }
  /**
   * Returns `true` if the given point lies within the frustum.
   *
   * @param {Vector3} point - The point to test.
   * @return {boolean} Whether the point lies within this frustum or not.
   */
  containsPoint(t) {
    const e = this.planes;
    for (let n = 0; n < 6; n++)
      if (e[n].distanceToPoint(t) < 0)
        return !1;
    return !0;
  }
  /**
   * Returns a new frustum with copied values from this instance.
   *
   * @return {Frustum} A clone of this instance.
   */
  clone() {
    return new this.constructor().copy(this);
  }
}
class Nl extends Ue {
  /**
   * Constructs a new texture.
   *
   * @param {HTMLCanvasElement} [canvas] - The HTML canvas element.
   * @param {number} [mapping=Texture.DEFAULT_MAPPING] - The texture mapping.
   * @param {number} [wrapS=ClampToEdgeWrapping] - The wrapS value.
   * @param {number} [wrapT=ClampToEdgeWrapping] - The wrapT value.
   * @param {number} [magFilter=LinearFilter] - The mag filter value.
   * @param {number} [minFilter=LinearMipmapLinearFilter] - The min filter value.
   * @param {number} [format=RGBAFormat] - The texture format.
   * @param {number} [type=UnsignedByteType] - The texture type.
   * @param {number} [anisotropy=Texture.DEFAULT_ANISOTROPY] - The anisotropy value.
   */
  constructor(t, e, n, r, s, a, o, c, l) {
    super(t, e, n, r, s, a, o, c, l), this.isCanvasTexture = !0, this.needsUpdate = !0;
  }
}
class Fl extends Ue {
  /**
   * Constructs a new depth texture.
   *
   * @param {number} width - The width of the texture.
   * @param {number} height - The height of the texture.
   * @param {number} [type=UnsignedIntType] - The texture type.
   * @param {number} [mapping=Texture.DEFAULT_MAPPING] - The texture mapping.
   * @param {number} [wrapS=ClampToEdgeWrapping] - The wrapS value.
   * @param {number} [wrapT=ClampToEdgeWrapping] - The wrapT value.
   * @param {number} [magFilter=LinearFilter] - The mag filter value.
   * @param {number} [minFilter=LinearFilter] - The min filter value.
   * @param {number} [anisotropy=Texture.DEFAULT_ANISOTROPY] - The anisotropy value.
   * @param {number} [format=DepthFormat] - The texture format.
   * @param {number} [depth=1] - The depth of the texture.
   */
  constructor(t, e, n = Li, r, s, a, o = Ze, c = Ze, l, u = qr, f = 1) {
    if (u !== qr && u !== Yr)
      throw new Error("DepthTexture format must be either THREE.DepthFormat or THREE.DepthStencilFormat");
    const d = { width: t, height: e, depth: f };
    super(d, r, s, a, o, c, u, n, l), this.isDepthTexture = !0, this.flipY = !1, this.generateMipmaps = !1, this.compareFunction = null;
  }
  copy(t) {
    return super.copy(t), this.source = new Wo(Object.assign({}, t.image)), this.compareFunction = t.compareFunction, this;
  }
  toJSON(t) {
    const e = super.toJSON(t);
    return this.compareFunction !== null && (e.compareFunction = this.compareFunction), e;
  }
}
class Ol extends Ue {
  /**
   * Creates a new raw texture.
   *
   * @param {?(WebGLTexture|GPUTexture)} [sourceTexture=null] - The external texture.
   */
  constructor(t = null) {
    super(), this.sourceTexture = t, this.isExternalTexture = !0;
  }
  copy(t) {
    return super.copy(t), this.sourceTexture = t.sourceTexture, this;
  }
}
class Kr extends cn {
  /**
   * Constructs a new capsule geometry.
   *
   * @param {number} [radius=1] - Radius of the capsule.
   * @param {number} [height=1] - Height of the middle section.
   * @param {number} [capSegments=4] - Number of curve segments used to build each cap.
   * @param {number} [radialSegments=8] - Number of segmented faces around the circumference of the capsule. Must be an integer >= 3.
   * @param {number} [heightSegments=1] - Number of rows of faces along the height of the middle section. Must be an integer >= 1.
   */
  constructor(t = 1, e = 1, n = 4, r = 8, s = 1) {
    super(), this.type = "CapsuleGeometry", this.parameters = {
      radius: t,
      height: e,
      capSegments: n,
      radialSegments: r,
      heightSegments: s
    }, e = Math.max(0, e), n = Math.max(1, Math.floor(n)), r = Math.max(3, Math.floor(r)), s = Math.max(1, Math.floor(s));
    const a = [], o = [], c = [], l = [], u = e / 2, f = Math.PI / 2 * t, d = e, p = 2 * f + d, v = n * 2 + s, E = r + 1, g = new V(), m = new V();
    for (let b = 0; b <= v; b++) {
      let T = 0, y = 0, h = 0, _ = 0;
      if (b <= n) {
        const S = b / n, M = S * Math.PI / 2;
        y = -u - t * Math.cos(M), h = t * Math.sin(M), _ = -t * Math.cos(M), T = S * f;
      } else if (b <= n + s) {
        const S = (b - n) / s;
        y = -u + S * e, h = t, _ = 0, T = f + S * d;
      } else {
        const S = (b - n - s) / n, M = S * Math.PI / 2;
        y = u + t * Math.sin(M), h = t * Math.cos(M), _ = t * Math.sin(M), T = f + d + S * f;
      }
      const x = Math.max(0, Math.min(1, T / p));
      let A = 0;
      b === 0 ? A = 0.5 / r : b === v && (A = -0.5 / r);
      for (let S = 0; S <= r; S++) {
        const M = S / r, R = M * Math.PI * 2, P = Math.sin(R), N = Math.cos(R);
        m.x = -h * N, m.y = y, m.z = h * P, o.push(m.x, m.y, m.z), g.set(
          -h * N,
          _,
          h * P
        ), g.normalize(), c.push(g.x, g.y, g.z), l.push(M + A, x);
      }
      if (b > 0) {
        const S = (b - 1) * E;
        for (let M = 0; M < r; M++) {
          const R = S + M, P = S + M + 1, N = b * E + M, U = b * E + M + 1;
          a.push(R, P, N), a.push(P, U, N);
        }
      }
    }
    this.setIndex(a), this.setAttribute("position", new Se(o, 3)), this.setAttribute("normal", new Se(c, 3)), this.setAttribute("uv", new Se(l, 2));
  }
  copy(t) {
    return super.copy(t), this.parameters = Object.assign({}, t.parameters), this;
  }
  /**
   * Factory method for creating an instance of this class from the given
   * JSON object.
   *
   * @param {Object} data - A JSON object representing the serialized geometry.
   * @return {CapsuleGeometry} A new instance.
   */
  static fromJSON(t) {
    return new Kr(t.radius, t.height, t.capSegments, t.radialSegments, t.heightSegments);
  }
}
class qn {
  /**
   * Constructs a new curve.
   */
  constructor() {
    this.type = "Curve", this.arcLengthDivisions = 200, this.needsUpdate = !1, this.cacheArcLengths = null;
  }
  /**
   * This method returns a vector in 2D or 3D space (depending on the curve definition)
   * for the given interpolation factor.
   *
   * @abstract
   * @param {number} t - A interpolation factor representing a position on the curve. Must be in the range `[0,1]`.
   * @param {(Vector2|Vector3)} [optionalTarget] - The optional target vector the result is written to.
   * @return {(Vector2|Vector3)} The position on the curve. It can be a 2D or 3D vector depending on the curve definition.
   */
  getPoint() {
    console.warn("THREE.Curve: .getPoint() not implemented.");
  }
  /**
   * This method returns a vector in 2D or 3D space (depending on the curve definition)
   * for the given interpolation factor. Unlike {@link Curve#getPoint}, this method honors the length
   * of the curve which equidistant samples.
   *
   * @param {number} u - A interpolation factor representing a position on the curve. Must be in the range `[0,1]`.
   * @param {(Vector2|Vector3)} [optionalTarget] - The optional target vector the result is written to.
   * @return {(Vector2|Vector3)} The position on the curve. It can be a 2D or 3D vector depending on the curve definition.
   */
  getPointAt(t, e) {
    const n = this.getUtoTmapping(t);
    return this.getPoint(n, e);
  }
  /**
   * This method samples the curve via {@link Curve#getPoint} and returns an array of points representing
   * the curve shape.
   *
   * @param {number} [divisions=5] - The number of divisions.
   * @return {Array<(Vector2|Vector3)>} An array holding the sampled curve values. The number of points is `divisions + 1`.
   */
  getPoints(t = 5) {
    const e = [];
    for (let n = 0; n <= t; n++)
      e.push(this.getPoint(n / t));
    return e;
  }
  // Get sequence of points using getPointAt( u )
  /**
   * This method samples the curve via {@link Curve#getPointAt} and returns an array of points representing
   * the curve shape. Unlike {@link Curve#getPoints}, this method returns equi-spaced points across the entire
   * curve.
   *
   * @param {number} [divisions=5] - The number of divisions.
   * @return {Array<(Vector2|Vector3)>} An array holding the sampled curve values. The number of points is `divisions + 1`.
   */
  getSpacedPoints(t = 5) {
    const e = [];
    for (let n = 0; n <= t; n++)
      e.push(this.getPointAt(n / t));
    return e;
  }
  /**
   * Returns the total arc length of the curve.
   *
   * @return {number} The length of the curve.
   */
  getLength() {
    const t = this.getLengths();
    return t[t.length - 1];
  }
  /**
   * Returns an array of cumulative segment lengths of the curve.
   *
   * @param {number} [divisions=this.arcLengthDivisions] - The number of divisions.
   * @return {Array<number>} An array holding the cumulative segment lengths.
   */
  getLengths(t = this.arcLengthDivisions) {
    if (this.cacheArcLengths && this.cacheArcLengths.length === t + 1 && !this.needsUpdate)
      return this.cacheArcLengths;
    this.needsUpdate = !1;
    const e = [];
    let n, r = this.getPoint(0), s = 0;
    e.push(0);
    for (let a = 1; a <= t; a++)
      n = this.getPoint(a / t), s += n.distanceTo(r), e.push(s), r = n;
    return this.cacheArcLengths = e, e;
  }
  /**
   * Update the cumulative segment distance cache. The method must be called
   * every time curve parameters are changed. If an updated curve is part of a
   * composed curve like {@link CurvePath}, this method must be called on the
   * composed curve, too.
   */
  updateArcLengths() {
    this.needsUpdate = !0, this.getLengths();
  }
  /**
   * Given an interpolation factor in the range `[0,1]`, this method returns an updated
   * interpolation factor in the same range that can be ued to sample equidistant points
   * from a curve.
   *
   * @param {number} u - The interpolation factor.
   * @param {?number} distance - An optional distance on the curve.
   * @return {number} The updated interpolation factor.
   */
  getUtoTmapping(t, e = null) {
    const n = this.getLengths();
    let r = 0;
    const s = n.length;
    let a;
    e ? a = e : a = t * n[s - 1];
    let o = 0, c = s - 1, l;
    for (; o <= c; )
      if (r = Math.floor(o + (c - o) / 2), l = n[r] - a, l < 0)
        o = r + 1;
      else if (l > 0)
        c = r - 1;
      else {
        c = r;
        break;
      }
    if (r = c, n[r] === a)
      return r / (s - 1);
    const u = n[r], d = n[r + 1] - u, p = (a - u) / d;
    return (r + p) / (s - 1);
  }
  /**
   * Returns a unit vector tangent for the given interpolation factor.
   * If the derived curve does not implement its tangent derivation,
   * two points a small delta apart will be used to find its gradient
   * which seems to give a reasonable approximation.
   *
   * @param {number} t - The interpolation factor.
   * @param {(Vector2|Vector3)} [optionalTarget] - The optional target vector the result is written to.
   * @return {(Vector2|Vector3)} The tangent vector.
   */
  getTangent(t, e) {
    let r = t - 1e-4, s = t + 1e-4;
    r < 0 && (r = 0), s > 1 && (s = 1);
    const a = this.getPoint(r), o = this.getPoint(s), c = e || (a.isVector2 ? new Yt() : new V());
    return c.copy(o).sub(a).normalize(), c;
  }
  /**
   * Same as {@link Curve#getTangent} but with equidistant samples.
   *
   * @param {number} u - The interpolation factor.
   * @param {(Vector2|Vector3)} [optionalTarget] - The optional target vector the result is written to.
   * @return {(Vector2|Vector3)} The tangent vector.
   * @see {@link Curve#getPointAt}
   */
  getTangentAt(t, e) {
    const n = this.getUtoTmapping(t);
    return this.getTangent(n, e);
  }
  /**
   * Generates the Frenet Frames. Requires a curve definition in 3D space. Used
   * in geometries like {@link TubeGeometry} or {@link ExtrudeGeometry}.
   *
   * @param {number} segments - The number of segments.
   * @param {boolean} [closed=false] - Whether the curve is closed or not.
   * @return {{tangents: Array<Vector3>, normals: Array<Vector3>, binormals: Array<Vector3>}} The Frenet Frames.
   */
  computeFrenetFrames(t, e = !1) {
    const n = new V(), r = [], s = [], a = [], o = new V(), c = new me();
    for (let p = 0; p <= t; p++) {
      const v = p / t;
      r[p] = this.getTangentAt(v, new V());
    }
    s[0] = new V(), a[0] = new V();
    let l = Number.MAX_VALUE;
    const u = Math.abs(r[0].x), f = Math.abs(r[0].y), d = Math.abs(r[0].z);
    u <= l && (l = u, n.set(1, 0, 0)), f <= l && (l = f, n.set(0, 1, 0)), d <= l && n.set(0, 0, 1), o.crossVectors(r[0], n).normalize(), s[0].crossVectors(r[0], o), a[0].crossVectors(r[0], s[0]);
    for (let p = 1; p <= t; p++) {
      if (s[p] = s[p - 1].clone(), a[p] = a[p - 1].clone(), o.crossVectors(r[p - 1], r[p]), o.length() > Number.EPSILON) {
        o.normalize();
        const v = Math.acos(te(r[p - 1].dot(r[p]), -1, 1));
        s[p].applyMatrix4(c.makeRotationAxis(o, v));
      }
      a[p].crossVectors(r[p], s[p]);
    }
    if (e === !0) {
      let p = Math.acos(te(s[0].dot(s[t]), -1, 1));
      p /= t, r[0].dot(o.crossVectors(s[0], s[t])) > 0 && (p = -p);
      for (let v = 1; v <= t; v++)
        s[v].applyMatrix4(c.makeRotationAxis(r[v], p * v)), a[v].crossVectors(r[v], s[v]);
    }
    return {
      tangents: r,
      normals: s,
      binormals: a
    };
  }
  /**
   * Returns a new curve with copied values from this instance.
   *
   * @return {Curve} A clone of this instance.
   */
  clone() {
    return new this.constructor().copy(this);
  }
  /**
   * Copies the values of the given curve to this instance.
   *
   * @param {Curve} source - The curve to copy.
   * @return {Curve} A reference to this curve.
   */
  copy(t) {
    return this.arcLengthDivisions = t.arcLengthDivisions, this;
  }
  /**
   * Serializes the curve into JSON.
   *
   * @return {Object} A JSON object representing the serialized curve.
   * @see {@link ObjectLoader#parse}
   */
  toJSON() {
    const t = {
      metadata: {
        version: 4.7,
        type: "Curve",
        generator: "Curve.toJSON"
      }
    };
    return t.arcLengthDivisions = this.arcLengthDivisions, t.type = this.type, t;
  }
  /**
   * Deserializes the curve from the given JSON.
   *
   * @param {Object} json - The JSON holding the serialized curve.
   * @return {Curve} A reference to this curve.
   */
  fromJSON(t) {
    return this.arcLengthDivisions = t.arcLengthDivisions, this;
  }
}
class Bl extends qn {
  /**
   * Constructs a new ellipse curve.
   *
   * @param {number} [aX=0] - The X center of the ellipse.
   * @param {number} [aY=0] - The Y center of the ellipse.
   * @param {number} [xRadius=1] - The radius of the ellipse in the x direction.
   * @param {number} [yRadius=1] - The radius of the ellipse in the y direction.
   * @param {number} [aStartAngle=0] - The start angle of the curve in radians starting from the positive X axis.
   * @param {number} [aEndAngle=Math.PI*2] - The end angle of the curve in radians starting from the positive X axis.
   * @param {boolean} [aClockwise=false] - Whether the ellipse is drawn clockwise or not.
   * @param {number} [aRotation=0] - The rotation angle of the ellipse in radians, counterclockwise from the positive X axis.
   */
  constructor(t = 0, e = 0, n = 1, r = 1, s = 0, a = Math.PI * 2, o = !1, c = 0) {
    super(), this.isEllipseCurve = !0, this.type = "EllipseCurve", this.aX = t, this.aY = e, this.xRadius = n, this.yRadius = r, this.aStartAngle = s, this.aEndAngle = a, this.aClockwise = o, this.aRotation = c;
  }
  /**
   * Returns a point on the curve.
   *
   * @param {number} t - A interpolation factor representing a position on the curve. Must be in the range `[0,1]`.
   * @param {Vector2} [optionalTarget] - The optional target vector the result is written to.
   * @return {Vector2} The position on the curve.
   */
  getPoint(t, e = new Yt()) {
    const n = e, r = Math.PI * 2;
    let s = this.aEndAngle - this.aStartAngle;
    const a = Math.abs(s) < Number.EPSILON;
    for (; s < 0; ) s += r;
    for (; s > r; ) s -= r;
    s < Number.EPSILON && (a ? s = 0 : s = r), this.aClockwise === !0 && !a && (s === r ? s = -r : s = s - r);
    const o = this.aStartAngle + t * s;
    let c = this.aX + this.xRadius * Math.cos(o), l = this.aY + this.yRadius * Math.sin(o);
    if (this.aRotation !== 0) {
      const u = Math.cos(this.aRotation), f = Math.sin(this.aRotation), d = c - this.aX, p = l - this.aY;
      c = d * u - p * f + this.aX, l = d * f + p * u + this.aY;
    }
    return n.set(c, l);
  }
  copy(t) {
    return super.copy(t), this.aX = t.aX, this.aY = t.aY, this.xRadius = t.xRadius, this.yRadius = t.yRadius, this.aStartAngle = t.aStartAngle, this.aEndAngle = t.aEndAngle, this.aClockwise = t.aClockwise, this.aRotation = t.aRotation, this;
  }
  toJSON() {
    const t = super.toJSON();
    return t.aX = this.aX, t.aY = this.aY, t.xRadius = this.xRadius, t.yRadius = this.yRadius, t.aStartAngle = this.aStartAngle, t.aEndAngle = this.aEndAngle, t.aClockwise = this.aClockwise, t.aRotation = this.aRotation, t;
  }
  fromJSON(t) {
    return super.fromJSON(t), this.aX = t.aX, this.aY = t.aY, this.xRadius = t.xRadius, this.yRadius = t.yRadius, this.aStartAngle = t.aStartAngle, this.aEndAngle = t.aEndAngle, this.aClockwise = t.aClockwise, this.aRotation = t.aRotation, this;
  }
}
class Vh extends Bl {
  /**
   * Constructs a new arc curve.
   *
   * @param {number} [aX=0] - The X center of the ellipse.
   * @param {number} [aY=0] - The Y center of the ellipse.
   * @param {number} [aRadius=1] - The radius of the ellipse in the x direction.
   * @param {number} [aStartAngle=0] - The start angle of the curve in radians starting from the positive X axis.
   * @param {number} [aEndAngle=Math.PI*2] - The end angle of the curve in radians starting from the positive X axis.
   * @param {boolean} [aClockwise=false] - Whether the ellipse is drawn clockwise or not.
   */
  constructor(t, e, n, r, s, a) {
    super(t, e, n, n, r, s, a), this.isArcCurve = !0, this.type = "ArcCurve";
  }
}
function Xo() {
  let i = 0, t = 0, e = 0, n = 0;
  function r(s, a, o, c) {
    i = s, t = o, e = -3 * s + 3 * a - 2 * o - c, n = 2 * s - 2 * a + o + c;
  }
  return {
    initCatmullRom: function(s, a, o, c, l) {
      r(a, o, l * (o - s), l * (c - a));
    },
    initNonuniformCatmullRom: function(s, a, o, c, l, u, f) {
      let d = (a - s) / l - (o - s) / (l + u) + (o - a) / u, p = (o - a) / u - (c - a) / (u + f) + (c - o) / f;
      d *= u, p *= u, r(a, o, d, p);
    },
    calc: function(s) {
      const a = s * s, o = a * s;
      return i + t * s + e * a + n * o;
    }
  };
}
const ws = /* @__PURE__ */ new V(), wa = /* @__PURE__ */ new Xo(), Ra = /* @__PURE__ */ new Xo(), Ca = /* @__PURE__ */ new Xo();
class qo extends qn {
  /**
   * Constructs a new Catmull-Rom curve.
   *
   * @param {Array<Vector3>} [points] - An array of 3D points defining the curve.
   * @param {boolean} [closed=false] - Whether the curve is closed or not.
   * @param {('centripetal'|'chordal'|'catmullrom')} [curveType='centripetal'] - The curve type.
   * @param {number} [tension=0.5] - Tension of the curve.
   */
  constructor(t = [], e = !1, n = "centripetal", r = 0.5) {
    super(), this.isCatmullRomCurve3 = !0, this.type = "CatmullRomCurve3", this.points = t, this.closed = e, this.curveType = n, this.tension = r;
  }
  /**
   * Returns a point on the curve.
   *
   * @param {number} t - A interpolation factor representing a position on the curve. Must be in the range `[0,1]`.
   * @param {Vector3} [optionalTarget] - The optional target vector the result is written to.
   * @return {Vector3} The position on the curve.
   */
  getPoint(t, e = new V()) {
    const n = e, r = this.points, s = r.length, a = (s - (this.closed ? 0 : 1)) * t;
    let o = Math.floor(a), c = a - o;
    this.closed ? o += o > 0 ? 0 : (Math.floor(Math.abs(o) / s) + 1) * s : c === 0 && o === s - 1 && (o = s - 2, c = 1);
    let l, u;
    this.closed || o > 0 ? l = r[(o - 1) % s] : (ws.subVectors(r[0], r[1]).add(r[0]), l = ws);
    const f = r[o % s], d = r[(o + 1) % s];
    if (this.closed || o + 2 < s ? u = r[(o + 2) % s] : (ws.subVectors(r[s - 1], r[s - 2]).add(r[s - 1]), u = ws), this.curveType === "centripetal" || this.curveType === "chordal") {
      const p = this.curveType === "chordal" ? 0.5 : 0.25;
      let v = Math.pow(l.distanceToSquared(f), p), E = Math.pow(f.distanceToSquared(d), p), g = Math.pow(d.distanceToSquared(u), p);
      E < 1e-4 && (E = 1), v < 1e-4 && (v = E), g < 1e-4 && (g = E), wa.initNonuniformCatmullRom(l.x, f.x, d.x, u.x, v, E, g), Ra.initNonuniformCatmullRom(l.y, f.y, d.y, u.y, v, E, g), Ca.initNonuniformCatmullRom(l.z, f.z, d.z, u.z, v, E, g);
    } else this.curveType === "catmullrom" && (wa.initCatmullRom(l.x, f.x, d.x, u.x, this.tension), Ra.initCatmullRom(l.y, f.y, d.y, u.y, this.tension), Ca.initCatmullRom(l.z, f.z, d.z, u.z, this.tension));
    return n.set(
      wa.calc(c),
      Ra.calc(c),
      Ca.calc(c)
    ), n;
  }
  copy(t) {
    super.copy(t), this.points = [];
    for (let e = 0, n = t.points.length; e < n; e++) {
      const r = t.points[e];
      this.points.push(r.clone());
    }
    return this.closed = t.closed, this.curveType = t.curveType, this.tension = t.tension, this;
  }
  toJSON() {
    const t = super.toJSON();
    t.points = [];
    for (let e = 0, n = this.points.length; e < n; e++) {
      const r = this.points[e];
      t.points.push(r.toArray());
    }
    return t.closed = this.closed, t.curveType = this.curveType, t.tension = this.tension, t;
  }
  fromJSON(t) {
    super.fromJSON(t), this.points = [];
    for (let e = 0, n = t.points.length; e < n; e++) {
      const r = t.points[e];
      this.points.push(new V().fromArray(r));
    }
    return this.closed = t.closed, this.curveType = t.curveType, this.tension = t.tension, this;
  }
}
function Cc(i, t, e, n, r) {
  const s = (n - t) * 0.5, a = (r - e) * 0.5, o = i * i, c = i * o;
  return (2 * e - 2 * n + s + a) * c + (-3 * e + 3 * n - 2 * s - a) * o + s * i + e;
}
function Wh(i, t) {
  const e = 1 - i;
  return e * e * t;
}
function Xh(i, t) {
  return 2 * (1 - i) * i * t;
}
function qh(i, t) {
  return i * i * t;
}
function zr(i, t, e, n) {
  return Wh(i, t) + Xh(i, e) + qh(i, n);
}
function Yh(i, t) {
  const e = 1 - i;
  return e * e * e * t;
}
function $h(i, t) {
  const e = 1 - i;
  return 3 * e * e * i * t;
}
function Kh(i, t) {
  return 3 * (1 - i) * i * i * t;
}
function Zh(i, t) {
  return i * i * i * t;
}
function kr(i, t, e, n, r) {
  return Yh(i, t) + $h(i, e) + Kh(i, n) + Zh(i, r);
}
class Jh extends qn {
  /**
   * Constructs a new Cubic Bezier curve.
   *
   * @param {Vector2} [v0] - The start point.
   * @param {Vector2} [v1] - The first control point.
   * @param {Vector2} [v2] - The second control point.
   * @param {Vector2} [v3] - The end point.
   */
  constructor(t = new Yt(), e = new Yt(), n = new Yt(), r = new Yt()) {
    super(), this.isCubicBezierCurve = !0, this.type = "CubicBezierCurve", this.v0 = t, this.v1 = e, this.v2 = n, this.v3 = r;
  }
  /**
   * Returns a point on the curve.
   *
   * @param {number} t - A interpolation factor representing a position on the curve. Must be in the range `[0,1]`.
   * @param {Vector2} [optionalTarget] - The optional target vector the result is written to.
   * @return {Vector2} The position on the curve.
   */
  getPoint(t, e = new Yt()) {
    const n = e, r = this.v0, s = this.v1, a = this.v2, o = this.v3;
    return n.set(
      kr(t, r.x, s.x, a.x, o.x),
      kr(t, r.y, s.y, a.y, o.y)
    ), n;
  }
  copy(t) {
    return super.copy(t), this.v0.copy(t.v0), this.v1.copy(t.v1), this.v2.copy(t.v2), this.v3.copy(t.v3), this;
  }
  toJSON() {
    const t = super.toJSON();
    return t.v0 = this.v0.toArray(), t.v1 = this.v1.toArray(), t.v2 = this.v2.toArray(), t.v3 = this.v3.toArray(), t;
  }
  fromJSON(t) {
    return super.fromJSON(t), this.v0.fromArray(t.v0), this.v1.fromArray(t.v1), this.v2.fromArray(t.v2), this.v3.fromArray(t.v3), this;
  }
}
class Qh extends qn {
  /**
   * Constructs a new Cubic Bezier curve.
   *
   * @param {Vector3} [v0] - The start point.
   * @param {Vector3} [v1] - The first control point.
   * @param {Vector3} [v2] - The second control point.
   * @param {Vector3} [v3] - The end point.
   */
  constructor(t = new V(), e = new V(), n = new V(), r = new V()) {
    super(), this.isCubicBezierCurve3 = !0, this.type = "CubicBezierCurve3", this.v0 = t, this.v1 = e, this.v2 = n, this.v3 = r;
  }
  /**
   * Returns a point on the curve.
   *
   * @param {number} t - A interpolation factor representing a position on the curve. Must be in the range `[0,1]`.
   * @param {Vector3} [optionalTarget] - The optional target vector the result is written to.
   * @return {Vector3} The position on the curve.
   */
  getPoint(t, e = new V()) {
    const n = e, r = this.v0, s = this.v1, a = this.v2, o = this.v3;
    return n.set(
      kr(t, r.x, s.x, a.x, o.x),
      kr(t, r.y, s.y, a.y, o.y),
      kr(t, r.z, s.z, a.z, o.z)
    ), n;
  }
  copy(t) {
    return super.copy(t), this.v0.copy(t.v0), this.v1.copy(t.v1), this.v2.copy(t.v2), this.v3.copy(t.v3), this;
  }
  toJSON() {
    const t = super.toJSON();
    return t.v0 = this.v0.toArray(), t.v1 = this.v1.toArray(), t.v2 = this.v2.toArray(), t.v3 = this.v3.toArray(), t;
  }
  fromJSON(t) {
    return super.fromJSON(t), this.v0.fromArray(t.v0), this.v1.fromArray(t.v1), this.v2.fromArray(t.v2), this.v3.fromArray(t.v3), this;
  }
}
class jh extends qn {
  /**
   * Constructs a new line curve.
   *
   * @param {Vector2} [v1] - The start point.
   * @param {Vector2} [v2] - The end point.
   */
  constructor(t = new Yt(), e = new Yt()) {
    super(), this.isLineCurve = !0, this.type = "LineCurve", this.v1 = t, this.v2 = e;
  }
  /**
   * Returns a point on the line.
   *
   * @param {number} t - A interpolation factor representing a position on the line. Must be in the range `[0,1]`.
   * @param {Vector2} [optionalTarget] - The optional target vector the result is written to.
   * @return {Vector2} The position on the line.
   */
  getPoint(t, e = new Yt()) {
    const n = e;
    return t === 1 ? n.copy(this.v2) : (n.copy(this.v2).sub(this.v1), n.multiplyScalar(t).add(this.v1)), n;
  }
  // Line curve is linear, so we can overwrite default getPointAt
  getPointAt(t, e) {
    return this.getPoint(t, e);
  }
  getTangent(t, e = new Yt()) {
    return e.subVectors(this.v2, this.v1).normalize();
  }
  getTangentAt(t, e) {
    return this.getTangent(t, e);
  }
  copy(t) {
    return super.copy(t), this.v1.copy(t.v1), this.v2.copy(t.v2), this;
  }
  toJSON() {
    const t = super.toJSON();
    return t.v1 = this.v1.toArray(), t.v2 = this.v2.toArray(), t;
  }
  fromJSON(t) {
    return super.fromJSON(t), this.v1.fromArray(t.v1), this.v2.fromArray(t.v2), this;
  }
}
class tf extends qn {
  /**
   * Constructs a new line curve.
   *
   * @param {Vector3} [v1] - The start point.
   * @param {Vector3} [v2] - The end point.
   */
  constructor(t = new V(), e = new V()) {
    super(), this.isLineCurve3 = !0, this.type = "LineCurve3", this.v1 = t, this.v2 = e;
  }
  /**
   * Returns a point on the line.
   *
   * @param {number} t - A interpolation factor representing a position on the line. Must be in the range `[0,1]`.
   * @param {Vector3} [optionalTarget] - The optional target vector the result is written to.
   * @return {Vector3} The position on the line.
   */
  getPoint(t, e = new V()) {
    const n = e;
    return t === 1 ? n.copy(this.v2) : (n.copy(this.v2).sub(this.v1), n.multiplyScalar(t).add(this.v1)), n;
  }
  // Line curve is linear, so we can overwrite default getPointAt
  getPointAt(t, e) {
    return this.getPoint(t, e);
  }
  getTangent(t, e = new V()) {
    return e.subVectors(this.v2, this.v1).normalize();
  }
  getTangentAt(t, e) {
    return this.getTangent(t, e);
  }
  copy(t) {
    return super.copy(t), this.v1.copy(t.v1), this.v2.copy(t.v2), this;
  }
  toJSON() {
    const t = super.toJSON();
    return t.v1 = this.v1.toArray(), t.v2 = this.v2.toArray(), t;
  }
  fromJSON(t) {
    return super.fromJSON(t), this.v1.fromArray(t.v1), this.v2.fromArray(t.v2), this;
  }
}
class ef extends qn {
  /**
   * Constructs a new Quadratic Bezier curve.
   *
   * @param {Vector2} [v0] - The start point.
   * @param {Vector2} [v1] - The control point.
   * @param {Vector2} [v2] - The end point.
   */
  constructor(t = new Yt(), e = new Yt(), n = new Yt()) {
    super(), this.isQuadraticBezierCurve = !0, this.type = "QuadraticBezierCurve", this.v0 = t, this.v1 = e, this.v2 = n;
  }
  /**
   * Returns a point on the curve.
   *
   * @param {number} t - A interpolation factor representing a position on the curve. Must be in the range `[0,1]`.
   * @param {Vector2} [optionalTarget] - The optional target vector the result is written to.
   * @return {Vector2} The position on the curve.
   */
  getPoint(t, e = new Yt()) {
    const n = e, r = this.v0, s = this.v1, a = this.v2;
    return n.set(
      zr(t, r.x, s.x, a.x),
      zr(t, r.y, s.y, a.y)
    ), n;
  }
  copy(t) {
    return super.copy(t), this.v0.copy(t.v0), this.v1.copy(t.v1), this.v2.copy(t.v2), this;
  }
  toJSON() {
    const t = super.toJSON();
    return t.v0 = this.v0.toArray(), t.v1 = this.v1.toArray(), t.v2 = this.v2.toArray(), t;
  }
  fromJSON(t) {
    return super.fromJSON(t), this.v0.fromArray(t.v0), this.v1.fromArray(t.v1), this.v2.fromArray(t.v2), this;
  }
}
class zl extends qn {
  /**
   * Constructs a new Quadratic Bezier curve.
   *
   * @param {Vector3} [v0] - The start point.
   * @param {Vector3} [v1] - The control point.
   * @param {Vector3} [v2] - The end point.
   */
  constructor(t = new V(), e = new V(), n = new V()) {
    super(), this.isQuadraticBezierCurve3 = !0, this.type = "QuadraticBezierCurve3", this.v0 = t, this.v1 = e, this.v2 = n;
  }
  /**
   * Returns a point on the curve.
   *
   * @param {number} t - A interpolation factor representing a position on the curve. Must be in the range `[0,1]`.
   * @param {Vector3} [optionalTarget] - The optional target vector the result is written to.
   * @return {Vector3} The position on the curve.
   */
  getPoint(t, e = new V()) {
    const n = e, r = this.v0, s = this.v1, a = this.v2;
    return n.set(
      zr(t, r.x, s.x, a.x),
      zr(t, r.y, s.y, a.y),
      zr(t, r.z, s.z, a.z)
    ), n;
  }
  copy(t) {
    return super.copy(t), this.v0.copy(t.v0), this.v1.copy(t.v1), this.v2.copy(t.v2), this;
  }
  toJSON() {
    const t = super.toJSON();
    return t.v0 = this.v0.toArray(), t.v1 = this.v1.toArray(), t.v2 = this.v2.toArray(), t;
  }
  fromJSON(t) {
    return super.fromJSON(t), this.v0.fromArray(t.v0), this.v1.fromArray(t.v1), this.v2.fromArray(t.v2), this;
  }
}
class nf extends qn {
  /**
   * Constructs a new 2D spline curve.
   *
   * @param {Array<Vector2>} [points] -  An array of 2D points defining the curve.
   */
  constructor(t = []) {
    super(), this.isSplineCurve = !0, this.type = "SplineCurve", this.points = t;
  }
  /**
   * Returns a point on the curve.
   *
   * @param {number} t - A interpolation factor representing a position on the curve. Must be in the range `[0,1]`.
   * @param {Vector2} [optionalTarget] - The optional target vector the result is written to.
   * @return {Vector2} The position on the curve.
   */
  getPoint(t, e = new Yt()) {
    const n = e, r = this.points, s = (r.length - 1) * t, a = Math.floor(s), o = s - a, c = r[a === 0 ? a : a - 1], l = r[a], u = r[a > r.length - 2 ? r.length - 1 : a + 1], f = r[a > r.length - 3 ? r.length - 1 : a + 2];
    return n.set(
      Cc(o, c.x, l.x, u.x, f.x),
      Cc(o, c.y, l.y, u.y, f.y)
    ), n;
  }
  copy(t) {
    super.copy(t), this.points = [];
    for (let e = 0, n = t.points.length; e < n; e++) {
      const r = t.points[e];
      this.points.push(r.clone());
    }
    return this;
  }
  toJSON() {
    const t = super.toJSON();
    t.points = [];
    for (let e = 0, n = this.points.length; e < n; e++) {
      const r = this.points[e];
      t.points.push(r.toArray());
    }
    return t;
  }
  fromJSON(t) {
    super.fromJSON(t), this.points = [];
    for (let e = 0, n = t.points.length; e < n; e++) {
      const r = t.points[e];
      this.points.push(new Yt().fromArray(r));
    }
    return this;
  }
}
var rf = /* @__PURE__ */ Object.freeze({
  __proto__: null,
  ArcCurve: Vh,
  CatmullRomCurve3: qo,
  CubicBezierCurve: Jh,
  CubicBezierCurve3: Qh,
  EllipseCurve: Bl,
  LineCurve: jh,
  LineCurve3: tf,
  QuadraticBezierCurve: ef,
  QuadraticBezierCurve3: zl,
  SplineCurve: nf
});
class Oi extends cn {
  /**
   * Constructs a new plane geometry.
   *
   * @param {number} [width=1] - The width along the X axis.
   * @param {number} [height=1] - The height along the Y axis
   * @param {number} [widthSegments=1] - The number of segments along the X axis.
   * @param {number} [heightSegments=1] - The number of segments along the Y axis.
   */
  constructor(t = 1, e = 1, n = 1, r = 1) {
    super(), this.type = "PlaneGeometry", this.parameters = {
      width: t,
      height: e,
      widthSegments: n,
      heightSegments: r
    };
    const s = t / 2, a = e / 2, o = Math.floor(n), c = Math.floor(r), l = o + 1, u = c + 1, f = t / o, d = e / c, p = [], v = [], E = [], g = [];
    for (let m = 0; m < u; m++) {
      const b = m * d - a;
      for (let T = 0; T < l; T++) {
        const y = T * f - s;
        v.push(y, -b, 0), E.push(0, 0, 1), g.push(T / o), g.push(1 - m / c);
      }
    }
    for (let m = 0; m < c; m++)
      for (let b = 0; b < o; b++) {
        const T = b + l * m, y = b + l * (m + 1), h = b + 1 + l * (m + 1), _ = b + 1 + l * m;
        p.push(T, y, _), p.push(y, h, _);
      }
    this.setIndex(p), this.setAttribute("position", new Se(v, 3)), this.setAttribute("normal", new Se(E, 3)), this.setAttribute("uv", new Se(g, 2));
  }
  copy(t) {
    return super.copy(t), this.parameters = Object.assign({}, t.parameters), this;
  }
  /**
   * Factory method for creating an instance of this class from the given
   * JSON object.
   *
   * @param {Object} data - A JSON object representing the serialized geometry.
   * @return {PlaneGeometry} A new instance.
   */
  static fromJSON(t) {
    return new Oi(t.width, t.height, t.widthSegments, t.heightSegments);
  }
}
class hi extends cn {
  /**
   * Constructs a new sphere geometry.
   *
   * @param {number} [radius=1] - The sphere radius.
   * @param {number} [widthSegments=32] - The number of horizontal segments. Minimum value is `3`.
   * @param {number} [heightSegments=16] - The number of vertical segments. Minimum value is `2`.
   * @param {number} [phiStart=0] - The horizontal starting angle in radians.
   * @param {number} [phiLength=Math.PI*2] - The horizontal sweep angle size.
   * @param {number} [thetaStart=0] - The vertical starting angle in radians.
   * @param {number} [thetaLength=Math.PI] - The vertical sweep angle size.
   */
  constructor(t = 1, e = 32, n = 16, r = 0, s = Math.PI * 2, a = 0, o = Math.PI) {
    super(), this.type = "SphereGeometry", this.parameters = {
      radius: t,
      widthSegments: e,
      heightSegments: n,
      phiStart: r,
      phiLength: s,
      thetaStart: a,
      thetaLength: o
    }, e = Math.max(3, Math.floor(e)), n = Math.max(2, Math.floor(n));
    const c = Math.min(a + o, Math.PI);
    let l = 0;
    const u = [], f = new V(), d = new V(), p = [], v = [], E = [], g = [];
    for (let m = 0; m <= n; m++) {
      const b = [], T = m / n;
      let y = 0;
      m === 0 && a === 0 ? y = 0.5 / e : m === n && c === Math.PI && (y = -0.5 / e);
      for (let h = 0; h <= e; h++) {
        const _ = h / e;
        f.x = -t * Math.cos(r + _ * s) * Math.sin(a + T * o), f.y = t * Math.cos(a + T * o), f.z = t * Math.sin(r + _ * s) * Math.sin(a + T * o), v.push(f.x, f.y, f.z), d.copy(f).normalize(), E.push(d.x, d.y, d.z), g.push(_ + y, 1 - T), b.push(l++);
      }
      u.push(b);
    }
    for (let m = 0; m < n; m++)
      for (let b = 0; b < e; b++) {
        const T = u[m][b + 1], y = u[m][b], h = u[m + 1][b], _ = u[m + 1][b + 1];
        (m !== 0 || a > 0) && p.push(T, y, _), (m !== n - 1 || c < Math.PI) && p.push(y, h, _);
      }
    this.setIndex(p), this.setAttribute("position", new Se(v, 3)), this.setAttribute("normal", new Se(E, 3)), this.setAttribute("uv", new Se(g, 2));
  }
  copy(t) {
    return super.copy(t), this.parameters = Object.assign({}, t.parameters), this;
  }
  /**
   * Factory method for creating an instance of this class from the given
   * JSON object.
   *
   * @param {Object} data - A JSON object representing the serialized geometry.
   * @return {SphereGeometry} A new instance.
   */
  static fromJSON(t) {
    return new hi(t.radius, t.widthSegments, t.heightSegments, t.phiStart, t.phiLength, t.thetaStart, t.thetaLength);
  }
}
class $s extends cn {
  /**
   * Constructs a new torus geometry.
   *
   * @param {number} [radius=1] - Radius of the torus, from the center of the torus to the center of the tube.
   * @param {number} [tube=0.4] - Radius of the tube. Must be smaller than `radius`.
   * @param {number} [radialSegments=12] - The number of radial segments.
   * @param {number} [tubularSegments=48] - The number of tubular segments.
   * @param {number} [arc=Math.PI*2] - Central angle in radians.
   */
  constructor(t = 1, e = 0.4, n = 12, r = 48, s = Math.PI * 2) {
    super(), this.type = "TorusGeometry", this.parameters = {
      radius: t,
      tube: e,
      radialSegments: n,
      tubularSegments: r,
      arc: s
    }, n = Math.floor(n), r = Math.floor(r);
    const a = [], o = [], c = [], l = [], u = new V(), f = new V(), d = new V();
    for (let p = 0; p <= n; p++)
      for (let v = 0; v <= r; v++) {
        const E = v / r * s, g = p / n * Math.PI * 2;
        f.x = (t + e * Math.cos(g)) * Math.cos(E), f.y = (t + e * Math.cos(g)) * Math.sin(E), f.z = e * Math.sin(g), o.push(f.x, f.y, f.z), u.x = t * Math.cos(E), u.y = t * Math.sin(E), d.subVectors(f, u).normalize(), c.push(d.x, d.y, d.z), l.push(v / r), l.push(p / n);
      }
    for (let p = 1; p <= n; p++)
      for (let v = 1; v <= r; v++) {
        const E = (r + 1) * p + v - 1, g = (r + 1) * (p - 1) + v - 1, m = (r + 1) * (p - 1) + v, b = (r + 1) * p + v;
        a.push(E, g, b), a.push(g, m, b);
      }
    this.setIndex(a), this.setAttribute("position", new Se(o, 3)), this.setAttribute("normal", new Se(c, 3)), this.setAttribute("uv", new Se(l, 2));
  }
  copy(t) {
    return super.copy(t), this.parameters = Object.assign({}, t.parameters), this;
  }
  /**
   * Factory method for creating an instance of this class from the given
   * JSON object.
   *
   * @param {Object} data - A JSON object representing the serialized geometry.
   * @return {TorusGeometry} A new instance.
   */
  static fromJSON(t) {
    return new $s(t.radius, t.tube, t.radialSegments, t.tubularSegments, t.arc);
  }
}
class Ks extends cn {
  /**
   * Constructs a new tube geometry.
   *
   * @param {Curve} [path=QuadraticBezierCurve3] - A 3D curve defining the path of the tube.
   * @param {number} [tubularSegments=64] - The number of segments that make up the tube.
   * @param {number} [radius=1] -The radius of the tube.
   * @param {number} [radialSegments=8] - The number of segments that make up the cross-section.
   * @param {boolean} [closed=false] - Whether the tube is closed or not.
   */
  constructor(t = new zl(new V(-1, -1, 0), new V(-1, 1, 0), new V(1, 1, 0)), e = 64, n = 1, r = 8, s = !1) {
    super(), this.type = "TubeGeometry", this.parameters = {
      path: t,
      tubularSegments: e,
      radius: n,
      radialSegments: r,
      closed: s
    };
    const a = t.computeFrenetFrames(e, s);
    this.tangents = a.tangents, this.normals = a.normals, this.binormals = a.binormals;
    const o = new V(), c = new V(), l = new Yt();
    let u = new V();
    const f = [], d = [], p = [], v = [];
    E(), this.setIndex(v), this.setAttribute("position", new Se(f, 3)), this.setAttribute("normal", new Se(d, 3)), this.setAttribute("uv", new Se(p, 2));
    function E() {
      for (let T = 0; T < e; T++)
        g(T);
      g(s === !1 ? e : 0), b(), m();
    }
    function g(T) {
      u = t.getPointAt(T / e, u);
      const y = a.normals[T], h = a.binormals[T];
      for (let _ = 0; _ <= r; _++) {
        const x = _ / r * Math.PI * 2, A = Math.sin(x), S = -Math.cos(x);
        c.x = S * y.x + A * h.x, c.y = S * y.y + A * h.y, c.z = S * y.z + A * h.z, c.normalize(), d.push(c.x, c.y, c.z), o.x = u.x + n * c.x, o.y = u.y + n * c.y, o.z = u.z + n * c.z, f.push(o.x, o.y, o.z);
      }
    }
    function m() {
      for (let T = 1; T <= e; T++)
        for (let y = 1; y <= r; y++) {
          const h = (r + 1) * (T - 1) + (y - 1), _ = (r + 1) * T + (y - 1), x = (r + 1) * T + y, A = (r + 1) * (T - 1) + y;
          v.push(h, _, A), v.push(_, x, A);
        }
    }
    function b() {
      for (let T = 0; T <= e; T++)
        for (let y = 0; y <= r; y++)
          l.x = T / e, l.y = y / r, p.push(l.x, l.y);
    }
  }
  copy(t) {
    return super.copy(t), this.parameters = Object.assign({}, t.parameters), this;
  }
  toJSON() {
    const t = super.toJSON();
    return t.path = this.parameters.path.toJSON(), t;
  }
  /**
   * Factory method for creating an instance of this class from the given
   * JSON object.
   *
   * @param {Object} data - A JSON object representing the serialized geometry.
   * @return {TubeGeometry} A new instance.
   */
  static fromJSON(t) {
    return new Ks(
      new rf[t.path.type]().fromJSON(t.path),
      t.tubularSegments,
      t.radius,
      t.radialSegments,
      t.closed
    );
  }
}
class sf extends Ys {
  /**
   * Constructs a new mesh depth material.
   *
   * @param {Object} [parameters] - An object with one or more properties
   * defining the material's appearance. Any property of the material
   * (including any property from inherited materials) can be passed
   * in here. Color values can be passed any type of value accepted
   * by {@link Color#set}.
   */
  constructor(t) {
    super(), this.isMeshDepthMaterial = !0, this.type = "MeshDepthMaterial", this.depthPacking = Ju, this.map = null, this.alphaMap = null, this.displacementMap = null, this.displacementScale = 1, this.displacementBias = 0, this.wireframe = !1, this.wireframeLinewidth = 1, this.setValues(t);
  }
  copy(t) {
    return super.copy(t), this.depthPacking = t.depthPacking, this.map = t.map, this.alphaMap = t.alphaMap, this.displacementMap = t.displacementMap, this.displacementScale = t.displacementScale, this.displacementBias = t.displacementBias, this.wireframe = t.wireframe, this.wireframeLinewidth = t.wireframeLinewidth, this;
  }
}
class af extends Ys {
  /**
   * Constructs a new mesh distance material.
   *
   * @param {Object} [parameters] - An object with one or more properties
   * defining the material's appearance. Any property of the material
   * (including any property from inherited materials) can be passed
   * in here. Color values can be passed any type of value accepted
   * by {@link Color#set}.
   */
  constructor(t) {
    super(), this.isMeshDistanceMaterial = !0, this.type = "MeshDistanceMaterial", this.map = null, this.alphaMap = null, this.displacementMap = null, this.displacementScale = 1, this.displacementBias = 0, this.setValues(t);
  }
  copy(t) {
    return super.copy(t), this.map = t.map, this.alphaMap = t.alphaMap, this.displacementMap = t.displacementMap, this.displacementScale = t.displacementScale, this.displacementBias = t.displacementBias, this;
  }
}
class of extends Dl {
  /**
   * Constructs a new orthographic camera.
   *
   * @param {number} [left=-1] - The left plane of the camera's frustum.
   * @param {number} [right=1] - The right plane of the camera's frustum.
   * @param {number} [top=1] - The top plane of the camera's frustum.
   * @param {number} [bottom=-1] - The bottom plane of the camera's frustum.
   * @param {number} [near=0.1] - The camera's near plane.
   * @param {number} [far=2000] - The camera's far plane.
   */
  constructor(t = -1, e = 1, n = 1, r = -1, s = 0.1, a = 2e3) {
    super(), this.isOrthographicCamera = !0, this.type = "OrthographicCamera", this.zoom = 1, this.view = null, this.left = t, this.right = e, this.top = n, this.bottom = r, this.near = s, this.far = a, this.updateProjectionMatrix();
  }
  copy(t, e) {
    return super.copy(t, e), this.left = t.left, this.right = t.right, this.top = t.top, this.bottom = t.bottom, this.near = t.near, this.far = t.far, this.zoom = t.zoom, this.view = t.view === null ? null : Object.assign({}, t.view), this;
  }
  /**
   * Sets an offset in a larger frustum. This is useful for multi-window or
   * multi-monitor/multi-machine setups.
   *
   * @param {number} fullWidth - The full width of multiview setup.
   * @param {number} fullHeight - The full height of multiview setup.
   * @param {number} x - The horizontal offset of the subcamera.
   * @param {number} y - The vertical offset of the subcamera.
   * @param {number} width - The width of subcamera.
   * @param {number} height - The height of subcamera.
   * @see {@link PerspectiveCamera#setViewOffset}
   */
  setViewOffset(t, e, n, r, s, a) {
    this.view === null && (this.view = {
      enabled: !0,
      fullWidth: 1,
      fullHeight: 1,
      offsetX: 0,
      offsetY: 0,
      width: 1,
      height: 1
    }), this.view.enabled = !0, this.view.fullWidth = t, this.view.fullHeight = e, this.view.offsetX = n, this.view.offsetY = r, this.view.width = s, this.view.height = a, this.updateProjectionMatrix();
  }
  /**
   * Removes the view offset from the projection matrix.
   */
  clearViewOffset() {
    this.view !== null && (this.view.enabled = !1), this.updateProjectionMatrix();
  }
  /**
   * Updates the camera's projection matrix. Must be called after any change of
   * camera properties.
   */
  updateProjectionMatrix() {
    const t = (this.right - this.left) / (2 * this.zoom), e = (this.top - this.bottom) / (2 * this.zoom), n = (this.right + this.left) / 2, r = (this.top + this.bottom) / 2;
    let s = n - t, a = n + t, o = r + e, c = r - e;
    if (this.view !== null && this.view.enabled) {
      const l = (this.right - this.left) / this.view.fullWidth / this.zoom, u = (this.top - this.bottom) / this.view.fullHeight / this.zoom;
      s += l * this.view.offsetX, a = s + l * this.view.width, o -= u * this.view.offsetY, c = o - u * this.view.height;
    }
    this.projectionMatrix.makeOrthographic(s, a, o, c, this.near, this.far, this.coordinateSystem, this.reversedDepth), this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
  }
  toJSON(t) {
    const e = super.toJSON(t);
    return e.object.zoom = this.zoom, e.object.left = this.left, e.object.right = this.right, e.object.top = this.top, e.object.bottom = this.bottom, e.object.near = this.near, e.object.far = this.far, this.view !== null && (e.object.view = Object.assign({}, this.view)), e;
  }
}
class cf extends rn {
  /**
   * Constructs a new array camera.
   *
   * @param {Array<PerspectiveCamera>} [array=[]] - An array of perspective sub cameras.
   */
  constructor(t = []) {
    super(), this.isArrayCamera = !0, this.isMultiViewCamera = !1, this.cameras = t;
  }
}
function Pc(i, t, e, n) {
  const r = lf(n);
  switch (e) {
    // https://registry.khronos.org/OpenGL-Refpages/es3.0/html/glTexImage2D.xhtml
    case yl:
      return i * t;
    case ko:
      return i * t / r.components * r.byteLength;
    case Ho:
      return i * t / r.components * r.byteLength;
    case El:
      return i * t * 2 / r.components * r.byteLength;
    case Go:
      return i * t * 2 / r.components * r.byteLength;
    case Sl:
      return i * t * 3 / r.components * r.byteLength;
    case Mn:
      return i * t * 4 / r.components * r.byteLength;
    case Vo:
      return i * t * 4 / r.components * r.byteLength;
    // https://registry.khronos.org/webgl/extensions/WEBGL_compressed_texture_s3tc_srgb/
    case Ds:
    case Is:
      return Math.floor((i + 3) / 4) * Math.floor((t + 3) / 4) * 8;
    case Us:
    case Ns:
      return Math.floor((i + 3) / 4) * Math.floor((t + 3) / 4) * 16;
    // https://registry.khronos.org/webgl/extensions/WEBGL_compressed_texture_pvrtc/
    case ja:
    case eo:
      return Math.max(i, 16) * Math.max(t, 8) / 4;
    case Qa:
    case to:
      return Math.max(i, 8) * Math.max(t, 8) / 2;
    // https://registry.khronos.org/webgl/extensions/WEBGL_compressed_texture_etc/
    case no:
    case io:
      return Math.floor((i + 3) / 4) * Math.floor((t + 3) / 4) * 8;
    case ro:
      return Math.floor((i + 3) / 4) * Math.floor((t + 3) / 4) * 16;
    // https://registry.khronos.org/webgl/extensions/WEBGL_compressed_texture_astc/
    case so:
      return Math.floor((i + 3) / 4) * Math.floor((t + 3) / 4) * 16;
    case ao:
      return Math.floor((i + 4) / 5) * Math.floor((t + 3) / 4) * 16;
    case oo:
      return Math.floor((i + 4) / 5) * Math.floor((t + 4) / 5) * 16;
    case co:
      return Math.floor((i + 5) / 6) * Math.floor((t + 4) / 5) * 16;
    case lo:
      return Math.floor((i + 5) / 6) * Math.floor((t + 5) / 6) * 16;
    case uo:
      return Math.floor((i + 7) / 8) * Math.floor((t + 4) / 5) * 16;
    case ho:
      return Math.floor((i + 7) / 8) * Math.floor((t + 5) / 6) * 16;
    case fo:
      return Math.floor((i + 7) / 8) * Math.floor((t + 7) / 8) * 16;
    case po:
      return Math.floor((i + 9) / 10) * Math.floor((t + 4) / 5) * 16;
    case mo:
      return Math.floor((i + 9) / 10) * Math.floor((t + 5) / 6) * 16;
    case go:
      return Math.floor((i + 9) / 10) * Math.floor((t + 7) / 8) * 16;
    case _o:
      return Math.floor((i + 9) / 10) * Math.floor((t + 9) / 10) * 16;
    case vo:
      return Math.floor((i + 11) / 12) * Math.floor((t + 9) / 10) * 16;
    case xo:
      return Math.floor((i + 11) / 12) * Math.floor((t + 11) / 12) * 16;
    // https://registry.khronos.org/webgl/extensions/EXT_texture_compression_bptc/
    case Mo:
    case yo:
    case So:
      return Math.ceil(i / 4) * Math.ceil(t / 4) * 16;
    // https://registry.khronos.org/webgl/extensions/EXT_texture_compression_rgtc/
    case Eo:
    case bo:
      return Math.ceil(i / 4) * Math.ceil(t / 4) * 8;
    case To:
    case Ao:
      return Math.ceil(i / 4) * Math.ceil(t / 4) * 16;
  }
  throw new Error(
    `Unable to determine texture byte length for ${e} format.`
  );
}
function lf(i) {
  switch (i) {
    case Vn:
    case _l:
      return { byteLength: 1, components: 1 };
    case Wr:
    case vl:
    case es:
      return { byteLength: 2, components: 1 };
    case Bo:
    case zo:
      return { byteLength: 2, components: 4 };
    case Li:
    case Oo:
    case Tn:
      return { byteLength: 4, components: 1 };
    case xl:
    case Ml:
      return { byteLength: 4, components: 3 };
  }
  throw new Error(`Unknown texture type ${i}.`);
}
typeof __THREE_DEVTOOLS__ < "u" && __THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("register", { detail: {
  revision: Fo
} }));
typeof window < "u" && (window.__THREE__ ? console.warn("WARNING: Multiple instances of Three.js being imported.") : window.__THREE__ = Fo);
function kl() {
  let i = null, t = !1, e = null, n = null;
  function r(s, a) {
    e(s, a), n = i.requestAnimationFrame(r);
  }
  return {
    start: function() {
      t !== !0 && e !== null && (n = i.requestAnimationFrame(r), t = !0);
    },
    stop: function() {
      i.cancelAnimationFrame(n), t = !1;
    },
    setAnimationLoop: function(s) {
      e = s;
    },
    setContext: function(s) {
      i = s;
    }
  };
}
function uf(i) {
  const t = /* @__PURE__ */ new WeakMap();
  function e(o, c) {
    const l = o.array, u = o.usage, f = l.byteLength, d = i.createBuffer();
    i.bindBuffer(c, d), i.bufferData(c, l, u), o.onUploadCallback();
    let p;
    if (l instanceof Float32Array)
      p = i.FLOAT;
    else if (typeof Float16Array < "u" && l instanceof Float16Array)
      p = i.HALF_FLOAT;
    else if (l instanceof Uint16Array)
      o.isFloat16BufferAttribute ? p = i.HALF_FLOAT : p = i.UNSIGNED_SHORT;
    else if (l instanceof Int16Array)
      p = i.SHORT;
    else if (l instanceof Uint32Array)
      p = i.UNSIGNED_INT;
    else if (l instanceof Int32Array)
      p = i.INT;
    else if (l instanceof Int8Array)
      p = i.BYTE;
    else if (l instanceof Uint8Array)
      p = i.UNSIGNED_BYTE;
    else if (l instanceof Uint8ClampedArray)
      p = i.UNSIGNED_BYTE;
    else
      throw new Error("THREE.WebGLAttributes: Unsupported buffer data format: " + l);
    return {
      buffer: d,
      type: p,
      bytesPerElement: l.BYTES_PER_ELEMENT,
      version: o.version,
      size: f
    };
  }
  function n(o, c, l) {
    const u = c.array, f = c.updateRanges;
    if (i.bindBuffer(l, o), f.length === 0)
      i.bufferSubData(l, 0, u);
    else {
      f.sort((p, v) => p.start - v.start);
      let d = 0;
      for (let p = 1; p < f.length; p++) {
        const v = f[d], E = f[p];
        E.start <= v.start + v.count + 1 ? v.count = Math.max(
          v.count,
          E.start + E.count - v.start
        ) : (++d, f[d] = E);
      }
      f.length = d + 1;
      for (let p = 0, v = f.length; p < v; p++) {
        const E = f[p];
        i.bufferSubData(
          l,
          E.start * u.BYTES_PER_ELEMENT,
          u,
          E.start,
          E.count
        );
      }
      c.clearUpdateRanges();
    }
    c.onUploadCallback();
  }
  function r(o) {
    return o.isInterleavedBufferAttribute && (o = o.data), t.get(o);
  }
  function s(o) {
    o.isInterleavedBufferAttribute && (o = o.data);
    const c = t.get(o);
    c && (i.deleteBuffer(c.buffer), t.delete(o));
  }
  function a(o, c) {
    if (o.isInterleavedBufferAttribute && (o = o.data), o.isGLBufferAttribute) {
      const u = t.get(o);
      (!u || u.version < o.version) && t.set(o, {
        buffer: o.buffer,
        type: o.type,
        bytesPerElement: o.elementSize,
        version: o.version
      });
      return;
    }
    const l = t.get(o);
    if (l === void 0)
      t.set(o, e(o, c));
    else if (l.version < o.version) {
      if (l.size !== o.array.byteLength)
        throw new Error("THREE.WebGLAttributes: The size of the buffer attribute's array buffer does not match the original size. Resizing buffer attributes is not supported.");
      n(l.buffer, o, c), l.version = o.version;
    }
  }
  return {
    get: r,
    remove: s,
    update: a
  };
}
var hf = `#ifdef USE_ALPHAHASH
	if ( diffuseColor.a < getAlphaHashThreshold( vPosition ) ) discard;
#endif`, ff = `#ifdef USE_ALPHAHASH
	const float ALPHA_HASH_SCALE = 0.05;
	float hash2D( vec2 value ) {
		return fract( 1.0e4 * sin( 17.0 * value.x + 0.1 * value.y ) * ( 0.1 + abs( sin( 13.0 * value.y + value.x ) ) ) );
	}
	float hash3D( vec3 value ) {
		return hash2D( vec2( hash2D( value.xy ), value.z ) );
	}
	float getAlphaHashThreshold( vec3 position ) {
		float maxDeriv = max(
			length( dFdx( position.xyz ) ),
			length( dFdy( position.xyz ) )
		);
		float pixScale = 1.0 / ( ALPHA_HASH_SCALE * maxDeriv );
		vec2 pixScales = vec2(
			exp2( floor( log2( pixScale ) ) ),
			exp2( ceil( log2( pixScale ) ) )
		);
		vec2 alpha = vec2(
			hash3D( floor( pixScales.x * position.xyz ) ),
			hash3D( floor( pixScales.y * position.xyz ) )
		);
		float lerpFactor = fract( log2( pixScale ) );
		float x = ( 1.0 - lerpFactor ) * alpha.x + lerpFactor * alpha.y;
		float a = min( lerpFactor, 1.0 - lerpFactor );
		vec3 cases = vec3(
			x * x / ( 2.0 * a * ( 1.0 - a ) ),
			( x - 0.5 * a ) / ( 1.0 - a ),
			1.0 - ( ( 1.0 - x ) * ( 1.0 - x ) / ( 2.0 * a * ( 1.0 - a ) ) )
		);
		float threshold = ( x < ( 1.0 - a ) )
			? ( ( x < a ) ? cases.x : cases.y )
			: cases.z;
		return clamp( threshold , 1.0e-6, 1.0 );
	}
#endif`, df = `#ifdef USE_ALPHAMAP
	diffuseColor.a *= texture2D( alphaMap, vAlphaMapUv ).g;
#endif`, pf = `#ifdef USE_ALPHAMAP
	uniform sampler2D alphaMap;
#endif`, mf = `#ifdef USE_ALPHATEST
	#ifdef ALPHA_TO_COVERAGE
	diffuseColor.a = smoothstep( alphaTest, alphaTest + fwidth( diffuseColor.a ), diffuseColor.a );
	if ( diffuseColor.a == 0.0 ) discard;
	#else
	if ( diffuseColor.a < alphaTest ) discard;
	#endif
#endif`, gf = `#ifdef USE_ALPHATEST
	uniform float alphaTest;
#endif`, _f = `#ifdef USE_AOMAP
	float ambientOcclusion = ( texture2D( aoMap, vAoMapUv ).r - 1.0 ) * aoMapIntensity + 1.0;
	reflectedLight.indirectDiffuse *= ambientOcclusion;
	#if defined( USE_CLEARCOAT )
		clearcoatSpecularIndirect *= ambientOcclusion;
	#endif
	#if defined( USE_SHEEN )
		sheenSpecularIndirect *= ambientOcclusion;
	#endif
	#if defined( USE_ENVMAP ) && defined( STANDARD )
		float dotNV = saturate( dot( geometryNormal, geometryViewDir ) );
		reflectedLight.indirectSpecular *= computeSpecularOcclusion( dotNV, ambientOcclusion, material.roughness );
	#endif
#endif`, vf = `#ifdef USE_AOMAP
	uniform sampler2D aoMap;
	uniform float aoMapIntensity;
#endif`, xf = `#ifdef USE_BATCHING
	#if ! defined( GL_ANGLE_multi_draw )
	#define gl_DrawID _gl_DrawID
	uniform int _gl_DrawID;
	#endif
	uniform highp sampler2D batchingTexture;
	uniform highp usampler2D batchingIdTexture;
	mat4 getBatchingMatrix( const in float i ) {
		int size = textureSize( batchingTexture, 0 ).x;
		int j = int( i ) * 4;
		int x = j % size;
		int y = j / size;
		vec4 v1 = texelFetch( batchingTexture, ivec2( x, y ), 0 );
		vec4 v2 = texelFetch( batchingTexture, ivec2( x + 1, y ), 0 );
		vec4 v3 = texelFetch( batchingTexture, ivec2( x + 2, y ), 0 );
		vec4 v4 = texelFetch( batchingTexture, ivec2( x + 3, y ), 0 );
		return mat4( v1, v2, v3, v4 );
	}
	float getIndirectIndex( const in int i ) {
		int size = textureSize( batchingIdTexture, 0 ).x;
		int x = i % size;
		int y = i / size;
		return float( texelFetch( batchingIdTexture, ivec2( x, y ), 0 ).r );
	}
#endif
#ifdef USE_BATCHING_COLOR
	uniform sampler2D batchingColorTexture;
	vec3 getBatchingColor( const in float i ) {
		int size = textureSize( batchingColorTexture, 0 ).x;
		int j = int( i );
		int x = j % size;
		int y = j / size;
		return texelFetch( batchingColorTexture, ivec2( x, y ), 0 ).rgb;
	}
#endif`, Mf = `#ifdef USE_BATCHING
	mat4 batchingMatrix = getBatchingMatrix( getIndirectIndex( gl_DrawID ) );
#endif`, yf = `vec3 transformed = vec3( position );
#ifdef USE_ALPHAHASH
	vPosition = vec3( position );
#endif`, Sf = `vec3 objectNormal = vec3( normal );
#ifdef USE_TANGENT
	vec3 objectTangent = vec3( tangent.xyz );
#endif`, Ef = `float G_BlinnPhong_Implicit( ) {
	return 0.25;
}
float D_BlinnPhong( const in float shininess, const in float dotNH ) {
	return RECIPROCAL_PI * ( shininess * 0.5 + 1.0 ) * pow( dotNH, shininess );
}
vec3 BRDF_BlinnPhong( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in vec3 specularColor, const in float shininess ) {
	vec3 halfDir = normalize( lightDir + viewDir );
	float dotNH = saturate( dot( normal, halfDir ) );
	float dotVH = saturate( dot( viewDir, halfDir ) );
	vec3 F = F_Schlick( specularColor, 1.0, dotVH );
	float G = G_BlinnPhong_Implicit( );
	float D = D_BlinnPhong( shininess, dotNH );
	return F * ( G * D );
} // validated`, bf = `#ifdef USE_IRIDESCENCE
	const mat3 XYZ_TO_REC709 = mat3(
		 3.2404542, -0.9692660,  0.0556434,
		-1.5371385,  1.8760108, -0.2040259,
		-0.4985314,  0.0415560,  1.0572252
	);
	vec3 Fresnel0ToIor( vec3 fresnel0 ) {
		vec3 sqrtF0 = sqrt( fresnel0 );
		return ( vec3( 1.0 ) + sqrtF0 ) / ( vec3( 1.0 ) - sqrtF0 );
	}
	vec3 IorToFresnel0( vec3 transmittedIor, float incidentIor ) {
		return pow2( ( transmittedIor - vec3( incidentIor ) ) / ( transmittedIor + vec3( incidentIor ) ) );
	}
	float IorToFresnel0( float transmittedIor, float incidentIor ) {
		return pow2( ( transmittedIor - incidentIor ) / ( transmittedIor + incidentIor ));
	}
	vec3 evalSensitivity( float OPD, vec3 shift ) {
		float phase = 2.0 * PI * OPD * 1.0e-9;
		vec3 val = vec3( 5.4856e-13, 4.4201e-13, 5.2481e-13 );
		vec3 pos = vec3( 1.6810e+06, 1.7953e+06, 2.2084e+06 );
		vec3 var = vec3( 4.3278e+09, 9.3046e+09, 6.6121e+09 );
		vec3 xyz = val * sqrt( 2.0 * PI * var ) * cos( pos * phase + shift ) * exp( - pow2( phase ) * var );
		xyz.x += 9.7470e-14 * sqrt( 2.0 * PI * 4.5282e+09 ) * cos( 2.2399e+06 * phase + shift[ 0 ] ) * exp( - 4.5282e+09 * pow2( phase ) );
		xyz /= 1.0685e-7;
		vec3 rgb = XYZ_TO_REC709 * xyz;
		return rgb;
	}
	vec3 evalIridescence( float outsideIOR, float eta2, float cosTheta1, float thinFilmThickness, vec3 baseF0 ) {
		vec3 I;
		float iridescenceIOR = mix( outsideIOR, eta2, smoothstep( 0.0, 0.03, thinFilmThickness ) );
		float sinTheta2Sq = pow2( outsideIOR / iridescenceIOR ) * ( 1.0 - pow2( cosTheta1 ) );
		float cosTheta2Sq = 1.0 - sinTheta2Sq;
		if ( cosTheta2Sq < 0.0 ) {
			return vec3( 1.0 );
		}
		float cosTheta2 = sqrt( cosTheta2Sq );
		float R0 = IorToFresnel0( iridescenceIOR, outsideIOR );
		float R12 = F_Schlick( R0, 1.0, cosTheta1 );
		float T121 = 1.0 - R12;
		float phi12 = 0.0;
		if ( iridescenceIOR < outsideIOR ) phi12 = PI;
		float phi21 = PI - phi12;
		vec3 baseIOR = Fresnel0ToIor( clamp( baseF0, 0.0, 0.9999 ) );		vec3 R1 = IorToFresnel0( baseIOR, iridescenceIOR );
		vec3 R23 = F_Schlick( R1, 1.0, cosTheta2 );
		vec3 phi23 = vec3( 0.0 );
		if ( baseIOR[ 0 ] < iridescenceIOR ) phi23[ 0 ] = PI;
		if ( baseIOR[ 1 ] < iridescenceIOR ) phi23[ 1 ] = PI;
		if ( baseIOR[ 2 ] < iridescenceIOR ) phi23[ 2 ] = PI;
		float OPD = 2.0 * iridescenceIOR * thinFilmThickness * cosTheta2;
		vec3 phi = vec3( phi21 ) + phi23;
		vec3 R123 = clamp( R12 * R23, 1e-5, 0.9999 );
		vec3 r123 = sqrt( R123 );
		vec3 Rs = pow2( T121 ) * R23 / ( vec3( 1.0 ) - R123 );
		vec3 C0 = R12 + Rs;
		I = C0;
		vec3 Cm = Rs - T121;
		for ( int m = 1; m <= 2; ++ m ) {
			Cm *= r123;
			vec3 Sm = 2.0 * evalSensitivity( float( m ) * OPD, float( m ) * phi );
			I += Cm * Sm;
		}
		return max( I, vec3( 0.0 ) );
	}
#endif`, Tf = `#ifdef USE_BUMPMAP
	uniform sampler2D bumpMap;
	uniform float bumpScale;
	vec2 dHdxy_fwd() {
		vec2 dSTdx = dFdx( vBumpMapUv );
		vec2 dSTdy = dFdy( vBumpMapUv );
		float Hll = bumpScale * texture2D( bumpMap, vBumpMapUv ).x;
		float dBx = bumpScale * texture2D( bumpMap, vBumpMapUv + dSTdx ).x - Hll;
		float dBy = bumpScale * texture2D( bumpMap, vBumpMapUv + dSTdy ).x - Hll;
		return vec2( dBx, dBy );
	}
	vec3 perturbNormalArb( vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDirection ) {
		vec3 vSigmaX = normalize( dFdx( surf_pos.xyz ) );
		vec3 vSigmaY = normalize( dFdy( surf_pos.xyz ) );
		vec3 vN = surf_norm;
		vec3 R1 = cross( vSigmaY, vN );
		vec3 R2 = cross( vN, vSigmaX );
		float fDet = dot( vSigmaX, R1 ) * faceDirection;
		vec3 vGrad = sign( fDet ) * ( dHdxy.x * R1 + dHdxy.y * R2 );
		return normalize( abs( fDet ) * surf_norm - vGrad );
	}
#endif`, Af = `#if NUM_CLIPPING_PLANES > 0
	vec4 plane;
	#ifdef ALPHA_TO_COVERAGE
		float distanceToPlane, distanceGradient;
		float clipOpacity = 1.0;
		#pragma unroll_loop_start
		for ( int i = 0; i < UNION_CLIPPING_PLANES; i ++ ) {
			plane = clippingPlanes[ i ];
			distanceToPlane = - dot( vClipPosition, plane.xyz ) + plane.w;
			distanceGradient = fwidth( distanceToPlane ) / 2.0;
			clipOpacity *= smoothstep( - distanceGradient, distanceGradient, distanceToPlane );
			if ( clipOpacity == 0.0 ) discard;
		}
		#pragma unroll_loop_end
		#if UNION_CLIPPING_PLANES < NUM_CLIPPING_PLANES
			float unionClipOpacity = 1.0;
			#pragma unroll_loop_start
			for ( int i = UNION_CLIPPING_PLANES; i < NUM_CLIPPING_PLANES; i ++ ) {
				plane = clippingPlanes[ i ];
				distanceToPlane = - dot( vClipPosition, plane.xyz ) + plane.w;
				distanceGradient = fwidth( distanceToPlane ) / 2.0;
				unionClipOpacity *= 1.0 - smoothstep( - distanceGradient, distanceGradient, distanceToPlane );
			}
			#pragma unroll_loop_end
			clipOpacity *= 1.0 - unionClipOpacity;
		#endif
		diffuseColor.a *= clipOpacity;
		if ( diffuseColor.a == 0.0 ) discard;
	#else
		#pragma unroll_loop_start
		for ( int i = 0; i < UNION_CLIPPING_PLANES; i ++ ) {
			plane = clippingPlanes[ i ];
			if ( dot( vClipPosition, plane.xyz ) > plane.w ) discard;
		}
		#pragma unroll_loop_end
		#if UNION_CLIPPING_PLANES < NUM_CLIPPING_PLANES
			bool clipped = true;
			#pragma unroll_loop_start
			for ( int i = UNION_CLIPPING_PLANES; i < NUM_CLIPPING_PLANES; i ++ ) {
				plane = clippingPlanes[ i ];
				clipped = ( dot( vClipPosition, plane.xyz ) > plane.w ) && clipped;
			}
			#pragma unroll_loop_end
			if ( clipped ) discard;
		#endif
	#endif
#endif`, wf = `#if NUM_CLIPPING_PLANES > 0
	varying vec3 vClipPosition;
	uniform vec4 clippingPlanes[ NUM_CLIPPING_PLANES ];
#endif`, Rf = `#if NUM_CLIPPING_PLANES > 0
	varying vec3 vClipPosition;
#endif`, Cf = `#if NUM_CLIPPING_PLANES > 0
	vClipPosition = - mvPosition.xyz;
#endif`, Pf = `#if defined( USE_COLOR_ALPHA )
	diffuseColor *= vColor;
#elif defined( USE_COLOR )
	diffuseColor.rgb *= vColor;
#endif`, Lf = `#if defined( USE_COLOR_ALPHA )
	varying vec4 vColor;
#elif defined( USE_COLOR )
	varying vec3 vColor;
#endif`, Df = `#if defined( USE_COLOR_ALPHA )
	varying vec4 vColor;
#elif defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
	varying vec3 vColor;
#endif`, If = `#if defined( USE_COLOR_ALPHA )
	vColor = vec4( 1.0 );
#elif defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
	vColor = vec3( 1.0 );
#endif
#ifdef USE_COLOR
	vColor *= color;
#endif
#ifdef USE_INSTANCING_COLOR
	vColor.xyz *= instanceColor.xyz;
#endif
#ifdef USE_BATCHING_COLOR
	vec3 batchingColor = getBatchingColor( getIndirectIndex( gl_DrawID ) );
	vColor.xyz *= batchingColor.xyz;
#endif`, Uf = `#define PI 3.141592653589793
#define PI2 6.283185307179586
#define PI_HALF 1.5707963267948966
#define RECIPROCAL_PI 0.3183098861837907
#define RECIPROCAL_PI2 0.15915494309189535
#define EPSILON 1e-6
#ifndef saturate
#define saturate( a ) clamp( a, 0.0, 1.0 )
#endif
#define whiteComplement( a ) ( 1.0 - saturate( a ) )
float pow2( const in float x ) { return x*x; }
vec3 pow2( const in vec3 x ) { return x*x; }
float pow3( const in float x ) { return x*x*x; }
float pow4( const in float x ) { float x2 = x*x; return x2*x2; }
float max3( const in vec3 v ) { return max( max( v.x, v.y ), v.z ); }
float average( const in vec3 v ) { return dot( v, vec3( 0.3333333 ) ); }
highp float rand( const in vec2 uv ) {
	const highp float a = 12.9898, b = 78.233, c = 43758.5453;
	highp float dt = dot( uv.xy, vec2( a,b ) ), sn = mod( dt, PI );
	return fract( sin( sn ) * c );
}
#ifdef HIGH_PRECISION
	float precisionSafeLength( vec3 v ) { return length( v ); }
#else
	float precisionSafeLength( vec3 v ) {
		float maxComponent = max3( abs( v ) );
		return length( v / maxComponent ) * maxComponent;
	}
#endif
struct IncidentLight {
	vec3 color;
	vec3 direction;
	bool visible;
};
struct ReflectedLight {
	vec3 directDiffuse;
	vec3 directSpecular;
	vec3 indirectDiffuse;
	vec3 indirectSpecular;
};
#ifdef USE_ALPHAHASH
	varying vec3 vPosition;
#endif
vec3 transformDirection( in vec3 dir, in mat4 matrix ) {
	return normalize( ( matrix * vec4( dir, 0.0 ) ).xyz );
}
vec3 inverseTransformDirection( in vec3 dir, in mat4 matrix ) {
	return normalize( ( vec4( dir, 0.0 ) * matrix ).xyz );
}
mat3 transposeMat3( const in mat3 m ) {
	mat3 tmp;
	tmp[ 0 ] = vec3( m[ 0 ].x, m[ 1 ].x, m[ 2 ].x );
	tmp[ 1 ] = vec3( m[ 0 ].y, m[ 1 ].y, m[ 2 ].y );
	tmp[ 2 ] = vec3( m[ 0 ].z, m[ 1 ].z, m[ 2 ].z );
	return tmp;
}
bool isPerspectiveMatrix( mat4 m ) {
	return m[ 2 ][ 3 ] == - 1.0;
}
vec2 equirectUv( in vec3 dir ) {
	float u = atan( dir.z, dir.x ) * RECIPROCAL_PI2 + 0.5;
	float v = asin( clamp( dir.y, - 1.0, 1.0 ) ) * RECIPROCAL_PI + 0.5;
	return vec2( u, v );
}
vec3 BRDF_Lambert( const in vec3 diffuseColor ) {
	return RECIPROCAL_PI * diffuseColor;
}
vec3 F_Schlick( const in vec3 f0, const in float f90, const in float dotVH ) {
	float fresnel = exp2( ( - 5.55473 * dotVH - 6.98316 ) * dotVH );
	return f0 * ( 1.0 - fresnel ) + ( f90 * fresnel );
}
float F_Schlick( const in float f0, const in float f90, const in float dotVH ) {
	float fresnel = exp2( ( - 5.55473 * dotVH - 6.98316 ) * dotVH );
	return f0 * ( 1.0 - fresnel ) + ( f90 * fresnel );
} // validated`, Nf = `#ifdef ENVMAP_TYPE_CUBE_UV
	#define cubeUV_minMipLevel 4.0
	#define cubeUV_minTileSize 16.0
	float getFace( vec3 direction ) {
		vec3 absDirection = abs( direction );
		float face = - 1.0;
		if ( absDirection.x > absDirection.z ) {
			if ( absDirection.x > absDirection.y )
				face = direction.x > 0.0 ? 0.0 : 3.0;
			else
				face = direction.y > 0.0 ? 1.0 : 4.0;
		} else {
			if ( absDirection.z > absDirection.y )
				face = direction.z > 0.0 ? 2.0 : 5.0;
			else
				face = direction.y > 0.0 ? 1.0 : 4.0;
		}
		return face;
	}
	vec2 getUV( vec3 direction, float face ) {
		vec2 uv;
		if ( face == 0.0 ) {
			uv = vec2( direction.z, direction.y ) / abs( direction.x );
		} else if ( face == 1.0 ) {
			uv = vec2( - direction.x, - direction.z ) / abs( direction.y );
		} else if ( face == 2.0 ) {
			uv = vec2( - direction.x, direction.y ) / abs( direction.z );
		} else if ( face == 3.0 ) {
			uv = vec2( - direction.z, direction.y ) / abs( direction.x );
		} else if ( face == 4.0 ) {
			uv = vec2( - direction.x, direction.z ) / abs( direction.y );
		} else {
			uv = vec2( direction.x, direction.y ) / abs( direction.z );
		}
		return 0.5 * ( uv + 1.0 );
	}
	vec3 bilinearCubeUV( sampler2D envMap, vec3 direction, float mipInt ) {
		float face = getFace( direction );
		float filterInt = max( cubeUV_minMipLevel - mipInt, 0.0 );
		mipInt = max( mipInt, cubeUV_minMipLevel );
		float faceSize = exp2( mipInt );
		highp vec2 uv = getUV( direction, face ) * ( faceSize - 2.0 ) + 1.0;
		if ( face > 2.0 ) {
			uv.y += faceSize;
			face -= 3.0;
		}
		uv.x += face * faceSize;
		uv.x += filterInt * 3.0 * cubeUV_minTileSize;
		uv.y += 4.0 * ( exp2( CUBEUV_MAX_MIP ) - faceSize );
		uv.x *= CUBEUV_TEXEL_WIDTH;
		uv.y *= CUBEUV_TEXEL_HEIGHT;
		#ifdef texture2DGradEXT
			return texture2DGradEXT( envMap, uv, vec2( 0.0 ), vec2( 0.0 ) ).rgb;
		#else
			return texture2D( envMap, uv ).rgb;
		#endif
	}
	#define cubeUV_r0 1.0
	#define cubeUV_m0 - 2.0
	#define cubeUV_r1 0.8
	#define cubeUV_m1 - 1.0
	#define cubeUV_r4 0.4
	#define cubeUV_m4 2.0
	#define cubeUV_r5 0.305
	#define cubeUV_m5 3.0
	#define cubeUV_r6 0.21
	#define cubeUV_m6 4.0
	float roughnessToMip( float roughness ) {
		float mip = 0.0;
		if ( roughness >= cubeUV_r1 ) {
			mip = ( cubeUV_r0 - roughness ) * ( cubeUV_m1 - cubeUV_m0 ) / ( cubeUV_r0 - cubeUV_r1 ) + cubeUV_m0;
		} else if ( roughness >= cubeUV_r4 ) {
			mip = ( cubeUV_r1 - roughness ) * ( cubeUV_m4 - cubeUV_m1 ) / ( cubeUV_r1 - cubeUV_r4 ) + cubeUV_m1;
		} else if ( roughness >= cubeUV_r5 ) {
			mip = ( cubeUV_r4 - roughness ) * ( cubeUV_m5 - cubeUV_m4 ) / ( cubeUV_r4 - cubeUV_r5 ) + cubeUV_m4;
		} else if ( roughness >= cubeUV_r6 ) {
			mip = ( cubeUV_r5 - roughness ) * ( cubeUV_m6 - cubeUV_m5 ) / ( cubeUV_r5 - cubeUV_r6 ) + cubeUV_m5;
		} else {
			mip = - 2.0 * log2( 1.16 * roughness );		}
		return mip;
	}
	vec4 textureCubeUV( sampler2D envMap, vec3 sampleDir, float roughness ) {
		float mip = clamp( roughnessToMip( roughness ), cubeUV_m0, CUBEUV_MAX_MIP );
		float mipF = fract( mip );
		float mipInt = floor( mip );
		vec3 color0 = bilinearCubeUV( envMap, sampleDir, mipInt );
		if ( mipF == 0.0 ) {
			return vec4( color0, 1.0 );
		} else {
			vec3 color1 = bilinearCubeUV( envMap, sampleDir, mipInt + 1.0 );
			return vec4( mix( color0, color1, mipF ), 1.0 );
		}
	}
#endif`, Ff = `vec3 transformedNormal = objectNormal;
#ifdef USE_TANGENT
	vec3 transformedTangent = objectTangent;
#endif
#ifdef USE_BATCHING
	mat3 bm = mat3( batchingMatrix );
	transformedNormal /= vec3( dot( bm[ 0 ], bm[ 0 ] ), dot( bm[ 1 ], bm[ 1 ] ), dot( bm[ 2 ], bm[ 2 ] ) );
	transformedNormal = bm * transformedNormal;
	#ifdef USE_TANGENT
		transformedTangent = bm * transformedTangent;
	#endif
#endif
#ifdef USE_INSTANCING
	mat3 im = mat3( instanceMatrix );
	transformedNormal /= vec3( dot( im[ 0 ], im[ 0 ] ), dot( im[ 1 ], im[ 1 ] ), dot( im[ 2 ], im[ 2 ] ) );
	transformedNormal = im * transformedNormal;
	#ifdef USE_TANGENT
		transformedTangent = im * transformedTangent;
	#endif
#endif
transformedNormal = normalMatrix * transformedNormal;
#ifdef FLIP_SIDED
	transformedNormal = - transformedNormal;
#endif
#ifdef USE_TANGENT
	transformedTangent = ( modelViewMatrix * vec4( transformedTangent, 0.0 ) ).xyz;
	#ifdef FLIP_SIDED
		transformedTangent = - transformedTangent;
	#endif
#endif`, Of = `#ifdef USE_DISPLACEMENTMAP
	uniform sampler2D displacementMap;
	uniform float displacementScale;
	uniform float displacementBias;
#endif`, Bf = `#ifdef USE_DISPLACEMENTMAP
	transformed += normalize( objectNormal ) * ( texture2D( displacementMap, vDisplacementMapUv ).x * displacementScale + displacementBias );
#endif`, zf = `#ifdef USE_EMISSIVEMAP
	vec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv );
	#ifdef DECODE_VIDEO_TEXTURE_EMISSIVE
		emissiveColor = sRGBTransferEOTF( emissiveColor );
	#endif
	totalEmissiveRadiance *= emissiveColor.rgb;
#endif`, kf = `#ifdef USE_EMISSIVEMAP
	uniform sampler2D emissiveMap;
#endif`, Hf = "gl_FragColor = linearToOutputTexel( gl_FragColor );", Gf = `vec4 LinearTransferOETF( in vec4 value ) {
	return value;
}
vec4 sRGBTransferEOTF( in vec4 value ) {
	return vec4( mix( pow( value.rgb * 0.9478672986 + vec3( 0.0521327014 ), vec3( 2.4 ) ), value.rgb * 0.0773993808, vec3( lessThanEqual( value.rgb, vec3( 0.04045 ) ) ) ), value.a );
}
vec4 sRGBTransferOETF( in vec4 value ) {
	return vec4( mix( pow( value.rgb, vec3( 0.41666 ) ) * 1.055 - vec3( 0.055 ), value.rgb * 12.92, vec3( lessThanEqual( value.rgb, vec3( 0.0031308 ) ) ) ), value.a );
}`, Vf = `#ifdef USE_ENVMAP
	#ifdef ENV_WORLDPOS
		vec3 cameraToFrag;
		if ( isOrthographic ) {
			cameraToFrag = normalize( vec3( - viewMatrix[ 0 ][ 2 ], - viewMatrix[ 1 ][ 2 ], - viewMatrix[ 2 ][ 2 ] ) );
		} else {
			cameraToFrag = normalize( vWorldPosition - cameraPosition );
		}
		vec3 worldNormal = inverseTransformDirection( normal, viewMatrix );
		#ifdef ENVMAP_MODE_REFLECTION
			vec3 reflectVec = reflect( cameraToFrag, worldNormal );
		#else
			vec3 reflectVec = refract( cameraToFrag, worldNormal, refractionRatio );
		#endif
	#else
		vec3 reflectVec = vReflect;
	#endif
	#ifdef ENVMAP_TYPE_CUBE
		vec4 envColor = textureCube( envMap, envMapRotation * vec3( flipEnvMap * reflectVec.x, reflectVec.yz ) );
	#else
		vec4 envColor = vec4( 0.0 );
	#endif
	#ifdef ENVMAP_BLENDING_MULTIPLY
		outgoingLight = mix( outgoingLight, outgoingLight * envColor.xyz, specularStrength * reflectivity );
	#elif defined( ENVMAP_BLENDING_MIX )
		outgoingLight = mix( outgoingLight, envColor.xyz, specularStrength * reflectivity );
	#elif defined( ENVMAP_BLENDING_ADD )
		outgoingLight += envColor.xyz * specularStrength * reflectivity;
	#endif
#endif`, Wf = `#ifdef USE_ENVMAP
	uniform float envMapIntensity;
	uniform float flipEnvMap;
	uniform mat3 envMapRotation;
	#ifdef ENVMAP_TYPE_CUBE
		uniform samplerCube envMap;
	#else
		uniform sampler2D envMap;
	#endif

#endif`, Xf = `#ifdef USE_ENVMAP
	uniform float reflectivity;
	#if defined( USE_BUMPMAP ) || defined( USE_NORMALMAP ) || defined( PHONG ) || defined( LAMBERT )
		#define ENV_WORLDPOS
	#endif
	#ifdef ENV_WORLDPOS
		varying vec3 vWorldPosition;
		uniform float refractionRatio;
	#else
		varying vec3 vReflect;
	#endif
#endif`, qf = `#ifdef USE_ENVMAP
	#if defined( USE_BUMPMAP ) || defined( USE_NORMALMAP ) || defined( PHONG ) || defined( LAMBERT )
		#define ENV_WORLDPOS
	#endif
	#ifdef ENV_WORLDPOS

		varying vec3 vWorldPosition;
	#else
		varying vec3 vReflect;
		uniform float refractionRatio;
	#endif
#endif`, Yf = `#ifdef USE_ENVMAP
	#ifdef ENV_WORLDPOS
		vWorldPosition = worldPosition.xyz;
	#else
		vec3 cameraToVertex;
		if ( isOrthographic ) {
			cameraToVertex = normalize( vec3( - viewMatrix[ 0 ][ 2 ], - viewMatrix[ 1 ][ 2 ], - viewMatrix[ 2 ][ 2 ] ) );
		} else {
			cameraToVertex = normalize( worldPosition.xyz - cameraPosition );
		}
		vec3 worldNormal = inverseTransformDirection( transformedNormal, viewMatrix );
		#ifdef ENVMAP_MODE_REFLECTION
			vReflect = reflect( cameraToVertex, worldNormal );
		#else
			vReflect = refract( cameraToVertex, worldNormal, refractionRatio );
		#endif
	#endif
#endif`, $f = `#ifdef USE_FOG
	vFogDepth = - mvPosition.z;
#endif`, Kf = `#ifdef USE_FOG
	varying float vFogDepth;
#endif`, Zf = `#ifdef USE_FOG
	#ifdef FOG_EXP2
		float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
	#else
		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
	#endif
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`, Jf = `#ifdef USE_FOG
	uniform vec3 fogColor;
	varying float vFogDepth;
	#ifdef FOG_EXP2
		uniform float fogDensity;
	#else
		uniform float fogNear;
		uniform float fogFar;
	#endif
#endif`, Qf = `#ifdef USE_GRADIENTMAP
	uniform sampler2D gradientMap;
#endif
vec3 getGradientIrradiance( vec3 normal, vec3 lightDirection ) {
	float dotNL = dot( normal, lightDirection );
	vec2 coord = vec2( dotNL * 0.5 + 0.5, 0.0 );
	#ifdef USE_GRADIENTMAP
		return vec3( texture2D( gradientMap, coord ).r );
	#else
		vec2 fw = fwidth( coord ) * 0.5;
		return mix( vec3( 0.7 ), vec3( 1.0 ), smoothstep( 0.7 - fw.x, 0.7 + fw.x, coord.x ) );
	#endif
}`, jf = `#ifdef USE_LIGHTMAP
	uniform sampler2D lightMap;
	uniform float lightMapIntensity;
#endif`, td = `LambertMaterial material;
material.diffuseColor = diffuseColor.rgb;
material.specularStrength = specularStrength;`, ed = `varying vec3 vViewPosition;
struct LambertMaterial {
	vec3 diffuseColor;
	float specularStrength;
};
void RE_Direct_Lambert( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 irradiance = dotNL * directLight.color;
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectDiffuse_Lambert( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct				RE_Direct_Lambert
#define RE_IndirectDiffuse		RE_IndirectDiffuse_Lambert`, nd = `uniform bool receiveShadow;
uniform vec3 ambientLightColor;
#if defined( USE_LIGHT_PROBES )
	uniform vec3 lightProbe[ 9 ];
#endif
vec3 shGetIrradianceAt( in vec3 normal, in vec3 shCoefficients[ 9 ] ) {
	float x = normal.x, y = normal.y, z = normal.z;
	vec3 result = shCoefficients[ 0 ] * 0.886227;
	result += shCoefficients[ 1 ] * 2.0 * 0.511664 * y;
	result += shCoefficients[ 2 ] * 2.0 * 0.511664 * z;
	result += shCoefficients[ 3 ] * 2.0 * 0.511664 * x;
	result += shCoefficients[ 4 ] * 2.0 * 0.429043 * x * y;
	result += shCoefficients[ 5 ] * 2.0 * 0.429043 * y * z;
	result += shCoefficients[ 6 ] * ( 0.743125 * z * z - 0.247708 );
	result += shCoefficients[ 7 ] * 2.0 * 0.429043 * x * z;
	result += shCoefficients[ 8 ] * 0.429043 * ( x * x - y * y );
	return result;
}
vec3 getLightProbeIrradiance( const in vec3 lightProbe[ 9 ], const in vec3 normal ) {
	vec3 worldNormal = inverseTransformDirection( normal, viewMatrix );
	vec3 irradiance = shGetIrradianceAt( worldNormal, lightProbe );
	return irradiance;
}
vec3 getAmbientLightIrradiance( const in vec3 ambientLightColor ) {
	vec3 irradiance = ambientLightColor;
	return irradiance;
}
float getDistanceAttenuation( const in float lightDistance, const in float cutoffDistance, const in float decayExponent ) {
	float distanceFalloff = 1.0 / max( pow( lightDistance, decayExponent ), 0.01 );
	if ( cutoffDistance > 0.0 ) {
		distanceFalloff *= pow2( saturate( 1.0 - pow4( lightDistance / cutoffDistance ) ) );
	}
	return distanceFalloff;
}
float getSpotAttenuation( const in float coneCosine, const in float penumbraCosine, const in float angleCosine ) {
	return smoothstep( coneCosine, penumbraCosine, angleCosine );
}
#if NUM_DIR_LIGHTS > 0
	struct DirectionalLight {
		vec3 direction;
		vec3 color;
	};
	uniform DirectionalLight directionalLights[ NUM_DIR_LIGHTS ];
	void getDirectionalLightInfo( const in DirectionalLight directionalLight, out IncidentLight light ) {
		light.color = directionalLight.color;
		light.direction = directionalLight.direction;
		light.visible = true;
	}
#endif
#if NUM_POINT_LIGHTS > 0
	struct PointLight {
		vec3 position;
		vec3 color;
		float distance;
		float decay;
	};
	uniform PointLight pointLights[ NUM_POINT_LIGHTS ];
	void getPointLightInfo( const in PointLight pointLight, const in vec3 geometryPosition, out IncidentLight light ) {
		vec3 lVector = pointLight.position - geometryPosition;
		light.direction = normalize( lVector );
		float lightDistance = length( lVector );
		light.color = pointLight.color;
		light.color *= getDistanceAttenuation( lightDistance, pointLight.distance, pointLight.decay );
		light.visible = ( light.color != vec3( 0.0 ) );
	}
#endif
#if NUM_SPOT_LIGHTS > 0
	struct SpotLight {
		vec3 position;
		vec3 direction;
		vec3 color;
		float distance;
		float decay;
		float coneCos;
		float penumbraCos;
	};
	uniform SpotLight spotLights[ NUM_SPOT_LIGHTS ];
	void getSpotLightInfo( const in SpotLight spotLight, const in vec3 geometryPosition, out IncidentLight light ) {
		vec3 lVector = spotLight.position - geometryPosition;
		light.direction = normalize( lVector );
		float angleCos = dot( light.direction, spotLight.direction );
		float spotAttenuation = getSpotAttenuation( spotLight.coneCos, spotLight.penumbraCos, angleCos );
		if ( spotAttenuation > 0.0 ) {
			float lightDistance = length( lVector );
			light.color = spotLight.color * spotAttenuation;
			light.color *= getDistanceAttenuation( lightDistance, spotLight.distance, spotLight.decay );
			light.visible = ( light.color != vec3( 0.0 ) );
		} else {
			light.color = vec3( 0.0 );
			light.visible = false;
		}
	}
#endif
#if NUM_RECT_AREA_LIGHTS > 0
	struct RectAreaLight {
		vec3 color;
		vec3 position;
		vec3 halfWidth;
		vec3 halfHeight;
	};
	uniform sampler2D ltc_1;	uniform sampler2D ltc_2;
	uniform RectAreaLight rectAreaLights[ NUM_RECT_AREA_LIGHTS ];
#endif
#if NUM_HEMI_LIGHTS > 0
	struct HemisphereLight {
		vec3 direction;
		vec3 skyColor;
		vec3 groundColor;
	};
	uniform HemisphereLight hemisphereLights[ NUM_HEMI_LIGHTS ];
	vec3 getHemisphereLightIrradiance( const in HemisphereLight hemiLight, const in vec3 normal ) {
		float dotNL = dot( normal, hemiLight.direction );
		float hemiDiffuseWeight = 0.5 * dotNL + 0.5;
		vec3 irradiance = mix( hemiLight.groundColor, hemiLight.skyColor, hemiDiffuseWeight );
		return irradiance;
	}
#endif`, id = `#ifdef USE_ENVMAP
	vec3 getIBLIrradiance( const in vec3 normal ) {
		#ifdef ENVMAP_TYPE_CUBE_UV
			vec3 worldNormal = inverseTransformDirection( normal, viewMatrix );
			vec4 envMapColor = textureCubeUV( envMap, envMapRotation * worldNormal, 1.0 );
			return PI * envMapColor.rgb * envMapIntensity;
		#else
			return vec3( 0.0 );
		#endif
	}
	vec3 getIBLRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness ) {
		#ifdef ENVMAP_TYPE_CUBE_UV
			vec3 reflectVec = reflect( - viewDir, normal );
			reflectVec = normalize( mix( reflectVec, normal, roughness * roughness) );
			reflectVec = inverseTransformDirection( reflectVec, viewMatrix );
			vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );
			return envMapColor.rgb * envMapIntensity;
		#else
			return vec3( 0.0 );
		#endif
	}
	#ifdef USE_ANISOTROPY
		vec3 getIBLAnisotropyRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness, const in vec3 bitangent, const in float anisotropy ) {
			#ifdef ENVMAP_TYPE_CUBE_UV
				vec3 bentNormal = cross( bitangent, viewDir );
				bentNormal = normalize( cross( bentNormal, bitangent ) );
				bentNormal = normalize( mix( bentNormal, normal, pow2( pow2( 1.0 - anisotropy * ( 1.0 - roughness ) ) ) ) );
				return getIBLRadiance( viewDir, bentNormal, roughness );
			#else
				return vec3( 0.0 );
			#endif
		}
	#endif
#endif`, rd = `ToonMaterial material;
material.diffuseColor = diffuseColor.rgb;`, sd = `varying vec3 vViewPosition;
struct ToonMaterial {
	vec3 diffuseColor;
};
void RE_Direct_Toon( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
	vec3 irradiance = getGradientIrradiance( geometryNormal, directLight.direction ) * directLight.color;
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectDiffuse_Toon( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct				RE_Direct_Toon
#define RE_IndirectDiffuse		RE_IndirectDiffuse_Toon`, ad = `BlinnPhongMaterial material;
material.diffuseColor = diffuseColor.rgb;
material.specularColor = specular;
material.specularShininess = shininess;
material.specularStrength = specularStrength;`, od = `varying vec3 vViewPosition;
struct BlinnPhongMaterial {
	vec3 diffuseColor;
	vec3 specularColor;
	float specularShininess;
	float specularStrength;
};
void RE_Direct_BlinnPhong( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in BlinnPhongMaterial material, inout ReflectedLight reflectedLight ) {
	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 irradiance = dotNL * directLight.color;
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
	reflectedLight.directSpecular += irradiance * BRDF_BlinnPhong( directLight.direction, geometryViewDir, geometryNormal, material.specularColor, material.specularShininess ) * material.specularStrength;
}
void RE_IndirectDiffuse_BlinnPhong( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in BlinnPhongMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct				RE_Direct_BlinnPhong
#define RE_IndirectDiffuse		RE_IndirectDiffuse_BlinnPhong`, cd = `PhysicalMaterial material;
material.diffuseColor = diffuseColor.rgb * ( 1.0 - metalnessFactor );
vec3 dxy = max( abs( dFdx( nonPerturbedNormal ) ), abs( dFdy( nonPerturbedNormal ) ) );
float geometryRoughness = max( max( dxy.x, dxy.y ), dxy.z );
material.roughness = max( roughnessFactor, 0.0525 );material.roughness += geometryRoughness;
material.roughness = min( material.roughness, 1.0 );
#ifdef IOR
	material.ior = ior;
	#ifdef USE_SPECULAR
		float specularIntensityFactor = specularIntensity;
		vec3 specularColorFactor = specularColor;
		#ifdef USE_SPECULAR_COLORMAP
			specularColorFactor *= texture2D( specularColorMap, vSpecularColorMapUv ).rgb;
		#endif
		#ifdef USE_SPECULAR_INTENSITYMAP
			specularIntensityFactor *= texture2D( specularIntensityMap, vSpecularIntensityMapUv ).a;
		#endif
		material.specularF90 = mix( specularIntensityFactor, 1.0, metalnessFactor );
	#else
		float specularIntensityFactor = 1.0;
		vec3 specularColorFactor = vec3( 1.0 );
		material.specularF90 = 1.0;
	#endif
	material.specularColor = mix( min( pow2( ( material.ior - 1.0 ) / ( material.ior + 1.0 ) ) * specularColorFactor, vec3( 1.0 ) ) * specularIntensityFactor, diffuseColor.rgb, metalnessFactor );
#else
	material.specularColor = mix( vec3( 0.04 ), diffuseColor.rgb, metalnessFactor );
	material.specularF90 = 1.0;
#endif
#ifdef USE_CLEARCOAT
	material.clearcoat = clearcoat;
	material.clearcoatRoughness = clearcoatRoughness;
	material.clearcoatF0 = vec3( 0.04 );
	material.clearcoatF90 = 1.0;
	#ifdef USE_CLEARCOATMAP
		material.clearcoat *= texture2D( clearcoatMap, vClearcoatMapUv ).x;
	#endif
	#ifdef USE_CLEARCOAT_ROUGHNESSMAP
		material.clearcoatRoughness *= texture2D( clearcoatRoughnessMap, vClearcoatRoughnessMapUv ).y;
	#endif
	material.clearcoat = saturate( material.clearcoat );	material.clearcoatRoughness = max( material.clearcoatRoughness, 0.0525 );
	material.clearcoatRoughness += geometryRoughness;
	material.clearcoatRoughness = min( material.clearcoatRoughness, 1.0 );
#endif
#ifdef USE_DISPERSION
	material.dispersion = dispersion;
#endif
#ifdef USE_IRIDESCENCE
	material.iridescence = iridescence;
	material.iridescenceIOR = iridescenceIOR;
	#ifdef USE_IRIDESCENCEMAP
		material.iridescence *= texture2D( iridescenceMap, vIridescenceMapUv ).r;
	#endif
	#ifdef USE_IRIDESCENCE_THICKNESSMAP
		material.iridescenceThickness = (iridescenceThicknessMaximum - iridescenceThicknessMinimum) * texture2D( iridescenceThicknessMap, vIridescenceThicknessMapUv ).g + iridescenceThicknessMinimum;
	#else
		material.iridescenceThickness = iridescenceThicknessMaximum;
	#endif
#endif
#ifdef USE_SHEEN
	material.sheenColor = sheenColor;
	#ifdef USE_SHEEN_COLORMAP
		material.sheenColor *= texture2D( sheenColorMap, vSheenColorMapUv ).rgb;
	#endif
	material.sheenRoughness = clamp( sheenRoughness, 0.07, 1.0 );
	#ifdef USE_SHEEN_ROUGHNESSMAP
		material.sheenRoughness *= texture2D( sheenRoughnessMap, vSheenRoughnessMapUv ).a;
	#endif
#endif
#ifdef USE_ANISOTROPY
	#ifdef USE_ANISOTROPYMAP
		mat2 anisotropyMat = mat2( anisotropyVector.x, anisotropyVector.y, - anisotropyVector.y, anisotropyVector.x );
		vec3 anisotropyPolar = texture2D( anisotropyMap, vAnisotropyMapUv ).rgb;
		vec2 anisotropyV = anisotropyMat * normalize( 2.0 * anisotropyPolar.rg - vec2( 1.0 ) ) * anisotropyPolar.b;
	#else
		vec2 anisotropyV = anisotropyVector;
	#endif
	material.anisotropy = length( anisotropyV );
	if( material.anisotropy == 0.0 ) {
		anisotropyV = vec2( 1.0, 0.0 );
	} else {
		anisotropyV /= material.anisotropy;
		material.anisotropy = saturate( material.anisotropy );
	}
	material.alphaT = mix( pow2( material.roughness ), 1.0, pow2( material.anisotropy ) );
	material.anisotropyT = tbn[ 0 ] * anisotropyV.x + tbn[ 1 ] * anisotropyV.y;
	material.anisotropyB = tbn[ 1 ] * anisotropyV.x - tbn[ 0 ] * anisotropyV.y;
#endif`, ld = `struct PhysicalMaterial {
	vec3 diffuseColor;
	float roughness;
	vec3 specularColor;
	float specularF90;
	float dispersion;
	#ifdef USE_CLEARCOAT
		float clearcoat;
		float clearcoatRoughness;
		vec3 clearcoatF0;
		float clearcoatF90;
	#endif
	#ifdef USE_IRIDESCENCE
		float iridescence;
		float iridescenceIOR;
		float iridescenceThickness;
		vec3 iridescenceFresnel;
		vec3 iridescenceF0;
	#endif
	#ifdef USE_SHEEN
		vec3 sheenColor;
		float sheenRoughness;
	#endif
	#ifdef IOR
		float ior;
	#endif
	#ifdef USE_TRANSMISSION
		float transmission;
		float transmissionAlpha;
		float thickness;
		float attenuationDistance;
		vec3 attenuationColor;
	#endif
	#ifdef USE_ANISOTROPY
		float anisotropy;
		float alphaT;
		vec3 anisotropyT;
		vec3 anisotropyB;
	#endif
};
vec3 clearcoatSpecularDirect = vec3( 0.0 );
vec3 clearcoatSpecularIndirect = vec3( 0.0 );
vec3 sheenSpecularDirect = vec3( 0.0 );
vec3 sheenSpecularIndirect = vec3(0.0 );
vec3 Schlick_to_F0( const in vec3 f, const in float f90, const in float dotVH ) {
    float x = clamp( 1.0 - dotVH, 0.0, 1.0 );
    float x2 = x * x;
    float x5 = clamp( x * x2 * x2, 0.0, 0.9999 );
    return ( f - vec3( f90 ) * x5 ) / ( 1.0 - x5 );
}
float V_GGX_SmithCorrelated( const in float alpha, const in float dotNL, const in float dotNV ) {
	float a2 = pow2( alpha );
	float gv = dotNL * sqrt( a2 + ( 1.0 - a2 ) * pow2( dotNV ) );
	float gl = dotNV * sqrt( a2 + ( 1.0 - a2 ) * pow2( dotNL ) );
	return 0.5 / max( gv + gl, EPSILON );
}
float D_GGX( const in float alpha, const in float dotNH ) {
	float a2 = pow2( alpha );
	float denom = pow2( dotNH ) * ( a2 - 1.0 ) + 1.0;
	return RECIPROCAL_PI * a2 / pow2( denom );
}
#ifdef USE_ANISOTROPY
	float V_GGX_SmithCorrelated_Anisotropic( const in float alphaT, const in float alphaB, const in float dotTV, const in float dotBV, const in float dotTL, const in float dotBL, const in float dotNV, const in float dotNL ) {
		float gv = dotNL * length( vec3( alphaT * dotTV, alphaB * dotBV, dotNV ) );
		float gl = dotNV * length( vec3( alphaT * dotTL, alphaB * dotBL, dotNL ) );
		float v = 0.5 / ( gv + gl );
		return saturate(v);
	}
	float D_GGX_Anisotropic( const in float alphaT, const in float alphaB, const in float dotNH, const in float dotTH, const in float dotBH ) {
		float a2 = alphaT * alphaB;
		highp vec3 v = vec3( alphaB * dotTH, alphaT * dotBH, a2 * dotNH );
		highp float v2 = dot( v, v );
		float w2 = a2 / v2;
		return RECIPROCAL_PI * a2 * pow2 ( w2 );
	}
#endif
#ifdef USE_CLEARCOAT
	vec3 BRDF_GGX_Clearcoat( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in PhysicalMaterial material) {
		vec3 f0 = material.clearcoatF0;
		float f90 = material.clearcoatF90;
		float roughness = material.clearcoatRoughness;
		float alpha = pow2( roughness );
		vec3 halfDir = normalize( lightDir + viewDir );
		float dotNL = saturate( dot( normal, lightDir ) );
		float dotNV = saturate( dot( normal, viewDir ) );
		float dotNH = saturate( dot( normal, halfDir ) );
		float dotVH = saturate( dot( viewDir, halfDir ) );
		vec3 F = F_Schlick( f0, f90, dotVH );
		float V = V_GGX_SmithCorrelated( alpha, dotNL, dotNV );
		float D = D_GGX( alpha, dotNH );
		return F * ( V * D );
	}
#endif
vec3 BRDF_GGX( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in PhysicalMaterial material ) {
	vec3 f0 = material.specularColor;
	float f90 = material.specularF90;
	float roughness = material.roughness;
	float alpha = pow2( roughness );
	vec3 halfDir = normalize( lightDir + viewDir );
	float dotNL = saturate( dot( normal, lightDir ) );
	float dotNV = saturate( dot( normal, viewDir ) );
	float dotNH = saturate( dot( normal, halfDir ) );
	float dotVH = saturate( dot( viewDir, halfDir ) );
	vec3 F = F_Schlick( f0, f90, dotVH );
	#ifdef USE_IRIDESCENCE
		F = mix( F, material.iridescenceFresnel, material.iridescence );
	#endif
	#ifdef USE_ANISOTROPY
		float dotTL = dot( material.anisotropyT, lightDir );
		float dotTV = dot( material.anisotropyT, viewDir );
		float dotTH = dot( material.anisotropyT, halfDir );
		float dotBL = dot( material.anisotropyB, lightDir );
		float dotBV = dot( material.anisotropyB, viewDir );
		float dotBH = dot( material.anisotropyB, halfDir );
		float V = V_GGX_SmithCorrelated_Anisotropic( material.alphaT, alpha, dotTV, dotBV, dotTL, dotBL, dotNV, dotNL );
		float D = D_GGX_Anisotropic( material.alphaT, alpha, dotNH, dotTH, dotBH );
	#else
		float V = V_GGX_SmithCorrelated( alpha, dotNL, dotNV );
		float D = D_GGX( alpha, dotNH );
	#endif
	return F * ( V * D );
}
vec2 LTC_Uv( const in vec3 N, const in vec3 V, const in float roughness ) {
	const float LUT_SIZE = 64.0;
	const float LUT_SCALE = ( LUT_SIZE - 1.0 ) / LUT_SIZE;
	const float LUT_BIAS = 0.5 / LUT_SIZE;
	float dotNV = saturate( dot( N, V ) );
	vec2 uv = vec2( roughness, sqrt( 1.0 - dotNV ) );
	uv = uv * LUT_SCALE + LUT_BIAS;
	return uv;
}
float LTC_ClippedSphereFormFactor( const in vec3 f ) {
	float l = length( f );
	return max( ( l * l + f.z ) / ( l + 1.0 ), 0.0 );
}
vec3 LTC_EdgeVectorFormFactor( const in vec3 v1, const in vec3 v2 ) {
	float x = dot( v1, v2 );
	float y = abs( x );
	float a = 0.8543985 + ( 0.4965155 + 0.0145206 * y ) * y;
	float b = 3.4175940 + ( 4.1616724 + y ) * y;
	float v = a / b;
	float theta_sintheta = ( x > 0.0 ) ? v : 0.5 * inversesqrt( max( 1.0 - x * x, 1e-7 ) ) - v;
	return cross( v1, v2 ) * theta_sintheta;
}
vec3 LTC_Evaluate( const in vec3 N, const in vec3 V, const in vec3 P, const in mat3 mInv, const in vec3 rectCoords[ 4 ] ) {
	vec3 v1 = rectCoords[ 1 ] - rectCoords[ 0 ];
	vec3 v2 = rectCoords[ 3 ] - rectCoords[ 0 ];
	vec3 lightNormal = cross( v1, v2 );
	if( dot( lightNormal, P - rectCoords[ 0 ] ) < 0.0 ) return vec3( 0.0 );
	vec3 T1, T2;
	T1 = normalize( V - N * dot( V, N ) );
	T2 = - cross( N, T1 );
	mat3 mat = mInv * transposeMat3( mat3( T1, T2, N ) );
	vec3 coords[ 4 ];
	coords[ 0 ] = mat * ( rectCoords[ 0 ] - P );
	coords[ 1 ] = mat * ( rectCoords[ 1 ] - P );
	coords[ 2 ] = mat * ( rectCoords[ 2 ] - P );
	coords[ 3 ] = mat * ( rectCoords[ 3 ] - P );
	coords[ 0 ] = normalize( coords[ 0 ] );
	coords[ 1 ] = normalize( coords[ 1 ] );
	coords[ 2 ] = normalize( coords[ 2 ] );
	coords[ 3 ] = normalize( coords[ 3 ] );
	vec3 vectorFormFactor = vec3( 0.0 );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 0 ], coords[ 1 ] );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 1 ], coords[ 2 ] );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 2 ], coords[ 3 ] );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 3 ], coords[ 0 ] );
	float result = LTC_ClippedSphereFormFactor( vectorFormFactor );
	return vec3( result );
}
#if defined( USE_SHEEN )
float D_Charlie( float roughness, float dotNH ) {
	float alpha = pow2( roughness );
	float invAlpha = 1.0 / alpha;
	float cos2h = dotNH * dotNH;
	float sin2h = max( 1.0 - cos2h, 0.0078125 );
	return ( 2.0 + invAlpha ) * pow( sin2h, invAlpha * 0.5 ) / ( 2.0 * PI );
}
float V_Neubelt( float dotNV, float dotNL ) {
	return saturate( 1.0 / ( 4.0 * ( dotNL + dotNV - dotNL * dotNV ) ) );
}
vec3 BRDF_Sheen( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, vec3 sheenColor, const in float sheenRoughness ) {
	vec3 halfDir = normalize( lightDir + viewDir );
	float dotNL = saturate( dot( normal, lightDir ) );
	float dotNV = saturate( dot( normal, viewDir ) );
	float dotNH = saturate( dot( normal, halfDir ) );
	float D = D_Charlie( sheenRoughness, dotNH );
	float V = V_Neubelt( dotNV, dotNL );
	return sheenColor * ( D * V );
}
#endif
float IBLSheenBRDF( const in vec3 normal, const in vec3 viewDir, const in float roughness ) {
	float dotNV = saturate( dot( normal, viewDir ) );
	float r2 = roughness * roughness;
	float a = roughness < 0.25 ? -339.2 * r2 + 161.4 * roughness - 25.9 : -8.48 * r2 + 14.3 * roughness - 9.95;
	float b = roughness < 0.25 ? 44.0 * r2 - 23.7 * roughness + 3.26 : 1.97 * r2 - 3.27 * roughness + 0.72;
	float DG = exp( a * dotNV + b ) + ( roughness < 0.25 ? 0.0 : 0.1 * ( roughness - 0.25 ) );
	return saturate( DG * RECIPROCAL_PI );
}
vec2 DFGApprox( const in vec3 normal, const in vec3 viewDir, const in float roughness ) {
	float dotNV = saturate( dot( normal, viewDir ) );
	const vec4 c0 = vec4( - 1, - 0.0275, - 0.572, 0.022 );
	const vec4 c1 = vec4( 1, 0.0425, 1.04, - 0.04 );
	vec4 r = roughness * c0 + c1;
	float a004 = min( r.x * r.x, exp2( - 9.28 * dotNV ) ) * r.x + r.y;
	vec2 fab = vec2( - 1.04, 1.04 ) * a004 + r.zw;
	return fab;
}
vec3 EnvironmentBRDF( const in vec3 normal, const in vec3 viewDir, const in vec3 specularColor, const in float specularF90, const in float roughness ) {
	vec2 fab = DFGApprox( normal, viewDir, roughness );
	return specularColor * fab.x + specularF90 * fab.y;
}
#ifdef USE_IRIDESCENCE
void computeMultiscatteringIridescence( const in vec3 normal, const in vec3 viewDir, const in vec3 specularColor, const in float specularF90, const in float iridescence, const in vec3 iridescenceF0, const in float roughness, inout vec3 singleScatter, inout vec3 multiScatter ) {
#else
void computeMultiscattering( const in vec3 normal, const in vec3 viewDir, const in vec3 specularColor, const in float specularF90, const in float roughness, inout vec3 singleScatter, inout vec3 multiScatter ) {
#endif
	vec2 fab = DFGApprox( normal, viewDir, roughness );
	#ifdef USE_IRIDESCENCE
		vec3 Fr = mix( specularColor, iridescenceF0, iridescence );
	#else
		vec3 Fr = specularColor;
	#endif
	vec3 FssEss = Fr * fab.x + specularF90 * fab.y;
	float Ess = fab.x + fab.y;
	float Ems = 1.0 - Ess;
	vec3 Favg = Fr + ( 1.0 - Fr ) * 0.047619;	vec3 Fms = FssEss * Favg / ( 1.0 - Ems * Favg );
	singleScatter += FssEss;
	multiScatter += Fms * Ems;
}
#if NUM_RECT_AREA_LIGHTS > 0
	void RE_Direct_RectArea_Physical( const in RectAreaLight rectAreaLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
		vec3 normal = geometryNormal;
		vec3 viewDir = geometryViewDir;
		vec3 position = geometryPosition;
		vec3 lightPos = rectAreaLight.position;
		vec3 halfWidth = rectAreaLight.halfWidth;
		vec3 halfHeight = rectAreaLight.halfHeight;
		vec3 lightColor = rectAreaLight.color;
		float roughness = material.roughness;
		vec3 rectCoords[ 4 ];
		rectCoords[ 0 ] = lightPos + halfWidth - halfHeight;		rectCoords[ 1 ] = lightPos - halfWidth - halfHeight;
		rectCoords[ 2 ] = lightPos - halfWidth + halfHeight;
		rectCoords[ 3 ] = lightPos + halfWidth + halfHeight;
		vec2 uv = LTC_Uv( normal, viewDir, roughness );
		vec4 t1 = texture2D( ltc_1, uv );
		vec4 t2 = texture2D( ltc_2, uv );
		mat3 mInv = mat3(
			vec3( t1.x, 0, t1.y ),
			vec3(    0, 1,    0 ),
			vec3( t1.z, 0, t1.w )
		);
		vec3 fresnel = ( material.specularColor * t2.x + ( vec3( 1.0 ) - material.specularColor ) * t2.y );
		reflectedLight.directSpecular += lightColor * fresnel * LTC_Evaluate( normal, viewDir, position, mInv, rectCoords );
		reflectedLight.directDiffuse += lightColor * material.diffuseColor * LTC_Evaluate( normal, viewDir, position, mat3( 1.0 ), rectCoords );
	}
#endif
void RE_Direct_Physical( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 irradiance = dotNL * directLight.color;
	#ifdef USE_CLEARCOAT
		float dotNLcc = saturate( dot( geometryClearcoatNormal, directLight.direction ) );
		vec3 ccIrradiance = dotNLcc * directLight.color;
		clearcoatSpecularDirect += ccIrradiance * BRDF_GGX_Clearcoat( directLight.direction, geometryViewDir, geometryClearcoatNormal, material );
	#endif
	#ifdef USE_SHEEN
		sheenSpecularDirect += irradiance * BRDF_Sheen( directLight.direction, geometryViewDir, geometryNormal, material.sheenColor, material.sheenRoughness );
	#endif
	reflectedLight.directSpecular += irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectDiffuse_Physical( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectSpecular_Physical( const in vec3 radiance, const in vec3 irradiance, const in vec3 clearcoatRadiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
	#ifdef USE_CLEARCOAT
		clearcoatSpecularIndirect += clearcoatRadiance * EnvironmentBRDF( geometryClearcoatNormal, geometryViewDir, material.clearcoatF0, material.clearcoatF90, material.clearcoatRoughness );
	#endif
	#ifdef USE_SHEEN
		sheenSpecularIndirect += irradiance * material.sheenColor * IBLSheenBRDF( geometryNormal, geometryViewDir, material.sheenRoughness );
	#endif
	vec3 singleScattering = vec3( 0.0 );
	vec3 multiScattering = vec3( 0.0 );
	vec3 cosineWeightedIrradiance = irradiance * RECIPROCAL_PI;
	#ifdef USE_IRIDESCENCE
		computeMultiscatteringIridescence( geometryNormal, geometryViewDir, material.specularColor, material.specularF90, material.iridescence, material.iridescenceFresnel, material.roughness, singleScattering, multiScattering );
	#else
		computeMultiscattering( geometryNormal, geometryViewDir, material.specularColor, material.specularF90, material.roughness, singleScattering, multiScattering );
	#endif
	vec3 totalScattering = singleScattering + multiScattering;
	vec3 diffuse = material.diffuseColor * ( 1.0 - max( max( totalScattering.r, totalScattering.g ), totalScattering.b ) );
	reflectedLight.indirectSpecular += radiance * singleScattering;
	reflectedLight.indirectSpecular += multiScattering * cosineWeightedIrradiance;
	reflectedLight.indirectDiffuse += diffuse * cosineWeightedIrradiance;
}
#define RE_Direct				RE_Direct_Physical
#define RE_Direct_RectArea		RE_Direct_RectArea_Physical
#define RE_IndirectDiffuse		RE_IndirectDiffuse_Physical
#define RE_IndirectSpecular		RE_IndirectSpecular_Physical
float computeSpecularOcclusion( const in float dotNV, const in float ambientOcclusion, const in float roughness ) {
	return saturate( pow( dotNV + ambientOcclusion, exp2( - 16.0 * roughness - 1.0 ) ) - 1.0 + ambientOcclusion );
}`, ud = `
vec3 geometryPosition = - vViewPosition;
vec3 geometryNormal = normal;
vec3 geometryViewDir = ( isOrthographic ) ? vec3( 0, 0, 1 ) : normalize( vViewPosition );
vec3 geometryClearcoatNormal = vec3( 0.0 );
#ifdef USE_CLEARCOAT
	geometryClearcoatNormal = clearcoatNormal;
#endif
#ifdef USE_IRIDESCENCE
	float dotNVi = saturate( dot( normal, geometryViewDir ) );
	if ( material.iridescenceThickness == 0.0 ) {
		material.iridescence = 0.0;
	} else {
		material.iridescence = saturate( material.iridescence );
	}
	if ( material.iridescence > 0.0 ) {
		material.iridescenceFresnel = evalIridescence( 1.0, material.iridescenceIOR, dotNVi, material.iridescenceThickness, material.specularColor );
		material.iridescenceF0 = Schlick_to_F0( material.iridescenceFresnel, 1.0, dotNVi );
	}
#endif
IncidentLight directLight;
#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )
	PointLight pointLight;
	#if defined( USE_SHADOWMAP ) && NUM_POINT_LIGHT_SHADOWS > 0
	PointLightShadow pointLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
		pointLight = pointLights[ i ];
		getPointLightInfo( pointLight, geometryPosition, directLight );
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_POINT_LIGHT_SHADOWS )
		pointLightShadow = pointLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getPointShadow( pointShadowMap[ i ], pointLightShadow.shadowMapSize, pointLightShadow.shadowIntensity, pointLightShadow.shadowBias, pointLightShadow.shadowRadius, vPointShadowCoord[ i ], pointLightShadow.shadowCameraNear, pointLightShadow.shadowCameraFar ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )
	SpotLight spotLight;
	vec4 spotColor;
	vec3 spotLightCoord;
	bool inSpotLightMap;
	#if defined( USE_SHADOWMAP ) && NUM_SPOT_LIGHT_SHADOWS > 0
	SpotLightShadow spotLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ ) {
		spotLight = spotLights[ i ];
		getSpotLightInfo( spotLight, geometryPosition, directLight );
		#if ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS )
		#define SPOT_LIGHT_MAP_INDEX UNROLLED_LOOP_INDEX
		#elif ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
		#define SPOT_LIGHT_MAP_INDEX NUM_SPOT_LIGHT_MAPS
		#else
		#define SPOT_LIGHT_MAP_INDEX ( UNROLLED_LOOP_INDEX - NUM_SPOT_LIGHT_SHADOWS + NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS )
		#endif
		#if ( SPOT_LIGHT_MAP_INDEX < NUM_SPOT_LIGHT_MAPS )
			spotLightCoord = vSpotLightCoord[ i ].xyz / vSpotLightCoord[ i ].w;
			inSpotLightMap = all( lessThan( abs( spotLightCoord * 2. - 1. ), vec3( 1.0 ) ) );
			spotColor = texture2D( spotLightMap[ SPOT_LIGHT_MAP_INDEX ], spotLightCoord.xy );
			directLight.color = inSpotLightMap ? directLight.color * spotColor.rgb : directLight.color;
		#endif
		#undef SPOT_LIGHT_MAP_INDEX
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
		spotLightShadow = spotLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( spotShadowMap[ i ], spotLightShadow.shadowMapSize, spotLightShadow.shadowIntensity, spotLightShadow.shadowBias, spotLightShadow.shadowRadius, vSpotLightCoord[ i ] ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
	DirectionalLight directionalLight;
	#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
	DirectionalLightShadow directionalLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
		directionalLight = directionalLights[ i ];
		getDirectionalLightInfo( directionalLight, directLight );
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )
		directionalLightShadow = directionalLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_RECT_AREA_LIGHTS > 0 ) && defined( RE_Direct_RectArea )
	RectAreaLight rectAreaLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_RECT_AREA_LIGHTS; i ++ ) {
		rectAreaLight = rectAreaLights[ i ];
		RE_Direct_RectArea( rectAreaLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if defined( RE_IndirectDiffuse )
	vec3 iblIrradiance = vec3( 0.0 );
	vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );
	#if defined( USE_LIGHT_PROBES )
		irradiance += getLightProbeIrradiance( lightProbe, geometryNormal );
	#endif
	#if ( NUM_HEMI_LIGHTS > 0 )
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ ) {
			irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );
		}
		#pragma unroll_loop_end
	#endif
#endif
#if defined( RE_IndirectSpecular )
	vec3 radiance = vec3( 0.0 );
	vec3 clearcoatRadiance = vec3( 0.0 );
#endif`, hd = `#if defined( RE_IndirectDiffuse )
	#ifdef USE_LIGHTMAP
		vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );
		vec3 lightMapIrradiance = lightMapTexel.rgb * lightMapIntensity;
		irradiance += lightMapIrradiance;
	#endif
	#if defined( USE_ENVMAP ) && defined( STANDARD ) && defined( ENVMAP_TYPE_CUBE_UV )
		iblIrradiance += getIBLIrradiance( geometryNormal );
	#endif
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
	#ifdef USE_ANISOTROPY
		radiance += getIBLAnisotropyRadiance( geometryViewDir, geometryNormal, material.roughness, material.anisotropyB, material.anisotropy );
	#else
		radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
	#endif
	#ifdef USE_CLEARCOAT
		clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness );
	#endif
#endif`, fd = `#if defined( RE_IndirectDiffuse )
	RE_IndirectDiffuse( irradiance, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif
#if defined( RE_IndirectSpecular )
	RE_IndirectSpecular( radiance, iblIrradiance, clearcoatRadiance, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif`, dd = `#if defined( USE_LOGARITHMIC_DEPTH_BUFFER )
	gl_FragDepth = vIsPerspective == 0.0 ? gl_FragCoord.z : log2( vFragDepth ) * logDepthBufFC * 0.5;
#endif`, pd = `#if defined( USE_LOGARITHMIC_DEPTH_BUFFER )
	uniform float logDepthBufFC;
	varying float vFragDepth;
	varying float vIsPerspective;
#endif`, md = `#ifdef USE_LOGARITHMIC_DEPTH_BUFFER
	varying float vFragDepth;
	varying float vIsPerspective;
#endif`, gd = `#ifdef USE_LOGARITHMIC_DEPTH_BUFFER
	vFragDepth = 1.0 + gl_Position.w;
	vIsPerspective = float( isPerspectiveMatrix( projectionMatrix ) );
#endif`, _d = `#ifdef USE_MAP
	vec4 sampledDiffuseColor = texture2D( map, vMapUv );
	#ifdef DECODE_VIDEO_TEXTURE
		sampledDiffuseColor = sRGBTransferEOTF( sampledDiffuseColor );
	#endif
	diffuseColor *= sampledDiffuseColor;
#endif`, vd = `#ifdef USE_MAP
	uniform sampler2D map;
#endif`, xd = `#if defined( USE_MAP ) || defined( USE_ALPHAMAP )
	#if defined( USE_POINTS_UV )
		vec2 uv = vUv;
	#else
		vec2 uv = ( uvTransform * vec3( gl_PointCoord.x, 1.0 - gl_PointCoord.y, 1 ) ).xy;
	#endif
#endif
#ifdef USE_MAP
	diffuseColor *= texture2D( map, uv );
#endif
#ifdef USE_ALPHAMAP
	diffuseColor.a *= texture2D( alphaMap, uv ).g;
#endif`, Md = `#if defined( USE_POINTS_UV )
	varying vec2 vUv;
#else
	#if defined( USE_MAP ) || defined( USE_ALPHAMAP )
		uniform mat3 uvTransform;
	#endif
#endif
#ifdef USE_MAP
	uniform sampler2D map;
#endif
#ifdef USE_ALPHAMAP
	uniform sampler2D alphaMap;
#endif`, yd = `float metalnessFactor = metalness;
#ifdef USE_METALNESSMAP
	vec4 texelMetalness = texture2D( metalnessMap, vMetalnessMapUv );
	metalnessFactor *= texelMetalness.b;
#endif`, Sd = `#ifdef USE_METALNESSMAP
	uniform sampler2D metalnessMap;
#endif`, Ed = `#ifdef USE_INSTANCING_MORPH
	float morphTargetInfluences[ MORPHTARGETS_COUNT ];
	float morphTargetBaseInfluence = texelFetch( morphTexture, ivec2( 0, gl_InstanceID ), 0 ).r;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		morphTargetInfluences[i] =  texelFetch( morphTexture, ivec2( i + 1, gl_InstanceID ), 0 ).r;
	}
#endif`, bd = `#if defined( USE_MORPHCOLORS )
	vColor *= morphTargetBaseInfluence;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		#if defined( USE_COLOR_ALPHA )
			if ( morphTargetInfluences[ i ] != 0.0 ) vColor += getMorph( gl_VertexID, i, 2 ) * morphTargetInfluences[ i ];
		#elif defined( USE_COLOR )
			if ( morphTargetInfluences[ i ] != 0.0 ) vColor += getMorph( gl_VertexID, i, 2 ).rgb * morphTargetInfluences[ i ];
		#endif
	}
#endif`, Td = `#ifdef USE_MORPHNORMALS
	objectNormal *= morphTargetBaseInfluence;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		if ( morphTargetInfluences[ i ] != 0.0 ) objectNormal += getMorph( gl_VertexID, i, 1 ).xyz * morphTargetInfluences[ i ];
	}
#endif`, Ad = `#ifdef USE_MORPHTARGETS
	#ifndef USE_INSTANCING_MORPH
		uniform float morphTargetBaseInfluence;
		uniform float morphTargetInfluences[ MORPHTARGETS_COUNT ];
	#endif
	uniform sampler2DArray morphTargetsTexture;
	uniform ivec2 morphTargetsTextureSize;
	vec4 getMorph( const in int vertexIndex, const in int morphTargetIndex, const in int offset ) {
		int texelIndex = vertexIndex * MORPHTARGETS_TEXTURE_STRIDE + offset;
		int y = texelIndex / morphTargetsTextureSize.x;
		int x = texelIndex - y * morphTargetsTextureSize.x;
		ivec3 morphUV = ivec3( x, y, morphTargetIndex );
		return texelFetch( morphTargetsTexture, morphUV, 0 );
	}
#endif`, wd = `#ifdef USE_MORPHTARGETS
	transformed *= morphTargetBaseInfluence;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		if ( morphTargetInfluences[ i ] != 0.0 ) transformed += getMorph( gl_VertexID, i, 0 ).xyz * morphTargetInfluences[ i ];
	}
#endif`, Rd = `float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;
#ifdef FLAT_SHADED
	vec3 fdx = dFdx( vViewPosition );
	vec3 fdy = dFdy( vViewPosition );
	vec3 normal = normalize( cross( fdx, fdy ) );
#else
	vec3 normal = normalize( vNormal );
	#ifdef DOUBLE_SIDED
		normal *= faceDirection;
	#endif
#endif
#if defined( USE_NORMALMAP_TANGENTSPACE ) || defined( USE_CLEARCOAT_NORMALMAP ) || defined( USE_ANISOTROPY )
	#ifdef USE_TANGENT
		mat3 tbn = mat3( normalize( vTangent ), normalize( vBitangent ), normal );
	#else
		mat3 tbn = getTangentFrame( - vViewPosition, normal,
		#if defined( USE_NORMALMAP )
			vNormalMapUv
		#elif defined( USE_CLEARCOAT_NORMALMAP )
			vClearcoatNormalMapUv
		#else
			vUv
		#endif
		);
	#endif
	#if defined( DOUBLE_SIDED ) && ! defined( FLAT_SHADED )
		tbn[0] *= faceDirection;
		tbn[1] *= faceDirection;
	#endif
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	#ifdef USE_TANGENT
		mat3 tbn2 = mat3( normalize( vTangent ), normalize( vBitangent ), normal );
	#else
		mat3 tbn2 = getTangentFrame( - vViewPosition, normal, vClearcoatNormalMapUv );
	#endif
	#if defined( DOUBLE_SIDED ) && ! defined( FLAT_SHADED )
		tbn2[0] *= faceDirection;
		tbn2[1] *= faceDirection;
	#endif
#endif
vec3 nonPerturbedNormal = normal;`, Cd = `#ifdef USE_NORMALMAP_OBJECTSPACE
	normal = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
	#ifdef FLIP_SIDED
		normal = - normal;
	#endif
	#ifdef DOUBLE_SIDED
		normal = normal * faceDirection;
	#endif
	normal = normalize( normalMatrix * normal );
#elif defined( USE_NORMALMAP_TANGENTSPACE )
	vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
	mapN.xy *= normalScale;
	normal = normalize( tbn * mapN );
#elif defined( USE_BUMPMAP )
	normal = perturbNormalArb( - vViewPosition, normal, dHdxy_fwd(), faceDirection );
#endif`, Pd = `#ifndef FLAT_SHADED
	varying vec3 vNormal;
	#ifdef USE_TANGENT
		varying vec3 vTangent;
		varying vec3 vBitangent;
	#endif
#endif`, Ld = `#ifndef FLAT_SHADED
	varying vec3 vNormal;
	#ifdef USE_TANGENT
		varying vec3 vTangent;
		varying vec3 vBitangent;
	#endif
#endif`, Dd = `#ifndef FLAT_SHADED
	vNormal = normalize( transformedNormal );
	#ifdef USE_TANGENT
		vTangent = normalize( transformedTangent );
		vBitangent = normalize( cross( vNormal, vTangent ) * tangent.w );
	#endif
#endif`, Id = `#ifdef USE_NORMALMAP
	uniform sampler2D normalMap;
	uniform vec2 normalScale;
#endif
#ifdef USE_NORMALMAP_OBJECTSPACE
	uniform mat3 normalMatrix;
#endif
#if ! defined ( USE_TANGENT ) && ( defined ( USE_NORMALMAP_TANGENTSPACE ) || defined ( USE_CLEARCOAT_NORMALMAP ) || defined( USE_ANISOTROPY ) )
	mat3 getTangentFrame( vec3 eye_pos, vec3 surf_norm, vec2 uv ) {
		vec3 q0 = dFdx( eye_pos.xyz );
		vec3 q1 = dFdy( eye_pos.xyz );
		vec2 st0 = dFdx( uv.st );
		vec2 st1 = dFdy( uv.st );
		vec3 N = surf_norm;
		vec3 q1perp = cross( q1, N );
		vec3 q0perp = cross( N, q0 );
		vec3 T = q1perp * st0.x + q0perp * st1.x;
		vec3 B = q1perp * st0.y + q0perp * st1.y;
		float det = max( dot( T, T ), dot( B, B ) );
		float scale = ( det == 0.0 ) ? 0.0 : inversesqrt( det );
		return mat3( T * scale, B * scale, N );
	}
#endif`, Ud = `#ifdef USE_CLEARCOAT
	vec3 clearcoatNormal = nonPerturbedNormal;
#endif`, Nd = `#ifdef USE_CLEARCOAT_NORMALMAP
	vec3 clearcoatMapN = texture2D( clearcoatNormalMap, vClearcoatNormalMapUv ).xyz * 2.0 - 1.0;
	clearcoatMapN.xy *= clearcoatNormalScale;
	clearcoatNormal = normalize( tbn2 * clearcoatMapN );
#endif`, Fd = `#ifdef USE_CLEARCOATMAP
	uniform sampler2D clearcoatMap;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	uniform sampler2D clearcoatNormalMap;
	uniform vec2 clearcoatNormalScale;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	uniform sampler2D clearcoatRoughnessMap;
#endif`, Od = `#ifdef USE_IRIDESCENCEMAP
	uniform sampler2D iridescenceMap;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	uniform sampler2D iridescenceThicknessMap;
#endif`, Bd = `#ifdef OPAQUE
diffuseColor.a = 1.0;
#endif
#ifdef USE_TRANSMISSION
diffuseColor.a *= material.transmissionAlpha;
#endif
gl_FragColor = vec4( outgoingLight, diffuseColor.a );`, zd = `vec3 packNormalToRGB( const in vec3 normal ) {
	return normalize( normal ) * 0.5 + 0.5;
}
vec3 unpackRGBToNormal( const in vec3 rgb ) {
	return 2.0 * rgb.xyz - 1.0;
}
const float PackUpscale = 256. / 255.;const float UnpackDownscale = 255. / 256.;const float ShiftRight8 = 1. / 256.;
const float Inv255 = 1. / 255.;
const vec4 PackFactors = vec4( 1.0, 256.0, 256.0 * 256.0, 256.0 * 256.0 * 256.0 );
const vec2 UnpackFactors2 = vec2( UnpackDownscale, 1.0 / PackFactors.g );
const vec3 UnpackFactors3 = vec3( UnpackDownscale / PackFactors.rg, 1.0 / PackFactors.b );
const vec4 UnpackFactors4 = vec4( UnpackDownscale / PackFactors.rgb, 1.0 / PackFactors.a );
vec4 packDepthToRGBA( const in float v ) {
	if( v <= 0.0 )
		return vec4( 0., 0., 0., 0. );
	if( v >= 1.0 )
		return vec4( 1., 1., 1., 1. );
	float vuf;
	float af = modf( v * PackFactors.a, vuf );
	float bf = modf( vuf * ShiftRight8, vuf );
	float gf = modf( vuf * ShiftRight8, vuf );
	return vec4( vuf * Inv255, gf * PackUpscale, bf * PackUpscale, af );
}
vec3 packDepthToRGB( const in float v ) {
	if( v <= 0.0 )
		return vec3( 0., 0., 0. );
	if( v >= 1.0 )
		return vec3( 1., 1., 1. );
	float vuf;
	float bf = modf( v * PackFactors.b, vuf );
	float gf = modf( vuf * ShiftRight8, vuf );
	return vec3( vuf * Inv255, gf * PackUpscale, bf );
}
vec2 packDepthToRG( const in float v ) {
	if( v <= 0.0 )
		return vec2( 0., 0. );
	if( v >= 1.0 )
		return vec2( 1., 1. );
	float vuf;
	float gf = modf( v * 256., vuf );
	return vec2( vuf * Inv255, gf );
}
float unpackRGBAToDepth( const in vec4 v ) {
	return dot( v, UnpackFactors4 );
}
float unpackRGBToDepth( const in vec3 v ) {
	return dot( v, UnpackFactors3 );
}
float unpackRGToDepth( const in vec2 v ) {
	return v.r * UnpackFactors2.r + v.g * UnpackFactors2.g;
}
vec4 pack2HalfToRGBA( const in vec2 v ) {
	vec4 r = vec4( v.x, fract( v.x * 255.0 ), v.y, fract( v.y * 255.0 ) );
	return vec4( r.x - r.y / 255.0, r.y, r.z - r.w / 255.0, r.w );
}
vec2 unpackRGBATo2Half( const in vec4 v ) {
	return vec2( v.x + ( v.y / 255.0 ), v.z + ( v.w / 255.0 ) );
}
float viewZToOrthographicDepth( const in float viewZ, const in float near, const in float far ) {
	return ( viewZ + near ) / ( near - far );
}
float orthographicDepthToViewZ( const in float depth, const in float near, const in float far ) {
	return depth * ( near - far ) - near;
}
float viewZToPerspectiveDepth( const in float viewZ, const in float near, const in float far ) {
	return ( ( near + viewZ ) * far ) / ( ( far - near ) * viewZ );
}
float perspectiveDepthToViewZ( const in float depth, const in float near, const in float far ) {
	return ( near * far ) / ( ( far - near ) * depth - far );
}`, kd = `#ifdef PREMULTIPLIED_ALPHA
	gl_FragColor.rgb *= gl_FragColor.a;
#endif`, Hd = `vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
	mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
	mvPosition = instanceMatrix * mvPosition;
#endif
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;`, Gd = `#ifdef DITHERING
	gl_FragColor.rgb = dithering( gl_FragColor.rgb );
#endif`, Vd = `#ifdef DITHERING
	vec3 dithering( vec3 color ) {
		float grid_position = rand( gl_FragCoord.xy );
		vec3 dither_shift_RGB = vec3( 0.25 / 255.0, -0.25 / 255.0, 0.25 / 255.0 );
		dither_shift_RGB = mix( 2.0 * dither_shift_RGB, -2.0 * dither_shift_RGB, grid_position );
		return color + dither_shift_RGB;
	}
#endif`, Wd = `float roughnessFactor = roughness;
#ifdef USE_ROUGHNESSMAP
	vec4 texelRoughness = texture2D( roughnessMap, vRoughnessMapUv );
	roughnessFactor *= texelRoughness.g;
#endif`, Xd = `#ifdef USE_ROUGHNESSMAP
	uniform sampler2D roughnessMap;
#endif`, qd = `#if NUM_SPOT_LIGHT_COORDS > 0
	varying vec4 vSpotLightCoord[ NUM_SPOT_LIGHT_COORDS ];
#endif
#if NUM_SPOT_LIGHT_MAPS > 0
	uniform sampler2D spotLightMap[ NUM_SPOT_LIGHT_MAPS ];
#endif
#ifdef USE_SHADOWMAP
	#if NUM_DIR_LIGHT_SHADOWS > 0
		uniform sampler2D directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];
		varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];
		struct DirectionalLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform DirectionalLightShadow directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS ];
	#endif
	#if NUM_SPOT_LIGHT_SHADOWS > 0
		uniform sampler2D spotShadowMap[ NUM_SPOT_LIGHT_SHADOWS ];
		struct SpotLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform SpotLightShadow spotLightShadows[ NUM_SPOT_LIGHT_SHADOWS ];
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
		uniform sampler2D pointShadowMap[ NUM_POINT_LIGHT_SHADOWS ];
		varying vec4 vPointShadowCoord[ NUM_POINT_LIGHT_SHADOWS ];
		struct PointLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
			float shadowCameraNear;
			float shadowCameraFar;
		};
		uniform PointLightShadow pointLightShadows[ NUM_POINT_LIGHT_SHADOWS ];
	#endif
	float texture2DCompare( sampler2D depths, vec2 uv, float compare ) {
		float depth = unpackRGBAToDepth( texture2D( depths, uv ) );
		#ifdef USE_REVERSED_DEPTH_BUFFER
			return step( depth, compare );
		#else
			return step( compare, depth );
		#endif
	}
	vec2 texture2DDistribution( sampler2D shadow, vec2 uv ) {
		return unpackRGBATo2Half( texture2D( shadow, uv ) );
	}
	float VSMShadow( sampler2D shadow, vec2 uv, float compare ) {
		float occlusion = 1.0;
		vec2 distribution = texture2DDistribution( shadow, uv );
		#ifdef USE_REVERSED_DEPTH_BUFFER
			float hard_shadow = step( distribution.x, compare );
		#else
			float hard_shadow = step( compare, distribution.x );
		#endif
		if ( hard_shadow != 1.0 ) {
			float distance = compare - distribution.x;
			float variance = max( 0.00000, distribution.y * distribution.y );
			float softness_probability = variance / (variance + distance * distance );			softness_probability = clamp( ( softness_probability - 0.3 ) / ( 0.95 - 0.3 ), 0.0, 1.0 );			occlusion = clamp( max( hard_shadow, softness_probability ), 0.0, 1.0 );
		}
		return occlusion;
	}
	float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
		float shadow = 1.0;
		shadowCoord.xyz /= shadowCoord.w;
		shadowCoord.z += shadowBias;
		bool inFrustum = shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 && shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0;
		bool frustumTest = inFrustum && shadowCoord.z <= 1.0;
		if ( frustumTest ) {
		#if defined( SHADOWMAP_TYPE_PCF )
			vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
			float dx0 = - texelSize.x * shadowRadius;
			float dy0 = - texelSize.y * shadowRadius;
			float dx1 = + texelSize.x * shadowRadius;
			float dy1 = + texelSize.y * shadowRadius;
			float dx2 = dx0 / 2.0;
			float dy2 = dy0 / 2.0;
			float dx3 = dx1 / 2.0;
			float dy3 = dy1 / 2.0;
			shadow = (
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx0, dy0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( 0.0, dy0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx1, dy0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx2, dy2 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( 0.0, dy2 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx3, dy2 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx0, 0.0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx2, 0.0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx3, 0.0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx1, 0.0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx2, dy3 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( 0.0, dy3 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx3, dy3 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx0, dy1 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( 0.0, dy1 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx1, dy1 ), shadowCoord.z )
			) * ( 1.0 / 17.0 );
		#elif defined( SHADOWMAP_TYPE_PCF_SOFT )
			vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
			float dx = texelSize.x;
			float dy = texelSize.y;
			vec2 uv = shadowCoord.xy;
			vec2 f = fract( uv * shadowMapSize + 0.5 );
			uv -= f * texelSize;
			shadow = (
				texture2DCompare( shadowMap, uv, shadowCoord.z ) +
				texture2DCompare( shadowMap, uv + vec2( dx, 0.0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, uv + vec2( 0.0, dy ), shadowCoord.z ) +
				texture2DCompare( shadowMap, uv + texelSize, shadowCoord.z ) +
				mix( texture2DCompare( shadowMap, uv + vec2( -dx, 0.0 ), shadowCoord.z ),
					 texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, 0.0 ), shadowCoord.z ),
					 f.x ) +
				mix( texture2DCompare( shadowMap, uv + vec2( -dx, dy ), shadowCoord.z ),
					 texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, dy ), shadowCoord.z ),
					 f.x ) +
				mix( texture2DCompare( shadowMap, uv + vec2( 0.0, -dy ), shadowCoord.z ),
					 texture2DCompare( shadowMap, uv + vec2( 0.0, 2.0 * dy ), shadowCoord.z ),
					 f.y ) +
				mix( texture2DCompare( shadowMap, uv + vec2( dx, -dy ), shadowCoord.z ),
					 texture2DCompare( shadowMap, uv + vec2( dx, 2.0 * dy ), shadowCoord.z ),
					 f.y ) +
				mix( mix( texture2DCompare( shadowMap, uv + vec2( -dx, -dy ), shadowCoord.z ),
						  texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, -dy ), shadowCoord.z ),
						  f.x ),
					 mix( texture2DCompare( shadowMap, uv + vec2( -dx, 2.0 * dy ), shadowCoord.z ),
						  texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, 2.0 * dy ), shadowCoord.z ),
						  f.x ),
					 f.y )
			) * ( 1.0 / 9.0 );
		#elif defined( SHADOWMAP_TYPE_VSM )
			shadow = VSMShadow( shadowMap, shadowCoord.xy, shadowCoord.z );
		#else
			shadow = texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z );
		#endif
		}
		return mix( 1.0, shadow, shadowIntensity );
	}
	vec2 cubeToUV( vec3 v, float texelSizeY ) {
		vec3 absV = abs( v );
		float scaleToCube = 1.0 / max( absV.x, max( absV.y, absV.z ) );
		absV *= scaleToCube;
		v *= scaleToCube * ( 1.0 - 2.0 * texelSizeY );
		vec2 planar = v.xy;
		float almostATexel = 1.5 * texelSizeY;
		float almostOne = 1.0 - almostATexel;
		if ( absV.z >= almostOne ) {
			if ( v.z > 0.0 )
				planar.x = 4.0 - v.x;
		} else if ( absV.x >= almostOne ) {
			float signX = sign( v.x );
			planar.x = v.z * signX + 2.0 * signX;
		} else if ( absV.y >= almostOne ) {
			float signY = sign( v.y );
			planar.x = v.x + 2.0 * signY + 2.0;
			planar.y = v.z * signY - 2.0;
		}
		return vec2( 0.125, 0.25 ) * planar + vec2( 0.375, 0.75 );
	}
	float getPointShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord, float shadowCameraNear, float shadowCameraFar ) {
		float shadow = 1.0;
		vec3 lightToPosition = shadowCoord.xyz;

		float lightToPositionLength = length( lightToPosition );
		if ( lightToPositionLength - shadowCameraFar <= 0.0 && lightToPositionLength - shadowCameraNear >= 0.0 ) {
			float dp = ( lightToPositionLength - shadowCameraNear ) / ( shadowCameraFar - shadowCameraNear );			dp += shadowBias;
			vec3 bd3D = normalize( lightToPosition );
			vec2 texelSize = vec2( 1.0 ) / ( shadowMapSize * vec2( 4.0, 2.0 ) );
			#if defined( SHADOWMAP_TYPE_PCF ) || defined( SHADOWMAP_TYPE_PCF_SOFT ) || defined( SHADOWMAP_TYPE_VSM )
				vec2 offset = vec2( - 1, 1 ) * shadowRadius * texelSize.y;
				shadow = (
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.xyy, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.yyy, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.xyx, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.yyx, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.xxy, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.yxy, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.xxx, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.yxx, texelSize.y ), dp )
				) * ( 1.0 / 9.0 );
			#else
				shadow = texture2DCompare( shadowMap, cubeToUV( bd3D, texelSize.y ), dp );
			#endif
		}
		return mix( 1.0, shadow, shadowIntensity );
	}
#endif`, Yd = `#if NUM_SPOT_LIGHT_COORDS > 0
	uniform mat4 spotLightMatrix[ NUM_SPOT_LIGHT_COORDS ];
	varying vec4 vSpotLightCoord[ NUM_SPOT_LIGHT_COORDS ];
#endif
#ifdef USE_SHADOWMAP
	#if NUM_DIR_LIGHT_SHADOWS > 0
		uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];
		varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];
		struct DirectionalLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform DirectionalLightShadow directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS ];
	#endif
	#if NUM_SPOT_LIGHT_SHADOWS > 0
		struct SpotLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform SpotLightShadow spotLightShadows[ NUM_SPOT_LIGHT_SHADOWS ];
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
		uniform mat4 pointShadowMatrix[ NUM_POINT_LIGHT_SHADOWS ];
		varying vec4 vPointShadowCoord[ NUM_POINT_LIGHT_SHADOWS ];
		struct PointLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
			float shadowCameraNear;
			float shadowCameraFar;
		};
		uniform PointLightShadow pointLightShadows[ NUM_POINT_LIGHT_SHADOWS ];
	#endif
#endif`, $d = `#if ( defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS > 0 || NUM_POINT_LIGHT_SHADOWS > 0 ) ) || ( NUM_SPOT_LIGHT_COORDS > 0 )
	vec3 shadowWorldNormal = inverseTransformDirection( transformedNormal, viewMatrix );
	vec4 shadowWorldPosition;
#endif
#if defined( USE_SHADOWMAP )
	#if NUM_DIR_LIGHT_SHADOWS > 0
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
			shadowWorldPosition = worldPosition + vec4( shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias, 0 );
			vDirectionalShadowCoord[ i ] = directionalShadowMatrix[ i ] * shadowWorldPosition;
		}
		#pragma unroll_loop_end
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_POINT_LIGHT_SHADOWS; i ++ ) {
			shadowWorldPosition = worldPosition + vec4( shadowWorldNormal * pointLightShadows[ i ].shadowNormalBias, 0 );
			vPointShadowCoord[ i ] = pointShadowMatrix[ i ] * shadowWorldPosition;
		}
		#pragma unroll_loop_end
	#endif
#endif
#if NUM_SPOT_LIGHT_COORDS > 0
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHT_COORDS; i ++ ) {
		shadowWorldPosition = worldPosition;
		#if ( defined( USE_SHADOWMAP ) && UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
			shadowWorldPosition.xyz += shadowWorldNormal * spotLightShadows[ i ].shadowNormalBias;
		#endif
		vSpotLightCoord[ i ] = spotLightMatrix[ i ] * shadowWorldPosition;
	}
	#pragma unroll_loop_end
#endif`, Kd = `float getShadowMask() {
	float shadow = 1.0;
	#ifdef USE_SHADOWMAP
	#if NUM_DIR_LIGHT_SHADOWS > 0
	DirectionalLightShadow directionalLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
		directionalLight = directionalLightShadows[ i ];
		shadow *= receiveShadow ? getShadow( directionalShadowMap[ i ], directionalLight.shadowMapSize, directionalLight.shadowIntensity, directionalLight.shadowBias, directionalLight.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
	}
	#pragma unroll_loop_end
	#endif
	#if NUM_SPOT_LIGHT_SHADOWS > 0
	SpotLightShadow spotLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHT_SHADOWS; i ++ ) {
		spotLight = spotLightShadows[ i ];
		shadow *= receiveShadow ? getShadow( spotShadowMap[ i ], spotLight.shadowMapSize, spotLight.shadowIntensity, spotLight.shadowBias, spotLight.shadowRadius, vSpotLightCoord[ i ] ) : 1.0;
	}
	#pragma unroll_loop_end
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
	PointLightShadow pointLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_POINT_LIGHT_SHADOWS; i ++ ) {
		pointLight = pointLightShadows[ i ];
		shadow *= receiveShadow ? getPointShadow( pointShadowMap[ i ], pointLight.shadowMapSize, pointLight.shadowIntensity, pointLight.shadowBias, pointLight.shadowRadius, vPointShadowCoord[ i ], pointLight.shadowCameraNear, pointLight.shadowCameraFar ) : 1.0;
	}
	#pragma unroll_loop_end
	#endif
	#endif
	return shadow;
}`, Zd = `#ifdef USE_SKINNING
	mat4 boneMatX = getBoneMatrix( skinIndex.x );
	mat4 boneMatY = getBoneMatrix( skinIndex.y );
	mat4 boneMatZ = getBoneMatrix( skinIndex.z );
	mat4 boneMatW = getBoneMatrix( skinIndex.w );
#endif`, Jd = `#ifdef USE_SKINNING
	uniform mat4 bindMatrix;
	uniform mat4 bindMatrixInverse;
	uniform highp sampler2D boneTexture;
	mat4 getBoneMatrix( const in float i ) {
		int size = textureSize( boneTexture, 0 ).x;
		int j = int( i ) * 4;
		int x = j % size;
		int y = j / size;
		vec4 v1 = texelFetch( boneTexture, ivec2( x, y ), 0 );
		vec4 v2 = texelFetch( boneTexture, ivec2( x + 1, y ), 0 );
		vec4 v3 = texelFetch( boneTexture, ivec2( x + 2, y ), 0 );
		vec4 v4 = texelFetch( boneTexture, ivec2( x + 3, y ), 0 );
		return mat4( v1, v2, v3, v4 );
	}
#endif`, Qd = `#ifdef USE_SKINNING
	vec4 skinVertex = bindMatrix * vec4( transformed, 1.0 );
	vec4 skinned = vec4( 0.0 );
	skinned += boneMatX * skinVertex * skinWeight.x;
	skinned += boneMatY * skinVertex * skinWeight.y;
	skinned += boneMatZ * skinVertex * skinWeight.z;
	skinned += boneMatW * skinVertex * skinWeight.w;
	transformed = ( bindMatrixInverse * skinned ).xyz;
#endif`, jd = `#ifdef USE_SKINNING
	mat4 skinMatrix = mat4( 0.0 );
	skinMatrix += skinWeight.x * boneMatX;
	skinMatrix += skinWeight.y * boneMatY;
	skinMatrix += skinWeight.z * boneMatZ;
	skinMatrix += skinWeight.w * boneMatW;
	skinMatrix = bindMatrixInverse * skinMatrix * bindMatrix;
	objectNormal = vec4( skinMatrix * vec4( objectNormal, 0.0 ) ).xyz;
	#ifdef USE_TANGENT
		objectTangent = vec4( skinMatrix * vec4( objectTangent, 0.0 ) ).xyz;
	#endif
#endif`, tp = `float specularStrength;
#ifdef USE_SPECULARMAP
	vec4 texelSpecular = texture2D( specularMap, vSpecularMapUv );
	specularStrength = texelSpecular.r;
#else
	specularStrength = 1.0;
#endif`, ep = `#ifdef USE_SPECULARMAP
	uniform sampler2D specularMap;
#endif`, np = `#if defined( TONE_MAPPING )
	gl_FragColor.rgb = toneMapping( gl_FragColor.rgb );
#endif`, ip = `#ifndef saturate
#define saturate( a ) clamp( a, 0.0, 1.0 )
#endif
uniform float toneMappingExposure;
vec3 LinearToneMapping( vec3 color ) {
	return saturate( toneMappingExposure * color );
}
vec3 ReinhardToneMapping( vec3 color ) {
	color *= toneMappingExposure;
	return saturate( color / ( vec3( 1.0 ) + color ) );
}
vec3 CineonToneMapping( vec3 color ) {
	color *= toneMappingExposure;
	color = max( vec3( 0.0 ), color - 0.004 );
	return pow( ( color * ( 6.2 * color + 0.5 ) ) / ( color * ( 6.2 * color + 1.7 ) + 0.06 ), vec3( 2.2 ) );
}
vec3 RRTAndODTFit( vec3 v ) {
	vec3 a = v * ( v + 0.0245786 ) - 0.000090537;
	vec3 b = v * ( 0.983729 * v + 0.4329510 ) + 0.238081;
	return a / b;
}
vec3 ACESFilmicToneMapping( vec3 color ) {
	const mat3 ACESInputMat = mat3(
		vec3( 0.59719, 0.07600, 0.02840 ),		vec3( 0.35458, 0.90834, 0.13383 ),
		vec3( 0.04823, 0.01566, 0.83777 )
	);
	const mat3 ACESOutputMat = mat3(
		vec3(  1.60475, -0.10208, -0.00327 ),		vec3( -0.53108,  1.10813, -0.07276 ),
		vec3( -0.07367, -0.00605,  1.07602 )
	);
	color *= toneMappingExposure / 0.6;
	color = ACESInputMat * color;
	color = RRTAndODTFit( color );
	color = ACESOutputMat * color;
	return saturate( color );
}
const mat3 LINEAR_REC2020_TO_LINEAR_SRGB = mat3(
	vec3( 1.6605, - 0.1246, - 0.0182 ),
	vec3( - 0.5876, 1.1329, - 0.1006 ),
	vec3( - 0.0728, - 0.0083, 1.1187 )
);
const mat3 LINEAR_SRGB_TO_LINEAR_REC2020 = mat3(
	vec3( 0.6274, 0.0691, 0.0164 ),
	vec3( 0.3293, 0.9195, 0.0880 ),
	vec3( 0.0433, 0.0113, 0.8956 )
);
vec3 agxDefaultContrastApprox( vec3 x ) {
	vec3 x2 = x * x;
	vec3 x4 = x2 * x2;
	return + 15.5 * x4 * x2
		- 40.14 * x4 * x
		+ 31.96 * x4
		- 6.868 * x2 * x
		+ 0.4298 * x2
		+ 0.1191 * x
		- 0.00232;
}
vec3 AgXToneMapping( vec3 color ) {
	const mat3 AgXInsetMatrix = mat3(
		vec3( 0.856627153315983, 0.137318972929847, 0.11189821299995 ),
		vec3( 0.0951212405381588, 0.761241990602591, 0.0767994186031903 ),
		vec3( 0.0482516061458583, 0.101439036467562, 0.811302368396859 )
	);
	const mat3 AgXOutsetMatrix = mat3(
		vec3( 1.1271005818144368, - 0.1413297634984383, - 0.14132976349843826 ),
		vec3( - 0.11060664309660323, 1.157823702216272, - 0.11060664309660294 ),
		vec3( - 0.016493938717834573, - 0.016493938717834257, 1.2519364065950405 )
	);
	const float AgxMinEv = - 12.47393;	const float AgxMaxEv = 4.026069;
	color *= toneMappingExposure;
	color = LINEAR_SRGB_TO_LINEAR_REC2020 * color;
	color = AgXInsetMatrix * color;
	color = max( color, 1e-10 );	color = log2( color );
	color = ( color - AgxMinEv ) / ( AgxMaxEv - AgxMinEv );
	color = clamp( color, 0.0, 1.0 );
	color = agxDefaultContrastApprox( color );
	color = AgXOutsetMatrix * color;
	color = pow( max( vec3( 0.0 ), color ), vec3( 2.2 ) );
	color = LINEAR_REC2020_TO_LINEAR_SRGB * color;
	color = clamp( color, 0.0, 1.0 );
	return color;
}
vec3 NeutralToneMapping( vec3 color ) {
	const float StartCompression = 0.8 - 0.04;
	const float Desaturation = 0.15;
	color *= toneMappingExposure;
	float x = min( color.r, min( color.g, color.b ) );
	float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
	color -= offset;
	float peak = max( color.r, max( color.g, color.b ) );
	if ( peak < StartCompression ) return color;
	float d = 1. - StartCompression;
	float newPeak = 1. - d * d / ( peak + d - StartCompression );
	color *= newPeak / peak;
	float g = 1. - 1. / ( Desaturation * ( peak - newPeak ) + 1. );
	return mix( color, vec3( newPeak ), g );
}
vec3 CustomToneMapping( vec3 color ) { return color; }`, rp = `#ifdef USE_TRANSMISSION
	material.transmission = transmission;
	material.transmissionAlpha = 1.0;
	material.thickness = thickness;
	material.attenuationDistance = attenuationDistance;
	material.attenuationColor = attenuationColor;
	#ifdef USE_TRANSMISSIONMAP
		material.transmission *= texture2D( transmissionMap, vTransmissionMapUv ).r;
	#endif
	#ifdef USE_THICKNESSMAP
		material.thickness *= texture2D( thicknessMap, vThicknessMapUv ).g;
	#endif
	vec3 pos = vWorldPosition;
	vec3 v = normalize( cameraPosition - pos );
	vec3 n = inverseTransformDirection( normal, viewMatrix );
	vec4 transmitted = getIBLVolumeRefraction(
		n, v, material.roughness, material.diffuseColor, material.specularColor, material.specularF90,
		pos, modelMatrix, viewMatrix, projectionMatrix, material.dispersion, material.ior, material.thickness,
		material.attenuationColor, material.attenuationDistance );
	material.transmissionAlpha = mix( material.transmissionAlpha, transmitted.a, material.transmission );
	totalDiffuse = mix( totalDiffuse, transmitted.rgb, material.transmission );
#endif`, sp = `#ifdef USE_TRANSMISSION
	uniform float transmission;
	uniform float thickness;
	uniform float attenuationDistance;
	uniform vec3 attenuationColor;
	#ifdef USE_TRANSMISSIONMAP
		uniform sampler2D transmissionMap;
	#endif
	#ifdef USE_THICKNESSMAP
		uniform sampler2D thicknessMap;
	#endif
	uniform vec2 transmissionSamplerSize;
	uniform sampler2D transmissionSamplerMap;
	uniform mat4 modelMatrix;
	uniform mat4 projectionMatrix;
	varying vec3 vWorldPosition;
	float w0( float a ) {
		return ( 1.0 / 6.0 ) * ( a * ( a * ( - a + 3.0 ) - 3.0 ) + 1.0 );
	}
	float w1( float a ) {
		return ( 1.0 / 6.0 ) * ( a *  a * ( 3.0 * a - 6.0 ) + 4.0 );
	}
	float w2( float a ){
		return ( 1.0 / 6.0 ) * ( a * ( a * ( - 3.0 * a + 3.0 ) + 3.0 ) + 1.0 );
	}
	float w3( float a ) {
		return ( 1.0 / 6.0 ) * ( a * a * a );
	}
	float g0( float a ) {
		return w0( a ) + w1( a );
	}
	float g1( float a ) {
		return w2( a ) + w3( a );
	}
	float h0( float a ) {
		return - 1.0 + w1( a ) / ( w0( a ) + w1( a ) );
	}
	float h1( float a ) {
		return 1.0 + w3( a ) / ( w2( a ) + w3( a ) );
	}
	vec4 bicubic( sampler2D tex, vec2 uv, vec4 texelSize, float lod ) {
		uv = uv * texelSize.zw + 0.5;
		vec2 iuv = floor( uv );
		vec2 fuv = fract( uv );
		float g0x = g0( fuv.x );
		float g1x = g1( fuv.x );
		float h0x = h0( fuv.x );
		float h1x = h1( fuv.x );
		float h0y = h0( fuv.y );
		float h1y = h1( fuv.y );
		vec2 p0 = ( vec2( iuv.x + h0x, iuv.y + h0y ) - 0.5 ) * texelSize.xy;
		vec2 p1 = ( vec2( iuv.x + h1x, iuv.y + h0y ) - 0.5 ) * texelSize.xy;
		vec2 p2 = ( vec2( iuv.x + h0x, iuv.y + h1y ) - 0.5 ) * texelSize.xy;
		vec2 p3 = ( vec2( iuv.x + h1x, iuv.y + h1y ) - 0.5 ) * texelSize.xy;
		return g0( fuv.y ) * ( g0x * textureLod( tex, p0, lod ) + g1x * textureLod( tex, p1, lod ) ) +
			g1( fuv.y ) * ( g0x * textureLod( tex, p2, lod ) + g1x * textureLod( tex, p3, lod ) );
	}
	vec4 textureBicubic( sampler2D sampler, vec2 uv, float lod ) {
		vec2 fLodSize = vec2( textureSize( sampler, int( lod ) ) );
		vec2 cLodSize = vec2( textureSize( sampler, int( lod + 1.0 ) ) );
		vec2 fLodSizeInv = 1.0 / fLodSize;
		vec2 cLodSizeInv = 1.0 / cLodSize;
		vec4 fSample = bicubic( sampler, uv, vec4( fLodSizeInv, fLodSize ), floor( lod ) );
		vec4 cSample = bicubic( sampler, uv, vec4( cLodSizeInv, cLodSize ), ceil( lod ) );
		return mix( fSample, cSample, fract( lod ) );
	}
	vec3 getVolumeTransmissionRay( const in vec3 n, const in vec3 v, const in float thickness, const in float ior, const in mat4 modelMatrix ) {
		vec3 refractionVector = refract( - v, normalize( n ), 1.0 / ior );
		vec3 modelScale;
		modelScale.x = length( vec3( modelMatrix[ 0 ].xyz ) );
		modelScale.y = length( vec3( modelMatrix[ 1 ].xyz ) );
		modelScale.z = length( vec3( modelMatrix[ 2 ].xyz ) );
		return normalize( refractionVector ) * thickness * modelScale;
	}
	float applyIorToRoughness( const in float roughness, const in float ior ) {
		return roughness * clamp( ior * 2.0 - 2.0, 0.0, 1.0 );
	}
	vec4 getTransmissionSample( const in vec2 fragCoord, const in float roughness, const in float ior ) {
		float lod = log2( transmissionSamplerSize.x ) * applyIorToRoughness( roughness, ior );
		return textureBicubic( transmissionSamplerMap, fragCoord.xy, lod );
	}
	vec3 volumeAttenuation( const in float transmissionDistance, const in vec3 attenuationColor, const in float attenuationDistance ) {
		if ( isinf( attenuationDistance ) ) {
			return vec3( 1.0 );
		} else {
			vec3 attenuationCoefficient = -log( attenuationColor ) / attenuationDistance;
			vec3 transmittance = exp( - attenuationCoefficient * transmissionDistance );			return transmittance;
		}
	}
	vec4 getIBLVolumeRefraction( const in vec3 n, const in vec3 v, const in float roughness, const in vec3 diffuseColor,
		const in vec3 specularColor, const in float specularF90, const in vec3 position, const in mat4 modelMatrix,
		const in mat4 viewMatrix, const in mat4 projMatrix, const in float dispersion, const in float ior, const in float thickness,
		const in vec3 attenuationColor, const in float attenuationDistance ) {
		vec4 transmittedLight;
		vec3 transmittance;
		#ifdef USE_DISPERSION
			float halfSpread = ( ior - 1.0 ) * 0.025 * dispersion;
			vec3 iors = vec3( ior - halfSpread, ior, ior + halfSpread );
			for ( int i = 0; i < 3; i ++ ) {
				vec3 transmissionRay = getVolumeTransmissionRay( n, v, thickness, iors[ i ], modelMatrix );
				vec3 refractedRayExit = position + transmissionRay;
				vec4 ndcPos = projMatrix * viewMatrix * vec4( refractedRayExit, 1.0 );
				vec2 refractionCoords = ndcPos.xy / ndcPos.w;
				refractionCoords += 1.0;
				refractionCoords /= 2.0;
				vec4 transmissionSample = getTransmissionSample( refractionCoords, roughness, iors[ i ] );
				transmittedLight[ i ] = transmissionSample[ i ];
				transmittedLight.a += transmissionSample.a;
				transmittance[ i ] = diffuseColor[ i ] * volumeAttenuation( length( transmissionRay ), attenuationColor, attenuationDistance )[ i ];
			}
			transmittedLight.a /= 3.0;
		#else
			vec3 transmissionRay = getVolumeTransmissionRay( n, v, thickness, ior, modelMatrix );
			vec3 refractedRayExit = position + transmissionRay;
			vec4 ndcPos = projMatrix * viewMatrix * vec4( refractedRayExit, 1.0 );
			vec2 refractionCoords = ndcPos.xy / ndcPos.w;
			refractionCoords += 1.0;
			refractionCoords /= 2.0;
			transmittedLight = getTransmissionSample( refractionCoords, roughness, ior );
			transmittance = diffuseColor * volumeAttenuation( length( transmissionRay ), attenuationColor, attenuationDistance );
		#endif
		vec3 attenuatedColor = transmittance * transmittedLight.rgb;
		vec3 F = EnvironmentBRDF( n, v, specularColor, specularF90, roughness );
		float transmittanceFactor = ( transmittance.r + transmittance.g + transmittance.b ) / 3.0;
		return vec4( ( 1.0 - F ) * attenuatedColor, 1.0 - ( 1.0 - transmittedLight.a ) * transmittanceFactor );
	}
#endif`, ap = `#if defined( USE_UV ) || defined( USE_ANISOTROPY )
	varying vec2 vUv;
#endif
#ifdef USE_MAP
	varying vec2 vMapUv;
#endif
#ifdef USE_ALPHAMAP
	varying vec2 vAlphaMapUv;
#endif
#ifdef USE_LIGHTMAP
	varying vec2 vLightMapUv;
#endif
#ifdef USE_AOMAP
	varying vec2 vAoMapUv;
#endif
#ifdef USE_BUMPMAP
	varying vec2 vBumpMapUv;
#endif
#ifdef USE_NORMALMAP
	varying vec2 vNormalMapUv;
#endif
#ifdef USE_EMISSIVEMAP
	varying vec2 vEmissiveMapUv;
#endif
#ifdef USE_METALNESSMAP
	varying vec2 vMetalnessMapUv;
#endif
#ifdef USE_ROUGHNESSMAP
	varying vec2 vRoughnessMapUv;
#endif
#ifdef USE_ANISOTROPYMAP
	varying vec2 vAnisotropyMapUv;
#endif
#ifdef USE_CLEARCOATMAP
	varying vec2 vClearcoatMapUv;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	varying vec2 vClearcoatNormalMapUv;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	varying vec2 vClearcoatRoughnessMapUv;
#endif
#ifdef USE_IRIDESCENCEMAP
	varying vec2 vIridescenceMapUv;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	varying vec2 vIridescenceThicknessMapUv;
#endif
#ifdef USE_SHEEN_COLORMAP
	varying vec2 vSheenColorMapUv;
#endif
#ifdef USE_SHEEN_ROUGHNESSMAP
	varying vec2 vSheenRoughnessMapUv;
#endif
#ifdef USE_SPECULARMAP
	varying vec2 vSpecularMapUv;
#endif
#ifdef USE_SPECULAR_COLORMAP
	varying vec2 vSpecularColorMapUv;
#endif
#ifdef USE_SPECULAR_INTENSITYMAP
	varying vec2 vSpecularIntensityMapUv;
#endif
#ifdef USE_TRANSMISSIONMAP
	uniform mat3 transmissionMapTransform;
	varying vec2 vTransmissionMapUv;
#endif
#ifdef USE_THICKNESSMAP
	uniform mat3 thicknessMapTransform;
	varying vec2 vThicknessMapUv;
#endif`, op = `#if defined( USE_UV ) || defined( USE_ANISOTROPY )
	varying vec2 vUv;
#endif
#ifdef USE_MAP
	uniform mat3 mapTransform;
	varying vec2 vMapUv;
#endif
#ifdef USE_ALPHAMAP
	uniform mat3 alphaMapTransform;
	varying vec2 vAlphaMapUv;
#endif
#ifdef USE_LIGHTMAP
	uniform mat3 lightMapTransform;
	varying vec2 vLightMapUv;
#endif
#ifdef USE_AOMAP
	uniform mat3 aoMapTransform;
	varying vec2 vAoMapUv;
#endif
#ifdef USE_BUMPMAP
	uniform mat3 bumpMapTransform;
	varying vec2 vBumpMapUv;
#endif
#ifdef USE_NORMALMAP
	uniform mat3 normalMapTransform;
	varying vec2 vNormalMapUv;
#endif
#ifdef USE_DISPLACEMENTMAP
	uniform mat3 displacementMapTransform;
	varying vec2 vDisplacementMapUv;
#endif
#ifdef USE_EMISSIVEMAP
	uniform mat3 emissiveMapTransform;
	varying vec2 vEmissiveMapUv;
#endif
#ifdef USE_METALNESSMAP
	uniform mat3 metalnessMapTransform;
	varying vec2 vMetalnessMapUv;
#endif
#ifdef USE_ROUGHNESSMAP
	uniform mat3 roughnessMapTransform;
	varying vec2 vRoughnessMapUv;
#endif
#ifdef USE_ANISOTROPYMAP
	uniform mat3 anisotropyMapTransform;
	varying vec2 vAnisotropyMapUv;
#endif
#ifdef USE_CLEARCOATMAP
	uniform mat3 clearcoatMapTransform;
	varying vec2 vClearcoatMapUv;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	uniform mat3 clearcoatNormalMapTransform;
	varying vec2 vClearcoatNormalMapUv;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	uniform mat3 clearcoatRoughnessMapTransform;
	varying vec2 vClearcoatRoughnessMapUv;
#endif
#ifdef USE_SHEEN_COLORMAP
	uniform mat3 sheenColorMapTransform;
	varying vec2 vSheenColorMapUv;
#endif
#ifdef USE_SHEEN_ROUGHNESSMAP
	uniform mat3 sheenRoughnessMapTransform;
	varying vec2 vSheenRoughnessMapUv;
#endif
#ifdef USE_IRIDESCENCEMAP
	uniform mat3 iridescenceMapTransform;
	varying vec2 vIridescenceMapUv;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	uniform mat3 iridescenceThicknessMapTransform;
	varying vec2 vIridescenceThicknessMapUv;
#endif
#ifdef USE_SPECULARMAP
	uniform mat3 specularMapTransform;
	varying vec2 vSpecularMapUv;
#endif
#ifdef USE_SPECULAR_COLORMAP
	uniform mat3 specularColorMapTransform;
	varying vec2 vSpecularColorMapUv;
#endif
#ifdef USE_SPECULAR_INTENSITYMAP
	uniform mat3 specularIntensityMapTransform;
	varying vec2 vSpecularIntensityMapUv;
#endif
#ifdef USE_TRANSMISSIONMAP
	uniform mat3 transmissionMapTransform;
	varying vec2 vTransmissionMapUv;
#endif
#ifdef USE_THICKNESSMAP
	uniform mat3 thicknessMapTransform;
	varying vec2 vThicknessMapUv;
#endif`, cp = `#if defined( USE_UV ) || defined( USE_ANISOTROPY )
	vUv = vec3( uv, 1 ).xy;
#endif
#ifdef USE_MAP
	vMapUv = ( mapTransform * vec3( MAP_UV, 1 ) ).xy;
#endif
#ifdef USE_ALPHAMAP
	vAlphaMapUv = ( alphaMapTransform * vec3( ALPHAMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_LIGHTMAP
	vLightMapUv = ( lightMapTransform * vec3( LIGHTMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_AOMAP
	vAoMapUv = ( aoMapTransform * vec3( AOMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_BUMPMAP
	vBumpMapUv = ( bumpMapTransform * vec3( BUMPMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_NORMALMAP
	vNormalMapUv = ( normalMapTransform * vec3( NORMALMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_DISPLACEMENTMAP
	vDisplacementMapUv = ( displacementMapTransform * vec3( DISPLACEMENTMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_EMISSIVEMAP
	vEmissiveMapUv = ( emissiveMapTransform * vec3( EMISSIVEMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_METALNESSMAP
	vMetalnessMapUv = ( metalnessMapTransform * vec3( METALNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_ROUGHNESSMAP
	vRoughnessMapUv = ( roughnessMapTransform * vec3( ROUGHNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_ANISOTROPYMAP
	vAnisotropyMapUv = ( anisotropyMapTransform * vec3( ANISOTROPYMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_CLEARCOATMAP
	vClearcoatMapUv = ( clearcoatMapTransform * vec3( CLEARCOATMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	vClearcoatNormalMapUv = ( clearcoatNormalMapTransform * vec3( CLEARCOAT_NORMALMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	vClearcoatRoughnessMapUv = ( clearcoatRoughnessMapTransform * vec3( CLEARCOAT_ROUGHNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_IRIDESCENCEMAP
	vIridescenceMapUv = ( iridescenceMapTransform * vec3( IRIDESCENCEMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	vIridescenceThicknessMapUv = ( iridescenceThicknessMapTransform * vec3( IRIDESCENCE_THICKNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SHEEN_COLORMAP
	vSheenColorMapUv = ( sheenColorMapTransform * vec3( SHEEN_COLORMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SHEEN_ROUGHNESSMAP
	vSheenRoughnessMapUv = ( sheenRoughnessMapTransform * vec3( SHEEN_ROUGHNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SPECULARMAP
	vSpecularMapUv = ( specularMapTransform * vec3( SPECULARMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SPECULAR_COLORMAP
	vSpecularColorMapUv = ( specularColorMapTransform * vec3( SPECULAR_COLORMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SPECULAR_INTENSITYMAP
	vSpecularIntensityMapUv = ( specularIntensityMapTransform * vec3( SPECULAR_INTENSITYMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_TRANSMISSIONMAP
	vTransmissionMapUv = ( transmissionMapTransform * vec3( TRANSMISSIONMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_THICKNESSMAP
	vThicknessMapUv = ( thicknessMapTransform * vec3( THICKNESSMAP_UV, 1 ) ).xy;
#endif`, lp = `#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
	vec4 worldPosition = vec4( transformed, 1.0 );
	#ifdef USE_BATCHING
		worldPosition = batchingMatrix * worldPosition;
	#endif
	#ifdef USE_INSTANCING
		worldPosition = instanceMatrix * worldPosition;
	#endif
	worldPosition = modelMatrix * worldPosition;
#endif`;
const up = `varying vec2 vUv;
uniform mat3 uvTransform;
void main() {
	vUv = ( uvTransform * vec3( uv, 1 ) ).xy;
	gl_Position = vec4( position.xy, 1.0, 1.0 );
}`, hp = `uniform sampler2D t2D;
uniform float backgroundIntensity;
varying vec2 vUv;
void main() {
	vec4 texColor = texture2D( t2D, vUv );
	#ifdef DECODE_VIDEO_TEXTURE
		texColor = vec4( mix( pow( texColor.rgb * 0.9478672986 + vec3( 0.0521327014 ), vec3( 2.4 ) ), texColor.rgb * 0.0773993808, vec3( lessThanEqual( texColor.rgb, vec3( 0.04045 ) ) ) ), texColor.w );
	#endif
	texColor.rgb *= backgroundIntensity;
	gl_FragColor = texColor;
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`, fp = `varying vec3 vWorldDirection;
#include <common>
void main() {
	vWorldDirection = transformDirection( position, modelMatrix );
	#include <begin_vertex>
	#include <project_vertex>
	gl_Position.z = gl_Position.w;
}`, dp = `#ifdef ENVMAP_TYPE_CUBE
	uniform samplerCube envMap;
#elif defined( ENVMAP_TYPE_CUBE_UV )
	uniform sampler2D envMap;
#endif
uniform float flipEnvMap;
uniform float backgroundBlurriness;
uniform float backgroundIntensity;
uniform mat3 backgroundRotation;
varying vec3 vWorldDirection;
#include <cube_uv_reflection_fragment>
void main() {
	#ifdef ENVMAP_TYPE_CUBE
		vec4 texColor = textureCube( envMap, backgroundRotation * vec3( flipEnvMap * vWorldDirection.x, vWorldDirection.yz ) );
	#elif defined( ENVMAP_TYPE_CUBE_UV )
		vec4 texColor = textureCubeUV( envMap, backgroundRotation * vWorldDirection, backgroundBlurriness );
	#else
		vec4 texColor = vec4( 0.0, 0.0, 0.0, 1.0 );
	#endif
	texColor.rgb *= backgroundIntensity;
	gl_FragColor = texColor;
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`, pp = `varying vec3 vWorldDirection;
#include <common>
void main() {
	vWorldDirection = transformDirection( position, modelMatrix );
	#include <begin_vertex>
	#include <project_vertex>
	gl_Position.z = gl_Position.w;
}`, mp = `uniform samplerCube tCube;
uniform float tFlip;
uniform float opacity;
varying vec3 vWorldDirection;
void main() {
	vec4 texColor = textureCube( tCube, vec3( tFlip * vWorldDirection.x, vWorldDirection.yz ) );
	gl_FragColor = texColor;
	gl_FragColor.a *= opacity;
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`, gp = `#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
varying vec2 vHighPrecisionZW;
void main() {
	#include <uv_vertex>
	#include <batching_vertex>
	#include <skinbase_vertex>
	#include <morphinstance_vertex>
	#ifdef USE_DISPLACEMENTMAP
		#include <beginnormal_vertex>
		#include <morphnormal_vertex>
		#include <skinnormal_vertex>
	#endif
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vHighPrecisionZW = gl_Position.zw;
}`, _p = `#if DEPTH_PACKING == 3200
	uniform float opacity;
#endif
#include <common>
#include <packing>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
varying vec2 vHighPrecisionZW;
void main() {
	vec4 diffuseColor = vec4( 1.0 );
	#include <clipping_planes_fragment>
	#if DEPTH_PACKING == 3200
		diffuseColor.a = opacity;
	#endif
	#include <map_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <logdepthbuf_fragment>
	#ifdef USE_REVERSED_DEPTH_BUFFER
		float fragCoordZ = vHighPrecisionZW[ 0 ] / vHighPrecisionZW[ 1 ];
	#else
		float fragCoordZ = 0.5 * vHighPrecisionZW[ 0 ] / vHighPrecisionZW[ 1 ] + 0.5;
	#endif
	#if DEPTH_PACKING == 3200
		gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );
	#elif DEPTH_PACKING == 3201
		gl_FragColor = packDepthToRGBA( fragCoordZ );
	#elif DEPTH_PACKING == 3202
		gl_FragColor = vec4( packDepthToRGB( fragCoordZ ), 1.0 );
	#elif DEPTH_PACKING == 3203
		gl_FragColor = vec4( packDepthToRG( fragCoordZ ), 0.0, 1.0 );
	#endif
}`, vp = `#define DISTANCE
varying vec3 vWorldPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <batching_vertex>
	#include <skinbase_vertex>
	#include <morphinstance_vertex>
	#ifdef USE_DISPLACEMENTMAP
		#include <beginnormal_vertex>
		#include <morphnormal_vertex>
		#include <skinnormal_vertex>
	#endif
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <worldpos_vertex>
	#include <clipping_planes_vertex>
	vWorldPosition = worldPosition.xyz;
}`, xp = `#define DISTANCE
uniform vec3 referencePosition;
uniform float nearDistance;
uniform float farDistance;
varying vec3 vWorldPosition;
#include <common>
#include <packing>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <clipping_planes_pars_fragment>
void main () {
	vec4 diffuseColor = vec4( 1.0 );
	#include <clipping_planes_fragment>
	#include <map_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	float dist = length( vWorldPosition - referencePosition );
	dist = ( dist - nearDistance ) / ( farDistance - nearDistance );
	dist = saturate( dist );
	gl_FragColor = packDepthToRGBA( dist );
}`, Mp = `varying vec3 vWorldDirection;
#include <common>
void main() {
	vWorldDirection = transformDirection( position, modelMatrix );
	#include <begin_vertex>
	#include <project_vertex>
}`, yp = `uniform sampler2D tEquirect;
varying vec3 vWorldDirection;
#include <common>
void main() {
	vec3 direction = normalize( vWorldDirection );
	vec2 sampleUV = equirectUv( direction );
	gl_FragColor = texture2D( tEquirect, sampleUV );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`, Sp = `uniform float scale;
attribute float lineDistance;
varying float vLineDistance;
#include <common>
#include <uv_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	vLineDistance = scale * lineDistance;
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <fog_vertex>
}`, Ep = `uniform vec3 diffuse;
uniform float opacity;
uniform float dashSize;
uniform float totalSize;
varying float vLineDistance;
#include <common>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	if ( mod( vLineDistance, totalSize ) > dashSize ) {
		discard;
	}
	vec3 outgoingLight = vec3( 0.0 );
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	outgoingLight = diffuseColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
}`, bp = `#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <envmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#if defined ( USE_ENVMAP ) || defined ( USE_SKINNING )
		#include <beginnormal_vertex>
		#include <morphnormal_vertex>
		#include <skinbase_vertex>
		#include <skinnormal_vertex>
		#include <defaultnormal_vertex>
	#endif
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <worldpos_vertex>
	#include <envmap_vertex>
	#include <fog_vertex>
}`, Tp = `uniform vec3 diffuse;
uniform float opacity;
#ifndef FLAT_SHADED
	varying vec3 vNormal;
#endif
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_pars_fragment>
#include <fog_pars_fragment>
#include <specularmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <specularmap_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	#ifdef USE_LIGHTMAP
		vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );
		reflectedLight.indirectDiffuse += lightMapTexel.rgb * lightMapIntensity * RECIPROCAL_PI;
	#else
		reflectedLight.indirectDiffuse += vec3( 1.0 );
	#endif
	#include <aomap_fragment>
	reflectedLight.indirectDiffuse *= diffuseColor.rgb;
	vec3 outgoingLight = reflectedLight.indirectDiffuse;
	#include <envmap_fragment>
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`, Ap = `#define LAMBERT
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <envmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <envmap_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`, wp = `#define LAMBERT
uniform vec3 diffuse;
uniform vec3 emissive;
uniform float opacity;
#include <common>
#include <packing>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_pars_fragment>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_lambert_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <specularmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <specularmap_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_lambert_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;
	#include <envmap_fragment>
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`, Rp = `#define MATCAP
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <color_pars_vertex>
#include <displacementmap_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <fog_vertex>
	vViewPosition = - mvPosition.xyz;
}`, Cp = `#define MATCAP
uniform vec3 diffuse;
uniform float opacity;
uniform sampler2D matcap;
varying vec3 vViewPosition;
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <fog_pars_fragment>
#include <normal_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	vec3 viewDir = normalize( vViewPosition );
	vec3 x = normalize( vec3( viewDir.z, 0.0, - viewDir.x ) );
	vec3 y = cross( viewDir, x );
	vec2 uv = vec2( dot( x, normal ), dot( y, normal ) ) * 0.495 + 0.5;
	#ifdef USE_MATCAP
		vec4 matcapColor = texture2D( matcap, uv );
	#else
		vec4 matcapColor = vec4( vec3( mix( 0.2, 0.8, uv.y ) ), 1.0 );
	#endif
	vec3 outgoingLight = diffuseColor.rgb * matcapColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`, Pp = `#define NORMAL
#if defined( FLAT_SHADED ) || defined( USE_BUMPMAP ) || defined( USE_NORMALMAP_TANGENTSPACE )
	varying vec3 vViewPosition;
#endif
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphinstance_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
#if defined( FLAT_SHADED ) || defined( USE_BUMPMAP ) || defined( USE_NORMALMAP_TANGENTSPACE )
	vViewPosition = - mvPosition.xyz;
#endif
}`, Lp = `#define NORMAL
uniform float opacity;
#if defined( FLAT_SHADED ) || defined( USE_BUMPMAP ) || defined( USE_NORMALMAP_TANGENTSPACE )
	varying vec3 vViewPosition;
#endif
#include <packing>
#include <uv_pars_fragment>
#include <normal_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( 0.0, 0.0, 0.0, opacity );
	#include <clipping_planes_fragment>
	#include <logdepthbuf_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	gl_FragColor = vec4( packNormalToRGB( normal ), diffuseColor.a );
	#ifdef OPAQUE
		gl_FragColor.a = 1.0;
	#endif
}`, Dp = `#define PHONG
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <envmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphinstance_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <envmap_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`, Ip = `#define PHONG
uniform vec3 diffuse;
uniform vec3 emissive;
uniform vec3 specular;
uniform float shininess;
uniform float opacity;
#include <common>
#include <packing>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_pars_fragment>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_phong_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <specularmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <specularmap_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_phong_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;
	#include <envmap_fragment>
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`, Up = `#define STANDARD
varying vec3 vViewPosition;
#ifdef USE_TRANSMISSION
	varying vec3 vWorldPosition;
#endif
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
#ifdef USE_TRANSMISSION
	vWorldPosition = worldPosition.xyz;
#endif
}`, Np = `#define STANDARD
#ifdef PHYSICAL
	#define IOR
	#define USE_SPECULAR
#endif
uniform vec3 diffuse;
uniform vec3 emissive;
uniform float roughness;
uniform float metalness;
uniform float opacity;
#ifdef IOR
	uniform float ior;
#endif
#ifdef USE_SPECULAR
	uniform float specularIntensity;
	uniform vec3 specularColor;
	#ifdef USE_SPECULAR_COLORMAP
		uniform sampler2D specularColorMap;
	#endif
	#ifdef USE_SPECULAR_INTENSITYMAP
		uniform sampler2D specularIntensityMap;
	#endif
#endif
#ifdef USE_CLEARCOAT
	uniform float clearcoat;
	uniform float clearcoatRoughness;
#endif
#ifdef USE_DISPERSION
	uniform float dispersion;
#endif
#ifdef USE_IRIDESCENCE
	uniform float iridescence;
	uniform float iridescenceIOR;
	uniform float iridescenceThicknessMinimum;
	uniform float iridescenceThicknessMaximum;
#endif
#ifdef USE_SHEEN
	uniform vec3 sheenColor;
	uniform float sheenRoughness;
	#ifdef USE_SHEEN_COLORMAP
		uniform sampler2D sheenColorMap;
	#endif
	#ifdef USE_SHEEN_ROUGHNESSMAP
		uniform sampler2D sheenRoughnessMap;
	#endif
#endif
#ifdef USE_ANISOTROPY
	uniform vec2 anisotropyVector;
	#ifdef USE_ANISOTROPYMAP
		uniform sampler2D anisotropyMap;
	#endif
#endif
varying vec3 vViewPosition;
#include <common>
#include <packing>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <iridescence_fragment>
#include <cube_uv_reflection_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_physical_pars_fragment>
#include <fog_pars_fragment>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_physical_pars_fragment>
#include <transmission_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <clearcoat_pars_fragment>
#include <iridescence_pars_fragment>
#include <roughnessmap_pars_fragment>
#include <metalnessmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <roughnessmap_fragment>
	#include <metalnessmap_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <clearcoat_normal_fragment_begin>
	#include <clearcoat_normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_physical_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
	vec3 totalSpecular = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
	#include <transmission_fragment>
	vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;
	#ifdef USE_SHEEN
		float sheenEnergyComp = 1.0 - 0.157 * max3( material.sheenColor );
		outgoingLight = outgoingLight * sheenEnergyComp + sheenSpecularDirect + sheenSpecularIndirect;
	#endif
	#ifdef USE_CLEARCOAT
		float dotNVcc = saturate( dot( geometryClearcoatNormal, geometryViewDir ) );
		vec3 Fcc = F_Schlick( material.clearcoatF0, material.clearcoatF90, dotNVcc );
		outgoingLight = outgoingLight * ( 1.0 - material.clearcoat * Fcc ) + ( clearcoatSpecularDirect + clearcoatSpecularIndirect ) * material.clearcoat;
	#endif
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`, Fp = `#define TOON
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`, Op = `#define TOON
uniform vec3 diffuse;
uniform vec3 emissive;
uniform float opacity;
#include <common>
#include <packing>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <gradientmap_pars_fragment>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_toon_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_toon_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`, Bp = `uniform float size;
uniform float scale;
#include <common>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
#ifdef USE_POINTS_UV
	varying vec2 vUv;
	uniform mat3 uvTransform;
#endif
void main() {
	#ifdef USE_POINTS_UV
		vUv = ( uvTransform * vec3( uv, 1 ) ).xy;
	#endif
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <project_vertex>
	gl_PointSize = size;
	#ifdef USE_SIZEATTENUATION
		bool isPerspective = isPerspectiveMatrix( projectionMatrix );
		if ( isPerspective ) gl_PointSize *= ( scale / - mvPosition.z );
	#endif
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <worldpos_vertex>
	#include <fog_vertex>
}`, zp = `uniform vec3 diffuse;
uniform float opacity;
#include <common>
#include <color_pars_fragment>
#include <map_particle_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	vec3 outgoingLight = vec3( 0.0 );
	#include <logdepthbuf_fragment>
	#include <map_particle_fragment>
	#include <color_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	outgoingLight = diffuseColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
}`, kp = `#include <common>
#include <batching_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <shadowmap_pars_vertex>
void main() {
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphinstance_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <worldpos_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`, Hp = `uniform vec3 color;
uniform float opacity;
#include <common>
#include <packing>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <logdepthbuf_pars_fragment>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
void main() {
	#include <logdepthbuf_fragment>
	gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
}`, Gp = `uniform float rotation;
uniform vec2 center;
#include <common>
#include <uv_pars_vertex>
#include <fog_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	vec4 mvPosition = modelViewMatrix[ 3 ];
	vec2 scale = vec2( length( modelMatrix[ 0 ].xyz ), length( modelMatrix[ 1 ].xyz ) );
	#ifndef USE_SIZEATTENUATION
		bool isPerspective = isPerspectiveMatrix( projectionMatrix );
		if ( isPerspective ) scale *= - mvPosition.z;
	#endif
	vec2 alignedPosition = ( position.xy - ( center - vec2( 0.5 ) ) ) * scale;
	vec2 rotatedPosition;
	rotatedPosition.x = cos( rotation ) * alignedPosition.x - sin( rotation ) * alignedPosition.y;
	rotatedPosition.y = sin( rotation ) * alignedPosition.x + cos( rotation ) * alignedPosition.y;
	mvPosition.xy += rotatedPosition;
	gl_Position = projectionMatrix * mvPosition;
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <fog_vertex>
}`, Vp = `uniform vec3 diffuse;
uniform float opacity;
#include <common>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	vec3 outgoingLight = vec3( 0.0 );
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	outgoingLight = diffuseColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
}`, Jt = {
  alphahash_fragment: hf,
  alphahash_pars_fragment: ff,
  alphamap_fragment: df,
  alphamap_pars_fragment: pf,
  alphatest_fragment: mf,
  alphatest_pars_fragment: gf,
  aomap_fragment: _f,
  aomap_pars_fragment: vf,
  batching_pars_vertex: xf,
  batching_vertex: Mf,
  begin_vertex: yf,
  beginnormal_vertex: Sf,
  bsdfs: Ef,
  iridescence_fragment: bf,
  bumpmap_pars_fragment: Tf,
  clipping_planes_fragment: Af,
  clipping_planes_pars_fragment: wf,
  clipping_planes_pars_vertex: Rf,
  clipping_planes_vertex: Cf,
  color_fragment: Pf,
  color_pars_fragment: Lf,
  color_pars_vertex: Df,
  color_vertex: If,
  common: Uf,
  cube_uv_reflection_fragment: Nf,
  defaultnormal_vertex: Ff,
  displacementmap_pars_vertex: Of,
  displacementmap_vertex: Bf,
  emissivemap_fragment: zf,
  emissivemap_pars_fragment: kf,
  colorspace_fragment: Hf,
  colorspace_pars_fragment: Gf,
  envmap_fragment: Vf,
  envmap_common_pars_fragment: Wf,
  envmap_pars_fragment: Xf,
  envmap_pars_vertex: qf,
  envmap_physical_pars_fragment: id,
  envmap_vertex: Yf,
  fog_vertex: $f,
  fog_pars_vertex: Kf,
  fog_fragment: Zf,
  fog_pars_fragment: Jf,
  gradientmap_pars_fragment: Qf,
  lightmap_pars_fragment: jf,
  lights_lambert_fragment: td,
  lights_lambert_pars_fragment: ed,
  lights_pars_begin: nd,
  lights_toon_fragment: rd,
  lights_toon_pars_fragment: sd,
  lights_phong_fragment: ad,
  lights_phong_pars_fragment: od,
  lights_physical_fragment: cd,
  lights_physical_pars_fragment: ld,
  lights_fragment_begin: ud,
  lights_fragment_maps: hd,
  lights_fragment_end: fd,
  logdepthbuf_fragment: dd,
  logdepthbuf_pars_fragment: pd,
  logdepthbuf_pars_vertex: md,
  logdepthbuf_vertex: gd,
  map_fragment: _d,
  map_pars_fragment: vd,
  map_particle_fragment: xd,
  map_particle_pars_fragment: Md,
  metalnessmap_fragment: yd,
  metalnessmap_pars_fragment: Sd,
  morphinstance_vertex: Ed,
  morphcolor_vertex: bd,
  morphnormal_vertex: Td,
  morphtarget_pars_vertex: Ad,
  morphtarget_vertex: wd,
  normal_fragment_begin: Rd,
  normal_fragment_maps: Cd,
  normal_pars_fragment: Pd,
  normal_pars_vertex: Ld,
  normal_vertex: Dd,
  normalmap_pars_fragment: Id,
  clearcoat_normal_fragment_begin: Ud,
  clearcoat_normal_fragment_maps: Nd,
  clearcoat_pars_fragment: Fd,
  iridescence_pars_fragment: Od,
  opaque_fragment: Bd,
  packing: zd,
  premultiplied_alpha_fragment: kd,
  project_vertex: Hd,
  dithering_fragment: Gd,
  dithering_pars_fragment: Vd,
  roughnessmap_fragment: Wd,
  roughnessmap_pars_fragment: Xd,
  shadowmap_pars_fragment: qd,
  shadowmap_pars_vertex: Yd,
  shadowmap_vertex: $d,
  shadowmask_pars_fragment: Kd,
  skinbase_vertex: Zd,
  skinning_pars_vertex: Jd,
  skinning_vertex: Qd,
  skinnormal_vertex: jd,
  specularmap_fragment: tp,
  specularmap_pars_fragment: ep,
  tonemapping_fragment: np,
  tonemapping_pars_fragment: ip,
  transmission_fragment: rp,
  transmission_pars_fragment: sp,
  uv_pars_fragment: ap,
  uv_pars_vertex: op,
  uv_vertex: cp,
  worldpos_vertex: lp,
  background_vert: up,
  background_frag: hp,
  backgroundCube_vert: fp,
  backgroundCube_frag: dp,
  cube_vert: pp,
  cube_frag: mp,
  depth_vert: gp,
  depth_frag: _p,
  distanceRGBA_vert: vp,
  distanceRGBA_frag: xp,
  equirect_vert: Mp,
  equirect_frag: yp,
  linedashed_vert: Sp,
  linedashed_frag: Ep,
  meshbasic_vert: bp,
  meshbasic_frag: Tp,
  meshlambert_vert: Ap,
  meshlambert_frag: wp,
  meshmatcap_vert: Rp,
  meshmatcap_frag: Cp,
  meshnormal_vert: Pp,
  meshnormal_frag: Lp,
  meshphong_vert: Dp,
  meshphong_frag: Ip,
  meshphysical_vert: Up,
  meshphysical_frag: Np,
  meshtoon_vert: Fp,
  meshtoon_frag: Op,
  points_vert: Bp,
  points_frag: zp,
  shadow_vert: kp,
  shadow_frag: Hp,
  sprite_vert: Gp,
  sprite_frag: Vp
}, Ct = {
  common: {
    diffuse: { value: /* @__PURE__ */ new ee(16777215) },
    opacity: { value: 1 },
    map: { value: null },
    mapTransform: { value: /* @__PURE__ */ new Zt() },
    alphaMap: { value: null },
    alphaMapTransform: { value: /* @__PURE__ */ new Zt() },
    alphaTest: { value: 0 }
  },
  specularmap: {
    specularMap: { value: null },
    specularMapTransform: { value: /* @__PURE__ */ new Zt() }
  },
  envmap: {
    envMap: { value: null },
    envMapRotation: { value: /* @__PURE__ */ new Zt() },
    flipEnvMap: { value: -1 },
    reflectivity: { value: 1 },
    // basic, lambert, phong
    ior: { value: 1.5 },
    // physical
    refractionRatio: { value: 0.98 }
    // basic, lambert, phong
  },
  aomap: {
    aoMap: { value: null },
    aoMapIntensity: { value: 1 },
    aoMapTransform: { value: /* @__PURE__ */ new Zt() }
  },
  lightmap: {
    lightMap: { value: null },
    lightMapIntensity: { value: 1 },
    lightMapTransform: { value: /* @__PURE__ */ new Zt() }
  },
  bumpmap: {
    bumpMap: { value: null },
    bumpMapTransform: { value: /* @__PURE__ */ new Zt() },
    bumpScale: { value: 1 }
  },
  normalmap: {
    normalMap: { value: null },
    normalMapTransform: { value: /* @__PURE__ */ new Zt() },
    normalScale: { value: /* @__PURE__ */ new Yt(1, 1) }
  },
  displacementmap: {
    displacementMap: { value: null },
    displacementMapTransform: { value: /* @__PURE__ */ new Zt() },
    displacementScale: { value: 1 },
    displacementBias: { value: 0 }
  },
  emissivemap: {
    emissiveMap: { value: null },
    emissiveMapTransform: { value: /* @__PURE__ */ new Zt() }
  },
  metalnessmap: {
    metalnessMap: { value: null },
    metalnessMapTransform: { value: /* @__PURE__ */ new Zt() }
  },
  roughnessmap: {
    roughnessMap: { value: null },
    roughnessMapTransform: { value: /* @__PURE__ */ new Zt() }
  },
  gradientmap: {
    gradientMap: { value: null }
  },
  fog: {
    fogDensity: { value: 25e-5 },
    fogNear: { value: 1 },
    fogFar: { value: 2e3 },
    fogColor: { value: /* @__PURE__ */ new ee(16777215) }
  },
  lights: {
    ambientLightColor: { value: [] },
    lightProbe: { value: [] },
    directionalLights: { value: [], properties: {
      direction: {},
      color: {}
    } },
    directionalLightShadows: { value: [], properties: {
      shadowIntensity: 1,
      shadowBias: {},
      shadowNormalBias: {},
      shadowRadius: {},
      shadowMapSize: {}
    } },
    directionalShadowMap: { value: [] },
    directionalShadowMatrix: { value: [] },
    spotLights: { value: [], properties: {
      color: {},
      position: {},
      direction: {},
      distance: {},
      coneCos: {},
      penumbraCos: {},
      decay: {}
    } },
    spotLightShadows: { value: [], properties: {
      shadowIntensity: 1,
      shadowBias: {},
      shadowNormalBias: {},
      shadowRadius: {},
      shadowMapSize: {}
    } },
    spotLightMap: { value: [] },
    spotShadowMap: { value: [] },
    spotLightMatrix: { value: [] },
    pointLights: { value: [], properties: {
      color: {},
      position: {},
      decay: {},
      distance: {}
    } },
    pointLightShadows: { value: [], properties: {
      shadowIntensity: 1,
      shadowBias: {},
      shadowNormalBias: {},
      shadowRadius: {},
      shadowMapSize: {},
      shadowCameraNear: {},
      shadowCameraFar: {}
    } },
    pointShadowMap: { value: [] },
    pointShadowMatrix: { value: [] },
    hemisphereLights: { value: [], properties: {
      direction: {},
      skyColor: {},
      groundColor: {}
    } },
    // TODO (abelnation): RectAreaLight BRDF data needs to be moved from example to main src
    rectAreaLights: { value: [], properties: {
      color: {},
      position: {},
      width: {},
      height: {}
    } },
    ltc_1: { value: null },
    ltc_2: { value: null }
  },
  points: {
    diffuse: { value: /* @__PURE__ */ new ee(16777215) },
    opacity: { value: 1 },
    size: { value: 1 },
    scale: { value: 1 },
    map: { value: null },
    alphaMap: { value: null },
    alphaMapTransform: { value: /* @__PURE__ */ new Zt() },
    alphaTest: { value: 0 },
    uvTransform: { value: /* @__PURE__ */ new Zt() }
  },
  sprite: {
    diffuse: { value: /* @__PURE__ */ new ee(16777215) },
    opacity: { value: 1 },
    center: { value: /* @__PURE__ */ new Yt(0.5, 0.5) },
    rotation: { value: 0 },
    map: { value: null },
    mapTransform: { value: /* @__PURE__ */ new Zt() },
    alphaMap: { value: null },
    alphaMapTransform: { value: /* @__PURE__ */ new Zt() },
    alphaTest: { value: 0 }
  }
}, Sn = {
  basic: {
    uniforms: /* @__PURE__ */ Fe([
      Ct.common,
      Ct.specularmap,
      Ct.envmap,
      Ct.aomap,
      Ct.lightmap,
      Ct.fog
    ]),
    vertexShader: Jt.meshbasic_vert,
    fragmentShader: Jt.meshbasic_frag
  },
  lambert: {
    uniforms: /* @__PURE__ */ Fe([
      Ct.common,
      Ct.specularmap,
      Ct.envmap,
      Ct.aomap,
      Ct.lightmap,
      Ct.emissivemap,
      Ct.bumpmap,
      Ct.normalmap,
      Ct.displacementmap,
      Ct.fog,
      Ct.lights,
      {
        emissive: { value: /* @__PURE__ */ new ee(0) }
      }
    ]),
    vertexShader: Jt.meshlambert_vert,
    fragmentShader: Jt.meshlambert_frag
  },
  phong: {
    uniforms: /* @__PURE__ */ Fe([
      Ct.common,
      Ct.specularmap,
      Ct.envmap,
      Ct.aomap,
      Ct.lightmap,
      Ct.emissivemap,
      Ct.bumpmap,
      Ct.normalmap,
      Ct.displacementmap,
      Ct.fog,
      Ct.lights,
      {
        emissive: { value: /* @__PURE__ */ new ee(0) },
        specular: { value: /* @__PURE__ */ new ee(1118481) },
        shininess: { value: 30 }
      }
    ]),
    vertexShader: Jt.meshphong_vert,
    fragmentShader: Jt.meshphong_frag
  },
  standard: {
    uniforms: /* @__PURE__ */ Fe([
      Ct.common,
      Ct.envmap,
      Ct.aomap,
      Ct.lightmap,
      Ct.emissivemap,
      Ct.bumpmap,
      Ct.normalmap,
      Ct.displacementmap,
      Ct.roughnessmap,
      Ct.metalnessmap,
      Ct.fog,
      Ct.lights,
      {
        emissive: { value: /* @__PURE__ */ new ee(0) },
        roughness: { value: 1 },
        metalness: { value: 0 },
        envMapIntensity: { value: 1 }
      }
    ]),
    vertexShader: Jt.meshphysical_vert,
    fragmentShader: Jt.meshphysical_frag
  },
  toon: {
    uniforms: /* @__PURE__ */ Fe([
      Ct.common,
      Ct.aomap,
      Ct.lightmap,
      Ct.emissivemap,
      Ct.bumpmap,
      Ct.normalmap,
      Ct.displacementmap,
      Ct.gradientmap,
      Ct.fog,
      Ct.lights,
      {
        emissive: { value: /* @__PURE__ */ new ee(0) }
      }
    ]),
    vertexShader: Jt.meshtoon_vert,
    fragmentShader: Jt.meshtoon_frag
  },
  matcap: {
    uniforms: /* @__PURE__ */ Fe([
      Ct.common,
      Ct.bumpmap,
      Ct.normalmap,
      Ct.displacementmap,
      Ct.fog,
      {
        matcap: { value: null }
      }
    ]),
    vertexShader: Jt.meshmatcap_vert,
    fragmentShader: Jt.meshmatcap_frag
  },
  points: {
    uniforms: /* @__PURE__ */ Fe([
      Ct.points,
      Ct.fog
    ]),
    vertexShader: Jt.points_vert,
    fragmentShader: Jt.points_frag
  },
  dashed: {
    uniforms: /* @__PURE__ */ Fe([
      Ct.common,
      Ct.fog,
      {
        scale: { value: 1 },
        dashSize: { value: 1 },
        totalSize: { value: 2 }
      }
    ]),
    vertexShader: Jt.linedashed_vert,
    fragmentShader: Jt.linedashed_frag
  },
  depth: {
    uniforms: /* @__PURE__ */ Fe([
      Ct.common,
      Ct.displacementmap
    ]),
    vertexShader: Jt.depth_vert,
    fragmentShader: Jt.depth_frag
  },
  normal: {
    uniforms: /* @__PURE__ */ Fe([
      Ct.common,
      Ct.bumpmap,
      Ct.normalmap,
      Ct.displacementmap,
      {
        opacity: { value: 1 }
      }
    ]),
    vertexShader: Jt.meshnormal_vert,
    fragmentShader: Jt.meshnormal_frag
  },
  sprite: {
    uniforms: /* @__PURE__ */ Fe([
      Ct.sprite,
      Ct.fog
    ]),
    vertexShader: Jt.sprite_vert,
    fragmentShader: Jt.sprite_frag
  },
  background: {
    uniforms: {
      uvTransform: { value: /* @__PURE__ */ new Zt() },
      t2D: { value: null },
      backgroundIntensity: { value: 1 }
    },
    vertexShader: Jt.background_vert,
    fragmentShader: Jt.background_frag
  },
  backgroundCube: {
    uniforms: {
      envMap: { value: null },
      flipEnvMap: { value: -1 },
      backgroundBlurriness: { value: 0 },
      backgroundIntensity: { value: 1 },
      backgroundRotation: { value: /* @__PURE__ */ new Zt() }
    },
    vertexShader: Jt.backgroundCube_vert,
    fragmentShader: Jt.backgroundCube_frag
  },
  cube: {
    uniforms: {
      tCube: { value: null },
      tFlip: { value: -1 },
      opacity: { value: 1 }
    },
    vertexShader: Jt.cube_vert,
    fragmentShader: Jt.cube_frag
  },
  equirect: {
    uniforms: {
      tEquirect: { value: null }
    },
    vertexShader: Jt.equirect_vert,
    fragmentShader: Jt.equirect_frag
  },
  distanceRGBA: {
    uniforms: /* @__PURE__ */ Fe([
      Ct.common,
      Ct.displacementmap,
      {
        referencePosition: { value: /* @__PURE__ */ new V() },
        nearDistance: { value: 1 },
        farDistance: { value: 1e3 }
      }
    ]),
    vertexShader: Jt.distanceRGBA_vert,
    fragmentShader: Jt.distanceRGBA_frag
  },
  shadow: {
    uniforms: /* @__PURE__ */ Fe([
      Ct.lights,
      Ct.fog,
      {
        color: { value: /* @__PURE__ */ new ee(0) },
        opacity: { value: 1 }
      }
    ]),
    vertexShader: Jt.shadow_vert,
    fragmentShader: Jt.shadow_frag
  }
};
Sn.physical = {
  uniforms: /* @__PURE__ */ Fe([
    Sn.standard.uniforms,
    {
      clearcoat: { value: 0 },
      clearcoatMap: { value: null },
      clearcoatMapTransform: { value: /* @__PURE__ */ new Zt() },
      clearcoatNormalMap: { value: null },
      clearcoatNormalMapTransform: { value: /* @__PURE__ */ new Zt() },
      clearcoatNormalScale: { value: /* @__PURE__ */ new Yt(1, 1) },
      clearcoatRoughness: { value: 0 },
      clearcoatRoughnessMap: { value: null },
      clearcoatRoughnessMapTransform: { value: /* @__PURE__ */ new Zt() },
      dispersion: { value: 0 },
      iridescence: { value: 0 },
      iridescenceMap: { value: null },
      iridescenceMapTransform: { value: /* @__PURE__ */ new Zt() },
      iridescenceIOR: { value: 1.3 },
      iridescenceThicknessMinimum: { value: 100 },
      iridescenceThicknessMaximum: { value: 400 },
      iridescenceThicknessMap: { value: null },
      iridescenceThicknessMapTransform: { value: /* @__PURE__ */ new Zt() },
      sheen: { value: 0 },
      sheenColor: { value: /* @__PURE__ */ new ee(0) },
      sheenColorMap: { value: null },
      sheenColorMapTransform: { value: /* @__PURE__ */ new Zt() },
      sheenRoughness: { value: 1 },
      sheenRoughnessMap: { value: null },
      sheenRoughnessMapTransform: { value: /* @__PURE__ */ new Zt() },
      transmission: { value: 0 },
      transmissionMap: { value: null },
      transmissionMapTransform: { value: /* @__PURE__ */ new Zt() },
      transmissionSamplerSize: { value: /* @__PURE__ */ new Yt() },
      transmissionSamplerMap: { value: null },
      thickness: { value: 0 },
      thicknessMap: { value: null },
      thicknessMapTransform: { value: /* @__PURE__ */ new Zt() },
      attenuationDistance: { value: 0 },
      attenuationColor: { value: /* @__PURE__ */ new ee(0) },
      specularColor: { value: /* @__PURE__ */ new ee(1, 1, 1) },
      specularColorMap: { value: null },
      specularColorMapTransform: { value: /* @__PURE__ */ new Zt() },
      specularIntensity: { value: 1 },
      specularIntensityMap: { value: null },
      specularIntensityMapTransform: { value: /* @__PURE__ */ new Zt() },
      anisotropyVector: { value: /* @__PURE__ */ new Yt() },
      anisotropyMap: { value: null },
      anisotropyMapTransform: { value: /* @__PURE__ */ new Zt() }
    }
  ]),
  vertexShader: Jt.meshphysical_vert,
  fragmentShader: Jt.meshphysical_frag
};
const Rs = { r: 0, b: 0, g: 0 }, xi = /* @__PURE__ */ new Wn(), Wp = /* @__PURE__ */ new me();
function Xp(i, t, e, n, r, s, a) {
  const o = new ee(0);
  let c = s === !0 ? 0 : 1, l, u, f = null, d = 0, p = null;
  function v(T) {
    let y = T.isScene === !0 ? T.background : null;
    return y && y.isTexture && (y = (T.backgroundBlurriness > 0 ? e : t).get(y)), y;
  }
  function E(T) {
    let y = !1;
    const h = v(T);
    h === null ? m(o, c) : h && h.isColor && (m(h, 1), y = !0);
    const _ = i.xr.getEnvironmentBlendMode();
    _ === "additive" ? n.buffers.color.setClear(0, 0, 0, 1, a) : _ === "alpha-blend" && n.buffers.color.setClear(0, 0, 0, 0, a), (i.autoClear || y) && (n.buffers.depth.setTest(!0), n.buffers.depth.setMask(!0), n.buffers.color.setMask(!0), i.clear(i.autoClearColor, i.autoClearDepth, i.autoClearStencil));
  }
  function g(T, y) {
    const h = v(y);
    h && (h.isCubeTexture || h.mapping === qs) ? (u === void 0 && (u = new ye(
      new ss(1, 1, 1),
      new on({
        name: "BackgroundCubeMaterial",
        uniforms: pr(Sn.backgroundCube.uniforms),
        vertexShader: Sn.backgroundCube.vertexShader,
        fragmentShader: Sn.backgroundCube.fragmentShader,
        side: We,
        depthTest: !1,
        depthWrite: !1,
        fog: !1,
        allowOverride: !1
      })
    ), u.geometry.deleteAttribute("normal"), u.geometry.deleteAttribute("uv"), u.onBeforeRender = function(_, x, A) {
      this.matrixWorld.copyPosition(A.matrixWorld);
    }, Object.defineProperty(u.material, "envMap", {
      get: function() {
        return this.uniforms.envMap.value;
      }
    }), r.update(u)), xi.copy(y.backgroundRotation), xi.x *= -1, xi.y *= -1, xi.z *= -1, h.isCubeTexture && h.isRenderTargetTexture === !1 && (xi.y *= -1, xi.z *= -1), u.material.uniforms.envMap.value = h, u.material.uniforms.flipEnvMap.value = h.isCubeTexture && h.isRenderTargetTexture === !1 ? -1 : 1, u.material.uniforms.backgroundBlurriness.value = y.backgroundBlurriness, u.material.uniforms.backgroundIntensity.value = y.backgroundIntensity, u.material.uniforms.backgroundRotation.value.setFromMatrix4(Wp.makeRotationFromEuler(xi)), u.material.toneMapped = re.getTransfer(h.colorSpace) !== ce, (f !== h || d !== h.version || p !== i.toneMapping) && (u.material.needsUpdate = !0, f = h, d = h.version, p = i.toneMapping), u.layers.enableAll(), T.unshift(u, u.geometry, u.material, 0, 0, null)) : h && h.isTexture && (l === void 0 && (l = new ye(
      new Oi(2, 2),
      new on({
        name: "BackgroundMaterial",
        uniforms: pr(Sn.background.uniforms),
        vertexShader: Sn.background.vertexShader,
        fragmentShader: Sn.background.fragmentShader,
        side: ui,
        depthTest: !1,
        depthWrite: !1,
        fog: !1,
        allowOverride: !1
      })
    ), l.geometry.deleteAttribute("normal"), Object.defineProperty(l.material, "map", {
      get: function() {
        return this.uniforms.t2D.value;
      }
    }), r.update(l)), l.material.uniforms.t2D.value = h, l.material.uniforms.backgroundIntensity.value = y.backgroundIntensity, l.material.toneMapped = re.getTransfer(h.colorSpace) !== ce, h.matrixAutoUpdate === !0 && h.updateMatrix(), l.material.uniforms.uvTransform.value.copy(h.matrix), (f !== h || d !== h.version || p !== i.toneMapping) && (l.material.needsUpdate = !0, f = h, d = h.version, p = i.toneMapping), l.layers.enableAll(), T.unshift(l, l.geometry, l.material, 0, 0, null));
  }
  function m(T, y) {
    T.getRGB(Rs, Ll(i)), n.buffers.color.setClear(Rs.r, Rs.g, Rs.b, y, a);
  }
  function b() {
    u !== void 0 && (u.geometry.dispose(), u.material.dispose(), u = void 0), l !== void 0 && (l.geometry.dispose(), l.material.dispose(), l = void 0);
  }
  return {
    getClearColor: function() {
      return o;
    },
    setClearColor: function(T, y = 1) {
      o.set(T), c = y, m(o, c);
    },
    getClearAlpha: function() {
      return c;
    },
    setClearAlpha: function(T) {
      c = T, m(o, c);
    },
    render: E,
    addToRenderList: g,
    dispose: b
  };
}
function qp(i, t) {
  const e = i.getParameter(i.MAX_VERTEX_ATTRIBS), n = {}, r = d(null);
  let s = r, a = !1;
  function o(M, R, P, N, U) {
    let z = !1;
    const F = f(N, P, R);
    s !== F && (s = F, l(s.object)), z = p(M, N, P, U), z && v(M, N, P, U), U !== null && t.update(U, i.ELEMENT_ARRAY_BUFFER), (z || a) && (a = !1, y(M, R, P, N), U !== null && i.bindBuffer(i.ELEMENT_ARRAY_BUFFER, t.get(U).buffer));
  }
  function c() {
    return i.createVertexArray();
  }
  function l(M) {
    return i.bindVertexArray(M);
  }
  function u(M) {
    return i.deleteVertexArray(M);
  }
  function f(M, R, P) {
    const N = P.wireframe === !0;
    let U = n[M.id];
    U === void 0 && (U = {}, n[M.id] = U);
    let z = U[R.id];
    z === void 0 && (z = {}, U[R.id] = z);
    let F = z[N];
    return F === void 0 && (F = d(c()), z[N] = F), F;
  }
  function d(M) {
    const R = [], P = [], N = [];
    for (let U = 0; U < e; U++)
      R[U] = 0, P[U] = 0, N[U] = 0;
    return {
      // for backward compatibility on non-VAO support browser
      geometry: null,
      program: null,
      wireframe: !1,
      newAttributes: R,
      enabledAttributes: P,
      attributeDivisors: N,
      object: M,
      attributes: {},
      index: null
    };
  }
  function p(M, R, P, N) {
    const U = s.attributes, z = R.attributes;
    let F = 0;
    const Q = P.getAttributes();
    for (const D in Q)
      if (Q[D].location >= 0) {
        const G = U[D];
        let Z = z[D];
        if (Z === void 0 && (D === "instanceMatrix" && M.instanceMatrix && (Z = M.instanceMatrix), D === "instanceColor" && M.instanceColor && (Z = M.instanceColor)), G === void 0 || G.attribute !== Z || Z && G.data !== Z.data) return !0;
        F++;
      }
    return s.attributesNum !== F || s.index !== N;
  }
  function v(M, R, P, N) {
    const U = {}, z = R.attributes;
    let F = 0;
    const Q = P.getAttributes();
    for (const D in Q)
      if (Q[D].location >= 0) {
        let G = z[D];
        G === void 0 && (D === "instanceMatrix" && M.instanceMatrix && (G = M.instanceMatrix), D === "instanceColor" && M.instanceColor && (G = M.instanceColor));
        const Z = {};
        Z.attribute = G, G && G.data && (Z.data = G.data), U[D] = Z, F++;
      }
    s.attributes = U, s.attributesNum = F, s.index = N;
  }
  function E() {
    const M = s.newAttributes;
    for (let R = 0, P = M.length; R < P; R++)
      M[R] = 0;
  }
  function g(M) {
    m(M, 0);
  }
  function m(M, R) {
    const P = s.newAttributes, N = s.enabledAttributes, U = s.attributeDivisors;
    P[M] = 1, N[M] === 0 && (i.enableVertexAttribArray(M), N[M] = 1), U[M] !== R && (i.vertexAttribDivisor(M, R), U[M] = R);
  }
  function b() {
    const M = s.newAttributes, R = s.enabledAttributes;
    for (let P = 0, N = R.length; P < N; P++)
      R[P] !== M[P] && (i.disableVertexAttribArray(P), R[P] = 0);
  }
  function T(M, R, P, N, U, z, F) {
    F === !0 ? i.vertexAttribIPointer(M, R, P, U, z) : i.vertexAttribPointer(M, R, P, N, U, z);
  }
  function y(M, R, P, N) {
    E();
    const U = N.attributes, z = P.getAttributes(), F = R.defaultAttributeValues;
    for (const Q in z) {
      const D = z[Q];
      if (D.location >= 0) {
        let O = U[Q];
        if (O === void 0 && (Q === "instanceMatrix" && M.instanceMatrix && (O = M.instanceMatrix), Q === "instanceColor" && M.instanceColor && (O = M.instanceColor)), O !== void 0) {
          const G = O.normalized, Z = O.itemSize, B = t.get(O);
          if (B === void 0) continue;
          const $ = B.buffer, Y = B.type, ht = B.bytesPerElement, q = Y === i.INT || Y === i.UNSIGNED_INT || O.gpuType === Oo;
          if (O.isInterleavedBufferAttribute) {
            const et = O.data, gt = et.stride, Lt = O.offset;
            if (et.isInstancedInterleavedBuffer) {
              for (let at = 0; at < D.locationSize; at++)
                m(D.location + at, et.meshPerAttribute);
              M.isInstancedMesh !== !0 && N._maxInstanceCount === void 0 && (N._maxInstanceCount = et.meshPerAttribute * et.count);
            } else
              for (let at = 0; at < D.locationSize; at++)
                g(D.location + at);
            i.bindBuffer(i.ARRAY_BUFFER, $);
            for (let at = 0; at < D.locationSize; at++)
              T(
                D.location + at,
                Z / D.locationSize,
                Y,
                G,
                gt * ht,
                (Lt + Z / D.locationSize * at) * ht,
                q
              );
          } else {
            if (O.isInstancedBufferAttribute) {
              for (let et = 0; et < D.locationSize; et++)
                m(D.location + et, O.meshPerAttribute);
              M.isInstancedMesh !== !0 && N._maxInstanceCount === void 0 && (N._maxInstanceCount = O.meshPerAttribute * O.count);
            } else
              for (let et = 0; et < D.locationSize; et++)
                g(D.location + et);
            i.bindBuffer(i.ARRAY_BUFFER, $);
            for (let et = 0; et < D.locationSize; et++)
              T(
                D.location + et,
                Z / D.locationSize,
                Y,
                G,
                Z * ht,
                Z / D.locationSize * et * ht,
                q
              );
          }
        } else if (F !== void 0) {
          const G = F[Q];
          if (G !== void 0)
            switch (G.length) {
              case 2:
                i.vertexAttrib2fv(D.location, G);
                break;
              case 3:
                i.vertexAttrib3fv(D.location, G);
                break;
              case 4:
                i.vertexAttrib4fv(D.location, G);
                break;
              default:
                i.vertexAttrib1fv(D.location, G);
            }
        }
      }
    }
    b();
  }
  function h() {
    A();
    for (const M in n) {
      const R = n[M];
      for (const P in R) {
        const N = R[P];
        for (const U in N)
          u(N[U].object), delete N[U];
        delete R[P];
      }
      delete n[M];
    }
  }
  function _(M) {
    if (n[M.id] === void 0) return;
    const R = n[M.id];
    for (const P in R) {
      const N = R[P];
      for (const U in N)
        u(N[U].object), delete N[U];
      delete R[P];
    }
    delete n[M.id];
  }
  function x(M) {
    for (const R in n) {
      const P = n[R];
      if (P[M.id] === void 0) continue;
      const N = P[M.id];
      for (const U in N)
        u(N[U].object), delete N[U];
      delete P[M.id];
    }
  }
  function A() {
    S(), a = !0, s !== r && (s = r, l(s.object));
  }
  function S() {
    r.geometry = null, r.program = null, r.wireframe = !1;
  }
  return {
    setup: o,
    reset: A,
    resetDefaultState: S,
    dispose: h,
    releaseStatesOfGeometry: _,
    releaseStatesOfProgram: x,
    initAttributes: E,
    enableAttribute: g,
    disableUnusedAttributes: b
  };
}
function Yp(i, t, e) {
  let n;
  function r(l) {
    n = l;
  }
  function s(l, u) {
    i.drawArrays(n, l, u), e.update(u, n, 1);
  }
  function a(l, u, f) {
    f !== 0 && (i.drawArraysInstanced(n, l, u, f), e.update(u, n, f));
  }
  function o(l, u, f) {
    if (f === 0) return;
    t.get("WEBGL_multi_draw").multiDrawArraysWEBGL(n, l, 0, u, 0, f);
    let p = 0;
    for (let v = 0; v < f; v++)
      p += u[v];
    e.update(p, n, 1);
  }
  function c(l, u, f, d) {
    if (f === 0) return;
    const p = t.get("WEBGL_multi_draw");
    if (p === null)
      for (let v = 0; v < l.length; v++)
        a(l[v], u[v], d[v]);
    else {
      p.multiDrawArraysInstancedWEBGL(n, l, 0, u, 0, d, 0, f);
      let v = 0;
      for (let E = 0; E < f; E++)
        v += u[E] * d[E];
      e.update(v, n, 1);
    }
  }
  this.setMode = r, this.render = s, this.renderInstances = a, this.renderMultiDraw = o, this.renderMultiDrawInstances = c;
}
function $p(i, t, e, n) {
  let r;
  function s() {
    if (r !== void 0) return r;
    if (t.has("EXT_texture_filter_anisotropic") === !0) {
      const x = t.get("EXT_texture_filter_anisotropic");
      r = i.getParameter(x.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
    } else
      r = 0;
    return r;
  }
  function a(x) {
    return !(x !== Mn && n.convert(x) !== i.getParameter(i.IMPLEMENTATION_COLOR_READ_FORMAT));
  }
  function o(x) {
    const A = x === es && (t.has("EXT_color_buffer_half_float") || t.has("EXT_color_buffer_float"));
    return !(x !== Vn && n.convert(x) !== i.getParameter(i.IMPLEMENTATION_COLOR_READ_TYPE) && // Edge and Chrome Mac < 52 (#9513)
    x !== Tn && !A);
  }
  function c(x) {
    if (x === "highp") {
      if (i.getShaderPrecisionFormat(i.VERTEX_SHADER, i.HIGH_FLOAT).precision > 0 && i.getShaderPrecisionFormat(i.FRAGMENT_SHADER, i.HIGH_FLOAT).precision > 0)
        return "highp";
      x = "mediump";
    }
    return x === "mediump" && i.getShaderPrecisionFormat(i.VERTEX_SHADER, i.MEDIUM_FLOAT).precision > 0 && i.getShaderPrecisionFormat(i.FRAGMENT_SHADER, i.MEDIUM_FLOAT).precision > 0 ? "mediump" : "lowp";
  }
  let l = e.precision !== void 0 ? e.precision : "highp";
  const u = c(l);
  u !== l && (console.warn("THREE.WebGLRenderer:", l, "not supported, using", u, "instead."), l = u);
  const f = e.logarithmicDepthBuffer === !0, d = e.reversedDepthBuffer === !0 && t.has("EXT_clip_control"), p = i.getParameter(i.MAX_TEXTURE_IMAGE_UNITS), v = i.getParameter(i.MAX_VERTEX_TEXTURE_IMAGE_UNITS), E = i.getParameter(i.MAX_TEXTURE_SIZE), g = i.getParameter(i.MAX_CUBE_MAP_TEXTURE_SIZE), m = i.getParameter(i.MAX_VERTEX_ATTRIBS), b = i.getParameter(i.MAX_VERTEX_UNIFORM_VECTORS), T = i.getParameter(i.MAX_VARYING_VECTORS), y = i.getParameter(i.MAX_FRAGMENT_UNIFORM_VECTORS), h = v > 0, _ = i.getParameter(i.MAX_SAMPLES);
  return {
    isWebGL2: !0,
    // keeping this for backwards compatibility
    getMaxAnisotropy: s,
    getMaxPrecision: c,
    textureFormatReadable: a,
    textureTypeReadable: o,
    precision: l,
    logarithmicDepthBuffer: f,
    reversedDepthBuffer: d,
    maxTextures: p,
    maxVertexTextures: v,
    maxTextureSize: E,
    maxCubemapSize: g,
    maxAttributes: m,
    maxVertexUniforms: b,
    maxVaryings: T,
    maxFragmentUniforms: y,
    vertexTextures: h,
    maxSamples: _
  };
}
function Kp(i) {
  const t = this;
  let e = null, n = 0, r = !1, s = !1;
  const a = new Si(), o = new Zt(), c = { value: null, needsUpdate: !1 };
  this.uniform = c, this.numPlanes = 0, this.numIntersection = 0, this.init = function(f, d) {
    const p = f.length !== 0 || d || // enable state of previous frame - the clipping code has to
    // run another frame in order to reset the state:
    n !== 0 || r;
    return r = d, n = f.length, p;
  }, this.beginShadows = function() {
    s = !0, u(null);
  }, this.endShadows = function() {
    s = !1;
  }, this.setGlobalState = function(f, d) {
    e = u(f, d, 0);
  }, this.setState = function(f, d, p) {
    const v = f.clippingPlanes, E = f.clipIntersection, g = f.clipShadows, m = i.get(f);
    if (!r || v === null || v.length === 0 || s && !g)
      s ? u(null) : l();
    else {
      const b = s ? 0 : n, T = b * 4;
      let y = m.clippingState || null;
      c.value = y, y = u(v, d, T, p);
      for (let h = 0; h !== T; ++h)
        y[h] = e[h];
      m.clippingState = y, this.numIntersection = E ? this.numPlanes : 0, this.numPlanes += b;
    }
  };
  function l() {
    c.value !== e && (c.value = e, c.needsUpdate = n > 0), t.numPlanes = n, t.numIntersection = 0;
  }
  function u(f, d, p, v) {
    const E = f !== null ? f.length : 0;
    let g = null;
    if (E !== 0) {
      if (g = c.value, v !== !0 || g === null) {
        const m = p + E * 4, b = d.matrixWorldInverse;
        o.getNormalMatrix(b), (g === null || g.length < m) && (g = new Float32Array(m));
        for (let T = 0, y = p; T !== E; ++T, y += 4)
          a.copy(f[T]).applyMatrix4(b, o), a.normal.toArray(g, y), g[y + 3] = a.constant;
      }
      c.value = g, c.needsUpdate = !0;
    }
    return t.numPlanes = E, t.numIntersection = 0, g;
  }
}
function Zp(i) {
  let t = /* @__PURE__ */ new WeakMap();
  function e(a, o) {
    return o === Ka ? a.mapping = hr : o === Za && (a.mapping = fr), a;
  }
  function n(a) {
    if (a && a.isTexture) {
      const o = a.mapping;
      if (o === Ka || o === Za)
        if (t.has(a)) {
          const c = t.get(a).texture;
          return e(c, a.mapping);
        } else {
          const c = a.image;
          if (c && c.height > 0) {
            const l = new Uh(c.height);
            return l.fromEquirectangularTexture(i, a), t.set(a, l), a.addEventListener("dispose", r), e(l.texture, a.mapping);
          } else
            return null;
        }
    }
    return a;
  }
  function r(a) {
    const o = a.target;
    o.removeEventListener("dispose", r);
    const c = t.get(o);
    c !== void 0 && (t.delete(o), c.dispose());
  }
  function s() {
    t = /* @__PURE__ */ new WeakMap();
  }
  return {
    get: n,
    dispose: s
  };
}
const ar = 4, Lc = [0.125, 0.215, 0.35, 0.446, 0.526, 0.582], Ai = 20, Pa = /* @__PURE__ */ new of(), Dc = /* @__PURE__ */ new ee();
let La = null, Da = 0, Ia = 0, Ua = !1;
const Ei = (1 + Math.sqrt(5)) / 2, nr = 1 / Ei, Ic = [
  /* @__PURE__ */ new V(-Ei, nr, 0),
  /* @__PURE__ */ new V(Ei, nr, 0),
  /* @__PURE__ */ new V(-nr, 0, Ei),
  /* @__PURE__ */ new V(nr, 0, Ei),
  /* @__PURE__ */ new V(0, Ei, -nr),
  /* @__PURE__ */ new V(0, Ei, nr),
  /* @__PURE__ */ new V(-1, 1, -1),
  /* @__PURE__ */ new V(1, 1, -1),
  /* @__PURE__ */ new V(-1, 1, 1),
  /* @__PURE__ */ new V(1, 1, 1)
], Jp = /* @__PURE__ */ new V();
class Uc {
  /**
   * Constructs a new PMREM generator.
   *
   * @param {WebGLRenderer} renderer - The renderer.
   */
  constructor(t) {
    this._renderer = t, this._pingPongRenderTarget = null, this._lodMax = 0, this._cubeSize = 0, this._lodPlanes = [], this._sizeLods = [], this._sigmas = [], this._blurMaterial = null, this._cubemapMaterial = null, this._equirectMaterial = null, this._compileMaterial(this._blurMaterial);
  }
  /**
   * Generates a PMREM from a supplied Scene, which can be faster than using an
   * image if networking bandwidth is low. Optional sigma specifies a blur radius
   * in radians to be applied to the scene before PMREM generation. Optional near
   * and far planes ensure the scene is rendered in its entirety.
   *
   * @param {Scene} scene - The scene to be captured.
   * @param {number} [sigma=0] - The blur radius in radians.
   * @param {number} [near=0.1] - The near plane distance.
   * @param {number} [far=100] - The far plane distance.
   * @param {Object} [options={}] - The configuration options.
   * @param {number} [options.size=256] - The texture size of the PMREM.
   * @param {Vector3} [options.renderTarget=origin] - The position of the internal cube camera that renders the scene.
   * @return {WebGLRenderTarget} The resulting PMREM.
   */
  fromScene(t, e = 0, n = 0.1, r = 100, s = {}) {
    const {
      size: a = 256,
      position: o = Jp
    } = s;
    La = this._renderer.getRenderTarget(), Da = this._renderer.getActiveCubeFace(), Ia = this._renderer.getActiveMipmapLevel(), Ua = this._renderer.xr.enabled, this._renderer.xr.enabled = !1, this._setSize(a);
    const c = this._allocateTargets();
    return c.depthBuffer = !0, this._sceneToCubeUV(t, n, r, c, o), e > 0 && this._blur(c, 0, 0, e), this._applyPMREM(c), this._cleanup(c), c;
  }
  /**
   * Generates a PMREM from an equirectangular texture, which can be either LDR
   * or HDR. The ideal input image size is 1k (1024 x 512),
   * as this matches best with the 256 x 256 cubemap output.
   *
   * @param {Texture} equirectangular - The equirectangular texture to be converted.
   * @param {?WebGLRenderTarget} [renderTarget=null] - The render target to use.
   * @return {WebGLRenderTarget} The resulting PMREM.
   */
  fromEquirectangular(t, e = null) {
    return this._fromTexture(t, e);
  }
  /**
   * Generates a PMREM from an cubemap texture, which can be either LDR
   * or HDR. The ideal input cube size is 256 x 256,
   * as this matches best with the 256 x 256 cubemap output.
   *
   * @param {Texture} cubemap - The cubemap texture to be converted.
   * @param {?WebGLRenderTarget} [renderTarget=null] - The render target to use.
   * @return {WebGLRenderTarget} The resulting PMREM.
   */
  fromCubemap(t, e = null) {
    return this._fromTexture(t, e);
  }
  /**
   * Pre-compiles the cubemap shader. You can get faster start-up by invoking this method during
   * your texture's network fetch for increased concurrency.
   */
  compileCubemapShader() {
    this._cubemapMaterial === null && (this._cubemapMaterial = Oc(), this._compileMaterial(this._cubemapMaterial));
  }
  /**
   * Pre-compiles the equirectangular shader. You can get faster start-up by invoking this method during
   * your texture's network fetch for increased concurrency.
   */
  compileEquirectangularShader() {
    this._equirectMaterial === null && (this._equirectMaterial = Fc(), this._compileMaterial(this._equirectMaterial));
  }
  /**
   * Disposes of the PMREMGenerator's internal memory. Note that PMREMGenerator is a static class,
   * so you should not need more than one PMREMGenerator object. If you do, calling dispose() on
   * one of them will cause any others to also become unusable.
   */
  dispose() {
    this._dispose(), this._cubemapMaterial !== null && this._cubemapMaterial.dispose(), this._equirectMaterial !== null && this._equirectMaterial.dispose();
  }
  // private interface
  _setSize(t) {
    this._lodMax = Math.floor(Math.log2(t)), this._cubeSize = Math.pow(2, this._lodMax);
  }
  _dispose() {
    this._blurMaterial !== null && this._blurMaterial.dispose(), this._pingPongRenderTarget !== null && this._pingPongRenderTarget.dispose();
    for (let t = 0; t < this._lodPlanes.length; t++)
      this._lodPlanes[t].dispose();
  }
  _cleanup(t) {
    this._renderer.setRenderTarget(La, Da, Ia), this._renderer.xr.enabled = Ua, t.scissorTest = !1, Cs(t, 0, 0, t.width, t.height);
  }
  _fromTexture(t, e) {
    t.mapping === hr || t.mapping === fr ? this._setSize(t.image.length === 0 ? 16 : t.image[0].width || t.image[0].image.width) : this._setSize(t.image.width / 4), La = this._renderer.getRenderTarget(), Da = this._renderer.getActiveCubeFace(), Ia = this._renderer.getActiveMipmapLevel(), Ua = this._renderer.xr.enabled, this._renderer.xr.enabled = !1;
    const n = e || this._allocateTargets();
    return this._textureToCubeUV(t, n), this._applyPMREM(n), this._cleanup(n), n;
  }
  _allocateTargets() {
    const t = 3 * Math.max(this._cubeSize, 112), e = 4 * this._cubeSize, n = {
      magFilter: bn,
      minFilter: bn,
      generateMipmaps: !1,
      type: es,
      format: Mn,
      colorSpace: dr,
      depthBuffer: !1
    }, r = Nc(t, e, n);
    if (this._pingPongRenderTarget === null || this._pingPongRenderTarget.width !== t || this._pingPongRenderTarget.height !== e) {
      this._pingPongRenderTarget !== null && this._dispose(), this._pingPongRenderTarget = Nc(t, e, n);
      const { _lodMax: s } = this;
      ({ sizeLods: this._sizeLods, lodPlanes: this._lodPlanes, sigmas: this._sigmas } = Qp(s)), this._blurMaterial = jp(s, t, e);
    }
    return r;
  }
  _compileMaterial(t) {
    const e = new ye(this._lodPlanes[0], t);
    this._renderer.compile(e, Pa);
  }
  _sceneToCubeUV(t, e, n, r, s) {
    const c = new rn(90, 1, e, n), l = [1, -1, 1, 1, 1, 1], u = [1, 1, 1, -1, -1, -1], f = this._renderer, d = f.autoClear, p = f.toneMapping;
    f.getClearColor(Dc), f.toneMapping = li, f.autoClear = !1, f.state.buffers.depth.getReversed() && (f.setRenderTarget(r), f.clearDepth(), f.setRenderTarget(null));
    const E = new Ii({
      name: "PMREM.Background",
      side: We,
      depthWrite: !1,
      depthTest: !1
    }), g = new ye(new ss(), E);
    let m = !1;
    const b = t.background;
    b ? b.isColor && (E.color.copy(b), t.background = null, m = !0) : (E.color.copy(Dc), m = !0);
    for (let T = 0; T < 6; T++) {
      const y = T % 3;
      y === 0 ? (c.up.set(0, l[T], 0), c.position.set(s.x, s.y, s.z), c.lookAt(s.x + u[T], s.y, s.z)) : y === 1 ? (c.up.set(0, 0, l[T]), c.position.set(s.x, s.y, s.z), c.lookAt(s.x, s.y + u[T], s.z)) : (c.up.set(0, l[T], 0), c.position.set(s.x, s.y, s.z), c.lookAt(s.x, s.y, s.z + u[T]));
      const h = this._cubeSize;
      Cs(r, y * h, T > 2 ? h : 0, h, h), f.setRenderTarget(r), m && f.render(g, c), f.render(t, c);
    }
    g.geometry.dispose(), g.material.dispose(), f.toneMapping = p, f.autoClear = d, t.background = b;
  }
  _textureToCubeUV(t, e) {
    const n = this._renderer, r = t.mapping === hr || t.mapping === fr;
    r ? (this._cubemapMaterial === null && (this._cubemapMaterial = Oc()), this._cubemapMaterial.uniforms.flipEnvMap.value = t.isRenderTargetTexture === !1 ? -1 : 1) : this._equirectMaterial === null && (this._equirectMaterial = Fc());
    const s = r ? this._cubemapMaterial : this._equirectMaterial, a = new ye(this._lodPlanes[0], s), o = s.uniforms;
    o.envMap.value = t;
    const c = this._cubeSize;
    Cs(e, 0, 0, 3 * c, 2 * c), n.setRenderTarget(e), n.render(a, Pa);
  }
  _applyPMREM(t) {
    const e = this._renderer, n = e.autoClear;
    e.autoClear = !1;
    const r = this._lodPlanes.length;
    for (let s = 1; s < r; s++) {
      const a = Math.sqrt(this._sigmas[s] * this._sigmas[s] - this._sigmas[s - 1] * this._sigmas[s - 1]), o = Ic[(r - s - 1) % Ic.length];
      this._blur(t, s - 1, s, a, o);
    }
    e.autoClear = n;
  }
  /**
   * This is a two-pass Gaussian blur for a cubemap. Normally this is done
   * vertically and horizontally, but this breaks down on a cube. Here we apply
   * the blur latitudinally (around the poles), and then longitudinally (towards
   * the poles) to approximate the orthogonally-separable blur. It is least
   * accurate at the poles, but still does a decent job.
   *
   * @private
   * @param {WebGLRenderTarget} cubeUVRenderTarget
   * @param {number} lodIn
   * @param {number} lodOut
   * @param {number} sigma
   * @param {Vector3} [poleAxis]
   */
  _blur(t, e, n, r, s) {
    const a = this._pingPongRenderTarget;
    this._halfBlur(
      t,
      a,
      e,
      n,
      r,
      "latitudinal",
      s
    ), this._halfBlur(
      a,
      t,
      n,
      n,
      r,
      "longitudinal",
      s
    );
  }
  _halfBlur(t, e, n, r, s, a, o) {
    const c = this._renderer, l = this._blurMaterial;
    a !== "latitudinal" && a !== "longitudinal" && console.error(
      "blur direction must be either latitudinal or longitudinal!"
    );
    const u = 3, f = new ye(this._lodPlanes[r], l), d = l.uniforms, p = this._sizeLods[n] - 1, v = isFinite(s) ? Math.PI / (2 * p) : 2 * Math.PI / (2 * Ai - 1), E = s / v, g = isFinite(s) ? 1 + Math.floor(u * E) : Ai;
    g > Ai && console.warn(`sigmaRadians, ${s}, is too large and will clip, as it requested ${g} samples when the maximum is set to ${Ai}`);
    const m = [];
    let b = 0;
    for (let x = 0; x < Ai; ++x) {
      const A = x / E, S = Math.exp(-A * A / 2);
      m.push(S), x === 0 ? b += S : x < g && (b += 2 * S);
    }
    for (let x = 0; x < m.length; x++)
      m[x] = m[x] / b;
    d.envMap.value = t.texture, d.samples.value = g, d.weights.value = m, d.latitudinal.value = a === "latitudinal", o && (d.poleAxis.value = o);
    const { _lodMax: T } = this;
    d.dTheta.value = v, d.mipInt.value = T - n;
    const y = this._sizeLods[r], h = 3 * y * (r > T - ar ? r - T + ar : 0), _ = 4 * (this._cubeSize - y);
    Cs(e, h, _, 3 * y, 2 * y), c.setRenderTarget(e), c.render(f, Pa);
  }
}
function Qp(i) {
  const t = [], e = [], n = [];
  let r = i;
  const s = i - ar + 1 + Lc.length;
  for (let a = 0; a < s; a++) {
    const o = Math.pow(2, r);
    e.push(o);
    let c = 1 / o;
    a > i - ar ? c = Lc[a - i + ar - 1] : a === 0 && (c = 0), n.push(c);
    const l = 1 / (o - 2), u = -l, f = 1 + l, d = [u, u, f, u, f, f, u, u, f, f, u, f], p = 6, v = 6, E = 3, g = 2, m = 1, b = new Float32Array(E * v * p), T = new Float32Array(g * v * p), y = new Float32Array(m * v * p);
    for (let _ = 0; _ < p; _++) {
      const x = _ % 3 * 2 / 3 - 1, A = _ > 2 ? 0 : -1, S = [
        x,
        A,
        0,
        x + 2 / 3,
        A,
        0,
        x + 2 / 3,
        A + 1,
        0,
        x,
        A,
        0,
        x + 2 / 3,
        A + 1,
        0,
        x,
        A + 1,
        0
      ];
      b.set(S, E * v * _), T.set(d, g * v * _);
      const M = [_, _, _, _, _, _];
      y.set(M, m * v * _);
    }
    const h = new cn();
    h.setAttribute("position", new an(b, E)), h.setAttribute("uv", new an(T, g)), h.setAttribute("faceIndex", new an(y, m)), t.push(h), r > ar && r--;
  }
  return { lodPlanes: t, sizeLods: e, sigmas: n };
}
function Nc(i, t, e) {
  const n = new Di(i, t, e);
  return n.texture.mapping = qs, n.texture.name = "PMREM.cubeUv", n.scissorTest = !0, n;
}
function Cs(i, t, e, n, r) {
  i.viewport.set(t, e, n, r), i.scissor.set(t, e, n, r);
}
function jp(i, t, e) {
  const n = new Float32Array(Ai), r = new V(0, 1, 0);
  return new on({
    name: "SphericalGaussianBlur",
    defines: {
      n: Ai,
      CUBEUV_TEXEL_WIDTH: 1 / t,
      CUBEUV_TEXEL_HEIGHT: 1 / e,
      CUBEUV_MAX_MIP: `${i}.0`
    },
    uniforms: {
      envMap: { value: null },
      samples: { value: 1 },
      weights: { value: n },
      latitudinal: { value: !1 },
      dTheta: { value: 0 },
      mipInt: { value: 0 },
      poleAxis: { value: r }
    },
    vertexShader: Yo(),
    fragmentShader: (
      /* glsl */
      `

			precision mediump float;
			precision mediump int;

			varying vec3 vOutputDirection;

			uniform sampler2D envMap;
			uniform int samples;
			uniform float weights[ n ];
			uniform bool latitudinal;
			uniform float dTheta;
			uniform float mipInt;
			uniform vec3 poleAxis;

			#define ENVMAP_TYPE_CUBE_UV
			#include <cube_uv_reflection_fragment>

			vec3 getSample( float theta, vec3 axis ) {

				float cosTheta = cos( theta );
				// Rodrigues' axis-angle rotation
				vec3 sampleDirection = vOutputDirection * cosTheta
					+ cross( axis, vOutputDirection ) * sin( theta )
					+ axis * dot( axis, vOutputDirection ) * ( 1.0 - cosTheta );

				return bilinearCubeUV( envMap, sampleDirection, mipInt );

			}

			void main() {

				vec3 axis = latitudinal ? poleAxis : cross( poleAxis, vOutputDirection );

				if ( all( equal( axis, vec3( 0.0 ) ) ) ) {

					axis = vec3( vOutputDirection.z, 0.0, - vOutputDirection.x );

				}

				axis = normalize( axis );

				gl_FragColor = vec4( 0.0, 0.0, 0.0, 1.0 );
				gl_FragColor.rgb += weights[ 0 ] * getSample( 0.0, axis );

				for ( int i = 1; i < n; i++ ) {

					if ( i >= samples ) {

						break;

					}

					float theta = dTheta * float( i );
					gl_FragColor.rgb += weights[ i ] * getSample( -1.0 * theta, axis );
					gl_FragColor.rgb += weights[ i ] * getSample( theta, axis );

				}

			}
		`
    ),
    blending: ci,
    depthTest: !1,
    depthWrite: !1
  });
}
function Fc() {
  return new on({
    name: "EquirectangularToCubeUV",
    uniforms: {
      envMap: { value: null }
    },
    vertexShader: Yo(),
    fragmentShader: (
      /* glsl */
      `

			precision mediump float;
			precision mediump int;

			varying vec3 vOutputDirection;

			uniform sampler2D envMap;

			#include <common>

			void main() {

				vec3 outputDirection = normalize( vOutputDirection );
				vec2 uv = equirectUv( outputDirection );

				gl_FragColor = vec4( texture2D ( envMap, uv ).rgb, 1.0 );

			}
		`
    ),
    blending: ci,
    depthTest: !1,
    depthWrite: !1
  });
}
function Oc() {
  return new on({
    name: "CubemapToCubeUV",
    uniforms: {
      envMap: { value: null },
      flipEnvMap: { value: -1 }
    },
    vertexShader: Yo(),
    fragmentShader: (
      /* glsl */
      `

			precision mediump float;
			precision mediump int;

			uniform float flipEnvMap;

			varying vec3 vOutputDirection;

			uniform samplerCube envMap;

			void main() {

				gl_FragColor = textureCube( envMap, vec3( flipEnvMap * vOutputDirection.x, vOutputDirection.yz ) );

			}
		`
    ),
    blending: ci,
    depthTest: !1,
    depthWrite: !1
  });
}
function Yo() {
  return (
    /* glsl */
    `

		precision mediump float;
		precision mediump int;

		attribute float faceIndex;

		varying vec3 vOutputDirection;

		// RH coordinate system; PMREM face-indexing convention
		vec3 getDirection( vec2 uv, float face ) {

			uv = 2.0 * uv - 1.0;

			vec3 direction = vec3( uv, 1.0 );

			if ( face == 0.0 ) {

				direction = direction.zyx; // ( 1, v, u ) pos x

			} else if ( face == 1.0 ) {

				direction = direction.xzy;
				direction.xz *= -1.0; // ( -u, 1, -v ) pos y

			} else if ( face == 2.0 ) {

				direction.x *= -1.0; // ( -u, v, 1 ) pos z

			} else if ( face == 3.0 ) {

				direction = direction.zyx;
				direction.xz *= -1.0; // ( -1, v, -u ) neg x

			} else if ( face == 4.0 ) {

				direction = direction.xzy;
				direction.xy *= -1.0; // ( -u, -1, v ) neg y

			} else if ( face == 5.0 ) {

				direction.z *= -1.0; // ( u, v, -1 ) neg z

			}

			return direction;

		}

		void main() {

			vOutputDirection = getDirection( uv, faceIndex );
			gl_Position = vec4( position, 1.0 );

		}
	`
  );
}
function t0(i) {
  let t = /* @__PURE__ */ new WeakMap(), e = null;
  function n(o) {
    if (o && o.isTexture) {
      const c = o.mapping, l = c === Ka || c === Za, u = c === hr || c === fr;
      if (l || u) {
        let f = t.get(o);
        const d = f !== void 0 ? f.texture.pmremVersion : 0;
        if (o.isRenderTargetTexture && o.pmremVersion !== d)
          return e === null && (e = new Uc(i)), f = l ? e.fromEquirectangular(o, f) : e.fromCubemap(o, f), f.texture.pmremVersion = o.pmremVersion, t.set(o, f), f.texture;
        if (f !== void 0)
          return f.texture;
        {
          const p = o.image;
          return l && p && p.height > 0 || u && p && r(p) ? (e === null && (e = new Uc(i)), f = l ? e.fromEquirectangular(o) : e.fromCubemap(o), f.texture.pmremVersion = o.pmremVersion, t.set(o, f), o.addEventListener("dispose", s), f.texture) : null;
        }
      }
    }
    return o;
  }
  function r(o) {
    let c = 0;
    const l = 6;
    for (let u = 0; u < l; u++)
      o[u] !== void 0 && c++;
    return c === l;
  }
  function s(o) {
    const c = o.target;
    c.removeEventListener("dispose", s);
    const l = t.get(c);
    l !== void 0 && (t.delete(c), l.dispose());
  }
  function a() {
    t = /* @__PURE__ */ new WeakMap(), e !== null && (e.dispose(), e = null);
  }
  return {
    get: n,
    dispose: a
  };
}
function e0(i) {
  const t = {};
  function e(n) {
    if (t[n] !== void 0)
      return t[n];
    let r;
    switch (n) {
      case "WEBGL_depth_texture":
        r = i.getExtension("WEBGL_depth_texture") || i.getExtension("MOZ_WEBGL_depth_texture") || i.getExtension("WEBKIT_WEBGL_depth_texture");
        break;
      case "EXT_texture_filter_anisotropic":
        r = i.getExtension("EXT_texture_filter_anisotropic") || i.getExtension("MOZ_EXT_texture_filter_anisotropic") || i.getExtension("WEBKIT_EXT_texture_filter_anisotropic");
        break;
      case "WEBGL_compressed_texture_s3tc":
        r = i.getExtension("WEBGL_compressed_texture_s3tc") || i.getExtension("MOZ_WEBGL_compressed_texture_s3tc") || i.getExtension("WEBKIT_WEBGL_compressed_texture_s3tc");
        break;
      case "WEBGL_compressed_texture_pvrtc":
        r = i.getExtension("WEBGL_compressed_texture_pvrtc") || i.getExtension("WEBKIT_WEBGL_compressed_texture_pvrtc");
        break;
      default:
        r = i.getExtension(n);
    }
    return t[n] = r, r;
  }
  return {
    has: function(n) {
      return e(n) !== null;
    },
    init: function() {
      e("EXT_color_buffer_float"), e("WEBGL_clip_cull_distance"), e("OES_texture_float_linear"), e("EXT_color_buffer_half_float"), e("WEBGL_multisampled_render_to_texture"), e("WEBGL_render_shared_exponent");
    },
    get: function(n) {
      const r = e(n);
      return r === null && $r("THREE.WebGLRenderer: " + n + " extension not supported."), r;
    }
  };
}
function n0(i, t, e, n) {
  const r = {}, s = /* @__PURE__ */ new WeakMap();
  function a(f) {
    const d = f.target;
    d.index !== null && t.remove(d.index);
    for (const v in d.attributes)
      t.remove(d.attributes[v]);
    d.removeEventListener("dispose", a), delete r[d.id];
    const p = s.get(d);
    p && (t.remove(p), s.delete(d)), n.releaseStatesOfGeometry(d), d.isInstancedBufferGeometry === !0 && delete d._maxInstanceCount, e.memory.geometries--;
  }
  function o(f, d) {
    return r[d.id] === !0 || (d.addEventListener("dispose", a), r[d.id] = !0, e.memory.geometries++), d;
  }
  function c(f) {
    const d = f.attributes;
    for (const p in d)
      t.update(d[p], i.ARRAY_BUFFER);
  }
  function l(f) {
    const d = [], p = f.index, v = f.attributes.position;
    let E = 0;
    if (p !== null) {
      const b = p.array;
      E = p.version;
      for (let T = 0, y = b.length; T < y; T += 3) {
        const h = b[T + 0], _ = b[T + 1], x = b[T + 2];
        d.push(h, _, _, x, x, h);
      }
    } else if (v !== void 0) {
      const b = v.array;
      E = v.version;
      for (let T = 0, y = b.length / 3 - 1; T < y; T += 3) {
        const h = T + 0, _ = T + 1, x = T + 2;
        d.push(h, _, _, x, x, h);
      }
    } else
      return;
    const g = new (Tl(d) ? Pl : Cl)(d, 1);
    g.version = E;
    const m = s.get(f);
    m && t.remove(m), s.set(f, g);
  }
  function u(f) {
    const d = s.get(f);
    if (d) {
      const p = f.index;
      p !== null && d.version < p.version && l(f);
    } else
      l(f);
    return s.get(f);
  }
  return {
    get: o,
    update: c,
    getWireframeAttribute: u
  };
}
function i0(i, t, e) {
  let n;
  function r(d) {
    n = d;
  }
  let s, a;
  function o(d) {
    s = d.type, a = d.bytesPerElement;
  }
  function c(d, p) {
    i.drawElements(n, p, s, d * a), e.update(p, n, 1);
  }
  function l(d, p, v) {
    v !== 0 && (i.drawElementsInstanced(n, p, s, d * a, v), e.update(p, n, v));
  }
  function u(d, p, v) {
    if (v === 0) return;
    t.get("WEBGL_multi_draw").multiDrawElementsWEBGL(n, p, 0, s, d, 0, v);
    let g = 0;
    for (let m = 0; m < v; m++)
      g += p[m];
    e.update(g, n, 1);
  }
  function f(d, p, v, E) {
    if (v === 0) return;
    const g = t.get("WEBGL_multi_draw");
    if (g === null)
      for (let m = 0; m < d.length; m++)
        l(d[m] / a, p[m], E[m]);
    else {
      g.multiDrawElementsInstancedWEBGL(n, p, 0, s, d, 0, E, 0, v);
      let m = 0;
      for (let b = 0; b < v; b++)
        m += p[b] * E[b];
      e.update(m, n, 1);
    }
  }
  this.setMode = r, this.setIndex = o, this.render = c, this.renderInstances = l, this.renderMultiDraw = u, this.renderMultiDrawInstances = f;
}
function r0(i) {
  const t = {
    geometries: 0,
    textures: 0
  }, e = {
    frame: 0,
    calls: 0,
    triangles: 0,
    points: 0,
    lines: 0
  };
  function n(s, a, o) {
    switch (e.calls++, a) {
      case i.TRIANGLES:
        e.triangles += o * (s / 3);
        break;
      case i.LINES:
        e.lines += o * (s / 2);
        break;
      case i.LINE_STRIP:
        e.lines += o * (s - 1);
        break;
      case i.LINE_LOOP:
        e.lines += o * s;
        break;
      case i.POINTS:
        e.points += o * s;
        break;
      default:
        console.error("THREE.WebGLInfo: Unknown draw mode:", a);
        break;
    }
  }
  function r() {
    e.calls = 0, e.triangles = 0, e.points = 0, e.lines = 0;
  }
  return {
    memory: t,
    render: e,
    programs: null,
    autoReset: !0,
    reset: r,
    update: n
  };
}
function s0(i, t, e) {
  const n = /* @__PURE__ */ new WeakMap(), r = new ve();
  function s(a, o, c) {
    const l = a.morphTargetInfluences, u = o.morphAttributes.position || o.morphAttributes.normal || o.morphAttributes.color, f = u !== void 0 ? u.length : 0;
    let d = n.get(o);
    if (d === void 0 || d.count !== f) {
      let S = function() {
        x.dispose(), n.delete(o), o.removeEventListener("dispose", S);
      };
      d !== void 0 && d.texture.dispose();
      const p = o.morphAttributes.position !== void 0, v = o.morphAttributes.normal !== void 0, E = o.morphAttributes.color !== void 0, g = o.morphAttributes.position || [], m = o.morphAttributes.normal || [], b = o.morphAttributes.color || [];
      let T = 0;
      p === !0 && (T = 1), v === !0 && (T = 2), E === !0 && (T = 3);
      let y = o.attributes.position.count * T, h = 1;
      y > t.maxTextureSize && (h = Math.ceil(y / t.maxTextureSize), y = t.maxTextureSize);
      const _ = new Float32Array(y * h * 4 * f), x = new Al(_, y, h, f);
      x.type = Tn, x.needsUpdate = !0;
      const A = T * 4;
      for (let M = 0; M < f; M++) {
        const R = g[M], P = m[M], N = b[M], U = y * h * 4 * M;
        for (let z = 0; z < R.count; z++) {
          const F = z * A;
          p === !0 && (r.fromBufferAttribute(R, z), _[U + F + 0] = r.x, _[U + F + 1] = r.y, _[U + F + 2] = r.z, _[U + F + 3] = 0), v === !0 && (r.fromBufferAttribute(P, z), _[U + F + 4] = r.x, _[U + F + 5] = r.y, _[U + F + 6] = r.z, _[U + F + 7] = 0), E === !0 && (r.fromBufferAttribute(N, z), _[U + F + 8] = r.x, _[U + F + 9] = r.y, _[U + F + 10] = r.z, _[U + F + 11] = N.itemSize === 4 ? r.w : 1);
        }
      }
      d = {
        count: f,
        texture: x,
        size: new Yt(y, h)
      }, n.set(o, d), o.addEventListener("dispose", S);
    }
    if (a.isInstancedMesh === !0 && a.morphTexture !== null)
      c.getUniforms().setValue(i, "morphTexture", a.morphTexture, e);
    else {
      let p = 0;
      for (let E = 0; E < l.length; E++)
        p += l[E];
      const v = o.morphTargetsRelative ? 1 : 1 - p;
      c.getUniforms().setValue(i, "morphTargetBaseInfluence", v), c.getUniforms().setValue(i, "morphTargetInfluences", l);
    }
    c.getUniforms().setValue(i, "morphTargetsTexture", d.texture, e), c.getUniforms().setValue(i, "morphTargetsTextureSize", d.size);
  }
  return {
    update: s
  };
}
function a0(i, t, e, n) {
  let r = /* @__PURE__ */ new WeakMap();
  function s(c) {
    const l = n.render.frame, u = c.geometry, f = t.get(c, u);
    if (r.get(f) !== l && (t.update(f), r.set(f, l)), c.isInstancedMesh && (c.hasEventListener("dispose", o) === !1 && c.addEventListener("dispose", o), r.get(c) !== l && (e.update(c.instanceMatrix, i.ARRAY_BUFFER), c.instanceColor !== null && e.update(c.instanceColor, i.ARRAY_BUFFER), r.set(c, l))), c.isSkinnedMesh) {
      const d = c.skeleton;
      r.get(d) !== l && (d.update(), r.set(d, l));
    }
    return f;
  }
  function a() {
    r = /* @__PURE__ */ new WeakMap();
  }
  function o(c) {
    const l = c.target;
    l.removeEventListener("dispose", o), e.remove(l.instanceMatrix), l.instanceColor !== null && e.remove(l.instanceColor);
  }
  return {
    update: s,
    dispose: a
  };
}
const Hl = /* @__PURE__ */ new Ue(), Bc = /* @__PURE__ */ new Fl(1, 1), Gl = /* @__PURE__ */ new Al(), Vl = /* @__PURE__ */ new gh(), Wl = /* @__PURE__ */ new Il(), zc = [], kc = [], Hc = new Float32Array(16), Gc = new Float32Array(9), Vc = new Float32Array(4);
function yr(i, t, e) {
  const n = i[0];
  if (n <= 0 || n > 0) return i;
  const r = t * e;
  let s = zc[r];
  if (s === void 0 && (s = new Float32Array(r), zc[r] = s), t !== 0) {
    n.toArray(s, 0);
    for (let a = 1, o = 0; a !== t; ++a)
      o += e, i[a].toArray(s, o);
  }
  return s;
}
function Ee(i, t) {
  if (i.length !== t.length) return !1;
  for (let e = 0, n = i.length; e < n; e++)
    if (i[e] !== t[e]) return !1;
  return !0;
}
function be(i, t) {
  for (let e = 0, n = t.length; e < n; e++)
    i[e] = t[e];
}
function Zs(i, t) {
  let e = kc[t];
  e === void 0 && (e = new Int32Array(t), kc[t] = e);
  for (let n = 0; n !== t; ++n)
    e[n] = i.allocateTextureUnit();
  return e;
}
function o0(i, t) {
  const e = this.cache;
  e[0] !== t && (i.uniform1f(this.addr, t), e[0] = t);
}
function c0(i, t) {
  const e = this.cache;
  if (t.x !== void 0)
    (e[0] !== t.x || e[1] !== t.y) && (i.uniform2f(this.addr, t.x, t.y), e[0] = t.x, e[1] = t.y);
  else {
    if (Ee(e, t)) return;
    i.uniform2fv(this.addr, t), be(e, t);
  }
}
function l0(i, t) {
  const e = this.cache;
  if (t.x !== void 0)
    (e[0] !== t.x || e[1] !== t.y || e[2] !== t.z) && (i.uniform3f(this.addr, t.x, t.y, t.z), e[0] = t.x, e[1] = t.y, e[2] = t.z);
  else if (t.r !== void 0)
    (e[0] !== t.r || e[1] !== t.g || e[2] !== t.b) && (i.uniform3f(this.addr, t.r, t.g, t.b), e[0] = t.r, e[1] = t.g, e[2] = t.b);
  else {
    if (Ee(e, t)) return;
    i.uniform3fv(this.addr, t), be(e, t);
  }
}
function u0(i, t) {
  const e = this.cache;
  if (t.x !== void 0)
    (e[0] !== t.x || e[1] !== t.y || e[2] !== t.z || e[3] !== t.w) && (i.uniform4f(this.addr, t.x, t.y, t.z, t.w), e[0] = t.x, e[1] = t.y, e[2] = t.z, e[3] = t.w);
  else {
    if (Ee(e, t)) return;
    i.uniform4fv(this.addr, t), be(e, t);
  }
}
function h0(i, t) {
  const e = this.cache, n = t.elements;
  if (n === void 0) {
    if (Ee(e, t)) return;
    i.uniformMatrix2fv(this.addr, !1, t), be(e, t);
  } else {
    if (Ee(e, n)) return;
    Vc.set(n), i.uniformMatrix2fv(this.addr, !1, Vc), be(e, n);
  }
}
function f0(i, t) {
  const e = this.cache, n = t.elements;
  if (n === void 0) {
    if (Ee(e, t)) return;
    i.uniformMatrix3fv(this.addr, !1, t), be(e, t);
  } else {
    if (Ee(e, n)) return;
    Gc.set(n), i.uniformMatrix3fv(this.addr, !1, Gc), be(e, n);
  }
}
function d0(i, t) {
  const e = this.cache, n = t.elements;
  if (n === void 0) {
    if (Ee(e, t)) return;
    i.uniformMatrix4fv(this.addr, !1, t), be(e, t);
  } else {
    if (Ee(e, n)) return;
    Hc.set(n), i.uniformMatrix4fv(this.addr, !1, Hc), be(e, n);
  }
}
function p0(i, t) {
  const e = this.cache;
  e[0] !== t && (i.uniform1i(this.addr, t), e[0] = t);
}
function m0(i, t) {
  const e = this.cache;
  if (t.x !== void 0)
    (e[0] !== t.x || e[1] !== t.y) && (i.uniform2i(this.addr, t.x, t.y), e[0] = t.x, e[1] = t.y);
  else {
    if (Ee(e, t)) return;
    i.uniform2iv(this.addr, t), be(e, t);
  }
}
function g0(i, t) {
  const e = this.cache;
  if (t.x !== void 0)
    (e[0] !== t.x || e[1] !== t.y || e[2] !== t.z) && (i.uniform3i(this.addr, t.x, t.y, t.z), e[0] = t.x, e[1] = t.y, e[2] = t.z);
  else {
    if (Ee(e, t)) return;
    i.uniform3iv(this.addr, t), be(e, t);
  }
}
function _0(i, t) {
  const e = this.cache;
  if (t.x !== void 0)
    (e[0] !== t.x || e[1] !== t.y || e[2] !== t.z || e[3] !== t.w) && (i.uniform4i(this.addr, t.x, t.y, t.z, t.w), e[0] = t.x, e[1] = t.y, e[2] = t.z, e[3] = t.w);
  else {
    if (Ee(e, t)) return;
    i.uniform4iv(this.addr, t), be(e, t);
  }
}
function v0(i, t) {
  const e = this.cache;
  e[0] !== t && (i.uniform1ui(this.addr, t), e[0] = t);
}
function x0(i, t) {
  const e = this.cache;
  if (t.x !== void 0)
    (e[0] !== t.x || e[1] !== t.y) && (i.uniform2ui(this.addr, t.x, t.y), e[0] = t.x, e[1] = t.y);
  else {
    if (Ee(e, t)) return;
    i.uniform2uiv(this.addr, t), be(e, t);
  }
}
function M0(i, t) {
  const e = this.cache;
  if (t.x !== void 0)
    (e[0] !== t.x || e[1] !== t.y || e[2] !== t.z) && (i.uniform3ui(this.addr, t.x, t.y, t.z), e[0] = t.x, e[1] = t.y, e[2] = t.z);
  else {
    if (Ee(e, t)) return;
    i.uniform3uiv(this.addr, t), be(e, t);
  }
}
function y0(i, t) {
  const e = this.cache;
  if (t.x !== void 0)
    (e[0] !== t.x || e[1] !== t.y || e[2] !== t.z || e[3] !== t.w) && (i.uniform4ui(this.addr, t.x, t.y, t.z, t.w), e[0] = t.x, e[1] = t.y, e[2] = t.z, e[3] = t.w);
  else {
    if (Ee(e, t)) return;
    i.uniform4uiv(this.addr, t), be(e, t);
  }
}
function S0(i, t, e) {
  const n = this.cache, r = e.allocateTextureUnit();
  n[0] !== r && (i.uniform1i(this.addr, r), n[0] = r);
  let s;
  this.type === i.SAMPLER_2D_SHADOW ? (Bc.compareFunction = bl, s = Bc) : s = Hl, e.setTexture2D(t || s, r);
}
function E0(i, t, e) {
  const n = this.cache, r = e.allocateTextureUnit();
  n[0] !== r && (i.uniform1i(this.addr, r), n[0] = r), e.setTexture3D(t || Vl, r);
}
function b0(i, t, e) {
  const n = this.cache, r = e.allocateTextureUnit();
  n[0] !== r && (i.uniform1i(this.addr, r), n[0] = r), e.setTextureCube(t || Wl, r);
}
function T0(i, t, e) {
  const n = this.cache, r = e.allocateTextureUnit();
  n[0] !== r && (i.uniform1i(this.addr, r), n[0] = r), e.setTexture2DArray(t || Gl, r);
}
function A0(i) {
  switch (i) {
    case 5126:
      return o0;
    // FLOAT
    case 35664:
      return c0;
    // _VEC2
    case 35665:
      return l0;
    // _VEC3
    case 35666:
      return u0;
    // _VEC4
    case 35674:
      return h0;
    // _MAT2
    case 35675:
      return f0;
    // _MAT3
    case 35676:
      return d0;
    // _MAT4
    case 5124:
    case 35670:
      return p0;
    // INT, BOOL
    case 35667:
    case 35671:
      return m0;
    // _VEC2
    case 35668:
    case 35672:
      return g0;
    // _VEC3
    case 35669:
    case 35673:
      return _0;
    // _VEC4
    case 5125:
      return v0;
    // UINT
    case 36294:
      return x0;
    // _VEC2
    case 36295:
      return M0;
    // _VEC3
    case 36296:
      return y0;
    // _VEC4
    case 35678:
    // SAMPLER_2D
    case 36198:
    // SAMPLER_EXTERNAL_OES
    case 36298:
    // INT_SAMPLER_2D
    case 36306:
    // UNSIGNED_INT_SAMPLER_2D
    case 35682:
      return S0;
    case 35679:
    // SAMPLER_3D
    case 36299:
    // INT_SAMPLER_3D
    case 36307:
      return E0;
    case 35680:
    // SAMPLER_CUBE
    case 36300:
    // INT_SAMPLER_CUBE
    case 36308:
    // UNSIGNED_INT_SAMPLER_CUBE
    case 36293:
      return b0;
    case 36289:
    // SAMPLER_2D_ARRAY
    case 36303:
    // INT_SAMPLER_2D_ARRAY
    case 36311:
    // UNSIGNED_INT_SAMPLER_2D_ARRAY
    case 36292:
      return T0;
  }
}
function w0(i, t) {
  i.uniform1fv(this.addr, t);
}
function R0(i, t) {
  const e = yr(t, this.size, 2);
  i.uniform2fv(this.addr, e);
}
function C0(i, t) {
  const e = yr(t, this.size, 3);
  i.uniform3fv(this.addr, e);
}
function P0(i, t) {
  const e = yr(t, this.size, 4);
  i.uniform4fv(this.addr, e);
}
function L0(i, t) {
  const e = yr(t, this.size, 4);
  i.uniformMatrix2fv(this.addr, !1, e);
}
function D0(i, t) {
  const e = yr(t, this.size, 9);
  i.uniformMatrix3fv(this.addr, !1, e);
}
function I0(i, t) {
  const e = yr(t, this.size, 16);
  i.uniformMatrix4fv(this.addr, !1, e);
}
function U0(i, t) {
  i.uniform1iv(this.addr, t);
}
function N0(i, t) {
  i.uniform2iv(this.addr, t);
}
function F0(i, t) {
  i.uniform3iv(this.addr, t);
}
function O0(i, t) {
  i.uniform4iv(this.addr, t);
}
function B0(i, t) {
  i.uniform1uiv(this.addr, t);
}
function z0(i, t) {
  i.uniform2uiv(this.addr, t);
}
function k0(i, t) {
  i.uniform3uiv(this.addr, t);
}
function H0(i, t) {
  i.uniform4uiv(this.addr, t);
}
function G0(i, t, e) {
  const n = this.cache, r = t.length, s = Zs(e, r);
  Ee(n, s) || (i.uniform1iv(this.addr, s), be(n, s));
  for (let a = 0; a !== r; ++a)
    e.setTexture2D(t[a] || Hl, s[a]);
}
function V0(i, t, e) {
  const n = this.cache, r = t.length, s = Zs(e, r);
  Ee(n, s) || (i.uniform1iv(this.addr, s), be(n, s));
  for (let a = 0; a !== r; ++a)
    e.setTexture3D(t[a] || Vl, s[a]);
}
function W0(i, t, e) {
  const n = this.cache, r = t.length, s = Zs(e, r);
  Ee(n, s) || (i.uniform1iv(this.addr, s), be(n, s));
  for (let a = 0; a !== r; ++a)
    e.setTextureCube(t[a] || Wl, s[a]);
}
function X0(i, t, e) {
  const n = this.cache, r = t.length, s = Zs(e, r);
  Ee(n, s) || (i.uniform1iv(this.addr, s), be(n, s));
  for (let a = 0; a !== r; ++a)
    e.setTexture2DArray(t[a] || Gl, s[a]);
}
function q0(i) {
  switch (i) {
    case 5126:
      return w0;
    // FLOAT
    case 35664:
      return R0;
    // _VEC2
    case 35665:
      return C0;
    // _VEC3
    case 35666:
      return P0;
    // _VEC4
    case 35674:
      return L0;
    // _MAT2
    case 35675:
      return D0;
    // _MAT3
    case 35676:
      return I0;
    // _MAT4
    case 5124:
    case 35670:
      return U0;
    // INT, BOOL
    case 35667:
    case 35671:
      return N0;
    // _VEC2
    case 35668:
    case 35672:
      return F0;
    // _VEC3
    case 35669:
    case 35673:
      return O0;
    // _VEC4
    case 5125:
      return B0;
    // UINT
    case 36294:
      return z0;
    // _VEC2
    case 36295:
      return k0;
    // _VEC3
    case 36296:
      return H0;
    // _VEC4
    case 35678:
    // SAMPLER_2D
    case 36198:
    // SAMPLER_EXTERNAL_OES
    case 36298:
    // INT_SAMPLER_2D
    case 36306:
    // UNSIGNED_INT_SAMPLER_2D
    case 35682:
      return G0;
    case 35679:
    // SAMPLER_3D
    case 36299:
    // INT_SAMPLER_3D
    case 36307:
      return V0;
    case 35680:
    // SAMPLER_CUBE
    case 36300:
    // INT_SAMPLER_CUBE
    case 36308:
    // UNSIGNED_INT_SAMPLER_CUBE
    case 36293:
      return W0;
    case 36289:
    // SAMPLER_2D_ARRAY
    case 36303:
    // INT_SAMPLER_2D_ARRAY
    case 36311:
    // UNSIGNED_INT_SAMPLER_2D_ARRAY
    case 36292:
      return X0;
  }
}
class Y0 {
  constructor(t, e, n) {
    this.id = t, this.addr = n, this.cache = [], this.type = e.type, this.setValue = A0(e.type);
  }
}
class $0 {
  constructor(t, e, n) {
    this.id = t, this.addr = n, this.cache = [], this.type = e.type, this.size = e.size, this.setValue = q0(e.type);
  }
}
class K0 {
  constructor(t) {
    this.id = t, this.seq = [], this.map = {};
  }
  setValue(t, e, n) {
    const r = this.seq;
    for (let s = 0, a = r.length; s !== a; ++s) {
      const o = r[s];
      o.setValue(t, e[o.id], n);
    }
  }
}
const Na = /(\w+)(\])?(\[|\.)?/g;
function Wc(i, t) {
  i.seq.push(t), i.map[t.id] = t;
}
function Z0(i, t, e) {
  const n = i.name, r = n.length;
  for (Na.lastIndex = 0; ; ) {
    const s = Na.exec(n), a = Na.lastIndex;
    let o = s[1];
    const c = s[2] === "]", l = s[3];
    if (c && (o = o | 0), l === void 0 || l === "[" && a + 2 === r) {
      Wc(e, l === void 0 ? new Y0(o, i, t) : new $0(o, i, t));
      break;
    } else {
      let f = e.map[o];
      f === void 0 && (f = new K0(o), Wc(e, f)), e = f;
    }
  }
}
class Fs {
  constructor(t, e) {
    this.seq = [], this.map = {};
    const n = t.getProgramParameter(e, t.ACTIVE_UNIFORMS);
    for (let r = 0; r < n; ++r) {
      const s = t.getActiveUniform(e, r), a = t.getUniformLocation(e, s.name);
      Z0(s, a, this);
    }
  }
  setValue(t, e, n, r) {
    const s = this.map[e];
    s !== void 0 && s.setValue(t, n, r);
  }
  setOptional(t, e, n) {
    const r = e[n];
    r !== void 0 && this.setValue(t, n, r);
  }
  static upload(t, e, n, r) {
    for (let s = 0, a = e.length; s !== a; ++s) {
      const o = e[s], c = n[o.id];
      c.needsUpdate !== !1 && o.setValue(t, c.value, r);
    }
  }
  static seqWithValue(t, e) {
    const n = [];
    for (let r = 0, s = t.length; r !== s; ++r) {
      const a = t[r];
      a.id in e && n.push(a);
    }
    return n;
  }
}
function Xc(i, t, e) {
  const n = i.createShader(t);
  return i.shaderSource(n, e), i.compileShader(n), n;
}
const J0 = 37297;
let Q0 = 0;
function j0(i, t) {
  const e = i.split(`
`), n = [], r = Math.max(t - 6, 0), s = Math.min(t + 6, e.length);
  for (let a = r; a < s; a++) {
    const o = a + 1;
    n.push(`${o === t ? ">" : " "} ${o}: ${e[a]}`);
  }
  return n.join(`
`);
}
const qc = /* @__PURE__ */ new Zt();
function tm(i) {
  re._getMatrix(qc, re.workingColorSpace, i);
  const t = `mat3( ${qc.elements.map((e) => e.toFixed(4))} )`;
  switch (re.getTransfer(i)) {
    case Hs:
      return [t, "LinearTransferOETF"];
    case ce:
      return [t, "sRGBTransferOETF"];
    default:
      return console.warn("THREE.WebGLProgram: Unsupported color space: ", i), [t, "LinearTransferOETF"];
  }
}
function Yc(i, t, e) {
  const n = i.getShaderParameter(t, i.COMPILE_STATUS), s = (i.getShaderInfoLog(t) || "").trim();
  if (n && s === "") return "";
  const a = /ERROR: 0:(\d+)/.exec(s);
  if (a) {
    const o = parseInt(a[1]);
    return e.toUpperCase() + `

` + s + `

` + j0(i.getShaderSource(t), o);
  } else
    return s;
}
function em(i, t) {
  const e = tm(t);
  return [
    `vec4 ${i}( vec4 value ) {`,
    `	return ${e[1]}( vec4( value.rgb * ${e[0]}, value.a ) );`,
    "}"
  ].join(`
`);
}
function nm(i, t) {
  let e;
  switch (t) {
    case Vu:
      e = "Linear";
      break;
    case Wu:
      e = "Reinhard";
      break;
    case Xu:
      e = "Cineon";
      break;
    case qu:
      e = "ACESFilmic";
      break;
    case $u:
      e = "AgX";
      break;
    case Ku:
      e = "Neutral";
      break;
    case Yu:
      e = "Custom";
      break;
    default:
      console.warn("THREE.WebGLProgram: Unsupported toneMapping:", t), e = "Linear";
  }
  return "vec3 " + i + "( vec3 color ) { return " + e + "ToneMapping( color ); }";
}
const Ps = /* @__PURE__ */ new V();
function im() {
  re.getLuminanceCoefficients(Ps);
  const i = Ps.x.toFixed(4), t = Ps.y.toFixed(4), e = Ps.z.toFixed(4);
  return [
    "float luminance( const in vec3 rgb ) {",
    `	const vec3 weights = vec3( ${i}, ${t}, ${e} );`,
    "	return dot( weights, rgb );",
    "}"
  ].join(`
`);
}
function rm(i) {
  return [
    i.extensionClipCullDistance ? "#extension GL_ANGLE_clip_cull_distance : require" : "",
    i.extensionMultiDraw ? "#extension GL_ANGLE_multi_draw : require" : ""
  ].filter(Or).join(`
`);
}
function sm(i) {
  const t = [];
  for (const e in i) {
    const n = i[e];
    n !== !1 && t.push("#define " + e + " " + n);
  }
  return t.join(`
`);
}
function am(i, t) {
  const e = {}, n = i.getProgramParameter(t, i.ACTIVE_ATTRIBUTES);
  for (let r = 0; r < n; r++) {
    const s = i.getActiveAttrib(t, r), a = s.name;
    let o = 1;
    s.type === i.FLOAT_MAT2 && (o = 2), s.type === i.FLOAT_MAT3 && (o = 3), s.type === i.FLOAT_MAT4 && (o = 4), e[a] = {
      type: s.type,
      location: i.getAttribLocation(t, a),
      locationSize: o
    };
  }
  return e;
}
function Or(i) {
  return i !== "";
}
function $c(i, t) {
  const e = t.numSpotLightShadows + t.numSpotLightMaps - t.numSpotLightShadowsWithMaps;
  return i.replace(/NUM_DIR_LIGHTS/g, t.numDirLights).replace(/NUM_SPOT_LIGHTS/g, t.numSpotLights).replace(/NUM_SPOT_LIGHT_MAPS/g, t.numSpotLightMaps).replace(/NUM_SPOT_LIGHT_COORDS/g, e).replace(/NUM_RECT_AREA_LIGHTS/g, t.numRectAreaLights).replace(/NUM_POINT_LIGHTS/g, t.numPointLights).replace(/NUM_HEMI_LIGHTS/g, t.numHemiLights).replace(/NUM_DIR_LIGHT_SHADOWS/g, t.numDirLightShadows).replace(/NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS/g, t.numSpotLightShadowsWithMaps).replace(/NUM_SPOT_LIGHT_SHADOWS/g, t.numSpotLightShadows).replace(/NUM_POINT_LIGHT_SHADOWS/g, t.numPointLightShadows);
}
function Kc(i, t) {
  return i.replace(/NUM_CLIPPING_PLANES/g, t.numClippingPlanes).replace(/UNION_CLIPPING_PLANES/g, t.numClippingPlanes - t.numClipIntersection);
}
const om = /^[ \t]*#include +<([\w\d./]+)>/gm;
function Ro(i) {
  return i.replace(om, lm);
}
const cm = /* @__PURE__ */ new Map();
function lm(i, t) {
  let e = Jt[t];
  if (e === void 0) {
    const n = cm.get(t);
    if (n !== void 0)
      e = Jt[n], console.warn('THREE.WebGLRenderer: Shader chunk "%s" has been deprecated. Use "%s" instead.', t, n);
    else
      throw new Error("Can not resolve #include <" + t + ">");
  }
  return Ro(e);
}
const um = /#pragma unroll_loop_start\s+for\s*\(\s*int\s+i\s*=\s*(\d+)\s*;\s*i\s*<\s*(\d+)\s*;\s*i\s*\+\+\s*\)\s*{([\s\S]+?)}\s+#pragma unroll_loop_end/g;
function Zc(i) {
  return i.replace(um, hm);
}
function hm(i, t, e, n) {
  let r = "";
  for (let s = parseInt(t); s < parseInt(e); s++)
    r += n.replace(/\[\s*i\s*\]/g, "[ " + s + " ]").replace(/UNROLLED_LOOP_INDEX/g, s);
  return r;
}
function Jc(i) {
  let t = `precision ${i.precision} float;
	precision ${i.precision} int;
	precision ${i.precision} sampler2D;
	precision ${i.precision} samplerCube;
	precision ${i.precision} sampler3D;
	precision ${i.precision} sampler2DArray;
	precision ${i.precision} sampler2DShadow;
	precision ${i.precision} samplerCubeShadow;
	precision ${i.precision} sampler2DArrayShadow;
	precision ${i.precision} isampler2D;
	precision ${i.precision} isampler3D;
	precision ${i.precision} isamplerCube;
	precision ${i.precision} isampler2DArray;
	precision ${i.precision} usampler2D;
	precision ${i.precision} usampler3D;
	precision ${i.precision} usamplerCube;
	precision ${i.precision} usampler2DArray;
	`;
  return i.precision === "highp" ? t += `
#define HIGH_PRECISION` : i.precision === "mediump" ? t += `
#define MEDIUM_PRECISION` : i.precision === "lowp" && (t += `
#define LOW_PRECISION`), t;
}
function fm(i) {
  let t = "SHADOWMAP_TYPE_BASIC";
  return i.shadowMapType === pl ? t = "SHADOWMAP_TYPE_PCF" : i.shadowMapType === Su ? t = "SHADOWMAP_TYPE_PCF_SOFT" : i.shadowMapType === On && (t = "SHADOWMAP_TYPE_VSM"), t;
}
function dm(i) {
  let t = "ENVMAP_TYPE_CUBE";
  if (i.envMap)
    switch (i.envMapMode) {
      case hr:
      case fr:
        t = "ENVMAP_TYPE_CUBE";
        break;
      case qs:
        t = "ENVMAP_TYPE_CUBE_UV";
        break;
    }
  return t;
}
function pm(i) {
  let t = "ENVMAP_MODE_REFLECTION";
  return i.envMap && i.envMapMode === fr && (t = "ENVMAP_MODE_REFRACTION"), t;
}
function mm(i) {
  let t = "ENVMAP_BLENDING_NONE";
  if (i.envMap)
    switch (i.combine) {
      case ml:
        t = "ENVMAP_BLENDING_MULTIPLY";
        break;
      case Hu:
        t = "ENVMAP_BLENDING_MIX";
        break;
      case Gu:
        t = "ENVMAP_BLENDING_ADD";
        break;
    }
  return t;
}
function gm(i) {
  const t = i.envMapCubeUVHeight;
  if (t === null) return null;
  const e = Math.log2(t) - 2, n = 1 / t;
  return { texelWidth: 1 / (3 * Math.max(Math.pow(2, e), 112)), texelHeight: n, maxMip: e };
}
function _m(i, t, e, n) {
  const r = i.getContext(), s = e.defines;
  let a = e.vertexShader, o = e.fragmentShader;
  const c = fm(e), l = dm(e), u = pm(e), f = mm(e), d = gm(e), p = rm(e), v = sm(s), E = r.createProgram();
  let g, m, b = e.glslVersion ? "#version " + e.glslVersion + `
` : "";
  e.isRawShaderMaterial ? (g = [
    "#define SHADER_TYPE " + e.shaderType,
    "#define SHADER_NAME " + e.shaderName,
    v
  ].filter(Or).join(`
`), g.length > 0 && (g += `
`), m = [
    "#define SHADER_TYPE " + e.shaderType,
    "#define SHADER_NAME " + e.shaderName,
    v
  ].filter(Or).join(`
`), m.length > 0 && (m += `
`)) : (g = [
    Jc(e),
    "#define SHADER_TYPE " + e.shaderType,
    "#define SHADER_NAME " + e.shaderName,
    v,
    e.extensionClipCullDistance ? "#define USE_CLIP_DISTANCE" : "",
    e.batching ? "#define USE_BATCHING" : "",
    e.batchingColor ? "#define USE_BATCHING_COLOR" : "",
    e.instancing ? "#define USE_INSTANCING" : "",
    e.instancingColor ? "#define USE_INSTANCING_COLOR" : "",
    e.instancingMorph ? "#define USE_INSTANCING_MORPH" : "",
    e.useFog && e.fog ? "#define USE_FOG" : "",
    e.useFog && e.fogExp2 ? "#define FOG_EXP2" : "",
    e.map ? "#define USE_MAP" : "",
    e.envMap ? "#define USE_ENVMAP" : "",
    e.envMap ? "#define " + u : "",
    e.lightMap ? "#define USE_LIGHTMAP" : "",
    e.aoMap ? "#define USE_AOMAP" : "",
    e.bumpMap ? "#define USE_BUMPMAP" : "",
    e.normalMap ? "#define USE_NORMALMAP" : "",
    e.normalMapObjectSpace ? "#define USE_NORMALMAP_OBJECTSPACE" : "",
    e.normalMapTangentSpace ? "#define USE_NORMALMAP_TANGENTSPACE" : "",
    e.displacementMap ? "#define USE_DISPLACEMENTMAP" : "",
    e.emissiveMap ? "#define USE_EMISSIVEMAP" : "",
    e.anisotropy ? "#define USE_ANISOTROPY" : "",
    e.anisotropyMap ? "#define USE_ANISOTROPYMAP" : "",
    e.clearcoatMap ? "#define USE_CLEARCOATMAP" : "",
    e.clearcoatRoughnessMap ? "#define USE_CLEARCOAT_ROUGHNESSMAP" : "",
    e.clearcoatNormalMap ? "#define USE_CLEARCOAT_NORMALMAP" : "",
    e.iridescenceMap ? "#define USE_IRIDESCENCEMAP" : "",
    e.iridescenceThicknessMap ? "#define USE_IRIDESCENCE_THICKNESSMAP" : "",
    e.specularMap ? "#define USE_SPECULARMAP" : "",
    e.specularColorMap ? "#define USE_SPECULAR_COLORMAP" : "",
    e.specularIntensityMap ? "#define USE_SPECULAR_INTENSITYMAP" : "",
    e.roughnessMap ? "#define USE_ROUGHNESSMAP" : "",
    e.metalnessMap ? "#define USE_METALNESSMAP" : "",
    e.alphaMap ? "#define USE_ALPHAMAP" : "",
    e.alphaHash ? "#define USE_ALPHAHASH" : "",
    e.transmission ? "#define USE_TRANSMISSION" : "",
    e.transmissionMap ? "#define USE_TRANSMISSIONMAP" : "",
    e.thicknessMap ? "#define USE_THICKNESSMAP" : "",
    e.sheenColorMap ? "#define USE_SHEEN_COLORMAP" : "",
    e.sheenRoughnessMap ? "#define USE_SHEEN_ROUGHNESSMAP" : "",
    //
    e.mapUv ? "#define MAP_UV " + e.mapUv : "",
    e.alphaMapUv ? "#define ALPHAMAP_UV " + e.alphaMapUv : "",
    e.lightMapUv ? "#define LIGHTMAP_UV " + e.lightMapUv : "",
    e.aoMapUv ? "#define AOMAP_UV " + e.aoMapUv : "",
    e.emissiveMapUv ? "#define EMISSIVEMAP_UV " + e.emissiveMapUv : "",
    e.bumpMapUv ? "#define BUMPMAP_UV " + e.bumpMapUv : "",
    e.normalMapUv ? "#define NORMALMAP_UV " + e.normalMapUv : "",
    e.displacementMapUv ? "#define DISPLACEMENTMAP_UV " + e.displacementMapUv : "",
    e.metalnessMapUv ? "#define METALNESSMAP_UV " + e.metalnessMapUv : "",
    e.roughnessMapUv ? "#define ROUGHNESSMAP_UV " + e.roughnessMapUv : "",
    e.anisotropyMapUv ? "#define ANISOTROPYMAP_UV " + e.anisotropyMapUv : "",
    e.clearcoatMapUv ? "#define CLEARCOATMAP_UV " + e.clearcoatMapUv : "",
    e.clearcoatNormalMapUv ? "#define CLEARCOAT_NORMALMAP_UV " + e.clearcoatNormalMapUv : "",
    e.clearcoatRoughnessMapUv ? "#define CLEARCOAT_ROUGHNESSMAP_UV " + e.clearcoatRoughnessMapUv : "",
    e.iridescenceMapUv ? "#define IRIDESCENCEMAP_UV " + e.iridescenceMapUv : "",
    e.iridescenceThicknessMapUv ? "#define IRIDESCENCE_THICKNESSMAP_UV " + e.iridescenceThicknessMapUv : "",
    e.sheenColorMapUv ? "#define SHEEN_COLORMAP_UV " + e.sheenColorMapUv : "",
    e.sheenRoughnessMapUv ? "#define SHEEN_ROUGHNESSMAP_UV " + e.sheenRoughnessMapUv : "",
    e.specularMapUv ? "#define SPECULARMAP_UV " + e.specularMapUv : "",
    e.specularColorMapUv ? "#define SPECULAR_COLORMAP_UV " + e.specularColorMapUv : "",
    e.specularIntensityMapUv ? "#define SPECULAR_INTENSITYMAP_UV " + e.specularIntensityMapUv : "",
    e.transmissionMapUv ? "#define TRANSMISSIONMAP_UV " + e.transmissionMapUv : "",
    e.thicknessMapUv ? "#define THICKNESSMAP_UV " + e.thicknessMapUv : "",
    //
    e.vertexTangents && e.flatShading === !1 ? "#define USE_TANGENT" : "",
    e.vertexColors ? "#define USE_COLOR" : "",
    e.vertexAlphas ? "#define USE_COLOR_ALPHA" : "",
    e.vertexUv1s ? "#define USE_UV1" : "",
    e.vertexUv2s ? "#define USE_UV2" : "",
    e.vertexUv3s ? "#define USE_UV3" : "",
    e.pointsUvs ? "#define USE_POINTS_UV" : "",
    e.flatShading ? "#define FLAT_SHADED" : "",
    e.skinning ? "#define USE_SKINNING" : "",
    e.morphTargets ? "#define USE_MORPHTARGETS" : "",
    e.morphNormals && e.flatShading === !1 ? "#define USE_MORPHNORMALS" : "",
    e.morphColors ? "#define USE_MORPHCOLORS" : "",
    e.morphTargetsCount > 0 ? "#define MORPHTARGETS_TEXTURE_STRIDE " + e.morphTextureStride : "",
    e.morphTargetsCount > 0 ? "#define MORPHTARGETS_COUNT " + e.morphTargetsCount : "",
    e.doubleSided ? "#define DOUBLE_SIDED" : "",
    e.flipSided ? "#define FLIP_SIDED" : "",
    e.shadowMapEnabled ? "#define USE_SHADOWMAP" : "",
    e.shadowMapEnabled ? "#define " + c : "",
    e.sizeAttenuation ? "#define USE_SIZEATTENUATION" : "",
    e.numLightProbes > 0 ? "#define USE_LIGHT_PROBES" : "",
    e.logarithmicDepthBuffer ? "#define USE_LOGARITHMIC_DEPTH_BUFFER" : "",
    e.reversedDepthBuffer ? "#define USE_REVERSED_DEPTH_BUFFER" : "",
    "uniform mat4 modelMatrix;",
    "uniform mat4 modelViewMatrix;",
    "uniform mat4 projectionMatrix;",
    "uniform mat4 viewMatrix;",
    "uniform mat3 normalMatrix;",
    "uniform vec3 cameraPosition;",
    "uniform bool isOrthographic;",
    "#ifdef USE_INSTANCING",
    "	attribute mat4 instanceMatrix;",
    "#endif",
    "#ifdef USE_INSTANCING_COLOR",
    "	attribute vec3 instanceColor;",
    "#endif",
    "#ifdef USE_INSTANCING_MORPH",
    "	uniform sampler2D morphTexture;",
    "#endif",
    "attribute vec3 position;",
    "attribute vec3 normal;",
    "attribute vec2 uv;",
    "#ifdef USE_UV1",
    "	attribute vec2 uv1;",
    "#endif",
    "#ifdef USE_UV2",
    "	attribute vec2 uv2;",
    "#endif",
    "#ifdef USE_UV3",
    "	attribute vec2 uv3;",
    "#endif",
    "#ifdef USE_TANGENT",
    "	attribute vec4 tangent;",
    "#endif",
    "#if defined( USE_COLOR_ALPHA )",
    "	attribute vec4 color;",
    "#elif defined( USE_COLOR )",
    "	attribute vec3 color;",
    "#endif",
    "#ifdef USE_SKINNING",
    "	attribute vec4 skinIndex;",
    "	attribute vec4 skinWeight;",
    "#endif",
    `
`
  ].filter(Or).join(`
`), m = [
    Jc(e),
    "#define SHADER_TYPE " + e.shaderType,
    "#define SHADER_NAME " + e.shaderName,
    v,
    e.useFog && e.fog ? "#define USE_FOG" : "",
    e.useFog && e.fogExp2 ? "#define FOG_EXP2" : "",
    e.alphaToCoverage ? "#define ALPHA_TO_COVERAGE" : "",
    e.map ? "#define USE_MAP" : "",
    e.matcap ? "#define USE_MATCAP" : "",
    e.envMap ? "#define USE_ENVMAP" : "",
    e.envMap ? "#define " + l : "",
    e.envMap ? "#define " + u : "",
    e.envMap ? "#define " + f : "",
    d ? "#define CUBEUV_TEXEL_WIDTH " + d.texelWidth : "",
    d ? "#define CUBEUV_TEXEL_HEIGHT " + d.texelHeight : "",
    d ? "#define CUBEUV_MAX_MIP " + d.maxMip + ".0" : "",
    e.lightMap ? "#define USE_LIGHTMAP" : "",
    e.aoMap ? "#define USE_AOMAP" : "",
    e.bumpMap ? "#define USE_BUMPMAP" : "",
    e.normalMap ? "#define USE_NORMALMAP" : "",
    e.normalMapObjectSpace ? "#define USE_NORMALMAP_OBJECTSPACE" : "",
    e.normalMapTangentSpace ? "#define USE_NORMALMAP_TANGENTSPACE" : "",
    e.emissiveMap ? "#define USE_EMISSIVEMAP" : "",
    e.anisotropy ? "#define USE_ANISOTROPY" : "",
    e.anisotropyMap ? "#define USE_ANISOTROPYMAP" : "",
    e.clearcoat ? "#define USE_CLEARCOAT" : "",
    e.clearcoatMap ? "#define USE_CLEARCOATMAP" : "",
    e.clearcoatRoughnessMap ? "#define USE_CLEARCOAT_ROUGHNESSMAP" : "",
    e.clearcoatNormalMap ? "#define USE_CLEARCOAT_NORMALMAP" : "",
    e.dispersion ? "#define USE_DISPERSION" : "",
    e.iridescence ? "#define USE_IRIDESCENCE" : "",
    e.iridescenceMap ? "#define USE_IRIDESCENCEMAP" : "",
    e.iridescenceThicknessMap ? "#define USE_IRIDESCENCE_THICKNESSMAP" : "",
    e.specularMap ? "#define USE_SPECULARMAP" : "",
    e.specularColorMap ? "#define USE_SPECULAR_COLORMAP" : "",
    e.specularIntensityMap ? "#define USE_SPECULAR_INTENSITYMAP" : "",
    e.roughnessMap ? "#define USE_ROUGHNESSMAP" : "",
    e.metalnessMap ? "#define USE_METALNESSMAP" : "",
    e.alphaMap ? "#define USE_ALPHAMAP" : "",
    e.alphaTest ? "#define USE_ALPHATEST" : "",
    e.alphaHash ? "#define USE_ALPHAHASH" : "",
    e.sheen ? "#define USE_SHEEN" : "",
    e.sheenColorMap ? "#define USE_SHEEN_COLORMAP" : "",
    e.sheenRoughnessMap ? "#define USE_SHEEN_ROUGHNESSMAP" : "",
    e.transmission ? "#define USE_TRANSMISSION" : "",
    e.transmissionMap ? "#define USE_TRANSMISSIONMAP" : "",
    e.thicknessMap ? "#define USE_THICKNESSMAP" : "",
    e.vertexTangents && e.flatShading === !1 ? "#define USE_TANGENT" : "",
    e.vertexColors || e.instancingColor || e.batchingColor ? "#define USE_COLOR" : "",
    e.vertexAlphas ? "#define USE_COLOR_ALPHA" : "",
    e.vertexUv1s ? "#define USE_UV1" : "",
    e.vertexUv2s ? "#define USE_UV2" : "",
    e.vertexUv3s ? "#define USE_UV3" : "",
    e.pointsUvs ? "#define USE_POINTS_UV" : "",
    e.gradientMap ? "#define USE_GRADIENTMAP" : "",
    e.flatShading ? "#define FLAT_SHADED" : "",
    e.doubleSided ? "#define DOUBLE_SIDED" : "",
    e.flipSided ? "#define FLIP_SIDED" : "",
    e.shadowMapEnabled ? "#define USE_SHADOWMAP" : "",
    e.shadowMapEnabled ? "#define " + c : "",
    e.premultipliedAlpha ? "#define PREMULTIPLIED_ALPHA" : "",
    e.numLightProbes > 0 ? "#define USE_LIGHT_PROBES" : "",
    e.decodeVideoTexture ? "#define DECODE_VIDEO_TEXTURE" : "",
    e.decodeVideoTextureEmissive ? "#define DECODE_VIDEO_TEXTURE_EMISSIVE" : "",
    e.logarithmicDepthBuffer ? "#define USE_LOGARITHMIC_DEPTH_BUFFER" : "",
    e.reversedDepthBuffer ? "#define USE_REVERSED_DEPTH_BUFFER" : "",
    "uniform mat4 viewMatrix;",
    "uniform vec3 cameraPosition;",
    "uniform bool isOrthographic;",
    e.toneMapping !== li ? "#define TONE_MAPPING" : "",
    e.toneMapping !== li ? Jt.tonemapping_pars_fragment : "",
    // this code is required here because it is used by the toneMapping() function defined below
    e.toneMapping !== li ? nm("toneMapping", e.toneMapping) : "",
    e.dithering ? "#define DITHERING" : "",
    e.opaque ? "#define OPAQUE" : "",
    Jt.colorspace_pars_fragment,
    // this code is required here because it is used by the various encoding/decoding function defined below
    em("linearToOutputTexel", e.outputColorSpace),
    im(),
    e.useDepthPacking ? "#define DEPTH_PACKING " + e.depthPacking : "",
    `
`
  ].filter(Or).join(`
`)), a = Ro(a), a = $c(a, e), a = Kc(a, e), o = Ro(o), o = $c(o, e), o = Kc(o, e), a = Zc(a), o = Zc(o), e.isRawShaderMaterial !== !0 && (b = `#version 300 es
`, g = [
    p,
    "#define attribute in",
    "#define varying out",
    "#define texture2D texture"
  ].join(`
`) + `
` + g, m = [
    "#define varying in",
    e.glslVersion === cc ? "" : "layout(location = 0) out highp vec4 pc_fragColor;",
    e.glslVersion === cc ? "" : "#define gl_FragColor pc_fragColor",
    "#define gl_FragDepthEXT gl_FragDepth",
    "#define texture2D texture",
    "#define textureCube texture",
    "#define texture2DProj textureProj",
    "#define texture2DLodEXT textureLod",
    "#define texture2DProjLodEXT textureProjLod",
    "#define textureCubeLodEXT textureLod",
    "#define texture2DGradEXT textureGrad",
    "#define texture2DProjGradEXT textureProjGrad",
    "#define textureCubeGradEXT textureGrad"
  ].join(`
`) + `
` + m);
  const T = b + g + a, y = b + m + o, h = Xc(r, r.VERTEX_SHADER, T), _ = Xc(r, r.FRAGMENT_SHADER, y);
  r.attachShader(E, h), r.attachShader(E, _), e.index0AttributeName !== void 0 ? r.bindAttribLocation(E, 0, e.index0AttributeName) : e.morphTargets === !0 && r.bindAttribLocation(E, 0, "position"), r.linkProgram(E);
  function x(R) {
    if (i.debug.checkShaderErrors) {
      const P = r.getProgramInfoLog(E) || "", N = r.getShaderInfoLog(h) || "", U = r.getShaderInfoLog(_) || "", z = P.trim(), F = N.trim(), Q = U.trim();
      let D = !0, O = !0;
      if (r.getProgramParameter(E, r.LINK_STATUS) === !1)
        if (D = !1, typeof i.debug.onShaderError == "function")
          i.debug.onShaderError(r, E, h, _);
        else {
          const G = Yc(r, h, "vertex"), Z = Yc(r, _, "fragment");
          console.error(
            "THREE.WebGLProgram: Shader Error " + r.getError() + " - VALIDATE_STATUS " + r.getProgramParameter(E, r.VALIDATE_STATUS) + `

Material Name: ` + R.name + `
Material Type: ` + R.type + `

Program Info Log: ` + z + `
` + G + `
` + Z
          );
        }
      else z !== "" ? console.warn("THREE.WebGLProgram: Program Info Log:", z) : (F === "" || Q === "") && (O = !1);
      O && (R.diagnostics = {
        runnable: D,
        programLog: z,
        vertexShader: {
          log: F,
          prefix: g
        },
        fragmentShader: {
          log: Q,
          prefix: m
        }
      });
    }
    r.deleteShader(h), r.deleteShader(_), A = new Fs(r, E), S = am(r, E);
  }
  let A;
  this.getUniforms = function() {
    return A === void 0 && x(this), A;
  };
  let S;
  this.getAttributes = function() {
    return S === void 0 && x(this), S;
  };
  let M = e.rendererExtensionParallelShaderCompile === !1;
  return this.isReady = function() {
    return M === !1 && (M = r.getProgramParameter(E, J0)), M;
  }, this.destroy = function() {
    n.releaseStatesOfProgram(this), r.deleteProgram(E), this.program = void 0;
  }, this.type = e.shaderType, this.name = e.shaderName, this.id = Q0++, this.cacheKey = t, this.usedTimes = 1, this.program = E, this.vertexShader = h, this.fragmentShader = _, this;
}
let vm = 0;
class xm {
  constructor() {
    this.shaderCache = /* @__PURE__ */ new Map(), this.materialCache = /* @__PURE__ */ new Map();
  }
  update(t) {
    const e = t.vertexShader, n = t.fragmentShader, r = this._getShaderStage(e), s = this._getShaderStage(n), a = this._getShaderCacheForMaterial(t);
    return a.has(r) === !1 && (a.add(r), r.usedTimes++), a.has(s) === !1 && (a.add(s), s.usedTimes++), this;
  }
  remove(t) {
    const e = this.materialCache.get(t);
    for (const n of e)
      n.usedTimes--, n.usedTimes === 0 && this.shaderCache.delete(n.code);
    return this.materialCache.delete(t), this;
  }
  getVertexShaderID(t) {
    return this._getShaderStage(t.vertexShader).id;
  }
  getFragmentShaderID(t) {
    return this._getShaderStage(t.fragmentShader).id;
  }
  dispose() {
    this.shaderCache.clear(), this.materialCache.clear();
  }
  _getShaderCacheForMaterial(t) {
    const e = this.materialCache;
    let n = e.get(t);
    return n === void 0 && (n = /* @__PURE__ */ new Set(), e.set(t, n)), n;
  }
  _getShaderStage(t) {
    const e = this.shaderCache;
    let n = e.get(t);
    return n === void 0 && (n = new Mm(t), e.set(t, n)), n;
  }
}
class Mm {
  constructor(t) {
    this.id = vm++, this.code = t, this.usedTimes = 0;
  }
}
function ym(i, t, e, n, r, s, a) {
  const o = new wl(), c = new xm(), l = /* @__PURE__ */ new Set(), u = [], f = r.logarithmicDepthBuffer, d = r.vertexTextures;
  let p = r.precision;
  const v = {
    MeshDepthMaterial: "depth",
    MeshDistanceMaterial: "distanceRGBA",
    MeshNormalMaterial: "normal",
    MeshBasicMaterial: "basic",
    MeshLambertMaterial: "lambert",
    MeshPhongMaterial: "phong",
    MeshToonMaterial: "toon",
    MeshStandardMaterial: "physical",
    MeshPhysicalMaterial: "physical",
    MeshMatcapMaterial: "matcap",
    LineBasicMaterial: "basic",
    LineDashedMaterial: "dashed",
    PointsMaterial: "points",
    ShadowMaterial: "shadow",
    SpriteMaterial: "sprite"
  };
  function E(S) {
    return l.add(S), S === 0 ? "uv" : `uv${S}`;
  }
  function g(S, M, R, P, N) {
    const U = P.fog, z = N.geometry, F = S.isMeshStandardMaterial ? P.environment : null, Q = (S.isMeshStandardMaterial ? e : t).get(S.envMap || F), D = Q && Q.mapping === qs ? Q.image.height : null, O = v[S.type];
    S.precision !== null && (p = r.getMaxPrecision(S.precision), p !== S.precision && console.warn("THREE.WebGLProgram.getParameters:", S.precision, "not supported, using", p, "instead."));
    const G = z.morphAttributes.position || z.morphAttributes.normal || z.morphAttributes.color, Z = G !== void 0 ? G.length : 0;
    let B = 0;
    z.morphAttributes.position !== void 0 && (B = 1), z.morphAttributes.normal !== void 0 && (B = 2), z.morphAttributes.color !== void 0 && (B = 3);
    let $, Y, ht, q;
    if (O) {
      const $t = Sn[O];
      $ = $t.vertexShader, Y = $t.fragmentShader;
    } else
      $ = S.vertexShader, Y = S.fragmentShader, c.update(S), ht = c.getVertexShaderID(S), q = c.getFragmentShaderID(S);
    const et = i.getRenderTarget(), gt = i.state.buffers.depth.getReversed(), Lt = N.isInstancedMesh === !0, at = N.isBatchedMesh === !0, dt = !!S.map, Rt = !!S.matcap, L = !!Q, _t = !!S.aoMap, ct = !!S.lightMap, Et = !!S.bumpMap, xt = !!S.normalMap, Dt = !!S.displacementMap, mt = !!S.emissiveMap, Ft = !!S.metalnessMap, Qt = !!S.roughnessMap, ne = S.anisotropy > 0, I = S.clearcoat > 0, w = S.dispersion > 0, X = S.iridescence > 0, st = S.sheen > 0, ut = S.transmission > 0, rt = ne && !!S.anisotropyMap, Ot = I && !!S.clearcoatMap, nt = I && !!S.clearcoatNormalMap, ot = I && !!S.clearcoatRoughnessMap, St = X && !!S.iridescenceMap, tt = X && !!S.iridescenceThicknessMap, bt = st && !!S.sheenColorMap, kt = st && !!S.sheenRoughnessMap, At = !!S.specularMap, vt = !!S.specularColorMap, Ht = !!S.specularIntensityMap, k = ut && !!S.transmissionMap, Mt = ut && !!S.thicknessMap, yt = !!S.gradientMap, It = !!S.alphaMap, ft = S.alphaTest > 0, it = !!S.alphaHash, Tt = !!S.extensions;
    let zt = li;
    S.toneMapped && (et === null || et.isXRRenderTarget === !0) && (zt = i.toneMapping);
    const Kt = {
      shaderID: O,
      shaderType: S.type,
      shaderName: S.name,
      vertexShader: $,
      fragmentShader: Y,
      defines: S.defines,
      customVertexShaderID: ht,
      customFragmentShaderID: q,
      isRawShaderMaterial: S.isRawShaderMaterial === !0,
      glslVersion: S.glslVersion,
      precision: p,
      batching: at,
      batchingColor: at && N._colorsTexture !== null,
      instancing: Lt,
      instancingColor: Lt && N.instanceColor !== null,
      instancingMorph: Lt && N.morphTexture !== null,
      supportsVertexTextures: d,
      outputColorSpace: et === null ? i.outputColorSpace : et.isXRRenderTarget === !0 ? et.texture.colorSpace : dr,
      alphaToCoverage: !!S.alphaToCoverage,
      map: dt,
      matcap: Rt,
      envMap: L,
      envMapMode: L && Q.mapping,
      envMapCubeUVHeight: D,
      aoMap: _t,
      lightMap: ct,
      bumpMap: Et,
      normalMap: xt,
      displacementMap: d && Dt,
      emissiveMap: mt,
      normalMapObjectSpace: xt && S.normalMapType === th,
      normalMapTangentSpace: xt && S.normalMapType === ju,
      metalnessMap: Ft,
      roughnessMap: Qt,
      anisotropy: ne,
      anisotropyMap: rt,
      clearcoat: I,
      clearcoatMap: Ot,
      clearcoatNormalMap: nt,
      clearcoatRoughnessMap: ot,
      dispersion: w,
      iridescence: X,
      iridescenceMap: St,
      iridescenceThicknessMap: tt,
      sheen: st,
      sheenColorMap: bt,
      sheenRoughnessMap: kt,
      specularMap: At,
      specularColorMap: vt,
      specularIntensityMap: Ht,
      transmission: ut,
      transmissionMap: k,
      thicknessMap: Mt,
      gradientMap: yt,
      opaque: S.transparent === !1 && S.blending === cr && S.alphaToCoverage === !1,
      alphaMap: It,
      alphaTest: ft,
      alphaHash: it,
      combine: S.combine,
      //
      mapUv: dt && E(S.map.channel),
      aoMapUv: _t && E(S.aoMap.channel),
      lightMapUv: ct && E(S.lightMap.channel),
      bumpMapUv: Et && E(S.bumpMap.channel),
      normalMapUv: xt && E(S.normalMap.channel),
      displacementMapUv: Dt && E(S.displacementMap.channel),
      emissiveMapUv: mt && E(S.emissiveMap.channel),
      metalnessMapUv: Ft && E(S.metalnessMap.channel),
      roughnessMapUv: Qt && E(S.roughnessMap.channel),
      anisotropyMapUv: rt && E(S.anisotropyMap.channel),
      clearcoatMapUv: Ot && E(S.clearcoatMap.channel),
      clearcoatNormalMapUv: nt && E(S.clearcoatNormalMap.channel),
      clearcoatRoughnessMapUv: ot && E(S.clearcoatRoughnessMap.channel),
      iridescenceMapUv: St && E(S.iridescenceMap.channel),
      iridescenceThicknessMapUv: tt && E(S.iridescenceThicknessMap.channel),
      sheenColorMapUv: bt && E(S.sheenColorMap.channel),
      sheenRoughnessMapUv: kt && E(S.sheenRoughnessMap.channel),
      specularMapUv: At && E(S.specularMap.channel),
      specularColorMapUv: vt && E(S.specularColorMap.channel),
      specularIntensityMapUv: Ht && E(S.specularIntensityMap.channel),
      transmissionMapUv: k && E(S.transmissionMap.channel),
      thicknessMapUv: Mt && E(S.thicknessMap.channel),
      alphaMapUv: It && E(S.alphaMap.channel),
      //
      vertexTangents: !!z.attributes.tangent && (xt || ne),
      vertexColors: S.vertexColors,
      vertexAlphas: S.vertexColors === !0 && !!z.attributes.color && z.attributes.color.itemSize === 4,
      pointsUvs: N.isPoints === !0 && !!z.attributes.uv && (dt || It),
      fog: !!U,
      useFog: S.fog === !0,
      fogExp2: !!U && U.isFogExp2,
      flatShading: S.flatShading === !0 && S.wireframe === !1,
      sizeAttenuation: S.sizeAttenuation === !0,
      logarithmicDepthBuffer: f,
      reversedDepthBuffer: gt,
      skinning: N.isSkinnedMesh === !0,
      morphTargets: z.morphAttributes.position !== void 0,
      morphNormals: z.morphAttributes.normal !== void 0,
      morphColors: z.morphAttributes.color !== void 0,
      morphTargetsCount: Z,
      morphTextureStride: B,
      numDirLights: M.directional.length,
      numPointLights: M.point.length,
      numSpotLights: M.spot.length,
      numSpotLightMaps: M.spotLightMap.length,
      numRectAreaLights: M.rectArea.length,
      numHemiLights: M.hemi.length,
      numDirLightShadows: M.directionalShadowMap.length,
      numPointLightShadows: M.pointShadowMap.length,
      numSpotLightShadows: M.spotShadowMap.length,
      numSpotLightShadowsWithMaps: M.numSpotLightShadowsWithMaps,
      numLightProbes: M.numLightProbes,
      numClippingPlanes: a.numPlanes,
      numClipIntersection: a.numIntersection,
      dithering: S.dithering,
      shadowMapEnabled: i.shadowMap.enabled && R.length > 0,
      shadowMapType: i.shadowMap.type,
      toneMapping: zt,
      decodeVideoTexture: dt && S.map.isVideoTexture === !0 && re.getTransfer(S.map.colorSpace) === ce,
      decodeVideoTextureEmissive: mt && S.emissiveMap.isVideoTexture === !0 && re.getTransfer(S.emissiveMap.colorSpace) === ce,
      premultipliedAlpha: S.premultipliedAlpha,
      doubleSided: S.side === zn,
      flipSided: S.side === We,
      useDepthPacking: S.depthPacking >= 0,
      depthPacking: S.depthPacking || 0,
      index0AttributeName: S.index0AttributeName,
      extensionClipCullDistance: Tt && S.extensions.clipCullDistance === !0 && n.has("WEBGL_clip_cull_distance"),
      extensionMultiDraw: (Tt && S.extensions.multiDraw === !0 || at) && n.has("WEBGL_multi_draw"),
      rendererExtensionParallelShaderCompile: n.has("KHR_parallel_shader_compile"),
      customProgramCacheKey: S.customProgramCacheKey()
    };
    return Kt.vertexUv1s = l.has(1), Kt.vertexUv2s = l.has(2), Kt.vertexUv3s = l.has(3), l.clear(), Kt;
  }
  function m(S) {
    const M = [];
    if (S.shaderID ? M.push(S.shaderID) : (M.push(S.customVertexShaderID), M.push(S.customFragmentShaderID)), S.defines !== void 0)
      for (const R in S.defines)
        M.push(R), M.push(S.defines[R]);
    return S.isRawShaderMaterial === !1 && (b(M, S), T(M, S), M.push(i.outputColorSpace)), M.push(S.customProgramCacheKey), M.join();
  }
  function b(S, M) {
    S.push(M.precision), S.push(M.outputColorSpace), S.push(M.envMapMode), S.push(M.envMapCubeUVHeight), S.push(M.mapUv), S.push(M.alphaMapUv), S.push(M.lightMapUv), S.push(M.aoMapUv), S.push(M.bumpMapUv), S.push(M.normalMapUv), S.push(M.displacementMapUv), S.push(M.emissiveMapUv), S.push(M.metalnessMapUv), S.push(M.roughnessMapUv), S.push(M.anisotropyMapUv), S.push(M.clearcoatMapUv), S.push(M.clearcoatNormalMapUv), S.push(M.clearcoatRoughnessMapUv), S.push(M.iridescenceMapUv), S.push(M.iridescenceThicknessMapUv), S.push(M.sheenColorMapUv), S.push(M.sheenRoughnessMapUv), S.push(M.specularMapUv), S.push(M.specularColorMapUv), S.push(M.specularIntensityMapUv), S.push(M.transmissionMapUv), S.push(M.thicknessMapUv), S.push(M.combine), S.push(M.fogExp2), S.push(M.sizeAttenuation), S.push(M.morphTargetsCount), S.push(M.morphAttributeCount), S.push(M.numDirLights), S.push(M.numPointLights), S.push(M.numSpotLights), S.push(M.numSpotLightMaps), S.push(M.numHemiLights), S.push(M.numRectAreaLights), S.push(M.numDirLightShadows), S.push(M.numPointLightShadows), S.push(M.numSpotLightShadows), S.push(M.numSpotLightShadowsWithMaps), S.push(M.numLightProbes), S.push(M.shadowMapType), S.push(M.toneMapping), S.push(M.numClippingPlanes), S.push(M.numClipIntersection), S.push(M.depthPacking);
  }
  function T(S, M) {
    o.disableAll(), M.supportsVertexTextures && o.enable(0), M.instancing && o.enable(1), M.instancingColor && o.enable(2), M.instancingMorph && o.enable(3), M.matcap && o.enable(4), M.envMap && o.enable(5), M.normalMapObjectSpace && o.enable(6), M.normalMapTangentSpace && o.enable(7), M.clearcoat && o.enable(8), M.iridescence && o.enable(9), M.alphaTest && o.enable(10), M.vertexColors && o.enable(11), M.vertexAlphas && o.enable(12), M.vertexUv1s && o.enable(13), M.vertexUv2s && o.enable(14), M.vertexUv3s && o.enable(15), M.vertexTangents && o.enable(16), M.anisotropy && o.enable(17), M.alphaHash && o.enable(18), M.batching && o.enable(19), M.dispersion && o.enable(20), M.batchingColor && o.enable(21), M.gradientMap && o.enable(22), S.push(o.mask), o.disableAll(), M.fog && o.enable(0), M.useFog && o.enable(1), M.flatShading && o.enable(2), M.logarithmicDepthBuffer && o.enable(3), M.reversedDepthBuffer && o.enable(4), M.skinning && o.enable(5), M.morphTargets && o.enable(6), M.morphNormals && o.enable(7), M.morphColors && o.enable(8), M.premultipliedAlpha && o.enable(9), M.shadowMapEnabled && o.enable(10), M.doubleSided && o.enable(11), M.flipSided && o.enable(12), M.useDepthPacking && o.enable(13), M.dithering && o.enable(14), M.transmission && o.enable(15), M.sheen && o.enable(16), M.opaque && o.enable(17), M.pointsUvs && o.enable(18), M.decodeVideoTexture && o.enable(19), M.decodeVideoTextureEmissive && o.enable(20), M.alphaToCoverage && o.enable(21), S.push(o.mask);
  }
  function y(S) {
    const M = v[S.type];
    let R;
    if (M) {
      const P = Sn[M];
      R = Ph.clone(P.uniforms);
    } else
      R = S.uniforms;
    return R;
  }
  function h(S, M) {
    let R;
    for (let P = 0, N = u.length; P < N; P++) {
      const U = u[P];
      if (U.cacheKey === M) {
        R = U, ++R.usedTimes;
        break;
      }
    }
    return R === void 0 && (R = new _m(i, M, S, s), u.push(R)), R;
  }
  function _(S) {
    if (--S.usedTimes === 0) {
      const M = u.indexOf(S);
      u[M] = u[u.length - 1], u.pop(), S.destroy();
    }
  }
  function x(S) {
    c.remove(S);
  }
  function A() {
    c.dispose();
  }
  return {
    getParameters: g,
    getProgramCacheKey: m,
    getUniforms: y,
    acquireProgram: h,
    releaseProgram: _,
    releaseShaderCache: x,
    // Exposed for resource monitoring & error feedback via renderer.info:
    programs: u,
    dispose: A
  };
}
function Sm() {
  let i = /* @__PURE__ */ new WeakMap();
  function t(a) {
    return i.has(a);
  }
  function e(a) {
    let o = i.get(a);
    return o === void 0 && (o = {}, i.set(a, o)), o;
  }
  function n(a) {
    i.delete(a);
  }
  function r(a, o, c) {
    i.get(a)[o] = c;
  }
  function s() {
    i = /* @__PURE__ */ new WeakMap();
  }
  return {
    has: t,
    get: e,
    remove: n,
    update: r,
    dispose: s
  };
}
function Em(i, t) {
  return i.groupOrder !== t.groupOrder ? i.groupOrder - t.groupOrder : i.renderOrder !== t.renderOrder ? i.renderOrder - t.renderOrder : i.material.id !== t.material.id ? i.material.id - t.material.id : i.z !== t.z ? i.z - t.z : i.id - t.id;
}
function Qc(i, t) {
  return i.groupOrder !== t.groupOrder ? i.groupOrder - t.groupOrder : i.renderOrder !== t.renderOrder ? i.renderOrder - t.renderOrder : i.z !== t.z ? t.z - i.z : i.id - t.id;
}
function jc() {
  const i = [];
  let t = 0;
  const e = [], n = [], r = [];
  function s() {
    t = 0, e.length = 0, n.length = 0, r.length = 0;
  }
  function a(f, d, p, v, E, g) {
    let m = i[t];
    return m === void 0 ? (m = {
      id: f.id,
      object: f,
      geometry: d,
      material: p,
      groupOrder: v,
      renderOrder: f.renderOrder,
      z: E,
      group: g
    }, i[t] = m) : (m.id = f.id, m.object = f, m.geometry = d, m.material = p, m.groupOrder = v, m.renderOrder = f.renderOrder, m.z = E, m.group = g), t++, m;
  }
  function o(f, d, p, v, E, g) {
    const m = a(f, d, p, v, E, g);
    p.transmission > 0 ? n.push(m) : p.transparent === !0 ? r.push(m) : e.push(m);
  }
  function c(f, d, p, v, E, g) {
    const m = a(f, d, p, v, E, g);
    p.transmission > 0 ? n.unshift(m) : p.transparent === !0 ? r.unshift(m) : e.unshift(m);
  }
  function l(f, d) {
    e.length > 1 && e.sort(f || Em), n.length > 1 && n.sort(d || Qc), r.length > 1 && r.sort(d || Qc);
  }
  function u() {
    for (let f = t, d = i.length; f < d; f++) {
      const p = i[f];
      if (p.id === null) break;
      p.id = null, p.object = null, p.geometry = null, p.material = null, p.group = null;
    }
  }
  return {
    opaque: e,
    transmissive: n,
    transparent: r,
    init: s,
    push: o,
    unshift: c,
    finish: u,
    sort: l
  };
}
function bm() {
  let i = /* @__PURE__ */ new WeakMap();
  function t(n, r) {
    const s = i.get(n);
    let a;
    return s === void 0 ? (a = new jc(), i.set(n, [a])) : r >= s.length ? (a = new jc(), s.push(a)) : a = s[r], a;
  }
  function e() {
    i = /* @__PURE__ */ new WeakMap();
  }
  return {
    get: t,
    dispose: e
  };
}
function Tm() {
  const i = {};
  return {
    get: function(t) {
      if (i[t.id] !== void 0)
        return i[t.id];
      let e;
      switch (t.type) {
        case "DirectionalLight":
          e = {
            direction: new V(),
            color: new ee()
          };
          break;
        case "SpotLight":
          e = {
            position: new V(),
            direction: new V(),
            color: new ee(),
            distance: 0,
            coneCos: 0,
            penumbraCos: 0,
            decay: 0
          };
          break;
        case "PointLight":
          e = {
            position: new V(),
            color: new ee(),
            distance: 0,
            decay: 0
          };
          break;
        case "HemisphereLight":
          e = {
            direction: new V(),
            skyColor: new ee(),
            groundColor: new ee()
          };
          break;
        case "RectAreaLight":
          e = {
            color: new ee(),
            position: new V(),
            halfWidth: new V(),
            halfHeight: new V()
          };
          break;
      }
      return i[t.id] = e, e;
    }
  };
}
function Am() {
  const i = {};
  return {
    get: function(t) {
      if (i[t.id] !== void 0)
        return i[t.id];
      let e;
      switch (t.type) {
        case "DirectionalLight":
          e = {
            shadowIntensity: 1,
            shadowBias: 0,
            shadowNormalBias: 0,
            shadowRadius: 1,
            shadowMapSize: new Yt()
          };
          break;
        case "SpotLight":
          e = {
            shadowIntensity: 1,
            shadowBias: 0,
            shadowNormalBias: 0,
            shadowRadius: 1,
            shadowMapSize: new Yt()
          };
          break;
        case "PointLight":
          e = {
            shadowIntensity: 1,
            shadowBias: 0,
            shadowNormalBias: 0,
            shadowRadius: 1,
            shadowMapSize: new Yt(),
            shadowCameraNear: 1,
            shadowCameraFar: 1e3
          };
          break;
      }
      return i[t.id] = e, e;
    }
  };
}
let wm = 0;
function Rm(i, t) {
  return (t.castShadow ? 2 : 0) - (i.castShadow ? 2 : 0) + (t.map ? 1 : 0) - (i.map ? 1 : 0);
}
function Cm(i) {
  const t = new Tm(), e = Am(), n = {
    version: 0,
    hash: {
      directionalLength: -1,
      pointLength: -1,
      spotLength: -1,
      rectAreaLength: -1,
      hemiLength: -1,
      numDirectionalShadows: -1,
      numPointShadows: -1,
      numSpotShadows: -1,
      numSpotMaps: -1,
      numLightProbes: -1
    },
    ambient: [0, 0, 0],
    probe: [],
    directional: [],
    directionalShadow: [],
    directionalShadowMap: [],
    directionalShadowMatrix: [],
    spot: [],
    spotLightMap: [],
    spotShadow: [],
    spotShadowMap: [],
    spotLightMatrix: [],
    rectArea: [],
    rectAreaLTC1: null,
    rectAreaLTC2: null,
    point: [],
    pointShadow: [],
    pointShadowMap: [],
    pointShadowMatrix: [],
    hemi: [],
    numSpotLightShadowsWithMaps: 0,
    numLightProbes: 0
  };
  for (let l = 0; l < 9; l++) n.probe.push(new V());
  const r = new V(), s = new me(), a = new me();
  function o(l) {
    let u = 0, f = 0, d = 0;
    for (let S = 0; S < 9; S++) n.probe[S].set(0, 0, 0);
    let p = 0, v = 0, E = 0, g = 0, m = 0, b = 0, T = 0, y = 0, h = 0, _ = 0, x = 0;
    l.sort(Rm);
    for (let S = 0, M = l.length; S < M; S++) {
      const R = l[S], P = R.color, N = R.intensity, U = R.distance, z = R.shadow && R.shadow.map ? R.shadow.map.texture : null;
      if (R.isAmbientLight)
        u += P.r * N, f += P.g * N, d += P.b * N;
      else if (R.isLightProbe) {
        for (let F = 0; F < 9; F++)
          n.probe[F].addScaledVector(R.sh.coefficients[F], N);
        x++;
      } else if (R.isDirectionalLight) {
        const F = t.get(R);
        if (F.color.copy(R.color).multiplyScalar(R.intensity), R.castShadow) {
          const Q = R.shadow, D = e.get(R);
          D.shadowIntensity = Q.intensity, D.shadowBias = Q.bias, D.shadowNormalBias = Q.normalBias, D.shadowRadius = Q.radius, D.shadowMapSize = Q.mapSize, n.directionalShadow[p] = D, n.directionalShadowMap[p] = z, n.directionalShadowMatrix[p] = R.shadow.matrix, b++;
        }
        n.directional[p] = F, p++;
      } else if (R.isSpotLight) {
        const F = t.get(R);
        F.position.setFromMatrixPosition(R.matrixWorld), F.color.copy(P).multiplyScalar(N), F.distance = U, F.coneCos = Math.cos(R.angle), F.penumbraCos = Math.cos(R.angle * (1 - R.penumbra)), F.decay = R.decay, n.spot[E] = F;
        const Q = R.shadow;
        if (R.map && (n.spotLightMap[h] = R.map, h++, Q.updateMatrices(R), R.castShadow && _++), n.spotLightMatrix[E] = Q.matrix, R.castShadow) {
          const D = e.get(R);
          D.shadowIntensity = Q.intensity, D.shadowBias = Q.bias, D.shadowNormalBias = Q.normalBias, D.shadowRadius = Q.radius, D.shadowMapSize = Q.mapSize, n.spotShadow[E] = D, n.spotShadowMap[E] = z, y++;
        }
        E++;
      } else if (R.isRectAreaLight) {
        const F = t.get(R);
        F.color.copy(P).multiplyScalar(N), F.halfWidth.set(R.width * 0.5, 0, 0), F.halfHeight.set(0, R.height * 0.5, 0), n.rectArea[g] = F, g++;
      } else if (R.isPointLight) {
        const F = t.get(R);
        if (F.color.copy(R.color).multiplyScalar(R.intensity), F.distance = R.distance, F.decay = R.decay, R.castShadow) {
          const Q = R.shadow, D = e.get(R);
          D.shadowIntensity = Q.intensity, D.shadowBias = Q.bias, D.shadowNormalBias = Q.normalBias, D.shadowRadius = Q.radius, D.shadowMapSize = Q.mapSize, D.shadowCameraNear = Q.camera.near, D.shadowCameraFar = Q.camera.far, n.pointShadow[v] = D, n.pointShadowMap[v] = z, n.pointShadowMatrix[v] = R.shadow.matrix, T++;
        }
        n.point[v] = F, v++;
      } else if (R.isHemisphereLight) {
        const F = t.get(R);
        F.skyColor.copy(R.color).multiplyScalar(N), F.groundColor.copy(R.groundColor).multiplyScalar(N), n.hemi[m] = F, m++;
      }
    }
    g > 0 && (i.has("OES_texture_float_linear") === !0 ? (n.rectAreaLTC1 = Ct.LTC_FLOAT_1, n.rectAreaLTC2 = Ct.LTC_FLOAT_2) : (n.rectAreaLTC1 = Ct.LTC_HALF_1, n.rectAreaLTC2 = Ct.LTC_HALF_2)), n.ambient[0] = u, n.ambient[1] = f, n.ambient[2] = d;
    const A = n.hash;
    (A.directionalLength !== p || A.pointLength !== v || A.spotLength !== E || A.rectAreaLength !== g || A.hemiLength !== m || A.numDirectionalShadows !== b || A.numPointShadows !== T || A.numSpotShadows !== y || A.numSpotMaps !== h || A.numLightProbes !== x) && (n.directional.length = p, n.spot.length = E, n.rectArea.length = g, n.point.length = v, n.hemi.length = m, n.directionalShadow.length = b, n.directionalShadowMap.length = b, n.pointShadow.length = T, n.pointShadowMap.length = T, n.spotShadow.length = y, n.spotShadowMap.length = y, n.directionalShadowMatrix.length = b, n.pointShadowMatrix.length = T, n.spotLightMatrix.length = y + h - _, n.spotLightMap.length = h, n.numSpotLightShadowsWithMaps = _, n.numLightProbes = x, A.directionalLength = p, A.pointLength = v, A.spotLength = E, A.rectAreaLength = g, A.hemiLength = m, A.numDirectionalShadows = b, A.numPointShadows = T, A.numSpotShadows = y, A.numSpotMaps = h, A.numLightProbes = x, n.version = wm++);
  }
  function c(l, u) {
    let f = 0, d = 0, p = 0, v = 0, E = 0;
    const g = u.matrixWorldInverse;
    for (let m = 0, b = l.length; m < b; m++) {
      const T = l[m];
      if (T.isDirectionalLight) {
        const y = n.directional[f];
        y.direction.setFromMatrixPosition(T.matrixWorld), r.setFromMatrixPosition(T.target.matrixWorld), y.direction.sub(r), y.direction.transformDirection(g), f++;
      } else if (T.isSpotLight) {
        const y = n.spot[p];
        y.position.setFromMatrixPosition(T.matrixWorld), y.position.applyMatrix4(g), y.direction.setFromMatrixPosition(T.matrixWorld), r.setFromMatrixPosition(T.target.matrixWorld), y.direction.sub(r), y.direction.transformDirection(g), p++;
      } else if (T.isRectAreaLight) {
        const y = n.rectArea[v];
        y.position.setFromMatrixPosition(T.matrixWorld), y.position.applyMatrix4(g), a.identity(), s.copy(T.matrixWorld), s.premultiply(g), a.extractRotation(s), y.halfWidth.set(T.width * 0.5, 0, 0), y.halfHeight.set(0, T.height * 0.5, 0), y.halfWidth.applyMatrix4(a), y.halfHeight.applyMatrix4(a), v++;
      } else if (T.isPointLight) {
        const y = n.point[d];
        y.position.setFromMatrixPosition(T.matrixWorld), y.position.applyMatrix4(g), d++;
      } else if (T.isHemisphereLight) {
        const y = n.hemi[E];
        y.direction.setFromMatrixPosition(T.matrixWorld), y.direction.transformDirection(g), E++;
      }
    }
  }
  return {
    setup: o,
    setupView: c,
    state: n
  };
}
function tl(i) {
  const t = new Cm(i), e = [], n = [];
  function r(u) {
    l.camera = u, e.length = 0, n.length = 0;
  }
  function s(u) {
    e.push(u);
  }
  function a(u) {
    n.push(u);
  }
  function o() {
    t.setup(e);
  }
  function c(u) {
    t.setupView(e, u);
  }
  const l = {
    lightsArray: e,
    shadowsArray: n,
    camera: null,
    lights: t,
    transmissionRenderTarget: {}
  };
  return {
    init: r,
    state: l,
    setupLights: o,
    setupLightsView: c,
    pushLight: s,
    pushShadow: a
  };
}
function Pm(i) {
  let t = /* @__PURE__ */ new WeakMap();
  function e(r, s = 0) {
    const a = t.get(r);
    let o;
    return a === void 0 ? (o = new tl(i), t.set(r, [o])) : s >= a.length ? (o = new tl(i), a.push(o)) : o = a[s], o;
  }
  function n() {
    t = /* @__PURE__ */ new WeakMap();
  }
  return {
    get: e,
    dispose: n
  };
}
const Lm = `void main() {
	gl_Position = vec4( position, 1.0 );
}`, Dm = `uniform sampler2D shadow_pass;
uniform vec2 resolution;
uniform float radius;
#include <packing>
void main() {
	const float samples = float( VSM_SAMPLES );
	float mean = 0.0;
	float squared_mean = 0.0;
	float uvStride = samples <= 1.0 ? 0.0 : 2.0 / ( samples - 1.0 );
	float uvStart = samples <= 1.0 ? 0.0 : - 1.0;
	for ( float i = 0.0; i < samples; i ++ ) {
		float uvOffset = uvStart + i * uvStride;
		#ifdef HORIZONTAL_PASS
			vec2 distribution = unpackRGBATo2Half( texture2D( shadow_pass, ( gl_FragCoord.xy + vec2( uvOffset, 0.0 ) * radius ) / resolution ) );
			mean += distribution.x;
			squared_mean += distribution.y * distribution.y + distribution.x * distribution.x;
		#else
			float depth = unpackRGBAToDepth( texture2D( shadow_pass, ( gl_FragCoord.xy + vec2( 0.0, uvOffset ) * radius ) / resolution ) );
			mean += depth;
			squared_mean += depth * depth;
		#endif
	}
	mean = mean / samples;
	squared_mean = squared_mean / samples;
	float std_dev = sqrt( squared_mean - mean * mean );
	gl_FragColor = pack2HalfToRGBA( vec2( mean, std_dev ) );
}`;
function Im(i, t, e) {
  let n = new Ul();
  const r = new Yt(), s = new Yt(), a = new ve(), o = new sf({ depthPacking: Qu }), c = new af(), l = {}, u = e.maxTextureSize, f = { [ui]: We, [We]: ui, [zn]: zn }, d = new on({
    defines: {
      VSM_SAMPLES: 8
    },
    uniforms: {
      shadow_pass: { value: null },
      resolution: { value: new Yt() },
      radius: { value: 4 }
    },
    vertexShader: Lm,
    fragmentShader: Dm
  }), p = d.clone();
  p.defines.HORIZONTAL_PASS = 1;
  const v = new cn();
  v.setAttribute(
    "position",
    new an(
      new Float32Array([-1, -1, 0.5, 3, -1, 0.5, -1, 3, 0.5]),
      3
    )
  );
  const E = new ye(v, d), g = this;
  this.enabled = !1, this.autoUpdate = !0, this.needsUpdate = !1, this.type = pl;
  let m = this.type;
  this.render = function(_, x, A) {
    if (g.enabled === !1 || g.autoUpdate === !1 && g.needsUpdate === !1 || _.length === 0) return;
    const S = i.getRenderTarget(), M = i.getActiveCubeFace(), R = i.getActiveMipmapLevel(), P = i.state;
    P.setBlending(ci), P.buffers.depth.getReversed() === !0 ? P.buffers.color.setClear(0, 0, 0, 0) : P.buffers.color.setClear(1, 1, 1, 1), P.buffers.depth.setTest(!0), P.setScissorTest(!1);
    const N = m !== On && this.type === On, U = m === On && this.type !== On;
    for (let z = 0, F = _.length; z < F; z++) {
      const Q = _[z], D = Q.shadow;
      if (D === void 0) {
        console.warn("THREE.WebGLShadowMap:", Q, "has no shadow.");
        continue;
      }
      if (D.autoUpdate === !1 && D.needsUpdate === !1) continue;
      r.copy(D.mapSize);
      const O = D.getFrameExtents();
      if (r.multiply(O), s.copy(D.mapSize), (r.x > u || r.y > u) && (r.x > u && (s.x = Math.floor(u / O.x), r.x = s.x * O.x, D.mapSize.x = s.x), r.y > u && (s.y = Math.floor(u / O.y), r.y = s.y * O.y, D.mapSize.y = s.y)), D.map === null || N === !0 || U === !0) {
        const Z = this.type !== On ? { minFilter: Ze, magFilter: Ze } : {};
        D.map !== null && D.map.dispose(), D.map = new Di(r.x, r.y, Z), D.map.texture.name = Q.name + ".shadowMap", D.camera.updateProjectionMatrix();
      }
      i.setRenderTarget(D.map), i.clear();
      const G = D.getViewportCount();
      for (let Z = 0; Z < G; Z++) {
        const B = D.getViewport(Z);
        a.set(
          s.x * B.x,
          s.y * B.y,
          s.x * B.z,
          s.y * B.w
        ), P.viewport(a), D.updateMatrices(Q, Z), n = D.getFrustum(), y(x, A, D.camera, Q, this.type);
      }
      D.isPointLightShadow !== !0 && this.type === On && b(D, A), D.needsUpdate = !1;
    }
    m = this.type, g.needsUpdate = !1, i.setRenderTarget(S, M, R);
  };
  function b(_, x) {
    const A = t.update(E);
    d.defines.VSM_SAMPLES !== _.blurSamples && (d.defines.VSM_SAMPLES = _.blurSamples, p.defines.VSM_SAMPLES = _.blurSamples, d.needsUpdate = !0, p.needsUpdate = !0), _.mapPass === null && (_.mapPass = new Di(r.x, r.y)), d.uniforms.shadow_pass.value = _.map.texture, d.uniforms.resolution.value = _.mapSize, d.uniforms.radius.value = _.radius, i.setRenderTarget(_.mapPass), i.clear(), i.renderBufferDirect(x, null, A, d, E, null), p.uniforms.shadow_pass.value = _.mapPass.texture, p.uniforms.resolution.value = _.mapSize, p.uniforms.radius.value = _.radius, i.setRenderTarget(_.map), i.clear(), i.renderBufferDirect(x, null, A, p, E, null);
  }
  function T(_, x, A, S) {
    let M = null;
    const R = A.isPointLight === !0 ? _.customDistanceMaterial : _.customDepthMaterial;
    if (R !== void 0)
      M = R;
    else if (M = A.isPointLight === !0 ? c : o, i.localClippingEnabled && x.clipShadows === !0 && Array.isArray(x.clippingPlanes) && x.clippingPlanes.length !== 0 || x.displacementMap && x.displacementScale !== 0 || x.alphaMap && x.alphaTest > 0 || x.map && x.alphaTest > 0 || x.alphaToCoverage === !0) {
      const P = M.uuid, N = x.uuid;
      let U = l[P];
      U === void 0 && (U = {}, l[P] = U);
      let z = U[N];
      z === void 0 && (z = M.clone(), U[N] = z, x.addEventListener("dispose", h)), M = z;
    }
    if (M.visible = x.visible, M.wireframe = x.wireframe, S === On ? M.side = x.shadowSide !== null ? x.shadowSide : x.side : M.side = x.shadowSide !== null ? x.shadowSide : f[x.side], M.alphaMap = x.alphaMap, M.alphaTest = x.alphaToCoverage === !0 ? 0.5 : x.alphaTest, M.map = x.map, M.clipShadows = x.clipShadows, M.clippingPlanes = x.clippingPlanes, M.clipIntersection = x.clipIntersection, M.displacementMap = x.displacementMap, M.displacementScale = x.displacementScale, M.displacementBias = x.displacementBias, M.wireframeLinewidth = x.wireframeLinewidth, M.linewidth = x.linewidth, A.isPointLight === !0 && M.isMeshDistanceMaterial === !0) {
      const P = i.properties.get(M);
      P.light = A;
    }
    return M;
  }
  function y(_, x, A, S, M) {
    if (_.visible === !1) return;
    if (_.layers.test(x.layers) && (_.isMesh || _.isLine || _.isPoints) && (_.castShadow || _.receiveShadow && M === On) && (!_.frustumCulled || n.intersectsObject(_))) {
      _.modelViewMatrix.multiplyMatrices(A.matrixWorldInverse, _.matrixWorld);
      const N = t.update(_), U = _.material;
      if (Array.isArray(U)) {
        const z = N.groups;
        for (let F = 0, Q = z.length; F < Q; F++) {
          const D = z[F], O = U[D.materialIndex];
          if (O && O.visible) {
            const G = T(_, O, S, M);
            _.onBeforeShadow(i, _, x, A, N, G, D), i.renderBufferDirect(A, null, N, G, _, D), _.onAfterShadow(i, _, x, A, N, G, D);
          }
        }
      } else if (U.visible) {
        const z = T(_, U, S, M);
        _.onBeforeShadow(i, _, x, A, N, z, null), i.renderBufferDirect(A, null, N, z, _, null), _.onAfterShadow(i, _, x, A, N, z, null);
      }
    }
    const P = _.children;
    for (let N = 0, U = P.length; N < U; N++)
      y(P[N], x, A, S, M);
  }
  function h(_) {
    _.target.removeEventListener("dispose", h);
    for (const A in l) {
      const S = l[A], M = _.target.uuid;
      M in S && (S[M].dispose(), delete S[M]);
    }
  }
}
const Um = {
  [Ga]: Va,
  [Wa]: Ya,
  [Xa]: $a,
  [ur]: qa,
  [Va]: Ga,
  [Ya]: Wa,
  [$a]: Xa,
  [qa]: ur
};
function Nm(i, t) {
  function e() {
    let k = !1;
    const Mt = new ve();
    let yt = null;
    const It = new ve(0, 0, 0, 0);
    return {
      setMask: function(ft) {
        yt !== ft && !k && (i.colorMask(ft, ft, ft, ft), yt = ft);
      },
      setLocked: function(ft) {
        k = ft;
      },
      setClear: function(ft, it, Tt, zt, Kt) {
        Kt === !0 && (ft *= zt, it *= zt, Tt *= zt), Mt.set(ft, it, Tt, zt), It.equals(Mt) === !1 && (i.clearColor(ft, it, Tt, zt), It.copy(Mt));
      },
      reset: function() {
        k = !1, yt = null, It.set(-1, 0, 0, 0);
      }
    };
  }
  function n() {
    let k = !1, Mt = !1, yt = null, It = null, ft = null;
    return {
      setReversed: function(it) {
        if (Mt !== it) {
          const Tt = t.get("EXT_clip_control");
          it ? Tt.clipControlEXT(Tt.LOWER_LEFT_EXT, Tt.ZERO_TO_ONE_EXT) : Tt.clipControlEXT(Tt.LOWER_LEFT_EXT, Tt.NEGATIVE_ONE_TO_ONE_EXT), Mt = it;
          const zt = ft;
          ft = null, this.setClear(zt);
        }
      },
      getReversed: function() {
        return Mt;
      },
      setTest: function(it) {
        it ? et(i.DEPTH_TEST) : gt(i.DEPTH_TEST);
      },
      setMask: function(it) {
        yt !== it && !k && (i.depthMask(it), yt = it);
      },
      setFunc: function(it) {
        if (Mt && (it = Um[it]), It !== it) {
          switch (it) {
            case Ga:
              i.depthFunc(i.NEVER);
              break;
            case Va:
              i.depthFunc(i.ALWAYS);
              break;
            case Wa:
              i.depthFunc(i.LESS);
              break;
            case ur:
              i.depthFunc(i.LEQUAL);
              break;
            case Xa:
              i.depthFunc(i.EQUAL);
              break;
            case qa:
              i.depthFunc(i.GEQUAL);
              break;
            case Ya:
              i.depthFunc(i.GREATER);
              break;
            case $a:
              i.depthFunc(i.NOTEQUAL);
              break;
            default:
              i.depthFunc(i.LEQUAL);
          }
          It = it;
        }
      },
      setLocked: function(it) {
        k = it;
      },
      setClear: function(it) {
        ft !== it && (Mt && (it = 1 - it), i.clearDepth(it), ft = it);
      },
      reset: function() {
        k = !1, yt = null, It = null, ft = null, Mt = !1;
      }
    };
  }
  function r() {
    let k = !1, Mt = null, yt = null, It = null, ft = null, it = null, Tt = null, zt = null, Kt = null;
    return {
      setTest: function($t) {
        k || ($t ? et(i.STENCIL_TEST) : gt(i.STENCIL_TEST));
      },
      setMask: function($t) {
        Mt !== $t && !k && (i.stencilMask($t), Mt = $t);
      },
      setFunc: function($t, ue, se) {
        (yt !== $t || It !== ue || ft !== se) && (i.stencilFunc($t, ue, se), yt = $t, It = ue, ft = se);
      },
      setOp: function($t, ue, se) {
        (it !== $t || Tt !== ue || zt !== se) && (i.stencilOp($t, ue, se), it = $t, Tt = ue, zt = se);
      },
      setLocked: function($t) {
        k = $t;
      },
      setClear: function($t) {
        Kt !== $t && (i.clearStencil($t), Kt = $t);
      },
      reset: function() {
        k = !1, Mt = null, yt = null, It = null, ft = null, it = null, Tt = null, zt = null, Kt = null;
      }
    };
  }
  const s = new e(), a = new n(), o = new r(), c = /* @__PURE__ */ new WeakMap(), l = /* @__PURE__ */ new WeakMap();
  let u = {}, f = {}, d = /* @__PURE__ */ new WeakMap(), p = [], v = null, E = !1, g = null, m = null, b = null, T = null, y = null, h = null, _ = null, x = new ee(0, 0, 0), A = 0, S = !1, M = null, R = null, P = null, N = null, U = null;
  const z = i.getParameter(i.MAX_COMBINED_TEXTURE_IMAGE_UNITS);
  let F = !1, Q = 0;
  const D = i.getParameter(i.VERSION);
  D.indexOf("WebGL") !== -1 ? (Q = parseFloat(/^WebGL (\d)/.exec(D)[1]), F = Q >= 1) : D.indexOf("OpenGL ES") !== -1 && (Q = parseFloat(/^OpenGL ES (\d)/.exec(D)[1]), F = Q >= 2);
  let O = null, G = {};
  const Z = i.getParameter(i.SCISSOR_BOX), B = i.getParameter(i.VIEWPORT), $ = new ve().fromArray(Z), Y = new ve().fromArray(B);
  function ht(k, Mt, yt, It) {
    const ft = new Uint8Array(4), it = i.createTexture();
    i.bindTexture(k, it), i.texParameteri(k, i.TEXTURE_MIN_FILTER, i.NEAREST), i.texParameteri(k, i.TEXTURE_MAG_FILTER, i.NEAREST);
    for (let Tt = 0; Tt < yt; Tt++)
      k === i.TEXTURE_3D || k === i.TEXTURE_2D_ARRAY ? i.texImage3D(Mt, 0, i.RGBA, 1, 1, It, 0, i.RGBA, i.UNSIGNED_BYTE, ft) : i.texImage2D(Mt + Tt, 0, i.RGBA, 1, 1, 0, i.RGBA, i.UNSIGNED_BYTE, ft);
    return it;
  }
  const q = {};
  q[i.TEXTURE_2D] = ht(i.TEXTURE_2D, i.TEXTURE_2D, 1), q[i.TEXTURE_CUBE_MAP] = ht(i.TEXTURE_CUBE_MAP, i.TEXTURE_CUBE_MAP_POSITIVE_X, 6), q[i.TEXTURE_2D_ARRAY] = ht(i.TEXTURE_2D_ARRAY, i.TEXTURE_2D_ARRAY, 1, 1), q[i.TEXTURE_3D] = ht(i.TEXTURE_3D, i.TEXTURE_3D, 1, 1), s.setClear(0, 0, 0, 1), a.setClear(1), o.setClear(0), et(i.DEPTH_TEST), a.setFunc(ur), Et(!1), xt(nc), et(i.CULL_FACE), _t(ci);
  function et(k) {
    u[k] !== !0 && (i.enable(k), u[k] = !0);
  }
  function gt(k) {
    u[k] !== !1 && (i.disable(k), u[k] = !1);
  }
  function Lt(k, Mt) {
    return f[k] !== Mt ? (i.bindFramebuffer(k, Mt), f[k] = Mt, k === i.DRAW_FRAMEBUFFER && (f[i.FRAMEBUFFER] = Mt), k === i.FRAMEBUFFER && (f[i.DRAW_FRAMEBUFFER] = Mt), !0) : !1;
  }
  function at(k, Mt) {
    let yt = p, It = !1;
    if (k) {
      yt = d.get(Mt), yt === void 0 && (yt = [], d.set(Mt, yt));
      const ft = k.textures;
      if (yt.length !== ft.length || yt[0] !== i.COLOR_ATTACHMENT0) {
        for (let it = 0, Tt = ft.length; it < Tt; it++)
          yt[it] = i.COLOR_ATTACHMENT0 + it;
        yt.length = ft.length, It = !0;
      }
    } else
      yt[0] !== i.BACK && (yt[0] = i.BACK, It = !0);
    It && i.drawBuffers(yt);
  }
  function dt(k) {
    return v !== k ? (i.useProgram(k), v = k, !0) : !1;
  }
  const Rt = {
    [Ti]: i.FUNC_ADD,
    [bu]: i.FUNC_SUBTRACT,
    [Tu]: i.FUNC_REVERSE_SUBTRACT
  };
  Rt[Au] = i.MIN, Rt[wu] = i.MAX;
  const L = {
    [Ru]: i.ZERO,
    [Cu]: i.ONE,
    [Pu]: i.SRC_COLOR,
    [ka]: i.SRC_ALPHA,
    [Fu]: i.SRC_ALPHA_SATURATE,
    [Uu]: i.DST_COLOR,
    [Du]: i.DST_ALPHA,
    [Lu]: i.ONE_MINUS_SRC_COLOR,
    [Ha]: i.ONE_MINUS_SRC_ALPHA,
    [Nu]: i.ONE_MINUS_DST_COLOR,
    [Iu]: i.ONE_MINUS_DST_ALPHA,
    [Ou]: i.CONSTANT_COLOR,
    [Bu]: i.ONE_MINUS_CONSTANT_COLOR,
    [zu]: i.CONSTANT_ALPHA,
    [ku]: i.ONE_MINUS_CONSTANT_ALPHA
  };
  function _t(k, Mt, yt, It, ft, it, Tt, zt, Kt, $t) {
    if (k === ci) {
      E === !0 && (gt(i.BLEND), E = !1);
      return;
    }
    if (E === !1 && (et(i.BLEND), E = !0), k !== Eu) {
      if (k !== g || $t !== S) {
        if ((m !== Ti || y !== Ti) && (i.blendEquation(i.FUNC_ADD), m = Ti, y = Ti), $t)
          switch (k) {
            case cr:
              i.blendFuncSeparate(i.ONE, i.ONE_MINUS_SRC_ALPHA, i.ONE, i.ONE_MINUS_SRC_ALPHA);
              break;
            case ic:
              i.blendFunc(i.ONE, i.ONE);
              break;
            case rc:
              i.blendFuncSeparate(i.ZERO, i.ONE_MINUS_SRC_COLOR, i.ZERO, i.ONE);
              break;
            case sc:
              i.blendFuncSeparate(i.DST_COLOR, i.ONE_MINUS_SRC_ALPHA, i.ZERO, i.ONE);
              break;
            default:
              console.error("THREE.WebGLState: Invalid blending: ", k);
              break;
          }
        else
          switch (k) {
            case cr:
              i.blendFuncSeparate(i.SRC_ALPHA, i.ONE_MINUS_SRC_ALPHA, i.ONE, i.ONE_MINUS_SRC_ALPHA);
              break;
            case ic:
              i.blendFuncSeparate(i.SRC_ALPHA, i.ONE, i.ONE, i.ONE);
              break;
            case rc:
              console.error("THREE.WebGLState: SubtractiveBlending requires material.premultipliedAlpha = true");
              break;
            case sc:
              console.error("THREE.WebGLState: MultiplyBlending requires material.premultipliedAlpha = true");
              break;
            default:
              console.error("THREE.WebGLState: Invalid blending: ", k);
              break;
          }
        b = null, T = null, h = null, _ = null, x.set(0, 0, 0), A = 0, g = k, S = $t;
      }
      return;
    }
    ft = ft || Mt, it = it || yt, Tt = Tt || It, (Mt !== m || ft !== y) && (i.blendEquationSeparate(Rt[Mt], Rt[ft]), m = Mt, y = ft), (yt !== b || It !== T || it !== h || Tt !== _) && (i.blendFuncSeparate(L[yt], L[It], L[it], L[Tt]), b = yt, T = It, h = it, _ = Tt), (zt.equals(x) === !1 || Kt !== A) && (i.blendColor(zt.r, zt.g, zt.b, Kt), x.copy(zt), A = Kt), g = k, S = !1;
  }
  function ct(k, Mt) {
    k.side === zn ? gt(i.CULL_FACE) : et(i.CULL_FACE);
    let yt = k.side === We;
    Mt && (yt = !yt), Et(yt), k.blending === cr && k.transparent === !1 ? _t(ci) : _t(k.blending, k.blendEquation, k.blendSrc, k.blendDst, k.blendEquationAlpha, k.blendSrcAlpha, k.blendDstAlpha, k.blendColor, k.blendAlpha, k.premultipliedAlpha), a.setFunc(k.depthFunc), a.setTest(k.depthTest), a.setMask(k.depthWrite), s.setMask(k.colorWrite);
    const It = k.stencilWrite;
    o.setTest(It), It && (o.setMask(k.stencilWriteMask), o.setFunc(k.stencilFunc, k.stencilRef, k.stencilFuncMask), o.setOp(k.stencilFail, k.stencilZFail, k.stencilZPass)), mt(k.polygonOffset, k.polygonOffsetFactor, k.polygonOffsetUnits), k.alphaToCoverage === !0 ? et(i.SAMPLE_ALPHA_TO_COVERAGE) : gt(i.SAMPLE_ALPHA_TO_COVERAGE);
  }
  function Et(k) {
    M !== k && (k ? i.frontFace(i.CW) : i.frontFace(i.CCW), M = k);
  }
  function xt(k) {
    k !== Mu ? (et(i.CULL_FACE), k !== R && (k === nc ? i.cullFace(i.BACK) : k === yu ? i.cullFace(i.FRONT) : i.cullFace(i.FRONT_AND_BACK))) : gt(i.CULL_FACE), R = k;
  }
  function Dt(k) {
    k !== P && (F && i.lineWidth(k), P = k);
  }
  function mt(k, Mt, yt) {
    k ? (et(i.POLYGON_OFFSET_FILL), (N !== Mt || U !== yt) && (i.polygonOffset(Mt, yt), N = Mt, U = yt)) : gt(i.POLYGON_OFFSET_FILL);
  }
  function Ft(k) {
    k ? et(i.SCISSOR_TEST) : gt(i.SCISSOR_TEST);
  }
  function Qt(k) {
    k === void 0 && (k = i.TEXTURE0 + z - 1), O !== k && (i.activeTexture(k), O = k);
  }
  function ne(k, Mt, yt) {
    yt === void 0 && (O === null ? yt = i.TEXTURE0 + z - 1 : yt = O);
    let It = G[yt];
    It === void 0 && (It = { type: void 0, texture: void 0 }, G[yt] = It), (It.type !== k || It.texture !== Mt) && (O !== yt && (i.activeTexture(yt), O = yt), i.bindTexture(k, Mt || q[k]), It.type = k, It.texture = Mt);
  }
  function I() {
    const k = G[O];
    k !== void 0 && k.type !== void 0 && (i.bindTexture(k.type, null), k.type = void 0, k.texture = void 0);
  }
  function w() {
    try {
      i.compressedTexImage2D(...arguments);
    } catch (k) {
      console.error("THREE.WebGLState:", k);
    }
  }
  function X() {
    try {
      i.compressedTexImage3D(...arguments);
    } catch (k) {
      console.error("THREE.WebGLState:", k);
    }
  }
  function st() {
    try {
      i.texSubImage2D(...arguments);
    } catch (k) {
      console.error("THREE.WebGLState:", k);
    }
  }
  function ut() {
    try {
      i.texSubImage3D(...arguments);
    } catch (k) {
      console.error("THREE.WebGLState:", k);
    }
  }
  function rt() {
    try {
      i.compressedTexSubImage2D(...arguments);
    } catch (k) {
      console.error("THREE.WebGLState:", k);
    }
  }
  function Ot() {
    try {
      i.compressedTexSubImage3D(...arguments);
    } catch (k) {
      console.error("THREE.WebGLState:", k);
    }
  }
  function nt() {
    try {
      i.texStorage2D(...arguments);
    } catch (k) {
      console.error("THREE.WebGLState:", k);
    }
  }
  function ot() {
    try {
      i.texStorage3D(...arguments);
    } catch (k) {
      console.error("THREE.WebGLState:", k);
    }
  }
  function St() {
    try {
      i.texImage2D(...arguments);
    } catch (k) {
      console.error("THREE.WebGLState:", k);
    }
  }
  function tt() {
    try {
      i.texImage3D(...arguments);
    } catch (k) {
      console.error("THREE.WebGLState:", k);
    }
  }
  function bt(k) {
    $.equals(k) === !1 && (i.scissor(k.x, k.y, k.z, k.w), $.copy(k));
  }
  function kt(k) {
    Y.equals(k) === !1 && (i.viewport(k.x, k.y, k.z, k.w), Y.copy(k));
  }
  function At(k, Mt) {
    let yt = l.get(Mt);
    yt === void 0 && (yt = /* @__PURE__ */ new WeakMap(), l.set(Mt, yt));
    let It = yt.get(k);
    It === void 0 && (It = i.getUniformBlockIndex(Mt, k.name), yt.set(k, It));
  }
  function vt(k, Mt) {
    const It = l.get(Mt).get(k);
    c.get(Mt) !== It && (i.uniformBlockBinding(Mt, It, k.__bindingPointIndex), c.set(Mt, It));
  }
  function Ht() {
    i.disable(i.BLEND), i.disable(i.CULL_FACE), i.disable(i.DEPTH_TEST), i.disable(i.POLYGON_OFFSET_FILL), i.disable(i.SCISSOR_TEST), i.disable(i.STENCIL_TEST), i.disable(i.SAMPLE_ALPHA_TO_COVERAGE), i.blendEquation(i.FUNC_ADD), i.blendFunc(i.ONE, i.ZERO), i.blendFuncSeparate(i.ONE, i.ZERO, i.ONE, i.ZERO), i.blendColor(0, 0, 0, 0), i.colorMask(!0, !0, !0, !0), i.clearColor(0, 0, 0, 0), i.depthMask(!0), i.depthFunc(i.LESS), a.setReversed(!1), i.clearDepth(1), i.stencilMask(4294967295), i.stencilFunc(i.ALWAYS, 0, 4294967295), i.stencilOp(i.KEEP, i.KEEP, i.KEEP), i.clearStencil(0), i.cullFace(i.BACK), i.frontFace(i.CCW), i.polygonOffset(0, 0), i.activeTexture(i.TEXTURE0), i.bindFramebuffer(i.FRAMEBUFFER, null), i.bindFramebuffer(i.DRAW_FRAMEBUFFER, null), i.bindFramebuffer(i.READ_FRAMEBUFFER, null), i.useProgram(null), i.lineWidth(1), i.scissor(0, 0, i.canvas.width, i.canvas.height), i.viewport(0, 0, i.canvas.width, i.canvas.height), u = {}, O = null, G = {}, f = {}, d = /* @__PURE__ */ new WeakMap(), p = [], v = null, E = !1, g = null, m = null, b = null, T = null, y = null, h = null, _ = null, x = new ee(0, 0, 0), A = 0, S = !1, M = null, R = null, P = null, N = null, U = null, $.set(0, 0, i.canvas.width, i.canvas.height), Y.set(0, 0, i.canvas.width, i.canvas.height), s.reset(), a.reset(), o.reset();
  }
  return {
    buffers: {
      color: s,
      depth: a,
      stencil: o
    },
    enable: et,
    disable: gt,
    bindFramebuffer: Lt,
    drawBuffers: at,
    useProgram: dt,
    setBlending: _t,
    setMaterial: ct,
    setFlipSided: Et,
    setCullFace: xt,
    setLineWidth: Dt,
    setPolygonOffset: mt,
    setScissorTest: Ft,
    activeTexture: Qt,
    bindTexture: ne,
    unbindTexture: I,
    compressedTexImage2D: w,
    compressedTexImage3D: X,
    texImage2D: St,
    texImage3D: tt,
    updateUBOMapping: At,
    uniformBlockBinding: vt,
    texStorage2D: nt,
    texStorage3D: ot,
    texSubImage2D: st,
    texSubImage3D: ut,
    compressedTexSubImage2D: rt,
    compressedTexSubImage3D: Ot,
    scissor: bt,
    viewport: kt,
    reset: Ht
  };
}
function Fm(i, t, e, n, r, s, a) {
  const o = t.has("WEBGL_multisampled_render_to_texture") ? t.get("WEBGL_multisampled_render_to_texture") : null, c = typeof navigator > "u" ? !1 : /OculusBrowser/g.test(navigator.userAgent), l = new Yt(), u = /* @__PURE__ */ new WeakMap();
  let f;
  const d = /* @__PURE__ */ new WeakMap();
  let p = !1;
  try {
    p = typeof OffscreenCanvas < "u" && new OffscreenCanvas(1, 1).getContext("2d") !== null;
  } catch {
  }
  function v(I, w) {
    return p ? (
      // eslint-disable-next-line compat/compat
      new OffscreenCanvas(I, w)
    ) : Vs("canvas");
  }
  function E(I, w, X) {
    let st = 1;
    const ut = ne(I);
    if ((ut.width > X || ut.height > X) && (st = X / Math.max(ut.width, ut.height)), st < 1)
      if (typeof HTMLImageElement < "u" && I instanceof HTMLImageElement || typeof HTMLCanvasElement < "u" && I instanceof HTMLCanvasElement || typeof ImageBitmap < "u" && I instanceof ImageBitmap || typeof VideoFrame < "u" && I instanceof VideoFrame) {
        const rt = Math.floor(st * ut.width), Ot = Math.floor(st * ut.height);
        f === void 0 && (f = v(rt, Ot));
        const nt = w ? v(rt, Ot) : f;
        return nt.width = rt, nt.height = Ot, nt.getContext("2d").drawImage(I, 0, 0, rt, Ot), console.warn("THREE.WebGLRenderer: Texture has been resized from (" + ut.width + "x" + ut.height + ") to (" + rt + "x" + Ot + ")."), nt;
      } else
        return "data" in I && console.warn("THREE.WebGLRenderer: Image in DataTexture is too big (" + ut.width + "x" + ut.height + ")."), I;
    return I;
  }
  function g(I) {
    return I.generateMipmaps;
  }
  function m(I) {
    i.generateMipmap(I);
  }
  function b(I) {
    return I.isWebGLCubeRenderTarget ? i.TEXTURE_CUBE_MAP : I.isWebGL3DRenderTarget ? i.TEXTURE_3D : I.isWebGLArrayRenderTarget || I.isCompressedArrayTexture ? i.TEXTURE_2D_ARRAY : i.TEXTURE_2D;
  }
  function T(I, w, X, st, ut = !1) {
    if (I !== null) {
      if (i[I] !== void 0) return i[I];
      console.warn("THREE.WebGLRenderer: Attempt to use non-existing WebGL internal format '" + I + "'");
    }
    let rt = w;
    if (w === i.RED && (X === i.FLOAT && (rt = i.R32F), X === i.HALF_FLOAT && (rt = i.R16F), X === i.UNSIGNED_BYTE && (rt = i.R8)), w === i.RED_INTEGER && (X === i.UNSIGNED_BYTE && (rt = i.R8UI), X === i.UNSIGNED_SHORT && (rt = i.R16UI), X === i.UNSIGNED_INT && (rt = i.R32UI), X === i.BYTE && (rt = i.R8I), X === i.SHORT && (rt = i.R16I), X === i.INT && (rt = i.R32I)), w === i.RG && (X === i.FLOAT && (rt = i.RG32F), X === i.HALF_FLOAT && (rt = i.RG16F), X === i.UNSIGNED_BYTE && (rt = i.RG8)), w === i.RG_INTEGER && (X === i.UNSIGNED_BYTE && (rt = i.RG8UI), X === i.UNSIGNED_SHORT && (rt = i.RG16UI), X === i.UNSIGNED_INT && (rt = i.RG32UI), X === i.BYTE && (rt = i.RG8I), X === i.SHORT && (rt = i.RG16I), X === i.INT && (rt = i.RG32I)), w === i.RGB_INTEGER && (X === i.UNSIGNED_BYTE && (rt = i.RGB8UI), X === i.UNSIGNED_SHORT && (rt = i.RGB16UI), X === i.UNSIGNED_INT && (rt = i.RGB32UI), X === i.BYTE && (rt = i.RGB8I), X === i.SHORT && (rt = i.RGB16I), X === i.INT && (rt = i.RGB32I)), w === i.RGBA_INTEGER && (X === i.UNSIGNED_BYTE && (rt = i.RGBA8UI), X === i.UNSIGNED_SHORT && (rt = i.RGBA16UI), X === i.UNSIGNED_INT && (rt = i.RGBA32UI), X === i.BYTE && (rt = i.RGBA8I), X === i.SHORT && (rt = i.RGBA16I), X === i.INT && (rt = i.RGBA32I)), w === i.RGB && (X === i.UNSIGNED_INT_5_9_9_9_REV && (rt = i.RGB9_E5), X === i.UNSIGNED_INT_10F_11F_11F_REV && (rt = i.R11F_G11F_B10F)), w === i.RGBA) {
      const Ot = ut ? Hs : re.getTransfer(st);
      X === i.FLOAT && (rt = i.RGBA32F), X === i.HALF_FLOAT && (rt = i.RGBA16F), X === i.UNSIGNED_BYTE && (rt = Ot === ce ? i.SRGB8_ALPHA8 : i.RGBA8), X === i.UNSIGNED_SHORT_4_4_4_4 && (rt = i.RGBA4), X === i.UNSIGNED_SHORT_5_5_5_1 && (rt = i.RGB5_A1);
    }
    return (rt === i.R16F || rt === i.R32F || rt === i.RG16F || rt === i.RG32F || rt === i.RGBA16F || rt === i.RGBA32F) && t.get("EXT_color_buffer_float"), rt;
  }
  function y(I, w) {
    let X;
    return I ? w === null || w === Li || w === Xr ? X = i.DEPTH24_STENCIL8 : w === Tn ? X = i.DEPTH32F_STENCIL8 : w === Wr && (X = i.DEPTH24_STENCIL8, console.warn("DepthTexture: 16 bit depth attachment is not supported with stencil. Using 24-bit attachment.")) : w === null || w === Li || w === Xr ? X = i.DEPTH_COMPONENT24 : w === Tn ? X = i.DEPTH_COMPONENT32F : w === Wr && (X = i.DEPTH_COMPONENT16), X;
  }
  function h(I, w) {
    return g(I) === !0 || I.isFramebufferTexture && I.minFilter !== Ze && I.minFilter !== bn ? Math.log2(Math.max(w.width, w.height)) + 1 : I.mipmaps !== void 0 && I.mipmaps.length > 0 ? I.mipmaps.length : I.isCompressedTexture && Array.isArray(I.image) ? w.mipmaps.length : 1;
  }
  function _(I) {
    const w = I.target;
    w.removeEventListener("dispose", _), A(w), w.isVideoTexture && u.delete(w);
  }
  function x(I) {
    const w = I.target;
    w.removeEventListener("dispose", x), M(w);
  }
  function A(I) {
    const w = n.get(I);
    if (w.__webglInit === void 0) return;
    const X = I.source, st = d.get(X);
    if (st) {
      const ut = st[w.__cacheKey];
      ut.usedTimes--, ut.usedTimes === 0 && S(I), Object.keys(st).length === 0 && d.delete(X);
    }
    n.remove(I);
  }
  function S(I) {
    const w = n.get(I);
    i.deleteTexture(w.__webglTexture);
    const X = I.source, st = d.get(X);
    delete st[w.__cacheKey], a.memory.textures--;
  }
  function M(I) {
    const w = n.get(I);
    if (I.depthTexture && (I.depthTexture.dispose(), n.remove(I.depthTexture)), I.isWebGLCubeRenderTarget)
      for (let st = 0; st < 6; st++) {
        if (Array.isArray(w.__webglFramebuffer[st]))
          for (let ut = 0; ut < w.__webglFramebuffer[st].length; ut++) i.deleteFramebuffer(w.__webglFramebuffer[st][ut]);
        else
          i.deleteFramebuffer(w.__webglFramebuffer[st]);
        w.__webglDepthbuffer && i.deleteRenderbuffer(w.__webglDepthbuffer[st]);
      }
    else {
      if (Array.isArray(w.__webglFramebuffer))
        for (let st = 0; st < w.__webglFramebuffer.length; st++) i.deleteFramebuffer(w.__webglFramebuffer[st]);
      else
        i.deleteFramebuffer(w.__webglFramebuffer);
      if (w.__webglDepthbuffer && i.deleteRenderbuffer(w.__webglDepthbuffer), w.__webglMultisampledFramebuffer && i.deleteFramebuffer(w.__webglMultisampledFramebuffer), w.__webglColorRenderbuffer)
        for (let st = 0; st < w.__webglColorRenderbuffer.length; st++)
          w.__webglColorRenderbuffer[st] && i.deleteRenderbuffer(w.__webglColorRenderbuffer[st]);
      w.__webglDepthRenderbuffer && i.deleteRenderbuffer(w.__webglDepthRenderbuffer);
    }
    const X = I.textures;
    for (let st = 0, ut = X.length; st < ut; st++) {
      const rt = n.get(X[st]);
      rt.__webglTexture && (i.deleteTexture(rt.__webglTexture), a.memory.textures--), n.remove(X[st]);
    }
    n.remove(I);
  }
  let R = 0;
  function P() {
    R = 0;
  }
  function N() {
    const I = R;
    return I >= r.maxTextures && console.warn("THREE.WebGLTextures: Trying to use " + I + " texture units while this GPU supports only " + r.maxTextures), R += 1, I;
  }
  function U(I) {
    const w = [];
    return w.push(I.wrapS), w.push(I.wrapT), w.push(I.wrapR || 0), w.push(I.magFilter), w.push(I.minFilter), w.push(I.anisotropy), w.push(I.internalFormat), w.push(I.format), w.push(I.type), w.push(I.generateMipmaps), w.push(I.premultiplyAlpha), w.push(I.flipY), w.push(I.unpackAlignment), w.push(I.colorSpace), w.join();
  }
  function z(I, w) {
    const X = n.get(I);
    if (I.isVideoTexture && Ft(I), I.isRenderTargetTexture === !1 && I.isExternalTexture !== !0 && I.version > 0 && X.__version !== I.version) {
      const st = I.image;
      if (st === null)
        console.warn("THREE.WebGLRenderer: Texture marked for update but no image data found.");
      else if (st.complete === !1)
        console.warn("THREE.WebGLRenderer: Texture marked for update but image is incomplete");
      else {
        q(X, I, w);
        return;
      }
    } else I.isExternalTexture && (X.__webglTexture = I.sourceTexture ? I.sourceTexture : null);
    e.bindTexture(i.TEXTURE_2D, X.__webglTexture, i.TEXTURE0 + w);
  }
  function F(I, w) {
    const X = n.get(I);
    if (I.isRenderTargetTexture === !1 && I.version > 0 && X.__version !== I.version) {
      q(X, I, w);
      return;
    }
    e.bindTexture(i.TEXTURE_2D_ARRAY, X.__webglTexture, i.TEXTURE0 + w);
  }
  function Q(I, w) {
    const X = n.get(I);
    if (I.isRenderTargetTexture === !1 && I.version > 0 && X.__version !== I.version) {
      q(X, I, w);
      return;
    }
    e.bindTexture(i.TEXTURE_3D, X.__webglTexture, i.TEXTURE0 + w);
  }
  function D(I, w) {
    const X = n.get(I);
    if (I.version > 0 && X.__version !== I.version) {
      et(X, I, w);
      return;
    }
    e.bindTexture(i.TEXTURE_CUBE_MAP, X.__webglTexture, i.TEXTURE0 + w);
  }
  const O = {
    [Ja]: i.REPEAT,
    [wi]: i.CLAMP_TO_EDGE,
    [ks]: i.MIRRORED_REPEAT
  }, G = {
    [Ze]: i.NEAREST,
    [Zu]: i.NEAREST_MIPMAP_NEAREST,
    [cs]: i.NEAREST_MIPMAP_LINEAR,
    [bn]: i.LINEAR,
    [na]: i.LINEAR_MIPMAP_NEAREST,
    [Ri]: i.LINEAR_MIPMAP_LINEAR
  }, Z = {
    [eh]: i.NEVER,
    [oh]: i.ALWAYS,
    [nh]: i.LESS,
    [bl]: i.LEQUAL,
    [ih]: i.EQUAL,
    [ah]: i.GEQUAL,
    [rh]: i.GREATER,
    [sh]: i.NOTEQUAL
  };
  function B(I, w) {
    if (w.type === Tn && t.has("OES_texture_float_linear") === !1 && (w.magFilter === bn || w.magFilter === na || w.magFilter === cs || w.magFilter === Ri || w.minFilter === bn || w.minFilter === na || w.minFilter === cs || w.minFilter === Ri) && console.warn("THREE.WebGLRenderer: Unable to use linear filtering with floating point textures. OES_texture_float_linear not supported on this device."), i.texParameteri(I, i.TEXTURE_WRAP_S, O[w.wrapS]), i.texParameteri(I, i.TEXTURE_WRAP_T, O[w.wrapT]), (I === i.TEXTURE_3D || I === i.TEXTURE_2D_ARRAY) && i.texParameteri(I, i.TEXTURE_WRAP_R, O[w.wrapR]), i.texParameteri(I, i.TEXTURE_MAG_FILTER, G[w.magFilter]), i.texParameteri(I, i.TEXTURE_MIN_FILTER, G[w.minFilter]), w.compareFunction && (i.texParameteri(I, i.TEXTURE_COMPARE_MODE, i.COMPARE_REF_TO_TEXTURE), i.texParameteri(I, i.TEXTURE_COMPARE_FUNC, Z[w.compareFunction])), t.has("EXT_texture_filter_anisotropic") === !0) {
      if (w.magFilter === Ze || w.minFilter !== cs && w.minFilter !== Ri || w.type === Tn && t.has("OES_texture_float_linear") === !1) return;
      if (w.anisotropy > 1 || n.get(w).__currentAnisotropy) {
        const X = t.get("EXT_texture_filter_anisotropic");
        i.texParameterf(I, X.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(w.anisotropy, r.getMaxAnisotropy())), n.get(w).__currentAnisotropy = w.anisotropy;
      }
    }
  }
  function $(I, w) {
    let X = !1;
    I.__webglInit === void 0 && (I.__webglInit = !0, w.addEventListener("dispose", _));
    const st = w.source;
    let ut = d.get(st);
    ut === void 0 && (ut = {}, d.set(st, ut));
    const rt = U(w);
    if (rt !== I.__cacheKey) {
      ut[rt] === void 0 && (ut[rt] = {
        texture: i.createTexture(),
        usedTimes: 0
      }, a.memory.textures++, X = !0), ut[rt].usedTimes++;
      const Ot = ut[I.__cacheKey];
      Ot !== void 0 && (ut[I.__cacheKey].usedTimes--, Ot.usedTimes === 0 && S(w)), I.__cacheKey = rt, I.__webglTexture = ut[rt].texture;
    }
    return X;
  }
  function Y(I, w, X) {
    return Math.floor(Math.floor(I / X) / w);
  }
  function ht(I, w, X, st) {
    const rt = I.updateRanges;
    if (rt.length === 0)
      e.texSubImage2D(i.TEXTURE_2D, 0, 0, 0, w.width, w.height, X, st, w.data);
    else {
      rt.sort((tt, bt) => tt.start - bt.start);
      let Ot = 0;
      for (let tt = 1; tt < rt.length; tt++) {
        const bt = rt[Ot], kt = rt[tt], At = bt.start + bt.count, vt = Y(kt.start, w.width, 4), Ht = Y(bt.start, w.width, 4);
        kt.start <= At + 1 && vt === Ht && Y(kt.start + kt.count - 1, w.width, 4) === vt ? bt.count = Math.max(
          bt.count,
          kt.start + kt.count - bt.start
        ) : (++Ot, rt[Ot] = kt);
      }
      rt.length = Ot + 1;
      const nt = i.getParameter(i.UNPACK_ROW_LENGTH), ot = i.getParameter(i.UNPACK_SKIP_PIXELS), St = i.getParameter(i.UNPACK_SKIP_ROWS);
      i.pixelStorei(i.UNPACK_ROW_LENGTH, w.width);
      for (let tt = 0, bt = rt.length; tt < bt; tt++) {
        const kt = rt[tt], At = Math.floor(kt.start / 4), vt = Math.ceil(kt.count / 4), Ht = At % w.width, k = Math.floor(At / w.width), Mt = vt, yt = 1;
        i.pixelStorei(i.UNPACK_SKIP_PIXELS, Ht), i.pixelStorei(i.UNPACK_SKIP_ROWS, k), e.texSubImage2D(i.TEXTURE_2D, 0, Ht, k, Mt, yt, X, st, w.data);
      }
      I.clearUpdateRanges(), i.pixelStorei(i.UNPACK_ROW_LENGTH, nt), i.pixelStorei(i.UNPACK_SKIP_PIXELS, ot), i.pixelStorei(i.UNPACK_SKIP_ROWS, St);
    }
  }
  function q(I, w, X) {
    let st = i.TEXTURE_2D;
    (w.isDataArrayTexture || w.isCompressedArrayTexture) && (st = i.TEXTURE_2D_ARRAY), w.isData3DTexture && (st = i.TEXTURE_3D);
    const ut = $(I, w), rt = w.source;
    e.bindTexture(st, I.__webglTexture, i.TEXTURE0 + X);
    const Ot = n.get(rt);
    if (rt.version !== Ot.__version || ut === !0) {
      e.activeTexture(i.TEXTURE0 + X);
      const nt = re.getPrimaries(re.workingColorSpace), ot = w.colorSpace === ii ? null : re.getPrimaries(w.colorSpace), St = w.colorSpace === ii || nt === ot ? i.NONE : i.BROWSER_DEFAULT_WEBGL;
      i.pixelStorei(i.UNPACK_FLIP_Y_WEBGL, w.flipY), i.pixelStorei(i.UNPACK_PREMULTIPLY_ALPHA_WEBGL, w.premultiplyAlpha), i.pixelStorei(i.UNPACK_ALIGNMENT, w.unpackAlignment), i.pixelStorei(i.UNPACK_COLORSPACE_CONVERSION_WEBGL, St);
      let tt = E(w.image, !1, r.maxTextureSize);
      tt = Qt(w, tt);
      const bt = s.convert(w.format, w.colorSpace), kt = s.convert(w.type);
      let At = T(w.internalFormat, bt, kt, w.colorSpace, w.isVideoTexture);
      B(st, w);
      let vt;
      const Ht = w.mipmaps, k = w.isVideoTexture !== !0, Mt = Ot.__version === void 0 || ut === !0, yt = rt.dataReady, It = h(w, tt);
      if (w.isDepthTexture)
        At = y(w.format === Yr, w.type), Mt && (k ? e.texStorage2D(i.TEXTURE_2D, 1, At, tt.width, tt.height) : e.texImage2D(i.TEXTURE_2D, 0, At, tt.width, tt.height, 0, bt, kt, null));
      else if (w.isDataTexture)
        if (Ht.length > 0) {
          k && Mt && e.texStorage2D(i.TEXTURE_2D, It, At, Ht[0].width, Ht[0].height);
          for (let ft = 0, it = Ht.length; ft < it; ft++)
            vt = Ht[ft], k ? yt && e.texSubImage2D(i.TEXTURE_2D, ft, 0, 0, vt.width, vt.height, bt, kt, vt.data) : e.texImage2D(i.TEXTURE_2D, ft, At, vt.width, vt.height, 0, bt, kt, vt.data);
          w.generateMipmaps = !1;
        } else
          k ? (Mt && e.texStorage2D(i.TEXTURE_2D, It, At, tt.width, tt.height), yt && ht(w, tt, bt, kt)) : e.texImage2D(i.TEXTURE_2D, 0, At, tt.width, tt.height, 0, bt, kt, tt.data);
      else if (w.isCompressedTexture)
        if (w.isCompressedArrayTexture) {
          k && Mt && e.texStorage3D(i.TEXTURE_2D_ARRAY, It, At, Ht[0].width, Ht[0].height, tt.depth);
          for (let ft = 0, it = Ht.length; ft < it; ft++)
            if (vt = Ht[ft], w.format !== Mn)
              if (bt !== null)
                if (k) {
                  if (yt)
                    if (w.layerUpdates.size > 0) {
                      const Tt = Pc(vt.width, vt.height, w.format, w.type);
                      for (const zt of w.layerUpdates) {
                        const Kt = vt.data.subarray(
                          zt * Tt / vt.data.BYTES_PER_ELEMENT,
                          (zt + 1) * Tt / vt.data.BYTES_PER_ELEMENT
                        );
                        e.compressedTexSubImage3D(i.TEXTURE_2D_ARRAY, ft, 0, 0, zt, vt.width, vt.height, 1, bt, Kt);
                      }
                      w.clearLayerUpdates();
                    } else
                      e.compressedTexSubImage3D(i.TEXTURE_2D_ARRAY, ft, 0, 0, 0, vt.width, vt.height, tt.depth, bt, vt.data);
                } else
                  e.compressedTexImage3D(i.TEXTURE_2D_ARRAY, ft, At, vt.width, vt.height, tt.depth, 0, vt.data, 0, 0);
              else
                console.warn("THREE.WebGLRenderer: Attempt to load unsupported compressed texture format in .uploadTexture()");
            else
              k ? yt && e.texSubImage3D(i.TEXTURE_2D_ARRAY, ft, 0, 0, 0, vt.width, vt.height, tt.depth, bt, kt, vt.data) : e.texImage3D(i.TEXTURE_2D_ARRAY, ft, At, vt.width, vt.height, tt.depth, 0, bt, kt, vt.data);
        } else {
          k && Mt && e.texStorage2D(i.TEXTURE_2D, It, At, Ht[0].width, Ht[0].height);
          for (let ft = 0, it = Ht.length; ft < it; ft++)
            vt = Ht[ft], w.format !== Mn ? bt !== null ? k ? yt && e.compressedTexSubImage2D(i.TEXTURE_2D, ft, 0, 0, vt.width, vt.height, bt, vt.data) : e.compressedTexImage2D(i.TEXTURE_2D, ft, At, vt.width, vt.height, 0, vt.data) : console.warn("THREE.WebGLRenderer: Attempt to load unsupported compressed texture format in .uploadTexture()") : k ? yt && e.texSubImage2D(i.TEXTURE_2D, ft, 0, 0, vt.width, vt.height, bt, kt, vt.data) : e.texImage2D(i.TEXTURE_2D, ft, At, vt.width, vt.height, 0, bt, kt, vt.data);
        }
      else if (w.isDataArrayTexture)
        if (k) {
          if (Mt && e.texStorage3D(i.TEXTURE_2D_ARRAY, It, At, tt.width, tt.height, tt.depth), yt)
            if (w.layerUpdates.size > 0) {
              const ft = Pc(tt.width, tt.height, w.format, w.type);
              for (const it of w.layerUpdates) {
                const Tt = tt.data.subarray(
                  it * ft / tt.data.BYTES_PER_ELEMENT,
                  (it + 1) * ft / tt.data.BYTES_PER_ELEMENT
                );
                e.texSubImage3D(i.TEXTURE_2D_ARRAY, 0, 0, 0, it, tt.width, tt.height, 1, bt, kt, Tt);
              }
              w.clearLayerUpdates();
            } else
              e.texSubImage3D(i.TEXTURE_2D_ARRAY, 0, 0, 0, 0, tt.width, tt.height, tt.depth, bt, kt, tt.data);
        } else
          e.texImage3D(i.TEXTURE_2D_ARRAY, 0, At, tt.width, tt.height, tt.depth, 0, bt, kt, tt.data);
      else if (w.isData3DTexture)
        k ? (Mt && e.texStorage3D(i.TEXTURE_3D, It, At, tt.width, tt.height, tt.depth), yt && e.texSubImage3D(i.TEXTURE_3D, 0, 0, 0, 0, tt.width, tt.height, tt.depth, bt, kt, tt.data)) : e.texImage3D(i.TEXTURE_3D, 0, At, tt.width, tt.height, tt.depth, 0, bt, kt, tt.data);
      else if (w.isFramebufferTexture) {
        if (Mt)
          if (k)
            e.texStorage2D(i.TEXTURE_2D, It, At, tt.width, tt.height);
          else {
            let ft = tt.width, it = tt.height;
            for (let Tt = 0; Tt < It; Tt++)
              e.texImage2D(i.TEXTURE_2D, Tt, At, ft, it, 0, bt, kt, null), ft >>= 1, it >>= 1;
          }
      } else if (Ht.length > 0) {
        if (k && Mt) {
          const ft = ne(Ht[0]);
          e.texStorage2D(i.TEXTURE_2D, It, At, ft.width, ft.height);
        }
        for (let ft = 0, it = Ht.length; ft < it; ft++)
          vt = Ht[ft], k ? yt && e.texSubImage2D(i.TEXTURE_2D, ft, 0, 0, bt, kt, vt) : e.texImage2D(i.TEXTURE_2D, ft, At, bt, kt, vt);
        w.generateMipmaps = !1;
      } else if (k) {
        if (Mt) {
          const ft = ne(tt);
          e.texStorage2D(i.TEXTURE_2D, It, At, ft.width, ft.height);
        }
        yt && e.texSubImage2D(i.TEXTURE_2D, 0, 0, 0, bt, kt, tt);
      } else
        e.texImage2D(i.TEXTURE_2D, 0, At, bt, kt, tt);
      g(w) && m(st), Ot.__version = rt.version, w.onUpdate && w.onUpdate(w);
    }
    I.__version = w.version;
  }
  function et(I, w, X) {
    if (w.image.length !== 6) return;
    const st = $(I, w), ut = w.source;
    e.bindTexture(i.TEXTURE_CUBE_MAP, I.__webglTexture, i.TEXTURE0 + X);
    const rt = n.get(ut);
    if (ut.version !== rt.__version || st === !0) {
      e.activeTexture(i.TEXTURE0 + X);
      const Ot = re.getPrimaries(re.workingColorSpace), nt = w.colorSpace === ii ? null : re.getPrimaries(w.colorSpace), ot = w.colorSpace === ii || Ot === nt ? i.NONE : i.BROWSER_DEFAULT_WEBGL;
      i.pixelStorei(i.UNPACK_FLIP_Y_WEBGL, w.flipY), i.pixelStorei(i.UNPACK_PREMULTIPLY_ALPHA_WEBGL, w.premultiplyAlpha), i.pixelStorei(i.UNPACK_ALIGNMENT, w.unpackAlignment), i.pixelStorei(i.UNPACK_COLORSPACE_CONVERSION_WEBGL, ot);
      const St = w.isCompressedTexture || w.image[0].isCompressedTexture, tt = w.image[0] && w.image[0].isDataTexture, bt = [];
      for (let it = 0; it < 6; it++)
        !St && !tt ? bt[it] = E(w.image[it], !0, r.maxCubemapSize) : bt[it] = tt ? w.image[it].image : w.image[it], bt[it] = Qt(w, bt[it]);
      const kt = bt[0], At = s.convert(w.format, w.colorSpace), vt = s.convert(w.type), Ht = T(w.internalFormat, At, vt, w.colorSpace), k = w.isVideoTexture !== !0, Mt = rt.__version === void 0 || st === !0, yt = ut.dataReady;
      let It = h(w, kt);
      B(i.TEXTURE_CUBE_MAP, w);
      let ft;
      if (St) {
        k && Mt && e.texStorage2D(i.TEXTURE_CUBE_MAP, It, Ht, kt.width, kt.height);
        for (let it = 0; it < 6; it++) {
          ft = bt[it].mipmaps;
          for (let Tt = 0; Tt < ft.length; Tt++) {
            const zt = ft[Tt];
            w.format !== Mn ? At !== null ? k ? yt && e.compressedTexSubImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X + it, Tt, 0, 0, zt.width, zt.height, At, zt.data) : e.compressedTexImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X + it, Tt, Ht, zt.width, zt.height, 0, zt.data) : console.warn("THREE.WebGLRenderer: Attempt to load unsupported compressed texture format in .setTextureCube()") : k ? yt && e.texSubImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X + it, Tt, 0, 0, zt.width, zt.height, At, vt, zt.data) : e.texImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X + it, Tt, Ht, zt.width, zt.height, 0, At, vt, zt.data);
          }
        }
      } else {
        if (ft = w.mipmaps, k && Mt) {
          ft.length > 0 && It++;
          const it = ne(bt[0]);
          e.texStorage2D(i.TEXTURE_CUBE_MAP, It, Ht, it.width, it.height);
        }
        for (let it = 0; it < 6; it++)
          if (tt) {
            k ? yt && e.texSubImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X + it, 0, 0, 0, bt[it].width, bt[it].height, At, vt, bt[it].data) : e.texImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X + it, 0, Ht, bt[it].width, bt[it].height, 0, At, vt, bt[it].data);
            for (let Tt = 0; Tt < ft.length; Tt++) {
              const Kt = ft[Tt].image[it].image;
              k ? yt && e.texSubImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X + it, Tt + 1, 0, 0, Kt.width, Kt.height, At, vt, Kt.data) : e.texImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X + it, Tt + 1, Ht, Kt.width, Kt.height, 0, At, vt, Kt.data);
            }
          } else {
            k ? yt && e.texSubImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X + it, 0, 0, 0, At, vt, bt[it]) : e.texImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X + it, 0, Ht, At, vt, bt[it]);
            for (let Tt = 0; Tt < ft.length; Tt++) {
              const zt = ft[Tt];
              k ? yt && e.texSubImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X + it, Tt + 1, 0, 0, At, vt, zt.image[it]) : e.texImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X + it, Tt + 1, Ht, At, vt, zt.image[it]);
            }
          }
      }
      g(w) && m(i.TEXTURE_CUBE_MAP), rt.__version = ut.version, w.onUpdate && w.onUpdate(w);
    }
    I.__version = w.version;
  }
  function gt(I, w, X, st, ut, rt) {
    const Ot = s.convert(X.format, X.colorSpace), nt = s.convert(X.type), ot = T(X.internalFormat, Ot, nt, X.colorSpace), St = n.get(w), tt = n.get(X);
    if (tt.__renderTarget = w, !St.__hasExternalTextures) {
      const bt = Math.max(1, w.width >> rt), kt = Math.max(1, w.height >> rt);
      ut === i.TEXTURE_3D || ut === i.TEXTURE_2D_ARRAY ? e.texImage3D(ut, rt, ot, bt, kt, w.depth, 0, Ot, nt, null) : e.texImage2D(ut, rt, ot, bt, kt, 0, Ot, nt, null);
    }
    e.bindFramebuffer(i.FRAMEBUFFER, I), mt(w) ? o.framebufferTexture2DMultisampleEXT(i.FRAMEBUFFER, st, ut, tt.__webglTexture, 0, Dt(w)) : (ut === i.TEXTURE_2D || ut >= i.TEXTURE_CUBE_MAP_POSITIVE_X && ut <= i.TEXTURE_CUBE_MAP_NEGATIVE_Z) && i.framebufferTexture2D(i.FRAMEBUFFER, st, ut, tt.__webglTexture, rt), e.bindFramebuffer(i.FRAMEBUFFER, null);
  }
  function Lt(I, w, X) {
    if (i.bindRenderbuffer(i.RENDERBUFFER, I), w.depthBuffer) {
      const st = w.depthTexture, ut = st && st.isDepthTexture ? st.type : null, rt = y(w.stencilBuffer, ut), Ot = w.stencilBuffer ? i.DEPTH_STENCIL_ATTACHMENT : i.DEPTH_ATTACHMENT, nt = Dt(w);
      mt(w) ? o.renderbufferStorageMultisampleEXT(i.RENDERBUFFER, nt, rt, w.width, w.height) : X ? i.renderbufferStorageMultisample(i.RENDERBUFFER, nt, rt, w.width, w.height) : i.renderbufferStorage(i.RENDERBUFFER, rt, w.width, w.height), i.framebufferRenderbuffer(i.FRAMEBUFFER, Ot, i.RENDERBUFFER, I);
    } else {
      const st = w.textures;
      for (let ut = 0; ut < st.length; ut++) {
        const rt = st[ut], Ot = s.convert(rt.format, rt.colorSpace), nt = s.convert(rt.type), ot = T(rt.internalFormat, Ot, nt, rt.colorSpace), St = Dt(w);
        X && mt(w) === !1 ? i.renderbufferStorageMultisample(i.RENDERBUFFER, St, ot, w.width, w.height) : mt(w) ? o.renderbufferStorageMultisampleEXT(i.RENDERBUFFER, St, ot, w.width, w.height) : i.renderbufferStorage(i.RENDERBUFFER, ot, w.width, w.height);
      }
    }
    i.bindRenderbuffer(i.RENDERBUFFER, null);
  }
  function at(I, w) {
    if (w && w.isWebGLCubeRenderTarget) throw new Error("Depth Texture with cube render targets is not supported");
    if (e.bindFramebuffer(i.FRAMEBUFFER, I), !(w.depthTexture && w.depthTexture.isDepthTexture))
      throw new Error("renderTarget.depthTexture must be an instance of THREE.DepthTexture");
    const st = n.get(w.depthTexture);
    st.__renderTarget = w, (!st.__webglTexture || w.depthTexture.image.width !== w.width || w.depthTexture.image.height !== w.height) && (w.depthTexture.image.width = w.width, w.depthTexture.image.height = w.height, w.depthTexture.needsUpdate = !0), z(w.depthTexture, 0);
    const ut = st.__webglTexture, rt = Dt(w);
    if (w.depthTexture.format === qr)
      mt(w) ? o.framebufferTexture2DMultisampleEXT(i.FRAMEBUFFER, i.DEPTH_ATTACHMENT, i.TEXTURE_2D, ut, 0, rt) : i.framebufferTexture2D(i.FRAMEBUFFER, i.DEPTH_ATTACHMENT, i.TEXTURE_2D, ut, 0);
    else if (w.depthTexture.format === Yr)
      mt(w) ? o.framebufferTexture2DMultisampleEXT(i.FRAMEBUFFER, i.DEPTH_STENCIL_ATTACHMENT, i.TEXTURE_2D, ut, 0, rt) : i.framebufferTexture2D(i.FRAMEBUFFER, i.DEPTH_STENCIL_ATTACHMENT, i.TEXTURE_2D, ut, 0);
    else
      throw new Error("Unknown depthTexture format");
  }
  function dt(I) {
    const w = n.get(I), X = I.isWebGLCubeRenderTarget === !0;
    if (w.__boundDepthTexture !== I.depthTexture) {
      const st = I.depthTexture;
      if (w.__depthDisposeCallback && w.__depthDisposeCallback(), st) {
        const ut = () => {
          delete w.__boundDepthTexture, delete w.__depthDisposeCallback, st.removeEventListener("dispose", ut);
        };
        st.addEventListener("dispose", ut), w.__depthDisposeCallback = ut;
      }
      w.__boundDepthTexture = st;
    }
    if (I.depthTexture && !w.__autoAllocateDepthBuffer) {
      if (X) throw new Error("target.depthTexture not supported in Cube render targets");
      const st = I.texture.mipmaps;
      st && st.length > 0 ? at(w.__webglFramebuffer[0], I) : at(w.__webglFramebuffer, I);
    } else if (X) {
      w.__webglDepthbuffer = [];
      for (let st = 0; st < 6; st++)
        if (e.bindFramebuffer(i.FRAMEBUFFER, w.__webglFramebuffer[st]), w.__webglDepthbuffer[st] === void 0)
          w.__webglDepthbuffer[st] = i.createRenderbuffer(), Lt(w.__webglDepthbuffer[st], I, !1);
        else {
          const ut = I.stencilBuffer ? i.DEPTH_STENCIL_ATTACHMENT : i.DEPTH_ATTACHMENT, rt = w.__webglDepthbuffer[st];
          i.bindRenderbuffer(i.RENDERBUFFER, rt), i.framebufferRenderbuffer(i.FRAMEBUFFER, ut, i.RENDERBUFFER, rt);
        }
    } else {
      const st = I.texture.mipmaps;
      if (st && st.length > 0 ? e.bindFramebuffer(i.FRAMEBUFFER, w.__webglFramebuffer[0]) : e.bindFramebuffer(i.FRAMEBUFFER, w.__webglFramebuffer), w.__webglDepthbuffer === void 0)
        w.__webglDepthbuffer = i.createRenderbuffer(), Lt(w.__webglDepthbuffer, I, !1);
      else {
        const ut = I.stencilBuffer ? i.DEPTH_STENCIL_ATTACHMENT : i.DEPTH_ATTACHMENT, rt = w.__webglDepthbuffer;
        i.bindRenderbuffer(i.RENDERBUFFER, rt), i.framebufferRenderbuffer(i.FRAMEBUFFER, ut, i.RENDERBUFFER, rt);
      }
    }
    e.bindFramebuffer(i.FRAMEBUFFER, null);
  }
  function Rt(I, w, X) {
    const st = n.get(I);
    w !== void 0 && gt(st.__webglFramebuffer, I, I.texture, i.COLOR_ATTACHMENT0, i.TEXTURE_2D, 0), X !== void 0 && dt(I);
  }
  function L(I) {
    const w = I.texture, X = n.get(I), st = n.get(w);
    I.addEventListener("dispose", x);
    const ut = I.textures, rt = I.isWebGLCubeRenderTarget === !0, Ot = ut.length > 1;
    if (Ot || (st.__webglTexture === void 0 && (st.__webglTexture = i.createTexture()), st.__version = w.version, a.memory.textures++), rt) {
      X.__webglFramebuffer = [];
      for (let nt = 0; nt < 6; nt++)
        if (w.mipmaps && w.mipmaps.length > 0) {
          X.__webglFramebuffer[nt] = [];
          for (let ot = 0; ot < w.mipmaps.length; ot++)
            X.__webglFramebuffer[nt][ot] = i.createFramebuffer();
        } else
          X.__webglFramebuffer[nt] = i.createFramebuffer();
    } else {
      if (w.mipmaps && w.mipmaps.length > 0) {
        X.__webglFramebuffer = [];
        for (let nt = 0; nt < w.mipmaps.length; nt++)
          X.__webglFramebuffer[nt] = i.createFramebuffer();
      } else
        X.__webglFramebuffer = i.createFramebuffer();
      if (Ot)
        for (let nt = 0, ot = ut.length; nt < ot; nt++) {
          const St = n.get(ut[nt]);
          St.__webglTexture === void 0 && (St.__webglTexture = i.createTexture(), a.memory.textures++);
        }
      if (I.samples > 0 && mt(I) === !1) {
        X.__webglMultisampledFramebuffer = i.createFramebuffer(), X.__webglColorRenderbuffer = [], e.bindFramebuffer(i.FRAMEBUFFER, X.__webglMultisampledFramebuffer);
        for (let nt = 0; nt < ut.length; nt++) {
          const ot = ut[nt];
          X.__webglColorRenderbuffer[nt] = i.createRenderbuffer(), i.bindRenderbuffer(i.RENDERBUFFER, X.__webglColorRenderbuffer[nt]);
          const St = s.convert(ot.format, ot.colorSpace), tt = s.convert(ot.type), bt = T(ot.internalFormat, St, tt, ot.colorSpace, I.isXRRenderTarget === !0), kt = Dt(I);
          i.renderbufferStorageMultisample(i.RENDERBUFFER, kt, bt, I.width, I.height), i.framebufferRenderbuffer(i.FRAMEBUFFER, i.COLOR_ATTACHMENT0 + nt, i.RENDERBUFFER, X.__webglColorRenderbuffer[nt]);
        }
        i.bindRenderbuffer(i.RENDERBUFFER, null), I.depthBuffer && (X.__webglDepthRenderbuffer = i.createRenderbuffer(), Lt(X.__webglDepthRenderbuffer, I, !0)), e.bindFramebuffer(i.FRAMEBUFFER, null);
      }
    }
    if (rt) {
      e.bindTexture(i.TEXTURE_CUBE_MAP, st.__webglTexture), B(i.TEXTURE_CUBE_MAP, w);
      for (let nt = 0; nt < 6; nt++)
        if (w.mipmaps && w.mipmaps.length > 0)
          for (let ot = 0; ot < w.mipmaps.length; ot++)
            gt(X.__webglFramebuffer[nt][ot], I, w, i.COLOR_ATTACHMENT0, i.TEXTURE_CUBE_MAP_POSITIVE_X + nt, ot);
        else
          gt(X.__webglFramebuffer[nt], I, w, i.COLOR_ATTACHMENT0, i.TEXTURE_CUBE_MAP_POSITIVE_X + nt, 0);
      g(w) && m(i.TEXTURE_CUBE_MAP), e.unbindTexture();
    } else if (Ot) {
      for (let nt = 0, ot = ut.length; nt < ot; nt++) {
        const St = ut[nt], tt = n.get(St);
        let bt = i.TEXTURE_2D;
        (I.isWebGL3DRenderTarget || I.isWebGLArrayRenderTarget) && (bt = I.isWebGL3DRenderTarget ? i.TEXTURE_3D : i.TEXTURE_2D_ARRAY), e.bindTexture(bt, tt.__webglTexture), B(bt, St), gt(X.__webglFramebuffer, I, St, i.COLOR_ATTACHMENT0 + nt, bt, 0), g(St) && m(bt);
      }
      e.unbindTexture();
    } else {
      let nt = i.TEXTURE_2D;
      if ((I.isWebGL3DRenderTarget || I.isWebGLArrayRenderTarget) && (nt = I.isWebGL3DRenderTarget ? i.TEXTURE_3D : i.TEXTURE_2D_ARRAY), e.bindTexture(nt, st.__webglTexture), B(nt, w), w.mipmaps && w.mipmaps.length > 0)
        for (let ot = 0; ot < w.mipmaps.length; ot++)
          gt(X.__webglFramebuffer[ot], I, w, i.COLOR_ATTACHMENT0, nt, ot);
      else
        gt(X.__webglFramebuffer, I, w, i.COLOR_ATTACHMENT0, nt, 0);
      g(w) && m(nt), e.unbindTexture();
    }
    I.depthBuffer && dt(I);
  }
  function _t(I) {
    const w = I.textures;
    for (let X = 0, st = w.length; X < st; X++) {
      const ut = w[X];
      if (g(ut)) {
        const rt = b(I), Ot = n.get(ut).__webglTexture;
        e.bindTexture(rt, Ot), m(rt), e.unbindTexture();
      }
    }
  }
  const ct = [], Et = [];
  function xt(I) {
    if (I.samples > 0) {
      if (mt(I) === !1) {
        const w = I.textures, X = I.width, st = I.height;
        let ut = i.COLOR_BUFFER_BIT;
        const rt = I.stencilBuffer ? i.DEPTH_STENCIL_ATTACHMENT : i.DEPTH_ATTACHMENT, Ot = n.get(I), nt = w.length > 1;
        if (nt)
          for (let St = 0; St < w.length; St++)
            e.bindFramebuffer(i.FRAMEBUFFER, Ot.__webglMultisampledFramebuffer), i.framebufferRenderbuffer(i.FRAMEBUFFER, i.COLOR_ATTACHMENT0 + St, i.RENDERBUFFER, null), e.bindFramebuffer(i.FRAMEBUFFER, Ot.__webglFramebuffer), i.framebufferTexture2D(i.DRAW_FRAMEBUFFER, i.COLOR_ATTACHMENT0 + St, i.TEXTURE_2D, null, 0);
        e.bindFramebuffer(i.READ_FRAMEBUFFER, Ot.__webglMultisampledFramebuffer);
        const ot = I.texture.mipmaps;
        ot && ot.length > 0 ? e.bindFramebuffer(i.DRAW_FRAMEBUFFER, Ot.__webglFramebuffer[0]) : e.bindFramebuffer(i.DRAW_FRAMEBUFFER, Ot.__webglFramebuffer);
        for (let St = 0; St < w.length; St++) {
          if (I.resolveDepthBuffer && (I.depthBuffer && (ut |= i.DEPTH_BUFFER_BIT), I.stencilBuffer && I.resolveStencilBuffer && (ut |= i.STENCIL_BUFFER_BIT)), nt) {
            i.framebufferRenderbuffer(i.READ_FRAMEBUFFER, i.COLOR_ATTACHMENT0, i.RENDERBUFFER, Ot.__webglColorRenderbuffer[St]);
            const tt = n.get(w[St]).__webglTexture;
            i.framebufferTexture2D(i.DRAW_FRAMEBUFFER, i.COLOR_ATTACHMENT0, i.TEXTURE_2D, tt, 0);
          }
          i.blitFramebuffer(0, 0, X, st, 0, 0, X, st, ut, i.NEAREST), c === !0 && (ct.length = 0, Et.length = 0, ct.push(i.COLOR_ATTACHMENT0 + St), I.depthBuffer && I.resolveDepthBuffer === !1 && (ct.push(rt), Et.push(rt), i.invalidateFramebuffer(i.DRAW_FRAMEBUFFER, Et)), i.invalidateFramebuffer(i.READ_FRAMEBUFFER, ct));
        }
        if (e.bindFramebuffer(i.READ_FRAMEBUFFER, null), e.bindFramebuffer(i.DRAW_FRAMEBUFFER, null), nt)
          for (let St = 0; St < w.length; St++) {
            e.bindFramebuffer(i.FRAMEBUFFER, Ot.__webglMultisampledFramebuffer), i.framebufferRenderbuffer(i.FRAMEBUFFER, i.COLOR_ATTACHMENT0 + St, i.RENDERBUFFER, Ot.__webglColorRenderbuffer[St]);
            const tt = n.get(w[St]).__webglTexture;
            e.bindFramebuffer(i.FRAMEBUFFER, Ot.__webglFramebuffer), i.framebufferTexture2D(i.DRAW_FRAMEBUFFER, i.COLOR_ATTACHMENT0 + St, i.TEXTURE_2D, tt, 0);
          }
        e.bindFramebuffer(i.DRAW_FRAMEBUFFER, Ot.__webglMultisampledFramebuffer);
      } else if (I.depthBuffer && I.resolveDepthBuffer === !1 && c) {
        const w = I.stencilBuffer ? i.DEPTH_STENCIL_ATTACHMENT : i.DEPTH_ATTACHMENT;
        i.invalidateFramebuffer(i.DRAW_FRAMEBUFFER, [w]);
      }
    }
  }
  function Dt(I) {
    return Math.min(r.maxSamples, I.samples);
  }
  function mt(I) {
    const w = n.get(I);
    return I.samples > 0 && t.has("WEBGL_multisampled_render_to_texture") === !0 && w.__useRenderToTexture !== !1;
  }
  function Ft(I) {
    const w = a.render.frame;
    u.get(I) !== w && (u.set(I, w), I.update());
  }
  function Qt(I, w) {
    const X = I.colorSpace, st = I.format, ut = I.type;
    return I.isCompressedTexture === !0 || I.isVideoTexture === !0 || X !== dr && X !== ii && (re.getTransfer(X) === ce ? (st !== Mn || ut !== Vn) && console.warn("THREE.WebGLTextures: sRGB encoded textures have to use RGBAFormat and UnsignedByteType.") : console.error("THREE.WebGLTextures: Unsupported texture color space:", X)), w;
  }
  function ne(I) {
    return typeof HTMLImageElement < "u" && I instanceof HTMLImageElement ? (l.width = I.naturalWidth || I.width, l.height = I.naturalHeight || I.height) : typeof VideoFrame < "u" && I instanceof VideoFrame ? (l.width = I.displayWidth, l.height = I.displayHeight) : (l.width = I.width, l.height = I.height), l;
  }
  this.allocateTextureUnit = N, this.resetTextureUnits = P, this.setTexture2D = z, this.setTexture2DArray = F, this.setTexture3D = Q, this.setTextureCube = D, this.rebindTextures = Rt, this.setupRenderTarget = L, this.updateRenderTargetMipmap = _t, this.updateMultisampleRenderTarget = xt, this.setupDepthRenderbuffer = dt, this.setupFrameBufferTexture = gt, this.useMultisampledRTT = mt;
}
function Om(i, t) {
  function e(n, r = ii) {
    let s;
    const a = re.getTransfer(r);
    if (n === Vn) return i.UNSIGNED_BYTE;
    if (n === Bo) return i.UNSIGNED_SHORT_4_4_4_4;
    if (n === zo) return i.UNSIGNED_SHORT_5_5_5_1;
    if (n === xl) return i.UNSIGNED_INT_5_9_9_9_REV;
    if (n === Ml) return i.UNSIGNED_INT_10F_11F_11F_REV;
    if (n === _l) return i.BYTE;
    if (n === vl) return i.SHORT;
    if (n === Wr) return i.UNSIGNED_SHORT;
    if (n === Oo) return i.INT;
    if (n === Li) return i.UNSIGNED_INT;
    if (n === Tn) return i.FLOAT;
    if (n === es) return i.HALF_FLOAT;
    if (n === yl) return i.ALPHA;
    if (n === Sl) return i.RGB;
    if (n === Mn) return i.RGBA;
    if (n === qr) return i.DEPTH_COMPONENT;
    if (n === Yr) return i.DEPTH_STENCIL;
    if (n === ko) return i.RED;
    if (n === Ho) return i.RED_INTEGER;
    if (n === El) return i.RG;
    if (n === Go) return i.RG_INTEGER;
    if (n === Vo) return i.RGBA_INTEGER;
    if (n === Ds || n === Is || n === Us || n === Ns)
      if (a === ce)
        if (s = t.get("WEBGL_compressed_texture_s3tc_srgb"), s !== null) {
          if (n === Ds) return s.COMPRESSED_SRGB_S3TC_DXT1_EXT;
          if (n === Is) return s.COMPRESSED_SRGB_ALPHA_S3TC_DXT1_EXT;
          if (n === Us) return s.COMPRESSED_SRGB_ALPHA_S3TC_DXT3_EXT;
          if (n === Ns) return s.COMPRESSED_SRGB_ALPHA_S3TC_DXT5_EXT;
        } else
          return null;
      else if (s = t.get("WEBGL_compressed_texture_s3tc"), s !== null) {
        if (n === Ds) return s.COMPRESSED_RGB_S3TC_DXT1_EXT;
        if (n === Is) return s.COMPRESSED_RGBA_S3TC_DXT1_EXT;
        if (n === Us) return s.COMPRESSED_RGBA_S3TC_DXT3_EXT;
        if (n === Ns) return s.COMPRESSED_RGBA_S3TC_DXT5_EXT;
      } else
        return null;
    if (n === Qa || n === ja || n === to || n === eo)
      if (s = t.get("WEBGL_compressed_texture_pvrtc"), s !== null) {
        if (n === Qa) return s.COMPRESSED_RGB_PVRTC_4BPPV1_IMG;
        if (n === ja) return s.COMPRESSED_RGB_PVRTC_2BPPV1_IMG;
        if (n === to) return s.COMPRESSED_RGBA_PVRTC_4BPPV1_IMG;
        if (n === eo) return s.COMPRESSED_RGBA_PVRTC_2BPPV1_IMG;
      } else
        return null;
    if (n === no || n === io || n === ro)
      if (s = t.get("WEBGL_compressed_texture_etc"), s !== null) {
        if (n === no || n === io) return a === ce ? s.COMPRESSED_SRGB8_ETC2 : s.COMPRESSED_RGB8_ETC2;
        if (n === ro) return a === ce ? s.COMPRESSED_SRGB8_ALPHA8_ETC2_EAC : s.COMPRESSED_RGBA8_ETC2_EAC;
      } else
        return null;
    if (n === so || n === ao || n === oo || n === co || n === lo || n === uo || n === ho || n === fo || n === po || n === mo || n === go || n === _o || n === vo || n === xo)
      if (s = t.get("WEBGL_compressed_texture_astc"), s !== null) {
        if (n === so) return a === ce ? s.COMPRESSED_SRGB8_ALPHA8_ASTC_4x4_KHR : s.COMPRESSED_RGBA_ASTC_4x4_KHR;
        if (n === ao) return a === ce ? s.COMPRESSED_SRGB8_ALPHA8_ASTC_5x4_KHR : s.COMPRESSED_RGBA_ASTC_5x4_KHR;
        if (n === oo) return a === ce ? s.COMPRESSED_SRGB8_ALPHA8_ASTC_5x5_KHR : s.COMPRESSED_RGBA_ASTC_5x5_KHR;
        if (n === co) return a === ce ? s.COMPRESSED_SRGB8_ALPHA8_ASTC_6x5_KHR : s.COMPRESSED_RGBA_ASTC_6x5_KHR;
        if (n === lo) return a === ce ? s.COMPRESSED_SRGB8_ALPHA8_ASTC_6x6_KHR : s.COMPRESSED_RGBA_ASTC_6x6_KHR;
        if (n === uo) return a === ce ? s.COMPRESSED_SRGB8_ALPHA8_ASTC_8x5_KHR : s.COMPRESSED_RGBA_ASTC_8x5_KHR;
        if (n === ho) return a === ce ? s.COMPRESSED_SRGB8_ALPHA8_ASTC_8x6_KHR : s.COMPRESSED_RGBA_ASTC_8x6_KHR;
        if (n === fo) return a === ce ? s.COMPRESSED_SRGB8_ALPHA8_ASTC_8x8_KHR : s.COMPRESSED_RGBA_ASTC_8x8_KHR;
        if (n === po) return a === ce ? s.COMPRESSED_SRGB8_ALPHA8_ASTC_10x5_KHR : s.COMPRESSED_RGBA_ASTC_10x5_KHR;
        if (n === mo) return a === ce ? s.COMPRESSED_SRGB8_ALPHA8_ASTC_10x6_KHR : s.COMPRESSED_RGBA_ASTC_10x6_KHR;
        if (n === go) return a === ce ? s.COMPRESSED_SRGB8_ALPHA8_ASTC_10x8_KHR : s.COMPRESSED_RGBA_ASTC_10x8_KHR;
        if (n === _o) return a === ce ? s.COMPRESSED_SRGB8_ALPHA8_ASTC_10x10_KHR : s.COMPRESSED_RGBA_ASTC_10x10_KHR;
        if (n === vo) return a === ce ? s.COMPRESSED_SRGB8_ALPHA8_ASTC_12x10_KHR : s.COMPRESSED_RGBA_ASTC_12x10_KHR;
        if (n === xo) return a === ce ? s.COMPRESSED_SRGB8_ALPHA8_ASTC_12x12_KHR : s.COMPRESSED_RGBA_ASTC_12x12_KHR;
      } else
        return null;
    if (n === Mo || n === yo || n === So)
      if (s = t.get("EXT_texture_compression_bptc"), s !== null) {
        if (n === Mo) return a === ce ? s.COMPRESSED_SRGB_ALPHA_BPTC_UNORM_EXT : s.COMPRESSED_RGBA_BPTC_UNORM_EXT;
        if (n === yo) return s.COMPRESSED_RGB_BPTC_SIGNED_FLOAT_EXT;
        if (n === So) return s.COMPRESSED_RGB_BPTC_UNSIGNED_FLOAT_EXT;
      } else
        return null;
    if (n === Eo || n === bo || n === To || n === Ao)
      if (s = t.get("EXT_texture_compression_rgtc"), s !== null) {
        if (n === Eo) return s.COMPRESSED_RED_RGTC1_EXT;
        if (n === bo) return s.COMPRESSED_SIGNED_RED_RGTC1_EXT;
        if (n === To) return s.COMPRESSED_RED_GREEN_RGTC2_EXT;
        if (n === Ao) return s.COMPRESSED_SIGNED_RED_GREEN_RGTC2_EXT;
      } else
        return null;
    return n === Xr ? i.UNSIGNED_INT_24_8 : i[n] !== void 0 ? i[n] : null;
  }
  return { convert: e };
}
const Bm = `
void main() {

	gl_Position = vec4( position, 1.0 );

}`, zm = `
uniform sampler2DArray depthColor;
uniform float depthWidth;
uniform float depthHeight;

void main() {

	vec2 coord = vec2( gl_FragCoord.x / depthWidth, gl_FragCoord.y / depthHeight );

	if ( coord.x >= 1.0 ) {

		gl_FragDepth = texture( depthColor, vec3( coord.x - 1.0, coord.y, 1 ) ).r;

	} else {

		gl_FragDepth = texture( depthColor, vec3( coord.x, coord.y, 0 ) ).r;

	}

}`;
class km {
  /**
   * Constructs a new depth sensing module.
   */
  constructor() {
    this.texture = null, this.mesh = null, this.depthNear = 0, this.depthFar = 0;
  }
  /**
   * Inits the depth sensing module
   *
   * @param {XRWebGLDepthInformation} depthData - The XR depth data.
   * @param {XRRenderState} renderState - The XR render state.
   */
  init(t, e) {
    if (this.texture === null) {
      const n = new Ol(t.texture);
      (t.depthNear !== e.depthNear || t.depthFar !== e.depthFar) && (this.depthNear = t.depthNear, this.depthFar = t.depthFar), this.texture = n;
    }
  }
  /**
   * Returns a plane mesh that visualizes the depth texture.
   *
   * @param {ArrayCamera} cameraXR - The XR camera.
   * @return {?Mesh} The plane mesh.
   */
  getMesh(t) {
    if (this.texture !== null && this.mesh === null) {
      const e = t.cameras[0].viewport, n = new on({
        vertexShader: Bm,
        fragmentShader: zm,
        uniforms: {
          depthColor: { value: this.texture },
          depthWidth: { value: e.z },
          depthHeight: { value: e.w }
        }
      });
      this.mesh = new ye(new Oi(20, 20), n);
    }
    return this.mesh;
  }
  /**
   * Resets the module
   */
  reset() {
    this.texture = null, this.mesh = null;
  }
  /**
   * Returns a texture representing the depth of the user's environment.
   *
   * @return {?ExternalTexture} The depth texture.
   */
  getDepthTexture() {
    return this.texture;
  }
}
class Hm extends Mr {
  /**
   * Constructs a new WebGL renderer.
   *
   * @param {WebGLRenderer} renderer - The renderer.
   * @param {WebGL2RenderingContext} gl - The rendering context.
   */
  constructor(t, e) {
    super();
    const n = this;
    let r = null, s = 1, a = null, o = "local-floor", c = 1, l = null, u = null, f = null, d = null, p = null, v = null;
    const E = typeof XRWebGLBinding < "u", g = new km(), m = {}, b = e.getContextAttributes();
    let T = null, y = null;
    const h = [], _ = [], x = new Yt();
    let A = null;
    const S = new rn();
    S.viewport = new ve();
    const M = new rn();
    M.viewport = new ve();
    const R = [S, M], P = new cf();
    let N = null, U = null;
    this.cameraAutoUpdate = !0, this.enabled = !1, this.isPresenting = !1, this.getController = function(q) {
      let et = h[q];
      return et === void 0 && (et = new Ta(), h[q] = et), et.getTargetRaySpace();
    }, this.getControllerGrip = function(q) {
      let et = h[q];
      return et === void 0 && (et = new Ta(), h[q] = et), et.getGripSpace();
    }, this.getHand = function(q) {
      let et = h[q];
      return et === void 0 && (et = new Ta(), h[q] = et), et.getHandSpace();
    };
    function z(q) {
      const et = _.indexOf(q.inputSource);
      if (et === -1)
        return;
      const gt = h[et];
      gt !== void 0 && (gt.update(q.inputSource, q.frame, l || a), gt.dispatchEvent({ type: q.type, data: q.inputSource }));
    }
    function F() {
      r.removeEventListener("select", z), r.removeEventListener("selectstart", z), r.removeEventListener("selectend", z), r.removeEventListener("squeeze", z), r.removeEventListener("squeezestart", z), r.removeEventListener("squeezeend", z), r.removeEventListener("end", F), r.removeEventListener("inputsourceschange", Q);
      for (let q = 0; q < h.length; q++) {
        const et = _[q];
        et !== null && (_[q] = null, h[q].disconnect(et));
      }
      N = null, U = null, g.reset();
      for (const q in m)
        delete m[q];
      t.setRenderTarget(T), p = null, d = null, f = null, r = null, y = null, ht.stop(), n.isPresenting = !1, t.setPixelRatio(A), t.setSize(x.width, x.height, !1), n.dispatchEvent({ type: "sessionend" });
    }
    this.setFramebufferScaleFactor = function(q) {
      s = q, n.isPresenting === !0 && console.warn("THREE.WebXRManager: Cannot change framebuffer scale while presenting.");
    }, this.setReferenceSpaceType = function(q) {
      o = q, n.isPresenting === !0 && console.warn("THREE.WebXRManager: Cannot change reference space type while presenting.");
    }, this.getReferenceSpace = function() {
      return l || a;
    }, this.setReferenceSpace = function(q) {
      l = q;
    }, this.getBaseLayer = function() {
      return d !== null ? d : p;
    }, this.getBinding = function() {
      return f === null && E && (f = new XRWebGLBinding(r, e)), f;
    }, this.getFrame = function() {
      return v;
    }, this.getSession = function() {
      return r;
    }, this.setSession = async function(q) {
      if (r = q, r !== null) {
        if (T = t.getRenderTarget(), r.addEventListener("select", z), r.addEventListener("selectstart", z), r.addEventListener("selectend", z), r.addEventListener("squeeze", z), r.addEventListener("squeezestart", z), r.addEventListener("squeezeend", z), r.addEventListener("end", F), r.addEventListener("inputsourceschange", Q), b.xrCompatible !== !0 && await e.makeXRCompatible(), A = t.getPixelRatio(), t.getSize(x), E && "createProjectionLayer" in XRWebGLBinding.prototype) {
          let gt = null, Lt = null, at = null;
          b.depth && (at = b.stencil ? e.DEPTH24_STENCIL8 : e.DEPTH_COMPONENT24, gt = b.stencil ? Yr : qr, Lt = b.stencil ? Xr : Li);
          const dt = {
            colorFormat: e.RGBA8,
            depthFormat: at,
            scaleFactor: s
          };
          f = this.getBinding(), d = f.createProjectionLayer(dt), r.updateRenderState({ layers: [d] }), t.setPixelRatio(1), t.setSize(d.textureWidth, d.textureHeight, !1), y = new Di(
            d.textureWidth,
            d.textureHeight,
            {
              format: Mn,
              type: Vn,
              depthTexture: new Fl(d.textureWidth, d.textureHeight, Lt, void 0, void 0, void 0, void 0, void 0, void 0, gt),
              stencilBuffer: b.stencil,
              colorSpace: t.outputColorSpace,
              samples: b.antialias ? 4 : 0,
              resolveDepthBuffer: d.ignoreDepthValues === !1,
              resolveStencilBuffer: d.ignoreDepthValues === !1
            }
          );
        } else {
          const gt = {
            antialias: b.antialias,
            alpha: !0,
            depth: b.depth,
            stencil: b.stencil,
            framebufferScaleFactor: s
          };
          p = new XRWebGLLayer(r, e, gt), r.updateRenderState({ baseLayer: p }), t.setPixelRatio(1), t.setSize(p.framebufferWidth, p.framebufferHeight, !1), y = new Di(
            p.framebufferWidth,
            p.framebufferHeight,
            {
              format: Mn,
              type: Vn,
              colorSpace: t.outputColorSpace,
              stencilBuffer: b.stencil,
              resolveDepthBuffer: p.ignoreDepthValues === !1,
              resolveStencilBuffer: p.ignoreDepthValues === !1
            }
          );
        }
        y.isXRRenderTarget = !0, this.setFoveation(c), l = null, a = await r.requestReferenceSpace(o), ht.setContext(r), ht.start(), n.isPresenting = !0, n.dispatchEvent({ type: "sessionstart" });
      }
    }, this.getEnvironmentBlendMode = function() {
      if (r !== null)
        return r.environmentBlendMode;
    }, this.getDepthTexture = function() {
      return g.getDepthTexture();
    };
    function Q(q) {
      for (let et = 0; et < q.removed.length; et++) {
        const gt = q.removed[et], Lt = _.indexOf(gt);
        Lt >= 0 && (_[Lt] = null, h[Lt].disconnect(gt));
      }
      for (let et = 0; et < q.added.length; et++) {
        const gt = q.added[et];
        let Lt = _.indexOf(gt);
        if (Lt === -1) {
          for (let dt = 0; dt < h.length; dt++)
            if (dt >= _.length) {
              _.push(gt), Lt = dt;
              break;
            } else if (_[dt] === null) {
              _[dt] = gt, Lt = dt;
              break;
            }
          if (Lt === -1) break;
        }
        const at = h[Lt];
        at && at.connect(gt);
      }
    }
    const D = new V(), O = new V();
    function G(q, et, gt) {
      D.setFromMatrixPosition(et.matrixWorld), O.setFromMatrixPosition(gt.matrixWorld);
      const Lt = D.distanceTo(O), at = et.projectionMatrix.elements, dt = gt.projectionMatrix.elements, Rt = at[14] / (at[10] - 1), L = at[14] / (at[10] + 1), _t = (at[9] + 1) / at[5], ct = (at[9] - 1) / at[5], Et = (at[8] - 1) / at[0], xt = (dt[8] + 1) / dt[0], Dt = Rt * Et, mt = Rt * xt, Ft = Lt / (-Et + xt), Qt = Ft * -Et;
      if (et.matrixWorld.decompose(q.position, q.quaternion, q.scale), q.translateX(Qt), q.translateZ(Ft), q.matrixWorld.compose(q.position, q.quaternion, q.scale), q.matrixWorldInverse.copy(q.matrixWorld).invert(), at[10] === -1)
        q.projectionMatrix.copy(et.projectionMatrix), q.projectionMatrixInverse.copy(et.projectionMatrixInverse);
      else {
        const ne = Rt + Ft, I = L + Ft, w = Dt - Qt, X = mt + (Lt - Qt), st = _t * L / I * ne, ut = ct * L / I * ne;
        q.projectionMatrix.makePerspective(w, X, st, ut, ne, I), q.projectionMatrixInverse.copy(q.projectionMatrix).invert();
      }
    }
    function Z(q, et) {
      et === null ? q.matrixWorld.copy(q.matrix) : q.matrixWorld.multiplyMatrices(et.matrixWorld, q.matrix), q.matrixWorldInverse.copy(q.matrixWorld).invert();
    }
    this.updateCamera = function(q) {
      if (r === null) return;
      let et = q.near, gt = q.far;
      g.texture !== null && (g.depthNear > 0 && (et = g.depthNear), g.depthFar > 0 && (gt = g.depthFar)), P.near = M.near = S.near = et, P.far = M.far = S.far = gt, (N !== P.near || U !== P.far) && (r.updateRenderState({
        depthNear: P.near,
        depthFar: P.far
      }), N = P.near, U = P.far), P.layers.mask = q.layers.mask | 6, S.layers.mask = P.layers.mask & 3, M.layers.mask = P.layers.mask & 5;
      const Lt = q.parent, at = P.cameras;
      Z(P, Lt);
      for (let dt = 0; dt < at.length; dt++)
        Z(at[dt], Lt);
      at.length === 2 ? G(P, S, M) : P.projectionMatrix.copy(S.projectionMatrix), B(q, P, Lt);
    };
    function B(q, et, gt) {
      gt === null ? q.matrix.copy(et.matrixWorld) : (q.matrix.copy(gt.matrixWorld), q.matrix.invert(), q.matrix.multiply(et.matrixWorld)), q.matrix.decompose(q.position, q.quaternion, q.scale), q.updateMatrixWorld(!0), q.projectionMatrix.copy(et.projectionMatrix), q.projectionMatrixInverse.copy(et.projectionMatrixInverse), q.isPerspectiveCamera && (q.fov = wo * 2 * Math.atan(1 / q.projectionMatrix.elements[5]), q.zoom = 1);
    }
    this.getCamera = function() {
      return P;
    }, this.getFoveation = function() {
      if (!(d === null && p === null))
        return c;
    }, this.setFoveation = function(q) {
      c = q, d !== null && (d.fixedFoveation = q), p !== null && p.fixedFoveation !== void 0 && (p.fixedFoveation = q);
    }, this.hasDepthSensing = function() {
      return g.texture !== null;
    }, this.getDepthSensingMesh = function() {
      return g.getMesh(P);
    }, this.getCameraTexture = function(q) {
      return m[q];
    };
    let $ = null;
    function Y(q, et) {
      if (u = et.getViewerPose(l || a), v = et, u !== null) {
        const gt = u.views;
        p !== null && (t.setRenderTargetFramebuffer(y, p.framebuffer), t.setRenderTarget(y));
        let Lt = !1;
        gt.length !== P.cameras.length && (P.cameras.length = 0, Lt = !0);
        for (let L = 0; L < gt.length; L++) {
          const _t = gt[L];
          let ct = null;
          if (p !== null)
            ct = p.getViewport(_t);
          else {
            const xt = f.getViewSubImage(d, _t);
            ct = xt.viewport, L === 0 && (t.setRenderTargetTextures(
              y,
              xt.colorTexture,
              xt.depthStencilTexture
            ), t.setRenderTarget(y));
          }
          let Et = R[L];
          Et === void 0 && (Et = new rn(), Et.layers.enable(L), Et.viewport = new ve(), R[L] = Et), Et.matrix.fromArray(_t.transform.matrix), Et.matrix.decompose(Et.position, Et.quaternion, Et.scale), Et.projectionMatrix.fromArray(_t.projectionMatrix), Et.projectionMatrixInverse.copy(Et.projectionMatrix).invert(), Et.viewport.set(ct.x, ct.y, ct.width, ct.height), L === 0 && (P.matrix.copy(Et.matrix), P.matrix.decompose(P.position, P.quaternion, P.scale)), Lt === !0 && P.cameras.push(Et);
        }
        const at = r.enabledFeatures;
        if (at && at.includes("depth-sensing") && r.depthUsage == "gpu-optimized" && E) {
          f = n.getBinding();
          const L = f.getDepthInformation(gt[0]);
          L && L.isValid && L.texture && g.init(L, r.renderState);
        }
        if (at && at.includes("camera-access") && E) {
          t.state.unbindTexture(), f = n.getBinding();
          for (let L = 0; L < gt.length; L++) {
            const _t = gt[L].camera;
            if (_t) {
              let ct = m[_t];
              ct || (ct = new Ol(), m[_t] = ct);
              const Et = f.getCameraImage(_t);
              ct.sourceTexture = Et;
            }
          }
        }
      }
      for (let gt = 0; gt < h.length; gt++) {
        const Lt = _[gt], at = h[gt];
        Lt !== null && at !== void 0 && at.update(Lt, et, l || a);
      }
      $ && $(q, et), et.detectedPlanes && n.dispatchEvent({ type: "planesdetected", data: et }), v = null;
    }
    const ht = new kl();
    ht.setAnimationLoop(Y), this.setAnimationLoop = function(q) {
      $ = q;
    }, this.dispose = function() {
    };
  }
}
const Mi = /* @__PURE__ */ new Wn(), Gm = /* @__PURE__ */ new me();
function Vm(i, t) {
  function e(g, m) {
    g.matrixAutoUpdate === !0 && g.updateMatrix(), m.value.copy(g.matrix);
  }
  function n(g, m) {
    m.color.getRGB(g.fogColor.value, Ll(i)), m.isFog ? (g.fogNear.value = m.near, g.fogFar.value = m.far) : m.isFogExp2 && (g.fogDensity.value = m.density);
  }
  function r(g, m, b, T, y) {
    m.isMeshBasicMaterial || m.isMeshLambertMaterial ? s(g, m) : m.isMeshToonMaterial ? (s(g, m), f(g, m)) : m.isMeshPhongMaterial ? (s(g, m), u(g, m)) : m.isMeshStandardMaterial ? (s(g, m), d(g, m), m.isMeshPhysicalMaterial && p(g, m, y)) : m.isMeshMatcapMaterial ? (s(g, m), v(g, m)) : m.isMeshDepthMaterial ? s(g, m) : m.isMeshDistanceMaterial ? (s(g, m), E(g, m)) : m.isMeshNormalMaterial ? s(g, m) : m.isLineBasicMaterial ? (a(g, m), m.isLineDashedMaterial && o(g, m)) : m.isPointsMaterial ? c(g, m, b, T) : m.isSpriteMaterial ? l(g, m) : m.isShadowMaterial ? (g.color.value.copy(m.color), g.opacity.value = m.opacity) : m.isShaderMaterial && (m.uniformsNeedUpdate = !1);
  }
  function s(g, m) {
    g.opacity.value = m.opacity, m.color && g.diffuse.value.copy(m.color), m.emissive && g.emissive.value.copy(m.emissive).multiplyScalar(m.emissiveIntensity), m.map && (g.map.value = m.map, e(m.map, g.mapTransform)), m.alphaMap && (g.alphaMap.value = m.alphaMap, e(m.alphaMap, g.alphaMapTransform)), m.bumpMap && (g.bumpMap.value = m.bumpMap, e(m.bumpMap, g.bumpMapTransform), g.bumpScale.value = m.bumpScale, m.side === We && (g.bumpScale.value *= -1)), m.normalMap && (g.normalMap.value = m.normalMap, e(m.normalMap, g.normalMapTransform), g.normalScale.value.copy(m.normalScale), m.side === We && g.normalScale.value.negate()), m.displacementMap && (g.displacementMap.value = m.displacementMap, e(m.displacementMap, g.displacementMapTransform), g.displacementScale.value = m.displacementScale, g.displacementBias.value = m.displacementBias), m.emissiveMap && (g.emissiveMap.value = m.emissiveMap, e(m.emissiveMap, g.emissiveMapTransform)), m.specularMap && (g.specularMap.value = m.specularMap, e(m.specularMap, g.specularMapTransform)), m.alphaTest > 0 && (g.alphaTest.value = m.alphaTest);
    const b = t.get(m), T = b.envMap, y = b.envMapRotation;
    T && (g.envMap.value = T, Mi.copy(y), Mi.x *= -1, Mi.y *= -1, Mi.z *= -1, T.isCubeTexture && T.isRenderTargetTexture === !1 && (Mi.y *= -1, Mi.z *= -1), g.envMapRotation.value.setFromMatrix4(Gm.makeRotationFromEuler(Mi)), g.flipEnvMap.value = T.isCubeTexture && T.isRenderTargetTexture === !1 ? -1 : 1, g.reflectivity.value = m.reflectivity, g.ior.value = m.ior, g.refractionRatio.value = m.refractionRatio), m.lightMap && (g.lightMap.value = m.lightMap, g.lightMapIntensity.value = m.lightMapIntensity, e(m.lightMap, g.lightMapTransform)), m.aoMap && (g.aoMap.value = m.aoMap, g.aoMapIntensity.value = m.aoMapIntensity, e(m.aoMap, g.aoMapTransform));
  }
  function a(g, m) {
    g.diffuse.value.copy(m.color), g.opacity.value = m.opacity, m.map && (g.map.value = m.map, e(m.map, g.mapTransform));
  }
  function o(g, m) {
    g.dashSize.value = m.dashSize, g.totalSize.value = m.dashSize + m.gapSize, g.scale.value = m.scale;
  }
  function c(g, m, b, T) {
    g.diffuse.value.copy(m.color), g.opacity.value = m.opacity, g.size.value = m.size * b, g.scale.value = T * 0.5, m.map && (g.map.value = m.map, e(m.map, g.uvTransform)), m.alphaMap && (g.alphaMap.value = m.alphaMap, e(m.alphaMap, g.alphaMapTransform)), m.alphaTest > 0 && (g.alphaTest.value = m.alphaTest);
  }
  function l(g, m) {
    g.diffuse.value.copy(m.color), g.opacity.value = m.opacity, g.rotation.value = m.rotation, m.map && (g.map.value = m.map, e(m.map, g.mapTransform)), m.alphaMap && (g.alphaMap.value = m.alphaMap, e(m.alphaMap, g.alphaMapTransform)), m.alphaTest > 0 && (g.alphaTest.value = m.alphaTest);
  }
  function u(g, m) {
    g.specular.value.copy(m.specular), g.shininess.value = Math.max(m.shininess, 1e-4);
  }
  function f(g, m) {
    m.gradientMap && (g.gradientMap.value = m.gradientMap);
  }
  function d(g, m) {
    g.metalness.value = m.metalness, m.metalnessMap && (g.metalnessMap.value = m.metalnessMap, e(m.metalnessMap, g.metalnessMapTransform)), g.roughness.value = m.roughness, m.roughnessMap && (g.roughnessMap.value = m.roughnessMap, e(m.roughnessMap, g.roughnessMapTransform)), m.envMap && (g.envMapIntensity.value = m.envMapIntensity);
  }
  function p(g, m, b) {
    g.ior.value = m.ior, m.sheen > 0 && (g.sheenColor.value.copy(m.sheenColor).multiplyScalar(m.sheen), g.sheenRoughness.value = m.sheenRoughness, m.sheenColorMap && (g.sheenColorMap.value = m.sheenColorMap, e(m.sheenColorMap, g.sheenColorMapTransform)), m.sheenRoughnessMap && (g.sheenRoughnessMap.value = m.sheenRoughnessMap, e(m.sheenRoughnessMap, g.sheenRoughnessMapTransform))), m.clearcoat > 0 && (g.clearcoat.value = m.clearcoat, g.clearcoatRoughness.value = m.clearcoatRoughness, m.clearcoatMap && (g.clearcoatMap.value = m.clearcoatMap, e(m.clearcoatMap, g.clearcoatMapTransform)), m.clearcoatRoughnessMap && (g.clearcoatRoughnessMap.value = m.clearcoatRoughnessMap, e(m.clearcoatRoughnessMap, g.clearcoatRoughnessMapTransform)), m.clearcoatNormalMap && (g.clearcoatNormalMap.value = m.clearcoatNormalMap, e(m.clearcoatNormalMap, g.clearcoatNormalMapTransform), g.clearcoatNormalScale.value.copy(m.clearcoatNormalScale), m.side === We && g.clearcoatNormalScale.value.negate())), m.dispersion > 0 && (g.dispersion.value = m.dispersion), m.iridescence > 0 && (g.iridescence.value = m.iridescence, g.iridescenceIOR.value = m.iridescenceIOR, g.iridescenceThicknessMinimum.value = m.iridescenceThicknessRange[0], g.iridescenceThicknessMaximum.value = m.iridescenceThicknessRange[1], m.iridescenceMap && (g.iridescenceMap.value = m.iridescenceMap, e(m.iridescenceMap, g.iridescenceMapTransform)), m.iridescenceThicknessMap && (g.iridescenceThicknessMap.value = m.iridescenceThicknessMap, e(m.iridescenceThicknessMap, g.iridescenceThicknessMapTransform))), m.transmission > 0 && (g.transmission.value = m.transmission, g.transmissionSamplerMap.value = b.texture, g.transmissionSamplerSize.value.set(b.width, b.height), m.transmissionMap && (g.transmissionMap.value = m.transmissionMap, e(m.transmissionMap, g.transmissionMapTransform)), g.thickness.value = m.thickness, m.thicknessMap && (g.thicknessMap.value = m.thicknessMap, e(m.thicknessMap, g.thicknessMapTransform)), g.attenuationDistance.value = m.attenuationDistance, g.attenuationColor.value.copy(m.attenuationColor)), m.anisotropy > 0 && (g.anisotropyVector.value.set(m.anisotropy * Math.cos(m.anisotropyRotation), m.anisotropy * Math.sin(m.anisotropyRotation)), m.anisotropyMap && (g.anisotropyMap.value = m.anisotropyMap, e(m.anisotropyMap, g.anisotropyMapTransform))), g.specularIntensity.value = m.specularIntensity, g.specularColor.value.copy(m.specularColor), m.specularColorMap && (g.specularColorMap.value = m.specularColorMap, e(m.specularColorMap, g.specularColorMapTransform)), m.specularIntensityMap && (g.specularIntensityMap.value = m.specularIntensityMap, e(m.specularIntensityMap, g.specularIntensityMapTransform));
  }
  function v(g, m) {
    m.matcap && (g.matcap.value = m.matcap);
  }
  function E(g, m) {
    const b = t.get(m).light;
    g.referencePosition.value.setFromMatrixPosition(b.matrixWorld), g.nearDistance.value = b.shadow.camera.near, g.farDistance.value = b.shadow.camera.far;
  }
  return {
    refreshFogUniforms: n,
    refreshMaterialUniforms: r
  };
}
function Wm(i, t, e, n) {
  let r = {}, s = {}, a = [];
  const o = i.getParameter(i.MAX_UNIFORM_BUFFER_BINDINGS);
  function c(b, T) {
    const y = T.program;
    n.uniformBlockBinding(b, y);
  }
  function l(b, T) {
    let y = r[b.id];
    y === void 0 && (v(b), y = u(b), r[b.id] = y, b.addEventListener("dispose", g));
    const h = T.program;
    n.updateUBOMapping(b, h);
    const _ = t.render.frame;
    s[b.id] !== _ && (d(b), s[b.id] = _);
  }
  function u(b) {
    const T = f();
    b.__bindingPointIndex = T;
    const y = i.createBuffer(), h = b.__size, _ = b.usage;
    return i.bindBuffer(i.UNIFORM_BUFFER, y), i.bufferData(i.UNIFORM_BUFFER, h, _), i.bindBuffer(i.UNIFORM_BUFFER, null), i.bindBufferBase(i.UNIFORM_BUFFER, T, y), y;
  }
  function f() {
    for (let b = 0; b < o; b++)
      if (a.indexOf(b) === -1)
        return a.push(b), b;
    return console.error("THREE.WebGLRenderer: Maximum number of simultaneously usable uniforms groups reached."), 0;
  }
  function d(b) {
    const T = r[b.id], y = b.uniforms, h = b.__cache;
    i.bindBuffer(i.UNIFORM_BUFFER, T);
    for (let _ = 0, x = y.length; _ < x; _++) {
      const A = Array.isArray(y[_]) ? y[_] : [y[_]];
      for (let S = 0, M = A.length; S < M; S++) {
        const R = A[S];
        if (p(R, _, S, h) === !0) {
          const P = R.__offset, N = Array.isArray(R.value) ? R.value : [R.value];
          let U = 0;
          for (let z = 0; z < N.length; z++) {
            const F = N[z], Q = E(F);
            typeof F == "number" || typeof F == "boolean" ? (R.__data[0] = F, i.bufferSubData(i.UNIFORM_BUFFER, P + U, R.__data)) : F.isMatrix3 ? (R.__data[0] = F.elements[0], R.__data[1] = F.elements[1], R.__data[2] = F.elements[2], R.__data[3] = 0, R.__data[4] = F.elements[3], R.__data[5] = F.elements[4], R.__data[6] = F.elements[5], R.__data[7] = 0, R.__data[8] = F.elements[6], R.__data[9] = F.elements[7], R.__data[10] = F.elements[8], R.__data[11] = 0) : (F.toArray(R.__data, U), U += Q.storage / Float32Array.BYTES_PER_ELEMENT);
          }
          i.bufferSubData(i.UNIFORM_BUFFER, P, R.__data);
        }
      }
    }
    i.bindBuffer(i.UNIFORM_BUFFER, null);
  }
  function p(b, T, y, h) {
    const _ = b.value, x = T + "_" + y;
    if (h[x] === void 0)
      return typeof _ == "number" || typeof _ == "boolean" ? h[x] = _ : h[x] = _.clone(), !0;
    {
      const A = h[x];
      if (typeof _ == "number" || typeof _ == "boolean") {
        if (A !== _)
          return h[x] = _, !0;
      } else if (A.equals(_) === !1)
        return A.copy(_), !0;
    }
    return !1;
  }
  function v(b) {
    const T = b.uniforms;
    let y = 0;
    const h = 16;
    for (let x = 0, A = T.length; x < A; x++) {
      const S = Array.isArray(T[x]) ? T[x] : [T[x]];
      for (let M = 0, R = S.length; M < R; M++) {
        const P = S[M], N = Array.isArray(P.value) ? P.value : [P.value];
        for (let U = 0, z = N.length; U < z; U++) {
          const F = N[U], Q = E(F), D = y % h, O = D % Q.boundary, G = D + O;
          y += O, G !== 0 && h - G < Q.storage && (y += h - G), P.__data = new Float32Array(Q.storage / Float32Array.BYTES_PER_ELEMENT), P.__offset = y, y += Q.storage;
        }
      }
    }
    const _ = y % h;
    return _ > 0 && (y += h - _), b.__size = y, b.__cache = {}, this;
  }
  function E(b) {
    const T = {
      boundary: 0,
      // bytes
      storage: 0
      // bytes
    };
    return typeof b == "number" || typeof b == "boolean" ? (T.boundary = 4, T.storage = 4) : b.isVector2 ? (T.boundary = 8, T.storage = 8) : b.isVector3 || b.isColor ? (T.boundary = 16, T.storage = 12) : b.isVector4 ? (T.boundary = 16, T.storage = 16) : b.isMatrix3 ? (T.boundary = 48, T.storage = 48) : b.isMatrix4 ? (T.boundary = 64, T.storage = 64) : b.isTexture ? console.warn("THREE.WebGLRenderer: Texture samplers can not be part of an uniforms group.") : console.warn("THREE.WebGLRenderer: Unsupported uniform value type.", b), T;
  }
  function g(b) {
    const T = b.target;
    T.removeEventListener("dispose", g);
    const y = a.indexOf(T.__bindingPointIndex);
    a.splice(y, 1), i.deleteBuffer(r[T.id]), delete r[T.id], delete s[T.id];
  }
  function m() {
    for (const b in r)
      i.deleteBuffer(r[b]);
    a = [], r = {}, s = {};
  }
  return {
    bind: c,
    update: l,
    dispose: m
  };
}
class Xm {
  /**
   * Constructs a new WebGL renderer.
   *
   * @param {WebGLRenderer~Options} [parameters] - The configuration parameter.
   */
  constructor(t = {}) {
    const {
      canvas: e = lh(),
      context: n = null,
      depth: r = !0,
      stencil: s = !1,
      alpha: a = !1,
      antialias: o = !1,
      premultipliedAlpha: c = !0,
      preserveDrawingBuffer: l = !1,
      powerPreference: u = "default",
      failIfMajorPerformanceCaveat: f = !1,
      reversedDepthBuffer: d = !1
    } = t;
    this.isWebGLRenderer = !0;
    let p;
    if (n !== null) {
      if (typeof WebGLRenderingContext < "u" && n instanceof WebGLRenderingContext)
        throw new Error("THREE.WebGLRenderer: WebGL 1 is not supported since r163.");
      p = n.getContextAttributes().alpha;
    } else
      p = a;
    const v = new Uint32Array(4), E = new Int32Array(4);
    let g = null, m = null;
    const b = [], T = [];
    this.domElement = e, this.debug = {
      /**
       * Enables error checking and reporting when shader programs are being compiled.
       * @type {boolean}
       */
      checkShaderErrors: !0,
      /**
       * Callback for custom error reporting.
       * @type {?Function}
       */
      onShaderError: null
    }, this.autoClear = !0, this.autoClearColor = !0, this.autoClearDepth = !0, this.autoClearStencil = !0, this.sortObjects = !0, this.clippingPlanes = [], this.localClippingEnabled = !1, this.toneMapping = li, this.toneMappingExposure = 1, this.transmissionResolutionScale = 1;
    const y = this;
    let h = !1;
    this._outputColorSpace = He;
    let _ = 0, x = 0, A = null, S = -1, M = null;
    const R = new ve(), P = new ve();
    let N = null;
    const U = new ee(0);
    let z = 0, F = e.width, Q = e.height, D = 1, O = null, G = null;
    const Z = new ve(0, 0, F, Q), B = new ve(0, 0, F, Q);
    let $ = !1;
    const Y = new Ul();
    let ht = !1, q = !1;
    const et = new me(), gt = new V(), Lt = new ve(), at = { background: null, fog: null, environment: null, overrideMaterial: null, isScene: !0 };
    let dt = !1;
    function Rt() {
      return A === null ? D : 1;
    }
    let L = n;
    function _t(C, H) {
      return e.getContext(C, H);
    }
    try {
      const C = {
        alpha: !0,
        depth: r,
        stencil: s,
        antialias: o,
        premultipliedAlpha: c,
        preserveDrawingBuffer: l,
        powerPreference: u,
        failIfMajorPerformanceCaveat: f
      };
      if ("setAttribute" in e && e.setAttribute("data-engine", `three.js r${Fo}`), e.addEventListener("webglcontextlost", yt, !1), e.addEventListener("webglcontextrestored", It, !1), e.addEventListener("webglcontextcreationerror", ft, !1), L === null) {
        const H = "webgl2";
        if (L = _t(H, C), L === null)
          throw _t(H) ? new Error("Error creating WebGL context with your selected attributes.") : new Error("Error creating WebGL context.");
      }
    } catch (C) {
      throw console.error("THREE.WebGLRenderer: " + C.message), C;
    }
    let ct, Et, xt, Dt, mt, Ft, Qt, ne, I, w, X, st, ut, rt, Ot, nt, ot, St, tt, bt, kt, At, vt, Ht;
    function k() {
      ct = new e0(L), ct.init(), At = new Om(L, ct), Et = new $p(L, ct, t, At), xt = new Nm(L, ct), Et.reversedDepthBuffer && d && xt.buffers.depth.setReversed(!0), Dt = new r0(L), mt = new Sm(), Ft = new Fm(L, ct, xt, mt, Et, At, Dt), Qt = new Zp(y), ne = new t0(y), I = new uf(L), vt = new qp(L, I), w = new n0(L, I, Dt, vt), X = new a0(L, w, I, Dt), tt = new s0(L, Et, Ft), nt = new Kp(mt), st = new ym(y, Qt, ne, ct, Et, vt, nt), ut = new Vm(y, mt), rt = new bm(), Ot = new Pm(ct), St = new Xp(y, Qt, ne, xt, X, p, c), ot = new Im(y, X, Et), Ht = new Wm(L, Dt, Et, xt), bt = new Yp(L, ct, Dt), kt = new i0(L, ct, Dt), Dt.programs = st.programs, y.capabilities = Et, y.extensions = ct, y.properties = mt, y.renderLists = rt, y.shadowMap = ot, y.state = xt, y.info = Dt;
    }
    k();
    const Mt = new Hm(y, L);
    this.xr = Mt, this.getContext = function() {
      return L;
    }, this.getContextAttributes = function() {
      return L.getContextAttributes();
    }, this.forceContextLoss = function() {
      const C = ct.get("WEBGL_lose_context");
      C && C.loseContext();
    }, this.forceContextRestore = function() {
      const C = ct.get("WEBGL_lose_context");
      C && C.restoreContext();
    }, this.getPixelRatio = function() {
      return D;
    }, this.setPixelRatio = function(C) {
      C !== void 0 && (D = C, this.setSize(F, Q, !1));
    }, this.getSize = function(C) {
      return C.set(F, Q);
    }, this.setSize = function(C, H, j = !0) {
      if (Mt.isPresenting) {
        console.warn("THREE.WebGLRenderer: Can't change size while VR device is presenting.");
        return;
      }
      F = C, Q = H, e.width = Math.floor(C * D), e.height = Math.floor(H * D), j === !0 && (e.style.width = C + "px", e.style.height = H + "px"), this.setViewport(0, 0, C, H);
    }, this.getDrawingBufferSize = function(C) {
      return C.set(F * D, Q * D).floor();
    }, this.setDrawingBufferSize = function(C, H, j) {
      F = C, Q = H, D = j, e.width = Math.floor(C * j), e.height = Math.floor(H * j), this.setViewport(0, 0, C, H);
    }, this.getCurrentViewport = function(C) {
      return C.copy(R);
    }, this.getViewport = function(C) {
      return C.copy(Z);
    }, this.setViewport = function(C, H, j, J) {
      C.isVector4 ? Z.set(C.x, C.y, C.z, C.w) : Z.set(C, H, j, J), xt.viewport(R.copy(Z).multiplyScalar(D).round());
    }, this.getScissor = function(C) {
      return C.copy(B);
    }, this.setScissor = function(C, H, j, J) {
      C.isVector4 ? B.set(C.x, C.y, C.z, C.w) : B.set(C, H, j, J), xt.scissor(P.copy(B).multiplyScalar(D).round());
    }, this.getScissorTest = function() {
      return $;
    }, this.setScissorTest = function(C) {
      xt.setScissorTest($ = C);
    }, this.setOpaqueSort = function(C) {
      O = C;
    }, this.setTransparentSort = function(C) {
      G = C;
    }, this.getClearColor = function(C) {
      return C.copy(St.getClearColor());
    }, this.setClearColor = function() {
      St.setClearColor(...arguments);
    }, this.getClearAlpha = function() {
      return St.getClearAlpha();
    }, this.setClearAlpha = function() {
      St.setClearAlpha(...arguments);
    }, this.clear = function(C = !0, H = !0, j = !0) {
      let J = 0;
      if (C) {
        let W = !1;
        if (A !== null) {
          const lt = A.texture.format;
          W = lt === Vo || lt === Go || lt === Ho;
        }
        if (W) {
          const lt = A.texture.type, wt = lt === Vn || lt === Li || lt === Wr || lt === Xr || lt === Bo || lt === zo, Ut = St.getClearColor(), Pt = St.getClearAlpha(), Gt = Ut.r, Wt = Ut.g, Vt = Ut.b;
          wt ? (v[0] = Gt, v[1] = Wt, v[2] = Vt, v[3] = Pt, L.clearBufferuiv(L.COLOR, 0, v)) : (E[0] = Gt, E[1] = Wt, E[2] = Vt, E[3] = Pt, L.clearBufferiv(L.COLOR, 0, E));
        } else
          J |= L.COLOR_BUFFER_BIT;
      }
      H && (J |= L.DEPTH_BUFFER_BIT), j && (J |= L.STENCIL_BUFFER_BIT, this.state.buffers.stencil.setMask(4294967295)), L.clear(J);
    }, this.clearColor = function() {
      this.clear(!0, !1, !1);
    }, this.clearDepth = function() {
      this.clear(!1, !0, !1);
    }, this.clearStencil = function() {
      this.clear(!1, !1, !0);
    }, this.dispose = function() {
      e.removeEventListener("webglcontextlost", yt, !1), e.removeEventListener("webglcontextrestored", It, !1), e.removeEventListener("webglcontextcreationerror", ft, !1), St.dispose(), rt.dispose(), Ot.dispose(), mt.dispose(), Qt.dispose(), ne.dispose(), X.dispose(), vt.dispose(), Ht.dispose(), st.dispose(), Mt.dispose(), Mt.removeEventListener("sessionstart", se), Mt.removeEventListener("sessionend", Oe), xe.stop();
    };
    function yt(C) {
      C.preventDefault(), console.log("THREE.WebGLRenderer: Context Lost."), h = !0;
    }
    function It() {
      console.log("THREE.WebGLRenderer: Context Restored."), h = !1;
      const C = Dt.autoReset, H = ot.enabled, j = ot.autoUpdate, J = ot.needsUpdate, W = ot.type;
      k(), Dt.autoReset = C, ot.enabled = H, ot.autoUpdate = j, ot.needsUpdate = J, ot.type = W;
    }
    function ft(C) {
      console.error("THREE.WebGLRenderer: A WebGL context could not be created. Reason: ", C.statusMessage);
    }
    function it(C) {
      const H = C.target;
      H.removeEventListener("dispose", it), Tt(H);
    }
    function Tt(C) {
      zt(C), mt.remove(C);
    }
    function zt(C) {
      const H = mt.get(C).programs;
      H !== void 0 && (H.forEach(function(j) {
        st.releaseProgram(j);
      }), C.isShaderMaterial && st.releaseShaderCache(C));
    }
    this.renderBufferDirect = function(C, H, j, J, W, lt) {
      H === null && (H = at);
      const wt = W.isMesh && W.matrixWorld.determinant() < 0, Ut = zi(C, H, j, J, W);
      xt.setMaterial(J, wt);
      let Pt = j.index, Gt = 1;
      if (J.wireframe === !0) {
        if (Pt = w.getWireframeAttribute(j), Pt === void 0) return;
        Gt = 2;
      }
      const Wt = j.drawRange, Vt = j.attributes.position;
      let jt = Wt.start * Gt, oe = (Wt.start + Wt.count) * Gt;
      lt !== null && (jt = Math.max(jt, lt.start * Gt), oe = Math.min(oe, (lt.start + lt.count) * Gt)), Pt !== null ? (jt = Math.max(jt, 0), oe = Math.min(oe, Pt.count)) : Vt != null && (jt = Math.max(jt, 0), oe = Math.min(oe, Vt.count));
      const ge = oe - jt;
      if (ge < 0 || ge === 1 / 0) return;
      vt.setup(W, J, Ut, j, Pt);
      let he, le = bt;
      if (Pt !== null && (he = I.get(Pt), le = kt, le.setIndex(he)), W.isMesh)
        J.wireframe === !0 ? (xt.setLineWidth(J.wireframeLinewidth * Rt()), le.setMode(L.LINES)) : le.setMode(L.TRIANGLES);
      else if (W.isLine) {
        let qt = J.linewidth;
        qt === void 0 && (qt = 1), xt.setLineWidth(qt * Rt()), W.isLineSegments ? le.setMode(L.LINES) : W.isLineLoop ? le.setMode(L.LINE_LOOP) : le.setMode(L.LINE_STRIP);
      } else W.isPoints ? le.setMode(L.POINTS) : W.isSprite && le.setMode(L.TRIANGLES);
      if (W.isBatchedMesh)
        if (W._multiDrawInstances !== null)
          $r("THREE.WebGLRenderer: renderMultiDrawInstances has been deprecated and will be removed in r184. Append to renderMultiDraw arguments and use indirection."), le.renderMultiDrawInstances(W._multiDrawStarts, W._multiDrawCounts, W._multiDrawCount, W._multiDrawInstances);
        else if (ct.get("WEBGL_multi_draw"))
          le.renderMultiDraw(W._multiDrawStarts, W._multiDrawCounts, W._multiDrawCount);
        else {
          const qt = W._multiDrawStarts, fe = W._multiDrawCounts, ie = W._multiDrawCount, qe = Pt ? I.get(Pt).bytesPerElement : 1, ki = mt.get(J).currentProgram.getUniforms();
          for (let Ye = 0; Ye < ie; Ye++)
            ki.setValue(L, "_gl_DrawID", Ye), le.render(qt[Ye] / qe, fe[Ye]);
        }
      else if (W.isInstancedMesh)
        le.renderInstances(jt, ge, W.count);
      else if (j.isInstancedBufferGeometry) {
        const qt = j._maxInstanceCount !== void 0 ? j._maxInstanceCount : 1 / 0, fe = Math.min(j.instanceCount, qt);
        le.renderInstances(jt, ge, fe);
      } else
        le.render(jt, ge);
    };
    function Kt(C, H, j) {
      C.transparent === !0 && C.side === zn && C.forceSinglePass === !1 ? (C.side = We, C.needsUpdate = !0, ln(C, H, j), C.side = ui, C.needsUpdate = !0, ln(C, H, j), C.side = zn) : ln(C, H, j);
    }
    this.compile = function(C, H, j = null) {
      j === null && (j = C), m = Ot.get(j), m.init(H), T.push(m), j.traverseVisible(function(W) {
        W.isLight && W.layers.test(H.layers) && (m.pushLight(W), W.castShadow && m.pushShadow(W));
      }), C !== j && C.traverseVisible(function(W) {
        W.isLight && W.layers.test(H.layers) && (m.pushLight(W), W.castShadow && m.pushShadow(W));
      }), m.setupLights();
      const J = /* @__PURE__ */ new Set();
      return C.traverse(function(W) {
        if (!(W.isMesh || W.isPoints || W.isLine || W.isSprite))
          return;
        const lt = W.material;
        if (lt)
          if (Array.isArray(lt))
            for (let wt = 0; wt < lt.length; wt++) {
              const Ut = lt[wt];
              Kt(Ut, j, W), J.add(Ut);
            }
          else
            Kt(lt, j, W), J.add(lt);
      }), m = T.pop(), J;
    }, this.compileAsync = function(C, H, j = null) {
      const J = this.compile(C, H, j);
      return new Promise((W) => {
        function lt() {
          if (J.forEach(function(wt) {
            mt.get(wt).currentProgram.isReady() && J.delete(wt);
          }), J.size === 0) {
            W(C);
            return;
          }
          setTimeout(lt, 10);
        }
        ct.get("KHR_parallel_shader_compile") !== null ? lt() : setTimeout(lt, 10);
      });
    };
    let $t = null;
    function ue(C) {
      $t && $t(C);
    }
    function se() {
      xe.stop();
    }
    function Oe() {
      xe.start();
    }
    const xe = new kl();
    xe.setAnimationLoop(ue), typeof self < "u" && xe.setContext(self), this.setAnimationLoop = function(C) {
      $t = C, Mt.setAnimationLoop(C), C === null ? xe.stop() : xe.start();
    }, Mt.addEventListener("sessionstart", se), Mt.addEventListener("sessionend", Oe), this.render = function(C, H) {
      if (H !== void 0 && H.isCamera !== !0) {
        console.error("THREE.WebGLRenderer.render: camera is not an instance of THREE.Camera.");
        return;
      }
      if (h === !0) return;
      if (C.matrixWorldAutoUpdate === !0 && C.updateMatrixWorld(), H.parent === null && H.matrixWorldAutoUpdate === !0 && H.updateMatrixWorld(), Mt.enabled === !0 && Mt.isPresenting === !0 && (Mt.cameraAutoUpdate === !0 && Mt.updateCamera(H), H = Mt.getCamera()), C.isScene === !0 && C.onBeforeRender(y, C, H, A), m = Ot.get(C, T.length), m.init(H), T.push(m), et.multiplyMatrices(H.projectionMatrix, H.matrixWorldInverse), Y.setFromProjectionMatrix(et, An, H.reversedDepth), q = this.localClippingEnabled, ht = nt.init(this.clippingPlanes, q), g = rt.get(C, b.length), g.init(), b.push(g), Mt.enabled === !0 && Mt.isPresenting === !0) {
        const lt = y.xr.getDepthSensingMesh();
        lt !== null && Rn(lt, H, -1 / 0, y.sortObjects);
      }
      Rn(C, H, 0, y.sortObjects), g.finish(), y.sortObjects === !0 && g.sort(O, G), dt = Mt.enabled === !1 || Mt.isPresenting === !1 || Mt.hasDepthSensing() === !1, dt && St.addToRenderList(g, C), this.info.render.frame++, ht === !0 && nt.beginShadows();
      const j = m.state.shadowsArray;
      ot.render(j, C, H), ht === !0 && nt.endShadows(), this.info.autoReset === !0 && this.info.reset();
      const J = g.opaque, W = g.transmissive;
      if (m.setupLights(), H.isArrayCamera) {
        const lt = H.cameras;
        if (W.length > 0)
          for (let wt = 0, Ut = lt.length; wt < Ut; wt++) {
            const Pt = lt[wt];
            Te(J, W, C, Pt);
          }
        dt && St.render(C);
        for (let wt = 0, Ut = lt.length; wt < Ut; wt++) {
          const Pt = lt[wt];
          Je(g, C, Pt, Pt.viewport);
        }
      } else
        W.length > 0 && Te(J, W, C, H), dt && St.render(C), Je(g, C, H);
      A !== null && x === 0 && (Ft.updateMultisampleRenderTarget(A), Ft.updateRenderTargetMipmap(A)), C.isScene === !0 && C.onAfterRender(y, C, H), vt.resetDefaultState(), S = -1, M = null, T.pop(), T.length > 0 ? (m = T[T.length - 1], ht === !0 && nt.setGlobalState(y.clippingPlanes, m.state.camera)) : m = null, b.pop(), b.length > 0 ? g = b[b.length - 1] : g = null;
    };
    function Rn(C, H, j, J) {
      if (C.visible === !1) return;
      if (C.layers.test(H.layers)) {
        if (C.isGroup)
          j = C.renderOrder;
        else if (C.isLOD)
          C.autoUpdate === !0 && C.update(H);
        else if (C.isLight)
          m.pushLight(C), C.castShadow && m.pushShadow(C);
        else if (C.isSprite) {
          if (!C.frustumCulled || Y.intersectsSprite(C)) {
            J && Lt.setFromMatrixPosition(C.matrixWorld).applyMatrix4(et);
            const wt = X.update(C), Ut = C.material;
            Ut.visible && g.push(C, wt, Ut, j, Lt.z, null);
          }
        } else if ((C.isMesh || C.isLine || C.isPoints) && (!C.frustumCulled || Y.intersectsObject(C))) {
          const wt = X.update(C), Ut = C.material;
          if (J && (C.boundingSphere !== void 0 ? (C.boundingSphere === null && C.computeBoundingSphere(), Lt.copy(C.boundingSphere.center)) : (wt.boundingSphere === null && wt.computeBoundingSphere(), Lt.copy(wt.boundingSphere.center)), Lt.applyMatrix4(C.matrixWorld).applyMatrix4(et)), Array.isArray(Ut)) {
            const Pt = wt.groups;
            for (let Gt = 0, Wt = Pt.length; Gt < Wt; Gt++) {
              const Vt = Pt[Gt], jt = Ut[Vt.materialIndex];
              jt && jt.visible && g.push(C, wt, jt, j, Lt.z, Vt);
            }
          } else Ut.visible && g.push(C, wt, Ut, j, Lt.z, null);
        }
      }
      const lt = C.children;
      for (let wt = 0, Ut = lt.length; wt < Ut; wt++)
        Rn(lt[wt], H, j, J);
    }
    function Je(C, H, j, J) {
      const W = C.opaque, lt = C.transmissive, wt = C.transparent;
      m.setupLightsView(j), ht === !0 && nt.setGlobalState(y.clippingPlanes, j), J && xt.viewport(R.copy(J)), W.length > 0 && Qe(W, H, j), lt.length > 0 && Qe(lt, H, j), wt.length > 0 && Qe(wt, H, j), xt.buffers.depth.setTest(!0), xt.buffers.depth.setMask(!0), xt.buffers.color.setMask(!0), xt.setPolygonOffset(!1);
    }
    function Te(C, H, j, J) {
      if ((j.isScene === !0 ? j.overrideMaterial : null) !== null)
        return;
      m.state.transmissionRenderTarget[J.id] === void 0 && (m.state.transmissionRenderTarget[J.id] = new Di(1, 1, {
        generateMipmaps: !0,
        type: ct.has("EXT_color_buffer_half_float") || ct.has("EXT_color_buffer_float") ? es : Vn,
        minFilter: Ri,
        samples: 4,
        stencilBuffer: s,
        resolveDepthBuffer: !1,
        resolveStencilBuffer: !1,
        colorSpace: re.workingColorSpace
      }));
      const lt = m.state.transmissionRenderTarget[J.id], wt = J.viewport || R;
      lt.setSize(wt.z * y.transmissionResolutionScale, wt.w * y.transmissionResolutionScale);
      const Ut = y.getRenderTarget(), Pt = y.getActiveCubeFace(), Gt = y.getActiveMipmapLevel();
      y.setRenderTarget(lt), y.getClearColor(U), z = y.getClearAlpha(), z < 1 && y.setClearColor(16777215, 0.5), y.clear(), dt && St.render(j);
      const Wt = y.toneMapping;
      y.toneMapping = li;
      const Vt = J.viewport;
      if (J.viewport !== void 0 && (J.viewport = void 0), m.setupLightsView(J), ht === !0 && nt.setGlobalState(y.clippingPlanes, J), Qe(C, j, J), Ft.updateMultisampleRenderTarget(lt), Ft.updateRenderTargetMipmap(lt), ct.has("WEBGL_multisampled_render_to_texture") === !1) {
        let jt = !1;
        for (let oe = 0, ge = H.length; oe < ge; oe++) {
          const he = H[oe], le = he.object, qt = he.geometry, fe = he.material, ie = he.group;
          if (fe.side === zn && le.layers.test(J.layers)) {
            const qe = fe.side;
            fe.side = We, fe.needsUpdate = !0, Yn(le, j, J, qt, fe, ie), fe.side = qe, fe.needsUpdate = !0, jt = !0;
          }
        }
        jt === !0 && (Ft.updateMultisampleRenderTarget(lt), Ft.updateRenderTargetMipmap(lt));
      }
      y.setRenderTarget(Ut, Pt, Gt), y.setClearColor(U, z), Vt !== void 0 && (J.viewport = Vt), y.toneMapping = Wt;
    }
    function Qe(C, H, j) {
      const J = H.isScene === !0 ? H.overrideMaterial : null;
      for (let W = 0, lt = C.length; W < lt; W++) {
        const wt = C[W], Ut = wt.object, Pt = wt.geometry, Gt = wt.group;
        let Wt = wt.material;
        Wt.allowOverride === !0 && J !== null && (Wt = J), Ut.layers.test(j.layers) && Yn(Ut, H, j, Pt, Wt, Gt);
      }
    }
    function Yn(C, H, j, J, W, lt) {
      C.onBeforeRender(y, H, j, J, W, lt), C.modelViewMatrix.multiplyMatrices(j.matrixWorldInverse, C.matrixWorld), C.normalMatrix.getNormalMatrix(C.modelViewMatrix), W.onBeforeRender(y, H, j, J, C, lt), W.transparent === !0 && W.side === zn && W.forceSinglePass === !1 ? (W.side = We, W.needsUpdate = !0, y.renderBufferDirect(j, H, J, W, C, lt), W.side = ui, W.needsUpdate = !0, y.renderBufferDirect(j, H, J, W, C, lt), W.side = zn) : y.renderBufferDirect(j, H, J, W, C, lt), C.onAfterRender(y, H, j, J, W, lt);
    }
    function ln(C, H, j) {
      H.isScene !== !0 && (H = at);
      const J = mt.get(C), W = m.state.lights, lt = m.state.shadowsArray, wt = W.state.version, Ut = st.getParameters(C, W.state, lt, H, j), Pt = st.getProgramCacheKey(Ut);
      let Gt = J.programs;
      J.environment = C.isMeshStandardMaterial ? H.environment : null, J.fog = H.fog, J.envMap = (C.isMeshStandardMaterial ? ne : Qt).get(C.envMap || J.environment), J.envMapRotation = J.environment !== null && C.envMap === null ? H.environmentRotation : C.envMapRotation, Gt === void 0 && (C.addEventListener("dispose", it), Gt = /* @__PURE__ */ new Map(), J.programs = Gt);
      let Wt = Gt.get(Pt);
      if (Wt !== void 0) {
        if (J.currentProgram === Wt && J.lightsStateVersion === wt)
          return Bi(C, Ut), Wt;
      } else
        Ut.uniforms = st.getUniforms(C), C.onBeforeCompile(Ut, y), Wt = st.acquireProgram(Ut, Pt), Gt.set(Pt, Wt), J.uniforms = Ut.uniforms;
      const Vt = J.uniforms;
      return (!C.isShaderMaterial && !C.isRawShaderMaterial || C.clipping === !0) && (Vt.clippingPlanes = nt.uniform), Bi(C, Ut), J.needsLights = Nt(C), J.lightsStateVersion = wt, J.needsLights && (Vt.ambientLightColor.value = W.state.ambient, Vt.lightProbe.value = W.state.probe, Vt.directionalLights.value = W.state.directional, Vt.directionalLightShadows.value = W.state.directionalShadow, Vt.spotLights.value = W.state.spot, Vt.spotLightShadows.value = W.state.spotShadow, Vt.rectAreaLights.value = W.state.rectArea, Vt.ltc_1.value = W.state.rectAreaLTC1, Vt.ltc_2.value = W.state.rectAreaLTC2, Vt.pointLights.value = W.state.point, Vt.pointLightShadows.value = W.state.pointShadow, Vt.hemisphereLights.value = W.state.hemi, Vt.directionalShadowMap.value = W.state.directionalShadowMap, Vt.directionalShadowMatrix.value = W.state.directionalShadowMatrix, Vt.spotShadowMap.value = W.state.spotShadowMap, Vt.spotLightMatrix.value = W.state.spotLightMatrix, Vt.spotLightMap.value = W.state.spotLightMap, Vt.pointShadowMap.value = W.state.pointShadowMap, Vt.pointShadowMatrix.value = W.state.pointShadowMatrix), J.currentProgram = Wt, J.uniformsList = null, Wt;
    }
    function br(C) {
      if (C.uniformsList === null) {
        const H = C.currentProgram.getUniforms();
        C.uniformsList = Fs.seqWithValue(H.seq, C.uniforms);
      }
      return C.uniformsList;
    }
    function Bi(C, H) {
      const j = mt.get(C);
      j.outputColorSpace = H.outputColorSpace, j.batching = H.batching, j.batchingColor = H.batchingColor, j.instancing = H.instancing, j.instancingColor = H.instancingColor, j.instancingMorph = H.instancingMorph, j.skinning = H.skinning, j.morphTargets = H.morphTargets, j.morphNormals = H.morphNormals, j.morphColors = H.morphColors, j.morphTargetsCount = H.morphTargetsCount, j.numClippingPlanes = H.numClippingPlanes, j.numIntersection = H.numClipIntersection, j.vertexAlphas = H.vertexAlphas, j.vertexTangents = H.vertexTangents, j.toneMapping = H.toneMapping;
    }
    function zi(C, H, j, J, W) {
      H.isScene !== !0 && (H = at), Ft.resetTextureUnits();
      const lt = H.fog, wt = J.isMeshStandardMaterial ? H.environment : null, Ut = A === null ? y.outputColorSpace : A.isXRRenderTarget === !0 ? A.texture.colorSpace : dr, Pt = (J.isMeshStandardMaterial ? ne : Qt).get(J.envMap || wt), Gt = J.vertexColors === !0 && !!j.attributes.color && j.attributes.color.itemSize === 4, Wt = !!j.attributes.tangent && (!!J.normalMap || J.anisotropy > 0), Vt = !!j.morphAttributes.position, jt = !!j.morphAttributes.normal, oe = !!j.morphAttributes.color;
      let ge = li;
      J.toneMapped && (A === null || A.isXRRenderTarget === !0) && (ge = y.toneMapping);
      const he = j.morphAttributes.position || j.morphAttributes.normal || j.morphAttributes.color, le = he !== void 0 ? he.length : 0, qt = mt.get(J), fe = m.state.lights;
      if (ht === !0 && (q === !0 || C !== M)) {
        const Ne = C === M && J.id === S;
        nt.setState(J, C, Ne);
      }
      let ie = !1;
      J.version === qt.__version ? (qt.needsLights && qt.lightsStateVersion !== fe.state.version || qt.outputColorSpace !== Ut || W.isBatchedMesh && qt.batching === !1 || !W.isBatchedMesh && qt.batching === !0 || W.isBatchedMesh && qt.batchingColor === !0 && W.colorTexture === null || W.isBatchedMesh && qt.batchingColor === !1 && W.colorTexture !== null || W.isInstancedMesh && qt.instancing === !1 || !W.isInstancedMesh && qt.instancing === !0 || W.isSkinnedMesh && qt.skinning === !1 || !W.isSkinnedMesh && qt.skinning === !0 || W.isInstancedMesh && qt.instancingColor === !0 && W.instanceColor === null || W.isInstancedMesh && qt.instancingColor === !1 && W.instanceColor !== null || W.isInstancedMesh && qt.instancingMorph === !0 && W.morphTexture === null || W.isInstancedMesh && qt.instancingMorph === !1 && W.morphTexture !== null || qt.envMap !== Pt || J.fog === !0 && qt.fog !== lt || qt.numClippingPlanes !== void 0 && (qt.numClippingPlanes !== nt.numPlanes || qt.numIntersection !== nt.numIntersection) || qt.vertexAlphas !== Gt || qt.vertexTangents !== Wt || qt.morphTargets !== Vt || qt.morphNormals !== jt || qt.morphColors !== oe || qt.toneMapping !== ge || qt.morphTargetsCount !== le) && (ie = !0) : (ie = !0, qt.__version = J.version);
      let qe = qt.currentProgram;
      ie === !0 && (qe = ln(J, H, W));
      let ki = !1, Ye = !1, Ar = !1;
      const de = qe.getUniforms(), je = qt.uniforms;
      if (xt.useProgram(qe.program) && (ki = !0, Ye = !0, Ar = !0), J.id !== S && (S = J.id, Ye = !0), ki || M !== C) {
        xt.buffers.depth.getReversed() && C.reversedDepth !== !0 && (C._reversedDepth = !0, C.updateProjectionMatrix()), de.setValue(L, "projectionMatrix", C.projectionMatrix), de.setValue(L, "viewMatrix", C.matrixWorldInverse);
        const Be = de.map.cameraPosition;
        Be !== void 0 && Be.setValue(L, gt.setFromMatrixPosition(C.matrixWorld)), Et.logarithmicDepthBuffer && de.setValue(
          L,
          "logDepthBufFC",
          2 / (Math.log(C.far + 1) / Math.LN2)
        ), (J.isMeshPhongMaterial || J.isMeshToonMaterial || J.isMeshLambertMaterial || J.isMeshBasicMaterial || J.isMeshStandardMaterial || J.isShaderMaterial) && de.setValue(L, "isOrthographic", C.isOrthographicCamera === !0), M !== C && (M = C, Ye = !0, Ar = !0);
      }
      if (W.isSkinnedMesh) {
        de.setOptional(L, W, "bindMatrix"), de.setOptional(L, W, "bindMatrixInverse");
        const Ne = W.skeleton;
        Ne && (Ne.boneTexture === null && Ne.computeBoneTexture(), de.setValue(L, "boneTexture", Ne.boneTexture, Ft));
      }
      W.isBatchedMesh && (de.setOptional(L, W, "batchingTexture"), de.setValue(L, "batchingTexture", W._matricesTexture, Ft), de.setOptional(L, W, "batchingIdTexture"), de.setValue(L, "batchingIdTexture", W._indirectTexture, Ft), de.setOptional(L, W, "batchingColorTexture"), W._colorsTexture !== null && de.setValue(L, "batchingColorTexture", W._colorsTexture, Ft));
      const tn = j.morphAttributes;
      if ((tn.position !== void 0 || tn.normal !== void 0 || tn.color !== void 0) && tt.update(W, j, qe), (Ye || qt.receiveShadow !== W.receiveShadow) && (qt.receiveShadow = W.receiveShadow, de.setValue(L, "receiveShadow", W.receiveShadow)), J.isMeshGouraudMaterial && J.envMap !== null && (je.envMap.value = Pt, je.flipEnvMap.value = Pt.isCubeTexture && Pt.isRenderTargetTexture === !1 ? -1 : 1), J.isMeshStandardMaterial && J.envMap === null && H.environment !== null && (je.envMapIntensity.value = H.environmentIntensity), Ye && (de.setValue(L, "toneMappingExposure", y.toneMappingExposure), qt.needsLights && Tr(je, Ar), lt && J.fog === !0 && ut.refreshFogUniforms(je, lt), ut.refreshMaterialUniforms(je, J, D, Q, m.state.transmissionRenderTarget[C.id]), Fs.upload(L, br(qt), je, Ft)), J.isShaderMaterial && J.uniformsNeedUpdate === !0 && (Fs.upload(L, br(qt), je, Ft), J.uniformsNeedUpdate = !1), J.isSpriteMaterial && de.setValue(L, "center", W.center), de.setValue(L, "modelViewMatrix", W.modelViewMatrix), de.setValue(L, "normalMatrix", W.normalMatrix), de.setValue(L, "modelMatrix", W.matrixWorld), J.isShaderMaterial || J.isRawShaderMaterial) {
        const Ne = J.uniformsGroups;
        for (let Be = 0, ta = Ne.length; Be < ta; Be++) {
          const di = Ne[Be];
          Ht.update(di, qe), Ht.bind(di, qe);
        }
      }
      return qe;
    }
    function Tr(C, H) {
      C.ambientLightColor.needsUpdate = H, C.lightProbe.needsUpdate = H, C.directionalLights.needsUpdate = H, C.directionalLightShadows.needsUpdate = H, C.pointLights.needsUpdate = H, C.pointLightShadows.needsUpdate = H, C.spotLights.needsUpdate = H, C.spotLightShadows.needsUpdate = H, C.rectAreaLights.needsUpdate = H, C.hemisphereLights.needsUpdate = H;
    }
    function Nt(C) {
      return C.isMeshLambertMaterial || C.isMeshToonMaterial || C.isMeshPhongMaterial || C.isMeshStandardMaterial || C.isShadowMaterial || C.isShaderMaterial && C.lights === !0;
    }
    this.getActiveCubeFace = function() {
      return _;
    }, this.getActiveMipmapLevel = function() {
      return x;
    }, this.getRenderTarget = function() {
      return A;
    }, this.setRenderTargetTextures = function(C, H, j) {
      const J = mt.get(C);
      J.__autoAllocateDepthBuffer = C.resolveDepthBuffer === !1, J.__autoAllocateDepthBuffer === !1 && (J.__useRenderToTexture = !1), mt.get(C.texture).__webglTexture = H, mt.get(C.depthTexture).__webglTexture = J.__autoAllocateDepthBuffer ? void 0 : j, J.__hasExternalTextures = !0;
    }, this.setRenderTargetFramebuffer = function(C, H) {
      const j = mt.get(C);
      j.__webglFramebuffer = H, j.__useDefaultFramebuffer = H === void 0;
    };
    const Xt = L.createFramebuffer();
    this.setRenderTarget = function(C, H = 0, j = 0) {
      A = C, _ = H, x = j;
      let J = !0, W = null, lt = !1, wt = !1;
      if (C) {
        const Pt = mt.get(C);
        if (Pt.__useDefaultFramebuffer !== void 0)
          xt.bindFramebuffer(L.FRAMEBUFFER, null), J = !1;
        else if (Pt.__webglFramebuffer === void 0)
          Ft.setupRenderTarget(C);
        else if (Pt.__hasExternalTextures)
          Ft.rebindTextures(C, mt.get(C.texture).__webglTexture, mt.get(C.depthTexture).__webglTexture);
        else if (C.depthBuffer) {
          const Vt = C.depthTexture;
          if (Pt.__boundDepthTexture !== Vt) {
            if (Vt !== null && mt.has(Vt) && (C.width !== Vt.image.width || C.height !== Vt.image.height))
              throw new Error("WebGLRenderTarget: Attached DepthTexture is initialized to the incorrect size.");
            Ft.setupDepthRenderbuffer(C);
          }
        }
        const Gt = C.texture;
        (Gt.isData3DTexture || Gt.isDataArrayTexture || Gt.isCompressedArrayTexture) && (wt = !0);
        const Wt = mt.get(C).__webglFramebuffer;
        C.isWebGLCubeRenderTarget ? (Array.isArray(Wt[H]) ? W = Wt[H][j] : W = Wt[H], lt = !0) : C.samples > 0 && Ft.useMultisampledRTT(C) === !1 ? W = mt.get(C).__webglMultisampledFramebuffer : Array.isArray(Wt) ? W = Wt[j] : W = Wt, R.copy(C.viewport), P.copy(C.scissor), N = C.scissorTest;
      } else
        R.copy(Z).multiplyScalar(D).floor(), P.copy(B).multiplyScalar(D).floor(), N = $;
      if (j !== 0 && (W = Xt), xt.bindFramebuffer(L.FRAMEBUFFER, W) && J && xt.drawBuffers(C, W), xt.viewport(R), xt.scissor(P), xt.setScissorTest(N), lt) {
        const Pt = mt.get(C.texture);
        L.framebufferTexture2D(L.FRAMEBUFFER, L.COLOR_ATTACHMENT0, L.TEXTURE_CUBE_MAP_POSITIVE_X + H, Pt.__webglTexture, j);
      } else if (wt) {
        const Pt = H;
        for (let Gt = 0; Gt < C.textures.length; Gt++) {
          const Wt = mt.get(C.textures[Gt]);
          L.framebufferTextureLayer(L.FRAMEBUFFER, L.COLOR_ATTACHMENT0 + Gt, Wt.__webglTexture, j, Pt);
        }
      } else if (C !== null && j !== 0) {
        const Pt = mt.get(C.texture);
        L.framebufferTexture2D(L.FRAMEBUFFER, L.COLOR_ATTACHMENT0, L.TEXTURE_2D, Pt.__webglTexture, j);
      }
      S = -1;
    }, this.readRenderTargetPixels = function(C, H, j, J, W, lt, wt, Ut = 0) {
      if (!(C && C.isWebGLRenderTarget)) {
        console.error("THREE.WebGLRenderer.readRenderTargetPixels: renderTarget is not THREE.WebGLRenderTarget.");
        return;
      }
      let Pt = mt.get(C).__webglFramebuffer;
      if (C.isWebGLCubeRenderTarget && wt !== void 0 && (Pt = Pt[wt]), Pt) {
        xt.bindFramebuffer(L.FRAMEBUFFER, Pt);
        try {
          const Gt = C.textures[Ut], Wt = Gt.format, Vt = Gt.type;
          if (!Et.textureFormatReadable(Wt)) {
            console.error("THREE.WebGLRenderer.readRenderTargetPixels: renderTarget is not in RGBA or implementation defined format.");
            return;
          }
          if (!Et.textureTypeReadable(Vt)) {
            console.error("THREE.WebGLRenderer.readRenderTargetPixels: renderTarget is not in UnsignedByteType or implementation defined type.");
            return;
          }
          H >= 0 && H <= C.width - J && j >= 0 && j <= C.height - W && (C.textures.length > 1 && L.readBuffer(L.COLOR_ATTACHMENT0 + Ut), L.readPixels(H, j, J, W, At.convert(Wt), At.convert(Vt), lt));
        } finally {
          const Gt = A !== null ? mt.get(A).__webglFramebuffer : null;
          xt.bindFramebuffer(L.FRAMEBUFFER, Gt);
        }
      }
    }, this.readRenderTargetPixelsAsync = async function(C, H, j, J, W, lt, wt, Ut = 0) {
      if (!(C && C.isWebGLRenderTarget))
        throw new Error("THREE.WebGLRenderer.readRenderTargetPixels: renderTarget is not THREE.WebGLRenderTarget.");
      let Pt = mt.get(C).__webglFramebuffer;
      if (C.isWebGLCubeRenderTarget && wt !== void 0 && (Pt = Pt[wt]), Pt)
        if (H >= 0 && H <= C.width - J && j >= 0 && j <= C.height - W) {
          xt.bindFramebuffer(L.FRAMEBUFFER, Pt);
          const Gt = C.textures[Ut], Wt = Gt.format, Vt = Gt.type;
          if (!Et.textureFormatReadable(Wt))
            throw new Error("THREE.WebGLRenderer.readRenderTargetPixelsAsync: renderTarget is not in RGBA or implementation defined format.");
          if (!Et.textureTypeReadable(Vt))
            throw new Error("THREE.WebGLRenderer.readRenderTargetPixelsAsync: renderTarget is not in UnsignedByteType or implementation defined type.");
          const jt = L.createBuffer();
          L.bindBuffer(L.PIXEL_PACK_BUFFER, jt), L.bufferData(L.PIXEL_PACK_BUFFER, lt.byteLength, L.STREAM_READ), C.textures.length > 1 && L.readBuffer(L.COLOR_ATTACHMENT0 + Ut), L.readPixels(H, j, J, W, At.convert(Wt), At.convert(Vt), 0);
          const oe = A !== null ? mt.get(A).__webglFramebuffer : null;
          xt.bindFramebuffer(L.FRAMEBUFFER, oe);
          const ge = L.fenceSync(L.SYNC_GPU_COMMANDS_COMPLETE, 0);
          return L.flush(), await uh(L, ge, 4), L.bindBuffer(L.PIXEL_PACK_BUFFER, jt), L.getBufferSubData(L.PIXEL_PACK_BUFFER, 0, lt), L.deleteBuffer(jt), L.deleteSync(ge), lt;
        } else
          throw new Error("THREE.WebGLRenderer.readRenderTargetPixelsAsync: requested read bounds are out of range.");
    }, this.copyFramebufferToTexture = function(C, H = null, j = 0) {
      const J = Math.pow(2, -j), W = Math.floor(C.image.width * J), lt = Math.floor(C.image.height * J), wt = H !== null ? H.x : 0, Ut = H !== null ? H.y : 0;
      Ft.setTexture2D(C, 0), L.copyTexSubImage2D(L.TEXTURE_2D, j, 0, 0, wt, Ut, W, lt), xt.unbindTexture();
    };
    const Pe = L.createFramebuffer(), un = L.createFramebuffer();
    this.copyTextureToTexture = function(C, H, j = null, J = null, W = 0, lt = null) {
      lt === null && (W !== 0 ? ($r("WebGLRenderer: copyTextureToTexture function signature has changed to support src and dst mipmap levels."), lt = W, W = 0) : lt = 0);
      let wt, Ut, Pt, Gt, Wt, Vt, jt, oe, ge;
      const he = C.isCompressedTexture ? C.mipmaps[lt] : C.image;
      if (j !== null)
        wt = j.max.x - j.min.x, Ut = j.max.y - j.min.y, Pt = j.isBox3 ? j.max.z - j.min.z : 1, Gt = j.min.x, Wt = j.min.y, Vt = j.isBox3 ? j.min.z : 0;
      else {
        const tn = Math.pow(2, -W);
        wt = Math.floor(he.width * tn), Ut = Math.floor(he.height * tn), C.isDataArrayTexture ? Pt = he.depth : C.isData3DTexture ? Pt = Math.floor(he.depth * tn) : Pt = 1, Gt = 0, Wt = 0, Vt = 0;
      }
      J !== null ? (jt = J.x, oe = J.y, ge = J.z) : (jt = 0, oe = 0, ge = 0);
      const le = At.convert(H.format), qt = At.convert(H.type);
      let fe;
      H.isData3DTexture ? (Ft.setTexture3D(H, 0), fe = L.TEXTURE_3D) : H.isDataArrayTexture || H.isCompressedArrayTexture ? (Ft.setTexture2DArray(H, 0), fe = L.TEXTURE_2D_ARRAY) : (Ft.setTexture2D(H, 0), fe = L.TEXTURE_2D), L.pixelStorei(L.UNPACK_FLIP_Y_WEBGL, H.flipY), L.pixelStorei(L.UNPACK_PREMULTIPLY_ALPHA_WEBGL, H.premultiplyAlpha), L.pixelStorei(L.UNPACK_ALIGNMENT, H.unpackAlignment);
      const ie = L.getParameter(L.UNPACK_ROW_LENGTH), qe = L.getParameter(L.UNPACK_IMAGE_HEIGHT), ki = L.getParameter(L.UNPACK_SKIP_PIXELS), Ye = L.getParameter(L.UNPACK_SKIP_ROWS), Ar = L.getParameter(L.UNPACK_SKIP_IMAGES);
      L.pixelStorei(L.UNPACK_ROW_LENGTH, he.width), L.pixelStorei(L.UNPACK_IMAGE_HEIGHT, he.height), L.pixelStorei(L.UNPACK_SKIP_PIXELS, Gt), L.pixelStorei(L.UNPACK_SKIP_ROWS, Wt), L.pixelStorei(L.UNPACK_SKIP_IMAGES, Vt);
      const de = C.isDataArrayTexture || C.isData3DTexture, je = H.isDataArrayTexture || H.isData3DTexture;
      if (C.isDepthTexture) {
        const tn = mt.get(C), Ne = mt.get(H), Be = mt.get(tn.__renderTarget), ta = mt.get(Ne.__renderTarget);
        xt.bindFramebuffer(L.READ_FRAMEBUFFER, Be.__webglFramebuffer), xt.bindFramebuffer(L.DRAW_FRAMEBUFFER, ta.__webglFramebuffer);
        for (let di = 0; di < Pt; di++)
          de && (L.framebufferTextureLayer(L.READ_FRAMEBUFFER, L.COLOR_ATTACHMENT0, mt.get(C).__webglTexture, W, Vt + di), L.framebufferTextureLayer(L.DRAW_FRAMEBUFFER, L.COLOR_ATTACHMENT0, mt.get(H).__webglTexture, lt, ge + di)), L.blitFramebuffer(Gt, Wt, wt, Ut, jt, oe, wt, Ut, L.DEPTH_BUFFER_BIT, L.NEAREST);
        xt.bindFramebuffer(L.READ_FRAMEBUFFER, null), xt.bindFramebuffer(L.DRAW_FRAMEBUFFER, null);
      } else if (W !== 0 || C.isRenderTargetTexture || mt.has(C)) {
        const tn = mt.get(C), Ne = mt.get(H);
        xt.bindFramebuffer(L.READ_FRAMEBUFFER, Pe), xt.bindFramebuffer(L.DRAW_FRAMEBUFFER, un);
        for (let Be = 0; Be < Pt; Be++)
          de ? L.framebufferTextureLayer(L.READ_FRAMEBUFFER, L.COLOR_ATTACHMENT0, tn.__webglTexture, W, Vt + Be) : L.framebufferTexture2D(L.READ_FRAMEBUFFER, L.COLOR_ATTACHMENT0, L.TEXTURE_2D, tn.__webglTexture, W), je ? L.framebufferTextureLayer(L.DRAW_FRAMEBUFFER, L.COLOR_ATTACHMENT0, Ne.__webglTexture, lt, ge + Be) : L.framebufferTexture2D(L.DRAW_FRAMEBUFFER, L.COLOR_ATTACHMENT0, L.TEXTURE_2D, Ne.__webglTexture, lt), W !== 0 ? L.blitFramebuffer(Gt, Wt, wt, Ut, jt, oe, wt, Ut, L.COLOR_BUFFER_BIT, L.NEAREST) : je ? L.copyTexSubImage3D(fe, lt, jt, oe, ge + Be, Gt, Wt, wt, Ut) : L.copyTexSubImage2D(fe, lt, jt, oe, Gt, Wt, wt, Ut);
        xt.bindFramebuffer(L.READ_FRAMEBUFFER, null), xt.bindFramebuffer(L.DRAW_FRAMEBUFFER, null);
      } else
        je ? C.isDataTexture || C.isData3DTexture ? L.texSubImage3D(fe, lt, jt, oe, ge, wt, Ut, Pt, le, qt, he.data) : H.isCompressedArrayTexture ? L.compressedTexSubImage3D(fe, lt, jt, oe, ge, wt, Ut, Pt, le, he.data) : L.texSubImage3D(fe, lt, jt, oe, ge, wt, Ut, Pt, le, qt, he) : C.isDataTexture ? L.texSubImage2D(L.TEXTURE_2D, lt, jt, oe, wt, Ut, le, qt, he.data) : C.isCompressedTexture ? L.compressedTexSubImage2D(L.TEXTURE_2D, lt, jt, oe, he.width, he.height, le, he.data) : L.texSubImage2D(L.TEXTURE_2D, lt, jt, oe, wt, Ut, le, qt, he);
      L.pixelStorei(L.UNPACK_ROW_LENGTH, ie), L.pixelStorei(L.UNPACK_IMAGE_HEIGHT, qe), L.pixelStorei(L.UNPACK_SKIP_PIXELS, ki), L.pixelStorei(L.UNPACK_SKIP_ROWS, Ye), L.pixelStorei(L.UNPACK_SKIP_IMAGES, Ar), lt === 0 && H.generateMipmaps && L.generateMipmap(fe), xt.unbindTexture();
    }, this.initRenderTarget = function(C) {
      mt.get(C).__webglFramebuffer === void 0 && Ft.setupRenderTarget(C);
    }, this.initTexture = function(C) {
      C.isCubeTexture ? Ft.setTextureCube(C, 0) : C.isData3DTexture ? Ft.setTexture3D(C, 0) : C.isDataArrayTexture || C.isCompressedArrayTexture ? Ft.setTexture2DArray(C, 0) : Ft.setTexture2D(C, 0), xt.unbindTexture();
    }, this.resetState = function() {
      _ = 0, x = 0, A = null, xt.reset(), vt.reset();
    }, typeof __THREE_DEVTOOLS__ < "u" && __THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("observe", { detail: this }));
  }
  /**
   * Defines the coordinate system of the renderer.
   *
   * In `WebGLRenderer`, the value is always `WebGLCoordinateSystem`.
   *
   * @type {WebGLCoordinateSystem|WebGPUCoordinateSystem}
   * @default WebGLCoordinateSystem
   * @readonly
   */
  get coordinateSystem() {
    return An;
  }
  /**
   * Defines the output color space of the renderer.
   *
   * @type {SRGBColorSpace|LinearSRGBColorSpace}
   * @default SRGBColorSpace
   */
  get outputColorSpace() {
    return this._outputColorSpace;
  }
  set outputColorSpace(t) {
    this._outputColorSpace = t;
    const e = this.getContext();
    e.drawingBufferColorSpace = re._getDrawingBufferColorSpace(t), e.unpackColorSpace = re._getUnpackColorSpace();
  }
}
const qm = [
  "自动编排",
  "弹性上浮",
  "侧滑刹停",
  "翻页",
  "横向擦入",
  "旋转落位",
  "纵深弹出",
  "拉伸回弹",
  "弧线飞入",
  "糖印盖章",
  "摇摆接力",
  "花瓣展开",
  "波浪落笔"
];
function Zr(i, t = 1) {
  const e = (Math.cos(11.5 * i) + 0.448 * Math.sin(11.5 * i)) * Math.exp(-5.15 * i) * (1 - pt((i - 0.64) / 0.36)), n = (1 - i) ** 3;
  return 1 - n - t * (e - n);
}
function Ym(i, t) {
  const e = 9 * i, n = (Math.cos(e) + 0.7 * Math.sin(e)) * Math.exp(-6.3 * i), r = (1 + 10 * i) * Math.exp(-10 * i);
  return (r + t * (n - r)) * (1 - pt((i - 0.68) / 0.32));
}
function $m(i, t, e, n, r, s, a = !1, o = 1) {
  const c = t - i.time;
  if (c < 0) return null;
  const l = i.letter ? Math.min(420, 236 + 0.25 * (i.end - i.time)) : Math.min(760, Math.max(490, 418 + (i.end - i.onset) * 0.42)), u = a ? 1 : Bt((c + 24) / l), f = a ? +(t >= s) : pt((t - s) / 435);
  if (f >= 1) return null;
  const d = Ym(u, o), p = o * Math.sin(11 * u) * Math.exp(-3.8 * u) * (1 - u) ** 2, v = a ? 0 : Math.sin(Math.PI * Bt(c / Math.max(540, i.end - i.onset))) ** 2 * o, E = Math.sin(u * Math.PI) ** 2 * (1 - u) ** 2, g = i.row % 2 ? -1 : 1;
  let m = 0, b = 0, T = 0, y = 0, h = 0, _ = 0, x = 1, A = 1, S = 0;
  const M = i.word % 2 ? -1 : 1;
  if (n === 12)
    b = -d * 0.39 + E * 0.44, T = -d * 76, y = -0.73 * d, _ = M * 0.123 * d, x = 1 - 0.27 * d, A = 1 - 0.54 * d + 0.09 * p;
  else
    switch (n) {
      case 8:
        T = d * 231, y = -d * 0.46, _ = M * 0.29 * d, x = 1 + 0.22 * d + 0.1 * p, A = 1 + 0.16 * d - 0.14 * p;
        break;
      case 9:
        m = -0.42 * d, b = M * 0.56 * d + 0.16 * E, _ = M * 0.62 * d, h = -0.74 * d, x = A = 1 - 0.34 * d;
        break;
      case 10:
        h = M * 1.38 * d, y = d * 0.52, m = -M * 0.32 * d, T = -226 * d, A = 1 - 0.25 * d;
        break;
      case 11:
        m = M * 0.18 * d, b = -0.57 * d + 0.16 * Math.sin(4 * d), y = -0.58 * d, _ = 0.19 * d, A = 1 - 0.41 * d, x = 1 + 0.15 * d;
        break;
      case 0:
        b = -d * 0.66 + E * 0.2, A = 1 - 0.46 * d + 0.18 * E, _ = -0.12 * d;
        break;
      case 1:
        m = g * (d * 1.04 - E * 0.12), x = 1 + 0.35 * d, h = -g * 0.46 * d;
        break;
      case 2:
        y = g * 1.52 * d, b = -g * 0.42 * d, T = -144 * d;
        break;
      case 3:
        S = 1 - pt(u * 2.65), m = -0.13 * d;
        break;
      case 4:
        _ = g * (-1.12 * d + 0.16 * E), b = 0.73 * d, x = A = 1 - 0.53 * d;
        break;
      case 5:
        T = 346 * d - 75 * E, h = g * 0.69 * d, x = A = 1 + 0.28 * d;
        break;
      case 6:
        x = 1 + 0.39 * d - 0.17 * E, A = 1 - 0.76 * d + 0.26 * E, b = -0.3 * d;
        break;
      case 7:
        m = -0.82 * d, b = 0.5 * Math.sin(Math.PI * d), _ = 0.69 * d;
        break;
    }
  switch (r) {
    case 0:
      b += f * 0.82, _ += f * 0.23;
      break;
    case 1:
      h -= f * 1.49, m -= 0.28 * f;
      break;
    case 2:
      x *= 1 + 0.29 * f, A *= 1 - f;
      break;
    case 3:
      T -= f * 360, x *= 1 - 0.55 * f, A *= 1 - 0.55 * f;
      break;
    case 4:
      _ -= f * g * 0.99, b -= f * 0.74;
      break;
    case 5:
      m -= f * 1.2, b += Math.sin(f * Math.PI) * 0.28;
      break;
    case 6:
      y += f * 1.47, T += f * 155;
      break;
    case 7:
      S = Math.max(S, f), m += f * 0.14;
      break;
  }
  x *= 1 - 0.128 * p, A *= 1 + 0.165 * p, T += 42 * v - 72 * d, h += g * (0.27 * d - 0.075 * p), y += 0.15 * p;
  const R = a ? 0 : 0.17 * E + 0.021 * v, P = i.w * x * (1 + R);
  return {
    x: i.x + e * m - P * S * 0.5,
    y: i.y + e * b,
    z: T,
    rx: y,
    ry: h,
    rz: i.rot + _,
    w: P * (1 - S),
    h: i.h * A * (1 + R),
    crop: 1 - S,
    opacity: pt(u * 5.8) * (1 - f),
    accent: R
  };
}
const K = "#fffdf3";
function Xn(i, t = i) {
  const e = document.createElement("canvas");
  return e.width = Math.ceil(i), e.height = Math.ceil(t), e.getContext("2d");
}
const Km = `
  varying vec2 v;
  void main() {
    v=uv;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`, Zm = `
  varying vec2 v;
  uniform vec2 size,ends;
  uniform vec3 tint;
  uniform float edge, alpha, pitch, shift, sweep;
  uniform int shape, pattern;
  float cover(float sd){
    float a=max(fwidth(sd)*.65,.32);
    return 1.-smoothstep(-a,a,sd);
  }
  void main(){
    vec2 p=(v-.5)*size;
    float d;
    float radius=min(size.x,size.y)*.5-1.;
    if (shape==1 || shape==2){
      d=length(p)-radius;
      if(shape==2){
        float a=atan(p.y,p.x);
        float center=(ends.x+ends.y)*sweep*.5;
        float delta=abs(mod(a-center+3.141593,6.283186)-3.141593);
        d=max(max(d,-d-edge),(delta-(ends.y-ends.x)*sweep*.5)*radius);
      }
    } else if(shape==3){
      float mid=sin(p.x*6.283185/pitch+shift*.08)*(size.y*.48-edge);
      d=abs(p.y-mid)-edge*.5;
    } else if(shape==4){
      vec2 q=abs(p);
      d=min(max(q.x-edge,q.y-radius),max(q.y-edge,q.x-radius));
    } else if(shape==5){
      vec2 q=sqrt(abs(p)/radius);
      d=(q.x+q.y-1.)*radius;
    } else if(shape==6){
      float theta=atan(p.y,p.x);
      d=length(p)-radius*(.85+.145*cos(theta*edge));
    } else if(shape==7){
      vec2 q=abs(p)-size*.5+edge;
      d=abs(length(max(q,0.))+min(max(q.x,q.y),0.)-edge+11.)-9.;
    } else if(shape==8) {
      vec2 q=abs(p)/(size*.5);
      d=(q.x+q.y-1.)*radius;
    } else {
      float r=min(edge,radius);
      vec2 q=abs(p)-size*.5+r+1.;
      d=length(max(q,0.))+min(max(q.x,q.y),0.)-r;
    }
    float mask=cover(d);
    if(shape==0 || shape==3)mask*=cover(max(ends.x-v.x,v.x-ends.y)*size.x);
    vec2 cell=(p+vec2(shift,0.))/pitch;
    vec2 f=abs(fract(cell)-.5);
    if(pattern==1)mask*=cover((length(f)-.145)*pitch);
    else if(pattern==2)mask*=cover((abs(fract(cell.x+cell.y)-.5)-.21)*pitch);
    else if(pattern==3)mask*=cover(min(f.x,f.y)*pitch-1.25);
    else if(pattern==4){
      vec2 f2=fract(cell);
      float edge2=min(min(f2.x,1.-f2.x),min(f2.y,1.-f2.y))*pitch;
      mask*=cover(sign(sin(cell.x*3.14159)*sin(cell.y*3.14159))*edge2);
    }
    else if(pattern==5)mask*=cover((f.x-.28)*pitch);
    else if(pattern==6)mask*=cover(cos(atan(p.y,p.x)*pitch+shift*.02)+.14);
    else if(pattern==7){
      vec2 uv=cell+.31*sin(cell.yx*1.42);
      mask*=cover(sin(uv.x*3.14159)*sin(uv.y*3.14159));
    } else if(pattern==8) {
      mask*=cover((abs(fract(cell.y+abs(fract(cell.x)-.5)*.86)-.5)-.097)*pitch);
    }
    float glaze=.06+.20*smoothstep(.0,1.2,v.y+.25*(1.-v.x))+.18*exp(-abs(d+5.)*.17);
    gl_FragColor=vec4(mix(tint,vec3(1.),glaze),mask*alpha);
    #include <colorspace_fragment>
  }`;
function Fa(i, t, e) {
  const n = {
    shape: { value: ["bar", "circle", "arc", "wave", "tick", "diamond", "flower", "ticket", "shard"].indexOf(e.shape) },
    pattern: {
      value: ["solid", "dots", "stripes", "grid", "check", "dash", "rays", "warp", "steps"].indexOf(e.print ?? "solid")
    },
    size: { value: new Yt(e.w, e.h) },
    tint: { value: new ee(e.color) },
    ends: { value: new Yt(0, 1) },
    edge: { value: e.radius ?? 0 },
    sweep: { value: (e.sweep ?? 1) * Math.PI * 2 },
    pitch: { value: e.pitch ?? 32 },
    shift: { value: 0 },
    alpha: { value: e.opacity ?? 1 }
  }, r = new on({
    uniforms: n,
    vertexShader: Km,
    fragmentShader: Zm,
    transparent: !0,
    depthTest: !1,
    depthWrite: !1
  }), s = new ye(t, r);
  i.add(s), s.renderOrder = e.z, s.position.set(e.x, e.y, e.z);
  const a = e.shape === "arc" || e.shape === "bar" || e.shape === "wave";
  return {
    mesh: s,
    animate(o, c, l, u, f, d = 0, p = 0, v = 0) {
      const E = e.delay < 0, g = Bt(E ? (o + e.delay) / 0.49 : (c - e.delay) / 0.29), m = pt((l - (E ? 0.25 : 0.015) + Math.max(0, e.delay) * 0.11) / (E ? 0.55 : 0.43));
      if (s.visible = g > 0 && m < 1, !s.visible) return;
      const b = pt(g), T = Zr(g, 0.52), y = v * Math.exp(-((e.x - d) ** 2 + (e.y - p) ** 2) / 33e4);
      n.alpha.value = e.opacity ?? 1, s.position.z = e.z + y * 68, s.rotation.x = 0.065 * Math.sin(u * 0.7 + e.angle) * (1 + y), s.position.x = e.x + (e.x - d) * 0.058 * y, s.position.y = e.y + (e.y - p) * 0.074 * y;
      const h = a ? 1 : T * (1 - m) * (1 + f * (E ? 0.022 : 0.075) + y * 0.095), _ = e.shape === "bar" && e.h < 165 ? Bt(g * 2) * (1 - m) : 1;
      s.scale.set(e.w * h, e.h * h * _ * (a ? 1 + y * 0.14 : 1), 1), s.rotation.z = e.angle + (e.spin ?? 0) * u + (e.shape === "arc" ? -0.52 * (1 - b) + 0.65 * m : 0), a && n.ends.value.set(m, b), n.shift.value = (e.speed ?? 0) * u + y * 12;
    },
    dispose() {
      r.dispose(), i.remove(s);
    }
  };
}
const { cos: ir, sin: Un, PI: Xl } = Math, Jm = 2 * Xl;
function $o(i) {
  i.lineCap = "round", i.lineJoin = "round";
  const t = (o, c, l = 0) => {
    const u = new Path2D(o);
    l ? (i.strokeStyle = c, i.lineWidth = l, i.stroke(u)) : (i.fillStyle = c, i.fill(u));
  };
  return { path: t, box: (o, c, l, u, f, d, p = 0) => {
    i.beginPath(), i.roundRect(o, c, l, u, f), p ? (i.lineWidth = p, i.strokeStyle = d, i.stroke()) : (i.fillStyle = d, i.fill());
  }, orb: (o, c, l, u, f = 0, d = 0, p = Jm) => {
    i.beginPath(), i.arc(o, c, l, d, p), f ? (i.strokeStyle = u, i.lineWidth = f, i.stroke()) : (i.fillStyle = u, i.fill());
  }, fade: (o, c, l, u, ...f) => {
    const d = i.createLinearGradient(o, c, o + l, c + u);
    return f.forEach((p, v) => d.addColorStop(v / (f.length - 1), p)), d;
  }, star: (o, c, l, u) => {
    i.save(), i.translate(o, c), i.scale(l, l), t("M0 -1 Q.09 -.09 1 0 Q.09 .09 0 1 Q-.09 .09 -1 0 Q-.09 -.09 0 -1", u), i.restore();
  }, turn: (o, c, l, u) => {
    i.save(), i.translate(o, c), i.rotate(l), u(), i.restore();
  } };
}
function Qm(i, t) {
  const e = Xn(1440, 936);
  e.scale(0.72, 0.72), e.translate(1e3, 650);
  const { box: n, path: r, orb: s, fade: a, star: o, turn: c } = $o(e), [l, u, f, d, p, v, E, g, m] = t, b = [u, f, d, p, K];
  function T(h, _, x) {
    for (let A = -670; A < 700; A += h)
      for (let S = -1040; S < 1100; S += h) s(S + A % 2 * h * 0.5, A, _, x);
  }
  const y = (...h) => n(-1050, -710, 2100, 1420, 0, a(-400, -620, 680, 1250, ...h));
  switch (i) {
    case 24:
      y(d, u, f), T(55, 6, "#ffffff85"), c(0, 0, -0.108, () => {
        n(-827, -416, 1654, 866, 38, v + "5c"), n(-830, -435, 1660, 867, 34, K);
        for (let h = 0; h < 35; h++)
          for (const _ of [-409, 380])
            c(-786 + 46 * h, _, -0.46, () => n(-11, 0, 25, 32, 3, h % 2 ? d : E + "a8"));
        n(-808, -355, 1616, 706, 27, a(0, -372, 0, 734, l, K, l));
        for (const h of [79, 93, 116]) s(654, -224, h, g + "a9", 5);
        for (let h = 0; h < 4; h++) r("M363 " + (-252 + 17 * h) + " q52 -16 104 0 t104 0 t104 0", g + "85", 5);
        o(659, -230, 51, E + "a1");
        for (let h = 0; h < 3; h++) n(-745, 172 + h * 36, 257 - h * 46, 6, 2, p + "a6");
      });
      break;
    case 25:
      y(f, l, d);
      for (let h = 0; h < 12; h++)
        c(-996 + h * 193, -40 + Un(h * 2.1) * 461, Un(h) * 0.2, () => {
          n(-156, -93, 312, 186, 71, b[h % 4] + "95"), r("M-64 80 q-5 37 -43 56 q82 -9 103 -56", b[h % 4] + "95");
          for (let _ = -1; _ <= 1; _++) s(_ * 63, 0, 16, "#ffffffba");
        });
      break;
    case 26:
      y(d, l, f), c(0, 0, -0.102, () => {
        for (let h = 0; h < 17; h++) {
          const _ = -1090 + 136 * h;
          n(_, -799, 128, 1210, 28, a(_, 0, 130, 0, K, l, K)), n(_, 388, 128, 24, 11, p + "95"), [2, 6].includes(h % 7) || n(_ + 89, -791, 87, 656, 31, a(_, 0, 174, 0, v, p, g));
        }
        n(-1210, 456, 2420, 23, 7, K);
      });
      break;
    case 27:
      y(u, l, p), T(47, 5, "#ffffff88");
      for (const h of [1, -1])
        e.save(), e.scale(h, 1), r(
          "M-23 18 C301 72 273 464 867 306 L734 453 L834 566 C336 574 255 186 -23 18",
          a(32, 0, 772, 530, g, p, K, f, E)
        ), r("M0 6 C439 -516 813 -536 728 -65 C650 212 309 114 0 6 Z", a(-20, -280, 737, 457, E, u, K, u, E)), r("M59 3 Q683 -192 718 -43 C635 189 325 103 59 3", a(0, -67, 48, 219, p, v, u)), r("M86 -64 Q556 -460 671 -256", K, 12), e.restore();
      n(-117, -124, 234, 249, 81, a(-96, 0, 212, 0, p, K, u, g));
      break;
    case 28:
      y(f, l, d), T(32, 3, "#ffffffbe"), c(283, -5, 0.077, () => {
        n(-650, -488, 1304, 998, 53, v + "73"), n(-650, -503, 1304, 990, 53, K), n(-625, -477, 1255, 941, 40, a(0, -470, 0, 948, d, l, u));
        for (let h = 0; h < 46; h++) n(312 + h * 5, 334, 1 + h % 3, 69, 1, v + "9a");
        for (let h = 0; h < 4; h++) s(487 - h * 74, -367, 24, b[h]);
      });
      break;
    case 29:
      y(p, f, l);
      for (let h = 0; h < 21; h++) {
        const _ = (h - 10) * 104, x = 114 + 242 * (1 + ir(h * 1.35));
        n(_, -675, 5, x, 2, K), s(_, -675 + x, 15, K), o(_, -621 + x, 38, K);
        for (let A = 0; A < 3; A++) s(_, 530 - A * 57 + ir(h) * 54, 24 - A * 6, b[(h + A) % 5]);
      }
      break;
    case 30:
      y(d, f, u), c(0, 0, 0.18, () => {
        for (let h = -14; h < 15; h++)
          n(-1320, h * 83, 2640, 4, 0, "#ffffff96"), n(h * 83, -890, 4, 1780, 0, "#ffffff96");
      });
      for (let h = 0; h < 4; h++)
        c(h % 2 ? 723 : -710, h < 2 ? -404 : 416, h % 2 ? -0.42 : 0.5, () => {
          n(-244, -95, 488, 190, 9, p + "a0");
          for (let _ = 0; _ < 10; _++) n(-216 + _ * 46, -77, 29, 19, 6, K);
          for (let _ = 0; _ < 5; _++) n(-214 + _ * 91, -39, 80, 109, 7, b[_]);
        });
      break;
    case 31:
      y(u, d, p);
      for (let h = 0; h < 46; h++) {
        const _ = 1074 * Un(h * 17), x = 644 * ir(h * 2.3), A = 19 + 69 * (1 + ir(h * 4.7));
        s(_, x, A, a(_ - A, x - A, 2 * A, 2 * A, "#ffffffbd", l + "22", b[h % 4] + "82", "#fffffff0")), s(_, x, A, K + "99", 3), s(_, x, A * 0.78, K, Math.max(3, 0.064 * A), 3.78, 4.54);
      }
      break;
    case 32:
      y(p, u, f), c(0, 0, -0.26, () => {
        for (let h = 0; h < 28; h++) {
          const _ = 865 * Un(h * 3.9), x = (h - 14) * 61;
          n(_ - 842, x, 843, 13 + h % 4 * 11, 26, a(_ - 808, 0, 800, 0, "#ffffff00", b[h % 5], K)), o(_, x + 14, 39 + h % 4 * 18, K);
        }
      });
      break;
    case 33:
      y(d, p, u), T(59, 5, "#ffffffb4");
      for (const h of [-1, 1]) {
        e.save(), e.scale(h, 1);
        for (let _ = 4; _ >= 0; _--)
          c(0, 16 * _, 0, () => {
            const x = "M0 -351 Q311 -522 821 -403 L821 393 Q330 295 0 454 Z";
            r(x, _ ? _ === 4 ? v : b[_] : a(0, 0, 820, 0, p, K, l, K)), r(x, K, 5);
          });
        for (let _ = 0; _ < 9; _++) r("M58 " + (-229 + _ * 72) + " q363 -108 688 -17", p + "77", 3);
        r("M584 -437 L668 -427 L668 -234 L625 -282 L584 -242 Z", E), e.restore();
      }
      break;
    case 34:
      y(d, K, f);
      for (let h = 0; h < 2; h++) {
        const _ = h ? 359 : -345;
        e.save(), e.translate(0, _), e.scale(1, h ? -1 : 1);
        for (let x = 0; x < 2; x++) {
          const A = a(0, -300, 0, 490, h ? f : u, x ? K : p, x ? K : g);
          n(-1100, -410, 2200, 413, 0, A);
          for (let S = -10; S <= 10; S++)
            n(S * 115 - 62, -165, 124, 235 + 79 * (1 + Un(S * 2.25)) - (x ? 39 : 0), 62, A);
        }
        for (let x = 0; x < 19; x++)
          c((x - 9) * 112, -43 + 84 * Un(x * 2), x * 1.47, () => n(-32, -10, 64, 20, 10, b[x % 4]));
        e.restore();
      }
      break;
    case 35:
      y(v, p, d);
      for (let h = -3; h <= 3; h++)
        r("M" + h * 300 + " -660 l-301 941 h602 Z", a(0, -560, 0, 882, "#ffffffc4", "#ffffff04"));
      for (let h = 0; h < 8; h++) {
        const _ = 42 + 18 * 1.64 ** h, x = (_ - 42) * 0.64, A = (_ + 16) * 0.62;
        for (let S = -32; S < 32; S++)
          r(
            "M" + S * A + " " + _ + " h" + A + " L" + (S + 1) * (A + x * 0.62) + " " + (_ + x) + " h" + (-A - x * 0.62) + "Z",
            (S + h) % 2 ? K + "b3" : p + "68"
          );
      }
      break;
    case 36:
      y(d, l, f);
      for (const h of [-1, 1]) r("M-506 -31 L" + (-506 + h * 321) + " 661", K, 49);
      for (let h = 0; h < 13; h++) s(h * 172 - 1e3, 667, 161 + 88 * Un(2 * h), K);
      break;
    case 37:
      y(f, u, p);
      for (let h = 0; h < 6; h++)
        c(0, 43, 0, () => {
          const _ = 1.67 - h * 0.178;
          e.scale(_, _), r(
            "M0 372 C-117 251 -590 -13 -368 -254 C-225 -404 -68 -294 0 -166 C59 -300 227 -405 368 -254 C590 -13 124 247 0 372",
            h % 2 ? K + "7a" : E + "65",
            32
          );
        });
      for (let h = -1200; h < 1100; h += 494) r("M" + h + " 28 h115 l63 -148 65 283 77 -201 43 66 h131", K, 9);
      break;
    case 38:
      for (let h = -7; h < 7; h++) {
        const _ = h * 178;
        n(_, -712, 180, 1424, 0, a(_, 0, 181, 0, b[(h + 10) % 4], K, b[(h + 9) % 4])), r("M" + _ + " -655 l178 420 v-420 Z", "#ffffffb2"), r("M" + _ + " 655 l178 -420 v420 Z", v + "40"), o(_ + 90, 416 * ir(h * Xl), 52, K);
      }
      break;
    case 39:
      y(m, v, p, u);
      for (let h = 0; h < 168; h++) o(999 * Un(428.1 * h), 639 * ir(h * 4.23), h % 9 ? 4 + h % 7 : 36, K);
      for (let h = 0; h < 4; h++)
        c(
          460 + 146 * h,
          -373 + h * 48,
          -0.41,
          () => n(-412, -5, 414, 10, 6, a(-410, 0, 410, 0, "#ffffff00", K))
        );
      e.save(), e.translate(-524, -235), e.rotate(-0.4), r("M45 -181 A192 192 0 1 0 182 77 A167 167 0 0 1 45 -181", "#fff1b7"), e.restore();
      for (let h = 0; h < 12; h++) s(-1054 + h * 201, 651 + Un(h * 1.48) * 63, 183, b[h % 5] + "c8");
      break;
  }
  return e.canvas;
}
const { cos: Oa, sin: pn, PI: gn, max: Ur, min: Ba } = Math;
function jm(i, t) {
  const e = Xn(936), { orb: n, turn: r, box: s, fade: a, star: o } = $o(e);
  if (e.translate(468, 468), i === 28) {
    n(0, 0, 450, a(-341, -370, 710, 746, t[8], t[5], t[4], t[8], t[5]));
    for (let c = 0; c < 32; c++) n(0, 0, 180 + c * 8, K + "60", c % 4 ? 1 : 4);
    for (const c of [0, gn])
      e.beginPath(), e.moveTo(0, 0), e.arc(0, 0, 449, c, c + 0.44), e.fillStyle = "#ffffff52", e.fill();
    n(0, 0, 164, t[2]), n(0, 0, 144, K, 5), n(0, 0, 29, K), o(-22, -79, 43, K);
  } else {
    for (const c of [221, 362, 400]) n(0, 0, c, K, 16);
    n(0, 0, 379, t[7], 13);
    for (let c = 0; c < 12; c++)
      r(0, 0, c * gn / 6, () => {
        s(-7, 0, 14, 396, 7, K), n(0, 390, 56, t[1 + c % 4]), n(0, 390, 51, K, 8), o(0, 390, 35, K);
      });
    n(0, 0, 63, t[6]), o(0, 0, 45, K);
  }
  return e.canvas;
}
function tg(i, t, e, n) {
  const r = Xn(Math.min(3072, Math.max(88, Math.round(280 * n))), 280), { box: s, path: a, orb: o, fade: c, star: l, turn: u } = $o(r), f = r.canvas.width, d = t[e % 4 + 1], p = t[5], v = c(0, 0, f, 280, K, d, t[2], K);
  switch (i) {
    case 25: {
      s(12, 18, f - 24, 209, 84, p + "88"), s(12, 7, f - 24, 209, 84, K), s(22, 17, f - 44, 188, 76, v);
      const E = e % 2 ? f * 0.77 : f * 0.23;
      r.translate(E, 186), r.scale(e % 2 ? -1 : 1, 1), a("M-24 0 Q-15 41 -54 80 Q30 62 66 0", K);
      break;
    }
    case 26:
      s(6, 19, f - 12, 257, 23, p), s(6, 4, f - 12, 253, 23, K), s(14, 16, f - 28, 203, 17, v), s(f * 0.32, 231, f * 0.36, 8, 4, d);
      break;
    case 29:
      s(12, 7, f - 24, 266, 72, K), s(20, 15, f - 40, 250, 63, v), o(f / 2, 25, 10, p);
      break;
    case 30:
      s(8, 29, f - 16, 247, 9, p + "69"), s(7, 21, f - 16, 246, 8, K), s(21, 37, f - 44, 186, 4, v), u(f * 0.48, 23, e % 2 ? -0.089 : 0.11, () => s(-77, -18, 154, 36, 3, t[3] + "db"));
      for (let E = 0; E < 3; E++) l(f * 0.5 + (E - 1) * 32, 245, 13, t[6]);
      break;
    case 31:
      r.translate(f / 2, 140), r.scale(f / 280, 1), o(0, 0, 133, c(-63, -127, 172, 269, "#ffffffeb", d + "a1", K + "6d", t[4] + "db", K)), o(0, 0, 132, K, 6), o(0, 0, 115, K, 10, 3.7, 4.34), o(-24, -112, 8, K);
      break;
    case 38:
      s(6, 6, f - 12, 268, 36, v), s(12, 12, f - 24, 256, 30, K, 8);
      break;
  }
  return r.canvas;
}
function eg(i, t, e, n, r, s, a, o) {
  const c = s(Qm(i, r), -440), l = c.material.map;
  l.wrapS = l.wrapT = ks, l.offset.set(-0.27, -0.27), l.repeat.set(1.54, 1.54);
  const u = i === 28 || i === 36 ? s(jm(i, r), -297) : null, f = i === 25 || i === 30, d = [];
  if ([25, 26, 29, 30, 31, 38].includes(i))
    for (const b of t) {
      const T = d.at(-1);
      T && T[0].row === b.row && (f || b.word === T[0].word) ? T.push(b) : d.push([b]);
    }
  const p = d.slice(0, 30).map((b, T) => {
    const y = b[0], h = b.at(-1), _ = (h.x + h.advance / 2 + y.x - y.advance / 2) / 2, x = (y.y + h.y) / 2, A = y.rot, S = (h.x - y.x + (y.advance + h.advance) * 0.5) / Ur(0.8, Oa(A)), M = Ur(...b.map((U) => U.h)), R = S + n * (f ? 1.12 : i === 31 ? 0.88 : 0.58), P = M * (f ? 1.27 : i === 31 ? 1.18 : 1.05), N = s(tg(i, r, T, R / P), 142 + T * 0.01);
    return { first: y, set: b, x: _, y: x, rot: A, w: R, height: P, mesh: N };
  }), v = p.filter((b) => i === 29 && b.first.row % 8 === 0).map((b) => ({ p: b, cord: o.make(a, "strand", K, 102) })), E = [24, 27, 32, 33, 34, 37, 39].includes(i) ? Array.from(
    { length: 13 },
    (b, T) => o.make(a, T === 0 ? "star" : "pearl", T === 0 ? r[6] : T % 3 ? K : r[2], 107 + T)
  ) : [], g = t.filter((b, T) => T === 0 || b.onset !== t[T - 1].onset), m = i === 35 ? t.map((b) => {
    const T = new ye(
      b.mesh.geometry,
      new Ii({
        map: b.mesh.material.map,
        transparent: !0,
        depthTest: !1,
        depthWrite: !1,
        color: r[3]
      })
    );
    return T.renderOrder = 105, b.mesh.parent.add(T), T;
  }) : [];
  return {
    animate(b, T, y, h, _, x, A, S) {
      const M = x * (y ? pt(h * 1.94) * (1 - pt((_ - 0.26) / 0.66)) : 1), R = 1.24 * (1 + 0.019 * A + 0.016 * S);
      if (c.position.set(16 * pn(T * 0.62), 12 * pn(T * 0.81), -318), c.scale.set(e * 1.31 * 1.54 * R, 1320 * 1.54 * R, 1), c.rotation.set(
        y * 0.043 * Oa(T * 0.51),
        0.043 * pn(T * 0.38),
        0.017 * pn(T * 0.66)
      ), c.material.opacity = M * (i === 39 ? 1 : 0.93), u) {
        const P = y ? Zr(Bt((h - 0.16) * 1.54), 0.53) : 1, N = (i === 28 ? 1012 : 948) * Ba(1, Math.sqrt(e / 1470)) * P * (1 + A * 0.071);
        u.position.set(-e * (i === 28 ? 0.453 : 0.372), i === 28 ? 0 : 19, -202), u.rotation.z = (i === 28 ? -0.76 : 0.24) * T + A * 0.086, u.scale.set(N, N, 1), u.material.opacity = M;
      }
      for (const [P, { first: N, set: U, x: z, y: F, rot: Q, w: D, height: O, mesh: G }] of p.entries()) {
        const Z = b - N.onset, B = y ? Bt((Z + 67) / 425) : +(Z >= 0), $ = y ? pt((_ - 0.034 * (P % 4)) / 0.58) : 0;
        if (G.visible = B > 0 && $ < 1, !G.visible) continue;
        let Y = 0;
        for (const at of U) Y = Ur(Y, pn(gn * Bt((b - at.onset) / 437)));
        const ht = Zr(B, 0.72) * (1 - $), q = y * Y, et = (N.depth + U[U.length - 1].depth) * 0.5 - 36, gt = 1 - et / 1292, Lt = i === 30 ? -0.034 * O : i === 25 ? -0.092 * O : i === 26 ? -0.111 * O : 0;
        G.position.set(
          z * gt,
          (F + Lt + n * ((i === 26 ? -0.21 : 0.046) * q - (1 - ht) * 0.29)) * gt,
          et
        ), G.rotation.set(
          (1 - ht) * (i === 30 ? -1.3 : 0.57),
          i === 38 ? (P % 2 ? 1 : -1) * (0.36 + 0.55 * (1 - ht)) : 0,
          Q + (1 - ht) * (P % 2 ? 0.18 : -0.18)
        ), G.scale.set(D * gt * ht, O * gt * ht * (1 + q * 0.06), 1), G.material.opacity = x * pt(B * 3);
      }
      if (v.forEach(({ p: P, cord: N }) => {
        const U = P.mesh.position.y + P.height * 0.4;
        N.visible = P.mesh.visible, N.position.set(P.mesh.position.x, (U + 812) / 2, P.mesh.position.z - 7), N.scale.set(8, Ur(1, (812 - U) / 2), 8), N.material.uniforms.alpha.value = P.mesh.material.opacity;
      }), E.length) {
        let P = 0;
        for (const U of g) P += pt((b - U.onset) / Ur(315, Ba(840, U.end - U.onset)));
        const N = y ? P / g.length : 1;
        E.forEach((U, z) => {
          const F = Bt(N - 0.018 * z), Q = pn(F * 2 * gn);
          let D = e * 0.87 * (F - 0.5), O = 316 + 87 * Q;
          switch (i) {
            case 24:
              O = 297 + D * 0.105 + 53 * pn(3 * gn * F);
              break;
            case 27:
              D = e * 0.372 * Q, O = 209 * pn(4 * gn * F);
              break;
            case 32:
              O = D * 0.266 - 271;
              break;
            case 33:
              O = -242 + 86 * pn(F * gn * 2) ** 2;
              break;
            case 34:
              O = 284 + 53 * pn(9 * gn * F);
              break;
            case 37:
              O = -280 + 104 * pn(8 * gn * F) ** 7;
              break;
            case 39:
              D = -D, O = 388 + D * 0.19 - 73 * Q;
              break;
          }
          const G = 37 * Oa(F * gn * 3);
          U.visible = F > 0, U.position.set(D, O, G), U.scale.setScalar((z ? 18 - z * 0.88 : 56) * Ba(1, e / 1150) * (1 + 0.23 * A)), U.rotation.set(0.32, T, gn * 2 * F), U.material.uniforms.alpha.value = M * (1 - z * 0.049);
        });
      }
      m.forEach((P, N) => {
        const U = t[N].mesh;
        P.visible = U.visible, P.visible && (P.position.set(U.position.x, -326 - U.position.y * 0.42, U.position.z - 68), P.rotation.set(-U.rotation.x, U.rotation.y, -U.rotation.z), P.scale.set(U.scale.x, -U.scale.y * 0.42, 1), P.material.opacity = U.material.opacity * 0.42);
      });
    },
    dispose() {
      for (const b of m) b.material.dispose();
      for (const b of E) b.material.dispose();
      for (const b of v) b.cord.material.dispose();
    }
  };
}
const ri = 24, Ws = [
  "糖霜邮局",
  "果汁对话",
  "跳跳琴键",
  "蝴蝶绸带",
  "水晶唱盘",
  "垂珠字帘",
  "双拍相纸",
  "泡泡星系",
  "流星滑道",
  "薄荷书页",
  "焦糖布丁",
  "镜面舞池",
  "糖果摩天轮",
  "心动电波",
  "折扇糖纸",
  "星夜摇曲"
], yi = ri + Ws.length + 1;
function ng(i, t) {
  const e = t.length > 11, n = /[a-zA-Z]/.test(t);
  return i === 29 ? n || e ? -0.72 : 0.55 : [25, 30, 33, 38].includes(i) ? t.length >= 5 ? 0.22 : -0.33 : [26, 31, 35, 36].includes(i) ? e ? -0.26 : 0.26 : 0;
}
function ig(i, t, e, n) {
  const r = e < 890, s = t === 29 && i.length >= 2 && i.length <= 18 && i.every((M) => M.w <= 1.24 && !/[a-zA-Z]/.test(M.text)), a = i.at(-1).word + 1, { min: o, max: c, sin: l, cos: u, abs: f, PI: d } = Math, p = [], v = [25, 26, 29, 30, 31, 38, 40, 42, 43].includes(t), E = i.find((M) => M.mark.key || M.mark.held)?.word ?? Math.floor((a - 1) * 0.5);
  for (const M of i) {
    const R = M.word;
    let P = 1;
    t === 24 && (P = R === 0 ? 1.28 : 0.94), (t === 27 || t === 37) && (P = R === E ? 1.41 : 0.86), t === 28 && (P = R === 0 ? 1.32 : 0.91), t === 31 && (P = 1 + 0.14 * u(R * 2.6)), t === 32 && (P = 0.78 + 0.52 * (R + 1) / a), t === 34 && (P = R === a - 1 ? 1.25 : 0.92), t === 39 && (P = R === E ? 1.26 : 1), t === 40 && (P = 0.84 + 0.33 * (R + 1) / a), t === 41 && (P = R === E ? 1.29 : 0.93), t === 42 && (P = 1.23 - 0.42 * R / a), t === 43 && (P = R === E ? 1.32 : 0.96), t === 44 && (P = 1 + 0.16 * l(R * 1.77)), t === 45 && (P = a < 2 ? 1 : 1.38 - 0.59 * Math.abs(2 * R / (a - 1) - 1)), M.scale = o(s ? 1.12 : 1.45, M.scale * P), M.span = M.w * M.scale, v && M.time === M.onset && (M.space += t === 31 ? 0.62 : 0.33), (t === 38 || t === 26) && (M.space += 0.105);
  }
  if (s) {
    const M = [], R = r ? 5 : 3;
    let P = [];
    for (let N = 0; N < i.length; ) {
      let U = N + 1;
      for (; U < i.length && i[U].onset === i[N].onset; ) U++;
      const z = i.slice(N, U);
      for (P.length && P.length + z.length > R && (M.push(P), P = []); z.length > R; ) M.push(z.splice(0, R));
      P.push(...z), N = U;
    }
    P.length && M.push(P), M.forEach(
      (N, U) => N.forEach((z, F) => {
        const Q = ((M.length - 1) / 2 - U) * 1.75, D = ((N.length - 1) / 2 - F) * 1.55 + 0.31 * u(U * 2.64);
        p.push({ g: z, x: Q, y: D, row: U * 8 + F, rot: 0.035 * l(U * 2 + F), z: 54 * u(2 * U) });
      })
    );
  } else {
    const M = (O) => O.reduce((G, Z, B) => G + Z.span + (B ? Z.space : 0), 0), R = (t === 30 || t === 33) && !r && a >= 2 && M(i) < 16, P = [24, 25, 28, 30, 33, 34, 38, 40, 42, 43].includes(t) && a > 1 && M(i) > 3.2, N = M(i), U = r ? 4.85 : [26, 31, 32, 35, 36, 37, 41, 44, 45].includes(t) ? 11.4 : 8, z = R ? 2 : o(r ? 5 : 4, c(P ? 2 : 1, Math.ceil(N / U))), F = [];
    let Q = 0;
    for (let O = 0; O < z && Q < i.length; O++) {
      const G = i.slice(Q);
      if (O === z - 1) {
        F.push(G);
        break;
      }
      const Z = M(G) / (z - O);
      let B = 0, $ = 1 / 0, Y = 0;
      for (let ht = 0; ht < G.length - 1; ht++) {
        const q = G[ht];
        if (Y += q.span + (ht ? q.space : 0), /^[!！?？，。,、.」]/.test(G[ht + 1].text)) continue;
        const et = f(Y - Z) + (q.onset === G[ht + 1].onset ? 1.5 : 0);
        if (et < $ && ($ = et, B = ht + 1), Y > Z + 2) break;
      }
      if (!B) {
        F.push(G);
        break;
      }
      F.push(G.slice(0, B)), Q += B;
    }
    const D = F.map(M);
    F.forEach((O, G) => {
      const Z = G % 2 ? 1 : -1, B = F.length, $ = [25, 30, 31, 38, 40, 42, 43, 44].includes(t) ? 2.23 : 1.89;
      let Y = ((B - 1) * 0.5 - G) * $, ht = 0, q = 0;
      t === 24 && (q = 0.108), t === 25 && (ht = Z * 1.41, q = -Z * 0.065), t === 28 && (ht = D[G] * 0.5, q = -0.077), t === 32 && (ht = Z * 0.68, q = 0.26), t === 34 && (ht = -D[G] * 0.5, q = 0.02), t === 38 && (q = 0.13 * Z, ht = Z * 0.75), t === 40 && (ht = -Z * 1.41, q = Math.min(0.21, 1 / D[G])), t === 42 && (ht = Z * 1.32, q = -Math.min(0.18, 0.85 / D[G])), t === 43 && (ht = Z * 0.58, q = Z * Math.min(0.19, 0.91 / D[G])), R && B === 2 && (ht = Z * (D[1 - G] / 2 + 0.68), Y = t === 30 ? -Z * 0.63 : 0, q = t === 30 ? -Z * 0.14 : Z * 0.115);
      let et = -D[G] / 2;
      O.forEach((gt, Lt) => {
        Lt && (et += gt.space);
        const at = et + gt.span * 0.5, dt = 2 * at / D[G], Rt = gt.word;
        et += gt.span;
        let L = 0, _t = 0, ct = Z * 32;
        switch (t) {
          case 40:
            L = 0.17 * l(Rt * 2.46), ct = Z * 104 + dt * 67;
            break;
          case 41:
            L = 0.96 * dt * dt + 0.26 * dt, _t = 0.42 * dt + 0.07, ct = 107 - 292 * dt * dt;
            break;
          case 42:
            L = 0.31 * u(dt * 3.5), _t = -0.18 * l(dt * 3.5), ct = -dt * 132 - Z * 58;
            break;
          case 43:
            L = -Z * 0.48 * dt * dt, _t = -Z * 0.29 * dt, ct = Z * 117 * u(dt * 2.1);
            break;
          case 44:
            L = 0.48 * l(3.67 * dt + 0.5), _t = 0.296 * u(dt * 3.67 + 0.5), ct = -163 * u(3.67 * dt + 0.5);
            break;
          case 45:
            L = 0.32 * u(dt * d) + 0.14 * l(Rt * 3), _t = -0.186 * l(dt * d), ct = 212 * u(dt * d);
            break;
          case 25:
            ct = Z * 75;
            break;
          case 26:
            L = Rt % 2 ? 0.36 : -0.29, _t = 0.07 * l(Rt * 3.7), ct = Rt % 2 ? 74 : -67;
            break;
          case 27:
            L = 0.46 * dt * dt, _t = 0.23 * dt, ct = 103 * u(dt * d);
            break;
          case 28:
            ct = 97 * dt;
            break;
          case 29:
            L = 0.49 * u(Rt * 2.5), ct = 76 * l(Rt * 1.7);
            break;
          case 30:
            ct = Z * 82;
            break;
          case 31:
            L = 0.51 * l(Rt * 2.32 + 0.6), _t = 0.153 * u(Rt * 2.32 + 0.6), ct = 93 * l(Rt * 3.8);
            break;
          case 32:
            ct = dt * 147;
            break;
          case 33:
            ct = -Z * dt * 94;
            break;
          case 35:
            L = 0.11 * l(Rt * 2.8), ct = -f(dt) * 102;
            break;
          case 36:
            L = 0.49 - 1.13 * dt * dt, _t = -0.41 * dt, ct = -139 * dt * dt;
            break;
          case 37:
            L = 0.35 * l(Rt * 2.62), _t = 0.09 * u(Rt * 2.62), ct = Rt === E ? 112 : -37;
            break;
          case 38:
            L = (Rt % 2 ? 1 : -1) * 0.125, _t = 0.12 * u(Rt * d), ct = 83 * u(Rt * d);
            break;
          case 39:
            L = 0.46 * l(dt * 2.4), _t = 0.185 * u(dt * 2.4), ct = 93 * l(dt * 2.4);
            break;
        }
        B > 1 && !R && (L *= 0.51, _t *= 0.59), p.push({ g: gt, x: ht + at * u(q), y: Y + at * l(q) + L, rot: _t + q, z: ct, row: G });
      });
    });
  }
  let g = 1 / 0, m = -1 / 0, b = -1 / 0, T = 1 / 0;
  for (const { g: M, x: R, y: P, rot: N } of p) {
    const U = M.span * 0.5 + 0.1 + f(l(N)) * M.scale * 0.48, z = 0.61 * M.scale + f(l(N)) * M.span * 0.5;
    g = o(g, R - U), m = c(m, R + U), b = c(b, P + z), T = o(T, P - z);
  }
  const y = t === 28 ? 0.61 : t === 30 ? 0.635 : t === 33 ? 0.68 : v ? 0.645 : 0.684, h = t === 35 ? 369 : t === 30 ? 435 : n ? 484 : 548, _ = o(328, e * (r ? 0.7 : y) / (m - g), h / (b - T)), x = r ? 0 : e * (t === 28 ? 0.094 : t === 36 ? 0.035 : t === 39 ? 0.042 : 0), A = (n ? 44 : 0) + (t === 35 ? 74 : t === 34 ? -48 : t === 39 ? -18 : 0);
  return { glyphs: p.map(({ g: M, x: R, y: P, rot: N, z: U, row: z }) => ({
    text: M.text,
    word: M.word,
    row: z,
    mark: M.mark,
    image: M.image,
    time: M.time,
    onset: M.onset,
    end: M.end,
    advance: M.span * _,
    x: (R - (g + m) / 2) * _ + x,
    y: (P - (b + T) / 2) * _ + A,
    rot: N,
    depth: U,
    w: (M.w + M.pad) * M.scale * _,
    h: M.h * M.scale * _
  })), em: _, bottom: A - (b - T) * _ / 2 };
}
const { sin: Ge, cos: ei, PI: sn } = Math, si = 34, Jr = 35, Xs = 36, mr = 37, Hr = 38, Gr = 39, sr = 40, rg = ["凌空骤落", "云间侧滑", "螺旋坠井", "二段踏空", "流星斜坠", "糖纸翻落", "下坠混剪"], el = (i) => i >= si && i < sr;
function sg(i, t) {
  const e = 0.37 + 0.63 * pt((t - 830) / 1410);
  return [
    [0, -5300, -90],
    [0.42, -4910, -590],
    [0, -5650, -300],
    [0.12, -4650, 80],
    [0.82, -5860, -1090],
    [0.19, -5090, -410]
  ][i - si].map((n) => n * e);
}
function ql(i, t) {
  const e = Bt((t - 0.105) / 0.815);
  if (i === mr) return 0.36 * pt(e / 0.54) + 0.64 * pt((e - 0.45) / 0.55);
  const n = e * (0.59 + 0.41 * e);
  return n * n * (3 - 2 * n);
}
function Yl(i, t, e, n) {
  const r = Ge(sn * e), s = Ge(2 * sn * e), a = t * n;
  switch (i) {
    case Jr:
      return { x: a * 0.27 * s, z: -220 * r };
    case Xs:
      return { x: a * 0.24 * r * ei(2 * sn * e), z: 390 * r * s };
    case mr:
      return { x: a * 0.14 * s, z: 159 * s };
    case Hr:
      return { x: -a * 0.23 * r, z: 270 * r };
    case Gr:
      return { x: a * 0.16 * s, z: -315 * r };
    default:
      return { x: 0, z: 0 };
  }
}
function ag(i, t, e, n) {
  const r = ql(i, e), s = Ge(sn * r), a = Ge(2 * sn * r), o = Ge(sn * Bt(e / 0.29)) ** 2, c = Ge(sn * Bt((e - 0.02) / 0.91)) ** 2, l = Yl(i, t, r, n), u = i === Xs ? 1.23 * s : i === Gr ? 0.92 * a : i === Jr ? -0.44 * a : i === Hr ? -0.58 * s : i === mr ? 0.24 * a : 0.078 * a, f = i === Gr ? 0.64 * a : i === mr ? 0.15 * Ge(4 * sn * r) * s : 0.19 * s;
  return {
    ...l,
    u: r,
    bank: t * u,
    y: 88 * o,
    tilt: 0.38 * c + f - 0.08 * o,
    swivel: t * (i === Xs ? 0.36 * a : i === Jr ? 0.32 * s : i === Hr ? -0.35 * s : 0.045 * a),
    free: 1 - c,
    pull: -84 * o + (i === Gr ? 291 : 105) * s,
    wide: (i === si ? 33 : i === Hr ? 36 : 26) * c - 3 * o
  };
}
function og(i, t, e, n, r, s, a, o, c, l, u, f, d, p, v) {
  const E = Math.max(0.54, Math.min(1.15, Math.sqrt(s / 1590))), g = a[5];
  function m(h) {
    const _ = Yl(i, t, h, s);
    return { x: e * h + _.x, y: n * h, z: r * h + _.z };
  }
  const b = Math.max(4, Math.min(13, Math.round(-n / 670))), T = i === Xs, y = i === Hr;
  for (let h = 0; h < b; h++) {
    const _ = (h + 0.5) / b, { x, y: A, z: S } = m(_), M = h % 2 ? 1 : -1, R = _ * sn * 2 * t, P = E * (716 + 92 * ei(2.5 * h)), N = a[h % 5], U = a[(h + 2) % 5], z = 27 * Ge(o * 1.13 + h);
    if ((T || i === si || h % 3 === 1) && (l(N, x, A, S + 54, P * 1.34, P * 0.89, P, sn / 2 + 0.16 * Ge(R), 0.17 * M, 0.35 * R), l(g, x, A - 68, S + 54, P * 1.26, P * 0.83, P * 0.39, sn / 2 + 0.16 * Ge(R), 0.17 * M, 0.35 * R)), h % 2 === 0 || i === Gr) {
      const F = x - M * P * 0.61;
      u(
        U,
        F,
        A + z,
        S - 362,
        282 * E,
        282 * E,
        255,
        0.37 * ei(R),
        0.32 * M,
        M * (h + o * 0.47)
      );
    }
    for (const F of [-1, 1]) {
      const Q = F === M, D = x + F * P * (Q ? 1.19 : 0.78), O = S + (Q ? -558 : 239), G = y ? -t * 0.43 : i === Jr ? F * 0.37 * ei(R) : 0.1 * F;
      if (!T && (Q || i === mr || i === Jr)) {
        for (let Z = -2; Z <= 2; Z++) {
          const B = E * (189 - 35 * Math.abs(Z)) * (1 + 0.055 * c);
          f(
            Z === -2 ? N : Q ? a[(h + 3) % 5] : g,
            D + Z * 146 * E,
            A + z - 32 * Math.abs(Z),
            O + 27 * Z,
            B * 1.21,
            B,
            B
          );
        }
        v(U, D, A - 321, O - 69, 155 * E, 338, 155 * E, 0.02, 0, G);
      } else {
        const Z = R * 1.68 + (F < 0 ? sn : 0), B = T ? x + P * ei(Z) : D, $ = T ? S + 0.85 * P * Ge(Z) : O;
        v(U, B, A, $, 105 * E, 241, 105 * E, 0.08, 0, T ? -0.56 * t * Ge(Z) : G), f(g, B, A + 264, $, 81 * E);
      }
      d(N, x + F * P * 1.5, A, S - 1165, 391 * E, 655, 397 * E, 0, 0, G * 0.73);
    }
    for (let F = -2; F <= 2; F++)
      d(
        F === 0 ? g : U,
        x + F * 158 * E,
        A + 65 * Math.abs(F),
        S - 985,
        39 * E,
        109 * E,
        42 * E,
        0,
        0,
        F === 0 ? 0 : Math.sign(F) * 0.89
      );
  }
  if (i === mr) {
    const { x: h, y: _, z: x } = m(0.36);
    u(g, h, _ - 264, x - 105, 794 * E, 563 * E, 550, 1.22, 0, o * 0.24), l(a[2], h, _ - 282, x, 959 * E, 709 * E, 700, 1.28);
  }
  for (let h = 0; h < 96; h++) {
    const _ = h * 0.618034 % 1, { x, y: A, z: S } = m(_), M = h % 2 ? 1 : -1, R = h * 2.39996, P = h % 3 === 1, N = (P ? 0.19 : 0.37) + 0.17 * (1 + ei(R)), U = x + M * s * N, z = S + (P ? 630 : -66) + 238 * Ge(R), F = 2.3 + 3.8 * (1 + ei(h * 1.39));
    p(
      h % 4 ? g : a[h % 5],
      U,
      A,
      z,
      F,
      68 + 114 * (1 + ei(h * 1.77)),
      F,
      0,
      0,
      y ? -t * 0.18 : 0
    ), h % 2 === 0 && f(a[h % 5], x + 0.68 * (U - x), A, z - 197, 16 + 13 * (1 + Ge(R)));
  }
}
const { sin: or, cos: nl, PI: ni } = Math, wn = 16, Bn = 17, En = 18, ai = 19, yn = 20, _n = 21, Os = 22, cg = ["星环超跃", "螺旋糖道", "云端俯冲", "万花棱镜", "逆向升空", "漂移峡谷", "纵深混剪"], Co = (i) => i >= wn && i <= _n;
function lg(i, t) {
  return -[5350, 5040, 6100, 4830, -4900, 5840][i - wn] * (0.41 + 0.59 * pt((t - 880) / 1270));
}
function Po(i, t, e) {
  const n = or(ni * e);
  switch (i) {
    case Bn:
      return { x: t * 495 * n * or(ni * 2 * e), y: 415 * n * nl(ni * 2 * e) };
    case En:
      return { x: t * 324 * n, y: -1480 * pt(e) + 347 * or(ni * 2 * e) * n };
    case ai:
      return { x: t * 268 * n, y: 190 * n };
    case yn:
      return { x: t * 244 * n, y: 465 * n };
    case _n:
      return { x: t * 824 * or(2 * ni * e) * n, y: 296 * n * nl(ni * 2 * e) };
    default:
      return { x: 0, y: 0 };
  }
}
function $l(i) {
  const t = Bt((i - 0.055) / 0.9);
  return t * t * (3 - 2 * t);
}
function ug(i, t, e, n) {
  const r = $l(e), s = or(ni * r), a = or(2 * ni * r), { x: o, y: c } = Po(i, t, r), l = Po(i, t, Bt(r + 0.105)), u = Bt(s * 2) * Math.min(12e-4, 5.4 / Math.abs(n)), f = (o - l.x) * u, d = (c - l.y) * u, p = i === Bn ? 0.95 * s : i === En ? 0.29 * a : i === ai ? -0.66 * s : i === yn ? 0.27 * s : i === _n ? -0.53 * a : 0;
  return {
    x: o,
    y: c,
    u: r,
    bank: p,
    swivel: f,
    tilt: d,
    free: 1 - pt(Math.min(1 - e, e) * 4.9),
    pull: (i === yn ? 144 : -132) * s,
    wide: s * (i === wn ? 33 : i === En ? 38 : i === ai ? 26 : 29)
  };
}
const { sin: Ce, PI: Ve } = Math, Sr = 1, gr = 2, Ko = 3, Kl = 4, as = 5, Ui = 6, _r = 7, Qr = 8, os = 9, Ni = 10, vr = 11, xr = 12, Er = 13, fi = 14, vn = 15, jr = 23, Js = 24, Qs = 25, js = 26, hg = [
  "自动运镜",
  "纵深穿越",
  "下落回弹",
  "立体翻转",
  "横向滑行",
  "螺旋升起",
  "反向拉远",
  "绕轨侧拍",
  "天幕翻页",
  "贴地掠过",
  "钟摆换边",
  "S 弯穿梭",
  "四分之一转",
  "双翼开合",
  "高空俯瞰",
  "词间接力",
  ...cg,
  "变焦拉镜",
  "扇页轮转",
  "八字绕行",
  "蓄力甩镜",
  ...gu,
  ...rg
];
function Zl(i) {
  let t = 101;
  for (const e of i) t = Math.imul(31, t) + e.charCodeAt(0) | 0;
  return t >>> 0;
}
function oi(i, t, e, n) {
  const r = [], s = [];
  return (a) => {
    if (!r.length) for (let u = 1; u <= i; u++) r.push(u);
    let o = 0, c = -1 / 0;
    for (const [u, f] of r.entries()) {
      t = Math.imul(t, 1664525) + 1013904223 >>> 0;
      const d = t / 4294967296 + (a?.(f) ?? 0) - (s.includes(f) ? 10 : 0) - (s.length && e(s[0]) === e(f) ? 3 : 0) + (!s.length && e(f) === n ? 2 : 0);
      d > c && (c = d, o = u);
    }
    const l = r.splice(o, 1)[0];
    return s.unshift(l), s.length = Math.min(s.length, Math.max(1, Math.floor(i / 3))), l;
  };
}
const fg = (i) => i === Sr || i === Os || Co(i);
function Vr(i, t) {
  const e = [...new Set(i)], n = oi(e.length, t, (r) => r);
  return () => e.length === 0 ? 0 : e.length === 1 ? e[0] : e[n() - 1];
}
const dg = [0, 1, 2, 3, 4, 5, 1, 4, 3, 2, 4, 2, 5, 1, 4, 1];
function pg(i, t, e, n = 1, r = !0, s = [], a = !0, o = 1) {
  let c = 0, l = 0, u = 0, f = 0;
  const d = (x) => {
    const A = r ? x : x + 1;
    return A <= vn ? A : A + Os - vn;
  }, p = (s.length ? s : [e]).filter(
    (x) => x > 0 && (r || !fg(x)) && (a || !(el(x) || x === sr))
  ), v = Vr(
    p.flatMap(
      (x) => x === Os ? Array.from({ length: _n - wn + 1 }, (A, S) => wn + S) : x === Nr ? Array.from({ length: Nr - Hn }, (A, S) => Hn + S) : x === sr ? Array.from({ length: sr - si }, (A, S) => si + S) : [x]
    ),
    t ^ 22715
  ), E = p.length === 1 ? p[0] : 0, g = oi(vn + (r ? 4 : 3), t, (x) => dg[d(x)] ?? [1, 3, 5, 4][d(x) - jr]), m = oi(_n - wn + 1, t ^ 4435921, (x) => x, 1), b = oi(Nr - Hn, t ^ 746697, (x) => x), T = oi(sr - si, t ^ 499254, (x) => x, 1);
  let y = -5, h = -4, _ = -3;
  return Array.from({ length: i.length + 1 }, (x, A) => {
    const S = (i[A + 1]?.timeMs ?? 1 / 0) - (i[A]?.timeMs ?? 0), M = r && A - y >= 2 && (A - h >= 4 || A - h >= 3 && S > 1750), R = p.length > 1 ? v() : E, P = R === sr || !R && a && !M && A - h >= 2 && A - y >= 7 && S >= 1580, N = R === Nr || !R && !M && A - _ >= 5 && (S >= 1520 || A - _ >= 7), U = P ? si - 1 + T() : N ? Hn - 1 + b() : R === Os || !R && M ? wn - 1 + m() : R || d(
      g(
        (Q) => S < 1450 ? [Kl, Ni, Ui, vn, gr].includes(d(Q)) ? 0.55 : -0.27 : d(Q) > vn ? 0.54 : 0
      )
    );
    Co(U) && (h = A);
    const z = Zl(t + "|" + A) % 7 < 3 ? 1 : -1, F = { x: c, y: l, z: u, roll: f, route: U, dir: z, deep: Co(U), float: No(U), drop: el(U) };
    if (F.drop) {
      y = A;
      const [Q, D, O] = sg(U, S);
      return c += z * Q, l += D * o, u += O, f = 0, F;
    }
    if (F.float) {
      _ = A;
      const [Q, D, O] = _u(U);
      return c += z * Q, l += D, u += O, f = 0.112 * Ce(A * 1.4 + 0.69), F;
    }
    if (F.deep)
      return u += lg(U, S) * n, U === En && (l -= 1480), F;
    switch (U) {
      case jr:
        u -= 463;
        break;
      case Js:
        c += z * 0.49, l += 491, u -= 176;
        break;
      case Qs:
        c += z * 0.61, u -= 308;
        break;
      case js:
        c += z * 0.88, l -= 316, u -= 198;
        break;
      case Sr:
        u -= 1060;
        break;
      case gr:
        l -= 874, u -= 74;
        break;
      case Ko:
        c += z * 0.68, u -= 150;
        break;
      case as:
        c += z * 0.52, l += 838, u += 296;
        break;
      case Ui:
        u += 723;
        break;
      case _r:
        c += z * 0.49, l -= 114, u -= 295;
        break;
      case Qr:
        l += 756, u -= 112;
        break;
      case os:
        c += z * 0.68, l -= 435, u -= 483;
        break;
      case Ni:
        c += z * 0.88;
        break;
      case vr:
        l -= 975, u -= 380;
        break;
      case xr:
        c += z * 0.37, l += 550, u -= 128;
        break;
      case Er:
        u -= 695;
        break;
      case fi:
        c += z * 0.72, l += 236, u += 76;
        break;
      case vn:
        u -= 95;
        break;
      default:
        c += z * 0.93, l += 244 * Ce(A * 1.26), u += 115;
    }
    return Zo(U) || (f = 0.164 * Ce(A * 1.67 + 0.5)), F;
  });
}
const Zo = (i) => [Sr, Ui, Er, vn, jr].includes(i);
function ts(i, t, e, n, r) {
  const s = i[t];
  return { ...s, x: s.x * e * n, y: s.y * n, z: s.z * n, roll: s.roll * r };
}
function Jl(i, t, e, n) {
  const r = Ce(Ve * e), s = Ce(2 * Ve * e);
  if (No(i)) return vu(i, t, e, n);
  switch (i) {
    case Js:
      return { x: t * 0.104 * n * r, y: -255 * r, z: 163 * r };
    case Qs:
      return { x: -t * 0.156 * n * s, y: 243 * Ce(4 * Ve * e) * r, z: -152 * r };
    case js:
      return { x: -t * n * 0.174 * s, y: 118 * s, z: 133 * s };
    case as:
      return { x: t * r * n * 0.135, y: 0, z: -230 * r };
    case gr: {
      const a = Bt((e - 0.28) / 0.72);
      return { x: 0, y: Ce(a * Ve) ** 2 * Ce(Ve * a * 2.6) * 94, z: 0 };
    }
    case Kl:
      return { x: 0, y: r * t * 134, z: 0 };
    case _r:
      return { x: t * n * 0.084 * s, y: 192 * r, z: 256 * r };
    case os:
      return { x: 0, y: -270 * r, z: -121 * r };
    case Ni:
      return { x: 0, y: -382 * r, z: 150 * r };
    case vr:
      return { x: t * n * 0.176 * s, y: 0, z: -102 * r };
    case xr:
      return { x: t * n * 0.19 * r, y: -163 * r, z: 0 };
    case fi:
      return { x: 0, y: 230 * r, z: 128 * r };
    default:
      return { x: 0, y: 0, z: 0 };
  }
}
function Ql(i, t, e, n, r) {
  const s = Math.floor(t), a = t - s, o = ts(i, s, e, n, r), c = ts(i, s + 1, e, n, r), { route: l, dir: u } = o;
  if (o.drop) {
    const x = ag(l, u, a, e);
    return {
      x: mn(o.x, c.x, x.u) + x.x,
      y: mn(o.y, c.y, x.u) + x.y,
      z: mn(o.z, c.z, x.u) + x.z,
      roll: mn(o.roll, c.roll, x.u) + r * x.bank,
      swivel: x.swivel,
      tilt: x.tilt,
      free: x.free,
      pull: x.pull,
      focus: 0,
      u: x.u,
      wide: x.wide
    };
  }
  if (o.deep) {
    const x = ug(l, u, a, c.z - o.z);
    return {
      x: o.x + x.x,
      y: o.y + x.y * n,
      z: mn(o.z, c.z, x.u),
      roll: o.roll + r * u * x.bank,
      swivel: x.swivel,
      tilt: x.tilt * n,
      free: x.free,
      pull: x.pull,
      focus: 0,
      u: x.u,
      wide: x.wide
    };
  }
  const f = [_r, vr, fi, xr, Ni, Qr].includes(l), d = o.float ? a * a * (3 - 2 * a) + 0.063 * Ce(2 * Ve * a) * Ce(Ve * a) : f ? a * a * (3 - 2 * a) + 0.105 * Ce(2 * Ve * a) * Ce(Ve * a) : a * a * (3 - 2 * a), p = Ce(Ve * d), v = Ce(2 * Ve * d), E = Jl(l, u, d, e);
  let g = 0, m = 0, b = 0, T = 180 * p, y = 1, h = 0, _ = 0;
  switch (o.float && ({ swivel: g, tilt: m, twist: b, pull: T, wide: _ } = xu(l, u, p, v), y = 1 - 0.74 * p), l) {
    case jr:
      T = 674 * p, _ = -15 * p, y = 1 - p, b = 0.136 * v;
      break;
    case Js:
      m = 0.26 * p, b = 0.62 * p, g = -u * 0.3 * p, T = 316 * p;
      break;
    case Qs:
      g = u * 0.41 * v, m = 0.21 * Ce(4 * Ve * d) * p, b = -0.39 * v, T = 327 * p;
      break;
    case js:
      g = u * 0.33 * p, b = 0.27 * v, T = 226 * v;
      break;
    case Sr:
      y = 1 - pt(Math.min(a, 1 - a) * 3.7), T = 0;
      break;
    case gr:
      m = -0.245 * p, b = 0.048 * p, T = 104 * p;
      break;
    case Ko:
      g = u * 0.33 * p, b = 0.145 * p, T = 316 * p;
      break;
    case as:
      m = 0.14 * p, b = 0.69 * p;
      break;
    case Ui:
      T = 374 * p, y = 1 - p;
      break;
    case _r:
      g = u * 0.89 * p, m = 0.27 * v, b = -0.16 * p, T = 314 * p;
      break;
    case Qr:
      m = 0.45 * p, T = 282 * p, b = 0.06 * v;
      break;
    case os:
      m = -0.74 * p, g = -0.27 * u * p, T = -118 * p, b = -0.21 * p;
      break;
    case Ni:
      b = 0.52 * v, m = -0.22 * p, T = 262 * p;
      break;
    case vr:
      b = -0.35 * v, g = 0.33 * u * v, T = 146 * p;
      break;
    case xr:
      b = 1.18 * p, T = 292 * p;
      break;
    case Er:
      g = u * 0.14 * v, T = -166 * p, y = 1 - p;
      break;
    case fi:
      m = 0.97 * p, g = u * 0.28 * v, T = 756 * p, b = 0.19 * p;
      break;
    case vn:
      h = p, y = 1 - p, T = -425 * p, b = -0.12 * v;
      break;
  }
  return {
    x: mn(o.x, c.x, d) + E.x,
    y: mn(o.y, c.y, d) + E.y,
    z: mn(o.z, c.z, d) + E.z,
    roll: mn(o.roll, c.roll, d) + r * u * b,
    swivel: g,
    tilt: m,
    free: y,
    pull: T,
    focus: h,
    wide: _,
    u: d
  };
}
function mg(i, t, e, n, r, s, a) {
  if (e === 0 || !a) return;
  const o = ts(t, e, n, r, s), c = Ql(t, e - 0.17, n, r, s), l = (u, f, d = 0.33) => a * f * Math.tanh(d * u / f);
  i.x += l(o.x - c.x, n * 0.034), i.y += l(o.y - c.y, t[e - 1].drop ? 83 : 35), i.roll += l(o.roll - c.roll, 0.029, 0.27), i.swivel += l(-c.swivel, 0.035, 0.31), i.tilt += l(-c.tilt, 0.031, 0.31), i.pull += l(o.z - c.z - c.pull, 58, 0.36), i.wide += l(-c.wide, 1.05, 0.19);
}
function gg(i, t, e, n) {
  const r = e >= 0, s = i[r ? t : t - 1] ?? i[t], { route: a, dir: o } = s, c = r ? 1 : -1, l = Bt(Math.abs(e)), u = pt((l - 0.05) / 0.81), f = pt((l - 0.4) / 0.51);
  let d = 0, p = 0, v = 0, E = 0, g = 0, m = 0, b = 1, T = 1 - (r ? f : pt((l - 0.28) / 0.62));
  if (s.drop) {
    const y = ql(a, r ? l : 1 - l), h = pt(r ? y / 0.24 : (1 - y) / 0.32);
    T = 1 - pt(((r ? y : 1 - y) - 0.12) / 0.26), E = c * 0.56 * h, m = c * o * 0.18 * h * n, v = -119 * h, b = 1 - 0.13 * h;
  }
  if (s.deep && (a === yn ? (T = r ? 1 - pt((l - 0.43) / 0.31) : 1 - pt((l - 0.16) / 0.195), r && (m = -o * 0.31 * u * n)) : T = r ? 1 - pt((l - 0.18) / 0.215) : 1 - pt((l - 0.52) / 0.39)), s.float) {
    const y = a === Io ? -1 : 1;
    E = -c * y * 0.22 * u, g = c * o * 0.34 * u, m = -o * c * (a === Uo ? 0.52 : 0.15) * u * n, p = c * y * 69 * u, v = -109 * u, T = 1 - pt((l - 0.32) / 0.53), a === mu && r && (T = 1 - pt((l - 0.21) / 0.32), d = -o * 370 * u);
  }
  return a === Sr && r && (T = 1 - pt((l - 0.29) / 0.3)), a === Ko && (g = c * o * u * 1.63, v = -160 * u), a === gr && !r && (E = l * 0.54, p = -118 * Ce(l * Ve * 2.8) * Math.min(1, l * 3.6)), a === as && r && (E = -0.61 * l), a === Ui && (r ? (b = 1 - 0.61 * u, m = -o * u * 0.37 * n, T = 1 - pt((l - 0.29) / 0.39)) : (T = 1 - pt((l - 0.2) / 0.49), v = -176 * u)), a === _r && (g = -c * o * 0.77 * u, v = -158 * u), a === Qr && (E = -c * 1.75 * u, p = c * 126 * Ce(u * Ve), v = -248 * u), a === os && (E = c * 0.56 * u, m = o * 0.21 * u * n), a === Ni && (m = -c * o * 0.69 * u * n), a === vr && (g = c * o * 0.54 * u), a === xr && (m = -c * o * 0.87 * u * n, E = -c * 0.44 * u), a === Er && r && (T = 1 - pt((l - 0.36) / 0.36)), a === fi && (E = -0.48 * u, m = o * c * 0.26 * u * n), a === jr && (v = -148 * u, b = 1 - 0.4 * u, g = c * o * 0.34 * u, T = 1 - pt((l - 0.28) / 0.44)), a === Js && (E = c * 0.67 * u, g = -c * o * u, m = c * o * 1.08 * u * n, v = -194 * u), a === Qs && (g = -c * o * 0.65 * u, E = 0.47 * u), a === js && (m = c * o * 0.42 * u * n, g = 0.51 * o * u), a === vn && (T = 1 - pt((l - 0.3) / 0.41), v = -103 * u), { x: d, y: p, z: v, rx: E, ry: g, rz: m, scale: b, opacity: T };
}
const jl = [
  "自动排版",
  "斜切晨光",
  "方格岛屿",
  "扇面光晕",
  "斜线拼色",
  "流光圆舞",
  "苏打波浪",
  "花瓣放射",
  "节拍彩带",
  "糖片叠影",
  "旋转光束",
  "音阶色柱",
  "拼色方砖",
  "彩虹拱桥",
  "奶油阶梯",
  "双层夹心",
  "聚光主词",
  "珍珠波浪",
  "唱片轨道",
  "丝带交叉",
  "翻糖书签",
  "云朵剧场",
  "果冻分格",
  "星芒折扇",
  "月牙摇篮",
  ...Ws,
  "新系列轮播",
  ...za,
  "失重组轮播"
], il = jl.length - 1;
function _g(i, t, e, n = [], r = []) {
  if (r.length > 1) {
    const o = Vr(
      r.flatMap(
        (c) => c === yi ? Ws.map((l, u) => ri + u) : c === il ? za.map((l, u) => bi + u) : [c > yi ? bi + c - yi - 1 : c - 1]
      ),
      t ^ 29662
    );
    return i.map(() => o());
  }
  if (e === il) {
    const o = oi(za.length, t ^ 1517786, (c) => c);
    return i.map(() => bi + o() - 1);
  }
  if (e > yi) return i.map(() => bi + e - yi - 1);
  if (e !== 0 && e !== yi) return i.map(() => e - 1);
  const s = oi(Ws.length, t ^ 11807347, (o) => o % 4), a = oi(ri, t ^ 7972442, (o) => +(o > 12), 1);
  return i.map((o, c) => {
    if (!e && n[c]?.float) return bi + n[c].route - Hn;
    const l = o.text.trim().length;
    return e === yi || c % 5 === 0 || c % 5 === 2 ? ri - 1 + s((u) => ng(u + ri - 1, o.text)) : a(
      (u) => [15, 18, 20, 22].includes(u) ? l >= 6 ? 0.26 : -0.45 : [13, 16, 17, 24].includes(u) && l < 8 ? 0.25 : 0
    ) - 1;
  });
}
function vg(i, t, e) {
  switch (i) {
    case 13:
      return 1 + (t % 3 - 1) * 0.115;
    case 14:
      return t === 0 || t === e ? 1.13 : 0.93;
    case 15:
      return t === Math.floor(e / 2) ? 1.42 : 0.81;
    case 16:
      return 1 + 0.11 * Math.sin(t * 2.24);
    case 17:
      return t === 0 ? 1.29 : 0.96;
    case 19:
      return t === e ? 1.32 : 0.89;
    case 20:
      return t % 2 ? 0.9 : 1.13;
    case 22:
      return t === Math.round(e / 2) ? 1.24 : 0.94;
    default:
      return 1;
  }
}
function xg(i, t, e, n, r, s) {
  const a = t % 2 ? -1 : 1;
  let o = 0, c = 0, l = 0;
  switch (i) {
    case 12:
      o = 0.31 - 0.84 * n * n, c = -3.36 * n / s, l = -119 * n * n;
      break;
    case 13:
      o = -0.54 * n + 0.15 * (r % 3 - 1), l = 64 * (r % 3 - 1);
      break;
    case 14:
      o = 0.16 * Math.cos(Math.PI * n) * a, c = -0.13 * n * a;
      break;
    case 15:
      o = 0.12 * Math.cos(n * Math.PI), l = 92 * (1 - 2 * n * n);
      break;
    case 16:
      o = 0.35 * Math.sin(n * 4.45), c = 3.12 * Math.cos(n * 4.45) / s, l = 95 * Math.cos(n * 4.45);
      break;
    case 17:
      o = 0.58 * n + 0.22 * n * n, c = 0.16 + 0.1 * n, l = 135 * n;
      break;
    case 18:
      o = a * n * 0.54, c = a * 0.17, l = -a * n * 105;
      break;
    case 19:
      o = r % 2 ? -0.13 : 0.13, c = r % 2 ? -0.075 : 0.075, l = r % 2 ? -70 : 70;
      break;
    case 20:
      o = 0.21 * Math.cos(n * 3.5), c = -n * 0.18;
      break;
    case 21:
      o = 0, l = 52 * a;
      break;
    case 22:
      o = 0.47 * Math.abs(n) - 0.24, c = 0.29 * n, l = -88 * Math.abs(n);
      break;
    case 23:
      o = 0.86 * n * n - 0.28, c = 3.44 * n / s, l = 106 * n * n;
      break;
  }
  const u = e > 1 ? 0.48 : 1;
  return { y: o * u, angle: Math.min(0.31, Math.max(-0.31, c)) * u, depth: l };
}
let Lo = "";
function Mg(i) {
  Lo = String(i ?? "").trim();
}
function Jo(i) {
  return Lo ? `${Lo}, ${i}` : i;
}
const yg = /[\u4e00-\u9fa5\u3040-\u30ff\uac00-\ud7af]/, Sg = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i, Pi = (i) => {
  const t = Sg.exec(String(i ?? "").trim());
  if (!t) return null;
  const e = t[1].length === 3 ? [...t[1]].map((n) => n + n).join("") : t[1];
  return [
    parseInt(e.slice(0, 2), 16),
    parseInt(e.slice(2, 4), 16),
    parseInt(e.slice(4, 6), 16)
  ];
}, tu = ([i, t, e]) => "#" + [i, t, e].map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0")).join(""), Eg = (i, t, e) => [
  i[0] + (t[0] - i[0]) * e,
  i[1] + (t[1] - i[1]) * e,
  i[2] + (t[2] - i[2]) * e
], kn = (i, t, e, n) => tu(Eg(Pi(i) ?? Pi(n), Pi(t), e)), bg = (i, t) => {
  const e = Pi(i) ?? Pi(t);
  return (0.2126 * e[0] + 0.7152 * e[1] + 0.0722 * e[2]) / 255;
};
function Tg(i) {
  const t = i?.backgroundColor ?? "#101820", e = i?.primaryColor ?? "#fff9f2", n = i?.accentColor ?? "#ffd166", r = i?.secondaryColor ?? "#8fd3c0", s = bg(t, "#101820") < 0.35 ? t : e, a = kn(s, "#000000", 0.4, "#101820"), o = kn(a, n, 0.28, "#ffd166"), c = kn(r, n, 0.35, "#8fd3c0");
  return [
    t,
    e,
    n,
    r,
    c,
    o,
    n,
    kn(r, n, 0.5, "#8fd3c0"),
    a
  ];
}
function rl(i, t) {
  const e = Pi(t);
  if (!e) return i;
  const n = tu(e);
  return [
    i[0],
    kn(n, "#ffffff", 0.12, "#ffffff"),
    n,
    kn(n, "#ffffff", 0.55, "#ffffff"),
    i[4],
    kn(n, "#000000", 0.35, "#000000"),
    n,
    kn(n, "#ffffff", 0.25, "#ffffff"),
    kn(n, "#000000", 0.62, "#000000")
  ];
}
const sl = (i) => i.toLowerCase().replace(/[^\w]/g, ""), Ag = (i, t) => i.startOffset < t.endOffset && t.startOffset < i.endOffset;
function wg(i, t) {
  if (!i || !t?.length) return [];
  const e = [], n = /* @__PURE__ */ new Map();
  for (const s of t) {
    const a = String(s?.word ?? "").trim(), o = String(s?.color ?? "").trim();
    if (!a || !Pi(o)) continue;
    if (yg.test(a)) {
      let u = 0;
      for (; u < i.length; ) {
        const f = i.indexOf(a, u);
        if (f < 0) break;
        e.push({ startOffset: f, endOffset: f + a.length, color: o, priority: a.length }), u = f + Math.max(1, a.length);
      }
      continue;
    }
    const c = a.split(/\s+/).map(sl).filter(Boolean);
    if (!c.length) continue;
    const l = Math.max(...c.map((u) => u.length));
    for (const u of c) {
      const f = n.get(u);
      (!f || l > f.priority) && n.set(u, { color: o, priority: l });
    }
  }
  if (n.size) {
    const s = /\w+/g;
    let a;
    for (; a = s.exec(i); ) {
      const o = n.get(sl(a[0]));
      o && e.push({
        startOffset: a.index,
        endOffset: a.index + a[0].length,
        color: o.color,
        priority: o.priority
      });
    }
  }
  const r = [];
  for (const s of e.sort((a, o) => o.priority - a.priority || a.startOffset - o.startOffset || a.endOffset - o.endOffset))
    r.some((a) => Ag(a, s)) || r.push(s);
  return r.sort((s, a) => s.startOffset - a.startOffset || s.endOffset - a.endOffset);
}
function al(i, t, e, n) {
  const s = (/^[\x00-\x7f]+$/.test(i) ? "900 " : "500 ") + 192 + "px " + t, a = Xn(1);
  a.font = s;
  const o = Math.max(42, a.measureText(i).width), c = Xn(Math.min(3072, o + 112), 324);
  c.scale(c.canvas.width / (o + 112), 1), c.translate((o + 112) / 2, 324 / 2 - 6), c.textAlign = "center", c.textBaseline = "alphabetic", c.font = s, c.lineJoin = "round";
  const l = c.measureText(i), u = /[a-zA-Z0-9]/.test(i) ? 192 * 0.34 : /[\p{P}]/u.test(i) ? 192 * 0.36 : (l.actualBoundingBoxAscent - l.actualBoundingBoxDescent) / 2, f = (S, M, R = 0, P = 0) => {
    c.lineWidth = M, c.strokeStyle = S, c.strokeText(i, P, u + R);
  }, [, d, p, v, , E, g, m, b] = e, T = (...S) => {
    const M = c.createLinearGradient(-28, -92.16, 16, 97.92);
    return S.forEach((R, P) => M.addColorStop(P / (S.length - 1), R)), M;
  }, y = n === 1 ? m : g;
  c.shadowBlur = 11, c.shadowColor = b + "70", c.shadowOffsetY = 9, f(b, 32, 20, 11), c.shadowColor = "transparent";
  const h = T(E, y, E, b);
  for (let S = 18; S > 0; S -= 3) f(h, 30, S, S * 0.56);
  f(n === 1 ? v : d, 29, 11, 6), f(y, 29, 7, 4), f(K, 29), f(T(E, b, E), 18, 1), f(y, 11, 2, 1);
  const _ = n === 0, x = _ ? T("#ffffff", "#ffffff", K, p) : T("#ffffff", n === 1 ? v : d, y, y);
  f(_ ? "#ffffff" : K, 4, -1.5, -1), f(x, 2), c.fillStyle = x, c.fillText(i, 0, u), c.globalCompositeOperation = "source-atop";
  const A = c.createLinearGradient(0, -92, 0, 58);
  return A.addColorStop(0, "#ffffff00"), A.addColorStop(0.26, "#ffffff68"), A.addColorStop(0.28, "#ffffff00"), c.fillStyle = A, c.fillRect(-o / 2 - 40, -98, o + 80, 150), { image: c.canvas, w: o / 192, h: c.canvas.height / 192, pad: 112 / 192 };
}
function Rg(i, t, e, n, r, s, a, o, c, l = 0, u) {
  const f = Jo(
    '"Arial Black","华康方圆体W7","Microsoft YaHei","Yu Gothic","Zilux2 Sans SC",sans-serif',
    i.text
  );
  let d = -1, p = -1 / 0;
  const v = zs(i), E = iu(v, s, a, o), g = u?.length ? wg(i.text, u) : [];
  let m = 0;
  const b = v.map((D) => {
    const O = i.text.indexOf(D.text, m), G = O >= 0 ? O : Math.min(i.text.length, Math.max(0, D.offset));
    return m = G + D.text.length, G;
  }), T = v.map((D, O) => {
    D.onset !== p && (d++, p = D.onset);
    const G = E[O], Z = c && G.repeat ? [1, 0, 2][G.repeat.beat % 3] : c && G.key ? 2 : [2, 0, 1, 0, 0, 2][(d + e) % 6], B = b[O], $ = g.find((q) => q.startOffset < B + D.text.length && B < q.endOffset)?.color, Y = al(D.text, f, $ ? rl(n, $) : n, Z), ht = r >= 12 ? 1 : O === 0 ? 1.16 : 1 + 0.085 * Math.cos(O * 2.2 + e);
    return { ...D, ...Y, flavor: Z, mark: G, word: d, wordColor: $, scale: ht, space: D.gap ? 0.35 : 0.125, span: Y.w * ht };
  }), y = r >= 12;
  if (y)
    for (const D of T)
      D.scale = vg(r, D.word, d), D.span = D.w * D.scale, [13, 19, 21].includes(r) && D.time === D.onset && (D.space += 0.18);
  if (c)
    for (const D of T) {
      if (D.mark.repeat) {
        const O = D.mark.repeat;
        D.scale *= 0.89 + 0.22 * O.beat / Math.max(1, O.count - 1);
      } else D.mark.key && (D.scale = Math.min(1.38, D.scale * 1.16));
      (D.mark.key || D.mark.repeat || D.mark.held) && (D.space += D.mark.key ? 0.16 : 0.1), D.span = D.w * D.scale;
    }
  const h = T.slice();
  function _(D) {
    const O = h.map((B) => l === 1 ? [B.text] : Bs(B.text)), G = [];
    for (let B = 0; B < h.length; ) {
      const $ = h[B];
      let Y = B, ht = 0, q = !1;
      for (; Y < h.length && h[Y].onset === $.onset; )
        ht += O[Y].length, q ||= O[Y].length > 1 && /[\p{Script=Latin}\p{N}]/u.test(h[Y].text), Y++;
      const et = (e + $.word * 2) % 3, gt = ht > 1 && (l === 2 || l === 0 && (q ? et !== 1 : et === 2)), Lt = Math.min(o, h[Y]?.onset ?? 1 / 0, $.mark.end), at = gt ? Math.min(84, Math.max(0, Lt - $.onset) * 0.61 / (ht - 1), 540 / (ht - 1)) : 0;
      let dt = 0;
      for (let Rt = B; Rt < Y; Rt++)
        G.push({ step: at, time: $.onset + dt * at }), dt += O[Rt].length;
      B = Y;
    }
    const Z = D.glyphs.flatMap((B, $) => {
      const Y = h[$], ht = O[$], { step: q, time: et } = G[$];
      if (!q) return [{ ...B, letter: !1 }];
      if (ht.length === 1) return [{ ...B, time: et, letter: !0 }];
      const gt = ht.map((Rt) => al(Rt, f, Y.wordColor ? rl(n, Y.wordColor) : n, Y.flavor)), Lt = 0.062, at = B.advance / (gt.reduce((Rt, L) => Rt + L.w, 0) + Lt * (gt.length - 1));
      let dt = -0.5 * B.advance;
      return gt.map((Rt, L) => {
        const _t = Rt.w * at, ct = dt + _t * 0.5;
        return dt += _t + Lt * at, {
          ...B,
          letter: !0,
          time: et + q * L,
          text: ht[L],
          image: Rt.image,
          advance: _t,
          w: (Rt.w + Rt.pad) * at,
          x: B.x + ct * Math.cos(B.rot),
          y: B.y + ct * Math.sin(B.rot)
        };
      });
    });
    return { ...D, glyphs: Z };
  }
  if (r >= ri && T.length) return _(ig(T, r, t, !!i.translation));
  const x = [];
  let A = T.reduce((D, O) => D + O.span + O.space, 0);
  const S = t > 1300 ? [7.4, 8.7, 6.5, 5.4, 7.2, 9][e % 6] : t > 800 ? 5.9 : 4.5, M = [14, 17, 18, 19, 21].includes(r) && d > 0 && A >= 4.6, R = [12, 16, 22, 23].includes(r), P = Math.min(
    t < 900 ? 4 : 3,
    Math.max(M ? 2 : 1, Math.ceil(A / (R && t > 1300 ? 9.7 : S)))
  );
  for (let D = 0; D < P && T.length; D++) {
    const O = A / (P - D);
    let G = 0;
    const Z = [];
    for (; T.length; ) {
      const B = T[0], $ = B.space + B.span, ht = Z.at(-1)?.onset !== B.onset;
      let q = $;
      if (ht)
        for (let et = 1; et < T.length && T[et].onset === B.onset; et++)
          q += T[et].space + T[et].span;
      if (D < P - 1 && Z.length && (ht ? G + q * 0.5 > O : G > O * 1.25) && !/^[。，！？」、!?.,]/.test(B.text))
        break;
      Z.push(T.shift()), G += $;
    }
    A -= G, x.push(Z);
  }
  const N = x.map((D) => D.reduce((O, G) => O + G.space + G.span, 0) - D[0].space), U = c && x.some((D) => D.some((O) => O.mark.repeat || O.mark.key)) ? 1.63 : y ? [13, 15, 17, 18, 19].includes(r) ? 1.64 : 1.4 : 1.26, z = Math.min(
    x.length === 1 ? 346 : 259,
    (i.translation ? 510 : 570) / (x.length * U),
    t * (t < 900 ? 0.8 : 0.724) / (Math.max(...N) + 0.52)
  ), F = x.flatMap((D, O) => {
    const G = [0.116, 0.12, -0.053, 0.15, -0.123, 0.075, -0.08, 0, 0.038, 0.12, -0.152, 0.064][e % 12], Z = (y ? [13, 17, 19, 21].includes(r) ? 1.12 : 0.14 : 1) * ((x.length === 1 ? 0.16 : O % 2 === 0 ? -1 : 1) * (r === 17 ? 1 : r === 13 || e % 3 === 1 ? -1 : 1) * Math.min(t * 0.125, (t * 0.784 - N[O] * z) / 2));
    let B = -N[O] / 2;
    return D.map(($, Y) => {
      Y && (B += $.space);
      const ht = (B + $.span / 2) * z + Z;
      B += $.span;
      const q = e % 4 === 1 && x.length === 1 ? 0.25 * Math.cos(ht * 6 / t) : e % 3 === 2 ? 0.085 - 0.42 * Math.pow(2 * ht / t, 2) : 0, et = xg(r, O, x.length, (ht - Z) * 2 / (N[O] * z), $.word, N[O]), gt = y ? (i.translation ? 46 : 0) + (U * ((x.length - 1) / 2 - O) + et.y) * z : (i.translation ? 46 : 0) + (U * ((x.length - 1) / 2 - O) + q + 0.048 * Math.sin(Y * 4 + O) + 0.085 * Math.sin($.word * 2.7 + e)) * z + G * ht;
      return {
        row: O,
        text: $.text,
        mark: $.mark,
        advance: $.span * z,
        word: $.word,
        depth: (y ? et.depth : 0) + (y ? 49 : 88) * Math.sin($.word * 2.31 + e * 1.21 + 0.5) + 52 * ((x.length - 1) / 2 - O),
        image: $.image,
        time: $.time,
        onset: $.onset,
        end: $.end,
        x: ht,
        y: gt + (c && $.mark.repeat ? ($.mark.repeat.beat % 2 ? 1 : -1) * z * (x.length > 1 ? 0.065 : 0.145) : 0),
        rot: y ? et.angle : G + Math.sin(Y * 2 + O + e) * 0.033,
        w: ($.w + $.pad) * $.scale * z,
        h: $.h * $.scale * z
      };
    });
  }), Q = Math.min(...F.map((D) => D.y - D.h * 0.332));
  return _({ glyphs: F, bottom: Q, em: z });
}
function eu(i) {
  const t = Array.from(i.trim()).slice(0, 26).join(""), e = Xn(1);
  e.font = "900 174px " + Jo('"Arial Black","Microsoft YaHei",sans-serif');
  const n = e.measureText(t).width + 48, r = Xn(Math.min(3072, n), 264);
  return r.scale(r.canvas.width / n, 1), r.font = e.font, r.textBaseline = "middle", r.lineJoin = "round", r.strokeStyle = K, r.lineWidth = 3.1, r.strokeText(t, 24, 139), { image: r.canvas, ratio: n / 264 };
}
function Cg(i, t, e) {
  const n = Xn(1), r = "bold 62px " + Jo('"Microsoft YaHei", sans-serif');
  n.font = r;
  const s = n.measureText(i).width + 136, a = Xn(Math.min(3072, s), 122);
  a.scale(a.canvas.width / s, 1), a.beginPath(), a.roundRect(6, 6, s - 12, 110, 55), a.fillStyle = e, a.fill(), a.lineWidth = 3, a.strokeStyle = K, a.stroke(), a.fillStyle = K, a.textAlign = "center", a.font = r, a.textBaseline = "middle", a.fillText(i, s / 2, 64);
  const o = Math.min(0.58, t * 0.78 / s);
  return { image: a.canvas, w: s * o, h: 122 * o };
}
const { sin: Re, cos: Ls, PI: Nn } = Math;
function Pg() {
  const i = new Oi(1, 1, 10, 12), t = i.getAttribute("position"), e = i.getAttribute("uv");
  t.setUsage(Fr);
  let n = !1;
  function r(s, a, o, c) {
    if (!o && !n) return;
    n = !!o;
    const l = s * 0.0116 + 0.19 * Re(s * 5e-3) - a * 1.52, u = o * Math.min(1.24, c), f = o * (0.087 * Re(l - 0.48) + 0.026 * Re(2 * l - 0.92));
    for (let d = 0; d <= 12; d++) {
      const p = 1 - d / 12, v = u * (9e-3 + p * p * 0.094) * Re(l - 1.18 * p), E = 1 + f * (0.52 + 2.8 * p * (1 - p)), g = (p - 0.19) / (1 + f) - 0.31;
      for (let m = 0; m <= 10; m++) {
        const b = d * 11 + m, T = e.getX(b) - 0.5;
        t.setXY(b, T * E + v, g + T * T * f * (0.6 - p));
      }
    }
    t.needsUpdate = !0;
  }
  return { geometry: i, wobble: r };
}
function Lg(i) {
  const t = { value: new Yt(-1, 0) };
  return i.onBeforeCompile = (e) => {
    e.uniforms.candyFlash = t, e.fragmentShader = `uniform vec2 candyFlash;
` + e.fragmentShader.replace(
      "#include <map_fragment>",
      `
 #include <map_fragment>
 float d=abs(vMapUv.x+.21*(vMapUv.y-.5)-candyFlash.x);
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.987,.89),candyFlash.y*(1.-smoothstep(.0,.118,d)));
 `
    );
  }, t.value;
}
function Dg(i, t, e, n, r, s, a, o = !1) {
  const c = [], l = i.map((y, h) => {
    const { mark: _ } = y;
    if (!_.key && !_.held && !_.repeat) return null;
    let A = c.at(-1);
    if (!A || A.row !== y.row || A.mark !== _)
      A = {
        text: y.text,
        lastGlyph: y.time,
        mark: _,
        row: y.row,
        start: _.start,
        end: _.end,
        x: y.x,
        y: y.y,
        span: y.advance,
        power: 0,
        progress: 0
      }, c.push(A);
    else {
      const R = A.x - A.span * 0.5, P = y.x + y.advance * 0.5;
      A.text += y.text, A.lastGlyph = Math.max(y.time, A.lastGlyph), A.x = (R + P) * 0.5, A.y = (A.y + y.y) * 0.5, A.span = P - R;
    }
    const S = Lg(y.mesh.material), M = !o && (_.repeat || _.key) ? [0, 1].map((R) => {
      const P = new ye(
        y.mesh.geometry,
        new Ii({
          map: y.mesh.material.map,
          transparent: !0,
          depthTest: !1,
          depthWrite: !1,
          color: r[R ? 7 : 6]
        })
      );
      return P.visible = !1, P.renderOrder = 158 + R + h * 1e-4, e.add(P), P;
    }) : [];
    return { act: A, shine: S, copies: M };
  }), u = o ? [] : c.filter((y) => y.mark.key).slice(0, 6).map((y) => {
    const h = eu(y.text + "  " + y.text + "  " + y.text), _ = new Nl(h.image);
    _.colorSpace = He;
    const x = new ye(
      a,
      new Ii({ map: _, transparent: !0, depthWrite: !1, depthTest: !1 })
    );
    return x.visible = !1, x.renderOrder = 84, e.add(x), { a: y, face: x, ratio: h.ratio };
  }), f = n.make, d = !o && c.length ? Array.from(
    { length: 9 },
    (y, h) => f(e, h === 0 ? "star" : "pearl", h % 2 ? "#fff6dc" : r[7], 248 - h)
  ) : [], p = !o && c.length ? Array.from(
    { length: 12 },
    (y, h) => f(e, h % 3 === 0 ? "star" : "strand", h % 3 === 1 ? "#fffef3" : r[[6, 7, 2][h % 3]], 118 + h)
  ) : [], v = !o && c.some((y) => y.mark.held) ? [0, 1].map((y) => f(e, "hoop", y ? "#fffef4" : r[7], 133 + y)) : [], E = [...d, ...p, ...v];
  let g = 0;
  function m(y, h, _) {
    for (const O of E) O.visible = !1;
    let x, A = 0;
    for (const O of c) {
      const G = y - O.start, Z = O.end - O.start, { held: B, repeat: $ } = O.mark;
      O.progress = Bt(G / Math.max(120, Z));
      const Y = B ? Z : $ ? Math.min(435, Z) : Math.min(608, Math.max(245, Z));
      O.power = h * pt(G / (B ? 320 : $ ? 170 : 215)) * (1 - pt((G - Y + 48) / (B ? 282 : $ ? 214 : 304))), O.power && ((!x || O.power > x.power) && (x = O), A += O.power);
    }
    for (const { a: O, face: G, ratio: Z } of u) {
      const B = Bt((y - O.lastGlyph - 65) / 780), $ = Math.min(359, t * 1.85), Y = s % 2 ? 1 : -1;
      G.visible = B > 0 && B < 1 && O.power > 1e-3, G.visible && (G.scale.set($ * Z, $ * (0.6 + 0.4 * pt(B * 3)), 1), G.position.set(O.x * 0.53 + Y * (0.5 - B) * $ * 1.7, O.y > 0 ? -315 : 315, -196), G.rotation.z = Y * 0.156, G.material.opacity = 0.64 * _ * Bt(O.power) * pt(B * 4) * (1 - pt((B - 0.51) / 0.49)));
    }
    if (g = Bt(A), !x || _ <= 1e-3) return;
    const S = x, M = S.mark, R = y - S.start, P = S.progress, N = Bt(S.power), U = N * _, z = S.span * 0.55 + t * 0.21, F = t * 0.79, Q = s % 2 ? 1 : -1;
    function D(O, G, Z, B, $, Y = 1) {
      O.visible = !0;
      const ht = 1 - B / 1292;
      O.position.set(G * ht, Z * ht, B), O.scale.setScalar($ * ht), O.material.uniforms.alpha.value = U * Y;
    }
    if (M.key || M.repeat) {
      const O = 1 - (1 - Bt(R / 660)) ** 3;
      p.forEach((G, Z) => {
        const B = Z * Nn / 6 + 0.26 * O + s, $ = 0.85 + 0.61 * O;
        D(
          G,
          S.x + z * $ * Ls(B),
          S.y + F * $ * Re(B),
          -116 + 68 * Re(B),
          t * (0.109 + 0.071 * Re(O * Nn)) * N,
          1 - 0.41 * O
        ), G.rotation.set(0.5 * Ls(B), 0.3 * Re(B), B - Nn / 2), Z % 3 && (G.scale.y *= 1.94);
      });
    }
    if (M.held) {
      const O = R * 37e-4 * Q;
      v.forEach((G, Z) => {
        D(G, S.x, S.y, -92 - Z * 28, 1, 0.82);
        const B = (0.69 + 0.31 * N) * (1 + Z * 0.17);
        G.scale.set(1.45 * z * B, 1.56 * F * B, 0.41 * t), G.rotation.set(0.82 + 0.24 * Ls(O), 0.24 * Re(O), 0.24 * Re(O + Z * 0.57));
      }), d.forEach((G, Z) => {
        const B = O - Z * 0.123 * Q, $ = 158 * Re(B);
        G.renderOrder = $ > 0 ? 246 : 146, D(
          G,
          S.x + z * 1.21 * Ls(B),
          S.y + F * 1.04 * Re(B),
          $,
          t * (Z === 0 ? 0.188 : 0.076 * (1 - Z / 11)),
          1 - Z * 0.084
        ), G.rotation.set(0.46 * Re(B), B, B * 2);
      });
    } else if (M.repeat) {
      const O = M.repeat, G = c.find((B) => B.mark.repeat?.group === O.group && B.mark.repeat.beat === O.beat + 1), Z = G ? Bt(R / Math.max(1, G.start - S.start)) : P;
      d.forEach((B, $) => {
        const Y = Bt(Z - $ * 0.042), ht = mn(S.x, G?.x ?? S.x, pt(Y)), q = mn(S.y, G?.y ?? S.y, pt(Y)) + t * (0.71 + 0.47 * Re(Y * Nn));
        D(B, ht, q, 130 * Re(Y * Nn), t * ($ === 0 ? 0.205 : 0.064 * (1 - $ / 10)), 1 - $ * 0.09), B.rotation.set(0.3, Y * Nn, Y * Nn * 1.4);
      });
    }
  }
  function b(y, h, _, x, A) {
    const S = l[y];
    if (!S) return;
    const { act: M, shine: R } = S, { held: P, key: N, repeat: U } = M.mark, z = M.power, F = M.progress, Q = (h.x - M.x) / M.span;
    h.jelly?.wobble(x - M.start, Q, A * Bt(z), _.h / Math.max(1, _.w));
    const D = Re(Nn * (2 * F - Q * 0.91)), O = P ? 0.095 * D : U ? 0.175 * Re(Nn * F) : 0.067, G = z * (N ? 0.096 : P ? 0.064 : 0.074);
    _.x += (h.x - M.x) * G, _.y += t * z * O, _.z += z * (N ? 71 : P ? 44 : 58), _.rz += z * (P ? 0.054 * D : U ? 0.084 * (U.beat % 2 ? -1 : 1) : 0.031), _.w *= 1 + G, _.h *= 1 + G + (P ? 0.073 * z * D : 0);
    const Z = P ? F * 1.43 - 0.21 : F * 1.44 - 0.22;
    R.set(0.5 + ((Z - 0.5) * M.span - (h.x - M.x)) / Math.max(_.w, 1), 0.84 * Bt(z));
  }
  function T(y, h, _) {
    const x = l[y];
    if (!x) return;
    const A = h.mesh;
    x.copies.forEach((S, M) => {
      const R = Bt((_ - 38 * M) / 536);
      if (S.visible = A.visible && R > 0 && R < 1 && x.act.power > 1e-3, !S.visible) return;
      const P = (x.act.mark.repeat?.beat ?? 0) % 2 ? -1 : 1;
      S.position.copy(A.position), S.position.x -= t * (M + 1) * 0.14 * R, S.position.y += P * t * (0.24 + M * 0.18) * R, S.position.z -= R * (126 + M * 98), S.rotation.copy(A.rotation), S.rotation.z += P * 0.126 * R, S.scale.copy(A.scale), S.material.opacity = A.material.opacity * Bt(x.act.power) * (1 - pt(R)) * 0.6;
    });
  }
  return {
    animate: m,
    get light() {
      return g;
    },
    focus(y) {
      return fu(c, y, s);
    },
    pose: b,
    echo: T,
    dispose() {
      for (const { face: y } of u)
        y.material.map?.dispose(), y.material.dispose();
      for (const y of E) y.material.dispose();
      for (const y of l) y?.copies.forEach((h) => h.material.dispose());
    }
  };
}
const { sin: we, cos: ke, PI: nu } = Math, Br = nu * 2;
function Ig() {
  const i = Array.from({ length: 60 }, (t, e) => {
    const n = e * Br / 60, r = 1 + 0.175 * ke(n * 5);
    return new V(r * we(n), r * ke(n), 0.035 * we(n * 10));
  });
  return new Ks(new qo(i, !0), 120, 0.054, 10, !0);
}
function Ug(i) {
  const t = new Ci();
  t.renderOrder = 1, t.visible = !1, i.add(t);
  const e = { alpha: { value: 0 }, mist: { value: new ee() }, reach: { value: 1 }, clock: { value: 0 } }, n = new on({
    transparent: !0,
    uniforms: e,
    depthWrite: !0,
    vertexShader: `
  varying vec3 tint,eye,n;
  varying vec2 tex;
  void main(){
    vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);
    mat3 basis=mat3(instanceMatrix);
    vec3 local=normal/vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]));
    n=normalMatrix*basis*local;
    eye=-p.xyz;
    tex=uv;
    tint=instanceColor;
    gl_Position=projectionMatrix*p;
  }`,
    fragmentShader: `
   varying vec3 tint,eye,n;
   varying vec2 tex;
   uniform vec3 mist;
   uniform float alpha,reach,clock;
   void main(){
     float opacity=alpha*smoothstep(54.,428.,eye.z);
     if(opacity<.002)discard;
     vec3 norm=normalize(n),v=normalize(eye);
     float light=dot(norm,normalize(vec3(-.38,.72,.69)));
     float rim=pow(1.-clamp(dot(norm,v),0.,1.),2.9);
     vec3 color=mix(tint*vec3(.42,.33,.57),tint,smoothstep(-.75,.37,light));
     color=mix(color,vec3(1.,.965,.98),.46*smoothstep(.0,1.,light));
     vec3 r=reflect(-v,norm);
     float glint=smoothstep(.88,.994,dot(r,normalize(vec3(-.43,.76,.52))));
     float edge=.45*smoothstep(.65,.85,-r.y);
     color=mix(color,vec3(1.),min(1.,glint+edge+rim*.75));
     #ifdef RIBBON
     float stripe=cos(6.283185*(tex.y*9.+tex.x-clock*.54));
     float aa=clamp(fwidth(stripe)*.8,.015,.39);
     color=mix(color,vec3(1.,.978,.979),.83*smoothstep(.49-aa,.49+aa,stripe));
     #endif
     float fog=smoothstep(250.,reach,eye.z);
     gl_FragColor=vec4(mix(color,mist,.79*fog),opacity);
     #include <colorspace_fragment>
   }`
  }), r = new Xe(), s = new ee(), a = [], o = n.clone();
  o.uniforms = e, o.defines = { RIBBON: 1 };
  function c(S, M, R = n) {
    const P = new zh(S, R, M);
    return P.frustumCulled = !1, P.instanceMatrix.setUsage(Fr), P.setColorAt(0, s), P.instanceColor.setUsage(Fr), P.renderOrder = a.length, a.push(P), t.add(P), (N, U, z, F, Q, D = Q, O = Q, G = 0, Z = 0, B = 0) => {
      r.position.set(U, z, F), r.scale.set(Q, D, O), r.rotation.set(G, Z, B), r.updateMatrix(), P.setMatrixAt(P.count, r.matrix), P.setColorAt(P.count++, s.set(N));
    };
  }
  const l = c(new $s(1, 0.068, 12, 72), 28), u = c(Ig(), 14), f = c(new hi(1, 14, 10), 196), d = c(new Kr(0.5, 1, 4, 10), 110), p = c(new Kr(0.5, 1, 4, 10), 32, o), v = 14, E = 112, g = Array.from({ length: 6 }, () => {
    const S = new Oi(1, 1, v, E), M = S.getAttribute("position"), R = S.getAttribute("normal");
    return M.setUsage(Fr), R.setUsage(Fr), { position: M, normal: R, draw: c(S, 1, o) };
  }), m = new V(), b = new V(), T = new V(), y = new V(0, 1, 0), h = Array.from({ length: v + 1 }, (S, M) => [ke(Br * M / v), we(Br * M / v)]), _ = c(new hi(1, 8, 6), 104);
  function x(S, M, R, P, N, U, z, F, Q) {
    if (t.visible = (S.deep || S.drop) && R > 0.055 && R < 0.97, !t.visible) return;
    const { route: D, dir: O } = S, G = (M.z - S.z) * P, Z = pt((R - 0.055) / 0.233) * (1 - pt((R - 0.685) / 0.282)), B = Math.min(1.1, Math.max(0.58, Math.sqrt(Q / 1590)));
    t.position.set(S.x * Q * P, S.y * P, S.z * P), e.alpha.value = Z, e.mist.value.set(U[0]), e.reach.value = Math.max(4150, Math.abs(G) * 0.91), e.clock.value = z;
    for (const at of a) at.count = 0;
    const $ = "#fffdf6", Y = [N[6], U[7], N[3], U[6], N[7], $];
    if (S.drop) {
      e.alpha.value = pt((R - 0.105) / 0.205) * (1 - pt((R - 0.744) / 0.184)), og(
        D,
        O,
        (M.x - S.x) * Q * P,
        (M.y - S.y) * P,
        G,
        Q,
        Y,
        z,
        F,
        l,
        u,
        f,
        d,
        _,
        p
      ), A();
      return;
    }
    const ht = (D === _n ? 985 : D === Bn ? 811 : 743) * B;
    function q(at) {
      const dt = Po(D, O, Bt(at));
      return { x: dt.x, y: dt.y * P, z: G * at };
    }
    const et = D === ai ? 8 : D === yn ? 9 : D === wn ? 10 : 6;
    for (let at = 0; at < et; at++) {
      const dt = (at + 0.25) / et, { x: Rt, y: L, z: _t } = q(dt), ct = O * (at * 0.29 + z * 0.18), Et = ht * (1 + 0.095 * ke(ct * 4) + 0.045 * F), xt = Y[at % 5];
      if (D === ai)
        u(xt, Rt, L, _t, Et, Et, Et, 0, 0, ct), l($, Rt, L, _t - 46, Et * 1.254, Et * 1.254, Et * 0.55, 0, 0, ct);
      else if (D === wn || D === yn) {
        const Dt = D === yn ? 0.23 * we(ct * 2) : 0.08 * ke(ct);
        l(xt, Rt, L, _t, Et * 1.12, Et, Et, Dt, 0.07 * we(ct), ct), l($, Rt, L, _t + 106, Et * 1.21, Et * 1.08, Et * 0.45, Dt, 0.07 * we(ct), ct);
      } else D === En ? l(xt, Rt, L, _t, Et * 1.37, Et * 1.05, Et, 0.23 * ke(ct), 0, 0.1 * we(ct)) : D === Bn && l(xt, Rt, L, _t, Et * 1.16, Et * 0.91, Et, 0.29 * we(ct), 0.34 * ke(ct), ct * 2.65);
      if (D !== _n)
        for (let Dt = 0; Dt < 12; Dt++) {
          const mt = ct + Br * Dt / 12, Ft = Et * (D === ai ? 1.13 : 0.883);
          f(
            Dt % 3 ? $ : Y[(Dt + at) % 5],
            Rt + Ft * ke(mt),
            L + Ft * we(mt),
            _t + 49 * ke(mt * 3),
            B * (Dt % 3 ? 21 : 58)
          );
        }
    }
    const gt = D === Bn ? 6 : D === wn ? 5 : D === En || D === _n ? 4 : 3;
    function Lt(at, dt) {
      const Rt = q(dt), L = Br * at / gt + O * (D === Bn ? dt * 8.6 : D === ai ? dt * 3.15 : D === yn ? -dt * 4.4 : 0.38 * we(dt * nu)) + 0.06 * z, _t = ht * (D === Bn ? 0.91 : 1.21);
      return D === _n || D === En ? (Rt.x += (at % 2 ? 1 : -1) * _t * (at < 2 ? 0.57 : 1.1), Rt.y += _t * (at < 2 ? -0.58 : D === En ? -0.69 : 0.67)) : (Rt.x += _t * ke(L), Rt.y += _t * we(L)), Rt;
    }
    for (let at = 0; at < gt; at++) {
      const { position: dt, normal: Rt, draw: L } = g[at], _t = B * (D === Bn ? 45 : at % 2 ? 14 : 25);
      let ct = Lt(at, 0), Et = ct;
      for (let xt = 0; xt <= E; xt++) {
        const Dt = xt < E ? Lt(at, (xt + 1) / E) : ct;
        m.set(Dt.x - Et.x, Dt.y - Et.y, Dt.z - Et.z).normalize(), b.crossVectors(m, y).normalize(), T.crossVectors(b, m);
        for (let mt = 0; mt <= v; mt++) {
          const [Ft, Qt] = h[mt], ne = xt * (v + 1) + mt, I = Ft * b.x + Qt * T.x, w = Ft * b.y + Qt * T.y, X = Ft * b.z + Qt * T.z;
          Rt.setXYZ(ne, I, w, X), dt.setXYZ(ne, ct.x + _t * I, ct.y + _t * w, ct.z + _t * X);
        }
        Et = ct, ct = Dt;
      }
      dt.needsUpdate = !0, Rt.needsUpdate = !0, L(Y[at % 5], 0, 0, 0, 1);
    }
    for (let at = 0; at < 38; at++) {
      const dt = (at + 0.5) / 38, { x: Rt, y: L, z: _t } = q(dt), ct = at % 2 ? 1 : -1, Et = at * 2.399 + O * z * 0.39;
      if (D === _n || D === En) {
        const xt = 416 + 315 * (1 + we(at * 1.262)), Dt = B * (141 + 52 * ke(at * 2.1)), mt = Rt + ct * ht * (0.89 + 0.24 * we(at * 3.57)), Ft = L - 963 + xt * 0.47;
        d(Y[at % 5], mt, Ft, _t, Dt, xt, Dt, 0.08, 0.06, -ct * 0.19), f(at % 2 ? $ : N[2], mt + ct * xt * 0.16, Ft + xt * 0.96, _t, Dt * 0.41), D === _n && d(Y[(at + 1) % 5], mt, L + 1064, _t, Dt, xt * 0.71, Dt, 0, 0, -ct * 0.26);
      } else {
        const xt = ht * (1.43 + 0.51 * we(at * 2));
        d(Y[at % 5], Rt + ke(Et) * xt, L + we(Et) * xt, _t, 109, 244, 105, Et, 0.23, Et);
      }
    }
    for (let at = 0; at < 92; at++) {
      const dt = at * 0.61803399 % 1, { x: Rt, y: L, z: _t } = q(dt), ct = at * 2.39, Et = ht * (0.67 + 0.37 * (1 + we(at * 4.3))), xt = 3.1 + 2.3 * (1 + we(at * 9.7));
      _(
        at % 4 ? $ : Y[at % 5],
        Rt + Et * ke(ct),
        L + Et * we(ct),
        _t,
        xt,
        xt,
        88 + 137 * (1 + ke(at * 4.5))
      );
    }
    A();
  }
  function A() {
    for (const S of a)
      S.visible = S.count > 0, S.instanceMatrix.needsUpdate = !0, S.instanceColor.needsUpdate = !0;
  }
  return {
    frame: x,
    hide() {
      t.visible = !1;
    },
    dispose() {
      i.remove(t);
      for (const S of a)
        S.geometry.dispose(), S.dispose();
      o.dispose(), n.dispose();
    }
  };
}
function Ng(i, t, e) {
  const [, n, r, s, a, o] = e, c = [], l = t / 1600, u = Math.min(1, Math.sqrt(l)), f = (h, _, x, A, S, M, R, P, N, U = {}) => {
    c.push({ shape: h, color: _, x: x * l, y: A, z: S, w: M, h: R, angle: P, delay: N, ...U });
  }, d = (h, _, x, A, S, M, R = {}) => f("circle", h, _, x, A, S * 2 * u, S * 2 * u, 0, M, R), p = (h, _, x, A, S, M, R, P, N, U = 0) => f("arc", h, _, x, A, S * 2 * u, S * 2 * u, R, N, { radius: M * u, sweep: P, spin: U }), v = (h, _, x, A, S, M, R, P, N = {}) => f("bar", h, _, x, A, S, M, R, P, N), E = (h, _, x, A, S, M) => {
    A.forEach((R, P) => {
      const N = (P - (A.length - 1) / 2) * (M + 14);
      v(
        R,
        h - N * Math.sin(x),
        _ + N * Math.cos(x),
        -108 + P,
        S - P * 53,
        M,
        x,
        P * 0.09 + 0.06,
        { radius: M / 2 }
      );
    });
  }, g = [n, r, s, a, K], { sin: m, cos: b, PI: T } = Math, y = (h, _, x, A, S, M = "solid") => v(_, 0, x, -405 + h, 2450, A, S, -0.045 - h * 0.056, {
    radius: A / 2,
    print: M,
    pitch: 36,
    speed: 21
  });
  switch (i) {
    case 0:
      v(n, 0, -440, -495, 3200, 950, 0.24, -0.08), d(r, -622, 276, -375, 552, -0.17), d(K, -627, 265, -370, 480, 0.033, { print: "dots", pitch: 28, opacity: 0.85 }), v(s, 707, -403, -290, 1940, 520, 0.92, -0.48), v(K, 736, -372, -282, 1810, 155, 0.92, 0.215, { print: "stripes", pitch: 24, speed: 18 }), p(K, -480, 214, -244, 449, 10, 0.12, 0.88, 0.14, 0.13), p(a, 498, -230, -159, 388, 68, -1.36, 0.71, 0.02, -0.33), p(K, 498, -230, -146, 417, 8, -1.72, 0.61, 0.19, -0.33), E(648, 347, 0.19, [K, K, K], 552, 13);
      break;
    case 1:
      v(K, -190, -285, -498, 3050, 930, -0.32, -0.02, { print: "grid", pitch: 88, opacity: 0.52 });
      for (let h = 0; h < 4; h++) d(n, -930 + h * 615, -605 + h * 96, -440 + h, 453, -0.09 - h * 0.11);
      d(r, 639, 236, -386, 549, -0.2), p(s, 646, 260, -321, 445, 139, 1.5, 0.83, 0.061, 0.28), d(K, 734, 135, -231, 295, 0.26, { print: "check", pitch: 52, opacity: 0.54, speed: 27 }), v(a, -609, 290, -188, 1670, 137, 0.64, -0.36, { radius: 68 }), v(K, -652, 367, -185, 1610, 25, 0.64, -0.52, { radius: 12 }), v(K, -700, -349, -166, 794, 210, 0.14, 0.07, { print: "dots", pitch: 24 }), E(475, -328, 0.21, [K, s, K], 710, 28);
      break;
    case 2:
      d(n, -210, 45, -503, 912, -0.04), d(K, -206, 45, -460, 838, -0.22, { print: "dots", pitch: 32, opacity: 0.46 });
      for (let h = 0; h < 5; h++)
        p(
          [r, K, s, a, K][h],
          -253,
          59,
          -372 + h * 9,
          852 - 86 * h,
          [91, 16, 69, 31, 9][h],
          h * 1.28,
          0.62 + h * 0.045,
          h < 2 ? -0.11 - h * 0.17 : 0.04 + (h - 2) * 0.166,
          h % 2 ? 0.24 : -0.27
        );
      v(s, 664, -351, -241, 740, 834, -0.41, -0.44, { print: "stripes", pitch: 36, speed: 27 }), d(r, 744, -406, -175, 268, 0.04), E(-651, -331, -0.28, [a, K, a], 580, 20);
      break;
    case 3:
      v(n, 0, 0, -520, 3200, 1070, -0.49, -0.03, { print: "check", pitch: 98, opacity: 0.55, speed: 19 });
      for (let h = 0; h < 5; h++) {
        const _ = 0.27 + (h % 2 ? Math.PI : 0);
        v(
          [a, r, K, r, a][h],
          (-1) ** h * 520,
          (h - 2) * 221,
          -404 + h,
          2380,
          205,
          _,
          h % 2 ? -0.09 - h * 0.08 : 0.03 + h * 0.054,
          { radius: 102 }
        );
      }
      d(s, -612, 312, -295, 300, -0.42), d(K, -626, 298, -287, 252, 0.245, { print: "stripes", pitch: 27, speed: 18 }), p(o, 700, -297, -213, 340, 25, 0, 0.68, 0.06, -0.46), E(522, 380, 0.27, [K, o], 800, 16);
      break;
    case 4:
      for (let h = 0; h < 7; h++) {
        const _ = 1020 + 280 * Math.sin(h * 3.5);
        v(
          [r, n, s, n, n, a, r][h],
          (h - 3) * 320,
          (h % 2 ? 1 : -1) * (_ * 0.5 - 140),
          -456 + h,
          _,
          321,
          Math.PI * (h % 2 ? 0.56 : -0.44),
          h % 2 ? 0.03 + h * 0.046 : -0.02 - h * 0.076,
          { radius: 155 }
        );
      }
      d(K, 427, 203, -311, 571, 0.31, { print: "dots", pitch: 29, opacity: 0.75 }), p(K, -612, -349, -228, 382, 80, 0.9, 0.64, 0.01, 0.28), v(a, 579, 48, -186, 1170, 142, 1.23, 0.04, { print: "stripes", pitch: 22, speed: -18 }), E(-577, 364, -0.09, [o, K], 634, 12);
      break;
    case 5:
      v(n, 493, 201, -528, 2750, 1100, 0.77, -0.04), v(K, -120, -183, -496, 2600, 1700, 0.77, -0.2, { print: "grid", pitch: 96, opacity: 0.56 }), d(r, -691, -372, -391, 620, -0.18), d(s, 692, 380, -362, 530, -0.25), p(K, -663, -373, -336, 488, 56, 1.27, 0.79, -0.38, -0.28), p(a, 644, 288, -315, 513, 107, -0.4, 0.77, -0.44, 0.42);
      for (let h = 0; h < 5; h++)
        f("wave", K, 6, h * 41 - 336, -199 + h, 2380, 119, 0.035, 0.032 + h * 0.071, {
          radius: 10,
          pitch: 553,
          speed: 15
        });
      E(-656, 310, 0.52, [r, K, r], 540, 31);
      break;
    case 6:
      d(n, -493, -125, -490, 902, -0.08, { print: "rays", pitch: 23, speed: 24 });
      for (let h = 0; h < 3; h++) {
        const _ = (1370 - 228 * h) * u;
        f("flower", [a, s, r][h], 545, 200, -410 + 8 * h, _, _, 0.7 * h, -0.08 - h * 0.15, {
          radius: 8,
          spin: h % 2 ? 0.17 : -0.13
        });
      }
      f("flower", K, 539, 210, -361, 734 * u, 734 * u, 0.27, 0.064, {
        radius: 8,
        print: "dots",
        pitch: 27,
        spin: -0.13
      }), v(r, -304, -392, -222, 1810, 235, 0.21, -0.45, { radius: 115 }), v(K, -290, -396, -207, 1820, 181, 0.21, 0.16, { print: "steps", pitch: 84, speed: 19 }), p(a, -610, 320, -271, 244, 40, 0.2, 0.72, 0.042, -0.32);
      break;
    case 7:
      v(n, 0, 0, -460, 2400, 1650, 0.36, -0.07, { print: "warp", pitch: 128, speed: 19 });
      for (let h = 0; h < 7; h++) {
        const _ = (1440 - 182 * h) * u;
        f(
          "ticket",
          [K, s, r][h % 3],
          -458,
          92,
          -430 + h,
          _,
          _,
          -0.46 + h * 0.22,
          h < 3 ? -0.15 - h * 0.16 : 0.086 * (h - 3),
          { radius: _ * 0.22, spin: 0.096 }
        );
      }
      d(r, 777, -390, -285, 460, -0.4), d(o, 695, -420, -229, 310, 0.089, { print: "dots", pitch: 27, opacity: 0.77 }), E(581, 338, -0.11, [a, K, s], 970, 53);
      break;
    case 8:
      v(n, 0, 0, -505, 2640, 1360, -0.3, -0.035, { print: "steps", pitch: 130, speed: 33 });
      for (let h = 0; h < 7; h++)
        f(
          "shard",
          [a, r, K, s, a, K, r][h],
          (h - 3) * 336,
          Math.sin(h * 1.4) * 265,
          -401 + h,
          672 * l,
          1555,
          -0.42,
          h % 2 ? -0.1 - h * 0.05 : h * 0.067,
          { print: h === 2 ? "stripes" : "solid" }
        );
      v(o, 0, -322, -175, 2380, 43, -0.15, 0.22, { print: "dash", pitch: 73 }), E(-415, 319, 0.18, [K, r, K], 940, 15);
      break;
    case 9:
      d(r, 641, -85, -488, 648, -0.06), d(a, -820, 411, -471, 425, -0.16);
      for (let h = 0; h < 10; h++)
        f(
          "wave",
          [s, n, K, s, a][h % 5],
          0,
          (h - 5) * 134,
          -432 + h,
          2450,
          451,
          0.17,
          h % 2 ? -0.08 - h * 0.047 : h * 0.062,
          { radius: h % 3 ? 82 : 32, pitch: 1240, speed: -17 }
        );
      v(K, -589, -166, -202, 755, 1210, 0.54, -0.44, { print: "dots", pitch: 27, opacity: 0.75 }), p(o, 525, 276, -185, 253, 25, 0.46, 0.74, 0.19, 0.48);
      break;
    case 10:
      v(n, 0, 0, -494, 2350, 1450, 0.17, -0.08, { print: "grid", pitch: 68, opacity: 0.7 });
      for (let h = 0; h < 15; h++) {
        const _ = 550 + 345 * (1 + Math.cos(h * 1.42));
        v(
          [n, r, s, a, K][h % 5],
          (h - 7) * 146,
          -590 + _ * 0.28,
          -450 + h,
          _,
          116 * l,
          1.24,
          -0.055 - h * 0.035,
          { radius: 55, print: h % 4 === 1 ? "stripes" : "solid", pitch: 22, speed: 26 }
        );
      }
      p(r, -401, 322, -320, 428, 118, -1.3, 0.88, 0.02, 0.41), p(K, -401, 322, -319, 524, 25, 1.3, 0.87, 0.17, 0.35), d(K, 620, 266, -223, 236, 0.11, { print: "rays", pitch: 18, speed: -65 });
      break;
    case 11:
      for (let h = 0; h < 10; h++) {
        const _ = (h % 5 - 2) * 435, x = h < 5 ? 334 : -334;
        v([s, a, r, n][h % 4], _, x, -436 + h, 421 * l, 646, 0, -0.04 - h % 5 * 0.115, { radius: 67 }), p(K, _, x, -311 + h, 201, 49, 0.5 * Math.PI * h, 0.48, 0.05 + h % 5 * 0.094, 0.175);
      }
      v(K, 0, 0, -197, 2500, 182, -0.09, 0.17, { print: "dots", pitch: 23 });
      break;
    case 12:
      for (let h = 0; h < 6; h++)
        p(
          [a, K, s, r, K, n][h],
          0,
          -528,
          -451 + h,
          1120 - 84 * h,
          h === 1 ? 21 : 79,
          0,
          0.5,
          -0.04 - h * 0.063
        );
      for (let h = 0; h < 8; h++)
        d(h % 3 ? K : r, (h - 3.5) * 280, -532 + 67 * m(h * 2), -173 + h, 241 + 66 * b(h), 0.045 * h);
      break;
    case 13:
      for (let h = 0; h < 8; h++) {
        const _ = (h - 3.5) * 264, x = 166 - 84 * h + 150 * m(h * 0.9);
        v(g[h % 4], _, x - 503, -441 + h, 1390, 253 * l, T / 2, -0.045 * h - 0.02, { radius: 124 * l }), p(K, _, x + 68, -202 + h, 85, 11, 0, 0.5, 0.072 * h);
      }
      y(0, K, 367, 204, -0.16, "dots");
      break;
    case 14:
      for (const h of [-1, 1]) {
        y(h + 1, h === 1 ? r : s, h * 481, 496, 0.05), y(h + 2, K, h * 383, 43, 0.05, "dash");
        for (let _ = 0; _ < 9; _++)
          d(h === 1 ? n : a, (_ - 4) * 252, h * 562 + 13 * _, -280 + _, 158, 0.024 + _ * 0.044);
      }
      break;
    case 15:
      d(r, 0, 12, -436, 904, -0.04, { print: "rays", pitch: 15, speed: 8 }), d(s, 0, 0, -412, 563, -0.14), d(K, 0, 0, -407, 483, -0.28, { opacity: 0.59 });
      for (let h = 0; h < 8; h++)
        p(h % 2 ? K : a, 0, 0, -218 + h, 580 + h % 2 * 88, 21, h * T / 4, 0.093, 0.062 * h, 0.21);
      break;
    case 16:
      y(0, s, 0, 1600, 0.13, "grid");
      for (let h = 0; h < 7; h++)
        f(
          "wave",
          g[(h + 3) % 5],
          0,
          (h - 3) * 106,
          -345 + h,
          2570,
          498,
          0.07,
          h < 3 ? -0.06 * (h + 1) : 0.071 * h,
          { pitch: 1550, radius: h % 2 ? 34 : 84, speed: 11, print: h === 4 ? "dots" : "solid" }
        );
      for (let h = 0; h < 9; h++)
        d(K, (h - 4) * 216, 298 + 104 * m(h * 1.2), -149, 18 + 13 * b(h), 0.06 * h);
      break;
    case 17:
      for (const h of [-1, 1]) {
        d(h === 1 ? s : n, 758 * h, 274 * h, -461, 562, -0.035);
        for (let _ = 0; _ < 6; _++)
          p(
            _ % 2 ? K : r,
            758 * h,
            274 * h,
            -376 + _,
            538 - _ * 67,
            _ % 2 ? 6 : 37,
            0.65 * _,
            0.84,
            0.061 * _,
            h * (_ + 1) * 0.09
          );
        d(a, 758 * h, 274 * h, -222, 123, 0.31);
      }
      y(1, K, -76, 63, 0.24, "stripes");
      break;
    case 18:
      for (const h of [-1, 1])
        y(h + 1, h > 0 ? r : s, 0, 319, h * 0.39), y(h + 4, K, h * 171, 36, h * 0.39, "dash"), y(h + 6, h > 0 ? a : n, -h * 235, 81, h * 0.39), f("ticket", K, h * 518, h * 345, -197, 609 * l, 306, -h * 0.28, 0.22, { radius: 95 });
      break;
    case 19:
      y(0, r, 0, 1800, 0, "check");
      for (let h = 0; h < 6; h++) {
        const _ = (h - 2.5) * 345, x = h % 2 ? 1 : -1;
        v(g[h % 4], _, x * 524, -374 + h, 996, 272 * l, T / 2 + 0.08 * x, -0.05 - h * 0.065, {
          radius: 76
        }), f("shard", K, _ + x * 23, x * 163, -219, 120 * u, 164, 0.1, 0.07 * h), d(K, _, x * 365, -182, 35, 0.11 + 0.063 * h);
      }
      break;
    case 20:
      d(s, 0, 0, -477, 1054, -0.05, { print: "dots", pitch: 39 });
      for (let h = 0; h < 16; h++) {
        const _ = T * h / 8;
        d(
          g[(h + 1) % 5],
          1002 * b(_),
          653 * m(_),
          -379 + h,
          239 + 42 * b(5 * _),
          h % 2 ? -0.033 * h : 0.031 * h
        ), h % 2 === 0 && p(K, 1002 * b(_), 653 * m(_), -190, 167, 9, _ + T * 0.6, 0.32, 0.028 * h);
      }
      break;
    case 21:
      for (let h = 0; h < 6; h++) {
        const _ = (h % 3 - 1) * 681, x = h < 3 ? 338 : -338;
        v(g[h % 4], _, x, -460 + h, 643 * l, 632, 0.05, -0.06 * h - 0.04, { radius: 154 }), f("ticket", K, _, x, -288 + h, 582 * l, 570, 0.05, 0.06 * h, { radius: 133 }), d(K, _ - 166, x + 175, -182, 58, 0.12 + h * 0.04, { print: "stripes", pitch: 16 });
      }
      break;
    case 22:
      for (let h = 0; h < 13; h++) {
        const _ = T / 2 + (h - 6) * 0.184;
        v(g[h % 5], 865 * b(_), -747 + 865 * m(_), -450 + h, 1470, 186, _, -0.027 * h - 0.035, {
          radius: 89,
          print: h % 4 === 0 ? "stripes" : "solid",
          pitch: 22
        }), d(K, 1252 * b(_), -747 + 1252 * m(_), -191, 36, h * 0.042);
      }
      p(K, 0, -747, -201, 1080, 15, 0.22, 0.41, 0.08);
      break;
    case 23:
      for (let h = 0; h < 5; h++)
        p(g[h], 0, 558, -409 + h, 1194 - h * 81, h % 2 ? 26 : 73, T, 0.5, -0.07 * h - 0.03);
      for (let h = 0; h < 8; h++) {
        const _ = (h - 3.5) * 242, x = 200 + 207 * (1 + b(h * 1.78));
        v(K, _, 674 - x / 2, -208, x, 6, T / 2, 0.038 * h), f("diamond", h % 2 ? a : K, _, 674 - x, -193, 107, 156, 0, 0.11 + 0.053 * h, { spin: 0.13 });
      }
      break;
  }
  if (i >= 24 && i < 40) {
    const h = i === 39 ? K : a;
    switch (i) {
      case 24:
      case 30:
        for (let _ = 0; _ < 4; _++)
          v(K, _ % 2 ? 741 : -741, _ < 2 ? 405 : -405, -185, 545, 21, 0.19, -0.036 - _ * 0.113, {
            print: "dash",
            pitch: 42,
            speed: 31
          });
        break;
      case 26:
      case 37:
        for (let _ = 0; _ < 18; _++) {
          const x = (_ - 8.5) * 98;
          v(_ % 2 ? K : r, x, 412, -192 + _, 38 + 147 * (1 + m(_ * 2.6)), 19, T / 2, 0.025 * _, {
            radius: 9
          });
        }
        break;
      case 27:
      case 34:
      case 36:
        for (let _ = 0; _ < 3; _++)
          f("wave", K, 0, _ * 24 - 443, -184 + _, 2600, 106, 0.017, _ * 0.065 + 0.06, {
            radius: 10,
            pitch: 417,
            speed: 18
          });
        break;
      case 28:
        for (let _ = 0; _ < 3; _++) p(K, -695, 17, -168, 481 + 41 * _, 9, 1.4 * _, 0.31, 0.038 * _, 0.44);
        break;
      case 32:
      case 39:
        for (let _ = 0; _ < 7; _++)
          v(
            K,
            648 * m(_ * 1.33),
            _ % 2 ? 404 : -352,
            -160 + _,
            324 + _ * 55,
            12,
            i === 32 ? 0.26 : 0.41,
            0.055 * _,
            { print: "dash", pitch: 94, speed: 135 }
          );
        break;
      case 35:
        for (const _ of [-1, 1])
          for (let x = 0; x < 3; x++)
            v(K, _ * (583 + x * 83), -364, -155 + x, 1142, 8, _ * 0.92, 0.044 * x);
        break;
    }
    for (let _ = 0; _ < 12; _++) {
      const x = _ * T / 6 + i * 0.51, A = (_ % 3 ? 47 : 94) * u;
      f("diamond", _ % 3 ? K : h, 690 * b(x), 423 * m(x), 45 + _, A, A, x, 0.045 * _, {
        spin: _ % 2 ? 0.39 : -0.3
      });
    }
  }
  if (i >= 40) {
    const [h, _] = e.slice(6, 8);
    switch (i) {
      case 40:
        v(n, 0, 646, -527, 3300, 1140, 0.29, -0.02);
        for (let x = 0; x < 6; x++) {
          const A = -1040 + 409 * x, S = -537 + 145 * b(1.67 * x) + x * 25;
          d(g[x % 4], A, S, -420 + x, 412, -0.04 - 0.044 * x), p(K, A, S, -370 + x, 372, 9, 0.24, 0.43, 0.033 * x), v(K, A, 350 + x * 55, -295 + x, 641, 26, 0.29, 0.055 * x, { print: "dash", pitch: 101, speed: 22 });
        }
        for (let x = 0; x < 5; x++) {
          const A = 357 + x * 153;
          v(x % 2 ? K : r, A, 390 + x * 55, -294 + x, 385, 104, 0.29, -0.06 * x - 0.08, { radius: 52 });
        }
        break;
      case 41:
        d(_, -366, 230, -602, 695, -0.03, { opacity: 0.65 }), d(n, -234, 292, -591, 656, -0.07), d(K, -242, 298, -580, 618, -0.13, { print: "dots", pitch: 43 });
        for (let x = 0; x < 5; x++)
          p(
            [s, K, a, K, h][x],
            -88,
            638,
            -333 + x,
            990 + x * 48,
            x % 2 ? 12 : 39,
            3.33,
            0.49,
            -0.037 * (x + 1)
          );
        d(r, 757, 354, -188, 213, 0.041), p(K, 737, 353, -185, 257, 8, -0.43, 0.81, 0.09, 0.12);
        break;
      case 42:
        for (const x of [-1, 1]) {
          for (let A = 0; A < 4; A++)
            v(
              [a, K, r, s][A],
              x * 819,
              x * (462 + A * 75),
              -448 + A,
              1960,
              487,
              -0.46 + A * 0.114,
              -0.039 * (A + 1),
              { radius: 138 }
            );
          v(K, x * 630, x * 404, -305, 1486, 184, -0.25, 0.01, {
            print: "stripes",
            pitch: 45,
            radius: 92,
            speed: 13
          });
          for (let A = 0; A < 4; A++)
            v(
              A % 2 ? K : _,
              x * (847 - A * 105),
              -x * (50 + A * 96),
              -155 + A,
              419 - A * 51,
              15,
              -0.25,
              0.08 * A,
              { radius: 8 }
            );
        }
        break;
      case 43:
        for (const x of [-1, 1]) {
          const A = 676 * x, S = -286 * x;
          d(x > 0 ? _ : h, A, S, -451, 523, -0.04), d(x > 0 ? s : a, A, S, -442, 476, -0.12), d(K, A, S, -424, 430, -0.194, { print: "grid", pitch: 47 });
          for (let M = 0; M < 3; M++)
            p(K, A, S, -304 + M, 567 + 56 * M, M ? 6 : 19, x * 1.28 + M * 0.5, 0.56, M * 0.06, x * 0.111);
          v(K, 0, x * 388, -207, 1764, 14, -x * 0.176, 0.126, {
            print: "dash",
            pitch: 82,
            speed: x * 38
          });
        }
        break;
      case 44:
        for (const x of [-1, 1]) {
          v(x === 1 ? r : s, 0, x * 735, -539, 3320, 717, 0.09 * x, -0.03);
          for (let A = 0; A < 5; A++) {
            const S = [118, 26, 65, 15, 8][A];
            f(
              "wave",
              [x > 0 ? a : n, K, x > 0 ? h : _, K, K][A],
              0,
              x * (495 - A * 59),
              -451 + A,
              2920,
              227 + S * 2,
              0.081 * x,
              -0.04 - A * 0.064,
              { radius: S, pitch: 1664, speed: x * 3.1 }
            );
          }
        }
        break;
      case 45:
        for (let x = 0; x < 5; x++) {
          const A = 1032 - x * 143;
          d([_, r, K, a, n][x], 0, 12, -614 + x, A, -0.038 * (x + 1)), p(K, 0, 12, -595 + x, A - 39, 11, x * 1.8, 0.63, x * 0.042, x % 2 ? 0.13 : -0.15);
        }
        d(K, 0, 12, -498, 459, 0.01, { print: "rays", pitch: 41 });
        for (let x = 0; x < 12; x++) {
          const A = T * x / 6;
          v(K, 669 * b(A), 525 * m(A), -168 + x, 229, 16, A, x * 0.031, { radius: 8 });
        }
        break;
    }
    for (let x = 0; x < 12; x++) {
      const A = x * T / 6 + i * 0.8, S = (x % 3 === 0 ? 85 : 42) * u;
      f("diamond", x % 4 ? K : h, 704 * b(A), 411 * m(A), 7 + x, S, S, A, 0.04 * x, {
        spin: x % 2 ? 0.22 : -0.23
      });
    }
  }
  return c.map((h) => ({ ...h, opacity: (h.opacity ?? 1) * (h.print?.length ? 0.53 : h.z < -300 ? 0.68 : 0.78) }));
}
function Fn(i, t, e) {
  const n = t * Math.min(e, 1 - e), r = (s) => {
    const a = (s + (i + 720) % 360 / 30) % 12;
    return Math.round(255 * (e - n * Math.max(-1, Math.min(a - 3, 9 - a, 1)))).toString(16).padStart(2, "0");
  };
  return "#" + r(0) + r(8) + r(4);
}
function Fg(i) {
  const t = parseInt(i.slice(1), 16), e = t >> 16, n = t >> 8 & 255, r = t & 255, s = Math.max(e, n, r), a = s - Math.min(e, n, r);
  return { hue: ((a ? 60 * (s === e ? (n - r) / a : s === n ? 2 + (r - e) / a : 4 + (e - n) / a) : 0) + 360) % 360, range: a };
}
function Og(i, t, e, n, r = null) {
  if (t === 5 && r)
    return Tg(r);
  const s = [
    [342, 22, 198, 266],
    [188, 221, 340, 263],
    [264, 313, 182, 215],
    [32, 352, 163, 322],
    [326, 280, 30, 206],
    [213, 171, 312, 254]
  ];
  let [a, o, c, l] = s[t >= 0 && t < 4 ? t : i % s.length], u = 0.73;
  if (t === 4) {
    const d = e ? [e.dominant, ...e.palette].map(Fg) : [], p = d.find((m) => m.range > 23), v = p?.hue ?? (n >>> 0) % 360, g = d.map((m) => ({ d: (m.hue - v + 540) % 360 - 180, r: m.range })).find((m) => m.r > 20 && Math.abs(m.d) > 14 && Math.abs(m.d) < 50)?.d ?? 32;
    a = v + [0, 9, -8, 5, -12, 3][i % 6], o = a + g, c = a - g * 0.89, l = a + g * 0.56, u = p?.range ? Math.min(0.76, 0.52 + p.range / 820) : 0.48;
  }
  const f = t === 4 ? a - 19 : l;
  return [
    Fn(a, u, 0.895),
    Fn(a, u, 0.772),
    Fn(o, u + 0.03, 0.827),
    Fn(c, u - 0.06, 0.797),
    Fn(l, u - 0.13, 0.712),
    Fn(f, 0.38, 0.455),
    Fn(a, u, 0.562),
    Fn(t === 4 ? o : l, u - 0.04, 0.596),
    Fn(f, 0.37, 0.315)
  ];
}
function Bg(i, t = !1) {
  const e = i[0].index !== null, n = new Set(Object.keys(i[0].attributes)), r = new Set(Object.keys(i[0].morphAttributes)), s = {}, a = {}, o = i[0].morphTargetsRelative, c = new cn();
  let l = 0;
  for (let u = 0; u < i.length; ++u) {
    const f = i[u];
    let d = 0;
    if (e !== (f.index !== null))
      return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index " + u + ". All geometries must have compatible attributes; make sure index attribute exists among all geometries, or in none of them."), null;
    for (const p in f.attributes) {
      if (!n.has(p))
        return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index " + u + '. All geometries must have compatible attributes; make sure "' + p + '" attribute exists among all geometries, or in none of them.'), null;
      s[p] === void 0 && (s[p] = []), s[p].push(f.attributes[p]), d++;
    }
    if (d !== n.size)
      return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index " + u + ". Make sure all geometries have the same number of attributes."), null;
    if (o !== f.morphTargetsRelative)
      return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index " + u + ". .morphTargetsRelative must be consistent throughout all geometries."), null;
    for (const p in f.morphAttributes) {
      if (!r.has(p))
        return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index " + u + ".  .morphAttributes must be consistent throughout all geometries."), null;
      a[p] === void 0 && (a[p] = []), a[p].push(f.morphAttributes[p]);
    }
    if (t) {
      let p;
      if (e)
        p = f.index.count;
      else if (f.attributes.position !== void 0)
        p = f.attributes.position.count;
      else
        return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index " + u + ". The geometry must have either an index or a position attribute"), null;
      c.addGroup(l, p, u), l += p;
    }
  }
  if (e) {
    let u = 0;
    const f = [];
    for (let d = 0; d < i.length; ++d) {
      const p = i[d].index;
      for (let v = 0; v < p.count; ++v)
        f.push(p.getX(v) + u);
      u += i[d].attributes.position.count;
    }
    c.setIndex(f);
  }
  for (const u in s) {
    const f = ol(s[u]);
    if (!f)
      return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed while trying to merge the " + u + " attribute."), null;
    c.setAttribute(u, f);
  }
  for (const u in a) {
    const f = a[u][0].length;
    if (f === 0) break;
    c.morphAttributes = c.morphAttributes || {}, c.morphAttributes[u] = [];
    for (let d = 0; d < f; ++d) {
      const p = [];
      for (let E = 0; E < a[u].length; ++E)
        p.push(a[u][E][d]);
      const v = ol(p);
      if (!v)
        return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed while trying to merge the " + u + " morphAttribute."), null;
      c.morphAttributes[u].push(v);
    }
  }
  return c;
}
function ol(i) {
  let t, e, n, r = -1, s = 0;
  for (let l = 0; l < i.length; ++l) {
    const u = i[l];
    if (t === void 0 && (t = u.array.constructor), t !== u.array.constructor)
      return console.error("THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.array must be of consistent array types across matching attributes."), null;
    if (e === void 0 && (e = u.itemSize), e !== u.itemSize)
      return console.error("THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.itemSize must be consistent across matching attributes."), null;
    if (n === void 0 && (n = u.normalized), n !== u.normalized)
      return console.error("THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.normalized must be consistent across matching attributes."), null;
    if (r === -1 && (r = u.gpuType), r !== u.gpuType)
      return console.error("THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.gpuType must be consistent across matching attributes."), null;
    s += u.count * e;
  }
  const a = new t(s), o = new an(a, e, n);
  let c = 0;
  for (let l = 0; l < i.length; ++l) {
    const u = i[l];
    if (u.isInterleavedBufferAttribute) {
      const f = c / e;
      for (let d = 0, p = u.count; d < p; d++)
        for (let v = 0; v < e; v++) {
          const E = u.getComponent(d, v);
          o.setComponent(d + f, v, E);
        }
    } else
      a.set(u.array, c);
    c += u.count * e;
  }
  return r !== void 0 && (o.gpuType = r), o;
}
const { sin: pe, cos: _e, PI: nn } = Math;
function zg() {
  const i = new hi(1, 60, 24), t = i.attributes.position;
  for (let e = 0; e < t.count; e++) {
    const n = t.getX(e), r = t.getY(e), s = t.getZ(e), a = 0.8 + 0.207 * Math.cos(5 * Math.atan2(n, r)) * (1 - s * s);
    t.setXYZ(e, n * a, r * a, s * 0.42);
  }
  return i.computeVertexNormals(), i;
}
function cl(i) {
  const t = Array.from({ length: 65 }, (r, s) => {
    const a = s / 64, o = a * nn * (i ? 3.4 : 2.23);
    return i ? new V(2 * a - 1, 0.224 * pe(o), 0.22 * _e(o)) : new V(0.78 * _e(o), 0.78 * pe(o), 0.9 * (a - 0.5));
  }), e = i ? 0.082 : 0.119, n = (r) => new hi(e, 16, 12).translate(r.x, r.y, r.z);
  return Bg([
    new Ks(new qo(t), 92, e, 16, !1),
    n(t[0]),
    n(t[64])
  ]);
}
function kg() {
  const i = {
    bubble: new hi(1, 48, 32),
    pearl: new hi(1, 32, 20),
    hoop: new $s(0.804, 0.196, 20, 68),
    coil: cl(!1),
    curl: cl(!0),
    star: zg(),
    strand: new Kr(0.34, 1.32, 8, 16)
  };
  function t(e, n, r, s) {
    const a = new on({
      defines: n === "bubble" ? { SOAP: 1 } : {},
      uniforms: { sugar: { value: new ee(r) }, alpha: { value: 1 } },
      transparent: !0,
      vertexShader: `varying vec3 norm,eye;
   void main(){
    vec4 p=modelViewMatrix*vec4(position,1.);
    norm=normalMatrix*normal;eye=-p.xyz;
    gl_Position=projectionMatrix*p;
   }`,
      fragmentShader: `varying vec3 norm,eye;
   uniform vec3 sugar;
   uniform float alpha;
   void main(){
    vec3 n=normalize(norm),v=normalize(eye);
    float rim=pow(1.-clamp(dot(n,v),0.,1.),2.1);
    float diffuse=dot(n,normalize(vec3(-.4,.8,.63)));
    vec3 base=mix(sugar*vec3(.50,.36,.62),sugar,smoothstep(-.76,.37,diffuse));
    base=mix(base,vec3(1.,.966,.953),.49*smoothstep(.12,1.,diffuse));
    vec3 r=reflect(-v,n);
    float stripe=smoothstep(.902,.984,dot(r,normalize(vec3(-.52,.63,.61))));
    float shine=smoothstep(.965,.99,dot(r,normalize(vec3(-.20,.79,.58))));
    float reflection=.48*smoothstep(.518,.74,-r.y);
    vec3 lit=mix(base,vec3(1.,.911,1.),min(1.,rim*.8+reflection));
    lit=mix(lit,vec3(1.),min(1.,stripe+shine));
    #ifdef SOAP
    // Thin-film colour shifts with the viewing angle. Two elongated
    // reflections distinguish the shell from the opaque sugar beads.
    float grazing=1.-clamp(dot(n,v),0.,1.);
    vec3 film=.68+.32*cos(vec3(0.,2.1,4.2)+grazing*8.+n.y*2.);
    float light=smoothstep(.91,.999,dot(normalize(vec3(n.x,n.y*.64,n.z)),normalize(vec3(-.55,.46,.69))));
    float arc=(1.-smoothstep(.025,.075,abs(grazing-.43)))*smoothstep(.32,.7,-n.y);
    float edge=smoothstep(.53,.94,grazing);
    vec3 shell=mix(mix(sugar,film,.59),vec3(1.),clamp(light*2.+edge+arc,0.,1.));
    gl_FragColor=vec4(shell,alpha*clamp(.09+.49*grazing+edge+light+.87*arc,0.,.92));
    #else
    gl_FragColor=vec4(lit,alpha);
    #endif
    #include <colorspace_fragment>
   }`
    }), o = new ye(i[n], a);
    return o.renderOrder = s, e.add(o), o;
  }
  return {
    make: t,
    dispose() {
      Object.values(i).forEach((e) => e.dispose());
    }
  };
}
function Hg(i, t, e, n, r) {
  const s = Array.from(
    { length: 5 },
    (a, o) => i.make(t, o ? "pearl" : "star", o % 2 ? "#fffaf1" : n[6], 188 - o)
  );
  for (const a of s) a.material.depthWrite = !1;
  return {
    update(a, o) {
      s.forEach((c, l) => {
        const u = o > 1e-3 ? e.tip(a - l * 29) : null;
        if (c.visible = !!u && u.alpha > 5e-3, !u || !c.visible) return;
        const f = 1 - u.z / 1292;
        c.position.set(u.x * f, u.y * f, u.z), c.rotation.set(0.21 * Math.sin(a * 6e-3), 0.32 * u.jump, a * 28e-4 + u.jump);
        const d = Math.max(10, Math.min(32, r * 0.142));
        c.scale.setScalar(f * d * (l ? 0.47 - 0.068 * l : 1 + 0.19 * u.jump)), c.material.uniforms.alpha.value = o * u.alpha * (l ? (0.9 - 0.14 * l) * (0.15 + 0.85 * u.jump) : 1);
      });
    },
    dispose() {
      for (const a of s) a.material.dispose();
    }
  };
}
function Gg(i, t, e, n, r, s, a) {
  const { make: o } = i, c = n % 2 ? 1 : -1, l = Math.min(1, Math.sqrt(r / 1480)), u = Array.from({ length: a >= 24 ? 10 : 14 }, (m, b) => {
    const T = b > 2 && b % 3 === 1, y = ["coil", "hoop", "curl", "star"], h = b < 3 ? y[(n + b + a) % 4] : b % 5 === 0 ? "star" : b % 4 === 0 ? "strand" : "pearl", _ = o(t, h, s[[6, 7, 2, 3, 1][(n + b) % 5]], T ? 242 : 63 + b), x = b * 2.4 + n * 1.42 + a * 0.24, A = [
      [
        [0.423, 291],
        [-0.426, -236],
        [0.255, -433]
      ],
      [
        [-0.37, -330],
        [0.39, -262],
        [-0.25, 404]
      ],
      [
        [0.43, 0],
        [-0.4, 120],
        [0.09, 436]
      ],
      [
        [-0.415, 300],
        [0.318, 367],
        [0.15, -422]
      ]
    ][a % 4], S = b < 3 ? A[b][0] * r * c : r * 0.462 * _e(x), M = b < 3 ? A[b][1] * c : 444 * pe(x), R = T ? 196 + b * 7 : b < 3 ? -132 + b * 49 : -180 + 22 * b, P = (b < 3 ? [278, 198, 147][b] : 23 + 23 * (1 + _e(x * 3.1))) * l * (a >= 24 ? 0.71 : 1);
    return { mesh: _, x: S, y: M, z: R, r: P, angle: x };
  }), f = Array.from(
    { length: a >= bi ? 8 : 0 },
    (m, b) => o(t, "bubble", s[1 + b % 4], b % 3 === 0 ? 245 : 74 + b)
  ), d = Array.from(
    { length: 17 },
    (m, b) => o(
      e,
      b < 3 ? "hoop" : b % 4 === 0 ? "star" : "pearl",
      b === 1 ? "#fffafa" : s[[6, 7, 2, 3][b % 4]],
      105 + b
    )
  ), p = Array.from({ length: 4 }, () => [
    o(t, "star", s[7], 252),
    o(t, "pearl", "#fff7de", 253),
    o(t, "hoop", s[6], 142)
  ]);
  function v(m, b, T, y, h, _, x, A, S, M) {
    f.forEach((R, P) => {
      const N = y * (0.46 + 0.06 * (P % 3)) + P * 2.39 + n, U = P * nn * 0.25 + a * 1.6, z = pt((m - 0.056 * P) / 0.48) * (1 - pt((T - 0.028 * P) / 0.66));
      if (R.visible = z > 1e-3, !R.visible) return;
      const F = (P % 3 === 0 ? 201 : -203) + M * 85 * _e(N), Q = 1 - F / 1292, D = r * (0.431 * _e(U) + M * 0.031 * pe(N)), O = 392 * pe(U) + M * 68 * _e(N * 0.92), G = A * Math.exp(-((D - _) ** 2 + (O - x) ** 2) / 279e3);
      R.position.set(D * Q, (O + G * 47) * Q, F);
      const Z = l * Q * z * ([122, 49, 79, 48, 146, 39, 81, 61][P] + G * 12);
      R.scale.setScalar(Z), R.material.uniforms.alpha.value = z * S;
    }), u.forEach(({ mesh: R, x: P, y: N, z: U, r: z, angle: F }, Q) => {
      const D = Q < 3 ? Bt((m - 0.17 - 0.13 * Q) / 0.56) : Bt((b - 0.042 * (Q - 3)) / 0.32), O = pt((T - 0.04 * (Q % 5)) / 0.68);
      if (R.visible = D > 0 && O < 1, !R.visible) return;
      const G = Zr(D, 0.9), Z = pe(y * 0.93 + F), B = A * Math.exp(-((P - _) ** 2 + (N - x) ** 2) / 46e4), $ = 1 + B * 0.25 + h * 0.044;
      R.position.set(
        P * (1 + 0.32 * (1 - G) + O * 0.42) + 24 * Z,
        N * (1 + 0.24 * (1 - G)) + 23 * _e(F + y) + B * 36,
        U + Z * 49 + B * 126
      ), M && (R.position.x += M * r * 0.038 * _e(F + y * 0.67), R.position.y += M * 83 * pe(F + y * 0.69), R.position.z += M * 98 * pe(F + y * 0.55)), R.rotation.set(
        0.48 * Z + 0.55,
        0.66 * _e(y * 0.72 + F) + 0.31 + 2 * (1 - G),
        F + y * (Q % 2 ? -0.23 : 0.34) + O * 1.6 + B * 0.53
      ), R.scale.setScalar(Math.max(0.01, z * G * (1 - O) * $)), R.material.uniforms.alpha.value = S;
    }), p.forEach((R) => R.forEach((P) => P.visible = !1));
  }
  function E(m, b, T, y, h, _, x, A) {
    const [S, M, R] = p[m], P = (n + A) % 2 ? 1 : -1;
    S.material.uniforms.sugar.value.set(s[P === 1 ? 6 : 7]), R.material.uniforms.sugar.value.set(s[P === 1 ? 7 : 6]);
    const N = _ * nn, U = pt(_), z = pe(N), F = Math.max(h * 0.64, y * 0.55);
    for (const [Q, D] of [S, M].entries()) {
      const O = U - 0.13 * Q, G = h * (Q ? 0.079 : 0.189) * Zr(Bt(_ * 2.8)) * (1 - pt((_ - 0.55) / 0.45));
      D.visible = G > 0.1;
      const Z = 100 + 52 * z, B = 1 - Z / 1292;
      D.position.set((b + F * (2 * O - 1)) * B, (T + P * h * (0.65 + 0.24 * pe(O * nn))) * B, Z), D.rotation.set(pe(N * 2) * 0.7, _e(N) * 0.5, P * (O * 2.7 - 0.4)), D.scale.setScalar(G), D.material.uniforms.alpha.value = x;
    }
    R.visible = !0, R.position.set(b, T, -41 - 56 * U), R.rotation.set(P * (0.94 - 0.54 * z), 0.46 * _e(N), P * (0.24 - 0.43 * U)), R.scale.set(F * (0.68 + 0.94 * U), h * (0.58 + 0.73 * U), h * 0.55), R.material.uniforms.alpha.value = x * 0.74 * (1 - pt(_));
  }
  function g(m, b, T, y, h, _) {
    const x = Zo(m), A = m === fi || m === _r;
    d.forEach((S, M) => {
      const R = M < 3, P = R ? 0.24 + M * 0.25 : (M - 3) / 14, N = M * 2.4 + b * 1.53, U = pe(nn * Bt((b - 0.025 - P * 0.083) / 0.846)), z = x ? 322 + 136 * (M % 3) : 150 + 150 * (M % 3), F = Jl(m, h, P, r);
      let Q = T * (P - 0.5), D = R ? 132 : z * pe(N), O = y * (P - 0.5), G = R ? 1.02 : N, Z = 0.35 * pe(N), B = N, $ = R ? 139 : 20 + M % 5 * 11;
      if (No(m)) {
        const Y = N * 0.68 + h * b * 0.64;
        D = (R ? 238 : 192 + M % 4 * 66) * _e(Y), O += 131 * pe(Y), R && ($ = [102, 179, 129][M], G = 0.47 + 0.54 * pe(Y), Z = 0.81 * _e(Y), B = 0.36 * Y);
      } else if (x)
        Q = R ? 0 : z * _e(N), D = R ? 0 : z * pe(N), R && ($ = Math.min(r * 0.46, 630), G = 0.19 * _e(N)), m === Ui && (B = -N, $ *= 1.38 - 0.72 * b, Z *= 1.8), m === Er && (Q = (M % 2 ? 1 : -1) * (R ? r * 0.36 * b : r * (0.09 + 0.31 * b)), D = R ? 0 : (P - 0.5) * 976, Z = 1.14, $ *= 0.75), m === vn && ($ *= 0.52, Q += r * 0.14 * pe(2 * nn * P), D += 132 * _e(2 * nn * P));
      else if (m === gr || m === as) D = R ? 88 * _e(P * nn) : D;
      else if (A) {
        const Y = (R ? M / 3 : P) * nn * 2 + h * b * 2.55;
        Q = _e(Y) * r * 0.43, D = pe(Y) * 370, O = pe(Y) * 318, R && ($ = 236, G = m === fi ? 0.33 : 1.21);
      } else m === Ni || m === vr || m === xr ? (D = R ? 0 : 83 * pe(P * nn * 4), B = h * nn * P, G = R ? 0.45 : G) : m === Qr ? (D = (M % 2 ? 1 : -1) * (R ? 263 : 421), Z = 1.16, G = 0.1) : m === os && (D = -173 + 68 * _e(P * nn * 4), O += M % 2 ? 145 : -145, G = 1.31);
      Q += F.x * _e(_) + F.y * pe(_), D += F.y * _e(_) - F.x * pe(_), S.visible = U > 0.01, S.scale.setScalar($ * (R ? 0.65 + 0.44 * U : U)), S.position.set(Q, D, O + F.z), S.rotation.set(G, Z, B), S.material.uniforms.alpha.value = U * U * (R ? 0.69 : 0.95) * (1 - pt((b - 0.51) / 0.28));
    });
  }
  return {
    decorate: v,
    accent: E,
    passage: g,
    dispose() {
      for (const m of [...u.map((b) => b.mesh), ...f, ...d, ...p.flat()]) m.material.dispose();
    }
  };
}
function Vg(i, t) {
  const e = {
    paper: { value: new ee() },
    sun: { value: new ee() },
    ice: { value: new ee() },
    drift: { value: new Yt() },
    time: { value: 0 },
    aspect: { value: 1 },
    light: { value: 0 }
  }, n = new on({
    depthWrite: !1,
    depthTest: !1,
    uniforms: e,
    vertexShader: `varying vec2 v;
 void main(){ v=uv; gl_Position=vec4(position.xy*2.,.999,1.); }`,
    fragmentShader: `uniform vec3 paper,sun,ice;
 uniform vec2 drift;
 uniform float time,aspect,light;
 varying vec2 v;
 void main(){
 vec2 p=v-.5;
 vec3 base=mix(paper,sun,smoothstep(.0,1.25,length(p-vec2(.4,.28))));
 base=mix(base,ice,.72*exp(-4.*dot(p+vec2(-.31,.23),p+vec2(-.31,.23))));
 float glow=.37*exp(-3.*dot(p,p));
 p.x*=aspect;
 for(int i=0;i<2;i++){
  float scale=3.5+4.*float(i);
  vec2 q=(p+drift*.19)*scale+vec2(.11,-.15)*time;
  vec2 id=floor(q);
  vec2 h=fract(sin(vec2(dot(id,vec2(17.89,93.71)),dot(id,vec2(77.78,16.84))))*3198.146);
  vec2 d=fract(q)-.28-.44*h;
  float r=length(d);
  glow+=(1.-smoothstep(.016,.06+.122*h.y,r))*(.12+.24*h.x);
  glow+=.34*exp(-1800.*r*r);
 }
 gl_FragColor=vec4(mix(base,vec3(1.),clamp(glow+.13*light,0.,1.)),1.);
 #include <colorspace_fragment>
 }`
  }), r = new ye(t, n);
  r.frustumCulled = !1, r.renderOrder = -2e3, i.add(r);
  const s = new ee();
  return {
    update(a, o, c, l, u, f, d, p) {
      e.paper.value.set(a[0]).lerp(s.set(o[0]), c), e.sun.value.set(a[1]).lerp(s.set(o[1]), c), e.ice.value.set(a[3]).lerp(s.set(o[3]), c), e.time.value = l, e.light.value = p, e.aspect.value = u, e.drift.value.set(f, d);
    },
    // Folia 的透明背景模式：连天空背景一起关掉，只留文字与译文框。
    setVisible(a) {
      r.visible = a;
    },
    dispose() {
      n.dispose();
    }
  };
}
const { sin: ae, cos: Ie } = Math;
function Wg(i) {
  const t = new Xm({ canvas: i, antialias: !1, alpha: !0, powerPreference: "high-performance" }), e = new Fh(), n = new rn(46, 1, 10, 34e3), r = new Oi();
  let s = !1, a;
  const o = kg(), c = Vg(e, r);
  let l = [], u = [], f = null, d = null, p = "", v = !0, E = -1, g = -1, m = "", b = [], T = [], y = -1, h = -1, _ = [], x = -1, A = -1, S = 0, M = 1600, R = [], P = null;
  const N = (B) => {
    const $ = new Nl(B);
    return $.colorSpace = He, new Ii({ map: $, transparent: !0, depthWrite: !1, depthTest: !1 });
  }, U = (B) => {
    B.map?.dispose(), B.dispose();
  };
  function z(B) {
    const $ = new Ci(), Y = R[B];
    e.add($);
    const ht = u[B], q = _[B] >= bi, et = s ? [] : Ng(_[B], M, ht).map((nt) => Fa($, r, nt)), gt = [], Lt = (nt, ot) => {
      const St = N(nt);
      gt.push(St);
      const tt = new ye(r, St);
      return tt.renderOrder = ot, $.add(tt), tt;
    }, at = R[B + 1]?.timeMs ?? 1 / 0, { glyphs: dt, bottom: Rt, em: L } = Rg(
      Y,
      M,
      B,
      ht,
      _[B],
      p,
      P?.title ?? "",
      at,
      v,
      h,
      d?.wordColors
    ), _t = dt.map((nt, ot) => {
      const St = Lt(nt.image, 200 + ot * 1e-3), tt = nt.mark.held && v ? Pg() : void 0;
      tt && (St.geometry = tt.geometry);
      const bt = new ye(
        St.geometry,
        new Ii({
          map: St.material.map,
          color: ht[5],
          transparent: !0,
          depthTest: !1,
          depthWrite: !1
        })
      );
      return $.add(bt), { ...nt, mesh: St, shell: bt, jelly: tt };
    }), ct = !s && !q && _[B] >= ri ? eg(_[B], _t, M, L, ht, Lt, $, o) : null, Et = Y.translation?.trim() ? Cg(Y.translation.trim(), M, ht[8]) : null, xt = Et ? Lt(Et.image, 280) : null, Dt = [];
    for (let nt = 0; nt < _t.length; ) {
      const ot = _t[nt];
      let St = nt, tt = 0, bt = 0, kt = 0, At = 0, vt = ot.end;
      for (; St < _t.length && _t[St].onset === ot.onset && _t[St].row === ot.row; )
        tt += _t[St].x, bt += _t[St].y, kt += _t[St].depth, At += _t[St].rot, vt = Math.max(vt, _t[St].end), St++;
      Dt.push({
        row: ot.row,
        depth: kt / (St - nt),
        angle: At / (St - nt),
        held: ot.mark.held,
        featured: ot.mark.key || ot.mark.held || !!ot.mark.repeat,
        span: Math.abs(_t[St - 1].x - ot.x) + (_t[St - 1].advance + ot.advance) * 0.5,
        x: tt / (St - nt),
        y: bt / (St - nt),
        onset: ot.onset,
        end: vt
      }), nt = St;
    }
    const mt = pu(Dt, M, L, T[B], l[B].dir), Ft = s ? null : Hg(o, $, mt, ht, L), Qt = _t.reduce((nt, ot) => Math.max(nt, ot.time), Y.timeMs), ne = Dg(_t, L, $, o, ht, B, r, s), I = !s && !q && !ct && B % 3 !== 2 && M > 820 ? eu(Y.text) : null, w = I ? Lt(I.image, -144) : null, X = _[B] % 6, st = s ? [] : Array.from(
      { length: 4 },
      () => Array.from({ length: 3 }, (nt, ot) => {
        const St = [K, ht[2], K][ot], tt = ["arc", "bar", "diamond", "wave", "circle", "tick"][X], bt = L * (1.58 + 0.24 * ot);
        return Fa($, r, {
          shape: tt,
          color: St,
          x: 0,
          y: 0,
          w: bt,
          h: tt === "wave" ? L * 0.23 : tt === "bar" ? 12 : bt,
          z: 90 + ot,
          delay: -0.01,
          angle: ot * 2.1,
          radius: tt === "arc" ? 16 : tt === "wave" ? 7 : 5,
          pitch: L * 0.38,
          sweep: 0.21
        });
      })
    ), ut = new Ci();
    e.add(ut);
    const rt = s ? null : Gg(o, $, ut, B, M, ht, _[B]), Ot = s ? [] : Array.from(
      { length: 9 },
      (nt, ot) => Fa(ut, r, {
        shape: "bar",
        color: ot % 3 === 0 ? K : ht[1 + ot % 4],
        x: 0,
        y: (ot - 4) * 121 + 29 * ae(ot * 7 + B),
        z: -230 + ot * 23,
        w: M * (0.25 + 0.11 * (ot % 5)),
        h: [7, 14, 31, 10, 42][ot % 5],
        angle: 0,
        delay: -0.01,
        radius: 32,
        print: ot % 5 === 1 ? "stripes" : "solid",
        pitch: 20
      })
    );
    return {
      solo: ne,
      guide: mt,
      first: Dt[0],
      last: Dt.at(-1),
      focus(nt) {
        return hu(Dt, nt);
      },
      update(nt, ot, St, tt, bt) {
        const kt = tt ? ot.spacing : 1, At = ts(l, B, M, kt, ot.bank * tt), vt = At.route, Ht = bt - B;
        if (ut.visible = !s && !!tt && !At.deep && !At.drop && Ht > 0.04 && Ht < 0.96, ut.visible) {
          const Nt = ts(l, B + 1, M, kt, 0);
          ut.position.set((At.x + Nt.x) * 0.5, (At.y + Nt.y) * 0.5, (At.z + Nt.z) * 0.5), ut.rotation.z = Math.atan2(Nt.y - At.y, Nt.x - At.x), rt.passage(
            vt,
            Ht,
            Math.hypot(Nt.x - At.x, Nt.y - At.y),
            Nt.z - At.z,
            At.dir,
            ut.rotation.z
          ), Ot.forEach((Xt, Pe) => {
            if (At.float || Zo(vt) || vt === fi) {
              Xt.mesh.visible = !1;
              return;
            }
            const un = Bt((Ht - 0.05 - Pe % 4 * 0.048) / 0.76);
            Xt.animate(un * 1.22, 0, (un - 0.49) * 1.13 + 0.25, nt * 1e-3, 0), Xt.mesh.position.x = M * ((Pe % 4 - 1.5) * 0.076 + (0.5 - un) * (0.31 + 0.11 * (Pe % 3))), Xt.mesh.material.uniforms.alpha.value = 0.73 * ae(un * Math.PI) ** 2;
          });
        }
        const k = Bt(Ht), Mt = vt === Sr ? pt((k - 0.18) / 0.48) : 0, yt = gg(l, B, Ht, ot.bank), It = Ht < 0 ? l[B - 1] : void 0;
        if (It?.route === yn && Ht > -1) {
          const Nt = 1 - $l(1 + Ht);
          yt.z -= Nt * (l[B].z - It.z) * kt * 1.12;
        }
        const ft = tt && At.deep && vt !== yn ? pt((k - 0.1) / 0.254) : 0, it = tt ? yt.opacity : 1;
        $.position.set(At.x + tt * yt.x, At.y + tt * yt.y, At.z + tt * yt.z), $.rotation.set(tt * yt.rx, tt * yt.ry, At.roll + tt * yt.rz, "ZXY"), $.scale.setScalar(tt ? yt.scale : 1);
        const Tt = uu(R, B, nt, ot.travel), { detail: zt, exit: Kt } = Tt, $t = It?.deep ? Math.max(Tt.enter, pt((1 + Ht - 0.115) / 0.53)) : Tt.enter, ue = nt * 1e-3 * tt, se = tt * (ot.levity ?? 1) * (q ? 1 : 0.53 * ec(l, bt));
        if (se) {
          const Nt = ue * 0.84 + B * 1.82;
          $.position.y += se * 21 * ae(Nt), $.rotation.x += se * 0.047 * Ie(Nt * 0.73), $.rotation.y += se * 0.062 * ae(Nt * 0.89);
        }
        const Oe = B % 2 ? 1 : -1;
        $.visible = (!!tt || Ht === 0) && $t > 0 && Kt < 1 && it > 1e-3, $.renderOrder = Ht >= 0 ? 2 : 0, Ht < 0 && [Ui, vn, yn].includes(l[B - 1]?.route) && ($.renderOrder = 3), ut.renderOrder = 1;
        const xe = (ot.expression ?? 1) * tt * pt(1 - Math.abs(Ht) * 1.98);
        if (ne.animate(nt, $.visible ? xe : 0, it * (1 - ft)), !$.visible) return;
        const Rn = tt * Bt(ot.follow) * Bt(ot.guidance ?? 1) * (ot.guideStar ?? 0.8);
        Ft?.update(nt, Rn * pt(1 - Math.abs(Ht) * 1.86) * it * (1 - ft));
        const Je = (ot.response ?? 1) * tt;
        let Te = 0, Qe = 0, Yn = 0, ln = 0;
        const br = [];
        for (let Nt = Dt.length - 1; Nt >= 0; Nt--) {
          const Xt = Dt[Nt], Pe = nt - Xt.onset, un = Math.min(1090, 478 + 0.56 * (Xt.end - Xt.onset));
          if (Pe < 0 || Pe >= un || !Je) continue;
          const C = Pe / un, H = Math.sin(Math.PI * C) * (1 - C) ** 2;
          if (Te += Xt.x * H, Qe += Xt.y * H, Yn += H, ln >= st.length || Xt.featured && xe > 0.15) continue;
          br.push({ slot: ln, anchor: Xt, p: C, alpha: it * Bt(C * 14) * Bt(Je) * (1 - Kt), index: Nt });
          const j = st[ln++];
          for (let J = 0; J < j.length; J++) {
            const W = j[J], lt = W.mesh;
            W.animate(1, 1, 0, 0, 0);
            const wt = 1 - (1 - C) ** 3, Ut = Math.min(1, 1.24 * Je * (1 - Kt) * Math.min(1, C * 14) * (1 - C) ** 1.4), Pt = J * 2.094 + B * 0.7 + wt * 0.81;
            lt.material.uniforms.alpha.value = Ut * it;
            const Gt = L * (0.47 + 0.69 * wt);
            X === 0 ? (lt.position.set(Xt.x, Xt.y, 50), lt.rotation.z = Pt, lt.scale.set(Gt * (1.52 + 0.28 * J) + (Xt.span - L) * 0.75, Gt * (1.52 + 0.28 * J), 1)) : X === 1 ? (lt.position.set(Xt.x + Oe * (wt - 0.44) * L * 0.76, Xt.y - L * (0.47 + 0.1 * J), 50), lt.rotation.z = 0.11 * Oe, lt.scale.set(Xt.span * (1.18 - 0.24 * J) * Math.sin(C * Math.PI), 9, 1)) : X === 3 ? (lt.position.set(Xt.x, Xt.y - L * (0.58 + J * 0.094), 36), lt.scale.set(Xt.span * 1.15, L * 0.21, 1), lt.rotation.z = 0.055 * Oe, lt.material.uniforms.ends.value.set(pt((C - 0.4) / 0.6), pt((C - J * 0.05) / 0.43)), lt.material.uniforms.shift.value = C * L) : X === 4 ? (lt.position.set(Xt.x + (J - 1) * Xt.span * 0.45, Xt.y + L * (wt * 0.9 - 0.32), -14), lt.scale.setScalar(L * (0.34 + 0.27 * ae(C * Math.PI)) * (1 + J * 0.18))) : X === 5 ? (lt.position.set(
              Xt.x + Xt.span * (wt - 0.5) + (J - 1) * L * 0.35,
              Xt.y + L * (0.52 + 0.28 * ae(C * Math.PI)),
              84
            ), lt.rotation.z = wt * 2.9 + J * 0.66, lt.scale.setScalar(L * (0.17 + 0.16 * ae(C * Math.PI)))) : (lt.position.set(Xt.x + Gt * Ie(Pt), Xt.y + Gt * ae(Pt), 54), lt.rotation.z = Pt, lt.scale.setScalar((0.12 + 0.25 * Math.sin(C * Math.PI)) * L));
          }
        }
        for (; ln < st.length; ln++) for (const Nt of st[ln]) Nt.mesh.visible = !1;
        Yn && (Te /= Yn, Qe /= Yn);
        const Bi = Math.min(1, Yn * 2 + ne.light * 0.38) * Je;
        rt?.decorate(
          tt ? $t : 1,
          tt ? zt : 1,
          tt ? Math.max(Kt, k * 0.93) : 0,
          ue,
          St,
          Te,
          Qe,
          Bi,
          it,
          se
        );
        for (const Nt of br) rt?.accent(Nt.slot, Nt.anchor.x, Nt.anchor.y, Nt.anchor.span, L, Nt.p, Nt.alpha, Nt.index);
        for (const Nt of et) {
          if (Nt.animate(tt ? $t : 1, tt ? zt : 1, Kt, ue, St, Te, Qe, Bi), se && Nt.mesh.visible) {
            const Xt = Nt.mesh, Pe = ue * 0.53 + 7e-3 * Xt.renderOrder + B;
            Xt.position.y += se * (Xt.renderOrder > 0 ? 48 : 24) * ae(Pe), Xt.position.z += se * 47 * Ie(Pe), Xt.rotation.z += se * 0.044 * ae(Pe);
          }
          Nt.mesh.material.uniforms.alpha.value *= it * (1 - ft);
        }
        const zi = b[B] || ot.style, Tr = zi ? zi - 1 : [0, 3, 2, 6, 7, 1, 5, 4, 10, 9, 11, 8][B % 12];
        if (_t.forEach((Nt, Xt) => {
          const Pe = Xt / Math.max(1, _t.length - 1), un = Nt.letter && !zi ? 12 : zi || !v ? Tr : Nt.mark.repeat ? 9 : Nt.mark.held ? 11 : Nt.mark.key ? 8 : Tr, C = $m(
            Nt,
            nt,
            L,
            un,
            (Tr * 3 + 5 + Math.floor(B / 8)) % 8,
            at + 42 + Pe * Math.min(315, ot.travel * 0.24),
            !tt,
            ot.spring
          ), H = Nt.mesh;
          if (H.visible = Nt.shell.visible = !!C, !C) {
            ne.echo(Xt, Nt, 0);
            return;
          }
          ne.pose(Xt, Nt, C, nt, ot.jelly ?? 1);
          const j = se * (q ? 1 : 0.43), J = ue * 1.36 + B * 0.886 + Nt.word * 1.44 + Nt.row, W = Nt.depth * tt + j * 57 * Ie(J * 0.72);
          if (j) {
            const Vt = nt - Nt.onset, jt = ae(Math.PI * Bt(Vt / Math.min(1220, 580 + (Nt.end - Nt.onset) * 0.51))) ** 2;
            C.x += L * 0.032 * j * Ie(J), C.y += L * j * (0.096 * ae(J) + 0.092 * jt * Je), C.ry += 0.083 * j * Ie(J), C.rz += 0.039 * j * ae(J * 0.88);
          }
          const lt = 1 - W / 1292, wt = vt === Er ? pt((k - 0.07 - 0.16 * Math.abs(Pe - 0.5)) / 0.61) * tt : 0, Ut = Mt * tt + ft * 0.7, Pt = Nt.x < 0 ? -1 : 1, Gt = tt * (0.08 * ae(ue * 1.3 + Nt.word) + 0.05 * Ie(Nt.row + B));
          if (H.position.set(
            C.x * lt + Pt * (Ut * 0.44 + wt * 0.61) * M,
            C.y * lt + Ut * (C.y + L * 0.62 * ae(B + Xt)),
            C.z + W + Ut * 225 + ae(wt * Math.PI) * 182
          ), H.scale.set(C.w * lt, C.h * lt, 1), H.rotation.set(
            C.rx + Gt * 0.6,
            C.ry + Gt + (Ut * 1.1 - wt * 1.36) * Pt,
            C.rz + Ut * 0.26 * Pt
          ), ft) {
            const Vt = vt === Bn ? 1.15 : vt === ai ? -0.69 : 0.13;
            H.rotation.z += At.dir * Vt * ft, H.position.y += ft * (vt === En ? 302 : L * 0.33 * ae(Nt.word * 1.71));
          }
          H.material.opacity = C.opacity * it, H.material.map.repeat.x = C.crop, H.renderOrder = 200 + W * 6e-3 + Xt * 1e-4, ne.echo(Xt, Nt, nt - Nt.time);
          const Wt = Nt.shell;
          Wt.position.copy(H.position), Wt.rotation.copy(H.rotation), Wt.scale.copy(H.scale), Wt.translateZ(-Math.min(29, L * 0.099)), Wt.renderOrder = H.renderOrder - 4e-5, Wt.material.opacity = H.material.opacity * 0.85;
        }), ct?.animate(nt, ue, tt, $t, Kt, it * (1 - ft), Bi, St), w && I) {
          const Nt = pt((nt - Qt - 135) / 260), Xt = Math.min(365, M * 1.54 / I.ratio);
          w.scale.set(Xt * I.ratio, Xt, 1), w.position.set(M * Oe * (0.09 * ae(ue * 0.67) - Kt * 0.2), Oe * 424, -144), w.rotation.z = [0.098, 0.14, 0, 0.26, -0.13, 0][B % 6], w.material.opacity = it * 0.27 * Nt * (1 - pt(Kt * 1.6));
        }
        if (xt && Et) {
          const Nt = pt((nt - (Dt[0]?.onset ?? Y.timeMs) + 15) / 205), Xt = pt((nt - at + 70) / 310);
          xt.position.set(M * 0.075 * (Nt - 1 + Xt) * Oe, Math.max(-353, Rt - 64), 14), xt.scale.set(Et.w, Et.h * Nt * (1 - Xt), 1), xt.rotation.z = Oe * 0.028, xt.material.opacity = it * (1 - ft) * Nt * (1 - Xt);
        }
      },
      dispose() {
        et.forEach((nt) => nt.dispose());
        for (const nt of st) for (const ot of nt) ot.dispose();
        ct?.dispose(), ne.dispose(), Ft?.dispose(), rt?.dispose(), _t.forEach((nt) => {
          nt.jelly?.geometry.dispose(), nt.shell.material.dispose();
        }), gt.forEach(U), Ot.forEach((nt) => nt.dispose()), e.remove($, ut);
      }
    };
  }
  const F = /* @__PURE__ */ new Map();
  function Q() {
    F.forEach((B) => B.dispose()), F.clear();
  }
  function D(B, $) {
    if (!B || !$) return;
    const Y = Math.min(devicePixelRatio, 2, Math.sqrt(33e5 / (B * $)));
    t.setSize(Math.round(B * Y), Math.round($ * Y), !1), n.aspect = B / $, n.updateProjectionMatrix();
    const ht = Math.min(1850, Math.round(1e3 * n.aspect));
    Math.abs(ht - M) > 24 && (Q(), M = ht);
  }
  const O = new V(), G = new V();
  function Z(B, $, Y, ht = 0, q = !1, et = null, gt = null) {
    const Lt = !!Y.transparentBackground;
    s = Lt;
    const at = [
      Y.guideIds,
      Y.dropEnabled,
      Y.dropHeight,
      Y.deepEnabled,
      Y.routeIds,
      Y.layoutIds,
      Y.styleIds,
      Y.paletteIds,
      Lt,
      gt ? [
        gt.backgroundColor,
        gt.primaryColor,
        gt.accentColor,
        gt.secondaryColor,
        ...(gt.wordColors ?? []).flatMap((Tt) => [Tt.word, Tt.color])
      ].join("|") : ""
    ].join("|");
    if (at !== m || B !== P || f !== et || p !== (Y.keywords ?? "") || v !== (Y.expression ?? 1) > 0 || E !== Y.depth || g !== Y.route || y !== Y.layout || h !== (q ? 1 : Y.reveal ?? 0) || Y.palette !== x || Y.splitChance !== A || Y.maxParts !== S) {
      m = at, A = Y.splitChance, S = Y.maxParts, x = Y.palette, Q(), R = cu(B, A, S), P = B, f = et, d = gt, g = Y.route;
      const Tt = Zl(B.trackKey);
      y = Y.layout, h = q ? 1 : Y.reveal ?? 0, p = Y.keywords ?? "", v = (Y.expression ?? 1) > 0, E = Y.depth, l = pg(
        R,
        Tt,
        g,
        E,
        Y.deepEnabled,
        Y.routeIds,
        Y.dropEnabled,
        Y.dropHeight
      ), _ = _g(R, Tt, y, l, Y.layoutIds);
      const zt = Vr(Y.styleIds ?? [], Tt ^ 17150), Kt = Vr(Y.paletteIds ?? [], Tt ^ 32442);
      b = R.map(() => zt());
      const $t = Vr(
        Y.guideIds?.length ? Y.guideIds : hl.slice(1).map((ue, se) => se + 1),
        Tt ^ 30095
      );
      T = R.map(() => $t()), u = l.map((ue, se) => Og(se, Y.paletteIds?.length ? Kt() : x, et, Tt, gt));
    }
    const { position: dt, active: Rt, settling: L } = lu(R, $, Y.travel, l, Y.flightSpeed), _t = q ? Rt : dt, ct = q ? 0 : 1, Et = Bt(ht) * ct * Y.beat, xt = Y.bank * ct, Dt = $ * 1e-3 * ct, mt = Ql(l, _t, M, ct ? Y.spacing : 1, xt);
    mg(mt, l, Rt, M, Y.spacing, xt, L * ct * (Y.cameraSpring ?? 1));
    const Ft = ct * ec(l, _t) * (Y.levity ?? 1);
    Ft && (mt.x += Ft * M * 0.019 * ae(Dt * 0.68), mt.y += Ft * 40 * Ie(Dt * 0.88), mt.roll += Ft * xt * 0.073 * ae(Dt * 0.72 + 0.4), mt.pull += Ft * (42 + 49 * ae(Dt * 0.76)), mt.swivel += Ft * 0.094 * Ie(Dt * 0.62), mt.tilt += Ft * 0.064 * ae(Dt * 0.72));
    const Qt = { x: 0, y: 0, zoom: 0, yaw: 0, pitch: 0, roll: 0 }, ne = ct * (Y.guidance ?? 1);
    let I = 0, w = 0, X = 0, st = 0, ut = 0;
    const rt = $ >= (R[Rt].timeMs + (R[Rt + 1]?.timeMs ?? 1 / 0)) * 0.5, Ot = Math.max(0, Rt - 1), nt = Math.min(R.length - 1, Rt + (rt ? 2 : 1));
    for (const [Tt, zt] of F)
      (Tt < Ot || Tt > nt) && (zt.dispose(), F.delete(Tt));
    for (let Tt = Ot; Tt <= nt; Tt++) {
      F.has(Tt) || F.set(Tt, z(Tt));
      const zt = F.get(Tt);
      zt.update($, Y, Et, ct, _t);
      const Kt = zt.focus($ + 30), $t = pt(1 - Math.abs(Tt - _t));
      w += $t * zt.solo.light;
      const ue = ct * (Y.expression ?? 1) * $t;
      let se = $t;
      const Oe = Y.follow && ne ? $t * $t * ne * mt.free : 0, xe = Oe ? zt.guide.frame($) : null, Rn = xe ? Bt(Oe * xe.strength) : 0;
      I += Rn * Bt(Y.follow);
      let Je = 0;
      if (ue && Y.follow) {
        const Te = zt.solo.focus($);
        Je = Bt(ue * Te.strength);
        for (const Qe of Object.keys(Qt))
          Qt[Qe] += ue * Te[Qe] * (1 - 0.24 * Rn);
        se *= 1 - 0.22 * ue * Te.strength;
      }
      if (xe) {
        const Te = Oe * (1 - 0.23 * Je);
        Qt.x += Te * xe.x, Qt.y += Te * xe.y, Qt.zoom += Te * xe.zoom * (1 - 0.33 * Je), Qt.roll += Te * xe.roll, Qt.yaw += Te * xe.yaw, Qt.pitch += Te * xe.pitch, se *= 1 - Rn;
      }
      X += se * Kt.x, st += se * Kt.y, ut += se * Kt.sustain;
    }
    const ot = ct * (Y.follow ?? 1) * (1 - 0.24 * Ft);
    let St = 0, tt = 0;
    if (mt.focus) {
      const Tt = Math.floor(_t), zt = F.get(Tt)?.last, Kt = F.get(Tt + 1)?.first, $t = pt((mt.u - 0.26) / 0.48);
      St = ((zt?.x ?? 0) * (1 - $t) + (Kt?.x ?? 0) * $t) * mt.focus * 0.85 * ot, tt = ((zt?.y ?? 0) * (1 - $t) + (Kt?.y ?? 0) * $t) * mt.focus * 0.85 * ot;
    }
    const bt = 1 - 0.91 * Bt(I), kt = Qt.x * ot + St + mt.free * (bt * M * 0.014 * ae(Dt * 0.89) + ot * 0.237 * X), At = Qt.y * ot + tt + mt.free * (bt * 15 * ae(Dt * 0.73) + ot * 0.32 * st), vt = mt.roll + Qt.roll * xt * ot;
    O.set(mt.x + kt * Ie(vt) - At * ae(vt), mt.y + At * Ie(vt) + kt * ae(vt), mt.z);
    const k = 1292 + (_[Math.round(_t)] >= ri ? 1 : 0) * 57 * pt(1 - 2 * Math.abs(_t - Math.round(_t))) + Y.pull * (ct * (bt * (37 * Ie(Dt * 0.91) + 24 * ae(Dt * 0.61)) + mt.pull * (0.59 + 0.31 * Y.spacing)) - ot * (73 * ut + Qt.zoom)), Mt = Qt.yaw * ot + mt.swivel + mt.free * (bt * 0.142 * ae(Dt * 0.83) + ot * X / M * 0.16), yt = Qt.pitch * ot + mt.tilt + mt.free * (bt * ct * 0.105 * Ie(Dt * 0.84) + ot * st * 13e-5);
    G.set(Mt * Ie(vt) - yt * ae(vt), Mt * ae(vt) + yt * Ie(vt), 1).normalize();
    const It = k >= 1068 ? k : 988 + 80 * Math.exp((k - 1068) / 80);
    n.position.copy(O).addScaledVector(G, Y.cameraSpring === 0 ? Math.max(988, k) : It), n.up.set(-ae(vt), Ie(vt), 0), n.lookAt(O);
    const ft = 46 + mt.wide * ct * Math.min(1, 0.55 + 0.45 * Y.pull);
    n.fov !== ft && (n.fov = ft, n.updateProjectionMatrix());
    const it = Math.floor(_t);
    !Lt && ct && (l[it].deep || l[it].drop) ? (a ??= Ug(e)).frame(
      l[it],
      l[it + 1],
      _t - it,
      Y.spacing,
      u[it],
      u[it + 1],
      Dt,
      Et,
      M
    ) : Lt ? (a?.dispose(), a = void 0) : a && Y.deepEnabled === !1 && Y.dropEnabled === !1 ? (a.dispose(), a = void 0) : a?.hide(), c.setVisible(!Lt), Lt ? t.setClearColor(0, 0) : (t.setClearColor(723482, 1), c.update(
      u[it],
      u[it + 1],
      pt(_t - it),
      Dt,
      n.aspect,
      O.x / M,
      O.y / 1e3,
      Et * 0.35 + ut * ot + w * 0.64
    )), t.render(e, n);
  }
  return {
    draw: Z,
    resize: D,
    clear: Q,
    dispose() {
      Q(), a?.dispose(), o.dispose(), c.dispose(), r.dispose(), t.dispose();
    }
  };
}
const Xg = {
  guides: hl,
  layouts: jl,
  routes: hg,
  styles: qm,
  palettes: ["随句变色", "蜜桃", "苏打", "葡萄", "芒果", "跟随封面", "Folia 主题色"],
  reveals: ["自动混合", "逐词", "逐字母"]
};
function qg(i, t = {}) {
  const e = document.createElement("canvas");
  e.setAttribute("aria-hidden", "true"), e.style.cssText = "display:block;width:100%;height:100%;", i.appendChild(e);
  let n;
  try {
    n = Wg(e);
  } catch (s) {
    throw e.remove(), s;
  }
  const r = (s) => {
    s.preventDefault(), t.onContextLost?.();
  };
  return e.addEventListener("webglcontextlost", r), {
    canvas: e,
    draw(s, a, o, c = 0, l = !1, u = null, f = null) {
      n.draw(s, a, o, c, l, u, f);
    },
    resize(s, a) {
      n.resize(s, a);
    },
    clear() {
      n.clear();
    },
    /** 改字体：Zilux2 在每次重排时读 lyricFontStack，换字体后重建当前镜头。 */
    setFont(s) {
      Mg(s), n.clear();
    },
    dispose() {
      e.removeEventListener("webglcontextlost", r), n.dispose(), e.remove();
    }
  };
}
export {
  Xg as catalog,
  qg as createCandyEngine
};
