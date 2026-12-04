// App health on app.ask-karla.com checks the app's own server, not Claude connectors (Paolo, 2026-12-04: "whenever i
// click check now button in the app health, most of the connections return open in claude").
// Same setup as e2e.cjs, then: node hosted/tests/hostedhealth_e2e.cjs
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  let fails = 0; const ok = (c, s) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', s); };
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForSelector('#z1mode [data-z1mode="live"]', { timeout: 20000 });
  await p.evaluate(() => document.querySelector('#z1mode [data-z1mode="live"]').click());
  await p.waitForSelector('#z1hForm', { timeout: 15000 });
  await p.fill('#z1hE', 'paolo@ask-karla.com'); await p.fill('#z1hP', 'paolo-pass-123');
  await p.evaluate(() => document.getElementById('z1hForm').requestSubmit());
  await p.waitForFunction(() => window.Z1Auth && Z1Auth.me() && window.__z1HostHealth, null, { timeout: 30000 });
  await p.waitForTimeout(1500);

  // server functions, mocked; a stale "Open in Claude" result is saved first, like the live app had
  await p.evaluate(async () => {
    window.__calls = [];
    const R = (status, body) => Promise.resolve({ data: null, error: { context: new Response(JSON.stringify(body), { status }) } });
    Z1Host.sb.functions.invoke = function (name, o) {
      const bd = o.body || {}; __calls.push(name + ':' + (bd.action || bd.op || bd.tool));
      if (name === 'z1-outlook') return Promise.resolve({ data: { ok: true, mailbox: 'karla@ask-karla.com' }, error: null });
      if (name === 'z1-firecrawl') return R(400, { error: "That isn't allowed." });
      if (name === 'z1-admin') return R(400, { error: 'Use an @ask-karla.com email.' });
      if (name === 'z1-ai' && bd.op === 'status') return Promise.resolve({ data: { providers: { anthropic: false, openai: true, gemini: false }, provider: 'openai', model: 'gpt-4o-mini' }, error: null });
      if (name === 'z1-ai') return R(502, { error: 'You exceeded your current quota, please check your plan and billing details.', code: 'upstream_error' });
      return R(404, { message: 'Requested function was not found' });
    };
    await Z1Host.sb.from('app_docs').upsert({ path: 'meta/mailsync', data: { at: new Date(Date.now() - 7 * 60000).toISOString(), saved: 3 } });
  });
  await p.evaluate(() => { go('health'); });
  await p.waitForTimeout(400);
  await p.evaluate(() => document.querySelector('[data-act="hcheck"]').click());
  await p.waitForFunction(() => !document.querySelector('[data-act="hcheck"][disabled]') && liveRows().filter(x => x.on).every(x => x.st), null, { timeout: 20000 });
  await p.waitForTimeout(300);
  const st = await p.evaluate(() => { const o = {}; liveRows().forEach(x => o[x.id] = x.st); return o; });
  const html = await p.evaluate(() => document.getElementById('content').innerHTML);
  ok(!/Open in Claude/.test(html), 'No "Open in Claude" anywhere on App health');
  ok(st.la_mail && st.la_mail.ok && /karla@ask-karla\.com/.test(st.la_mail.msg), 'Email (Outlook) checked through z1-outlook: ' + (st.la_mail && st.la_mail.msg));
  ok(st.la_gmail && st.la_gmail.ok && /7 min ago/.test(st.la_gmail.msg), 'Email (Gmail) checked from the last Gmail sync: ' + (st.la_gmail && st.la_gmail.msg));
  ok(st.la_ai && !st.la_ai.ok && /ChatGPT/.test(st.la_ai.msg) && /no API credit/.test(st.la_ai.msg), 'AI brain shows the real ChatGPT error: ' + (st.la_ai && st.la_ai.msg));
  ok(st.la_data && st.la_data.ok, 'Sign-in and shared data checked: ' + (st.la_data && st.la_data.msg));
  ok(st.la_leads && st.la_leads.ok, 'Leads search checked through z1-firecrawl: ' + (st.la_leads && st.la_leads.msg));
  ok(st.la_admin && st.la_admin.ok, 'Users admin checked through z1-admin: ' + (st.la_admin && st.la_admin.msg));
  ok(['la_cal', 'la_gcal', 'la_files', 'la_gdrive', 'la_crm', 'la_msgr', 'la_social', 'la_canva'].every(id => st[id] && st[id].na), 'GHL, Google, OneDrive, Canva rows say claude.ai only');
  ok(/claude\.ai only/.test(html), 'Badge reads "claude.ai only"');
  const tools = await p.evaluate(() => healthChecks().filter(x => x[0] === 'Tools connected')[0]);
  ok(tools && tools[1] === false && /1 of 6 not connected: AI brain\./.test(tools[2]) && /8 only work in the claude\.ai copy/.test(tools[2]), 'Tools connected counts only real failures: ' + (tools && tools[2]));
  ok(/5 of 6 connected/.test(html), 'Connections card says 5 of 6 connected');
  const calls = await p.evaluate(() => __calls.join(','));
  ok(!/z1-firecrawl:firecrawl_search|z1-outlook:create/.test(calls), 'Checks never search or make drafts: ' + calls);

  // a stale Gmail sync and a missing function are reported as such
  await p.evaluate(async () => {
    await Z1Host.sb.from('app_docs').upsert({ path: 'meta/mailsync', data: { at: new Date(Date.now() - 3 * 864e5).toISOString(), saved: 0 } });
    const inv = Z1Host.sb.functions.invoke;
    Z1Host.sb.functions.invoke = function (name, o) { if (name === 'z1-outlook') return Promise.resolve({ data: null, error: { context: new Response('{"code":"NOT_FOUND","message":"Requested function was not found"}', { status: 404 }) } }); return inv.apply(this, arguments); };
  });
  await p.evaluate(() => Promise.all([liveTest('la_gmail', true), liveTest('la_mail', true)]));
  const st2 = await p.evaluate(() => ({ g: liveRows().filter(x => x.id === 'la_gmail')[0].st, m: liveRows().filter(x => x.id === 'la_mail')[0].st }));
  ok(!st2.g.ok && /stopped/.test(st2.g.msg), 'Old Gmail sync fails: ' + st2.g.msg);
  ok(!st2.m.ok && /isn't deployed/.test(st2.m.msg), 'Missing z1-outlook says so: ' + st2.m.msg);

  // Accesses page on hosted
  await p.evaluate(() => go('accesses')); await p.waitForTimeout(300);
  const acc = await p.evaluate(() => document.getElementById('content').innerText);
  ok(/call to this app's server/.test(acc) && /Leads search \(Firecrawl\)/.test(acc) && !/Open in Claude/.test(acc), 'Accesses explains the server checks and lists the new rows');
  ok(!errs.length, 'No page errors ' + errs.join(' | '));
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})();
