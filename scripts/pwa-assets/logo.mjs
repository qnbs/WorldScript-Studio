/**
 * The one drawing of the WorldScript Studio logo: a W whose middle is a pen nib.
 * Every logo picture in this repository is made from here by `node scripts/pwa-assets/render-icons.mjs`.
 */
const BACKGROUND = '#0f172a';
const LETTER = '#38bdf8';
const NIB = '#f8fafc';

const stroke = (d, width, color) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;

/** From 25 pixels on: the nib has its slit and hole. */
const large = (letter, nib, cut) =>
  stroke('M104 150 L184 376 L205 338', 50, letter) +
  stroke('M408 150 L328 376 L307 338', 50, letter) +
  `<path d="M256 78 C276 138 320 178 320 232 L256 342 L192 232 C192 178 236 138 256 78 Z" fill="${nib}"/>` +
  stroke('M256 142 V222', 10, cut) +
  `<circle cx="256" cy="232" r="30" fill="${cut}"/>`;

/** Up to 24 pixels: stronger strokes, a plain nib and more room between the two. */
const small =
  stroke('M76 144 L158 404 L218 322', 62, LETTER) +
  stroke('M436 144 L354 404 L294 322', 62, LETTER) +
  `<path d="M256 48 C268 92 312 116 312 158 L256 250 L200 158 C200 116 244 92 256 48 Z" fill="${NIB}"/>`;

const colored = large(LETTER, NIB, BACKGROUND);
const tile = `<rect width="512" height="512" rx="112" fill="${BACKGROUND}"/>`;
const svg = (body, viewBox = '0 0 512 512') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>\n`;

export const largeLogo = svg(tile + colored);
export const smallLogo = svg(tile + small);

/** Shows the drawing that fits its size. Without style support the large one stays. */
export const faviconSvg = svg(
  `<title>WorldScript Studio</title><style>@media(max-width:24px){.large{display:none}.small{display:inline}}</style>${tile}<g class="large">${colored}</g><g class="small" display="none">${small}</g>`,
);

/** Android and iOS cut the corners themselves; the W stays in the maskable safe zone (radius 40 percent). */
export const fullBleedLogo = svg(
  `<rect width="512" height="512" fill="${BACKGROUND}"/><g transform="translate(256 256) scale(0.92) translate(-256 -256)">${colored}</g>`,
);

/** Only the alpha channel counts; the operating system tints it. */
export const monochromeLogo = svg(
  `<mask id="cut" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">${large('#fff', '#fff', '#000')}</mask><rect width="512" height="512" mask="url(#cut)"/>`,
);

/** The picture shown when someone shares a link. Text font: Noto Sans (OFL). */
export const linkPreview = svg(
  `<rect width="1200" height="630" fill="${BACKGROUND}"/><g transform="translate(20 79) scale(0.92)">${colored}</g>` +
    `<g font-family="Noto Sans"><text x="500" y="312" font-weight="700" font-size="66" fill="${NIB}">WorldScript Studio</text>` +
    '<g font-size="34" fill="#cbd5e1"><text x="502" y="378">Write novels, build worlds.</text><text x="502" y="426">Local-first, with or without AI.</text></g></g>',
  '0 0 1200 630',
);
