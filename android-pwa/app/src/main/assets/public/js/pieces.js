/**
 * pieces.js — FOUR KINGS ARENA piece skins (v3)
 * -----------------------------------------------------------------------
 * Six complete, visually distinct piece families rendered as inline SVG
 * (plus the glyph "Minimal" style handled by board.js). Original
 * geometry — not traced from any existing chess artwork.
 *
 *   staunton  Classic carved-wood Staunton: warm gradient body, bevel
 *             highlight, soft cast shadow.
 *   royal     Royal gold: polished metal gradient, specular streaks,
 *             rich rim shadow.
 *   crystal   Crystal glass: translucent body, facet lines, inner glow.
 *   medieval  Medieval iron: darkened metal, heavy outline, heraldic
 *             inlay cross.
 *   future    Futuristic neon: luminous body, glow filter, light accents.
 *   cartoon   Cartoon: bold rounded silhouettes with thick dark outlines.
 *
 * Every skin keeps the four player colours (gold/blue/green/red)
 * unmistakable — skins change the material, not the identity.
 */

const PIECE_SKINS = [
  { id: 'staunton', name: 'Classic Staunton' },
  { id: 'royal', name: 'Royal Gold' },
  { id: 'crystal', name: 'Crystal' },
  { id: 'medieval', name: 'Medieval' },
  { id: 'future', name: 'Futuristic' },
  { id: 'cartoon', name: 'Cartoon' },
  { id: 'minimal', name: 'Minimal (glyph)' },
];

function _lighten(hex, amt) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  r = Math.min(255, Math.round(r + (255 - r) * amt));
  g = Math.min(255, Math.round(g + (255 - g) * amt));
  b = Math.min(255, Math.round(b + (255 - b) * amt));
  return `rgb(${r},${g},${b})`;
}

function _darken(hex, amt) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  r = Math.round(r * (1 - amt));
  g = Math.round(g * (1 - amt));
  b = Math.round(b * (1 - amt));
  return `rgb(${r},${g},${b})`;
}

function _mix(hex, target, amt) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  const m = parseInt(String(target).replace('#', ''), 16);
  const blend = (a, b) => Math.round(a + (b - a) * amt);
  const r = blend((n >> 16) & 255, (m >> 16) & 255);
  const g = blend((n >> 8) & 255, (m >> 8) & 255);
  const b = blend(n & 255, m & 255);
  return `rgb(${r},${g},${b})`;
}

// ------------------------------------------------------------------
// Silhouettes — the classic family (staunton/royal/crystal/medieval/
// future share these forms) and a rounder cartoon family.
// ------------------------------------------------------------------

