import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import v8 from "node:v8";
import { buildShim, fakeBrowser, runInContext, tick } from "./shim-sandbox.js";

// The shim wraps runtime.onMessage to hide its own messages, and kept every
// listener it ever wrapped in a Map. A page that adds and removes a listener
// per request (waiting for one reply) kept each of them alive until it closed.

v8.setFlagsFromString("--expose-gc");
const gc = vm.runInNewContext("gc");

test("a removed onMessage listener can be collected", async () => {
  const browser = fakeBrowser();
  const add = browser.runtime.onMessage.addListener;
  // The background answers storage.session calls for content scripts over
  // messages it hides from the add-on's own listeners.
  const ctx = runInContext(buildShim({}, { "sw.js": "chrome.storage.session.setAccessLevel({})" }), { browser });
  vm.runInContext(`
    globalThis.ref = (() => {
      const fn = () => {};
      chrome.runtime.onMessage.addListener(fn);
      chrome.runtime.onMessage.removeListener(fn);
      return new WeakRef(fn);
    })();
  `, ctx);
  assert.notEqual(browser.runtime.onMessage.addListener, add);
  for (let i = 0; i < 5 && vm.runInContext("ref.deref()", ctx); i++) {
    await tick(10);
    gc();
  }
  assert.equal(vm.runInContext("ref.deref()", ctx), undefined);
});
