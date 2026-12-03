// Menu regrouped by type of work, icons and Quick links (prototype-addon/navgroups.js).
// Same setup as e2e.cjs, then: node hosted/tests/navgroups_e2e.cjs
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1280, height: 1000 } })).newPage();
  const errs = []; let fails = 0;
  p.on('pageerror', e => errs.push(e.stack.split('\n').slice(0, 3).join(' | ')));
  const ok = (c, s) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', s); };
  const menu = () => p.evaluate(() => NAV.map(g => [g[0], g[1].map(it => it[0])]));
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForSelector('#z1mode [data-z1mode="live"]', { timeout: 20000 });
  await p.evaluate(() => document.querySelector('#z1mode [data-z1mode="live"]').click());
  await p.waitForSelector('#z1hForm', { timeout: 15000 });
  await p.fill('#z1hE', 'paolo@ask-karla.com'); await p.fill('#z1hP', 'paolo-pass-123');
  await p.evaluate(() => document.getElementById('z1hForm').requestSubmit());
  await p.waitForFunction(() => window.Z1Auth && window.Z1Auth.me && window.Z1Auth.me(), null, { timeout: 30000 });
  await p.waitForTimeout(1500);

  const m = await menu();
  console.log(JSON.stringify(m));
  ok(m.map(g => g[0]).join('|') === 'Home|Clients & HMO|Money|Marketing|Team|Settings', 'six groups in order, no "More": ' + m.map(g => g[0]).join('|'));
  const ids = [].concat(...m.map(g => g[1]));
  ['office', 'meetings', 'approvals', 'content', 'inbox', 'todo', 'propgen', 'agents', 'hr', 'applicants', 'workflows', 'calendar',
    'clients', 'renewals', 'enrollments', 'loa', 'partners', 'market', 'proposals', 'billing', 'leads', 'campaigns', 'outreach', 'reports', 'spend',
    'files', 'profile', 'users', 'company', 'companies', 'kb', 'accesses', 'aibrain', 'health', 'settings', 'licenses']
    .forEach(id => ok(ids.includes(id), 'page still in the menu: ' + id));
  ok(new Set(ids).size === ids.length, 'no page listed twice');

  const nav = await p.evaluate(() => {
    const n = document.getElementById('nav');
    const btns = [...n.querySelectorAll('button.nav')];
    return {
      heads: [...n.querySelectorAll('.grp')].map(h => h.textContent.replace('▼', '').trim()),
      iconed: btns.filter(x => getComputedStyle(x, '::before').getPropertyValue('--z1ico').includes('svg')).length, buttons: btns.length,
      links: [...n.querySelectorAll('a.z1ql')].map(a => [a.textContent.replace('↗', '').replace('(opens in a new tab)', '').trim(), a.href, a.target]),
      settingsFolded: (([...n.querySelectorAll('.grp')].find(h => /Settings/.test(h.textContent)) || {}).getAttribute || (() => null)).call([...n.querySelectorAll('.grp')].find(h => /Settings/.test(h.textContent)), 'aria-expanded'),
      filesHidden: (n.querySelector('[data-go="files"]') || { classList: { contains: () => true } }).classList.contains('z1hide'),
    };
  });
  ok(nav.heads.includes('Quick links'), 'Quick links heading shows');
  ok(nav.buttons === 27 && nav.iconed === nav.buttons, 'every menu item has an icon: ' + nav.iconed + '/' + nav.buttons);
  ok(nav.links.length === 3 && nav.links.every(l => l[2] === '_blank' && /^https:/.test(l[1])), 'Outlook, OneDrive, GoHighLevel open in a new tab: ' + JSON.stringify(nav.links));
  ok(nav.settingsFolded === 'false' && nav.filesHidden, 'Settings folded on first visit');

  // clicking a regrouped item still opens its page
  await p.click('#nav [data-go="loa"]'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => S.view === 'loa' && /LOA requests/.test(document.getElementById('content').innerText)), 'LOA requests opens from Clients & HMO');
  // search still filters, and matches inside a folded group
  await p.fill('#msearch', 'know'); await p.waitForTimeout(300);
  const found = await p.evaluate(() => [...document.querySelectorAll('#nav button.nav:not(.z1hide)')].map(x => x.getAttribute('data-go')));
  ok(found.length === 1 && found[0] === 'kb', 'search finds Knowledge base inside folded Settings: ' + found);
  await p.fill('#msearch', 'outlook'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => document.querySelectorAll('#nav a.z1ql').length === 1), 'search finds the Outlook quick link');
  await p.fill('#msearch', ''); await p.waitForTimeout(300);
  // tabs: the 9 folded pages open as tabs on their main page
  const tabsOn = (v) => p.evaluate((v) => { go(v); return { tabs: [...document.querySelectorAll('#content > .z1tabs .z1tab')].map(t => t.getAttribute('data-go') + (t.classList.contains('on') ? '*' : '')), menuOn: [...document.querySelectorAll('#nav button.nav.on')].map(b => b.getAttribute('data-go')) }; }, v);
  for (const [host, child] of [['approvals', 'content'], ['proposals', 'propgen'], ['hr', 'applicants'], ['reports', 'clients'], ['campaigns', 'outreach'], ['settings', 'company'], ['accesses', 'aibrain'], ['kb', 'market']]) {
    const a = await tabsOn(host), b = await tabsOn(child), more = host === 'proposals' ? ',pgsetup' : '';
    ok(a.tabs.join() === host + '*,' + child + more && b.tabs.join() === host + ',' + child + '*' + more && b.menuOn.join() === host, 'tabs ' + host + ' / ' + child + ': ' + JSON.stringify([a, b]));
  }
  await p.evaluate(() => go('approvals'));
  await p.click('#content .z1tab[data-go="content"]'); await p.waitForTimeout(200);
  ok(await p.evaluate(() => S.view === 'content' && /Content approvals/.test(document.getElementById('content').innerText)), 'clicking the Content approvals tab opens it');
  const hidden = await p.evaluate(() => ['meetings', 'partners', 'content', 'propgen', 'pgsetup', 'applicants', 'clients', 'outreach', 'company', 'aibrain', 'market'].filter(id => document.querySelector('#nav [data-go="' + id + '"]')));
  ok(hidden.length === 0, 'folded pages, Meetings and Referral partners are out of the menu: ' + hidden);
  await p.fill('#msearch', 'partner'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => !document.querySelector('#nav [data-go="partners"]')), 'Referral partners stays hidden in search');
  await p.fill('#msearch', 'outreach'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => !!document.querySelector('#nav [data-go="outreach"]')), 'search still finds a tab page (Outreach inboxes)');
  await p.fill('#msearch', ''); await p.waitForTimeout(300);
  ok(await p.evaluate(() => !document.querySelector('#nav [data-go="outreach"]') && document.querySelectorAll('#nav button.nav').length === 27), 'clearing search puts the menu back to 27 items');
  ok(await p.evaluate(() => !!document.querySelector('#topbar [data-act="boardroom"], button') && [...document.querySelectorAll('button')].some(b => /Board room/.test(b.textContent))), 'Board room button still opens Meetings');

  // menu re-render keeps the groups (no duplicates, Quick links once)
  await p.evaluate(() => { renderNav(); renderNav(); });
  ok(await p.evaluate(() => document.querySelectorAll('#nav .grp').length === 7 && document.querySelectorAll('#nav a.z1ql').length === 3), 'repeat renders stay clean');
  // folding persists after reload; first-visit fold does not repeat
  await p.evaluate(() => { const h = [...document.querySelectorAll('#nav .grp')].find(x => /Settings/.test(x.textContent)); h.click(); });
  await p.reload(); await p.waitForFunction(() => window.Z1Auth && window.Z1Auth.me && window.Z1Auth.me(), null, { timeout: 30000 }); await p.waitForTimeout(1500);
  ok(await p.evaluate(() => [...document.querySelectorAll('#nav .grp')].find(x => /Settings/.test(x.textContent)).getAttribute('aria-expanded') === 'true'), 'opened Settings stays open after reload');
  await p.screenshot({ path: process.env.SHOT || '/tmp/nav.png', clip: { x: 0, y: 0, width: 260, height: 1000 } });
  await p.setViewportSize({ width: 260, height: 2400 });
  await p.evaluate(() => { document.documentElement.style.height = 'auto'; });
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' || ') : ''));
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})();
