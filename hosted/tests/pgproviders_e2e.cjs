// Proposal setup > Accredited providers (Paolo, 2026-12-03): add, change and remove hospitals, PCCs, clinics, dental clinics
// and doctors; upload Maxicare's Excel lists. Same setup as e2e.cjs, then:
//   node hosted/tests/pgproviders_e2e.cjs <folder with the Maxicare_List of Accredited *_Sep2026.xlsx files>
const { chromium } = require('playwright');
const path = require('path');
const XL = process.argv[2] || '/mnt/project-files';
// Where cdnjs can't be reached, pass a local copy of xlsx.full.min.js (0.18.5) as the 2nd argument.
const XLSX_LOCAL = process.argv[3] || '';
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const errs = []; let fails = 0;
  if (XLSX_LOCAL) await p.route('**/xlsx/0.18.5/xlsx.full.min.js', r => r.fulfill({ path: XLSX_LOCAL, contentType: 'application/javascript' }));
  p.on('pageerror', e => errs.push(e.stack.split('\n').slice(0, 3).join(' | ')));
  const ok = (c, s) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', s); };
  const click = (sel) => p.evaluate((s) => { const el = document.querySelector(s); if (!el) throw new Error('no ' + s); el.click(); }, sel);
  const text = () => p.evaluate(() => document.querySelector('#content').innerText);
  const doc = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__fakeState.docs['meta/pgprov'] || null)));
  const until = (fn, arg, t) => p.waitForFunction(fn, arg, { timeout: t || 20000 });
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForSelector('#z1mode [data-z1mode="live"]', { timeout: 20000 });
  await click('#z1mode [data-z1mode="live"]');
  await p.waitForSelector('#z1hForm', { timeout: 15000 });
  await p.fill('#z1hE', 'paolo@ask-karla.com'); await p.fill('#z1hP', 'paolo-pass-123');
  await p.evaluate(() => document.getElementById('z1hForm').requestSubmit());
  await until(() => window.Z1Auth && Z1Auth.me() && window.Z1PG, null, 30000);
  await p.waitForTimeout(1500);

  await p.evaluate(() => { S.view = 'pgsetup'; render(); });
  await click('[data-pgs="sec"][data-v="prov"]');
  await until(() => /517 hospitals, 54 Primary Care Clinics/.test(document.querySelector('#content').innerText));
  ok(true, 'Providers tab shows the built-in Sep 2026 counts');

  // find and change a hospital
  await p.fill('[data-pgvi="q"]', 'MAKATI MEDICAL'); await click('[data-pgv="search"]');
  await until(() => document.querySelector('[data-pgv="fedit"]'));
  const key = await p.evaluate(() => document.querySelector('[data-pgv="fedit"]').getAttribute('data-v'));
  await click('[data-pgv="fedit"]');
  await p.fill('[data-pgve="n"]', 'Makati Medical Center (Main)'); await click('[data-pgv="esave"]');
  await until(k => { const d = window.__fakeState.docs['meta/pgprov']; return d && d.fset && d.fset[k]; }, key);
  ok(true, 'Changed ' + key);

  // add a hospital and a doctor there; remove a dental clinic
  await click('[data-pgv="add"]');
  await p.fill('[data-pgve="n"]', 'Ask Karla Test Hospital'); await p.selectOption('[data-pgve="r"]', 'NCR');
  await p.fill('[data-pgve="p"]', 'metro manila'); await p.fill('[data-pgve="c"]', 'makati city'); await click('[data-pgv="esave"]');
  await until(() => { const d = window.__fakeState.docs['meta/pgprov']; return d && d.fadd.length === 1; });
  await until(() => !document.querySelector('[data-pgve="n"]'));
  await click('[data-pgv="kind"][data-v="DOC"]'); await click('[data-pgv="add"]');
  await p.fill('[data-pgve="n"]', 'DELA CRUZ, JUANA TEST'); await p.fill('[data-pgve="s"]', 'INTERNAL MEDICINE');
  await p.fill('[data-pgve="at"]', 'Nowhere Hospital'); await click('[data-pgv="esave"]');
  ok(await p.evaluate(() => [...document.querySelectorAll('#content .err')].some(x => /Not in the lists: Nowhere Hospital/.test(x.textContent))), 'A doctor at an unknown hospital is refused');
  await p.fill('[data-pgve="at"]', 'Ask Karla Test Hospital'); await click('[data-pgv="esave"]');
  await until(() => { const d = window.__fakeState.docs['meta/pgprov']; return d && d.dadd.length === 1; });
  ok(true, 'Doctor added');
  await click('[data-pgv="kind"][data-v="D"]'); await p.fill('[data-pgvi="q"]', ''); await p.selectOption('[data-pgvs="reg"]', 'NCR');
  await until(() => document.querySelector('[data-pgv="fdel"]'));
  const dkey = await p.evaluate(() => document.querySelector('[data-pgv="fdel"]').getAttribute('data-v'));
  await click('[data-pgv="fdel"]');
  await until(k => { const d = window.__fakeState.docs['meta/pgprov']; return d && d.fdel.includes(k); }, dkey);
  ok(/Your changes \(4\)/.test(await text()), 'Four changes listed with Undo');

  // the generator uses them
  await p.evaluate(() => { S.view = 'propgen'; render(); });
  await click('[data-pg="co"][data-v="Maxicare"]'); await click('[data-pg="type"][data-v="Individual"]');
  await until(() => document.querySelector('#pg-region option[value="NCR"]'));
  await p.fill('#pg-name', 'Provider Test'); await p.fill('#pg-age', '30'); await p.fill('#pg-email', 'provider.test@example.com');
  await p.selectOption('#pg-region', 'NCR'); await p.selectOption('#pg-prov', 'METRO MANILA'); await p.selectOption('#pg-city', 'MAKATI CITY');
  await p.evaluate(() => document.querySelector('[data-pgform]').requestSubmit());
  await until(() => /Nearest providers to|Missing from the provider list/.test(document.querySelector('#content').innerText), null, 60000);
  const near = await p.evaluate(() => Z1PG.providers().then(x => ({ added: x.PD.f.some(f => f[0] === 'Ask Karla Test Hospital' && f[4] === 'MAKATI CITY'), renamed: x.PD.f.some(f => f[0] === 'Makati Medical Center (Main)'), doc: x.DD.d.some(d => d[0] === 'DELA CRUZ, JUANA TEST' && d[3].length === 1 && x.PD.f[d[3][0]][0] === 'Ask Karla Test Hospital') })));
  ok(near.added && near.renamed && near.doc, 'Generator lists carry the added hospital, the new name and the added doctor');
  ok(/Nearest providers to/.test(await text()), "Maya's provider check passes for Makati");

  // undo one change
  await p.evaluate(() => { S.view = 'pgsetup'; render(); });
  await click('[data-pgv="undo"][data-v="fdel"]');
  await until(() => window.__fakeState.docs['meta/pgprov'].fdel.length === 0);
  ok(true, 'Undo puts the dental clinic back');

  // upload the Excel lists (hospitals + physicians)
  await click('[data-pgv="kind"][data-v="H"]');
  await p.setInputFiles('[data-pgvf="H"]', path.join(XL, 'Maxicare_List of Accredited Hospital_Sep2026.xlsx'));
  await p.setInputFiles('[data-pgvf="DOC"]', path.join(XL, 'Maxicare_List of Accredited Physician_Sep2026.xlsx'));
  await p.fill('[data-pgvi="asOf"]', 'Dec 2026');
  // the fake Supabase keeps files in localStorage (5 MB), too small for the lists: keep these uploads in memory instead
  await p.evaluate(() => { const st = Z1Host.sb.storage.from('files'), from = Z1Host.sb.storage.from; Z1Host.sb.storage.from = function () { const o = from.apply(this, arguments); o.upload = (id) => Promise.resolve({ data: { path: id }, error: null }); return o; }; });
  await click('[data-pgv="build"]');
  await until(() => { const d = window.__fakeState.docs['meta/pgprov']; return (d && d.src) || [...document.querySelectorAll('#content .err')].some(x => x.textContent); }, null, 180000);
  const berr = await p.evaluate(() => [...document.querySelectorAll('#content .err')].map(x => x.textContent).filter(Boolean)); if (berr.length) console.log('   build error:', berr);
  const src = (await doc()).src;
  console.log('   built:', src.sum);
  await until(() => /Maxicare lists as of Dec 2026/.test(document.querySelector('#content').innerText), null, 60000);
  const counts = await p.evaluate(() => Z1PG.providers().then(x => ({ h: x.PD.f.filter(f => f[1] === 'H').length, p: x.PD.f.filter(f => f[1] === 'P').length, d: x.DD.d.length, test: x.DD.d.some(d => d[0] === 'DELA CRUZ, JUANA TEST') })));
  console.log('   counts', JSON.stringify(counts));
  ok(counts.h === 518 && counts.p === 54 && counts.d > 21000 && counts.test, 'Uploaded lists rebuilt (517 hospitals + 1 added, 54 PCCs, ~21.6k doctors) and the changes still apply');

  await click('[data-pgv="builtin"]');
  await until(() => !window.__fakeState.docs['meta/pgprov'].src);
  ok(true, 'Back to the built-in lists');
  console.log(errs.length ? 'ERRORS ' + errs.join('\n') : 'no page errors');
  await b.close(); process.exit(fails || errs.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
