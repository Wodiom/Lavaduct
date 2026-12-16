import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { wireBackground, SHIM_FILENAME } from "../dist/runtime/shim.js";

// The check that only comments come before a webpack chunk's push let a block
// comment run on past its own "*/" into the next one. A file with a few dozen
// comments ahead of real code then took exponential time to reject: 28 empty
// comments before one stray character held the conversion for about 15 s, and
// every comment more doubled it.

const G = "self.webpackChunkapp";
const push = (id) => `(${G}=${G}||[]).push([[${id}],{${id}(a,e){}}]);\n`;
const SW = 'var r={};r.u=t=>""+t+".js";r.f=(e)=>{importScripts(r.p+r.u(e))};' + `var e=${G}=${G}||[];`;

test("many comments ahead of code keep a file out without stalling the conversion", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "bg-wire-comments-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, "background.js"), SW);
  writeFileSync(join(dir, "1.js"), "/**/".repeat(40) + "0" + push(1));
  writeFileSync(join(dir, "2.js"), "/*! a */\n/* b */".repeat(40) + "\n" + push(2) + "/*# sourceMappingURL=2.js.map */".repeat(40));
  const manifest = { manifest_version: 3, background: { service_worker: "background.js" } };
  const started = Date.now();
  wireBackground(dir, manifest, SHIM_FILENAME);
  assert.ok(Date.now() - started < 2_000, `took ${Date.now() - started} ms`);
  assert.deepEqual(manifest.background.scripts, [SHIM_FILENAME, "2.js", "background.js"]);
});
