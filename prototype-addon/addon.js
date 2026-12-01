/*
 * zero1office add-on, loaded after the original page's own scripts.
 * Adds, without changing anything already there:
 *   1. Sign-in in front of the office (demo accounts, password "demo").
 *   2. A "Billing & SOA" page: the SOA collections tracker and provider payouts with Karla's receipts.
 *   3. Nina and Sol in the 3D office working from that tracker, plus "From your trackers" in the office panel.
 * Billing data is kept in this browser only. It starts empty (no sample SOAs).
 */
/* Keep add-on data across reloads (Paolo, 2026-12-01: "Check Applicants as data is not saved").
   The original page's load() keeps only the S.data keys its defaultData() knows, and its start-up saves right away,
   so add-on keys such as lists (Applicants, Enrollments, LOA), renewals, licenses, hr and found were dropped on every
   reload and the empty value was written back. Copy them back from the record as it was before the app started
   (window.Z1_SAVED, taken by the hosted shim; otherwise browser storage), then save once so the server copy is whole. */
(function () {
  try {
    if (typeof S !== "object" || !S || !S.data) return;
    var key = typeof STORE === "string" && /^zero1office-mock:/.test(STORE) ? STORE : "zero1office-mock:v3";
    var raw = window.Z1_SAVED && window.Z1_SAVED[key] != null ? window.Z1_SAVED[key] : localStorage.getItem(key);
    var p = JSON.parse(raw || "null"), back = 0;
    if (!p || !p.data || typeof p.data !== "object") return;
    Object.keys(p.data).forEach(function (k) { if (S.data[k] === undefined && p.data[k] != null) { S.data[k] = p.data[k]; back++; } });
    if (back && typeof save === "function") save();
  } catch (e) { /* nothing saved yet */ }
})();
(function () {
  "use strict";

  /* ---------- small helpers ---------- */
  var DAY = 86400000;
  function today() { var d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
  function daysAgo(n) { var d = new Date(Date.now() - n * DAY); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
  function daysBetween(fromIso) { return Math.floor((Date.now() - new Date(fromIso).getTime()) / DAY); }
  function peso(n) { return n == null || n === "" ? "—" : "₱" + Number(n).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function fmtDate(d) { return d ? new Date(d + (d.length === 10 ? "T00:00:00" : "")).toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "numeric" }) : "—"; }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : (many || one + "s")); }
  function e(s) { return esc(s); }
  function store(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || "null"); localStorage.setItem(k, JSON.stringify(v)); } catch (err) { return null; } }
  function say(msg) { try { toast(msg); } catch (err) { /* toast is optional */ } }

  /* ---------- 1. sign-in ----------
     Accounts are managed by Super Admins in Settings > Users (users.js, 2026-11-27). users.js checks the
     email and password against the shared user list and calls Z1Auth.set(user). `me` keeps the old shape
     { email, name, role, perms } so the rest of this file is unchanged. */
  var AUTH_KEY = "zero1office-auth:v1";
  var me = null;
  function can(p) { return !!me && me.perms.indexOf(p) > -1; }

  var gate = document.createElement("div");
  gate.className = "z1-login";
  gate.innerHTML =
    '<div class="card"><div class="logo" id="z1LoginLogo"><div class="mark">0<b>1</b></div><div class="word">zero<span>1</span>office</div></div>' +
    '<div><h2>Sign in</h2><p class="muted small">Use your @ask-karla.com email and the password you were given.</p></div>' +
    '<form id="z1LoginForm" novalidate>' +
    '<label class="fld" for="z1Email">Email<input class="inp" id="z1Email" type="email" autocomplete="username" placeholder="you@ask-karla.com"></label>' +
    '<label class="fld" for="z1Pw">Password<input class="inp" id="z1Pw" type="password" autocomplete="current-password"></label>' +
    '<span class="err" id="z1LoginErr" role="alert"></span>' +
    '<button class="btn pri" type="submit" id="z1LoginBtn" style="justify-content:center;padding:10px">Sign in</button></form>' +
    '<p class="hint" id="z1LoginHint">Forgot your password or need an account? Ask Paolo or Karla.</p></div>';
  document.body.appendChild(gate);
  gate.querySelector("form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var em = document.getElementById("z1Email").value.trim().toLowerCase(), pw = document.getElementById("z1Pw").value, err = document.getElementById("z1LoginErr");
    if (!/^[^@\s]+@ask-karla\.com$/.test(em)) { err.textContent = "Use your @ask-karla.com email."; return; }
    if (!window.Z1Users || !window.Z1Users.signIn) { err.textContent = "Still loading. Try again in a moment."; return; }
    var btn = document.getElementById("z1LoginBtn"); btn.disabled = true; err.textContent = "";
    window.Z1Users.signIn(em, pw).then(function (u) {
      btn.disabled = false;
      if (!u) { err.textContent = "Wrong email or password."; return; }
      document.getElementById("z1Pw").value = ""; setMe(u);
    }, function (m) { btn.disabled = false; err.textContent = (m && m.message) || String(m || "Sign-in failed. Try again."); });
  });
  function setMe(u) {
    me = u || null;
    if (me) store(AUTH_KEY, { email: me.email }); else { try { localStorage.removeItem(AUTH_KEY); } catch (err) { /* private mode */ } }
    lock(); render(); if (me) pushLive();
    if (me && typeof mbSoon === "function" && MB) mbSoon();
  }
  function lock() {
    gate.hidden = !!me;
    document.body.classList.toggle("z1-locked", !me);
    renderMe();
    if (!me) setTimeout(function () { var i = document.getElementById("z1Email"); if (i) i.focus(); }, 0);
  }
  var meBox = document.createElement("div");
  meBox.className = "z1-me";
  document.getElementById("side").appendChild(meBox);
  function renderMe() {
    if (me && window.Z1Users && window.Z1Users.meBox) { meBox.innerHTML = window.Z1Users.meBox(me); return; }
    meBox.innerHTML = me ? '<span><b>' + e(me.name) + '</b><small>' + e(me.role) + '</small></span><button class="btn sm" data-z1="signout">Sign out</button>' : "";
  }
  window.Z1Auth = { me: function () { return me; }, set: setMe, renderMe: renderMe, key: AUTH_KEY };

  /* ---------- 2. SOA tracker data ---------- */
  var PROV = ["Maxicare", "Medicard", "Intellicare", "Pacific Cross", "IMS", "KHL", "FWD"];
  var STAGES = [
    { id: "draft", label: "Pending", short: "Pending", next: "Add the release date once the SOA goes to the client" },
    { id: "awaiting_payment", label: "SOA released, awaiting client payment", short: "Awaiting payment", next: "Follow up the client for payment" },
    { id: "awaiting_docs", label: "Paid, awaiting provider receipt / 2307", short: "Receipt / 2307", next: "Get the provider's receipt and the client's 2307" },
    { id: "awaiting_commission", label: "Awaiting commission", short: "Awaiting commission", next: "Wait for the provider's commission payout" },
    { id: "receipt_due", label: "Commission received, Karla's receipt due", short: "Karla's receipt due", next: "Karla issues her receipt to the provider" },
    { id: "receipt_issued", label: "Receipt issued to provider", short: "Receipt issued", next: "Close once everything is filed" },
    { id: "closed", label: "Closed", short: "Closed", next: "" },
  ];
  function stageInfo(id) { return STAGES.filter(function (s) { return s.id === id; })[0]; }
  function stageIdx(id) { for (var i = 0; i < STAGES.length; i++) if (STAGES[i].id === id) return i; return 0; }
  var STUCK_AFTER = { draft: 3, awaiting_docs: 14, awaiting_commission: 45, receipt_due: 3, receipt_issued: 14 };
  var AGING = ["Not yet due", "1–30 days", "31–60 days", "61–90 days", "Over 90 days"];

  var DATA_KEY = "zero1office-billing:v1";
  var B = store(DATA_KEY);
  if (!B || !Array.isArray(B.soas) || !Array.isArray(B.payouts)) B = seed();

  function payout(id) { return B.payouts.filter(function (d) { return d.id === id; })[0] || null; }
  function soa(id) { return B.soas.filter(function (s) { return s.id === id; })[0] || null; }
  function computeStage(s) {
    var d = s.disbursement_id ? payout(s.disbursement_id) : null;
    if (s.closed_on) return "closed";
    if (d && d.receipt_issued_on) return "receipt_issued";
    if (d) return "receipt_due";
    if (!s.released_on) return "draft";
    if (!s.paid_on) return "awaiting_payment";
    if (!s.provider_receipt_on || (s.cwt_applicable && !s.form_2307_on)) return "awaiting_docs";
    return "awaiting_commission";
  }
  function flags(s) {
    var overdue = s.stage === "awaiting_payment" && s.due_on ? Math.max(0, daysBetween(s.due_on)) : 0;
    var inStage = daysBetween(s.stage_changed_at), lim = STUCK_AFTER[s.stage];
    var stuck = lim !== undefined && inStage > lim ? inStage : 0;
    var m2307 = !!s.cwt_applicable && !!s.paid_on && !s.form_2307_on && s.stage !== "closed";
    var open = !s.paid_on && s.stage !== "closed", suspended = open && !!s.suspended_on, followup = open && !!s.followup_on; // from Maxicare's emails
    return { overdue: overdue, stuck: stuck, m2307: m2307, suspended: suspended, followup: followup, need: overdue > 0 || stuck > 0 || m2307 || suspended || followup };
  }
  function aging(s) {
    if (s.stage !== "awaiting_payment") return null;
    var d = s.due_on ? daysBetween(s.due_on) : 0;
    return d <= 0 ? 0 : d <= 30 ? 1 : d <= 60 ? 2 : d <= 90 ? 3 : 4;
  }
  function addEvent(soaId, kind, body) {
    B.events.push({ id: "e" + Date.now() + Math.random().toString(36).slice(2, 6), soa_id: soaId, at: new Date().toISOString(), who: me ? me.name : "System", kind: kind, body: body });
  }
  /** Tidy, validate, fill defaults and work out the stage, logging a stage change. Throws on bad input. */
  function writeSoa(r) {
    ["soa_no", "provider", "account_name"].forEach(function (k) { r[k] = String(r[k] || "").trim(); });
    if (!r.soa_no || !r.provider || !r.account_name) throw new Error("SOA number, provider and account are required.");
    if (!(r.amount >= 0)) throw new Error("Amount must be zero or more.");
    if (B.soas.some(function (x) { return x.id !== r.id && x.provider.toLowerCase() === r.provider.toLowerCase() && x.soa_no === r.soa_no; }))
      throw new Error("SOA " + r.soa_no + " from " + r.provider + " already exists.");
    if (r.due_on && r.released_on && r.due_on < r.released_on) throw new Error("The due date can't be before the release date.");
    if (r.paid_on && !r.released_on) throw new Error("Add the release date before the payment date.");
    if (r.disbursement_id) { var d = payout(r.disbursement_id); if (d && d.provider.toLowerCase() !== r.provider.toLowerCase()) throw new Error("SOA " + r.soa_no + " is from " + r.provider + ", but this payout is from " + d.provider + "."); }
    if (r.paid_on && r.paid_amount == null) r.paid_amount = r.amount;
    if (r.commission_rate != null && (r.commission_expected == null || r.auto_comm)) { r.commission_expected = Math.round(r.amount * r.commission_rate * 100) / 100; r.auto_comm = true; }
    var old = soa(r.id), st = computeStage(r);
    if (!old || old.stage !== st) { r.stage_changed_at = new Date().toISOString(); r.stage = st; addEvent(r.id, "stage", stageInfo(st).label); }
    else { r.stage = st; r.stage_changed_at = old.stage_changed_at; }
    if (old) Object.assign(old, r); else B.soas.push(r);
  }
  function restage() { B.soas.forEach(function (s) { var st = computeStage(s); if (st !== s.stage) { s.stage = st; s.stage_changed_at = new Date().toISOString(); addEvent(s.id, "stage", stageInfo(st).label); } }); }
  function blank() {
    return { id: "s" + Date.now(), soa_no: "", provider: (Z && Z.co) || "Maxicare", account_name: "", product: null, coverage_period: null, amount: 0, released_on: null, due_on: null,
      paid_on: null, paid_amount: null, payment_ref: null, provider_receipt_no: null, provider_receipt_on: null, cwt_applicable: false, cwt_amount: null,
      form_2307_on: null, commission_rate: null, commission_expected: null, auto_comm: false, disbursement_id: null, commission_amount: null,
      closed_on: null, ghl_link: null, notes: null, stage: "draft", stage_changed_at: new Date().toISOString() };
  }
  function commit(msg) { LR = {}; store(DATA_KEY, B); if (msg) say(msg); render(); pushLive(); }
  /** Commission rates. Paolo, 2026-12-01: "Expected commissions is not updating." SOAs from the emails carry no
      rate, so each company has rates Karla can set (CFG.rates, below). Until she does, the rate is estimated from
      the payouts already tied to SOAs: commission lines ÷ the amounts of the SOAs they pay. */
  var LR = {};
  function learnedRate(prov) {
    var P = String(prov).toLowerCase(), hit = LR[P];
    if (hit && Date.now() - hit.t < 1500) return hit.r; // one render asks this once per SOA
    var r = learnRate(P); LR[P] = { r: r, t: Date.now() }; return r;
  }
  function learnRate(P) {
    var seen = {}, c = 0, a = 0;
    B.payouts.forEach(function (d) {
      if (String(d.provider).toLowerCase() !== P) return;
      (d.lines || []).forEach(function (l) {
        var ids = [].concat(l.soa_ids || []).filter(function (id) { return !seen[id] && soa(id); });
        if (!ids.length || !(Number(l.amount) > 0)) return;
        c += Number(l.amount); ids.forEach(function (id) { seen[id] = 1; var x = soa(id); a += Number(x.paid_amount != null ? x.paid_amount : x.amount) || 0; });
      });
    });
    var r = a > 0 ? c / a : 0;
    return r > 0 && r < 0.5 ? Math.round(r * 10000) / 10000 : null;
  }
  /* Billing settings shared by everyone (db doc meta/billingcfg, else this browser): commission rates per company and
     product, and the mailbox each company's dashboard reads. Paolo, 2026-12-01: "List Maxicare Products as they have
     different rates. Do the same for the HMO other companies. Make Maxicare Corporate have options: 7%, 6% & 5%." */
  var CFG = B.cfg || { rates: {}, mail: {} }, CFGDB = null;
  function cfgClean(d) { return { rates: (d && d.rates) || {}, mail: (d && d.mail) || {}, products: (d && d.products) || {} }; }
  CFG = cfgClean(CFG);
  function cfgSave(next, msg) {
    CFG = cfgClean(next); B.cfg = CFG; LR = {}; store(DATA_KEY, B);
    if (CFGDB) CFGDB.doc("meta/billingcfg").set(CFG).then(function () { say(msg); }, function (err) { say("Couldn't save for everyone: " + ((err && err.message) || "database error")); });
    else say(msg);
    render();
  }
  var CORP_OPTS = [0.07, 0.06, 0.05];
  /* The companies are the ones in Settings > Companies (Paolo, 2026-12-01: "Why is Oona and PhilPlans not reflecting
     even though it is listed under Settings - Companies"). The fixed list is only a fallback before Settings loads. */
  function coList() {
    var cs = (typeof S !== "undefined" && S.data && S.data.companies) || [], seen = {}, out = [];
    cs.forEach(function (c) { var n = c && String(c.n || "").trim(); if (n && !seen[n.toLowerCase()]) { seen[n.toLowerCase()] = 1; out.push({ n: n, prod: c.prod || "" }); } });
    return out.length ? out : PROV.map(function (n) { return { n: n, prod: n === "FWD" ? "Life Insurance" : "HMO" }; });
  }
  function companies() { return coList().map(function (c) { return c.n; }); }
  /* Products per company (Paolo, 2026-12-01): HMOs get Prepaid, Individual, Family, SME and Corporate; Teachers, Groups
     and Government Offices are for IMS and KHL only; Maxicare's Prepaid is LifesavER and PRIMA. Anything else is added
     with "Add product". Returns [{n, group}] where group is the heading a row sits under. */
  var HMO_BASE = ["Prepaid", "Individual", "Family", "SME", "Corporate"], HMO_GOV = ["Teachers", "Groups", "Government Offices"];
  function isHmo(co) { var c = coList().filter(function (x) { return x.n.toLowerCase() === String(co).toLowerCase(); })[0]; return c ? /hmo/i.test(c.prod) : false; }
  function prodsOf(co) {
    var out = [], up = String(co).toUpperCase();
    if (isHmo(co)) HMO_BASE.forEach(function (p) {
      if (p === "Prepaid" && up === "MAXICARE") { out.push({ n: "LifesavER", group: "Prepaid" }); out.push({ n: "PRIMA", group: "Prepaid" }); }
      else out.push({ n: p });
    });
    if (up === "IMS" || up === "KHL") HMO_GOV.forEach(function (p) { out.push({ n: p }); });
    var have = {}; out.forEach(function (x) { have[x.n.toLowerCase()] = 1; });
    (CFG.products[co] || []).forEach(function (p) { if (!have[p.toLowerCase()]) { have[p.toLowerCase()] = 1; out.push({ n: p, custom: true }); } });
    return out;
  }
  function prods(co) { return prodsOf(co).map(function (x) { return x.n; }); }
  /** Typed-but-unsaved rates survive Add product / Remove redraws. */
  function keepDraft(co) { Z.rdraft = Z.rdraft || {}; var d = Z.rdraft[co] = {}; prods(co).forEach(function (p) { var el = document.getElementById(rateId(p)); if (el && el.tagName === "INPUT") d[p] = el.value; }); }
  /** Company choices for the SOA and payout forms, keeping an older value that is no longer in Settings. */
  function provOpts(cur) { var a = companies(); if (cur && a.indexOf(cur) < 0) a.push(cur); return a; }
  // Client stats lists the same companies and products (Paolo, 2026-12-01: "Under Client Stats. Give options to see per company and per product.")
  window.Z1Billing = { companies: companies, prodsOf: function (co) { return prods(co); } };
  function rateId(p) { return "z1rate-" + String(p).replace(/[^A-Za-z0-9]+/g, "_"); }
  /** The SOA's product: what was typed on it, else the account type from Client stats (Corporate, SME, ...). */
  var TYPEMAP = { t: 0, m: {} };
  function productOf(s) {
    var P = prods(s.provider).slice().sort(function (a, b) { return b.length - a.length; }), typed = String(s.product || "").toLowerCase();
    for (var i = 0; i < P.length; i++) if (typed && new RegExp("(^|[^a-z0-9])" + P[i].toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "($|[^a-z0-9])").test(typed)) return P[i];
    if (Date.now() - TYPEMAP.t > 5000) {
      TYPEMAP = { t: Date.now(), m: {} };
      try { (window.Z1ClientStats && window.Z1ClientStats.build ? window.Z1ClientStats.build() || [] : []).forEach(function (c) { if (c && c.n && c.type) TYPEMAP.m[mbNorm(c.n)] = c.type; }); } catch (err) { /* Client stats is optional */ }
    }
    return TYPEMAP.m[mbNorm(s.account_name)] || null;
  }
  function provRate(prov, product) {
    var R = CFG.rates[prov] || {};
    if (product && R[product] != null) return { rate: R[product], set: true, product: product };
    var l = learnedRate(prov); return l != null ? { rate: l, set: false } : null;
  }
  function ratesSet(prov) { var R = CFG.rates[prov] || {}; return Object.keys(R).filter(function (k) { return k !== "_all"; }).length; }
  function pct(r) { return (Math.round(r * 10000) / 100) + "%"; }
  /** What the SOA should earn: a typed amount wins, then the SOA's own rate, then the company's rate for its product. */
  function expComm(s) {
    if (s.commission_expected != null && !s.auto_comm) return s.commission_expected;
    var r = s.commission_rate != null ? s.commission_rate : (provRate(s.provider, productOf(s)) || {}).rate;
    return r != null ? Math.round((Number(s.amount) || 0) * r * 100) / 100 : Number(s.commission_expected) || 0;
  }

  // Paolo, 2026-11-25: "Remove all dummy data". The tracker starts empty; old sample SOAs and payouts are removed
  // from saved data (matched on id and number together), and anything Paolo or Karla added is kept.
  function seed() { return { soas: [], events: [], payouts: [] }; }
  var SAMPLE_SOA = { s1: "MX-2026-0412", s2: "MC-88120", s3: "IC-55102", s4: "MX-2026-0398", s5: "KHL-7781", s6: "MX-2026-0377", s7: "MX-2026-0380", s8: "IC-54990", s9: "FWD-GL-301" };
  var SAMPLE_PAY = { d1: "DV-24-1188", d2: "CV-0931" };
  if (!B.noDummy) {
    B.soas = B.soas.filter(function (x) { return SAMPLE_SOA[x.id] !== x.soa_no; });
    B.payouts = B.payouts.filter(function (x) { return SAMPLE_PAY[x.id] !== x.reference; });
    var keepS = {}; B.soas.forEach(function (x) { keepS[x.id] = 1; });
    var keepP = {}; B.payouts.forEach(function (x) { keepP[x.id] = 1; });
    B.soas.forEach(function (x) { if (x.disbursement_id && !keepP[x.disbursement_id]) { x.disbursement_id = null; x.stage = computeStage(x); } });
    B.events = (B.events || []).filter(function (x) { return keepS[x.soa_id]; });
    B.noDummy = true; store(DATA_KEY, B);
  }


  /* ---------- SOAs from Karla's Maxicare Gmail (Paolo, 2026-11-25: "For SOAs and Billing refer to karlaluansing.maxicare@gmail.com") ----------
     Maxicare emails every billing statement with a subject like
     "Billing Statement Number: BS1000232102 Due: December 10, 2026 for Account 9700810995 - SIMPLY SOURCE PH OPC".
     Find SOAs in Gmail reads those subjects (Gmail search_threads, read-only) and lists each statement once. You tick which
     ones to add; nothing is added on its own. The amount sits in the PDF, so it is left for you to fill in. Only the
     statement number, account name, dates and a link to the email are kept, in this browser, like every other SOA. */
  var GMAIL = "Gmail", GM_KEY = "zero1office:gmail-soa:on";
  var GM = { busy: false, err: "", list: [], pick: {}, user: {}, next: "", pages: 0, at: 0, auto: false };
  var GM_Q = 'subject:("billing statement number" OR "billing statement no")';
  var MONTHS = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
  function isoOf(txt) {
    var m = /([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})/.exec(txt || ""); if (!m) return null;
    var mo = MONTHS[m[1].toLowerCase()]; if (!mo) return null;
    return m[3] + "-" + String(mo).padStart(2, "0") + "-" + String(m[2]).padStart(2, "0");
  }
  function localIso(t) { var d = new Date(t); if (isNaN(d)) return null; return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
  /** One SOA from an email subject, or null when the subject isn't a Maxicare billing statement. */
  function gmParse(subject) {
    var sub = String(subject || "").replace(/\[\s*ref:.*$/i, "").replace(/\s+/g, " ").trim();
    var no = /(?:^|[^A-Z0-9])(BS\d{6,})\b/i.exec(sub); if (!no || !/billing statement/i.test(sub)) return null;
    var due = /Due:?\s*([A-Za-z]+\s+\d{1,2},?\s+\d{4})/i.exec(sub);
    var acct = /\b\d{8,12}(?:\s*-\s*\d{8,12})*\s+[-–]\s+(.+)$/.exec(sub);
    var name = acct ? acct[1].trim() : (/\s[-–]\s+([^-–]+)$/.exec(sub) || [])[1] || "";
    return { no: no[1].toUpperCase(), due: due ? isoOf(due[1]) : null, name: name.replace(/\s+/g, " ").slice(0, 120).trim() };
  }
  function gmThreads(res) {
    var p = res && res.payload; if (p && Array.isArray(p.threads)) return p;
    var out = { threads: [] };
    if (res && Array.isArray(res.content)) res.content.forEach(function (b) { if (b && b.type === "text") { try { var j = JSON.parse(b.text); if (j && Array.isArray(j.threads)) { out.threads = out.threads.concat(j.threads); if (j.nextPageToken) out.nextPageToken = j.nextPageToken; } } catch (err) { /* skip */ } } });
    return out;
  }
  function gmHave(no) { return B.soas.some(function (x) { return x.provider.toLowerCase() === "maxicare" && String(x.soa_no).toUpperCase() === no; }); }
  function gmFresh(x) { return x.due ? daysBetween(x.due) <= 30 : !!x.on && daysBetween(x.on) <= 45; } // due in the last 30 days or later (or emailed in the last 45 days when no due date): ticked by default
  function gmScan(more) {
    if (GM.busy) return;
    var cl = window.claude;
    if (!cl || !cl.use) { GM.err = "Open Zero1Office on claude.ai to read Gmail."; drawModal(); render(); return; }
    if (!more) { GM.list = []; GM.pick = {}; GM.user = {}; GM.next = ""; GM.pages = 0; }
    GM.busy = true; GM.err = ""; drawModal(); if (S.view === "billing") render();
    cl.use("mcp").then(function (mcp) {
      if (!mcp) throw { code: "unavailable_here" };
      var input = { query: GM_Q, pageSize: 50, view: "THREAD_VIEW_MINIMAL" }; if (more && GM.next) input.pageToken = GM.next;
      return mcp.callTool(GMAIL, "search_threads", input);
    }).then(function (res) {
      var r = gmThreads(res), seen = {}; GM.list.forEach(function (x) { seen[x.no] = x; });
      (r.threads || []).forEach(function (t) {
        (t.messages || []).forEach(function (msg) {
          var x = gmParse(msg && msg.subject); if (!x) return;
          var url = [msg.viewUrl, t.viewUrl].filter(function (u) { return /^https:\/\/mail\.google\.com\//.test(u || ""); })[0] || "";
          var day = localIso(msg.date), old = seen[x.no];
          if (old) { if (!old.due && x.due) old.due = x.due; if (day && (!old.on || day < old.on)) old.on = day; if (!old.name && x.name) old.name = x.name; return; }
          x.on = day; x.url = url; x.have = gmHave(x.no); seen[x.no] = x; GM.list.push(x);
        });
      });
      GM.list.forEach(function (x) { if (!x.have && !GM.user[x.no]) GM.pick[x.no] = gmFresh(x); });
      GM.list.sort(function (a, b) { return String(b.due || b.on || "").localeCompare(String(a.due || a.on || "")); });
      GM.next = r.nextPageToken || ""; GM.pages++; GM.at = Date.now(); GM.busy = false;
      try { localStorage.setItem(GM_KEY, "1"); } catch (err) { /* optional */ }
      drawModal(); if (S.view === "billing") render();
    }, function (err) {
      GM.busy = false; var c = err && err.code;
      GM.err = c === "needs_reauth" ? "The Gmail sign-in expired. Reconnect Gmail in claude.ai Settings, Connectors, then try again." :
        c === "server_not_connected" || c === "selection_required" ? "Gmail isn't connected for you. Connect karlaluansing.maxicare@gmail.com in claude.ai Settings, Connectors." :
        c === "not_in_manifest" ? "Gmail search isn't switched on for this page yet." :
        c === "not_granted" || c === "consent_required" ? "Gmail was turned off for this page. Allow it in the page's permissions, then try again." :
        c === "unavailable_here" ? "Open Zero1Office on claude.ai to read Gmail." :
        c === "rate_limited" ? "Gmail is busy. Wait a minute, then try again." : "Gmail didn't answer" + (c ? " (" + c + ")" : "") + ". Try again.";
      drawModal(); if (S.view === "billing") render();
    });
  }
  function gmNew() { return GM.list.filter(function (x) { return !x.have && !gmHave(x.no); }); }
  function gmailBar() {
    if (!can("billing.create")) return "";
    var on = false; try { on = localStorage.getItem(GM_KEY) === "1"; } catch (err) { /* optional */ }
    if (on && !GM.auto && !GM.busy && !GM.list.length && !GM.err) { GM.auto = true; setTimeout(function () { gmScan(false); }, 0); }
    var h = '<div class="card pad" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:12px;font-size:12.5px"><b>Maxicare SOAs from Gmail</b>';
    if (GM.busy) h += '<span class="muted">Reading Karla\'s Maxicare Gmail…</span>';
    else if (GM.err) h += '<span>' + e(GM.err) + '</span><button class="btn sm" data-z1="gmail">Try again</button>';
    else if (GM.at) { var n = gmNew().length; h += '<span class="muted">' + (n ? n + " statement" + (n === 1 ? "" : "s") + " in Gmail not in the tracker yet" : "Every statement found in Gmail is in the tracker") + ' · checked ' + e(new Date(GM.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })) + '</span>' + (n ? '<button class="btn sm pri" data-z1="gmail">Review and add</button>' : '<button class="btn sm" data-z1="gmail">Open</button>'); }
    else h += '<span class="muted">Maxicare emails each billing statement to karlaluansing.maxicare@gmail.com. Read them here instead of typing them in.</span><button class="btn sm pri" data-z1="gmail">Find SOAs in Gmail</button>';
    return h + '</div>';
  }
  function gmailModal() {
    var rows = GM.list, nNew = 0, nPick = 0;
    rows.forEach(function (x) { x.have = x.have || gmHave(x.no); if (!x.have) { nNew++; if (GM.pick[x.no]) nPick++; } });
    var body = "";
    if (GM.err) body = '<p class="err" role="alert">' + e(GM.err) + '</p>';
    if (!rows.length) body += GM.busy ? '<p class="muted">Reading Karla\'s Maxicare Gmail…</p>' : (GM.err ? "" : '<p class="muted">No Maxicare billing statements found yet.</p>');
    else body += '<p class="small">Found <b>' + rows.length + '</b> billing statement' + (rows.length === 1 ? "" : "s") + ', <b>' + nNew + '</b> not in the tracker. Statements due in the last 30 days or later are ticked. Older ones are left unticked, since most are likely paid. Each statement shows once, even when it was emailed several times.</p>' +
      '<div class="actions" style="margin:0 0 8px"><button type="button" class="btn sm" data-z1="gmailall" data-v="on">Tick all new</button><button type="button" class="btn sm" data-z1="gmailall" data-v="off">Untick all</button></div>' +
      '<div class="tblwrap" style="max-height:52vh;overflow:auto"><table class="t" style="min-width:640px"><tr><th></th><th>SOA</th><th>Account</th><th>Emailed</th><th>Due</th><th></th></tr>' + rows.map(function (x) {
        var od = x.due && daysBetween(x.due) > 0;
        return '<tr><td>' + (x.have ? '<span class="s s-ok">Added</span>' : '<input type="checkbox" data-gmno="' + e(x.no) + '"' + (GM.pick[x.no] ? " checked" : "") + ' aria-label="Add ' + e(x.no) + '">') + '</td><td><b>' + e(x.no) + '</b></td><td>' + e(x.name || "—") + '</td><td>' + fmtDate(x.on) + '</td><td>' + fmtDate(x.due) + (od ? ' <span class="muted small">(' + daysBetween(x.due) + ' d ago)</span>' : "") + '</td><td>' + (x.url ? '<a class="small" href="' + e(x.url) + '" target="_blank" rel="noopener">Email</a>' : "") + '</td></tr>';
      }).join("") + '</table></div>';
    if (GM.next) body += '<div style="margin-top:8px"><button type="button" class="btn sm" data-z1="gmailmore"' + (GM.busy ? " disabled" : "") + '>' + (GM.busy ? "Loading…" : "Load older emails") + '</button></div>';
    body += '<p class="muted" style="font-size:11px;margin:8px 0 0">Read-only: nothing changes in Gmail. The amount is in the PDF attached to each email, so it starts blank for you to fill in. Only the statement number, account name, dates and the email link are kept, in this browser.</p>';
    return '<form class="modal z1-wide" role="dialog" aria-modal="true" aria-label="SOAs from Gmail" data-z1form="gmail">' + head("SOAs from Karla's Maxicare Gmail") +
      '<div class="mbd">' + body + errLine() + '</div><div class="mft"><button type="button" class="btn" data-z1="gmailrefresh" style="margin-right:auto"' + (GM.busy ? " disabled" : "") + '>Check again</button><button type="button" class="btn" data-z1="close">Close</button><button type="submit" class="btn pri"' + (nPick && !GM.busy ? "" : " disabled") + '>Add ' + nPick + ' SOA' + (nPick === 1 ? "" : "s") + '</button></div></form>';
  }
  function gmImport() {
    var add = GM.list.filter(function (x) { return GM.pick[x.no] && !gmHave(x.no); }), n = 0;
    add.forEach(function (x, i) {
      var r = Object.assign(blank(), { id: "s" + Date.now() + "g" + i, soa_no: x.no, provider: "Maxicare", account_name: x.name || "Account in email", amount: 0,
        released_on: x.on || null, due_on: x.due && x.on && x.due < x.on ? null : x.due, gmail_url: x.url || null, notes: "From Gmail. Amount is in the PDF attached to the email." });
      writeSoa(r); x.have = true; n++;
    });
    commit(n ? "Added " + n + " SOA" + (n === 1 ? "" : "s") + " from Gmail" : "Nothing new to add");
    drawModal();
  }
  document.addEventListener("change", function (ev) { var no = ev.target && ev.target.getAttribute && ev.target.getAttribute("data-gmno"); if (!no) return; GM.pick[no] = ev.target.checked; GM.user[no] = 1; drawModal(); }, true);

  /* ---------- Billing emails synced from Karla's Maxicare Gmail (Paolo, 2026-11-27: "Adjust the dashboard based on the
     available data in the emails of SOA and Billing to be more accurate", from Jan 1, 2026 to today) ----------
     On app.ask-karla.com, hosted/gmail-sync/Code.gs runs inside karlaluansing.maxicare@gmail.com and sends every billing
     statement, Maxicare receipt, suspension notice and "Pending SOA" follow-up to the z1-mail function, which keeps only the
     billing fields as db docs "mailbill/<id>". Here they update the tracker:
       statement  -> the Maxicare SOA with that BS number (added when new). Only blank fields are filled, so edits stay.
       receipt    -> the unpaid SOA(s) of that account with the same amount (or several adding up to it) are marked paid,
                     with the AR number as the provider receipt. A CWT line on the receipt means Maxicare has the 2307.
       suspension / follow-up -> flagged on that account's unpaid SOAs.
     Receipts that match nothing are listed for someone to match by hand. Each email is applied once (B.mailDone). */
  var MB = { docs: [], meta: null, on: false, t: null, unmatched: [] };
  function mbNorm(n) {
    return String(n || "").toUpperCase().replace(/&/g, " AND ").replace(/[^A-Z0-9 ]/g, " ")
      .replace(/\b(INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|OPC|LTD|LIMITED|PHILS|PHIL|PHILIPPINES|PH|THE)\b/g, " ").replace(/\s+/g, " ").trim();
  }
  function mbSame(a, b) { return !!a && !!b && (a === b || (a.length >= 6 && b.length >= 6 && (a.indexOf(b) > -1 || b.indexOf(a) > -1))); }
  function mbMx(s) { return String(s.provider).toLowerCase() === "maxicare"; }
  function mbOf(name) { var k = mbNorm(name); return B.soas.filter(function (x) { return mbMx(x) && mbSame(mbNorm(x.account_name), k); }); }
  function mbDay(t) { return t ? (/^\d{4}-\d{2}-\d{2}$/.test(t) ? t : localIso(t)) : null; }
  function mbOld(a, b) { return String(a.due_on || a.released_on || "").localeCompare(String(b.due_on || b.released_on || "")); }
  /** The oldest SOAs (one, or up to six together) whose amounts add up to the target, within ₱1. */
  function mbSubset(list, target, f) {
    if (!(target > 0)) return null;
    var c = list.filter(function (x) { return f(x) > 0; }).sort(mbOld).slice(0, 14), found = null;
    for (var i = 0; i < c.length; i++) if (Math.abs(f(c[i]) - target) <= 1) return [c[i]];
    (function walk(start, pick, sum) {
      if (found || pick.length >= 6) return;
      for (var j = start; j < c.length && !found; j++) {
        var t = sum + f(c[j]); if (t > target + 1) continue;
        var p = pick.concat([c[j]]);
        if (p.length > 1 && Math.abs(t - target) <= 1) { found = p; return; }
        walk(j + 1, p, t);
      }
    })(0, [], 0);
    return found;
  }
  function mbStatement(d) {
    var s = B.soas.filter(function (x) { return mbMx(x) && String(x.soa_no).toUpperCase() === d.no; })[0];
    var r = s ? Object.assign({}, s) : Object.assign(blank(), { id: "mx_" + d.no, soa_no: d.no, provider: "Maxicare", account_name: d.account || ("Account " + (d.account_no || "in email")), amount: 0, notes: "From Karla's Maxicare Gmail." });
    function fill(k, v) { if (v != null && v !== "" && (r[k] == null || r[k] === "" || (k === "amount" && !r[k]))) r[k] = v; }
    if ((!r.account_name || /^Account (in email|\d+)$/.test(r.account_name)) && d.account) r.account_name = d.account;
    fill("amount", d.total); fill("released_on", d.statement_on); fill("account_no", d.account_no); fill("net_of_cwt", d.net_of_cwt); fill("gmail_url", d.url);
    if (d.due_on && (!r.released_on || d.due_on >= r.released_on)) fill("due_on", d.due_on);
    if (d.coverage && d.coverage.from) fill("coverage_period", fmtDate(d.coverage.from) + " – " + fmtDate(d.coverage.to));
    if (d.billing && d.billing.from) fill("billing_period", fmtDate(d.billing.from) + " – " + fmtDate(d.billing.to));
    if (d.cwt > 0 && !r.cwt_applicable && r.cwt_amount == null) { r.cwt_applicable = true; r.cwt_amount = d.cwt; }
    r.from_mail = true;
    writeSoa(r);
    return true;
  }
  /** Marks the given SOAs paid (or their 2307 received) from a Maxicare receipt. */
  function mbPay(d, hits, only2307) {
    var on = mbDay(d.paid_on) || mbDay(d.seen) || today(), cash = (d.cash || 0) + (d.check || 0), amt = d.amount || cash + (d.cwt || 0);
    hits.forEach(function (x) {
      var r = Object.assign({}, x);
      if (!only2307) {
        if (!r.released_on) r.released_on = on;
        r.paid_on = r.paid_on || on; r.paid_amount = hits.length === 1 ? amt : r.amount;
        r.payment_ref = r.payment_ref || d.no; r.provider_receipt_no = r.provider_receipt_no || d.no; r.provider_receipt_on = r.provider_receipt_on || on;
      }
      if ((d.cwt || 0) > 0 && !r.form_2307_on) { r.cwt_applicable = true; if (r.cwt_amount == null && hits.length === 1) r.cwt_amount = d.cwt; r.form_2307_on = on; }
      writeSoa(r);
      addEvent(r.id, "note", "Maxicare receipt " + d.no + (only2307 ? " (withholding tax, 2307)" : "") + " from Gmail, " + peso(only2307 ? d.cwt : amt));
    });
    return hits.map(function (x) { return x.id; }).join(",");
  }
  function mbReceipt(d) {
    var mine = mbOf(d.account), cash = (d.cash || 0) + (d.check || 0), cwt = d.cwt || 0, amt = d.amount || cash + cwt, hit;
    if (B.soas.some(function (x) { return mbMx(x) && (x.provider_receipt_no === d.no || x.payment_ref === d.no); })) return "had";
    if (cwt > 0 && !cash) {
      hit = mbSubset(mine.filter(function (x) { return x.paid_on && !x.form_2307_on; }), cwt, function (x) { return x.cwt_amount || 0; });
      return hit ? mbPay(d, hit, true) : null;
    }
    var open = mine.filter(function (x) { return !x.paid_on && x.amount > 0 && x.stage !== "closed"; });
    hit = mbSubset(open, amt, function (x) { return x.amount; }) || (cash ? mbSubset(open, cash, function (x) { return x.net_of_cwt != null ? x.net_of_cwt : x.amount; }) : null);
    return hit ? mbPay(d, hit, false) : null;
  }
  function mbNotice(d) {
    var on = mbDay(d.seen) || today(), hits = d.no ? B.soas.filter(function (x) { return mbMx(x) && String(x.soa_no).toUpperCase() === d.no; }) : [];
    if (!hits.length) hits = (d.account ? mbOf(d.account) : []).concat(d.account_no ? B.soas.filter(function (x) { return mbMx(x) && x.account_no === d.account_no; }) : []);
    hits = hits.filter(function (x, i) { return !x.paid_on && x.stage !== "closed" && hits.indexOf(x) === i; });
    if (!hits.length) return null;
    hits.forEach(function (x) {
      if (d.kind === "suspension") { if (!x.suspended_on || x.suspended_on < on) x.suspended_on = on; addEvent(x.id, "note", "Maxicare sent a suspension notice (Gmail)"); }
      else { if (!x.followup_on || x.followup_on < on) x.followup_on = on; addEvent(x.id, "follow_up", "Maxicare sent an urgent follow-up on this pending SOA (Gmail)"); }
    });
    return hits.length;
  }
  /** A Maxicare commission payout (voucher) from Gmail -> a payout in the tracker, with each line of the Supplier's
      Analysis Sheet tied to the SOA(s) whose Maxicare receipt (AR) number it names, or else to the only paid SOA of
      that account still waiting for commission. Lines that fit nothing stay listed on the payout for linking by hand.
      A line is tied once, so unlinking by hand sticks. Returns whether anything changed and whether every line is tied. */
  function mbDisb(d) {
    var id = "mxdv_" + d.no, p = payout(id) || B.payouts.filter(function (x) { return String(x.provider).toLowerCase() === "maxicare" && String(x.reference || "") === d.no; })[0], changed = false;
    var gross = d.gross != null ? d.gross : d.credited, ewt = d.ewt || 0;
    if (!p) {
      p = { id: id, provider: "Maxicare", reference: d.no, received_on: mbDay(d.credited_on) || mbDay(d.voucher_on) || mbDay(d.seen) || today(),
        gross_amount: gross || 0, withholding_amount: ewt, net_amount: d.net != null ? d.net : Math.round(((gross || 0) - ewt) * 100) / 100,
        receipt_no: null, receipt_issued_on: null, notes: "From Karla's Maxicare Gmail (payment notification).", from_mail: true };
      B.payouts.push(p); changed = true;
    }
    if (!p.gmail_url && d.url) { p.gmail_url = d.url; changed = true; }
    if (!p.lines && d.lines && d.lines.length) { p.lines = d.lines.map(function (l) { return { ref: l.ref, account: l.account, amount: l.amount, ewt: l.ewt, net: l.net, soa_ids: null }; }); changed = true; }
    if (p.receipt_no) return { changed: changed, all: true };
    var lines = p.lines || [];
    lines.forEach(function (l) {
      if (l.soa_ids) return;
      var hits = B.soas.filter(function (x) { return mbMx(x) && !x.disbursement_id && (x.provider_receipt_no === l.ref || x.payment_ref === l.ref); });
      if (!hits.length && l.account) {
        var k = mbNorm(l.account).replace(/ /g, "");
        var mine = B.soas.filter(function (x) { return mbMx(x) && x.paid_on && !x.disbursement_id && x.stage !== "closed" && mbSame(mbNorm(x.account_name).replace(/ /g, ""), k); });
        if (mine.length === 1) hits = mine;
      }
      if (!hits.length) return;
      var base = hits.reduce(function (t, x) { return t + (x.amount || 0); }, 0), left = l.amount || 0;
      hits.forEach(function (x, i) {
        var r = Object.assign({}, x), share = i === hits.length - 1 ? left : Math.round((l.amount || 0) * ((x.amount || 0) / (base || hits.length)) * 100) / 100;
        if (!base) share = i === hits.length - 1 ? left : Math.round((l.amount || 0) / hits.length * 100) / 100;
        left = Math.round((left - share) * 100) / 100;
        r.disbursement_id = p.id; r.commission_amount = share;
        writeSoa(r);
        addEvent(r.id, "note", "Maxicare paid commission " + peso(share) + " in voucher " + d.no + " (Gmail)");
      });
      l.soa_ids = hits.map(function (x) { return x.id; }); changed = true;
    });
    return { changed: changed, all: lines.every(function (l) { return l.soa_ids; }) };
  }
  function mbSig(d) { return d.kind === "statement" ? "s" + (d.total == null ? "" : d.total) : d.kind === "disbursement" ? "d" + (d.gross == null ? "" : d.gross) : d.kind.charAt(0); }
  var MB_ORDER = { statement: 0, receipt: 1, suspension: 2, followup: 2, disbursement: 3 };
  function mbApply() {
    if (!me || !can("billing.create") || !MB.docs.length) return;
    var done = B.mailDone = B.mailDone || {}, n = { st: 0, rc: 0, nt: 0, dv: 0 }, un = [];
    var docs = MB.docs.filter(function (d) { return d && d.id && MB_ORDER[d.kind] != null; }).sort(function (a, b) {
      return MB_ORDER[a.kind] - MB_ORDER[b.kind] || String(a.statement_on || a.paid_on || a.seen || "").localeCompare(String(b.statement_on || b.paid_on || b.seen || ""));
    });
    docs.forEach(function (d) {
      if (done[d.id] === mbSig(d) || done[d.id] === "ignored") return;
      try {
        if (d.kind === "statement") { if (d.no && mbStatement(d)) { done[d.id] = mbSig(d); n.st++; } }
        else if (d.kind === "receipt") { if (mbReceipt(d)) { done[d.id] = mbSig(d); n.rc++; } else un.push(d); }
        else if (d.kind === "disbursement") { if (d.no) { var dv = mbDisb(d); if (dv.all) done[d.id] = mbSig(d); if (dv.changed) n.dv++; } }
        else if (mbNotice(d)) { done[d.id] = mbSig(d); n.nt++; }
      } catch (err) { try { console.warn("billing email", d.id, err && err.message); } catch (x) { /* quiet */ } }
    });
    MB.unmatched = un.sort(function (a, b) { return String(b.paid_on || b.seen || "").localeCompare(String(a.paid_on || a.seen || "")); });
    if (n.st + n.rc + n.nt + n.dv) {
      var parts = []; if (n.st) parts.push(plural(n.st, "statement")); if (n.rc) parts.push(plural(n.rc, "receipt")); if (n.nt) parts.push(plural(n.nt, "notice")); if (n.dv) parts.push(plural(n.dv, "commission payout"));
      commit("From Gmail: " + parts.join(", "));
    } else if (S.view === "billing") render();
    if (Z.modal && Z.modal.kind === "mbrcpt") drawModal();
  }
  function mbSoon() { clearTimeout(MB.t); MB.t = setTimeout(mbApply, 600); }
  (function mbConnect() {
    var cl = window.claude; if (!cl || !cl.use) return;
    cl.use("db").then(function (db) {
      if (!db) return;
      try {
        db.collection("mailbill").onSnapshot(function (q) {
          MB.docs = (q.docs || []).map(function (x) { return typeof x.data === "function" ? x.data() : x.data; }).filter(Boolean);
          MB.on = MB.on || MB.docs.length > 0; mbSoon();
        }, function () { /* no billing emails here */ });
        CFGDB = db;
        db.doc("meta/billingcfg").onSnapshot(function (x) {
          if (x && x.exists) { CFG = cfgClean(typeof x.data === "function" ? x.data() : x.data); B.cfg = CFG; LR = {}; if (S.view === "billing") render(); }
        }, function () { /* optional */ });
        db.doc("meta/mailsync").onSnapshot(function (x) {
          MB.meta = x && x.exists ? (typeof x.data === "function" ? x.data() : x.data) : null;
          if (MB.meta) MB.on = true; if (S.view === "billing") render();
        }, function () { /* optional */ });
      } catch (err) { /* this page has no shared database */ }
    }, function () { /* no db */ });
  })();
  function mbSince(days) { return daysAgo(days); }
  /** The Maxicare money flow from Karla's Gmail, in the order it happens: billed (billing statements), paid by the
      client (Maxicare receipts), commission paid to Karla (payment notifications), then what is still open. Paolo,
      2026-11-30: "Adjust data in the dashboard depending on what is in the emails for easier and clear understanding."
      The period chips change every number; the month chart has one column per month that has emails (up to 12);
      the action list only shows what has something in it. */
  /* Paolo, 2026-12-01: "Options: Whole Year, Semi-annual, quarterly and monthly." ‹ › step back to earlier periods. */
  var MPER = { month: 1, quarter: 3, half: 6, year: 12 }, MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function mbPeriod() {
    var per = MPER[Z.mper] ? Z.mper : "year", n = MPER[per], t = today(), y = +t.slice(0, 4), m0 = Math.floor((+t.slice(5, 7) - 1) / n) * n - (Z.moff || 0) * n;
    while (m0 < 0) { m0 += 12; y--; }
    var ym = function (yy, mm) { return yy + "-" + String(mm + 1).padStart(2, "0") + "-01"; }, end = m0 + n, ey = y + Math.floor(end / 12);
    var name = per === "year" ? String(y) : per === "month" ? MON[m0] + " " + y : per === "quarter" ? "Q" + (m0 / 3 + 1) + " " + y : MON[m0] + "–" + MON[m0 + 5] + " " + y;
    return { per: per, from: ym(y, m0), to: ym(ey, end % 12), lbl: ", " + name, name: name };
  }
  function coOf(x) { return String(x.provider).toLowerCase() === String(Z.co).toLowerCase(); }
  function mailsOf(co) { return (CFG.mail[co] || []).map(function (m) { return m.email; }).filter(Boolean); }
  /** Paolo, 2026-12-01: "Create the same dashboards for each company and add a button to 'add email'... No sample data
      for company dashboards without email." Maxicare reads Karla's Maxicare Gmail; the others read the mailbox added here. */
  function coBar() {
    var co = Z.co, mails = mailsOf(co), isMx = co === "Maxicare";
    var docs = MB.docs.filter(function (d) { return String(d.provider || "Maxicare").toLowerCase() === co.toLowerCase(); });
    if (isMx) return MB.on ? mailBar(co) : gmailBar();
    if (docs.length) return mailBar(co);
    var add = can("billing.edit") ? '<button class="btn sm pri" data-z1="addmail">Add email</button>' : "";
    if (!mails.length) return '<div class="card pad" style="margin-bottom:12px"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><div style="flex:1;min-width:240px"><b>' + e(co) + ' billing emails</b>' +
      '<p class="small muted" style="margin:4px 0 0">No email connected for ' + e(co) + ' yet. Add the mailbox ' + e(co) + ' sends its billing statements, receipts and commission payouts to, and this dashboard fills from it the same way Maxicare\'s does.</p></div>' + add + '</div></div>';
    return '<div class="card pad" style="margin-bottom:12px"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><div style="flex:1;min-width:240px"><b>' + e(co) + ' billing emails</b>' +
      '<p class="small muted" style="margin:4px 0 0">Reading from ' + e(mails.join(", ")) + ' · waiting for the first email. Nothing shows here until real ' + e(co) + ' emails come in.</p>' +
      '<p class="small" style="margin:6px 0 0"><b>To switch it on (Paolo):</b> 1. Send Claude one example of each ' + e(co) + ' email (billing statement, official receipt, commission payout) so the app learns to read them. 2. Open script.google.com signed in as ' + e(mails[0]) + ', paste the same Code.gs as the Maxicare Gmail and run setup.</p></div>' +
      (can("billing.edit") ? '<button class="btn sm" data-z1="addmail">Emails</button>' : "") + '</div></div>';
  }
  function mailBar(co) {
    co = co || "Maxicare";
    var P = mbPeriod(), per = P.per, from = P.from, to = P.to, lbl = P.lbl, inP = function (d) { return d && d >= from && d < to; };
    var mx = B.soas.filter(coOf), sum = function (a, f) { return a.reduce(function (t, s) { return t + (Number(f(s)) || 0); }, 0); };
    var mxp = B.payouts.filter(coOf), isMx = co === "Maxicare";
    var cdocs = MB.docs.filter(function (d) { return String(d.provider || "Maxicare").toLowerCase() === co.toLowerCase(); });
    var billed = mx.filter(function (s) { return inP(s.released_on); });
    var paid = mx.filter(function (s) { return inP(s.paid_on); });
    var comm = mxp.filter(function (d) { return inP(d.received_on); });
    var rt = provRate(co), expP = sum(paid, expComm);
    var open = mx.filter(function (s) { return !s.paid_on && s.stage !== "closed" && s.amount > 0; }), late = open.filter(function (s) { return flags(s).overdue > 0; });
    var tax = mx.filter(function (s) { return flags(s).m2307; });
    var susp = {}; mx.forEach(function (s) { if (flags(s).suspended) susp[mbNorm(s.account_name)] = 1; });
    var due = mxp.filter(function (d) { return !d.receipt_no; }), loose = 0;
    /* Paolo, 2026-12-01: a ₱0 commission looked broken while Maxicare paused payouts, so the tile names the last one. */
    var last = mxp.reduce(function (t, d) { return d.received_on && d.received_on > t ? d.received_on : t; }, "");
    mxp.forEach(function (d) { (d.lines || []).forEach(function (l) { if (!l.soa_ids && !d.receipt_no) loose++; }); });
    var m = (isMx && MB.meta) || {}, at = m.at ? new Date(m.at) : null, un = isMx ? MB.unmatched.length : 0, src = (isMx ? ["karlaluansing.maxicare@gmail.com"] : []).concat(mailsOf(co));
    var bAmt = sum(billed, function (s) { return s.amount; }), pAmt = sum(paid, function (s) { return s.paid_amount; });
    var step = function (n, k, v, h) { return '<div class="tile z1-fstep"><span class="z1-fno" aria-hidden="true">' + n + '</span><span class="k">' + e(k) + '</span><span class="v">' + e(v) + '</span><span class="h">' + e(h) + '</span></div>'; };
    var h = '<div class="card pad" style="margin-bottom:12px"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:12.5px;margin-bottom:10px"><b>' + e(co) + ' billing emails</b><span class="muted">From ' + e(src.join(", ")) + ' since Jan 1, 2026 · ' +
      (cdocs.length ? plural(cdocs.length, "email") : "nothing yet") + (at && !isNaN(at) ? " · last checked " + e(at.toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" })) : "") +
      (isMx ? (m.caughtUp ? " · up to date" : " · still reading older emails") : "") + '</span>' + (can("billing.edit") ? '<button class="btn sm" data-z1="addmail">' + (isMx ? "Add email" : "Emails") + '</button>' : "") +
      '<span class="chips" role="group" aria-label="Period" style="margin:0 0 0 auto">' + [["month", "Monthly"], ["quarter", "Quarterly"], ["half", "Semi-annual"], ["year", "Whole year"]].map(function (x) {
        return '<button class="chip" data-z1="mper" data-v="' + x[0] + '" aria-pressed="' + (per === x[0]) + '">' + x[1] + '</button>'; }).join("") +
      '<button class="chip" data-z1="moff" data-v="1" aria-label="Earlier period">‹</button><b class="small" style="align-self:center;min-width:92px;text-align:center">' + e(P.name) + '</b>' +
      '<button class="chip" data-z1="moff" data-v="-1" aria-label="Later period"' + ((Z.moff || 0) > 0 ? "" : " disabled") + '>›</button></span></div>' +
      '<div class="z1-flow">' +
      step(1, "Billed" + lbl, peso(bAmt), plural(billed.length, "statement") + " from " + co) +
      step(2, "Collected" + lbl, peso(pAmt), plural(paid.length, "SOA") + " paid" + (bAmt > 0 && pAmt <= bAmt ? " · " + Math.round(pAmt / bAmt * 100) + "% of billed" : "")) +
      step(3, "Commission received" + lbl, peso(sum(comm, function (d) { return d.net_amount; })), (comm.length ? plural(comm.length, "payout") : "No payouts") + (expP > 0 ? " · " + peso(expP) + " expected on what clients paid" + (rt ? " at " + pct(rt.rate) : "") : "") + (last ? " · last payout received " + fmtDate(last) : "") + (due.length ? " · " + due.length + " need Karla's receipt" : "")) +
      step(4, "Still unpaid by clients", peso(sum(open, function (s) { return s.amount; })), plural(open.length, "SOA") + (late.length ? " · " + late.length + " overdue" : " · none overdue")) + '</div>';
    var todo = [];
    if (late.length) todo.push(['fneedon', "", "bad", plural(late.length, "overdue SOA") + " · " + peso(sum(late, function (s) { return s.amount; }))]);
    if (Object.keys(susp).length) todo.push(['fneedon', "", "bad", plural(Object.keys(susp).length, "suspension notice")]);
    if (un && can("billing.edit")) todo.push(["mbrcpt", "", "warn", "Match " + plural(un, "receipt")]);
    if (tax.length) todo.push(['fneedon', "", "warn", "2307 to collect: " + plural(tax.length, "SOA") + " · " + peso(sum(tax, function (s) { return s.cwt_amount; }))]);
    if (loose) todo.push(["gopayouts", "", "warn", plural(loose, "commission line") + " to link"]);
    if (due.length) todo.push(["gopayouts", "", "need", plural(due.length, "receipt") + " Karla owes " + co]);
    h += '<div class="z1-todo"><span class="small muted">' + (todo.length ? "Needs action:" : "Nothing from the emails needs action.") + '</span>' + todo.map(function (t) {
      return '<button class="z1-act z1-act-' + t[2] + '" data-z1="' + t[0] + '">' + e(t[3]) + '</button>'; }).join("") + '</div>';
    return h + monthChart(mx, mxp) + '</div>';
  }
  /** One column per month from the first month with Maxicare emails to now (at most the last 12). */
  function monthChart(mx, mxp) {
    var first = null;
    mx.forEach(function (s) { [s.released_on, s.paid_on].forEach(function (d) { if (d && (!first || d < first)) first = d; }); });
    mxp.forEach(function (d) { if (d.received_on && (!first || d.received_on < first)) first = d.received_on; });
    if (!first) return "";
    var now = today(), months = [], y = +first.slice(0, 4), mo = +first.slice(5, 7);
    while ((y + "-" + String(mo).padStart(2, "0")) <= now.slice(0, 7)) { months.push(y + "-" + String(mo).padStart(2, "0")); mo++; if (mo > 12) { mo = 1; y++; } }
    months = months.slice(-12);
    var rows = months.map(function (k) {
      var b = 0, p = 0, c = 0;
      mx.forEach(function (s) { if ((s.released_on || "").slice(0, 7) === k) b += s.amount || 0; if ((s.paid_on || "").slice(0, 7) === k) p += s.paid_amount || 0; });
      mxp.forEach(function (d) { if ((d.received_on || "").slice(0, 7) === k) c += d.net_amount || 0; });
      return { k: k, b: b, p: p, c: c };
    });
    var max = Math.max.apply(null, rows.map(function (r) { return Math.max(r.b, r.p); }).concat([1])), cmax = Math.max.apply(null, rows.map(function (r) { return r.c; }).concat([1]));
    var short = function (n) { return n >= 1e6 ? "₱" + (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + "M" : n >= 1e3 ? "₱" + Math.round(n / 1e3) + "K" : n ? "₱" + Math.round(n) : "—"; };
    var name = function (k) { return new Date(k + "-15T00:00:00").toLocaleString("en-PH", { month: "short" }) + (k.slice(5) === "01" || k === months[0] ? " " + k.slice(2, 4) : ""); };
    return '<div class="z1-months"><div class="z1-mhead"><span class="secth" style="margin:0">Month by month</span><span class="z1-leg"><i class="z1-l1"></i>Billed <i class="z1-l2"></i>Collected <i class="z1-l3"></i>Commission (own scale)</span></div>' +
      '<div class="z1-mgrid" style="grid-template-columns:repeat(' + rows.length + ',minmax(0,1fr))">' + rows.map(function (r) {
        var tip = name(r.k) + ": billed " + peso(r.b) + ", collected " + peso(r.p) + ", commission " + peso(r.c);
        return '<div class="z1-mcol" title="' + e(tip) + '"><div class="z1-mbars" role="img" aria-label="' + e(tip) + '"><i class="z1-b1" style="height:' + Math.round(r.b / max * 100) + '%"></i><i class="z1-b2" style="height:' + Math.round(r.p / max * 100) + '%"></i><i class="z1-b3" style="height:' + Math.round(r.c / cmax * 100) + '%"></i></div>' +
          '<span class="z1-mval">' + short(r.b) + '</span><span class="z1-mname">' + e(name(r.k)) + '</span></div>';
      }).join("") + '</div></div>';
  }
  function mbCands(d) {
    var cwtOnly = (d.cwt || 0) > 0 && !((d.cash || 0) + (d.check || 0)), amt = d.amount || 0, mine = mbOf(d.account);
    var ok = function (x) { return mbMx(x) && x.stage !== "closed" && (cwtOnly ? x.paid_on && !x.form_2307_on : !x.paid_on); };
    var near = B.soas.filter(function (x) { return ok(x) && mine.indexOf(x) < 0 && amt > 0 && Math.abs((x.amount || 0) - amt) <= 1; });
    return mine.filter(ok).sort(mbOld).concat(near).slice(0, 40);
  }
  function mbModal() {
    var rows = MB.unmatched;
    var body = rows.length ? '<p class="small">These Maxicare receipts didn\'t match an unpaid SOA by account and amount. Pick the SOA each one pays, or skip it.</p><div class="tblwrap" style="max-height:56vh;overflow:auto"><table class="t" style="min-width:720px"><tr><th>Receipt</th><th>Account</th><th class="r">Amount</th><th>Pays SOA</th><th></th></tr>' +
      rows.slice(0, 100).map(function (d) {
        var c = mbCands(d), cwtOnly = (d.cwt || 0) > 0 && !((d.cash || 0) + (d.check || 0));
        return '<tr><td><b>' + e(d.no) + '</b><div class="muted small">' + fmtDate(mbDay(d.paid_on) || mbDay(d.seen)) + (d.url ? ' · <a href="' + e(d.url) + '" target="_blank" rel="noopener">Email</a>' : "") + '</div></td><td>' + e(d.account || "—") + '</td><td class="r num">' + peso(d.amount) +
          '<div class="muted small">' + (d.cash ? "Cash " + peso(d.cash) + " " : "") + (d.check ? "Check " + peso(d.check) + " " : "") + (d.cwt ? "CWT " + peso(d.cwt) : "") + '</div></td><td>' +
          (c.length ? '<select class="inp" data-mbsel="' + e(d.id) + '" aria-label="SOA for ' + e(d.no) + '"><option value="">Choose…</option>' + c.map(function (x) { return '<option value="' + e(x.id) + '">' + e(x.soa_no + " · " + x.account_name.slice(0, 40) + " · " + peso(x.amount) + " · due " + fmtDate(x.due_on)) + '</option>'; }).join("") + '</select>' : '<span class="muted small">No ' + (cwtOnly ? "paid SOA missing a 2307" : "unpaid SOA") + ' for this account yet</span>') +
          '</td><td style="white-space:nowrap">' + (c.length ? '<button type="button" class="btn sm pri" data-z1="mbmatch" data-id="' + e(d.id) + '">Match</button> ' : "") + '<button type="button" class="btn sm" data-z1="mbskip" data-id="' + e(d.id) + '">Skip</button></td></tr>';
      }).join("") + '</table></div>' : '<p class="muted">Every Maxicare receipt is matched to its SOA.</p>';
    return '<div class="modal z1-wide" role="dialog" aria-modal="true" aria-label="Match Maxicare receipts">' + head("Match Maxicare receipts (" + rows.length + ")") +
      '<div class="mbd">' + body + errLine() + '</div><div class="mft"><button class="btn pri" data-z1="close">Done</button></div></div>';
  }
  function mbMatch(id) {
    var d = MB.unmatched.filter(function (x) { return x.id === id; })[0]; if (!d) return;
    var sel = scrim.querySelector('[data-mbsel="' + id + '"]'), s = sel && soa(sel.value);
    if (!s) throw new Error("Choose the SOA that receipt " + d.no + " pays.");
    var cwtOnly = (d.cwt || 0) > 0 && !((d.cash || 0) + (d.check || 0));
    mbPay(d, [s], cwtOnly); B.mailDone = B.mailDone || {}; B.mailDone[d.id] = mbSig(d);
    MB.unmatched = MB.unmatched.filter(function (x) { return x !== d; }); Z.err = "";
    commit("Receipt " + d.no + " matched to SOA " + s.soa_no); drawModal();
  }
  function mbSkip(id) {
    B.mailDone = B.mailDone || {}; B.mailDone[id] = "ignored";
    MB.unmatched = MB.unmatched.filter(function (x) { return x.id !== id; }); commit(); drawModal();
  }

  /* ---------- page state ---------- */
  var Z = { tab: "soas", co: "Maxicare", fStage: "all", fProv: "all", fNeed: false, q: "", modal: null, err: "", step: null };

  function needCount() { return B.soas.filter(function (s) { return s.stage !== "closed" && flags(s).need; }).length + B.payouts.filter(function (d) { return !d.receipt_no; }).length; }

  /* ---------- views ---------- */
  function vBilling() {
    if (!can("billing.view")) return '<div class="card empty">You don\'t have access to Billing & SOA. Ask Paolo to grant it.</div>';
    var btns = "";
    if (Z.tab === "soas") {
      if (can("billing.export")) btns += '<button class="btn sm" data-z1="export">Export CSV</button>';
      if (can("billing.create")) btns += (MB.on || Z.co !== "Maxicare" ? "" : '<button class="btn sm" data-z1="gmail">Find SOAs in Gmail</button>') + '<button class="btn sm" data-z1="import">Import CSV</button><button class="btn sm pri" data-z1="newsoa">Add SOA</button>';
    } else if (can("billing.create")) btns += '<button class="btn sm pri" data-z1="newpayout">Record payout</button>';
    var tabs = '<div class="chips"><button class="chip" data-z1="tab" data-v="soas" aria-pressed="' + (Z.tab === "soas") + '">SOAs (' + B.soas.filter(coOf).length + ')</button>' +
      '<button class="chip" data-z1="tab" data-v="payouts" aria-pressed="' + (Z.tab === "payouts") + '">Payouts and Karla\'s receipts (' + B.payouts.filter(coOf).length + ')</button></div>';
    var cos = '<div class="chips" role="group" aria-label="Company" style="margin-bottom:10px">' + companies().map(function (p) {
      var n = B.soas.filter(function (s) { return String(s.provider).toLowerCase() === p.toLowerCase(); }).length;
      return '<button class="chip" data-z1="co" data-v="' + e(p) + '" aria-pressed="' + (Z.co === p) + '">' + e(p) + (n ? " (" + n + ")" : "") + '</button>'; }).join("") + '</div>';
    return '<div class="ph"><div><h2>Billing & SOA</h2><p>Every SOA from release to client payment, provider receipt, 2307, commission and Karla\'s receipt, one dashboard per company.</p></div><div class="actions">' + btns + '</div></div>' +
      cos + (Z.tab === "soas" ? coBar() : "") + tabs + (Z.tab === "soas" ? soaList() : payoutList());
  }

  function soaList() {
    var SO = B.soas.filter(coOf); // this company only (Paolo, 2026-12-01: a dashboard per company)
    var open = SO.filter(function (s) { return s.stage !== "closed"; });
    var unpaid = open.filter(function (s) { return s.stage === "awaiting_payment"; });
    var overdue = unpaid.filter(function (s) { return flags(s).overdue > 0; });
    var need = open.filter(function (s) { return flags(s).need; });
    var sum = function (a, f) { return a.reduce(function (t, s) { return t + (Number(f(s)) || 0); }, 0); };
    var tiles = '<div class="tiles">' +
      tile("Unpaid by clients", peso(sum(unpaid, function (s) { return s.amount; })), plural(unpaid.length, "SOA")) +
      tile("Overdue", peso(sum(overdue, function (s) { return s.amount; })), plural(overdue.length, "SOA")) +
      rateTile(sum(open.filter(function (s) { return stageIdx(s.stage) <= 3; }), expComm)) +
      tile("Needs attention", String(need.length), "overdue, stuck or missing 2307") + '</div>';
    // only the stages that hold SOAs (or the one picked), so the row fits what there is
    var hidden = 0;
    var stages = '<div class="z1-stages">' + STAGES.map(function (st) {
      var rows = SO.filter(function (s) { return s.stage === st.id; });
      if (!rows.length && Z.fStage !== st.id && SO.length) { hidden++; return ""; }
      return '<button class="z1-stage" data-z1="fstage" data-v="' + st.id + '" aria-pressed="' + (Z.fStage === st.id) + '"><span class="k">' + e(st.short) + '</span><span class="v">' + rows.length + '</span><span class="h">' + peso(sum(rows, function (s) { return s.amount; })) + '</span></button>';
    }).join("") + '</div>' + (hidden ? '<p class="muted small" style="margin:-6px 0 12px">' + plural(hidden, "empty stage") + ' hidden.</p>' : "");
    var buckets = [0, 0, 0, 0, 0], bAmt = [0, 0, 0, 0, 0];
    SO.forEach(function (s) { var b = aging(s); if (b != null) { buckets[b]++; bAmt[b] += s.amount; } });
    var maxA = Math.max.apply(null, bAmt.concat([1]));
    var agingHtml = !buckets.some(Boolean) ? "" : '<div class="card pad" style="margin-bottom:12px"><div class="secth">Unpaid SOAs by days past due</div><div class="stack" style="gap:6px">' +
      AGING.map(function (lbl, i) { if (!buckets[i]) return ""; return '<div style="display:grid;grid-template-columns:110px minmax(0,1fr) 140px;gap:10px;align-items:center;font-size:12.5px"><span>' + lbl + '</span><div class="bar"><i style="width:' + Math.round(bAmt[i] / maxA * 100) + '%"></i></div><span class="num" style="text-align:right">' + peso(bAmt[i]) + ' · ' + buckets[i] + '</span></div>'; }).join("") + '</div></div>';
    var rows = SO.filter(function (s) {
      if (Z.fStage !== "all" && s.stage !== Z.fStage) return false;
      if (Z.fNeed && !(s.stage !== "closed" && flags(s).need)) return false;
      if (Z.q) { var q = Z.q.toLowerCase(); if ((s.soa_no + " " + s.account_name + " " + s.provider).toLowerCase().indexOf(q) < 0) return false; }
      return true;
    }).sort(function (a, b) { return stageIdx(a.stage) - stageIdx(b.stage) || (a.due_on || "").localeCompare(b.due_on || ""); });
    var filters = '<div class="z1-filters"><input class="inp" id="z1Q" data-z1f="q" placeholder="Search SOA no. or account" value="' + e(Z.q) + '" aria-label="Search SOAs">' +
      '<select class="inp" data-z1f="stage" aria-label="Stage"><option value="all">All stages</option>' + STAGES.map(function (st) { return '<option value="' + st.id + '"' + (Z.fStage === st.id ? " selected" : "") + '>' + e(st.short) + '</option>'; }).join("") + '</select>' +
      '<button class="chip" data-z1="fneed" aria-pressed="' + Z.fNeed + '">Needs attention only</button>' +
      (Z.fStage !== "all" || Z.fNeed || Z.q ? '<button class="btn sm" data-z1="fclear">Clear filters</button>' : "") + '</div>';
    var provCol = rows.some(function (s) { return s.provider !== rows[0].provider; }), flagCol = rows.some(function (s) { return flagChips(s); });
    var table = rows.length ? '<div class="tblwrap"><table class="t"><thead><tr><th>SOA</th><th>Account</th><th>SOA date</th>' + (provCol ? '<th>Provider</th>' : "") + '<th class="r">SOA amount</th><th>Due date</th><th>Stage</th>' + (flagCol ? '<th>Flags</th>' : "") + '</tr></thead><tbody>' +
      rows.map(function (s) {
        return '<tr class="z1-tr" data-z1="opensoa" data-id="' + s.id + '"><td><b>' + e(s.soa_no) + '</b></td><td>' + e(s.account_name) + '<div class="muted small">' + e(s.product || (provCol ? "" : s.provider)) + '</div></td><td>' + fmtDate(s.released_on) + '</td>' + (provCol ? '<td>' + e(s.provider) + '</td>' : "") +
          '<td class="r num">' + peso(s.amount) + '</td><td>' + fmtDate(s.due_on) + '</td><td><span class="s ' + stageTone(s.stage) + '">' + e(stageInfo(s.stage).short) + '</span></td>' + (flagCol ? '<td>' + flagChips(s) + '</td>' : "") + '</tr>';
      }).join("") + '</tbody></table></div>' : '<div class="empty">' + (SO.length ? "No SOAs match these filters." : "No " + e(Z.co) + " SOAs yet.") + '</div>';
    return tiles + stages + agingHtml + '<div class="card pad">' + filters + table + '</div>';
  }
  function rateTile(v) {
    var co = Z.co, n = ratesSet(co), r = provRate(co);
    var h = n ? "on open SOAs · " + plural(n, co + " rate") + " set" : r ? "on open SOAs · " + co + " at " + pct(r.rate) + ", estimated from payouts" : "Set " + co + "'s commission rates to see this";
    return '<div class="tile"><span class="k">Commission expected</span><span class="v">' + e(peso(v)) + '</span><span class="h">' + e(h) +
      (can("billing.edit") ? ' <button class="linkbtn" data-z1="rates" style="font:inherit;color:var(--accent,inherit);text-decoration:underline;background:none;border:0;padding:0;cursor:pointer">' + (n ? "Change rates" : "Set rates") + '</button>' : "") + '</span></div>';
  }
  function tile(k, v, h) { return '<div class="tile"><span class="k">' + e(k) + '</span><span class="v">' + e(v) + '</span><span class="h">' + e(h) + '</span></div>'; }
  function stageTone(st) { return st === "closed" ? "s-off" : st === "receipt_issued" ? "s-ok" : st === "receipt_due" ? "s-need" : st === "awaiting_commission" ? "s-info" : st === "draft" ? "s-off" : "s-warn"; }
  function flagChips(s) {
    if (s.stage === "closed") return "";
    var f = flags(s), h = "";
    if (f.suspended) h += '<span class="s s-bad" title="Maxicare sent a suspension notice">Suspension notice</span> ';
    else if (f.followup) h += '<span class="s s-warn" title="Maxicare sent an urgent follow-up">Maxicare follow-up</span> ';
    if (f.overdue) h += '<span class="s s-bad">' + f.overdue + ' d overdue</span> ';
    if (f.m2307) h += '<span class="s s-warn">2307 missing</span> ';
    if (f.stuck) h += '<span class="s s-warn">' + f.stuck + ' d in stage</span>';
    return h;
  }

  function payoutList() {
    var PO = B.payouts.filter(coOf);
    if (!PO.length) return '<div class="card empty">No ' + e(Z.co) + ' payouts yet. Record one when ' + e(Z.co) + ' pays out commission.</div>';
    var rows = PO.slice().sort(function (a, b) { return b.received_on.localeCompare(a.received_on); });
    return '<div class="card pad"><div class="tblwrap"><table class="t"><thead><tr><th>Received</th><th>Provider</th><th>Reference</th><th class="r">Gross</th><th class="r">Net</th><th>SOAs</th><th>Karla\'s receipt</th></tr></thead><tbody>' +
      rows.map(function (d) {
        var n = B.soas.filter(function (s) { return s.disbursement_id === d.id; }).length;
        return '<tr class="z1-tr" data-z1="openpayout" data-id="' + d.id + '"><td>' + fmtDate(d.received_on) + '</td><td><b>' + e(d.provider) + '</b></td><td>' + e(d.reference || "—") + '</td><td class="r num">' + peso(d.gross_amount) +
          '</td><td class="r num">' + peso(d.net_amount) + '</td><td>' + n + '</td><td>' + (d.receipt_no ? '<span class="s s-ok">' + e(d.receipt_no) + ' · ' + fmtDate(d.receipt_issued_on) + '</span>' : '<span class="s s-need">Due</span>') + '</td></tr>';
      }).join("") + '</tbody></table></div></div>';
  }

  /* ---------- modals ---------- */
  var scrim = document.createElement("div");
  scrim.className = "scrim"; scrim.hidden = true; scrim.id = "z1Scrim";
  document.getElementById("app").appendChild(scrim);
  function openModal(m) { Z.modal = m; Z.err = ""; Z.step = null; Z.sure = null; drawModal(); var f = scrim.querySelector("input,select,textarea,button"); if (f) f.focus(); }
  function closeModal() { Z.modal = null; Z.sure = null; scrim.hidden = true; scrim.innerHTML = ""; }
  function drawModal() {
    if (!Z.modal) return closeModal();
    var m = Z.modal, h = "";
    if (m.kind === "soa") h = soaModal(soa(m.id));
    else if (m.kind === "soaform") h = soaForm(m.row);
    else if (m.kind === "payout") h = payoutModal(payout(m.id));
    else if (m.kind === "payoutform") h = payoutForm(m.row);
    else if (m.kind === "link") h = linkModal(payout(m.id));
    else if (m.kind === "import") h = importModal();
    else if (m.kind === "gmail") h = gmailModal();
    else if (m.kind === "mbrcpt") h = mbModal();
    else if (m.kind === "rates") h = ratesModal(m.co || Z.co);
    else if (m.kind === "mail") h = mailModal(m.co || Z.co);
    else if (m.kind === "export") h = '<div class="modal z1-wide" role="dialog" aria-modal="true" aria-label="Export SOAs">' + head("Export SOAs (" + B.soas.length + ")") +
      '<div class="mbd"><p class="small">Copy this and paste it into Excel or Google Sheets.</p><pre class="z1-pre" id="z1Csv">' + e(m.csv) + '</pre></div>' +
      '<div class="mft"><button class="btn" data-z1="close">Close</button><button class="btn pri" data-z1="copycsv">Copy CSV</button></div></div>';
    if (!h) return closeModal();
    scrim.innerHTML = h; scrim.hidden = false;
  }
  /** Commission rates for one company: one row per product, plus one for anything else. Maxicare Corporate is a
      choice of 7%, 6% or 5% (Paolo, 2026-12-01). Empty = use the estimate from payouts. */
  function ratesModal(co) {
    var R = CFG.rates[co] || {}, l = learnedRate(co), ph = l != null ? "about " + pct(l) : "e.g. 10", D = (Z.rdraft && Z.rdraft[co]) || {};
    var row = function (key, label, custom, sub) {
      var v = R[key], inp;
      if (co === "Maxicare" && key === "Corporate") inp = '<select class="inp" id="z1rate-' + key + '" aria-label="Maxicare Corporate commission rate"><option value="">Not set</option>' +
        CORP_OPTS.map(function (o) { return '<option value="' + o * 100 + '"' + (v === o ? " selected" : "") + '>' + pct(o) + '</option>'; }).join("") + '</select>';
      else inp = '<input class="inp" id="' + rateId(key) + '" inputmode="decimal" placeholder="' + e(ph) + '" value="' + e(D[key] != null ? D[key] : v != null ? Math.round(v * 10000) / 100 : "") + '" aria-label="' + e(co + " " + label) + ' commission rate in percent">';
      return '<div style="display:grid;grid-template-columns:minmax(0,1fr) 140px 70px;gap:10px;align-items:center;font-size:13px"><span' + (sub ? ' style="padding-left:14px"' : "") + '>' + e(label) + '</span>' + inp +
        (custom ? '<button type="button" class="btn sm" data-z1="delprod" data-v="' + e(key) + '" aria-label="Remove ' + e(label) + '">Remove</button>' : "<span></span>") + '</div>';
    };
    var lastGroup = "", rows = prodsOf(co).map(function (p) {
      var h = p.group && p.group !== lastGroup ? '<div style="font-size:13px;font-weight:600;margin-top:4px">' + e(p.group) + '</div>' : ""; lastGroup = p.group || "";
      return h + row(p.n, p.n, p.custom, !!p.group);
    }).join("");
    var addRow = '<div style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:center;margin-top:6px"><input class="inp" id="z1newprod" maxlength="40" placeholder="Product name, like ' + (isHmo(co) ? "Senior" : "Term Life") + '" aria-label="New ' + e(co) + ' product" autocomplete="off"><button type="button" class="btn sm" data-z1="addprod">Add product</button></div>';
    return '<form class="modal z1-wide" data-z1form="rates" data-co="' + e(co) + '" role="dialog" aria-modal="true" aria-label="Commission rates">' + head("Commission rates") +
      '<div class="mbd"><div class="chips" role="group" aria-label="Company" style="margin-bottom:10px">' + companies().map(function (p) {
        return '<button type="button" class="chip" data-z1="rco" data-v="' + e(p) + '" aria-pressed="' + (p === co) + '">' + e(p) + (ratesSet(p) ? " ✓" : "") + '</button>'; }).join("") + '</div>' +
      '<p class="small">Karla\'s commission from ' + e(co) + ' as a percent of the SOA amount, by product. An SOA\'s product comes from the SOA, else from the account type in Client stats. Leave a box empty to use ' +
      (l != null ? "the " + pct(l) + " estimated from " + e(co) + "'s payouts" : "the rate below") + '. Saved for everyone.</p>' +
      '<div class="stack" style="gap:6px">' + (rows || '<p class="small muted">No products for ' + e(co) + ' yet. Add one below.</p>') + addRow + '</div>' + errLine() +
      '</div><div class="mft"><button type="button" class="btn" data-z1="close">Close</button><button class="btn pri" type="submit">Save ' + e(co) + ' rates</button></div></form>';
  }
  /** The mailboxes a company's dashboard reads. */
  function mailModal(co) {
    var list = CFG.mail[co] || [], isMx = co === "Maxicare";
    return '<form class="modal confirm" data-z1form="mail" data-co="' + e(co) + '" role="dialog" aria-modal="true" aria-label="' + e(co) + ' billing emails">' + head(e(co) + " billing emails") +
      '<div class="mbd"><p class="small">The mailbox ' + e(co) + ' sends billing statements, official receipts and commission payouts to. The dashboard fills from it the same way Maxicare\'s does.</p>' +
      (isMx ? '<p class="small"><b>karlaluansing.maxicare@gmail.com</b> <span class="muted">connected</span></p>' : "") +
      list.map(function (m, i) { return '<p class="small" style="display:flex;gap:8px;align-items:center"><b>' + e(m.email) + '</b><span class="muted">added ' + fmtDate(m.added_on) + '</span><button type="button" class="btn sm" data-z1="delmail" data-v="' + i + '" style="margin-left:auto">Remove</button></p>'; }).join("") +
      fld("Add email", '<input class="inp" id="z1mail" type="email" maxlength="120" placeholder="billing@yourcompany.com" autocomplete="off">') + errLine() +
      '<p class="small muted">After adding: Paolo sends Claude one example of each ' + e(co) + ' email, then pastes Code.gs into that mailbox at script.google.com and runs setup. Until real emails arrive, this dashboard stays empty.</p>' +
      '</div><div class="mft"><button type="button" class="btn" data-z1="close">Close</button><button class="btn pri" type="submit">Add email</button></div></form>';
  }
  function head(t) { return '<div class="mhd"><h2 style="font-size:17px">' + t + '</h2><button type="button" class="dots" data-z1="close" aria-label="Close">✕</button></div>'; }
  function errLine() { return Z.err ? '<p class="err" role="alert" style="font-size:12px">' + e(Z.err) + '</p>' : ""; }
  function kv(label, val) { return '<div><small>' + e(label) + '</small><span>' + val + '</span></div>'; }

  function soaModal(s) {
    if (!s) return "";
    var idx = stageIdx(s.stage), d = s.disbursement_id ? payout(s.disbursement_id) : null;
    var track = '<div class="z1-track" aria-label="Stage ' + (idx + 1) + ' of ' + STAGES.length + '">' + STAGES.map(function (st, i) { return '<i class="' + (i < idx ? "done" : i === idx ? "on" : "") + '" title="' + e(st.label) + '"></i>'; }).join("") + '</div>';
    var info = stageInfo(s.stage);
    var steps = "";
    if (can("billing.edit")) {
      if (s.stage === "draft") steps += stepBtn("release", "Mark released to client");
      if (s.stage === "awaiting_payment") steps += stepBtn("paid", "Mark paid by client");
      if (s.stage === "awaiting_docs" && !s.provider_receipt_on) steps += stepBtn("preceipt", "Provider receipt received");
      if (s.paid_on && s.cwt_applicable && !s.form_2307_on) steps += stepBtn("f2307", "2307 received");
      if (s.stage === "receipt_issued") steps += stepBtn("close", "Close SOA");
    }
    if (s.stage === "awaiting_commission" && can("billing.edit")) steps += '<button class="btn sm" data-z1="gopayouts">Link to a payout</button>';
    if (d) steps += '<button class="btn sm" data-z1="openpayout" data-id="' + d.id + '">Open the ' + e(d.provider) + ' payout</button>';
    var stepForm = Z.step ? quickStep(Z.step, s) : "";
    var evs = B.events.filter(function (x) { return x.soa_id === s.id; }).sort(function (a, b) { return b.at.localeCompare(a.at); });
    var timeline = evs.map(function (x) {
      var k = x.kind === "follow_up" ? "Follow-up" : x.kind === "note" ? "Note" : "Stage";
      return '<div class="z1-ev"><span><span class="s ' + (x.kind === "stage" ? "s-info" : x.kind === "follow_up" ? "s-warn" : "s-off") + '">' + k + '</span> ' + e(x.body) + '</span><small>' + e(x.who) + ' · ' + new Date(x.at).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" }) + '</small></div>';
    }).join("");
    return '<div class="modal z1-wide" role="dialog" aria-modal="true" aria-label="SOA ' + e(s.soa_no) + '">' + head("SOA " + e(s.soa_no) + ' <span class="muted small" style="font-weight:500">' + e(s.provider) + '</span>') +
      '<div class="mbd"><div><div class="z1-flags"><span class="s ' + stageTone(s.stage) + '">' + e(info.label) + '</span>' + flagChips(s) + '</div>' + track +
      (info.next ? '<p class="small muted">Next: ' + e(info.next) + '</p>' : "") + '</div>' +
      (steps ? '<div class="actions">' + steps + '</div>' : "") + stepForm + errLine() +
      '<div class="z1-kv">' + kv("Account", e(s.account_name) + (s.account_no ? ' <span class="muted small">' + e(s.account_no) + '</span>' : "")) + kv("Product", e(s.product || "—")) + kv("Coverage", e(s.coverage_period || "—")) + kv("SOA amount", peso(s.amount)) +
      (s.billing_period ? kv("Billing period", e(s.billing_period)) : "") + (s.net_of_cwt != null ? kv("Net of withholding tax", peso(s.net_of_cwt)) : "") +
      (s.suspended_on ? kv("Suspension notice", fmtDate(s.suspended_on)) : "") + (s.followup_on ? kv("Maxicare follow-up", fmtDate(s.followup_on)) : "") +
      kv("SOA date", fmtDate(s.released_on)) + kv("Due date", fmtDate(s.due_on)) + kv("Client paid", fmtDate(s.paid_on) + (s.paid_on ? " · " + peso(s.paid_amount) : "")) + kv("Payment ref.", e(s.payment_ref || "—")) +
      kv("Provider receipt", e(s.provider_receipt_no || "—") + (s.provider_receipt_on ? " · " + fmtDate(s.provider_receipt_on) : "")) +
      kv("CWT / 2307", s.cwt_applicable ? peso(s.cwt_amount) + " · 2307 " + (s.form_2307_on ? fmtDate(s.form_2307_on) : "missing") : "Not applicable") +
      kv("Commission", (function () { var pr = productOf(s), r = s.commission_rate != null ? { rate: s.commission_rate, set: true } : provRate(s.provider, pr); return r && !(s.commission_expected != null && !s.auto_comm) ? pct(r.rate) + (s.commission_rate != null ? "" : " (" + e(s.provider) + (r.product ? " " + e(r.product) : r.set ? " default" : " estimate") + ")") + " · " : ""; })() + peso(expComm(s)) + " expected" + (s.commission_amount != null ? " · " + peso(s.commission_amount) + " received" : "")) +
      (s.gmail_url ? kv("Gmail", '<a href="' + e(s.gmail_url) + '" target="_blank" rel="noopener">Open the SOA email</a>') : "") +
      kv("GoHighLevel", s.ghl_link ? '<a href="' + e(s.ghl_link) + '" target="_blank" rel="noopener">Open in GHL</a>' : "—") + '</div>' +
      (s.notes ? '<p class="small"><b>Notes:</b> ' + e(s.notes) + '</p>' : "") +
      '<div class="z1-box"><div class="z1-sect">Timeline and follow-ups</div>' +
      '<form class="give" data-z1form="note"><select class="inp" id="z1NoteKind" style="flex:none;width:auto" aria-label="Entry type"><option value="follow_up">Follow-up</option><option value="note">Note</option></select><input class="inp" id="z1NoteBody" maxlength="500" placeholder="e.g. Called accounting, payment Friday" aria-label="Follow-up or note"><button class="btn sm pri" type="submit">Add</button></form>' +
      (timeline || '<p class="small muted">Nothing logged yet.</p>') + '</div></div>' +
      '<div class="mft">' + (can("billing.delete") ? '<button class="btn danger" data-z1="delsoa" data-id="' + s.id + '" style="margin-right:auto">Delete</button>' : "") +
      (can("billing.edit") ? '<button class="btn" data-z1="editsoa" data-id="' + s.id + '">Edit details</button>' : "") + '<button class="btn pri" data-z1="close">Done</button></div></div>';
  }
  function stepBtn(step, label) { return '<button class="btn sm' + (Z.step === step ? " pri" : "") + '" data-z1="step" data-v="' + step + '">' + label + '</button>'; }
  function quickStep(step, s) {
    var t = today(), f = "";
    if (step === "release") f = fld("Released on", '<input class="inp" type="date" id="z1sD" value="' + t + '" max="' + t + '">') + fld("Due date", '<input class="inp" type="date" id="z1sDue" value="' + (s.due_on || daysAgo(-30)) + '">');
    if (step === "paid") f = fld("Paid on", '<input class="inp" type="date" id="z1sD" value="' + t + '" max="' + t + '">') + fld("Amount paid (₱)", '<input class="inp" id="z1sA" inputmode="decimal" value="' + s.amount + '">') + fld("Payment ref.", '<input class="inp" id="z1sR" maxlength="60">');
    if (step === "preceipt") f = fld("Receipt date", '<input class="inp" type="date" id="z1sD" value="' + t + '" max="' + t + '">') + fld("Receipt no.", '<input class="inp" id="z1sR" maxlength="60">');
    if (step === "f2307") f = fld("2307 received on", '<input class="inp" type="date" id="z1sD" value="' + t + '" max="' + t + '">');
    if (step === "close") f = fld("Closed on", '<input class="inp" type="date" id="z1sD" value="' + t + '" max="' + t + '">');
    return '<form class="z1-box" data-z1form="step"><div class="z1-three">' + f + '</div><div class="actions"><button class="btn sm pri" type="submit">Save</button><button class="btn sm" type="button" data-z1="step" data-v="">Cancel</button></div></form>';
  }
  function fld(label, input) { return '<label class="fld">' + label + input + '</label>'; }
  function val(id) { var el = document.getElementById(id); return el ? el.value.trim() : ""; }
  function num(v, label) { if (v === "") return null; var n = Number(String(v).replace(/[₱,\s]/g, "")); if (isNaN(n)) throw new Error(label + " must be a number."); return n; }

  var FORM_FIELDS = [
    ["soa_no", "SOA number", "text"], ["provider", "Provider", "prov"], ["amount", "Amount (₱)", "money"],
    ["account_name", "Account (company or client)", "text"], ["product", "Product", "text", "HMO – Corporate"], ["coverage_period", "Coverage period", "text", "Jan–Dec 2027"],
    ["released_on", "Released to client", "date"], ["due_on", "Due", "date"], ["paid_on", "Client paid", "date"],
    ["paid_amount", "Amount paid (₱, blank = SOA amount)", "money"], ["payment_ref", "Payment ref.", "text"], ["provider_receipt_no", "Provider receipt no.", "text"],
    ["provider_receipt_on", "Provider receipt date", "date"], ["cwt_amount", "CWT amount (₱)", "money"], ["form_2307_on", "2307 received", "date"],
    ["commission_rate", "Commission rate (%)", "pct"], ["commission_expected", "Expected commission (₱, blank = amount × rate)", "money"], ["closed_on", "Closed on", "date"],
  ];
  function soaForm(r) {
    var inputs = FORM_FIELDS.map(function (f) {
      var k = f[0], v = r[k], inp;
      if (f[2] === "prov") inp = '<select class="inp" id="z1f-' + k + '">' + provOpts(v).map(function (p) { return '<option' + (v === p ? " selected" : "") + '>' + p + '</option>'; }).join("") + '</select>';
      else if (f[2] === "date") inp = '<input class="inp" type="date" id="z1f-' + k + '" value="' + e(v || "") + '">';
      else if (f[2] === "pct") inp = '<input class="inp" id="z1f-' + k + '" inputmode="decimal" value="' + (v == null ? "" : Math.round(v * 10000) / 100) + '">';
      else if (f[2] === "money") inp = '<input class="inp" id="z1f-' + k + '" inputmode="decimal" value="' + (v == null || (k === "commission_expected" && r.auto_comm) ? "" : v) + '">';
      else inp = '<input class="inp" id="z1f-' + k + '" maxlength="120" placeholder="' + e(f[3] || "") + '" value="' + e(v || "") + '">';
      return fld(f[1], inp);
    });
    return '<form class="modal z1-wide" data-z1form="soa" role="dialog" aria-modal="true" aria-label="SOA details" novalidate>' + head(r.soa_no ? "Edit SOA " + e(r.soa_no) : "Add SOA") +
      '<div class="mbd"><div class="z1-three">' + inputs.join("") + '</div>' +
      '<label class="z1-check"><input type="checkbox" id="z1f-cwt"' + (r.cwt_applicable ? " checked" : "") + '> CWT applies (the client\'s 2307 is needed)</label>' +
      fld("GoHighLevel link (the contact or opportunity in GHL)", '<input class="inp" id="z1f-ghl_link" maxlength="300" placeholder="https://app.gohighlevel.com/..." value="' + e(r.ghl_link || "") + '">') +
      fld("Notes", '<input class="inp" id="z1f-notes" maxlength="300" value="' + e(r.notes || "") + '">') + errLine() +
      '<p class="small muted">The stage is worked out from the dates you fill in.</p></div>' +
      '<div class="mft"><button type="button" class="btn" data-z1="close">Cancel</button><button type="submit" class="btn pri">' + (r.soa_no ? "Save changes" : "Add SOA") + '</button></div></form>';
  }
  function readSoaForm(r) {
    var o = Object.assign({}, r);
    FORM_FIELDS.forEach(function (f) {
      var k = f[0], v = val("z1f-" + k);
      if (f[2] === "money") o[k] = num(v, f[1]);
      else if (f[2] === "pct") { var n = num(v.replace("%", ""), f[1]); o[k] = n == null ? null : n / 100; }
      else o[k] = v || null;
    });
    o.amount = o.amount == null ? NaN : o.amount;
    o.auto_comm = o.commission_expected == null;
    o.cwt_applicable = document.getElementById("z1f-cwt").checked;
    o.ghl_link = val("z1f-ghl_link") || null; o.notes = val("z1f-notes") || null;
    if (o.ghl_link && !/^https:\/\//i.test(o.ghl_link)) throw new Error("The GHL link should start with https://");
    return o;
  }

  function payoutModal(d) {
    if (!d) return "";
    var linked = B.soas.filter(function (s) { return s.disbursement_id === d.id; });
    var tot = linked.reduce(function (t, s) { return t + (Number(s.commission_amount) || 0); }, 0);
    var receipt = d.receipt_no
      ? '<p><span class="s s-ok">Issued</span> Receipt <b>' + e(d.receipt_no) + '</b> on ' + fmtDate(d.receipt_issued_on) + '</p>' + (can("billing.approve") ? '<div><button class="btn sm" data-z1="undoreceipt">Undo receipt</button></div>' : "")
      : can("billing.approve")
        ? '<form class="z1-three" data-z1form="receipt">' + fld("Receipt no. (Karla's series)", '<input class="inp" id="z1rNo" maxlength="40">') + fld("Date issued", '<input class="inp" type="date" id="z1rOn" value="' + today() + '" max="' + today() + '">') + '<div style="align-self:end"><button class="btn pri" type="submit">Record Karla\'s receipt</button></div></form>'
        : '<p class="small muted">Only Karla (or someone with approval rights) records her receipt.</p>';
    return '<div class="modal z1-wide" role="dialog" aria-modal="true" aria-label="Payout">' + head(e(d.provider) + " payout " + e(d.reference || "")) +
      '<div class="mbd"><div class="z1-kv">' + kv("Received", fmtDate(d.received_on)) + kv("Gross commission", peso(d.gross_amount)) + kv("Withholding tax", peso(d.withholding_amount)) + kv("Net received", peso(d.net_amount)) + '</div>' +
      (d.notes ? '<p class="small"><b>Notes:</b> ' + e(d.notes) + (d.gmail_url ? ' · <a href="' + e(d.gmail_url) + '" target="_blank" rel="noopener">Email</a>' : "") + '</p>' : "") +
      (d.lines && d.lines.length ? '<div class="z1-box"><div class="z1-sect">What Maxicare says this pays (analysis sheet)</div><table class="t"><thead><tr><th>Receipt / ref.</th><th>Account</th><th class="r">Commission</th><th class="r">Tax</th><th class="r">Net</th><th>SOA</th></tr></thead><tbody>' +
        d.lines.map(function (l) {
          var ss = (l.soa_ids || []).map(soa).filter(Boolean);
          return '<tr><td>' + e(l.ref) + '</td><td>' + e(l.account || "—") + '</td><td class="r num">' + peso(l.amount) + '</td><td class="r num">' + peso(l.ewt) + '</td><td class="r num">' + peso(l.net) + '</td><td>' +
            (ss.length ? ss.map(function (x) { return e(x.soa_no); }).join(", ") : '<span class="s s-need">Not linked</span>') + '</td></tr>';
        }).join("") + '</tbody></table></div>' : "") +
      '<div class="z1-box"><div class="z1-sect">SOAs covered (' + linked.length + ')' + (linked.length ? ' · ' + peso(tot) + ' of ' + peso(d.gross_amount) + ' gross matched' : "") + '</div>' +
      (linked.length ? '<table class="t"><tbody>' + linked.map(function (s) {
        return '<tr><td><button class="prown" data-z1="opensoa" data-id="' + s.id + '">' + e(s.soa_no) + '</button></td><td>' + e(s.account_name) + '</td><td class="r num">' + peso(s.commission_amount) + '</td><td class="r">' +
          (can("billing.edit") && !d.receipt_no ? '<button class="btn sm" data-z1="unlink" data-id="' + s.id + '">Unlink</button>' : "") + '</td></tr>';
      }).join("") + '</tbody></table>' : '<p class="small muted">No SOAs linked yet.</p>') +
      (can("billing.edit") && !d.receipt_no ? '<div><button class="btn sm" data-z1="link">Link SOAs</button></div>' : "") + '</div>' +
      '<div class="z1-box"><div class="z1-sect">Karla\'s receipt to ' + e(d.provider) + '</div>' + receipt +
      '<details><summary class="small" style="cursor:pointer">Receipt details to copy into Karla\'s template</summary><pre class="z1-pre" id="z1Rcpt">' + e(receiptText(d, linked)) + '</pre><button class="btn sm" data-z1="copyrcpt">Copy</button></details></div>' + errLine() + '</div>' +
      '<div class="mft">' + (can("billing.delete") ? '<button class="btn danger" data-z1="delpayout" style="margin-right:auto">Delete payout</button>' : "") +
      (can("billing.edit") ? '<button class="btn" data-z1="editpayout">Edit</button>' : "") + '<button class="btn pri" data-z1="close">Done</button></div></div>';
  }
  function receiptText(d, soas) {
    return ["Received from: " + d.provider, "Payout received: " + fmtDate(d.received_on) + (d.reference ? " (ref. " + d.reference + ")" : ""),
      "Gross commission: " + peso(d.gross_amount), "Less withholding tax: " + peso(d.withholding_amount), "Net received: " + peso(d.net_amount), "",
      "Covers " + plural(soas.length, "SOA") + ":"].concat(soas.map(function (s) { return "  " + s.soa_no + " · " + s.account_name + " · " + peso(s.commission_amount != null ? s.commission_amount : s.commission_expected); })).join("\n");
  }
  function payoutForm(d) {
    return '<form class="modal confirm" data-z1form="payout" role="dialog" aria-modal="true" aria-label="Payout" novalidate>' + head(d.id ? "Edit payout" : "Record payout") +
      '<div class="mbd"><div class="two">' + fld("Provider", '<select class="inp" id="z1p-provider">' + provOpts(d.provider).map(function (p) { return '<option' + (d.provider === p ? " selected" : "") + '>' + p + '</option>'; }).join("") + '</select>') +
      fld("Date received", '<input class="inp" type="date" id="z1p-received_on" value="' + e(d.received_on || today()) + '" max="' + today() + '">') + '</div>' +
      fld("Provider's reference (voucher or advice no.)", '<input class="inp" id="z1p-reference" maxlength="60" value="' + e(d.reference || "") + '">') +
      '<div class="two">' + fld("Gross commission (₱)", '<input class="inp" id="z1p-gross_amount" inputmode="decimal" value="' + (d.gross_amount == null ? "" : d.gross_amount) + '">') +
      fld("Withholding tax (₱)", '<input class="inp" id="z1p-withholding_amount" inputmode="decimal" value="' + (d.withholding_amount == null ? "" : d.withholding_amount) + '">') + '</div>' +
      fld("Notes", '<input class="inp" id="z1p-notes" maxlength="200" value="' + e(d.notes || "") + '">') + errLine() + '</div>' +
      '<div class="mft"><button type="button" class="btn" data-z1="close">Cancel</button><button type="submit" class="btn pri">Save payout</button></div></form>';
  }
  function linkModal(d) {
    if (!d) return "";
    var cands = B.soas.filter(function (s) { return s.provider.toLowerCase() === d.provider.toLowerCase() && !s.disbursement_id && s.stage === "awaiting_commission"; });
    return '<form class="modal z1-wide" data-z1form="link" role="dialog" aria-modal="true" aria-label="Link SOAs">' + head("Link " + e(d.provider) + " SOAs to this payout") +
      '<div class="mbd"><p class="small muted">SOAs from ' + e(d.provider) + ' that are paid, have their receipt and 2307, and are waiting for commission.</p>' +
      (cands.length ? '<table class="t"><thead><tr><th></th><th>SOA</th><th>Account</th><th class="r">Commission in this payout (₱)</th></tr></thead><tbody>' + cands.map(function (s) {
        return '<tr><td><input type="checkbox" class="z1-lk" data-id="' + s.id + '" aria-label="Select ' + e(s.soa_no) + '"></td><td>' + e(s.soa_no) + '</td><td>' + e(s.account_name) + '</td><td class="r"><input class="inp z1-lka" data-id="' + s.id + '" inputmode="decimal" style="width:130px;text-align:right" value="' + (s.commission_expected == null ? "" : s.commission_expected) + '"></td></tr>';
      }).join("") + '</tbody></table>' : '<div class="empty">No ' + e(d.provider) + ' SOAs are waiting for commission.</div>') + errLine() + '</div>' +
      '<div class="mft"><button type="button" class="btn" data-z1="backpayout">Back</button><button type="submit" class="btn pri"' + (cands.length ? "" : " disabled") + '>Link selected</button></div></form>';
  }
  var IMPORT_COLS = ["soa_no", "provider", "account_name", "product", "coverage_period", "amount", "released_on", "due_on", "paid_on", "paid_amount", "payment_ref",
    "provider_receipt_no", "provider_receipt_on", "cwt_applicable", "cwt_amount", "form_2307_on", "commission_rate", "commission_expected", "notes"];
  function importModal() {
    return '<form class="modal z1-wide" data-z1form="import" role="dialog" aria-modal="true" aria-label="Import SOAs">' + head("Import SOAs from a CSV") +
      '<div class="mbd"><p class="small">The first row holds the column names. <b>soa_no, provider, account_name</b> and <b>amount</b> are required; dates as YYYY-MM-DD.</p>' +
      '<p class="small muted">Columns: ' + IMPORT_COLS.join(", ") + '</p>' +
      fld("CSV file", '<input class="inp" type="file" id="z1ImpFile" accept=".csv,text/csv">') +
      fld("Or paste the CSV here", '<textarea class="inp" id="z1ImpText" rows="6" placeholder="soa_no,provider,account_name,amount&#10;MX-2026-0500,Maxicare,Sample Co,50000"></textarea>') + errLine() +
      '<p class="small muted">Nothing is added if any row has a problem.</p></div>' +
      '<div class="mft"><button type="button" class="btn" data-z1="close">Cancel</button><button type="submit" class="btn pri">Import</button></div></form>';
  }
  function parseCsv(text) {
    var rows = [], row = [], cell = "", q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
      else if (ch === '"') q = true;
      else if (ch === ",") { row.push(cell); cell = ""; }
      else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); cell = ""; if (row.some(function (c) { return c.trim(); })) rows.push(row); row = []; }
      else cell += ch;
    }
    row.push(cell); if (row.some(function (c) { return c.trim(); })) rows.push(row);
    return rows;
  }
  function importCsv(text) {
    var t = parseCsv(text.replace(/^﻿/, ""));
    if (t.length < 2) throw new Error("The file has no data rows.");
    var hd = t[0].map(function (h) { return h.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""); });
    var miss = ["soa_no", "provider", "account_name", "amount"].filter(function (c) { return hd.indexOf(c) < 0; });
    if (miss.length) throw new Error("Missing column(s): " + miss.join(", "));
    var errs = [], out = [];
    function date(v) { if (!v) return null; if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v; var d = new Date(v); if (isNaN(d)) throw new Error('"' + v + '" is not a date (use YYYY-MM-DD)'); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
    t.slice(1).forEach(function (cells, i) {
      function g(c) { return (cells[hd.indexOf(c)] || "").trim(); }
      try {
        var r = Object.assign(blank(), { id: "s" + Date.now() + "-" + i, soa_no: g("soa_no"), provider: g("provider"), account_name: g("account_name"), amount: num(g("amount"), "amount"),
          product: g("product") || null, coverage_period: g("coverage_period") || null, released_on: date(g("released_on")), due_on: date(g("due_on")), paid_on: date(g("paid_on")),
          paid_amount: num(g("paid_amount"), "paid_amount"), payment_ref: g("payment_ref") || null, provider_receipt_no: g("provider_receipt_no") || null,
          provider_receipt_on: date(g("provider_receipt_on")), cwt_applicable: /^(y|yes|true|1)$/i.test(g("cwt_applicable")), cwt_amount: num(g("cwt_amount"), "cwt_amount"),
          form_2307_on: date(g("form_2307_on")), commission_expected: num(g("commission_expected"), "commission_expected"), notes: g("notes") || null });
        var rt = g("commission_rate"); if (rt) { var n = num(rt.replace("%", ""), "commission_rate"); r.commission_rate = rt.indexOf("%") > -1 || n > 1 ? n / 100 : n; }
        if (r.amount == null) throw new Error("amount is required");
        out.push(r);
      } catch (err) { errs.push("Row " + (i + 2) + ": " + err.message); }
    });
    if (errs.length) throw new Error(errs.slice(0, 5).join(" · ") + (errs.length > 5 ? " · and " + (errs.length - 5) + " more" : ""));
    var snapshot = JSON.stringify(B);
    try { out.forEach(function (r) { writeSoa(r); }); } catch (err) { B = JSON.parse(snapshot); throw err; }
    return out.length;
  }

  /* ---------- events ---------- */
  var app = document.getElementById("app");
  app.addEventListener("click", function (ev) {
    var t = ev.target.closest && ev.target.closest("[data-z1]");
    if (!t) { if (ev.target === scrim) { ev.stopPropagation(); closeModal(); } return; }
    ev.stopPropagation(); ev.preventDefault();
    var a = t.getAttribute("data-z1"), id = t.getAttribute("data-id"), v = t.getAttribute("data-v");
    try { act(a, id, v); } catch (err) { Z.err = err.message; drawModal(); }
  }, true);
  function act(a, id, v) {
    var m = Z.modal, s, d;
    switch (a) {
      case "signout": closeModal(); setMe(null); return;
      case "tab": Z.tab = v; render(); return;
      case "fstage": Z.fStage = Z.fStage === v ? "all" : v; render(); return;
      case "fneed": Z.fNeed = !Z.fNeed; render(); return;
      case "fneedon": Z.fNeed = true; Z.fStage = "all"; render(); var tb = document.querySelector(".z1-filters"); if (tb && tb.scrollIntoView) tb.scrollIntoView({ behavior: "smooth", block: "start" }); return;
      case "mper": Z.mper = v; Z.moff = 0; render(); return;
      case "moff": Z.moff = Math.max(0, (Z.moff || 0) + Number(v)); render(); return;
      case "rates": if (can("billing.edit")) openModal({ kind: "rates", co: Z.co }); return;
      case "rco": Z.modal.co = v; Z.err = ""; drawModal(); return;
      case "addprod": (function () {
        var co = Z.modal.co, name = val("z1newprod").replace(/\s+/g, " ").trim();
        if (!name) throw new Error("Type the product name first.");
        if (prods(co).some(function (p) { return p.toLowerCase() === name.toLowerCase(); })) throw new Error(co + " already has " + name + ".");
        keepDraft(co); var nx = cfgClean(JSON.parse(JSON.stringify(CFG))); (nx.products[co] = nx.products[co] || []).push(name);
        Z.err = ""; cfgSave(nx, name + " added to " + co); drawModal();
      })(); return;
      case "delprod": (function () {
        var co = Z.modal.co; keepDraft(co); var nx = cfgClean(JSON.parse(JSON.stringify(CFG)));
        nx.products[co] = (nx.products[co] || []).filter(function (p) { return p !== v; }); if (!nx.products[co].length) delete nx.products[co];
        if (nx.rates[co]) { delete nx.rates[co][v]; if (!Object.keys(nx.rates[co]).length) delete nx.rates[co]; }
        if (Z.rdraft && Z.rdraft[co]) delete Z.rdraft[co][v];
        Z.err = ""; cfgSave(nx, v + " removed from " + co); drawModal();
      })(); return;
      case "co": Z.co = v; Z.fStage = "all"; render(); return;
      case "addmail": if (can("billing.edit")) openModal({ kind: "mail", co: Z.co }); return;
      case "delmail": (function () { var co = Z.modal.co, next = cfgClean(JSON.parse(JSON.stringify(CFG))); (next.mail[co] = next.mail[co] || []).splice(+v, 1); if (!next.mail[co].length) delete next.mail[co]; cfgSave(next, "Email removed"); drawModal(); })(); return;
      case "fclear": Z.fStage = "all"; Z.fProv = "all"; Z.fNeed = false; Z.q = ""; render(); return;
      case "close": closeModal(); return;
      case "opensoa": openModal({ kind: "soa", id: id }); return;
      case "openpayout": openModal({ kind: "payout", id: id }); return;
      case "newsoa": openModal({ kind: "soaform", row: blank() }); return;
      case "editsoa": openModal({ kind: "soaform", row: Object.assign({}, soa(id)) }); return;
      case "newpayout": openModal({ kind: "payoutform", row: { provider: Z.co } }); return;
      case "editpayout": openModal({ kind: "payoutform", row: Object.assign({}, payout(m.id)) }); return;
      case "import": openModal({ kind: "import" }); return;
      case "gmail": openModal({ kind: "gmail" }); if (!GM.list.length || GM.err) gmScan(false); return;
      case "gmailmore": gmScan(true); return;
      case "mbrcpt": openModal({ kind: "mbrcpt" }); return;
      case "mbmatch": mbMatch(id); return;
      case "mbskip": mbSkip(id); return;
      case "gmailrefresh": gmScan(false); return;
      case "gmailall": GM.list.forEach(function (x) { if (!x.have) { GM.pick[x.no] = v === "on"; GM.user[x.no] = 1; } }); drawModal(); return;
      case "link": openModal({ kind: "link", id: m.id }); return;
      case "backpayout": openModal({ kind: "payout", id: m.id }); return;
      case "gopayouts": closeModal(); Z.tab = "payouts"; render(); return;
      case "step": Z.step = v || null; Z.err = ""; drawModal(); var f = scrim.querySelector("[data-z1form=step] input"); if (f) f.focus(); return;
      case "delsoa":
        s = soa(id); if (!s) return;
        if (Z.sure !== "soa:" + id) { Z.sure = "soa:" + id; Z.err = "Click Delete again to remove SOA " + s.soa_no + " and its timeline. This can't be undone."; drawModal(); return; }
        B.soas = B.soas.filter(function (x) { return x.id !== id; }); B.events = B.events.filter(function (x) { return x.soa_id !== id; });
        closeModal(); commit("SOA " + s.soa_no + " deleted"); return;
      case "delpayout":
        d = payout(m.id); if (!d) return;
        if (Z.sure !== "payout:" + d.id) { Z.sure = "payout:" + d.id; Z.err = "Click Delete payout again to remove it. Its SOAs go back to awaiting commission."; drawModal(); return; }
        B.soas.forEach(function (x) { if (x.disbursement_id === d.id) { x.disbursement_id = null; x.commission_amount = null; } });
        B.payouts = B.payouts.filter(function (x) { return x.id !== d.id; }); restage(); closeModal(); commit("Payout deleted"); return;
      case "unlink":
        s = soa(id); s.disbursement_id = null; s.commission_amount = null; restage(); commit(); drawModal(); return;
      case "undoreceipt":
        d = payout(m.id); d.receipt_no = null; d.receipt_issued_on = null; restage(); commit("Receipt removed"); drawModal(); return;
      case "copyrcpt":
        var txt = document.getElementById("z1Rcpt").textContent;
        try { navigator.clipboard.writeText(txt).then(function () { say("Receipt details copied"); }, function () { say("Select the text and copy it"); }); } catch (err) { say("Select the text and copy it"); }
        return;
      case "export": exportCsv(); return;
      case "copycsv":
        try { navigator.clipboard.writeText(document.getElementById("z1Csv").textContent).then(function () { say("CSV copied"); }, function () { say("Select the text and copy it"); }); } catch (err) { say("Select the text and copy it"); }
        return;
    }
  }
  scrim.addEventListener("submit", function (ev) {
    ev.preventDefault(); ev.stopPropagation();
    var kind = ev.target.getAttribute("data-z1form"), m = Z.modal;
    try {
      if (kind === "gmail") { gmImport(); return; }
      if (kind === "rates") {
        var rco = ev.target.getAttribute("data-co"), nr = {};
        prods(rco).forEach(function (pr) {
          var t = val(rateId(pr)).replace("%", "").trim(); if (!t) return;
          var n = Number(t); if (!(n > 0 && n < 50)) throw new Error(pr + ": type a percent between 0 and 50, like 10.");
          nr[pr] = Math.round(n * 100) / 10000;
        });
        if (Z.rdraft) delete Z.rdraft[rco];
        var nx = cfgClean(JSON.parse(JSON.stringify(CFG))); if (Object.keys(nr).length) nx.rates[rco] = nr; else delete nx.rates[rco];
        cfgSave(nx, rco + " commission rates saved"); Z.err = ""; drawModal(); return;
      }
      if (kind === "mail") {
        var mco = ev.target.getAttribute("data-co"), em = val("z1mail").toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(em)) throw new Error("Type the full email address, like billing@company.com.");
        if (mailsOf(mco).indexOf(em) > -1 || (mco === "Maxicare" && em === "karlaluansing.maxicare@gmail.com")) throw new Error("That email is already added.");
        var mx2 = cfgClean(JSON.parse(JSON.stringify(CFG))); (mx2.mail[mco] = mx2.mail[mco] || []).push({ email: em, added_on: today() });
        cfgSave(mx2, "Email added for " + mco); Z.err = ""; drawModal(); return;
      }
      if (kind === "note") {
        var body = val("z1NoteBody"); if (!body) throw new Error("Write the follow-up or note first.");
        addEvent(m.id, document.getElementById("z1NoteKind").value, body); commit(); drawModal(); return;
      }
      if (kind === "step") {
        var s = Object.assign({}, soa(m.id)), dt = val("z1sD"); if (!dt) throw new Error("Pick the date.");
        if (Z.step === "release") { s.released_on = dt; s.due_on = val("z1sDue") || null; }
        if (Z.step === "paid") { s.paid_on = dt; s.paid_amount = num(val("z1sA"), "Amount paid"); s.payment_ref = val("z1sR") || null; }
        if (Z.step === "preceipt") { s.provider_receipt_on = dt; s.provider_receipt_no = val("z1sR") || null; }
        if (Z.step === "f2307") s.form_2307_on = dt;
        if (Z.step === "close") s.closed_on = dt;
        writeSoa(s); Z.step = null; Z.err = ""; commit("SOA " + s.soa_no + " updated"); drawModal(); return;
      }
      if (kind === "soa") { var r = readSoaForm(m.row); writeSoa(r); commit("SOA " + r.soa_no + " saved"); openModal({ kind: "soa", id: r.id }); return; }
      if (kind === "payout") {
        var p = Object.assign({ id: "d" + Date.now(), receipt_no: null, receipt_issued_on: null }, m.row);
        p.provider = val("z1p-provider"); p.received_on = val("z1p-received_on"); p.reference = val("z1p-reference") || null; p.notes = val("z1p-notes") || null;
        p.gross_amount = num(val("z1p-gross_amount"), "Gross commission"); p.withholding_amount = num(val("z1p-withholding_amount"), "Withholding tax") || 0;
        if (!p.received_on) throw new Error("Pick the date received.");
        if (p.gross_amount == null || p.gross_amount < 0) throw new Error("Enter the gross commission.");
        if (p.withholding_amount > p.gross_amount) throw new Error("Withholding tax can't be more than the gross commission.");
        var old = payout(p.id);
        if (old && old.provider !== p.provider && B.soas.some(function (x) { return x.disbursement_id === old.id; })) throw new Error("Unlink its SOAs before changing the provider.");
        p.net_amount = Math.round((p.gross_amount - p.withholding_amount) * 100) / 100;
        if (old) Object.assign(old, p); else B.payouts.push(p);
        commit("Payout saved"); Z.tab = "payouts"; render(); openModal({ kind: "payout", id: p.id }); return;
      }
      if (kind === "link") {
        var picks = [].slice.call(scrim.querySelectorAll(".z1-lk:checked"));
        if (!picks.length) throw new Error("Tick at least one SOA.");
        var snapshot = JSON.stringify(B);
        try {
          picks.forEach(function (cb) {
            var sid = cb.getAttribute("data-id"), amtEl = scrim.querySelector('.z1-lka[data-id="' + sid + '"]');
            var x = Object.assign({}, soa(sid)); x.disbursement_id = m.id; x.commission_amount = num(amtEl.value.trim(), "Commission"); writeSoa(x);
          });
        } catch (err) { B = JSON.parse(snapshot); throw err; }
        commit(plural(picks.length, "SOA") + " linked"); openModal({ kind: "payout", id: m.id }); return;
      }
      if (kind === "receipt") {
        if (!can("billing.approve")) throw new Error("Only Karla records her receipt.");
        var no = val("z1rNo"), on = val("z1rOn"); if (!no || !on) throw new Error("Enter the receipt number and date.");
        var d = payout(m.id); d.receipt_no = no; d.receipt_issued_on = on; restage(); commit("Karla's receipt " + no + " recorded"); drawModal(); return;
      }
      if (kind === "import") {
        var file = document.getElementById("z1ImpFile").files[0], text = document.getElementById("z1ImpText").value;
        var run = function (tx) { try { var n = importCsv(tx); closeModal(); commit(plural(n, "SOA") + " imported"); } catch (err) { Z.err = err.message; drawModal(); } };
        if (file) { var rd = new FileReader(); rd.onload = function () { run(String(rd.result)); }; rd.readAsText(file); } else if (text.trim()) run(text); else throw new Error("Choose a file or paste the CSV.");
        return;
      }
    } catch (err) { Z.err = err.message; drawModal(); }
  }, true);
  app.addEventListener("input", function (ev) {
    if (ev.target.getAttribute && ev.target.getAttribute("data-z1f") === "q") { Z.q = ev.target.value; render(); }
  }, true);
  app.addEventListener("change", function (ev) {
    var f = ev.target.getAttribute && ev.target.getAttribute("data-z1f");
    if (f === "prov") { Z.fProv = ev.target.value; render(); } else if (f === "stage") { Z.fStage = ev.target.value; render(); }
  }, true);
  document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && Z.modal) { ev.stopImmediatePropagation(); closeModal(); } }, true);

  function exportCsv() {
    var cols = ["soa_no", "provider", "account_name", "product", "coverage_period", "amount", "stage", "released_on", "due_on", "paid_on", "paid_amount", "payment_ref",
      "provider_receipt_no", "provider_receipt_on", "cwt_applicable", "cwt_amount", "form_2307_on", "commission_rate", "commission_expected", "commission_amount", "closed_on", "notes"];
    var q = function (v) { v = v == null ? "" : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var csv = [cols.join(",")].concat(B.soas.map(function (s) { return cols.map(function (c) { return q(c === "stage" ? stageInfo(s.stage).label : s[c]); }).join(","); })).join("\n");
    openModal({ kind: "export", csv: csv });
  }

  /* ---------- hook into the original page ---------- */
  // Billing & SOA sits under Numbers, right after Proposals (Paolo, 2026-11-24).
  (function () {
    var num = NAV.filter(function (g) { return g[0] === "Numbers"; })[0];
    if (!num) { NAV.push(["Numbers", [["billing", "Billing & SOA", "so"]]]); return; }
    var at = num[1].length; num[1].forEach(function (it, i) { if (it[0] === "proposals") at = i + 1; });
    num[1].splice(at, 0, ["billing", "Billing & SOA", "so"]);
  })();
  var baseBadge = badgeCount;
  badgeCount = function (k) { return k === "so" ? needCount() : baseBadge(k); };
  VIEWS.billing = vBilling;
  var baseRender2 = render;
  render = function () { baseRender2(); renderMe(); };

  /* ---------- Leads and Leads finder as one page with two tabs (Paolo, 2026-11-24) ---------- */
  NAV.forEach(function (g) { g[1] = g[1].filter(function (it) { return it[0] !== "finder"; }); });
  // Email campaigns and Outreach inboxes sit under Numbers, right after Leads (Paolo, 2026-11-24).
  (function () {
    var moved = [];
    NAV.forEach(function (g) { g[1] = g[1].filter(function (it) { if (it[0] === "campaigns" || it[0] === "outreach") { moved.push(it); return false; } return true; }); });
    var num = NAV.filter(function (g) { return g[0] === "Numbers"; })[0];
    if (!num) return;
    var at = 0; num[1].forEach(function (it, i) { if (it[0] === "leads") at = i + 1; });
    moved.sort(function (a) { return a[0] === "campaigns" ? -1 : 1; });
    num[1].splice.apply(num[1], [at || num[1].length, 0].concat(moved));
  })();
  function leadTabs(html, on) {
    var tabs = '<div class="chips"><button class="chip" data-go="leads" aria-pressed="' + (on === "leads") + '">List</button>' +
      '<button class="chip" data-go="finder" aria-pressed="' + (on === "finder") + '">How it\'s going</button></div>';
    html = html.replace("<h2>Leads finder</h2>", "<h2>Leads</h2>");
    var cut = html.indexOf("</button></div>");
    return cut > -1 ? html.slice(0, cut + 15) + tabs + html.slice(cut + 15) : tabs + html;
  }
  var baseLeads = VIEWS.leads, baseFinder = VIEWS.finder;
  VIEWS.leads = function () { return leadTabs(baseLeads(), "leads"); };
  VIEWS.finder = function () { return leadTabs(baseFinder(), "finder"); };
  var baseNav = renderNav;
  renderNav = function () {
    baseNav();
    if (S.view !== "finder") return;
    var b = document.querySelector('#nav [data-go="leads"]');
    if (b) { b.classList.add("on"); b.setAttribute("aria-current", "page"); }
  };

  /* ---------- 3. live office: Nina and Sol work the tracker ---------- */
  function buildLive() {
    var open = B.soas.filter(function (s) { return s.stage !== "closed"; });
    var wf = open.map(function (s) { return { s: s, f: flags(s) }; });
    var overdue = wf.filter(function (x) { return x.f.overdue > 0; }).sort(function (a, b) { return b.f.overdue - a.f.overdue; });
    var unpaid = open.filter(function (s) { return s.stage === "awaiting_payment"; });
    var docs = wf.filter(function (x) { return x.s.stage === "awaiting_docs" || x.f.m2307; });
    var released = B.soas.filter(function (s) { return s.released_on; });
    var onTime = released.filter(function (s) { return s.paid_on && (!s.due_on || s.paid_on <= s.due_on); }).length;
    var odAmt = overdue.reduce(function (t, x) { return t + x.s.amount; }, 0);
    var nina = {
      role: "SOA Collections Tracker",
      desc: "Tracks every SOA from release to client payment, the provider's receipt and the 2307, and chases what is late.",
      now: overdue.length ? "Chasing " + plural(overdue.length, "overdue SOA") + " (" + peso(odAmt) + ")" : docs.length ? "Collecting receipts and 2307s for " + plural(docs.length, "paid SOA") : unpaid.length ? "Watching " + plural(unpaid.length, "unpaid SOA") + ", none overdue" : "All SOAs are paid up",
      say: overdue.length ? plural(overdue.length, "SOA") + " overdue. I'm on it." : undefined,
      tasks: overdue.slice(0, 4).map(function (x) { return "Follow up " + x.s.account_name + " on SOA " + x.s.soa_no + " (" + x.f.overdue + " days overdue)"; })
        .concat(docs.slice(0, 3).map(function (x) { return !x.s.provider_receipt_on ? "Get " + x.s.provider + "'s receipt for SOA " + x.s.soa_no : "Get the 2307 from " + x.s.account_name + " for SOA " + x.s.soa_no; }))
        .concat(unpaid.filter(function (s) { return !flags(s).overdue; }).slice(0, 2).map(function (s) { return "Watch SOA " + s.soa_no + " from " + s.account_name + ", due " + (s.due_on || "soon"); })),
      k: "Released SOAs paid on time", kc: onTime, kg: Math.max(1, released.length),
    };
    var due = B.payouts.filter(function (d) { return !d.receipt_no; });
    var waitC = open.filter(function (s) { return s.stage === "awaiting_commission"; });
    var cnt = function (d) { return B.soas.filter(function (s) { return s.disbursement_id === d.id; }).length; };
    var sol = {
      role: "Commissions & Receipts",
      desc: "Matches each provider's commission payout to its SOAs and prepares the details for Karla's receipt.",
      now: due.length ? "Preparing Karla's receipt for the " + due[0].provider + " payout (" + peso(due[0].net_amount) + ")" : waitC.length ? "Waiting for commission on " + plural(waitC.length, "SOA") : "Every payout has Karla's receipt",
      say: due.length ? "A payout needs Karla's receipt." : undefined,
      tasks: due.map(function (d) { return ("Get Karla's receipt for " + d.provider + " " + (d.reference || "") + " (" + plural(cnt(d), "SOA") + ", " + peso(d.net_amount) + " net)").replace("  ", " "); })
        .concat(waitC.slice(0, 4).map(function (s) { return "Watch for " + s.provider + " commission on SOA " + s.soa_no + " (" + peso(expComm(s)) + " expected)"; })),
      k: "Payouts with Karla's receipt", kc: B.payouts.length - due.length, kg: Math.max(1, B.payouts.length),
    };
    var items = due.map(function (d) { return { who: "sol", title: "Karla's receipt for " + d.provider + " payout", tone: "need", badge: "Karla", sub: plural(cnt(d), "SOA") + " · " + peso(d.net_amount) + " net · received " + daysBetween(d.received_on) + " d ago", path: "payout:" + d.id }; })
      .concat(overdue.slice(0, 3).map(function (x) { return { who: "nina", title: x.s.account_name + ": SOA " + x.s.soa_no, tone: "need", badge: x.f.overdue + " d overdue", sub: x.s.provider + " · " + peso(x.s.amount) + " unpaid", path: "soa:" + x.s.id }; }))
      .concat(docs.filter(function (x) { return x.f.m2307; }).slice(0, 2).map(function (x) { return { who: "nina", title: "2307 missing: " + x.s.account_name, tone: "info", badge: "2307", sub: "SOA " + x.s.soa_no + " · " + x.s.provider, path: "soa:" + x.s.id }; }));
    if (overdue.length > 3) items.push({ who: "nina", title: (overdue.length - 3) + " more overdue SOAs", tone: "info", badge: "View all", path: "billing" });
    var out = { type: "z1-live", agents: { nina: nina, sol: sol }, items: items, empty: "SOAs and payouts are all on track" };
    // Later add-ons register more live agents here: each returns {agents:{id:info}, items:[...]}.
    (window.Z1LiveAgents || []).forEach(function (fn) {
      try {
        var r = fn() || {};
        Object.keys(r.agents || {}).forEach(function (id) { out.agents[id] = r.agents[id]; });
        out.items = out.items.concat(r.items || []);
      } catch (err) { /* one agent's data problem must not stop the others */ }
    });
    if (out.items.length) out.empty = "";
    return out;
  }

  // Ask Kara reads the same team-wide picture (kara.js).
  window.Z1Live = { build: function () { return me && can("billing.view") ? buildLive() : null; } };
  var LIVE_SRC = (document.getElementById("z1LiveSrc") || {}).textContent || "";
  function officeWin() { var fr = document.getElementById("officeFrame"); try { return fr && fr.contentWindow; } catch (err) { return null; } }
  // Agents fed by real tracker data show it on their own cards too: Active with the real "now" while
  // they have real work, Idle when everything is done. Paolo can still set Offline by hand.
  window.Z1LiveAgents = window.Z1LiveAgents || [];
  function syncTeam(agents) {
    if (typeof byId !== "function") return;
    var changed = false;
    Object.keys(agents).forEach(function (id) {
      var e = byId(id), a = agents[id];
      if (!e || e.s === "offline") return;
      var s = a.tasks && a.tasks.length ? "active" : "idle";
      if (e.s !== s || e.now !== a.now) { e.s = s; e.now = a.now; changed = true; }
    });
    if (!changed) return;
    try { save(); } catch (err) { /* storage full or blocked */ }
    if (!document.querySelector(".modal.open, dialog[open]")) render();
  }
  function pushLive() {
    if (!me || !can("billing.view")) return;
    var live = buildLive();
    syncTeam(live.agents);
    var w = officeWin();
    if (!w) return;
    try {
      if (typeof w.renderPanel !== "function") return;
      if (!w.__z1live && LIVE_SRC) { var sc = w.document.createElement("script"); sc.textContent = LIVE_SRC; w.document.body.appendChild(sc); w.__z1live = true; }
      w.postMessage(live, "*");
    } catch (err) { /* office not ready yet */ }
  }
  window.addEventListener("message", function (ev) {
    var w = officeWin(); if (!w || ev.source !== w) return;
    var m = ev.data;
    if (m && m.type === "z1-office-ready") { pushLive(); return; }
    if (m && m.type === "z1-open" && typeof m.path === "string") {
      var p = m.path.split(":");
      if (p[0] === "soa") { Z.tab = "soas"; go("billing"); openModal({ kind: "soa", id: p[1] }); }
      else if (p[0] === "payout") { Z.tab = "payouts"; go("billing"); openModal({ kind: "payout", id: p[1] }); }
      else if (p[0] === "view" && VIEWS[p[1]]) { if (p[2]) S.spTab = p[2]; go(p[1]); }
      else { Z.tab = "soas"; Z.fNeed = true; go("billing"); }
    }
  });
  // The office frame loads on its own schedule; feed it once it is ready, and refresh the dates every minute.
  var tries = 0, boot = setInterval(function () { var w = officeWin(); tries++; if ((w && w.__z1live) || tries > 120) { clearInterval(boot); return; } pushLive(); }, 1000);
  setInterval(pushLive, 60000);

  lock();
  render();
})();