const CLASSIC_BODY = {
  P: `<ellipse cx="22" cy="38.2" rx="11.5" ry="3.4" class="pc-shadow"/>
      <path d="M12.5,37 Q12.5,26.5 17.5,22.5 Q13,19.5 13,14.5 A9,9 0 1,1 31,14.5 Q31,19.5 26.5,22.5 Q31.5,26.5 31.5,37 Z" fill="url(#body)"/>
      <circle cx="22" cy="13.5" r="3.6" fill="url(#hi)"/>
      <path d="M15,33 Q22,30 29,33 L29,36 Q22,33.5 15,36 Z" fill="url(#hi)" opacity="0.5"/>`,
  R: `<ellipse cx="22" cy="39.2" rx="13.8" ry="3.4" class="pc-shadow"/>
      <path d="M13,38.5 L13,31 L10.5,31 L10.5,14 L15,14 L15,18.5 L19,18.5 L19,14 L25,14 L25,18.5 L29,18.5 L29,14 L33.5,14 L33.5,31 L31,31 L31,38.5 Z" fill="url(#body)"/>
      <rect x="10.5" y="27.5" width="23" height="3.2" fill="url(#hi)" opacity="0.55"/>
      <rect x="12.5" y="34.5" width="19" height="2.6" fill="url(#hi)" opacity="0.4"/>`,
  N: `<ellipse cx="22" cy="39" rx="13" ry="3.4" class="pc-shadow"/>
      <path d="M13.5,38.5 Q11,28 15.5,23 Q10.5,21 10.5,15.5 Q10.5,9.5 17,7.5 Q16,11 18.2,12.2 Q23,6.8 30.5,10 Q35,12.2 33.8,18.5 Q32.8,23.5 27.5,24.5 Q32,27.5 31,33.5 L31,38.5 Z" fill="url(#body)"/>
      <circle cx="26.2" cy="14" r="1.7" fill="#101010" opacity="0.75"/>
      <path d="M17,7.5 Q19,12.5 24,12.5" stroke="url(#hi)" stroke-width="1.7" fill="none" opacity="0.75"/>
      <path d="M13,32 Q21,29 29,33" stroke="url(#hi)" stroke-width="1.4" fill="none" opacity="0.4"/>`,
  B: `<ellipse cx="22" cy="39" rx="12.2" ry="3.4" class="pc-shadow"/>
      <path d="M14,38.5 Q12.8,30 18,26 Q12.8,23 12.8,17.5 Q12.8,10.5 22,6.5 Q31.2,10.5 31.2,17.5 Q31.2,23 26,26 Q31.2,30 30,38.5 Z" fill="url(#body)"/>
      <circle cx="22" cy="5.6" r="2.7" fill="url(#hi)"/>
      <path d="M18,19.5 L26,19.5 M22,15.5 L22,23.5" stroke="#141414" stroke-width="1.5" opacity="0.5"/>
      <path d="M15.5,33 Q22,30.5 28.5,33 L28.5,36 Q22,33.8 15.5,36 Z" fill="url(#hi)" opacity="0.45"/>`,
  Q: `<ellipse cx="22" cy="39.2" rx="14.2" ry="3.4" class="pc-shadow"/>
      <path d="M11.5,38.5 Q10.5,28 16,24 L11.5,11.5 L18,17 L20,7 L22,15.5 L24,7 L26,17 L32.5,11.5 L28,24 Q33.5,28 32.5,38.5 Z" fill="url(#body)"/>
      <circle cx="11.5" cy="10.6" r="2.1" fill="url(#hi)"/><circle cx="22" cy="6.2" r="2.3" fill="url(#hi)"/><circle cx="32.5" cy="10.6" r="2.1" fill="url(#hi)"/>
      <rect x="12.8" y="33.5" width="18.4" height="2.8" fill="url(#hi)" opacity="0.5"/>`,
  K: `<ellipse cx="22" cy="39.2" rx="14.2" ry="3.4" class="pc-shadow"/>
      <path d="M11.5,38.5 Q10.5,27 17,23 Q11.5,20 12.5,13.5 Q13.8,9 22,9 Q30.2,9 31.5,13.5 Q32.5,20 27,23 Q33.5,27 32.5,38.5 Z" fill="url(#body)"/>
      <rect x="20.3" y="1.8" width="3.4" height="8.4" fill="url(#hi)"/>
      <rect x="17.6" y="4.3" width="8.8" height="3.4" fill="url(#hi)"/>
      <rect x="13.4" y="32.8" width="17.2" height="2.8" fill="url(#hi)" opacity="0.5"/>`,
};

const CARTOON_BODY = {
  P: `<ellipse cx="22" cy="38.5" rx="12" ry="3.2" class="pc-shadow"/>
      <path d="M13,37 Q13,25 18,21 A8.5,8.5 0 1,1 26,21 Q31,25 31,37 Z" fill="url(#body)" stroke="url(#edge)" stroke-width="2.4" stroke-linejoin="round"/>`,
  R: `<ellipse cx="22" cy="39.2" rx="13.5" ry="3.2" class="pc-shadow"/>
      <path d="M12,38 L12,29 L10,29 L10,13 Q10,11 12,11 L15,11 L15,16 L19,16 L19,11 L25,11 L25,16 L29,16 L29,11 L32,11 Q34,11 34,13 L34,29 L32,29 L32,38 Z" fill="url(#body)" stroke="url(#edge)" stroke-width="2.4" stroke-linejoin="round"/>`,
  N: `<ellipse cx="22" cy="39" rx="13" ry="3.2" class="pc-shadow"/>
      <path d="M13,38 Q10,27 15,22 Q10,20 11,14 Q12,7 19,6 Q18,10 21,11.5 Q26,6.5 32,10 Q36,13 34,19 Q32,24 27,25 Q31,29 30,38 Z" fill="url(#body)" stroke="url(#edge)" stroke-width="2.4" stroke-linejoin="round"/>
      <circle cx="27" cy="13.5" r="2.4" fill="#fff"/><circle cx="27.6" cy="13.9" r="1.1" fill="#181818"/>`,
  B: `<ellipse cx="22" cy="39" rx="12.5" ry="3.2" class="pc-shadow"/>
      <path d="M13,38 Q12,29 17.5,25.5 Q12,22 12.5,16 Q13,8.5 22,5 Q31,8.5 31.5,16 Q32,22 26.5,25.5 Q32,29 31,38 Z" fill="url(#body)" stroke="url(#edge)" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M18,19 L26,19 M22,15 L22,23" stroke="url(#edge)" stroke-width="2.2" stroke-linecap="round"/>`,
  Q: `<ellipse cx="22" cy="39.2" rx="14" ry="3.2" class="pc-shadow"/>
      <path d="M11,38 Q10,27 16,23.5 L11,10 L18,16 L20,5.5 L22,14.5 L24,5.5 L26,16 L33,10 L28,23.5 Q34,27 33,38 Z" fill="url(#body)" stroke="url(#edge)" stroke-width="2.4" stroke-linejoin="round"/>
      <circle cx="11" cy="9" r="2.6" fill="url(#body)" stroke="url(#edge)" stroke-width="1.8"/>
      <circle cx="22" cy="4.6" r="2.8" fill="url(#body)" stroke="url(#edge)" stroke-width="1.8"/>
      <circle cx="33" cy="9" r="2.6" fill="url(#body)" stroke="url(#edge)" stroke-width="1.8"/>`,
  K: `<ellipse cx="22" cy="39.2" rx="14" ry="3.2" class="pc-shadow"/>
      <path d="M11,38 Q10,26 17,22.5 Q11,19 12.5,12.5 Q14,8 22,8 Q30,8 31.5,12.5 Q33,19 27,22.5 Q34,26 33,38 Z" fill="url(#body)" stroke="url(#edge)" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M22,2.2 L22,10.4 M17.8,5.2 L26.2,5.2" stroke="url(#edge)" stroke-width="3.4" stroke-linecap="round"/>`,
};

