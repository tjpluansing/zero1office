// Dashboard numbers fit their cards on tablets and phones (Paolo, 2026-12-04, iPad photo of Billing & SOA:
// "Check the dashboard. Data does not auto fit the screen"). Uses the DEMO data, then makes every peso amount
// on every page huge and checks none is cut off. Same setup as e2e.cjs, then: node hosted/tests/fit_e2e.cjs
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let fails = 0;
  const ok = (c, s) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', s); };
  const FIT = '.tile .v,.score b,.z1-stage .v,.expc .v,.z1f-num';
  for (const [W, H] of [[1920, 1080], [1440, 900], [1366, 768], [1180, 820], [1024, 768], [820, 1180], [390, 844]]) {
    const p = await (await b.newContext({ viewport: { width: W, height: H } })).newPage();
    const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
    await p.goto('http://localhost:8765/index.html'); await p.evaluate(() => localStorage.clear()); await p.reload();
    await p.waitForFunction(() => window.Z1Fit && document.getElementById('content'), null, { timeout: 30000 });
    await p.waitForTimeout(2000);
    // Kara's greeting tucks itself away on tablets and phones
    const shown = await p.evaluate(() => { const c = document.querySelector('.z1k-card'); return !!c && !c.hidden; });
    if (shown && W <= 1366) { await p.waitForTimeout(12800); ok(await p.evaluate(() => document.querySelector('.z1k-card').hidden), W + 'px: Kara\'s greeting card hides itself after 12 seconds'); }
    // the money flow from the photo, with Karla's real-size amounts
    await p.evaluate(() => { S.view = 'billing'; render(); }); await p.waitForTimeout(2500);
    await p.evaluate(() => {
      const step = (n, k, v, h) => '<div class="tile z1-fstep"><span class="z1-fno">' + n + '</span><span class="k">' + k + '</span><span class="v">' + v + '</span><span class="h">' + h + '</span></div>';
      const box = document.createElement('div'); box.className = 'card pad'; box.id = 'fitTest';
      box.innerHTML = '<div class="z1-flow">' + step(1, 'Billed, 2026', '₱19,465,346.12', '220 statements from Maxicare') + step(2, 'Collected, 2026', '₱14,161,459.31', '148 SOAs paid · 73% of billed') + step(3, 'Commission received, 2026', '₱1,428,328.17', "89 payouts · ₱1,244,135.74 expected on what clients paid at 8.67% · last payout received Oct 1, 2026 · 93 need Karla's receipt") + step(4, 'Still unpaid by clients', '₱5,198,601.63', '74 SOAs · 73 overdue') + '</div>';
      const c = document.getElementById('content'); c.insertBefore(box, c.children[1]);
    });
    await p.waitForTimeout(300);
    const flow = await p.evaluate(() => [...document.querySelectorAll('#fitTest .tile')].every(t => [...t.children].every(x => x.scrollWidth <= x.clientWidth + 1)));
    const cols = await p.evaluate(() => getComputedStyle(document.querySelector('#fitTest .z1-flow')).gridTemplateColumns.split(' ').length);
    ok(flow, W + 'px: Billed, Collected, Commission and Unpaid amounts and notes all fit (' + cols + ' across)');
    // every page: make the amounts huge and check nothing is cut off
    const ids = await p.evaluate(() => Object.keys(VIEWS));
    const bad = [];
    for (const id of ids) {
      if (id === 'office') continue;
      await p.evaluate((id) => { S.view = id; render(); }, id); await p.waitForTimeout(1600);
      await p.evaluate((FIT) => document.querySelectorAll('#content ' + FIT.split(',').join(',#content ')).forEach(v => { if (/₱|\d/.test(v.textContent)) v.textContent = /₱/.test(v.textContent) ? '₱119,465,346.12' : '1,234,567'; }), FIT);
      await p.waitForTimeout(250);
      const cut = await p.evaluate((FIT) => [...document.querySelectorAll('#content ' + FIT.split(',').join(',#content '))].filter(v => v.clientWidth && v.scrollWidth > v.clientWidth + 1).length, FIT);
      if (cut) bad.push(id + ' (' + cut + ')');
    }
    ok(!bad.length, W + 'px: no dashboard number is cut off on any page' + (bad.length ? ': ' + bad.join(', ') : ''));
    ok(!errs.length, W + 'px: no page errors' + (errs.length ? ': ' + errs.slice(0, 2).join(' | ') : ''));
    await p.context().close();
  }
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
