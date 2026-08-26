/* OliExpress Direct - popup logic (lists + settings). */
(function () {
  "use strict";
  const OE = window.OE;
  const $ = (id) => document.getElementById(id);
  let store = null;
  let settings = { ...OE.DEFAULT_SETTINGS };
  const active = () => OE.activeList(store);
  const items = () => active().items;

  function status(msg) { const s = $("status"); s.textContent = msg || ""; if (msg) setTimeout(() => { if (s.textContent === msg) s.textContent = ""; }, 2600); }
  async function activeTab() { return new Promise((r) => chrome.tabs.query({ active: true, currentWindow: true }, (t) => r(t[0]))); }
  function sendToTab(tabId, msg) { return new Promise((r) => { try { chrome.tabs.sendMessage(tabId, msg, (resp) => r(chrome.runtime.lastError ? null : resp)); } catch (e) { r(null); } }); }
  const isAli = (t) => t && /aliexpress\.(com|us|ru)/.test(t.url || "");
  const ph = (it) => { const h = OE.headline(it); return h.image ? `<img src="${OE.escapeHtml(h.image)}" alt="" referrerpolicy="no-referrer">` : `<div class="ph">OE</div>`; };

  function renderLists() {
    $("list-select").innerHTML = store.lists.map((l) => {
      const n = OE.itemCount(l.items);
      return `<option value="${OE.escapeHtml(l.id)}"${l.id === store.activeId ? " selected" : ""}>${OE.escapeHtml(l.name)} (${n})</option>`;
    }).join("");
  }
  function render() {
    renderLists();
    const count = OE.itemCount(items());
    $("wl-count").textContent = count + (count === 1 ? " item" : " items");
    $("wl-total").textContent = OE.formatTotals(items());
    $("wl-total").style.background = "";
    $("wl-list").innerHTML = items().length
      ? items().map((it) => {
          const h = OE.headline(it);
          const p = h.price != null ? OE.formatMoney(h.price, h.currency, h.symbol) : "—";
          const cmp = it.listings.length > 1 ? `<span class="cmp">${it.listings.length} options</span>` : "";
          return `<div class="wl-item">${ph(it)}<div class="t">${OE.escapeHtml(h.title)}${cmp}</div><div class="p">${OE.escapeHtml(p)}</div></div>`;
        }).join("")
      : '<div class="wl-empty">Nothing here yet. Add items from any AliExpress product page.</div>';
    const disabled = !items().length;
    ["share-link", "save-html", "copy-email"].forEach((id) => ($(id).disabled = disabled));
  }

  function renderCcy() {
    $("ccy-select").innerHTML = [`<option value="">Auto</option>`]
      .concat(OE.CURRENCIES.map((c) => `<option value="${c.code}"${settings.defaultCurrency === c.code ? " selected" : ""}>${c.sym} ${c.code}</option>`)).join("");
  }
  function renderTheme() {
    document.querySelectorAll("#theme-seg .seg-btn").forEach((b) => b.classList.toggle("seg-btn--on", b.dataset.theme === (settings.theme || "system")));
    OE.applyTheme(document.documentElement, settings.theme);
  }
  function renderColours() {
    $("colour-lists").innerHTML = store.lists.map((l) => {
      const sw = OE.LIST_COLORS.map((c) => `<button class="sw${c.toLowerCase() === (l.color || "").toLowerCase() ? " sw--on" : ""}" style="background:${c}" data-list="${OE.escapeHtml(l.id)}" data-color="${c}" aria-label="colour"></button>`).join("");
      return `<div class="colour-row"><span class="colour-name">${OE.escapeHtml(l.name)}</span><div class="sw-row">${sw}</div></div>`;
    }).join("");
  }

  async function copyText(txt, ok) { try { await navigator.clipboard.writeText(txt); status(ok); } catch (e) { window.prompt("Copy:", txt); } }
  function saveHtml() {
    const html = OE.buildStandaloneHtml(active().name, items());
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    a.download = (active().name || "oliexpress-shortlist").replace(/[^\w -]/g, "").replace(/\s+/g, "-").toLowerCase() + ".html";
    document.body.appendChild(a); a.click(); a.remove(); status("HTML page saved.");
  }
  async function shareLink() {
    status("Creating public link…");
    const text = OE.shareText(active().name, items());
    let resp = null;
    try { resp = await chrome.runtime.sendMessage({ type: "oe-create-paste", text, expiry: settings.pasteExpiry }); } catch (e) {}
    if (resp && resp.url) copyText(resp.url, "Public link copied.");
    else { await copyText(text, "Paste service unreachable - copied list text instead."); }
  }

  function switchTab(name) {
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("tab--on", t.dataset.tab === name));
    $("pane-lists").hidden = name !== "lists";
    $("pane-settings").hidden = name !== "settings";
  }

  async function init() {
    settings = await OE.getSettings();
    store = await OE.getStore();
    $("declutter-toggle").checked = !!settings.declutterOn;
    renderCcy(); renderTheme(); renderColours(); render();

    const tab = await activeTab();
    if (!isAli(tab)) { $("zap-hint").textContent = "Open aliexpress.com to use clean mode and add items."; $("add-current").disabled = true; }

    document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => switchTab(t.dataset.tab)));

    $("declutter-toggle").addEventListener("change", async (e) => {
      settings.declutterOn = e.target.checked; await OE.setSettings(settings);
      const t = await activeTab(); if (isAli(t)) await sendToTab(t.id, { type: "oe-toggle-declutter", on: settings.declutterOn });
      status(settings.declutterOn ? "Clean mode on" : "Clean mode off");
    });
    document.querySelectorAll("#theme-seg .seg-btn").forEach((b) => b.addEventListener("click", async () => {
      settings.theme = b.dataset.theme; await OE.setSettings(settings); renderTheme(); status("Theme: " + settings.theme);
    }));
    $("ccy-select").addEventListener("change", async (e) => {
      const code = e.target.value; settings.defaultCurrency = code;
      settings.defaultSymbol = code ? ((OE.CURRENCIES.find((c) => c.code === code) || {}).sym || OE.symbolFor(code)) : "";
      await OE.setSettings(settings); status(code ? "Prices default to " + code : "Currency: auto");
    });
    $("colour-lists").addEventListener("click", async (e) => {
      const sw = e.target.closest(".sw"); if (!sw) return;
      store = await OE.setListColor(sw.dataset.list, sw.dataset.color); renderColours(); render(); status("Colour updated.");
    });

    $("list-select").addEventListener("change", async (e) => { store = await OE.setActiveListId(e.target.value); render(); });
    $("new-list").addEventListener("click", async () => { const name = window.prompt("Name your new list (e.g. Drone build, Birthday gifts):", ""); if (name && name.trim()) { store = await OE.createList(name.trim()); render(); renderColours(); status("List created."); } });

    $("zap-btn").addEventListener("click", async () => { const t = await activeTab(); if (!isAli(t)) return status("Open an AliExpress tab first."); await sendToTab(t.id, { type: "oe-start-zap" }); window.close(); });
    $("reset-zap-btn").addEventListener("click", async () => { const t = await activeTab(); if (isAli(t)) await sendToTab(t.id, { type: "oe-reset-zaps" }); status("Zapped elements restored."); });
    $("add-current").addEventListener("click", async () => {
      const t = await activeTab(); if (!isAli(t)) return status("Open an AliExpress product page.");
      const resp = await sendToTab(t.id, { type: "oe-add-current" });
      if (resp && resp.added) { store = await OE.getStore(); render(); status("Added - type its price in the panel."); }
      else status("That page is not a product page.");
    });

    $("share-link").addEventListener("click", shareLink);
    $("copy-email").addEventListener("click", () => copyText(OE.shareText(active().name, items()), "Email list copied."));
    $("save-html").addEventListener("click", saveHtml);
    $("open-ali").addEventListener("click", (e) => { e.preventDefault(); chrome.tabs.create({ url: "https://www.aliexpress.com/" }); });
  }

  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== "local") return;
    if (changes[OE.LISTS_KEY]) { store = await OE.getStore(); render(); renderColours(); }
    if (changes[OE.SETTINGS_KEY]) { settings = await OE.getSettings(); renderCcy(); renderTheme(); }
  });

  document.addEventListener("DOMContentLoaded", init);
})();
