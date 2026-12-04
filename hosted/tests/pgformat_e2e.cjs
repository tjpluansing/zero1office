// Proposal setup (Paolo, 2026-12-03): "Add text formating like bold, italic, underline font, font size etc in the proposal
// setup. In the Add company you should be able to add products under the company."
// Same setup as e2e.cjs, then: node hosted/tests/pgformat_e2e.cjs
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

  // Add company with its products
  await p.fill('[data-pgsn="co"]', 'FWD Life');
  await click('[data-pgs="cotype"][data-v="Individual"]'); await click('[data-pgs="cotype"][data-v="Family"]');
  await p.fill('[data-pgsn="cotypes"]', 'Group Life, Education Plan, individual');
  ok(/Will add: Individual, Family, Group Life, Education Plan, individual/.test(await p.textContent('#pgsCoWill')), 'The form lists the products it will add');
  await click('[data-pgs="addco"]');
  await until(() => { const d = window.__fakeState.docs['meta/pgcfg']; return d && d.extra.some(x => x.co === 'FWD Life'); });
  const ex = (await doc()).extra.find(x => x.co === 'FWD Life');
  ok(JSON.stringify(ex.types) === JSON.stringify(['Individual', 'Family', 'Group Life', 'Education Plan']), 'FWD Life saved with 4 products, duplicate dropped: ' + ex.types.join(', '));
  ok(await p.evaluate(() => Z1PG.companies().some(c => c[0] === 'FWD Life' && c[1].length === 4)), 'The generator lists FWD Life with its products');
  ok(await p.evaluate(() => !!document.querySelector('[data-pgs="pick"][data-co="FWD Life"][data-v="Education Plan"]')), 'Its products show under it in the list');

  // a company with no products still works, and products can be added under it later
  await p.fill('[data-pgsn="co"]', 'Pru Test'); await click('[data-pgs="addco"]');
  await until(() => document.querySelector('[data-pgsn="type"][data-co="Pru Test"]'));
  ok(true, 'A company with no products can still be added, with a field for its products');

  // Formatting in the email template
  await click('[data-pgs="pick"][data-co="FWD Life"][data-v="Individual"]');
  await p.waitForSelector('[data-pgs="tab"][data-v="email"]'); await click('[data-pgs="tab"][data-v="email"]');
  await p.waitForSelector('#pgsBody');
  await p.waitForTimeout(1000); // let the saves above finish re-drawing the page before selecting text
  ok(await p.evaluate(() => ['font', 'size', 'color', 'hilite'].every(k => document.querySelector('[data-pgsfmt="' + k + '"][data-target="pgsBody"]')) && ['bold', 'italic', 'underline', 'strikeThrough', 'justifyCenter', 'insertOrderedList', 'heading', 'removeFormat', 'undo'].every(k => document.querySelector('[data-pgscmd="' + k + '"][data-target="pgsBody"]'))), 'Toolbar has font, size, colors, bold, italic, underline, strikethrough, align, lists, heading, clear, undo');
  await p.evaluate(() => { const ed = document.getElementById('pgsBody'); ed.innerHTML = '<p>Hi {{Client name}},</p><p>Alpha Bravo Charlie Delta Echo Foxtrot Golf.</p><p>Title line</p>{{Signature}}'; ed.dispatchEvent(new Event('input', { bubbles: true })); });
  await pick('pgsBody', 'Alpha'); await press('[data-pgscmd="bold"][data-target="pgsBody"]');
  await pick('pgsBody', 'Bravo'); await press('[data-pgscmd="italic"][data-target="pgsBody"]');
  await pick('pgsBody', 'Charlie'); await press('[data-pgscmd="underline"][data-target="pgsBody"]');
  await pick('pgsBody', 'Delta'); await p.selectOption('[data-pgsfmt="font"][data-target="pgsBody"]', 'Georgia');
  await pick('pgsBody', 'Echo'); await p.selectOption('[data-pgsfmt="size"][data-target="pgsBody"]', '20');
  await pick('pgsBody', 'Foxtrot'); await p.evaluate(() => { const c = document.querySelector('[data-pgsfmt="color"][data-target="pgsBody"]'); c.value = '#c0392b'; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await pick('pgsBody', 'Golf'); await press('[data-pgscmd="link"][data-target="pgsBody"]');
  await pick('pgsBody', 'Title'); await press('[data-pgscmd="justifyCenter"][data-target="pgsBody"]');
  await click('[data-pgs="savetpl"]');
  await until(() => { const d = window.__fakeState.docs['meta/pgcfg']; return d && d.prod['FWD Life|Individual'] && d.prod['FWD Life|Individual'].tpl; });
  const body = (await doc()).prod['FWD Life|Individual'].tpl.body;
  console.log('   saved:', body.replace(/\{\{Signature\}\}/, '').slice(0, 600));
  ok(/<b>Alpha<\/b>/.test(body), 'Bold kept'); ok(/<i>Bravo<\/i>/.test(body), 'Italic kept'); ok(/<u>Charlie<\/u>/.test(body), 'Underline kept');
  ok(/font-family:\s*Georgia;?">Delta<\/span>/.test(body), 'Font kept');
  ok(/font-size:\s*20px;?">Echo<\/span>/.test(body), 'Font size kept, in px');
  ok(/color:\s*(rgb\(192, 57, 43\)|#c0392b);?">Foxtrot<\/span>/i.test(body), 'Text color kept');
  ok(/<a href="https:\/\/www\.fwd\.com\.ph">Golf<\/a>/.test(body), 'Link kept');
  ok(/<p style="text-align:\s*center;?">Title line<\/p>/.test(body), 'Centered line kept');
  const mail = await p.evaluate(() => Z1PG.render(Z1PG.cfg().prod['FWD Life|Individual'].tpl.body, Z1PG.ctx({ name: 'Ana Cruz', email: 'a@example.com' }, [], 'FWD Life', 'Individual')));
  ok(/Hi Ana Cruz/.test(mail) && /font-size:\s*20px/.test(mail) && /<b>Alpha<\/b>/.test(mail), 'The client email keeps the formatting');

  // several paragraphs at once
  await p.evaluate(() => { const ed = document.getElementById('pgsBody'), ps = ed.querySelectorAll('p'), r = document.createRange(); r.setStart(ps[0].firstChild, 0); r.setEnd(ps[2].firstChild, 5); ed.focus(); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
  await p.selectOption('[data-pgsfmt="font"][data-target="pgsBody"]', 'Verdana');
  const multi = await p.evaluate(() => Z1PG.clean(document.getElementById('pgsBody').innerHTML));
  ok((multi.match(/font-family:\s*Verdana/g) || []).length >= 3 && !/<font/i.test(multi) && /<b>Alpha<\/b>/.test(multi.replace(/<span[^>]*>/g, '').replace(/<\/span>/g, '')) && /<u>/.test(multi) && /<p style="text-align:\s*center;?">/.test(multi) && /<a href/.test(multi.replace(/<span[^>]*>/g, '').replace(/<\/span>/g, '')), 'A font for several paragraphs at once applies to each and keeps bold and underline');
  // unsafe styles are dropped
  const cleaned = await p.evaluate(() => Z1PG.clean('<span style="background-image:url(https://x.test/a.png);color:red;position:fixed">a</span><span style="font-size:expression(alert(1))">b</span><span onclick="x()">c</span><font face="Verdana" size="5">d</font><strike>e</strike>'));
  console.log('   cleaned:', cleaned);
  ok(cleaned === '<span style="color: red;">a</span>bc<span style="font-family: Verdana; font-size: 24px;">d</span><s>e</s>' || (/^<span style="color:\s*red;?">a<\/span>bc<span style="font-family:\s*Verdana;\s*font-size:\s*24px;?">d<\/span><s>e<\/s>$/.test(cleaned)), 'Unsafe styles and attributes are removed; <font> and <strike> become safe tags');

  // signature editor has the same toolbar
  await click('[data-pgs="sigedit"]');
  ok(await p.evaluate(() => !!document.querySelector('[data-pgsfmt="size"][data-target="pgsSig"]') && !!document.querySelector('[data-pgscmd="underline"][data-target="pgsSig"]')), 'Signature editor has the formatting toolbar');
  await pick('pgsSig', 'Karla'); await p.selectOption('[data-pgsfmt="size"][data-target="pgsSig"]', '16');
  ok(await p.evaluate(() => /font-size:\s*16px/.test(document.getElementById('pgsSig').innerHTML)), 'Signature text can be resized');
  await p.screenshot({ path: process.argv[2] || '/tmp/pgformat.png', fullPage: false });
  console.log(errs.length ? 'ERRORS ' + errs.join('\n') : 'no page errors');
  await b.close(); process.exit(fails || errs.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
