/* OliExpress Direct - background service worker.
   Creates a public "open web share" paste from an extension context so it is not
   blocked by page CORS. Tries paste.rs first, then dpaste.org. Returns a URL. */
"use strict";

async function pasteRs(text) {
  const r = await fetch("https://paste.rs/", { method: "POST", body: text });
  if (!r.ok) throw new Error("paste.rs " + r.status);
  const url = (await r.text()).trim();
  if (!/^https?:\/\//.test(url)) throw new Error("paste.rs bad response");
  return url;
}

async function dpaste(text, expiry) {
  const body = new URLSearchParams({
    content: text,
    format: "url",
    lexer: "text",
    expires: expiry || "604800"
  });
  const r = await fetch("https://dpaste.org/api/", { method: "POST", body });
  if (!r.ok) throw new Error("dpaste " + r.status);
  let url = (await r.text()).trim().replace(/^["']|["']$/g, "");
  if (!/^https?:\/\//.test(url)) throw new Error("dpaste bad response");
  return url;
}

async function createPaste(text, expiry) {
  const errors = [];
  for (const fn of [() => pasteRs(text), () => dpaste(text, expiry)]) {
    try { return { url: await fn() }; }
    catch (e) { errors.push(e.message); }
  }
  return { error: errors.join("; ") || "All paste hosts failed" };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === "oe-create-paste") {
    createPaste(msg.text || "", msg.expiry).then(sendResponse);
    return true; // async
  }
});
