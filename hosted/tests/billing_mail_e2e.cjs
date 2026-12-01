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
  ok(/Billed, 20\d\d/i.test(txt) && /Whole year/.test(txt) && /Semi-annual/.test(txt) && /Still unpaid by clients/i.test(txt) && /Needs action/.test(txt) && /Match 1 receipt/i.test(txt) && !/2307 to collect/i.test(txt) && /Month by month/i.test(txt), 'money flow, action list (only what has something) and one receipt to match');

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

  // a commission payout: lines tie to SOAs by the Maxicare receipt number, else by the only paid SOA of that account
  const dv = { kind: 'disbursement', id: 'dv_2004000001', no: '2004000001', voucher_on: '2026-11-26', credited_on: '2026-11-28', credited: 1520, gross: 1600, vat: 0, ewt: 80, net: 1520,
    lines: [{ ref: 'AR9000000500', account: 'SAMPLE SOURCE PH OPC', amount: 900, vat: 0, ewt: 45, net: 855 }, { ref: 'MH400001', account: 'EXAMPLE TRADING INCORPORATED', amount: 200, vat: 0, ewt: 10, net: 190 }, { ref: 'AR9999999999', account: 'NOBODY HERE CORP', amount: 500, vat: 0, ewt: 25, net: 475 }],
    url: 'https://mail.google.com/mail/?#all/dv1', seen: '2026-11-28T02:00:00.000Z', provider: 'Maxicare', v: 1 };
  await p.evaluate((d) => window.__fakeRemote('mailbill/dv_2004000001', d), dv);
  await p.waitForTimeout(2000);
  const s1c = await soa('BS9000000001'), s3c = await soa('BS9000000003');
  const po = await p.evaluate(() => JSON.parse(localStorage.getItem('zero1office-billing:v1')).payouts.filter(d => d.reference === '2004000001'));
  ok(po.length === 1 && po[0].id === 'mxdv_2004000001' && po[0].gross_amount === 1600 && po[0].withholding_amount === 80 && po[0].net_amount === 1520 && po[0].received_on === '2026-11-28', 'payout recorded from the payment notification: ' + JSON.stringify(po[0] && { g: po[0].gross_amount, n: po[0].net_amount, r: po[0].received_on }));
  ok(s1c.disbursement_id === 'mxdv_2004000001' && s1c.commission_amount === 900 && s1c.stage === 'receipt_due', 'commission tied to BS…001 by its AR number; Karla\'s receipt now due: ' + s1c.stage);
  ok(s3c.disbursement_id === 'mxdv_2004000001' && s3c.commission_amount === 200, 'commission tied to Example Trading by account name');
  txt = await view();
  ok(/Commission received, 20\d\d/i.test(txt) && /1 need Karla's receipt/i.test(txt), 'commission tile shows the payout and the receipt Karla owes');
  // expected commission: estimated from the payouts until Karla sets a rate, then her rate
  ok(/Maxicare at 9\.3\d*%, estimated from payouts/.test(txt), 'expected commission uses a rate estimated from payouts: ' + (txt.match(/Maxicare at [^\n]*/) || [''])[0]);
  await p.evaluate(() => document.querySelector('[data-z1="rates"]').click());
  await p.waitForSelector('#z1rate-LifesavER');
  const corp = await p.evaluate(() => [...document.querySelectorAll('#z1rate-Corporate option')].map(o => o.textContent).join(','));
  const labels = await p.evaluate(() => document.querySelector('[data-z1form="rates"]').innerText);
  ok(corp === 'Not set,7%,6%,5%' && /Prepaid/.test(labels) && /LifesavER/.test(labels) && /PRIMA/.test(labels) && !/Teachers|Government Offices|Any other product/.test(labels) && !(await p.$('#z1rate-Prepaid')), 'Maxicare rates: Prepaid is LifesavER and PRIMA, Corporate is 7%, 6% or 5%, no Teachers or Government: ' + corp);
  const chipsR = await p.evaluate(() => [...document.querySelectorAll('[data-z1="rco"]')].map(b => b.dataset.v).join(','));
  ok(/Oona/.test(chipsR) && /PhilPlans/.test(chipsR), 'rates company list comes from Settings > Companies: ' + chipsR);
  await p.fill('#z1rate-LifesavER', '10');
  await p.fill('#z1newprod', 'Test Plan');
  await p.evaluate(() => document.querySelector('[data-z1="addprod"]').click());
  await p.waitForSelector('#z1rate-Test_Plan');
  ok(await p.inputValue('#z1rate-LifesavER') === '10', 'Add product keeps the rate typed before it');
  await p.evaluate(() => document.querySelector('[data-z1="delprod"][data-v="Test Plan"]').click());
  await p.waitForTimeout(200);
  ok(!(await p.$('#z1rate-Test_Plan')), 'Remove takes the added product off');
  await p.evaluate(() => document.querySelector('[data-z1="rco"][data-v="IMS"]').click());
  const ims = await p.evaluate(() => document.querySelector('[data-z1form="rates"]').innerText);
  ok(/Teachers/.test(ims) && /Groups/.test(ims) && /Government Offices/.test(ims), 'IMS lists Teachers, Groups and Government Offices');
  await p.evaluate(() => document.querySelector('[data-z1="rco"][data-v="Oona"]').click());
  const oona = await p.evaluate(() => document.querySelector('[data-z1form="rates"]').innerText);
  ok(/No products for Oona yet/.test(oona) && !!(await p.$('[data-z1="addprod"]')), 'Oona has no preset products, only Add product');
  await p.evaluate(() => document.querySelector('[data-z1="rco"][data-v="Maxicare"]').click());
  await p.waitForSelector('#z1rate-LifesavER');
  await p.evaluate(() => document.querySelector('[data-z1form="rates"]').requestSubmit());
  await p.waitForTimeout(300);
  const rates = await p.evaluate(() => (JSON.parse(localStorage.getItem('zero1office-billing:v1')).cfg || {}).rates);
  await p.evaluate(() => { const c = document.querySelector('[data-z1="close"]'); if (c) c.click(); });
  const id2 = (await soa('BS9000000002')).id;
  const setProduct = async (v) => {
    await p.evaluate((id) => document.querySelector('[data-z1="opensoa"][data-id="' + id + '"]').click(), id2);
    await p.evaluate((id) => document.querySelector('[data-z1="editsoa"][data-id="' + id + '"]').click(), id2);
    await p.waitForSelector('#z1f-product');
    await p.fill('#z1f-product', v);
    await p.evaluate(() => document.querySelector('[data-z1form="soa"]').requestSubmit());
    await p.waitForTimeout(300);
    await p.evaluate(() => { const c = document.querySelector('[data-z1="close"]'); if (c) c.click(); });
  };
  await setProduct('Maxicare LifeSaver ER');
  txt = await view();
  ok(rates && rates.Maxicare && rates.Maxicare.LifesavER === 0.1 && /Commission expected\s*₱\s?500\.00/i.test(txt) && /1 Maxicare rate set/i.test(txt), 'Karla\'s 10% LifesavER rate fills Commission expected on the open SOA: ' + (txt.match(/Commission expected[^\n]*\n[^\n]*/i) || [''])[0]);
  // a Corporate SOA uses the Corporate rate
  await setProduct('HMO – Corporate');
  await p.evaluate(() => { document.querySelector('[data-z1="rates"]').click(); });
  await p.waitForSelector('#z1rate-Corporate');
  await p.evaluate(() => { document.getElementById('z1rate-Corporate').value = '6'; document.querySelector('[data-z1form="rates"]').requestSubmit(); });
  await p.waitForTimeout(300);
  await p.evaluate(() => { const c = document.querySelector('[data-z1="close"]'); if (c) c.click(); });
  // one dashboard per company; no email = no data, and an Add email button
  await p.evaluate(() => document.querySelector('[data-z1="co"][data-v="Medicard"]').click());
  txt = await view();
  ok(/No email connected for Medicard yet/.test(txt) && !/Billed, 20/i.test(txt) && /No Medicard SOAs yet/.test(txt), 'Medicard dashboard is empty until an email is added');
  await p.evaluate(() => document.querySelector('[data-z1="addmail"]').click());
  await p.waitForSelector('#z1mail');
  await p.fill('#z1mail', 'billing-test@example.com');
  await p.evaluate(() => document.querySelector('[data-z1form="mail"]').requestSubmit());
  await p.waitForTimeout(300);
  await p.evaluate(() => { const c = document.querySelector('[data-z1="close"]'); if (c) c.click(); });
  const cfg = await p.evaluate(() => JSON.parse(localStorage.getItem('zero1office-billing:v1')).cfg);
  txt = await view();
  ok(cfg.mail.Medicard && cfg.mail.Medicard[0].email === 'billing-test@example.com' && /Reading from billing-test@example.com/.test(txt) && /waiting for the first email/.test(txt), 'Add email saves the Medicard mailbox and the dashboard waits for real emails');
  await p.evaluate(() => document.querySelector('[data-z1="co"][data-v="Maxicare"]').click());
  txt = await view();
  ok(/Commission expected\s*₱\s?300\.00/i.test(txt), 'the Corporate SOA uses the 6% Corporate rate: ' + (txt.match(/Commission expected[^\n]*\n[^\n]*/i) || [''])[0]);
  // period options and stepping back
  await p.evaluate(() => document.querySelector('[data-z1="mper"][data-v="month"]').click());
  const mon = await p.evaluate(() => document.querySelector('[data-z1="moff"]').nextElementSibling.textContent);
  await p.evaluate(() => document.querySelector('[data-z1="moff"][data-v="1"]').click());
  const mon2 = await p.evaluate(() => document.querySelector('[data-z1="moff"]').nextElementSibling.textContent);
  txt = await view();
  ok(mon !== mon2 && /Commission received, Nov|Commission received, [A-Z][a-z]{2} 20/i.test(txt), 'monthly view steps back a month: ' + mon + ' → ' + mon2);
  await p.evaluate(() => document.querySelector('[data-z1="mper"][data-v="quarter"]').click());
  txt = await view(); ok(/Commission received, Q\d 20\d\d/i.test(txt), 'quarterly label');
  await p.evaluate(() => document.querySelector('[data-z1="mper"][data-v="half"]').click());
  txt = await view(); ok(/Commission received, (Jan–Jun|Jul–Dec) 20\d\d/i.test(txt), 'semi-annual label');
  await p.evaluate(() => document.querySelector('[data-z1="mper"][data-v="year"]').click());
  await p.evaluate(() => { document.querySelector('[data-z1="tab"][data-v="payouts"]').click(); });
  await p.waitForTimeout(300);
  await p.evaluate(() => { const r = document.querySelector('[data-z1="openpayout"][data-id="mxdv_2004000001"]'); if (r) r.click(); });
  await p.waitForTimeout(300);
  const modal = await p.evaluate(() => (document.getElementById('z1Scrim') || {}).innerText || '');
  ok(/analysis sheet/i.test(modal) && /NOBODY HERE CORP/.test(modal) && /Not linked/.test(modal) && /BS9000000001/.test(modal), 'payout shows the analysis-sheet lines and the one left to link');
  await p.evaluate(() => { const c = document.querySelector('[data-z1="close"]'); if (c) c.click(); });
  await p.evaluate((d) => window.__fakeRemote('mailbill/dv_2004000001', Object.assign({}, d, { seen: '2026-11-29T02:00:00.000Z' })), dv);
  await p.waitForTimeout(2000);
  const B0 = await p.evaluate(() => JSON.parse(localStorage.getItem('zero1office-billing:v1')));
  ok(B0.payouts.filter(d => d.reference === '2004000001').length === 1 && B0.events.filter(e => /voucher 2004000001/.test(e.body)).length === 2, 'the same payout email again adds nothing');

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
