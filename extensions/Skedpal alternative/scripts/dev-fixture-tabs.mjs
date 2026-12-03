import { createHash, randomBytes } from "node:crypto";
import { fork } from "node:child_process";
import { once } from "node:events";
import { readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { FIXTURE_TAB_ADDRESS_PATTERN, FIXTURE_RELAY_PAGE } from "../dev/fixtures/tab-request.js";
import { openFixtureUrl } from "./dev-fixture-runtime.mjs";

const TOKEN_BYTES = 16;
const SETUP_TIMEOUT_MS = 10_000;
const PROBE_DELAY_MS = 150;
const REQUEST_TIMEOUT_MS = 10_000;
const CONNECT_COMMAND = "npm run dev:fixtures -- connect";

async function requestFixtureTab(address, path) {
  const opening = path !== undefined;
  const response = await fetch(`http://127.0.0.1:${address}/${opening ? "open" : "ready"}`, {
    method: opening ? "POST" : "GET",
    body: path,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  });
  if (!response.ok) {throw new Error(await response.text() || "The fixture bridge is disconnected.");}
}

async function startTabServer(origin) {
  const script = fileURLToPath(new URL("./dev-fixture-tab-server.mjs", import.meta.url));
  const token = randomBytes(TOKEN_BYTES).toString("hex");
  const child = fork(script, [origin, token], { detached: true, stdio: ["ignore", "ignore", "ignore", "ipc"], windowsHide: true });
  try {
    const [address] = await Promise.race([
      once(child, "message", { signal: AbortSignal.timeout(SETUP_TIMEOUT_MS) }),
      once(child, "exit").then(() => {throw new Error("Could not start the fixture tab bridge.");})
    ]);
    return address;
  } finally {
    child.unref();
  }
}

export function fixtureTabBridge(origin, profile) {
  const key = createHash("sha256").update(JSON.stringify([origin, profile])).digest("hex");
  const stateFile = join(tmpdir(), `skedpal-fixture-bridge-${key}.txt`);

  async function readAddress() {
    const address = await readFile(stateFile, "utf8").catch(() => "");
    return FIXTURE_TAB_ADDRESS_PATTERN.test(address) ? address : "";
  }

  async function isConnected(address) {
    return Boolean(address) && await requestFixtureTab(address).then(() => true, () => false);
  }

  return {
    async connect() {
      if (await isConnected(await readAddress())) {return { ok: true, connected: true };}
      const address = await startTabServer(origin);
      const relay = new URL(`${origin}/pages/${FIXTURE_RELAY_PAGE}.html`);
      relay.hash = address;
      await openFixtureUrl(relay);
      const deadline = Date.now() + SETUP_TIMEOUT_MS;
      while (Date.now() < deadline) {
        if (await isConnected(address)) {
          await writeFile(stateFile, address, { mode: 0o600 });
          return { ok: true, connected: true };
        }
        await delay(PROBE_DELAY_MS);
      }
      throw new Error("Could not connect the fixture bridge. Check the SkedPal Fixture Bridge tab and retry.");
    },
    async open(url) {
      const address = await readAddress();
      if (!await isConnected(address)) {
        throw new Error(`Chrome is disconnected from the fixture bridge. Run ${CONNECT_COMMAND} once and keep the bridge tab open.`);
      }
      await requestFixtureTab(address, `${url.pathname}${url.search}${url.hash}`);
    }
  };
}
