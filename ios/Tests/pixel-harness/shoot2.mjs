import { createRequire } from 'module'; import { spawn } from 'child_process'; import fs from 'fs';
const require = createRequire(import.meta.url);
const { chromium } = require('/home/roni/agent/integrations/canvas/node_modules/playwright');
const cfg = JSON.parse(fs.readFileSync('/home/roni/agent/config/jacked-ios-dev-test-account.json'));
const APP = '/home/roni/agent/projects/jk-parity-fresh-2126436/jacked-pwa', PORT = 8791, OUT = '/home/roni/agent/artifacts/jacked-parity-r22/pwa';
const srv = spawn('python3', ['-m','http.server',PORT,'--bind','127.0.0.1','--directory',APP],{stdio:'ignore'});
await new Promise(r=>setTimeout(r,1000));
const H = {375:667,393:852,402:874,430:932,440:956};
const only = process.env.W ? [process.env.W] : Object.keys(H);
const b = await chromium.launch({executablePath:process.env.HOME+'/.cache/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-linux64/chrome-headless-shell',args:['--no-sandbox','--disable-gpu','--no-zygote','--single-process']});
for (const w of only) {
  const ctx = await b.newContext({ viewport:{width:+w,height:H[w]}, deviceScaleFactor:3, isMobile:true, hasTouch:true, timezoneId:'America/Denver', serviceWorkers:'block' });
  const INS={375:[50,34],393:[59,34],402:[62,34],430:[59,34],440:[62,34]}[w]; await ctx.addInitScript(([a,b])=>{const f=()=>{const st=document.createElement('style');st.textContent=`:root:root{--sat:${a}px!important;--sab:${b}px!important}`;document.documentElement.appendChild(st)};document.addEventListener("DOMContentLoaded",f)},INS);
  const p = await ctx.newPage(); p.on('dialog',d=>d.dismiss());
  await p.goto(`http://127.0.0.1:${PORT}/index.html`);
  await p.evaluate(()=>{localStorage.clear();}); await p.reload();
  try {
    await p.waitForSelector('#loginUser',{state:'visible',timeout:8000});
    await p.fill('#loginUser',cfg.username); await p.fill('#loginPass',cfg.password);
    await p.locator('#ob0 button[type=submit]').click({timeout:5000});
  } catch(e){ console.log('login ui', e.message.slice(0,100)); }
  await p.waitForFunction(()=>document.querySelector('nav')&&document.querySelector('nav').style.display==='flex',null,{timeout:30000}).catch(()=>console.log('no nav'));
  await p.waitForTimeout(8000);
  const shot = async n => { await p.waitForTimeout(1200); await p.screenshot({path:`${OUT}/${n}-${w}.png`}); };
  const go = async t => { await p.evaluate(t=>sp(t),t); };
  await go('home'); console.log('SAT',await p.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--sat'))); await shot('home');
  await go('routines'); await shot('routines');
  await go('exercises'); await shot('library');
  await go('leaderboard'); await shot('friends');
  await go('metrics'); await shot('metrics');
  await go('home'); await p.evaluate(()=>openProf()); await shot('profile');
  const close=async()=>{await p.evaluate(()=>{document.querySelectorAll('.mo.open').forEach(m=>m.classList.remove('open'));document.querySelectorAll('.mo').forEach(m=>m.style.display='none')});await p.reload({waitUntil:'load'});await p.waitForTimeout(4000);};
  await go('home'); await p.evaluate(()=>{const ids=(typeof DB!=='undefined'&&DB.sessions)?DB.sessions:null; });
  try{ await go('metrics'); await p.evaluate(()=>openAch()); await shot('badges'); await close(); }catch(e){console.log('ach',e.message.slice(0,80))}
  try{ await go('exercises'); await p.evaluate(()=>openExInfo('bench-press')); await shot('exercise-info'); await close(); }catch(e){console.log('ex',e.message.slice(0,80))}
  try{ await go('home'); await p.evaluate(()=>{const l=gH();const x=[...l].sort((a,b)=>(b.date>a.date?1:b.date<a.date?-1:0))[0]; openWD(x.id)}); await shot('workout-detail'); }catch(e){console.log('wd',e.message.slice(0,80))}
  await ctx.close(); console.log('done',w);
}
await b.close(); srv.kill();
