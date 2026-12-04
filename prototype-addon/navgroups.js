/* zero1office add-on: menu regrouped by type of work, with an icon on every item and Quick links
   (Paolo, 2026-12-01: "Yes, build all of it" on the navigation mockups). Every page stays; only the groups change:
   Home, Clients & HMO, Money, Marketing, Team, Settings. A page that is not in the plan below (one added later)
   goes into a "More" group so it never disappears. Must load LAST, after every add-on that adds menu items. */
(function () {
  if (typeof NAV === "undefined" || typeof renderNav !== "function" || window.__z1NavGroups) return;
  window.__z1NavGroups = true;

  var PLAN = [
    ["Home", ["office", "meetings", "approvals", "followups", "content", "inbox", "todo", "clients", "reports"]],
    ["Clients & HMO", ["leads", "finder", "proposals", "propgen", "pgsetup", "enrollments", "loa", "renewals", "partners", "companies"]],
    ["Money", ["billing", "spend"]],
    ["Marketing", ["campaigns", "outreach", "market"]],
    ["Team", ["agents", "hr", "applicants", "workflows", "calendar", "licenses"]],
    ["Settings", ["files", "kb", "profile", "users", "company", "accesses", "aibrain", "health", "settings"]]
  ];
  // Opens in a new tab. Add the Ask Karla website here once ask-karla.com has a site.
  var LINKS = [
    ["outlook", "Outlook", "https://outlook.office.com/mail/"],
    ["onedrive", "OneDrive", "https://www.microsoft365.com/onedrive"],
    ["ghl", "GoHighLevel", "https://app.gohighlevel.com/"]
  ];

  var P = {
    office: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M12 6h.01M16 6h.01M8 10h.01M12 10h.01M16 10h.01M8 14h.01M12 14h.01M16 14h.01"/>',
    meetings: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    approvals: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    followups: '<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/>',
    content: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
    inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
    todo: '<path d="m3 17 2 2 4-4M3 7l2 2 4-4M13 6h8M13 12h8M13 18h8"/>',
    clients: '<path d="M3 3v18h18"/><path d="M18 17V9M13 17V5M8 17v-3"/>',
    reports: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4M10 9H8M16 13H8M16 17H8"/>',
    leads: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>',
    finder: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    proposals: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 12h6M9 16h6"/>',
    propgen: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 17v4M17 19h4"/>',
    pgsetup: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    enrollments: '<rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="8" cy="12" r="2"/><path d="M14 10h4M14 14h4"/>',
    loa: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
    renewals: '<path d="M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5M21 12a9 9 0 0 1-15 6.7L3 16M3 21v-5h5"/>',
    partners: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
    companies: '<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v8h4M18 9h2a2 2 0 0 1 2 2v11h-4M10 6h4M10 10h4M10 14h4M10 18h4"/>',
    billing: '<path d="M4 2v20l3-2 3 2 2-2 2 2 3-2 3 2V2l-3 2-3-2-2 2-2-2-3 2z"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    spend: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
    campaigns: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
    outreach: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
    market: '<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
    agents: '<rect x="4" y="8" width="16" height="12" rx="2"/><path d="M12 8V4H8M2 14h2M20 14h2M9 13v2M15 13v2"/>',
    hr: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2M2 13h20"/>',
    applicants: '<circle cx="10" cy="7" r="4"/><path d="M10.3 15H7a4 4 0 0 0-4 4v2"/><circle cx="17" cy="17" r="3"/><path d="m21 21-1.9-1.9"/>',
    workflows: '<circle cx="6" cy="6" r="3"/><circle cx="18" cy="18" r="3"/><path d="M6 9v3a6 6 0 0 0 6 6h3"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    licenses: '<circle cx="12" cy="8" r="6"/><path d="M15.5 12.9 17 22l-5-3-5 3 1.5-9.1"/>',
    files: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9l-.8-1.2A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
    kb: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2zM22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
    profile: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="10" r="3"/><path d="M7 20.7a6 6 0 0 1 10 0"/>',
    users: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><circle cx="12" cy="10" r="2.5"/><path d="M8 16a4 4 0 0 1 8 0"/>',
    company: '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>',
    accesses: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
    aibrain: '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M15 2v2M15 20v2M2 15h2M2 9h2M20 15h2M20 9h2M9 2v2M9 20v2"/>',
    health: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
    settings: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
    outlook: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
    onedrive: '<path d="M17.5 19H9a7 7 0 1 1 6.7-9h1.8a4.5 4.5 0 1 1 0 9Z"/>',
    ghl: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
    more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>'
  };
  function mask(id) {
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (P[id] || P.more) + '</svg>';
    return 'url("data:image/svg+xml,' + encodeURIComponent(svg).replace(/'/g, "%27").replace(/\(/g, "%28").replace(/\)/g, "%29") + '")';
  }

  var css = "#nav .nav{justify-content:flex-start}#nav .nav .badge{margin-left:auto}" +
    "#nav .nav::before,#nav .z1ql::before{content:'';flex:0 0 16px;width:16px;height:16px;background:currentColor;opacity:.7;" +
    "-webkit-mask:var(--z1ico) center/contain no-repeat;mask:var(--z1ico) center/contain no-repeat}" +
    "#nav .nav.on::before{opacity:1}" +
    "#nav .z1ql{display:flex;align-items:center;gap:6px;font-size:13px;padding:6px 8px;border-radius:8px;color:var(--ink);text-decoration:none}" +
    "#nav .z1ql:hover{background:var(--sunken)}#nav .z1ql:focus-visible{outline:2px solid var(--brand);outline-offset:2px}" +
    "#nav .z1ql .z1ext{margin-left:auto;font-size:11px;opacity:.55}";
  // One CSS variable per page, so the icon follows the item wherever it sits. Unknown pages get a dots icon.
  css += "#nav .nav{--z1ico:" + mask("more") + "}";
  Object.keys(P).forEach(function (id) {
    css += '#nav .nav[data-go="' + id + '"],#nav .z1ql[data-ql="' + id + '"]{--z1ico:' + mask(id) + "}";
  });
  var st = document.createElement("style"); st.id = "z1NavGroupsCss"; st.textContent = css; document.head.appendChild(st);

  function regroup() {
    var all = {}, order = [];
    NAV.forEach(function (g) { (g[1] || []).forEach(function (it) { if (!all[it[0]]) { all[it[0]] = it; order.push(it); } }); });
    var used = {};
    var out = PLAN.map(function (p) {
      return [p[0], p[1].filter(function (id) { return all[id]; }).map(function (id) { used[id] = 1; return all[id]; })];
    });
    var extra = order.filter(function (it) { return !used[it[0]]; });
    if (extra.length) out.push(["More", extra]);
    out = out.filter(function (g) { return g[1].length; });
    var same = out.length === NAV.length && out.every(function (g, i) {
      return NAV[i][0] === g[0] && NAV[i][1].length === g[1].length && g[1].every(function (it, j) { return NAV[i][1][j] === it; });
    });
    if (same) return;
    NAV.length = 0; out.forEach(function (g) { NAV.push(g); });
  }

  function addLinks() {
    var nav = document.getElementById("nav"); if (!nav || nav.querySelector(".z1qlgrp")) return;
    var q = ((document.getElementById("msearch") || {}).value || "").trim().toLowerCase();
    var items = LINKS.filter(function (l) { return !q || l[1].toLowerCase().indexOf(q) > -1; });
    if (!items.length) return;
    var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
    nav.querySelectorAll("p.muted.small").forEach(function (p) { if (/No menu items match/.test(p.textContent)) p.remove(); });
    nav.insertAdjacentHTML("beforeend", '<div class="grp z1qlgrp">Quick links</div>' + items.map(function (l) {
      return '<a class="z1ql" data-ql="' + l[0] + '" href="' + esc(l[2]) + '" target="_blank" rel="noopener noreferrer" title="Opens ' + esc(l[1]) + ' in a new tab">' +
        esc(l[1]) + '<span class="z1ext" aria-hidden="true">↗</span><span class="sr-only" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)"> (opens in a new tab)</span></a>';
    }).join(""));
    if (window.Z1NavFold) window.Z1NavFold.apply();
  }

  /* ---------- pages shown as tabs on another page (Paolo, 2026-12-01: fold the 9 overlapping pages) ----------
     The first id is the page that stays in the menu; the others become tabs at the top of it. They stay in NAV
     (so Users > page access, Ask Kara and the menu search still know them) and are only left out when the menu is drawn. */
  var TABS = [
    ["approvals", "content"], ["proposals", "propgen", "pgsetup"], ["hr", "applicants"], ["reports", "clients"],
    ["campaigns", "outreach"], ["settings", "company"], ["accesses", "aibrain"], ["kb", "market"]
  ];
  // Left out of the menu: Meetings opens from the "Board room" button at the top; Referral partners until Karla has partners or sub-agents.
  var HIDE = ["meetings"], HIDE_ALWAYS = ["partners"];
  var HOST = {}; TABS.forEach(function (t) { t.slice(1).forEach(function (id) { HOST[id] = t[0]; }); });
  function can(id) { try { return !window.Z1Users || !window.Z1Users.allowed || window.Z1Users.allowed(id); } catch (err) { return true; } }
  function item(id) { var f = null; NAV.forEach(function (g) { g[1].forEach(function (it) { if (it[0] === id) f = it; }); }); return f; }
  function count(it) { try { return it && it[2] && typeof badgeCount === "function" ? badgeCount(it[2]) : 0; } catch (err) { return 0; } }
  function skip(id) {
    if (HIDE_ALWAYS.indexOf(id) > -1) return true;
    var q = ((document.getElementById("msearch") || {}).value || "").trim();
    if (q) return false;                                   // searching: every page can be found
    if (HIDE.indexOf(id) > -1) return true;
    return !!HOST[id] && can(HOST[id]);                    // a tab, when its main page is open to this person
  }

  regroup();
  var base = renderNav;
  renderNav = function () {
    regroup();
    var saved = NAV.map(function (g) { return g[1]; });
    NAV.forEach(function (g) { g[1] = g[1].filter(function (it) { return !skip(it[0]); }); });
    try { base.apply(this, arguments); } finally { NAV.forEach(function (g, i) { g[1] = saved[i]; }); }
    var nav = document.getElementById("nav");
    if (nav) {
      TABS.forEach(function (t) {
        var b = nav.querySelector('[data-go="' + t[0] + '"]'); if (!b) return;
        if (HOST[S.view] === t[0] && !b.classList.contains("on")) { b.classList.add("on"); b.setAttribute("aria-current", "page"); }
        // the main page's badge counts what waits on its tabs too
        var n = 0; t.forEach(function (id) { if (can(id)) n += count(item(id)); });
        var bd = b.querySelector(".badge");
        if (n && !bd) b.insertAdjacentHTML("beforeend", '<span class="badge">' + n + "</span>");
        else if (n) bd.textContent = n; else if (bd) bd.remove();
      });
    }
    addLinks();
  };

  function tabBar() {
    var c = document.getElementById("content"); if (!c || typeof S === "undefined") return;
    var old = c.querySelector(":scope > .z1tabs");
    var host = HOST[S.view] || S.view, fam = TABS.filter(function (t) { return t[0] === host; })[0];
    var ids = fam ? fam.filter(function (id) { return VIEWS[id] && item(id) && can(id); }) : [];
    if (ids.length < 2) { if (old) old.remove(); return; }
    var esc = function (x) { return String(x).replace(/[&<>"]/g, function (ch) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]; }); };
    var html = ids.map(function (id) {
      var it = item(id), on = id === S.view, n = count(it);
      return '<button class="z1tab' + (on ? " on" : "") + '" role="tab" aria-selected="' + on + '" data-go="' + id + '">' + esc(it[1]) +
        (n ? ' <span class="badge">' + n + "</span>" : "") + "</button>";
    }).join("");
    if (old && old.getAttribute("data-k") === S.view + "|" + html.length) return;
    if (old) old.remove();
    c.insertAdjacentHTML("afterbegin", '<div class="z1tabs" role="tablist" data-k="' + S.view + "|" + html.length + '">' + html + "</div>");
  }
  var tst = document.createElement("style");
  tst.textContent = ".z1tabs{display:flex;flex-wrap:wrap;gap:4px;margin:0 0 14px;border-bottom:1px solid var(--line,rgba(0,0,0,.12));padding-bottom:0}" +
    ".z1tab{border:0;background:none;color:var(--muted);font:inherit;font-size:13px;font-weight:600;padding:8px 12px;cursor:pointer;border-bottom:2px solid transparent;margin-bottom:-1px;display:inline-flex;align-items:center;gap:6px}" +
    ".z1tab:hover{color:var(--ink)}.z1tab.on{color:var(--brand);border-bottom-color:var(--brand)}.z1tab:focus-visible{outline:2px solid var(--brand);outline-offset:2px}";
  document.head.appendChild(tst);
  if (typeof render === "function") {
    var baseRender = render;
    render = function () { var r = baseRender.apply(this, arguments); tabBar(); return r; };
  }
  // some pages redraw #content on their own; put the tabs back when that happens
  (function () {
    var c = document.getElementById("content"); if (!c || !window.MutationObserver) return;
    var t = null;
    new MutationObserver(function () { if (!t) t = setTimeout(function () { t = null; tabBar(); }, 0); }).observe(c, { childList: true });
  })();

  // First time this browser sees the new menu: fold Settings so the daily pages are on screen.
  var FIRST = "zero1office:navGroups:v1";
  var seen = false; try { seen = !!localStorage.getItem(FIRST); localStorage.setItem(FIRST, "1"); } catch (err) { seen = true; }
  try { renderNav(); } catch (err) { /* the page renders the menu itself later */ }
  if (!seen) {
    var h = Array.prototype.filter.call(document.querySelectorAll("#nav .grp.z1fold"), function (el) {
      return el.textContent.replace("▼", "").trim() === "Settings";
    })[0];
    if (h && h.getAttribute("aria-expanded") === "true") h.click();
  }

  // the menu search box re-draws the menu without going through renderNav, so put the links back after it
  // (and, when the box is cleared, draw the menu again so tabs and hidden pages drop back out)
  var ms = document.getElementById("msearch");
  if (ms) ms.addEventListener("input", function () {
    setTimeout(function () {
      if (!ms.value.trim()) { renderNav(); return; }
      var nav = document.getElementById("nav");
      if (nav) HIDE_ALWAYS.forEach(function (id) { var b = nav.querySelector('[data-go="' + id + '"]'); if (b) b.remove(); });
      addLinks();
    }, 0);
  });

  window.Z1NavGroups = { plan: PLAN, links: LINKS, tabs: TABS, regroup: regroup, tabBar: tabBar };
})();
