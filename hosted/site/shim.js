/* Zero1Office on app.ask-karla.com (2026-11-27, Paolo: "I'll be uploading this to my domain ask-karla.com ...
   and want to login using ask-karla.com email address").
   The app was written for claude.ai, where window.claude.use() gives it shared storage, files and connectors.
   This file gives it the same things from the office's own Supabase project, so the app's code stays the same:
   - sign-in (Microsoft or email and password) before the app starts; only people in Settings > Users get in
   - claude.use("db")     -> table app_docs (documents by path, live updates)
   - claude.use("assets") -> private storage bucket "files", served at /_blob/<id> by sw.js
   - each page's saved records (browser storage keys starting zero1office / z1) are shared through app_docs
     ls/<key>/..., so everyone sees the same SOAs, renewals, lists and HR records
   - claude.use("sample") -> the z1-ai server function: Claude, ChatGPT or Gemini, picked in Settings > AI brain
   - mcp and dictation are not here yet (phase 3): use() resolves null and the app says so.
   - Z1Host.outlook -> the z1-outlook server function: Outlook drafts in karla@ with the files attached (Proposal generator)
   The app's own <script> tags are turned off by build.sh (type="text/z1-app") and run here once ready.
   DEMO | LIVE: visitors who aren't signed in land on a demo with sample records held in the tab's memory (no database
   calls, no reading of real browser storage). LIVE opens sign-in. Super Admins pick the demo's pages, or turn it off,
   in Settings > Demo mode (document meta/demo, read before sign-in through z1_demo() from supabase-demo.sql). */
