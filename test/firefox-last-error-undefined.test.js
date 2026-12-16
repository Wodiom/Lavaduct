// Runs a real Firefox, headless and on a throwaway profile only.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import { buildShim } from "./shim-sandbox.js";
import { firefox, loadAddon } from "./firefox-load.js";

// Firefox's runtime.lastError is null where Chrome's is undefined. With the
// shim, a callback that succeeded reads undefined, and one that failed still
// reads Firefox's error.

test("lastError is undefined after a call that succeeded", { skip: !firefox && "no Firefox installed" }, async (t) => {
  const seen = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => { if (body) seen.push(JSON.parse(body)); res.end(); });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  const BG = `
const report = (o) => fetch(${JSON.stringify(base + "/log")}, { method: "POST", body: JSON.stringify(o) });
chrome.tabs.query({}, () => {
  const ok = void 0 === chrome.runtime.lastError;
  chrome.tabs.get(999999, () => report({ ok, failed: chrome.runtime.lastError && chrome.runtime.lastError.message }));
});
`;
  const manifest = {
    manifest_version: 3, name: "lastError undefined", version: "1",
    browser_specific_settings: { gecko: { id: "last-error-undefined@lavaduct.test" } },
    host_permissions: ["http://127.0.0.1/*"],
    background: { scripts: ["lavaduct-compat-shim.js", "bg.js"] },
  };
  const files = { "bg.js": BG };
  files["lavaduct-compat-shim.js"] = buildShim({}, files);

  await loadAddon(manifest, files, async () => {
    for (let i = 0; i < 150 && !seen.length; i++) await sleep(100);
  });
  assert.deepEqual(seen, [{ ok: true, failed: "Invalid tab ID: 999999" }]);
});
