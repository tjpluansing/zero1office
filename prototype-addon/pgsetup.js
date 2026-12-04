/* zero1office add-on: Proposal setup (Paolo, 2026-12-03: "I want to have a way to create, edit delete in the proposal
   generator so I don't need to use claude to manage the proposal generator. Email template, attachments, forms etc.")
   Clients & HMO > Proposal setup (a tab next to Proposal generator). Super Admins add, change and delete:
   - companies and plan types (built-in ones are hidden, not erased, and can be restored)
   - form fields added to any product's form, or a product's own form instead of the general one
   - plan options (the SME Starter/MPlus choices, or new ones for any product)
   - the email template (subject and body with {{placeholders}}), for the product or one plan option
   - the files attached, in order: from Settings > Files, the app's own files, or uploaded here
   - Karla's email signature, shared by every template
   - rates: the MyMaxicare Individual/Family tables, and a rate table of its own for SME, Corporate or any plan type
   - accredited providers: upload Maxicare's newer Excel lists, or add, change and remove single hospitals, Primary Care
     Clinics, clinics, dental clinics and doctors (db doc meta/pgprov, see propgen.js)
   Everything is saved in the shared db doc meta/pgcfg (Supabase on app.ask-karla.com), so it reaches everyone at once.
   Needs propgen.js (window.Z1PG) and files.js (window.Z1Files). Loads right after propgen.js. */
