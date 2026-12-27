import { clamp, ease } from './motionDesign.mjs'

// Transform the whole composition for large movements. Zooming or turning
// individual words would sweep one word through its neighbours.
export function moveBlock(pen, scene, phase, progress) {
  const { poster, size, width, height } = scene
  const q = 1 - ease(phase)
  const wave = Math.sin(phase * Math.PI)
  const zoom = s => pen.scale(s,s)
  const turn = angle => {
    const sin = Math.abs(Math.sin(angle))
    const cos = Math.abs(Math.cos(angle))
    zoom(Math.min(1, width / (width * cos + height * sin), height / (height * cos + width * sin)))
    pen.rotate(angle)
  }
  if (poster >= 0) {
    switch (poster) {
      case 1: zoom(1 - 0.65 * q + 0.07 * wave); break
      case 2: zoom(0.86 + 0.14 * progress); break
      case 3: turn(-0.32 * q); zoom(1 - 0.23 * q); break
      case 7: pen.translate(-q * size,0); break
      case 9: pen.translate((0.5 - progress) * size * 1.6,0); break
      case 10: zoom(0.62 + progress * 0.38); break
      case 14: turn((Math.floor(progress * 6) % 2 - 0.5) * 0.09); break
    }
    return
  }
  switch (scene.enter) {
    case 2: pen.translate(0,size * (phase < 0.68 ? -2 + 2 * (phase / 0.68) ** 2 : -0.28 * Math.sin(Math.PI * (phase - 0.68) / 0.32))); break
    case 3: pen.translate(-q * width * 0.6,0); break
    case 4: zoom(1 - 0.7 * q); break
    case 5: turn(q * Math.PI); break
    case 10:
      pen.beginPath()
      pen.arc(0,0,phase * Math.hypot(width,height) * 0.56,0,Math.PI * 2)
      pen.clip()
      break
    case 14: pen.scale(1 + wave * 0.12,1 - q); break
    case 15: pen.scale(1,1 + Math.sin(4 * Math.PI * phase) * q * 0.42); break
    case 17: pen.translate(-q * size * 2,q * size); turn(-q * 0.63); break
    case 18: pen.translate(size * wave,-size * q); turn(wave * 0.6); break
  }
}

// Transform around each glyph's own centre. The first and last frame are
// deterministic even when playback jumps over a whole transition.
export function enter(pen, id, phase, width, size, index, count) {
  const stagger = index / Math.max(1, count - 1)
  const t = id === 19 || id === 20 ? clamp(phase * 1.75 - stagger * 0.75) : phase
  const q = 1 - ease(t)
  const side = index % 2 ? 1 : -1
  const wave = Math.sin(t * Math.PI)
  const clip = (x, y, w, h) => {
    pen.beginPath()
    pen.rect(x, y, w, h)
    pen.clip()
  }
  switch (id) {
    case 0: pen.scale(1 - q + wave * 0.26, 1 - q + wave * 0.26); break
    case 1: pen.translate(0,-q * size * 1.2); break
    case 7: pen.translate(0,q * size); break
    case 8: clip(-width * 0.55,-size,width * 1.1 * t,2 * size); break
    case 9: clip(-width * 0.55 * t,-size,width * 1.1 * t,2 * size); break
    case 11: pen.scale(1,1 - q); pen.transform(1,0,side * q * 0.44,1,0,0); break
    case 12: pen.translate(side * q * width / 2,0); pen.scale(1 - q,1); break
    case 13: pen.scale(1 - q,1 + wave * 0.12); break
    case 16: pen.translate(-q * size,0); pen.transform(1,0,-q * 0.68,1,0,0); break
    case 19: pen.translate(0,-q * size * 1.6); break
    case 20: pen.translate(0,-wave * size * 0.67); break
    case 21: pen.translate((stagger < 0.5 ? -1 : 1) * size * (q * 1.35 - wave * 0.12),0); break
  }
  pen.globalAlpha *= Math.min(1, t * (id === 6 ? 1 : 2))
}

