// Proposal setup (Paolo, 2026-12-03): companies, plan types, form questions, plan options, email templates, attachments,
// signature and rates are changed in the app, saved to the shared db (meta/pgcfg) and used by the Proposal generator.
// Same setup as e2e.cjs, then: node hosted/tests/pgsetup_e2e.cjs   (Microsoft is mocked; clients are made up)
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const errs = []; let fails = 0;
  p.on('pageerror', e => errs.push(e.stack.split('\n').slice(0, 3).join(' | ')));
  const ok = (c, s) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', s); };
  const click = (sel) => p.evaluate((s) => { const el = document.querySelector(s); if (!el) throw new Error('no ' + s); el.click(); }, sel);
  const text = () => p.evaluate(() => document.querySelector('#content').innerText);
  const saved = () => p.evaluate(() => { const d = window.__fakeState.docs['meta/pgcfg']; return d ? JSON.parse(JSON.stringify(d)) : null; });
  const waitSaved = (fn) => p.waitForFunction(fn, null, { timeout: 15000 });
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForSelector('#z1mode [data-z1mode="live"]', { timeout: 20000 });
  await click('#z1mode [data-z1mode="live"]');
  await p.waitForSelector('#z1hForm', { timeout: 15000 });
  await p.fill('#z1hE', 'paolo@ask-karla.com'); await p.fill('#z1hP', 'paolo-pass-123');
  await p.evaluate(() => document.getElementById('z1hForm').requestSubmit());
  await p.waitForFunction(() => window.Z1Auth && window.Z1Auth.me && window.Z1Auth.me() && window.Z1Host.outlook && window.Z1PG, null, { timeout: 30000 });
  await p.waitForTimeout(1500);

  // built-in templates survive the editor's cleaning and fill back to the same email the generator makes
  const same = await p.evaluate(() => {
    const out = [];
    [['Maxicare', 'Individual'], ['Maxicare', 'Family'], ['Maxicare', 'Prepaid'], ['Maxicare', 'SME', 'starter'], ['Maxicare', 'SME', 'mplus'], ['Maxicare', 'Corporate'], ['Maxicare', 'MPlus vs Corporate'], ['Medicard', 'Individual'], ['IMS', 'Corporate']].forEach(([co, ty, o]) => {
      const t = Z1PG.builtinTpl(co, ty, o);
      out.push([co + ' ' + ty + (o ? ' ' + o : ''), Z1PG.clean(t.body) === t.body, /\{\{Client name\}\}/.test(t.body), /\{\{Signature\}\}/.test(t.body)]);
    });
    return out;
  });
  same.forEach(x => ok(x[1] && x[2] && x[3], x[0] + ': built-in template keeps its formatting, with {{Client name}} and {{Signature}}'));

  // Proposal setup is a tab next to the generator
  await p.evaluate(() => { S.view = 'pgsetup'; render(); });
  ok(/Proposal setup/.test(await text()) && !!(await p.$('[data-pgsn="co"]')), 'Proposal setup page opens for a Super Admin');

  // add a company and a plan type
  await p.fill('[data-pgsn="co"]', 'FWD'); await click('[data-pgs="addco"]');
  await waitSaved(() => { const d = window.__fakeState.docs['meta/pgcfg']; return d && d.extra.some(x => x.co === 'FWD'); });
  await p.waitForSelector('[data-pgsn="type"][data-co="FWD"]');
  await p.fill('[data-pgsn="type"][data-co="FWD"]', 'Individual'); await click('[data-pgs="addtype"][data-co="FWD"]');
  await waitSaved(() => { const d = window.__fakeState.docs['meta/pgcfg']; return d && d.extra.some(x => x.co === 'FWD' && x.types.includes('Individual')); });
  ok(true, 'FWD Individual added and saved to the shared db');

  // form: a required question and a pick-list
  await p.waitForSelector('[data-pgs="tab"][data-v="form"]'); await click('[data-pgs="tab"][data-v="form"]');
  await click('[data-pgs="fadd"]'); await p.fill('[data-pgsi="flabel"][data-i="0"]', 'Occupation');
  await p.check('[data-pgsi="freq"][data-i="0"]');
  await click('[data-pgs="fadd"]'); await p.fill('[data-pgsi="flabel"][data-i="1"]', 'Payment mode wanted');
  await p.selectOption('[data-pgsi="ftype"][data-i="1"]', 'select');
  await p.fill('[data-pgsi="fopts"][data-i="1"]', 'Annual, Quarterly');
  await click('[data-pgs="savefrom"]');
  await waitSaved(() => { const d = window.__fakeState.docs['meta/pgcfg']; return d && d.prod['FWD|Individual'] && d.prod['FWD|Individual'].form && d.prod['FWD|Individual'].form.length === 2; });
  ok(true, 'Two form questions saved');

  // email template with placeholders
  await click('[data-pgs="tab"][data-v="email"]');
  await p.fill('[data-pgsi="subject"]', 'FWD plan for {{Client name}}');
  await p.evaluate(() => { const ed = document.getElementById('pgsBody'); ed.innerHTML = '<p>Hi {{Client name}},</p><p>As a {{Occupation}} paying {{Payment mode wanted}}, here is your plan.</p>{{Attachments}}{{Signature}}'; ed.dispatchEvent(new Event('input', { bubbles: true })); });
  await click('[data-pgs="preview"]');
  ok(/Hi Juan Dela Cruz/.test(await text()), 'Preview fills the template for a sample client');
  await click('[data-pgs="savetpl"]');
  await waitSaved(() => { const d = window.__fakeState.docs['meta/pgcfg']; return d && d.prod['FWD|Individual'].tpl && /Occupation/.test(d.prod['FWD|Individual'].tpl.body); });
  ok(true, 'Email template saved');

  // attachments: one of the app's files
  await click('[data-pgs="tab"][data-v="files"]');
  const optVal = await p.evaluate(() => [...document.querySelectorAll('[data-pgs-sel="add"] option')].find(o => /Primer/.test(o.textContent)).value);
  await p.selectOption('[data-pgs-sel="add"]', optVal); await click('[data-pgs="iadd"]');
  await p.fill('[data-pgsi="ilabel"][data-i="0"]', 'FWD brochure');
  await click('[data-pgs="savefiles"]');
  await waitSaved(() => { const d = window.__fakeState.docs['meta/pgcfg']; return d && d.prod['FWD|Individual'].files && d.prod['FWD|Individual'].files[0].label === 'FWD brochure'; });
  ok(true, 'Attachment saved');

  // signature
  await click('[data-pgs="sigedit"]');
  await p.evaluate(() => { const s = document.getElementById('pgsSig'); s.innerHTML = s.innerHTML.replace('Health Benefit Consultant', 'Senior Health Benefit Consultant'); s.dispatchEvent(new Event('input', { bubbles: true })); });
  await click('[data-pgs="sigsave"]');
  await waitSaved(() => { const d = window.__fakeState.docs['meta/pgcfg']; return d && /Senior Health/.test(d.signature || ''); });
  ok(true, 'Signature saved');

  // rates: Platinum Plus 31–35 individual annual to 60,000
  await click('[data-pgs="pick"][data-co="Maxicare"][data-v="Individual"]');
  await click('[data-pgs="tab"][data-v="rates"]');
  await p.fill('[data-pgsi="rate"][data-b="6"][data-p="0"][data-m="0"]', '60000');
  await click('[data-pgs="saverates"]');
  await waitSaved(() => { const d = window.__fakeState.docs['meta/pgcfg']; return d && d.rates && d.rates.individual[6][0][0] === 60000; });
  ok(await p.evaluate(() => Z1PG_DATA.rates.individual[6][0][0] === 60000), 'Rates saved and the generator tables use them');

  // SME (Postpaid) gets a rate table of its own, for one plan option
  await click('[data-pgs="pick"][data-co="Maxicare"][data-v="SME"]');
  await click('[data-pgs="tab"][data-v="rates"]');
  await p.selectOption('[data-pgs-sel="opt"]', 'starter');
  await p.fill('[data-pgsi="tcol"][data-i="0"]', 'Starter 100K'); await p.fill('[data-pgsi="tcol"][data-i="1"]', 'Starter 150K');
  await p.fill('[data-pgsi="trow"][data-i="0"]', '18 – 35 yrs');
  await p.fill('[data-pgsi="tval"][data-i="0"][data-c="0"]', '12500'); await p.fill('[data-pgsi="tval"][data-i="0"][data-c="1"]', '15,800');
  await p.fill('[data-pgsi="tval"][data-i="1"][data-c="0"]', '16200'); await p.fill('[data-pgsi="tval"][data-i="1"][data-c="1"]', 'Ask for a quote');
  await click('[data-pgs="savetable"]');
  await waitSaved(() => { const d = window.__fakeState.docs['meta/pgcfg']; return d && d.prod['Maxicare|SME|starter'] && d.prod['Maxicare|SME|starter'].rtable; });
  ok(true, 'SME Starter rate table saved');

  // hide Medicard
  await p.evaluate(() => { document.querySelector('[data-pgs="ask"][data-v="co:Medicard"]').click(); });
  await click('[data-pgs="delco"][data-v="Medicard"]');
  await waitSaved(() => { const d = window.__fakeState.docs['meta/pgcfg']; return d && d.hidden.includes('Medicard'); });

  // the generator uses all of it
  await p.evaluate(() => { S.view = 'propgen'; render(); });
  ok(!(await p.$('[data-pg="co"][data-v="Medicard"]')) && !!(await p.$('[data-pg="co"][data-v="FWD"]')), 'Generator hides Medicard and shows FWD');
  await click('[data-pg="co"][data-v="FWD"]'); await click('[data-pg="type"][data-v="Individual"]');
  await p.fill('#pg-name', 'Test Client'); await p.fill('#pg-email', 'test.client@example.com'); await p.fill('#pg-ages', '34');
  await p.evaluate(() => document.querySelector('[data-pgform]').requestSubmit());
  ok(/Enter Occupation/.test(await text()), 'Required question is enforced');
  await p.fill('[id="pg-x_' + (await saved()).prod['FWD|Individual'].form[0].id + '"]', 'Nurse');
  await p.selectOption('[id="pg-x_' + (await saved()).prod['FWD|Individual'].form[1].id + '"]', 'Quarterly');
  await p.evaluate(() => document.querySelector('[data-pgform]').requestSubmit());
  await p.waitForFunction(() => window.S && S.data.approvals && S.data.approvals.some(a => a.pg && a.state === 'waiting'), null, { timeout: 30000 }).catch(() => {});
  const fw = await p.evaluate(() => ({ subj: document.querySelector('#content').innerText.match(/FWD plan for [^\n]*/) ? 'y' : 'n', html: (window.__pgOut = null, document.querySelector('#content').innerHTML) }));
  ok(fw.subj === 'y', 'Subject comes from the saved template');
  ok(/As a Nurse paying Quarterly/.test(fw.html) && /Senior Health Benefit Consultant/.test(fw.html) && /FWD brochure/.test(fw.html), 'Email uses the template, the answers, the new signature and the attachment list');
  const chk = await p.evaluate(() => document.querySelector('#content').innerText);
  ok(!/✕|Doesn't match|doesn't match/.test(chk.split('Checking')[1] || chk), 'FWD proposal passes the checks');

  // Outlook draft carries the attachment
  await p.evaluate(() => {
    window.__ol = []; const inv = Z1Host.sb.functions.invoke;
    Z1Host.sb.functions.invoke = function (name, o) {
      if (name !== 'z1-outlook') return inv.apply(this, arguments);
      const bd = o.body; window.__ol.push({ action: bd.action, name: bd.name, inline: bd.inline, subject: bd.subject });
      if (bd.action === 'create') return Promise.resolve({ data: { id: 'AAMkTestDraftId0000000001', webLink: '' }, error: null });
      if (bd.action === 'upload') return Promise.resolve({ data: { uploadUrl: 'https://outlook.office.com/api/v2.0/upload/x' }, error: null });
      return Promise.resolve({ data: { ok: true }, error: null });
    };
    S.data.approvals.find(a => a.pg && a.state === 'waiting').state = 'approved';
  });
  await p.waitForFunction(() => /email is in Karla's Outlook Drafts/.test(document.querySelector('#content').innerText), null, { timeout: 60000 }).catch(() => {});
  const ol = await p.evaluate(() => window.__ol);
  ok(ol.some(x => x.action === 'create' && x.subject === 'FWD plan for Test Client') && ol.some(x => (x.action === 'attach' || x.action === 'upload') && x.name === 'FWD brochure.pdf'), 'Outlook draft has the saved subject and "FWD brochure.pdf"');

  // Maxicare Individual uses the edited rate and passes Maya's check
  await p.evaluate(() => { S.view = 'propgen'; render(); });
  if (await p.$('[data-pg="new"]')) await click('[data-pg="new"]');
  await click('[data-pg="co"][data-v="Maxicare"]'); await click('[data-pg="type"][data-v="Individual"]');
  await p.fill('#pg-name', 'Rate Check'); await p.fill('#pg-age', '33'); await p.fill('#pg-email', 'rate.check@example.com');
  await p.evaluate(() => document.querySelector('[data-pgform]').requestSubmit());
  await p.waitForFunction(() => /Fees match/.test(document.querySelector('#content').innerText) || /Fees don't match/.test(document.querySelector('#content').innerText), null, { timeout: 60000 });
  const mx = await p.evaluate(() => document.querySelector('#content').innerHTML);
  ok(/Fees match the MyMaxicare Individual rate table/.test(mx) && await p.evaluate(() => Z1PG_DATA.rates.individual[6][0][0] === 60000), 'Maxicare Individual is priced from the edited rates and the fee check passes');
  ok(/Senior Health Benefit Consultant/.test(mx), 'Built-in templates pick up the new signature');

  // SME Starter email carries its rate table above the signature
  await p.evaluate(() => { S.view = 'propgen'; render(); });
  if (await p.$('[data-pg="new"]')) await click('[data-pg="new"]');
  await click('[data-pg="co"][data-v="Maxicare"]'); await click('[data-pg="type"][data-v="SME"]'); await click('[data-pg="smeopt"][data-v="starter"]');
  await p.fill('#pg-name', 'Rate Table'); await p.fill('#pg-email', 'rate.table@example.com');
  await p.evaluate(() => document.querySelector('[data-pgform]').requestSubmit());
  await p.waitForFunction(() => /Plan option: Starter/.test(document.querySelector('#content').innerText), null, { timeout: 30000 });
  const sme = await p.evaluate(() => document.querySelector('#content').innerHTML);
  ok(/Starter 100K/.test(sme) && /₱12,500/.test(sme) && /₱15,800/.test(sme) && /Ask for a quote/.test(sme) && sme.indexOf('Starter 100K') < sme.indexOf('Senior Health Benefit'), 'SME Starter email has its rate table above the signature');
  ok(!/Email doesn't match/.test(await text()), 'SME Starter passes the template check');

  // read-only for staff, and the reload keeps everything (shared db)
  await p.reload();
  await p.waitForFunction(() => window.Z1PG && window.Z1PG.cfg().extra && window.Z1PG.cfg().extra.length, null, { timeout: 30000 });
  ok(await p.evaluate(() => Z1PG.companies().some(c => c[0] === 'FWD') && Z1PG_DATA.rates.individual[6][0][0] === 60000), 'After a reload the setup and rates come back from the server');

  // reset everything
  await p.evaluate(() => { S.view = 'pgsetup'; render(); });
  await click('[data-pgs="restore"][data-v="Medicard"]');
  await waitSaved(() => !window.__fakeState.docs['meta/pgcfg'].hidden.includes('Medicard'));
  await click('[data-pgs="pick"][data-co="Maxicare"][data-v="Individual"]'); await click('[data-pgs="tab"][data-v="rates"]');
  await click('[data-pgs="resetrates"]');
  await waitSaved(() => !window.__fakeState.docs['meta/pgcfg'].rates);
  ok(await p.evaluate(() => Z1PG_DATA.rates.individual[6][0][0] === 58543), 'Back to the built-in 2026 rates');
  console.log(errs.length ? 'ERRORS ' + errs.join('\n') : 'no page errors');
  await b.close(); process.exit(fails || errs.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
