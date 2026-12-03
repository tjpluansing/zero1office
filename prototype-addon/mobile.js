/* zero1office add-on: a Back button on every page, and a tidier layout on tablets and phones
   (Paolo, 2026-12-03: "Put back button in all pages. Make sure that everything adapts to tablet and mobile view.")
   - Back sits in the top bar, right after the menu button. It goes to the page you were on before (tabs count as
     pages), and from a page you opened first it goes to the Office. It is hidden only on the Office with nothing
     to go back to.
   - The browser's and the phone's own Back (button or swipe) do the same, because every page change is added to
     the browser history. If a window (Kara, the chat, a form, the menu drawer) is open, Back closes it first.
   - Layout fixes for widths of 1100px and less (tablets) and 760px and less (phones).
   Loads LAST, after navgroups.js. */
(function () {
  if (typeof S === "undefined" || typeof render !== "function" || window.__z1Mobile) return;
  window.__z1Mobile = true;

  var HOME = "office";
  function label(id) {
    var out = null;
    try {
      (typeof NAV !== "undefined" ? NAV : []).forEach(function (g) { (g[1] || []).forEach(function (it) { if (it[0] === id) out = it[1]; }); });
    } catch (err) { /* no menu yet */ }
    if (id === HOME) out = "Office";
    return out || "the last page";
  }

  /* ---------- history ---------- */
  var stack = [];       // pages visited in this tab, oldest first; the last one is the page on screen
  var popping = false;  // true while a page change comes from Back, so it isn't added again
  var hasHist = !!(window.history && history.pushState);

  function note() {
    var v = S.view || HOME;
    if (stack[stack.length - 1] === v) return;
    if (popping) { popping = false; return; }
    stack.push(v); if (stack.length > 60) stack.shift();
    if (hasHist) {
      try {
        if (stack.length === 1) history.replaceState({ z1v: v, z1n: 1 }, "");
        else history.pushState({ z1v: v, z1n: stack.length }, "");
      } catch (err) { hasHist = false; }
    }
  }
  function show(v) {
    popping = true; S.menu = null; S.drawer = false;
    if (S.view !== v) { S.view = v; render(); var c = document.getElementById("content"); if (c) c.scrollTop = 0; window.scrollTo(0, 0); }
    popping = false; paint();
  }
  function target() { return stack.length > 1 ? stack[stack.length - 2] : (S.view !== HOME ? HOME : null); }

  // windows that Back closes before it changes the page
  function vis(el) { return !!el && !el.hidden && el.offsetParent !== null || (!!el && !el.hidden && getComputedStyle(el).position === "fixed" && getComputedStyle(el).display !== "none"); }
  function openLayer() {
    if (S.drawer && innerWidth <= 760) return "drawer";
    var k = document.querySelector(".z1k-scrim"); if (k && !k.hidden) return "kara";
    var sc = Array.prototype.filter.call(document.querySelectorAll(".scrim,[aria-modal='true']"), function (el) { return !el.hidden && el.getClientRects().length; });
    if (sc.length) return "modal";
    var ch = document.getElementById("chat"); if (ch && !ch.hidden) return "chat";
    return null;
  }
  function closeLayer(kind) {
    if (kind === "drawer") { S.drawer = false; render(); return; }
    if (kind === "chat") { var f = document.querySelector('.fab[data-act="chat"]'); if (f) f.click(); return; }
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    if (kind === "kara") { var k = document.querySelector(".z1k-scrim"); if (k && !k.hidden) { var x = k.querySelector('[aria-label^="Close"],[data-k="close"]'); if (x) x.click(); else k.hidden = true; } }
  }

  function back() {
    var t = target(); if (!t) return;
    if (hasHist && stack.length > 1) { history.back(); return; }
    // nothing earlier in this tab: go up to the Office and make it the start of the trail
    stack = []; popping = false; S.view = t; S.menu = null; S.drawer = false; render();
    var c = document.getElementById("content"); if (c) c.scrollTop = 0;
  }
  if (hasHist) {
    window.addEventListener("popstate", function (ev) {
      var st = ev.state || {};
      var layer = openLayer();
      if (layer) {
        closeLayer(layer);
        // stay on this page: put the entry we just left back
        try { history.pushState({ z1v: S.view, z1n: stack.length }, ""); } catch (err) { /* ignore */ }
        return;
      }
      var v = st.z1v || HOME, n = st.z1n || 1;
      if (!VIEWS[v]) v = HOME;
      // trim or grow our trail to match where the browser is now
      if (n <= stack.length) stack = stack.slice(0, n); else stack.push(v);
      stack[stack.length - 1] = v; if (!stack.length) stack = [v];
      show(v);
    });
  }

  /* ---------- the button ---------- */
  var ARROW = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>';
  function button() {
    var top = document.querySelector("#app .top"); if (!top) return null;
    var b = top.querySelector(".z1back");
    if (!b) {
      b = document.createElement("button");
      b.type = "button"; b.className = "btn z1back";
      b.innerHTML = ARROW + "<span>Back</span>";
      b.addEventListener("click", function (ev) { ev.preventDefault(); ev.stopPropagation(); back(); });
      var burger = top.querySelector(".burger");
      if (burger && burger.nextSibling) top.insertBefore(b, burger.nextSibling); else top.insertBefore(b, top.firstChild);
    }
    return b;
  }
  function paint() {
    var b = button(); if (!b) return;
    var t = target();
    b.hidden = !t;
    if (t) { b.title = "Back to " + label(t); b.setAttribute("aria-label", "Back to " + label(t)); }
  }

  var baseRender = render;
  render = function () { var r = baseRender.apply(this, arguments); try { note(); paint(); } catch (err) { /* never block the page */ } return r; };
  window.Z1Back = { back: back, trail: function () { return stack.slice(); }, target: target };

  /* ---------- tablet and phone layout ---------- */
  var css = document.createElement("style");
  css.id = "z1mobile";
  css.textContent =
    ".z1back{display:inline-flex;align-items:center;gap:4px;padding-left:8px;font-weight:600}" +
    ".z1back[hidden]{display:none!important}.z1back svg{flex:none}" +
    "#app .top .burger{order:-2}#app .top .z1back{order:-1}" +
    "img,video,canvas,svg{max-width:100%}" +
    "#content .z1tabs{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch}" +
    "#content .z1tabs::-webkit-scrollbar{display:none}#content .z1tab{flex:none;white-space:nowrap}" +
    ".tblwrap{-webkit-overflow-scrolling:touch}" +
    /* the menu button only does something when the menu is folded away (phones) */
    "@media (min-width:761px){#app .top .burger{display:none!important}}" +
    /* tablets */
    "@media (max-width:1100px){" +
      ".modal{max-width:calc(100vw - 24px)}" +
      ".z1k{width:min(640px,calc(100vw - 24px))}" +
    "}" +
    /* phones */
    "@media (max-width:760px){" +
      "#app .top{gap:6px 8px;padding:8px 92px 8px 10px!important}" +
      "#app .top .clock{font-size:20px;line-height:1.1}" +
      "#app .top .btn{padding:6px 10px}" +
      "#app .top .z1back span{display:none}#app .top .z1back{padding:6px 9px}" +
      "#content{padding-bottom:96px!important}" +
      "#content h1,#content h2{overflow-wrap:anywhere}" +
      "#content input,#content select,#content textarea{max-width:100%}" +
      "#content input:not([type=checkbox]):not([type=radio]),#content select,#content textarea,.modal input:not([type=checkbox]):not([type=radio]),.modal select,.modal textarea,.z1k input{font-size:16px}" +
      ".fab{right:14px!important;bottom:calc(14px + env(safe-area-inset-bottom,0px))!important;width:52px;height:52px}" +
      ".scrim{padding:8px!important;align-items:flex-start}" +
      ".modal{width:100%!important;max-width:100%!important;max-height:calc(100dvh - 16px)!important;overflow:auto}" +
      ".modal .mft{position:sticky;bottom:0;background:var(--surface);z-index:1;flex-wrap:wrap}" +
      /* Ask Kara: the search box gets its own full row */
      ".z1k-scrim{padding:8px!important}" +
      ".z1k{width:100%!important;max-height:calc(100dvh - 16px)}" +
      ".z1k-hd{flex-wrap:wrap}.z1k-hd form{order:5;flex:1 1 100%}" +
      ".z1k-hd>:not(form){flex:none}" +
      ".z1k-ex button,.z1k-ex .btn{white-space:normal;text-align:left}" +
      /* Kara's own card and bubble stay on screen */
      ".z1k-card{left:10px;right:10px!important;width:auto!important;max-height:60vh;overflow:auto}" +
      ".z1k-talk{right:10px!important;max-width:calc(100vw - 20px)!important}" +
      /* chat panel takes the whole screen, people list scrolls sideways */
      "#chat:not([hidden]){position:fixed!important;inset:0!important;width:auto!important;height:auto!important;max-height:none!important;border-radius:0!important;z-index:120;display:grid;grid-template-columns:minmax(0,1fr)!important;grid-template-rows:auto minmax(0,1fr)!important}" +
      "#chat .chatlist{display:flex!important;flex-wrap:nowrap;overflow-x:auto;overflow-y:hidden;gap:6px;padding:8px;max-height:none;border-right:0;border-bottom:1px solid var(--line);align-items:stretch}" +
      "#chat .chatlist>*{flex:none!important;width:auto!important;max-width:220px}" +
      "#chat .chatp{flex:none;max-width:200px}" +
      "#chat .chatmain{min-height:0;display:flex;flex-direction:column}" +
      "#chat .chathd{flex-wrap:wrap;gap:6px}" +
      "#chat .chatform{position:sticky;bottom:0;padding-bottom:calc(8px + env(safe-area-inset-bottom,0px))}" +
      "body:has(#chat:not([hidden])) .fab{display:none}" +
      /* calendar: smaller day cells so the week fits */
      "#content .cal .d{min-height:52px;padding:3px!important;font-size:11px}#content .cal .dh{font-size:10px;padding:4px 2px!important}" +
      "#content .cal .ev{font-size:10px}" +
      /* page headers and button rows wrap instead of squeezing */
      "#content .ph,#content .actions,.pgs-tb{flex-wrap:wrap;gap:8px}" +
      /* Proposal setup and My agents */
      "#content .pgs-grid,#content .z1-three,#content .two,.modal .two{grid-template-columns:minmax(0,1fr)!important}" +
      "#content .lrow{flex-wrap:wrap}" +
    "}" +
    "@media (max-width:420px){" +
      "#app .top .clock small{display:none}" +
      "#app .top #z1mode{transform-origin:left center}" +
    "}";
  (document.body || document.head).appendChild(css);

  // first paint
  try { note(); paint(); } catch (err) { /* the app paints later */ }
})();
