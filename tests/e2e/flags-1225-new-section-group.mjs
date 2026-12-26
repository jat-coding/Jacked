// Flag f1798245456 (Mr. Roni 12/25): New Routine > Section > "+ New section…" must also make that group on the Routines
// page and in Start Workout (one jk_mgroups list), shown right away even while empty, and the routine saves into it.
// Run: PW=<playwright> node tests/e2e/flags-1225-new-section-group.mjs [outDir]
import { startServer, stopServer, launch, close, phone, check, results } from './harness.mjs';
const OUT = process.argv[2] || '/tmp';
await startServer(); await launch();
try {
  for (const [tag, w, h] of [['375', 375, 667], ['393', 393, 852], ['440', 440, 956]]) {
    const X = (id, name, muscle) => ({ id, name, muscle, equip: 'Barbell', tracking: 'weight_reps' });
    const { page, errors } = await phone({ width: w, height: h, seed: { cex: [X('t_bench', 'Bench Press', 'chest'), X('t_incl', 'Incline Press', 'chest')] } });
    await page.evaluate(() => {
      localStorage.setItem('jk_routines', JSON.stringify([{ id: 'r1', name: 'Chest', desc: '', exercises: ['t_bench', 't_incl'], updatedAt: 1 }]));
      localStorage.removeItem('jk_mgroups'); localStorage.setItem('jk_hideTrusted', 'true'); sp('routines'); renderRoutines();
    });
    await page.waitForTimeout(250);
    const tiles = (s) => page.$$eval(`${s} .mgt:not(.add):not(.all) .gn`, a => a.map(e => e.textContent));
    const newSection = async (name) => {
      await page.selectOption('#rSection', '__new__'); await page.waitForTimeout(150);
      await page.fill('#cfInput', name); await page.click('#cfOk'); await page.waitForTimeout(200);
    };
    // 1) Custom name: a brand-new group, empty, on the Routines page right after the name is saved.
    await page.evaluate(() => openCR()); await page.waitForTimeout(300);
    await page.fill('#rName', 'Mobility day');
    await newSection('Stretch');
    const gid = await page.$eval('#rGroup', e => e.value);
    const grp = await page.evaluate(() => mgGroups().find(g => g.name === 'Stretch'));
    check(`${tag} new section 'Stretch' made a group`, !!grp && !grp.pre, JSON.stringify(grp));
    check(`${tag} Muscle group field now shows it`, grp && gid === grp.id && (await page.$eval('#rGroup', e => e.options[e.selectedIndex].text)) === 'Stretch', gid);
    check(`${tag} Section field shows it`, (await page.$eval('#rSection', e => e.options[e.selectedIndex].text)) === 'Stretch');
    await page.evaluate(() => cm('crModal')); await page.waitForTimeout(250);   // closed WITHOUT saving the routine
    let rt = await tiles('#routinesList');
    check(`${tag} empty 'Stretch' group shows on the Routines page before any routine is saved`, rt.includes('Stretch'), rt.join(','));
    await page.screenshot({ path: `${OUT}/f1225-empty-group-${tag}.png` });
    // 2) "Warm up" matches the Warm-up preset (no duplicate), pinned so it shows empty; saving files the routine there.
    await page.evaluate(() => openCR()); await page.waitForTimeout(300);
    await page.fill('#rName', 'Warm up A');
    await newSection('Warm up');
    const n = await page.evaluate(() => mgGroups().filter(g => /warm/i.test(g.name)).length);
    check(`${tag} 'Warm up' reuses the Warm-up group, no duplicate`, n === 1 && (await page.$eval('#rGroup', e => e.value)) === 'warmup', String(n));
    await page.evaluate(() => saveR()); await page.waitForTimeout(300);
    rt = await tiles('#routinesList');
    check(`${tag} Warm-up group on the Routines page after save`, rt.includes('Warm-up'), rt.join(','));
    const cnt = await page.$eval('#routinesList .mgt[data-mgg="warmup"] .gc', e => e.textContent);
    check(`${tag} the saved routine is in it`, cnt === '1 routine', cnt);
    // 3) Start Workout shows exactly the same groups.
    await page.evaluate(() => openQS()); await page.waitForTimeout(450);
    const qs = await tiles('#qsRoutines');
    check(`${tag} Start Workout groups == Routines groups`, JSON.stringify(qs) === JSON.stringify(rt), qs.join(',') + ' vs ' + rt.join(','));
    await page.evaluate(() => cm('qsModal')); await page.waitForTimeout(300);
    // 4) Add group list no longer repeats groups already on the page; unused presets still wait there.
    await page.click('#routinesList .mgt.add'); await page.waitForTimeout(200);
    const pick = await tiles('#routinesList');
    check(`${tag} Add group lists unused presets only`, pick.includes('Cardio') && !pick.includes('Stretch') && !pick.includes('Warm-up'), pick.join(','));
    await page.evaluate(() => mgOpen('rt', null)); await page.waitForTimeout(200);
    await page.screenshot({ path: `${OUT}/f1225-routines-${tag}.png` });
    // 5) Picking an existing section while Muscle group is Auto picks the same-named group.
    await page.evaluate(() => openCR()); await page.waitForTimeout(300);
    const sid = await page.evaluate(() => gRS().find(s => s.name === 'Stretch').id);
    await page.selectOption('#rSection', sid); await page.waitForTimeout(100);
    check(`${tag} existing section picks its group`, (await page.$eval('#rGroup', e => e.value)) === grp.id);
    await page.evaluate(() => cm('crModal'));
    check(`${tag} no page errors`, errors.length === 0, errors.join(' | '));
    await page.context().close();
  }
} finally { await close(); stopServer(); }
const bad = results.filter(r => !r.ok); console.log(`\n${results.length - bad.length}/${results.length} passed`); process.exit(bad.length ? 1 : 0);
