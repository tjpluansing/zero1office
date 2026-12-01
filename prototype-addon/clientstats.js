/* zero1office add-on: Client stats from Karla's Maxicare Gmail, always current, with a Refresh button
   (Paolo, 2026-11-30: "Make sure Client Stats is always updated. Add a Refresh Button. Also refer to
   karlaluansing.maxicare@gmail.com for reference and details needed.").
   Appended last. Client stats (extras.js vClientsX) reads the global CLIENTS list, which has been empty since the
   sample data was removed. This file fills CLIENTS from:
     - the billing emails synced from the Maxicare Gmail (db collection "mailbill", written by the z1-mail function):
       statements give the account, coverage period (so the renewal date), billing period and amount; Maxicare's
       "Attachment for Billing Statement" breakdowns give the billing mode, how many members (lives) and the plans,
       counted only (no member names are kept);
     - SOAs added by hand in Billing & SOA (any insurer) that are not in those emails.
   It rebuilds every time Client stats is drawn and whenever a synced email arrives, so the page is never stale.
   Refresh re-reads the emails and the tracker from the database straight away. Account types are worked out from
   Maxicare's billing desk and the account name; a wrong one can be fixed on the page (db doc meta/clienttypes).
   The demo keeps its sample accounts: nothing here runs in the demo. */
