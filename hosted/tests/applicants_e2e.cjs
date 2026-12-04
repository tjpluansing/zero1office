// Applicants hiring board (prototype-addon/hiring.js) and add-on data surviving a reload (addon.js).
// Same setup as e2e.cjs, then: node hosted/tests/applicants_e2e.cjs
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1280, height: 1000 } })).newPage();
  const errs = []; let fails = 0;
  p.on('pageerror', e => errs.push(e.stack.split('\n').slice(0, 3).join(' | ')));
  p.on('dialog', d => { console.log('DIALOG', d.type(), d.message()); d.accept(); });
  const ok = (c, s) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', s); };
  const A = () => p.evaluate(() => JSON.parse(JSON.stringify(S.data.lists.applicants)));
  const one = async (name) => (await A()).find(r => r.name === name);
  const click = (sel) => p.evaluate((s) => { const el = document.querySelector(s); if (!el) throw new Error('no ' + s); el.click(); }, sel);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForSelector('#z1mode [data-z1mode="live"]', { timeout: 20000 });
  await p.evaluate(() => document.querySelector('#z1mode [data-z1mode="live"]').click());
  await p.waitForSelector('#z1hForm', { timeout: 15000 });
  await p.fill('#z1hE', 'paolo@ask-karla.com'); await p.fill('#z1hP', 'paolo-pass-123');
  await p.evaluate(() => document.getElementById('z1hForm').requestSubmit());
  await p.waitForFunction(() => window.Z1Auth && window.Z1Auth.me && window.Z1Auth.me(), null, { timeout: 30000 });
  await p.waitForTimeout(1500);

  // open from HR > Applicants tab, like Paolo does
  await click('#nav [data-go="hr"]'); await p.waitForTimeout(300);
  await click('.z1tab[data-go="applicants"]'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => S.view === 'applicants' && /No applicants yet/.test(document.getElementById('content').innerText)), 'empty Applicants explains the steps');

  // add with separate email and mobile
  await click('[data-zh="add"]'); await p.waitForSelector('#zh-name');
  await p.fill('#zh-name', 'Maria Santos'); await p.selectOption('#zh-role', 'Secretary');
  await p.fill('#zh-email', 'not-an-email'); await p.fill('#zh-mobile', '0917 123 4567');
  await p.evaluate(() => document.querySelector('[data-form="z1hire"]').requestSubmit()); await p.waitForTimeout(200);
  ok(await p.evaluate(() => !(S.data.lists.applicants || []).length && !!document.querySelector('.z1h-modal')), 'bad email is refused');
  await p.fill('#zh-email', 'maria@example.com');
  await p.evaluate(() => document.querySelector('[data-form="z1hire"]').requestSubmit()); await p.waitForTimeout(300);
  let r = await one('Maria Santos');
  ok(r && r.email === 'maria@example.com' && r.mobile === '0917 123 4567' && r.st === 'Applied', 'email and mobile saved separately');
  ok(await p.evaluate(() => /What to do now/.test(document.querySelector('.z1h-modal').innerText)), 'new applicant opens with what to do now');
  await click('.z1h-modal [data-zh="x"]'); await p.waitForTimeout(150);

  // board: 8 columns, card button moves to the next step
  ok(await p.$$eval('.z1h-col', c => c.length) === 8, 'board shows the 8 steps');
  await click(`.z1h-card [data-zh="next"]`); await p.waitForTimeout(200);
  ok((await one('Maria Santos')).st === 'Screening', 'card button: Start screening');

  // interview email: face to face, then switch to online
  await click('.z1h-card [data-zh="mail"]'); await p.waitForSelector('[data-zhm="place"]');
  await p.fill('[data-zhm="date"]', '2026-12-04'); await p.dispatchEvent('[data-zhm="date"]', 'change');
  await p.fill('[data-zhm="place"]', 'Unit 5, Makati');
  const f2f = await p.inputValue('[data-zhm="body"]');
  ok(/face-to-face interview/.test(f2f) && /Friday, December 4, 2026/.test(f2f) && /Unit 5, Makati/.test(f2f) && /10:00 AM/.test(f2f), 'face to face template fills date, time and place');
  await click('[data-zh="mkind"][data-kind="online"]'); await p.waitForSelector('[data-zhm="link"]');
  await p.fill('[data-zhm="date"]', '2026-12-04'); await p.dispatchEvent('[data-zhm="date"]', 'change');
  await click('[data-zh="msend"]'); await p.waitForTimeout(150);
  ok(await p.evaluate(() => /meeting link/.test(document.querySelector('.z1h-modal').innerText)), 'online needs a meeting link');
  await p.fill('[data-zhm="link"]', 'https://meet.google.com/abc-defg-hij');
  ok(/online interview/.test(await p.inputValue('[data-zhm="body"]')) && /meet.google.com\/abc/.test(await p.inputValue('[data-zhm="body"]')), 'online template has the link');
  await click('[data-zh="msend"]'); await p.waitForTimeout(250);
  r = await one('Maria Santos');
  ok(r.st === 'Interview' && r.ivd === '2026-12-04' && r.mails.length === 1 && r.mails[0].st === 'waiting' && r.mails[0].kind === 'online', 'schedule email waits for approval and moves to Interview');
  ok(await p.evaluate(() => /Emails waiting for approval/.test(document.getElementById('content').innerText)), 'waiting emails show at the top');

  // approve: hosted makes an Outlook draft (stubbed here)
  await p.evaluate(() => { window.__olCalls = []; window.Z1Host = window.Z1Host || {}; window.Z1Host.outlook = Object.assign({}, window.Z1Host.outlook, { create: (m) => { window.__olCalls.push(m); return Promise.resolve({ id: 'd1', webLink: 'https://outlook.office.com/mail/drafts/d1' }); } }); });
  await click('[data-zh="mok"]'); await p.waitForTimeout(300);
  r = await one('Maria Santos');
  const ol = await p.evaluate(() => window.__olCalls);
  ok(r.mails[0].st === 'drafted' && r.mails[0].okBy && ol.length === 1 && ol[0].to === 'maria@example.com' && /<p>Dear Maria,<\/p>/.test(ol[0].html), 'approve saves the Outlook draft: ' + r.mails[0].st);

  // a non-approver can't approve
  await p.evaluate(() => { const m = Z1Auth.me(); window.__me = m; Z1Auth.me = () => Object.assign({}, m, { role: 'Staff' }); });
  await p.evaluate(() => { const a = S.data.lists.applicants.find(x => x.name === 'Maria Santos'); a.mails.push({ id: 'hmx', kind: 'f2f', to: a.email, subject: 's', body: 'b', st: 'waiting', at: '2026-12-01', by: 'Assistant' }); render(); });
  ok(await p.evaluate(() => !document.querySelector('[data-zh="mok"]') && /Karla or Paolo approves/.test(document.getElementById('content').innerText)), 'staff see "Karla or Paolo approves", no Approve button');
  await p.evaluate(() => { const m = window.__me; Z1Auth.me = () => m; S.data.lists.applicants.find(x => x.name === 'Maria Santos').mails.pop(); render(); });

  // step tracker jump, papers, hired -> congratulations email waiting
  await p.evaluate(() => { const a = S.data.lists.applicants.find(x => x.name === 'Maria Santos'); go('applicants'); });
  await click('.z1h-card [data-zh="open"]'); await p.waitForSelector('.z1h-track');
  await click('.z1h-track [data-st="Pre-employment"]'); await p.waitForTimeout(200);
  ok((await one('Maria Santos')).st === 'Pre-employment', 'tap a step in the tracker to jump there');
  await click('.z1h-modal [data-doc="nbi"]'); await p.waitForTimeout(150);
  await p.fill('.z1h-modal [data-zhc="start"]', '2027-01-05'); await p.dispatchEvent('.z1h-modal [data-zhc="start"]', 'change'); await p.waitForTimeout(150);
  await click('.z1h-modal [data-zh="next"]'); await p.waitForTimeout(250);
  r = await one('Maria Santos');
  const hm = r.mails.find(m => m.kind === 'hired');
  ok(r.st === 'Hired' && hm && hm.st === 'waiting', 'Hired queues the congratulations email for approval');
  ok(/Congratulations/.test(hm.subject) && /January 5, 2027/.test(hm.body) && /PSA birth certificate/.test(hm.body) && !/\d+\. NBI clearance/.test(hm.body) && /RA 11261/.test(hm.body), 'congratulations email lists the papers still missing');
  await click('.z1h-modal [data-zh="x"]').catch(() => {}); await p.waitForTimeout(150);

  // old rows: "New" and a combined contact field
  await p.evaluate(() => { S.data.lists.applicants.push({ id: 'old1', name: 'Old Applicant', role: 'Licensed agent', date: '2026-11-20', st: 'New', contact: 'old@example.com' }); render(); });
  r = await one('Old Applicant');
  ok(r.st === 'Applied' && r.email === 'old@example.com' && !('contact' in r), 'old row: New -> Applied, contact -> email');

  // drag a card to Interview
  await p.dragAndDrop('.z1h-card[data-zhid="old1"]', '.z1h-col[data-zhcol="Interview"]'); await p.waitForTimeout(250);
  ok((await one('Old Applicant')).st === 'Interview', 'drag a card to another step');

  // list view
  await click('[data-zh="mode"][data-m="list"]'); await p.waitForTimeout(150);
  ok(await p.evaluate(() => /old@example.com/.test(document.querySelector('#content table.t').innerText)), 'list view shows email and mobile columns');
  await click('[data-zh="mode"][data-m="board"]'); await p.waitForTimeout(150);

  // Leo and HR
  const leo = await p.evaluate(() => ({ open: Z1Lists.applicants.open().length, task: Z1Lists.applicants.task(S.data.lists.applicants.find(x => x.id === 'old1')), wait: Z1Lists.applicants.waiting().length }));
  ok(leo.open === 1 && /interview with Old Applicant/.test(leo.task) && leo.wait === 1, 'Leo: open, task and waiting emails ' + JSON.stringify(leo));

  // data survives a reload (the bug Paolo saw), and other add-on data too
  await p.evaluate(() => { S.data.renewals = S.data.renewals || []; S.data.renewals.push({ id: 'rn1', acct: 'Keep Me', done: false }); save(); });
  await p.waitForTimeout(2500);
  await p.goto('http://localhost:8765/index.html', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.waitForFunction(() => window.S && S.data && S.data.lists && window.Z1Hire, null, { timeout: 60000 }); await p.waitForTimeout(2500);
  const after = await p.evaluate(() => ({ a: (S.data.lists.applicants || []).map(r => r.name + ':' + r.st), rn: (S.data.renewals || []).some(r => r.id === 'rn1') }));
  ok(after.a.includes('Maria Santos:Hired') && after.a.includes('Old Applicant:Interview'), 'applicants still there after reload: ' + after.a);
  ok(after.rn, 'renewals still there after reload');
  await p.waitForTimeout(2000);
  const server = await p.evaluate(() => (window.__fakeState.docs['ls/zero1office-mock:v3/data/lists'] || { v: {} }).v.applicants.length);
  ok(server === 2, 'server copy not wiped after reload: ' + server);

  // phone width
  await p.evaluate(() => go('applicants'));
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(300);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no sideways page scroll at phone width');
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });

  ok(errs.length === 0, 'no page errors ' + errs.join(' || '));
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})();
