import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const commonSource = readFileSync(join(root, "src/common.js"), "utf8");

function loadOE(initialStorage = {}) {
  const storage = structuredClone(initialStorage);
  const context = {
    URL,
    console,
    location: { href: "https://www.aliexpress.com/item/1005001234567890.html" },
    performance: { now: () => 42.5 },
    window: {},
    chrome: {
      storage: {
        local: {
          get(keys, callback) {
            const wanted = Array.isArray(keys) ? keys : [keys];
            callback(Object.fromEntries(wanted.filter((key) => key in storage).map((key) => [key, storage[key]])));
          },
          set(values, callback) {
            Object.assign(storage, structuredClone(values));
            callback?.();
          },
        },
      },
    },
    btoa(value) {
      return Buffer.from(value, "binary").toString("base64");
    },
    atob(value) {
      return Buffer.from(value, "base64").toString("binary");
    },
  };
  vm.createContext(context);
  vm.runInContext(commonSource, context, { filename: "src/common.js" });
  return { OE: context.window.OE, storage };
}

test("parses common currency formats", () => {
  const { OE } = loadOE();
  assert.equal(OE.parsePrice("US $1,234.56").value, 1234.56);
  assert.equal(OE.parsePrice("€1.234,56").value, 1234.56);
  assert.equal(OE.parsePrice("£ 19.95").currency, "GBP");
  assert.equal(OE.parsePrice("24.50", { currency: "USD", symbol: "$" }).currency, "USD");
});

test("totals only the selected comparison listing", () => {
  const { OE } = loadOE();
  const items = [{
    qty: 2,
    chosen: 1,
    listings: [
      { price: 9, currency: "USD", symbol: "$" },
      { price: 7.5, currency: "USD", symbol: "$" },
    ],
  }];
  assert.equal(OE.computeTotals(items).byCur.USD.value, 15);
  assert.match(OE.formatTotals(items), /15\.00/);
});

test("share encoding round-trips Unicode list data", () => {
  const { OE } = loadOE();
  const items = [{
    qty: 3,
    note: "Für build ✓",
    chosen: 0,
    listings: [{ title: "Moteur 3200 kV", price: 12.5, currency: "EUR", symbol: "€", image: "", url: "https://www.aliexpress.com/item/1005001234567890.html" }],
  }];
  const decoded = OE.decodeShare(OE.encodeShare("Pièces", items));
  assert.equal(decoded.name, "Pièces");
  assert.equal(decoded.items[0].note, "Für build ✓");
  assert.equal(decoded.items[0].listings[0].title, "Moteur 3200 kV");
});

test("standalone HTML escapes list and item content", () => {
  const { OE } = loadOE();
  const html = OE.buildStandaloneHtml("<My list>", [{
    qty: 1,
    note: "<script>alert(1)</script>",
    chosen: 0,
    listings: [{ title: "A & B", price: null, currency: "", symbol: "", image: "", url: "https://www.aliexpress.com/item/1005001234567890.html" }],
  }]);
  assert.match(html, /&lt;My list&gt;/);
  assert.match(html, /A &amp; B/);
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
});

test("migrates a legacy flat wishlist into a named list", async () => {
  const legacy = [{ id: "123", title: "Legacy part", qty: 2, price: 4, currency: "USD", symbol: "$", url: "https://www.aliexpress.com/item/123456789.html" }];
  const { OE, storage } = loadOE({ oe_wishlist: legacy });
  const store = await OE.getStore();
  assert.equal(store.v, 3);
  assert.equal(store.lists[0].items[0].listings[0].title, "Legacy part");
  assert.equal(storage.oe_lists.lists[0].items[0].qty, 2);
});