(function () {
  "use strict";
  if (typeof S === "undefined" || typeof VIEWS === "undefined" || typeof CLIENTS === "undefined") return;
  if (window.Z1Host && window.Z1Host.demo) return;
  function e(s) { return esc(s == null ? "" : String(s)); }
  function say(m) { try { toast(m); } catch (err) { /* optional */ } }

  var CS = { docs: [], meta: null, types: {}, db: null, at: null, busy: false, err: "", stats: null, open: false };
  var DAY = 864e5;
  function isoDay(t) { var d = new Date(t + "T00:00:00+08:00"); return isNaN(d) ? null : d; }
  function todayMnl() { var n = new Date(Date.now() + 8 * 36e5); return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()) - 8 * 36e5); }
  function norm(n) {
    return String(n || "").toUpperCase().replace(/&/g, " AND ").replace(/[^A-Z0-9 ]/g, " ")
      .replace(/\b(INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|OPC|LTD|LIMITED|PHILS|PHIL|PHILIPPINES|PH|THE)\b/g, " ").replace(/\s+/g, " ").trim();
  }
  var BIZ = /\b(INC|INCORPORATED|CORP|CORPORATION|OPC|LTD|LIMITED|LLC|CO|COMPANY|ENTERPRISES?|TRADING|SERVICES?|SOLUTIONS?|HOLDINGS|GROUP|SCHOOL|ACADEMY|COLLEGE|UNIVERSITY|CLINIC|HOSPITAL|PHARMACY|CENTER|CENTRE|FOUNDATION|ASSOCIATION|COOPERATIVE|COOP|HOTEL|RESORT|RESTAURANT|CAFE|BAR|SHOP|STORE|MART|MARKETING|CONSTRUCTION|BUILDERS|DEVELOPMENT|MANAGEMENT|AGENCY|TRAVEL|LOGISTICS|FREIGHT|FOODS?|MOTORS|INDUSTRIES|INDUSTRIAL|SYSTEMS|TECHNOLOGIES|TECHNOLOGY|TECH|INTERNATIONAL|PHILIPPINES|CONSULTING|CONSULTANCY|PARTNERS|LAW|OFFICE|BANK|INSURANCE|REALTY|PROPERTIES|DENTAL|LABORATORY|MEDICAL|DIAGNOSTICS?|STUDIO|MEDIA|DESIGN|PRINT|SUPPLY|SUPPLIES|DISTRIBUTORS?|MANUFACTURING|EXPORTS?|IMPORTS?|VENTURES|CHURCH|MINISTRY|PARISH|DEPARTMENT|MUNICIPALITY|CITY OF|PROVINCE|BARANGAY|GOVERNMENT)\b/;
  function guessType(name, desk, lives) {
    if (desk === "ifg") return lives > 1 ? "Family" : "Individual";
    var biz = BIZ.test(String(name || "").toUpperCase());
    if (desk === "corporate") return "Corporate";
    if (desk === "sme") return "SME";
    if (!biz) return lives > 1 ? "Family" : "Individual";
    if (/\b(GOVERNMENT|DEPARTMENT|MUNICIPALITY|CITY OF|PROVINCE|BARANGAY)\b/i.test(name) && ACC_TYPES.indexOf("Government") > -1) return "Government";
    if (/\b(SCHOOL|ACADEMY|COLLEGE|UNIVERSITY)\b/i.test(name) && /TEACHER|FACULTY/i.test(name)) return "Teachers";
    return lives >= 100 ? "Corporate" : "SME";
  }
  // billing mode -> bills a year
  var MODES = { monthly: 12, quarterly: 4, "semi-annual": 2, semiannual: 2, "semi annual": 2, annual: 1, yearly: 1 };
  function modeFactor(mode) { var k = String(mode || "").toLowerCase().replace(/ly$/, "ly").trim(); return MODES[k] || (/semi/.test(k) ? 2 : /quart/.test(k) ? 4 : /month/.test(k) ? 12 : /annual|year/.test(k) ? 1 : 0); }
  function periodFactor(p) {
    if (!p || !p.from || !p.to) return 0;
    var a = isoDay(p.from), b = isoDay(p.to); if (!a || !b) return 0;
    var d = Math.round((b - a) / DAY) + 1;
    return d < 20 ? 0 : d <= 45 ? 12 : d <= 120 ? 4 : d <= 200 ? 2 : 1;
  }
  function modeName(f) { return f === 12 ? "Monthly" : f === 4 ? "Quarterly" : f === 2 ? "Semi-annual" : f === 1 ? "Annual" : ""; }
  // "Jul 1, 2026 – Jun 30, 2027" (as Billing & SOA writes it) -> { from, to }
  function textRange(t) {
    var p = String(t || "").split(/\s+[–-]\s+/); if (p.length !== 2) return null;
    function d(x) { var v = new Date(x.trim()); return isNaN(v) ? null : v.getFullYear() + "-" + String(v.getMonth() + 1).padStart(2, "0") + "-" + String(v.getDate()).padStart(2, "0"); }
    var a = d(p[0]), b = d(p[1]); return a && b ? { from: a, to: b } : null;
  }
  function tracker() { try { var B = JSON.parse(localStorage.getItem("zero1office-billing:v1") || "null"); return B && Array.isArray(B.soas) ? B.soas : []; } catch (err) { return []; } }
  function provOf(co) { var p = (typeof PROVIDERS !== "undefined" ? PROVIDERS : []).filter(function (x) { return String(x[0]).toLowerCase() === String(co || "").toLowerCase(); })[0]; return p ? [p[0], p[1]] : [co || "Maxicare", "HMO"]; }
  /** The account's product at its company, the same list as Billing & SOA's commission rates: a plan named on the
      bills (LifesavER, PRIMA, an added product) wins, else the account type (Corporate, SME, ...). */
  function ppFor(co, type, plans) {
    var P = window.Z1Billing && window.Z1Billing.prodsOf ? window.Z1Billing.prodsOf(co) || [] : [];
    var txt = " " + plans.join(" ").toLowerCase().replace(/[^a-z0-9]+/g, " ") + " ";
    var L = P.slice().sort(function (a, b) { return b.length - a.length; });
    for (var i = 0; i < L.length; i++) { var w = " " + L[i].toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() + " "; if (w.trim() && txt.indexOf(w) > -1) return L[i]; }
    if (type === "Government" && P.indexOf("Government Offices") > -1) return "Government Offices";
    return type || "Other";
  }
  var NO_DATE = { toLocaleDateString: function () { return "Not in the emails"; } };

  /** Builds one row per account (Client stats' CLIENTS shape) from the synced emails and the tracker. */
  function build() {
    var bills = [], bd = {}, seenNo = {}, now = todayMnl();
    CS.docs.forEach(function (d) {
      if (!d || !d.kind) return;
      if (d.kind === "statement" && d.no) {
        seenNo[String(d.no).toUpperCase()] = 1;
        bills.push({ no: d.no, acct: d.account_no || "", name: d.account || "", co: d.provider || "Maxicare", total: d.total || 0, on: d.statement_on || String(d.seen || "").slice(0, 10), cov: d.coverage, bill: d.billing, desk: d.desk || "" });
      } else if (d.kind === "breakdown" && d.no) bd[String(d.no).toUpperCase()] = d;
    });
    tracker().forEach(function (s) {
      var no = String(s.soa_no || "").toUpperCase(); if (!no || seenNo[no] || s.stage === "closed" && !s.amount) return;
      bills.push({ no: no, acct: s.account_no || "", name: s.account_name || "", co: s.provider || "Maxicare", total: Number(s.amount) || 0, on: s.released_on || s.due_on || "", cov: textRange(s.coverage_period), bill: textRange(s.billing_period), desk: "", manual: !s.from_mail });
    });
    // breakdowns carry the account number too; a breakdown whose statement never came still counts
    Object.keys(bd).forEach(function (no) {
      var d = bd[no]; if (seenNo[no]) return;
      bills.push({ no: no, acct: d.account_no || "", name: d.account || "", co: "Maxicare", total: 0, on: d.period && d.period.from || String(d.seen || "").slice(0, 10), cov: null, bill: d.period, desk: d.desk || "", onlyBd: true });
    });
    // group by insurer + account number, else by name
    var acc = {}, byName = {};
    bills.forEach(function (b) {
      var nk = b.co.toLowerCase() + "|" + norm(b.name), k = b.acct ? b.co.toLowerCase() + "#" + b.acct : (byName[nk] || nk);
      if (b.acct && !byName[nk]) byName[nk] = k;
      (acc[k] = acc[k] || []).push(b);
    });
    // name-only bills that match a numbered account join it
    Object.keys(acc).forEach(function (k) { if (k.indexOf("#") > -1) return; var to = byName[k]; if (to && to !== k && acc[to]) { acc[to] = acc[to].concat(acc[k]); delete acc[k]; } });
    var out = [], ended = 0, noLives = 0;
    Object.keys(acc).forEach(function (k) {
      var L = acc[k].sort(function (a, b) { return String(b.on).localeCompare(String(a.on)); }), top = L[0];
      var name = (L.filter(function (b) { return b.name && !/^Account (in email|\d+)$/.test(b.name); })[0] || top).name || ("Account " + (top.acct || ""));
      var cov = (L.filter(function (b) { return b.cov && b.cov.to; })[0] || {}).cov || null;
      var desk = (L.filter(function (b) { return b.desk; })[0] || {}).desk || "";
      var bdx = L.map(function (b) { return bd[String(b.no).toUpperCase()]; }).filter(function (x) { return x && x.lives > 0; })[0] || null;
      var regular = L.filter(function (b) { return b.total > 0 && periodFactor(b.bill); })[0] || L.filter(function (b) { return b.total > 0; })[0] || null;
      var f = (bdx && modeFactor(bdx.mode)) || (regular && periodFactor(regular.bill)) || 0, prem, est = false;
      if (regular && f) prem = Math.round(regular.total * f);
      else { // no billing mode: add up the last 12 months of bills
        var yr = new Date(now.getTime() - 365 * DAY).toISOString().slice(0, 10);
        prem = Math.round(L.filter(function (b) { return String(b.on) >= yr; }).reduce(function (t, b) { return t + (b.total || 0); }, 0)); est = true;
      }
      var renD = cov ? isoDay(cov.to) : null; if (renD) renD = new Date(renD.getTime() + DAY);
      var days = renD ? Math.round((renD - now) / DAY) : 9999;
      var last = top.on ? isoDay(String(top.on).slice(0, 10)) : null;
      // coverage ended over 60 days ago with no newer bill, or nothing billed for 13 months: no longer a client
      if ((renD && days < -60) || (!renD && last && now - last > 395 * DAY)) { ended++; return; }
      var lives = bdx ? bdx.lives : 0; if (!lives) noLives++;
      var key = k, type = CS.types[key] || guessType(name, desk, lives), pv = provOf(top.co);
      var plans = bdx && bdx.plans ? Object.keys(bdx.plans).sort(function (a, b) { return bdx.plans[b] - bdx.plans[a]; }) : [];
      var plan = (plans.length ? plans.slice(0, 2).join(", ") + (plans.length > 2 ? " +" + (plans.length - 2) : "") : "") || (f ? modeName(f) + " billing" : "From billing");
      out.push({ n: name, type: type, co: pv[0], prod: pv[1], pp: ppFor(pv[0], type, plans), plan: plan, m: lives, prem: prem, ren: renD || NO_DATE, days: days, use: null,
        g: days >= -60 && days <= 60 ? "renew" : "ok", key: key, acct: top.acct, bills: L.length, est: est, mode: f ? modeName(f) : (bdx && bdx.mode) || "", guessed: !CS.types[key], desk: desk, lastBill: top.on });
    });
    CLIENTS.length = 0; out.forEach(function (c) { CLIENTS.push(c); });
    CS.stats = { accounts: out.length, bills: bills.length, ended: ended, noLives: noLives, est: out.filter(function (c) { return c.est; }).length };
    return out;
  }

  /* ---------- data: live from the database, with Refresh ---------- */
  function take(q) { return (q && q.docs || []).map(function (x) { return typeof x.data === "function" ? x.data() : x.data; }).filter(Boolean); }
  function onData() { CS.at = new Date(); build(); if (S.view === "clients") render(); }
  function load() {
    if (!CS.db) return Promise.resolve();
    return Promise.all([
      CS.db.collection("mailbill").get().then(function (q) { CS.docs = take(q); }),
      CS.db.doc("meta/mailsync").get().then(function (x) { CS.meta = x && x.exists ? x.data() : null; }, function () { /* optional */ }),
      CS.db.doc("meta/clienttypes").get().then(function (x) { CS.types = (x && x.exists && x.data().map) || {}; }, function () { /* optional */ }),
    ]);
  }
  function refresh() {
    if (CS.busy) return; CS.busy = true; CS.err = ""; if (S.view === "clients") render();
    load().then(function () { CS.busy = false; onData(); say("Client stats updated: " + CS.stats.accounts + " account" + (CS.stats.accounts === 1 ? "" : "s")); },
      function (err) { CS.busy = false; CS.err = (err && err.message) || "Couldn't reach the database"; onData(); });
  }
  (function connect() {
    var cl = window.claude; if (!cl || !cl.use) { build(); return; }
    cl.use("db").then(function (db) {
      if (!db) { build(); return; }
      CS.db = db;
      try {
        db.collection("mailbill").onSnapshot(function (q) { CS.docs = take(q); onData(); }, function () { onData(); });
        db.doc("meta/mailsync").onSnapshot(function (x) { CS.meta = x && x.exists ? x.data() : null; if (S.view === "clients") render(); }, function () { /* optional */ });
        db.doc("meta/clienttypes").onSnapshot(function (x) { CS.types = (x && x.exists && x.data().map) || {}; onData(); }, function () { /* optional */ });
      } catch (err) { build(); }
    }, function () { build(); });
  })();
  // while Client stats is open, re-read every 5 minutes (the Gmail sync adds emails every 10 to 30 minutes)
  setInterval(function () { if (S.view === "clients" && document.visibilityState === "visible" && CS.db) load().then(onData, function () { /* next time */ }); }, 5 * 60 * 1000);

  /* ---------- the bar on Client stats ---------- */
  function ago(t) {
    if (!t || isNaN(t)) return "";
    var m = Math.round((Date.now() - t) / 6e4);
    return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : t.toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" });
  }
  function bar() {
    var st = CS.stats || { accounts: 0, bills: 0, ended: 0, noLives: 0, est: 0 }, m = CS.meta || {}, gm = m.at ? new Date(m.at) : null;
    var line = st.accounts ? st.accounts + " account" + (st.accounts === 1 ? "" : "s") + " from " + st.bills + " bill" + (st.bills === 1 ? "" : "s") : (CS.docs.length ? "No current accounts in the billing emails yet" : "Waiting for the first billing emails");
    var h = '<div class="card pad" data-cs-bar style="margin-bottom:14px;display:grid;gap:8px;border-color:var(--ok)">' +
      '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><b>Live from Karla\'s Maxicare Gmail and Billing &amp; SOA</b>' +
      '<span class="muted small">' + e(line) + (gm && !isNaN(gm) ? " · Gmail checked " + e(ago(gm)) : "") + (m.caughtUp === false || (m.at && !m.caughtUp) ? " · still reading older emails" : "") + (CS.at ? " · updated " + e(ago(CS.at)) : "") + "</span>" +
      '<button class="btn sm pri" data-cs="refresh" style="margin-left:auto"' + (CS.busy ? " disabled" : "") + ">" + (CS.busy ? "Refreshing…" : "Refresh") + "</button></div>";
    var notes = [];
    if (st.noLives) notes.push(st.noLives + " account" + (st.noLives === 1 ? " has" : "s have") + " no member count yet: lives come from Maxicare's billing breakdown (the Excel file) for each statement.");
    if (st.est) notes.push(st.est + " premium" + (st.est === 1 ? " is" : "s are") + " the last 12 months of bills, because the billing mode isn't in the email.");
    if (st.ended) notes.push(st.ended + " account" + (st.ended === 1 ? "" : "s") + " whose coverage ended over 60 days ago " + (st.ended === 1 ? "is" : "are") + " left out.");
    notes.push("Premiums are per year: the latest regular bill times bills a year. Benefit use isn't in Maxicare's emails.");
    h += '<div class="muted small" style="display:grid;gap:2px">' + notes.map(function (x) { return "<span>" + e(x) + "</span>"; }).join("") + "</div>";
    if (CS.err) h += '<div class="small" style="color:var(--bad)">Couldn\'t refresh: ' + e(CS.err) + "</div>";
    if (CLIENTS.length) {
      h += '<div><button class="btn sm" data-cs="types" aria-expanded="' + CS.open + '">' + (CS.open ? "Done fixing account types" : "Fix account types") + "</button></div>";
      if (CS.open) h += '<div class="tblwrap"><table class="t" style="min-width:560px"><tr><th>Account</th><th>Account no.</th><th>Billing</th><th>Account type</th></tr>' +
        CLIENTS.slice().sort(function (a, b) { return a.n.localeCompare(b.n); }).map(function (c) {
          return "<tr><td>" + e(c.n) + '</td><td class="num">' + e(c.acct || "—") + "</td><td>" + e(c.mode || "—") + '</td><td><select class="inp" data-cstype="' + e(c.key) + '" aria-label="Account type for ' + e(c.n) + '">' +
            ACC_TYPES.map(function (t) { return "<option" + (t === c.type ? " selected" : "") + ">" + e(t) + "</option>"; }).join("") + "</select>" + (c.guessed ? ' <span class="muted small">guessed</span>' : "") + "</td></tr>";
        }).join("") + "</table></div>";
    }
    return h + "</div>";
  }
  /** Rows and columns follow the data shown (Paolo, 2026-11-30: "Auto adjust the columns and rows depending on the
      data shown"): renewal steps with nothing renewing, tiles with no data yet (lives,
      benefit use) and table columns that are empty for every account are left out. */
  function fit(h) {
    if (typeof document === "undefined" || !document.createElement) return h;
    var t = document.createElement("template"); t.innerHTML = h; var r = t.content;
    // every account type, product and company stays listed, even with no sales yet (Paolo, 2026-11-30)
    var rb = r.querySelectorAll(".exrb"), any = [].some.call(rb, function (x) { return !/^0 accounts/.test((x.querySelector(".n") || {}).textContent || ""); });
    if (any) [].forEach.call(rb, function (x) { if (/^0 accounts/.test((x.querySelector(".n") || {}).textContent || "")) x.remove(); });
    [].forEach.call(r.querySelectorAll(".tile"), function (x) {
      var k = ((x.querySelector(".k") || {}).textContent || "").toLowerCase(), v = ((x.querySelector(".v") || {}).textContent || "").trim();
      if ((k === "lives covered" && v === "0") || (k === "hmo benefit used" && /^0%$/.test(v) && /^0 with/.test((x.querySelector(".h") || {}).textContent || ""))) x.remove();
    });
    [].forEach.call(r.querySelectorAll("table.t"), function (tb) {
      var head = tb.querySelector("tr"); if (!head) return;
      var ths = [].slice.call(head.children), body = [].slice.call(tb.querySelectorAll("tr")).slice(1);
      if (!body.length) return;
      for (var i = ths.length - 1; i >= 0; i--) {
        var name = ths[i].textContent.trim().toLowerCase(); if (["lives", "plan", "benefit used"].indexOf(name) < 0) continue;
        var empty = body.every(function (tr) { var c = tr.children[i]; var x = c ? c.textContent.trim() : ""; return !x || x === "0" || x === "—" || x === "n/a"; });
        if (empty) { ths[i].remove(); body.forEach(function (tr) { if (tr.children[i]) tr.children[i].remove(); }); }
      }
      if (tb.style && tb.style.minWidth && tb.querySelector("tr").children.length < ths.length) tb.style.minWidth = "0";
    });
    return t.innerHTML;
  }
  var OLD_NOTE = /<div class="muted small">Premiums, members and benefit use live with the insurers[^<]*<\/div>/;
  function wrap() {
    var base = VIEWS.clients; if (!base || base.__cs) return;
    var f = function () {
      build();
      var h = base.apply(this, arguments).replace(OLD_NOTE, "");
      if (h.indexOf("data-cs-bar") > -1) return fit(h);
      var k = h.indexOf("</button></div>");
      return fit(k > -1 ? h.slice(0, k + 15) + bar() + h.slice(k + 15) : bar() + h);
    };
    f.__cs = 1; f.__ln = base.__ln; VIEWS.clients = f;
  }
  wrap();
  // other add-ons re-wrap the views once the page has loaded; wrap again after them
  window.addEventListener("load", function () { setTimeout(function () { wrap(); if (S.view === "clients") render(); }, 0); });
  setTimeout(wrap, 1500);

  document.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest("[data-cs]"); if (!b) return;
    ev.preventDefault(); ev.stopPropagation();
    var a = b.getAttribute("data-cs");
    if (a === "refresh") refresh();
    else if (a === "types") { CS.open = !CS.open; render(); }
  }, true);
  document.addEventListener("change", function (ev) {
    var s = ev.target.closest && ev.target.closest("select[data-cstype]"); if (!s) return;
    ev.stopPropagation();
    var key = s.getAttribute("data-cstype"); CS.types = Object.assign({}, CS.types); CS.types[key] = s.value; build(); render();
    if (CS.db) CS.db.doc("meta/clienttypes").set({ map: CS.types }).then(function () { say("Account type saved"); }, function (err) { say("Couldn't save: " + ((err && err.message) || "database error")); });
  }, true);

  window.Z1ClientStats = { build: build, refresh: refresh, data: function () { return CS; } };
  build();
  if (S.view === "clients") render();
})();
