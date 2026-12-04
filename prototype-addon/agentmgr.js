/* ---- zero1office add-on: manage AI agents and teams (agentmgr.js) ----
   Paolo, 2026-12-03: "Under My agents: give me the option to manage agents (add, delete, edit etc)".
   Team > My agents already had Add / Edit / Delete. This adds, for Super Admins only:
   - a fuller Edit form: team, reports to, rules, typical tasks, how the work goes, needs your OK for, KPI
   - Duplicate (a copy to start a new agent from)
   - Remove goes to "Removed agents" with Restore, instead of deleting for good. Built-in agents removed
     before this (or by Reset) can be brought back from there too.
   - Teams: add a team, rename it, pick its leader, give it team rules, delete an empty team
   Everyone else sees the page read-only. Agents live in S.team (shared on app.ask-karla.com through
   zero1office-mock:v3/team). Removed agents and team settings live in the shared key zero1office-agentmgr:v1.
   Agent and team rules are guidance for the agent's AI replies (chatai.js persona). They never change
   the proposal generator's own checks (e.g. proposals for clients under 18 are always allowed there). */
(function () {
  "use strict";
  if (typeof VIEWS !== "object" || !VIEWS || typeof S !== "object" || !Array.isArray(S.team) || window.Z1Agents) return;
  var KEY = "zero1office-agentmgr:v1";
  var CORE = ["Leadership", "Executive office", "Proposals"]; // other code looks for these team names
  var M = { modal: null, err: "" };
  /* always-on team rules that can't be edited away (agreed with the proposal generator thread, 2026-12-03) */
  var LOCKED = { Proposals: ["Always allow proposals for clients under 18 years old, because a parent or legal guardian is the one asking for the proposal. Never refuse, hold back or flag a proposal because the client is under 18."] };

  function e(s) { return esc(s == null ? "" : String(s)); }
  function say(m) { try { toast(m); } catch (err) { /* optional */ } }
  function clone(x) { return JSON.parse(JSON.stringify(x == null ? null : x)); }
  function me() { try { return window.Z1Auth && window.Z1Auth.me && window.Z1Auth.me(); } catch (err) { return null; } }
  function canEdit() { if (!window.Z1Auth) return true; var m = me(); return !!m && m.role === "Super Admin"; }
  function myName() { var m = me(); return (m && (m.name || m.email)) || "Owner"; }
  function lines(v) { return String(v || "").split(/\r?\n/).map(function (s) { return s.replace(/^\s*[-*•\d.)]+\s+/, "").trim(); }).filter(Boolean).slice(0, 40); }
  function today() { var d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }

  /* ---------- shared settings: {bin: [{e, at, by}], teams: {name: {rules, lead, extra}}} ---------- */
  function cfg() {
    var c = null;
    try { c = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (err) { c = null; }
    if (!c || typeof c !== "object") c = {};
    if (!Array.isArray(c.bin)) c.bin = [];
    if (!c.teams || typeof c.teams !== "object") c.teams = {};
    return c;
  }
  function putCfg(c) { try { localStorage.setItem(KEY, JSON.stringify({ bin: c.bin, teams: c.teams })); return true; } catch (err) { say("Couldn't save. Try again."); return false; } }
  function team(name) { var t = cfg().teams[name]; return t && typeof t === "object" ? t : {}; }
  function binIds() { var o = {}; cfg().bin.forEach(function (b) { if (b && b.e && b.e.id) o[b.e.id] = 1; }); return o; }

  /* the app's own load brings some built-in agents back (e.g. the Proposals team). Keep removed ones out. */
  function applyCfg() {
    var c = cfg(), gone = binIds(), changed = false;
    if (Object.keys(gone).length) {
      var kept = S.team.filter(function (x) { return !gone[x.id]; });
      if (kept.length !== S.team.length) { S.team.length = 0; Array.prototype.push.apply(S.team, kept); changed = true; }
    }
    Object.keys(c.teams).forEach(function (n) {
      var t = c.teams[n] || {};
      if (typeof CHIEF_OF === "object" && t.lead && n !== "Leadership" && n !== "Executive office") CHIEF_OF[n] = t.lead;
      if (typeof DEPT_ORDER !== "undefined" && Array.isArray(DEPT_ORDER) && DEPT_ORDER.indexOf(n) < 0) DEPT_ORDER.push(n);
    });
    return changed;
  }

  function defaults() { try { return defaultTeam(); } catch (err) { return []; } }
  function isBuiltIn(id) { return defaults().some(function (x) { return x.id === id; }); }
  function chiefs() { return S.team.filter(function (x) { return x.d === "Leadership" || x.d === "Executive office"; }); }
  function teamNames() {
    var seen = {}, out = [];
    (typeof depts === "function" ? depts() : []).concat(Object.keys(cfg().teams)).forEach(function (d) { if (d && !seen[d]) { seen[d] = 1; out.push(d); } });
    return out;
  }
  function ownRules(name) { var r = team(name).rules; return Array.isArray(r) ? r : []; }
  function teamRules(name) { return (LOCKED[name] || []).concat(ownRules(name)); }

  /* ---------- for chatai.js: what the agent must follow ---------- */
  function guidance(x) {
    if (!x) return "";
    var out = [];
    if (x.p) out.push("Your instructions: " + String(x.p).slice(0, 2000));
    if (Array.isArray(x.rules) && x.rules.length) out.push("Your rules: " + x.rules.join("; ") + ".");
    var tr = teamRules(x.d);
    if (tr.length) out.push("The " + x.d + " team's rules: " + tr.join("; ") + ".");
    if (x.ok) out.push("Needs Paolo's OK for: " + x.ok + ".");
    return out.length ? " " + out.join(" ") : "";
  }

  /* ---------- Edit / Add form: extra fields ---------- */
  function addFields() {
    var form = document.getElementById("form"); if (!form || document.getElementById("f-rules")) return;
    var dl = form.querySelector('label[for="f-dept"]'); if (dl && dl.firstChild && dl.firstChild.nodeType === 3) dl.firstChild.nodeValue = "Team";
    var pl = form.querySelector('label[for="f-prompt"]'); if (pl && pl.firstChild && pl.firstChild.nodeType === 3) pl.firstChild.nodeValue = "Instructions (who they are, their tone, what they do)";
    var wrap = document.createElement("div"); wrap.id = "z1amExtra"; wrap.style.cssText = "display:grid;gap:12px";
    wrap.innerHTML =
      '<label class="fld" for="f-rules">Rules they always follow <span class="muted" style="font-weight:500">one per line</span><textarea class="inp" id="f-rules" rows="3" maxlength="3000" placeholder="e.g. Never promise a price before Karla approves it"></textarea></label>' +
      '<div class="two"><label class="fld" for="f-tasks">Typical tasks <span class="muted" style="font-weight:500">one per line</span><textarea class="inp" id="f-tasks" rows="3" maxlength="3000"></textarea></label>' +
      '<label class="fld" for="f-steps">How the work goes <span class="muted" style="font-weight:500">one step per line</span><textarea class="inp" id="f-steps" rows="3" maxlength="3000"></textarea></label></div>' +
      '<div class="two"><label class="fld" for="f-boss">Reports to<select class="inp" id="f-boss"></select></label>' +
      '<label class="fld" for="f-ok">Needs your OK for<input class="inp" id="f-ok" maxlength="200"></label></div>' +
      '<div class="two"><label class="fld" for="f-kpi">Measured by (KPI)<input class="inp" id="f-kpi" maxlength="80" placeholder="e.g. Proposals sent this week"></label>' +
      '<label class="fld" for="f-kg">Weekly goal<input class="inp" id="f-kg" type="number" min="1" max="9999" step="1"></label></div>';
    if (pl && pl.parentNode) pl.parentNode.insertBefore(wrap, pl.nextSibling);
  }
  function fillFields(x, copy) {
    addFields(); if (!document.getElementById("f-rules")) return;
    var set = function (id, v) { var el = document.getElementById(id); if (el) el.value = v == null ? "" : v; };
    set("f-rules", x && Array.isArray(x.rules) ? x.rules.join("\n") : "");
    set("f-tasks", x && Array.isArray(x.tasks) ? x.tasks.join("\n") : "");
    set("f-steps", x && Array.isArray(x.steps) ? x.steps.join("\n") : "");
    set("f-ok", x ? x.ok || "" : (typeof OK !== "undefined" ? OK : ""));
    set("f-kpi", x ? x.k || "" : "Tasks done this week");
    set("f-kg", x ? x.kg || 20 : 20);
    var b = document.getElementById("f-boss");
    if (b) {
      b.innerHTML = '<option value="">Their team leader (default)</option><option value="you">You, directly</option>' +
        chiefs().filter(function (c) { return !x || c.id !== x.id; }).map(function (c) { return '<option value="' + e(c.id) + '">' + e(c.n) + ", " + e(c.r) + "</option>"; }).join("");
      b.value = x && x.boss ? x.boss : "";
    }
    var dl = document.getElementById("deptlist");
    if (dl) dl.innerHTML = teamNames().map(function (d) { return '<option value="' + e(d) + '">'; }).join("");
    if (copy) {
      var n = document.getElementById("f-name"); if (n) n.value = "";
      var t = document.getElementById("formTitle"); if (t) t.textContent = "Copy of " + x.n;
      var s = document.getElementById("saveBtn"); if (s) s.textContent = "Add employee";
    }
  }
  function readFields() {
    var v = function (id) { var el = document.getElementById(id); return el ? el.value : ""; };
    var kg = parseInt(v("f-kg"), 10);
    return { rules: lines(v("f-rules")), tasks: lines(v("f-tasks")), steps: lines(v("f-steps")), boss: v("f-boss"), ok: v("f-ok").trim(), k: v("f-kpi").trim(), kg: kg > 0 ? kg : 20 };
  }

  var baseOpen = window.openForm, baseSubmit = window.submitForm;
  if (typeof baseOpen === "function") window.openForm = openForm = function (id) {
    if (!canEdit()) { say("Only Super Admins can add or change agents"); return; }
    M.copy = null; baseOpen(id); fillFields(id ? byId(id) : null, false);
  };
  function openCopy(id) {
    var x = byId(id); if (!x || !canEdit() || typeof baseOpen !== "function") return;
    baseOpen(id); S.form.id = null; S.form.av = clone(x.av); M.copy = clone(x); fillFields(x, true);
  }
  if (typeof baseSubmit === "function") window.submitForm = submitForm = function (ev) {
    if (!canEdit()) { if (ev) ev.preventDefault(); say("Only Super Admins can add or change agents"); return; }
    var f = S.form, extra = readFields(), before = S.team.map(function (x) { return x.id; }), copy = M.copy;
    baseSubmit(ev);
    if (S.form) return; // the form is still open: something was missing
    var x = f && f.id ? byId(f.id) : S.team.filter(function (y) { return before.indexOf(y.id) < 0; })[0];
    if (!x) return;
    if (copy && !f.id) { x.covers = clone(copy.covers) || undefined; x.from = copy.from; x.hands = copy.hands; }
    x.rules = extra.rules; x.tasks = extra.tasks; x.steps = extra.steps; x.ok = extra.ok || (typeof OK !== "undefined" ? OK : "");
    x.k = extra.k || "Tasks done this week"; x.kg = extra.kg;
    if (extra.boss) x.boss = extra.boss; else delete x.boss;
    M.copy = null; save(); render();
  };
  var formEl = document.getElementById("form"); // the app bound the original submitForm; swap in the wrapped one
  if (formEl && typeof baseSubmit === "function") { formEl.removeEventListener("submit", baseSubmit); formEl.addEventListener("submit", function (ev) { window.submitForm(ev); }); }

  /* who they report to: their own pick first, then the team leader */
  var baseReports = window.reportsTo;
  if (typeof baseReports === "function") window.reportsTo = reportsTo = function (x) {
    if (x && x.boss === "you") return "You, directly";
    if (x && x.boss) { var c = byId(x.boss); if (c) return c.n + ", " + c.r + ", who brings it to you"; }
    return baseReports(x);
  };

  /* ---------- remove / restore ---------- */
  function removeAgent(id) {
    var x = byId(id); if (!x) return;
    ask("Remove " + x.n + "?", "<b>" + e(x.n) + "</b> (" + e(x.r) + ") leaves the team and moves to <b>Removed agents</b> at the bottom of My agents. You can restore them any time, with their instructions and rules.", "Remove " + x.n, function () {
      var c = cfg();
      c.bin = c.bin.filter(function (b) { return !(b && b.e && b.e.id === id); });
      c.bin.unshift({ e: clone(x), at: today(), by: myName() });
      if (!putCfg(c)) return;
      S.team = S.team.filter(function (y) { return y.id !== id; });
      delete S.expanded[id]; if (S.sel === id) S.sel = S.team[0] ? S.team[0].id : null;
      save(); render(); say(x.n + " was removed. Restore them from Removed agents.");
    });
  }
  function restore(id) {
    var c = cfg(), b = c.bin.filter(function (y) { return y && y.e && y.e.id === id; })[0];
    var x = b ? b.e : defaults().filter(function (y) { return y.id === id; })[0];
    if (!x || byId(id)) return;
    if (S.team.some(function (y) { return y.n.toLowerCase() === String(x.n).toLowerCase(); })) { say("There's already someone called " + x.n + ". Rename them first."); return; }
    c.bin = c.bin.filter(function (y) { return !(y && y.e && y.e.id === id); });
    if (!putCfg(c)) return;
    x = clone(x); if (!Array.isArray(x.queue)) x.queue = []; if (!Array.isArray(x.feed)) x.feed = []; if (!Array.isArray(x.tasks)) x.tasks = [];
    S.team.push(x); S.expanded[id] = true; save(); render(); say(x.n + " is back on the " + x.d + " team");
  }
  function forget(id) {
    var c = cfg(), b = c.bin.filter(function (y) { return y && y.e && y.e.id === id; })[0]; if (!b) return;
    ask("Delete " + b.e.n + " for good?", "<b>" + e(b.e.n) + "</b> and their instructions and rules are deleted." + (isBuiltIn(id) ? " As a built-in agent, they still show under Removed agents so you can bring back the original." : " This can't be undone."), "Delete for good", function () {
      var c2 = cfg(); c2.bin = c2.bin.filter(function (y) { return !(y && y.e && y.e.id === id); });
      if (isBuiltIn(id)) c2.bin.push({ e: defaults().filter(function (y) { return y.id === id; })[0], at: today(), by: myName(), orig: 1 });
      putCfg(c2); render(); say(b.e.n + " was deleted");
    });
  }
  function removedList() {
    var c = cfg(), seen = {}, out = [];
    c.bin.forEach(function (b) { if (b && b.e && b.e.id && !seen[b.e.id] && !byId(b.e.id)) { seen[b.e.id] = 1; out.push({ e: b.e, at: b.at, by: b.by, orig: b.orig }); } });
    defaults().forEach(function (d) { if (!seen[d.id] && !byId(d.id)) { seen[d.id] = 1; out.push({ e: d, orig: 1 }); } });
    return out;
  }

  if (typeof window.askDelete === "function") window.askDelete = askDelete = function (id) { if (canEdit()) removeAgent(id); else say("Only Super Admins can remove agents"); };

  /* ---------- teams ---------- */
  function openTeam(name) {
    if (!canEdit()) return;
    M.modal = { name: name || "", rules: ownRules(name).join("\n"), lead: name ? (team(name).lead || (typeof CHIEF_OF === "object" ? CHIEF_OF[name] : "") || "") : "" };
    M.err = ""; drawModal();
  }
  function drawModal() {
    var host = document.getElementById("z1amScrim");
    if (!M.modal) { if (host) host.remove(); return; }
    if (!host) {
      host = document.createElement("div"); host.className = "scrim"; host.id = "z1amScrim";
      var fs = document.getElementById("formScrim"); (fs && fs.parentNode ? fs.parentNode : document.body).appendChild(host);
    }
    var t = M.modal, isNew = !t.name, core = CORE.indexOf(t.name) > -1, top = t.name === "Leadership" || t.name === "Executive office";
    var n = isNew ? 0 : S.team.filter(function (x) { return x.d === t.name; }).length;
    host.innerHTML = '<form class="modal" id="z1amForm" role="dialog" aria-modal="true" aria-labelledby="z1amT" novalidate>' +
      '<div class="mhd"><h2 id="z1amT" style="font-size:17px">' + (isNew ? "Add a team" : "Edit the " + e(t.name) + " team") + '</h2><button type="button" class="dots" data-am="x" aria-label="Close">✕</button></div>' +
      '<div class="mbd">' +
      '<label class="fld" for="z1amName">Team name<input class="inp" id="z1amName" maxlength="40" value="' + e(t.name) + '"' + (core ? " disabled" : "") + ' placeholder="e.g. Claims">' +
      (core ? '<span class="muted small" style="font-weight:500">The app looks for this team by name, so it keeps its name.</span>' : "") + "</label>" +
      (top ? "" : '<label class="fld" for="z1amLead">Team leader<select class="inp" id="z1amLead"><option value="">Kara (Chief of Staff)</option>' +
        chiefs().map(function (c) { return '<option value="' + e(c.id) + '"' + (t.lead === c.id ? " selected" : "") + ">" + e(c.n) + ", " + e(c.r) + "</option>"; }).join("") + "</select></label>") +
      ((LOCKED[t.name] || []).length ? '<div class="fld">Always-on rule<div class="muted small" style="font-weight:500">' + LOCKED[t.name].map(e).join("<br>") + '</div></div>' : "") +
      '<label class="fld" for="z1amRules">Team rules <span class="muted" style="font-weight:500">one per line. Everyone on the team follows these when they reply.</span><textarea class="inp" id="z1amRules" rows="5" maxlength="4000" placeholder="e.g. Always copy Karla on proposals over ₱100,000">' + e(t.rules) + "</textarea></label>" +
      (n ? '<p class="muted small" style="margin:0">' + n + " agent" + (n === 1 ? "" : "s") + " on this team.</p>" : "") +
      (M.err ? '<p class="small" role="alert" style="margin:0;color:var(--bad,#c0392b)">' + e(M.err) + "</p>" : "") +
      "</div>" +
      '<div class="mft">' + (!isNew && !core && !n ? '<button type="button" class="btn danger" data-am="tdel" style="margin-right:auto">Delete team</button>' : "") +
      '<button type="button" class="btn" data-am="x">Cancel</button><button type="submit" class="btn pri">' + (isNew ? "Add team" : "Save team") + "</button></div></form>";
    var f = document.getElementById(isNew ? "z1amName" : "z1amRules"); if (f) f.focus();
  }
  function saveTeam() {
    var t = M.modal; if (!t) return;
    var old = t.name, core = CORE.indexOf(old) > -1;
    var name = core ? old : (document.getElementById("z1amName").value || "").replace(/\s+/g, " ").trim();
    var leadEl = document.getElementById("z1amLead"), lead = leadEl ? leadEl.value : "";
    var rules = lines(document.getElementById("z1amRules").value);
    if (!name) { M.err = "Give the team a name."; return drawModal(); }
    if (name !== old && teamNames().some(function (d) { return d.toLowerCase() === name.toLowerCase(); })) { M.err = "There's already a team called " + name + "."; return drawModal(); }
    var c = cfg(), rec = Object.assign({}, c.teams[old] || {});
    if (old && old !== name) delete c.teams[old];
    rec.rules = rules; if (lead) rec.lead = lead; else delete rec.lead;
    if (!old) rec.extra = 1;
    c.teams[name] = rec;
    if (!putCfg(c)) return;
    if (typeof CHIEF_OF === "object" && name !== "Leadership" && name !== "Executive office") { if (lead) CHIEF_OF[name] = lead; else delete CHIEF_OF[name]; }
    if (old && old !== name) {
      S.team.forEach(function (x) { if (x.d === old) x.d = name; });
      if (typeof CHIEF_OF === "object") delete CHIEF_OF[old];
      try { if (typeof DEPT_COLOR === "object" && DEPT_COLOR[old] && !DEPT_COLOR[name]) DEPT_COLOR[name] = DEPT_COLOR[old]; } catch (err) { /* colour only */ }
      if (S.dept === old) S.dept = name;
      save();
    }
    applyCfg();
    M.modal = null; drawModal(); render(); say(old ? "Saved the " + name + " team" : "Added the " + name + " team. Add agents to it with + Add AI Employee.");
  }
  function deleteTeam() {
    var t = M.modal; if (!t || !t.name || CORE.indexOf(t.name) > -1) return;
    if (S.team.some(function (x) { return x.d === t.name; })) { M.err = "Move or remove its agents first."; return drawModal(); }
    var c = cfg(); delete c.teams[t.name]; putCfg(c);
    if (typeof DEPT_ORDER !== "undefined" && Array.isArray(DEPT_ORDER)) { var i = DEPT_ORDER.indexOf(t.name); if (i > -1 && defaults().every(function (x) { return x.d !== t.name; })) DEPT_ORDER.splice(i, 1); }
    if (typeof CHIEF_OF === "object") delete CHIEF_OF[t.name];
    var name = t.name; M.modal = null; drawModal(); render(); say("Deleted the " + name + " team");
  }

  /* ---------- the page ---------- */
  function teamsCard() {
    var ed = canEdit(), names = teamNames();
    var rows = names.map(function (d) {
      var ppl = S.team.filter(function (x) { return x.d === d; }), rules = teamRules(d);
      var lead = d === "Leadership" || d === "Executive office" ? "Reports to you" : (function () { var c = byId(typeof CHIEF_OF === "object" ? CHIEF_OF[d] : ""); return c ? "Led by " + c.n : "Led by Kara"; })();
      return '<div class="lrow"><div class="lmain" style="cursor:default;grid-template-columns:minmax(160px,1.2fr) 2fr auto">' +
        '<div class="who"><i class="dotc" style="background:' + e(typeof dcolor === "function" ? dcolor(d) : "#22294C") + '"></i><div style="min-width:0"><b>' + e(d) + "</b><small>" + ppl.length + " agent" + (ppl.length === 1 ? "" : "s") + " · " + e(lead) + "</small></div></div>" +
        '<div class="desc">' + (rules.length ? "<b>Team rules:</b> " + e(rules.join(" · ")) : '<span class="muted">No team rules yet</span>') + "</div>" +
        "<div>" + (ed ? '<button class="btn sm" data-am="tedit" data-v="' + e(d) + '">Edit team</button>' : "") + "</div></div></div>";
    }).join("");
    return '<div class="card" id="z1amTeams" style="margin-top:14px"><div class="lhd"><h3>Teams</h3><div class="f">' +
      (ed ? '<button class="btn" data-am="tadd">+ Add team</button>' : "") + "</div></div>" +
      '<p class="muted small" style="margin:0;padding:0 16px 10px">Each team\'s leader and rules. The rules guide how the team\'s agents reply. The proposal generator\'s own checks still apply (for example, proposals for clients under 18 are always allowed).</p>' +
      rows + "</div>";
  }
  function removedCard() {
    var list = removedList(); if (!list.length) return "";
    var ed = canEdit();
    return '<div class="card" id="z1amBin" style="margin-top:14px"><div class="lhd"><h3>Removed agents <span class="muted" style="font-weight:500">' + list.length + '</span></h3><span class="muted small">Hidden from the team, the office and Kara. Restore brings them back as they were.</span></div>' +
      list.map(function (b) {
        var x = b.e;
        return '<div class="lrow"><div class="lmain" style="cursor:default;grid-template-columns:minmax(160px,1.2fr) 2fr auto"><div class="who">' + av(x) + '<div style="min-width:0"><b>' + e(x.n) + "</b><small>" + e(x.r) + " · " + e(x.d) + "</small></div></div>" +
          '<div class="desc muted">' + (b.at ? "Removed " + e(b.at) + (b.by ? " by " + e(b.by) : "") : "Built-in agent, not on the team") + (b.orig && isBuiltIn(x.id) && b.at ? " (original version)" : "") + "</div>" +
          '<div class="actions" style="display:flex;gap:6px">' + (ed ? '<button class="btn sm" data-am="restore" data-v="' + e(x.id) + '">Restore</button>' +
            (b.at && !(b.orig && isBuiltIn(x.id)) ? '<button class="btn sm danger" data-am="forget" data-v="' + e(x.id) + '">Delete for good</button>' : "") : "") + "</div></div></div>";
      }).join("") + "</div>";
  }
  function rulesHtml(x) {
    var mine = Array.isArray(x.rules) ? x.rules : [], tr = teamRules(x.d);
    if (!mine.length && !tr.length && !x.p) return "";
    return (x.p ? "<dt>Instructions</dt><dd>" + e(String(x.p).slice(0, 400)) + (String(x.p).length > 400 ? "…" : "") + "</dd>" : "") +
      (mine.length ? "<dt>Rules</dt><dd>" + e(mine.join(" · ")) + "</dd>" : "") +
      (tr.length ? "<dt>Team rules</dt><dd>" + e(tr.join(" · ")) + "</dd>" : "");
  }
  var baseView = VIEWS.agents;
  function vAgentsPlus() {
    applyCfg();
    var h = baseView(), ed = canEdit();
    h = h.split('<div class="lrow" id="row-').map(function (chunk, i) {
      if (!i) return chunk;
      var id = chunk.slice(0, chunk.indexOf('"')), x = byId(id); if (!x) return chunk;
      if (chunk.indexOf("<dt>Gets work from</dt>") > -1) chunk = chunk.replace("<dt>Gets work from</dt>", rulesHtml(x) + "<dt>Gets work from</dt>");
      chunk = chunk.split('data-act="del" data-id="' + id + '">Delete</button>').join('data-act="del" data-id="' + id + '">Remove</button>');
      if (ed) chunk = chunk.replace('data-act="edit" data-id="' + id + '">Edit</button>', 'data-act="edit" data-id="' + id + '">Edit</button><button class="btn sm" data-am="dup" data-v="' + id + '">Duplicate</button>');
      return chunk;
    }).join('<div class="lrow" id="row-');
    if (ed) h = h.replace("Click anyone to see their job and tasks, or to edit or delete them. Use + Add AI Employee to hire someone new.", "Click anyone to see their job, rules and tasks, or to edit, copy or remove them. Use + Add AI Employee for a new one and Teams below for teams and team rules.");
    else h = h.replace("Click anyone to see their job and tasks, or to edit or delete them. Use + Add AI Employee to hire someone new.", "Click anyone to see their job, rules and tasks. Only Super Admins (Karla or Paolo) can add, change or remove agents.");
    return h + teamsCard() + removedCard();
  }
  VIEWS.agents = vAgentsPlus;

  /* read-only for everyone but Super Admins */
  var st = document.createElement("style");
  st.textContent = "body.z1am-ro #content [data-act=add],body.z1am-ro #content [data-act=edit],body.z1am-ro #content [data-act=del],body.z1am-ro #content [data-act=cycle],body.z1am-ro #content [data-act=reset],body.z1am-ro .menu [data-act=edit],body.z1am-ro .menu [data-act=del],body.z1am-ro .menu [data-act=cycle]{display:none!important}";
  document.head.appendChild(st);
  function mark() { document.body.classList.toggle("z1am-ro", !canEdit()); }

  var baseRender = window.render;
  if (typeof baseRender === "function") window.render = render = function () { mark(); if (applyCfg()) save(); return baseRender.apply(this, arguments); };

  document.addEventListener("click", function (ev) {
    var t = ev.target.closest("[data-act]");
    if (t && /^(add|edit|del|cycle|reset)$/.test(t.dataset.act) && !t.closest("#z1amScrim")) {
      if (!canEdit()) { ev.stopPropagation(); ev.preventDefault(); say("Only Super Admins can add, change or remove agents"); return; }
      if (t.dataset.act === "del") { ev.stopPropagation(); ev.preventDefault(); S.menu = null; removeAgent(t.dataset.id); return; }
      if (t.dataset.act === "reset") {
        ev.stopPropagation(); ev.preventDefault();
        ask("Reset AI employees?", "This brings back the starting team and removes anyone you added or edited. Removed agents and team settings are cleared too. It can't be undone.", "Reset employees", function () {
          S.team = defaultTeam(); try { S.team.forEach(seedFeed); } catch (err) { /* optional */ }
          putCfg({ bin: [], teams: {} }); S.sel = "maya"; S.expanded = {}; save(); render(); say("Team reset to the defaults");
        });
        return;
      }
    }
    var a = ev.target.closest("[data-am]"); if (!a) return;
    var k = a.dataset.am, v = a.dataset.v;
    if (k === "x") { M.modal = null; drawModal(); return; }
    if (!canEdit()) { say("Only Super Admins can change agents and teams"); return; }
    if (k === "dup") openCopy(v);
    else if (k === "restore") restore(v);
    else if (k === "forget") forget(v);
    else if (k === "tadd") openTeam("");
    else if (k === "tedit") openTeam(v);
    else if (k === "tdel") deleteTeam();
  }, true);
  document.addEventListener("submit", function (ev) {
    if (ev.target && ev.target.id === "z1amForm") { ev.preventDefault(); if (canEdit()) saveTeam(); }
  }, true);
  document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && M.modal) { M.modal = null; drawModal(); } });

  /* someone else changed removed agents or team rules */
  window.addEventListener("storage", function (ev) { if (ev.key === KEY && S.view === "agents") render(); });

  window.Z1Agents = { guidance: guidance, teamRules: teamRules, canEdit: canEdit, removed: removedList, restore: restore };
  addFields(); mark();
  if (applyCfg()) save();
  if (S.view === "agents") render();
})();
