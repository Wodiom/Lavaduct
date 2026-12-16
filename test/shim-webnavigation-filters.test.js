import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { buildShim, fakeBrowser, plain, runInContext } from "./shim-sandbox.js";

// Chrome's webNavigation filters are all optional, so addListener(fn, {}) or a
// filter with a key Chrome doesn't filter on hears every navigation. Firefox
// requires a non-empty url list and refuses other keys, measured in Firefox
// 161: "Type error for parameter filters (Property "url" is required)". Acrobat
// registers onBeforeNavigate with { frameType: "outermost_frame" } in the
// middle of a comma expression, so the throw also kept the listeners after it
// from being added.

// An event that checks its filter the way Firefox's webNavigation schema does.
function firefoxNavigationEvent(name) {
  const listeners = [];
  return {
    listeners,
    addListener(fn, ...rest) {
      const filter = rest[0];
      if (filter !== undefined) {
        if (!Array.isArray(filter.url)) throw new Error(`Type error for parameter filters (Property "url" is required) for webNavigation.${name}.`);
        const extra = Object.keys(filter).find((k) => k !== "url");
        if (extra) throw new Error(`Type error for parameter filters (Unexpected property "${extra}") for webNavigation.${name}.`);
      }
      listeners.push({ fn, rest });
    },
    removeListener(fn) { const i = listeners.findIndex((l) => l.fn === fn); if (i >= 0) listeners.splice(i, 1); },
    hasListener(fn) { return listeners.some((l) => l.fn === fn); },
  };
}

function setup(bundle) {
  const browser = fakeBrowser();
  browser.webNavigation = {
    onBeforeNavigate: firefoxNavigationEvent("onBeforeNavigate"),
    onCommitted: firefoxNavigationEvent("onCommitted"),
    getFrame: () => Promise.resolve(null),
  };
  const ctx = runInContext(buildShim({}, { "sw.js": bundle }), { browser });
  return { browser, ctx };
}

const ACROBAT =
  'chrome.webNavigation.onBeforeNavigate.addListener(r(a.handlerTabs),{frameType:"outermost_frame"}),' +
  "chrome.webNavigation.onBeforeNavigate.addListener(({tabId:e,frameId:o,url:s,timeStamp:r})=>{0===o&&p(e,r,s)});";

test("a filter without url, or with keys Firefox refuses, registers the listener", () => {
  const { browser, ctx } = setup(ACROBAT);
  vm.runInContext(`
    globalThis.a = () => {}; globalThis.b = () => {}; globalThis.c = () => {};
    chrome.webNavigation.onBeforeNavigate.addListener(a, { frameType: "outermost_frame" });
    chrome.webNavigation.onBeforeNavigate.addListener(b);
    chrome.webNavigation.onCommitted.addListener(c, { url: [{ hostSuffix: "example.com" }], frameType: "outermost_frame" });
  `, ctx);
  const before = browser.webNavigation.onBeforeNavigate.listeners;
  assert.deepEqual(before.map((l) => [l.fn, l.rest.length]), [[ctx.a, 0], [ctx.b, 0]]);
  assert.deepEqual(plain(browser.webNavigation.onCommitted.listeners[0].rest), [{ url: [{ hostSuffix: "example.com" }] }]);
  assert.equal(vm.runInContext("chrome.webNavigation.onBeforeNavigate.hasListener(a)", ctx), true);
  vm.runInContext("chrome.webNavigation.onBeforeNavigate.removeListener(a)", ctx);
  assert.deepEqual(before.map((l) => l.fn), [ctx.b]);
});

test("a url Firefox can't take still throws, as it does in Chrome", () => {
  const { ctx } = setup(ACROBAT);
  assert.throws(() => vm.runInContext(`chrome.webNavigation.onCommitted.addListener(() => {}, { url: "x" })`, ctx), /Property "url" is required/);
});

test("a bundle that doesn't use webNavigation keeps Firefox's addListener", () => {
  const browser = fakeBrowser();
  const ev = firefoxNavigationEvent("onCommitted");
  const add = ev.addListener;
  browser.webNavigation = { onCommitted: ev };
  runInContext(buildShim({}, { "sw.js": "chrome.tabs.onUpdated.addListener(f);" }), { browser });
  assert.equal(ev.addListener, add);
});
