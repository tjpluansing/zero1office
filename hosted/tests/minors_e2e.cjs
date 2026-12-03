// Proposals for clients under 18 (Paolo, 2026-12-03: "always allow proposals below 18 years old as parents or legal
// guardians are the one requesting for the proposal"). Maya passes them with no warning and queues them for Karla.
// Same setup as e2e.cjs, then: node hosted/tests/minors_e2e.cjs. The clients below are made up.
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

  async function run(type, age, kids) {
    await p.evaluate(() => { S.view = 'propgen'; render(); });
    await p.click('[data-pg="co"][data-v="Maxicare"]');
    await p.click('[data-pg="type"][data-v="' + type + '"]');
    await p.waitForSelector('#pg-region', { timeout: 30000 });
    await p.selectOption('#pg-region', 'NCR'); await p.waitForTimeout(300);
    await p.selectOption('#pg-prov', { index: 1 }); await p.waitForTimeout(300);
    await p.selectOption('#pg-city', { index: 1 }); await p.waitForTimeout(300);
    await p.fill('#pg-name', 'Minor ' + type); await p.fill('#pg-age', String(age)); await p.fill('#pg-email', 'parent.' + type.toLowerCase() + '@example.com');
    for (let i = 0; i < kids.length; i++) {
      await p.click('[data-pg="addm"]');
      await p.fill('[data-pgm="name"][data-i="' + i + '"]', 'Sibling ' + (i + 1));
      await p.fill('[data-pgm="age"][data-i="' + i + '"]', String(kids[i]));
    }
    await p.evaluate(() => document.querySelector('[data-pgform]').requestSubmit());
    await p.waitForFunction(() => /Checked and (approved|returned)|returned it/i.test(document.querySelector('#content').innerText), null, { timeout: 60000 });
    const t = await txt();
    ok(!/guardian\./i.test(t.replace(/legal guardian asked for this proposal\./g, '')) && !/under 18, so/i.test(t), type + ' (' + age + ' yrs): no guardian warning');
    ok(/under 18\. That's fine: a parent or legal guardian asked for this proposal\./.test(t), type + ': Maya notes a parent or guardian asked');
    ok(/Checked and approved/.test(t) && !/✗|Returned/.test(t), type + ': approved by Maya, nothing failed');
    ok(await p.evaluate(nm => (S.data.approvals || []).some(a => a.pg && a.state === 'waiting' && a.title.indexOf(nm) > -1), 'Minor ' + type), type + ': waiting in Approvals for Karla');
  }
  await run('Individual', 10, []);
  await run('Family', 16, [12, 9]);
  console.log(errs.length ? 'ERRORS ' + errs.join('\n') : 'no page errors');
  await b.close(); process.exit(fails || errs.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
