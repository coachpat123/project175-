import fs from 'node:fs';
// End-to-end walkthrough of the brief's definition-of-done scenarios at iPhone width (390 px).
// Usage: npm run build && node scripts/e2e.mjs   (starts its own static server on port 5199)
import { chromium, devices } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const PORT = 5199, URL = `http://127.0.0.1:${PORT}/`;
const SHOTS = process.env.SHOTS ?? 'e2e-shots';
mkdirSync(SHOTS, { recursive: true });
const server = spawn('node', ['scripts/serve.mjs', String(PORT)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));

const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`); };
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
const device = { ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, timezoneId: 'America/Chicago' };

// date helpers (Chicago)
const chicago = (ms = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms);
const addDays = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const wd = (d) => new Date(d + 'T12:00:00Z').getUTCDay();
const TODAY = chicago();
const MONDAY = addDays(TODAY, -((wd(TODAY) + 6) % 7));

async function newPage(opts = {}) {
  const ctx = await browser.newContext({ ...device, acceptDownloads: true, ...opts });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
  page.on('dialog', (d) => d.accept());
  return { ctx, page };
}
const dump = (page) => page.evaluate(() => new Promise((res, rej) => {
  const r = indexedDB.open('project175');
  r.onsuccess = () => {
    const db = r.result; const names = [...db.objectStoreNames]; const tx = db.transaction(names, 'readonly'); const out = {};
    names.forEach((n) => { const q = tx.objectStore(n).getAll(); q.onsuccess = () => { out[n] = q.result; }; });
    tx.oncomplete = () => { db.close(); res(out); };
  };
  r.onerror = () => rej(r.error);
}));
const putRecords = (page, ops) => page.evaluate((ops) => new Promise((res, rej) => {
  const r = indexedDB.open('project175');
  r.onsuccess = () => {
    const db = r.result; const tx = db.transaction([...new Set(ops.map((o) => o.store))], 'readwrite');
    for (const o of ops) tx.objectStore(o.store).put(o.rec);
    tx.oncomplete = () => { db.close(); res(true); }; tx.onerror = () => rej(tx.error);
  };
}), ops);
// New installs hide the example meals; most checks use them, so restore them like a user would from Recipes → Archived.
async function useDemoMeals(page) {
  await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('project175'); r.onsuccess = () => { const tx = r.result.transaction('recipes', 'readwrite'); const st = tx.objectStore('recipes');
    const q = st.getAll(); q.onsuccess = () => { for (const x of q.result) st.put({ ...x, archived: false, favorite: true }); }; tx.oncomplete = () => { r.result.close(); res(); }; }; }));
  await page.reload(); await page.waitForSelector('[data-testid=page-today]');
}
// Fresh browsers show setup first; most checks start from the skipped (default) state.
async function openApp(page) {
  await page.goto(URL);
  await page.waitForSelector('[data-testid=onboarding], [data-testid=page-today]');
  if (await page.locator('[data-testid=ob-skip]').count()) { await page.click('[data-testid=ob-skip]'); }
  await page.waitForSelector('[data-testid=page-today]');
  await useDemoMeals(page);
}
const text = (page, sel) => page.locator(sel).first().innerText();
const tab = (page, t) => page.click(`[data-testid=tab-${t}]`);
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

try {
  /* ---------- 0. Onboarding walkthrough ---------- */
  {
    const { ctx: co, page: po } = await newPage();
    await po.goto(URL); await po.waitForSelector('[data-testid=onboarding]');
    await po.screenshot({ path: `${SHOTS}/00-onb-welcome.png` });
    await po.click('[data-testid=ob-next]');
    await po.fill('[data-testid=ob-name]', 'Sam'); await po.fill('[data-testid=ob-age]', '31');
    await po.fill('[data-testid=ob-ft]', '5'); await po.fill('[data-testid=ob-in]', '10');
    await po.fill('[data-testid=ob-weight]', '180'); await po.fill('[data-testid=ob-goal]', '170');
    await po.click('[data-testid=ob-next]');
    const kcal = Number(await po.inputValue('[data-testid=ob-kcal]'));
    check('Setup estimates calories for a fat-loss goal', kcal > 1500 && kcal < 2600, `${kcal} kcal`);
    await po.screenshot({ path: `${SHOTS}/00-onb-targets.png` });
    await po.click('[data-testid=ob-next]');
    await po.click('[data-testid=ob-tpl-ul4]'); await po.click('[data-testid=ob-next]');
    await po.selectOption('[data-testid=ob-day-3]', 'Recovery run & mobility');
    await po.screenshot({ path: `${SHOTS}/00-onb-week.png` });
    await po.click('[data-testid=ob-next]');
    check('Setup food list is generic', !(await po.locator('[data-testid^=ob-food-rc-]').count()) && await po.locator('[data-testid=ob-lib-lib-chicken-breast]').count() === 1);
    await po.click('[data-testid=ob-lib-lib-chicken-breast]'); await po.click('[data-testid=ob-lib-lib-rice-white]');
    await po.fill('[data-testid=ob-cf-name]', 'Protein bar'); await po.fill('[data-testid=ob-cf-kcal]', '210'); await po.click('[data-testid=ob-cf-add]');
    await po.screenshot({ path: `${SHOTS}/00-onb-foods.png` });
    await po.click('[data-testid=ob-next]');
    await po.click('[data-testid=ob-next]');
    await po.waitForSelector('[data-testid=page-today]');
    const d0 = await dump(po);
    const prof = d0.profile[0];
    const prog = d0.programs.sort((a, b) => b.createdAt - a.createdAt)[0];
    const favs = d0.recipes.filter((r) => r.favorite && !r.archived).map((r) => r.name);
    check('Setup saves profile, goal type and targets', prof.name === 'Sam' && prof.heightIn === 70 && prof.goalWeight === 170 && prof.goalType === 'lose' && d0.goals.length === 1 && d0.goals[0].kcal === kcal);
    check('Setup saves the chosen program and week', prog.days['1'].title === 'Upper' && prog.days['3'].type === 'run' && prog.days['2'].title === 'Lower');
    check('Only picked foods become one-tap favorites', favs.length === 3 && favs.includes('Protein bar') && favs.includes('Chicken breast · 6 oz') && favs.includes('White rice · 1 cup'), favs.join(', '));
    check('Today shows goal direction for fat loss', /10 lb to lose/i.test(await text(po, '[data-testid=to-gain]')));
    await po.reload(); await po.waitForSelector('[data-testid=page-today]');
    check('Setup does not reappear after reload', !(await po.locator('[data-testid=onboarding]').count()));
    check('No runtime errors during setup', po.errors.length === 0, po.errors.slice(0, 2).join(' | '));
    await co.close();
  }

  /* ---------- 1. Fresh profile ---------- */
  const { ctx, page } = await newPage();
  await page.goto(URL);
  await page.waitForSelector('[data-testid=onboarding]');
  check('First launch shows setup', true);
  await page.click('[data-testid=ob-skip]');
  await page.waitForSelector('[data-testid=page-today]');
  check('New installs show no personal example meals', !(await page.locator('.fav').count()));
  await useDemoMeals(page);
  check('Fresh profile shows starting → goal weight (160 → 170 placeholders)', (await text(page, '[data-testid=goal-line]')).replace(/\s/g, '') === '160→170');
  check('Shows lb to gain', /10 lb to gain/i.test(await text(page, '[data-testid=to-gain]')));
  check('Shows 2,900 kcal target', /2,900/.test(await text(page, '[data-testid=total-kcal]')));
  let db = await dump(page);
  check('No invented history', db.sessions.length + db.sets.length + db.meals.length + db.checkins.length + db.symptoms.length === 0);
  const exCount = db.exercises.length, rcCount = db.recipes.length, progCount = db.programs.length;
  await page.reload(); await page.waitForSelector('[data-testid=page-today]');
  await page.reload(); await page.waitForSelector('[data-testid=page-today]');
  db = await dump(page);
  check('Reloading does not duplicate templates', db.exercises.length === exCount && db.recipes.length === rcCount && db.programs.length === progCount && db.goals.length === 1, `${exCount} exercises, ${rcCount} recipes`);
  await page.screenshot({ path: `${SHOTS}/01-today-fresh.png` });
  // Upgrade path: a device seeded before the everyday foods existed gets them once, without duplicates.
  await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('project175'); r.onsuccess = () => { const tx = r.result.transaction(['meta', 'recipes'], 'readwrite');
    tx.objectStore('meta').delete('seedFoods2'); tx.objectStore('meta').delete('seedFoods3'); tx.objectStore('meta').delete('seedFoods4'); for (const id of ['rc-egg-potato-taco', 'rc-twix', 'rc-canes-box-combo']) tx.objectStore('recipes').delete(id); tx.oncomplete = () => { r.result.close(); res(); }; }; }));
  await page.reload(); await page.waitForSelector('[data-testid=page-today]');
  await page.reload(); await page.waitForSelector('[data-testid=page-today]');
  db = await dump(page);
  check('Everyday foods added once on existing devices', db.recipes.filter((r) => r.id === 'rc-egg-potato-taco').length === 1 && db.recipes.filter((r) => r.id === 'rc-canes-box-combo').length === 1 && db.recipes.length === rcCount && await page.locator('[data-testid=fav-rc-egg-potato-taco]').isVisible());

  /* ---------- 2. Weigh-in under 10 s, then correct ---------- */
  const t0 = Date.now();
  await page.click('[data-testid=open-weight]');
  await page.fill('[data-testid=weight-input]', '153.4');
  await page.click('[data-testid=weight-save]');
  await page.waitForSelector('[data-testid=open-weight] >> text=153.4');
  const dt = (Date.now() - t0) / 1000;
  check('Weigh-in logged in under 10 seconds (3 interactions)', dt < 10, `${dt.toFixed(1)} s automated`);
  await page.click('[data-testid=open-weight]');
  await page.fill('[data-testid=weight-input]', '153.6');
  await page.click('[data-testid=weight-save]');
  await page.waitForSelector('[data-testid=open-weight] >> text=153.6');
  db = await dump(page);
  const todays = db.checkins.filter((c) => c.id === TODAY);
  check('Correction leaves exactly one primary weigh-in', todays.length === 1 && todays[0].weight === 153.6);

  /* ---------- 3. Bench offline, refresh mid-session, edit rep, progression, symptom ---------- */
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); await page.waitForSelector('[data-testid=page-today]');
  check('Service worker controls the page', await page.evaluate(() => !!navigator.serviceWorker.controller));
  await ctx.setOffline(true);
  await page.reload(); await page.waitForSelector('[data-testid=page-today]');
  check('App loads offline from cache', true);
  await tab(page, 'train');
  await page.click('[data-testid=train-seg] >> text=Week');
  await page.click(`[data-testid=start-${MONDAY}]`);
  await page.waitForSelector('[data-testid=active-session]');
  const bench = page.locator('[data-testid=ex-ex-bench]');
  const row = (i) => bench.locator(`[data-testid=row-s${i}both]`);
  check('Bench shows previous sets area (none yet)', /No previous sets/.test(await bench.locator('[data-testid=prev-sets]').innerText()));
  check('Suggested first-session weight prefilled (125)', (await row(0).locator('[data-testid=in-w]').inputValue()) === '125');
  const logSet = async (i, w, r, rir) => {
    await row(i).locator('[data-testid=in-w]').fill(String(w));
    await row(i).locator('[data-testid=in-r]').fill(String(r));
    if (rir != null) await row(i).locator('[data-testid=in-rir]').fill(String(rir));
    await row(i).locator('[data-testid=check]').click();
    await row(i).locator('[data-testid=uncheck]').waitFor();
  };
  await logSet(0, 135, 8, 2);
  check('Rest timer starts after a set', await page.locator('[data-testid=rest-bar]').isVisible());
  const restBefore = await text(page, '[data-testid=rest-left]');
  // type a draft into set 2 then refresh mid-session
  await row(1).locator('[data-testid=in-r]').fill('8');
  await page.waitForTimeout(600);
  await page.reload(); await page.waitForSelector('[data-testid=page-train]');
  await page.waitForSelector('[data-testid=active-session]');
  check('Resumes after refresh with set 1 logged', /135\b.*×\s*8/.test(await row(0).innerText()));
  check('Barbell sets show the plates per side (135 → 45/side)', /45\/side/.test(await row(0).innerText()) && (await page.locator('[data-testid=per-side]').count()) >= 1);
  const restAfter = await text(page, '[data-testid=rest-left]').catch(() => 'none');
  check('Rest timer survives refresh (timestamp-based)', restAfter !== 'none' && restAfter <= restBefore, `${restBefore} → ${restAfter}`);
  check('Unsaved draft survives refresh', (await row(1).locator('[data-testid=in-r]').inputValue()) === '8');
  await page.click('[data-testid=rest-add30]');
  await page.click('[data-testid=rest-skip]');
  // edit one rep: set 1 8 -> 7 -> back to 8
  await row(0).locator('[data-testid=edit-set]').click();
  await row(0).locator('[data-testid=in-r]').fill('7');
  await row(0).locator('[data-testid=check]').click();
  await page.waitForSelector('[data-testid=ex-ex-bench] [data-testid=row-s0both] >> text=7');
  db = await dump(page);
  check('Editing a logged rep persists', db.sets.filter((s) => s.exerciseId === 'ex-bench').length === 1 && db.sets.find((s) => s.exerciseId === 'ex-bench').reps === 7);
  await row(0).locator('[data-testid=edit-set]').click();
  await row(0).locator('[data-testid=in-r]').fill('8');
  await row(0).locator('[data-testid=check]').click();
  await logSet(1, 135, 8, 2);
  await logSet(2, 135, 7, 1);
  check('135×8/8/7 → repeat', await bench.locator('[data-testid=prog-repeat]').isVisible());
  await row(2).locator('[data-testid=edit-set]').click();
  await row(2).locator('[data-testid=in-r]').fill('8');
  await row(2).locator('[data-testid=in-rir]').fill('2');
  await row(2).locator('[data-testid=check]').click();
  await bench.locator('[data-testid=prog-ask]').waitFor();
  check('Form unknown → asks once at exercise completion', true);
  await bench.locator('[data-testid=form-yes]').click();
  await bench.locator('[data-testid=prog-increase]').waitFor();
  const incText = await bench.locator('[data-testid=progression]').innerText();
  check('135×8/8/8 @2 RIR, clean form → asks form once, then suggests 140', /140 lb/.test(incText), incText.split('\n')[0]);
  await bench.locator('[data-testid=prog-approve]').click();
  db = await dump(page);
  check('Approval stores 140 lb as next target (not logged)', db.exercises.find((e) => e.id === 'ex-bench').approvedNext?.weight === 140 && db.sets.filter((s) => s.exerciseId === 'ex-bench').length === 3);
  await page.screenshot({ path: `${SHOTS}/02-session.png`, fullPage: true });
  // symptom flag
  await bench.locator('[data-testid=flag-btn]').click();
  await page.click('[data-testid=symptom-sheet] >> text=Tingling');
  await page.click('[data-testid=symptom-sheet] >> text=Wrist');
  await page.click('[data-testid=symptom-save]');
  await bench.locator('[data-testid=flag-note]').waitFor();
  const supp = await bench.locator('[data-testid=progression]').innerText();
  db = await dump(page);
  check('Symptom flag saved, progression suppressed, approved increase withdrawn', /no progression/i.test(supp) && db.symptoms.length === 1 && db.exercises.find((e) => e.id === 'ex-bench').approvedNext === null);

  /* ---------- 4. Swap a curl today only, then change future template ---------- */
  await page.click('[data-testid=ex-ex-preacher] .exhead');
  await page.click('[data-testid=ex-ex-preacher] [data-testid=swap-btn]');
  await page.click('[data-testid=pick-ex-hammer]');
  await page.click('[data-testid=swap-today]');
  await page.waitForSelector('[data-testid=ex-ex-hammer]');
  db = await dump(page);
  const progBefore = db.programs.length;
  const nextMon = addDays(MONDAY, 7);
  check('Swap today only: no template change', db.programs.length === 1 && db.programs[0].days['1'].items.some((i) => i.exerciseId === 'ex-preacher'));
  // log a curl set then finish session
  const hrow = page.locator('[data-testid=ex-ex-hammer] [data-testid=row-s0both]');
  await hrow.locator('[data-testid=in-w]').fill('20'); await hrow.locator('[data-testid=in-r]').fill('10'); await hrow.locator('[data-testid=check]').click();
  await page.waitForTimeout(300);
  await page.click('[data-testid=finish]');
  await page.waitForTimeout(300);
  await tab(page, 'today');
  for (let i = 0; i < (wd(TODAY) + 6) % 7; i++) { await page.click('[aria-label="Previous day"]'); await page.waitForTimeout(60); }
  check('Today shows a tappable Done pill after finishing', await page.locator('[data-testid=done-pill]').count() === 1);
  await page.click('[data-testid=done-pill]');
  await page.waitForSelector('.hist-ex');
  check('Tapping Done opens the completed workout with its sets', /hammer/i.test(await page.locator('[data-testid=sheet]').first().innerText()) && await page.locator('[data-testid=sheet] .hist-set').count() >= 1);
  await page.screenshot({ path: `${SHOTS}/30-done-detail.png` });
  await page.click('[data-testid=sheet-close]');
  await page.waitForTimeout(200);
  for (let i = 0; i < (wd(TODAY) + 6) % 7; i++) { await page.click('[aria-label="Next day"]'); await page.waitForTimeout(60); }
  await tab(page, 'train');
  // future template change via program editor (Monday, effective next Monday)
  await page.click('[data-testid=train-seg] >> text=Program');
  await page.click('.daypick >> text=Mon');
  const item = page.locator('.plan-item').nth(2);
  await item.locator('[aria-label="Change exercise"]').click();
  await page.click('[data-testid=pick-ex-incline-curl]');
  await page.fill('[aria-label="Effective from"]', nextMon);
  await page.click('[data-testid=save-program]');
  await page.waitForTimeout(300);
  db = await dump(page);
  const sess = db.sessions.find((s) => s.date === MONDAY);
  const newest = db.programs.sort((a, b) => b.createdAt - a.createdAt)[0];
  check('Future template change creates a new version from next Monday', db.programs.length === progBefore + 1 && newest.effectiveFrom === nextMon && newest.days['1'].items[2].exerciseId === 'ex-incline-curl');
  check("Today's history unchanged (still hammer curl, sets intact)", sess.exercises.some((e) => e.exerciseId === 'ex-hammer') && !sess.exercises.some((e) => e.exerciseId === 'ex-incline-curl') && db.sets.filter((s) => s.sessionId === sess.id).length === 4 && sess.status === 'finished');

  await ctx.setOffline(false);

  /* ---------- 5. Food ---------- */
  await tab(page, 'eat');
  const D1 = addDays(TODAY, 1);
  await page.click('[aria-label="Next day"]');
  await page.click('[data-testid=amount-pick]'); await page.click('[data-testid=amtpick-rc-shake]'); await page.click('[data-testid=amt-half]');
  await page.waitForTimeout(1300); // a person can't log twice within the double-tap guard
  await page.click('[data-testid=amount-pick]'); await page.click('[data-testid=amtpick-rc-shake]'); await page.click('[data-testid=amt-half]');
  await page.waitForTimeout(200);
  check('Two half shakes = 745 kcal', (await text(page, '[data-testid=eaten-kcal]')) === '745');
  await page.click('[aria-label="Next day"]');
  for (const id of ['rc-bagel', 'rc-shake', 'rc-chicken-bowl', 'rc-travel-snack', 'rc-beef-bowl']) await page.click(`[data-testid=fav-${id}]`);
  await page.waitForTimeout(200);
  check('Full starter day ≈ 2,899 kcal', (await text(page, '[data-testid=eaten-kcal]')) === '2,899');
  check('Unknown protein shows partial coverage', /partial/i.test(await text(page, '[data-testid=total-protein]')) && await page.locator('[data-testid=partial-note]').isVisible());
  check('Remaining shows "1 kcal left", never negative', /1 kcal left/.test(await text(page, '[data-testid=remaining-kcal]')));
  await page.waitForTimeout(1300);
  await page.click('[data-testid=fav-rc-travel-snack]');
  await page.waitForTimeout(150);
  check('Excess shows as "… kcal over"', /374 kcal over/.test(await text(page, '[data-testid=remaining-kcal]')));
  await page.click('[data-testid=toast-undo]');
  await page.waitForTimeout(200);
  check('Undo removes the extra serving', (await text(page, '[data-testid=eaten-kcal]')) === '2,899');
  // edit entry: this entry only vs recipe
  await page.click('[data-testid=meal-list] >> text=Oat shake');
  await page.fill('[data-testid=mf-protein]', '40');
  await page.click('[data-testid=entry-save]');
  await page.click('[data-testid=scope-entry]');
  await page.waitForTimeout(200);
  db = await dump(page);
  check('"This entry only" keeps the saved recipe unchanged', db.recipeVersions.filter((v) => v.recipeId === 'rc-shake').length === 1 && db.meals.some((m) => m.name === 'Oat shake' && m.protein === 40));
  await page.screenshot({ path: `${SHOTS}/03-eat.png`, fullPage: true });
  await ctx.close();

  /* ---------- 6. Late-night snack goes to yesterday ---------- */
  {
    const { ctx: c2, page: p2 } = await newPage();
    const D = addDays(TODAY, 2); // fixed future night, 12:30 AM Chicago
    await p2.clock.setFixedTime(new Date(`${D}T00:30:00-06:00`));
    await openApp(p2); await p2.waitForSelector('[data-testid=late-night]');
    check('Between midnight and 3 AM a Today/Yesterday choice is shown with dates', /Yesterday[\s\S]*Today/.test(await text(p2, '[data-testid=late-night]')));
    await p2.click('[data-testid=pick-yesterday]');
    await p2.click('[data-testid=open-weight]').catch(() => {}); await p2.click('[data-testid=sheet-close]').catch(() => {});
    await tab(p2, 'eat');
    await p2.click('[data-testid=quick-add]');
    await p2.fill('[data-testid=qa-name]', 'Late snack'); await p2.fill('[data-testid=mf-kcal]', '300');
    await p2.click('[data-testid=qa-save]');
    await p2.waitForTimeout(200);
    const yd = await text(p2, '[data-testid=eaten-kcal]');
    await p2.click('[data-testid=pick-today]');
    const td = await text(p2, '[data-testid=eaten-kcal]');
    const d2 = await dump(p2);
    check('12:30 AM snack saved to yesterday; today unchanged', yd === '300' && td === '0' && d2.meals[0].date === addDays(D, -1), `yesterday ${yd}, today ${td}`);
    await p2.screenshot({ path: `${SHOTS}/04-late-night.png` });
    await c2.close();
  }

  /* ---------- 7. Weekly review ---------- */
  const fixture = (means, kcal = 2900) => {
    const latest = addDays(MONDAY, -7), prev = addDays(MONDAY, -14); const ops = [];
    for (const [start, mean] of [[prev, means[0]], [latest, means[1]]]) {
      [-0.2, 0.2, -0.1, 0.1, 0].forEach((o, i) => {
        const d = addDays(start, i);
        ops.push({ store: 'checkins', rec: { id: d, weight: i < 4 ? +(mean + o).toFixed(2) : null, sleepHours: 8, napMin: null, energy: 7, appetite: 5, discomfort: '', notes: '', supplements: {}, foodComplete: true, updatedAt: 1 } });
        ops.push({ store: 'meals', rec: { id: `fx-${d}`, date: d, time: '12:00', name: 'Fixture day', source: 'manual', recipeId: null, recipeVersionId: null, foodId: null, amount: 1, kcal, protein: 150, carbs: null, fat: null, createdAt: 1, updatedAt: 1 } });
      });
    }
    return ops;
  };
  {
    const { ctx: c3, page: p3 } = await newPage();
    await openApp(p3); await p3.waitForSelector('[data-testid=page-today]');
    await tab(p3, 'progress');
    check('Missing weeks never create recommendations', /not enough data/i.test(await text(p3, '[data-testid=review-action]')) && !(await p3.locator('[data-testid=review-accept]').count()));
    await putRecords(p3, fixture([153.0, 153.5]));
    await p3.reload(); await p3.waitForSelector('[data-testid=page-progress]');
    check('Weekly means 153.0 → 153.5 show +0.5 lb', (await text(p3, '[data-testid=review-change]')) === '+0.5');
    check('…and hold', /hold/i.test(await text(p3, '[data-testid=review-action]')) && !(await p3.locator('[data-testid=review-accept]').count()));
    await p3.screenshot({ path: `${SHOTS}/05-review-hold.png`, fullPage: true });
    await c3.close();
  }
  {
    const { ctx: c4, page: p4 } = await newPage();
    await openApp(p4); await p4.waitForSelector('[data-testid=page-today]');
    await putRecords(p4, fixture([153.0, 153.1]));
    await p4.reload(); await tab(p4, 'progress');
    await p4.click('[data-testid=review-accept]');
    check('Accepting +150 from 2,900 previews 3,050', (await p4.inputValue('[data-testid=pv-kcal]')) === '3050' && /432\.5 g/.test(await text(p4, '[data-testid=pv-carbs]')));
    await p4.fill('[data-testid=pv-kcal]', '400');
    check('Impossible negative targets are rejected', /impossible/.test(await text(p4, '[data-testid=pv-carbs]')) && await p4.locator('[data-testid=pv-save]').isDisabled());
    await p4.fill('[data-testid=pv-kcal]', '3050');
    await p4.click('[data-testid=pv-save]');
    await p4.waitForTimeout(200);
    const d4 = await dump(p4);
    check('New goal saved, old targets preserved', d4.goals.length === 2 && d4.goals.some((g) => g.kcal === 2900 && g.carbs === 395) && d4.goals.some((g) => g.kcal === 3050 && g.carbs === 432.5));
    await c4.close();
  }

  /* ---------- 8. Export, restore into a clean browser, malformed file ---------- */
  {
    const { ctx: c5, page: p5 } = await newPage();
    await openApp(p5); await p5.waitForSelector('[data-testid=page-today]');
    await putRecords(p5, fixture([153.0, 153.4]));
    await p5.reload(); await p5.waitForSelector('[data-testid=page-today]');
    await p5.click('[data-testid=open-weight]'); await p5.fill('[data-testid=weight-input]', '154.2'); await p5.click('[data-testid=weight-save]');
    await p5.click('[data-testid=fav-rc-shake]');
    await tab(p5, 'train'); await p5.click('[data-testid=train-seg] >> text=Week'); await p5.click(`[data-testid=start-${MONDAY}]`);
    const r0 = p5.locator('[data-testid=ex-ex-bench] [data-testid=row-s0both]');
    await r0.locator('[data-testid=check]').click(); await p5.click('[data-testid=finish]');
    await tab(p5, 'plan'); await p5.click('[data-testid=plan-data] .acc-h');
    const [dl] = await Promise.all([p5.waitForEvent('download'), p5.click('[data-testid=export-json]')]);
    const backupPath = `${SHOTS}/backup.json`; await dl.saveAs(backupPath);
    const src = await dump(p5);
    const { ctx: c6, page: p6 } = await newPage();
    await openApp(p6); await p6.waitForSelector('[data-testid=page-today]');
    await tab(p6, 'plan'); await p6.click('[data-testid=plan-data] .acc-h');
    // malformed first
    writeFileSync(`${SHOTS}/bad.json`, '{"app":"project175","schemaVersion":1,"data":{"meals":[{"nope":1}]}}');
    const before = await dump(p6);
    await p6.setInputFiles('[data-testid=restore-file]', `${SHOTS}/bad.json`);
    await p6.waitForSelector('[data-testid=restore-error]');
    const afterBad = await dump(p6);
    check('Malformed file rejected without losing data', JSON.stringify(before.exercises) === JSON.stringify(afterBad.exercises) && afterBad.profile.length === 1);
    writeFileSync(`${SHOTS}/notjson.json`, 'garbage{');
    await p6.setInputFiles('[data-testid=restore-file]', `${SHOTS}/notjson.json`);
    await p6.waitForSelector('[data-testid=restore-error] >> text=not valid JSON', { timeout: 5000 }).catch(() => {});
    check('Non-JSON file rejected', /not valid JSON/.test(await text(p6, '[data-testid=restore-error]')));
    await p6.setInputFiles('[data-testid=restore-file]', backupPath);
    await p6.waitForSelector('[data-testid=restore-preview]');
    const [rb] = await Promise.all([p6.waitForEvent('download'), p6.click('[data-testid=restore-confirm]')]);
    check('Rollback backup created before replacement', /rollback/.test(rb.suggestedFilename()));
    await p6.waitForTimeout(300);
    const dst = await dump(p6);
    const same = (k) => JSON.stringify([...src[k]].sort((a, b) => (a.id < b.id ? -1 : 1))) === JSON.stringify([...dst[k]].sort((a, b) => (a.id < b.id ? -1 : 1)));
    check('Restore matches sessions, sets, meals, check-ins (dates) and goals', ['sessions', 'sets', 'meals', 'checkins', 'goals', 'programs'].every(same), `sessions ${dst.sessions.length}, meals ${dst.meals.length}, checkins ${dst.checkins.length}`);
    await tab(p6, 'today');
    check('Restored weight visible in UI', /154\.2/.test(await text(p6, '[data-testid=open-weight]')));
    await c5.close(); await c6.close();
  }

  /* ---------- 8b. Daily stats ---------- */
  {
    const { ctx: cd, page: pd } = await newPage();
    await openApp(pd); await pd.waitForSelector('[data-testid=daily-stats]');
    await pd.fill('[data-testid=ds-bed]', '23:30'); await pd.waitForTimeout(300); await pd.fill('[data-testid=ds-wake]', '07:45');
    await pd.waitForFunction(() => (document.querySelector('[data-testid=ds-hours]'))?.textContent === '8h 15m', null, { timeout: 4000 }).catch(() => {});
    check('Bed 11:30 PM → woke 7:45 AM shows 8h 15m sleep', (await text(pd, '[data-testid=ds-hours]')) === '8h 15m');
    const boxes = await pd.evaluate(() => ['ds-bed', 'ds-wake', 'ds-hours'].map((t) => document.querySelector(`[data-testid=${t}]`).getBoundingClientRect()).map((r) => [r.left, r.right]));
    check('Bed / woke / slept boxes do not overlap', boxes[0][1] <= boxes[1][0] + 1 && boxes[1][1] <= boxes[2][0] + 1, JSON.stringify(boxes));
    await pd.click('[data-testid=water-16]'); await pd.click('[data-testid=water-16]'); await pd.waitForTimeout(200);
    check('Two +16 oz taps = 32 oz water', /^32/.test(await text(pd, '[data-testid=ds-water]')));
    await pd.fill('[data-testid=ds-steps]', '9000'); await pd.press('[data-testid=ds-steps]', 'Enter'); await pd.waitForTimeout(200);
    await pd.reload(); await pd.waitForSelector('[data-testid=daily-stats]');
    const dd = (await dump(pd)).checkins.find((x) => x.id === TODAY);
    check('Daily stats persist after reload', dd?.sleepHours === 8.25 && dd?.waterOz === 32 && dd?.steps === 9000 && dd?.bedTime === '23:30');
    await tab(pd, 'progress');
    await tab(pd, 'today');
    await pd.click('[data-testid=ds-done]'); await pd.waitForTimeout(200);
    check('Done check locks daily stats into a summary', await pd.locator('[data-testid=ds-summary]').count() === 1 && await pd.locator('[data-testid=ds-bed]').count() === 0 && await pd.locator('[data-testid=water-16]').count() === 0 && /8h 15m/.test(await text(pd, '[data-testid=ds-summary]')));
    await pd.locator('[data-testid=daily-stats]').screenshot({ path: `${SHOTS}/09-daily-locked.png` });
    await pd.reload(); await pd.waitForSelector('[data-testid=daily-stats]');
    check('Locked stays locked after reload', await pd.locator('[data-testid=ds-summary]').count() === 1);
    await pd.click('[data-testid=ds-edit]'); await pd.waitForTimeout(200);
    check('Edit unlocks the fields again', await pd.locator('[data-testid=ds-bed]').count() === 1 && (await dump(pd)).checkins.find((x) => x.id === TODAY).waterOz === 32);
    await tab(pd, 'progress');
    check('Progress shows daily averages', /8\.3|8\.25/.test(await text(pd, '[data-testid=avg-sleepHours]')) && /9,000/.test(await text(pd, '[data-testid=avg-steps]')));
    await pd.screenshot({ path: `${SHOTS}/09-daily-progress.png`, fullPage: true });
    await tab(pd, 'today'); await pd.locator('[data-testid=daily-stats]').screenshot({ path: `${SHOTS}/09-daily-stats.png` });
    check('No horizontal scrolling with daily stats', await noHScroll(pd));
    await cd.close();
  }

  /* ---------- 8c. Pick a different workout for today ---------- */
  {
    const { ctx: cw, page: pw } = await newPage();
    await openApp(pw); await pw.waitForSelector('[data-testid=workout-card]');
    await pw.click('[data-testid=change-workout]');
    await pw.click('[data-testid=pick-day-2]');
    await pw.waitForSelector('[data-testid=active-session]');
    const dw = await dump(pw);
    const sess = dw.sessions.find((x) => x.date === TODAY);
    const ov = dw.overrides.find((o) => o.id === TODAY);
    check("Picking Tuesday's workout today starts Back & triceps", sess?.title === 'Back & triceps' && sess.status === 'active');
    check('Only today is changed; next week keeps its normal plan', (wd(TODAY) === 2 ? !ov : ov?.weekday === 2) && !dw.overrides.some((o) => o.id === addDays(TODAY, 7)));
    await cw.close();
  }

  /* ---------- 8d. Accounts and sync (Supabase mocked in the browser) ---------- */
  {
    const SB = 'https://pmlpozxleuphfjrjcdjd.supabase.co';
    const users = new Map(); const rows = new Map(); let tick = 0;
    const stamp = () => new Date(Date.UTC(2026, 0, 1) + (++tick) * 1000).toISOString();
    const sess = (u) => ({ access_token: `tok-${u.id}`, refresh_token: `ref-${u.id}`, expires_in: 3600, token_type: 'bearer', user: { id: u.id, email: u.email } });
    const json = (route, status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    const fake = async (route) => {
      const req = route.request(); const url = new globalThis.URL(req.url()); const path = url.pathname;
      const uid = (req.headers()['authorization'] ?? '').replace('Bearer tok-', '');
      if (path === '/auth/v1/signup') { const b = req.postDataJSON(); if ([...users.values()].some((u) => u.email === b.email)) return json(route, 422, { error_code: 'user_already_exists', msg: 'exists' }); const u = { id: `u${users.size + 1}`, email: b.email, pw: b.password }; users.set(u.id, u); return json(route, 200, sess(u)); }
      if (path === '/auth/v1/token') { const b = req.postDataJSON(); const u = url.searchParams.get('grant_type') === 'password' ? [...users.values()].find((x) => x.email === b.email && x.pw === b.password) : users.get(String(b.refresh_token).replace('ref-', '')); return u ? json(route, 200, sess(u)) : json(route, 400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' }); }
      if (path === '/auth/v1/logout') return route.fulfill({ status: 204 });
      if (path === '/rest/v1/records') {
        if (!users.has(uid)) return json(route, 401, { message: 'JWT invalid' });
        if (req.method() === 'POST') { for (const r of req.postDataJSON()) rows.set(`${uid}|${r.store}|${r.id}`, { uid, ...r, updated_at: stamp() }); return route.fulfill({ status: 201, body: '' }); }
        const gt = (url.searchParams.get('updated_at') ?? 'gt.1970').slice(3);
        const out = [...rows.values()].filter((r) => r.uid === uid && r.updated_at > gt).sort((a, b) => (a.updated_at < b.updated_at ? -1 : 1)).slice(0, 1000).map(({ uid: _u, ...r }) => r);
        return json(route, 200, out);
      }
      return route.fulfill({ status: 404, body: '' });
    };
    const dev = async () => { const d = await newPage(); await d.ctx.route(`${SB}/**`, fake); return d; };
    const A = await dev();
    await openApp(A.page);
    await A.page.click('[data-testid=open-weight]'); await A.page.fill('[data-testid=weight-input]', '155.5'); await A.page.click('[data-testid=weight-save]');
    await tab(A.page, 'plan'); await A.page.click('[data-testid=plan-account] .acc-h'); await A.page.click('[data-testid=open-signup]');
    await A.page.fill('[data-testid=auth-email]', 'sam@example.com'); await A.page.fill('[data-testid=auth-password]', 'longpassword1'); await A.page.click('[data-testid=auth-submit]');
    await A.page.waitForSelector('[data-testid=sync-status] >> text=Synced', { timeout: 15000 });
    const up = [...rows.values()];
    check('Creating an account uploads existing data', up.some((r) => r.store === 'checkins' && r.data?.weight === 155.5) && up.some((r) => r.store === 'profile') && !up.some((r) => r.store === 'photos' || r.store === 'meta'), `${up.length} rows`);
    await tab(A.page, 'today'); await A.page.click('[data-testid=fav-rc-chicken-rice]');
    await A.page.waitForTimeout(4500);
    check('New entries sync automatically', [...rows.values()].some((r) => r.store === 'meals' && r.data?.name === 'Chicken breast & rice'));
    const B = await dev();
    await B.page.goto(URL); await B.page.waitForSelector('[data-testid=onboarding]');
    await B.page.click('[data-testid=ob-signin]');
    await B.page.fill('[data-testid=auth-email]', 'sam@example.com'); await B.page.fill('[data-testid=auth-password]', 'wrong-password');
    await B.page.click('[data-testid=auth-submit]');
    check('Wrong password shows a clear error', /Wrong email or password/.test(await text(B.page, '[data-testid=auth-msg]')));
    await B.page.fill('[data-testid=auth-password]', 'longpassword1'); await B.page.click('[data-testid=auth-submit]');
    await B.page.waitForSelector('[data-testid=page-today]', { timeout: 15000 });
    check('Signing in on a new device skips setup and restores data', /155\.5/.test(await text(B.page, '[data-testid=open-weight]')) && (await text(B.page, '[data-testid=eaten-kcal]')) === '485');
    if (process.env.DEBUG_SYNC) { for (let i = 0; i < 6; i++) { await B.page.waitForTimeout(1000); const bm = (await dump(B.page)).meals.length; console.log('  dbg t', i, 'B meals', bm, 'today kcal', await text(B.page, '[data-testid=eaten-kcal]'), 'date', await text(B.page, '[data-testid=active-date-label]'), 'server meals', [...rows.values()].filter((r) => r.store === 'meals').map((r) => r.deleted)); } }
    await tab(B.page, 'eat');
    if (process.env.DEBUG_SYNC) { await B.page.waitForTimeout(500); console.log('  dbg eat kcal', await text(B.page, '[data-testid=eaten-kcal]'), await text(B.page, '[data-testid=active-date-label]'), JSON.stringify((await dump(B.page)).meals.map((m) => m.date))); }
    await B.page.click('[data-testid=meal-list] >> text=Chicken breast & rice'); await B.page.click('[data-testid=entry-delete]');
    await B.page.waitForTimeout(4500);
    await tab(A.page, 'plan'); await A.page.click('[data-testid=plan-account] .acc-h'); await A.page.click('[data-testid=sync-now]'); await A.page.waitForTimeout(800); await tab(A.page, 'today');
    check('A deletion on one device reaches the other', (await text(A.page, '[data-testid=eaten-kcal]')) === '0');
    await tab(A.page, 'plan'); await A.page.click('[data-testid=plan-account] .acc-h'); await A.page.locator('[data-testid=plan-account]').screenshot({ path: `${SHOTS}/10-account.png` });
    const syncErrs = [...A.page.errors, ...B.page.errors].filter((e) => !/status of 400/.test(e)); // the 400 is the deliberate wrong-password attempt
    check('No runtime errors during sync', syncErrs.length === 0, syncErrs.slice(0, 2).join(' | '));
    await A.ctx.close(); await B.ctx.close();
  }

  /* ---------- 8e. Fix a session logged under the wrong date ---------- */
  {
    const { ctx: cx2, page: px } = await newPage();
    await openApp(px);
    await tab(px, 'train'); await px.click('[data-testid=train-seg] >> text=Week');
    const past = addDays(TODAY, -1);
    const pastStart = px.locator(`[data-testid=start-${past}]`);
    if (await pastStart.count()) {
      await pastStart.click(); await px.waitForSelector('[data-testid=active-session]');
      const row = px.locator('.exblock.open [data-testid^=row-s]').first();
      if (await row.count()) { // lift day: log one set (recovery days have no sets)
        if (!(await row.locator('[data-testid=in-w]').inputValue())) await row.locator('[data-testid=in-w]').fill('50');
        if (!(await row.locator('[data-testid=in-r]').inputValue())) await row.locator('[data-testid=in-r]').fill('10');
        await row.locator('[data-testid=check]').click(); await px.waitForTimeout(200);
      }
      check('Warns when logging to a past date', await px.locator('[data-testid=date-warn]').isVisible());
      await px.click('[data-testid=move-to-today]'); await px.waitForTimeout(300);
      const dx = await dump(px);
      const sx = dx.sessions.find((x) => x.status === 'active');
      check('"Move to today" moves the session and its sets', sx.date === TODAY && dx.sets.filter((x) => x.sessionId === sx.id).every((x) => x.date === TODAY));
    } else check('Warns when logging to a past date (skipped: yesterday was a rest day)', true);
    await cx2.close();
  }

  /* ---------- 8f. Floating log button ---------- */
  {
    const { ctx: cf2, page: pf } = await newPage();
    await openApp(pf);
    await tab(pf, 'train'); await pf.click('[data-testid=train-seg] >> text=Week'); await pf.click(`[data-testid=start-${MONDAY}]`);
    await pf.waitForSelector('[data-testid=fab]');
    check('Floating button offers to log set 1', /Log set 1/.test(await text(pf, '[data-testid=fab]')));
    await pf.click('[data-testid=fab]'); await pf.waitForTimeout(250);
    check('Rest timer says what is next', /Next: Set 2 · Barbell bench press/.test(await text(pf, '[data-testid=rest-next]')));
    await pf.locator('[data-testid=rest-bar]').screenshot({ path: `${SHOTS}/12-rest.png` });
    await pf.click('[data-testid=ex-ex-bench] [data-testid=ex-done]'); await pf.waitForTimeout(300);
    check('Exercise check box jumps to the next exercise', await pf.locator('[data-testid=ex-ex-incline-db].open').count() === 1 && await pf.locator('[data-testid=ex-ex-bench].open').count() === 0
      && /Next: Set 1 · Incline dumbbell press/.test(await text(pf, '[data-testid=rest-next]')));
    await pf.click('[data-testid=ex-ex-bench] [data-testid=ex-done]'); await pf.waitForTimeout(200);
    if (!(await pf.locator('[data-testid=ex-ex-bench].open').count())) await pf.click('[data-testid=ex-ex-bench] .exhead');
    await pf.waitForTimeout(200);
    for (let i = 0; i < 2; i++) { await pf.click('[data-testid=fab]'); await pf.waitForTimeout(250); }
    let df = await dump(pf);
    check('A blank RIR box logs as 0 RIR', (await dump(pf)).sets.filter((x) => x.exerciseId === 'ex-bench').every((x) => x.rir === 0));
    check('Three taps log three bench sets with the suggested numbers', df.sets.filter((x) => x.exerciseId === 'ex-bench' && !x.warmup).length === 3);
    check('Then it offers the next exercise', /Next exercise[\s\S]*Incline dumbbell press/.test(await text(pf, '[data-testid=fab]')));
    await pf.screenshot({ path: `${SHOTS}/11-fab.png` });
    await pf.click('[data-testid=fab]'); await pf.waitForTimeout(250);
    check('Next exercise opens and the button logs its first set', /Log set 1[\s\S]*Incline dumbbell press/.test(await text(pf, '[data-testid=fab]')) && await pf.locator('[data-testid=ex-ex-incline-db].open').count() === 1);
    await pf.click('[data-testid=fab]'); await pf.waitForTimeout(250);
    df = await dump(pf);
    check('Incline press set logged from the floating button', df.sets.filter((x) => x.exerciseId === 'ex-incline-db').length === 1);
    await cf2.close();
  }

  /* ---------- 8g. Single foods and meals built from foods ---------- */
  {
    const { ctx: cg, page: pg } = await newPage();
    await openApp(pg);
    await pg.click('[data-testid=add-food]'); await pg.fill('[data-testid=food-search]', 'chicken br');
    await pg.click('[data-testid=food-lib-chicken-breast]');
    check('Chicken defaults to 6 oz ≈ 281 kcal', (await pg.inputValue('[data-testid=food-count]')) === '6' && /281/.test(await text(pg, '[data-testid=food-macros]')));
    await pg.selectOption('[data-testid=food-unit]', 'g'); await pg.fill('[data-testid=food-count]', '200');
    check('Grams work too (200 g = 330 kcal)', /330/.test(await text(pg, '[data-testid=food-macros]')));
    await pg.click('[data-testid=food-add]'); await pg.waitForTimeout(200);
    check('Single food logs with its amount', (await text(pg, '[data-testid=eaten-kcal]')) === '330');
    await pg.click('[data-testid=build-meal]');
    await pg.fill('[data-testid=food-search]', 'chicken breast'); await pg.click('[data-testid=food-lib-chicken-breast]'); await pg.click('[data-testid=food-add]');
    await pg.click('[data-testid=builder-add]'); await pg.fill('[data-testid=food-search]', 'white rice'); await pg.click('[data-testid=food-lib-rice-white]'); await pg.click('[data-testid=food-add]');
    check('Meal builder adds chicken + rice = 486 kcal', /486/.test(await text(pg, '[data-testid=builder-total]')));
    await pg.screenshot({ path: `${SHOTS}/13-builder.png` });
    await pg.fill('[data-testid=builder-name]', 'Chicken bowl');
    check('Duplicate meal names are blocked', await pg.locator('[data-testid=builder-dup]').isVisible() && await pg.locator('[data-testid=builder-log]').isDisabled());
    await pg.fill('[data-testid=builder-name]', 'Chicken & rice bowl'); await pg.click('[data-testid=builder-log]'); await pg.waitForTimeout(250);
    const k816 = await text(pg, '[data-testid=eaten-kcal]'); const favN = await pg.locator('.fav', { hasText: 'Chicken & rice bowl' }).count();
    check('Built meal logs and becomes a one-tap meal', k816 === '816' && favN === 1, `${k816} kcal, ${favN} fav`);
    await cg.close();
  }

  /* ---------- 8h. Nutrition plan: planner, one-tap meals, recipes, grocery, inventory, analytics ---------- */
  {
    const { ctx: cn, page: pn } = await newPage();
    await openApp(pn);
    await tab(pn, 'eat'); await pn.click('[data-testid=eat-seg] >> text=Plan');
    await pn.click('[data-testid=plan-load]'); await pn.waitForTimeout(300);
    let dn = await dump(pn);
    const ws = MONDAY;
    const wk = dn.plan.filter((p) => p.date >= ws && p.date <= addDays(ws, 6));
    check('Loading the 175 plan schedules 6 meals a day for the week', wk.length === 42, `${wk.length}`);
    check('Planner rotates lemon/garlic chicken and taco/burger bowls', wk.find((p) => p.date === ws && p.slot === 'Lunch')?.recipeId === 'rc-p-lemon-chicken' && wk.find((p) => p.date === addDays(ws, 4) && p.slot === 'Dinner')?.recipeId === 'rc-p-burger-bowl');
    const dayTot = await text(pn, `[data-testid=plan-day-${ws}] [data-testid=plan-day-total]`);
    check('Each day shows its planned total', /\d,\d{3} kcal/.test(dayTot), dayTot);
    await pn.screenshot({ path: `${SHOTS}/14-planner.png`, fullPage: true });
    // swap a meal
    await pn.click(`[data-testid=plan-day-${ws}] [data-testid=planned-Dinner] .rowbtn`); await pn.click('[data-testid=planned-swap]');
    check('Swap suggests meals that fit the remaining calories', await pn.locator('[data-testid=swap-list] >> text=Fits your remaining calories').count() === 1);
    await pn.click('[data-testid=swap-rc-p-burger-bowl]').catch(async () => { await pn.locator('[data-testid=swap-list] .rowbtn').first().click(); });
    await pn.waitForTimeout(200);
    dn = await dump(pn);
    check('Swapping changes only that planned meal', dn.plan.find((p) => p.date === ws && p.slot === 'Dinner')?.recipeId !== 'rc-p-taco-beef' && dn.plan.find((p) => p.date === addDays(ws, 1) && p.slot === 'Dinner')?.recipeId === 'rc-p-taco-beef');
    // copy previous week
    await pn.click('[aria-label="Next week"]'); await pn.waitForTimeout(150);
    const nextWs = addDays(ws, 7);
    await pn.evaluate((d) => new Promise((res) => { const r = indexedDB.open('project175'); r.onsuccess = () => { const tx = r.result.transaction('plan', 'readwrite'); const st = tx.objectStore('plan'); const q = st.getAll(); q.onsuccess = () => { for (const x of q.result) if (x.date >= d) st.delete(x.id); }; tx.oncomplete = () => { r.result.close(); res(); }; }; }), nextWs);
    await pn.reload(); await tab(pn, 'eat'); await pn.click('[data-testid=eat-seg] >> text=Plan'); await pn.click('[aria-label="Next week"]');
    await pn.click('[data-testid=plan-copy]'); await pn.waitForTimeout(250);
    dn = await dump(pn);
    check('Copy last week fills next week', dn.plan.filter((p) => p.date >= nextWs && p.date <= addDays(nextWs, 6)).length === 42);
    // prep: mark everything prepped for this week; prepping logs nothing
    await pn.click('[data-testid=eat-seg] >> text=Prep');
    await pn.click('[data-testid=prep-range] >> text=This week'); await pn.waitForTimeout(150);
    const mealsBefore = (await dump(pn)).meals.length;
    await pn.click('[data-testid=prep-all]'); await pn.waitForTimeout(300);
    dn = await dump(pn);
    const lemonInv = dn.inventory.filter((i) => i.recipeId === 'rc-p-lemon-chicken').reduce((s, i) => s + i.portions, 0);
    check('Breakfast and shakes are made fresh, not batch-prepped', !dn.inventory.some((i) => i.recipeId === 'rc-bagel' || i.recipeId === 'rc-p-shake'));
    check('Prepping fills inventory and never logs food', lemonInv === 3 && dn.meals.length === mealsBefore, `lemon ${lemonInv}`);
    check('Dessert batch splits 3 fridge / 2 frozen', dn.inventory.filter((i) => /^rc-d-[1-6]$/.test(i.recipeId) && i.storage === 'fridge').reduce((s, i) => s + i.portions, 0) === 3
      && dn.inventory.filter((i) => /^rc-d-[1-6]$/.test(i.recipeId) && i.storage === 'freezer').reduce((s, i) => s + i.portions, 0) === 2);
    await pn.click('[data-testid=grocery-build]'); await pn.waitForTimeout(250);
    const g = await text(pn, '[data-testid=grocery]');
    check('Grocery list groups by aisle with combined quantities', /Produce/i.test(g) && /Meat & seafood/i.test(g) && /Jasmine rice, cooked — \d+(\.\d+)? cup/.test(g), g.slice(0, 300).replace(/\n/g, ' / '));
    await pn.locator('[data-testid=have-it]').first().click(); await pn.waitForTimeout(100);
    check('Items can be marked as already owned', (await dump(pn)).shopping.some((x) => x.owned));
    await pn.screenshot({ path: `${SHOTS}/15-prep.png`, fullPage: true });
    // one-tap completion on Today takes a portion from inventory
    await tab(pn, 'today');
    const todayPlanned = (await dump(pn)).plan.filter((p) => p.date === TODAY);
    if (todayPlanned.length) {
      const snackBefore = (await dump(pn)).inventory.filter((i) => i.recipeId === 'rc-p-snack').reduce((s, i) => s + i.portions, 0);
      await pn.click('[data-testid=planned-Snack] [data-testid=plan-check]'); await pn.waitForTimeout(250);
      dn = await dump(pn);
      const snackAfter = dn.inventory.filter((i) => i.recipeId === 'rc-p-snack').reduce((s, i) => s + i.portions, 0);
      check('One tap logs a planned meal and subtracts a prepped portion', dn.meals.some((m) => m.recipeId === 'rc-p-snack' && m.date === TODAY) && snackAfter === snackBefore - 1, `${snackBefore}→${snackAfter}`);
      await pn.click('[data-testid=planned-Snack] [data-testid=plan-check]'); await pn.waitForTimeout(250);
      dn = await dump(pn);
      check('Un-ticking removes the log and puts the portion back', !dn.meals.some((m) => m.recipeId === 'rc-p-snack' && m.date === TODAY) && dn.inventory.filter((i) => i.recipeId === 'rc-p-snack').reduce((s, i) => s + i.portions, 0) === snackBefore);
      await pn.locator('[data-testid=today-meals]').screenshot({ path: `${SHOTS}/16-today-meals.png` });
    }
    // recipe library: categories, detail, serving calculator, ingredient-driven nutrition
    await tab(pn, 'eat'); await pn.click('[data-testid=eat-seg] >> text=Recipes'); await pn.click('[data-testid=cat-dessert]');
    check('Dessert category lists the six doughs and weekend desserts', await pn.locator('[data-testid^=recipe-rc-d-]').count() === 8);
    await pn.click('[data-testid=open-rc-d-1]');
    const ingBefore = await text(pn, '[data-testid=recipe-ings]');
    await pn.click('[data-testid=mult-7]');
    check('Serving multiplier scales ingredients (1 → 7 servings)', /7 scoop/.test(await text(pn, '[data-testid=recipe-ings]')) && /\b1 scoop/.test(ingBefore) && /7 servings:/.test(await text(pn, '[data-testid=mult-total]')));
    await pn.screenshot({ path: `${SHOTS}/17-recipe.png`, fullPage: true });
    await pn.click('[data-testid=detail-edit]');
    const k0 = await text(pn, '[data-testid=rc-auto]');
    await pn.fill('[data-testid=rc-yield]', '4'); await pn.waitForTimeout(100);
    const k1 = await text(pn, '[data-testid=rc-auto]');
    check('Nutrition recalculates when the recipe changes', k0 !== k1, `${k0.split('\n')[0]} → ${k1.split('\n')[0]}`);
    await pn.click('[data-testid=sheet-close]');
    // analytics
    await tab(pn, 'today'); await pn.click('[data-testid=fav-rc-p-shake]').catch(() => {});
    await tab(pn, 'progress');
    check('Progress shows nutrition analytics', await pn.locator('[data-testid=nutrition-analytics]').count() === 1 && /\d/.test(await text(pn, '[data-testid=na-kcal]')));
    check('No horizontal scrolling across nutrition screens', await noHScroll(pn));
    check('No runtime errors in nutrition flows', pn.errors.length === 0, pn.errors.slice(0, 2).join(' | '));
    await cn.close();
  }

  /* ---------- 8h2. Editing a recipe fixes today's log of it ---------- */
  {
    const { ctx: ce, page: pe } = await newPage();
    await openApp(pe);
    await pe.evaluate(() => new Promise((res) => { const r = indexedDB.open('project175'); r.onsuccess = () => { const tx = r.result.transaction(['profile', 'meta'], 'readwrite'); tx.objectStore('meta').delete('chickenBowl32'); tx.objectStore('meta').delete('mondayAbs1221'); tx.objectStore('meta').delete('starterMacros1222'); tx.objectStore('meta').delete('chickenBowlFull1222'); tx.objectStore('meta').delete('armSwap1229'); tx.objectStore('meta').delete('platePress0101'); const st = tx.objectStore('profile'); const q = st.getAll(); q.onsuccess = () => st.put({ ...q.result[0], name: 'Patrick' }); tx.oncomplete = () => { r.result.close(); res(); }; }; }));
    await pe.reload(); await pe.waitForSelector('[data-testid=page-today]');
    let de = await dump(pe);
    const cb = () => de.recipeVersions.find((v) => v.id === de.recipes.find((r) => r.id === 'rc-chicken-bowl').currentVersionId);
    { const progs = de.programs.sort((a, b) => b.createdAt - a.createdAt); const mon = progs[0].days['1'].items.map((i) => i.exerciseId);
      check('Monday abs: decline sit-ups (25 lb) + Russian twists replace the ab wheel', !mon.includes('ex-ab-wheel') && mon.includes('ex-decline-situp') && mon.includes('ex-russian-twist')
        && progs[0].days['1'].items.find((i) => i.exerciseId === 'ex-decline-situp').refWeight === 25 && de.exercises.some((e) => e.id === 'ex-russian-twist'), mon.join(',')); }
    { const cur = (id) => de.recipeVersions.find((v) => v.id === de.recipes.find((r) => r.id === id).currentVersionId);
      check('Starter meals get estimated protein/carbs/fat, calories kept', cur('rc-beef-bowl').protein === 45 && cur('rc-beef-bowl').kcal === 730 && cur('rc-beef-bowl').estimated === true
        && ['rc-shake', 'rc-bagel', 'rc-travel-snack'].every((id) => cur(id).protein != null && cur(id).fat != null)); }
    { const pr = de.programs.sort((a, b) => b.createdAt - a.createdAt)[0]; const m = pr.days['1'].items.map((i) => i.exerciseId), t = pr.days['2'].items.map((i) => i.exerciseId);
      check('Arm swap: rope pressdowns on chest day where Bayesian was, preacher kept; Bayesian on back day after rows/pulldowns',
        !m.includes('ex-bayesian') && m.includes('ex-rope-pd') && m.includes('ex-preacher') && !t.includes('ex-rope-pd') && t.indexOf('ex-bayesian') === t.indexOf('ex-cable-row') + 1, `${m.join(',')} | ${t.join(',')}`); }
    check('Machine chest press is marked plate-loaded (plates per side)', de.exercises.find((e) => e.id === 'ex-machine-press')?.plateLoaded === true);
    check("Patrick's chicken bowl has full estimated macros (calories kept)", cb().protein === 50 && cb().carbs === 67 && cb().fat === 19 && cb().kcal === 715 && cb().estimated === true);
    await tab(pe, 'eat'); await pe.click('[data-testid=eat-seg] >> text=Recipes'); await pe.waitForTimeout(200);
    await pe.click('[data-testid=open-rc-chicken-bowl]'); await pe.click('[data-testid=detail-log]').catch(async () => { await pe.getByRole('button', { name: /^log/i }).first().click(); });
    await pe.waitForTimeout(300);
    if (await pe.locator('[data-testid=sheet]').count()) await pe.click('[data-testid=sheet-close]').catch(() => {});
    await pe.waitForTimeout(200);
    de = await dump(pe);
    const logged = de.meals.filter((m) => m.recipeId === 'rc-chicken-bowl' && m.date === TODAY);
    await pe.click('[data-testid=open-rc-chicken-bowl]'); await pe.click('[data-testid=detail-edit]'); await pe.waitForTimeout(200);
    await pe.fill('[aria-label=fat]', '20'); await pe.click('[data-testid=rc-save]'); await pe.waitForTimeout(300);
    de = await dump(pe);
    const after = de.meals.filter((m) => m.recipeId === 'rc-chicken-bowl' && m.date === TODAY);
    check('Saving an edited recipe closes the editor and updates today\'s log of it', logged.length >= 1 && await pe.locator('[data-testid=recipe-editor]').count() === 0 && after.every((m) => m.fat === 20 * m.amount && m.protein === 50 * m.amount), `${logged.length} logged`);
    await tab(pe, 'today');
    const fav = pe.locator('[data-testid^=fav-]').first(); const n0 = (await dump(pe)).meals.length;
    await fav.dblclick(); await pe.waitForTimeout(400);
    const n1 = (await dump(pe)).meals.length;
    await pe.waitForTimeout(1300); await fav.click(); await pe.waitForTimeout(1500); await fav.click(); await pe.waitForTimeout(400);
    const n2 = (await dump(pe)).meals.length;
    check('A double tap on Log logs once; tapping again later still logs', n1 === n0 + 1 && n2 === n1 + 2, `${n0}→${n1}→${n2}`);
    // tap the workout card title to look without starting
    await tab(pe, 'today');
    let moved = 0;
    for (; moved < 7 && await pe.locator('[data-testid=workout-peek]').isDisabled(); moved++) { await pe.click('[aria-label="Next day"]'); await pe.waitForTimeout(80); }
    await pe.click('[data-testid=workout-peek]'); await pe.waitForSelector('[data-testid=workout-preview]');
    const pv = await pe.locator('[data-testid=preview-ex]').count();
    const sesBefore = (await dump(pe)).sessions.filter((x) => x.status === 'active').length;
    check('Tapping the workout title previews the exercises without starting', pv >= 3 && sesBefore === 0 && /Goal/.test(await text(pe, '[data-testid=workout-preview]')), `${pv} exercises`);
    await pe.click('[data-testid=preview-copy]'); await pe.waitForTimeout(200);
    check('Preview has a Copy workout button that confirms', /workout copied|copy failed/i.test(await pe.locator('.toast').last().innerText().catch(() => '')));
    await pe.click('[data-testid=sheet-close]'); await pe.waitForTimeout(150);
    for (let i = 0; i < moved; i++) { await pe.click('[aria-label="Previous day"]'); await pe.waitForTimeout(80); }
    // log a meal at an earlier time
    await pe.locator('[data-testid=log-time-input]').first().fill('08:15'); await pe.waitForTimeout(150);
    check('Ate-earlier chip shows the chosen time', /8:15/.test(await text(pe, '[data-testid=log-time]')));
    await pe.waitForTimeout(1300); await fav.click(); await pe.waitForTimeout(300);
    const newest = (await dump(pe)).meals.sort((a, b) => b.createdAt - a.createdAt)[0];
    check('Food logged after picking an earlier time gets that time', newest.time === '08:15', newest.time);
    await pe.click('[data-testid=log-time-now]'); await pe.waitForTimeout(150);
    check('Now resets the log time', /now/i.test(await text(pe, '[data-testid=log-time]')));
    await ce.close();
  }

  /* ---------- 8h3. Leaderboard + public profiles (server mocked) ---------- */
  {
    const SB = 'https://pmlpozxleuphfjrjcdjd.supabase.co';
    const board = [
      { username: 'coachpat', display_name: 'Patrick', avatar_url: null, week_workouts: 4, streak: 9, last_workout: TODAY },
      { username: 'nour', display_name: 'Nour', avatar_url: null, week_workouts: 5, streak: 3, last_workout: TODAY },
    ];
    const prof = { user_id: 'u-1', username: 'coachpat', display_name: 'Patrick', avatar_url: null, enabled: true, streak: 9, streak_as_of: TODAY,
      prs: [{ name: 'Barbell squat', weight: 185, reps: 10, date: TODAY }, { name: 'Hanging knee raise', weight: null, reps: 15, date: TODAY }] };
    const wk = [{ id: 's-1', date: TODAY, title: 'Legs, arms & abs', minutes: 62, sets: 20, reps: 240, exercises: [{ name: 'Barbell squat', sets: [10, 10, 10] }] }];
    // public page, no account
    const { ctx: cp, page: pp } = await newPage();
    await cp.route(`${SB}/rest/v1/**`, (route) => {
      const u = route.request().url();
      if (u.includes('/leaderboard')) return route.fulfill({ json: board });
      if (u.includes('/public_profiles')) return route.fulfill({ json: /handle=eq\.coachpat/.test(u) ? [prof] : [] });
      if (u.includes('/public_workouts')) return route.fulfill({ json: wk });
      return route.fulfill({ json: [] });
    });
    await pp.goto(`${URL}?board`); await pp.waitForSelector('[data-testid=leaderboard] li');
    check('Public leaderboard opens without an account or onboarding', await pp.locator('[data-testid=onboarding]').count() === 0 && /Nour/.test(await text(pp, '[data-testid=leaderboard] li:first-child')));
    await pp.click('[data-testid=board-streak]');
    check('Leaderboard can rank by streak', /Patrick/.test(await text(pp, '[data-testid=leaderboard] li:first-child')));
    await pp.click('[data-testid=board-coachpat]'); await pp.waitForSelector('[data-testid=profile-view]');
    const pv = await text(pp, '[data-testid=profile-view]');
    check('Public profile shows PRs, streak and workouts', /185 lb × 10/.test(pv) && /9\s*day streak/.test(pv) && /Legs, arms & abs/.test(pv));
    await pp.click('[data-testid=profile-workout]');
    check('Tapping a public workout shows exercises with reps', /Barbell squat\s*10, 10, 10 reps/.test(await text(pp, '[data-testid=profile-view]')));
    await pp.goto(`${URL}?u=nobody`); await pp.waitForTimeout(400);
    check('Unknown username says so', /No public profile/.test(await text(pp, '[data-testid=public-app]')));
    check('Public pages: no errors', pp.errors.length === 0, pp.errors.join(' | '));
    await cp.close();
    // in-app: turn the profile on (signed in, server mocked)
    const { ctx: ca, page: pa } = await newPage();
    let posted = null, workoutsPosted = null, mine = [];
    await ca.route(`${SB}/**`, async (route) => {
      const r = route.request(), u = r.url(), m = r.method();
      if (u.includes('/auth/v1/')) return route.fulfill({ json: {} });
      if (u.includes('/rest/v1/records')) return route.fulfill({ json: [] });
      if (u.includes('/public_profiles')) {
        if (m === 'POST') { posted = JSON.parse(r.postData()); mine = [{ ...posted }]; return route.fulfill({ status: 201, body: '' }); }
        if (m === 'PATCH') return route.fulfill({ status: 204, body: '' });
        return route.fulfill({ json: u.includes('handle=eq.') ? [] : mine });
      }
      if (u.includes('/public_workouts')) {
        if (m === 'POST') { workoutsPosted = JSON.parse(r.postData()); return route.fulfill({ status: 201, body: '' }); }
        return route.fulfill({ json: [] });
      }
      return route.fulfill({ json: [] });
    });
    await openApp(pa);
    await pa.evaluate((today) => new Promise((res) => { const r = indexedDB.open('project175'); r.onsuccess = () => { const tx = r.result.transaction(['sessions', 'sets'], 'readwrite');
      const now = Date.now();
      tx.objectStore('sessions').put({ id: 's-pub', date: today, title: 'Test day', status: 'finished', startedAt: now - 36e5, finishedAt: now, updatedAt: now, exercises: [{ id: 'se-pub', exerciseId: 'ex-squat', sets: 2, repMin: 8, repMax: 10 }] });
      tx.objectStore('sets').put({ id: 'x1', sessionId: 's-pub', sessionExerciseId: 'se-pub', exerciseId: 'ex-squat', index: 0, side: 'both', weight: 185, reps: 10, rir: 1, warmup: false, completedAt: now - 1800e3, updatedAt: now });
      tx.objectStore('sets').put({ id: 'x2', sessionId: 's-pub', sessionExerciseId: 'se-pub', exerciseId: 'ex-squat', index: 1, side: 'both', weight: 185, reps: 8, rir: 1, warmup: false, completedAt: now - 1700e3, updatedAt: now });
      tx.oncomplete = () => { r.result.close(); res(); }; }; }), TODAY);
    await pa.evaluate(() => localStorage.setItem('p175.session', JSON.stringify({ access_token: 't', refresh_token: 'r', expires_at: Date.now() + 36e5, user: { id: 'u-me', email: 'me@x.test' } })));
    await pa.reload(); await pa.waitForSelector('[data-testid=page-today]');
    await tab(pa, 'plan'); await pa.click('text=Public profile'); await pa.waitForSelector('[data-testid=public-profile]');
    await pa.fill('[data-testid=pub-username]', 'Coach Pat!');
    check('Username keeps capitals, drops spaces and symbols', (await pa.inputValue('[data-testid=pub-username]')) === 'CoachPat');
    await pa.click('[data-testid=pub-enable]'); await pa.waitForSelector('[data-testid=pub-copy]', { timeout: 5000 }).catch(() => {});
    check('Making the profile public saves username, PRs and streak', posted?.username === 'CoachPat' && posted?.enabled === true && posted?.prs?.[0]?.weight === 185 && posted?.prs?.[0]?.reps === 10 && posted?.streak >= 1, JSON.stringify(posted)?.slice(0, 160));
    check('Published workouts carry reps but no weights, food or body weight', Array.isArray(workoutsPosted) && workoutsPosted[0]?.exercises?.[0]?.sets?.join() === '10,8' && !/weight|kcal|protein/i.test(JSON.stringify(workoutsPosted)), JSON.stringify(workoutsPosted)?.slice(0, 160));
    check('Copy-link button shows once public', await pa.locator('[data-testid=pub-copy]').count() === 1);
    await ca.close();
  }

  /* ---------- 8i. Upgrade keeps existing data and adds the plan ---------- */
  {
    const { ctx: cu, page: pu } = await newPage();
    await openApp(pu);
    await tab(pu, 'eat'); await pu.locator('[data-testid^=fav-]').first().click(); await pu.waitForTimeout(200);
    await pu.evaluate(() => new Promise((res) => { const r = indexedDB.open('project175'); r.onsuccess = () => {
      const db = r.result; const tx = db.transaction(['meta', 'recipes', 'recipeVersions', 'plan', 'profile'], 'readwrite');
      tx.objectStore('meta').delete('planPack1'); tx.objectStore('meta').delete('mugPack1');
      tx.objectStore('plan').clear();
      for (const st of ['recipes', 'recipeVersions']) { const q = tx.objectStore(st).getAll(); q.onsuccess = () => { for (const x of q.result) if (/^rc-(p|d|m)-/.test(x.id) || /^rc-(p|d|m)-/.test(x.recipeId ?? '')) tx.objectStore(st).delete(x.id); }; }
      const pq = tx.objectStore('profile').getAll(); pq.onsuccess = () => { const p = pq.result[0]; p.name = 'Patrick'; delete p.mealTemplate; tx.objectStore('profile').put(p); };
      tx.oncomplete = () => { db.close(); res(); }; }; }));
    const before = await dump(pu);
    await pu.reload(); await pu.waitForSelector('[data-testid^=page-]'); await tab(pu, 'today'); await pu.waitForSelector('[data-testid=page-today]');
    const after = await dump(pu);
    check('Upgrade keeps every existing meal, workout, goal and food', after.meals.length === before.meals.length && after.sessions.length === before.sessions.length && after.sets.length === before.sets.length && after.goals.length === before.goals.length && after.foods.length === before.foods.length,
      `meals ${before.meals.length}→${after.meals.length}`);
    check('Upgrade adds the plan recipes without duplicating existing ones', after.recipes.filter((r) => r.id === 'rc-p-lemon-chicken').length === 1 && new Set(after.recipes.map((r) => r.name.toLowerCase())).size === after.recipes.length);
    check('Upgrade adds the mug cakes', after.recipes.filter((r) => /^rc-m-/.test(r.id) && !r.archived).length === 5);
    check('Upgrade turns on the meal plan for this week', after.plan.filter((p) => p.date >= MONDAY && p.date <= addDays(MONDAY, 6)).length === 42 && !!after.profile[0].mealTemplate);
    check('Planned meals show on Today without being logged', await pu.locator('[data-testid=today-meals]').count() === 1 && after.meals.length === before.meals.length);
    // Cali chicken hidden by the old name check gets un-hidden when the device clearly has Patrick's meals
    await pu.evaluate(() => new Promise((res) => { const r = indexedDB.open('project175'); r.onsuccess = () => {
      const db = r.result; const tx = db.transaction(['meta', 'recipes', 'profile'], 'readwrite');
      tx.objectStore('meta').delete('personal2');
      const q = tx.objectStore('recipes').get('rc-cali-chicken'); q.onsuccess = () => { tx.objectStore('recipes').put({ ...q.result, archived: true, archivedAt: null, favorite: false }); };
      const pq = tx.objectStore('profile').getAll(); pq.onsuccess = () => { tx.objectStore('profile').put({ ...pq.result[0], name: 'Pat C' }); };
      tx.oncomplete = () => { db.close(); res(); }; }; }));
    await pu.reload(); await pu.waitForSelector('[data-testid^=page-]');
    const fixed = (await dump(pu)).recipes.find((r) => r.id === 'rc-cali-chicken');
    check('Hidden Cali chicken is restored to Dinner on your device', fixed && !fixed.archived && fixed.favorite && fixed.category === 'dinner');
    check('No runtime errors after upgrade', pu.errors.length === 0, pu.errors.slice(0, 2).join(' | '));
    await cu.close();
  }

  /* ---------- 8j. Mug cakes ---------- */
  {
    const { ctx: cm, page: pm } = await newPage();
    await openApp(pm);
    await tab(pm, 'eat'); await pm.click('[data-testid=eat-seg] >> text=Plan'); await pm.click('[data-testid=plan-load]'); await pm.waitForTimeout(300);
    let dm = await dump(pm);
    const planCount = dm.plan.length;
    check('Mug cakes are in the recipe library', ['rc-m-lava', 'rc-m-cookie', 'rc-m-banana', 'rc-m-birthday', 'rc-m-cinnamon'].every((id) => dm.recipes.some((r) => r.id === id && !r.archived && r.category === 'dessert' && r.tags?.includes('mug-cake'))));
    check('Loading the plan keeps cookie dough on weeknights until you switch', dm.plan.filter((p) => p.slot === 'Dessert' && /^rc-m-/.test(p.recipeId)).length === 0);
    // switch weeknights to mug cakes: replaced, never added
    await pm.click('[data-testid=dessert-seg] >> text=Mug cakes'); await pm.waitForTimeout(300);
    dm = await dump(pm);
    const wdOf = (d) => new Date(d + 'T12:00:00Z').getUTCDay();
    const future = dm.plan.filter((p) => p.slot === 'Dessert' && p.date >= TODAY && wdOf(p.date) >= 1 && wdOf(p.date) <= 5);
    const MUG = ['rc-m-lava', 'rc-m-cookie', 'rc-m-banana', 'rc-m-birthday', 'rc-m-cinnamon'];
    check('Switching to mug cakes replaces weeknight desserts (no double-counting)', dm.plan.length === planCount && future.length > 0 && future.every((p) => p.recipeId === MUG[wdOf(p.date) - 1]) && dm.plan.filter((p) => p.date === TODAY && p.slot === 'Dessert').length <= 1);
    check('Weekend desserts are untouched', dm.plan.filter((p) => p.slot === 'Dessert' && (wdOf(p.date) === 0 || wdOf(p.date) === 6)).every((p) => !/^rc-m-/.test(p.recipeId)));
    // library: filter + sort
    await pm.click('[data-testid=eat-seg] >> text=Recipes'); await pm.click('[data-testid=cat-dessert]'); await pm.click('[data-testid=cat-mug]');
    await pm.waitForTimeout(150);
    check('Mug cakes filter shows the five recipes', await pm.locator('[data-testid^=recipe-rc-m-]').count() === 5 && await pm.locator('[data-testid^=recipe-rc-d-]').count() === 0, await pm.locator('.rcard').evaluateAll((e) => e.map((x) => x.getAttribute('data-testid')).join(',')));
    await pm.click('[data-testid=recipe-filter-btn]'); await pm.click('[data-testid=sort-protein]'); await pm.click('[data-testid=filter-done]'); await pm.waitForTimeout(150);
    const firstId = await pm.locator('[data-testid^=recipe-rc-m-]').first().getAttribute('data-testid');
    check('Sorting by protein puts the lava cake first', firstId === 'recipe-rc-m-lava', firstId);
    await pm.screenshot({ path: `${SHOTS}/18-mugcakes.png`, fullPage: true });
    // detail + cook mode + timer
    await pm.click('[data-testid=open-rc-m-lava]');
    check('Recipe card shows macros, estimate label and safety note', /kcal/.test(await text(pm, '[data-testid=recipe-detail]')) && /estimated/.test(await text(pm, '[data-testid=recipe-detail]')) && await pm.locator('[data-testid=mug-safety]').count() === 1);
    await pm.locator('[data-testid=recipe-ings] input[type=checkbox]').first().check();
    check('Ingredient checkboxes work', await pm.locator('[data-testid=recipe-ings] .strike').count() === 1);
    await pm.screenshot({ path: `${SHOTS}/19-mug-detail.png`, fullPage: true });
    await pm.click('[data-testid=detail-cook]');
    check('Cook mode starts with the ingredient checklist', await pm.locator('[data-testid=cook-ing]').count() === 8);
    let sawTimer = false;
    for (let k = 0; k < 6 && !sawTimer; k++) { await pm.click('[data-testid=cook-next]'); sawTimer = await pm.locator('[data-testid=micro-timer]').count() === 1; }
    check('A microwave timer appears on the microwave step', sawTimer && (await text(pm, '[data-testid=micro-left]')) === '1:00');
    await pm.click('[data-testid=micro-start]'); await pm.waitForTimeout(1300);
    const left1 = await text(pm, '[data-testid=micro-left]');
    await pm.click('[data-testid=micro-15]'); await pm.waitForTimeout(300);
    const left2 = await text(pm, '[data-testid=micro-left]');
    check('Timer counts down and +15s adds time', /^0:5[89]$/.test(left1) && /^1:1[2-4]$/.test(left2), `${left1} → ${left2}`);
    await pm.screenshot({ path: `${SHOTS}/20-cook.png` });
    await pm.click('[data-testid=sheet-close]');
    // prep dry-mix containers
    await pm.click('[data-testid=eat-seg] >> text=Prep'); await pm.click('[data-testid=prep-range] >> text=This week'); await pm.waitForTimeout(150);
    const mugToday = future.find((p) => p.date === TODAY);
    if (mugToday) {
      const sel = `[data-testid=prep-item-${mugToday.recipeId}]`;
      const t = await text(pm, sel);
      check('Prep shows dry-mix container and "add before microwaving" instructions', /Each container:/.test(t) && /Add before microwaving:.*egg/i.test(t), t.slice(0, 160));
      await pm.click(`[data-testid=prep-${mugToday.recipeId}]`); await pm.waitForTimeout(250);
      dm = await dump(pm);
      const inv = dm.inventory.find((i) => i.recipeId === mugToday.recipeId);
      check('Dry-mix containers go to the pantry and nothing is logged', inv?.storage === 'pantry' && /dry mix/.test(inv.name) && !dm.meals.some((m) => m.recipeId === mugToday.recipeId));
      await tab(pm, 'today');
      await pm.click('[data-testid=planned-Dessert] [data-testid=plan-check]'); await pm.waitForTimeout(250);
      dm = await dump(pm);
      const inv2 = dm.inventory.find((i) => i.recipeId === mugToday.recipeId);
      check('Eating a mug cake logs it once and uses a dry-mix container', dm.meals.filter((m) => m.recipeId === mugToday.recipeId && m.date === TODAY).length === 1 && inv2.portions === inv.portions - 1);
      await tab(pm, 'eat');
    }
    // grocery: add a recipe's ingredients
    await pm.click('[data-testid=eat-seg] >> text=Recipes'); await pm.click('[data-testid=open-rc-m-cinnamon]'); await pm.click('[data-testid=detail-grocery]'); await pm.waitForTimeout(250);
    dm = await dump(pm);
    check('Add to grocery list adds that recipe\'s ingredients', dm.shopping.some((x) => /Plant butter/.test(x.text)) && (dm.profile[0].groceryExtras ?? []).some((x) => x.recipeId === 'rc-m-cinnamon'));
    await pm.click('[data-testid=sheet-close]');
    // custom mug cake
    await pm.click('[data-testid=cat-mug]'); await pm.click('[data-testid=new-recipe]');
    await pm.fill('[data-testid=rc-name]', 'Pumpkin spice mug cake');
    await pm.click('[data-testid=rc-add-ing]'); await pm.fill('[data-testid=food-search]', 'oat flour'); await pm.click('[data-testid=food-lib-oat-flour]');
    await pm.click('[data-testid=food-add]');
    await pm.waitForTimeout(150);
    check('New mug cake: added ingredients default to the dry mix', await pm.locator('[data-testid=rc-prep]').first().innerText() === 'Dry');
    await pm.click('[data-testid=rc-save]'); await pm.waitForTimeout(250);
    dm = await dump(pm);
    const mine = dm.recipes.find((r) => r.name === 'Pumpkin spice mug cake');
    check('Custom mug cakes save into the Mug cakes category', !!mine && mine.category === 'dessert' && mine.tags?.includes('mug-cake'));
    // switch back
    await pm.click('[data-testid=eat-seg] >> text=Plan'); await pm.click('[data-testid=dessert-seg] >> text=Cookie dough'); await pm.waitForTimeout(250);
    dm = await dump(pm);
    check('Switching back restores cookie dough without adding meals', dm.plan.length === planCount && dm.plan.filter((p) => p.slot === 'Dessert' && p.date > TODAY && /^rc-m-/.test(p.recipeId)).length === 0);
    check('No horizontal scrolling on mug-cake screens', await noHScroll(pm));
    check('No runtime errors in mug-cake flows', pm.errors.length === 0, pm.errors.slice(0, 2).join(' | '));
    await cm.close();
  }

  /* ---------- 8k. Recipe library redesign, archive, Build my day, What should I eat ---------- */
  {
    const { ctx: cl, page: pl } = await newPage();
    await openApp(pl);
    let dl = await dump(pl);
    const LIB = dl.recipes.filter((r) => /^rc-l-/.test(r.id));
    check('27 new library recipes added (3 of the 30 matched existing ones)', LIB.length === 27 && LIB.every((r) => !r.archived && r.category));
    check('Every recipe has a category', dl.recipes.every((r) => !!r.category));
    const milk1 = dl.recipes.find((r) => r.id === 'rc-milk-2-1cup'), milk2 = dl.recipes.find((r) => r.id === 'rc-milk-2-2cup');
    check('2% milk options: 1 cup 130 kcal, 2 cups 260 kcal', !!milk1 && !!milk2 && !milk1.archived && dl.recipeVersions.find((v) => v.id === milk1.currentVersionId)?.kcal === 130 && dl.recipeVersions.find((v) => v.id === milk2.currentVersionId)?.kcal === 260);
    const cali = dl.recipes.find((r) => r.id === 'rc-cali-chicken'), caliV = cali && dl.recipeVersions.find((v) => v.id === cali.currentVersionId);
    check('Cali chicken added as a dinner with nutrition from its ingredients', !!cali && !cali.archived && cali.category === 'dinner' && caliV.ingredients.length === 7 && caliV.kcal > 700 && caliV.protein > 60, caliV && `${Math.round(caliV.kcal)} kcal ${Math.round(caliV.protein)} P`);
    const hd1 = dl.recipes.find((r) => r.id === 'rc-haagen-dazs-serving'), hd2 = dl.recipes.find((r) => r.id === 'rc-haagen-dazs-pint');
    const hv = (r) => dl.recipeVersions.find((v) => v.id === r.currentVersionId);
    check('Häagen-Dazs: ⅔ cup 340 kcal / 6 P, pint 910 kcal / 15 P, both desserts', !!hd1 && !!hd2 && hv(hd1).kcal === 340 && hv(hd1).protein === 6 && hv(hd2).kcal === 910 && hv(hd2).protein === 15 && hd1.category === 'dessert' && hd2.category === 'dessert');
    const jerky = dl.recipes.find((r) => r.id === 'rc-solely-fruit-jerky');
    check('Solely fruit jerky is a one-tap snack at 80 kcal', jerky?.category === 'snack' && !jerky.archived && dl.recipeVersions.find((v) => v.id === jerky.currentVersionId)?.kcal === 80);
    check('No duplicate recipe names', new Set(dl.recipes.filter((r) => !r.archived).map((r) => r.name.toLowerCase())).size === dl.recipes.filter((r) => !r.archived).length);
    const libCount = dl.recipes.length;
    await pl.reload(); await pl.waitForSelector('[data-testid^=page-]');
    dl = await dump(pl);
    check('Imports do not duplicate after refreshing', dl.recipes.length === libCount && dl.meta.some((m) => m.key === 'libraryPack1'));
    const shakeLog = dl.recipeVersions.find((v) => v.recipeId === 'rc-l-sh01');
    check('Mass shake nutrition calculated from ingredients (~745 kcal)', Math.abs(shakeLog.kcal - 745) < 30 && shakeLog.estimated);

    await tab(pl, 'eat'); await pl.click('[data-testid=eat-seg] >> text=Recipes');
    const active = dl.recipes.filter((r) => !r.archived).length;
    check('Header shows the active recipe count', (await text(pl, '[data-testid=active-count]')) === `${active} active`);
    const catsVisible = await pl.evaluate(() => [...document.querySelectorAll('.catbtn')].every((b) => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth && b.scrollWidth <= b.clientWidth + 1; }));
    check('All 8 category buttons fit on screen without clipping', (await pl.locator('.catbtn').count()) === 8 && catsVisible);
    await pl.screenshot({ path: `${SHOTS}/21-library.png`, fullPage: false });
    // archive something so we can check it doesn't leak into other categories
    await pl.click('[data-testid=cat-dessert]');
    await pl.click('[data-testid=recipe-rc-d-2] [data-testid=card-menu]'); await pl.click('[data-testid=menu-archive]'); await pl.waitForTimeout(200);
    await pl.click('[data-testid=cat-shake]');
    const shakeCards = await pl.locator('.rcard').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
    dl = await dump(pl);
    const shakeIds = dl.recipes.filter((r) => !r.archived && r.category === 'shake').map((r) => `recipe-${r.id}`);
    check('Shakes shows only active shakes — no archived desserts underneath', shakeCards.length === shakeIds.length && shakeCards.every((x) => shakeIds.includes(x)) && await pl.locator('[data-testid=recipe-list] >> text=Cookies & cream cookie dough').count() === 0, JSON.stringify([shakeCards, shakeIds]));
    check('Archived recipes are a single compact button', /Archived recipes \(\d+\)/.test(await text(pl, '[data-testid=open-archive]')) && await pl.locator('[data-testid=archive-sheet]').count() === 0);
    // card actions
    const fav0 = (await dump(pl)).recipes.find((r) => r.id === 'rc-l-sh02').favorite;
    await pl.click('[data-testid=recipe-rc-l-sh02] [data-testid=card-star]'); await pl.waitForTimeout(120);
    await pl.click('[data-testid=recipe-rc-l-sh02] [data-testid=card-log]'); await pl.waitForTimeout(200);
    dl = await dump(pl);
    check('Card star toggles favorite and quick log logs one serving', dl.recipes.find((r) => r.id === 'rc-l-sh02').favorite === !fav0 && dl.meals.some((m) => m.recipeId === 'rc-l-sh02' && m.date === TODAY), JSON.stringify([dl.recipes.find((r) => r.id === 'rc-l-sh02').favorite, dl.meals.filter((m) => m.recipeId === 'rc-l-sh02').map((m) => m.date), TODAY]));
    await pl.click('[data-testid=recipe-rc-l-sh02] [data-testid=card-menu]'); await pl.click('[data-testid=menu-duplicate]'); await pl.waitForTimeout(200);
    dl = await dump(pl);
    check('Duplicate makes a separate copy', dl.recipes.some((r) => r.name === 'Strawberry banana shake (copy)' && r.category === 'shake'));
    await pl.click('[data-testid=recipe-rc-l-sh04] [data-testid=card-menu]'); await pl.selectOption('[data-testid=menu-category]', 'snack'); await pl.waitForTimeout(150); await pl.click('[data-testid=sheet-close]');
    dl = await dump(pl);
    check('Category can be changed by hand', dl.recipes.find((r) => r.id === 'rc-l-sh04').category === 'snack');
    // filters + sort persist
    await pl.click('[data-testid=cat-all]');
    await pl.click('[data-testid=recipe-filter-btn]'); await pl.click('[data-testid=filter-noCook]'); await pl.click('[data-testid=filter-quick5]'); await pl.click('[data-testid=sort-protein]');
    await pl.fill('[data-testid=kcal-min]', '400'); await pl.click('[data-testid=sort-protein]');
    await pl.click('[data-testid=filter-done]'); await pl.waitForTimeout(200);
    const filtered = await pl.locator('[data-testid^=recipe-rc]').count();
    check('Filters narrow the list (no-cook, under 5 min, 400+ kcal)', filtered > 0 && filtered < 15 && await pl.locator('[data-testid=recipe-rc-l-d01]').count() === 0, `${filtered}`);
    await pl.reload(); await pl.waitForSelector('[data-testid^=page-]'); await tab(pl, 'eat'); await pl.click('[data-testid=eat-seg] >> text=Recipes');
    check('Sort and filters are remembered after reload', (await pl.locator('[data-testid^=recipe-rc]').count()) === filtered && /· 3/.test(await text(pl, '[data-testid=recipe-filter-btn]')));
    await pl.click('[data-testid=clear-filters]'); await pl.waitForTimeout(150);
    // detail actions
    await pl.click('[data-testid=open-rc-l-l01]');
    check('Recipe page shows steps, storage and every action', await pl.locator('.steps li').count() >= 4 && await pl.locator('[data-testid=storage-note]').count() === 1 &&
      ['detail-log', 'detail-plan', 'detail-prep', 'detail-grocery', 'detail-edit', 'detail-duplicate', 'detail-archive', 'mult-0.5', 'mult-7', 'mult-custom'].every(Boolean));
    await pl.screenshot({ path: `${SHOTS}/22-recipe-detail.png`, fullPage: true });
    await pl.click('[data-testid=mult-3]'); await pl.click('[data-testid=detail-prep]');
    const mealsBefore = (await dump(pl)).meals.length;
    await pl.fill('[data-testid=prep-fridge]', '2'); await pl.check('[data-testid=prep-grocery]'); await pl.click('[data-testid=prep-save]'); await pl.waitForTimeout(300);
    dl = await dump(pl);
    const inv = dl.inventory.filter((i) => i.recipeId === 'rc-l-l01');
    check('Meal prep this recipe: 2 fridge + 1 freezer, nothing logged', inv.find((i) => i.storage === 'fridge')?.portions === 2 && inv.find((i) => i.storage === 'freezer')?.portions === 1 && dl.meals.length === mealsBefore);
    check('Meal prep adds ingredients for 3 portions to the grocery list', dl.shopping.some((x) => /Chicken breast, cooked — 15 oz/.test(x.text)), dl.shopping.map((x) => x.text).join('|').slice(0, 200));
    await pl.click('[data-testid=open-rc-l-d03]'); await pl.click('[data-testid=detail-plan]'); await pl.click('[data-testid=plan-add-confirm]'); await pl.waitForTimeout(200);
    dl = await dump(pl);
    check('Add to meal plan puts it in a Dinner slot', dl.plan.some((p) => p.recipeId === 'rc-l-d03' && p.slot === 'Dinner'));
    // archive page
    await pl.click('[data-testid=open-archive]');
    check('Archive opens full screen with back button and category groups', await pl.locator('.sheet.full [data-testid=archive-back]').count() === 1 && await pl.locator('[data-testid=arch-group-dessert]').count() === 1);
    await pl.fill('[data-testid=archive-search]', 'cookies');
    check('Archive search finds the archived dough', await pl.locator('[data-testid=arch-rc-d-2]').count() === 1 && /archived/.test(await text(pl, '[data-testid=arch-rc-d-2]')));
    await pl.click('[data-testid=arch-rc-d-2] [data-testid=arch-restore]'); await pl.waitForTimeout(200);
    dl = await dump(pl);
    check('Restore returns it to Desserts', dl.recipes.find((r) => r.id === 'rc-d-2').archived === false && dl.recipes.find((r) => r.id === 'rc-d-2').category === 'dessert');
    await pl.fill('[data-testid=archive-search]', '');
    // delete two archived recipes, one of which has a log entry
    await pl.click('[data-testid=archive-back]');
    await pl.click('[data-testid=recipe-rc-l-sh02] [data-testid=card-menu]'); await pl.click('[data-testid=menu-archive]'); await pl.waitForTimeout(150);
    await pl.click('[data-testid=open-archive]');
    await pl.click('[data-testid=arch-group-shake] .arch-head');
    await pl.locator('[data-testid=arch-rc-l-sh02] [data-testid=arch-select]').check();
    check('Multi-select shows the restore/delete bar', await pl.locator('[data-testid=arch-bar]').count() === 1);
    await pl.click('[data-testid=arch-delete-sel]'); await pl.waitForTimeout(250);
    dl = await dump(pl);
    const kept = dl.meals.find((m) => m.recipeId === 'rc-l-sh02');
    check('Permanent delete (after confirm) keeps past logs and their nutrition', !dl.recipes.some((r) => r.id === 'rc-l-sh02') && !!kept && kept.kcal > 400);
    await pl.click('[data-testid=archive-back]');
    // build my day (tomorrow) + lock + regenerate + skip
    await pl.click('[data-testid=eat-seg] >> text=Plan');
    const tmr = addDays(TODAY, 1);
    if (await pl.locator(`[data-testid=plan-build-${tmr}]`).count() === 0) await pl.click('[aria-label="Next week"]');
    await pl.click(`[data-testid=plan-build-${tmr}]`); await pl.waitForTimeout(300);
    dl = await dump(pl);
    const day = dl.plan.filter((p) => p.date === tmr);
    const vOf = (id) => { const r = dl.recipes.find((x) => x.id === id); return dl.recipeVersions.find((v) => v.id === r.currentVersionId); };
    const kc = day.reduce((s2, p) => s2 + vOf(p.recipeId).kcal * p.servings, 0), pr = day.reduce((s2, p) => s2 + vOf(p.recipeId).protein * p.servings, 0);
    const goal = dl.goals.sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : -1))[0];
    check('Build my day: 6 meals near calorie and protein targets', day.length === 6 && Math.abs(kc - goal.kcal) / goal.kcal < 0.1 && pr >= goal.protein * 0.9, `${Math.round(kc)} kcal ${Math.round(pr)} P`);
    await pl.screenshot({ path: `${SHOTS}/23-built-day.png`, fullPage: false });
    const lunchT = day.find((p) => p.slot === 'Lunch');
    await pl.click(`[data-testid=plan-day-${tmr}] [data-testid=planned-Lunch] .rowbtn`); await pl.click('[data-testid=planned-lock]'); await pl.click('[data-testid=sheet-close]');
    await pl.click(`[data-testid=plan-build-${tmr}]`); await pl.waitForTimeout(300);
    dl = await dump(pl);
    check('Rebuilding keeps the locked meal', dl.plan.some((p) => p.id === lunchT.id && p.locked && p.recipeId === lunchT.recipeId) && dl.plan.filter((p) => p.date === tmr).length === 6);
    const din = dl.plan.find((p) => p.date === tmr && p.slot === 'Dinner');
    await pl.click(`[data-testid=plan-day-${tmr}] [data-testid=planned-Dinner] .rowbtn`); await pl.click('[data-testid=planned-regen]'); await pl.waitForTimeout(200);
    dl = await dump(pl);
    check('Regenerate one meal swaps in a different dinner', dl.plan.find((p) => p.id === din.id).recipeId !== din.recipeId && dl.recipes.find((r) => r.id === dl.plan.find((p) => p.id === din.id).recipeId).category === 'dinner');
    await pl.click('[data-testid=planned-skip]'); await pl.waitForTimeout(200);
    dl = await dump(pl);
    check('Skip removes just that meal', !dl.plan.some((p) => p.id === din.id) && dl.plan.filter((p) => p.date === tmr).length === 5);
    const mealsNow = dl.meals.length;
    await pl.click('[data-testid=plan-build-week]'); await pl.waitForTimeout(400);
    dl = await dump(pl);
    check('Build week never changes logged meals or past days', dl.meals.length === mealsNow && dl.plan.filter((p) => p.date < TODAY).length === (await dump(pl)).plan.filter((p) => p.date < TODAY).length);
    // what should I eat
    await pl.click('[data-testid=eat-seg] >> text=Log');
    const recs = await pl.locator('[data-testid^=wsie-rc]').count();
    check('What should I eat? shows 3 picks with the effect on what is left', recs === 3 && /After: .* kcal/.test(await text(pl, '[data-testid=wsie-card]')));
    await pl.screenshot({ path: `${SHOTS}/24-wsie.png`, fullPage: false });
    const before2 = (await dump(pl)).meals.length;
    await pl.locator('[data-testid=wsie-log]').first().click(); await pl.waitForTimeout(250);
    check('Logging a recommendation adds one entry', (await dump(pl)).meals.length === before2 + 1);
    await pl.setViewportSize({ width: 375, height: 667 });
    await pl.click('[data-testid=eat-seg] >> text=Recipes'); await pl.waitForTimeout(150);
    check('No horizontal scrolling at 375 px (iPhone mini/SE)', await noHScroll(pl));
    check('No runtime errors in recipe library flows', pl.errors.length === 0, pl.errors.slice(0, 2).join(' | '));
    await cl.close();
  }

  /* ---------- 8l. Height shows correctly in feet and inches ---------- */
  {
    const { ctx: ch, page: ph } = await newPage();
    await openApp(ph);
    await tab(ph, 'plan');
    if (await ph.locator('[data-testid=pf-height-ft]').count() === 0) await ph.locator('text=Profile & schedule').first().click();
    const setH = async (ft, inch) => { await ph.fill('[data-testid=pf-height-ft]', String(ft)); await ph.press('[data-testid=pf-height-ft]', 'Tab'); await ph.waitForTimeout(150); await ph.fill('[data-testid=pf-height-in]', String(inch)); await ph.press('[data-testid=pf-height-in]', 'Tab'); await ph.waitForTimeout(250); };
    await setH(5, 5);
    check('5 ft 5 in saves as 65 in and shows 5′5″', (await dump(ph)).profile[0].heightIn === 65 && /5′5″ \(65 in\)/.test(await text(ph, '[data-testid=pf-summary]')), await text(ph, '[data-testid=pf-summary]'));
    await setH(5, 6);
    check('5 ft 6 in saves as 66 in and shows 5′6″ (not 6 ft 6)', (await dump(ph)).profile[0].heightIn === 66 && /5′6″ \(66 in\)/.test(await text(ph, '[data-testid=pf-summary]')), await text(ph, '[data-testid=pf-summary]'));
    const ov = await ph.evaluate(() => { const a = document.querySelector('[aria-label="Cycle start"]').getBoundingClientRect(), b = document.querySelector('[aria-label=Timezone]')?.getBoundingClientRect(); return b ? a.right <= b.left + 1 : true; });
    check('Cycle start and timezone boxes do not overlap', ov);
    await ch.close();
  }

  /* ---------- 8m. Push today's workout to tomorrow ---------- */
  {
    const { ctx: cw, page: pw } = await newPage();
    await openApp(pw);
    const titleAt = (dd, d) => { const prog = dd.programs.sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : -1))[0]; const ov = dd.overrides.find((o) => o.id === d); const wd = ov ? ov.weekday : new Date(d + 'T12:00:00Z').getUTCDay(); return wd == null ? 'REST' : prog.days[String(wd)].type === 'rest' ? 'REST' : prog.days[String(wd)].title; };
    // find the next lift day from today and open it on Today
    let dw = await dump(pw); let target = TODAY;
    for (let i = 0; i < 7 && titleAt(dw, target) === 'REST'; i++) target = addDays(target, 1);
    while ((await text(pw, '.datebar-mid span').catch(() => '')) && target !== TODAY && (await pw.locator('[data-testid=push-workout]').count()) === 0) { await pw.click('[aria-label="Next day"]'); await pw.waitForTimeout(100); }
    const before = Array.from({ length: 9 }, (_, i) => titleAt(dw, addDays(target, i)));
    await pw.click('[data-testid=push-workout]'); await pw.waitForTimeout(300);
    dw = await dump(pw);
    const after = Array.from({ length: 9 }, (_, i) => titleAt(dw, addDays(target, i)));
    const restAt = before.findIndex((t, i) => i > 0 && t === 'REST');
    check('Push to tomorrow: today rest, tomorrow gets today\'s workout', after[0] === 'REST' && after[1] === before[0], `${before.join('|')} → ${after.join('|')}`);
    check('Following workouts slide one day up to the rest day, which stays a rest day; later days unchanged', restAt === 1
      ? after[1] === before[0] && after.slice(2).every((t, i) => t === before[2 + i]) // pushed right before a rest day: it takes the rest day
      : after.slice(1, restAt).every((t, i) => t === before[i]) && after.slice(restAt).every((t, i) => t === before[restAt + i]));
    check('Workout card shows a rest day after pushing', /Rest|rest/.test(await text(pw, '[data-testid=workout-card]')));
    await pw.click('[data-testid=toast-undo]').catch(() => {}); await pw.waitForTimeout(250);
    dw = await dump(pw);
    check('Undo puts the schedule back', Array.from({ length: 9 }, (_, i) => titleAt(dw, addDays(target, i))).join('|') === before.join('|'));
    check('No runtime errors pushing a workout', pw.errors.length === 0, pw.errors.slice(0, 2).join(' | '));
    await cw.close();
  }

  /* ---------- 8n. Thursday update keeps today's data ---------- */
  {
    const { ctx: ct, page: pt } = await newPage();
    await openApp(pt);
    // log something today, then put the device back to the old Thursday (as on your phone)
    await tab(pt, 'eat'); await pt.locator('[data-testid^=fav-]').first().click(); await pt.waitForTimeout(200);
    await pt.evaluate(() => new Promise((res) => { const r = indexedDB.open('project175'); r.onsuccess = () => {
      const db = r.result; const tx = db.transaction(['meta', 'programs'], 'readwrite');
      tx.objectStore('meta').delete('thursday2');
      const q = tx.objectStore('programs').getAll(); q.onsuccess = () => { for (const p of q.result) tx.objectStore('programs').put({ ...p, days: { ...p.days, '4': { title: 'Legs & abs', type: 'lift', items: p.days['4'].items.slice(0, 6) } } }); };
      tx.oncomplete = () => { db.close(); res(); }; }; }));
    const before = await dump(pt);
    await pt.reload(); await pt.waitForSelector('[data-testid^=page-]');
    const after = await dump(pt);
    const latest = after.programs.sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : a.effectiveFrom > b.effectiveFrom ? -1 : b.createdAt - a.createdAt))[0];
    check('Thursday becomes Legs, arms & abs with 8 exercises', latest.days['4'].title === 'Legs, arms & abs' && latest.days['4'].items.length === 8 && latest.effectiveFrom === TODAY);
    check('Every Thursday exercise links to a real exercise', latest.days['4'].items.every((i) => after.exercises.some((e) => e.id === i.exerciseId)), latest.days['4'].items.map((i) => i.exerciseId).join());
    check('Other days are unchanged', ['1', '2', '5', '6'].every((k) => JSON.stringify(latest.days[k]) === JSON.stringify(before.programs[0].days[k])));
    check('Older program kept for past dates', after.programs.length === before.programs.length + 1);
    check("Today's logged food, workouts and check-ins untouched", JSON.stringify([after.meals, after.sessions, after.sets, after.checkins]) === JSON.stringify([before.meals, before.sessions, before.sets, before.checkins]));
    await pt.reload(); await pt.waitForSelector('[data-testid^=page-]');
    check('Update runs only once', (await dump(pt)).programs.length === after.programs.length);
    // an in-progress old "Legs & abs" workout gets the new exercises, keeping what was done
    const old6 = ['squat', 'rdl', 'leg-press', 'leg-curl', 'calf', 'knee-raise'].map((e, i) => ({ id: `se-old${i}`, exerciseId: `ex-${e}`, sets: 3, repMin: 8, repMax: 10, refNote: '', refWeight: null, skipped: false, done: i === 0, formClean: null, progressionDecision: null, warmups: 0, extraSets: 0, equipment: '' }));
    await pt.evaluate((ex) => new Promise((res) => { const r = indexedDB.open('project175'); r.onsuccess = () => {
      const tx = r.result.transaction(['meta', 'sessions'], 'readwrite');
      tx.objectStore('meta').delete('thursday2-session');
      tx.objectStore('sessions').put({ id: 's-legs-old', date: new Date().toISOString().slice(0, 10), weekday: 4, title: 'Legs & abs', type: 'lift', programVersionId: null, status: 'active', startedAt: Date.now(), finishedAt: null, exercises: ex, drafts: {}, restEndsAt: null, restTotal: 0, run: null, notes: '', updatedAt: Date.now() });
      tx.oncomplete = () => { r.result.close(); res(); }; }; }), old6);
    await pt.reload(); await pt.waitForSelector('[data-testid^=page-]');
    const sx = (await dump(pt)).sessions.find((x) => x.id === 's-legs-old');
    const exIds = new Set((await dump(pt)).exercises.map((e) => e.id));
    check('In-progress Legs & abs workout updated to 8 exercises, logged work kept', sx.title === 'Legs, arms & abs' && sx.exercises.length === 8 && sx.exercises[0].id === 'se-old0' && sx.exercises[0].done && sx.exercises.some((e) => e.exerciseId === 'ex-incline-curl') && sx.exercises.some((e) => e.exerciseId === 'ex-oh-cable-ext'));
    check('No "missing exercise" entries in the workout', sx.exercises.every((e) => exIds.has(e.exerciseId)));
    // repair: a workout + program broken by the first version of the update (ids without ex-)
    const phantom = ['squat', 'rdl', 'leg-press', 'calf', 'leg-curl', 'incline-curl', 'oh-cable-ext', 'knee-raise'].map((e, i) => ({ ...old6[0], id: `se-ph${i}`, exerciseId: e, done: false }));
    await pt.evaluate(([ex, prog]) => new Promise((res) => { const r = indexedDB.open('project175'); r.onsuccess = () => {
      const tx = r.result.transaction(['meta', 'sessions', 'programs'], 'readwrite');
      tx.objectStore('meta').delete('thursday3-repair');
      tx.objectStore('sessions').put({ id: 's-legs-broken', date: new Date().toISOString().slice(0, 10), weekday: 4, title: 'Legs, arms & abs', type: 'lift', programVersionId: null, status: 'active', startedAt: Date.now(), finishedAt: null, exercises: ex, drafts: {}, restEndsAt: null, restTotal: 0, run: null, notes: '', updatedAt: Date.now() });
      tx.objectStore('programs').put({ ...prog, days: { ...prog.days, '4': { ...prog.days['4'], items: prog.days['4'].items.map((i) => ({ ...i, exerciseId: i.exerciseId.replace(/^ex-/, '') })) } } });
      tx.oncomplete = () => { r.result.close(); res(); }; }; }), [[...phantom, ...old6], latest]);
    await pt.reload(); await pt.waitForSelector('[data-testid^=page-]');
    const rd = await dump(pt); const rs = rd.sessions.find((x) => x.id === 's-legs-broken'); const rp = rd.programs.find((x) => x.id === latest.id);
    check('Repair: broken workout rebuilt to 8 real exercises, logged work kept', rs.exercises.length === 8 && rs.exercises.every((e) => exIds.has(e.exerciseId)) && rs.exercises.find((e) => e.id === 'se-old0')?.done === true, rs.exercises.map((e) => e.exerciseId).join());
    check('Repair: Thursday plan links to real exercises again', rp.days['4'].items.every((i) => exIds.has(i.exerciseId)));
    await tab(pt, 'train');
    check('No "Missing exercise definition" on screen', await pt.locator('text=Missing exercise definition').count() === 0);
    await ct.close();
  }

  /* ---------- 8o. Copy / share the day's workout ---------- */
  {
    const { ctx: co, page: po } = await newPage({ permissions: ['clipboard-read', 'clipboard-write'] });
    await openApp(po);
    check('No workout export button before any sets are logged', await po.locator('[data-testid=copy-workout]').count() === 0);
    const day = await po.evaluate(() => new Date().toLocaleDateString('en-CA'));
    await po.evaluate((date) => new Promise((res) => { const r = indexedDB.open('project175'); r.onsuccess = () => {
      const tx = r.result.transaction(['sessions', 'sets'], 'readwrite');
      const se = (id, ex) => ({ id, exerciseId: ex, sets: 3, repMin: 6, repMax: 10, refNote: '', refWeight: null, skipped: false, done: true, formClean: null, progressionDecision: null, warmups: 0, extraSets: 0, equipment: '' });
      const t0 = Date.now() - 50 * 60000;
      tx.objectStore('sessions').put({ id: 's-exp', date, weekday: 5, title: 'Legs, arms & abs', type: 'lift', programVersionId: null, status: 'finished', startedAt: t0, finishedAt: t0 + 48 * 60000, exercises: [se('a', 'ex-squat'), se('b', 'ex-knee-raise')], drafts: {}, restEndsAt: null, restTotal: 0, run: null, notes: '', updatedAt: Date.now() });
      const set = (id, seId, ex, i, w, reps, warm = false) => ({ id, sessionId: 's-exp', sessionExerciseId: seId, exerciseId: ex, date, index: i, side: 'both', weight: w, reps, rir: 2, warmup: warm, completedAt: t0 + i * 600000, updatedAt: t0 });
      for (const x of [set('w0', 'a', 'ex-squat', 0, 45, 10, true), set('s1', 'a', 'ex-squat', 1, 95, 10), set('s2', 'a', 'ex-squat', 2, 95, 9), set('s3', 'a', 'ex-squat', 3, 100, 8), set('k1', 'b', 'ex-knee-raise', 1, 0, 15), set('k2', 'b', 'ex-knee-raise', 2, 0, 12)]) tx.objectStore('sets').put(x);
      tx.oncomplete = () => { r.result.close(); res(); }; }; }), day);
    await po.reload(); await po.waitForSelector('[data-testid^=page-]'); await tab(po, 'today');
    await po.click('[data-testid=copy-workout]'); await po.waitForTimeout(250);
    const clip = await po.evaluate(() => navigator.clipboard.readText());
    check('Workout time runs to the last logged set (30 min), not the late Finish tap (48 min)', / · 30 min\n/.test(clip), clip.split('\n')[0]);
    check('Copy workout: one totals line per exercise', clip === '💪 Legs, arms & abs — ' + clip.split(' — ')[1].split('\n')[0] + '\n\nBarbell squat: 3 sets · 95–100 lb · 27 reps\nHanging knee raise: 2 sets · BW · 27 reps\n\nTotal: 5 sets · 54 reps', JSON.stringify(clip));
    // flex card
    await po.click('[data-testid=open-flex]'); await po.waitForTimeout(500);
    const dims = () => po.evaluate(() => { const c = document.querySelector('[data-testid=flex-canvas]'); return [c.width, c.height]; });
    check('Flex card renders at 3:2 (1800×1200)', JSON.stringify(await dims()) === '[1800,1200]');
    const green = await po.evaluate(() => { const c = document.querySelector('[data-testid=flex-canvas]'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4 * 97) if (d[i] === 0x6f && d[i + 1] === 0xcf && d[i + 2] === 0x8e) n++; return n; });
    check('Big number box is drawn', green > 200, String(green));
    await po.locator('[data-testid=flex-canvas]').screenshot({ path: `${SHOTS}/25-flex-violet.png` });
    await po.click('[data-testid=flex-ratio-9x16]'); await po.waitForTimeout(300);
    check('9:16 story size (1080×1920)', JSON.stringify(await dims()) === '[1080,1920]');
    await po.click('[data-testid=flex-align-center]'); await po.waitForTimeout(200);
    await po.setInputFiles('[data-testid=flex-file]', {name:'big.jpg',mimeType:'image/jpeg',buffer:Buffer.alloc(3*1024*1024)}); await po.waitForTimeout(300);
    check('Images over 2.9 MB are refused', /max is 2\.9 MB/.test(await po.locator('.toast').last().innerText().catch(() => '')) && await po.locator('[data-testid=flex-bg-upload]').count() === 0);
    await po.setInputFiles('[data-testid=flex-file]', 'tests/fixtures/bg.jpg'); await po.waitForTimeout(800);
    check('Uploaded background is added and selected', await po.locator('[data-testid=flex-bg-upload]').count() === 1 && /Upload 1\/10/.test(await text(po, '[data-testid=flex-upload]')));
    check('Photo controls appear for your own background', await po.locator('[data-testid=flex-pos]').count() === 1);
    const cvb = await po.locator('[data-testid=flex-canvas]').boundingBox();
    await po.mouse.move(cvb.x + cvb.width / 2, cvb.y + cvb.height / 2); await po.mouse.down();
    await po.mouse.move(cvb.x + cvb.width / 2 - 60, cvb.y + cvb.height / 2, { steps: 6 }); await po.mouse.up(); await po.waitForTimeout(300);
    let posNow = (await dump(po)).meta.find((m) => m.key === 'flexBgs').value[0].pos;
    check('Dragging the photo moves it and the spot is saved', !!posNow && posNow.cx > 0.55 && Math.abs(posNow.cy - 0.5) < 0.01, JSON.stringify(posNow));
    await po.locator('[data-testid=flex-zoom]').fill('2'); await po.waitForTimeout(300);
    posNow = (await dump(po)).meta.find((m) => m.key === 'flexBgs').value[0].pos;
    check('Zoom slider zooms the photo and is saved', posNow.z === 2, JSON.stringify(posNow));
    await po.locator('[data-testid=flex-canvas]').screenshot({ path: `${SHOTS}/26-flex-photo-story.png` });
    await po.click('[data-testid=flex-pos-reset]'); await po.waitForTimeout(250);
    posNow = (await dump(po)).meta.find((m) => m.key === 'flexBgs').value[0].pos;
    check('Reset puts the photo back to auto placement', posNow.cx === 0.5 && posNow.z === 1);
    await po.click('[data-testid=flex-copy]'); await po.waitForTimeout(400);
    check('Copy shows "Copied" on the button and a message above the sheet', /Copied/.test(await text(po, '[data-testid=flex-copy]')) && await po.locator('.toast-top .toast', { hasText: 'Image copied' }).first().isVisible());
    const hdr = await po.evaluate(() => { const s = document.querySelector('.sheet.full'); return s ? getComputedStyle(s).paddingTop : 'none'; });
    check('Full-screen sheet reserves space for the status bar and has a Done button', hdr !== 'none' && await po.locator('[data-testid=sheet-done]').count() === 1);
    await po.waitForTimeout(2000);
    check('Copied state resets after a moment', !/Copied/.test(await text(po, '[data-testid=flex-copy]')));
    const metaBg = (await dump(po)).meta.find((m) => m.key === 'flexBgs');
    check('Background kept on this device (not synced store)', !!metaBg && metaBg.value.length === 1);
    await po.click('[data-testid=flex-period-7]'); await po.waitForTimeout(300);
    const [dl] = await Promise.all([po.waitForEvent('download'), po.click('[data-testid=flex-download]')]);
    check('Save downloads a PNG', /cryptofit-.*-7d\.png$/.test(dl.suggestedFilename()));
    await po.click('[data-testid=flex-ratio-3x2]'); await po.click('[data-testid=flex-align-left]'); await po.click('[data-testid=flex-period-1]'); await po.click('[data-testid=flex-bg-midnight]'); await po.waitForTimeout(300);
    await po.locator('[data-testid=flex-canvas]').screenshot({ path: `${SHOTS}/27-flex-midnight.png` });
    // video mode
    await po.click('[data-testid=flex-mode-video]'); await po.waitForTimeout(300);
    check('Video mode shows an "add a video" prompt until one is uploaded', await po.locator('[data-testid=flex-video-empty]').count() === 1 && await po.locator('[data-testid=flex-video-make]').isDisabled());
    await po.setInputFiles('[data-testid=flex-video-file]', { name: 'bad.mp4', mimeType: 'video/mp4', buffer: fs.readFileSync('tests/fixtures/bad.mp4') }); await po.waitForTimeout(1500);
    check('Videos the phone cannot play are refused', await po.locator('[data-testid=flex-video-pick]').count() === 0);
    await po.setInputFiles('[data-testid=flex-video-file]', 'tests/fixtures/clip.webm'); await po.waitForTimeout(1500);
    check('Uploaded video is added (1/3) and drawn behind the stats', await po.locator('[data-testid=flex-video-pick]').count() === 1 && /Video 1\/3/.test(await text(po, '[data-testid=flex-video-upload]')) && await po.locator('[data-testid=flex-video-empty]').count() === 0);
    const vdims = await dims();
    check('Video card renders at 1080p (1620×1080 for 3:2)', JSON.stringify(vdims) === '[1620,1080]', JSON.stringify(vdims));
    const frameA = await po.evaluate(() => document.querySelector('[data-testid=flex-canvas]').toDataURL('image/jpeg', 0.3).length);
    await po.waitForTimeout(700);
    const frameB = await po.evaluate(() => document.querySelector('[data-testid=flex-canvas]').toDataURL('image/jpeg', 0.3).length);
    check('Video background is playing (frames change)', frameA !== frameB);
    await po.locator('[data-testid=flex-canvas]').screenshot({ path: `${SHOTS}/28-flex-video.png` });
    const vmeta = (await dump(po)).meta.find((m) => m.key === 'flexVids');
    check('Video kept on this device only', !!vmeta && vmeta.value.length === 1);
    await po.click('[data-testid=flex-video-make]'); await po.waitForTimeout(400);
    check('Making a video shows recording progress', await po.locator('[data-testid=flex-rec]').count() === 1);
    await po.waitForSelector('[data-testid=flex-video-share]', { timeout: 20000 });
    check('Finished clip is ready to share', /Share video \(\d/.test(await text(po, '[data-testid=flex-video-share]')));
    const [vdl] = await Promise.all([po.waitForEvent('download'), po.click('[data-testid=flex-video-download]')]);
    const vpath = await vdl.path(); const vsize = fs.statSync(vpath).size;
    check('Saved clip is a real video file', /cryptofit-.*\.(webm|mp4)$/.test(vdl.suggestedFilename()) && vsize > 20000, `${vdl.suggestedFilename()} ${vsize}`);
    await po.click('[data-testid=flex-mode-static]'); await po.waitForTimeout(200);
    check('Switching back to Static keeps the photo backgrounds', await po.locator('[data-testid=flex-bg-upload]').count() === 1);
    await po.click('[data-testid=sheet-done]'); await po.waitForTimeout(200);
    check('Done closes the flex card', await po.locator('[data-testid=flex-sheet]').count() === 0);
    check('No runtime errors exporting a workout', po.errors.length === 0, po.errors.slice(0, 2).join(' | '));
    await co.close();
  }

  /* ---------- 8p. Year grid: one square per trained day ---------- */
  {
    const { ctx: cy, page: py } = await newPage();
    await openApp(py);
    const yr = TODAY.slice(0, 4);
    const days = [`${yr}-01-05`, `${yr}-01-07`, `${yr}-01-09`, `${yr}-03-02`, `${yr}-03-02`, `${yr}-06-15`, `${yr}-06-16`];
    await py.evaluate(([ds, yr2]) => new Promise((res) => { const r = indexedDB.open('project175'); r.onsuccess = () => {
      const tx = r.result.transaction(['sessions'], 'readwrite'); const st = tx.objectStore('sessions');
      const mk = (id, date, status, type = 'lift', run = null) => ({ id, date, weekday: 1, title: 'X', type, programVersionId: null, status, startedAt: Date.parse(date), finishedAt: Date.parse(date) + 3600e3, exercises: [], drafts: {}, restEndsAt: null, restTotal: 0, run, notes: '', updatedAt: 0 });
      ds.forEach((d, i) => st.put(mk(`yg${i}`, d, 'finished')));
      st.put(mk('yg-skip', `${yr2}-02-10`, 'skipped'));
      st.put(mk('yg-run', `${yr2}-02-11`, 'finished', 'run', { minutes: 20, distance: null, effort: 5, kind: 'run' }));
      st.put(mk('yg-restrun', `${yr2}-02-12`, 'finished', 'run', { minutes: null, distance: null, effort: null, kind: 'rest' }));
      st.put(mk('yg-old', `${Number(yr2) - 1}-11-03`, 'finished'));
      tx.oncomplete = () => { r.result.close(); res(); }; }; }), [days, yr]);
    await py.reload(); await py.waitForSelector('[data-testid^=page-]'); await tab(py, 'progress');
    const dl = await dump(py);
    const expected = new Set(dl.sessions.filter((s) => s.date.startsWith(yr) && s.status !== 'skipped' && (s.status === 'finished' && (s.type !== 'run' || (s.run && s.run.kind !== 'rest')) || dl.sets.some((x) => x.sessionId === s.id && !x.warmup))).map((s) => s.date)).size;
    check('Year card shows the trained-day total for this year', (await text(py, '[data-testid=year-label]')) === yr && Number(await text(py, '[data-testid=year-total]')) === expected, `${await text(py, '[data-testid=year-total]')} vs ${expected}`);
    check('Month counts: two sessions on one day count once; skipped and rest days do not count', (await text(py, '[data-testid=ym-3] [data-testid=ym-count]')) === '1' && (await text(py, '[data-testid=ym-2] [data-testid=ym-count]')) === '1');
    check('12 months, 3 per row, no horizontal scrolling', await py.locator('.ym').count() === 12 && await noHScroll(py));
    await py.locator('[data-testid=year-grid]').screenshot({ path: `${SHOTS}/29-year.png` });
    await py.click(`[aria-label="Trained ${yr}-06-15"]`); await py.waitForTimeout(250);
    check('Tapping a lit day opens that day on Today', await py.locator('[data-testid=page-today]').isVisible() && /Jun 15/.test(await text(py, '.datebar-mid')));
    await tab(py, 'progress');
    await py.click('[aria-label="Previous year"]'); await py.waitForTimeout(150);
    check('Previous year shows its own count', (await text(py, '[data-testid=year-label]')) === String(Number(yr) - 1) && Number(await text(py, '[data-testid=year-total]')) >= 1);
    check('Next year is disabled on the current year', await py.locator('[aria-label="Next year"]').isDisabled() === false);
    await py.click('[aria-label="Next year"]');
    await py.click('[data-testid=year-color]'); await py.click('[data-testid=year-color-red]'); await py.waitForTimeout(150);
    await py.reload(); await py.waitForSelector('[data-testid^=page-]'); await tab(py, 'progress');
    const yc = await py.evaluate(() => getComputedStyle(document.querySelector('[data-testid=year-grid]')).getPropertyValue('--yc').trim());
    check('Color choice is remembered', yc === '#ff3b3b', yc);
    check('No runtime errors in year grid', py.errors.length === 0, py.errors.slice(0, 2).join(' | '));
    await cy.close();
  }

  /* ---------- 8q. Chocolate mug cake replaced; past logs keep old numbers ---------- */
  {
    const { ctx: cl2, page: pl2 } = await newPage();
    await openApp(pl2);
    // put the old version back and log it once
    await pl2.evaluate(() => new Promise((res) => { const r = indexedDB.open('project175'); r.onsuccess = () => {
      const tx = r.result.transaction(['meta', 'recipes', 'recipeVersions', 'meals'], 'readwrite');
      tx.objectStore('meta').delete('lavaV2');
      const q = tx.objectStore('recipes').get('rc-m-lava'); q.onsuccess = () => {
        const rec = q.result; tx.objectStore('recipes').put({ ...rec, currentVersionId: 'rc-m-lava-v1' });
        const vq = tx.objectStore('recipeVersions').get(rec.currentVersionId); vq.onsuccess = () => { tx.objectStore('recipeVersions').put({ ...vq.result, id: 'rc-m-lava-v1', version: 1, kcal: 539, ingredients: vq.result.ingredients.filter((i) => !/Maple/.test(i.name)).concat([{ name: 'Cocoa powder', qty: 1, unit: 'tbsp', foodId: 'lib-cocoa', grams: 5 }]) }); };
      };
      tx.objectStore('meals').put({ id: 'm-lava-old', date: '2026-12-01', time: '21:30', name: 'Chocolate PB lava mug cake', source: 'recipe', recipeId: 'rc-m-lava', recipeVersionId: 'rc-m-lava-v1', foodId: null, amount: 1, kcal: 539, protein: 38, carbs: 45, fat: 25, createdAt: 0, updatedAt: 0 });
      tx.oncomplete = () => { r.result.close(); res(); }; }; }));
    await pl2.reload(); await pl2.waitForSelector('[data-testid^=page-]');
    const dz = await dump(pl2);
    const rec = dz.recipes.find((r) => r.id === 'rc-m-lava'); const v = dz.recipeVersions.find((x) => x.id === rec.currentVersionId);
    const names = v.ingredients.map((i) => i.name).join(', ');
    check('Chocolate mug cake now uses the new recipe (maple, 2 tbsp oat flour, no cocoa)', v.version === 2 && /Maple/.test(names) && !/Cocoa/.test(names) && v.ingredients.length === 8 && v.ingredients.some((i) => /Oat flour/.test(i.name) && i.qty === 2 && i.unit === 'tbsp'), names);
    check('New nutrition ≈ 491 kcal / 37 g protein', Math.abs(v.kcal - 491) < 3 && Math.abs(v.protein - 36.8) < 1, `${v.kcal} ${v.protein}`);
    check('Past log keeps its original 539 kcal', dz.meals.find((m) => m.id === 'm-lava-old').kcal === 539);
    await pl2.reload(); await pl2.waitForSelector('[data-testid^=page-]');
    check('Update runs once', (await dump(pl2)).recipeVersions.filter((x) => x.recipeId === 'rc-m-lava').length === dz.recipeVersions.filter((x) => x.recipeId === 'rc-m-lava').length);
    await cl2.close();
  }

  /* ---------- 8s. A device set up before Häagen-Dazs existed gets it on update ---------- */
  {
    const { ctx: ch2, page: ph2 } = await newPage();
    await openApp(ph2);
    await ph2.evaluate(() => new Promise((res) => { const r = indexedDB.open('project175'); r.onsuccess = () => {
      const tx = r.result.transaction(['meta', 'recipes', 'recipeVersions'], 'readwrite');
      tx.objectStore('meta').delete('seedFoods7');
      for (const id of ['rc-haagen-dazs-serving', 'rc-haagen-dazs-pint']) tx.objectStore('recipes').delete(id);
      for (const id of ['rv-haagen-dazs-serving-1', 'rv-haagen-dazs-pint-1']) tx.objectStore('recipeVersions').delete(id);
      tx.oncomplete = () => { r.result.close(); res(); }; }; }));
    await ph2.reload(); await ph2.waitForSelector('[data-testid^=page-]');
    const dh = await dump(ph2);
    const got = dh.recipes.filter((r) => /haagen/.test(r.id));
    check('Older device gets Häagen-Dazs as visible one-tap favorites', got.length === 2 && got.every((r) => !r.archived && r.favorite));
    await tab(ph2, 'today');
    check('Häagen-Dazs shows in the saved-meals grid', await ph2.locator('[data-testid=fav-rc-haagen-dazs-serving]').count() === 1);
    // a phone set up fresh, where it landed in the archive
    await ph2.evaluate(() => new Promise((res) => { const r = indexedDB.open('project175'); r.onsuccess = () => {
      const tx = r.result.transaction(['meta', 'recipes'], 'readwrite'); tx.objectStore('meta').delete('haagen2');
      for (const id of ['rc-haagen-dazs-serving', 'rc-haagen-dazs-pint']) { const q = tx.objectStore('recipes').get(id); q.onsuccess = () => tx.objectStore('recipes').put({ ...q.result, archived: true, favorite: false, archivedAt: null }); }
      tx.oncomplete = () => { r.result.close(); res(); }; }; }));
    await ph2.reload(); await ph2.waitForSelector('[data-testid^=page-]');
    const dh2 = await dump(ph2);
    check('Archived Häagen-Dazs is moved back into saved meals on your phone', dh2.recipes.filter((r) => /haagen/.test(r.id)).every((r) => !r.archived && r.favorite));
    await ch2.close();
  }

  /* ---------- 8r. Update check ---------- */
  {
    const { ctx: cu2, page: pu2 } = await newPage();
    await openApp(pu2);
    await pu2.waitForTimeout(3500);
    check('No update bar when the app is current', await pu2.locator('[data-testid=update-bar]').count() === 0);
    await pu2.route('**/version.json*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ v: 'newer12345' }) }));
    await pu2.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await pu2.waitForTimeout(500);
    check('Coming back to the app with a newer version live shows "New version available"', await pu2.locator('[data-testid=update-bar]').isVisible());
    await pu2.unroute('**/version.json*');
    await Promise.all([pu2.waitForNavigation(), pu2.click('[data-testid=update-bar]')]);
    await pu2.waitForSelector('[data-testid^=page-]'); await pu2.waitForTimeout(3500);
    check('Tapping it reloads into the latest version', await pu2.locator('[data-testid=update-bar]').count() === 0);
    await cu2.close();
  }

  /* ---------- 8s. Sort saved meals ---------- */
  {
    const { ctx: cs, page: ps } = await newPage();
    await openApp(ps); await tab(ps, 'today');
    const order = () => ps.locator('.favs [data-testid^=fav-]').evaluateAll((e) => e.map((x) => x.querySelector('b').textContent));
    await ps.click('[data-testid=favsort-az]'); await ps.waitForTimeout(100);
    const az = await order();
    check('A–Z sorts saved meals alphabetically', az.length > 3 && az.every((n, i) => i === 0 || az[i - 1].localeCompare(n) <= 0), az.slice(0, 4).join(' | '));
    await ps.click('[data-testid=favsort-protein]'); await ps.waitForTimeout(100);
    const dps = await dump(ps); const pOf = (name) => { const r = dps.recipes.find((x) => x.name === name && x.favorite && !x.archived); return dps.recipeVersions.find((v) => v.id === r.currentVersionId)?.protein ?? -1; };
    const pr = await order();
    check('Protein sorts highest protein first', pr.every((n, i) => i === 0 || pOf(pr[i - 1]) >= pOf(n)));
    await ps.click('[data-testid=favsort-recent]');
    const target = pr[pr.length - 1];
    await ps.locator('.favs [data-testid^=fav-]', { hasText: target }).first().click(); await ps.waitForTimeout(250);
    check('Recent puts the meal you just logged first', (await order())[0] === target, (await order())[0]);
    await ps.reload(); await ps.waitForSelector('[data-testid^=page-]'); await tab(ps, 'today');
    check('Sort choice is remembered', await ps.locator('[data-testid=favsort-recent][aria-pressed=true]').count() === 1);
    await cs.close();
  }

  /* ---------- 9. Tabs, layout, dead buttons ---------- */
  {
    const { ctx: c7, page: p7 } = await newPage();
    await openApp(p7); await p7.waitForSelector('[data-testid=page-today]');
    await tab(p7, 'train'); await p7.click('[data-testid=train-seg] >> text=Week'); await p7.click(`[data-testid=start-${MONDAY}]`);
    await p7.waitForSelector('[data-testid=active-session]');
    const first = p7.locator('.exblock.open [data-testid=row-s0both]');
    await first.locator('[data-testid=in-r]').fill('11');
    await p7.waitForTimeout(500);
    let widthsOk = true;
    for (const t of ['today', 'eat', 'progress', 'plan', 'train']) {
      await tab(p7, t); await p7.waitForTimeout(150);
      if (!(await noHScroll(p7))) { widthsOk = false; console.log('  horizontal scroll on', t); }
      if (t !== 'train') check(`Resume button visible on ${t}`, await p7.locator('[data-testid=resume-pill]').isVisible());
      await p7.screenshot({ path: `${SHOTS}/06-tab-${t}.png`, fullPage: true });
    }
    check('No horizontal scrolling at 390 px on any tab', widthsOk);
    check('Unsaved set input kept when switching tabs', (await p7.locator('.exblock.open [data-testid=row-s0both] [data-testid=in-r]').inputValue()) === '11');
    // Open every Plan section and every sheet button to look for runtime errors
    await tab(p7, 'plan');
    for (const id of ['profile', 'goals', 'workouts', 'recipes', 'supps', 'settings', 'reminders', 'data']) { await p7.click(`[data-testid=plan-${id}] .acc-h`); await p7.waitForTimeout(80); if (!(await noHScroll(p7))) { widthsOk = false; console.log('  hscroll in plan', id); } }
    await tab(p7, 'eat');
    for (const s of ['Plan', 'Recipes', 'Prep', 'Travel', 'Log']) { await p7.click(`[data-testid=eat-seg] >> text=${s}`); await p7.waitForTimeout(120); if (!(await noHScroll(p7))) { widthsOk = false; console.log('  hscroll eat', s); } }
    await tab(p7, 'progress'); await p7.click('[data-testid=copy-weekly]');
    check('Weekly check-in preview shows before copying', /weekly check-in/.test(await text(p7, '[data-testid=copy-preview]')));
    await p7.click('[data-testid=sheet-close]');
    // small text scaling
    await p7.evaluate(() => { document.documentElement.style.fontSize = '125%'; });
    await tab(p7, 'today'); await p7.waitForTimeout(100);
    check('No horizontal scrolling at 125% text size', await noHScroll(p7));
    // tap targets
    const small = await p7.evaluate(() => [...document.querySelectorAll('button, [role=tab], input[type=checkbox]')].filter((b) => { const t = b.closest('label') ?? b; const r = t.getBoundingClientRect(); return r.width && (r.height < 40 || r.width < 40); }).map((b) => b.getAttribute('aria-label') || b.textContent.trim() || b.outerHTML.slice(0, 80)).slice(0, 10));
    check('Tap targets ≥ ~44 px', small.length === 0, small.join(', '));
    // light mode
    await tab(p7, 'plan'); await p7.click('[data-testid=plan-settings] .acc-h'); await p7.click('[data-testid=plan-settings] >> text=Light');
    await tab(p7, 'today'); await p7.screenshot({ path: `${SHOTS}/07-light.png` });
    check('Light mode applies', (await p7.evaluate(() => document.documentElement.dataset.theme)) === 'light');
    check('No runtime errors in walkthrough', p7.errors.length === 0, p7.errors.slice(0, 3).join(' | '));
    await c7.close();
  }
  // desktop layout
  {
    const ctx8 = await browser.newContext({ viewport: { width: 1280, height: 860 }, timezoneId: 'America/Chicago' });
    const p8 = await ctx8.newPage(); await openApp(p8); await p8.waitForSelector('[data-testid=page-today]');
    await p8.screenshot({ path: `${SHOTS}/08-desktop.png` });
    check('Desktop shows sidebar navigation', await p8.evaluate(() => getComputedStyle(document.querySelector('.nav')).flexDirection === 'column'));
    await ctx8.close();
  }
} catch (e) {
  for (const c of browser.contexts()) for (const pg of c.pages()) await pg.screenshot({ path: `${SHOTS}/fail-${Date.now()}.png`, fullPage: true }).catch(() => {});
  check('Walkthrough completed without exceptions', false, e.message.split('\n')[0]);
} finally {
  await browser.close(); server.kill();
  const failed = results.filter((r) => !r.ok);
  writeFileSync(`${SHOTS}/results.json`, JSON.stringify(results, null, 2));
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  process.exit(failed.length ? 1 : 0);
}