(function () {
  "use strict";
  if (!window.Z1PG || typeof VIEWS === "undefined") return;
  var PG = window.Z1PG;
  function e(s) { return esc(s == null ? "" : String(s)); }
  function say(m) { try { toast(m); } catch (err) { /* optional */ } }
  function clone(x) { return JSON.parse(JSON.stringify(x == null ? null : x)); }
  function me() { try { return window.Z1Auth && window.Z1Auth.me && window.Z1Auth.me(); } catch (err) { return null; } }
  function canEdit() { var m = me(); return !window.Z1Auth || (!!m && m.role === "Super Admin"); }
  function myName() { var m = me(); return (m && (m.name || m.email)) || "Owner"; }
  function uid() { return Math.random().toString(36).slice(2, 8); }
  function today() { var d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
  var TYPES = [["text", "Short text"], ["textarea", "Long text"], ["number", "Number"], ["date", "Date"], ["email", "Email"], ["tel", "Phone"], ["select", "Pick from a list"], ["location", "Location (region, province, city)"]];
  var TABS = [["form", "Form"], ["opts", "Plan options"], ["email", "Email template"], ["files", "Attachments"]];

  var P = { sec: "plans", co: "", type: "", tab: "email", opt: "", d: null, dkey: "", dirty: false, newCo: "", newCoTypes: [], newCoMore: "", newType: "", newTypeCo: "", ren: null, confirm: "", err: "", busy: false, sig: null, sigEdit: false, preview: false, add: "" };

  /* ---------- reading the setup ---------- */
  function cfg() { return PG.cfg() || {}; }
  function key(co, type, opt) { return co + "|" + type + (opt ? "|" + opt : ""); }
  function prod(co, type, opt) { var c = cfg(); return (c.prod && c.prod[key(co, type, opt)]) || {}; }
  function hidden() { return cfg().hidden || []; }
  function builtinCo(co) { return PG.builtin.some(function (c) { return c[0] === co; }); }
  function builtinType(co, t) { return PG.builtin.some(function (c) { return c[0] === co && c[1].indexOf(t) > -1; }); }
  function optsOf() { return P.co && P.type ? PG.opts(P.co, P.type) : []; }

  // The working copy of the open tab. It is rebuilt when the product, tab or option changes, or after a save.
  function draftKey() { return [P.co, P.type, P.tab, P.opt].join("|"); }
  function loadDraft(force) {
    if (!P.co || !P.type) { P.d = null; return; }
    var k = draftKey(); if (!force && P.dkey === k && P.d) return;
    P.dkey = k; P.dirty = false; P.err = ""; P.preview = false; P.add = "";
    var pc = prod(P.co, P.type);
    if (P.tab === "rates" && !mxRates()) {
      var mr = prod(P.co, P.type, P.opt).rtable, ur = P.opt ? pc.rtable : null, rt = mr || ur;
      P.d = rt ? { title: rt.title || "", corner: rt.corner || "", cols: clone(rt.cols), rows: clone(rt.rows), note: rt.note || "", from: mr ? "custom" : "product" }
        : { title: P.co + " " + P.type + " rates", corner: "Age", cols: ["Plan 1", "Plan 2"], rows: [{ label: "18 – 35 yrs", vals: ["", ""] }, { label: "36 – 50 yrs", vals: ["", ""] }], note: "Rates per member per year, inclusive of VAT.", from: "none" };
      return;
    }
    if (P.tab === "rates") { var R = PG.rates(); P.d = { table: "individual", individual: clone(R.individual), family: clone(R.family), plans: clone(R.plans), qpct: R.qpct, custom: !!cfg().rates }; return; }
    if (P.tab === "form") P.d = { fields: clone(pc.form || []), own: !!pc.own };
    else if (P.tab === "opts") P.d = { opts: clone(pc.opts || []), hide: clone(pc.hideOpts || []) };
    else if (P.tab === "email") {
      var mine = prod(P.co, P.type, P.opt).tpl, up = P.opt ? pc.tpl : null, t = mine || up || PG.builtinTpl(P.co, P.type, P.opt);
      P.d = { subject: t.subject || "", body: t.body || "", from: mine ? "custom" : up ? "product" : "builtin" };
    } else {
      var mf = prod(P.co, P.type, P.opt).files, uf = P.opt ? pc.files : null, items = mf || uf || PG.builtinFiles(P.co, P.type, P.opt);
      P.d = { items: clone(items), from: mf ? "custom" : uf ? "product" : "builtin" };
    }
  }

  /* ---------- saving ---------- */
  function save(mutate, msg) {
    if (!canEdit()) { say("Only Super Admins can change the proposal setup"); return Promise.resolve(false); }
    P.busy = true; rer();
    return PG.update(function (next) {
      mutate(next);
      Object.keys(next.prod).forEach(function (k) { var o = next.prod[k]; Object.keys(o).forEach(function (f) { if (o[f] == null) delete o[f]; }); if (!Object.keys(o).length) delete next.prod[k]; });
      next.at = new Date().toISOString(); next.by = myName();
    }).then(function () { P.busy = false; P.dirty = false; P.dkey = ""; say(msg || "Saved for everyone"); rer(); return true; },
      function (err) { P.busy = false; P.err = "Not saved: " + (err && err.message || "check your connection and try again") + "."; rer(); return false; });
  }
  function setProd(next, opt, field, val) { var k = key(P.co, P.type, opt); if (!next.prod[k]) next.prod[k] = {}; next.prod[k][field] = val; }

  /* ---------- companies and plan types ---------- */
  function willAdd() { var t = P.newCoTypes.concat(moreTypes()); return t.length ? "Will add: " + e(t.join(", ")) + "." : "Pick or type its products, or add them later under the company."; }
  function moreTypes() { return String(P.newCoMore || "").split(/[,;\n]/).map(function (t) { return t.trim().replace(/\s+/g, " ").slice(0, 40); }).filter(Boolean); }
  function addCompany(name) {
    name = String(name || "").trim().replace(/\s+/g, " ").slice(0, 40); if (!name) { P.err = "Type the company name first."; return rer(); }
    var all = PG.all(), hit = all.filter(function (c) { return c[0].toLowerCase() === name.toLowerCase(); })[0];
    if (hit && hidden().indexOf(hit[0]) < 0) { P.err = hit[0] + " is already in the list. Add products under it there."; return rer(); }
    var types = [], co = hit ? hit[0] : name;
    P.newCoTypes.concat(moreTypes()).forEach(function (t) { if (!types.some(function (x) { return x.toLowerCase() === t.toLowerCase(); })) types.push(t); });
    var have = hit ? hit[1] : [];
    save(function (n) {
      if (hit) n.hidden = n.hidden.filter(function (h) { return h !== co; });
      var x = n.extra.filter(function (y) { return y.co === co; })[0]; if (!x) { x = { co: co, types: [] }; if (!hit || types.length) n.extra.push(x); }
      types.forEach(function (t) {
        var old = have.filter(function (h) { return h.toLowerCase() === t.toLowerCase(); })[0];
        if (old) n.hidden = n.hidden.filter(function (h) { return h !== co + "|" + old; });
        else if (!x.types.some(function (y) { return y.toLowerCase() === t.toLowerCase(); })) x.types.push(t);
      });
      if (hit && !x.types.length) n.extra = n.extra.filter(function (y) { return y !== x; });
    }, (hit ? co + " is back" : co + " added") + (types.length ? " with " + types.join(", ") + "." : ". Now add its products.")).then(function (ok) {
      if (ok) { P.newCo = ""; P.newCoTypes = []; P.newCoMore = ""; P.co = co; P.type = types[0] ? (have.filter(function (h) { return h.toLowerCase() === types[0].toLowerCase(); })[0] || types[0]) : ""; P.dkey = ""; rer(); }
    });
  }
  function addType(co, name) {
    name = String(name || "").trim().replace(/\s+/g, " ").slice(0, 40); if (!name) { P.err = "Type the product name first."; return rer(); }
    var c = PG.all().filter(function (x) { return x[0] === co; })[0], hit = c && c[1].filter(function (t) { return t.toLowerCase() === name.toLowerCase(); })[0];
    if (hit && hidden().indexOf(co + "|" + hit) < 0) { P.err = co + " already has " + hit + "."; return rer(); }
    save(function (n) {
      if (hit) { n.hidden = n.hidden.filter(function (h) { return h !== co + "|" + hit; }); return; }
      var x = n.extra.filter(function (y) { return y.co === co; })[0]; if (!x) { x = { co: co, types: [] }; n.extra.push(x); }
      x.types.push(name);
    }, (hit || name) + " added to " + co).then(function (ok) { if (ok) { P.newType = ""; P.type = hit || name; P.dkey = ""; rer(); } });
  }
  function delCompany(co) {
    save(function (n) {
      if (builtinCo(co)) { if (n.hidden.indexOf(co) < 0) n.hidden.push(co); return; }
      n.extra = n.extra.filter(function (x) { return x.co !== co; });
      Object.keys(n.prod).forEach(function (k) { if (k.indexOf(co + "|") === 0) delete n.prod[k]; });
    }, builtinCo(co) ? co + " is hidden from the generator. Restore it any time below." : co + " deleted").then(function () { P.confirm = ""; if (P.co === co) { P.co = ""; P.type = ""; } rer(); });
  }
  function renameRow(kind, co, t, label) {
    return '<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap"><input class="inp" style="flex:1;min-width:160px" data-pgsn="ren" aria-label="' + label + '" value="' + e(P.ren.v) + '" maxlength="40"' + dis() + '>' +
      '<button class="btn sm pri" data-pgs="rensave"' + dis() + ">Save</button><button class=\"btn sm\" data-pgs=\"rencancel\">Cancel</button></div>";
  }
  // Rename an added company or product. Its form, plan options, email template, files and rate table move with it.
  function rename() {
    var r = P.ren; if (!r) return;
    var nv = String(r.v || "").trim().replace(/\s+/g, " ").slice(0, 40), isCo = r.k.indexOf("co:") === 0;
    var co = isCo ? r.k.slice(3) : r.k.slice(3).split("|")[0], t = isCo ? "" : r.k.slice(3 + co.length + 1);
    if (!nv) { P.err = "Type the new name first."; return rer(); }
    if (nv === (isCo ? co : t)) { P.ren = null; return rer(); }
    var all = PG.all();
    if (isCo ? all.some(function (c) { return c[0].toLowerCase() === nv.toLowerCase() && c[0] !== co; }) : all.some(function (c) { return c[0] === co && c[1].some(function (x) { return x !== t && x.toLowerCase() === nv.toLowerCase(); }); })) { P.err = (isCo ? "There's already a company called " : co + " already has ") + nv + "."; return rer(); }
    var from = isCo ? co + "|" : co + "|" + t, to = isCo ? nv + "|" : co + "|" + nv;
    var moveKey = function (k) { return isCo ? (k.indexOf(from) === 0 ? to + k.slice(from.length) : k) : (k === from ? to : k.indexOf(from + "|") === 0 ? to + k.slice(from.length) : k); };
    save(function (n) {
      n.extra.forEach(function (x) {
        if (isCo && x.co === co) x.co = nv;
        if (!isCo && x.co === co) x.types = x.types.map(function (y) { return y === t ? nv : y; });
      });
      var np = {}; Object.keys(n.prod).forEach(function (k) { np[moveKey(k)] = n.prod[k]; }); n.prod = np;
      n.hidden = n.hidden.map(function (h) { return isCo && h === co ? nv : moveKey(h); });
    }, (isCo ? co : co + " " + t) + " is now " + (isCo ? nv : co + " " + nv) + ". Its settings moved with it.").then(function (ok) {
      if (!ok) return;
      if (isCo && P.co === co) P.co = nv; if (!isCo && P.co === co && P.type === t) P.type = nv;
      P.ren = null; P.dkey = ""; rer();
    });
  }
  function delType(co, t) {
    save(function (n) {
      if (builtinType(co, t)) { if (n.hidden.indexOf(co + "|" + t) < 0) n.hidden.push(co + "|" + t); return; }
      n.extra.forEach(function (x) { if (x.co === co) x.types = x.types.filter(function (y) { return y !== t; }); });
      Object.keys(n.prod).forEach(function (k) { if (k === co + "|" + t || k.indexOf(co + "|" + t + "|") === 0) delete n.prod[k]; });
    }, builtinType(co, t) ? co + " " + t + " is hidden. Restore it any time." : co + " " + t + " deleted").then(function () { P.confirm = ""; if (P.co === co && P.type === t) P.type = ""; rer(); });
  }
  function restore(h) { save(function (n) { n.hidden = n.hidden.filter(function (x) { return x !== h; }); }, h.replace("|", " ") + " restored"); }

  /* ---------- view ---------- */
  function dis() { return canEdit() && !P.busy ? "" : " disabled"; }
  function vSetup() {
    var h = '<div class="ph"><div><h2>Proposal setup</h2><p>Everything the Proposal generator uses: companies and plan types, form questions, plan options, email templates, attachments and the signature. Changes save for everyone and show in the generator right away.</p></div><button class="btn sm" data-go="propgen">Open the generator</button></div>';
    if (!canEdit()) h += '<div class="z1-box" role="status"><p class="small" style="margin:0">You can look around, but only Super Admins (Karla or Paolo) can change the proposal setup.</p></div>';
    if (!window.claude || !window.claude.use) h += '<div class="z1-box" role="status"><p class="small" style="margin:0">Saving needs the app\'s shared storage, which isn\'t available on this copy of the page.</p></div>';
    var c = cfg(); if (c.at) h += '<p class="muted small" style="margin:0 0 10px">Last change ' + e(new Date(c.at).toLocaleString("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })) + (c.by ? " by " + e(c.by) : "") + ".</p>";
    h += '<div class="chips" role="tablist" aria-label="Proposal setup" style="margin-bottom:12px">' + [["plans", "Plans, forms, emails and files"], ["prov", "Accredited providers"]].map(function (t) {
      return '<button class="chip" role="tab" data-pgs="sec" data-v="' + t[0] + '" aria-selected="' + (P.sec === t[0]) + '" aria-pressed="' + (P.sec === t[0]) + '">' + t[1] + "</button>"; }).join("") + "</div>";
    if (P.sec === "prov") return h + provView();
    h += '<div style="display:grid;grid-template-columns:minmax(240px,320px) minmax(0,1fr);gap:14px;align-items:start" class="pgs-grid">' + listCard() + '<div class="stack">' + (P.co && P.type ? editor() : pickHint()) + sigCard() + "</div></div>";
    return h;
  }
  function pickHint() {
    return '<div class="card pad stack"><h3>Pick a product</h3><p class="muted" style="margin:0">Choose a company\'s product (plan type) on the left to change its form, plan options, email template and attachments. Add a company with its products, or a product under a company, there too.</p></div>';
  }
  function listCard() {
    var h = '<div class="card pad stack"><h3>Companies and products</h3>', hid = hidden();
    PG.all().forEach(function (c) {
      var co = c[0], off = hid.indexOf(co) > -1;
      if (off) return;
      // Each company and product has Edit (rename) and Delete (Paolo, 2026-12-03: "Add edit delete company and product for
      // easier management"). Built-in ones keep their names (their rates, forms and PDF go by the name) and are hidden, not erased.
      var bco = builtinCo(co), cdel = bco ? "Hide" : "Delete";
      h += '<div class="z1-box" style="margin:0">';
      if (P.ren && P.ren.k === "co:" + co) h += renameRow("co", co, "", "Company name");
      else h += '<div style="display:flex;align-items:center;gap:6px;justify-content:space-between;flex-wrap:wrap"><span><b>' + e(co) + "</b>" + (bco ? ' <span class="muted small" title="Built-in companies and products keep their names, because their rates, forms and PDF go by the name. You can hide them.">built in</span>' : "") + "</span>" +
        (P.confirm === "co:" + co ? '<span class="actions" style="margin:0"><span class="small">' + (bco ? "Hide " + e(co) + " and its products?" : "Delete " + e(co) + ", its products and their settings?") + '</span><button class="btn sm" data-pgs="delco" data-v="' + e(co) + '"' + dis() + ">" + (bco ? "Yes, hide it" : "Yes, delete") + '</button><button class="btn sm" data-pgs="noconfirm">Keep</button></span>'
          : '<span class="actions" style="margin:0">' + (bco ? "" : '<button class="btn sm" data-pgs="renco" data-v="' + e(co) + '" aria-label="Edit ' + e(co) + '"' + dis() + ">Edit</button>") +
            '<button class="btn sm" data-pgs="ask" data-v="co:' + e(co) + '" title="' + cdel + " " + e(co) + '" aria-label="' + cdel + " " + e(co) + '"' + dis() + ">" + cdel + "</button></span>") + "</div>";
      var types = c[1].filter(function (t) { return hid.indexOf(co + "|" + t) < 0; });
      h += '<div role="list" aria-label="' + e(co) + ' products" style="display:flex;flex-direction:column;gap:4px;margin-top:6px">' + types.map(function (t) {
        var on = P.co === co && P.type === t, ck = "ty:" + co + "|" + t, bt = builtinType(co, t), tdel = bt ? "Hide" : "Delete";
        if (P.ren && P.ren.k === ck) return '<div role="listitem">' + renameRow("ty", co, t, "Product name") + "</div>";
        return '<div role="listitem" style="display:flex;align-items:center;gap:6px;justify-content:space-between;flex-wrap:wrap"><button class="chip" data-pgs="pick" data-co="' + e(co) + '" data-v="' + e(t) + '" aria-pressed="' + on + '" title="Change its form, options, email and files">' + e(t) + "</button>" +
          (P.confirm === ck ? '<span class="actions" style="margin:0"><span class="small">' + tdel + " " + e(t) + '?</span><button class="btn sm" data-pgs="deltype" data-co="' + e(co) + '" data-v="' + e(t) + '"' + dis() + ">Yes, " + tdel.toLowerCase() + '</button><button class="btn sm" data-pgs="noconfirm">No</button></span>'
            : '<span class="actions" style="margin:0;flex-wrap:nowrap">' + (bt ? "" : '<button class="btn sm" data-pgs="rentype" data-co="' + e(co) + '" data-v="' + e(t) + '" aria-label="Edit ' + e(co + " " + t) + '"' + dis() + ">Edit</button>") +
              '<button class="btn sm" data-pgs="ask" data-v="' + e(ck) + '" title="' + tdel + " " + e(co + " " + t) + '" aria-label="' + tdel + " " + e(co + " " + t) + '"' + dis() + ">" + tdel + "</button></span>") + "</div>";
      }).join("") + (types.length ? "" : '<p class="muted small" style="margin:0">No products yet.</p>') + "</div>";
      h += '<div style="display:flex;gap:6px;margin-top:8px;min-width:0"><input class="inp" style="flex:1;min-width:0" placeholder="New product for ' + e(co) + '" aria-label="New product for ' + e(co) + '" data-pgsn="type" data-co="' + e(co) + '" value="' + e(P.newTypeCo === co ? P.newType : "") + '" maxlength="40"' + dis() + '><button class="btn sm" data-pgs="addtype" data-co="' + e(co) + '"' + dis() + ">+ Add product</button></div>";
      h += "</div>";
    });
    // Add a company with its products in one go (Paolo, 2026-12-03: "In the Add company you should be able to add
    // products under the company").
    var common = ["Prepaid", "Individual", "Family", "SME", "Corporate"];
    h += '<div class="z1-box stack" style="margin:0"><div class="z1-sect" style="margin:0">Add a company</div>' +
      '<label class="fld">Company name<input class="inp" placeholder="e.g. FWD" data-pgsn="co" value="' + e(P.newCo) + '" maxlength="40"' + dis() + "></label>" +
      '<div><div class="small" style="margin-bottom:4px">Products (plan types) under it</div><div class="chips" role="group" aria-label="Products to add">' + common.map(function (t) { return '<button class="chip" type="button" data-pgs="cotype" data-v="' + t + '" aria-pressed="' + (P.newCoTypes.indexOf(t) > -1) + '"' + dis() + ">" + t + "</button>"; }).join("") + "</div></div>" +
      '<label class="fld">Other products, separated by commas<input class="inp" placeholder="e.g. Life Protect, Education Plan, Group Life" data-pgsn="cotypes" value="' + e(P.newCoMore) + '" maxlength="300"' + dis() + "></label>" +
      '<p class="muted small" id="pgsCoWill" style="margin:0">' + willAdd() + "</p>" +
      '<div class="actions" style="margin:0"><button class="btn sm pri" data-pgs="addco"' + dis() + ">+ Add company</button></div></div>";
    var hc = hid.filter(function (x) { return x; });
    if (hc.length) h += '<div><div class="z1-sect">Hidden from the generator</div><div class="chips">' + hc.map(function (x) { return '<button class="chip" data-pgs="restore" data-v="' + e(x) + '" title="Show it in the generator again"' + dis() + ">↺ " + e(x.replace("|", " ")) + "</button>"; }).join("") + "</div></div>";
    if (P.err && !(P.co && P.type)) h += '<p class="err" role="alert">' + e(P.err) + "</p>";
    return h + "</div>";
  }
  function editor() {
    loadDraft();
    var h = '<div class="card pad stack"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:baseline"><h3>' + e(P.co + " " + P.type) + "</h3>" +
      (P.dirty ? '<span class="small" style="color:var(--warn,#B26A00)">Unsaved changes</span>' : "") + "</div>";
    var tabs = TABS.concat([["rates", "Rates"]]);
    h += '<div class="chips" role="tablist" aria-label="What to change">' + tabs.map(function (t) { return '<button class="chip" role="tab" data-pgs="tab" data-v="' + t[0] + '" aria-selected="' + (P.tab === t[0]) + '" aria-pressed="' + (P.tab === t[0]) + '">' + t[1] + "</button>"; }).join("") + "</div>";
    if ((P.tab === "email" || P.tab === "files" || (P.tab === "rates" && !mxRates())) && optsOf().length) {
      h += '<label class="fld" style="max-width:360px">Applies to<select class="inp" data-pgs-sel="opt"' + '>' + [["", "Every plan option"]].concat(optsOf().map(function (o) { return [o.id, o.n + " only"]; })).map(function (o) {
        return '<option value="' + e(o[0]) + '"' + (P.opt === o[0] ? " selected" : "") + ">" + e(o[1]) + "</option>"; }).join("") + "</select></label>";
    }
    h += P.tab === "rates" ? (mxRates() ? ratesTab() : tableTab()) : P.tab === "form" ? formTab() : P.tab === "opts" ? optsTab() : P.tab === "email" ? emailTab() : filesTab();
    if (P.err) h += '<p class="err" role="alert">' + e(P.err) + "</p>";
    return h + "</div>";
  }

  /* form */
  function formTab() {
    var d = P.d, generic = PG.kind(P.co, P.type) === "generic", core = PG.core(P.co, P.type);
    var h = '<p class="muted small" style="margin:0">' + (generic ? "This plan type uses the general form unless you switch to your own questions below." : "These questions are built in because the rates, files and checks use them:") + "</p>";
    if (generic) h += '<label class="z1-check"><input type="checkbox" data-pgsi="own"' + (d.own ? " checked" : "") + dis() + "> Use only my questions (the client's name and email are always asked)</label>";
    h += '<div class="chips">' + (generic && d.own ? ["Client name", "Client's email"] : core).map(function (x) { return '<span class="chip" style="cursor:default" aria-disabled="true">' + e(x) + "</span>"; }).join("") + "</div>";
    h += '<div class="z1-sect">' + (d.fields.length ? "Your questions, in order" : "Your questions") + "</div>";
    if (!d.fields.length) h += '<p class="muted small" style="margin:0">None yet. Each question you add shows on the form, goes into the summary for the client, and can be used in the email template as {{Its label}}.</p>';
    d.fields.forEach(function (f, i) {
      h += '<div class="z1-box" style="margin:0;display:grid;grid-template-columns:minmax(140px,2fr) minmax(120px,1.3fr) auto auto;gap:8px;align-items:end">' +
        '<label class="fld">Question<input class="inp" data-pgsi="flabel" data-i="' + i + '" value="' + e(f.label) + '" maxlength="80" placeholder="e.g. Company name"' + dis() + "></label>" +
        '<label class="fld">Answer type<select class="inp" data-pgsi="ftype" data-i="' + i + '"' + dis() + ">" + TYPES.map(function (t) { return '<option value="' + t[0] + '"' + (f.type === t[0] ? " selected" : "") + ">" + t[1] + "</option>"; }).join("") + "</select></label>" +
        (f.type === "location" ? '<span class="muted small" style="padding-bottom:8px">Always optional</span>' : '<label class="z1-check" style="padding-bottom:8px"><input type="checkbox" data-pgsi="freq" data-i="' + i + '"' + (f.req ? " checked" : "") + dis() + "> Required</label>") +
        '<span class="actions" style="margin:0;padding-bottom:4px"><button class="btn sm" data-pgs="fup" data-v="' + i + '" aria-label="Move up"' + (i ? dis() : " disabled") + '>↑</button><button class="btn sm" data-pgs="fdown" data-v="' + i + '" aria-label="Move down"' + (i < d.fields.length - 1 ? dis() : " disabled") + '>↓</button><button class="btn sm" data-pgs="fdel" data-v="' + i + '" aria-label="Remove ' + e(f.label || "question") + '"' + dis() + ">✕</button></span>" +
        (f.type === "select" ? '<label class="fld" style="grid-column:1/-1">Choices, separated by commas<input class="inp" data-pgsi="fopts" data-i="' + i + '" value="' + e((f.opts || []).join(", ")) + '" maxlength="600" placeholder="e.g. Annual, Semi-annual, Quarterly"' + dis() + "></label>" : "") + "</div>";
    });
    h += '<div class="actions"><button class="btn sm" data-pgs="fadd"' + dis() + '>+ Add a question</button></div>';
    h += '<div class="actions"><button class="btn pri" data-pgs="savefrom"' + dis() + '>Save the form</button>' + (P.dirty ? '<button class="btn" data-pgs="discard">Discard changes</button>' : "") + "</div>";
    return h;
  }
  function mxRates() { return /^mx[if]$/.test(PG.kind(P.co, P.type)); }
  /* a product's own rate table: SME, Corporate (Postpaid) and any other plan type */
  function tableTab() {
    var d = P.d, src = d.from === "custom" ? "Your saved rate table." : d.from === "product" ? "Using the table saved for every option. Save here to give this option its own." : "No rate table yet. Fill this in and save to add one.";
    var h = '<p class="muted small" style="margin:0">' + e(src) + ' The table goes into the email where the template has {{Rates}}, or just above the signature. Numbers show as pesos; you can also type words such as "Included".</p>';
    h += '<div class="z1-three"><label class="fld">Heading above the table<input class="inp" data-pgsi="ttitle" value="' + e(d.title) + '" maxlength="120"' + dis() + '></label><label class="fld">First column heading<input class="inp" data-pgsi="tcorner" value="' + e(d.corner) + '" maxlength="40" placeholder="e.g. Age or Headcount"' + dis() + "></label></div>";
    h += '<div style="overflow-x:auto"><table class="t"><thead><tr><th></th>' + d.cols.map(function (c, i) {
      return '<th><div style="display:flex;gap:4px"><input class="inp" style="min-width:110px" data-pgsi="tcol" data-i="' + i + '" value="' + e(c) + '" maxlength="40" aria-label="Plan column ' + (i + 1) + '"' + dis() + '><button class="btn sm" data-pgs="tcoldel" data-v="' + i + '" aria-label="Remove column ' + e(c) + '"' + (d.cols.length > 1 ? dis() : " disabled") + ">✕</button></div></th>"; }).join("") +
      '<th><button class="btn sm" data-pgs="tcoladd"' + dis() + ">+ Plan</button></th></tr></thead><tbody>" + d.rows.map(function (r, ri) {
        return '<tr><th><input class="inp" style="min-width:120px" data-pgsi="trow" data-i="' + ri + '" value="' + e(r.label) + '" maxlength="60" aria-label="Row ' + (ri + 1) + ' label"' + dis() + "></th>" + d.cols.map(function (c, ci) {
          return '<td><input class="inp" style="min-width:100px" data-pgsi="tval" data-i="' + ri + '" data-c="' + ci + '" value="' + e((r.vals || [])[ci] == null ? "" : r.vals[ci]) + '" maxlength="40" aria-label="' + e((r.label || "Row " + (ri + 1)) + ", " + c) + '"' + dis() + "></td>"; }).join("") +
          '<td><span class="actions" style="margin:0"><button class="btn sm" data-pgs="trowup" data-v="' + ri + '" aria-label="Move up"' + (ri ? dis() : " disabled") + '>↑</button><button class="btn sm" data-pgs="trowdel" data-v="' + ri + '" aria-label="Remove row"' + (d.rows.length > 1 ? dis() : " disabled") + ">✕</button></span></td></tr>"; }).join("") + "</tbody></table></div>";
    h += '<div class="actions"><button class="btn sm" data-pgs="trowadd"' + dis() + ">+ Row</button></div>";
    h += '<label class="fld">Note under the table (optional)<input class="inp" data-pgsi="tnote" value="' + e(d.note) + '" maxlength="300"' + dis() + "></label>";
    h += '<div class="z1-box pg-mail" style="background:var(--surface);margin:0"><div class="z1-sect">How it looks in the email</div>' + PG.rateHtml(tableOut()) + "</div>";
    h += '<div class="actions"><button class="btn pri" data-pgs="savetable"' + dis() + ">Save the rate table</button>" + (P.dirty ? '<button class="btn" data-pgs="discard">Discard changes</button>' : "") +
      (d.from === "custom" ? '<button class="btn" data-pgs="deltable"' + dis() + ">" + (P.opt ? "Use the every-option table" : "Remove the rate table") + "</button>" : "") + "</div>";
    return h;
  }
  function tableOut() { var d = P.d; return { title: String(d.title || "").trim(), corner: String(d.corner || "").trim(), cols: d.cols.map(function (c) { return String(c || "").trim(); }), rows: d.rows.filter(function (r) { return String(r.label || "").trim(); }).map(function (r) { return { label: String(r.label).trim(), vals: d.cols.map(function (c, i) { return String((r.vals || [])[i] == null ? "" : r.vals[i]).trim(); }) }; }), note: String(d.note || "").trim() }; }
  /* rates (Paolo, 2026-12-03: "Include the rates aswell") */
  function peso(n) { return "₱" + Math.round(n || 0).toLocaleString("en-PH"); }
  function ratesTab() {
    var d = P.d, T = d[d.table], B = PG.rates().brackets;
    var h = '<p class="muted small" style="margin:0">MyMaxicare rates by age bracket, inclusive of VAT, shared by Individual and Family. ' + (d.custom ? "These are the rates saved in the app." : "These are the built-in 2026 rates from the primer.") + " Quarterly is worked out from the annual fee and marked subject for approval.</p>";
    h += '<div class="chips" role="group" aria-label="Rate table">' + [["individual", "Individual rates"], ["family", "Family rates (per member)"]].map(function (t) { return '<button class="chip" data-pgs="rtable" data-v="' + t[0] + '" aria-pressed="' + (d.table === t[0]) + '">' + t[1] + "</button>"; }).join("") + "</div>";
    h += '<div class="z1-sect">Plans</div><div style="overflow-x:auto"><table class="t"><thead><tr><th>Plan</th><th>Benefit limit (₱)</th><th>Room</th></tr></thead><tbody>' + d.plans.map(function (pl, i) {
      return "<tr><td><input class=\"inp\" data-pgsi=\"pname\" data-i=\"" + i + "\" value=\"" + e(pl.n) + "\" maxlength=\"40\" aria-label=\"Plan " + (i + 1) + " name\"" + dis() + "></td>" +
        "<td><input class=\"inp\" type=\"number\" min=\"1\" step=\"1\" data-pgsi=\"pmbl\" data-i=\"" + i + "\" value=\"" + e(pl.mbl) + "\" aria-label=\"" + e(pl.n) + " benefit limit\"" + dis() + "></td>" +
        "<td><input class=\"inp\" data-pgsi=\"proom\" data-i=\"" + i + "\" value=\"" + e(pl.room) + "\" maxlength=\"40\" aria-label=\"" + e(pl.n) + " room\"" + dis() + "></td></tr>"; }).join("") + "</tbody></table></div>";
    h += '<div class="z1-sect">' + (d.table === "family" ? "Family rates, per member" : "Individual rates") + ' (annual and semi-annual, ₱)</div><div style="overflow-x:auto"><table class="t" style="min-width:760px"><thead><tr><th rowspan="2">Age</th>' +
      d.plans.map(function (pl) { return '<th colspan="2" style="text-align:center">' + e(pl.n) + "</th>"; }).join("") + "</tr><tr>" + d.plans.map(function () { return "<th>Annual</th><th>Semi</th>"; }).join("") + "</tr></thead><tbody>" +
      T.map(function (row, b) { return "<tr><th scope=\"row\" style=\"white-space:nowrap\">" + e(B[b]) + "</th>" + row.map(function (cell, pi) { return [0, 1].map(function (m) {
        return "<td><input class=\"inp\" style=\"min-width:84px;padding:4px 6px\" type=\"number\" min=\"1\" step=\"1\" inputmode=\"numeric\" data-pgsi=\"rate\" data-b=\"" + b + "\" data-p=\"" + pi + "\" data-m=\"" + m + "\" value=\"" + e(cell[m]) + "\" aria-label=\"" + e(B[b] + ", " + d.plans[pi].n + ", " + (m ? "semi-annual" : "annual")) + "\"" + dis() + "></td>"; }).join(""); }).join("") + "</tr>"; }).join("") + "</tbody></table></div>";
    h += '<label class="fld" style="max-width:280px">Quarterly fee, % of the annual fee<input class="inp" type="number" min="1" max="99" step="0.1" data-pgsi="qpct" value="' + e(d.qpct) + '"' + dis() + '></label><p class="muted small" style="margin:0">Example: ' + e(d.plans[0].n) + ", 31–35 yrs: " + peso(T[6] && T[6][0][0]) + " a year, quarterly " + peso((T[6] && T[6][0][0]) * (+d.qpct || 28) / 100) + ".</p>";
    h += '<div class="actions"><button class="btn pri" data-pgs="saverates"' + dis() + ">Save the rates</button>" + (P.dirty ? '<button class="btn" data-pgs="discard">Discard changes</button>' : "") + (d.custom ? '<button class="btn" data-pgs="resetrates"' + dis() + ">Go back to the built-in 2026 rates</button>" : "") + "</div>";
    return h;
  }
  /* plan options */
  function optsTab() {
    var d = P.d, base = PG.kind(P.co, P.type) === "mxs" ? PG.builtinOpts : [];
    var h = '<p class="muted small" style="margin:0">Plan options are the choices at the top of the form (for example Starter or MPlus). Each option can have its own email template and attachments: pick it under "Applies to" on those tabs.</p>';
    if (base.length) h += '<div class="z1-sect">Built-in options</div>' + base.map(function (o) {
      return '<label class="z1-check"><input type="checkbox" data-pgsi="ohide" data-v="' + e(o.id) + '"' + (d.hide.indexOf(o.id) < 0 ? " checked" : "") + dis() + "> " + e(o.n) + "</label>"; }).join("");
    h += '<div class="z1-sect">' + (base.length ? "Options you added" : "Options") + "</div>";
    if (!d.opts.length) h += '<p class="muted small" style="margin:0">' + (base.length ? "None yet." : "None. The form doesn't ask for a plan option.") + "</p>";
    d.opts.forEach(function (o, i) {
      h += '<div style="display:flex;gap:6px;align-items:center"><input class="inp" style="flex:1" data-pgsi="oname" data-i="' + i + '" value="' + e(o.n) + '" maxlength="60" aria-label="Option name" placeholder="Option name"' + dis() + '><button class="btn sm" data-pgs="odel" data-v="' + i + '" aria-label="Remove ' + e(o.n) + '"' + dis() + ">✕</button></div>";
    });
    h += '<div class="actions"><button class="btn sm" data-pgs="oadd"' + dis() + '>+ Add an option</button></div>';
    h += '<div class="actions"><button class="btn pri" data-pgs="saveopts"' + dis() + '>Save the options</button>' + (P.dirty ? '<button class="btn" data-pgs="discard">Discard changes</button>' : "") + "</div>";
    return h;
  }
  /* email template */
  function holders() {
    var L = ["Client name", "Client email", "Company", "Insurer", "Plan type", "Today", "Mobile", "Location"];
    if (optsOf().length) L.push("Plan option");
    (prod(P.co, P.type).form || []).forEach(function (f) { if (f && f.label && f.type !== "location" && L.indexOf(f.label) < 0) L.push(f.label); });
    return L.concat(["Rates", "Attachments", "Signature"]);
  }
  // Formatting toolbar for the email body and the signature (Paolo, 2026-12-03: "Add text formating like bold, italic,
  // underline font, font size etc in the proposal setup"). Fonts are ones Outlook and phones show the same way.
  var FONTS = ["Arial", "Calibri", "Cambria", "Georgia", "Tahoma", "Times New Roman", "Trebuchet MS", "Verdana", "Courier New"];
  var SIZES = [10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 32];
  function toolbar(id) {
    var tgt = ' data-target="' + id + '"', d = dis();
    var btn = function (cmd, label, title, extra) { return '<button class="btn sm" type="button" data-pgscmd="' + cmd + '"' + tgt + ' title="' + title + '" aria-label="' + title + '"' + (extra || "") + d + ">" + label + "</button>"; };
    var grp = function (x) { return '<span style="display:inline-flex;gap:4px;flex-wrap:wrap;align-items:center">' + x + "</span>"; };
    return '<div class="actions pgs-tb" role="toolbar" aria-label="Text formatting" style="gap:8px;align-items:center;flex-wrap:wrap">' +
      grp('<select class="inp" style="width:auto;min-width:120px;padding:4px 6px" data-pgsfmt="font"' + tgt + ' aria-label="Font"' + d + '><option value="">Font</option>' + FONTS.map(function (f) { return '<option value="' + f + '" style="font-family:' + f + '">' + f + "</option>"; }).join("") + "</select>" +
        '<select class="inp" style="width:auto;padding:4px 6px" data-pgsfmt="size"' + tgt + ' aria-label="Font size"' + d + '><option value="">Size</option>' + SIZES.map(function (z) { return '<option value="' + z + '">' + z + "</option>"; }).join("") + "</select>") +
      grp(btn("bold", "<b>B</b>", "Bold (Ctrl+B)") + btn("italic", "<i>I</i>", "Italic (Ctrl+I)") + btn("underline", "<u>U</u>", "Underline (Ctrl+U)") + btn("strikeThrough", "<s>S</s>", "Strikethrough")) +
      grp('<label class="btn sm" title="Text color" style="cursor:pointer;gap:4px"><span aria-hidden="true" style="font-weight:700;border-bottom:3px solid currentColor;line-height:1">A</span><input type="color" value="#C0392B" data-pgsfmt="color"' + tgt + ' aria-label="Text color" style="width:22px;height:18px;border:0;padding:0;background:none"' + d + "></label>" +
        '<label class="btn sm" title="Highlight" style="cursor:pointer;gap:4px"><span aria-hidden="true" style="background:#FFF59D;padding:0 3px">ab</span><input type="color" value="#FFF59D" data-pgsfmt="hilite"' + tgt + ' aria-label="Highlight color" style="width:22px;height:18px;border:0;padding:0;background:none"' + d + "></label>") +
      grp(btn("justifyLeft", "Left", "Align left") + btn("justifyCenter", "Center", "Center") + btn("justifyRight", "Right", "Align right")) +
      grp(btn("insertUnorderedList", "• List", "Bullet list") + btn("insertOrderedList", "1. List", "Numbered list") + btn("heading", "H", "Heading")) +
      grp(btn("link", "Link", "Make the selected text a link") + btn("unlink", "Unlink", "Remove a link") + btn("removeFormat", "Clear", "Clear formatting")) +
      grp(btn("undo", "↶", "Undo (Ctrl+Z)") + btn("redo", "↷", "Redo (Ctrl+Y)")) + "</div>";
  }
  function emailTab() {
    var d = P.d, src = d.from === "custom" ? "Your saved template." : d.from === "product" ? "Using the template saved for every option. Save here to give this option its own." : "Karla's built-in template. Save to make it yours.";
    var h = '<p class="muted small" style="margin:0">' + e(src) + " Words in {{double braces}} are filled in for each client. Keep {{Signature}} where Karla's signature goes.</p>";
    h += '<label class="fld">Subject<input class="inp" data-pgsi="subject" value="' + e(d.subject) + '" maxlength="200"' + dis() + "></label>";
    h += '<div class="small muted" style="margin:0">Select text, then pick the formatting.</div>' + toolbar("pgsBody");
    h += '<div class="z1-box" style="background:var(--surface);margin:0"><div id="pgsBody" contenteditable="' + (canEdit() ? "true" : "false") + '" role="textbox" aria-multiline="true" aria-label="Email body" style="outline:none;min-height:260px">' + d.body + "</div></div>";
    h += '<div><div class="z1-sect">Insert at the cursor</div><div class="chips">' + holders().map(function (x) { return '<button class="chip" type="button" data-pgshold="' + e(x) + '"' + dis() + ">{{" + e(x) + "}}</button>"; }).join("") + "</div></div>";
    h += '<div class="actions"><button class="btn pri" data-pgs="savetpl"' + dis() + ">Save the template</button>" +
      '<button class="btn" data-pgs="preview">' + (P.preview ? "Hide the preview" : "Preview with a sample client") + "</button>" +
      (P.dirty ? '<button class="btn" data-pgs="discard">Discard changes</button>' : "") +
      (d.from === "custom" ? '<button class="btn" data-pgs="resettpl"' + dis() + ">" + (P.opt ? "Use the every-option template" : "Go back to the built-in template") + "</button>" : "") + "</div>";
    if (P.preview) h += previewBox();
    return h;
  }
  function sampleCtx(items) {
    var o = optsOf().filter(function (x) { return x.id === P.opt; })[0] || optsOf()[0] || null;
    var c = { name: "Juan Dela Cruz", email: "juan.delacruz@example.com", org: "Sample Trading Inc.", mobile: "0917 123 4567", on: today(), opt: o,
      extra: (prod(P.co, P.type).form || []).filter(function (f) { return f && f.label && f.type !== "location"; }).map(function (f) { return { label: f.label, value: "(" + f.label + ")" }; }) };
    return PG.ctx(c, (items || []).map(function (it) { return { label: itemLabel(it) }; }), P.co, P.type);
  }
  function previewBox() {
    var items = (prod(P.co, P.type, P.opt).files || prod(P.co, P.type).files || PG.builtinFiles(P.co, P.type, P.opt)), x = sampleCtx(items), d = P.d;
    var body = PG.render(currentBody(), x), subj = PG.render(d.subject, x, true).replace(/\s+/g, " ").trim();
    return '<div class="z1-box" style="margin:0"><p class="small" style="margin:0 0 6px"><b>To:</b> juan.delacruz@example.com<br><b>Subject:</b> ' + e(subj) + '</p><div class="pg-mail" style="background:var(--surface);padding:10px;border-radius:8px">' + body + "</div></div>";
  }
  function currentBody() { var el = document.getElementById("pgsBody"); return el ? PG.clean(el.innerHTML) : PG.clean(P.d.body); }
  /* attachments */
  function itemLabel(it) {
    if (it.t === "gen") return "The client's MyMaxicare proposal (PDF)";
    if (it.label) return it.label;
    if (it.t === "repo") { var r = repoRow(it.id); return r ? r.name.replace(/\.[a-z0-9]{1,6}$/i, "") : "File"; }
    return String(it.path || "").split("/").pop();
  }
  function repoRow(id) { var rows = window.Z1Files && window.Z1Files.rows ? window.Z1Files.rows() : []; return rows.filter(function (r) { return r.id === id; })[0] || null; }
  function itemSource(it) {
    if (it.t === "gen") return "Made by the generator for each client";
    if (it.t === "repo") { var r = repoRow(it.id); return r ? "Settings > Files: " + r.name : "⚠ Not found in Settings > Files (deleted?)"; }
    return it.path ? "App file: " + String(it.path).split("/").pop().replace(/\.b64\.txt$/, "") : "⚠ No file behind it yet";
  }
  function filesTab() {
    var d = P.d, pdfKind = /^mx[if]$/.test(PG.kind(P.co, P.type));
    var src = d.from === "custom" ? "Your saved list." : d.from === "product" ? "Using the list saved for every option. Save here to give this option its own." : "The built-in list. Save to make it yours.";
    var h = '<p class="muted small" style="margin:0">' + e(src) + " Files go into the Outlook draft in this order, named by the label.</p>";
    if (!d.items.length) h += '<p class="muted small" style="margin:0">No files. Add one below.</p>';
    d.items.forEach(function (it, i) {
      var bad = /^⚠/.test(itemSource(it));
      h += '<div class="z1-box" style="margin:0;display:grid;grid-template-columns:28px minmax(0,1fr) auto;gap:8px;align-items:center">' +
        '<b class="muted">' + (i + 1) + "</b>" +
        '<div style="min-width:0">' + (it.t === "gen" ? "<b>" + e(itemLabel(it)) + "</b>" : '<input class="inp" data-pgsi="ilabel" data-i="' + i + '" value="' + e(itemLabel(it)) + '" maxlength="140" aria-label="File name the client sees"' + dis() + ">") +
        '<div class="small" style="margin-top:2px;' + (bad ? "color:var(--err,#B23B3B)" : "opacity:.7") + '">' + e(itemSource(it)) + "</div></div>" +
        '<span class="actions" style="margin:0"><button class="btn sm" data-pgs="iup" data-v="' + i + '" aria-label="Move up"' + (i ? dis() : " disabled") + '>↑</button><button class="btn sm" data-pgs="idown" data-v="' + i + '" aria-label="Move down"' + (i < d.items.length - 1 ? dis() : " disabled") + ">↓</button>" +
        (it.t === "gen" && pdfKind ? "" : '<button class="btn sm" data-pgs="idel" data-v="' + i + '" aria-label="Remove ' + e(itemLabel(it)) + '"' + dis() + ">✕</button>") + "</span></div>";
    });
    var rows = window.Z1Files && window.Z1Files.rows ? window.Z1Files.rows() : [], stat = PG.staticFiles();
    h += '<div class="z1-box" style="margin:0"><div class="z1-sect">Add a file</div><div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">' +
      '<select class="inp" style="flex:1;min-width:220px" data-pgs-sel="add" aria-label="File to add"' + dis() + '><option value="">Choose a file…</option>' +
      (rows.length ? '<optgroup label="Settings > Files">' + rows.slice().sort(function (a, b) { return a.name.localeCompare(b.name); }).map(function (r) { return '<option value="repo:' + e(r.id) + '"' + (P.add === "repo:" + r.id ? " selected" : "") + ">" + e(r.name) + (r.folder ? " (" + e(r.folder) + ")" : "") + "</option>"; }).join("") + "</optgroup>" : "") +
      '<optgroup label="Files that come with the app">' + stat.map(function (s, i) { return '<option value="path:' + i + '"' + (P.add === "path:" + i ? " selected" : "") + ">" + e(s.label) + "</option>"; }).join("") + "</optgroup>" +
      (pdfKind && !d.items.some(function (x) { return x.t === "gen"; }) ? '<option value="gen">The client\'s MyMaxicare proposal (PDF)</option>' : "") +
      '</select><button class="btn sm" data-pgs="iadd"' + dis() + ">+ Add</button></div>" +
      '<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:8px"><label class="btn sm" style="cursor:pointer"' + (dis() ? ' aria-disabled="true"' : "") + '>Upload a new file<input type="file" data-pgsup="1" hidden' + dis() + '></label><span class="muted small">It goes into Settings > Files > Proposal files and is added here.</span></div></div>';
    h += '<div class="actions"><button class="btn pri" data-pgs="savefiles"' + dis() + ">Save the attachments</button>" + (P.dirty ? '<button class="btn" data-pgs="discard">Discard changes</button>' : "") +
      (d.from === "custom" ? '<button class="btn" data-pgs="resetfiles"' + dis() + ">" + (P.opt ? "Use the every-option list" : "Go back to the built-in list") + "</button>" : "") + "</div>";
    return h;
  }
  /* signature */
  function sigCard() {
    var c = cfg(), cur = c.signature || PG.sig;
    var h = '<div class="card pad stack"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:baseline"><h3>Karla\'s signature</h3><span class="muted small">' + (c.signature ? "Changed in the app" : "Built in") + "</span></div>";
    h += '<p class="muted small" style="margin:0">Used wherever a template has {{Signature}}, and in every built-in template. Keep the line "Please consider the environment…": Karla\'s signature image goes just above it.</p>';
    if (!P.sigEdit) return h + '<div class="z1-box pg-mail" style="background:var(--surface);margin:0">' + cur + '</div><div class="actions"><button class="btn" data-pgs="sigedit"' + dis() + ">Edit the signature</button>" + (c.signature ? '<button class="btn" data-pgs="sigreset"' + dis() + ">Go back to the built-in signature</button>" : "") + "</div></div>";
    return h + toolbar("pgsSig") +
      '<div class="z1-box" style="background:var(--surface);margin:0"><div id="pgsSig" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Signature" style="outline:none;min-height:120px">' + (P.sig != null ? P.sig : cur) + "</div></div>" +
      '<div class="actions"><button class="btn pri" data-pgs="sigsave"' + dis() + '>Save the signature</button><button class="btn" data-pgs="sigcancel">Cancel</button></div></div>';
  }

  /* ---------- Accredited providers (Paolo, 2026-12-03: "give a way to manage list of accredited hospitals, accredited
     doctors, dental clinics, physicians, primary care clinic") ---------- */
  var V = { pv: null, loading: false, err: "", kind: "H", q: "", reg: "", edit: null, up: {}, asOf: "", building: "", busy: false };
  var KN = [["H", "Hospitals"], ["P", "Primary Care Clinics"], ["C", "Clinics"], ["D", "Dental clinics"], ["DOC", "Doctors"]];
  function kindName(k) { return (KN.filter(function (x) { return x[0] === k; })[0] || [k, k])[1]; }
  function pvLoad(force) {
    if (V.loading || (V.pv && !force)) return; V.loading = true; V.err = "";
    PG.providers().then(function (x) { V.pv = x; V.loading = false; rer(); }, function (err) { V.loading = false; V.err = (err && err.message) || "The provider lists didn't load."; rer(); });
  }
  function T(s) { return String(s || "").toLowerCase().replace(/(^|[\s(\-\/])([a-zñ])/g, function (m, a, b) { return a + b.toUpperCase(); }); }
  function pvSave(mutate, msg) {
    if (!canEdit()) { say("Only Super Admins can change the provider lists"); return Promise.resolve(false); }
    V.busy = true; rer();
    return PG.provUpdate(function (n) { mutate(n); n.at = new Date().toISOString(); n.by = myName(); })
      .then(function () { V.busy = false; V.edit = null; say(msg || "Saved for everyone"); pvLoad(true); return true; },
        function (err) { V.busy = false; V.err = "Not saved: " + (err && err.message || "check your connection and try again") + "."; rer(); return false; });
  }
  function vdis() { return canEdit() && !V.busy ? "" : " disabled"; }
  function provView() {
    pvLoad();
    var cfgP = PG.provCfg(), src = cfgP.src, ed = cfgP.ed || {}, nChanges = (ed.fadd || []).length + (ed.fdel || []).length + Object.keys(ed.fset || {}).length + (ed.dadd || []).length + (ed.ddel || []).length;
    var h = '<div class="card pad stack"><h3>Accredited provider lists</h3>';
    if (V.loading && !V.pv) h += '<p class="muted">Loading the lists…</p>';
    if (V.pv) {
      var cnt = { H: 0, P: 0, C: 0, D: 0 }; V.pv.PD.f.forEach(function (f) { if (cnt[f[1]] != null) cnt[f[1]]++; });
      h += '<p style="margin:0">Maxicare lists as of <b>' + e(V.pv.PD.asOf || "") + "</b> (" + (src ? "uploaded " + e(new Date(src.at).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" })) + (src.by ? " by " + e(src.by) : "") : "built in") + "): " +
        cnt.H.toLocaleString() + " hospitals, " + cnt.P + " Primary Care Clinics, " + cnt.C.toLocaleString() + " clinics, " + cnt.D.toLocaleString() + " dental clinics and " + V.pv.DD.d.length.toLocaleString() + " doctors." + (nChanges ? " Your changes: " + nChanges + "." : "") + "</p>";
      h += '<p class="muted small" style="margin:0">Proposals list the providers nearest the client from these lists, and Kara answers from them too.</p>';
    }
    if (src) h += '<div class="actions"><button class="btn" data-pgv="builtin"' + vdis() + ">Go back to the built-in Sep 2026 lists</button></div>";
    h += "</div>";
    // upload newer lists
    h += '<div class="card pad stack"><h3>Upload newer Maxicare lists</h3><p class="muted small" style="margin:0">Use the Excel files Maxicare sends (same columns as "Maxicare_List of Accredited Hospital_Sep2026.xlsx" and the others). Upload only the ones that changed; the rest stay. Primary Care Clinics and your own changes are kept.</p>' +
      '<div class="z1-three">' + [["H", "Hospitals"], ["C", "Clinics"], ["D", "Dental clinics"], ["DOC", "Physicians"]].map(function (x) {
        var f = V.up[x[0]]; return '<label class="fld">' + x[1] + ' (.xlsx)<input class="inp" type="file" accept=".xlsx,.xls" data-pgvf="' + x[0] + '"' + vdis() + ">" + (f ? '<span class="small muted">' + e(f.name) + "</span>" : "") + "</label>"; }).join("") +
      '<label class="fld">List date<input class="inp" data-pgvi="asOf" value="' + e(V.asOf) + '" placeholder="e.g. Mar 2027" maxlength="30"' + vdis() + "></label></div>" +
      '<div class="actions"><button class="btn pri" data-pgv="build"' + vdis() + ">Build and save the new lists</button>" + (V.building ? '<span class="small" role="status">' + e(V.building) + "</span>" : "") + "</div></div>";
    // find, change, add, remove
    h += '<div class="card pad stack"><h3>Find, change, add or remove</h3><div class="chips" role="group" aria-label="List">' + KN.map(function (k) { return '<button class="chip" data-pgv="kind" data-v="' + k[0] + '" aria-pressed="' + (V.kind === k[0]) + '">' + k[1] + "</button>"; }).join("") + "</div>";
    h += '<div style="display:flex;gap:6px;flex-wrap:wrap"><input class="inp" style="flex:1;min-width:200px" data-pgvi="q" value="' + e(V.q) + '" placeholder="' + (V.kind === "DOC" ? "Doctor's name, specialty or hospital" : "Name or city") + '" aria-label="Search">' +
      '<select class="inp" style="max-width:240px" data-pgvs="reg" aria-label="Region"><option value="">Every region</option>' + PG.regions.map(function (r) { return '<option value="' + e(r) + '"' + (V.reg === r ? " selected" : "") + ">" + e(PG.regionName[r] || r) + "</option>"; }).join("") + "</select>" +
      '<button class="btn" data-pgv="search">Search</button><button class="btn" data-pgv="add"' + vdis() + ">+ Add " + (V.kind === "DOC" ? "a doctor" : "to " + kindName(V.kind)) + "</button></div>";
    if (V.edit) h += editForm();
    if (V.pv) h += results();
    if (V.err) h += '<p class="err" role="alert">' + e(V.err) + "</p>";
    h += "</div>";
    if (nChanges) h += changesCard(ed);
    return h;
  }
  function results() {
    var q = V.q.trim().toUpperCase(), PD = V.pv.PD, DD = V.pv.DD, rows = [], more = 0;
    if (V.kind === "DOC") {
      if (!q && !V.reg) return '<p class="muted small" style="margin:0">Type a name, specialty or hospital to find doctors (' + DD.d.length.toLocaleString() + " in the list).</p>";
      DD.d.forEach(function (d) {
        var at = d[3].map(function (i) { return PD.f[i]; }).filter(function (f) { return f && f[1] !== "X"; });
        if (V.reg && !at.some(function (f) { return PD.regions[f[2]] === V.reg; })) return;
        if (q && (d[0] + " " + DD.specs[d[1]] + " " + d[2] + " " + at.map(function (f) { return f[0]; }).join(" ")).toUpperCase().indexOf(q) < 0) return;
        if (rows.length >= 50) { more++; return; }
        rows.push('<tr><td><b>' + e(T(d[0])) + "</b>" + (d[4] ? ' <span class="small" style="color:var(--brand)">added</span>' : "") + "</td><td>" + e(T(DD.specs[d[1]])) + (d[2] ? "<br><span class=\"small muted\">" + e(T(d[2])) + "</span>" : "") + "</td><td class=\"small\">" + at.slice(0, 4).map(function (f) { return e(f[1] === "P" ? f[0] : T(f[0])); }).join("<br>") + (at.length > 4 ? "<br>+" + (at.length - 4) + " more" : "") + "</td>" +
          '<td style="white-space:nowrap"><button class="btn sm" data-pgv="dedit" data-v="' + e(d[0] + "|" + DD.specs[d[1]]) + '"' + vdis() + '>Edit</button> <button class="btn sm" data-pgv="ddel" data-v="' + e(d[0] + "|" + DD.specs[d[1]]) + '"' + vdis() + ">Remove</button></td></tr>");
      });
      return rows.length ? '<div style="overflow-x:auto"><table class="t"><thead><tr><th>Doctor</th><th>Specialty</th><th>Hospitals and clinics</th><th></th></tr></thead><tbody>' + rows.join("") + "</tbody></table></div>" + (more ? '<p class="muted small" style="margin:0">' + more + " more match. Narrow the search.</p>" : "") : '<p class="muted small" style="margin:0">No doctors match.</p>';
    }
    PD.f.forEach(function (f) {
      if (f[1] !== V.kind) return;
      if (V.reg && PD.regions[f[2]] !== V.reg) return;
      if (q && (f[0] + " " + f[3] + " " + f[4]).toUpperCase().indexOf(q) < 0) return;
      if (rows.length >= 50) { more++; return; }
      var k = PG.fkey(f[1], f[0]);
      rows.push('<tr><td><b>' + e(f[1] === "P" ? f[0] : T(f[0])) + "</b>" + (f[5] === 1 ? ' <span class="small" style="color:var(--brand)">added</span>' : f[5] === 2 ? ' <span class="small" style="color:var(--brand)">changed</span>' : "") + "</td><td>" + e(T(f[4])) + (f[3] ? ", " + e(T(f[3])) : "") + '</td><td class="small">' + e(PG.regionName[PD.regions[f[2]]] || PD.regions[f[2]] || "") + "</td>" +
        '<td style="white-space:nowrap"><button class="btn sm" data-pgv="fedit" data-v="' + e(k) + '"' + vdis() + '>Edit</button> <button class="btn sm" data-pgv="fdel" data-v="' + e(k) + '"' + vdis() + ">Remove</button></td></tr>");
    });
    return rows.length ? '<div style="overflow-x:auto"><table class="t"><thead><tr><th>Name</th><th>City, province</th><th>Region</th><th></th></tr></thead><tbody>' + rows.join("") + "</tbody></table></div>" + (more ? '<p class="muted small" style="margin:0">' + more + " more match. Narrow the search.</p>" : "") : '<p class="muted small" style="margin:0">Nothing matches.</p>';
  }
  function editForm() {
    var x = V.edit, h = '<div class="z1-box stack" style="margin:0"><div class="z1-sect">' + (x.orig ? "Change" : "Add") + " " + (x.k === "DOC" ? "a doctor" : kindName(x.k).replace(/s$/, "").toLowerCase()) + "</div>";
    if (x.k === "DOC") {
      h += '<div class="z1-three"><label class="fld">Name (LAST, FIRST MIDDLE) *<input class="inp" data-pgve="n" value="' + e(x.n) + '" maxlength="120"></label>' +
        '<label class="fld">Specialty *<input class="inp" data-pgve="s" list="pgvSpecs" value="' + e(x.s) + '" maxlength="80"></label><label class="fld">Sub-specialty (optional)<input class="inp" data-pgve="sub" value="' + e(x.sub) + '" maxlength="80"></label></div>' +
        '<datalist id="pgvSpecs">' + (V.pv ? V.pv.DD.specs : []).map(function (s) { return '<option value="' + e(s) + '">'; }).join("") + "</datalist>" +
        '<label class="fld">Hospitals and clinics, one per line, exactly as in the lists *<textarea class="inp" data-pgve="at" style="min-height:80px" maxlength="3000">' + e(x.at) + "</textarea></label>";
    } else {
      h += '<div class="z1-three"><label class="fld">Name *<input class="inp" data-pgve="n" value="' + e(x.n) + '" maxlength="160"></label>' +
        '<label class="fld">Region *<select class="inp" data-pgve="r"><option value="">Choose…</option>' + PG.regions.map(function (r) { return '<option value="' + e(r) + '"' + (x.r === r ? " selected" : "") + ">" + e(PG.regionName[r] || r) + "</option>"; }).join("") + "</select></label>" +
        '<label class="fld">Province *<input class="inp" data-pgve="p" value="' + e(x.p) + '" maxlength="80" placeholder="e.g. METRO MANILA"></label></div>' +
        '<div class="z1-three"><label class="fld">City or municipality *<input class="inp" data-pgve="c" value="' + e(x.c) + '" maxlength="80" placeholder="e.g. MAKATI CITY"></label></div>' +
        '<p class="muted small" style="margin:0">Spell the city and province the way the lists do (e.g. QUEZON CITY), so it shows up for clients there.</p>';
    }
    return h + '<div class="actions"><button class="btn pri" data-pgv="esave"' + vdis() + '>Save</button><button class="btn" data-pgv="ecancel">Cancel</button></div></div>';
  }
  function changesCard(ed) {
    var L = [];
    (ed.fadd || []).forEach(function (a, i) { L.push(["Added", kindName(a.k).replace(/s$/, "") + ": " + a.n + " (" + T(a.c) + ")", "fadd", i]); });
    Object.keys(ed.fset || {}).forEach(function (k) { L.push(["Changed", kindName(k.split("|")[0]).replace(/s$/, "") + ": " + k.split("|").slice(1).join("|") + " → " + ed.fset[k].n + " (" + T(ed.fset[k].c) + ")", "fset", k]); });
    (ed.fdel || []).forEach(function (k, i) { L.push(["Removed", kindName(k.split("|")[0]).replace(/s$/, "") + ": " + k.split("|").slice(1).join("|"), "fdel", i]); });
    (ed.dadd || []).forEach(function (a, i) { L.push(["Added", "Doctor: " + a.n + " (" + T(a.s) + ")", "dadd", i]); });
    (ed.ddel || []).forEach(function (k, i) { L.push(["Removed", "Doctor: " + k.replace("|", " (") + ")", "ddel", i]); });
    return '<div class="card pad stack"><h3>Your changes (' + L.length + ')</h3><p class="muted small" style="margin:0">Kept on top of the lists, also after uploading newer ones. Undo puts the entry back the way the list has it.</p><table class="t"><tbody>' +
      L.map(function (x) { return "<tr><td><b>" + x[0] + "</b></td><td>" + e(x[1]) + '</td><td><button class="btn sm" data-pgv="undo" data-v="' + e(x[2]) + '" data-i="' + e(x[3]) + '"' + vdis() + ">Undo</button></td></tr>"; }).join("") + "</tbody></table></div>";
  }
  function findF(k) { var PD = V.pv.PD; return PD.f.filter(function (f) { return PG.fkey(f[1], f[0]) === k; })[0]; }
  function findD(k) { var DD = V.pv.DD; return DD.d.filter(function (d) { return d[0] + "|" + DD.specs[d[1]] === k; })[0]; }
  function provClick(a, t) {
    var v = t.getAttribute("data-v"); V.err = "";
    if (a === "kind") { V.kind = v; V.edit = null; }
    else if (a === "search") { /* the input already holds it */ }
    else if (a === "add") V.edit = V.kind === "DOC" ? { k: "DOC", n: "", s: "", sub: "", at: "" } : { k: V.kind, n: "", r: V.reg || "", p: "", c: "" };
    else if (a === "ecancel") V.edit = null;
    else if (a === "fedit") { var f = findF(v); if (f) V.edit = { k: f[1], orig: v, added: f[5] === 1, n: f[0], r: V.pv.PD.regions[f[2]], p: f[3], c: f[4] }; }
    else if (a === "dedit") { var d = findD(v); if (d) V.edit = { k: "DOC", orig: v, added: d[4] === 1, n: d[0], s: V.pv.DD.specs[d[1]], sub: d[2], at: d[3].map(function (i) { return V.pv.PD.f[i][0]; }).join("\n") }; }
    else if (a === "fdel") { var fr = findF(v); return pvSave(function (n) { if (fr && fr[5] === 1) n.fadd = n.fadd.filter(function (x) { return PG.fkey(x.k, x.n) !== v; }); else { delete n.fset[v]; if (n.fdel.indexOf(v) < 0) n.fdel.push(v); } }, "Removed from the list"); }
    else if (a === "ddel") { var dr = findD(v); return pvSave(function (n) { if (dr && dr[4] === 1) n.dadd = n.dadd.filter(function (x) { return x.n.toUpperCase() + "|" + x.s.toUpperCase() !== v; }); else if (n.ddel.indexOf(v) < 0) n.ddel.push(v); }, "Doctor removed"); }
    else if (a === "undo") { var i = t.getAttribute("data-i"); return pvSave(function (n) { if (v === "fset") delete n.fset[i]; else n[v].splice(+i, 1); }, "Undone"); }
    else if (a === "builtin") return pvSave(function (n) { delete n.src; }, "Back to the built-in Sep 2026 lists");
    else if (a === "esave") return saveEdit();
    else if (a === "build") return buildLists();
    rer();
  }
  function saveEdit() {
    var x = V.edit, up = function (s) { return String(s || "").trim().toUpperCase(); };
    if (x.k === "DOC") {
      var at = String(x.at || "").split(/\n+/).map(function (s) { return s.trim(); }).filter(Boolean), names = {};
      V.pv.PD.f.forEach(function (f) { if (f[1] !== "X") names[up(f[0])] = 1; });
      if (!up(x.n) || !up(x.s) || !at.length) { V.err = "Enter the doctor's name, specialty and at least one hospital or clinic."; return rer(); }
      var bad = at.filter(function (n) { return !names[up(n)]; }); if (bad.length) { V.err = "Not in the lists: " + bad.join(", ") + ". Add the hospital or clinic first, or check the spelling."; return rer(); }
      var rec = { n: up(x.n), s: up(x.s), sub: up(x.sub), at: at };
      return pvSave(function (n) {
        if (x.orig && x.added) n.dadd = n.dadd.filter(function (d) { return d.n.toUpperCase() + "|" + d.s.toUpperCase() !== x.orig; });
        else if (x.orig && n.ddel.indexOf(x.orig) < 0) n.ddel.push(x.orig);
        n.dadd.push(rec);
      }, x.orig ? "Doctor updated" : "Doctor added");
    }
    if (!String(x.n || "").trim() || !x.r || !up(x.p) || !up(x.c)) { V.err = "Enter the name, region, province and city."; return rer(); }
    var nk = PG.fkey(x.k, x.n);
    if (nk !== x.orig && findF(nk)) { V.err = "That name is already in " + kindName(x.k) + "."; return rer(); }
    return pvSave(function (n) {
      var rec = { n: String(x.n).trim(), k: x.k, r: x.r, p: up(x.p), c: up(x.c) };
      if (x.orig && x.added) { n.fadd = n.fadd.filter(function (a) { return PG.fkey(a.k, a.n) !== x.orig; }); n.fadd.push(rec); }
      else if (x.orig) n.fset[x.orig] = { n: rec.n, r: rec.r, p: rec.p, c: rec.c };
      else n.fadd.push(rec);
    }, x.orig ? "Updated" : "Added to " + kindName(x.k));
  }
  /* rebuild from Maxicare's Excel files, the same way data-src/build_providers.py does */
  var XLSX_LIB = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js", xlsxP = null;
  function xlsx() { if (window.XLSX) return Promise.resolve(window.XLSX); if (!xlsxP) xlsxP = new Promise(function (ok, no) { var sc = document.createElement("script"); sc.src = XLSX_LIB; sc.onload = function () { window.XLSX ? ok(window.XLSX) : no(new Error("xlsx")); }; sc.onerror = function () { xlsxP = null; no(new Error("The Excel reader didn't load. Check your connection.")); }; document.head.appendChild(sc); }); return xlsxP; }
  function sheets(file) { return xlsx().then(function (X) { return file.arrayBuffer().then(function (b) { var wb = X.read(b, { type: "array" }); return wb.SheetNames.map(function (n) { return { name: n, rows: X.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: "" }) }; }); }); }); }
  function norm(s) { return String(s || "").toUpperCase().replace(/Ñ/g, "N").replace(/\b(INC|INCORPORATED|CORPORATION|CORP|CO|OPC|LTD)\b\.?/g, " ").replace(/[^A-Z0-9]/g, ""); }
  function clean(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }
  var PCC_ALIAS = { TERRAZADASMA: "DASMARINAS", LAGUNA: "NUVALI", CEBUSKYRISE: "SKYRISE", SOMOBACOOR: "SOMO", ROBINSONSLASPINAS: "LASPINAS" };
  function buildLists() {
    var up = V.up; if (!up.H && !up.C && !up.D && !up.DOC) { V.err = "Choose at least one Excel file."; return rer(); }
    if (!V.pv) { V.err = "Wait for the current lists to load."; return rer(); }
    var base = V.pv.base, oldPD = base.PD, oldDD = base.DD, assets = null;
    V.busy = true; V.building = "Reading the Excel files…"; rer();
    var jobs = ["H", "C", "D", "DOC"].map(function (k) { return up[k] ? sheets(up[k]) : Promise.resolve(null); });
    Promise.all(jobs.concat([window.claude.use("assets")])).then(function (x) {
      assets = x[4]; if (!assets) throw new Error("File storage isn't available here.");
      var regions = [], fac = [];
      var reg = function (r) { r = clean(r).toUpperCase(); if (r === "ARMM") r = "BARMM"; r = r || "UNKNOWN"; var i = regions.indexOf(r); if (i < 0) { regions.push(r); i = regions.length - 1; } return i; };
      var counts = {};
      ["H", "C", "D"].forEach(function (k, j) {
        if (x[j]) {
          var n0 = fac.length;
          x[j][0].rows.slice(1).forEach(function (r) { if (!r[0] || /DO NOT USE/i.test(r[0])) return; var region = clean(r[1]).toUpperCase(); fac.push([clean(r[0]), k, reg(region), clean(r[2]).toUpperCase() || (region === "NCR" ? "METRO MANILA" : ""), clean(r[3]).toUpperCase()]); });
          counts[k] = fac.length - n0;
          if (!counts[k]) throw new Error("No rows found in the " + kindName(k).toLowerCase() + " file. Is it the right file?");
        } else oldPD.f.forEach(function (f) { if (f[1] === k) fac.push([f[0], f[1], reg(oldPD.regions[f[2]]), f[3], f[4]]); });
      });
      oldPD.f.forEach(function (f) { if (f[1] === "P") fac.push([f[0], f[1], reg(oldPD.regions[f[2]]), f[3], f[4]]); }); // PCCs come from Maxicare's PCC guide, not these files
      var doctors;
      if (x[3]) {
        V.building = "Matching physicians to hospitals and clinics…"; rer();
        var byname = {}, pcc = fac.map(function (f, i) { return f[1] === "P" ? { i: i, n: norm(f[0]) } : null; }).filter(Boolean), specs = [], docs = {}, order = [];
        fac.forEach(function (f, i) { var n = norm(f[0]); (byname[n] = byname[n] || []).push(i); });
        x[3].forEach(function (ws) {
          var sreg = ws.name.toUpperCase();
          ws.rows.slice(1).forEach(function (r) {
            if (!r[0] || !r[3]) return;
            var n = norm(r[3]), hits = byname[n] || [], m = /^PRIMARYCARE(CLINIC|CENTER)(.+)$/.exec(n);
            if (m) { var key = PCC_ALIAS[m[2]] || m[2], p = pcc.filter(function (q) { return q.n.indexOf(key) > -1; })[0]; if (p) hits = [p.i]; }
            if (hits.length > 1) { var same = hits.filter(function (i) { return regions[fac[i][2]] === sreg; }); hits = same.length ? same : hits; }
            if (!hits.length) return;
            var sp = clean(r[1]).toUpperCase() || "GENERAL PRACTICE"; if (specs.indexOf(sp) < 0) specs.push(sp);
            var k = clean(r[0]).toUpperCase() + "|" + sp, d = docs[k];
            if (!d) { d = docs[k] = [clean(r[0]).toUpperCase(), specs.indexOf(sp), clean(r[2]).toUpperCase(), {}]; order.push(k); }
            hits.forEach(function (i) { d[3][i] = 1; });
          });
        });
        doctors = { specs: specs, d: order.map(function (k) { var d = docs[k]; return [d[0], d[1], d[2], Object.keys(d[3]).map(Number).sort(function (a, b) { return a - b; })]; }) };
        if (!doctors.d.length) throw new Error("No physicians matched a hospital or clinic. Is it the right file?");
      } else { // keep the physicians, pointing them at the same places in the new lists
        var at = {}; fac.forEach(function (f, i) { var k = f[1] + "|" + f[0]; if (!(k in at)) at[k] = i; });
        doctors = { specs: oldDD.specs.slice(), d: oldDD.d.map(function (d) { return [d[0], d[1], d[2], d[3].map(function (i) { var f = oldPD.f[i]; return f ? at[f[1] + "|" + f[0]] : null; }).filter(function (i) { return i != null; })]; }).filter(function (d) { return d[3].length; }) };
      }
      var asOf = clean(V.asOf) || new Date().toLocaleDateString("en-PH", { month: "short", year: "numeric" });
      var pj = { asOf: asOf, regions: regions, f: fac }, dj = { asOf: asOf, specs: doctors.specs, d: doctors.d };
      V.building = "Saving the new lists…"; rer();
      return Promise.all([assets.upload(new Blob([JSON.stringify(pj)], { type: "application/json" }), { type: "application/json" }), assets.upload(new Blob([JSON.stringify(dj)], { type: "application/json" }), { type: "application/json" })])
        .then(function (r) {
          PG.provCache(r[0].id, pj); PG.provCache(r[1].id, dj);
          var sum = fac.filter(function (f) { return f[1] === "H"; }).length + " hospitals, " + fac.filter(function (f) { return f[1] === "C"; }).length + " clinics, " + fac.filter(function (f) { return f[1] === "D"; }).length + " dental clinics, " + dj.d.length + " doctors";
          return PG.provUpdate(function (n) { n.src = { p: { id: r[0].id, url: r[0].url }, d: { id: r[1].id, url: r[1].url }, asOf: asOf, at: new Date().toISOString(), by: myName(), sum: sum }; n.at = n.src.at; n.by = n.src.by; })
            .then(function () { V.up = {}; V.asOf = ""; V.busy = false; V.building = ""; say("New lists saved: " + sum); pvLoad(true); });
        });
    }).catch(function (err) { try { console.warn("[pgsetup] build", err && err.stack); } catch (e2) { /* ok */ } V.busy = false; V.building = ""; V.err = (err && err.message) || "The lists couldn't be built."; rer(); });
  }

  function rer() { if (S.view === "pgsetup") { var y = window.scrollY; render(); window.scrollTo(0, y); } }

  /* ---------- events ---------- */
  var app = document.getElementById("app");
  app.addEventListener("mousedown", function (ev) { if (ev.target.closest && ev.target.closest("[data-pgscmd],[data-pgshold]")) ev.preventDefault(); }, true);
  var lastRange = null;
  function keepSel() { // the toolbar's lists and color boxes take the focus: remember the editor's selection first
    var s = window.getSelection && window.getSelection(); if (!s || !s.rangeCount) return;
    var n = s.anchorNode, box = n && (n.nodeType === 1 ? n : n.parentElement); if (box && box.closest && box.closest("#pgsBody,#pgsSig")) lastRange = s.getRangeAt(0).cloneRange();
  }
  ["pointerdown", "mousedown", "focusin", "keydown"].forEach(function (k) { app.addEventListener(k, function (ev) { if (ev.target.closest && ev.target.closest(".pgs-tb")) keepSel(); }, true); });
  document.addEventListener("selectionchange", function () {
    var s = window.getSelection && window.getSelection(); if (!s || !s.rangeCount) return;
    var n = s.anchorNode, box = n && (n.nodeType === 1 ? n : n.parentElement); if (box && box.closest && box.closest("#pgsBody,#pgsSig")) lastRange = s.getRangeAt(0).cloneRange();
  });
  function inBody(id) {
    var ed = document.getElementById(id || "pgsBody"); if (!ed) return null;
    var s = window.getSelection(), here = s && s.rangeCount && ed.contains(s.getRangeAt(0).commonAncestorContainer);
    ed.focus(); // a toolbar list or color box took the focus: put the editor's last selection back
    if (!here && lastRange && ed.contains(lastRange.startContainer)) { s.removeAllRanges(); s.addRange(lastRange); }
    return ed;
  }
  function edited(ed) { if (ed.id === "pgsSig") P.sig = ed.innerHTML; else { P.d.body = ed.innerHTML; markDirty(); } }
  // Font, size and colors go on a styled <span> (sizes in px, so Outlook shows them as picked). PG.clean keeps only
  // safe styles when it's saved.
  function fmt(kind, val, id) {
    var ed = inBody(id); if (!ed || !val) return;
    var sel = window.getSelection(); if (!sel.rangeCount || sel.isCollapsed) { say("Select some text first."); return; }
    var prop = { font: "fontFamily", size: "fontSize", color: "color", hilite: "backgroundColor" }[kind]; if (!prop) return;
    var r = sel.getRangeAt(0); if (!ed.contains(r.commonAncestorContainer)) return;
    // Each piece of selected text gets its own styled <span>, so paragraphs, lists, bold, underline and links around it
    // stay as they are (the browser's own font commands can undo nearby formatting).
    var texts = [], w = document.createTreeWalker(r.commonAncestorContainer.nodeType === 3 ? r.commonAncestorContainer.parentNode : r.commonAncestorContainer, NodeFilter.SHOW_TEXT), t;
    while ((t = w.nextNode())) if (r.intersectsNode(t) && t.data.length) texts.push(t);
    var first = null, last = null;
    texts.forEach(function (n) {
      var a = n === r.startContainer ? r.startOffset : 0, b = n === r.endContainer ? r.endOffset : n.data.length;
      if (b <= a) return;
      if (b < n.data.length) n.splitText(b);
      if (a > 0) n = n.splitText(a);
      if (!n.data.trim() && !(n.parentNode && /^(SPAN|B|I|U|S|A|STRONG|EM)$/.test(n.parentNode.tagName))) return; // spaces between paragraphs
      var sp = document.createElement("span"); sp.style[prop] = kind === "size" ? val + "px" : val;
      n.parentNode.insertBefore(sp, n); sp.appendChild(n);
      first = first || sp; last = sp;
    });
    if (first) { var nr = document.createRange(); nr.setStartBefore(first); nr.setEndAfter(last); sel.removeAllRanges(); sel.addRange(nr); }
    lastRange = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : lastRange;
    edited(ed);
  }
  app.addEventListener("click", function (ev) {
    if (S.view !== "pgsetup") return;
    var cm = ev.target.closest && ev.target.closest("[data-pgscmd]"), ph = ev.target.closest && ev.target.closest("[data-pgshold]");
    if (cm || ph) {
      ev.stopPropagation(); ev.preventDefault(); if (!canEdit()) return;
      var tgt = cm && cm.getAttribute("data-target"), ed = inBody(tgt); if (!ed) return;
      try {
        if (ph) document.execCommand("insertText", false, "{{" + ph.getAttribute("data-pgshold") + "}}");
        else if (cm.getAttribute("data-pgscmd") === "link") { var u = (window.prompt ? window.prompt("Link address (https:// or mailto:)", "https://") : "") || ""; if (/^(https:\/\/|mailto:|tel:)/i.test(u.trim())) document.execCommand("createLink", false, u.trim()); else if (u) say("Links must start with https://, mailto: or tel:"); }
        else if (cm.getAttribute("data-pgscmd") === "heading") { var blk = document.queryCommandValue("formatBlock"); document.execCommand("formatBlock", false, /^h3$/i.test(blk) ? "<p>" : "<h3>"); }
        else if (cm.getAttribute("data-pgscmd") === "removeFormat") { document.execCommand("removeFormat", false, null); }
        else document.execCommand(cm.getAttribute("data-pgscmd"), false, null);
      } catch (err) { /* older browsers */ }
      edited(ed);
      return;
    }
    var tv = ev.target.closest && ev.target.closest("[data-pgv]");
    if (tv) { ev.stopPropagation(); ev.preventDefault(); return provClick(tv.getAttribute("data-pgv"), tv); }
    var t = ev.target.closest && ev.target.closest("[data-pgs]"); if (!t) return;
    ev.stopPropagation(); ev.preventDefault();
    var a = t.getAttribute("data-pgs"), v = t.getAttribute("data-v"), co = t.getAttribute("data-co"), d = P.d;
    P.err = a === "ask" || a === "noconfirm" ? P.err : "";
    if (a === "sec") P.sec = v;
    else if (a === "pick") { if (P.dirty && !(P.co === co && P.type === v)) say("Unsaved changes were left out"); P.co = co; P.type = v; P.opt = ""; P.dkey = ""; P.confirm = ""; P.newType = ""; }
    else if (a === "tab") { if (P.dirty && P.tab !== v) say("Unsaved changes were left out"); P.tab = v; P.dkey = ""; }
    else if (a === "ask") P.confirm = v;
    else if (a === "noconfirm") P.confirm = "";
    else if (a === "addco") return addCompany(P.newCo);
    else if (a === "cotype") { P.newCoTypes = P.newCoTypes.indexOf(v) > -1 ? P.newCoTypes.filter(function (x) { return x !== v; }) : P.newCoTypes.concat([v]); return rer(); }
    else if (a === "addtype") { var ti = [].slice.call(document.querySelectorAll('[data-pgsn="type"]')).filter(function (x) { return x.getAttribute("data-co") === co; })[0]; return addType(co, ti ? ti.value : P.newType); }
    else if (a === "delco") return delCompany(v);
    else if (a === "deltype") return delType(co, v);
    else if (a === "renco") { P.ren = { k: "co:" + v, v: v }; P.confirm = ""; return rer(); }
    else if (a === "rentype") { P.ren = { k: "ty:" + co + "|" + v, v: v }; P.confirm = ""; return rer(); }
    else if (a === "rensave") return rename();
    else if (a === "rencancel") { P.ren = null; return rer(); }
    else if (a === "restore") return restore(v);
    else if (a === "discard") P.dkey = "";
    else if (a === "rtable") d.table = v;
    else if (a === "tcoladd") { d.cols.push("Plan " + (d.cols.length + 1)); d.rows.forEach(function (r) { r.vals = r.vals || []; r.vals.length = d.cols.length - 1; r.vals.push(""); }); markDirty(); }
    else if (a === "tcoldel") { d.cols.splice(+v, 1); d.rows.forEach(function (r) { (r.vals || []).splice(+v, 1); }); markDirty(); }
    else if (a === "trowadd") { d.rows.push({ label: "", vals: d.cols.map(function () { return ""; }) }); markDirty(); }
    else if (a === "trowdel") { d.rows.splice(+v, 1); markDirty(); }
    else if (a === "trowup") { var ri = +v; if (ri > 0) { var tr = d.rows[ri]; d.rows[ri] = d.rows[ri - 1]; d.rows[ri - 1] = tr; markDirty(); } }
    else if (a === "savetable") {
      var to = tableOut();
      if (to.cols.some(function (c) { return !c; })) { P.err = "Give every plan column a name."; return rer(); }
      if (!to.rows.length) { P.err = "Add at least one row with a label."; return rer(); }
      if (to.rows.every(function (r) { return r.vals.every(function (x) { return !x; }); })) { P.err = "Type the rates in first."; return rer(); }
      return save(function (n) { setProd(n, P.opt, "rtable", to); }, "Rate table saved. New proposals include it now.");
    }
    else if (a === "deltable") return save(function (n) { setProd(n, P.opt, "rtable", null); }, P.opt ? "This option uses the every-option table again" : "Rate table removed");
    else if (a === "saverates") {
      var bad = ["individual", "family"].filter(function (t) { return !PG.goodTable(d[t]); });
      if (bad.length) { P.err = "Every rate must be a number above zero. Check the " + bad.join(" and ") + " table."; return rer(); }
      if (d.plans.some(function (pl) { return !String(pl.n || "").trim() || !(+pl.mbl > 0); })) { P.err = "Each plan needs a name and a benefit limit."; return rer(); }
      var qp = +d.qpct; if (!(qp > 0 && qp < 100)) { P.err = "The quarterly % must be between 1 and 99."; return rer(); }
      var R0 = PG.rates0();
      return save(function (n) {
        var same = JSON.stringify([d.individual, d.family, d.plans.map(function (pl) { return [pl.n.trim(), +pl.mbl, pl.room.trim()]; }), qp]) === JSON.stringify([R0.individual, R0.family, R0.plans.map(function (pl) { return [pl.n, pl.mbl, pl.room]; }), 28]);
        if (same) delete n.rates;
        else n.rates = { individual: d.individual, family: d.family, plans: d.plans.map(function (pl) { return { n: pl.n.trim().slice(0, 40), mbl: Math.round(+pl.mbl), room: pl.room.trim().slice(0, 40) }; }), qpct: qp };
      }, "Rates saved. New proposals use them now.");
    }
    else if (a === "resetrates") return save(function (n) { delete n.rates; }, "Back to the built-in 2026 rates");
    // form
    else if (a === "fadd") { d.fields.push({ id: uid(), label: "", type: "text", req: false }); markDirty(); }
    else if (a === "fdel") { d.fields.splice(+v, 1); markDirty(); }
    else if (a === "fup" || a === "fdown") { var i = +v, j = a === "fup" ? i - 1 : i + 1; if (j >= 0 && j < d.fields.length) { var x = d.fields[i]; d.fields[i] = d.fields[j]; d.fields[j] = x; markDirty(); } }
    else if (a === "savefrom") {
      var F = d.fields.filter(function (f) { return String(f.label || "").trim(); }).map(function (f) { var o = { id: f.id, label: String(f.label).trim().slice(0, 80), type: f.type || "text", req: !!f.req }; if (o.type === "select") o.opts = (f.opts || []).filter(Boolean).slice(0, 40); return o; });
      if (F.some(function (f) { return f.type === "select" && !f.opts.length; })) { P.err = "Add the choices for each \"Pick from a list\" question."; return rer(); }
      if (F.filter(function (f) { return f.type === "location"; }).length > 1) { P.err = "One location question is enough."; return rer(); }
      var labs = F.map(function (f) { return f.label.toLowerCase(); }); if (labs.some(function (l, i) { return labs.indexOf(l) !== i; })) { P.err = "Two questions have the same label. Give each its own."; return rer(); }
      return save(function (n) { setProd(n, "", "form", F.length ? F : null); setProd(n, "", "own", d.own || null); }, "Form saved. The generator asks these questions now.");
    }
    // options
    else if (a === "oadd") { d.opts.push({ id: "o" + uid(), n: "" }); markDirty(); }
    else if (a === "odel") { d.opts.splice(+v, 1); markDirty(); }
    else if (a === "saveopts") {
      var O = d.opts.filter(function (o) { return String(o.n || "").trim(); }).map(function (o) { return { id: o.id, n: String(o.n).trim().slice(0, 60) }; });
      return save(function (n) {
        setProd(n, "", "opts", O.length ? O : null); setProd(n, "", "hideOpts", d.hide.length ? d.hide : null);
        Object.keys(n.prod).forEach(function (k) { var m = k.split("|"); if (m.length === 3 && m[0] === P.co && m[1] === P.type && !O.some(function (o) { return o.id === m[2]; }) && !PG.builtinOpts.some(function (o) { return o.id === m[2]; })) delete n.prod[k]; });
      }, "Plan options saved");
    }
    // email
    else if (a === "preview") { d.body = currentBody(); P.preview = !P.preview; }
    else if (a === "savetpl") {
      var body = currentBody(), subj = String(d.subject || "").trim();
      if (!subj) { P.err = "The subject can't be empty."; return rer(); }
      if (!body.replace(/<[^>]+>/g, "").trim()) { P.err = "The email can't be empty."; return rer(); }
      if (!/\{\{\s*client name\s*\}\}/i.test(body)) say("Tip: add {{Client name}} so the email greets the client by name");
      d.body = body;
      return save(function (n) { setProd(n, P.opt, "tpl", { subject: subj.slice(0, 200), body: body }); }, "Template saved. New proposals use it now.");
    }
    else if (a === "resettpl") return save(function (n) { setProd(n, P.opt, "tpl", null); }, P.opt ? "This option uses the every-option template again" : "Back to the built-in template");
    // files
    else if (a === "iup" || a === "idown") { var p = +v, q = a === "iup" ? p - 1 : p + 1; if (q >= 0 && q < d.items.length) { var y = d.items[p]; d.items[p] = d.items[q]; d.items[q] = y; markDirty(); } }
    else if (a === "idel") { d.items.splice(+v, 1); markDirty(); }
    else if (a === "iadd") {
      var pick = P.add; if (!pick) { P.err = "Choose a file to add."; return rer(); }
      if (pick === "gen") d.items.push({ t: "gen" });
      else if (pick.indexOf("repo:") === 0) { var r = repoRow(pick.slice(5)); if (r) d.items.push({ t: "repo", id: r.id, label: r.name.replace(/\.[a-z0-9]{1,6}$/i, "") }); }
      else { var s = PG.staticFiles()[+pick.slice(5)]; if (s) d.items.push(clone(s)); }
      P.add = ""; markDirty();
    }
    else if (a === "savefiles") {
      var I = d.items.map(function (it) { var o = { t: it.t }; if (it.t === "repo") { o.id = it.id; o.label = String(it.label || itemLabel(it)).trim().slice(0, 140); } else if (it.t === "path") { o.path = it.path || ""; o.label = String(it.label || itemLabel(it)).trim().slice(0, 140); if (it.b64) o.b64 = true; if (it.mime) o.mime = it.mime; } return o; });
      return save(function (n) { setProd(n, P.opt, "files", I); }, "Attachments saved. New proposals attach these now.");
    }
    else if (a === "resetfiles") return save(function (n) { setProd(n, P.opt, "files", null); }, P.opt ? "This option uses the every-option list again" : "Back to the built-in list");
    // signature
    else if (a === "sigedit") { P.sigEdit = true; P.sig = null; }
    else if (a === "sigcancel") { P.sigEdit = false; P.sig = null; }
    else if (a === "sigsave") {
      var el = document.getElementById("pgsSig"), sg = PG.clean(el ? el.innerHTML : P.sig || "");
      if (!sg.replace(/<[^>]+>/g, "").trim()) { P.err = "The signature can't be empty."; return rer(); }
      return save(function (n) { n.signature = sg === PG.clean(PG.sig) ? null : sg; if (n.signature == null) delete n.signature; }, "Signature saved for every email").then(function (ok) { if (ok) { P.sigEdit = false; P.sig = null; rer(); } });
    }
    else if (a === "sigreset") return save(function (n) { delete n.signature; }, "Back to the built-in signature");
    rer();
  }, true);
  function markDirty() { P.dirty = true; }
  app.addEventListener("input", function (ev) {
    if (S.view !== "pgsetup") return;
    var t = ev.target; if (!t || !t.getAttribute) return;
    if (t.id === "pgsBody") { P.d.body = t.innerHTML; markDirty(); return; }
    if (t.id === "pgsSig") { P.sig = t.innerHTML; return; }
    var vi = t.getAttribute("data-pgvi"); if (vi === "q") { V.q = t.value; clearTimeout(V.qt); V.qt = setTimeout(function () { var el = document.activeElement, pos = el && el.selectionStart; rer(); var b = document.querySelector('[data-pgvi="q"]'); if (b) { b.focus(); try { b.setSelectionRange(pos, pos); } catch (err) { /* ok */ } } }, 350); return; } if (vi === "asOf") { V.asOf = t.value; return; }
    var ve = t.getAttribute("data-pgve"); if (ve && V.edit) { V.edit[ve] = t.value; return; }
    var n = t.getAttribute("data-pgsn"); if (n === "co") { P.newCo = t.value; return; } if (n === "type") { P.newType = t.value; P.newTypeCo = t.getAttribute("data-co"); return; } if (n === "ren" && P.ren) { P.ren.v = t.value; return; } if (n === "cotypes") { P.newCoMore = t.value; var w = document.getElementById("pgsCoWill"); if (w) w.innerHTML = willAdd(); return; }
    var a = t.getAttribute("data-pgsi"); if (!a || !P.d) return;
    var i = +t.getAttribute("data-i"), d = P.d;
    if (a === "flabel") d.fields[i].label = t.value;
    else if (a === "fopts") d.fields[i].opts = t.value.split(",").map(function (s) { return s.trim(); }).filter(Boolean);
    else if (a === "oname") d.opts[i].n = t.value;
    else if (a === "subject") d.subject = t.value;
    else if (a === "ilabel") d.items[i].label = t.value;
    else if (a === "rate") { var nv = Math.round(+t.value); d[d.table][+t.getAttribute("data-b")][+t.getAttribute("data-p")][+t.getAttribute("data-m")] = t.value === "" ? 0 : nv; }
    else if (a === "pname") d.plans[i].n = t.value;
    else if (a === "pmbl") d.plans[i].mbl = +t.value;
    else if (a === "proom") d.plans[i].room = t.value;
    else if (a === "qpct") d.qpct = t.value;
    else if (a === "ttitle") d.title = t.value;
    else if (a === "tcorner") d.corner = t.value;
    else if (a === "tnote") d.note = t.value;
    else if (a === "tcol") d.cols[i] = t.value;
    else if (a === "trow") d.rows[i].label = t.value;
    else if (a === "tval") { d.rows[i].vals = d.rows[i].vals || []; d.rows[i].vals[+t.getAttribute("data-c")] = t.value; }
    else return;
    markDirty();
  }, true);
  app.addEventListener("change", function (ev) {
    if (S.view !== "pgsetup") return;
    var t = ev.target; if (!t || !t.getAttribute) return;
    var fk = t.getAttribute("data-pgsfmt");
    if (fk) { if (canEdit()) fmt(fk, t.value, t.getAttribute("data-target")); if (t.tagName === "SELECT") t.value = ""; return; }
    var sl = t.getAttribute("data-pgs-sel");
    if (sl === "opt") { P.opt = t.value; P.dkey = ""; return rer(); }
    if (sl === "add") { P.add = t.value; return; }
    if (t.getAttribute("data-pgsup")) return uploadNew(t);
    if (t.getAttribute("data-pgvs") === "reg") { V.reg = t.value; return rer(); }
    var vf = t.getAttribute("data-pgvf"); if (vf) { V.up[vf] = t.files && t.files[0] || null; return rer(); }
    var ve = t.getAttribute("data-pgve"); if (ve && V.edit) { V.edit[ve] = t.value; return; }
    var a = t.getAttribute("data-pgsi"); if (!a || !P.d) return;
    var i = +t.getAttribute("data-i"), d = P.d;
    if (a === "ftype") { d.fields[i].type = t.value; markDirty(); return rer(); }
    if (a === "freq") d.fields[i].req = t.checked;
    else if (a === "own") d.own = t.checked;
    else if (a === "ohide") { var id = t.getAttribute("data-v"); d.hide = d.hide.filter(function (x) { return x !== id; }); if (!t.checked) d.hide.push(id); }
    else return;
    markDirty(); rer();
  }, true);
  app.addEventListener("keydown", function (ev) {
    if (S.view !== "pgsetup" || ev.key !== "Enter") return;
    if (ev.target && ev.target.getAttribute && ev.target.getAttribute("data-pgvi") === "q") { ev.preventDefault(); return rer(); }
    var n = ev.target && ev.target.getAttribute && ev.target.getAttribute("data-pgsn"); if (!n) return;
    ev.preventDefault(); if (n === "ren") return rename(); if (n === "co" || n === "cotypes") addCompany(P.newCo); else addType(ev.target.getAttribute("data-co"), ev.target.value);
  }, true);
  function uploadNew(input) {
    var f = input.files && input.files[0]; input.value = ""; if (!f) return;
    var Z = window.Z1Files;
    if (!Z || !Z.upload || (Z.ready && !Z.ready())) { P.err = "Uploading isn't available here. Upload it in Settings > Files, then add it from the list."; return rer(); }
    var folder = Z.folder ? Z.folder("Proposal files", "proposal-files") : "";
    say("Uploading " + f.name + "…");
    Z.upload([f], { folder: folder, done: function (row) {
      if (!row || !row.id || !P.d || !P.d.items) return;
      P.d.items.push({ t: "repo", id: row.id, label: row.name.replace(/\.[a-z0-9]{1,6}$/i, "") }); markDirty(); rer();
      say(row.name + " added. Press Save the attachments to keep it.");
    }, failed: function (m) { P.err = f.name + ": " + m; rer(); } });
  }

  /* ---------- hook into the page: a tab next to Proposal generator ---------- */
  var st = document.createElement("style"); st.textContent = "@media (max-width:860px){.pgs-grid{grid-template-columns:minmax(0,1fr)!important}}"; document.head.appendChild(st);
  (function () {
    var grp = NAV.filter(function (g) { return g[1].some(function (it) { return it[0] === "propgen"; }); })[0];
    if (grp && !grp[1].some(function (it) { return it[0] === "pgsetup"; })) grp[1].splice(grp[1].findIndex(function (it) { return it[0] === "propgen"; }) + 1, 0, ["pgsetup", "Proposal setup"]);
  })();
  VIEWS.pgsetup = vSetup;
  if (S.view === "pgsetup") render(); else if (typeof renderNav === "function") renderNav();
})();
