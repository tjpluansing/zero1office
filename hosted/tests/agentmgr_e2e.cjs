// My agents: manage agents and teams (prototype-addon/agentmgr.js).
// Same setup as e2e.cjs, then: node hosted/tests/agentmgr_e2e.cjs
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1280, height: 1000 } })).newPage();
  const errs = []; let fails = 0;
  p.on('pageerror', e => errs.push(e.stack.split('\n').slice(0, 3).join(' | ')));
  p.on('dialog', d => { console.log('DIALOG', d.type(), d.message()); d.accept(); });
  const ok = (c, s) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', s); };
  const click = (sel) => p.evaluate((s) => { const el = document.querySelector(s); if (!el) throw new Error('no ' + s); el.click(); }, sel);
  const text = () => p.evaluate(() => document.getElementById('content').innerText);
  const has = (id) => p.evaluate((i) => S.team.some(x => x.id === i), id);
  const signIn = async () => {
    await p.waitForSelector('#z1mode [data-z1mode="live"]', { timeout: 20000 });
    await p.evaluate(() => document.querySelector('#z1mode [data-z1mode="live"]').click());
    await p.waitForSelector('#z1hForm', { timeout: 15000 });
    await p.fill('#z1hE', 'paolo@ask-karla.com'); await p.fill('#z1hP', 'paolo-pass-123');
    await p.evaluate(() => document.getElementById('z1hForm').requestSubmit());
    await p.waitForFunction(() => window.Z1Auth && window.Z1Auth.me && window.Z1Auth.me(), null, { timeout: 30000 });
    await p.waitForTimeout(1500);
  };
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear()); await p.reload();
  await signIn();
  await p.evaluate(() => go('agents')); await p.waitForTimeout(300);
  let t = await text();
  ok(/Teams/.test(t) && /\+ Add team/.test(t), 'Teams card with + Add team for a Super Admin');
  ok(/under 18/.test(t), 'Proposals team shows the always-on under-18 rule');

  // add a new agent with rules
  await click('#content [data-act="add"]'); await p.waitForSelector('#f-rules');
  await p.fill('#f-name', 'Rosa'); await p.fill('#f-role', 'Claims Helper'); await p.fill('#f-dept', 'Proposals');
  await p.fill('#f-prompt', 'You help members with claims. Be warm and short.');
  await p.fill('#f-rules', 'Never promise approval\n- Always ask for the LOA number');
  await p.fill('#f-tasks', 'Check claim status\nSend claim forms');
  await p.fill('#f-kpi', 'Claims closed'); await p.fill('#f-kg', '12');
  await p.selectOption('#f-boss', 'you');
  await p.evaluate(() => document.getElementById('form').requestSubmit()); await p.waitForTimeout(400);
  let r = await p.evaluate(() => JSON.parse(JSON.stringify(S.team.find(x => x.n === 'Rosa') || null)));
  ok(r && r.d === 'Proposals' && r.rules.length === 2 && r.rules[1] === 'Always ask for the LOA number' && r.tasks.length === 2 && r.k === 'Claims closed' && r.kg === 12 && r.boss === 'you', 'new agent saved with rules, tasks, KPI and boss');
  const g = await p.evaluate((id) => window.Z1Agents.guidance(S.team.find(x => x.id === id)), r.id);
  ok(/Never promise approval/.test(g) && /under 18/.test(g) && /You help members/.test(g), 'AI persona gets instructions, own rules and Proposals team rules');

  // edit keeps extras
  await p.evaluate((id) => openForm(id), r.id); await p.waitForSelector('#f-rules');
  ok(await p.$eval('#f-rules', el => el.value) === 'Never promise approval\nAlways ask for the LOA number', 'edit form shows saved rules');
  await p.fill('#f-role', 'Claims Specialist');
  await p.evaluate(() => document.getElementById('form').requestSubmit()); await p.waitForTimeout(300);
  r = await p.evaluate((id) => JSON.parse(JSON.stringify(S.team.find(x => x.id === id))), r.id);
  ok(r.r === 'Claims Specialist' && r.rules.length === 2, 'edit saves and keeps rules');

  // duplicate
  await p.evaluate((id) => { S.expanded[id] = true; render(); }, r.id);
  await click(`[data-am="dup"][data-v="${r.id}"]`); await p.waitForSelector('#f-rules');
  ok(await p.$eval('#f-name', el => el.value) === '' && /Never promise/.test(await p.$eval('#f-rules', el => el.value)), 'duplicate opens a copy with rules and an empty name');
  await p.fill('#f-name', 'Rosa Two');
  await p.evaluate(() => document.getElementById('form').requestSubmit()); await p.waitForTimeout(300);
  ok(await p.evaluate(() => S.team.filter(x => /^Rosa/.test(x.n)).length === 2), 'duplicate adds a second agent');

  // remove built-in Maya, she stays removed even though the app re-adds Proposals agents on load
  await p.evaluate(() => { S.expanded.maya = true; render(); });
  await click('#content [data-act="del"][data-id="maya"]'); await p.waitForTimeout(200);
  await click('#cYes'); await p.waitForTimeout(400);
  ok(!(await has('maya')) && /Removed agents/.test(await text()), 'Maya moves to Removed agents');
  ok(await p.evaluate(() => { askDelete('nico'); return /Removed agents/.test(document.getElementById('cBody').innerText); }), 'every remove path offers Removed agents'); await click('#cKeep');
  await p.waitForTimeout(2000); // let the shared save go up
  await p.reload(); await p.waitForFunction(() => window.Z1Auth && window.Z1Auth.me && window.Z1Auth.me(), null, { timeout: 30000 }); await p.waitForTimeout(1500); await p.evaluate(() => go('agents')); await p.waitForTimeout(400);
  ok(!(await has('maya')), 'Maya stays removed after a reload');
  ok(await p.evaluate(() => S.team.some(x => x.n === 'Rosa' && x.rules && x.rules.length === 2)), 'Rosa and her rules are still there after a reload');
  ok(await p.evaluate(() => Object.keys(window.__fakeState.docs).some(k => /agentmgr/.test(k))), 'removed agents saved to the shared database');
  await click('[data-am="restore"][data-v="maya"]'); await p.waitForTimeout(300);
  ok(await has('maya'), 'Restore brings Maya back');

  // teams: add, rule, rename, delete
  await click('[data-am="tadd"]'); await p.waitForSelector('#z1amName');
  await p.fill('#z1amName', 'Claims'); await p.fill('#z1amRules', 'Reply within 1 hour');
  await p.evaluate(() => document.getElementById('z1amForm').requestSubmit()); await p.waitForTimeout(300);
  ok(/Claims/.test(await text()) && await p.evaluate(() => window.Z1Agents.teamRules('Claims')[0] === 'Reply within 1 hour'), 'new team with a team rule');
  await p.evaluate(() => { const x = S.team.find(y => y.n === 'Rosa Two'); x.d = 'Claims'; save(); render(); });
  await click('[data-am="tedit"][data-v="Claims"]'); await p.waitForSelector('#z1amName');
  await p.fill('#z1amName', 'Claims Desk'); await p.evaluate(() => document.getElementById('z1amForm').requestSubmit()); await p.waitForTimeout(300);
  ok(await p.evaluate(() => S.team.find(y => y.n === 'Rosa Two').d === 'Claims Desk' && window.Z1Agents.teamRules('Claims Desk').length === 1), 'renaming a team moves its agents and rules');
  await click('[data-am="tedit"][data-v="Proposals"]'); await p.waitForSelector('#z1amName');
  ok(await p.$eval('#z1amName', el => el.disabled) && /under 18/.test(await p.$eval('#z1amScrim', el => el.innerText)), 'Proposals keeps its name and shows the always-on rule');
  await click('[data-am="x"]');

  // staff are read-only
  await p.evaluate(() => { window.__me = Z1Auth.me; const m = Object.assign({}, Z1Auth.me(), { role: 'Staff' }); Z1Auth.me = () => m; render(); });
  t = await text();
  const vis = await p.evaluate(() => [...document.querySelectorAll('#content [data-act="add"], #content [data-act="del"], [data-am="tadd"]')].filter(el => el.offsetParent).length);
  ok(vis === 0 && /Only Super Admins/.test(t), 'Staff see no add, remove or team buttons');
  await p.evaluate(() => openForm(null)); await p.waitForTimeout(100);
  ok(await p.evaluate(() => document.getElementById('formScrim').hidden), 'Staff cannot open the add form');
  await p.evaluate(() => { Z1Auth.me = window.__me; render(); });

  await p.screenshot({ path: process.env.SHOT || '/tmp/agents.png', fullPage: false });
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' || ') : ''));
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