// ------------------------------------------------------------------
// Per-skin style builders: gradients/filters referencing #body/#hi/#edge
// ------------------------------------------------------------------

function _skinDefs(skin, hex, uid) {
  const light = _lighten(hex, 0.55);
  const dark = _darken(hex, 0.38);
  const deep = _darken(hex, 0.62);
  switch (skin) {
    case 'royal': {
      const goldL = _mix(hex, '#fff3c4', 0.45);
      const goldM = _mix(hex, '#e8b64c', 0.35);
      const goldD = _mix(hex, '#6b4a12', 0.55);
      return `
        <linearGradient id="body-${uid}" x1="0" y1="0" x2="0.25" y2="1">
          <stop offset="0" stop-color="${goldL}"/><stop offset="0.45" stop-color="${goldM}"/><stop offset="1" stop-color="${goldD}"/>
        </linearGradient>
        <linearGradient id="hi-${uid}" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#fffbe8" stop-opacity="0.98"/><stop offset="1" stop-color="#f6d271" stop-opacity="0.55"/>
        </linearGradient>
        <linearGradient id="edge-${uid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="${_mix(hex, '#ffffff', 0.6)}"/><stop offset="1" stop-color="${goldD}"/>
        </linearGradient>
        <filter id="sh-${uid}" x="-40%" y="-40%" width="180%" height="180%">
          <feDropShadow dx="0" dy="1.4" stdDeviation="1.1" flood-color="#2a1c04" flood-opacity="0.55"/>
        </filter>`;
    }
    case 'crystal': {
      return `
        <linearGradient id="body-${uid}" x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0" stop-color="${_lighten(hex, 0.75)}" stop-opacity="0.92"/>
          <stop offset="0.5" stop-color="${light}" stop-opacity="0.72"/>
          <stop offset="1" stop-color="${dark}" stop-opacity="0.85"/>
        </linearGradient>
        <linearGradient id="hi-${uid}" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#ffffff" stop-opacity="0.95"/><stop offset="1" stop-color="#ffffff" stop-opacity="0.18"/>
        </linearGradient>
        <linearGradient id="edge-${uid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#ffffff" stop-opacity="0.9"/><stop offset="1" stop-color="${_lighten(hex, 0.35)}" stop-opacity="0.5"/>
        </linearGradient>
        <filter id="sh-${uid}" x="-40%" y="-40%" width="180%" height="180%">
          <feDropShadow dx="0" dy="1" stdDeviation="1.4" flood-color="${deep}" flood-opacity="0.5"/>
        </filter>`;
    }
    case 'medieval': {
      const iron = _mix(hex, '#2b2f36', 0.62);
      const ironL = _mix(hex, '#8a929c', 0.42);
      return `
        <linearGradient id="body-${uid}" x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0" stop-color="${ironL}"/><stop offset="0.5" stop-color="${iron}"/><stop offset="1" stop-color="${_darken(hex, 0.72)}"/>
        </linearGradient>
        <linearGradient id="hi-${uid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="${_lighten(hex, 0.6)}"/><stop offset="1" stop-color="${_lighten(hex, 0.15)}"/>
        </linearGradient>
        <linearGradient id="edge-${uid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="${_lighten(hex, 0.3)}"/><stop offset="1" stop-color="#14161a"/>
        </linearGradient>
        <filter id="sh-${uid}" x="-40%" y="-40%" width="180%" height="180%">
          <feDropShadow dx="0" dy="1.6" stdDeviation="1.2" flood-color="#000" flood-opacity="0.6"/>
        </filter>`;
    }
    case 'future': {
      return `
        <linearGradient id="body-${uid}" x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stop-color="${_lighten(hex, 0.65)}"/><stop offset="1" stop-color="${dark}"/>
        </linearGradient>
        <linearGradient id="hi-${uid}" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="${_lighten(hex, 0.8)}"/>
        </linearGradient>
        <linearGradient id="edge-${uid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="${_lighten(hex, 0.55)}"/>
        </linearGradient>
        <filter id="glow-${uid}" x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="1.6" result="b"/>
          <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
        <filter id="sh-${uid}" x="-40%" y="-40%" width="180%" height="180%">
          <feDropShadow dx="0" dy="0" stdDeviation="1.8" flood-color="${_lighten(hex, 0.5)}" flood-opacity="0.8"/>
        </filter>`;
    }
    case 'cartoon': {
      return `
        <linearGradient id="body-${uid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="${_lighten(hex, 0.4)}"/><stop offset="1" stop-color="${dark}"/>
        </linearGradient>
        <linearGradient id="hi-${uid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="${light}"/>
        </linearGradient>
        <linearGradient id="edge-${uid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#2a2a2a"/><stop offset="1" stop-color="#101010"/>
        </linearGradient>
        <filter id="sh-${uid}" x="-40%" y="-40%" width="180%" height="180%">
          <feDropShadow dx="0" dy="1.2" stdDeviation="0.8" flood-color="#000" flood-opacity="0.4"/>
        </filter>`;
    }
    case 'staunton':
    default:
      return `
        <linearGradient id="body-${uid}" x1="0.1" y1="0" x2="0.75" y2="1">
          <stop offset="0" stop-color="${light}"/><stop offset="0.55" stop-color="${_mix(hex, '#ffffff', 0.1)}"/><stop offset="1" stop-color="${dark}"/>
        </linearGradient>
        <linearGradient id="hi-${uid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#ffffff" stop-opacity="0.95"/><stop offset="1" stop-color="#ffffff" stop-opacity="0.3"/>
        </linearGradient>
        <linearGradient id="edge-${uid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="${_lighten(hex, 0.5)}"/><stop offset="1" stop-color="${deep}"/>
        </linearGradient>
        <filter id="sh-${uid}" x="-40%" y="-40%" width="180%" height="180%">
          <feDropShadow dx="0" dy="1.3" stdDeviation="1" flood-color="#000" flood-opacity="0.42"/>
        </filter>`;
  }
}

