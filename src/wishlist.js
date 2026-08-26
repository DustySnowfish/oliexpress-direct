/* OliExpress Direct - in-page panel: capture, named lists, variants, running total, share. */
(function () {
  "use strict";
  const OE = window.OE;
  if (!OE) return;

  let store = null;
  let settings = { ...OE.DEFAULT_SETTINGS };
  let panelOpen = false;
  let focusItemId = null;
  let collectingForId = null; // item currently gathering alternative listings
  let settingsOpen = false;

  const active = () => OE.activeList(store);
  const items = () => active().items;
  const priceDefaults = () => ({ currency: settings.defaultCurrency, symbol: settings.defaultSymbol });
  const findItem = (id) => items().find((x) => x.id === id);
  async function persist() { await OE.setStore(store); render(); }

  function lighten(hex, amt) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || "#ff4747"); if (!m) return hex;
    let n = parseInt(m[1], 16); let r = (n >> 16) + amt, g = ((n >> 8) & 255) + amt, b = (n & 255) + amt;
    r = Math.max(0, Math.min(255, r)); g = Math.max(0, Math.min(255, g)); b = Math.max(0, Math.min(255, b));
    return "#" + ((r << 16) | (g << 8) | b).toString(16).padStart(6, "0");
  }
  const grad = (c) => `linear-gradient(135deg, ${lighten(c, 26)}, ${c})`;

  /* ---------------- capture ---------------- */
  const meta = (prop) => {
    const el = document.querySelector(`meta[property="${prop}"]`) || document.querySelector(`meta[name="${prop}"]`);
    return el ? el.getAttribute("content") : null;
  };
  function getPageItem() {
    const url = OE.cleanUrl(meta("og:url") || (document.querySelector('link[rel="canonical"]') || {}).href || location.href);
    const isProduct = /\/item\//.test(url) || meta("og:type") === "product" || /\/item\//.test(location.pathname);
    let title = meta("og:title") || (document.querySelector("h1") || {}).textContent || document.title || "";
    title = title.replace(/\s*[-|]\s*AliExpress.*$/i, "").trim();
    return { id: OE.idFor(url), title, price: null, currency: settings.defaultCurrency, symbol: settings.defaultSymbol, image: meta("og:image") || "", url, isProduct };
  }

  async function addCurrent() {
    const page = getPageItem();
    if (!page.isProduct) { OE.toast && OE.toast("Open a product page to add it."); return; }
    if (collectingForId && findItem(collectingForId)) {
      const it = findItem(collectingForId);
      if (it.listings.some((l) => l.url === page.url)) { OE.toast && OE.toast("That listing is already an option here."); return; }
      it.listings.push(OE.toListing(page));
      focusItemId = collectingForId;
      OE.toast && OE.toast("Added as another option for " + OE.headline(it).title.slice(0, 24) + "…");
      openPanel(); await persist(); return;
    }
    await addNewItem(page);
  }
  async function addNewItem(page) {
    const existing = findItem(page.id);
    if (existing) { existing.qty = (existing.qty || 1) + 1; OE.toast && OE.toast("Increased quantity in " + active().name + "."); }
    else { items().push({ id: page.id, qty: 1, note: "", chosen: 0, listings: [OE.toListing(page)] }); focusItemId = page.id; OE.toast && OE.toast("Added to " + active().name + "."); }
    openPanel(); await persist();
  }
  function openPanel() { if (!panelOpen) { panelOpen = true; root.classList.add("oe-open"); } }

  async function removeItem(id) { active().items = items().filter((x) => x.id !== id); if (collectingForId === id) collectingForId = null; await persist(); }
  async function removeListing(id, idx) {
    const it = findItem(id); if (!it) return;
    if (it.listings.length <= 1) return removeItem(id);
    it.listings.splice(idx, 1);
    if (it.chosen >= it.listings.length) it.chosen = it.listings.length - 1;
    else if (idx < it.chosen) it.chosen -= 1;
    await persist();
  }
  async function setChosen(id, idx) { const it = findItem(id); if (it && it.listings[idx]) { it.chosen = idx; await persist(); } }
  async function setQty(id, q) { const it = findItem(id); if (it) { it.qty = Math.max(1, q); await persist(); } }
  async function setListingPrice(id, idx, text) {
    const it = findItem(id); if (!it || !it.listings[idx]) return;
    const p = OE.parsePrice(text, priceDefaults());
    const l = it.listings[idx];
    l.price = p.value; if (p.currency) { l.currency = p.currency; l.symbol = p.symbol; }
    if (!settings.defaultCurrency && OE.detectCurrency(text).code) {
      settings.defaultCurrency = OE.detectCurrency(text).code; settings.defaultSymbol = OE.detectCurrency(text).sym; OE.setSettings(settings);
    }
    await persist();
  }
  function toggleCompare(id) { collectingForId = (collectingForId === id) ? null : id; render(); }
  async function clearAll() { active().items = []; collectingForId = null; await persist(); }

  /* ---------------- UI ---------------- */
  let root, fab, panel, badge;
  function build() {
    root = document.createElement("div"); root.id = "oe-root"; root.dataset.oeKeep = "1";
    OE.applyTheme(root, settings.theme);
    fab = document.createElement("button"); fab.id = "oe-fab"; fab.type = "button"; fab.dataset.oeKeep = "1";
    fab.innerHTML = `<span class="oe-fab-mark">OE</span><span class="oe-badge" id="oe-badge">0</span>`;
    fab.title = "OliExpress lists"; fab.addEventListener("click", togglePanel);
    panel = document.createElement("div"); panel.id = "oe-panel"; panel.dataset.oeKeep = "1";
    document.documentElement.appendChild(root); root.appendChild(panel); root.appendChild(fab);
    badge = fab.querySelector("#oe-badge");
    panel.addEventListener("click", onPanelClick);
    panel.addEventListener("change", onPanelChange);
    panel.addEventListener("keydown", onPanelKey);
  }
  function togglePanel() { panelOpen = !panelOpen; root.classList.toggle("oe-open", panelOpen); render(); }
  function esc(s) { return (s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

  function chipsRow() {
    const chips = store.lists.map((l) => {
      const n = OE.itemCount(l.items);
      const on = l.id === store.activeId;
      const style = on ? `style="background:${l.color};border-color:${l.color};color:#fff"` : "";
      const dot = on ? "" : `<span class="oe-dot" style="background:${l.color}"></span>`;
      return `<button class="oe-chip${on ? " oe-chip--on" : ""}" data-act="switch" data-id="${esc(l.id)}" ${style}>${dot}${esc(l.name)}<span class="oe-chip-n">${n}</span></button>`;
    }).join("");
    return `<div class="oe-chips">${chips}<button class="oe-chip oe-chip--add" data-act="new-list" title="New list">＋</button></div>`;
  }

  function priceControl(it, idx) {
    const l = it.listings[idx];
    const ph = (l.symbol || priceDefaults().symbol || "") + "0.00";
    if (l.price != null) return `<span class="oe-price" data-act="edit-price" data-idx="${idx}" title="Click to edit">${OE.formatMoney(l.price, l.currency, l.symbol)}</span>`;
    return `<input class="oe-price-input" data-role="price" data-idx="${idx}" placeholder="${esc(ph)}" inputmode="decimal">`;
  }

  function altRow(it, idx) {
    const l = it.listings[idx];
    const checked = idx === (it.chosen || 0) ? "checked" : "";
    const seller = (() => { try { return new URL(l.url).pathname.replace(/^.*\/item\//, "item "); } catch (e) { return "listing"; } })();
    return `<div class="oe-alt${checked ? " oe-alt--on" : ""}" data-idx="${idx}">
      <label class="oe-radio"><input type="radio" name="oe-ch-${esc(it.id)}" data-act="choose" data-idx="${idx}" ${checked}></label>
      <a class="oe-alt-link" href="${esc(l.url)}" target="_blank" rel="noopener" title="${esc(l.url)}">${esc(l.title ? l.title.slice(0, 40) : seller)}</a>
      ${priceControl(it, idx)}
      <button class="oe-remove" data-act="remove-listing" data-idx="${idx}" aria-label="Remove option">×</button>
    </div>`;
  }

  function itemRow(it) {
    const h = OE.headline(it);
    const expanded = it.listings.length > 1 || collectingForId === it.id;
    const starOn = collectingForId === it.id;
    const line = h.price != null ? OE.formatMoney(h.price * (it.qty || 1), h.currency, h.symbol) : "—";
    const img = h.image ? `<img class="oe-thumb" src="${esc(h.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<div class="oe-thumb oe-thumb--ph">OE</div>`;
    const compareCount = it.listings.length > 1 ? `<span class="oe-cmp-n">${it.listings.length}</span>` : "";
    let sub = "";
    if (expanded) {
      const alts = it.listings.map((l, i) => altRow(it, i)).join("");
      const banner = starOn ? `<div class="oe-collect">Comparing this part. Open another seller's listing for the same item and press <b>Add this page</b> to add it as an option.</div>` : "";
      sub = `<div class="oe-alts">${alts}${banner}</div>`;
    }
    return `
      <div class="oe-item${expanded ? " oe-item--exp" : ""}" data-id="${esc(it.id)}">
        ${img}
        <div class="oe-item-main">
          <div class="oe-title-row">
            <a class="oe-item-title" href="${esc(h.url)}" target="_blank" rel="noopener">${esc(h.title)}</a>
            <button class="oe-star${starOn ? " oe-star--on" : ""}" data-act="compare" title="Compare this part across sellers">✱${compareCount}</button>
          </div>
          <div class="oe-item-meta">
            ${it.listings.length > 1 ? `<span class="oe-price">${h.price != null ? OE.formatMoney(h.price, h.currency, h.symbol) : "—"}</span>` : priceControl(it, it.chosen || 0)}
            <span class="oe-qty">
              <button class="oe-q" data-act="dec" aria-label="Decrease">–</button>
              <span class="oe-qn">${it.qty || 1}</span>
              <button class="oe-q" data-act="inc" aria-label="Increase">+</button>
            </span>
            <span class="oe-line">${line}</span>
            <button class="oe-remove" data-act="remove" aria-label="Remove">×</button>
          </div>
          ${sub}
        </div>
      </div>`;
  }

  function render() {
    if (fab) { fab.style.background = grad(active().color); }
    const total = OE.itemCount(items());
    if (badge) { badge.textContent = total; badge.style.display = total ? "flex" : "none"; }
    if (!panelOpen) return;
    OE.applyTheme(root, settings.theme);
    const onProduct = getPageItem().isProduct;
    const canDelete = store.lists.length > 1;
    panel.innerHTML = `
      <div class="oe-head">
        <div class="oe-brand"><span class="oe-logo" style="background:${grad(active().color)}">OE</span> OliExpress <b>Direct</b></div>
        <div class="oe-head-btns">
          <button class="oe-gear${settingsOpen ? " oe-gear--on" : ""}" data-act="settings" title="Settings" aria-label="Settings">⚙</button>
          <button class="oe-close" data-act="close" aria-label="Close">×</button>
        </div>
      </div>
      <div class="oe-settings" ${settingsOpen ? "" : "hidden"}>
        <div class="oe-set-row">
          <span class="oe-set-label">Theme</span>
          <div class="oe-seg">
            ${["system", "light", "dark"].map((t) => `<button class="oe-seg-btn${(settings.theme || "system") === t ? " oe-seg-btn--on" : ""}" data-act="theme" data-theme="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join("")}
          </div>
        </div>
        <div class="oe-set-hint">More options (default currency, list colours) are in the toolbar popup.</div>
      </div>
      ${chipsRow()}
      <div class="oe-listname">
        <input class="oe-name-input" data-role="listname" value="${esc(active().name)}" aria-label="List name">
        ${canDelete ? '<button class="oe-del-list" data-act="del-list" title="Delete this list">Delete</button>' : ""}
      </div>
      <div class="oe-list">
        ${items().length ? items().map(itemRow).join("") : '<div class="oe-empty">This list is empty.<br>Open any product and press <b>Add to OliExpress</b>.</div>'}
      </div>
      <div class="oe-total-row"><span>Running total</span><span class="oe-total" style="-webkit-background:${grad(active().color)}">${OE.formatTotals(items())}</span></div>
      <div class="oe-actions">
        <button class="oe-btn oe-btn--primary" data-act="add-current" style="background:${grad(active().color)}">${onProduct ? (collectingForId ? "Add this page as option" : "Add this page") : "Open a product to add"}</button>
        <button class="oe-btn" data-act="share" ${items().length ? "" : "disabled"}>Share</button>
        <button class="oe-btn oe-btn--ghost" data-act="clear" ${items().length ? "" : "disabled"}>Clear</button>
      </div>
      <div class="oe-share-sheet" id="oe-share-sheet" hidden>
        <div class="oe-share-title">Share "${esc(active().name)}"</div>
        <button class="oe-btn oe-btn--wide" data-act="share-link">Create public share link</button>
        <button class="oe-btn oe-btn--wide" data-act="save-html">Save as HTML page</button>
        <button class="oe-btn oe-btn--wide" data-act="copy-email">Copy as email list</button>
        <div class="oe-share-hint"><b>Heads up:</b> the share link is a public paste made without an account - anyone with the link can view it, so use caution with sensitive lists. The HTML and email options stay on your device.</div>
      </div>`;
    if (focusItemId) {
      const el = panel.querySelector(`.oe-item[data-id="${CSS.escape(focusItemId)}"] .oe-price-input`);
      if (el) el.focus();
      focusItemId = null;
    }
  }

  function onPanelChange(e) {
    const pi = e.target.closest("input.oe-price-input");
    if (pi) { const it = pi.closest(".oe-item"); if (it && pi.value.trim()) setListingPrice(it.dataset.id, parseInt(pi.dataset.idx, 10) || 0, pi.value); return; }
    const rd = e.target.closest('input[data-act="choose"]');
    if (rd) { const it = rd.closest(".oe-item"); setChosen(it.dataset.id, parseInt(rd.dataset.idx, 10) || 0); return; }
    const nm = e.target.closest("input.oe-name-input");
    if (nm) { OE.renameList(active().id, nm.value.trim() || active().name).then((s) => { store = s; }); return; }
  }
  function onPanelKey(e) {
    if (e.key === "Enter" && e.target.classList.contains("oe-price-input")) {
      const it = e.target.closest(".oe-item");
      if (it && e.target.value.trim()) setListingPrice(it.dataset.id, parseInt(e.target.dataset.idx, 10) || 0, e.target.value);
    }
    if (e.key === "Enter" && e.target.classList.contains("oe-name-input")) e.target.blur();
  }

  function onPanelClick(e) {
    const a = e.target.closest("[data-act]"); if (!a) return;
    const act = a.dataset.act;
    const itemEl = a.closest(".oe-item");
    const id = itemEl ? itemEl.dataset.id : null;
    const idx = a.dataset.idx != null ? parseInt(a.dataset.idx, 10) : null;
    if (act === "close") return togglePanel();
    if (act === "settings") { settingsOpen = !settingsOpen; return render(); }
    if (act === "theme") { settings.theme = a.dataset.theme; OE.setSettings(settings); OE.applyTheme(root, settings.theme); return render(); }
    if (act === "switch") return OE.setActiveListId(a.dataset.id).then((s) => { store = s; collectingForId = null; render(); });
    if (act === "new-list") { const name = window.prompt("Name your new list (e.g. Drone build, Birthday gifts):", ""); if (name && name.trim()) OE.createList(name.trim()).then((s) => { store = s; render(); }); return; }
    if (act === "del-list") { if (window.confirm('Delete the list "' + active().name + '" and its items?')) OE.deleteList(active().id).then((s) => { store = s; render(); }); return; }
    if (act === "remove") return removeItem(id);
    if (act === "remove-listing") return removeListing(id, idx);
    if (act === "compare") return toggleCompare(id);
    if (act === "inc") { const it = findItem(id); return setQty(id, (it.qty || 1) + 1); }
    if (act === "dec") { const it = findItem(id); return setQty(id, (it.qty || 1) - 1); }
    if (act === "add-current") return addCurrent();
    if (act === "clear") { if (window.confirm("Clear every item from this list?")) clearAll(); return; }
    if (act === "share") { const s = panel.querySelector("#oe-share-sheet"); if (s) s.hidden = !s.hidden; return; }
    if (act === "share-link") return shareLink();
    if (act === "save-html") return saveHtml();
    if (act === "copy-email") return copyEmail();
    if (act === "edit-price" && id) return promptEditPrice(a, id, idx || 0);
  }

  function promptEditPrice(spanEl, id, idx) {
    const it = findItem(id); const l = it && it.listings[idx];
    const input = document.createElement("input");
    input.className = "oe-price-input"; input.dataset.idx = idx;
    input.value = l && l.price != null ? (l.symbol || "") + l.price : "";
    input.setAttribute("inputmode", "decimal");
    spanEl.replaceWith(input); input.focus();
    input.addEventListener("keydown", (ev) => { if (ev.key === "Enter") input.blur(); });
    input.addEventListener("blur", () => { if (input.value.trim()) setListingPrice(id, idx, input.value); else render(); });
  }

  /* ---------------- share ---------------- */
  async function shareLink() {
    OE.toast && OE.toast("Creating public share link…");
    const text = OE.shareText(active().name, items());
    let resp = null;
    try { resp = await chrome.runtime.sendMessage({ type: "oe-create-paste", text, expiry: settings.pasteExpiry }); } catch (e) {}
    if (resp && resp.url) {
      try { await navigator.clipboard.writeText(resp.url); OE.toast("Public link copied: " + resp.url); }
      catch (e) { window.prompt("Your public share link:", resp.url); }
    } else {
      try { await navigator.clipboard.writeText(text); } catch (e) {}
      OE.toast("Couldn't reach the paste service - copied the list text instead.");
    }
  }
  async function copyEmail() {
    const t = OE.shareText(active().name, items());
    try { await navigator.clipboard.writeText(t); OE.toast("Email-ready list copied."); }
    catch (e) { window.prompt("Copy your list:", t); }
  }
  function saveHtml() {
    const html = OE.buildStandaloneHtml(active().name, items());
    const blob = new Blob([html], { type: "text/html" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = (active().name || "oliexpress-shortlist").replace(/[^\w -]/g, "").replace(/\s+/g, "-").toLowerCase() + ".html";
    document.body.appendChild(a); a.click(); a.remove();
    OE.toast("HTML page saved.");
  }

  /* ---------------- card + inline buttons ---------------- */
  // Add a quick-add button to genuine product tiles only (anchor whose card holds an
  // image and is a reasonable size). Hover-only, and placed as an overlay outside the
  // anchor so it never sits on top of page controls or navigates the link.
  function enhanceCards() {
    document.querySelectorAll('a[href*="/item/"]').forEach((a) => {
      if (a.dataset.oeSeen) return;
      a.dataset.oeSeen = "1";
      const host = a.closest("div") || a.parentElement;
      if (!host || host.dataset.oeCard) return;
      const img = host.querySelector("img");
      if (!img) return; // real product tiles only, never bare text links
      const r = host.getBoundingClientRect();
      if (r.width < 130 || r.height < 130 || r.width > 460) return;
      host.dataset.oeCard = "1";
      host.classList.add("oe-card-host");
      if (getComputedStyle(host).position === "static") host.style.position = "relative";
      const btn = document.createElement("button");
      btn.className = "oe-card-add"; btn.type = "button";
      btn.dataset.oeKeep = "1";
      btn.textContent = collectingForId ? "+ option" : "+ OE";
      btn.title = collectingForId ? "Add as a comparison option" : "Add to your OliExpress list";
      btn.addEventListener("click", (ev) => {
        ev.preventDefault(); ev.stopPropagation();
        const url = OE.cleanUrl(a.href);
        const page = { id: OE.idFor(url), title: img.alt || a.textContent.trim().slice(0, 120) || "AliExpress item", price: null, currency: settings.defaultCurrency, symbol: settings.defaultSymbol, image: img.src || "", url, isProduct: true };
        if (collectingForId && findItem(collectingForId)) {
          const it = findItem(collectingForId);
          if (!it.listings.some((l) => l.url === url)) { it.listings.push(OE.toListing(page)); openPanel(); persist(); OE.toast && OE.toast("Added as an option."); }
          else OE.toast && OE.toast("Already an option here.");
        } else addNewItem(page);
      });
      host.appendChild(btn);
    });
  }
  function injectInlineButton() {
    const it = getPageItem();
    if (!it.isProduct || document.querySelector(".oe-inline-add")) return;
    const h1 = document.querySelector("h1"); if (!h1) return;
    const btn = document.createElement("button");
    btn.className = "oe-inline-add"; btn.type = "button"; btn.textContent = "+ Add to OliExpress";
    btn.addEventListener("click", addCurrent);
    h1.insertAdjacentElement("afterend", btn);
  }

  /* ---------------- init ---------------- */
  Promise.all([OE.getStore(), OE.getSettings()]).then(([s, st]) => {
    store = s; settings = st;
    build(); render(); injectInlineButton();
    let t;
    new MutationObserver(() => { clearTimeout(t); t = setTimeout(() => { injectInlineButton(); enhanceCards(); }, 400); }).observe(document.documentElement, { childList: true, subtree: true });
    setTimeout(enhanceCards, 1200);
  });

  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes[OE.LISTS_KEY]) { store = changes[OE.LISTS_KEY].newValue || store; render(); }
      if (changes[OE.SETTINGS_KEY]) { settings = Object.assign({}, OE.DEFAULT_SETTINGS, changes[OE.SETTINGS_KEY].newValue || {}); OE.applyTheme(root, settings.theme); render(); }
    });
  }
  if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, sender, send) => {
      if (!msg || !msg.type) return;
      if (msg.type === "oe-add-current") { const it = getPageItem(); if (it.isProduct) { addCurrent(); send && send({ ok: true, added: true }); } else send && send({ ok: true, added: false }); }
      else if (msg.type === "oe-open-panel") { if (!panelOpen) togglePanel(); send && send({ ok: true }); }
      return true;
    });
  }
})();
