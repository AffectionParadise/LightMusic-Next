import { clamp } from '../timeline.mjs';
import { disk, finish, halo, layer, polygon } from './panorama.mjs';

function smooth(x) {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
}

// Use the same gap on either side of the first sung frame, including after a seek.
export function frostAt(rows, frame, time) {
  const { count, current, next, elapsed } = frame;
  const previous = rows[count - 1];
  if (!previous || (!current && !next)) return 0;
  const gap = (current?.start ?? time) - previous.end;
  const thaw = current ? smooth(elapsed / Math.min(0.85, current.end - current.start)) : 0;
  return smooth(gap / 1.35) * (1 - thaw);
}


// The unlit city and its windows are separate transparent plates. Only their mix changes.
export function belobog(day) {
  const city = layer(), lights = layer();
  const snow = day ? '#ebfaff' : '#c9ebff';
  const slate = day ? '#53739a' : '#253e62';
  const iron = day ? '#354e71' : '#11233f';
  const gold = '#ffcf80';
  halo(city, 488, 184, 193, day ? '#76acd2' : '#649ddc');
  halo(city, 364, 117, 114, '#a4deff99');
  disk(city, 364, 117, 49, day ? '#fffdf1' : '#def5ff');
  disk(city, 340, 112, 7, '#9bcae843');
  disk(city, 351, 103, 3, '#9bcae841');
  for (const [x, y, r] of [[116, 169, 125], [300, 133, 150], [454, 114, 182], [637, 79, 175], [725, 125, 140], [217, 99, 180]]) {
    city.save();
    city.translate(x, y);
    city.scale(r / 160, r / 160);
    polygon(city, '#648bb3', -160, 145, -72, 61, -58, 64, 0, 0, 35, 34, 48, 30, 160, 145);
    polygon(city, '#3b5b85', 0, 0, 35, 34, 48, 30, 160, 145, 35, 145, 10, 62, 18, 65);
    polygon(city, snow, -108, 95, -72, 61, -58, 64, 0, 0, 35, 34, 48, 30, 86, 69, 49, 42, 34, 54, 6, 14, 12, 39, -4, 29, -51, 93, -39, 61, -62, 77, -72, 71);
    polygon(city, '#9ac6e2', -95, 128, -40, 74, -60, 111, -8, 53, -29, 102, -18, 96, -37, 135);
    city.restore();
  }
  // Stepped roofs, chimneys and narrow dormers descend from the citadel.
  for (let tier = 0; tier < 2; tier++) {
    for (let i = 0; i < 33; i++) {
      const x = i * 25 + tier * 9;
      const y = 153 + 34 * tier + Math.abs(x - 524) * 0.11 + (i * 37 % 23);
      const wall = tier ? iron : slate;
      city.fillStyle = wall;
      city.fillRect(x, y, 26, 300 - y);
      city.fillRect(x + 18, y - 19, 4, 20);
      polygon(city, wall, x - 3, y, x + 10, y - 16, x + 28, y);
      polygon(city, snow, x - 4, y + 1, x + 10, y - 18, x + 29, y, x + 10, y - 13);
      lights.clearRect(x, y - 10, 26, 300 - y);
      lights.fillStyle = gold;
      for (let j = 0; j < 6; j++) {
        if ((i * 17 + j * 7) % 5 < 2) continue;
        lights.fillRect(x + 4 + j % 3 * 7, y + 5 + Math.floor(j / 3) * 9, 3, 5);
      }
    }
  }
  function spire(x, y, width) {
    city.fillStyle = iron;
    city.fillRect(x - width, y, width * 2, 300 - y);
    lights.clearRect(x - width, y, width * 2, 300 - y);
    city.fillRect(x - 1, y - width * 4.5, 2, width * 2);
    polygon(city, slate, x - width, y, x, y, x, 300, x - width, 300);
    polygon(city, iron, x - width - 4, y, x, y - width * 3.6, x + width + 4, y);
    polygon(city, snow, x - width - 5, y, x, y - width * 3.6, x - width * 0.65, y);
    city.fillStyle = '#96bdd8';
    city.fillRect(x - width - 3, y, width * 2 + 6, 2);
    disk(lights, x, y - width * 4.5, 1.8, gold);
    lights.fillStyle = gold;
    for (const dx of [-0.5, 0, 0.5]) lights.fillRect(x + dx * width - 1.5, y + 6, 3, width * 1.2);
  }
  for (const x of [292, 401, 637, 713]) spire(x, 153 + x % 21, 9);
  spire(478, 132, 12);
  spire(570, 132, 12);
  spire(524, 100, 18);
  lights.clearRect(464, 160, 120, 140);
  polygon(city, iron, 464, 300, 464, 185, 524, 148, 584, 185, 584, 300);
  polygon(city, snow, 462, 186, 524, 146, 586, 186, 524, 151);
  lights.fillStyle = gold;
  for (let i = -4; i <= 4; i++) {
    const y = 164 + Math.abs(i) * 5;
    lights.fillRect(521 + i * 11, y, 5, 208 - y);
    lights.fillRect(521 + i * 11, 211, 5, 9);
  }
  disk(city, 524, 126, 24, iron);
  disk(city, 524, 126, 21, '#88aacc');
  disk(city, 524, 126, 19, iron);
  halo(lights, 524, 126, 53, '#ffaf5699');
  disk(lights, 524, 126, 18, '#ffdd91');
  lights.save();
  lights.translate(524, 126);
  lights.fillStyle = iron;
  for (let i = 0; i < 12; i++) {
    lights.fillRect(-0.8, -17, 1.6, 3);
    lights.rotate(Math.PI / 6);
  }
  polygon(lights, iron, -10, -6, 0, -2, 10, -11, 1, 2, -2, 2);
  lights.restore();
  for (const x of [312, 413, 524, 628, 698]) halo(lights, x, 197, 74, '#ffa34877');
  return { city: finish(city), lights: finish(lights) };
}