// Posters have their own typography and timing. They don't use the entrance pool.
export function plate(pen, scene, ink, accent, t, progress) {
  const { poster, id, size, width, height } = scene
  const w = width + size * 0.32, h = height + size * 0.16
  pen.save()
  pen.strokeStyle = pen.fillStyle = accent
  pen.lineWidth = size * 0.035
  const rect = (x,y,a,b) => pen.fillRect(w * x,h * y,w * a,h * b)
  if (poster === 0) { pen.globalAlpha *= 0.34; rect(-0.5,-0.5,Math.sin(t * Math.PI),1) }
  if (poster === 3 || poster < 0 && id === 10) {
    pen.strokeRect(-w / 2,-h / 2,w,h)
    if (poster === 3) pen.strokeRect(-w * 0.52,-h * 0.55,w * 1.04,h * 1.1)
  }
  if (poster === 5 || poster < 0 && id === 30) rect(-0.5,-0.54,t,0.045)
  if (poster === 6) { pen.globalAlpha *= 0.23; rect(-0.52,-0.52,0.52,1.04) }
  if (poster === 7 || poster < 0 && id === 21) {
    pen.globalAlpha *= 0.26
    rect(-0.55,-0.5,1.1 * t,1)
  }
  if (poster === 8 || poster < 0 && id === 23) {
    if (progress % 0.25 < 0.15) rect(0.5,-0.33,0.014,0.66)
  }
  if (poster === 9) {
    rect(-0.5,-0.51,1,0.018)
    rect(-0.5,0.49,1,0.018)
  }
  if (poster === 11) rect(-0.005,-0.5,0.01,1)
  if (poster === 13 || poster < 0 && id === 9) {
    rect(-0.5,-0.02,0.13,0.04)
    rect(0.37,-0.02,0.13,0.04)
    if (poster === 13) {
      pen.font = '700 ' + size * 0.32 + 'px monospace'
      pen.textAlign = 'center'
      pen.fillText(String(scene.index + 1).padStart(2,'0'),0,-h / 2)
    }
  }
  if (poster < 0 && id === 22) {
    pen.font = 'bold ' + size + 'px serif'
    pen.fillStyle = ink
    pen.fillText('“',-w * 0.55,-h * 0.35)
    pen.fillText('”',w * 0.46,h * 0.49)
  }
  if (poster < 0 && id === 32) {
    pen.beginPath()
    for (let i = 0; i <= 36; i++) pen.lineTo(w * (i / 36 - 0.5),h * 0.45 + size * 0.18 * Math.sin(i * Math.PI / 18))
    pen.stroke()
  }
  pen.restore()
}
export function posterMove(pen, scene, i, phase, accent) {
  const { poster, size, cells } = scene
  const t = ease(phase), q = 1 - t
  const cell = cells[i]
  const side = cell.side
  const word = (i + 1) / cells.length
  switch (poster) {
    case 0: pen.globalAlpha *= t; break
    case 4: pen.translate(0,size * Math.max(0,word - t) * 0.45); break
    case 5: pen.translate(0,-q * size * side * 0.27); break
    case 6: pen.translate(side * size * q * 0.48,0); break
    case 7: pen.transform(1,0,-0.14,1,0,0); break
    case 8: {
      const w = cell.word.width
      pen.beginPath()
      pen.rect(-w / 2,-size,w * clamp(t * cells.length - i),size * 2)
      pen.clip()
      break
    }
    case 11: pen.translate(0,side * size * q * 0.52); break
    case 12:
      pen.save()
      pen.fillStyle = accent
      pen.globalAlpha *= 0.48
      pen.fillRect(-cell.word.width * 0.55,0,cell.word.width * 1.1 * t,size * 0.38)
      pen.restore()
      break
    case 13: pen.globalAlpha *= t; pen.translate(0,q * size * 0.5); break
  }
}
