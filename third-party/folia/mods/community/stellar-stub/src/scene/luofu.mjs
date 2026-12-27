import { disk, finish, halo, layer, polygon } from './panorama.mjs';

export function luofu(day) {
  const p = layer();
  const jade = day ? '#218778' : '#87efe0';
  const gold = day ? '#ba7230' : '#f8d495';
  const ink = '#103242';
  halo(p, 485, 150, 196, day ? '#5cb5bccc' : '#36baac99');
  halo(p, 354, 132, 105, '#9afbee66');
  disk(p, 335, 126, 58, day ? '#e9fff7' : '#b7f6e9');
  // A broken jade armillary ring sits behind the pagoda, not on the glass.
  p.save();
  p.translate(510, 138);
  const rings = /** @type {const} */ ([[112, 1, gold], [105, 6, jade], [98, 2, gold], [85, 1, jade]]);
  for (const [r, width, color] of rings) {
    p.lineWidth = width;
    p.strokeStyle = color;
    for (let i = 0; i < 8; i++) {
      p.beginPath();
      p.arc(0, 0, r, 0.05, Math.PI / 4 - 0.05);
      p.stroke();
      p.rotate(Math.PI / 4);
    }
  }
  for (let i = 0; i < 8; i++) {
    polygon(p, gold, 0, -123, 5, -105, 0, -91, -5, -105);
    p.rotate(Math.PI / 4);
  }
  p.restore();

  for (const [x, y, w] of [[80, 140, 85], [205, 93, 62], [282, 121, 66], [381, 154, 59], [611, 136, 65], [727, 80, 76]]) {
    p.save();
    p.translate(x, y);
    p.scale(w / 70, 1);
    polygon(p, '#39777b', -73, 220, -38, 72, -20, 13, 0, 0, 14, 33, 29, 38, 44, 93, 75, 220);
    polygon(p, '#205366', 0, 0, -4, 45, 7, 36, -14, 220, 75, 220, 44, 93, 29, 38, 14, 33);
    polygon(p, '#8acdc1', -38, 72, -20, 13, 0, 0, -12, 21, -23, 50, -23, 38);
    p.restore();
  }
  function pavilion(x, y, scale, floors) {
    p.save();
    p.translate(x, y);
    p.scale(scale, scale);
    polygon(p, ink, -93, 0, 93, 0, 67, 19, 34, 21, 10, 68, -7, 32, -40, 42, -52, 19, -76, 15);
    polygon(p, '#327878', -95, -3, 95, -3, 86, 3, -86, 3);
    polygon(p, gold, -82, 6, 82, 6, 51, 9, -51, 9);
    for (let i = 0; i < floors; i++) {
      p.save();
      p.translate(0, -29 * i);
      p.scale(1 - 0.13 * i, 1);
      p.fillStyle = ink;
      p.fillRect(-42, -30, 84, 30);
      for (let j = -4; j <= 4; j++) {
        p.fillStyle = j % 3 ? '#ffdc9e' : '#ee8958';
        p.fillRect(j * 8 - 2, -19, 4, 13);
      }
      for (const sign of [-1, 1]) {
        p.save();
        p.scale(sign, 1);
        p.fillStyle = '#205963';
        p.beginPath();
        p.moveTo(-1, -51);
        p.bezierCurveTo(18, -38, 47, -24, 76, -38);
        p.quadraticCurveTo(67, -17, -1, -22);
        p.fill();
        p.lineWidth = 2.4;
        p.strokeStyle = gold;
        p.beginPath();
        p.moveTo(0, -26);
        p.quadraticCurveTo(70, -22, 79, -43);
        p.stroke();
        p.fillStyle = gold;
        p.fillRect(57, -26, 1.4, 20);
        disk(p, 58, -14, 4.8, '#fc8153');
        halo(p, 58, -14, 13, '#ff924477');
        p.restore();
      }
      p.restore();
    }
    const peak = -29 * floors - 20;
    polygon(p, gold, -4, peak, 0, peak - 23, 4, peak);
    disk(p, 0, peak - 12, 3.8, gold);
    p.restore();
  }
  pavilion(218, 152, 0.57, 2);
  pavilion(670, 168, 0.7, 2);
  pavilion(510, 198, 1.04, 4);
  pavilion(357, 212, 0.74, 1);
  // Low banks of mist break into curled, gold-edged ribbons.
  for (const [x, y, scale] of [[91, 172, 0.72], [258, 224, 1], [412, 228, 0.66], [565, 183, 0.82], [449, 250, 1.2]]) {
    p.save();
    p.translate(x, y);
    p.scale(scale, scale);
    p.fillStyle = day ? '#63b6ac' : '#7ddbd1bb';
    p.beginPath();
    p.moveTo(-70, 5);
    p.quadraticCurveTo(-35, 5, 0, -4);
    p.bezierCurveTo(5, -19, 20, -22, 32, -15);
    p.bezierCurveTo(45, -52, 102, -37, 91, -7);
    p.quadraticCurveTo(122, -8, 194, 0);
    p.fill();
    p.lineWidth = 1.7;
    p.strokeStyle = gold;
    p.beginPath();
    p.moveTo(-45, 10);
    p.lineTo(65, 2);
    p.bezierCurveTo(98, -3, 70, -41, 53, -19);
    p.bezierCurveTo(45, -4, 73, -4, 66, -17);
    p.stroke();
    p.restore();
  }
  return { city: finish(p) };
}
