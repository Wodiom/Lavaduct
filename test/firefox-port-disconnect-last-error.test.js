// Runs a real Firefox, headless and on a throwaway profile only.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import { buildShim } from "./shim-sandbox.js";
import { firefox, loadAddon } from "./firefox-load.js";

// Firefox reports why a port went down on port.error and leaves
// runtime.lastError null in onDisconnect, where Chrome sets lastError. With the
// shim, the listener of a port Firefox hands back from connectNative and
// connect reads the error as lastError, in Chrome's words for a missing host.
// Acrobat's check for its native host threw on the null instead.

test("a port's onDisconnect reads Firefox's port.error as lastError", { skip: !firefox && "no Firefox installed" }, async (t) => {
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
const message = () => chrome.runtime.lastError ? chrome.runtime.lastError.message : null;
chrome.runtime.connectNative("com.lavaduct.test.missing").onDisconnect.addListener(() => report({ port: "native", lastError: message() }));
chrome.runtime.connect({ name: "nobody" }).onDisconnect.addListener(() => report({ port: "runtime", lastError: message() }));
`;
  const manifest = {
    manifest_version: 3, name: "Port lastError", version: "1",
    browser_specific_settings: { gecko: { id: "port-last-error@lavaduct.test" } },
    permissions: ["nativeMessaging"],
    host_permissions: ["http://127.0.0.1/*"],
    background: { scripts: ["lavaduct-compat-shim.js", "bg.js"] },
  };
  const files = { "bg.js": BG };
  files["lavaduct-compat-shim.js"] = buildShim({}, files);

  await loadAddon(manifest, files, async () => {
    for (let i = 0; i < 150 && seen.length < 2; i++) await sleep(100);
  });
  assert.deepEqual(seen.sort((a, b) => a.port.localeCompare(b.port)), [
    { port: "native", lastError: "Specified native messaging host not found." },
    { port: "runtime", lastError: "Could not establish connection. Receiving end does not exist." },
  ]);
});
