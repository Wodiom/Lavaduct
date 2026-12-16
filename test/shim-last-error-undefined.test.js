import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { buildShim, fakeBrowser, runInContext } from "./shim-sandbox.js";

// Chrome's runtime.lastError is undefined when there is no error; Firefox's is
// null (measured in Firefox 161). LastPass checks
// `void 0 === chrome.runtime.lastError` after setting a privacy setting, and
// took every success for a failure.

const LASTPASS = 'chrome.privacy.services.passwordSavingEnabled.set({value:!1},function(){if(void 0===chrome.runtime.lastError)return e();a(new Error("Oops"))});';

function setup(bundle) {
  const browser = fakeBrowser();
  browser.extension.nativeLastError = null;
  Object.defineProperty(browser.extension, "lastError", {
    configurable: true, enumerable: true,
    get() { return browser.extension.nativeLastError; },
    set(v) { browser.extension.nativeLastError = v; },
  });
  const ctx = runInContext(buildShim({}, { "sw.js": bundle }), { browser });
  return { browser, ctx };
}

test("no error reads as undefined, and an error still reads as itself", () => {
  const { browser, ctx } = setup(LASTPASS);
  assert.equal(vm.runInContext("chrome.runtime.lastError === undefined && chrome.extension.lastError === undefined", ctx), true);
  browser.runtime.nativeLastError = { message: "Invalid tab ID: 9" };
  assert.equal(vm.runInContext("chrome.runtime.lastError.message", ctx), "Invalid tab ID: 9");
  vm.runInContext("chrome.extension.lastError = 5", ctx);
  assert.equal(browser.extension.nativeLastError, 5);
});

test("the shim's own callbacks still set and clear it", async () => {
  const { ctx } = setup(LASTPASS + "chrome.sidePanel.open();");
  const seen = await vm.runInContext(`new Promise((resolve) => {
    const out = [];
    chrome.storage.session.setAccessLevel({ accessLevel: "BAD" }, () => {
      out.push(chrome.runtime.lastError && typeof chrome.runtime.lastError.message);
      setTimeout(() => { out.push(chrome.runtime.lastError); resolve(out); }, 0);
    });
  })`, ctx);
  assert.deepEqual([...seen], ["string", undefined]);
});

test("a bundle that doesn't compare lastError with undefined keeps Firefox's property", () => {
  const browser = fakeBrowser();
  const before = Object.getOwnPropertyDescriptor(browser.runtime, "lastError").get;
  runInContext(buildShim({}, { "sw.js": "if(chrome.runtime.lastError)log(chrome.runtime.lastError.message);" }), { browser });
  assert.equal(Object.getOwnPropertyDescriptor(browser.runtime, "lastError").get, before);
});
