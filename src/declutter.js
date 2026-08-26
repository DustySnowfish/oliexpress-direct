/* OliExpress Direct - declutter engine + zap picker. */
(function () {
  "use strict";
  const OE = window.OE;
  if (!OE) return;
  const host = location.hostname;
  let settings = { ...OE.DEFAULT_SETTINGS };
  let zapping = false;

  const isOurNode = (el) =>
    el && el.closest && el.closest("#oe-root, #oe-fab, .oe-toast");

  function applyFlag(on) {
    document.documentElement.classList.toggle("oe-declutter", on);
  }

  // Force scrolling back on when a popup has locked the page.
  function restoreScroll() {
    for (const el of [document.documentElement, document.body]) {
      if (!el) continue;
      const cs = getComputedStyle(el);
      if (cs.overflow === "hidden" || cs.overflowY === "hidden") {
        el.style.setProperty("overflow", "auto", "important");
      }
      if (cs.position === "fixed") {
        el.style.setProperty("position", "static", "important");
      }
    }
  }

  // Signals that an overlay is an unwanted popup rather than wanted UI.
  const NUISANCE_RE = /sign\s?in|log\s?in|register|coupon|welcome|subscribe|newsletter|notification|download.*app|open.*app|get.*app|save.*app|spin|lucky|lottery|red\s?packet|discount code|first order|allow.*notif|pay\s?day|deal of|claim (now|your)|extra \d+% off|save now|limited time|flash deal|welcome deal|new user/i;

  const CLOSE_SEL = '[aria-label*="close" i],[title*="close" i],[class*="close" i],[class*="Close"],[data-role="close"]';

  // Dismiss centered promo/coupon popups (e.g. the PayDay deal) by clicking their own
  // close control when present, otherwise hiding the popup. Runs regardless of size.
  function dismissPopups() {
    if (!settings.declutterOn) return;
    const vw = window.innerWidth, vh = window.innerHeight;
    const nodes = document.body ? document.body.querySelectorAll("div,section,aside") : [];
    for (const el of nodes) {
      if (isOurNode(el) || el.dataset.oeKeep || el.classList.contains("oe-zapped")) continue;
      const cs = getComputedStyle(el);
      if (cs.position !== "fixed" && cs.position !== "absolute") continue;
      const z = parseInt(cs.zIndex, 10);
      if (isNaN(z) || z < 800) continue;
      if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) === 0) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 120 || r.height < 90) continue;                 // ignore small chips
      if (r.width > vw * 0.98 && r.height > vh * 0.98 && (el.innerText || "").trim().length > 600) continue; // ignore the page shell
      const txt = (el.innerText || "").slice(0, 500);
      if (!NUISANCE_RE.test(txt)) continue;
      if (el.querySelector('input[type="search"], #search-words, [class*="search-bar"]')) continue;
      // Prefer clicking the popup's own close button.
      const close = findCloseControl(el);
      if (close) { try { close.click(); } catch (e) {} restoreScroll(); }
      else { el.classList.add("oe-zapped"); restoreScroll(); }
    }
  }

  function findCloseControl(root) {
    const cands = Array.from(root.querySelectorAll(CLOSE_SEL));
    // also glyph-only close buttons (×, ✕)
    root.querySelectorAll("button,a,span,i,svg").forEach((n) => {
      const t = (n.textContent || "").trim();
      if (t === "×" || t === "✕" || t === "✖" || t === "╳") cands.push(n);
    });
    let best = null, bestRight = -1;
    for (const c of cands) {
      const cs = getComputedStyle(c);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      const r = c.getBoundingClientRect();
      if (r.width === 0 || r.width > 80) continue; // close controls are small
      if (r.right > bestRight) { bestRight = r.right; best = c; } // top-right most
    }
    return best;
  }

  // Is the page currently scroll-locked? A strong "a modal is open" signal.
  function bodyLocked() {
    for (const el of [document.documentElement, document.body]) {
      if (!el) continue;
      const cs = getComputedStyle(el);
      if (cs.overflow === "hidden" || cs.overflowY === "hidden" || cs.position === "fixed") return true;
    }
    return false;
  }

  // Heuristic: hide full-viewport high-z fixed overlays (modal veils / popups).
  // Conservative: only acts when the page is scroll-locked (classic popup) OR the
  // overlay text matches known nuisances. This avoids nuking wanted lightboxes/drawers.
  function bustOverlays() {
    if (!settings.declutterOn) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const locked = bodyLocked();
    const nodes = document.body ? document.body.querySelectorAll("div,section,aside") : [];
    let removedSomething = false;
    for (const el of nodes) {
      if (isOurNode(el) || el.dataset.oeKeep || el.classList.contains("oe-zapped")) continue;
      const cs = getComputedStyle(el);
      if (cs.position !== "fixed" && cs.position !== "absolute") continue;
      const z = parseInt(cs.zIndex, 10);
      if (isNaN(z) || z < 900) continue;
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      const r = el.getBoundingClientRect();
      const coversW = r.width >= vw * 0.85;
      const coversH = r.height >= vh * 0.7;
      const anchored = r.top <= 2 && r.left <= 2;
      if (!(coversW && coversH && anchored)) continue;
      // Never hide the primary page shell (has the site search bar).
      if (el.querySelector('input[type="search"], #search-words, [class*="search-bar"]')) continue;
      const looksNuisance = NUISANCE_RE.test((el.innerText || "").slice(0, 400));
      // A pure dimming veil (little/no text, mostly transparent-ish backdrop) that locks scroll.
      const veil = locked && (el.innerText || "").trim().length < 4;
      if (locked || looksNuisance || veil) {
        el.classList.add("oe-zapped");
        removedSomething = true;
      }
    }
    if (removedSomething) restoreScroll();
  }

  function applyStoredZaps() {
    const list = (settings.hiddenSelectors && settings.hiddenSelectors[host]) || [];
    for (const sel of list) {
      try {
        document.querySelectorAll(sel).forEach((n) => {
          if (!isOurNode(n)) n.classList.add("oe-zapped");
        });
      } catch (e) {}
    }
  }

  /* ---------- zap picker ---------- */
  let hoverEl = null;
  function onMove(e) {
    if (!zapping) return;
    const el = e.target;
    if (el === hoverEl || isOurNode(el)) return;
    if (hoverEl) hoverEl.classList.remove("oe-zap-highlight");
    hoverEl = el;
    if (hoverEl) hoverEl.classList.add("oe-zap-highlight");
  }
  function onZapClick(e) {
    if (!zapping) return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.target;
    if (isOurNode(el)) return;
    const sel = buildSelector(el);
    el.classList.remove("oe-zap-highlight");
    el.classList.add("oe-zapped");
    if (!settings.hiddenSelectors[host]) settings.hiddenSelectors[host] = [];
    if (sel && !settings.hiddenSelectors[host].includes(sel)) {
      settings.hiddenSelectors[host].push(sel);
      OE.setSettings(settings);
    }
    toast("Element hidden. Reset zapped elements from the popup.");
  }
  function onKey(e) {
    if (e.key === "Escape" && zapping) stopZap();
  }
  function startZap() {
    zapping = true;
    document.documentElement.classList.add("oe-zapping");
    document.addEventListener("mousemove", onMove, true);
    document.addEventListener("click", onZapClick, true);
    document.addEventListener("keydown", onKey, true);
    toast("Zap mode: click any element to hide it. Esc to stop.");
  }
  function stopZap() {
    zapping = false;
    document.documentElement.classList.remove("oe-zapping");
    if (hoverEl) hoverEl.classList.remove("oe-zap-highlight");
    hoverEl = null;
    document.removeEventListener("mousemove", onMove, true);
    document.removeEventListener("click", onZapClick, true);
    document.removeEventListener("keydown", onKey, true);
  }

  // Build a short, reasonably-stable selector for an element.
  function buildSelector(el) {
    if (!el || el.nodeType !== 1) return "";
    if (el.id) return "#" + CSS.escape(el.id);
    const parts = [];
    let node = el;
    let depth = 0;
    while (node && node.nodeType === 1 && depth < 4) {
      let part = node.tagName.toLowerCase();
      const cls = (node.className && typeof node.className === "string")
        ? node.className.trim().split(/\s+/).filter((c) => c && !c.startsWith("oe-")).slice(0, 2)
        : [];
      if (cls.length) part += "." + cls.map((c) => CSS.escape(c)).join(".");
      const parent = node.parentElement;
      if (parent) {
        const sibs = Array.from(parent.children).filter((c) => c.tagName === node.tagName);
        if (sibs.length > 1) part += `:nth-of-type(${sibs.indexOf(node) + 1})`;
      }
      parts.unshift(part);
      if (node.id) { parts[0] = "#" + CSS.escape(node.id); break; }
      node = parent;
      depth++;
    }
    return parts.join(" > ");
  }

  function resetZaps() {
    document.querySelectorAll(".oe-zapped").forEach((n) => n.classList.remove("oe-zapped"));
    settings.hiddenSelectors[host] = [];
    OE.setSettings(settings);
    toast("Zapped elements restored.");
  }

  /* ---------- toast ---------- */
  let toastEl = null;
  let toastTimer = null;
  function toast(msg) {
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.className = "oe-toast";
      document.documentElement.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add("oe-toast--show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("oe-toast--show"), 2600);
  }
  OE.toast = toast;

  /* ---------- observer loop ---------- */
  let scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      if (settings.declutterOn) {
        restoreScroll();
        bustOverlays();
        dismissPopups();
        applyStoredZaps();
      }
    });
  }

  /* ---------- messages from popup ---------- */
  if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, sender, send) => {
      if (!msg || !msg.type) return;
      if (msg.type === "oe-toggle-declutter") {
        settings.declutterOn = !!msg.on;
        OE.setSettings(settings);
        applyFlag(settings.declutterOn);
        if (settings.declutterOn) schedule();
        send && send({ ok: true });
      } else if (msg.type === "oe-start-zap") {
        startZap();
        send && send({ ok: true });
      } else if (msg.type === "oe-reset-zaps") {
        resetZaps();
        send && send({ ok: true });
      } else if (msg.type === "oe-get-declutter") {
        send && send({ on: settings.declutterOn });
      }
      return true;
    });
  }

  /* ---------- init ---------- */
  OE.getSettings().then((s) => {
    settings = s;
    if (!settings.hiddenSelectors) settings.hiddenSelectors = {};
    applyFlag(settings.declutterOn);
    schedule();
    const mo = new MutationObserver(schedule);
    mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class"] });
    // periodic safety net for stubborn scroll locks
    setInterval(() => { if (settings.declutterOn) restoreScroll(); }, 1500);
  });
})();
