/* Land, route and signs. Every shape here is computed from the project: nothing is decoration. */
export const COLORS = {
  ochre: '#9A6200',
  petrol: '#0F766E',
  plum: '#86307A',
  slate: '#4D5475',
  indigo: '#4A3FD6',
  moss: '#47702F',
  rose: '#BE2F63',
  brick: '#A04A24',
};
const SHAPES = {
  bar: '<path d="M3 8.7h18v6.6H3z"/>',
  post: '<path d="M8.7 3h6.6v18H8.7z"/>',
  dot: '<circle cx="12" cy="12" r="5.5"/>',
  ring: '<circle cx="12" cy="12" r="5.2" fill="none" stroke="currentColor" stroke-width="3.4"/>',
  diamond: '<path d="M12 4.5 19.5 12 12 19.5 4.5 12z"/>',
  triangle: '<path d="M12 5 20 18.5H4z"/>',
  cross:
    '<path d="m5 7.4 2.4-2.4L12 9.6 16.6 5 19 7.4 14.4 12l4.6 4.6-2.4 2.4-4.6-4.6L7.4 19 5 16.6 9.6 12z"/>',
  plus: '<path d="M9.8 4.5h4.4v5.3h5.3v4.4h-5.3v5.3H9.800v-5.3H4.500V9.800h5.300z"/>',
  chevron: '<path d="M5 14.5 12 6l7 8.500v4.700l-7-8-7 8z"/>',
  half: '<path d="M3.2 20.8V3.2h17.6z"/>',
  two: '<circle cx="7.5" cy="12" r="3.7"/><circle cx="16.5" cy="12" r="3.7"/>',
  corner: '<path d="M3.2 3.2h17.6v6H9.2v11.6h-6z"/>',
};
/** Way sign of a person: a white plate with one painted shape, the same in every theme. */
export const mark = ([shape, color], size = 24) =>
  `<svg class="mark" width="${size}" height="${size}" viewBox="0 0 24 24" style="color:${COLORS[color]}" fill="currentColor" aria-hidden="true"><rect x="1" y="1" width="22" height="22" rx="3" fill="#fff" stroke="var(--plate)" stroke-width="1.3"/>${SHAPES[shape]}</svg>`;
const PLACE = {
  city: '<circle cx="10" cy="10" r="7"/><circle cx="10" cy="10" r="2.6" fill="currentColor"/>',
  village: '<circle cx="10" cy="10" r="5"/>',
  castle: '<path d="M4 17V6h3v2.500h1.500V6h3v2.500H13V6h3v11z"/>',
  temple: '<path d="M3 17h14M5 14V9m5 5V9m5 5V9M3 7l7-4 7 4z"/>',
  forest: '<path d="M10 2.5 15.5 13h-11zM10 13v4.5"/>',
  mountain: '<path d="m2 16 6-10 3 5 2-3 5 8z"/>',
  other: '<path d="M10 3v14M3 10h14" /><circle cx="10" cy="10" r="3.2"/>',
};
export const place = (k, size = 18) =>
  `<svg class="place" width="${size}" height="${size}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${PLACE[k] ?? PLACE.other}</svg>`;

const seeded = (text) => {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h ^= h >>> 13;
    return ((h >>> 0) % 10000) / 10000;
  };
};

