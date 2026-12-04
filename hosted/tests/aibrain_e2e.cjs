// Settings > AI brain: connect / disconnect, order, backups, and App health's AI row. Same setup as e2e.cjs (fake
// Supabase on port 8765). z1-ai is stubbed in the page with the same rules as the real function (keys: ChatGPT with no
// credit, Gemini). Run: node hosted/tests/aibrain_e2e.cjs [screenshot dir]
const { chromium } = require('playwright');
const SHOTS = process.argv[2] || '/tmp';
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const errs = []; let fails = 0;
  p.on('pageerror', e => errs.push(e.message));
  const ok = (c, s) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', s); };
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForFunction(() => window.Z1Host && window.S, null, { timeout: 20000 });
  await p.evaluate(() => document.querySelector('#z1mode [data-z1mode="live"]').click());
  await p.waitForSelector('#z1hForm', { timeout: 15000 });
  await p.fill('#z1hE', 'paolo@ask-karla.com'); await p.fill('#z1hP', 'paolo-pass-123');
  await p.evaluate(() => document.getElementById('z1hForm').requestSubmit());
  await p.waitForFunction(() => window.Z1Auth && window.Z1Auth.me && window.Z1Auth.me(), null, { timeout: 30000 });
  await p.waitForTimeout(1500);
  // Paolo's live state: old pick ChatGPT
  await p.evaluate(async () => {
    const db = await window.claude.use('db'); await db.doc('meta/ai').set({ provider: 'openai', models: {} });
    const H = window.Z1Host, real = H.sb.functions.invoke.bind(H.sb.functions);
    const KEYS = { openai: true, gemini: true, anthropic: false }, ALL = ['gemini', 'anthropic', 'openai'];
    window.__asked = [];
    H.sb.functions.invoke = async (name, o) => {
      if (name !== 'z1-ai') return real(name, o);
      const s = await db.doc('meta/ai').get(), cfg = s.exists ? s.data() : {};
      const order = []; const add = (x) => { if (ALL.includes(x) && !order.includes(x)) order.push(x); };
      (cfg.order || []).forEach(add); add(cfg.provider); ALL.forEach(add);
      let chain = order.filter((x) => KEYS[x] && !(cfg.off || {})[x]); if (cfg.backup === false) chain = chain.slice(0, 1);
      const b = o.body;
      if (b.op === 'status') return { data: { providers: KEYS, off: cfg.off || {}, order, backup: cfg.backup !== false, chain, resting: {}, provider: chain[0] || null, model: 'm' } };
      const tried = [];
      for (const x of (b.provider ? [b.provider] : chain)) {
        window.__asked.push(x);
        if (x === 'openai') { tried.push({ provider: x, why: 'no API credit' }); continue; }
        return { data: { text: 'Ready', provider: x, model: x + '-model', tried } };
      }
      return { data: null, error: { context: { status: 502, json: async () => ({ error: tried.map((t) => t.provider + ': ' + t.why).join('; ') || 'Every AI is switched off.', code: 'upstream_error' }) } } };
    };
  });
  await p.evaluate(() => window.Z1Host.ai.status(true));
  await p.evaluate(() => go('aibrain')); await p.waitForTimeout(800);
  await p.evaluate(() => document.querySelector('[data-zai="reload"]').click()); await p.waitForTimeout(1200);
  let txt = await p.evaluate(() => document.querySelector('#content').innerText);
  ok(/Answers come from ChatGPT, then Gemini if it fails/.test(txt), 'old setting shows ChatGPT main, Gemini backup');
  ok(/Main AI/.test(txt) && /Backup 1/.test(txt) && /No key yet/.test(txt), 'badges: main, backup, no key');
  await p.screenshot({ path: SHOTS + '/aibrain-before.png', fullPage: true });
  // disconnect ChatGPT, move Gemini to top (it already is first in the list order? check), save
  await p.evaluate(() => document.querySelector('[data-zai="onoff"][data-p="openai"]').click()); await p.waitForTimeout(300);
  txt = await p.evaluate(() => document.querySelector('#content').innerText);
  ok(/After you save: Answers come from Gemini\./.test(txt) && /Disconnected/.test(txt), 'Disconnect ChatGPT -> Gemini alone');
  await p.evaluate(() => document.querySelector('[data-zai="onoff"][data-p="openai"]').click()); await p.waitForTimeout(300);
  // put Gemini above ChatGPT
  const first = await p.evaluate(() => [...document.querySelectorAll('[data-zai="onoff"]')].map(x => x.dataset.p));
  if (first[0] !== 'gemini') { await p.evaluate(() => document.querySelector('[data-zai="up"][data-p="gemini"]').click()); await p.waitForTimeout(300); }
  txt = await p.evaluate(() => document.querySelector('#content').innerText);
  ok(/After you save: Answers come from Gemini, then ChatGPT if it fails/.test(txt), 'reorder: Gemini main, ChatGPT backup');
  await p.evaluate(() => document.querySelector('[data-zai="save"]').click()); await p.waitForTimeout(1500);
  const doc = await p.evaluate(async () => (await (await window.claude.use('db')).doc('meta/ai').get()).data());
  ok(doc.provider === 'gemini' && doc.order[0] === 'gemini' && doc.backup === true && !doc.off.openai, 'saved ' + JSON.stringify(doc));
  txt = await p.evaluate(() => document.querySelector('#content').innerText);
  ok(/Now: Answers come from Gemini, then ChatGPT/.test(txt), 'after save shows Now');
  await p.screenshot({ path: SHOTS + '/aibrain-after.png', fullPage: true });
  // backups off + ChatGPT on top -> health fails clearly
  await p.evaluate(async () => { const db = await window.claude.use('db'); await db.doc('meta/ai').set({ provider: 'openai', order: ['openai', 'gemini', 'anthropic'], off: {}, backup: true, models: {} }); });
  const h = await p.evaluate(() => window.Z1HostHealth ? null : 'nohh');
  await p.evaluate(() => window.Z1Host.ai.status(true));
  await p.evaluate(() => go('health')); await p.waitForTimeout(1200);
  await p.evaluate(() => { const bt = [...document.querySelectorAll('button')].find(x => /check all|run all|check now/i.test(x.textContent)); if (bt) bt.click(); });
  await p.waitForTimeout(3000);
  txt = await p.evaluate(() => document.querySelector('#content').innerText);
  const aiLine = (txt.match(/AI brain[\s\S]{0,400}/) || [''])[0];
  console.log('  health:', aiLine.replace(/\s+/g, ' ').slice(0, 300));
  ok(/Gemini \(gemini-model\) answered/.test(txt) && /ChatGPT failed \(no API credit\)/.test(txt), 'App health: backup answered, says ChatGPT failed');
  await p.screenshot({ path: SHOTS + '/health-ai.png', fullPage: true });
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
