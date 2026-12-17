/* flag-shake.js -- "shake to flag" for any web/PWA app. No dependencies. Include with:
     <script src="https://<jatbot>/flag-shake.js" data-project="jacked" data-jatbot="https://<jatbot>" defer></script>
   or call FlagShake.init({project, jatbot, getState}).
   On a shake (inside the app only; browsers give no motion events to a page that is not in front):
   snapshots the app's own screen, bundles recent console/errors + route + state (secrets scrubbed),
   opens JatBot's flag screen over the app in a full-screen frame, auto-tagged with the project. */
(function () {
  'use strict';
  if (window.FlagShake) return;
  var LS = window.localStorage, K = 'flagShake.';
  var cfg = { project: '', jatbot: '', sensitivity: 'medium', cooldownMs: 3000, windowMs: 900, minPeaks: 4, getState: null, debug: false };
  var TH = { low: 26, medium: 18, high: 13 };            // m/s^2 jump between two consecutive samples
  var ring = [], MAXLOG = 80, last = null, peaks = [], lastFire = 0, lastSign = 0, motionSeen = false, armed = false, open = null;

  /* ---------- scrubbing ---------- */
  var SECRET_KEY = /(token|secret|passw|pwd|api[-_]?key|apikey|auth|cookie|session|bearer|credential|private|jwt)/i;
  function scrub(s) {
    if (s == null) return '';
    s = String(s);
    return s
      .replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}/g, '[redacted-jwt]')
      .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+\/=-]{8,}/gi, '$1 [redacted]')
      .replace(/\b(sk|pk|rk|ghp|gho|xox[abp]|AKIA|AIza)[-_A-Za-z0-9]{12,}/g, '[redacted-key]')
      .replace(/([?&#;]|\b)([A-Za-z0-9_.-]*(?:token|secret|passw(?:or)?d|pwd|api[-_]?key|apikey|auth|session|cookie|jwt)[A-Za-z0-9_.-]*)(\s*[=:]\s*)("[^"]*"|'[^']*'|[^\s&;,"'}]+)/gi, '$1$2$3[redacted]')
      .replace(/\b[A-Fa-f0-9]{32,}\b/g, '[redacted-hex]')
      .replace(/\b[A-Za-z0-9+\/_-]{40,}={0,2}(?=\s|$|["'&,;])/g, '[redacted-long]');
  }
  function scrubObj(o, d) {
    d = d || 0;
    if (o == null || d > 4) return o == null ? o : '[deep]';
    if (typeof o === 'string') return scrub(o).slice(0, 300);
    if (typeof o !== 'object') return o;
    var out = Array.isArray(o) ? [] : {}, n = 0;
    for (var k in o) { if (!Object.prototype.hasOwnProperty.call(o, k) || n++ > 40) continue;
      out[k] = SECRET_KEY.test(k) ? '[redacted]' : scrubObj(o[k], d + 1); }
    return out;
  }

  /* ---------- log ring ---------- */
  function fmt(a) { return Array.prototype.map.call(a, function (x) {
    if (x instanceof Error) return x.name + ': ' + x.message + (x.stack ? '\n' + String(x.stack).split('\n').slice(1, 4).join('\n') : '');
    if (typeof x === 'object') { try { return JSON.stringify(x); } catch (e) { return String(x); } } return String(x); }).join(' '); }
  function push(level, text) { ring.push(new Date().toISOString().slice(11, 23) + ' ' + level + ' ' + scrub(text).slice(0, 600)); if (ring.length > MAXLOG) ring.shift(); }
  ['log', 'info', 'warn', 'error'].forEach(function (lv) { var o = console[lv]; console[lv] = function () { try { push(lv, fmt(arguments)); } catch (e) {} return o.apply(console, arguments); }; });
  addEventListener('error', function (e) { push('error', 'uncaught ' + e.message + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno); });
  addEventListener('unhandledrejection', function (e) { push('error', 'unhandled rejection ' + fmt([e.reason])); });

  /* ---------- settings ---------- */
  // 2026-12-04: shake is DISABLED BY DEFAULT (the screenshot is the one trigger on phones). Opt in only with localStorage flagShake.on = '1' or ?flagshake=on.
  function enabled() { return !/[?&]flagshake=off/.test(location.search) && LS.getItem(K + 'off') !== '1' && (LS.getItem(K + 'on') === '1' || /[?&]flagshake=on/.test(location.search)); }
  function setEnabled(v) { if (v) { LS.removeItem(K + 'off'); LS.setItem(K + 'on', '1'); } else { LS.removeItem(K + 'on'); LS.setItem(K + 'off', '1'); } }
  function setSensitivity(s) { if (TH[s]) { cfg.sensitivity = s; LS.setItem(K + 'sens', s); } }

  /* ---------- shake detection ---------- */
  function typing() {
    var a = document.activeElement; if (!a) return false;
    var t = (a.tagName || '').toUpperCase();
    return t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT' || a.isContentEditable;
  }
  function onMotion(e) {
    motionSeen = true;
    var a = e.accelerationIncludingGravity || e.acceleration; if (!a || a.x == null) return;
    var now = e.timeStamp && e.timeStamp > 1e6 ? e.timeStamp : Date.now();
    if (!last) { last = { x: a.x, y: a.y, z: a.z }; return; }
    var dx = a.x - last.x, dy = a.y - last.y, dz = a.z - last.z; last = { x: a.x, y: a.y, z: a.z };
    var jump = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (jump < TH[cfg.sensitivity]) return;
    var ax = Math.abs(dx) >= Math.abs(dy) && Math.abs(dx) >= Math.abs(dz) ? dx : (Math.abs(dy) >= Math.abs(dz) ? dy : dz), sg = ax > 0 ? 1 : -1;
    if (peaks.length && sg === lastSign) return;       // a shake reverses direction each stroke; a one-way knock does not count twice
    lastSign = sg; peaks.push(now); while (peaks.length && now - peaks[0] > cfg.windowMs) peaks.shift();
    if (peaks.length >= cfg.minPeaks) { peaks = []; trigger(now); }
  }
  function trigger(now) {
    if (!enabled() || open || document.hidden) return;
    if (typing()) { if (cfg.debug) push('info', 'shake ignored: input focused'); return; }
    if (now - lastFire < cfg.cooldownMs && lastFire) return;
    lastFire = now; fire();
  }

  /* ---------- iOS permission (one-time, JatBot-themed, remembered) ---------- */
  var needsPerm = typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function';
  function listen() { if (armed) return; armed = true; addEventListener('devicemotion', onMotion); }
  function request(cb) {
    DeviceMotionEvent.requestPermission().then(function (r) { LS.setItem(K + 'perm', r === 'granted' ? 'granted' : 'denied'); if (r === 'granted') listen(); cb && cb(r); },
      function () { LS.setItem(K + 'perm', 'denied'); cb && cb('denied'); });
  }
  var CSS = '.fs-card{position:fixed;left:12px;right:12px;bottom:max(14px,env(safe-area-inset-bottom));z-index:2147483000;display:flex;align-items:center;gap:12px;padding:12px 12px 12px 16px;border-radius:16px;background:#16161c;color:#f3f3f8;border:1px solid rgba(148,163,184,.14);box-shadow:0 10px 32px rgba(0,0,0,.55);font:500 13px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif;opacity:0;transform:translateY(12px);transition:opacity .25s,transform .25s cubic-bezier(.2,.8,.2,1)}'
    + '.fs-card.in{opacity:1;transform:none}.fs-card b{display:block;font-weight:600}.fs-card span{color:#a4a4b4;font-size:13px}.fs-card .t{flex:1}'
    + '.fs-card button{min-height:40px;min-width:40px;padding:0 16px;border-radius:9999px;border:1px solid transparent;font:600 13px system-ui;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:transform .15s}.fs-card button:active{transform:scale(.96)}'
    + '.fs-card .go{background:#20d3c2;color:#0a0a0b}.fs-card .no{background:transparent;color:#a4a4b4;font-weight:400}'
    + '.fs-frame{position:fixed;inset:0;width:100%;height:100%;border:0;z-index:2147483600;background:#0a0a0b}.fs-flash{position:fixed;inset:0;z-index:2147483500;background:#f3f3f8;opacity:.55;pointer-events:none;transition:opacity .25s}'
    + '@media (prefers-reduced-motion:reduce){.fs-card,.fs-card button{transition:none}}';
  function style() { if (document.getElementById('fs-css')) return; var s = document.createElement('style'); s.id = 'fs-css'; s.textContent = CSS; document.head.appendChild(s); }
  function prompt() {
    if (!needsPerm || !enabled() || document.querySelector('.fs-card')) return;
    var p = LS.getItem(K + 'perm'); if (p === 'granted' || p === 'denied') return;
    var snooze = +LS.getItem(K + 'snooze') || 0; if (Date.now() < snooze) return;
    style();
    var c = document.createElement('div'); c.className = 'fs-card'; c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', 'Enable shake to flag');
    c.innerHTML = '<div class="t"><b>Enable shake to flag</b><span>Shake your phone to flag what you see.</span></div><button class="no" type="button">Not now</button><button class="go" type="button">Enable</button>';
    document.body.appendChild(c); requestAnimationFrame(function () { c.classList.add('in'); });
    function close() { c.classList.remove('in'); setTimeout(function () { c.remove(); }, 260); }
    c.querySelector('.go').onclick = function () { request(close); };
    c.querySelector('.no').onclick = function () { LS.setItem(K + 'snooze', String(Date.now() + 7 * 864e5)); close(); };
  }

  /* ---------- screen capture (DOM -> SVG foreignObject -> canvas; no library) ---------- */
  function blobToData(b) { return new Promise(function (r) { var f = new FileReader(); f.onload = function () { r(f.result); }; f.onerror = function () { r(null); }; f.readAsDataURL(b); }); }
  // Only the styles that differ from the browser default for that tag keep the snapshot small enough to render (a full dump was ~10MB on a real app).
  var defs = {}, sandbox = null;
  function defaultsFor(tag) {
    if (defs[tag]) return defs[tag];
    if (!sandbox) { sandbox = document.createElement('iframe'); sandbox.style.cssText = 'position:fixed;left:-9999px;width:0;height:0;border:0'; document.documentElement.appendChild(sandbox); }
    var d = sandbox.contentDocument, e = d.createElement(tag); d.body.appendChild(e);
    var cs = sandbox.contentWindow.getComputedStyle(e), o = {}; for (var i = 0; i < cs.length; i++) o[cs[i]] = cs.getPropertyValue(cs[i]);
    d.body.removeChild(e); return (defs[tag] = o);
  }
  function styleOf(el) {
    var cs = getComputedStyle(el), df = defaultsFor(el.tagName.toLowerCase()), t = '';
    for (var i = 0; i < cs.length; i++) { var p = cs[i], v = cs.getPropertyValue(p); if (df[p] !== v) t += p + ':' + v + ';'; }
    for (var q = 0; q < 4; q++) { var sd = ['top', 'right', 'bottom', 'left'][q]; t += 'border-' + sd + '-width:' + cs.getPropertyValue('border-' + sd + '-width') + ';'; }   // style 'solid' without its 0px width would draw a 3px frame
    return t + 'box-sizing:' + cs.boxSizing + ';outline-width:' + cs.outlineWidth + ';';   // always: the blank sandbox page is in quirks mode, where inputs default to border-box, so the diff would drop it and fields rendered too big
  }
  // The snapshot is rendered as an image, which cannot load web fonts: embed the loaded ones as data URIs so text wraps like the real screen.
  var fontStyle = '';
  function fontCss() {
    var loaded = []; try { document.fonts.forEach(function (f) { if (f.status === 'loaded') loaded.push(f); }); } catch (e) { return Promise.resolve(''); }
    if (!loaded.length) return Promise.resolve('');
    var norm = function (v) { return String(v || '').replace(/["'\s]/g, ''); }, descs = [], pending = [];
    function add(get, base) { descs.push({ get: get, base: base }); }
    Array.prototype.forEach.call(document.styleSheets, function (sh) {
      var rules; try { rules = sh.cssRules; } catch (e) {
        // cross-origin sheet (Google Fonts): read its text instead; those hosts allow CORS
        if (sh.href) pending.push(fetch(sh.href).then(function (r) { return r.text(); }).then(function (t) {
          (t.match(/@font-face\s*\{[^}]*\}/g) || []).forEach(function (blk) {
            add(function (k) { var m = new RegExp('(?:^|[;{\\s])' + k + '\\s*:\\s*([^;}]*)').exec(blk); return m ? m[1].trim() : ''; }, sh.href); });
        }, function () {}));
        return;
      }
      Array.prototype.forEach.call(rules || [], function (r) { if (r.type === 5) add(function (k) { return r.style.getPropertyValue(k); }, sh.href || location.href); });
    });
    return Promise.all(pending).then(function () {
      var jobs = [];
      descs.forEach(function (d) {
        var fam = norm(d.get('font-family')), ur = norm(d.get('unicode-range') || 'U+0-10FFFF');
        var latin = /^U\+0*-0*FF,/i.test(ur) || ur === 'U+0-10FFFF';   // a range written U+0000-00FF in one place and U+0-FF in another: compare the Latin subset by shape
        if (!loaded.some(function (f) { var fr = norm(f.unicodeRange || 'U+0-10FFFF'); return norm(f.family) === fam && (fr === ur || (latin && /^U\+0*-0*FF,/i.test(fr))); })) return;
        var m = /url\(["']?([^"')]+)["']?\)/.exec(d.get('src')); if (!m) return;
        var url; try { url = new URL(m[1], d.base).href; } catch (e) { return; }
        jobs.push(fetch(url).then(function (x) { return x.blob(); }).then(blobToData).then(function (data) {
          return data ? '@font-face{font-family:' + d.get('font-family') + ';font-weight:' + (d.get('font-weight') || 'normal') + ';font-style:' + (d.get('font-style') || 'normal') + ';unicode-range:' + (d.get('unicode-range') || 'U+0-10FFFF') + ';src:url(' + data + ')}' : '';
        }, function () { return ''; }));
      });
      return Promise.all(jobs).then(function (a) { return a.join(''); });
    });
  }
  function capture() {
    var W = innerWidth, H = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2), jobs = [];
    var live = document.body, i;
    var bc = document.body.cloneNode(true);
    var rm = bc.querySelectorAll('.fs-card,.fs-frame,.fs-flash'); for (i = 0; i < rm.length; i++) rm[i].remove();
    (function strip(n) { for (var c = n.firstChild, nx; c; c = nx) { nx = c.nextSibling; if (c.nodeType === 8) n.removeChild(c); else if (c.nodeType === 1) strip(c); } })(bc);   // comments with '--' make the SVG invalid XML
    (function walk(s, d) {
      var txt = styleOf(s); d.setAttribute('style', txt);
      var tag = s.tagName;
      if (tag === 'CANVAS') { try { var im = document.createElement('img'); im.src = s.toDataURL(); im.setAttribute('style', txt); d.parentNode && d.parentNode.replaceChild(im, d); } catch (e) {} return; }
      if (tag === 'IMG') { var u = s.currentSrc || s.src; if (u && u.slice(0, 5) !== 'data:') jobs.push(fetch(u).then(function (r) { return r.blob(); }).then(blobToData).then(function (dd) { if (dd) { d.removeAttribute('srcset'); d.setAttribute('src', dd); } }).catch(function () { d.removeAttribute('src'); })); }
      if (tag === 'INPUT' || tag === 'TEXTAREA') { var sec = s.type === 'password' || SECRET_KEY.test((s.name || '') + (s.id || '') + (s.autocomplete || '')); var v = sec ? (s.value ? '••••••' : '') : s.value; if (tag === 'TEXTAREA') d.textContent = v; else d.setAttribute('value', v); }
      var sk = [], dk = Array.prototype.slice.call(d.children), k = 0;
      for (var c = s.firstElementChild; c; c = c.nextElementSibling) { if (/fs-(card|frame|flash)/.test(c.className || '') || c.tagName === 'SCRIPT' || c.tagName === 'NOSCRIPT') continue; sk.push(c); }
      var dd2 = dk.filter(function (n) { return n.tagName !== 'SCRIPT' && n.tagName !== 'NOSCRIPT'; });
      for (k = 0; k < sk.length && k < dd2.length; k++) walk(sk[k], dd2[k]);
    })(live, bc);
    var bg = getComputedStyle(document.body).backgroundColor, hbg = getComputedStyle(document.documentElement).backgroundColor;
    var fill = (hbg && hbg !== 'rgba(0, 0, 0, 0)') ? hbg : (bg && bg !== 'rgba(0, 0, 0, 0)' ? bg : '#f3f3f8');
    if (sandbox) { sandbox.remove(); sandbox = null; defs = {}; }
    jobs.push(fontCss().then(function (css) { fontStyle = css; }));
    return Promise.all(jobs).then(function () {
      var wrap = document.createElement('div');
      wrap.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
      wrap.setAttribute('style', 'width:' + W + 'px;height:' + H + 'px;overflow:hidden;position:relative;background:' + fill);
      bc.style.cssText += ';margin:0;position:absolute;left:' + (-scrollX) + 'px;top:' + (-scrollY) + 'px;width:' + document.documentElement.clientWidth + 'px;';
      if (fontStyle) { var fs = document.createElement('style'); fs.textContent = fontStyle; wrap.appendChild(fs); }
      wrap.appendChild(bc);
      var xml = new XMLSerializer().serializeToString(wrap);
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '"><foreignObject width="100%" height="100%">' + xml + '</foreignObject></svg>';
      return new Promise(function (res, rej) {
        var img = new Image(); img.onload = function () {
          var cv = document.createElement('canvas'); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
          var cx = cv.getContext('2d'); cx.fillStyle = fill; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(img, 0, 0, cv.width, cv.height);
          try { res(cv.toDataURL('image/png')); } catch (e) { rej(e); } };
        img.onerror = function () { rej(new Error('snapshot render failed')); };
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      });
    });
  }

  /* ---------- bundle + open the flag screen ---------- */
  function bundle() {
    var st = null; try { st = cfg.getState ? scrubObj(cfg.getState()) : null; } catch (e) { st = { error: String(e) }; }
    var route = scrub(location.pathname + location.search + location.hash);
    var lines = ['project: ' + cfg.project, 'route: ' + route, 'viewport: ' + innerWidth + 'x' + innerHeight + ' @' + (devicePixelRatio || 1) + 'x', 'ua: ' + scrub(navigator.userAgent).slice(0, 120)];
    if (st) lines.push('state: ' + JSON.stringify(st).slice(0, 700));
    lines.push('--- recent console (' + ring.length + ') ---'); lines = lines.concat(ring.slice(-40));
    return lines.join('\n');
  }
  function fire() {
    var fl = document.createElement('div'); fl.className = 'fs-flash'; style(); document.body.appendChild(fl);
    requestAnimationFrame(function () { fl.style.opacity = '0'; setTimeout(function () { fl.remove(); }, 300); });
    var logs = bundle();
    capture().then(function (img) { show(img, logs); }, function (err) { push('error', 'flag-shake capture failed: ' + err.message); show(null, logs + '\n(screen capture failed: ' + err.message + ')'); });
  }
  function show(img, logs) {
    var base = (cfg.jatbot || '').replace(/\/$/, ''), origin = base ? new URL(base, location.href).origin : location.origin;
    var f = document.createElement('iframe'); f.className = 'fs-frame'; f.setAttribute('allow', 'microphone');
    f.src = base + '/share.html?shake=1&embed=1&project=' + encodeURIComponent(cfg.project);
    open = f;
    function onMsg(e) {
      if (e.source !== f.contentWindow) return;
      var d = e.data || {};
      if (d.type === 'flag-shake-ready') f.contentWindow.postMessage({ type: 'flag-shake-data', image: img, logs: logs, project: cfg.project }, origin);
      if (d.type === 'flag-shake-close') { removeEventListener('message', onMsg); f.remove(); open = null; }
    }
    addEventListener('message', onMsg); document.body.appendChild(f);
  }

  function init(o) {
    for (var k in (o || {})) cfg[k] = o[k];
    var s = LS.getItem(K + 'sens'); if (TH[s]) cfg.sensitivity = s;
    if (!cfg.jatbot) cfg.jatbot = LS.getItem(K + 'jatbot') || '';   // where JatBot's flag screen lives; 'self' = this origin
    if (!cfg.jatbot) { push('warn', 'flag-shake: no JatBot address set (data-jatbot or localStorage flagShake.jatbot); shake disabled'); return; }
    if (cfg.jatbot === 'self') cfg.jatbot = '';
    if (!enabled()) return;                                // off by default: no motion listener, no iOS permission card, nothing on screen
    style();
    if (typeof DeviceMotionEvent === 'undefined') return;
    if (!needsPerm) listen();                              // Android Chrome etc: no permission
    else if (LS.getItem(K + 'perm') === 'granted') {       // iOS: re-arm silently on the first tap if motion does not arrive
      listen(); setTimeout(function () { if (!motionSeen) addEventListener('pointerdown', function re() { removeEventListener('pointerdown', re); request(); }, { once: true }); }, 1500);
    } else setTimeout(prompt, 1200);
  }
  /* small on/off row for an app's settings screen: FlagShake.mountToggle(containerEl) */
  function mountToggle(el) {
    var b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'switch'); b.style.cssText = 'display:flex;width:100%;min-height:44px;align-items:center;justify-content:space-between;padding:0 4px;background:none;border:0;color:inherit;font:inherit;cursor:pointer';
    function r() { var on = enabled(); b.setAttribute('aria-checked', on); b.innerHTML = '<span>Shake to flag</span><span style="width:42px;height:24px;border-radius:12px;background:' + (on ? '#20d3c2' : '#363642') + ';position:relative;transition:background .2s"><i style="position:absolute;top:3px;left:' + (on ? 21 : 3) + 'px;width:18px;height:18px;border-radius:50%;background:#f3f3f8;transition:left .2s"></i></span>'; }
    b.onclick = function () { setEnabled(!enabled()); r(); }; r(); el.appendChild(b); return b;
  }

  window.FlagShake = { init: init, enabled: enabled, setEnabled: setEnabled, setSensitivity: setSensitivity, mountToggle: mountToggle, scrub: scrub, bundle: bundle, capture: capture, fire: fire, requestPermission: function (cb) { request(cb); }, _motion: onMotion, _cfg: cfg };
  var me = document.currentScript;
  if (me && me.dataset && me.dataset.project) {
    var go = function () { init({ project: me.dataset.project, jatbot: me.dataset.jatbot || '' }); };
    document.readyState === 'loading' ? addEventListener('DOMContentLoaded', go) : go();
  }
})();
