import { NAV, STORIES, UI } from './data.js';
import { labeller, land, mark, place, poly, routePath } from './map.js';

const Q = new URLSearchParams(location.search);
const lang = Q.get('lang') ?? 'de';
export const story = STORIES[Q.get('story') ?? 'tide'];
const view = Q.get('view') ?? 'start';
export const phone = innerWidth < 768;
const stacked = innerWidth < 1100;
const side = stacked ? 177 : 217;
const rtl = lang === 'ar';
export const textOf = (o) => o?.[lang] || o?.en || '';
const loc = lang === 'ar' ? 'ar-EG' : lang;
export const num = (n) => Number(n).toLocaleString(loc);
export const say = (k, v = {}) =>
  (UI[lang][k] ?? UI.en[k]).replace(/\{(\w)\}/g, (_, x) =>
    typeof v[x] === 'number' ? num(v[x]) : v[x],
  );
document.documentElement.lang = lang;
document.documentElement.dir = rtl ? 'rtl' : 'ltr';
document.body.className = Q.get('theme') ?? 'day';
export const ch = story.ch.map(([t, w, p, who, ten, sum], i) => ({
  n: i + 1,
  t: textOf(t),
  w,
  p: story.places.find((x) => x.id === p),
  who: who
    .split(' ')
    .map((id) => story.people.find((x) => x.id === id))
    .filter(Boolean),
  ten,
  sum: sum ? textOf(sum) : '',
}));
/** True for the stretch from chapter `i` to the next one when both have text. */
const drawn = (i) => Boolean(ch[i]?.w && ch[i + 1]?.w);
/** Cuts the route into what is written and what is planned; chapters may be written in any order. */
const stretches = (at, fine) => {
  const out = { solid: '', rest: '' };
  for (let i = 0; i < ch.length - 1; i++)
    out[drawn(i) ? 'solid' : 'rest'] += poly(
      Array.from({ length: fine + 1 }, (_, k) => at((i + k / fine) / (ch.length - 1))),
    );
  return out;
};
export const total = ch.reduce((s, c) => s + c.w, 0);
const actName = story.nonfiction ? 'part' : 'act';
const mid = rtl ? 'rtl' : 'ltr';
const uiFont = (w, s) => `${w} ${s}px Commissioner, NotoArabic, NotoJP`;
const ICON = [
  '<path d="M3 11 12 4l9 7v9H3z"/>',
  '<path d="M5 3h10l4 4v14H5zM9 11h6M9 15h6"/>',
  '<path d="m4 20 4-1L19 8l-3-3L5 16z"/>',
  '<path d="M6 4v16M6 6h12M6 12h9M6 18h12"/>',
  '<path d="M5 12h.01M12 12h.01M19 12h.01"/>',
];
export const shell = (active, body, cls = '') => {
  const nav = NAV[lang];
  const tabs = [nav[0], nav[2], nav[3], nav[9], say('moreNav')];
  return `<div class="app ${cls}"><nav><div class="brand"><svg width="28" height="28" viewBox="0 0 28 28" fill="none" stroke="var(--act)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"><path d="M3 5l5.5 18L14 9l5.5 14L25 5"/></svg>WorldScript</div>${nav.map((x, i) => (x === '' ? (i > 15 ? '<i class="sp"></i>' : '<i></i>') : `<a class="${x === nav[active] ? 'on' : ''}">${x}</a>`)).join('')}</nav><main>${body}</main>
  <div class="tabs">${tabs.map((x, i) => `<a class="${x === nav[active] || (i === 4 && ![0, 2, 3, 9].includes(active)) ? 'on' : ''}"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">${ICON[i]}</svg>${x}</a>`).join('')}</div></div>`;
};
const sampleLine = (kind) =>
  `<svg width="38" height="10"><path class="rt ${kind}" d="M3 5H35"/></svg>`;
const entity = (p) =>
  `<div class="ent">${mark(p.m, 28)}<div>${textOf(p.n)}${textOf(p.r) ? `<small>${textOf(p.r)}</small>` : ''}</div></div>`;

