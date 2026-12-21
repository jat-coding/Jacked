// Extracts design tokens from the PWA (jacked-pwa/index.html) into jacked-pwa/tokens/design-tokens.json.
// :root custom properties are the named tokens; the "observed" block counts the radii, font sizes,
// weights, shadows, easing curves and icon sizes used across the stylesheet (top values by use).
// usage: node ios/Tools/extract-tokens.mjs
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const html = fs.readFileSync(path.join(root, 'jacked-pwa/index.html'), 'utf8');
const m = html.match(/:root\{([\s\S]*?)\n\}/) || html.match(/:root\{([^}]*)\}/);
const vars = {};
for (const x of (m ? m[1] : '').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) vars[x[1]] = x[2].trim();
const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(s => s[1]).join('\n');
const top = (re, n = 12) => { const c = {}; for (const x of css.matchAll(re)) c[x[1].trim()] = (c[x[1].trim()] || 0) + 1; return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, n).map(([v, n]) => ({ value: v, uses: n })); };
const tokens = {
  generatedFrom: 'jacked-pwa/index.html :root',
  colors: Object.fromEntries(Object.entries(vars).filter(([, v]) => /^#[0-9a-f]{3,8}$/i.test(v))),
  radii: Object.fromEntries(Object.entries(vars).filter(([k]) => /^r/.test(k) && /px$/.test(vars[k]))),
  shadows: Object.fromEntries(Object.entries(vars).filter(([k]) => /shadow/.test(k))),
  fonts: Object.fromEntries(Object.entries(vars).filter(([k]) => /^f[hb]$/.test(k))),
  otherVars: Object.fromEntries(Object.entries(vars).filter(([k, v]) => !/^#/.test(v) && !/^(r|rl|fh|fb|shadow)$/.test(k))),
  observed: {
    borderRadius: top(/border-radius:\s*([\d.]+px)/g), fontSize: top(/font-size:\s*([\d.]+px)/g, 20),
    fontWeight: top(/font-weight:\s*(\d{3})/g), boxShadow: top(/box-shadow:\s*([^;}]+)/g, 8),
    easing: top(/(cubic-bezier\([^)]*\))/g, 8), gap: top(/\bgap:\s*([\d.]+px)/g), padding: top(/\bpadding:\s*([^;}]+)/g, 12),
    svgSize: top(/svg\{[^}]*?width:\s*([\d.]+px)/g), transitionDuration: top(/transition:[^;}]*?\s([\d.]+m?s)/g),
  },
};
const out = path.join(root, 'jacked-pwa/tokens/design-tokens.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(tokens, null, 2) + '\n');
console.log('tokens:', Object.keys(tokens.colors).length, 'colors ->', out);
