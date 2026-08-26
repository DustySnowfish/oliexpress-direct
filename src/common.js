/* OliExpress Direct - shared helpers (content scripts + popup).
   Attached to window.OE. */
(function () {
  "use strict";
  const OE = (window.OE = window.OE || {});

  OE.LISTS_KEY = "oe_lists";        // { v, activeId, lists: [ {id, name, color, items:[ITEM]} ] }
  OE.WISHLIST_KEY = "oe_wishlist";  // legacy v1 flat array
  OE.SETTINGS_KEY = "oe_settings";
  OE.DEFAULT_SETTINGS = { declutterOn: true, hiddenSelectors: {}, defaultCurrency: "", defaultSymbol: "", theme: "system", pasteExpiry: "604800" };

  // ITEM  = { id, qty, note, chosen, listings:[LISTING] }
  // LISTING = { title, price, currency, symbol, image, url }

  OE.LIST_COLORS = ["#ff4747", "#2f6df6", "#12b886", "#f59f00", "#a855f7", "#e64980", "#0ea5b7", "#f76707"];

  /* ---------- price parsing ---------- */
  const CURRENCY_SYMBOLS = [
    { re: /US\s*\$|USD/i, code: "USD", sym: "$" },
    { re: /£|GBP/i, code: "GBP", sym: "£" },
    { re: /€|EUR/i, code: "EUR", sym: "€" },
    { re: /R\$|BRL/i, code: "BRL", sym: "R$" },
    { re: /₽|RUB/i, code: "RUB", sym: "₽" },
    { re: /₹|INR/i, code: "INR", sym: "₹" },
    { re: /AU\s*\$|AUD/i, code: "AUD", sym: "A$" },
    { re: /CA\s*\$|CAD/i, code: "CAD", sym: "C$" },
    { re: /\$/, code: "USD", sym: "$" }
  ];
  OE.CURRENCIES = [
    { code: "GBP", sym: "£" }, { code: "USD", sym: "$" }, { code: "EUR", sym: "€" },
    { code: "AUD", sym: "A$" }, { code: "CAD", sym: "C$" }, { code: "INR", sym: "₹" },
    { code: "BRL", sym: "R$" }, { code: "RUB", sym: "₽" }
  ];

  OE.detectCurrency = function (text) {
    if (!text) return { code: "", sym: "" };
    for (const c of CURRENCY_SYMBOLS) if (c.re.test(text)) return { code: c.code, sym: c.sym };
    return { code: "", sym: "" };
  };
  OE.parseAmount = function (text) {
    if (text == null) return null;
    const m = String(text).match(/[\d][\d.,\s]*\d|\d/);
    if (!m) return null;
    let s = m[0].replace(/\s/g, "");
    const hasComma = s.includes(","), hasDot = s.includes(".");
    if (hasComma && hasDot) {
      if (s.lastIndexOf(",") > s.lastIndexOf(".")) s = s.replace(/\./g, "").replace(",", ".");
      else s = s.replace(/,/g, "");
    } else if (hasComma) {
      const parts = s.split(",");
      s = (parts.length === 2 && parts[1].length === 2) ? parts[0] + "." + parts[1] : s.replace(/,/g, "");
    }
    const v = parseFloat(s);
    return isNaN(v) ? null : v;
  };
  OE.parsePrice = function (text, defaults) {
    const cur = OE.detectCurrency(text);
    const value = OE.parseAmount(text);
    let code = cur.code, sym = cur.sym;
    if (!code && defaults && defaults.currency) { code = defaults.currency; sym = defaults.symbol || OE.symbolFor(defaults.currency); }
    return { value, currency: code, symbol: sym, raw: (text || "").trim() };
  };
  OE.formatMoney = function (value, currency, symbol) {
    if (value == null || isNaN(value)) return "—";
    const sym = symbol || OE.symbolFor(currency) || "";
    const n = value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return sym ? sym + n : n + (currency ? " " + currency : "");
  };
  OE.symbolFor = function (code) { const f = CURRENCY_SYMBOLS.find((c) => c.code === code); return f ? f.sym : ""; };

  /* ---------- item helpers (variants) ---------- */
  OE.headline = function (item) {
    if (!item.listings || !item.listings.length) return { title: "", price: null };
    const i = Math.min(item.chosen || 0, item.listings.length - 1);
    return item.listings[i];
  };
  OE.itemCount = function (items) { return items.reduce((n, it) => n + (it.qty || 1), 0); };

  OE.computeTotals = function (items) {
    const byCur = {};
    for (const it of items) {
      const h = OE.headline(it);
      if (!h || h.price == null || isNaN(h.price)) continue;
      const q = it.qty || 1;
      const key = h.currency || h.symbol || "?";
      if (!byCur[key]) byCur[key] = { value: 0, currency: h.currency, symbol: h.symbol };
      byCur[key].value += h.price * q;
    }
    return { byCur };
  };
  OE.formatTotals = function (items) {
    const { byCur } = OE.computeTotals(items);
    const keys = Object.keys(byCur);
    if (!keys.length) return "—";
    return keys.map((k) => OE.formatMoney(byCur[k].value, byCur[k].currency, byCur[k].symbol)).join("  +  ");
  };

  /* ---------- share encode / decode ---------- */
  OE.encodeShare = function (name, items) {
    const slim = {
      n: name || "",
      i: items.map((it) => ({
        q: it.qty && it.qty > 1 ? it.qty : undefined,
        note: it.note || undefined,
        ch: it.chosen ? it.chosen : undefined,
        ls: (it.listings || []).map((l) => ({
          t: l.title || "", p: l.price != null ? l.price : "", c: l.currency || "",
          s: l.symbol || "", m: l.image || "", u: l.url || ""
        }))
      }))
    };
    const json = JSON.stringify(slim);
    const b64 = btoa(unescape(encodeURIComponent(json)));
    return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  };

  OE.decodeShare = function (str) {
    try {
      let b64 = str.replace(/-/g, "+").replace(/_/g, "/");
      while (b64.length % 4) b64 += "=";
      const parsed = JSON.parse(decodeURIComponent(escape(atob(b64))));
      const name = Array.isArray(parsed) ? "" : (parsed.n || "");
      const rawItems = Array.isArray(parsed) ? parsed : (parsed.i || []);
      const items = rawItems.map((o) => {
        if (o.ls) {
          return {
            qty: o.q || 1, note: o.note || "", chosen: o.ch || 0,
            listings: o.ls.map((l) => ({ title: l.t || "", price: l.p === "" ? null : Number(l.p), currency: l.c || "", symbol: l.s || "", image: l.m || "", url: l.u || "" }))
          };
        }
        // legacy flat item -> single listing
        return {
          qty: o.q || 1, note: o.note || "", chosen: 0,
          listings: [{ title: o.t || "", price: o.p === "" ? null : Number(o.p), currency: o.c || "", symbol: o.s || "", image: o.m || o.i || "", url: o.u || "" }]
        };
      });
      return { name, items };
    } catch (e) { return null; }
  };

  /* ---------- plain-text share (for keyless paste / email) ---------- */
  OE.shareText = function (name, items) {
    const lines = [name || "OliExpress shortlist", ""];
    items.forEach((it) => {
      const h = OE.headline(it);
      const q = it.qty || 1;
      const p = h.price != null ? OE.formatMoney(h.price, h.currency, h.symbol) : "(no price)";
      lines.push(`- ${q}x ${h.title}  |  ${p}  |  ${h.url}`);
      if (it.note) lines.push(`    note: ${it.note}`);
      if (it.listings && it.listings.length > 1) {
        it.listings.forEach((l, idx) => {
          if (idx === (it.chosen || 0)) return;
          const lp = l.price != null ? OE.formatMoney(l.price, l.currency, l.symbol) : "(no price)";
          lines.push(`    alt: ${lp}  |  ${l.url}`);
        });
      }
    });
    lines.push("", "Running total: " + OE.formatTotals(items), "Made with OliExpress Direct");
    return lines.join("\n");
  };

  /* ---------- standalone shareable HTML page ---------- */
  OE.escapeHtml = function (s) {
    return (s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  };
  OE.buildStandaloneHtml = function (name, items) {
    const e = OE.escapeHtml;
    const total = OE.formatTotals(items);
    const count = OE.itemCount(items);
    const rows = items.map((it) => {
      const h = OE.headline(it);
      const q = it.qty || 1;
      const unit = h.price != null ? OE.formatMoney(h.price, h.currency, h.symbol) : "—";
      const line = h.price != null ? OE.formatMoney(h.price * q, h.currency, h.symbol) : "—";
      const img = h.image ? `<img src="${e(h.image)}" alt="" referrerpolicy="no-referrer">` : `<div class="ph">OE</div>`;
      let note = it.note ? `<div class="note">${e(it.note)}</div>` : "";
      if (it.listings && it.listings.length > 1) {
        const alts = it.listings.map((l, i) => (i === (it.chosen || 0) ? null : (l.price != null ? OE.formatMoney(l.price, l.currency, l.symbol) : "?"))).filter(Boolean);
        note += `<div class="note">chosen from ${it.listings.length} listings (others: ${alts.map(e).join(", ")})</div>`;
      }
      return `<tr><td class="thumb">${img}</td><td class="name"><a href="${e(h.url)}" target="_blank" rel="noopener">${e(h.title)}</a>${note}</td><td class="num">${e(unit)}</td><td class="num">${q}</td><td class="num strong">${e(line)}</td></tr>`;
    }).join("");
    return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(name || "OliExpress shortlist")}</title>
<style>
  :root{color-scheme:light dark;--bg:#f6f7f9;--card:#fff;--ink:#1c1f24;--mut:#6b7280;--line:#e6e8eb;--brand:#ff4747;--brand2:#ff7a18}
  @media(prefers-color-scheme:dark){:root{--bg:#0f1216;--card:#171b21;--ink:#eceef1;--mut:#9aa3ad;--line:#262b32}}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
  .wrap{max-width:760px;margin:0 auto;padding:28px 18px 60px}
  .brand{display:flex;align-items:center;gap:10px;font-weight:600;font-size:16px;margin-bottom:10px;color:var(--mut)}
  .logo{width:26px;height:26px;border-radius:7px;display:grid;place-items:center;color:#fff;font-weight:800;font-size:12px;background:linear-gradient(135deg,var(--brand2),var(--brand))}
  h1{font-size:22px;margin:0 0 2px}
  .sub{color:var(--mut);margin:0 0 20px}
  table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden}
  td{padding:12px;border-top:1px solid var(--line);vertical-align:middle}
  tr:first-child td{border-top:0}
  .thumb{width:64px}
  .thumb img,.thumb .ph{width:52px;height:52px;border-radius:8px;object-fit:cover;background:#e6e8eb;display:block}
  .thumb .ph{display:grid;place-items:center;color:#9aa3ad;font-weight:800;font-size:12px}
  .name a{color:var(--ink);text-decoration:none;font-weight:500}
  .name a:hover{color:var(--brand)}
  .name .note{color:var(--mut);font-size:12px;margin-top:3px}
  .num{text-align:right;white-space:nowrap}
  .strong{font-weight:700}
  .total{display:flex;justify-content:space-between;align-items:center;margin-top:18px;padding:16px 18px;background:var(--card);border:1px solid var(--line);border-radius:14px;font-size:17px}
  .total .amt{font-weight:800;font-size:22px;background:linear-gradient(135deg,var(--brand2),var(--brand));-webkit-background-clip:text;background-clip:text;color:transparent}
  .foot{margin-top:26px;color:var(--mut);font-size:13px;text-align:center}
  @media(max-width:520px){.thumb{display:none}}
</style></head>
<body><div class="wrap">
  <div class="brand"><span class="logo">OE</span> OliExpress Direct</div>
  <h1>${e(name || "Shared shortlist")}</h1>
  <p class="sub">${count} item${count === 1 ? "" : "s"}</p>
  <table>${rows || '<tr><td style="padding:24px;text-align:center;color:var(--mut)">This shortlist is empty.</td></tr>'}</table>
  <div class="total"><span>Running total</span><span class="amt">${e(total)}</span></div>
  <p class="foot">Prices and availability are set on AliExpress and may change. Made with OliExpress Direct.</p>
</div></body></html>`;
  };

  /* ---------- misc ---------- */
  OE.cleanUrl = function (url) {
    try { const u = new URL(url, location.href); u.search = ""; u.hash = ""; return u.toString(); } catch (e) { return url; }
  };
  OE.idFor = function (url) {
    const m = (url || "").match(/\/item\/(?:[^/]*?)(\d{6,})\.html/);
    if (m) return m[1];
    const m2 = (url || "").match(/(\d{8,})/);
    return m2 ? m2[1] : (url || "").slice(0, 64);
  };
  OE.uid = function () {
    return "l" + Math.abs((Date.now() ^ (performance.now() * 1000)) | 0).toString(36) + Math.floor(performance.now() % 1000).toString(36);
  };
  OE.applyTheme = function (rootEl, theme) {
    if (!rootEl) return;
    if (theme === "light" || theme === "dark") rootEl.setAttribute("data-theme", theme);
    else rootEl.removeAttribute("data-theme");
  };

  /* ---------- storage ---------- */
  const hasChrome = typeof chrome !== "undefined" && chrome.storage && chrome.storage.local;
  function get(keys) { return new Promise((res) => hasChrome ? chrome.storage.local.get(keys, res) : res({})); }
  function set(obj) { return new Promise((res) => hasChrome ? chrome.storage.local.set(obj, res) : res()); }

  OE.getSettings = async function () {
    const r = await get([OE.SETTINGS_KEY]);
    return Object.assign({}, OE.DEFAULT_SETTINGS, r[OE.SETTINGS_KEY] || {});
  };
  OE.setSettings = function (s) { return set({ [OE.SETTINGS_KEY]: s }); };

  // Convert a captured page object {title,price,...} to a LISTING.
  OE.toListing = function (p) {
    return { title: p.title || "", price: p.price != null ? p.price : null, currency: p.currency || "", symbol: p.symbol || "", image: p.image || "", url: p.url || "" };
  };

  function migrateItem(raw) {
    if (raw && raw.listings) { // already v3
      raw.qty = raw.qty || 1; raw.note = raw.note || ""; raw.chosen = raw.chosen || 0;
      return raw;
    }
    // v2 flat item -> v3
    return { id: raw.id || OE.idFor(raw.url), qty: raw.qty || 1, note: raw.note || "", chosen: 0, listings: [OE.toListing(raw)] };
  }

  OE.getStore = async function () {
    const r = await get([OE.LISTS_KEY, OE.WISHLIST_KEY]);
    let store = r[OE.LISTS_KEY];
    if (!store || !store.lists || !store.lists.length) {
      const legacy = (r[OE.WISHLIST_KEY] || []).map(migrateItem);
      const first = { id: OE.uid(), name: "My shortlist", color: OE.LIST_COLORS[0], items: legacy };
      store = { v: 3, activeId: first.id, lists: [first] };
      await set({ [OE.LISTS_KEY]: store });
      return store;
    }
    // ensure shape (colours, item migration)
    let changed = false;
    store.lists.forEach((l, i) => {
      if (!l.color) { l.color = OE.LIST_COLORS[i % OE.LIST_COLORS.length]; changed = true; }
      if (l.items && l.items.length && !l.items[0].listings) { l.items = l.items.map(migrateItem); changed = true; }
    });
    if (!store.activeId || !store.lists.find((l) => l.id === store.activeId)) { store.activeId = store.lists[0].id; changed = true; }
    if (changed) { store.v = 3; await set({ [OE.LISTS_KEY]: store }); }
    return store;
  };
  OE.setStore = function (store) { return set({ [OE.LISTS_KEY]: store }); };
  OE.activeList = function (store) { return store.lists.find((l) => l.id === store.activeId) || store.lists[0]; };

  OE.createList = async function (name) {
    const store = await OE.getStore();
    const l = { id: OE.uid(), name: name || "New list", color: OE.LIST_COLORS[store.lists.length % OE.LIST_COLORS.length], items: [] };
    store.lists.push(l); store.activeId = l.id;
    await OE.setStore(store); return store;
  };
  OE.renameList = async function (id, name) {
    const store = await OE.getStore();
    const l = store.lists.find((x) => x.id === id); if (l) l.name = name || l.name;
    await OE.setStore(store); return store;
  };
  OE.setListColor = async function (id, color) {
    const store = await OE.getStore();
    const l = store.lists.find((x) => x.id === id); if (l) l.color = color;
    await OE.setStore(store); return store;
  };
  OE.deleteList = async function (id) {
    const store = await OE.getStore();
    if (store.lists.length <= 1) return store;
    store.lists = store.lists.filter((x) => x.id !== id);
    if (store.activeId === id) store.activeId = store.lists[0].id;
    await OE.setStore(store); return store;
  };
  OE.setActiveListId = async function (id) {
    const store = await OE.getStore();
    if (store.lists.find((x) => x.id === id)) { store.activeId = id; await OE.setStore(store); }
    return store;
  };
})();