// Each pair of offshoots starts only when the ice reaches its point on the stem.
function crystal(path, x, y, angle, length, growth, depth) {
  const dx = length * Math.cos(angle), dy = length * Math.sin(angle);
  path.moveTo(x, y);
  path.lineTo(x + dx * growth, y + dy * growth);
  if (!depth) return;
  for (const at of [0.27, 0.49, 0.7, 0.85]) {
    if (growth <= at) break;
    for (const side of [-1, 1]) {
      crystal(path, x + dx * at, y + dy * at, angle + side * Math.PI / 3,
        length * (1 - at) * 0.54, clamp((growth - at) / (1 - at) * 1.5), depth - 1);
    }
  }
}

// One corner in design coordinates, mirrored four ways. Long interludes reuse the full path.
let fullFrost;
function frostPath(growth) {
  if (growth === 1 && fullFrost) return fullFrost;
  const path = new Path2D();
  for (const [angle, length] of [[0.16, 245], [0.58, 173], [1.24, 155]]) {
    crystal(path, 0, 0, angle, length, growth, 2);
  }
  if (growth === 1) fullFrost = path;
  return path;
}

export function paintFrost(p, size, frost, day) {
  const { width: w, height: h } = size;
  const scale = Math.min(w / 1280, h / 720);
  p.save();
  p.strokeStyle = day ? '#407cb2' : '#b7ebff';
  const path = frostPath(frost);
  p.lineWidth = Math.max(0.75 / scale, 1.2);
  p.globalAlpha = 0.72 * frost;
  for (const side of [-1, 1]) {
    for (const edge of [-1, 1]) {
      p.save();
      p.translate(w * (0.5 - side * 0.485), h * (0.5 - edge * 0.472));
      p.scale(side * scale, edge * scale);
      p.stroke(path);
      p.restore();
    }
  }
  p.restore();
}
