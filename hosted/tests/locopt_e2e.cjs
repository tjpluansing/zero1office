// Proposals with no location (Paolo, 2026-12-03: "Region, Province and City of Municipality is optional. Proposal
// generation must push thru without them."). Same setup as e2e.cjs, then: node hosted/tests/locopt_e2e.cjs. Made-up clients.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const errs = []; let fails = 0;
  p.on('pageerror', e => errs.push(e.stack.split('\n').slice(0, 3).join(' | ')));
  const ok = (c, s) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', s); };
  await p.route('**/html2pdf.bundle.min.js', r => r.fulfill({ contentType: 'text/javascript', body: 'window.html2pdf=function(){var c={set:function(){return c},from:function(){return c},outputPdf:function(){return Promise.resolve(new Blob(["%PDF-1.4 test"],{type:"application/pdf"}))}};return c};' }));
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForSelector('#z1mode [data-z1mode="live"]', { timeout: 20000 });
  await p.evaluate(() => document.querySelector('#z1mode [data-z1mode="live"]').click());
  await p.waitForSelector('#z1hForm', { timeout: 15000 });
  await p.fill('#z1hE', 'paolo@ask-karla.com'); await p.fill('#z1hP', 'paolo-pass-123');
  await p.evaluate(() => document.getElementById('z1hForm').requestSubmit());
  await p.waitForFunction(() => window.Z1Auth && Z1Auth.me() && window.Z1PG, null, { timeout: 30000 });
  await p.waitForTimeout(1500);
  const txt = () => p.evaluate(() => document.querySelector('#content').innerText);

  async function run(co, type, fill, kids) {
    await p.evaluate(() => { S.view = 'propgen'; render(); });
    await p.click('[data-pg="co"][data-v="' + co + '"]');
    await p.click('[data-pg="type"][data-v="' + type + '"]');
    await p.waitForSelector('[data-pgform]', { timeout: 30000 }); await p.waitForTimeout(800);
    for (const [sel, v] of fill) if (await p.$(sel)) await p.fill(sel, v);
    for (let i = 0; i < (kids || []).length; i++) {
      await p.click('[data-pg="addm"]');
      await p.fill('[data-pgm="name"][data-i="' + i + '"]', 'Member ' + (i + 2));
      await p.fill('[data-pgm="age"][data-i="' + i + '"]', String(kids[i]));
    }
    ok(await p.evaluate(() => !document.querySelector('#pg-region') || document.querySelector('#pg-region').value === ''), co + ' ' + type + ': no region picked');
    await p.evaluate(() => document.querySelector('[data-pgform]').requestSubmit());
    await p.waitForFunction(() => /Checked and (approved|returned)|Sent back|class="err"/i.test(document.querySelector('#content').innerHTML) || document.querySelector('#content .err:not(:empty)'), null, { timeout: 60000 });
    const t = await txt();
    const err = await p.evaluate(() => [...document.querySelectorAll('#content .err')].map(x => x.textContent).filter(Boolean).join(' / '));
    if (err) console.log('   error:', err);
    ok(!err && /Checked and approved/.test(t) && !/✗/.test(t), co + ' ' + type + ': generated and approved with no location');
    if (co === 'Maxicare' && type !== 'Prepaid') ok(/No location given, so the proposal goes out without the nearest providers list/.test(t), co + ' ' + type + ': Maya notes no location, as a pass');
  }
  await run('Maxicare', 'Individual', [['#pg-name', 'No Place One'], ['#pg-age', '34'], ['#pg-email', 'no.place1@example.com']]);
  await run('Maxicare', 'Family', [['#pg-name', 'No Place Two'], ['#pg-age', '40'], ['#pg-email', 'no.place2@example.com']], [38, 9]);
  await run('Maxicare', 'Prepaid', [['#pg-name', 'No Place Three'], ['#pg-age', '30'], ['#pg-email', 'no.place3@example.com']]);
  console.log(errs.length ? 'ERRORS ' + errs.join('\n') : 'no page errors');
  await b.close(); process.exit(fails || errs.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
