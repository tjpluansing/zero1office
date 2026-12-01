// Settings > Knowledge base and Ask Kara's insurer answers (kb.js). Same setup as e2e.cjs (fake Supabase on port 8765),
// with prototype-addon/data/kb copied to <site>/kb. Then: node hosted/tests/kb_e2e.cjs
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const errs = []; let fails = 0;
  p.on('pageerror', e => errs.push(e.stack.split('\n').slice(0,3).join(' | ')));
  const ok = (c, s) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', s); };
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForFunction(() => window.Z1Host && window.S, null, { timeout: 20000 });
  await p.evaluate(() => document.querySelector('#z1mode [data-z1mode="live"]').click());
  await p.waitForSelector('#z1hForm', { timeout: 15000 });
  await p.fill('#z1hE', 'paolo@ask-karla.com'); await p.fill('#z1hP', 'paolo-pass-123');
  await p.evaluate(() => document.getElementById('z1hForm').requestSubmit());
  await p.waitForFunction(() => window.Z1Auth && window.Z1Auth.me && window.Z1Auth.me() && window.Z1KB, null, { timeout: 30000 });
  await p.waitForTimeout(2000);
  const A = (q) => p.evaluate((q) => Z1KB.answer(q, null, []).then(r => ({ text: r.text, spoken: r.spoken, html: (r.html||'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').slice(0,400) })), q);
  for (const q of ['Maxicare rates for a 35 year old', 'how much is gold for a family aged 38, 36 and 5 with 60k budget', 'maxicare rates', 'Accredited hospitals in Makati', 'pediatricians in quezon city', 'Is St. Luke\'s Medical Center accredited?', 'What documents does a married principal need for MyMaxicare Family?', 'Does MyMaxicare cover pre-existing conditions?', 'What does Medicard need for a corporate application?', 'dental clinics in cebu', 'what is the MBL of platinum']) {
    const r = await A(q); console.log('\nQ:', q, '\n  T:', r.text, '\n  S:', r.spoken, '\n  H:', r.html);
  }
  ok(await p.evaluate(() => Z1KB.wants('Maxicare rates for a 35 year old') && !Z1KB.wants('who is free')), 'wants routes insurer questions only');
  // the page
  await p.evaluate(() => { go('kb'); });
  await p.waitForTimeout(1500);
  const txt = await p.evaluate(() => document.querySelector('#content') ? document.querySelector('#content').innerText : document.body.innerText);
  ok(/Knowledge base/.test(txt) && /MyMaxicare Primer with Rates/.test(txt), 'page lists Maxicare built-in docs');
  ok(/Missing\. Get:/.test(txt), 'shows what is missing');
  await p.screenshot({ path: '/tmp/claude-0/kbtests/kb-page.png', fullPage: true });
  // Medicard: add a note and a text file
  await p.evaluate(() => document.querySelector('[data-zkb="ins"][data-v="medicard"]').click()); await p.waitForTimeout(400);
  await p.evaluate(() => document.querySelector('[data-zkb="note"]').click()); await p.waitForTimeout(300);
  await p.selectOption('#z1kbCat', 'contact');
  await p.fill('#z1kbNt', 'Medicard turnaround'); await p.fill('#z1kbNx', 'Medicard corporate quotes come back in 3 business days. Submit corporate applications to the account manager by email.');
  await p.evaluate(() => document.querySelector('form[data-zkb="notef"]').requestSubmit()); await p.waitForTimeout(1200);
  await p.selectOption('#z1kbCat', 'req');
  await p.setInputFiles('#z1kbPick', { name: 'medicard-requirements.txt', mimeType: 'text/plain', buffer: Buffer.from('MEDICARD CORPORATE REQUIREMENTS\n\nFor a corporate application Medicard needs the SEC registration, the latest GIS, a census of employees with birthdates, and the signed proposal.\n\nMinimum of 10 employees for a corporate account.') });
  await p.waitForTimeout(4000);
  const rows = await p.evaluate(() => Object.keys(window.__fakeState.docs).filter(k => k.startsWith('kb/')).map(k => window.__fakeState.docs[k]));
  console.log('kb rows', JSON.stringify(rows).slice(0, 600));
  ok(rows.length === 2 && rows.some(r => r.kind === 'file' && r.chunks > 0 && r.text) && rows.some(r => r.kind === 'note'), 'note and file saved and indexed');
  const r2 = await A('What does Medicard need for a corporate application?'); console.log(r2);
  ok(/SEC registration/.test(r2.html), 'answer finds the uploaded Medicard file');
  const r3 = await A('Medicard turnaround for corporate quotes'); ok(/3 business days/.test(r3.html), 'answer finds the note');
  await p.screenshot({ path: '/tmp/claude-0/kbtests/kb-medicard.png', fullPage: true });
  // Kara
  await p.evaluate(() => Z1Kara.run('Maxicare rates for a 35 year old')); await p.waitForTimeout(800);
  const kt = await p.evaluate(() => document.getElementById('z1k').innerText);
  ok(/Platinum Plus/.test(kt) && /58,543/.test(kt), 'Kara answers rates from the tables');
  await p.screenshot({ path: '/tmp/claude-0/kbtests/kara-rates.png' });
  await p.evaluate(() => Z1Kara.run('Accredited hospitals in Makati')); await p.waitForTimeout(1500);
  await p.screenshot({ path: '/tmp/claude-0/kbtests/kara-hosp.png' });
  // a fake AI to check the prompt path
  const r4 = await p.evaluate(() => { let seen = ''; const ai = { json: (pr) => { seen = pr; return Promise.resolve({ reply: 'They need the SEC registration and a census [1].', spoken: 'They need the SEC registration and a census.', used: [1] }); } };
    return Z1KB.answer('What does Medicard need for a corporate application?', ai, []).then(r => ({ t: r.text, prompt: seen.slice(0, 200), has: /SEC registration/.test(seen) })); });
  ok(r4.has && /\[1\]/.test(r4.t), 'AI path passes passages and returns the cited reply');
  // remove
  await p.evaluate(() => document.querySelector('[data-zkb="del"]').click()); await p.waitForTimeout(800);
  ok(await p.evaluate(() => Object.keys(window.__fakeState.docs).filter(k => k.startsWith('kb/')).length) === 1, 'remove works');
  console.log('ERRORS', errs);
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
