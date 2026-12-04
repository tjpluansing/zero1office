// Client stats from Karla's Maxicare billing emails (prototype-addon/clientstats.js, docs mailbill/<id> written by z1-mail).
// Same setup as e2e.cjs, then: node hosted/tests/clientstats_e2e.cjs
// All names and numbers below are made up.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const errs = []; let fails = 0;
  p.on('pageerror', e => errs.push(e.stack.split('\n').slice(0, 3).join(' | ')));
  const ok = (c, s) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', s); };
  const view = () => p.evaluate(() => { S.view = 'clients'; render(); return document.querySelector('#content').innerText; });
  const rows = () => p.evaluate(() => CLIENTS.map(c => ({ n: c.n, type: c.type, m: c.m, prem: c.prem, days: c.days, plan: c.plan, mode: c.mode })));
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForSelector('#z1mode [data-z1mode="live"]', { timeout: 20000 });
  await p.evaluate(() => document.querySelector('#z1mode [data-z1mode="live"]').click());
  await p.waitForSelector('#z1hForm', { timeout: 15000 });
  await p.fill('#z1hE', 'paolo@ask-karla.com'); await p.fill('#z1hP', 'paolo-pass-123');
  await p.evaluate(() => document.getElementById('z1hForm').requestSubmit());
  await p.waitForFunction(() => window.Z1Auth && window.Z1Auth.me && window.Z1Auth.me(), null, { timeout: 30000 });
  await p.waitForTimeout(1500);
  let t = await view();
  ok(/Waiting for the first billing emails/.test(t) && /Refresh/.test(t), 'empty: says it is waiting, Refresh shows');
  ok(!/stay samples/.test(t), 'old "numbers stay samples" note is gone');

  const iso = (n) => { const d = new Date(Date.now() + n * 864e5); return d.toISOString().slice(0, 10); };
  const seen = new Date().toISOString();
  const docs = {
    // company, monthly, with a breakdown of 3 lives, renews in about 40 days
    'mailbill/bs_BS9100000001': { kind: 'statement', id: 'bs_BS9100000001', no: 'BS9100000001', account_no: '9700000101', account: 'SAMPLE SOURCE PH OPC', statement_on: iso(-20), due_on: iso(10), total: 10000, coverage: { from: iso(-325), to: iso(39) }, billing: { from: iso(-20), to: iso(9) }, desk: 'sme', seen, provider: 'Maxicare', v: 1 },
    'mailbill/bs_BS9100000000': { kind: 'statement', id: 'bs_BS9100000000', no: 'BS9100000000', account_no: '9700000101', account: 'SAMPLE SOURCE PH OPC', statement_on: iso(-50), due_on: iso(-20), total: 9500, coverage: { from: iso(-325), to: iso(39) }, billing: { from: iso(-50), to: iso(-21) }, seen, provider: 'Maxicare', v: 1 },
    'mailbill/bd_BS9100000001': { kind: 'breakdown', id: 'bd_BS9100000001', no: 'BS9100000001', account_no: '9700000101', account: 'SAMPLE SOURCE PH OPC', mode: 'Monthly', period: { from: iso(-20), to: iso(9) }, lives: 3, principals: 2, dependents: 1, plans: { Gold: 2, Silver: 1 }, seen, provider: 'Maxicare', v: 1 },
    // a person, annual bill, no breakdown
    'mailbill/bs_BS9100000002': { kind: 'statement', id: 'bs_BS9100000002', no: 'BS9100000002', account_no: '9700000102', account: 'JUANA DELA CRUZ', statement_on: iso(-100), due_on: iso(-70), total: 24000, coverage: { from: iso(-100), to: iso(264) }, billing: { from: iso(-100), to: iso(264) }, desk: 'ifg', seen, provider: 'Maxicare', v: 1 },
    // coverage ended long ago: left out
    'mailbill/bs_BS9100000003': { kind: 'statement', id: 'bs_BS9100000003', no: 'BS9100000003', account_no: '9700000103', account: 'OLD TRADING INC.', statement_on: iso(-400), due_on: iso(-370), total: 5000, coverage: { from: iso(-465), to: iso(-100) }, billing: { from: iso(-400), to: iso(-371) }, seen, provider: 'Maxicare', v: 1 },
    'mailbill/ar_AR9100000500': { kind: 'receipt', id: 'ar_AR9100000500', no: 'AR9100000500', account: 'SAMPLE SOURCE PH OPC', paid_on: iso(-5), amount: 9500, cash: 9500, seen, provider: 'Maxicare', v: 1 },
  };
  await p.evaluate((d) => { Object.keys(d).forEach(k => window.__fakeRemote(k, d[k])); window.__fakeRemote('meta/mailsync', { at: new Date().toISOString(), saved: 6, from: 'gmail', caughtUp: true }); }, docs);
  await p.waitForTimeout(2500);
  let r = await rows();
  const ss = r.find(x => x.n === 'SAMPLE SOURCE PH OPC'), jd = r.find(x => x.n === 'JUANA DELA CRUZ');
  ok(r.length === 2, 'two current accounts (ended one left out): ' + JSON.stringify(r.map(x => x.n)));
  ok(ss && ss.prem === 120000 && ss.m === 3 && ss.type === 'SME' && ss.mode === 'Monthly' && /Gold/.test(ss.plan), 'company: latest monthly bill x 12, 3 lives, SME, plans: ' + JSON.stringify(ss));
  ok(ss && ss.days >= 39 && ss.days <= 41, 'renews the day after coverage ends: ' + (ss && ss.days));
  ok(jd && jd.prem === 24000 && jd.type === 'Individual' && jd.mode === 'Annual', 'person: annual bill, Individual: ' + JSON.stringify(jd));
  t = await view();
  ok(/Live from Karla's Maxicare Gmail/.test(t) && /2 accounts from 4 bills/.test(t), 'bar counts accounts and bills');
  ok(/1 account has no member count yet/.test(t) && /1 account whose coverage ended/.test(t), 'notes on lives and ended accounts');
  ok(/SAMPLE SOURCE PH OPC/.test(t) && /JUANA DELA CRUZ/.test(t), 'accounts listed on the page');
  ok(/₱144K/.test(t), 'whole-year premium total shows ₱144K');

  // a new statement arrives while the page is open: picked up without a reload
  await p.evaluate(() => window.__fakeRemote('mailbill/bs_BS9100000009', { kind: 'statement', id: 'bs_BS9100000009', no: 'BS9100000009', account_no: '9700000109', account: 'NEW CAFE GROUP INC.', statement_on: new Date().toISOString().slice(0, 10), total: 30000, coverage: { from: '2026-12-01', to: '2027-11-30' }, billing: { from: '2026-12-01', to: '2027-02-28' }, provider: 'Maxicare', v: 1 }));
  await p.waitForTimeout(1500);
  t = await p.evaluate(() => document.querySelector('#content').innerText);
  ok(/NEW CAFE GROUP INC\./.test(t) && /3 accounts/.test(t), 'new email shows on its own');
  r = await rows();
  ok(r.find(x => x.n === 'NEW CAFE GROUP INC.').prem === 120000, 'quarterly bill x 4');

  // Refresh: data written without a live update still comes in
  await p.evaluate(() => { const st = window.__fakeState; st.docs['mailbill/bs_BS9100000010'] = { kind: 'statement', id: 'bs_BS9100000010', no: 'BS9100000010', account_no: '9700000110', account: 'QUIET LANE CORP.', statement_on: new Date().toISOString().slice(0, 10), total: 1000, coverage: { from: '2026-11-01', to: '2027-10-31' }, billing: { from: '2026-11-01', to: '2026-11-30' }, provider: 'Maxicare', v: 1 }; window.__fakeSave(); });
  await p.click('[data-cs="refresh"]');
  await p.waitForTimeout(1500);
  t = await p.evaluate(() => document.querySelector('#content').innerText);
  ok(/QUIET LANE CORP\./.test(t) && /4 accounts/.test(t), 'Refresh reads the latest from the database');

  // fix an account type; it is saved for everyone
  await p.click('[data-cs="types"]');
  await p.selectOption('select[data-cstype="maxicare#9700000102"]', 'Family');
  await p.waitForTimeout(800);
  r = await rows();
  ok(r.find(x => x.n === 'JUANA DELA CRUZ').type === 'Family', 'account type changed on the page');
  const saved = await p.evaluate(() => window.__fakeState.docs['meta/clienttypes']);
  ok(saved && saved.map && saved.map['maxicare#9700000102'] === 'Family', 'account type saved to meta/clienttypes');
  ok(!(await p.evaluate(() => JSON.stringify(CLIENTS))).match(/@/), 'no email addresses in Client stats');
  // per company and per product (Paolo, 2026-12-01): companies from Settings > Companies, products as in Billing & SOA
  await p.click('[data-cs="types"]'); // close Fix account types
  t = await view();
  const coChips = await p.evaluate(() => [...document.querySelectorAll('[data-ex="clco"]')].map(b => b.dataset.v).join(','));
  ok(/Oona/.test(coChips) && /PhilPlans/.test(coChips) && /^all,/.test(coChips), 'company options come from Settings > Companies: ' + coChips);
  await p.click('[data-ex="clco"][data-v="Maxicare"]');
  const ppChips = await p.evaluate(() => [...document.querySelectorAll('[data-ex="clpp"]')].map(b => b.dataset.v).join(','));
  ok(/LifesavER/.test(ppChips) && /PRIMA/.test(ppChips) && /Corporate/.test(ppChips) && !/Teachers/.test(ppChips), 'Maxicare products: ' + ppChips);
  await p.click('[data-ex="clpp"][data-v="SME"]');
  t = await p.evaluate(() => document.querySelector('#content').innerText);
  ok(/Maxicare · SME · Whole year/i.test(t) && /SAMPLE SOURCE PH OPC/.test(t) && !/JUANA DELA CRUZ/.test(t), 'Maxicare SME shows only the SME account');
  await p.click('[data-ex="clco"][data-v="IMS"]');
  const ims = await p.evaluate(() => [...document.querySelectorAll('[data-ex="clpp"]')].map(b => b.dataset.v).join(','));
  t = await p.evaluate(() => document.querySelector('#content').innerText);
  ok(/Teachers/.test(ims) && /Government Offices/.test(ims) && /No accounts match these filters/.test(t), 'IMS lists Teachers and Government Offices, and has no accounts yet');
  await p.click('[data-ex="clco"][data-v="all"]');

  // demo keeps its sample accounts
  console.log('ERRORS', JSON.stringify(errs));
  await b.close();
  process.exit(fails || errs.length ? 1 : 0);
})();