function _skinExtras(skin, uid) {
  // Small inlay details per skin, drawn over the base body.
  switch (skin) {
    case 'royal':
      return `<path d="M15,30 L29,26" stroke="url(#hi-${uid})" stroke-width="1.1" opacity="0.5" fill="none"/>`;
    case 'crystal':
      return `<path d="M14,20 L22,10 L30,20 M17,32 L22,24 L27,32" stroke="#ffffff" stroke-width="0.9" opacity="0.45" fill="none"/>`;
    case 'medieval':
      return `<path d="M22,12 L22,26 M16,19 L28,19" stroke="url(#hi-${uid})" stroke-width="1.6" opacity="0.55" fill="none"/>`;
    case 'future':
      return `<path d="M13,24 L31,24 M16,29 L28,29" stroke="url(#hi-${uid})" stroke-width="0.9" opacity="0.7" fill="none"/>`;
    default:
      return '';
  }
}

/**
 * Build one piece as inline SVG.
 * @param {'P'|'N'|'B'|'R'|'Q'|'K'} type
 * @param {string} hex player colour
 * @param {object} opts { skin, inert }
 */
function pieceSVG(type, hex, opts) {
  const skin = (opts && opts.skin) || 'staunton';
  const inert = opts && opts.inert;
  const uid = 'p' + Math.random().toString(36).slice(2, 9);
  const isCartoon = skin === 'cartoon';
  const body = isCartoon ? CARTOON_BODY[type] : CLASSIC_BODY[type];
  const glow = skin === 'future' ? ` filter="url(#glow-${uid})"` : '';
  const filled = (body || '')
    .replace(/url\(#body\)/g, `url(#body-${uid})`)
    .replace(/url\(#hi\)/g, `url(#hi-${uid})`)
    .replace(/url\(#edge\)/g, `url(#edge-${uid})`);
  return `<svg viewBox="0 0 44 44" class="fka-svg-piece skin-${skin}${inert ? ' inert' : ''}" aria-hidden="true">
    <defs>${_skinDefs(skin, hex, uid)}</defs>
    <g filter="url(#sh-${uid})"${glow}>
      ${filled}
      ${_skinExtras(skin, uid)}
    </g>
  </svg>`;
}

if (typeof window !== 'undefined') {
  window.pieceSVG = pieceSVG;
  window.PIECE_SKINS = PIECE_SKINS;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { pieceSVG, PIECE_SKINS };
}
