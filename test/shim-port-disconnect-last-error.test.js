import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { buildShim, fakeBrowser, runInContext } from "./shim-sandbox.js";

// Chrome says why a port went down through runtime.lastError while its
// onDisconnect listeners run. Firefox sets port.error and leaves lastError
// null (measured in Firefox 161), so Acrobat's native host check,
// `"Specified native messaging host not found." === chrome.runtime.lastError.message`,
// threw "can't access property "message", chrome.runtime.lastError is null".

function makePort() {
  const listeners = [];
  const port = {
    error: null,
    postMessage() {},
    onDisconnect: {
      addListener(fn) { listeners.push(fn); },
      removeListener(fn) { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); },
      hasListener(fn) { return listeners.includes(fn); },
    },
    disconnectWith(error) { port.error = error; for (const fn of [...listeners]) fn(port); },
    listeners,
  };
  return port;
}

const BUNDLE = 'p.onDisconnect.addListener(()=>{if(chrome.runtime.lastError)log(chrome.runtime.lastError.message)});';

function setup(bundle = BUNDLE) {
  const browser = fakeBrowser();
  const ports = [];
  browser.runtime.connectNative = () => { const p = makePort(); ports.push(p); return p; };
  browser.runtime.connect = () => { const p = makePort(); ports.push(p); return p; };
  browser.tabs.connect = () => { const p = makePort(); ports.push(p); return p; };
  const ctx = runInContext(buildShim({}, { "sw.js": bundle }), { browser });
  vm.runInContext("globalThis.seen = []; globalThis.record = () => seen.push(chrome.runtime.lastError ? chrome.runtime.lastError.message : null);", ctx);
  return { browser, ctx, ports };
}

test("onDisconnect sees the port's error as lastError, in Chrome's words for native hosts", () => {
  const { ctx, ports } = setup();
  vm.runInContext(`
    chrome.runtime.connectNative("com.example.host").onDisconnect.addListener(record);
    chrome.runtime.connect({ name: "x" }).onDisconnect.addListener(record);
    chrome.tabs.connect(1).onDisconnect.addListener(record);
  `, ctx);
  ports[0].disconnectWith(new Error("No such native application com.example.host"));
  ports[1].disconnectWith(new Error("Could not establish connection. Receiving end does not exist."));
  ports[2].disconnectWith(null);
  assert.deepEqual([...ctx.seen], [
    "Specified native messaging host not found.",
    "Could not establish connection. Receiving end does not exist.",
    null,
  ]);
  assert.equal(vm.runInContext("chrome.runtime.lastError", ctx), null);
});

test("the add-on's listener can still be found and removed", () => {
  const { ctx, ports } = setup();
  vm.runInContext(`globalThis.port = chrome.runtime.connect(); port.onDisconnect.addListener(record);`, ctx);
  assert.equal(vm.runInContext("port.onDisconnect.hasListener(record)", ctx), true);
  vm.runInContext("port.onDisconnect.removeListener(record)", ctx);
  assert.equal(ports[0].listeners.length, 0);
});

test("a bundle that never reads lastError keeps Firefox's connect", () => {
  const browser = fakeBrowser();
  const connect = () => makePort();
  browser.runtime.connect = connect;
  runInContext(buildShim({}, { "sw.js": "p.onDisconnect.addListener(()=>reconnect());" }), { browser });
  assert.equal(browser.runtime.connect, connect);
});
