import { disk, finish, halo, layer, polygon } from './panorama.mjs';

export function penacony(day) {
  const p = layer();
  const gold = day ? '#b76d28' : '#ffc56f';
  const cream = '#fff1b9';
  const ink = day ? '#46335d' : '#251f46';
  halo(p, 478, 143, 234, '#ae498cc9');
  for (const [x, dx] of [[284, -175], [305, 97], [606, -86], [646, 117]]) {
    const beam = p.createLinearGradient(0, 0, 0, 195);
    beam.addColorStop(0, '#ffc88800');
    beam.addColorStop(1, '#ffca81bb');
    polygon(p, beam, x, 198, x + dx - 42, 0, x + dx + 42, 0);
  }
  p.save();
  p.translate(465, 130);
  // The gilded fan frames the clock like an old theatre marquee.
  for (const sign of [-1, 1]) {
    p.save();
    p.scale(sign, 1);
    for (let i = 0; i < 7; i++) {
      const x = 164 - i * 11, y = -74 + i * 19;
      polygon(p, gold, 60, y * 0.4, x, y, x - 9, y + 16, 60, y * 0.4 + 10);
      polygon(p, '#9c5054', 60, y * 0.4 + 4, x - 7, y + 6, x - 12, y + 13, 60, y * 0.4 + 9);
    }
    p.restore();
  }
  for (const [r, color] of [[106, gold], [104, ink], [99, gold], [94, '#81465b'], [87, cream], [84, ink], [61, gold], [59, '#65304e']]) {
    disk(p, 0, 0, r, color);
  }
  for (let i = 0; i < 60; i++) {
    if (i % 5 === 0) polygon(p, cream, 0, -84, 4, -75, 0, -63, -4, -75);
    else {
      p.fillStyle = gold;
      p.fillRect(-0.8, -81, 1.6, 6);
    }
    disk(p, 0, -91, 1.8, cream);
    p.rotate(Math.PI / 30);
  }
  halo(p, 0, 0, 61, '#ffae4ed9');
  polygon(p, gold, -14, 14, -3, -4, 46, -51, 5, 3);
  polygon(p, cream, 8, 10, -8, 1, -41, -32, 1, -6);
  disk(p, 0, 0, 7, ink);
  disk(p, 0, 0, 4, cream);
  p.restore();

  function tower(x, base, w, h, accent) {
    p.save();
    p.translate(x, base);
    p.scale(w / 60, h / 150);
    p.fillStyle = ink;
    p.fillRect(-30, -96, 60, 96);
    p.fillRect(-22, -113, 44, 25);
    p.fillRect(-12, -130, 24, 22);
    polygon(p, accent, -9, -113, 0, -153, 9, -113);
    for (const sign of [-1, 1]) {
      p.save();
      p.scale(sign, 1);
      p.fillStyle = accent;
      for (const [dx, top] of [[8, 130], [18, 113], [27, 96]]) p.fillRect(dx, -top, 2, top);
      for (let i = 0; i < 11; i++) {
        p.fillStyle = i % 3 ? gold : accent;
        p.fillRect(12, -103 + i * 8, 3, 4);
        p.fillRect(22, -87 + i * 8, 3, 4);
      }
      p.restore();
    }
    polygon(p, cream, 0, -108, 4, -93, 0, -34, -4, -93);
    disk(p, 0, -151, 2.7, cream);
    halo(p, 0, -151, 16, '#ff9947d9');
    p.restore();
  }
  for (let i = 0; i < 16; i++) {
    const x = 42 + i * 48;
    const height = Math.min(70 + (i * 37) % 69, 83 + Math.abs(x - 465) * 0.5);
    tower(x, 265, 49, height, '#ec86a7');
  }
  tower(227, 251, 62, 162, '#e583ab');
  tower(309, 254, 88, 212, gold);
  tower(598, 253, 81, 164, '#ff9a86');
  tower(672, 253, 64, 192, gold);
  for (let i = 0; i < 3; i++) {
    p.beginPath();
    p.ellipse(464, 263, 246 + i * 22, 91 + i * 5, 0, Math.PI, 2 * Math.PI);
    p.strokeStyle = i === 1 ? '#ff93b4' : gold;
    p.lineWidth = i === 1 ? 4 : 2;
    p.stroke();
  }
  for (let i = 0; i <= 48; i++) {
    const angle = Math.PI * i / 48;
    disk(p, 464 + 245 * Math.cos(angle), 263 - 86 * Math.sin(angle), 2.3, cream);
  }
  for (const [x, y, r] of [[195, 69, 9], [366, 52, 6], [559, 48, 10], [733, 113, 8], [146, 117, 5]]) {
    halo(p, x, y, r * 2, '#ffb150aa');
    polygon(p, cream, x, y - r * 1.6, x + 2, y - 2, x + r, y, x + 2, y + 2, x, y + r * 1.6, x - 2, y + 2, x - r, y, x - 2, y - 2);
  }
  return { city: finish(p) };
}
