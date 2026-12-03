// Proposal setup (Paolo, 2026-12-03): "Add edit delete company and product for easier management under Proposal setup".
// Same setup as e2e.cjs, then: node hosted/tests/pgmanage_e2e.cjs
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const errs = []; let fails = 0;
  p.on('pageerror', e => errs.push(e.stack.split('\n').slice(0, 3).join(' | ')));
  p.on('dialog', d => d.accept('https://www.fwd.com.ph'));
  const ok = (c, s) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', s); };
  const click = (sel) => p.evaluate((s) => { const el = document.querySelector(s); if (!el) throw new Error('no ' + s); el.click(); }, sel);
  const press = async (sel) => { await p.dispatchEvent(sel, 'mousedown'); await click(sel); };
  const doc = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__fakeState.docs['meta/pgcfg'] || null)));
  const until = (fn, arg) => p.waitForFunction(fn, arg, { timeout: 15000 });
  // select one word in an editor (as a mouse drag would)
  const pick = (id, word) => p.evaluate(([id, word]) => {
    const ed = document.getElementById(id), w = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) { const i = n.data.indexOf(word); if (i > -1) { ed.focus(); const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + word.length); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true; } }
    return false;
  }, [id, word]);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForSelector('#z1mode [data-z1mode="live"]', { timeout: 20000 });
  await click('#z1mode [data-z1mode="live"]');
  await p.waitForSelector('#z1hForm', { timeout: 15000 });
  await p.fill('#z1hE', 'paolo@ask-karla.com'); await p.fill('#z1hP', 'paolo-pass-123');
  await p.evaluate(() => document.getElementById('z1hForm').requestSubmit());
  await p.waitForFunction(() => window.Z1Auth && Z1Auth.me() && window.Z1PG, null, { timeout: 30000 });
  await p.waitForTimeout(1500);
  await p.evaluate(() => { S.view = 'pgsetup'; render(); });

  const has = (sel) => p.evaluate((s) => !!document.querySelector(s), sel);
  const settle = () => p.waitForTimeout(400);
  // add a company with two products, and give one of them a template
  await p.fill('[data-pgsn="co"]', 'Acme HMO'); await click('[data-pgs="cotype"][data-v="Individual"]');
  await p.fill('[data-pgsn="cotypes"]', 'Group'); await click('[data-pgs="addco"]');
  await until(() => { const d = window.__fakeState.docs['meta/pgcfg']; return d && d.extra.some(x => x.co === 'Acme HMO' && x.types.length === 2); }); await settle();
  await click('[data-pgs="pick"][data-co="Acme HMO"][data-v="Group"]');
  await p.waitForSelector('[data-pgs="tab"][data-v="email"]'); await click('[data-pgs="tab"][data-v="email"]'); await p.waitForSelector('[data-pgsi="subject"]');
  await p.fill('[data-pgsi="subject"]', 'Acme group plan for {{Client name}}'); await click('[data-pgs="savetpl"]');
  await until(() => { const d = window.__fakeState.docs['meta/pgcfg']; return d.prod['Acme HMO|Group'] && d.prod['Acme HMO|Group'].tpl; }); await settle();

  // every company and product has Edit and Delete; built-in ones have Hide and no Edit
  ok(await has('[data-pgs="renco"][data-v="Acme HMO"]') && await has('[data-pgs="ask"][data-v="co:Acme HMO"]'), 'Added company has Edit and Delete');
  ok(await has('[data-pgs="rentype"][data-co="Acme HMO"][data-v="Individual"]') && await has('[data-pgs="ask"][data-v="ty:Acme HMO|Individual"]'), 'Each added product has Edit and Delete, even when not selected');
  ok(!(await has('[data-pgs="renco"][data-v="Maxicare"]')) && /Hide/.test(await p.textContent('[data-pgs="ask"][data-v="co:Maxicare"]')), 'Built-in Maxicare has Hide and no Edit');
  ok(!(await has('[data-pgs="rentype"][data-co="Maxicare"][data-v="Individual"]')) && await has('[data-pgs="ask"][data-v="ty:Maxicare|Individual"]'), 'Built-in Maxicare Individual can be hidden, not renamed');

  // rename the company: products and saved settings move with it
  await click('[data-pgs="renco"][data-v="Acme HMO"]'); await p.fill('[data-pgsn="ren"]', 'Acme Health'); await click('[data-pgs="rensave"]');
  await until(() => { const d = window.__fakeState.docs['meta/pgcfg']; return d.extra.some(x => x.co === 'Acme Health'); }); await settle();
  let d = await doc();
  ok(!d.extra.some(x => x.co === 'Acme HMO') && d.prod['Acme Health|Group'] && d.prod['Acme Health|Group'].tpl.subject === 'Acme group plan for {{Client name}}' && !d.prod['Acme HMO|Group'], 'Company renamed; its products and template moved with it');
  ok(await p.evaluate(() => Z1PG.companies().some(c => c[0] === 'Acme Health' && c[1].join() === 'Individual,Group')), 'Generator shows Acme Health with both products');

  // a name that's taken is refused
  await click('[data-pgs="renco"][data-v="Acme Health"]'); await p.fill('[data-pgsn="ren"]', 'maxicare'); await click('[data-pgs="rensave"]'); await settle();
  ok(/already a company called maxicare/i.test(await p.evaluate(() => document.querySelector('#content').innerText)), 'Renaming to an existing company is refused');
  await click('[data-pgs="rencancel"]'); await settle();

  // rename a product with Enter
  await click('[data-pgs="rentype"][data-co="Acme Health"][data-v="Group"]'); await p.fill('[data-pgsn="ren"]', 'Group Plan'); await p.press('[data-pgsn="ren"]', 'Enter');
  await until(() => { const d = window.__fakeState.docs['meta/pgcfg']; return d.extra.some(x => x.co === 'Acme Health' && x.types.includes('Group Plan')); }); await settle();
  d = await doc();
  ok(d.prod['Acme Health|Group Plan'] && d.prod['Acme Health|Group Plan'].tpl && !d.prod['Acme Health|Group'] && !d.extra.find(x => x.co === 'Acme Health').types.includes('Group'), 'Product renamed; its template moved with it');
  ok(await p.evaluate(() => Z1PG.cfg().prod['Acme Health|Group Plan'].tpl.subject === 'Acme group plan for {{Client name}}'), 'The generator reads the moved template');

  // add a product to a company that isn't selected
  await p.fill('[data-pgsn="type"][data-co="Medicard"]', 'Senior Care'); await click('[data-pgs="addtype"][data-co="Medicard"]');
  await until(() => { const d = window.__fakeState.docs['meta/pgcfg']; return d.extra.some(x => x.co === 'Medicard' && x.types.includes('Senior Care')); }); await settle();
  ok(await has('[data-pgs="rentype"][data-co="Medicard"][data-v="Senior Care"]'), 'A product added under built-in Medicard can be edited');

  // delete a product, then the company
  await click('[data-pgs="ask"][data-v="ty:Acme Health|Individual"]'); await click('[data-pgs="deltype"][data-co="Acme Health"][data-v="Individual"]');
  await until(() => { const d = window.__fakeState.docs['meta/pgcfg']; return d.extra.find(x => x.co === 'Acme Health').types.join() === 'Group Plan'; }); await settle();
  ok(true, 'Product deleted after confirming');
  await click('[data-pgs="ask"][data-v="co:Acme Health"]');
  ok(/Delete Acme Health, its products and their settings\?/.test(await p.evaluate(() => document.querySelector('#content').innerText)), 'Deleting a company asks first');
  await click('[data-pgs="delco"][data-v="Acme Health"]');
  await until(() => { const d = window.__fakeState.docs['meta/pgcfg']; return !d.extra.some(x => x.co === 'Acme Health'); }); await settle();
  d = await doc();
  ok(!Object.keys(d.prod).some(k => k.indexOf('Acme') === 0), 'Company deleted with its settings');

  // hide and restore a built-in product
  await click('[data-pgs="ask"][data-v="ty:Maxicare|Prepaid"]'); await click('[data-pgs="deltype"][data-co="Maxicare"][data-v="Prepaid"]');
  await until(() => { const d = window.__fakeState.docs['meta/pgcfg']; return d.hidden.includes('Maxicare|Prepaid'); }); await settle();
  ok(await p.evaluate(() => !Z1PG.companies().find(c => c[0] === 'Maxicare')[1].includes('Prepaid')), 'Built-in Maxicare Prepaid hidden from the generator');
  await click('[data-pgs="restore"][data-v="Maxicare|Prepaid"]');
  await until(() => { const d = window.__fakeState.docs['meta/pgcfg']; return !d.hidden.includes('Maxicare|Prepaid'); });
  ok(true, 'And restored');
  await settle();
  const card = await p.evaluateHandle(() => document.querySelector('[data-pgsn="co"]').closest('.card'));
  await card.screenshot({ path: process.argv[2] || '/tmp/pgmanage.png' });
  console.log(errs.length ? 'ERRORS ' + errs.join('\n') : 'no page errors');
  await b.close(); process.exit(fails || errs.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
