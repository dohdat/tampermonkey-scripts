import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { FIXTURE_RUN_PARAM, validateFixtureRunId } from "../src/data/fixture-scope.js";
import { buildNotificationsFixture, buildReminderSummaryFixture } from "../dev/fixtures/notifications.js";
import { FIXTURE_APP_PAGE, FIXTURE_COMMAND_PAGE } from "../dev/fixtures/tab-request.js";
import { bridgeFixtureCommand } from "./dev-fixture-bridge.mjs";
import { fixtureTabBridge } from "./dev-fixture-tabs.mjs";
import {
  buildFixturePages, fixtureProfile, getFixtureExtensionId, getFixtureRuntime
} from "./dev-fixture-runtime.mjs";

const usage = `Usage
  npm run dev:fixtures -- connect
  npm run dev:fixtures -- create --title "Example task" [--run RUN] [--open]
  npm run dev:fixtures -- create --file task.json [--run RUN] [--open]
  npm run dev:fixtures -- update TASK --file changes.json --run RUN
  npm run dev:fixtures -- delete TASK --run RUN
  npm run dev:fixtures -- list --run RUN
  npm run dev:fixtures -- seed notifications [--run RUN] [--open]
  npm run dev:fixtures -- seed reminder-summary [--run RUN] [--open]
  npm run dev:fixtures -- seed --file fixture.json [--run RUN] [--open]
  npm run dev:fixtures -- open --run RUN [--view notifications]
  npm run dev:fixtures -- clear --run RUN

Create and seed generate a run when --run is omitted. Commands print JSON.
Connect the fixture bridge once, then keep its tab open. Fixture tabs open in the background.
Existing fixture tabs for the same run refresh after a write.`;

const JSON_INDENT = 2;
const scenarios = new Map([
  ["notifications", buildNotificationsFixture],
  ["reminder-summary", buildReminderSummaryFixture]
]);
const readJson = async (file) => {
  if (!file) {throw new Error("Specify a JSON file with --file.");}
  return JSON.parse((await readFile(file, "utf8")).replace(/^\uFEFF/u, ""));
};

const buildCommands = {
  create: async (_id, options) => ({
    task: options.file ? await readJson(options.file) : { title: options.title }
  }),
  update: async (id, options) => ({ id, task: await readJson(options.file) }),
  delete: (id) => ({ id }),
  seed: async (name, options) => {
    if (options.file) {return { fixture: await readJson(options.file) };}
    const buildFixture = scenarios.get(name);
    if (!buildFixture) {throw new Error("Choose notifications, reminder-summary, or pass --file.");}
    return { fixture: buildFixture() };
  },
  list: () => ({}),
  clear: () => ({}),
  open: () => ({})
};

function fixtureUrl(origin, page, runId, view) {
  const url = new URL(`${origin}/pages/${page}.html`);
  url.searchParams.set(FIXTURE_RUN_PARAM, runId);
  url.searchParams.set("view", view);
  return url;
}

async function runCommand(operation, args, options) {
  if (operation !== "connect" && !Object.hasOwn(buildCommands, operation)) {
    throw new Error("Unknown fixture command. Run npm run dev:fixtures -- --help.");
  }
  const runtime = await getFixtureRuntime();
  const extensionId = await getFixtureExtensionId(runtime);
  const origin = `chrome-extension://${extensionId}`;
  await buildFixturePages(runtime);
  const tabs = fixtureTabBridge(origin, fixtureProfile);
  if (operation === "connect") {return tabs.connect();}

  const [operand] = args;
  const fallbackRun = ["create", "seed"].includes(operation) ? randomUUID() : undefined;
  const runId = validateFixtureRunId(options.run || fallbackRun);
  const payload = await buildCommands[operation](operand, options);
  const view = options.view || (operation === "seed" && scenarios.has(operand) ? "notifications" : "tasks");
  const url = fixtureUrl(origin, FIXTURE_APP_PAGE, runId, view);
  if (operation === "open") {
    await tabs.open(url);
    return { ok: true, runId, url: url.href };
  }
  const command = { operation, view, open: options.open, ...payload };
  const result = await bridgeFixtureCommand(origin, command, async (address) => {
    const commandPage = fixtureUrl(origin, FIXTURE_COMMAND_PAGE, runId, view);
    commandPage.hash = address;
    await tabs.open(commandPage);
  }).catch((error) => {
    throw new Error(`Fixture run "${runId}": ${error.message}`, { cause: error });
  });
  return { ...result, runId, url: url.href };
}

async function main() {
  const { values, positionals: [operation, ...args] } = parseArgs({
    options: {
      help: { type: "boolean" },
      run: { type: "string" },
      title: { type: "string" },
      file: { type: "string" },
      view: { type: "string" },
      open: { type: "boolean" }
    },
    allowPositionals: true
  });
  if (values.help || !operation) {
    console.log(usage);
    return;
  }
  const result = await runCommand(operation, args, values);
  console.log(JSON.stringify(result, null, JSON_INDENT));
  if (!result.ok) {process.exitCode = 1;}
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
