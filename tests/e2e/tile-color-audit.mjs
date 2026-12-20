// Mr. Roni 12/20: "I don't see the tiles being the same colors on the local model. They all look different."
// Discovery audit (no selector list): logs in the throwaway test account against the real backend, opens every tab and
// sheet at 5 iPhone widths, and lists EVERY visible gray box inside a card or open sheet whose background is not the one
// tile fill rgb(30,30,38). Buttons, inputs, toggles, thumbnails, progress bars, and the cards/sheets themselves are skipped.
// Run: PW=<playwright> JK_USER=.. JK_PASS=.. node tests/e2e/tile-color-audit.mjs <outDir> [--assert]
import { createRequire } from 'module';
import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import { writeFileSync, existsSync } from 'fs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '../../jacked-pwa');
const PORT = Number(process.env.JK_PORT || 8793);
const OUT = process.argv[2] || '/tmp';
const SIZES = [['375', 375, 667], ['393', 393, 852], ['402', 402, 874], ['430', 430, 932], ['440', 440, 956]];
const TABS = ['home', 'routines', 'exercises', 'metrics', 'leaderboard'];
const SHEETS = [
  ['profile', 'openProf()'], ['versions', 'openVN()'], ['plate', 'openPlate()'], ['badges', 'openAch()'],
  ['quickstart', 'openQS()'], ['newroutine', 'openCR()'],
  ['day', 'openDay(new Date().toISOString().slice(0,10))'],
  ['workout', '(()=>{const h=JSON.parse(localStorage.jk_hist||"[]");if(h[0])openWE(h[0].id)})()'],
  ['exinfo', '(()=>{const h=JSON.parse(localStorage.jk_hist||"[]");const id=h[0]?.exercises?.[0]?.id||"bench";openExInfo(id)})()'],
  ['recap', 'openRecapNow()'],
];
const EXE = [process.env.HOME + '/Library/Caches/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-mac-x64/chrome-headless-shell',
  process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-linux64/chrome-headless-shell'].find(existsSync);
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '--directory', APP], { stdio: 'ignore' });
for (let i = 0; i < 50; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/index.html`)).ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
const browser = await chromium.launch({ executablePath: EXE, args: ['--no-sandbox', '--disable-gpu'] });
const misses = []; const counts = [];
const dump = () => {
  const isGray = c => { const m = c.match(/rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)/); if (!m) return false;
    const [r, g, b, a] = [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]]; if (a < 0.05) return false;
    return Math.max(r, g, b) - Math.min(r, g, b) <= 24 && Math.max(r, g, b) >= 14 && Math.max(r, g, b) <= 90 || (a < 1 && r > 200 && g > 200 && b > 200); };
  const SKIP = 'button,input,select,textarea,label,img,svg,canvas,video,[role=switch],[role=button],.tog,.switch,.btn,.chip,a';
  const sheets = [...document.querySelectorAll('.open[id$=Modal]')];
  const containers = (sheets.length ? sheets : [...document.querySelectorAll('.page.active :is(.sec,.metric-card,.cw)')]).filter(e => e.getClientRects().length);
  const out = [], seen = new Set(); let tiles = 0;
  for (const c of containers) for (const e of c.querySelectorAll('*')) {
    if (seen.has(e)) continue; seen.add(e);
    const r = e.getBoundingClientRect(); if (r.width < 24 || r.height < 18) continue;
    if (e.matches(':is(.sec,.metric-card,.cw,.md,.mo)') || e.parentElement?.matches('.mo')) continue;
    if (r.width <= 60 && Math.abs(r.width - r.height) < 4 && !(e.innerText || '').trim()) continue; // square exercise thumbnail / icon well
    if (!(e.innerText || '').trim() && e.children.length === 1 && e.firstElementChild.matches('svg,img')) continue; // no-photo exercise picture well
    if (e.matches(SKIP) || e.closest('button,[role=button],.btn')) continue;
    const cl = String(e.className?.baseVal ?? e.className ?? '');
    if (/thumb|prog|bar\b|track|avatar|av-|photo|img|tog|switch|knob|spark|chart|skel/i.test(cl)) continue;
    const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || +cs.opacity === 0) continue;
    if (!isGray(cs.backgroundColor)) continue;
    const ok = cs.backgroundColor === 'rgb(30, 30, 38)' && cs.backgroundImage === 'none' && cs.borderTopLeftRadius === '14px' && parseFloat(cs.borderTopWidth) === 0;
    if (ok) { tiles++; continue; }
    const host = c.closest('[id]')?.id || '';
    out.push({ host, tag: e.tagName.toLowerCase(), id: e.id, cls: cl.slice(0, 60), oc: !!e.onclick || e.hasAttribute('onclick'), bg: cs.backgroundColor, r: cs.borderTopLeftRadius, b: cs.borderTopWidth + ' ' + cs.borderTopColor,
      w: Math.round(r.width), h: Math.round(r.height), txt: (e.innerText || '').replace(/\s+/g, ' ').slice(0, 40) });
  }
  return { tiles, out };
};
try {
  for (const [tag, w, h] of SIZES) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(String(e)));
    await page.goto(`http://127.0.0.1:${PORT}/index.html`); await page.waitForTimeout(1500);
    await page.evaluate(([u, p]) => { document.getElementById('loginUser').value = u; document.getElementById('loginPass').value = p; cloudLogin(); }, [process.env.JK_USER, process.env.JK_PASS]);
    await page.waitForFunction(() => getComputedStyle(document.getElementById('onboarding')).display === 'none', null, { timeout: 30000 });
    await page.waitForTimeout(3000);
    const run = async (name) => { await page.waitForTimeout(450); const d = await page.evaluate(dump);
      counts.push(`${tag} ${name}: ${d.tiles} tiles ok, ${d.out.length} off`); for (const m of d.out) misses.push({ width: tag, view: name, ...m });
      await page.screenshot({ path: `${OUT}/${name}-${tag}.png` }); };
    for (const t of TABS) { await page.evaluate(id => { document.querySelectorAll('.open[id$=Modal]').forEach(m => cm(m.id)); sp(id); scrollTo(0, 0); }, t); await page.waitForTimeout(300);
      await run(t);
      await page.evaluate(() => { const r = document.getElementById('jkRoot'); if (r) r.scrollTop = 1e6; scrollTo(0, 1e6); });
      await run(t + '-bottom'); }
    for (const [name, js] of SHEETS) {
      await page.evaluate(() => { document.querySelectorAll('.open[id$=Modal]').forEach(m => cm(m.id)); sp('home'); });
      try { await page.evaluate(js); } catch (e) { counts.push(`${tag} ${name}: could not open (${String(e).slice(0, 80)})`); continue; }
      await run('sheet-' + name);
    }
    if (errs.length) counts.push(`${tag} page errors: ${errs.slice(0, 3).join(' | ')}`);
    await ctx.close();
  }
} finally { await browser.close(); server.kill(); }
writeFileSync(`${OUT}/misses.json`, JSON.stringify(misses, null, 1));
console.log(counts.join('\n'));
const uniq = {}; for (const m of misses) { const k = `${m.view.replace(/-bottom$/, '')} | ${m.tag}.${m.cls} #${m.id}${m.oc ? ' (tappable)' : ''} | ${m.bg} r${m.r} b${m.b}`; (uniq[k] ||= { n: 0, ex: m.txt, host: m.host, wh: m.w + 'x' + m.h }).n++; }
console.log('\nDISTINCT OFF-LOOK GRAY BOXES:'); for (const [k, v] of Object.entries(uniq)) console.log(`${v.n}x ${k} [${v.host} ${v.wh}] "${v.ex}"`);
if (process.argv.includes('--assert')) { console.log(misses.length ? `FAIL ${misses.length} off-look boxes` : 'ALL TILES MATCH'); process.exit(misses.length ? 1 : 0); }
