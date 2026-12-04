/* zero1office add-on: motion on the dashboards (Paolo, 2026-11-30: "Add motions to the dashboards").
   When a page opens: cards and tiles ease in one after another, big numbers count up to their value, and bars grow
   from zero (row bars from the left, month columns from the bottom). It only runs when the page changes, or when a
   number on the same page changes, so a page that redraws for a clock tick or a new email doesn't keep moving.
   Nothing runs for people who ask their system for reduced motion. Uses the Web Animations API, so the page's own
   layout and styles are never changed. */
(function () {
  if (window.Z1Motion) return;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");
  var EASE = "cubic-bezier(.2,.7,.2,1)", lastView = null, lastNums = {}, busy = false;
  var CARDS = ".tile, .z1-stage, .z1-fstep, .expc, .card, .kpi, .stat";
  var NUMS = ".tile .v, .z1-stage .v, .expc .v, .kpi .v, .stat .v";
  var BARS = ".bar > i, .exrb .b > i";
  var COLS = ".z1-mbars > i";
  var NUM_RE = /^([^\d-]*?)(-?[\d,]*\.?\d+)([KMB%]?)(\s*[^\d]*)$/;

  function off() { return !!(reduce && reduce.matches) || !document.body || typeof document.body.animate !== "function"; }
  function view() { try { return typeof S === "object" && S ? S.view : null; } catch (e) { return null; } }
  function root() { return document.getElementById("content") || document.querySelector("main"); }

  function countUp(el, delay) {
    var txt = el.textContent.trim(), m = NUM_RE.exec(txt);
    if (!m || el.children.length) return;
    var target = parseFloat(m[2].replace(/,/g, "")); if (!isFinite(target) || target === 0) return;
    var dec = (m[2].split(".")[1] || "").length, comma = m[2].indexOf(",") > -1 || Math.abs(target) >= 1e4 && /₱/.test(m[1]);
    var fmt = function (v) {
      var s = v.toFixed(dec);
      if (comma) { var p = s.split("."); p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ","); s = p.join("."); }
      return m[1] + s + m[3] + m[4];
    };
    var start = null, dur = 900;
    el.textContent = fmt(0);
    function tick(t) {
      if (start === null) start = t + delay;
      var k = Math.min(1, Math.max(0, (t - start) / dur)), e = 1 - Math.pow(1 - k, 3);
      if (!el.isConnected) return;
      el.textContent = k >= 1 ? txt : fmt(target * e);
      if (k < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  function play(r, full) {
    var cards = full ? [].slice.call(r.querySelectorAll(CARDS)).slice(0, 60) : [];
    cards.forEach(function (el, i) {
      el.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 420, delay: Math.min(i, 20) * 35, easing: EASE, fill: "backwards" });
    });
    [].slice.call(r.querySelectorAll(BARS)).slice(0, 120).forEach(function (el, i) {
      el.style.transformOrigin = "left center";
      el.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { duration: 800, delay: 150 + Math.min(i, 20) * 25, easing: EASE, fill: "backwards" });
    });
    [].slice.call(r.querySelectorAll(COLS)).slice(0, 60).forEach(function (el, i) {
      el.animate([{ transform: "scaleY(0)" }, { transform: "scaleY(1)" }], { duration: 750, delay: 200 + Math.floor(i / 3) * 45, easing: EASE, fill: "backwards" });
    });
    var nums = {};
    [].slice.call(r.querySelectorAll(NUMS)).slice(0, 40).forEach(function (el, i) {
      var key = ((el.parentNode.querySelector(".k") || {}).textContent || "") + "#" + i, txt = el.textContent.trim();
      nums[key] = txt;
      if (full || lastNums[key] !== txt) countUp(el, Math.min(i, 12) * 40);
    });
    lastNums = nums;
  }

  function run() {
    busy = false;
    if (off()) return;
    var r = root(); if (!r) return;
    var v = view(), full = v !== lastView;
    lastView = v;
    if (v === "office") return; // the 3D office has its own motion
    try { play(r, full); } catch (e) { /* motion is optional */ }
  }
  function soon() { if (!busy) { busy = true; requestAnimationFrame(run); } }

  function watch() {
    var r = root(); if (!r || r.__z1motion) return; r.__z1motion = 1;
    new MutationObserver(function (list) {
      // only redraws of the page itself, not the count-up's own text changes
      for (var i = 0; i < list.length; i++) if (list[i].type === "childList" && list[i].target === r) return soon();
    }).observe(r, { childList: true });
    soon();
  }
  window.Z1Motion = { run: function () { lastView = null; soon(); } };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", watch); else watch();
  window.addEventListener("load", watch);
  setTimeout(watch, 1500);
})();