/** The path of the story through `area`; the same project always gets the same path. */
export function routePath(seed, area, vertical, mirrored) {
  const rnd = seeded(seed);
  const n = 5;
  const raw = [];
  const knots = [];
  // Knots alternate between the sides at uneven distances; a spline through them turns back on itself now and then, like a trail.
  for (let k = 0; k <= n; k++) {
    const side = k % 2 ? 1 : -1;
    knots.push([
      k / n + (k && k < n ? (rnd() - 0.5) * 0.075 : 0),
      k === 0 ? 0.62 : k === n ? 0.4 : 0.5 + side * (0.17 + rnd() * 0.27),
    ]);
  }
  const spline = (a, b, c, d, t) =>
    0.5 *
    (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
  for (let i = 0; i <= 560; i++) {
    const s = (i / 560) * n;
    const k = Math.min(n - 1, Math.floor(s));
    const t = s - k;
    const calm = Math.min(1, s / 1.3, (n - s) / 0.8);
    const g = (j) => knots[Math.max(0, Math.min(n, j))];
    const along0 = spline(g(k - 1)[0], g(k)[0], g(k + 1)[0], g(k + 2)[0], t);
    const across =
      spline(g(k - 1)[1], g(k)[1], g(k + 1)[1], g(k + 2)[1], t) +
      calm * (0.05 * Math.sin(s * 5.1 + 1) + 0.022 * Math.sin(s * 10.3));
    const along =
      along0 + calm * (0.055 * Math.sin(2 * Math.PI * (s / 2 + 0.2)) + 0.012 * Math.sin(s * 8.7));
    let x = vertical ? across : along;
    const y = vertical ? along : across;
    if (mirrored) x = 1 - x;
    raw.push([
      area.x + Math.max(0, Math.min(1, x)) * area.w,
      area.y + Math.max(0, Math.min(1, y)) * area.h,
    ]);
  }
  const len = [0];
  for (let i = 1; i < raw.length; i++)
    len.push(len[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  return {
    at(share) {
      const want = share * len[len.length - 1];
      let i = len.findIndex((v) => v >= want);
      if (i < 1) i = 1;
      const k = (want - len[i - 1]) / (len[i] - len[i - 1] || 1);
      return [
        raw[i - 1][0] + k * (raw[i][0] - raw[i - 1][0]),
        raw[i - 1][1] + k * (raw[i][1] - raw[i - 1][1]),
      ];
    },
    points: raw,
  };
}
export const poly = (pts) =>
  pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');

/** Contour rings of the land: `hills` are [x, y, height in lines]. */
export function land(hills, w, h, spread, levels, seed) {
  const cell = Math.max(6, Math.round(Math.sqrt((w * h) / 9000)));
  const nx = Math.ceil(w / cell) + 3;
  const ny = Math.ceil(h / cell) + 3;
  const rnd = seeded(`${seed}land`);
  const waves = Array.from({ length: 7 }, () => [
    (rnd() - 0.5) * 0.05,
    (rnd() - 0.5) * 0.05,
    rnd() * 6.28,
  ]);
  const f = new Float32Array(nx * ny);
  for (let j = 1; j < ny - 1; j++)
    for (let i = 1; i < nx - 1; i++) {
      const x = (i - 1) * cell;
      const y = (j - 1) * cell;
      let v = 0;
      for (const [hx, hy, hh, s = 1] of hills) {
        const d = ((x - hx) ** 2 + (y - hy) ** 2) / (2 * (spread * s) ** 2);
        if (d < 9) v += hh * Math.exp(-d);
      }
      let n = 0;
      for (const [a, b, c] of waves) n += Math.sin(a * x + b * y + c);
      f[j * nx + i] = v * (1 + 0.075 * n);
    }
  const top = Math.max(...f) / 12.4;
  for (let i = 0; i < f.length; i++) f[i] /= top || 1;
  const rings = (level) => {
    const next = new Map();
    const pos = new Map();
    const pt = (i, j, side) => {
      const key = side === 0 ? `${i},${j}h` : `${i},${j}v`;
      if (!pos.has(key)) {
        const a = f[j * nx + i];
        const b = side === 0 ? f[j * nx + i + 1] : f[(j + 1) * nx + i];
        const k = (level - a) / (b - a);
        pos.set(
          key,
          side === 0 ? [(i - 1 + k) * cell, (j - 1) * cell] : [(i - 1) * cell, (j - 1 + k) * cell],
        );
      }
      return key;
    };
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const c =
          (f[j * nx + i] >= level) * 8 +
          (f[j * nx + i + 1] >= level) * 4 +
          (f[(j + 1) * nx + i + 1] >= level) * 2 +
          (f[(j + 1) * nx + i] >= level) * 1;
        if (c === 0 || c === 15) continue;
        const top0 = () => pt(i, j, 0);
        const low = () => pt(i, j + 1, 0);
        const lead = () => pt(i, j, 1);
        const trail = () => pt(i + 1, j, 1);
        const seg = {
          1: [[low, lead]],
          2: [[trail, low]],
          3: [[trail, lead]],
          4: [[top0, trail]],
          5: [
            [top0, lead],
            [low, trail],
          ],
          6: [[top0, low]],
          7: [[top0, lead]],
          8: [[lead, top0]],
          9: [[low, top0]],
          10: [
            [lead, low],
            [trail, top0],
          ],
          11: [[trail, top0]],
          12: [[lead, trail]],
          13: [[low, trail]],
          14: [[lead, low]],
        }[c];
        for (const [a, b] of seg) next.set(a(), b());
      }
    let d = '';
    while (next.size) {
      const start = next.keys().next().value;
      let k = start;
      let ring = [];
      while (next.has(k)) {
        ring.push(pos.get(k));
        const n = next.get(k);
        next.delete(k);
        k = n;
      }
      if (ring.length < 5) continue;
      for (let r = 0; r < 2; r++)
        ring = ring.flatMap((p, i) => {
          const q = ring[(i + 1) % ring.length];
          return [
            [p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25],
            [p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75],
          ];
        });
      d += `${poly(ring)}Z`;
    }
    return d;
  };
  return levels
    .map(
      (level, i) =>
        `<path class="land l${Math.min(i >> 1, 5)}${i % 4 === 3 ? ' index' : ''}" d="${rings(level)}"/>`,
    )
    .join('');
}

/** Puts labels where they cover neither the route nor each other; what finds no room is left out. */
export function labeller(w, h, route, blocked = []) {
  const boxes = [...blocked];
  const ctx = document.createElement('canvas').getContext('2d');
  const hits = (b) =>
    b.x < 4 ||
    b.y < 4 ||
    b.x + b.w > w - 4 ||
    b.y + b.h > h - 4 ||
    boxes.some((o) => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y);
  const near = (b, pad) =>
    route.some(
      ([x, y]) => x > b.x - pad && x < b.x + b.w + pad && y > b.y - pad && y < b.y + b.h + pad,
    );
  return {
    block: (b) => boxes.push(b),
    put(text, [x, y], { font, size, cls, gaps = [16, 28, 44, 64], pad = 5, must = false }) {
      ctx.font = font;
      const tw = ctx.measureText(text).width + 4;
      const th = size * 1.25;
      const sides = [
        [1, 0],
        [-1, 0],
        [0, -1],
        [0, 1],
        [1, -1],
        [1, 1],
        [-1, -1],
        [-1, 1],
      ];
      const find = (distances, overRoute) => {
        for (const g of distances)
          for (const [ax, ay] of sides) {
            const box = {
              x: x + ax * g * (ay ? 0.7 : 1) + (ax < 0 ? -tw : ax === 0 ? -tw / 2 : 0),
              y: y + ay * g * (ax ? 0.7 : 1) + (ay < 0 ? -th : ay === 0 ? -th / 2 : 0),
              w: tw,
              h: th,
            };
            if (!hits(box) && (overRoute || !near(box, pad))) return box;
          }
        return null;
      };
      // A name that must appear rather crosses the route than drifts to a neighbour.
      let best = must ? (find(gaps.slice(0, 2), false) ?? find(gaps, true)) : find(gaps, false);
      if (!best && must)
        best = { x: Math.min(Math.max(8, x - tw / 2), w - tw - 8), y: y + 20, w: tw, h: th };
      if (!best) return '';
      boxes.push(best);
      return `<text class="${cls}" x="${(best.x + tw / 2).toFixed(1)}" y="${(best.y + th * 0.76).toFixed(1)}" text-anchor="middle">${text}</text>`;
    },
    /** A region name: the free spot closest to its own stretch of the route and clearly away from the other stretches. */
    region(text, own, others, { font, size, cls }) {
      ctx.font = font;
      const tw = ctx.measureText(text).width * 1.08 + 8;
      const th = size * 1.3;
      let best = null;
      let score = 1e9;
      for (let y = 8; y < h - th - 8; y += 9)
        for (let x = 8; x < w - tw - 8; x += 9) {
          const b = { x, y, w: tw, h: th };
          if (hits(b) || near(b, 9)) continue;
          const d = (p) =>
            Math.hypot(Math.max(x - p[0], 0, p[0] - x - tw), Math.max(y - p[1], 0, p[1] - y - th));
          const mine = own.map(d);
          const s =
            Math.min(...mine) * 1.4 +
            mine.reduce((a, v) => a + v, 0) / mine.length -
            Math.min(140, ...others.map(d)) * 0.8;
          if (s < score) {
            score = s;
            best = b;
          }
        }
      if (!best) return '';
      boxes.push(best);
      return `<text class="${cls}" x="${(best.x + tw / 2).toFixed(1)}" y="${(best.y + th * 0.76).toFixed(1)}" text-anchor="middle">${text}</text>`;
    },
  };
}
