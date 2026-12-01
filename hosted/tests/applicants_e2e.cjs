// Applicants hiring process (prototype-addon/lists.js): status steps, filter strip, Steps panel, papers, old rows.
// Same setup as e2e.cjs, then: node hosted/tests/applicants_e2e.cjs
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1280, height: 1000 } })).newPage();
  const errs = []; let fails = 0;
  p.on('pageerror', e => errs.push(e.stack.split('\n').slice(0, 3).join(' | ')));
  const ok = (c, s) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', s); };
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForSelector('#z1mode [data-z1mode="live"]', { timeout: 20000 });
  await p.evaluate(() => document.querySelector('#z1mode [data-z1mode="live"]').click());
  await p.waitForSelector('#z1hForm', { timeout: 15000 });
  await p.fill('#z1hE', 'paolo@ask-karla.com'); await p.fill('#z1hP', 'paolo-pass-123');
  await p.evaluate(() => document.getElementById('z1hForm').requestSubmit());
  await p.waitForFunction(() => window.Z1Auth && window.Z1Auth.me && window.Z1Auth.me(), null, { timeout: 30000 });
  await p.waitForTimeout(1500);

  // an old row saved before the hiring process ("New", no history) reads as Applied
  await p.evaluate(() => { S.data.lists.applicants = [{ id: 'old1', name: 'Old Applicant', role: 'Secretary', date: '2026-11-20', st: 'New' }]; go('applicants'); });
  await p.waitForTimeout(300);
  const old = await p.evaluate(() => S.data.lists.applicants[0]);
  ok(old.st === 'Applied' && old.hist.length === 1 && old.hist[0].d === '2026-11-20', 'old "New" row becomes Applied with history: ' + JSON.stringify(old.hist));
  ok(await p.evaluate(() => /Hiring process/.test(document.getElementById('content').innerText)), 'hiring process strip shows');

  // add a new applicant through the form
  await p.click('[data-zli="add"]');
  await p.fill('#zl-name', 'Maria Santos'); await p.selectOption('#zl-role', 'Secretary'); await p.fill('#zl-contact', '0917 123 4567');
  const opts = await p.$$eval('#zl-st option', o => o.map(x => x.textContent));
  ok(opts.join('|') === 'Applied|Screening|Interview|Assessment|Reference check|Job offer|Pre-employment|Hired|Not a fit|Withdrew|Declined the offer|Kept on file', 'status choices: ' + opts.join('|'));
  await p.evaluate(() => document.querySelector('[data-form="z1list"]').requestSubmit()); await p.waitForTimeout(300);
  const id = await p.evaluate(() => S.data.lists.applicants.find(r => r.name === 'Maria Santos').id);

  // open the Steps panel and move forward
  await p.click(`[data-zli="open"][data-id="${id}"]`); await p.waitForTimeout(200);
  ok(await p.evaluate(() => !!document.querySelector('.z1hire-d') && /Read the resume/.test(document.querySelector('.z1hire-d').innerText)), 'Steps panel shows what to do now');
  for (let k = 0; k < 6; k++) { await p.click(`[data-zli="next"][data-id="${id}"]`); await p.waitForTimeout(120); }
  let r = await p.evaluate((id) => S.data.lists.applicants.find(x => x.id === id), id);
  ok(r.st === 'Pre-employment' && r.hist.map(h => h.st).join('>') === 'Applied>Screening>Interview>Assessment>Reference check>Job offer>Pre-employment', 'Move to next walks the steps: ' + r.hist.map(h => h.st).join('>'));
  const papers = await p.$$eval('.z1hire-d [data-zlc="doc"]', x => x.length);
  ok(papers === 13, 'staff role lists 13 pre-employment papers: ' + papers);
  await p.click('.z1hire-d [data-doc="nbi"]'); await p.waitForTimeout(150);
  await p.click('.z1hire-d [data-doc="sss"]'); await p.waitForTimeout(150);
  r = await p.evaluate((id) => S.data.lists.applicants.find(x => x.id === id), id);
  ok(r.docs.nbi && r.docs.sss && Object.keys(r.docs).length === 2, 'papers tick and save with a date');
  ok(await p.evaluate(() => /2\/13 papers/.test(document.getElementById('content').innerText)), 'status cell counts papers');
  await p.fill('.z1hire-d [data-zlc="start"]', '2027-01-05'); await p.dispatchEvent('.z1hire-d [data-zlc="start"]', 'change'); await p.waitForTimeout(150);
  await p.click(`[data-zli="next"][data-id="${id}"]`); await p.waitForTimeout(150);
  r = await p.evaluate((id) => S.data.lists.applicants.find(x => x.id === id), id);
  ok(r.st === 'Hired' && r.start === '2027-01-05', 'Hired with a start date');
  ok(await p.evaluate(() => /Starts Jan 5, 2027/.test(document.getElementById('content').innerText)), 'Hired row shows the start date');

  // sales role uses the agent papers; close and reopen
  await p.evaluate(() => { S.data.lists.applicants.push({ id: 'ag1', name: 'Juan Agent', role: 'Licensed agent', date: '2026-11-28', st: 'Interview' }); render(); });
  await p.click('[data-zli="open"][data-id="ag1"]'); await p.waitForTimeout(150);
  ok(await p.$$eval('.z1hire-d [data-zlc="doc"]', x => x.length) === 7 && await p.evaluate(() => /Insurance Commission agent license/.test(document.querySelector('.z1hire-d').innerText)), 'sales role lists the IC license papers');
  await p.click('[data-zli="close"][data-id="ag1"][data-st="Withdrew"]'); await p.waitForTimeout(150);
  ok(await p.evaluate(() => S.data.lists.applicants.find(x => x.id === 'ag1').st === 'Withdrew'), 'Close as Withdrew');
  await p.click('[data-zli="reopen"][data-id="ag1"]'); await p.waitForTimeout(150);
  ok(await p.evaluate(() => S.data.lists.applicants.find(x => x.id === 'ag1').st === 'Interview'), 'Reopen goes back to the last open step');

  // filter strip
  await p.click('[data-zli="flt"][data-id="Interview"]'); await p.waitForTimeout(150);
  const shown = await p.$$eval('#content table.t tr:not(.z1hire-d) td:first-child b', x => x.map(y => y.textContent));
  ok(shown.length === 1 && shown[0] === 'Juan Agent', 'Interview filter shows only that step: ' + shown);
  await p.click('[data-zli="flt"][data-id=""]'); await p.waitForTimeout(150);

  // editing the status in the form also records history
  await p.click('[data-zli="edit"][data-id="old1"]'); await p.selectOption('#zl-st', 'Not a fit');
  await p.evaluate(() => document.querySelector('[data-form="z1list"]').requestSubmit()); await p.waitForTimeout(200);
  r = await p.evaluate(() => S.data.lists.applicants.find(x => x.id === 'old1'));
  ok(r.st === 'Not a fit' && r.hist.length === 2, 'edit form status change is recorded');

  // Leo's tasks and HR counts
  const leo = await p.evaluate(() => ({ open: Z1Lists.applicants.open().length, task: Z1Lists.applicants.task(S.data.lists.applicants.find(x => x.id === 'ag1')) }));
  ok(leo.open === 1 && /interview with Juan Agent/.test(leo.task), 'open count and Leo task: ' + JSON.stringify(leo));

  // phone width: no page scroll
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(300);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no sideways page scroll at phone width');
  await p.screenshot({ path: process.env.SHOT || '/tmp/applicants.png', fullPage: false });
  await p.setViewportSize({ width: 1280, height: 1000 }); await p.click('[data-zli="open"][data-id="ag1"]').catch(() => {});

  ok(errs.length === 0, 'no page errors ' + errs.join(' || '));
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})();
