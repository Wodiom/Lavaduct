import { test } from "node:test";
import assert from "node:assert/strict";
import { buildReportMarkdown } from "../dist/analyze/report.js";

// CONVERSION_REPORT.md quotes the extension's own strings. Unescaped, Markdown
// read "__MSG_appName__" as bold "MSG_appName", hid <all_urls> as an HTML tag,
// and turned *://*/* into emphasis, so the report lost the very names it was
// pointing at.

test("the extension's strings show up in the report as written", () => {
  const md = buildReportMarkdown(
    { name: "__MSG_appName__ *Pro*", manifestVersion: 3, platforms: "desktop" },
    [
      {
        severity: "warning",
        category: "manifest",
        message: 'manifest.name uses "__MSG_appName__" but no matching message exists.',
        fix: "Ask for <all_urls> or *://*/* [here](javascript:x) ~~once~~ `x` \\n",
      },
    ],
  );
  assert.match(md, /^# Conversion report: \\_\\_MSG\\_appName\\_\\_ \\\*Pro\\\*$/m);
  assert.ok(md.includes('uses "\\_\\_MSG\\_appName\\_\\_" but'), md);
  assert.ok(md.includes("fix: Ask for \\<all\\_urls\\> or \\*://\\*/\\* \\[here\\](javascript:x) \\~\\~once\\~\\~ \\`x\\` \\\\n"), md);
});
