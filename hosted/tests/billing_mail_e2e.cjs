// Billing & SOA updated from Karla's Maxicare billing emails (addon.js "Billing emails", docs mailbill/<id> written by z1-mail).
// Same setup as e2e.cjs, then: node hosted/tests/billing_mail_e2e.cjs
// All names and numbers below are made up.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const errs = []; let fails = 0;
  p.on('pageerror', e => errs.push(e.stack.split('\n').slice(0, 3).join(' | ')));
  const ok = (c, s) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', s); };
  const soa = (no) => p.evaluate((n) => { const B = JSON.parse(localStorage.getItem('zero1office-billing:v1')); return B.soas.find(s => s.soa_no === n) || null; }, no);
  const view = () => p.evaluate(() => { S.view = 'billing'; render(); return document.querySelector('#content').innerText; });
  const ready = () => p.waitForFunction(() => window.Z1Auth && window.Z1Auth.me && window.Z1Auth.me(), null, { timeout: 30000 });
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForSelector('#z1mode [data-z1mode="live"]', { timeout: 20000 });
  await p.evaluate(() => document.querySelector('#z1mode [data-z1mode="live"]').click());
  await p.waitForSelector('#z1hForm', { timeout: 15000 });
  await p.fill('#z1hE', 'paolo@ask-karla.com'); await p.fill('#z1hP', 'paolo-pass-123');
  await p.evaluate(() => document.getElementById('z1hForm').requestSubmit());
  await ready(); await p.waitForTimeout(1500);
  ok(/Find SOAs in Gmail/.test(await view()), 'before any synced email, the old Gmail button shows');

  const seen = '2026-11-01T02:00:00.000Z';
  const docs = {
    'mailbill/bs_BS9000000001': { kind: 'statement', id: 'bs_BS9000000001', no: 'BS9000000001', account_no: '9700000001', account: 'SAMPLE SOURCE PH OPC', statement_on: '2026-10-25', due_on: '2026-11-10', total: 10000, cwt: 178.57, net_of_cwt: 9821.43, coverage: { from: '2026-11-01', to: '2026-11-30' }, billing: { from: '2026-11-01', to: '2026-11-30' }, url: 'https://mail.google.com/mail/?#all/a1', seen, provider: 'Maxicare', v: 1 },
    'mailbill/bs_BS9000000002': { kind: 'statement', id: 'bs_BS9000000002', no: 'BS9000000002', account_no: '9700000001', account: 'SAMPLE SOURCE PH OPC', statement_on: '2026-10-28', due_on: '2026-11-20', total: 5000, cwt: null, net_of_cwt: null, coverage: null, billing: null, url: null, seen, provider: 'Maxicare', v: 1 },
    'mailbill/bs_BS9000000003': { kind: 'statement', id: 'bs_BS9000000003', no: 'BS9000000003', account_no: '9700000002', account: 'EXAMPLE TRADING INC.', statement_on: '2026-11-20', due_on: '2026-12-10', total: 2000, cwt: null, net_of_cwt: null, coverage: null, billing: null, url: null, seen, provider: 'Maxicare', v: 1 },
    'mailbill/ar_AR9000000500': { kind: 'receipt', id: 'ar_AR9000000500', no: 'AR9000000500', account: 'Sample Source PH. OPC', paid_on: '2026-11-08', amount: 9821.43, cash: 9821.43, check: null, cwt: null, seen, provider: 'Maxicare', v: 1 },
    'mailbill/ar_AR9000000501': { kind: 'receipt', id: 'ar_AR9000000501', no: 'AR9000000501', account: 'SAMPLE SOURCE PH OPC', paid_on: '2026-11-15', amount: 178.57, cash: null, check: null, cwt: 178.57, seen, provider: 'Maxicare', v: 1 },
    'mailbill/ar_AR9000000502': { kind: 'receipt', id: 'ar_AR9000000502', no: 'AR9000000502', account: 'J. Dela Cruz', paid_on: '2026-11-22', amount: 2000, cash: 2000, check: null, cwt: null, seen, provider: 'Maxicare', v: 1 },
    'mailbill/n_msg1': { kind: 'suspension', id: 'n_msg1', no: 'BS9000000002', account_no: '9700000001', account: 'SAMPLE SOURCE PH OPC', seen: '2026-11-25T01:00:00.000Z', provider: 'Maxicare', v: 1 },
    'mailbill/n_msg2': { kind: 'followup', id: 'n_msg2', no: null, account_no: null, account: 'EXAMPLE TRADING INC.', seen: '2026-11-26T01:00:00.000Z', provider: 'Maxicare', v: 1 },
  };
  await p.evaluate((d) => { Object.keys(d).forEach(k => window.__fakeRemote(k, d[k])); window.__fakeRemote('meta/mailsync', { at: new Date().toISOString(), saved: 3, from: 'gmail', caughtUp: true }); }, docs);
  await p.waitForTimeout(2500);

  const s1 = await soa('BS9000000001'), s2 = await soa('BS9000000002'), s3 = await soa('BS9000000003');
  ok(s1 && s2 && s3, 'three statements became three Maxicare SOAs');
  ok(s1 && s1.amount === 10000 && s1.due_on === '2026-11-10' && s1.released_on === '2026-10-25' && s1.cwt_applicable && s1.cwt_amount === 178.57 && s1.net_of_cwt === 9821.43 && s1.account_no === '9700000001', 'statement fields filled: ' + JSON.stringify(s1 && { a: s1.amount, d: s1.due_on, c: s1.cwt_amount }));
  ok(s1 && s1.paid_on === '2026-11-08' && s1.provider_receipt_no === 'AR9000000500' && s1.paid_amount === 9821.43, 'receipt net of tax marked BS…001 paid with the AR number');
  ok(s1 && s1.form_2307_on === '2026-11-15' && s1.stage === 'awaiting_commission', 'the CWT receipt recorded the 2307, stage is awaiting commission: ' + (s1 && s1.stage));
  ok(s2 && !s2.paid_on && s2.suspended_on === '2026-11-25', 'suspension notice flagged on BS…002');
  ok(s3 && s3.followup_on === '2026-11-26' && !s3.paid_on, 'follow-up flagged on the Example Trading SOA');
  let txt = await view();
  ok(/Maxicare billing emails/.test(txt) && /Suspension notice/.test(txt) && /Maxicare follow-up/.test(txt), 'sync bar and flags show');
  ok(!/Find SOAs in Gmail/.test(txt), 'old Gmail button hidden once emails sync');
  ok(/Billed, last 30 days/i.test(txt) && /2307 to collect/i.test(txt) && /Match 1 receipt/i.test(txt), 'new tiles and one receipt to match');

  // match the receipt by hand
  await p.evaluate(() => document.querySelector('[data-z1="mbrcpt"]').click());
  await p.waitForSelector('[data-mbsel="ar_AR9000000502"]');
  const opts = await p.evaluate(() => [...document.querySelectorAll('[data-mbsel="ar_AR9000000502"] option')].map(o => o.textContent));
  ok(opts.some(o => /BS9000000003/.test(o)), 'the SOA with the same amount is offered');
  await p.evaluate(() => { const s = document.querySelector('[data-mbsel="ar_AR9000000502"]'); s.value = [...s.options].find(o => /BS9000000003/.test(o.textContent)).value; document.querySelector('[data-z1="mbmatch"][data-id="ar_AR9000000502"]').click(); });
  await p.waitForTimeout(500);
  const s3b = await soa('BS9000000003');
  ok(s3b.paid_on === '2026-11-22' && s3b.provider_receipt_no === 'AR9000000502', 'manual match marks it paid');
  await p.evaluate(() => document.querySelector('[data-z1="close"]').click());
  txt = await view();
  ok(!/Maxicare follow-up/.test(txt) && !/Match 1 receipt/.test(txt), 'paid SOA drops the follow-up flag; nothing left to match');

  // an edit stays when the same statement comes again with another amount
  await p.evaluate(() => { const B = JSON.parse(localStorage.getItem('zero1office-billing:v1')); B.soas.find(s => s.soa_no === 'BS9000000002').amount = 4800; localStorage.setItem('zero1office-billing:v1', JSON.stringify(B)); });
  await p.waitForTimeout(1600); await p.reload(); await ready(); await p.waitForTimeout(2500);
  await p.evaluate((d) => window.__fakeRemote('mailbill/bs_BS9000000002', Object.assign({}, d, { total: 5100 })), docs['mailbill/bs_BS9000000002']);
  await p.waitForTimeout(2000);
  ok((await soa('BS9000000002')).amount === 4800, 'a changed amount is not overwritten by the email');
  const B = await p.evaluate(() => JSON.parse(localStorage.getItem('zero1office-billing:v1')));
  ok(B.soas.length === 3, 'no duplicates after a reload: ' + B.soas.length);
  const notes = B.events.filter(e => /AR9000000500/.test(e.body)).length;
  ok(notes === 1, 'each receipt is applied once: ' + notes);
  ok(!JSON.stringify(B).includes('@'), 'no email addresses kept in the tracker');
  console.log('ERRORS', errs);
  await b.close(); process.exit(fails || errs.length ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
