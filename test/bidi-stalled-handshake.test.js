// A remote agent that accepts the connection and never answers the WebSocket
// handshake used to hang BidiSession.start() for good: its 30 s deadline was
// only checked between connection attempts, never during one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BidiSession } from "../dist/firefox/bidi.js";

test(
  "a handshake that never finishes ends the start at its deadline",
  { skip: process.platform === "win32" ? "needs a shell script as the fake binary" : false, timeout: 90_000 },
  async () => {
    const sockets = new Set();
    const server = createServer((socket) => sockets.add(socket));
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const { port } = server.address();
    const dir = mkdtempSync(join(tmpdir(), "lavaduct-bidi-stall-"));
    try {
      // Stands in for Firefox: announces the agent's port in the profile, then idles.
      const binary = join(dir, "firefox");
      writeFileSync(
        binary,
        "#!/bin/sh\n" +
          'while [ $# -gt 0 ]; do if [ "$1" = "--profile" ]; then shift; p="$1"; fi; shift; done\n' +
          `printf '{"ws_host":"127.0.0.1","ws_port":${port}}' > "$p/WebDriverBiDiServer.json"\n` +
          "exec sleep 120\n",
      );
      chmodSync(binary, 0o755);
      const profile = join(dir, "profile");
      mkdirSync(profile);
      const install = { binary, installDir: dir, channel: "release", version: "160.0", requireSigning: true };
      const started = Date.now();
      await assert.rejects(BidiSession.start(install, profile), /Couldn't start a remote session/);
      assert.ok(Date.now() - started < 60_000);
    } finally {
      for (const s of sockets) s.destroy();
      server.close();
      rmSync(dir, { recursive: true, force: true });
    }
  },
);
