// Follow-ups page (prototype-addon/followups.js): daily list, Felix's drafts, Karla's approval -> Outlook Drafts.
// Same setup as e2e.cjs, then: node hosted/tests/followups_e2e.cjs
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1280, height: 1000 } })).newPage();
  const errs = []; let fails = 0;
  p.on('pageerror', e => errs.push(e.stack.split('\n').slice(0, 3).join(' | ')));
  p.on('dialog', d => { console.log('DIALOG', d.type(), d.message()); d.accept(); });
  const ok = (c, s) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', s); };
  const F = () => p.evaluate(() => JSON.parse(JSON.stringify(S.data.followups)));
  const one = async (what) => (await F()).find(r => r.what === what);
  const click = (sel) => p.evaluate((s) => { const el = document.querySelector(s); if (!el) throw new Error('no ' + s); el.click(); }, sel);
  const text = () => p.evaluate(() => document.getElementById('content').innerText);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForSelector('#z1mode [data-z1mode="live"]', { timeout: 20000 });
  await p.evaluate(() => document.querySelector('#z1mode [data-z1mode="live"]').click());
  await p.waitForSelector('#z1hForm', { timeout: 15000 });
  await p.fill('#z1hE', 'paolo@ask-karla.com'); await p.fill('#z1hP', 'paolo-pass-123');
  await p.evaluate(() => document.getElementById('z1hForm').requestSubmit());
  await p.waitForFunction(() => window.Z1Auth && window.Z1Auth.me && window.Z1Auth.me(), null, { timeout: 30000 });
  await p.waitForTimeout(1500);
  await p.evaluate(() => { window.__olCalls = []; window.Z1Host = window.Z1Host || {}; window.Z1Host.outlook = Object.assign({}, window.Z1Host.outlook, { create: (m) => { window.__olCalls.push(m); return Promise.resolve({ id: 'd' + window.__olCalls.length, webLink: 'https://outlook.office.com/mail/drafts/d' + window.__olCalls.length }); } }); });

  ok(await p.evaluate(() => !!document.querySelector('#nav [data-go="followups"]')), 'Follow-ups is in the menu');
  ok(await p.evaluate(() => { const g = [...document.querySelectorAll('#nav .grp')].map(x => x.textContent); const btns = [...document.querySelectorAll('#nav [data-go]')].map(x => x.getAttribute('data-go')); return btns.indexOf('followups') === btns.indexOf('approvals') + 1; }), 'right after Approvals');
  await click('#nav [data-go="followups"]'); await p.waitForTimeout(300);
  ok(/Nothing pending/.test(await text()), 'empty page explains what to add');

  // add: ID numbers refused, quick pick fills the form
  await click('[data-zf="add"]'); await p.waitForSelector('#zf-what');
  await click('[data-zf="quick"][data-i="0"]');
  ok(await p.inputValue('#zf-what') === 'Signed application form' && await p.inputValue('#zf-kind') === 'sign', 'quick pick fills what and type');
  await p.fill('#zf-what', 'Valid ID 1234 5678 9012'); await p.fill('#zf-name', 'Ana Reyes');
  await p.evaluate(() => document.querySelector('[data-form="z1fu"]').requestSubmit()); await p.waitForTimeout(200);
  ok(!(await F()).length && /Leave out ID/.test(await p.evaluate(() => document.querySelector('.z1f-modal').innerText)), 'ID numbers are refused');
  await p.fill('#zf-what', 'Signed application form'); await p.fill('#zf-ins', 'Maxicare'); await p.fill('#zf-to', 'ana@example.com');
  await p.evaluate(() => document.querySelector('[data-form="z1fu"]').requestSubmit()); await p.waitForTimeout(300);
  let r = await one('Signed application form');
  ok(r && r.st === 'open' && r.mails.length === 1 && r.mails[0].st === 'waiting' && r.mails[0].by === 'Felix', "Felix's first email waits for approval");
  ok(/Hi Ana,/.test(r.mails[0].body) && /your signature on the application form/.test(r.mails[0].body) && /Maxicare application/.test(r.mails[0].body) && /Karla Luansing/.test(r.mails[0].body), 'email is personal and signed by Karla: ' + r.mails[0].subject);

  // insurer item without an email, and one scheduled later
  await click('[data-zf="add"]'); await p.waitForSelector('#zf-what');
  await p.fill('#zf-what', 'Reply on the application'); await p.selectOption('#zf-party', 'insurer'); await p.fill('#zf-ins', 'FWD'); await p.fill('#zf-name', 'Ana Reyes'); await p.fill('#zf-ref', 'APP-118');
  await p.evaluate(() => document.querySelector('[data-form="z1fu"]').requestSubmit()); await p.waitForTimeout(300);
  await click('[data-zf="add"]'); await p.waitForSelector('#zf-what');
  await p.fill('#zf-what', 'Proof of payment'); await p.fill('#zf-name', 'Juan Cruz'); await p.fill('#zf-to', 'juan@example.com');
  await p.evaluate(() => { const d = new Date(Date.now() + 5 * 864e5); document.getElementById('zf-next').value = d.toISOString().slice(0, 10); });
  await p.evaluate(() => document.querySelector('[data-form="z1fu"]').requestSubmit()); await p.waitForTimeout(300);
  ok((await one('Proof of payment')).mails.length === 0, 'item chased later has no email yet');
  ok(/Today's follow-up emails\s*2/.test(await text()), 'daily list shows the 2 emails due today');
  ok(await p.evaluate(() => (document.querySelector('#nav [data-go="followups"] .badge') || {}).textContent === '2'), 'menu badge counts emails to approve');
  ok(/Hi FWD team/.test((await one('Reply on the application')).mails[0].body) && /APP-118/.test((await one('Reply on the application')).mails[0].subject), 'insurer email addresses the insurer team');

  // approve with no address -> asks for it
  const ins = await one('Reply on the application');
  await click(`[data-zf="mok"][data-id="${ins.id}"]`); await p.waitForTimeout(200);
  ok(/Add the email address first/.test(await p.evaluate(() => document.querySelector('.z1f-modal').innerText)), 'no address: asks for it before approving');
  await p.fill('#zf-mto', 'ops@fwd.example'); await p.fill('#zf-mbody', (await p.inputValue('#zf-mbody')).replace('Thank you.', 'Thank you very much.'));
  await click('[data-zf="msaveok"]'); await p.waitForTimeout(400);
  r = await one('Reply on the application');
  ok(r.mails[0].st === 'drafted' && r.tries === 1 && r.st === 'waiting' && r.to === 'ops@fwd.example', 'edited and approved: in Outlook Drafts, next chase set');
  ok(await p.evaluate(() => window.__olCalls.length === 1 && /Thank you very much/.test(window.__olCalls[0].html) && window.__olCalls[0].to === 'ops@fwd.example'), 'Outlook got the edited email');
  const next = r.next; ok(new Date(next + 'T12:00:00').getDay() % 6 !== 0 && next > new Date().toISOString().slice(0, 10), 'next chase is a working day later: ' + next);

  // approve all, then three emails send it to Karla
  await p.evaluate(() => { const r = S.data.followups.find(x => x.what === 'Signed application form'); r.tries = 2; });
  ok(/Approve all|Approve/.test(await text()), 'approve buttons shown to a Super Admin');
  await click('[data-zf="mok"]'); await p.waitForTimeout(400);
  r = await one('Signed application form');
  ok(r.st === 'karla' && /No reply after 3 emails/.test(r.why), 'after 3 emails it goes to Karla');
  ok(/Needs Karla/.test(await text()), 'Needs Karla section shows it');
  await click(`[data-zf="again"][data-id="${r.id}"]`); await p.waitForTimeout(300);
  r = await one('Signed application form');
  ok(r.st === 'open' && r.tries === 0 && r.mails.filter(m => m.st === 'waiting').length === 1, 'Keep chasing: Felix writes a new email');
  await click(`[data-zf="open"][data-id="${r.id}"]`); await p.waitForTimeout(200);
  await click('.z1f-modal [data-zf="got"]'); await p.waitForTimeout(200);
  r = await one('Signed application form');
  ok(r.st === 'done' && r.mails.every(m => m.st !== 'waiting'), 'Received closes it and drops the waiting email');

  // overdue -> Karla on the daily run; agentlive / Kara see it
  await p.evaluate(() => { const r = S.data.followups.find(x => x.what === 'Proof of payment'); const d = new Date(Date.now() - 4 * 864e5); r.due = d.toISOString().slice(0, 10); window.Z1Follow.daily(); });
  r = await one('Proof of payment');
  ok(r.st === 'karla' && /past the due date/.test(r.why), 'overdue goes to Karla');
  const live = await p.evaluate(() => window.Z1Live && window.Z1Live.build ? JSON.parse(JSON.stringify(window.Z1Live.build().items.filter(i => i.who === 'felix'))) : null);
  ok(live && live.some(i => /need Karla|needs Karla/.test(i.title) && i.path === 'view:followups'), 'Felix tells Kara: ' + JSON.stringify(live && live.map(i => i.title)));

  // rules
  await click('[data-zf="rules"]'); await p.waitForSelector('#zf-tries');
  await p.fill('#zf-tries', '4'); await p.evaluate(() => document.querySelector('[data-form="z1furules"]').requestSubmit()); await p.waitForTimeout(200);
  ok(await p.evaluate(() => S.data.fuCfg.tries === 4 && S.data.fuCfg.every === 2), 'chase rules saved');

  // survives a reload
  await p.waitForTimeout(1500);
  await p.goto('http://localhost:8765/index.html', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.waitForFunction(() => window.Z1Auth && window.Z1Auth.me && window.Z1Auth.me() && window.S && S.data, null, { timeout: 60000 }); await p.waitForTimeout(2000);
  ok(await p.evaluate(() => (S.data.followups || []).length === 3 && S.data.fuCfg && S.data.fuCfg.tries === 4), 'follow-ups and rules still there after reload');

  // phone width
  await p.evaluate(() => { S.view = 'followups'; render(); }); await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(300);
  await p.screenshot({ path: process.env.SHOT || '/tmp/fu-phone.png', fullPage: false });
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= 392), 'no sideways page scroll at phone width');
  ok(!errs.length, 'no page errors ' + errs.join(' / '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await b.close(); process.exit(fails ? 1 : 0);
})();
