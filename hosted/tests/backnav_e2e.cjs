// Back button on every page + tablet/phone layout (Paolo, 2026-12-03: "Put back button in all pages.
// Make sure that everything adapts to tablet and mobile view.")
// Same setup as e2e.cjs, then: node hosted/tests/backnav_e2e.cjs
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  let fails = 0; const ok = (c, s) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', s); };
  const open = async (w, h) => {
    const p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 900 })).newPage();
    p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('dialog', d => d.accept());
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear()); await p.reload();
    await p.waitForSelector('#z1mode [data-z1mode="live"]', { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#z1mode [data-z1mode="live"]').click());
    await p.waitForSelector('#z1hForm', { timeout: 15000 });
    await p.fill('#z1hE', 'paolo@ask-karla.com'); await p.fill('#z1hP', 'paolo-pass-123');
    await p.evaluate(() => document.getElementById('z1hForm').requestSubmit());
    await p.waitForFunction(() => window.Z1Auth && Z1Auth.me() && window.Z1Back, null, { timeout: 30000 });
    await p.waitForTimeout(1500);
    await p.evaluate(() => { const x = document.querySelector('.z1k-card .hd button'); if (x) x.click(); });
    return p;
  };
  const view = (p) => p.evaluate(() => S.view);
  const backShown = (p) => p.evaluate(() => { const x = document.querySelector('#app .top .z1back'); return !!x && !x.hidden && x.getClientRects().length > 0; });
  const clickBack = (p) => p.evaluate(() => document.querySelector('#app .top .z1back').click());

  // ---------- phone ----------
  let p = await open(390, 844);
  await p.evaluate(() => go('office')); await p.waitForTimeout(200);
  ok(!(await backShown(p)), 'No Back on the Office when there is nothing to go back to');
  await p.evaluate(() => document.querySelector('[data-go="proposals"]').click()); await p.waitForTimeout(300);
  ok(await view(p) === 'proposals' && await backShown(p), 'Back shows on Proposals');
  ok(/Back to Office/.test(await p.getAttribute('#app .top .z1back', 'aria-label')), 'It says where it goes: ' + await p.getAttribute('#app .top .z1back', 'aria-label'));
  await p.evaluate(() => document.querySelector('.z1tab[data-go="pgsetup"]').click()); await p.waitForTimeout(300);
  ok(await view(p) === 'pgsetup', 'Proposal setup tab opened');
  await p.evaluate(() => go('agents')); await p.waitForTimeout(300);
  await clickBack(p); await p.waitForTimeout(400);
  ok(await view(p) === 'pgsetup', 'Back from My agents returns to Proposal setup');
  await clickBack(p); await p.waitForTimeout(400);
  ok(await view(p) === 'proposals', 'Back again returns to Proposals');
  await p.goForward(); await p.waitForTimeout(400);
  ok(await view(p) === 'pgsetup', 'Browser Forward works too');
  await p.goBack(); await p.waitForTimeout(400);
  ok(await view(p) === 'proposals', "The phone's own Back goes back a page");
  // a window open: Back closes it first and stays on the page
  await p.evaluate(() => Z1Kara.open()); await p.waitForTimeout(300);
  await p.goBack(); await p.waitForTimeout(400);
  ok(await p.evaluate(() => document.querySelector('.z1k-scrim').hidden) && await view(p) === 'proposals', 'Back closes Ask Kara first and stays on Proposals');
  await p.evaluate(() => { S.drawer = true; render(); }); await p.waitForTimeout(200);
  await p.goBack(); await p.waitForTimeout(400);
  ok(await p.evaluate(() => !S.drawer) && await view(p) === 'proposals', 'Back closes the menu drawer first');
  await p.evaluate(() => document.querySelector('.fab').click()); await p.waitForTimeout(300);
  const chatFull = await p.evaluate(() => { const r = document.getElementById('chat').getBoundingClientRect(); return r.width >= innerWidth - 1 && r.height >= innerHeight - 1; });
  ok(chatFull, 'Chat fills the phone screen');
  await p.goBack(); await p.waitForTimeout(400);
  ok(await p.evaluate(() => document.getElementById('chat').hidden) && await view(p) === 'proposals', 'Back closes the chat first');
  await clickBack(p); await p.waitForTimeout(400);
  ok(await view(p) === 'office' && !(await backShown(p)), 'Back to the Office, where Back hides again');
  // Kara search box gets its own row on a phone
  await p.evaluate(() => Z1Kara.open()); await p.waitForTimeout(300);
  const kw = await p.evaluate(() => document.querySelector('.z1k-hd form').getBoundingClientRect().width);
  ok(kw > 300, 'Ask Kara search box is full width on a phone: ' + Math.round(kw) + 'px');
  await p.evaluate(() => { document.querySelector('.z1k-scrim').hidden = true; });

  // every page fits the phone and the tablet, and Back shows on every page but the Office
  const sweep = async (p, w) => {
    const ids = await p.evaluate(() => Object.keys(VIEWS));
    const bad = [], noBack = [];
    for (const id of ids) {
      await p.evaluate((id) => go(id), id); await p.waitForTimeout(150);
      const over = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1 || document.getElementById('content').scrollWidth > document.getElementById('content').clientWidth + 1);
      if (over) bad.push(id);
      if (id !== 'office' && !(await backShown(p))) noBack.push(id);
    }
    ok(!bad.length, w + 'px: no page is wider than the screen' + (bad.length ? ' (' + bad.join(', ') + ')' : ' (' + ids.length + ' pages)'));
    ok(!noBack.length, w + 'px: Back shows on every page' + (noBack.length ? ' except ' + noBack.join(', ') : ''));
  };
  await sweep(p, 390);
  ok(!p.errs.length, 'No page errors on the phone' + (p.errs.length ? ': ' + p.errs.slice(0, 3).join(' | ') : ''));

  for (const [w, h] of [[768, 1024], [1024, 768], [1280, 900]]) {
    const q = await open(w, h);
    await sweep(q, w);
    ok(!q.errs.length, w + 'px: no page errors' + (q.errs.length ? ': ' + q.errs.slice(0, 3).join(' | ') : ''));
  }
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
