// Proposal generator on app.ask-karla.com: the approved proposal becomes an Outlook draft with every file attached,
// through the z1-outlook server function (mocked here). Same setup as e2e.cjs, then: node hosted/tests/outlook_draft_e2e.cjs
// The client below is made up.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const errs = []; let fails = 0;
  p.on('pageerror', e => errs.push(e.stack.split('\n').slice(0, 3).join(' | ')));
  const ok = (c, s) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', s); };
  // cdnjs may be out of reach where this runs; a stand-in html2pdf returns a small PDF blob
  await p.route('**/html2pdf.bundle.min.js', r => r.fulfill({ contentType: 'text/javascript', body: 'window.html2pdf=function(){var c={set:function(){return c},from:function(){return c},outputPdf:function(){return Promise.resolve(new Blob(["%PDF-1.4 test"],{type:"application/pdf"}))}};return c};' }));
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForSelector('#z1mode [data-z1mode="live"]', { timeout: 20000 });
  await p.evaluate(() => document.querySelector('#z1mode [data-z1mode="live"]').click());
  await p.waitForSelector('#z1hForm', { timeout: 15000 });
  await p.fill('#z1hE', 'paolo@ask-karla.com'); await p.fill('#z1hP', 'paolo-pass-123');
  await p.evaluate(() => document.getElementById('z1hForm').requestSubmit());
  await p.waitForFunction(() => window.Z1Auth && window.Z1Auth.me && window.Z1Auth.me() && window.Z1Host.outlook, null, { timeout: 30000 });
  await p.waitForTimeout(1500);

  // the server function, mocked: record every call
  await p.evaluate(() => {
    window.__ol = [];
    const inv = Z1Host.sb.functions.invoke;
    Z1Host.sb.functions.invoke = function (name, o) {
      if (name !== 'z1-outlook') return inv.apply(this, arguments);
      const bd = o.body; window.__ol.push({ action: bd.action, name: bd.name, size: bd.size, inline: bd.inline, cid: bd.cid, start: bd.start, len: bd.b64 ? bd.b64.length : 0, html: bd.html, to: bd.to, subject: bd.subject });
      if (bd.action === 'create') return Promise.resolve({ data: { id: 'AAMkTestDraftId0000000001', webLink: 'https://outlook.office365.com/owa/?ItemID=x' }, error: null });
      if (bd.action === 'upload') return Promise.resolve({ data: { uploadUrl: 'https://outlook.office.com/api/v2.0/upload/x' }, error: null });
      return Promise.resolve({ data: { ok: true }, error: null });
    };
  });

  await p.evaluate(() => { S.view = 'propgen'; render(); });
  await p.click('[data-pg="co"][data-v="Maxicare"]');
  await p.click('[data-pg="type"][data-v="Individual"]');
  await p.waitForSelector('#pg-region', { timeout: 30000 });
  await p.selectOption('#pg-region', 'NCR'); await p.waitForTimeout(300);
  await p.selectOption('#pg-prov', { index: 1 }); await p.waitForTimeout(300);
  await p.selectOption('#pg-city', { index: 1 }); await p.waitForTimeout(300);
  await p.fill('#pg-name', 'Test Client'); await p.fill('#pg-age', '30'); await p.fill('#pg-email', 'test.client@example.com');
  await p.evaluate(() => { const f = document.querySelector('[data-pgform]'); f.requestSubmit(); });
  await p.waitForFunction(() => S.data.approvals && S.data.approvals.some(a => a.pg && a.state === 'waiting'), null, { timeout: 60000 });
  ok(true, 'proposal checked and waiting in Approvals');
  await p.evaluate(() => { S.data.approvals.find(a => a.pg).state = 'approved'; });
  await p.waitForFunction(() => window.__ol.length && /email is in Karla's Outlook Drafts/.test(document.querySelector('#content').innerText), null, { timeout: 120000 });

  const calls = await p.evaluate(() => window.__ol);
  const cr = calls.find(c => c.action === 'create');
  ok(cr && cr.to === 'test.client@example.com' && /Maxicare Individual Plan Proposal/.test(cr.subject), 'draft made for the client with the right subject');
  ok(cr && /cid:z1sig/.test(cr.html) && cr.html.indexOf('cid:z1sig') < cr.html.indexOf('Please consider the environment'), 'signature image sits above "Please consider the environment"');
  const sig = calls.find(c => c.cid === 'z1sig');
  ok(sig && sig.inline === true, 'signature image attached inline');
  const names = calls.filter(c => (c.action === 'attach' && !c.inline) || c.action === 'upload').map(c => c.name);
  console.log('   files:', names.join(' | '));
  ok(names.length === 4 && /Pubmat/i.test(names[0]) && /Test Client_30_MyMaxicare\.pdf/.test(names[1]) && /Primer/.test(names[2]) && /PCCs/.test(names[3]), 'all 4 files in order: pubmat, proposal PDF, primer, PCCs');
  const big = calls.filter(c => c.action === 'upload');
  ok(big.length >= 1 && calls.filter(c => c.action === 'chunk').every(c => c.len <= 4 * 1024 * 1024), 'files over 3 MB go up in parts under 4 MB (' + big.map(c => c.name + ' ' + c.size).join(', ') + ')');
  const txt = await p.evaluate(() => document.querySelector('#content').innerText);
  ok(/with 4 of 4 files attached and Karla's signature image in place/.test(txt), 'page says 4 of 4 files attached with the signature');
  ok(await p.evaluate(() => S.data.approvals.find(a => a.pg).state === 'sent'), 'approval marked drafted');
  console.log(errs.length ? 'ERRORS ' + errs.join('\n') : 'no page errors');
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
