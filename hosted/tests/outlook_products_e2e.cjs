// Every Maxicare product's files reach the Outlook draft on app.ask-karla.com (files/std, Paolo 2026-12-01).
// Same setup as e2e.cjs, then: node hosted/tests/outlook_products_e2e.cjs   (Microsoft is mocked; clients are made up)
const { chromium } = require('playwright');
const CASES = [
  { type: 'Prepaid', n: 2 },
  { type: 'SME', opt: 'starter', n: 4 },
  { type: 'SME', opt: 'group', n: 4 },
  { type: 'SME', opt: 'small', n: 4 },
  { type: 'SME', opt: 'rated', n: 4 },
  { type: 'Corporate', n: 5 },
  { type: 'MPlus vs Corporate', n: 8 },
];
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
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
  await p.waitForFunction(() => window.Z1Auth && window.Z1Auth.me && window.Z1Auth.me() && window.Z1Host.outlook, null, { timeout: 30000 });
  await p.waitForTimeout(1500);
  await p.evaluate(() => {
    const inv = Z1Host.sb.functions.invoke;
    Z1Host.sb.functions.invoke = function (name, o) {
      if (name !== 'z1-outlook') return inv.apply(this, arguments);
      const bd = o.body; if (bd.html) window.__olHtml = bd.html; window.__ol.push({ action: bd.action, name: bd.name, inline: bd.inline });
      if (bd.action === 'create') return Promise.resolve({ data: { id: 'AAMkTestDraftId0000000001', webLink: '' }, error: null });
      if (bd.action === 'upload') return Promise.resolve({ data: { uploadUrl: 'https://outlook.office.com/api/v2.0/upload/x' }, error: null });
      return Promise.resolve({ data: { ok: true }, error: null });
    };
  });
  for (const c of CASES) {
    const label = c.type + (c.opt ? ' ' + c.opt : '');
    await p.evaluate(() => { window.__ol = []; S.view = 'propgen'; render(); });
    if (await p.$('[data-pg="new"]')) await p.click('[data-pg="new"]');
    await p.click('[data-pg="co"][data-v="Maxicare"]');
    await p.click('[data-pg="type"][data-v="' + c.type + '"]');
    if (c.opt) await p.click('[data-pg="smeopt"][data-v="' + c.opt + '"]');
    await p.fill('#pg-name', 'Test Client');
    if (await p.$('#pg-org')) await p.fill('#pg-org', 'Sample Trading Inc.');
    await p.fill('#pg-email', 'test.client@example.com');
    await p.evaluate(() => document.querySelector('[data-pgform]').requestSubmit());
    await p.waitForFunction(() => S.data.approvals && S.data.approvals.some(a => a.pg && a.state === 'waiting'), null, { timeout: 60000 });
    await p.evaluate(() => { S.data.approvals.find(a => a.pg && a.state === 'waiting').state = 'approved'; });
    await p.waitForFunction(() => /email is in Karla's Outlook Drafts/.test(document.querySelector('#content').innerText), null, { timeout: 120000 });
    if (c.opt) { const want = { starter: '3–9', group: '10–19', small: '20–99' }[c.opt] || '10–99'; const body = await p.evaluate(() => (window.__olHtml || '')); ok(body.indexOf('headcount of ' + want + ' employees') >= 0, label + ': email says ' + want + ' employees'); }
    const links = await p.evaluate(() => { const d = document.createElement('div'); d.innerHTML = window.__olHtml || '';
      const ql = [...d.querySelectorAll('p')].find(x => /QUICK LINKS/.test(x.textContent)); const items = ql && ql.nextElementSibling ? [...ql.nextElementSibling.children] : [];
      const bare = [...d.querySelectorAll('li, p')].filter(x => /(Working File|ACU\/PEME)/.test(x.textContent) && !x.querySelector('a') && !x.querySelector('li'));
      return { ql: items.length, qlLinked: items.filter(li => { const a = li.querySelector('a'); return a && /^https:\/\//.test(a.getAttribute('href')); }).length, bare: bare.map(x => x.textContent),
        bad: [...d.querySelectorAll('a')].map(a => a.getAttribute('href')).filter(h => !/^(https:\/\/|mailto:|tel:)/.test(h || '')) }; });
    if (c.type === 'SME' || c.type === 'MPlus vs Corporate') ok(links.ql === 4 && links.qlLinked === 4, label + ': Quick Links & Resources has 4 working links (' + links.qlLinked + '/' + links.ql + ')');
    ok(!links.bare.length && !links.bad.length, label + ': every link in the email is clickable' + (links.bare.length || links.bad.length ? ' ' + JSON.stringify(links) : ''));
    const names = await p.evaluate(() => window.__ol.filter(x => (x.action === 'attach' && !x.inline) || x.action === 'upload').map(x => x.name));
    const txt = await p.evaluate(() => document.querySelector('#content').innerText);
    console.log('   ' + label + ':', names.join(' | '));
    ok(names.length === c.n && new RegExp('with ' + c.n + ' of ' + c.n + ' files attached').test(txt) && !/Attach these yourself/.test(txt), label + ': all ' + c.n + ' files attached');
    ok(names.every(n => /\.(pdf|xlsx|jpg|png)$/i.test(n)), label + ': every file name has its extension');
  }
  console.log(errs.length ? 'ERRORS ' + errs.join('\n') : 'no page errors');
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
