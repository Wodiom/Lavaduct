// Runs a real Firefox, headless and on a throwaway profile only.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import { buildShim } from "./shim-sandbox.js";
import { firefox, loadAddon } from "./firefox-load.js";

// Chrome takes a webNavigation filter without url, or with keys it doesn't
// filter on; Firefox's schema throws on both. With the shim, a listener added
// the way Acrobat adds it hears navigations, and the script goes on.

test("a webNavigation listener with a filter Firefox refuses hears navigations", { skip: !firefox && "no Firefox installed" }, async (t) => {
  const seen = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      if (body) seen.push(JSON.parse(body));
      res.writeHead(200, { "content-type": "text/html" });
      res.end("<!doctype html><title>page</title>");
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  const BG = `
const report = (o) => fetch(${JSON.stringify(base + "/log")}, { method: "POST", body: JSON.stringify(o) });
chrome.webNavigation.onCommitted.addListener((d) => { if (d.url.endsWith("/page")) report({ committed: d.frameId }); }, { frameType: "outermost_frame" });
report({ ready: true });
`;
  const manifest = {
    manifest_version: 3, name: "Navigation filter", version: "1",
    browser_specific_settings: { gecko: { id: "navigation-filter@lavaduct.test" } },
    permissions: ["webNavigation"],
    host_permissions: ["http://127.0.0.1/*"],
    background: { scripts: ["lavaduct-compat-shim.js", "bg.js"] },
  };
  const files = { "bg.js": BG };
  files["lavaduct-compat-shim.js"] = buildShim({}, files);

  await loadAddon(manifest, files, async ({ chrome }) => {
    for (let i = 0; i < 150 && !seen.length; i++) await sleep(100);
    await chrome(`(() => {
      const win = Services.wm.getMostRecentWindow("navigator:browser");
      win.gBrowser.addTab(${JSON.stringify(base + "/page")}, { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
      return 1;
    })()`);
    for (let i = 0; i < 150 && seen.length < 2; i++) await sleep(100);
  });
  assert.deepEqual(seen, [{ ready: true }, { committed: 0 }]);
});
