/* zero1office add-on: a full screen button on every pop-up window (Paolo, 2026-11-30: "Pop up windows be given options
   to full screen"). Any dialog (.modal, the Ask Kara window) gets a ⛶ button next to its close button; pressing it
   fills the window, pressing it again (or Esc closing the pop-up) brings it back. Pop-ups that redraw themselves keep
   the choice while they stay open, remembered by their name. */
(function () {
  if (window.Z1PopFull) return;
  var SEL = ".modal, .z1k[role=dialog]", wanted = {};
  var css = document.createElement("style");
  css.textContent = ".z1-full{position:fixed!important;inset:10px!important;width:auto!important;max-width:none!important;max-height:none!important;height:auto!important;margin:0!important;z-index:400!important;border-radius:14px!important;overflow:auto!important}" +
    ".z1-fsbtn{border:1px solid var(--line);background:var(--surface);color:var(--ink);border-radius:8px;width:30px;height:30px;display:inline-grid;place-items:center;cursor:pointer;font-size:15px;line-height:1;flex:none;padding:0}" +
    ".z1-fsbtn:hover{border-color:var(--gold)}.z1-fsbtn:focus-visible{outline:2px solid var(--gold);outline-offset:2px}.z1-fsabs{position:absolute;top:10px;right:52px;z-index:2}" +
    "@media (prefers-reduced-motion:no-preference){.z1-full{animation:z1fsIn .18s ease-out}@keyframes z1fsIn{from{opacity:.6;scale:.98}to{opacity:1;scale:1}}}";
  document.head.appendChild(css);
  function name(d) { return d.getAttribute("aria-label") || d.getAttribute("aria-labelledby") || d.id || "pop"; }
  function label(b, on) { b.textContent = on ? "🗗" : "⛶"; b.setAttribute("aria-label", on ? "Exit full screen" : "Full screen"); b.title = on ? "Exit full screen" : "Full screen"; b.setAttribute("aria-pressed", String(on)); }
  function add(d) {
    if (d.querySelector(":scope > .z1-fsbtn, :scope .z1-fsbtn")) return;
    var b = document.createElement("button"); b.type = "button"; b.className = "z1-fsbtn"; b.setAttribute("data-z1fs", "1");
    var head = d.querySelector(".mhd, .z1k-hd, .hd, header");
    if (head) {
      var btns = head.querySelectorAll(":scope > button"), last = btns[btns.length - 1];
      b.style.marginLeft = "auto"; if (last) { head.insertBefore(b, last); last.style.marginLeft = last.style.marginLeft || "6px"; } else head.appendChild(b);
      if (head.style && getComputedStyle(head).display === "flex") head.style.gap = head.style.gap || "8px";
    } else { if (getComputedStyle(d).position === "static") d.style.position = "relative"; b.classList.add("z1-fsabs"); d.insertBefore(b, d.firstChild); }
    var on = !!wanted[name(d)]; d.classList.toggle("z1-full", on); label(b, on);
  }
  function scan() {
    var open = {};
    [].forEach.call(document.querySelectorAll(SEL), function (d) {
      if (d.closest("[hidden]") || d.offsetParent === null && getComputedStyle(d).position !== "fixed") return;
      open[name(d)] = 1; add(d);
    });
    Object.keys(wanted).forEach(function (k) { if (!open[k]) delete wanted[k]; }); // closed pop-ups open normal size next time
  }
  document.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest(".z1-fsbtn"); if (!b) return;
    ev.preventDefault(); ev.stopPropagation();
    var d = b.closest(SEL); if (!d) return;
    var on = !d.classList.contains("z1-full"); d.classList.toggle("z1-full", on); label(b, on);
    if (on) wanted[name(d)] = 1; else delete wanted[name(d)];
  }, true);
  var t = null;
  new MutationObserver(function () { if (!t) t = setTimeout(function () { t = null; scan(); }, 30); }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
  window.Z1PopFull = { scan: scan };
  scan();
})();
