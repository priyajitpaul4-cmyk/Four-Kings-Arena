/**
 * css-audit.test.js — responsive cascade verification.
 * ---------------------------------------------------------------------------
 * jsdom does not evaluate width/height media queries at all, so the layout
 * tests can only check the sizing maths. This test closes that gap by
 * resolving the cascade itself:
 *
 *   · every stylesheet is parsed into rules, keeping the @media / @supports
 *     nesting as a condition chain,
 *   · each condition is evaluated against a target viewport,
 *   · matching rules are ordered by (specificity, source order) exactly as a
 *     browser does, and the winning value is reported,
 *   · elements are matched with real DOM matching (jsdom's Element.matches).
 *
 * It then asserts the design contract at every viewport in the brief, which
 * is what catches "desktop rule leaks onto the phone" regressions.
 *
 * Requires jsdom:  npm install --no-save jsdom
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

let passed = 0, failed = 0;
function ok(cond, label) {
  if (cond) { passed++; console.log('  ✓ ' + label); }
  else { failed++; console.error('  ✗ ' + label); }
}

const root = path.join(__dirname, '..');
const SHEETS = ['css/style.css', 'css/board.css', 'css/responsive.css',
  'css/game-premium.css', 'css/screens.css', 'css/arena-mobile.css'];

/* ------------------------------------------------------------------ */
/* tiny CSS parser                                                     */
/* ------------------------------------------------------------------ */
function stripComments(s) { return s.replace(/\/\*[\s\S]*?\*\//g, ''); }

function parseRules(css, conditions = []) {
  const out = [];
  const src = stripComments(css);
  let i = 0;
  const readBlock = () => {
    let depth = 1, start = i;
    while (i < src.length && depth > 0) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') { depth--; if (depth === 0) break; }
      i++;
    }
    return src.slice(start, i);
  };
  while (i < src.length) {
    const brace = src.indexOf('{', i);
    if (brace === -1) break;
    const prelude = src.slice(i, brace).trim();
    i = brace + 1;
    const body = readBlock();
    i++;
    if (prelude.startsWith('@media')) {
      const cond = prelude.slice(6).trim();
      out.push(...parseRules(body, [...conditions, { type: 'media', cond }]));
    } else if (prelude.startsWith('@supports')) {
      out.push(...parseRules(body, [...conditions, { type: 'supports', cond: prelude.slice(9).trim() }]));
    } else if (prelude.startsWith('@')) {
      // @keyframes, @font-face, @charset … irrelevant to layout resolution
    } else {
      const decls = body.split(';').map(d => d.trim()).filter(Boolean).map(d => {
        const c = d.indexOf(':');
        if (c < 0) return null;
        return { prop: d.slice(0, c).trim().toLowerCase(), value: d.slice(c + 1).trim() };
      }).filter(Boolean);
      if (decls.length) out.push({ selectors: prelude.split(',').map(s => s.trim()), decls, conditions });
    }
  }
  return out;
}

function evalCondition(c, vp) {
  if (c.type === 'supports') return true;          // modern-browser branch
  // comma = OR
  const parts = c.cond.split(',').map(p => p.trim()).filter(Boolean);
  return parts.some(part => {
    // split on `and` at the top level (our queries never nest parens)
    const clauses = part.split(/\band\b/).map(s => s.trim()).filter(Boolean);
    return clauses.every(cl => evalClause(cl, vp));
  });
}

function evalClause(clause, vp) {
  const m = clause.replace(/^\(|\)$/g, '').match(/^([a-z-]+)\s*:\s*(.+)$/i);
  if (!m) return true;
  const prop = m[1].toLowerCase();
  const val = m[2].trim().toLowerCase();
  switch (prop) {
    case 'orientation': {
      const portrait = vp.h >= vp.w;
      return val === 'portrait' ? portrait : !portrait;
    }
    case 'max-width': return vp.w <= parseFloat(val);
    case 'min-width': return vp.w >= parseFloat(val);
    case 'max-height': return vp.h <= parseFloat(val);
    case 'min-height': return vp.h >= parseFloat(val);
    case 'display-mode': return false;              // browser context, not standalone
    case 'pointer': return vp.coarse ? val === 'coarse' : val === 'fine';
    case 'prefers-reduced-motion': return false;
    default: return true;
  }
}

function specificity(sel) {
  const ids = (sel.match(/#[\w-]+/g) || []).length;
  const classes = (sel.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)[\w-]+(?:\([^)]*\))?/g) || []).length;
  const types = (sel.replace(/#[\w-]+|\.[\w-]+|\[[^\]]+\]|::?[\w-]+(?:\([^)]*\))?/g, ' ')
    .match(/\b[a-z][\w-]*/gi) || []).length;
  return ids * 10000 + classes * 100 + types;
}

/* ------------------------------------------------------------------ */
/* resolution                                                          */
/* ------------------------------------------------------------------ */
function buildRules() {
  const all = [];
  SHEETS.forEach((file, sheetIndex) => {
    const css = fs.readFileSync(path.join(root, file), 'utf8');
    parseRules(css).forEach((r, idx) => all.push({ ...r, sheetIndex, order: sheetIndex * 100000 + idx }));
  });
  return all;
}

function resolve(el, prop, rules, vp) {
  let best = null;
  for (const rule of rules) {
    if (!rule.conditions.every(c => evalCondition(c, vp))) continue;
    const decl = rule.decls.filter(d => d.prop === prop).pop();
    if (!decl) continue;
    for (const sel of rule.selectors) {
      let match = false;
      try { match = el.matches(sel.split('::')[0]); } catch (e) { match = false; }
      if (!match) continue;
      const spec = specificity(sel);
      const imp = /!important/.test(decl.value);
      const better = !best
        || (imp && !best.important)
        || (imp === !!best.important && (spec > best.spec || (spec === best.spec && rule.order >= best.order)));
      if (better) {
        best = { spec, order: rule.order, value: decl.value, important: /!important/.test(decl.value) };
      }
    }
  }
  return best ? best.value : null;
}

function makeDom() {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const dom = new JSDOM(html, { url: 'https://localhost/' });
  // the game screen is only display:block while active — mark it active
  const game = dom.window.document.getElementById('screen-game');
  game.classList.add('active');
  dom.window.document.body.classList.add('game-running');
  return dom.window.document;
}

const rules = buildRules();
/* debug helper:  node tests/css-audit.test.js --why 390 844 '#panel-red' width */
if (process.argv[2] === '--why') {
  const vp = { w: +process.argv[3], h: +process.argv[4] };
  const doc = makeDom();
  const el = doc.querySelector(process.argv[5]);
  for (const rule of rules) {
    const decl = rule.decls.filter(d => d.prop === process.argv[6]).pop();
    if (!decl) continue;
    if (!rule.selectors.some(s => { try { return el.matches(s); } catch (e) { return false; } })) continue;
    console.log(rule.conditions.map(c => c.cond).join(' && ') || '(none)', '|', rule.selectors.join(','), '=>', decl.value,
      '| applies:', rule.conditions.every(c => evalCondition(c, vp)), '| order', rule.order);
  }
  process.exit(0);
}
console.log(`\ncss-audit: ${rules.length} rules parsed from ${SHEETS.length} stylesheets`);

const VIEWPORTS = [
  { name: '320×568  small phone', w: 320, h: 568 },
  { name: '360×800  standard phone', w: 360, h: 800 },
  { name: '375×812  iPhone X', w: 375, h: 812 },
  { name: '390×844  iPhone 14', w: 390, h: 844 },
  { name: '412×915  Pixel 7', w: 412, h: 915 },
  { name: '430×932  large phone', w: 430, h: 932 },
  { name: '768×1024 tablet portrait', w: 768, h: 1024 },
  { name: '1366×768 laptop', w: 1366, h: 768 },
  { name: '1920×1080 desktop', w: 1920, h: 1080 },
  { name: '844×390  phone landscape', w: 844, h: 390 },
];

const PHONE = (vp) => vp.h >= vp.w && vp.w <= 900;               // compact corner layout
const val = (v) => v == null ? null : v.replace(/\s*!important\s*$/, '').trim();
const COMPACT_CHROME = (vp) => PHONE(vp) || (vp.w > vp.h && vp.h <= 500);

for (const vp of VIEWPORTS) {
  const doc = makeDom();
  const panel = doc.getElementById('panel-red');
  const secondary = doc.getElementById('secondary-controls');
  const moreBar = doc.getElementById('ctrl-more-bar');
  const board = doc.getElementById('board');
  const arena = doc.getElementById('arena');
  const side = doc.querySelector('.game-side');
  const get = (el, p) => val(resolve(el, p, rules, vp));

  console.log(`\n  ${vp.name}`);

  if (PHONE(vp)) {
    ok(get(panel, 'position') === 'absolute', 'timer panels absolutely positioned in the corners');
    ok(/calc\(var\(--fka-cell\) \* 3\)/.test(get(panel, 'width') || ''), 'panel width = 3 board columns');
    ok(/calc\(var\(--fka-cell\) \* 1\.75\)/.test(get(panel, 'height') || ''), 'panel height = 1.75 board columns');
    const fs_ = get(panel, 'font-size') || '';
    ok(/var\(--fka-cell\)/.test(fs_), 'panel typography scales with the board (not the viewport)');
    ok(get(secondary, 'display') === 'none', 'wide secondary bar hidden (replaced by the sheet)');
    ok(get(moreBar, 'display') === 'flex', '"More" control is visible');
    ok(get(board, 'border') === '0', 'board has no ornate frame');
    ok(get(doc.body, 'overflow') === 'hidden' || get(doc.body, 'overflow-x') === 'hidden' ||
      get(doc.body, 'position') === 'fixed', 'page cannot scroll behind the board');
  } else if (vp.w > vp.h && vp.h <= 500) {
    ok(get(secondary, 'display') === 'none', 'short landscape also uses the sheet');
    ok(get(moreBar, 'display') === 'flex', '"More" control is visible in short landscape');
    ok(get(panel, 'position') !== 'absolute', 'landscape keeps the panels in grid cells');
  } else {
    ok(get(secondary, 'display') === 'flex', 'desktop/laptop keeps the wide control bar');
    ok(get(moreBar, 'display') === 'none', '"More" button hidden on desktop');
    ok(get(panel, 'position') !== 'absolute', 'desktop keeps the panels in grid cells');
    const mw = parseFloat(get(panel, 'max-width'));
    ok(mw > 100 && mw <= 220, `desktop panels keep a sane maximum width (${mw}px)`);
  }
}

/* the compact layout must not exist at all above 900px in portrait */
{
  const vp = { name: '1024×1366 tablet portrait', w: 1024, h: 1366 };
  const doc = makeDom();
  const panel = doc.getElementById('panel-red');
  const pos = resolve(panel, 'position', rules, vp);
  ok(pos !== 'absolute', 'large portrait tablets use the wide layout (no corner overlay)');
}

console.log(`\ncss-audit tests: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