/** The one route of the project, drawn on the land that the written chapters made. */
function storyMap(w, h, free) {
  const r = routePath(story.title.en, free, false, rtl);
  const n = ch.length;
  const at = ch.map((_, i) => r.at(n === 1 ? 0.5 : i / Math.max(1, n - 1)));
  const now = story.now;
  const avg = total / Math.max(1, ch.filter((c) => c.w).length);
  const hills = [];
  const spread = Math.min(w, h) * (n > 40 ? 0.06 : phone ? 0.1 : 0.088);
  ch.forEach((c, i) => {
    if (!c.w) return;
    const k = (c.w / avg) * (n > 40 ? 1.4 : 3.1);
    hills.push([...at[i], k]);
    if (ch[i + 1]?.w) {
      const share = (i + 0.5) / (n - 1);
      hills.push([...r.at(share), k * 0.18]);
    }
  });
  const levels = Array.from({ length: 12 }, (_, i) => 0.45 + i);
  const { solid, rest } = stretches((s) => r.at(s), n > 40 ? 8 : 30);
  const lab = labeller(
    w,
    h,
    r.points.filter((_, i) => i % 2 === 0),
    free.block ? [free.block] : [],
  );
  let text = '';
  let dots = '';
  const every = n > 40 ? 10 : 1;
  const [nx, ny] = at[now - 1];
  lab.block({ x: nx - 12, y: ny - 12, w: 24, h: 24 });
  text += lab.put(ch[now - 1].t, at[now - 1], {
    font: uiFont(700, phone ? 16 : 18),
    size: phone ? 16 : 18,
    cls: 'lnow halo',
    gaps: [18, 30, 46, 66, 90],
    must: true,
  });
  ch.forEach((c, i) => {
    const [x, y] = at[i];
    if (c.n === now) return;
    const small = n > 40;
    if (!small || c.n % 10 === 0 || !c.w === false)
      dots += `<circle class="st ${c.w ? '' : 'p'}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${small ? 2.6 : c.w ? 5.2 : 3.6}"/>`;
    if (c.n % every === 0 || (n > 40 && c.n === 1))
      text += lab.put(num(c.n), at[i], {
        font: uiFont(600, 12.5),
        size: 12.5,
        cls: 'lnum halo',
        gaps: [10, 15],
        pad: 2,
      });
  });
  for (const [x, y] of at) lab.block({ x: x - 8, y: y - 8, w: 16, h: 16 });
  let from = 0;
  for (const a of story.acts) {
    const own = at.slice(from, a.to);
    const others = at.filter((_, i) => i < from || i >= a.to);
    text += lab.region(textOf(a.t), own, others, {
      font: uiFont(300, phone ? 19 : 24),
      size: phone ? 18 : 23,
      cls: 'lact halo',
    });
    from = a.to;
  }
  return `<svg class="map" viewBox="0 0 ${w} ${h}" direction="${mid}" role="img" aria-label="${textOf(story.title)}">${land(hills, w, h, spread, levels, story.title.en)}<path class="cas" d="${solid}"/><path class="rt pl" d="${rest}"/><path class="rt" d="${solid}"/>${dots}<circle cx="${nx}" cy="${ny}" r="11" fill="var(--sheet)" stroke="var(--route)" stroke-width="3"/><circle cx="${nx}" cy="${ny}" r="5.5" fill="var(--route)"/>${text}</svg>`;
}
export const VIEWS = {
  start() {
    const W = phone ? innerWidth : innerWidth - side;
    const H = phone ? 318 : stacked ? 380 : 540;
    const c = ch[story.now - 1];
    if (story.empty) {
      const g =
        Array.from({ length: Math.ceil(W / 60) }, (_, i) => `M${i * 60} 0V${H}`).join('') +
        Array.from({ length: Math.ceil(H / 60) }, (_, i) => `M0 ${i * 60}H${W}`).join('');
      const [x, y] = stacked ? [60, 200] : [600, 372];
      return shell(
        0,
        `<section class="hero"><div class="mapbox" style="${stacked ? '' : 'height:540px'}"><svg class="map" viewBox="0 0 ${W} ${H}"><path class="grid" d="${g}" opacity=".6"/><path class="rt pl" d="M${x} ${y}C${x + 90} ${y - 110} ${x + 150} ${y + 40} ${x + 240} ${y - 70}" opacity=".9"/><circle cx="${x}" cy="${y}" r="11" fill="var(--sheet)" stroke="var(--route)" stroke-width="3"/><circle cx="${x}" cy="${y}" r="5.5" fill="var(--route)"/></svg></div>
      <div class="block"><h1>${textOf(story.title)}</h1><p class="where">${say('emptyH')}</p><p class="log" style="margin:6px 0 24px">${say('emptyP')}</p><button class="go">${say('emptyGo')}</button><div class="ways"><button class="quiet">${say('emptyPlan')}</button><button class="quiet">${say('emptyTpl')}</button><button class="quiet">${say('emptyImport')}</button></div></div></section>
      <section class="under"><div class="foot" style="border:0;padding:0"><button class="quiet">${say('details')}</button></div></section>`,
        'empty',
      );
    }
    const bw = 392;
    const free = stacked
      ? { x: 26, y: 34, w: W - 52, h: H - 62 }
      : rtl
        ? { x: 46, y: 50, w: W - bw - 96, h: H - 130 }
        : { x: bw + 46, y: 50, w: W - bw - 96, h: H - 130 };
    if (!stacked) free.block = { x: rtl ? W - bw - 10 : 0, y: 0, w: bw + 10, h: H };
    const step = story.goal / 6;
    const cells = Array.from(
      { length: 6 },
      (_, i) =>
        `<b><u style="width:${Math.max(0, Math.min(1, (total - i * step) / step)) * 100}%"></u></b>`,
    ).join('');
    const ppl = story.people.slice(0, story.people.length > 8 ? 5 : 4);
    const plc = story.places.slice(0, 5);
    return shell(
      0,
      `<section class="hero"><div class="mapbox" style="${stacked ? '' : 'height:540px'}">${storyMap(W, H, free)}</div>
      <div class="block"><h1>${textOf(story.title)}</h1><p class="log">${textOf(story.logline)}</p><p class="where">${say('of', { n: story.now, m: ch.length })}: ${c.t}</p><q>${textOf(story.last)}</q><button class="go">${say('cont')}</button></div>
      <div class="key"><span>${sampleLine('')}${say('written')}</span><span>${sampleLine('pl')}${say('planned')}</span><span>${say('contour')}</span></div></section>
      <section class="under"><div class="legend"><div><h2>${say(story.nonfiction ? 'sources' : 'people')}</h2>${ppl.map(entity).join('')}${story.people.length > ppl.length ? `<button class="quiet" style="margin-top:6px">${say('allN', { n: story.people.length })}</button>` : ''}</div>
      <div><h2>${say('places')}</h2>${plc.map((p) => `<div class="ent water">${place(p.k, 22)}<div>${textOf(p.n)}</div></div>`).join('')}${story.places.length > 5 ? `<button class="quiet" style="margin-top:6px">${say('allN', { n: story.places.length })}</button>` : ''}</div></div>
      <div class="goal"><h2>${say('goal', { n: story.goal })}</h2><div class="scale"><div class="steps">${cells}</div><div class="tick">${[0, 3, 6].map((i) => `<span>${num(Math.round(i * step))}</span>`).join('')}</div></div><p style="margin-top:12px">${say('pace', { n: story.goal - total, d: story.perDay, x: textOf(story.done) })}</p><p class="dim" style="margin-top:4px">${say('today', { n: 640 })}</p></div>
      <div class="foot"><span class="dim">${say('backup')}</span><button class="quiet">${say('backupGo')}</button><button class="quiet">${say('details')}</button><button class="quiet">${say('insights')}</button></div></section>`,
    );
  },
  board() {
    let from = 0;
    const small = ch.length > 40;
    const cols = story.acts.map((a, k) => {
      const list = ch.slice(from, a.to);
      from = a.to;
      const shown = small ? list.slice(k === 1 ? 25 : 0, (k === 1 ? 25 : 0) + 11) : list;
      const hidden = list.length - shown.length;
      return `<div class="actc"><h2>${textOf(a.t)}<small>${say(actName, { n: k + 1 })}, ${say('words', { n: list.reduce((s, c) => s + c.w, 0) })}</small></h2>${shown.map((c) => `<article class="sc ${c.w ? '' : 'p'} ${c.n === story.now ? 'now' : ''}" data-n="${c.n}"><span class="dot"></span><div><h3><span class="no">${num(c.n)}</span>${c.t}${c.w ? `<span class="n">${num(c.w)}</span>` : ''}</h3>${c.sum && !small ? `<p>${c.sum}</p>` : ''}<div class="meta"><span class="marks">${c.who.map((p) => mark(p.m, 20)).join('')}</span>${c.p ? `<span class="water">${place(c.p.k, 16)}${textOf(c.p.n)}</span>` : `<span class="dim">${say('noPlace')}</span>`}</div></div></article>`).join('')}${hidden ? `<button class="quiet" style="margin-inline-start:36px;margin-top:8px">${say('more', { n: hidden })}</button>` : `<button class="quiet" style="margin-inline-start:36px;margin-top:8px">${say('add')}</button>`}</div>`;
    });
    return shell(
      9,
      `<header class="bar"><h1>${say('board')}</h1><div class="seg"><button class="on">${say('acts')}</button><button>${say('canvas')}</button><button>${say('subplots')}</button></div><button class="pick">${mark(story.people[0].m, 20)}${say('follow')}</button><button class="quiet">${say('beat')}</button></header><div class="profile" id="profile"></div><div class="acts" id="acts"><svg class="wires" id="wires"></svg>${cols.join('')}</div>`,
    );
  },
  person() {
    const p = story.people[0];
    const mine = ch.filter((c) => c.who.includes(p));
    const F = {
      de: [
        'Die letzte Hafenlaterne anzünden und erfahren, was mit der versunkenen Stadt geschah.',
        'Aufgewachsen bei ihrer Großmutter in der Unterstadt. Mara las Gezeitentafeln, bevor sie Bücher las. Als die Fähre stehen blieb, erbte sie eine verschlossene Truhe voller Briefe und ein Versprechen, das sie nie gegeben hat.',
        'Schmal und wettergegerbt, das dunkle Haar steif vom Salz, am Band der Messingkompass ihrer Großmutter.',
        'Aufmerksam, stur, auf stille Art komisch',
        'Zählt Dinge, wenn sie Angst hat. Vertraut Karten mehr als Menschen.',
        'Von der Beobachterin der Flut zu der, die entscheidet, was das Meer behält.',
      ],
      en: [
        'To light the last harbour lantern and learn what happened to the drowned city.',
        'Raised by her grandmother in the lower town, Mara learned to read tide tables before she could read books. When the ferry stopped running she inherited a locked trunk of letters and a promise she did not make.',
        "Slight and weathered, with salt-stiff dark hair and her grandmother's brass compass on a cord.",
        'Observant, stubborn, quietly funny',
        'Counts things when anxious; trusts maps more than people',
        'From an observer of the tide to the person who decides what the sea keeps.',
      ],
    }[lang];
    const REL = {
      de: ['Mentor wider Willen', 'erst Gegnerin, dann verbündet', 'schuldet ihm eine Antwort'],
      en: ['Reluctant mentor', 'Opponent, later ally', 'owes him an answer'],
    }[lang];
    const w = phone ? innerWidth - 36 : 404;
    const h1 = 196;
    const h2 = 292;
    const r = routePath(story.title.en, { x: 14, y: 26, w: w - 28, h: h1 - 48 }, false, rtl);
    const n = ch.length;
    const at = ch.map((_, i) => r.at(i / Math.max(1, n - 1)));
    const { solid, rest } = stretches((s) => r.at(s), 20);
    const lab = labeller(
      w,
      h1,
      r.points.filter((_, i) => i % 2 === 0),
    );
    const strip = `<svg width="${w}" height="${h1}"><g opacity=".42"><path class="rt pl" d="${rest}"/><path class="rt" style="stroke-width:2.5" d="${solid}"/></g>${mine
      .map((c) => {
        const [x, y] = at[c.n - 1];
        return `<g transform="translate(${x - 9} ${y - 9})" opacity="${c.w ? 1 : 0.62}">${mark(p.m, 18)}</g>`;
      })
      .join(
        '',
      )}${mine.map((c) => lab.put(num(c.n), at[c.n - 1], { font: uiFont(600, 12.5), size: 12.5, cls: 'lnum halo', gaps: [13, 18], pad: 1 })).join('')}</svg>`;
    const others = [
      [0.79, 0.27, 1, 6],
      [0.24, 0.3, 2, 4],
      [0.5, 0.78, 3, 2],
    ];
    const cx = w * 0.5;
    const cy = h2 * 0.47;
    const net = `<svg width="${w}" height="${h2}">${others.map(([x, y, , s]) => `<path d="M${cx} ${cy}L${x * w} ${y * h2}" stroke="var(--line)" stroke-width="${s}" stroke-linecap="round"/>`).join('')}<g transform="translate(${cx - 24} ${cy - 24})">${mark(p.m, 48)}</g>${others.map(([x, y, i], k) => `<g transform="translate(${x * w - 17} ${y * h2 - 17})">${mark(story.people[i].m, 34)}</g><text class="lch halo" text-anchor="middle" x="${x * w}" y="${y * h2 + (y < 0.5 ? -40 : 35)}">${textOf(story.people[i].n)}</text><text class="halo" text-anchor="middle" x="${x * w}" y="${y * h2 + (y < 0.5 ? -23 : 51)}" style="font:400 13px var(--ui);fill:var(--ink2)">${REL[k]}</text>`).join('')}</svg>`;
    return shell(
      7,
      `<div class="person"><section class="pinfo"><div class="phead">${mark(p.m, phone ? 58 : 76)}<div><h1>${textOf(p.n)}</h1><p class="dim">${textOf(p.r)}</p></div></div><dl class="facts">${['mot', 'back', 'look', 'traits', 'flaws', 'arc'].map((k, i) => `<dt>${say(k)}</dt><dd>${F[i]}</dd>`).join('')}</dl><div class="row"><button class="pick" style="font-weight:600">${say('edit')}</button><button class="quiet">${say('sign')}</button><button class="quiet">${say('portrait')}</button><button class="quiet">${say('interview')}</button><button class="quiet">${say('ai')}</button></div></section>
    <section class="pmap"><h2>${say('appears', { n: mine.length, m: ch.length })}</h2>${strip}<h2 style="margin-top:14px">${say('links')}</h2>${net}</section></div>`,
    );
  },
  atlas() {
    const W = phone ? innerWidth : innerWidth - side - (stacked ? 0 : 316);
    const H = phone ? 430 : stacked ? 560 : innerHeight - 73;
    const m = 24;
    const cols = phone ? 5 : 8;
    const rows = phone ? 6 : 8;
    const cw = (W - m) / cols;
    const rh = (H - m) / rows;
    const xy = (p) => [m + p.x * (W - m), m + p.y * (H - m)];
    const placed = story.places.filter((p) => p.x !== undefined);
    const ref = (p) => {
      const [x, y] = xy(p);
      return 'ABCDEFGH'[Math.floor((x - m) / cw)] + (1 + Math.floor((y - m) / rh));
    };
    const set = (p) => ch.filter((c) => c.p === p);
    const hills = placed.flatMap((p) => {
      const words = set(p).reduce((s, c) => s + c.w, 0);
      return [[...xy(p), Math.max(0.6, words / 1400)]];
    });
    const g =
      Array.from({ length: cols + 1 }, (_, i) => `M${m + i * cw} 0V${H}`).join('') +
      Array.from({ length: rows + 1 }, (_, i) => `M0 ${m + i * rh}H${W}`).join('');
    const stops = ch.filter((c) => c.p?.x !== undefined && c.w);
    const used = {};
    let legs = '';
    const pts = [];
    const nums = {};
    stops.forEach((c, i) => {
      nums[c.p.id] = [...(nums[c.p.id] ?? []), c.n];
      const next = stops[i + 1];
      if (!next || next.p === c.p) return;
      const [x1, y1] = xy(c.p);
      const [x2, y2] = xy(next.p);
      const key = [c.p.id, next.p.id].sort().join();
      used[key] = (used[key] ?? 0) + 1;
      const bend =
        (used[key] % 2 ? 1 : -1) *
        (0.16 + 0.1 * Math.floor(used[key] / 2)) *
        (c.p.id < next.p.id ? 1 : -1);
      const mx = (x1 + x2) / 2 - (y2 - y1) * bend;
      const my = (y1 + y2) / 2 + (x2 - x1) * bend;
      legs += `M${x1} ${y1}Q${mx} ${my} ${x2} ${y2}`;
      for (let t = 0; t <= 1; t += 0.05)
        pts.push([
          (1 - t) ** 2 * x1 + 2 * t * (1 - t) * mx + t * t * x2,
          (1 - t) ** 2 * y1 + 2 * t * (1 - t) * my + t * t * y2,
        ]);
    });
    const lab = labeller(W, H, pts, [
      { x: 0, y: 0, w: W, h: m },
      { x: 0, y: 0, w: m, h: H },
    ]);
    placed.forEach((p) => {
      const [x, y] = xy(p);
      lab.block({ x: x - 17, y: y - 17, w: 34, h: 34 });
    });
    const text =
      placed
        .map((p) =>
          lab.put(textOf(p.n), xy(p), {
            font: uiFont(600, phone ? 17 : 19),
            size: phone ? 16 : 18,
            cls: 'lpl halo',
            gaps: [22, 32, 48, 70],
            pad: 3,
            must: true,
          }),
        )
        .join('') +
      placed
        .map((p) =>
          nums[p.id]
            ? lab.put(nums[p.id].map(num).join(', '), xy(p), {
                font: uiFont(600, 13),
                size: 13,
                cls: 'lnum halo',
                gaps: [22, 30, 44, 60],
                pad: 2,
              })
            : '',
        )
        .join('');
    const symbols = placed
      .map((p) => {
        const [x, y] = xy(p);
        return `<circle cx="${x}" cy="${y}" r="16" fill="var(--sheet)" stroke="var(--water)" stroke-width="2"/><g transform="translate(${x - 10} ${y - 10})" style="color:var(--water)">${place(p.k, 20)}</g>`;
      })
      .join('');
    const refs =
      Array.from(
        { length: cols },
        (_, i) =>
          `<text class="ref" text-anchor="middle" x="${m + (i + 0.5) * cw}" y="16">${'ABCDEFGH'[i]}</text>`,
      ).join('') +
      Array.from(
        { length: rows },
        (_, i) =>
          `<text class="ref" text-anchor="middle" x="12" y="${m + (i + 0.5) * rh + 4}">${i + 1}</text>`,
      ).join('');
    return shell(
      8,
      `<header class="bar"><h1>${textOf(story.world) || textOf(story.title)}</h1><div class="seg"><button class="on">${say('atlas')}</button><button>${say('list')}</button></div><button class="pick">${say('everyone')}</button></header><div class="atlas"><div class="amap" dir="ltr"><svg class="map" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMin slice">${land(
        hills,
        W,
        H,
        Math.min(W, H) * 0.105,
        Array.from({ length: 12 }, (_, i) => 0.45 + i),
        'atlas',
      )}<path class="grid" d="${g}" opacity=".75"/><rect width="${W}" height="${m}" fill="var(--sheet)"/><rect width="${m}" height="${H}" fill="var(--sheet)"/><path class="grid" style="stroke:var(--ink2)" d="M${m} ${H}V${m}H${W}"/>${refs}<path class="cas" d="${legs}"/><path class="rt" d="${legs}"/>${symbols}${text}</svg></div>
    <aside class="aside"><h2>${say('onMap')}</h2>${placed.map((p) => `<div class="ix">${place(p.k, 20)}<div><span class="water">${textOf(p.n)}</span><br><small class="dim">${say('scenesHere', { n: set(p).length })}</small></div><b class="at">${ref(p)}</b></div>`).join('')}<h2 style="margin-top:22px">${say('notOnMap')}</h2>${story.places
      .filter((p) => p.x === undefined)
      .map(
        (p) =>
          `<div class="ix">${place(p.k, 20)}<div><span class="water">${textOf(p.n)}</span><br><small class="dim">${say(
            'scenesHere',
            { n: set(p).length },
          )
            .replace(/^1 Szenen/, '1 Szene')
            .replace(
              /^1 scenes/,
              '1 scene',
            )}</small></div><button class="quiet">${say('putOn')}</button></div>`,
      )
      .join(
        '',
      )}<div class="key" style="position:static;flex-wrap:wrap;gap:6px 18px;padding:18px 0 0"><span>${sampleLine('')}${say('route')}</span><span>${say('contour')}</span></div></aside></div>`,
    );
  },
  people() {
    return shell(
      7,
      `<header class="bar"><h1>${say('people')}</h1><button class="pick dim" style="min-width:230px">${say('find')}</button><button class="go" style="min-height:40px;width:auto;font-size:15px;padding:0 18px">${say('newP')}</button></header><div class="pidx">${story.people.map((p) => `<div class="ent">${mark(p.m, 26)}<div>${textOf(p.n)}</div></div>`).join('')}</div>`,
    );
  },
};
/** Board only: the route follows the stations that the layout placed. */
function wireBoard() {
  const box = document.getElementById('acts');
  if (!box) return;
  const o = box.getBoundingClientRect();
  const cols = [...box.querySelectorAll('.actc')];
  let solid = '';
  let rest = '';
  let prev = null;
  cols.forEach((col) => {
    [...col.querySelectorAll('.sc')].forEach((s) => {
      const d = s.querySelector('.dot').getBoundingClientRect();
      const p = [d.x + d.width / 2 - o.x, d.y + d.height / 2 - o.y];
      const n = +s.dataset.n;
      if (prev) {
        let seg;
        if (Math.abs(prev.p[0] - p[0]) < 4) seg = `M${prev.p}L${p}`;
        else {
          const low =
            Math.max(
              prev.p[1],
              ...[...prev.col.children].map((c) => c.getBoundingClientRect().bottom - o.y),
            ) + 12;
          const dir = Math.sign(p[0] - prev.p[0]);
          const gx = p[0] - dir * 24;
          const top = p[1];
          seg = `M${prev.p}V${low - 14}q0 14 ${dir * 14} 14H${gx - dir * 14}q${dir * 14} 0 ${dir * 14} -14V${top + 14}q0 -14 ${dir * 14} -14H${p[0]}`;
        }
        if (drawn(n - 2)) solid += seg;
        else rest += seg;
      }
      prev = { p, col };
    });
  });
  document.getElementById('wires').innerHTML =
    `<path class="rt pl" d="${rest}"/><path class="rt" d="${solid}"/>`;
  const pr = document.getElementById('profile');
  const w = pr.clientWidth;
  const h = pr.clientHeight;
  const n = ch.length;
  const px = (i) => {
    const v = 30 + (i / (n - 1)) * (w - 60);
    return rtl ? w - v : v;
  };
  const py = (t) => h - 6 - (t / 10) * (h - 30);
  const pts = ch.map((c, i) => [px(i), py(c.ten)]);
  const cut = story.now;
  const curve = (a) =>
    a
      .map((p, i) => {
        if (!i) return `M${p}`;
        const q = a[i - 1];
        const m = (p[0] + q[0]) / 2;
        return `C${m} ${q[1]} ${m} ${p[1]} ${p}`;
      })
      .join('');
  const parts = (written, wrap) =>
    pts
      .slice(1)
      .map((_, i) => (drawn(i) === written ? wrap(curve(pts.slice(i, i + 2)), i) : ''))
      .join('');
  pr.innerHTML = `<svg width="${w}" height="${h}">${parts(true, (d, i) => `<path d="${d}V${h}H${pts[i][0]}Z" fill="var(--l2)"/>`)}${parts(false, (d) => `<path class="rt pl" d="${d}"/>`)}${parts(true, (d) => `<path class="rt" style="stroke-width:2.8" d="${d}"/>`)}<circle cx="${pts[cut - 1][0]}" cy="${pts[cut - 1][1]}" r="6" fill="var(--route)" stroke="var(--sheet)" stroke-width="2.5"/><text class="lnum" x="${rtl ? w - 14 : 14}" y="20" text-anchor="${'start'}" direction="${mid}">${say('tension')}</text></svg>`;
}
// The label widths are measured on a canvas, which does not wait for a font.
const faces = () =>
  Promise.all(
    ['300', '500', '600', '700'].map((w) =>
      document.fonts.load(uiFont(w, 18), textOf(story.title)),
    ),
  );
export const draw = () =>
  faces().then(() => {
    document.body.innerHTML = VIEWS[view]();
    wireBoard();
    document.body.dataset.ready = '1';
  });