(function () {
  "use strict";
  var CFG = window.Z1_CONFIG || {};
  var PERSONAL = ["zero1office-auth:v1", "zero1office:navFolded:v1", "z1pg-via"];
  var SEG_OK = /^[A-Za-z0-9:.-]+$/;
  var H = window.Z1Host = { ready: false, email: "", provider: "", sb: null };
  var nativeSet = Storage.prototype.setItem, nativeRemove = Storage.prototype.removeItem, nativeGet = Storage.prototype.getItem;

  /* ---------- DEMO | LIVE (Paolo, 2026-11-27: "app.ask-karla.com goes to the DEMO page ... Demo - Sample activity.
     No real data. If you click LIVE - it goes to the sign in or login page. Under Settings have DEMO options")
     Demo runs the same app on sample records kept in this tab's memory. In demo nothing is read from or written to the
     office's Supabase data, and nothing this browser saved while signed in is read: browser storage is swapped for an
     empty in-memory copy before the app starts, in the page and in the office frame. */
  var MODE_KEY = "ak-view-mode", DEMO_EMAIL = "demo@ask-karla.com";
  var MEM = new Map(), MEMDB = new Map();
  H.demo = false; H.demoCfg = { on: true, pages: null }; H.demoCfgFrom = "default";
  function getMode() { try { return nativeGet.call(localStorage, MODE_KEY) || ""; } catch (e) { return ""; } }
  H.go = function (m) {
    try { nativeSet.call(localStorage, MODE_KEY, m); } catch (e) { /* private mode: this visit only */ }
    var wait = 0;
    if (!H.demo && H.ready && Object.keys(pending).length) { flush(); wait = 900; } // unsaved live changes go up first
    setTimeout(function () { location.replace(location.pathname); }, wait);
  };
  /* swap a window's browser storage for the in-memory demo copy */
  function patchWin(w) {
    var P, ls;
    try { P = w.Storage.prototype; ls = w.localStorage; } catch (e) { return; }
    if (!P || P.__z1demo) return;
    P.__z1demo = 1;
    var g = P.getItem, s = P.setItem, r = P.removeItem, k = P.key, c = P.clear, len = Object.getOwnPropertyDescriptor(P, "length");
    P.getItem = function (key) { if (this !== ls) return g.call(this, key); key = String(key); return MEM.has(key) ? MEM.get(key) : null; };
    P.setItem = function (key, v) { if (this !== ls) return s.call(this, key, v); MEM.set(String(key), String(v)); };
    P.removeItem = function (key) {
      if (this !== ls) return r.call(this, key);
      MEM.delete(String(key));
      if (String(key) === "zero1office-auth:v1" && H.ready) H.go("live"); // "Sign out" in the demo opens the real sign-in
    };
    P.key = function (i) { if (this !== ls) return k.call(this, i); var a = Array.from(MEM.keys()); return i >= 0 && i < a.length ? a[i] : null; };
    P.clear = function () { if (this === ls) MEM.clear(); else c.call(this); };
    if (len && len.get) Object.defineProperty(P, "length", { configurable: true, enumerable: true, get: function () { return this === ls ? MEM.size : len.get.call(this); } });
  }
  H.patchWin = patchWin;
  function hookFrames() { // frames the app builds from text (the 3D office) get the demo storage too
    var d = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "srcdoc");
    if (!d || !d.set) return;
    Object.defineProperty(HTMLIFrameElement.prototype, "srcdoc", { configurable: true, enumerable: d.enumerable, get: d.get, set: function (v) {
      d.set.call(this, "<script>try{(parent.Z1Host||top.Z1Host).patchWin(window)}catch(e){}<\/script>" + noPaolo(String(v)));
    } });
  }

  /* ---------- small helpers ---------- */
  function $(id) { return document.getElementById(id); }
  /* last few things that happened during opening, shown on the "taking too long" screen */
  var DIAG = [], T0 = Date.now();
  function diag(m) { DIAG.push(((Date.now() - T0) / 1000).toFixed(1) + "s " + String(m).replace(/^GoTrueClient@\d+ \([\d.]+\) \S+ /, "").slice(0, 160)); if (DIAG.length > 40) DIAG.splice(5, 1); }
  window.addEventListener("error", function (e) { diag("error: " + (e.message || (e.target && (e.target.src || e.target.href)) || "?")); }, true);
  window.addEventListener("unhandledrejection", function (e) { diag("rejected: " + ((e.reason && e.reason.message) || e.reason)); });
  function escH(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function enc(seg) { return SEG_OK.test(seg) ? seg : String(seg).replace(/[^A-Za-z0-9:.-]/g, function (c) { return "_" + c.charCodeAt(0).toString(16) + "_"; }); }
  function dec(seg) { return String(seg).replace(/_([0-9a-f]{1,4})_/g, function (m, h) { return String.fromCharCode(parseInt(h, 16)); }); }
  function hex32() { var a = new Uint8Array(16); crypto.getRandomValues(a); return Array.prototype.map.call(a, function (b) { return ("0" + b.toString(16)).slice(-2); }).join(""); }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function isObj(v) { return v && typeof v === "object" && !Array.isArray(v); }
  function synced(k) { return /^(zero1office|z1)/.test(k) && PERSONAL.indexOf(k) < 0; }

  /* ---------- screen shown before the app (sign-in, messages) ---------- */
  var CSS = "#z1h{position:fixed;inset:0;z-index:1000;display:grid;place-items:center;padding:16px;background:#F4F6F9;font:14px Inter,system-ui,-apple-system,'Segoe UI',sans-serif;color:#1F2937}" +
    "@media (prefers-color-scheme:dark){#z1h{background:#14172B;color:#E8EDF5}#z1h .c{background:#1B1F38;border-color:#2E3460}#z1h input{background:#20254A;color:#E8EDF5;border-color:#2E3460}}" +
    "#z1h .c{width:min(400px,100%);background:#fff;border:1px solid #E1E6EE;border-radius:16px;padding:26px 24px;display:grid;gap:14px;box-shadow:0 18px 50px -24px rgb(0 44 108/.35)}" +
    "#z1h h2{margin:0;font:800 20px Montserrat,system-ui,sans-serif;color:#22294C}#z1h p{margin:0;color:#5F6B7E;font-size:13px}" +
    "#z1h .lg{display:flex;align-items:center;gap:8px}#z1h .mk{width:34px;height:34px;border-radius:10px;background:#22294C;color:#fff;display:grid;place-items:center;font:800 15px Montserrat,sans-serif}#z1h .mk b{color:#FF8210}" +
    "#z1h form{display:grid;gap:12px}#z1h label{display:grid;gap:5px;font-size:12px;font-weight:600}#z1h input{font:13px inherit;padding:9px 10px;border:1px solid #E1E6EE;border-radius:8px}" +
    "#z1h button{font:600 13px inherit;border-radius:9px;padding:10px 12px;border:1px solid #E1E6EE;background:#fff;color:#1F2937;cursor:pointer;display:flex;gap:8px;align-items:center;justify-content:center}" +
    "#z1h button.pri{background:#22294C;border-color:#22294C;color:#fff}#z1h button:disabled{opacity:.6}#z1h .err{color:#C93A3A;font-size:12px;min-height:1em}" +
    "#z1h .or{display:flex;align-items:center;gap:10px;color:#97A4BA;font-size:12px}#z1h .or:before,#z1h .or:after{content:'';flex:1;height:1px;background:#E1E6EE}";
  function screen(html) {
    var w = $("z1h");
    if (!w) { var st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st); w = document.createElement("div"); w.id = "z1h"; document.body.appendChild(w); }
    w.innerHTML = '<div class="c"><div class="lg"><img src="data:image/png;base64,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" style="height:30px;width:auto" alt=""><b style="font:600 17px Poppins,Montserrat,sans-serif"><span style="color:#FF8210">ask</span><span style="color:#22294C">Karla</span> <span style="color:#5F6B7E;font-weight:500">Office</span></b></div>' + html + "</div>";
    w.hidden = false;
    return w;
  }
  function hideScreen() { var w = $("z1h"); if (w) w.hidden = true; }
  var MS = '<svg width="16" height="16" viewBox="0 0 21 21" aria-hidden="true"><rect width="10" height="10" fill="#F25022"/><rect x="11" width="10" height="10" fill="#7FBA00"/><rect y="11" width="10" height="10" fill="#00A4EF"/><rect x="11" y="11" width="10" height="10" fill="#FFB900"/></svg>';
  function loginScreen(msg) {
    stepDone();
    modeCss();
    screen((H.demoCfg.on ? '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span style="font-size:12px;color:#5F6B7E">Just looking? Open the demo.</span>' + switchHtml(false) + "</div>" : "") +
      '<div><h2>Sign in</h2><p>Use your @ask-karla.com account.</p></div>' +
      '<button type="button" id="z1hMs">' + MS + " Sign in with Microsoft</button><div class=\"or\">or</div>" +
      '<form id="z1hForm" novalidate><label for="z1hE">Email<input id="z1hE" type="email" autocomplete="username" placeholder="you@ask-karla.com"></label>' +
      '<label for="z1hP">Password<input id="z1hP" type="password" autocomplete="current-password"></label>' +
      '<span class="err" id="z1hErr" role="alert">' + escH(msg || "") + '</span><button class="pri" type="submit" id="z1hGo">Sign in</button></form>' +
      "<p>Forgot your password or need an account? Ask Paolo or Karla.</p>");
    $("z1hMs").onclick = function () {
      H.sb.auth.signInWithOAuth({ provider: "azure", options: { scopes: "email", redirectTo: location.origin + location.pathname } })
        .then(function (r) { if (r.error) $("z1hErr").textContent = r.error.message; });
    };
    $("z1hForm").onsubmit = function (ev) {
      ev.preventDefault();
      var em = $("z1hE").value.trim().toLowerCase(), pw = $("z1hP").value, err = $("z1hErr");
      if (!/^[^@\s]+@ask-karla\.com$/.test(em)) { err.textContent = "Use your @ask-karla.com email."; return; }
      $("z1hGo").disabled = true; err.textContent = "";
      H.sb.auth.signInWithPassword({ email: em, password: pw }).then(function (r) {
        $("z1hGo").disabled = false;
        if (r.error) { err.textContent = /invalid/i.test(r.error.message) ? "Wrong email or password." : /banned/i.test(r.error.message) ? "This account is paused. Ask Paolo or Karla." : r.error.message; return; }
        start(r.data.session);
      });
    };
    setTimeout(function () { var e = $("z1hE"); if (e) e.focus(); }, 0);
  }

  /* ---------- db: documents in app_docs ---------- */
  var listeners = []; // {kind:"doc"|"coll", path, fire}
  function snapDoc(path, row) {
    var data = row ? clone(row.data) : undefined;
    return { id: path.split("/").pop(), exists: !!row, data: function () { return clone(data); }, metadata: { fromCache: false, hasPendingWrites: false } };
  }
  function memRows(test) { var out = []; MEMDB.forEach(function (v, k) { if (test(k)) out.push({ path: k, data: clone(v) }); }); return out; }
  function fetchDoc(path) { if (H.demo) return Promise.resolve(memRows(function (k) { return k === path; })[0] || null); return H.sb.from("app_docs").select("path,data").eq("path", path).maybeSingle().then(function (r) { if (r.error) throw dbErr(r.error); return r.data; }); }
  function fetchColl(path) { if (H.demo) return Promise.resolve(memRows(function (k) { return k.replace(/\/[^/]+$/, "") === path; })); return H.sb.from("app_docs").select("path,data").eq("parent", path).then(function (r) { if (r.error) throw dbErr(r.error); return r.data || []; }); }
  function dbErr(e) { return { code: /permission|security|42501/i.test((e && (e.message + e.code)) || "") ? "invalid_argument" : "unavailable", message: (e && e.message) || "Database error" }; }
  function notify(path) {
    var parent = path.replace(/\/[^/]+$/, "");
    listeners.forEach(function (l) { if ((l.kind === "doc" && l.path === path) || (l.kind === "coll" && l.path === parent)) l.fire(); });
  }
  function debounce(fn, ms) { var t = null; return function () { clearTimeout(t); t = setTimeout(fn, ms); }; }
  function docRef(path) {
    return {
      id: path.split("/").pop(), path: path,
      get: function () { return fetchDoc(path).then(function (row) { return snapDoc(path, row); }); },
      set: function (d) { if (H.demo) { MEMDB.set(path, clone(d) || {}); notify(path); return Promise.resolve(); } return H.sb.from("app_docs").upsert({ path: path, data: clone(d) }).then(function (r) { if (r.error) throw dbErr(r.error); notify(path); }); },
      update: function (d) {
        return fetchDoc(path).then(function (row) {
          if (!row) throw { code: "invalid_argument", message: "No such document" };
          var m = Object.assign({}, row.data, clone(d));
          if (H.demo) { MEMDB.set(path, m); notify(path); return; }
          return H.sb.from("app_docs").update({ data: m }).eq("path", path).then(function (r) { if (r.error) throw dbErr(r.error); notify(path); });
        });
      },
      delete: function () { if (H.demo) { MEMDB.delete(path); notify(path); return Promise.resolve(); } return H.sb.from("app_docs").delete().eq("path", path).then(function (r) { if (r.error) throw dbErr(r.error); notify(path); }); },
      onSnapshot: function (next, error) {
        var on = true, l = { kind: "doc", path: path, fire: debounce(function () { if (on) fetchDoc(path).then(function (row) { if (on) next(snapDoc(path, row)); }, function (e) { if (error) error(e); }); }, 150) };
        listeners.push(l); l.fire();
        return function () { on = false; listeners = listeners.filter(function (x) { return x !== l; }); };
      },
      collection: function (sub) { return collRef(path + "/" + sub); },
      acquire: function () { return Promise.resolve({ acquired: true }); },
    };
  }
  function query(path, ops) {
    function run(rows) {
      var docs = rows.map(function (r) { return snapDoc(r.path, r); });
      ops.forEach(function (o) {
        if (o[0] === "where") docs = docs.filter(function (d) { var v = (d.data() || {})[o[1]]; return o[2] === "==" ? v === o[3] : o[2] === "!=" ? v !== o[3] : o[2] === ">" ? v > o[3] : o[2] === "<" ? v < o[3] : o[2] === ">=" ? v >= o[3] : o[2] === "<=" ? v <= o[3] : o[2] === "in" ? (o[3] || []).indexOf(v) > -1 : o[2] === "array-contains" ? (v || []).indexOf(o[3]) > -1 : true; });
        if (o[0] === "orderBy") docs.sort(function (a, b) { var x = (a.data() || {})[o[1]], y = (b.data() || {})[o[1]]; return (x > y ? 1 : x < y ? -1 : 0) * (o[2] === "desc" ? -1 : 1); });
        if (o[0] === "limit") docs = docs.slice(0, o[1]);
      });
      return { docs: docs, size: docs.length, empty: !docs.length, docChanges: function () { return docs.map(function (d, i) { return { type: "added", doc: d, oldIndex: -1, newIndex: i }; }); }, metadata: { fromCache: false, hasPendingWrites: false } };
    }
    var q = {
      where: function (f, op, v) { return query(path, ops.concat([["where", f, op, v]])); },
      orderBy: function (f, dir) { return query(path, ops.concat([["orderBy", f, dir]])); },
      limit: function (n) { return query(path, ops.concat([["limit", n]])); },
      get: function () { return fetchColl(path).then(run); },
      onSnapshot: function (next, error) {
        var on = true, l = { kind: "coll", path: path, fire: debounce(function () { if (on) fetchColl(path).then(function (rows) { if (on) next(run(rows)); }, function (e) { if (error) error(e); }); }, 150) };
        listeners.push(l); l.fire();
        return function () { on = false; listeners = listeners.filter(function (x) { return x !== l; }); };
      },
    };
    return q;
  }
  function collRef(path) {
    var c = query(path, []);
    c.path = path;
    c.doc = function (id) { return docRef(path + "/" + (id || hex32())); };
    c.add = function (d) { var ref = docRef(path + "/" + hex32()); return ref.set(d).then(function () { return ref; }); };
    return c;
  }
  var DB = Object.freeze({ doc: docRef, collection: collRef });

  /* ---------- assets: private bucket "files", read back at /_blob/<id> through sw.js ---------- */
  var ASSETS = Object.freeze({
    upload: function (blob, opts) {
      var id = hex32(), type = (opts && opts.type) || blob.type || "application/octet-stream";
      if (blob.size > 20 * 1024 * 1024) return Promise.reject({ code: "too_large", message: "Over 20 MB" });
      return H.sb.storage.from("files").upload(id, blob, { contentType: type, upsert: false }).then(function (r) {
        if (r.error) throw { code: /size|large/i.test(r.error.message) ? "too_large" : "unavailable", message: r.error.message };
        return { id: id, url: "/_blob/" + id, sizeBytes: blob.size, contentType: type };
      });
    },
    list: function () {
      return H.sb.storage.from("files").list("", { limit: 1000 }).then(function (r) {
        if (r.error) throw { code: "unavailable", message: r.error.message };
        var used = 0, list = (r.data || []).map(function (o) { var m = o.metadata || {}; used += m.size || 0; return { id: o.name, url: "/_blob/" + o.name, sizeBytes: m.size || 0, contentType: m.mimetype || "" }; });
        return { assets: list, usage: { bytes: used, maxBytes: 1024 * 1024 * 1024 } }; // Supabase Free plan: 1 GB of file storage
      });
    },
    delete: function (id) { return H.sb.storage.from("files").remove([id]).then(function (r) { if (r.error) throw { code: "unavailable", message: r.error.message }; }); },
  });

  /* demo: files people add stay in this tab only */
  var MEMFILES = {};
  var DEMO_ASSETS = Object.freeze({
    upload: function (blob, opts) {
      var id = hex32(), type = (opts && opts.type) || blob.type || "application/octet-stream";
      if (blob.size > 20 * 1024 * 1024) return Promise.reject({ code: "too_large", message: "Over 20 MB" });
      var url = URL.createObjectURL(new Blob([blob], { type: type }));
      MEMFILES[id] = { id: id, url: url, sizeBytes: blob.size, contentType: type };
      return Promise.resolve(MEMFILES[id]);
    },
    list: function () { var l = Object.keys(MEMFILES).map(function (k) { return MEMFILES[k]; }); return Promise.resolve({ assets: l, usage: { bytes: l.reduce(function (a, x) { return a + x.sizeBytes; }, 0), maxBytes: 1024 * 1024 * 1024 } }); },
    delete: function (id) { delete MEMFILES[id]; return Promise.resolve(); },
  });

  /* ---------- downloads: plain browser download ---------- */
  var DOWNLOADS = Object.freeze({
    save: function (o) {
      var b = o.data instanceof Blob ? o.data : new Blob([o.data], { type: o.type || "application/octet-stream" });
      var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = o.filename || "download"; document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
      return Promise.resolve({ saved: true });
    },
  });
  var PERMS = Object.freeze({ state: function () { return Promise.resolve("denied"); }, request: function () { return Promise.resolve({}); }, manage: function () { return Promise.reject({ code: "unavailable" }); } });

  /* ---------- AI brain: claude.use("sample") through the z1-ai server function (Paolo, 2026-11-27: "I also want the
     option connect different AI's such as Chatgpt etc."). The office picks Claude, ChatGPT or Gemini in Settings >
     AI brain; keys stay in Supabase secrets. No AI in the demo, and none until a key is added. ---------- */
  var aiStat = null;
  function aiInvoke(body) {
    return H.sb.functions.invoke("z1-ai", { body: body }).then(function (r) {
      if (r.error) return (r.error.context && r.error.context.json ? r.error.context.json() : Promise.resolve({})).then(function (b) { throw { code: (b && b.code) || (r.error.context && r.error.context.status === 429 ? "rate_limited" : "upstream_error"), message: (b && b.error) || "The AI didn't answer." }; }, function () { throw { code: "upstream_error", message: "The AI didn't answer." }; });
      return r.data;
    });
  }
  function parseJson(t) {
    t = String(t || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
    try { return JSON.parse(t); } catch (e) { /* look for the first object or array */ }
    var a = t.search(/[{[]/), b = Math.max(t.lastIndexOf("}"), t.lastIndexOf("]"));
    if (a > -1 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { /* fall through */ } }
    throw { code: "upstream_error", message: "The AI's answer wasn't in the expected format." };
  }
  H.ai = {
    status: function (fresh) {
      if (H.demo || !H.sb) return Promise.resolve(null);
      if (!aiStat || fresh) aiStat = aiInvoke({ op: "status" }).catch(function (e) { aiStat = null; throw e; });
      return aiStat;
    },
    ask: function (input, o) {
      o = o || {};
      var body = { op: "ask", input: input, tier: o.modelTier || "default" };
      if (o.provider) body.provider = o.provider;
      if (o.model) body.model = o.model;
      return aiInvoke(body);
    },
  };
  function sampleFn() {
    var f = function (input, opts) {
      return H.ai.ask(input, opts).then(function (d) {
        var t = String(d && d.text || "");
        if (opts && typeof opts.onText === "function") { try { opts.onText({ text: t, delta: t }); } catch (e) { /* page callback */ } }
        return { text: t, truncated: false, modelApplied: d && d.model };
      });
    };
    f.json = function (input, opts) { return f(input, opts).then(function (r) { return parseJson(r.text); }); };
    f.limits = function () { return Promise.resolve({ images: false }); };
    return Object.freeze(f);
  }
  var SAMPLE = null;

  window.claude = Object.freeze({
    use: function (name) {
      return new Promise(function (res) {
        if (name === "sample") {
          var goAi = function () {
            if (H.demo) return res(null);
            H.ai.status().then(function (st) { res(st && st.provider ? (SAMPLE = SAMPLE || sampleFn()) : null); }, function () { res(null); });
          };
          if (H.ready) setTimeout(goAi, 0); else (H.waiting = H.waiting || []).push(goAi);
          return;
        }
        var go = function () { res(name === "db" ? DB : name === "assets" ? (H.demo ? DEMO_ASSETS : ASSETS) : name === "downloads" ? DOWNLOADS : name === "permissions" ? PERMS : null); };
        if (H.ready) setTimeout(go, 0); else (H.waiting = H.waiting || []).push(go);
      });
    },
  });

  /* ---------- shared page records: browser storage <-> app_docs ls/<key>/... ---------- */
  var last = {}; // key -> {part: json string} as last synced
  function split(str) {
    var parts = {}, v;
    try { v = JSON.parse(str); } catch (e) { parts._raw = JSON.stringify(str); return parts; }
    if (!isObj(v)) { parts._raw = JSON.stringify(str); return parts; }
    Object.keys(v).forEach(function (f) {
      if (f === "data" && isObj(v.data) && Object.keys(v.data).length) Object.keys(v.data).forEach(function (s) { parts["data/" + enc(s)] = JSON.stringify(v.data[s] === undefined ? null : v.data[s]); });
      else parts[enc(f)] = JSON.stringify(v[f] === undefined ? null : v[f]);
    });
    return parts;
  }
  function join(parts) {
    if (parts._raw != null) return JSON.parse(parts._raw);
    var o = {};
    Object.keys(parts).forEach(function (p) {
      var val = JSON.parse(parts[p]);
      if (p.indexOf("data/") === 0) { o.data = o.data || {}; o.data[dec(p.slice(5))] = val; } else o[dec(p)] = val;
    });
    return JSON.stringify(o);
  }
  function lsPath(key, part) { return "ls/" + enc(key) + "/" + part; }
  function loadShared() {
    return H.sb.from("app_docs").select("path,data").like("path", "ls/%").then(function (r) {
      if (r.error) throw r.error;
      var byKey = {};
      (r.data || []).forEach(function (row) {
        var m = /^ls\/([^/]+)\/(.+)$/.exec(row.path); if (!m) return;
        var key = dec(m[1]); (byKey[key] = byKey[key] || {})[m[2]] = JSON.stringify(row.data && "v" in row.data ? row.data.v : null);
      });
      Object.keys(byKey).forEach(function (key) { last[key] = byKey[key]; try { nativeSet.call(localStorage, key, join(byKey[key])); } catch (e) { /* full */ } });
      // records only this browser had before go up once
      for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (synced(k) && !last[k]) queue(k); }
    });
  }
  var pending = {}, flushT = null;
  function queue(key) { pending[key] = 1; clearTimeout(flushT); flushT = setTimeout(flush, 1200); }
  function flush() {
    var keys = Object.keys(pending); pending = {};
    keys.forEach(function (key) {
      var cur = localStorage.getItem(key), now = cur == null ? {} : split(cur), was = last[key] || {}, ups = [], dels = [];
      Object.keys(now).forEach(function (p) { if (now[p] !== was[p]) ups.push({ path: lsPath(key, p), data: { v: JSON.parse(now[p]) } }); });
      Object.keys(was).forEach(function (p) { if (!(p in now)) dels.push(lsPath(key, p)); });
      last[key] = now;
      if (ups.length) H.sb.from("app_docs").upsert(ups).then(function (r) { if (r.error) { saveFailed(r.error); delete last[key]; } });
      if (dels.length) H.sb.from("app_docs").delete().in("path", dels).then(function (r) { if (r.error) saveFailed(r.error); });
    });
  }
  window.addEventListener("beforeunload", function () { if (Object.keys(pending).length) flush(); });
  function saveFailed(e) { banner("Some changes couldn't be saved to the server. Check your connection, then refresh.", true); console.warn("[z1host] save failed", e); }
  Storage.prototype.setItem = function (k, v) {
    nativeSet.call(this, k, v);
    if (this === window.localStorage && H.ready && synced(k)) queue(k);
  };
  Storage.prototype.removeItem = function (k) {
    nativeRemove.call(this, k);
    if (this !== window.localStorage || !H.ready) return;
    if (k === "zero1office-auth:v1" && H.email) { H.sb.auth.signOut().then(function () { location.reload(); }); return; }
    if (synced(k)) queue(k);
  };

  /* someone else changed a shared record */
  function remoteLs(path, data, deleted) {
    var m = /^ls\/([^/]+)\/(.+)$/.exec(path); if (!m) return;
    var key = dec(m[1]), part = m[2], parts = Object.assign({}, last[key] || {});
    if (deleted) delete parts[part]; else parts[part] = JSON.stringify(data && "v" in data ? data.v : null);
    last[key] = parts;
    try { nativeSet.call(localStorage, key, join(parts)); } catch (e) { /* full */ }
    var S = window.S, val = deleted ? undefined : data && data.v;
    var live = S && typeof S === "object" && S.data && key === H.mainKey;
    if (live && part.indexOf("data/") === 0) { S.data[dec(part.slice(5))] = clone(val); softRender(); }
    else if (live && part === "team") { S.team = clone(val); softRender(); }
    else banner("Your team made changes. Refresh to see them.");
  }
  var softRender = debounce(function () {
    var a = document.activeElement, typing = a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.closest && a.closest("#content");
    if (typing) { banner("Your team made changes. Refresh to see them."); return; }
    try { if (typeof window.render === "function") window.render(); } catch (e) { /* app redraw */ }
  }, 400);
  function banner(msg, bad) {
    var b = $("z1hBanner");
    if (!b) { b = document.createElement("div"); b.id = "z1hBanner"; b.setAttribute("role", "status"); b.style.cssText = "position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:900;background:#22294C;color:#fff;border-radius:10px;padding:8px 12px;font:600 12.5px Inter,system-ui,sans-serif;display:flex;gap:10px;align-items:center;box-shadow:0 10px 30px -10px rgb(0 0 0/.4)"; document.body.appendChild(b); }
    b.style.background = bad ? "#C93A3A" : "#22294C";
    b.innerHTML = escH(msg) + ' <button type="button" style="font:600 12px inherit;border:0;border-radius:7px;padding:4px 10px;cursor:pointer">Refresh</button>';
    b.querySelector("button").onclick = function () { flush(); setTimeout(function () { location.reload(); }, 300); };
  }

  /* ---------- live updates ---------- */
  function listen() {
    H.sb.channel("z1docs").on("postgres_changes", { event: "*", schema: "public", table: "app_docs" }, function (p) {
      var row = p.new && p.new.path ? p.new : p.old || {}, path = row.path; if (!path) return;
      if (p.eventType !== "DELETE" && row.updated_by === H.email) return; // our own write
      if (path.indexOf("ls/") === 0) remoteLs(path, p.new && p.new.data, p.eventType === "DELETE");
      else notify(path);
    }).subscribe();
    // fallback when live updates are blocked: re-read open lists every 60 seconds
    setInterval(function () { listeners.forEach(function (l) { l.fire(); }); }, 60000);
  }

  /* ---------- service worker for /_blob/ files ---------- */
  function worker() {
    if (!("serviceWorker" in navigator)) return Promise.resolve();
    navigator.serviceWorker.addEventListener("message", function (ev) {
      if (ev.data && ev.data.z1 === "token" && ev.ports[0]) H.sb.auth.getSession().then(function (r) {
        ev.ports[0].postMessage({ token: r.data.session ? r.data.session.access_token : "", url: CFG.url, key: CFG.anonKey });
      });
    });
    return navigator.serviceWorker.register("sw.js").then(function () { return navigator.serviceWorker.ready; }).then(function () {
      if (navigator.serviceWorker.controller) return;
      return new Promise(function (res) { navigator.serviceWorker.addEventListener("controllerchange", res, { once: true }); setTimeout(res, 3000); });
    }).catch(function (e) { console.warn("[z1host] files will not show", e); });
  }

  /* ---------- demo: settings, sample records, the DEMO | LIVE switch ---------- */
  var HIDDEN_IN_DEMO = ["profile", "users", "company"];
  function normCfg(d) {
    d = d || {};
    return { on: d.on !== false, pages: Array.isArray(d.pages) ? d.pages.filter(function (x) { return typeof x === "string"; }) : null };
  }
  /* public read of meta/demo through the z1_demo() function (hosted/supabase-demo.sql), so visitors who are not
     signed in still get Paolo's choices; if it is missing the demo shows with every page */
  function loadDemoCfg() {
    var timeout = new Promise(function (res) { setTimeout(function () { res({ error: { message: "timed out" } }); }, 5000); });
    var call = H.sb.rpc ? Promise.resolve(H.sb.rpc("z1_demo")) : Promise.resolve({ error: { message: "no rpc" } });
    return Promise.race([call, timeout]).then(function (r) {
      if (!r || r.error) { H.demoCfgFrom = "error"; useCachedCfg(); diag("demo settings: " + ((r && r.error && r.error.message) || "?")); return; }
      H.demoCfg = normCfg(r.data); H.demoCfgFrom = r.data ? "server" : "default";
    }, function (e) { H.demoCfgFrom = "error"; useCachedCfg(); diag("demo settings: " + ((e && e.message) || e)); });
  }
  /* until supabase-demo.sql is run, people who aren't signed in can't read the settings; this browser keeps the last
     settings it saw while signed in so a Super Admin checking the demo here, signed out, sees their choices */
  var CFG_KEY = "ak-demo-cfg";
  function cacheCfg(c) { try { nativeSet.call(localStorage, CFG_KEY, JSON.stringify({ on: c.on, pages: c.pages })); } catch (e) { /* optional */ } }
  function useCachedCfg() { try { var c = JSON.parse(nativeGet.call(localStorage, CFG_KEY) || "null"); if (c) H.demoCfg = normCfg(c); } catch (e) { /* optional */ } }
  function demoCatalog() {
    var out = [];
    (window.NAV || []).forEach(function (g) { (g[1] || []).forEach(function (it) { if (HIDDEN_IN_DEMO.indexOf(it[0]) < 0) out.push({ group: g[0], key: it[0], label: it[1] }); }); });
    return out;
  }
  function demoPages() {
    var all = demoCatalog().map(function (c) { return c.key; });
    return H.demoCfg.pages ? H.demoCfg.pages.filter(function (k) { return all.indexOf(k) > -1; }) : all;
  }
  function dOff(n) { var d = new Date(Date.now() + n * 864e5); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
  function isoOff(n) { return new Date(Date.now() + n * 864e5).toISOString(); }

  /* before the app starts: who is "signed in" and the billing tracker */
  function seedDemo() {
    MEM.set("zero1office-auth:v1", JSON.stringify({ email: DEMO_EMAIL }));
    function soa(id, no, prov, acct, amt, o) {
      return Object.assign({ id: id, soa_no: no, provider: prov, account_name: acct, product: "HMO", coverage_period: null, amount: amt, released_on: null, due_on: null,
        paid_on: null, paid_amount: null, payment_ref: null, provider_receipt_no: null, provider_receipt_on: null, cwt_applicable: false, cwt_amount: null,
        form_2307_on: null, commission_rate: 0.1, commission_expected: Math.round(amt * 10) / 100, auto_comm: true, disbursement_id: null, commission_amount: null,
        closed_on: null, ghl_link: null, notes: "Sample record", stage: "draft", stage_changed_at: isoOff(-2) }, o);
    }
    var soas = [
      soa("dm_s1", "MX-SAMPLE-0412", "Maxicare", "Northpoint Logistics", 96000, { released_on: dOff(-20), due_on: dOff(-5), stage: "awaiting_payment", stage_changed_at: isoOff(-20) }),
      soa("dm_s2", "MC-SAMPLE-8812", "Medicard", "Seaside Family Clinic", 41250, { released_on: dOff(-30), due_on: dOff(-10), paid_on: dOff(-8), paid_amount: 41250, provider_receipt_on: dOff(-6), provider_receipt_no: "OR-SAMPLE-221", cwt_applicable: true, cwt_amount: 825, stage: "awaiting_docs", stage_changed_at: isoOff(-8) }),
      soa("dm_s3", "IC-SAMPLE-5510", "Intellicare", "Brightpath Learning Center", 69600, { released_on: dOff(-40), due_on: dOff(-25), paid_on: dOff(-24), paid_amount: 69600, provider_receipt_on: dOff(-20), provider_receipt_no: "OR-SAMPLE-118", stage: "awaiting_commission", stage_changed_at: isoOff(-20) }),
      soa("dm_s4", "MX-SAMPLE-0398", "Maxicare", "Harborview Café Group", 85250, { released_on: dOff(-60), due_on: dOff(-45), paid_on: dOff(-44), paid_amount: 85250, provider_receipt_on: dOff(-40), provider_receipt_no: "OR-SAMPLE-090", disbursement_id: "dm_d1", commission_amount: 8525, stage: "receipt_due", stage_changed_at: isoOff(-3) }),
      soa("dm_s5", "KHL-SAMPLE-7781", "KHL", "Juniper Dental", 32670, { stage: "draft", stage_changed_at: isoOff(-1) }),
    ];
    var payouts = [{ id: "dm_d1", provider: "Maxicare", received_on: dOff(-3), reference: "DV-SAMPLE-1188", notes: "Sample payout", gross_amount: 8525, withholding_amount: 426.25, net_amount: 8098.75, receipt_no: null, receipt_issued_on: null }];
    MEM.set("zero1office-billing:v1", JSON.stringify({ soas: soas, events: [], payouts: payouts, noDummy: true }));
  }

  /* after the app starts: sample work for the AI employees (the app reads these from S.data) */
  function fillDemo() {
    var S = window.S;
    if (!S || !S.data) return;
    var d = S.data, t = function (n) { return dOff(n); };
    var check = function (a, b, c) { return [["ok", a], ["ok", b], ["watch", c]]; };
    d.approvals = [
      { id: "dm_ap1", who: "maya", kind: "Proposal", title: "Northpoint Logistics: 3 Maxicare HMO options", aud: "HR Manager, Northpoint Logistics", count: 1, when: "Today, 10:40 AM", state: "waiting",
        doc: { eyebrow: "Proposal · Corporate HMO", head: "Health cover for 48 Northpoint team members", lines: ["Three Maxicare options side by side for 48 regular employees.", "Every option has outpatient care, ER and a yearly check-up. Dental comes with Plus and Premier."],
          table: [["Option", "Room", "Yearly limit", "Per member a year"], ["Essential", "Ward", "₱150,000", "₱18,500"], ["Plus", "Semi-private", "₱200,000", "₱24,000"], ["Premier", "Private", "₱300,000", "₱33,500"]], cta: "Book a 15-minute walk-through" },
        checks: check("Rates match the current rate sheet", "No benefits promised outside the plan", "Confirm the headcount before sending") },
      { id: "dm_ap2", who: "felix", kind: "Email", title: "Follow-up: Harborview Café Group renewal", aud: "Owner, Harborview Café Group", count: 1, when: "Today, 9:15 AM", state: "waiting",
        doc: { eyebrow: "Email · Renewal", head: "Your HMO renews in 20 days", lines: ["Hi! Your team's HMO with Maxicare renews in 20 days.", "We compared this year's rates with two other providers. The short version: staying is still the best value, and adding dental costs ₱1,200 a member a year.", "Can we walk you through it this week?"], cta: "Reply with a time that works" },
        checks: check("Renewal date matches the client record", "Prices are from this year's rate sheet", "Owner asked for Viber last time, not email") },
      { id: "dm_ap3", who: "maya", kind: "Proposal", title: "Rivera Family: Family Plus HMO", aud: "Rivera Family", count: 1, when: "Yesterday, 4:05 PM", state: "sent",
        doc: { eyebrow: "Proposal · Family HMO", head: "Cover for a family of 5", lines: ["Family Plus HMO for two adults and three kids, with dental and a yearly check-up."], cta: "Sign the application form" },
        checks: [["ok", "Ages and plan match the rate table"], ["ok", "Waiting periods explained"]] },
      { id: "dm_ap4", who: "tess", kind: "Email", title: "Newsletter: 5 HMO benefits people miss", aud: "Newsletter list", count: 412, when: "Fri, 7:00 PM", state: "approved",
        doc: { eyebrow: "Email · Newsletter", head: "5 things your HMO already pays for", lines: ["Most members only use their HMO when they're sick. Here's what else is already covered."], cta: "Read the full list" },
        checks: [["ok", "Unsubscribe link included"], ["ok", "No medical advice given"]] },
    ];
    d.posts = [
      { id: "dm_p1", who: "cora", title: "5 things your HMO covers that most people miss", fmt: "Carousel", plat: "Instagram and Facebook", v: "", slides: ["5 things your HMO covers", "1. A yearly check-up", "2. ER at any hospital in the network", "3. Dental on most plans", "4. Teleconsult any time", "5. A free financial wellness talk"],
        cap: "Most members only use their HMO when they're sick. Here's what else is already paid for.", tags: "#HMO #AskKarla #HealthTips", date: t(1), time: "19:00", state: "waiting" },
      { id: "dm_p2", who: "vince", title: "What is an LOA? Explained in 30 seconds", fmt: "Reel", plat: "TikTok and Reels", v: "v2", slides: ["Your doctor asks for an LOA. Now what?", "What an LOA is", "How to get one in 2 minutes"],
        cap: "LOA = Letter of Authorization. Here's how to get one fast so your HMO pays the hospital directly.", tags: "#LOA #HMO101", date: t(2), time: "12:00", state: "scheduled" },
      { id: "dm_p3", who: "iris", title: "Myth vs fact: pre-existing conditions", fmt: "Static", plat: "Facebook", v: "v3", slides: ["Myth: HMOs never cover pre-existing conditions"],
        cap: "Many plans cover them after a waiting period. Ask us which ones.", tags: "#MythVsFact #HMO", date: t(3), time: "20:00", state: "waiting" },
    ];
    var msg = function (x, tm) { return ["e", x, tm]; };
    d.threads = [
      { id: "dm_t1", who: "rina", title: "LOA request for a Northpoint member", needs: true, unread: true, arch: false, msgs: [msg("A Northpoint member needs an LOA for an MRI tomorrow. Their Plus plan covers it. OK to send the request?", "8:52 AM")] },
      { id: "dm_t2", who: "nina", title: "3 SOAs paid this week", needs: false, unread: true, arch: false, msgs: [msg("Seaside, Brightpath and Harborview paid. Two still need the provider's receipt and one needs a 2307.", "9:30 AM")] },
      { id: "dm_t3", who: "quinn", title: "Plan comparison ready: Harborview Café Group", needs: false, unread: false, arch: false, msgs: [msg("Maxicare, Medicard and Intellicare side by side for 31 members. Maxicare is still the best value.", "Yesterday")] },
      { id: "dm_t4", who: "dom", title: "Call booked with Kidzone Learning", needs: false, unread: true, arch: false, msgs: [msg("Thursday 2 PM, 20 minutes, on Zoom. I added it to your calendar.", "10:05 AM")] },
    ];
    d.todos = [
      { id: "dm_td1", x: "Approve the Northpoint proposal", p: "urgent", done: false },
      { id: "dm_td2", x: "Call Harborview about the renewal date", p: "important", done: false },
      { id: "dm_td3", x: "Send receipts to Maxicare for last month's payouts", p: "medium", done: false },
      { id: "dm_td4", x: "Update the rate sheets folder", p: "low", done: false },
      { id: "dm_td5", x: "Read Kara's 7 PM report", p: "medium", done: true },
    ];
    d.events = [
      { id: "dm_e1", t: "Proposal walk-through: Northpoint", d: t(0), tm: "15:30", k: "navy" },
      { id: "dm_e2", t: "Call: Kidzone Learning", d: t(1), tm: "14:00", k: "green" },
      { id: "dm_e3", t: "SOA cut-off", d: t(3), tm: "17:00", k: "red" },
      { id: "dm_e4", t: "Renewal: Harborview Café Group", d: t(5), tm: "10:00", k: "gold" },
    ];
    d.subs = [
      { id: "dm_sb1", n: "CRM and pipeline", cat: "Marketing", cost: 5600, cyc: "Monthly", next: t(6), who: "Felix, Owen", pay: "Company card", note: "", on: true },
      { id: "dm_sb2", n: "Email and office apps", cat: "AI & software", cost: 4200, cyc: "Monthly", next: t(12), who: "Everyone", pay: "Company card", note: "", on: true },
      { id: "dm_sb3", n: "Design tool", cat: "Marketing", cost: 6500, cyc: "Yearly", next: t(40), who: "Cora, Iris", pay: "Company card", note: "Two seats, one unused", on: true },
      { id: "dm_sb4", n: "Website hosting", cat: "Website", cost: 2400, cyc: "Yearly", next: t(90), who: "Everyone", pay: "Company card", note: "", on: true },
    ];
    d.expenses = [
      { id: "dm_ex1", x: "Grab to the insurer's office", cat: "Travel & meals", amt: 420, date: t(-1), pay: "GCash", rcpt: true },
      { id: "dm_ex2", x: "Printer ink", cat: "Supplies", amt: 1850, date: t(-2), pay: "Cash", rcpt: false },
      { id: "dm_ex3", x: "Boosted post: SME HMO", cat: "Marketing", amt: 3000, date: t(-3), pay: "Company card", rcpt: true },
    ];
    d.renewals = [
      { id: "dm_rn1", acct: "Seaside Family Clinic", ins: "Medicard", date: t(3), note: "15 members", done: false },
      { id: "dm_rn2", acct: "Harborview Café Group", ins: "Maxicare", date: t(20), note: "Ask about adding dental", done: false },
      { id: "dm_rn3", acct: "Mendoza Family", ins: "Oona", date: t(14), note: "Home and car", done: false },
    ];
    d.licenses = [
      { id: "dm_lc1", acct: "Agent license (sample)", ins: "Insurance Commission", date: t(75), note: "Renew 30 days early", done: false },
      { id: "dm_lc2", acct: "Broker accreditation (sample)", ins: "Maxicare", date: t(40), note: "", done: false },
    ];
    try { if (typeof window.save === "function") window.save(); } catch (e) { /* demo only */ }
    try { if (typeof window.render === "function") window.render(); } catch (e) { /* demo only */ }
  }

  /* the DEMO | LIVE switch in the top bar */
  var MODE_CSS = "#z1mode{display:inline-flex;align-items:center;gap:8px;flex:none;min-width:0}" +
    "#z1mode .sw,#z1h .sw{display:inline-flex;gap:3px;padding:3px;border:1px solid rgb(127 127 127/.35);border-radius:999px;background:rgb(127 127 127/.12);flex:none}" +
    "#z1mode .sw button,#z1h .sw button{font:700 11px Inter,system-ui,sans-serif;letter-spacing:.05em;padding:4px 11px;border:0;border-radius:999px;background:transparent;color:#8A94A6;cursor:pointer;min-height:24px;display:inline-flex;align-items:center;gap:6px}" +
    "#z1mode .sw button:hover,#z1h .sw button:hover{color:inherit}" +
    "#z1mode .sw button[aria-pressed=true],#z1h .sw button[aria-pressed=true]{cursor:default;box-shadow:0 1px 4px rgb(0 0 0/.25)}" +
    "#z1mode .sw button[aria-pressed=true]::before,#z1h .sw button[aria-pressed=true]::before{content:'';width:7px;height:7px;border-radius:50%;background:currentColor}" +
    "#z1mode .sw [data-z1mode=demo][aria-pressed=true],#z1h .sw [data-z1mode=demo][aria-pressed=true]{background:#F2B705;color:#1F1600}" +
    "#z1mode .sw [data-z1mode=live][aria-pressed=true],#z1h .sw [data-z1mode=live][aria-pressed=true]{background:#16A34A;color:#fff}" +
    "#z1mode small{font-size:11.5px;color:var(--muted,#5F6B7E);white-space:nowrap}@media (max-width:760px){#z1mode small{display:none}}" +
    "#z1demoCard .pgs{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:4px 14px;margin-top:8px}" +
    "#z1demoCard .pgs h4{grid-column:1/-1;margin:8px 0 0;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted,#5F6B7E)}" +
    "#z1demoCard label{display:flex;gap:8px;align-items:center;font-size:13px;padding:3px 0}#z1demoCard .warn{background:var(--gold-soft,#FFF1E4);border-radius:10px;padding:8px 10px;font-size:12.5px}";
  function switchHtml(demo) {
    return '<span class="sw" role="group" aria-label="Demo or live"><button type="button" data-z1mode="demo" aria-pressed="' + demo + '">DEMO</button><button type="button" data-z1mode="live" aria-pressed="' + !demo + '">LIVE</button></span>';
  }
  function modeCss() { if (!$("z1modeCss")) { var st = document.createElement("style"); st.id = "z1modeCss"; st.textContent = MODE_CSS; document.head.appendChild(st); } }
  function modeSwitch() {
    modeCss();
    var top = document.querySelector("#app .top"); if (!top || $("z1mode")) return;
    var old = top.querySelector(".pill.demo"); if (old) old.hidden = true; // the app's own "Live data" label
    if (!H.demo && !H.demoCfg.on) return;
    var w = document.createElement("span"); w.id = "z1mode";
    w.innerHTML = switchHtml(H.demo) + (H.demo ? "<small>Sample activity. No real data.</small>" : "");
    var clock = $("clock"); if (clock && clock.parentNode === top) clock.after(w); else top.insertBefore(w, top.firstChild);
  }
  document.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest("[data-z1mode]");
    if (b) { ev.preventDefault(); var m = b.getAttribute("data-z1mode"); if ((m === "demo") !== H.demo) H.go(m); return; }
    // "Sign out" in the demo opens the real sign-in instead
    if (H.demo && ev.target.closest && ev.target.closest('[data-z1="signout"]')) { ev.preventDefault(); ev.stopPropagation(); H.go("live"); }
  }, true);

  /* Settings > Demo mode (Super Admins, live only) */
  function isSuper() { var m = window.Z1Auth && window.Z1Auth.me && window.Z1Auth.me(); return !!(m && m.role === "Super Admin"); }
  function demoCard() {
    if (H.demo) return '<div class="card pad" id="z1demoCard"><div class="setrow"><div><b>Demo mode</b><div class="muted small">You are looking at the demo: sample activity, no real data. Click LIVE and sign in as a Super Admin to change what the demo shows.</div></div>' + switchHtml(true) + "</div></div>";
    if (!isSuper()) return "";
    var c = H.demoCfg, pages = H.demoDraft || demoPages(), dirty = !!H.demoDraft, groups = {}, order = [];
    demoCatalog().forEach(function (x) { if (!groups[x.group]) { groups[x.group] = []; order.push(x.group); } groups[x.group].push(x); });
    var boxes = order.map(function (g) {
      return "<h4>" + escH(g) + "</h4>" + groups[g].map(function (x) {
        return '<label><input type="checkbox" data-z1pg="' + escH(x.key) + '"' + (pages.indexOf(x.key) > -1 ? " checked" : "") + (c.on ? "" : " disabled") + ">" + escH(x.label) + "</label>";
      }).join("");
    }).join("");
    return '<div class="card pad" id="z1demoCard" style="display:grid;gap:10px">' +
      '<div class="setrow"><div><b>Demo mode</b><div class="muted small">When on, app.ask-karla.com opens on a demo with sample activity and no real data. Clicking LIVE goes to sign in. When off, everyone goes straight to sign in.</div></div>' +
      '<button class="switch" role="switch" aria-checked="' + c.on + '" aria-label="Demo mode" data-z1demo="on"></button></div>' +
      (H.demoCfgFrom === "error" ? '<div class="warn">People who aren\'t signed in can\'t read these settings yet, so the demo shows every page. Run <b>hosted/supabase-demo.sql</b> once in Supabase to fix it.</div>' : "") +
      '<div><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><div><b>Pages in the demo</b><div class="muted small">Ticked pages show in the demo with sample data. Unticked pages are hidden there. Users and Company profile never show in the demo.</div></div>' +
      '<span class="actions" style="margin:0"><button class="btn sm" type="button" data-z1demo="all"' + (c.on ? "" : " disabled") + '>Tick all</button><button class="btn sm" type="button" data-z1demo="none"' + (c.on ? "" : " disabled") + '>Untick all</button><button class="btn sm" type="button" data-z1mode="demo"' + (c.on ? "" : " disabled") + ">Open the demo</button></span></div>" +
      '<div class="pgs">' + boxes + "</div>" +
      '<div style="display:flex;gap:10px;align-items:center;justify-content:flex-end;flex-wrap:wrap;margin-top:12px">' +
      (dirty ? '<span class="small" style="color:var(--warn,#B45309);font-weight:600">Not saved yet</span><button class="btn sm" type="button" data-z1demo="cancel">Cancel</button>' : '<span class="muted small">' + pages.length + " pages show in the demo</span>") +
      '<button class="btn pri" type="button" data-z1demo="save"' + (dirty && c.on ? "" : " disabled") + ">Save pages</button></div></div></div>";
  }
  function saveDemoCfg(next, msg) {
    var prev = H.demoCfg; H.demoCfg = next; try { window.render(); } catch (e) { /* redraw */ }
    DB.doc("meta/demo").set({ on: next.on, pages: next.pages, updated: new Date().toISOString(), by: H.email }).then(function () {
      cacheCfg(next);
      try { window.toast(msg); } catch (e) { /* toast optional */ }
      var w = $("z1mode"); if (w) w.remove(); modeSwitch();
    }, function (e) { H.demoCfg = prev; try { window.render(); window.toast("Couldn't save: " + ((e && e.message) || "try again")); } catch (x) { /* redraw */ } });
  }
  function settingsCard() {
    var V = window.VIEWS;
    if (!V || typeof V.settings !== "function" || V.settings.__z1demo) return;
    var base = V.settings;
    V.settings = function () {
      var h = base.apply(this, arguments), card = demoCard();
      if (!card) return h;
      var at = h.indexOf('<div class="card');
      return at < 0 ? card + h : h.slice(0, at) + card + h.slice(at);
    };
    V.settings.__z1demo = 1;
  }
  document.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest("[data-z1demo]"); if (!b || H.demo || !isSuper()) return;
    var c = H.demoCfg, a = b.getAttribute("data-z1demo");
    if (a === "on") saveDemoCfg({ on: !c.on, pages: c.pages }, c.on ? "Demo mode is off. Visitors go straight to sign in." : "Demo mode is on.");
    if (a === "all") draft(demoCatalog().map(function (x) { return x.key; }));
    if (a === "none") draft([]);
    if (a === "cancel") { H.demoDraft = null; redraw(); }
    if (a === "save" && H.demoDraft) { var pg = H.demoDraft, n = pg.length; H.demoDraft = null; saveDemoCfg({ on: c.on, pages: pg }, "Saved. " + n + " page" + (n === 1 ? "" : "s") + " show in the demo."); }
  });
  document.addEventListener("change", function (ev) {
    var b = ev.target.closest && ev.target.closest("[data-z1pg]"); if (!b || H.demo || !isSuper()) return;
    var k = b.getAttribute("data-z1pg"), pages = (H.demoDraft || demoPages()).filter(function (x) { return x !== k; });
    if (b.checked) pages.push(k);
    draft(pages);
  });
  /* ticks are a draft until Save pages (Paolo, 2026-11-27: "Add save button") */
  function redraw() { try { window.render(); } catch (e) { /* redraw */ } }
  function draft(pages) {
    var saved = demoPages().slice().sort().join(), now = pages.slice().sort().join();
    H.demoDraft = saved === now ? null : pages; redraw();
  }

  /* scripts are changed only in the demo: the sample clients, proposals and leads that are already in the app's code
     stay in, and the "remove dummy data" clean-up is skipped (Paolo's live data stays sample-free) */
  var DEMO_PATCHES = [
    [/LEADS\.length=0;PROPOSALS\.length=0;CLIENTS\.length=0;/, ""],
    [/\nSCRAPE=\{goal:350,daily:\[0,0,0[^\n]*/, "\n"],
    [/\nSOCIALS=\{plats:\[\],[^\n]*/, "\n"],
    [/var d=S\.data;if\(!d\|\|d\.noDummy\)return;/, "return;"],
    [/function vSocials\(\)\{return ndEmpty\(/, "function vSocialsNd(){return ndEmpty("],
    [/function vScraped\(\)\{return ndEmpty\(/, "function vScrapedNd(){return ndEmpty("],
  ];
  /* Paolo is left out of the demo (Paolo, 2026-11-27: "Remove Paolo when in DEMO Mode ... Just remove"):
     his entry in the people lists and the 3D office goes, and lines that name him drop the name or say "the Admin".
     Used on the app's scripts and on the 3D office page, in the demo only. */
  var NO_PAOLO = [
    [/,\n \{id:"paolo",n:"Paolo",[^\n]*/, ""],      // Agents page: Owners list and org chart
    [/\n  \{id:"paolo",n:"Paolo",[^\n]*/, ""],      // 3D office: people on Floor 3
    [/,paolo:"Runs the app[^"]*"/, ""],
    [/Hi Paolo! /g, "Hi! "], [/Hi Paolo, /g, "Hi, "], [/Good morning, Paolo!/g, "Good morning!"], [/, Paolo\./g, "."],
    [/Paolo or Karla/g, "Karla"], [/"Paolo, one for your OK"/g, '"One for your OK"'], [/this one's from Paolo\./g, "this one's from you."],
    [/Paolo's explainers/g, "our explainers"], [/runs on Paolo's PC/g, "runs on the office PC"],
    [/me\?"Paolo":/g, 'me?"You":'], [/<small>Paolo · host<\/small>/g, "<small>Host</small>"], [/=== "me" \? "Paolo"/g, '=== "me" ? "You"'],
    [/\bPaolo's\b/g, "the Admin's"], [/\bPaolo\b/g, "the Admin"],
  ];
  function noPaolo(txt) { NO_PAOLO.forEach(function (p) { txt = txt.replace(p[0], p[1]); }); return txt; }

  /* LIVE shows real data only (Paolo, 2026-11-27: "This is a sample data. Why is it still in the live dashboard?").
     The 3D office page carries its own sample approvals, inbox, task lines and scores, and the app has a few sample
     sentences. In LIVE they are swapped out before the scripts run; the demo keeps them. */
  var LIVE_PATCHES = [
    [/ Nico found 212 new SMEs, Maya finished the Northpoint proposal, Gia submitted 6 new hires, and Rina solved 4 member requests\./, ""],
    [/<p><b>At risk:<\/b> Seaside Family Clinic[^<]*<\/p><p><b>Tomorrow:<\/b> Northpoint walkthrough[^<]*<\/p>/, ""],
    [/so those numbers below stay samples until they come in through Billing &amp; SOA\./, "so those numbers below stay at zero until they come in through Billing &amp; SOA."],
  ];
  var OFFICE_LIVE_PATCHES = [
    // sample approvals ("Northpoint Logistics: 3-tier HMO proposal" and three more): real ones come from the app
    [/"ap": \[\{[^\]]*\]/, '"ap": []'],
    // sample "now" lines and KPI counts on every agent: the app sends the real ones
    [/"now": "[^"]*"/g, '"now": "Ready for work"'],
    [/"kc": \d+/g, '"kc": 0'],
    [/done:Math\.floor\(rnd\(3,11\)\),kc:e\.kc,/, "done:0,kc:0,"],
    // the inbox tray held three sample items and pretend finished work; LIVE starts it empty
    [/if\(!S\.inbox\.length\)S\.inbox=\[[^\]]*\];/, "S.inbox=[];S.apDone={};"],
    // agents keep walking and working, but don't pretend to finish work, score it or drop it in the tray
    [/const title=a\.task\.t;a\.done\+\+;a\.kc\+\+;log\(a,"Finished: "\+title\);/, "a.task.p=0;setPlan(a,seatSteps(a).concat([{t:\"work\",dur:rnd(10,18)}]));return;"],
    // small talk that named sample clients
    [/"Who's on the Northpoint file\?"/, '"Anything you need from me?"'],
    [/\["Quick question on the Northpoint file\?","Sure, sending it now\."\]/, '["Quick question on this one?","Sure, go ahead."]'],
    [/\["The client said yes!","Nice work!"\]/, '["Coffee later?","Sure!"]'],
    [/\["Which plan fits a 25-person clinic\?","Plus, by a mile\."\]/, '["Got a minute?","Give me five."]'],
    [/e\.g\. Get Owen started on the Seaside renewal/, "e.g. Ask Owen which renewals are due this month"],
  ];
  function officeLive() {
    var el = document.getElementById("officeSrc"); if (!el) return;
    var txt = el.textContent;
    OFFICE_LIVE_PATCHES.forEach(function (p) { txt = txt.replace(p[0], p[1]); });
    el.textContent = txt;
  }
  H.LIVE_PATCHES = LIVE_PATCHES; H.OFFICE_LIVE_PATCHES = OFFICE_LIVE_PATCHES;

  function startDemo() {
    stepDone();
    H.demo = true; H.email = DEMO_EMAIL; H.provider = "demo";
    try { if (H.sb.auth.stopAutoRefresh) H.sb.auth.stopAutoRefresh(); } catch (e) { /* not needed in the demo */ }
    patchWin(window); hookFrames(); seedDemo();
    H.ready = true; (H.waiting || []).forEach(function (f) { f(); }); H.waiting = [];
    hideScreen();
    runApp(DEMO_PATCHES.concat(NO_PAOLO));
    // the visitor is a staff account limited to the pages chosen in Settings > Demo mode
    MEMDB.set("z1users/" + DEMO_EMAIL.replace(/[^a-z0-9]/g, "_"), { email: DEMO_EMAIL, name: "Demo visitor", title: "Sample account", phone: "", photo: "", role: "Staff", status: "active",
      pages: demoPages(), mustChange: false, created: dOff(0), lastLogin: dOff(0) });
    fillDemo(); modeSwitch(); settingsCard();
    document.title = "Demo · " + (document.title || "Zero1Office");
  }

  /* ---------- start the app once signed in ---------- */
  function runApp(patches) {
    // The app's own start-up saves before the add-ons run, and its load() keeps only the data it knows, so add-on
    // data (Applicants, Renewals, Licenses, HR...) would be lost. addon.js restores it from this copy taken first.
    window.Z1_SAVED = {};
    try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (/^zero1office-mock:/.test(k)) window.Z1_SAVED[k] = localStorage.getItem(k); } } catch (e) { /* nothing saved yet */ }
    var list = Array.prototype.slice.call(document.querySelectorAll('script[type="text/z1-app"]'));
    list.forEach(function (old) {
      var s = document.createElement("script"), txt = old.textContent;
      (patches || []).forEach(function (p) { txt = txt.replace(p[0], p[1]); });
      s.textContent = txt; old.replaceWith(s);
    });
    ["DOMContentLoaded", "load"].forEach(function (n) { (n === "load" ? window : document).dispatchEvent(new Event(n)); });
  }
  /* what the opening screen is waiting on; after 15 s offer a way out instead of spinning forever */
  var stepName = "", stepTimer = null;
  function step(name, sub) {
    stepName = name;
    screen("<div><h2>Opening…</h2><p>" + escH(name) + "…" + (sub ? "<br>" + escH(sub) : "") + "</p></div>");
    clearTimeout(stepTimer);
    stepTimer = setTimeout(stuck, 15000);
  }
  function stepDone() { clearTimeout(stepTimer); stepTimer = null; }
  function stuck() {
    screen('<div><h2>This is taking too long</h2><p>Stuck at: ' + escH(stepName) + '. Check your internet, then try again. If it keeps happening, sign in again.</p>' +
      '<p style="font:11px/1.4 ui-monospace,Consolas,monospace;white-space:pre-wrap;word-break:break-all;max-height:180px;overflow:auto;background:rgb(127 127 127/.1);padding:8px;border-radius:8px">' +
      escH("Details for Claude:\n" + navigator.userAgent + "\nlocks:" + !!navigator.locks + " sw:" + ("serviceWorker" in navigator) + " online:" + navigator.onLine + "\n" + DIAG.join("\n")) + '</p></div>' +
      '<button class="pri" type="button" id="z1hRetry">Try again</button><button type="button" id="z1hReset">Sign in again</button>');
    $("z1hRetry").onclick = function () { location.reload(); };
    $("z1hReset").onclick = function () {
      for (var i = localStorage.length - 1; i >= 0; i--) { var k = localStorage.key(i); if (/^sb-/.test(k) || k === "zero1office-auth:v1") nativeRemove.call(localStorage, k); }
      location.reload();
    };
  }
  var started = false;
  function start(session) {
    if (started || !session) return; started = true;
    var email = String(session.user.email || "").toLowerCase();
    H.email = email; H.provider = (session.user.app_metadata && session.user.app_metadata.provider) || "email";
    step("Loading your account", "Signed in as " + email);
    if (!/@ask-karla\.com$/.test(email)) { notMember("Only @ask-karla.com accounts can open Zero1Office."); return; }
    fetchDoc("z1users/" + email.replace(/[^a-z0-9]/g, "_")).then(function (rec) {
      if (!rec) { notMember("Your account isn't set up yet. Ask Paolo or Karla to add you in Settings > Users."); return; }
      if (rec.data && rec.data.status === "suspended") { notMember("This account is paused. Ask Paolo or Karla."); return; }
      step("Loading shared data", "Signed in as " + email);
      return Promise.all([worker(), loadShared()]).then(function () {
        stepDone();
        nativeSet.call(localStorage, "zero1office-auth:v1", JSON.stringify({ email: email }));
        H.ready = true; (H.waiting || []).forEach(function (f) { f(); }); H.waiting = [];
        listen(); hideScreen(); officeLive(); runApp(LIVE_PATCHES); modeSwitch(); settingsCard();
        fetchDoc("meta/demo").then(function (row) {
          if (!row) return;
          H.demoCfg = normCfg(row.data); cacheCfg(H.demoCfg); var w = $("z1mode"); if (w) w.remove(); modeSwitch();
          try { if (window.S && S.view === "settings") window.render(); } catch (e) { /* redraw */ }
        }, function () { /* keep what boot read */ });
        H.mainKey = (function () { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (/^zero1office-mock:/.test(k)) return k; } return "zero1office-mock:v3"; })();
      });
    }).catch(function (e) { started = false; stepDone(); screen('<div><h2>Couldn\'t open Zero1Office</h2><p>' + escH((e && e.message) || "Check your connection and try again.") + '</p></div><button class="pri" type="button" onclick="location.reload()">Try again</button>'); });
  }
  function notMember(msg) {
    stepDone();
    screen('<div><h2>No access</h2><p>' + escH(msg) + '</p></div><button type="button" id="z1hOut">Sign out</button>');
    $("z1hOut").onclick = function () { H.sb.auth.signOut().then(function () { location.reload(); }); };
  }

  /* ---------- Firecrawl for Leads > Find businesses, through the z1-firecrawl server function ---------- */
  // Same answer shape as claude.ai's connector call ({payload}), so the finder needs no other change.
  H.firecrawl = function (tool, input) {
    if (H.demo) return Promise.reject({ message: "Search isn't available in the demo. Click LIVE and sign in." });
    return H.sb.functions.invoke("z1-firecrawl", { body: { tool: tool, input: input } }).then(function (r) {
      if (r.error) return (r.error.context && r.error.context.json ? r.error.context.json() : Promise.resolve({})).then(function (b) { throw { message: (b && b.error) || "The search failed. Try again." }; }, function () { throw { message: "The search failed. Try again." }; });
      return { payload: r.data };
    });
  };

  /* ---------- Outlook drafts with files attached, through the z1-outlook server function (Paolo, 2026-12-01) ----------
     Proposal generator: make the draft in karla@ask-karla.com, then add each file one at a time (files over 3 MB go up
     in parts through an Outlook upload session). Drafts only: nothing is ever sent from here. */
  function olCall(body) {
    if (H.demo) return Promise.reject({ message: "Outlook drafts aren't available in the demo. Click LIVE and sign in." });
    return H.sb.functions.invoke("z1-outlook", { body: body }).then(function (r) {
      if (r.error) return (r.error.context && r.error.context.json ? r.error.context.json() : Promise.resolve({})).then(function (b) { throw { status: r.error.context && r.error.context.status, message: (b && b.error) || "Outlook didn't answer." }; }, function () { throw { status: r.error.context && r.error.context.status, message: "Outlook didn't answer. Is z1-outlook deployed?" }; });
      return r.data;
    });
  }
  function blobB64(blob) {
    return new Promise(function (ok, no) { var fr = new FileReader(); fr.onload = function () { var u = String(fr.result); ok(u.slice(u.indexOf(",") + 1)); }; fr.onerror = no; fr.readAsDataURL(blob); });
  }
  var OL_SMALL = 3 * 1024 * 1024, OL_PART = 3 * 1024 * 1024; // a part under Outlook's 4 MB limit, a multiple of 3 for base64
  H.outlook = {
    create: function (m) { return olCall({ action: "create", to: m.to, cc: m.cc || "", subject: m.subject, html: m.html }); },
    attach: function (id, f) { // f: {name, type, blob, inline, cid}
      var type = f.type || (f.blob && f.blob.type) || "application/octet-stream";
      if (f.blob.size <= OL_SMALL) return blobB64(f.blob).then(function (c) { return olCall({ action: "attach", id: id, name: f.name, type: type, b64: c, inline: !!f.inline, cid: f.cid || "" }); });
      return olCall({ action: "upload", id: id, name: f.name, type: type, size: f.blob.size }).then(function (s) {
        var chain = Promise.resolve();
        for (var at = 0; at < f.blob.size; at += OL_PART) (function (a) {
          chain = chain.then(function () { return blobB64(f.blob.slice(a, a + OL_PART)); }).then(function (c) { return olCall({ action: "chunk", uploadUrl: s.uploadUrl, start: a, size: f.blob.size, b64: c }); });
        })(at);
        return chain;
      });
    },
  };

  /* ---------- admin actions for Settings > Users ---------- */
  H.admin = function (action, email) {
    if (H.demo) return Promise.reject(new Error("Not available in the demo. Click LIVE and sign in."));
    return H.sb.functions.invoke("z1-admin", { body: { action: action, email: email } }).then(function (r) {
      if (r.error) return (r.error.context && r.error.context.json ? r.error.context.json() : Promise.resolve({})).then(function (b) { throw new Error((b && b.error) || r.error.message || "That didn't work."); });
      return r.data;
    });
  };
  H.changePassword = function (oldPw, newPw) {
    if (H.demo) return Promise.reject(new Error("Not available in the demo. Click LIVE and sign in."));
    var p = H.provider === "azure" ? Promise.resolve({}) : H.sb.auth.signInWithPassword({ email: H.email, password: oldPw });
    return p.then(function (r) {
      if (r.error) throw new Error("Your current password is wrong.");
      return H.sb.auth.updateUser({ password: newPw });
    }).then(function (r) { if (r.error) throw new Error(r.error.message); });
  };

  var booted = false;
  function boot() {
    // runApp() replays DOMContentLoaded for the app's scripts; without this guard that replay started a second
    // sign-in check on top of the running app, which then showed "This is taking too long"
    if (booted) return; booted = true;
    if (!CFG.url || !CFG.anonKey || !window.supabase) { screen("<div><h2>Setup needed</h2><p>config.js is missing the Supabase Project URL and anon key.</p></div>"); return; }
    // lock: run auth steps directly instead of through the browser's cross-tab lock, which can stay held by a stuck tab
    H.sb = window.supabase.createClient(CFG.url, CFG.anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce",
      debug: function () { diag(Array.prototype.slice.call(arguments).map(function (a) { return typeof a === "string" ? a : (a && a.message) || ""; }).join(" ")); },
      lock: function (name, timeout, fn) { return fn(); } } });
    diag("supabase " + (window.supabase && window.supabase.SupabaseClient ? "loaded" : "?") + ", " + location.href.replace(/[?#].*/, ""));
    step("Checking your sign-in");
    var mode = getMode();
    Promise.all([H.sb.auth.getSession().catch(function (e) { return { data: { session: null }, error: e }; }), loadDemoCfg()]).then(function (x) {
      // signed in but the public read (supabase-demo.sql) isn't set up: read the settings as a member instead
      if (H.demoCfgFrom === "error" && x[0].data.session) return fetchDoc("meta/demo").then(function (row) { if (row) { H.demoCfg = normCfg(row.data); cacheCfg(H.demoCfg); } }, function () { /* keep defaults */ }).then(function () { return x; });
      return x;
    }).then(function (x) {
      var r = x[0], err = /error_description=([^&]+)/.exec(location.hash + "&" + location.search);
      if (started) { stepDone(); return; }
      // DEMO for visitors (and anyone who picked it); LIVE for people already signed in or who clicked LIVE
      if (H.demoCfg.on && !err && (mode === "demo" || (mode !== "live" && !r.data.session))) { startDemo(); return; }
      if (r.data.session) start(r.data.session);
      else loginScreen(err ? decodeURIComponent(err[1].replace(/\+/g, " ")) : "");
    });
    // supabase-js runs this callback while holding its auth lock; calling the client inside it hangs every tab,
    // so act on the event only after the callback has returned
    H.sb.auth.onAuthStateChange(function (ev, session) { setTimeout(function () { if (H.demo) return; if (ev === "SIGNED_IN" && session) start(session); if (ev === "SIGNED_OUT" && started) location.reload(); }, 0); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
