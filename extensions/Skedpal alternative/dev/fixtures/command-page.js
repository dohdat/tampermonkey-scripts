import { FIXTURE_RUN_PARAM, fixtureDatabaseName } from "../../src/data/fixture-scope.js";
import { runFixtureCommand } from "./commands.js";

const status = document.querySelector("[data-test-skedpal='fixture-command-status']");

function getCommandEndpoint() {
  const match = /^#([0-9]+)\/([a-f0-9]{64})$/u.exec(location.hash);
  if (!match) {throw new Error("Launch this page with npm run dev:fixtures.");}
  const [, port, token] = match;
  return new URL(`http://127.0.0.1:${port}/${token}`);
}

function openFixtureApp(runId, view) {
  const app = new URL("./dev-fixture-app.html", location.href);
  app.search = new URLSearchParams({ [FIXTURE_RUN_PARAM]: runId, view });
  location.replace(app);
}

async function executeCommand() {
  const runId = new URLSearchParams(location.search).get(FIXTURE_RUN_PARAM);
  const name = fixtureDatabaseName(runId);
  const endpoint = getCommandEndpoint();
  const response = await fetch(endpoint, { cache: "no-store" });
  if (!response.ok) {throw new Error("This fixture command expired or already ran.");}
  const command = await response.json();
  let result;
  try {
    const data = await runFixtureCommand(command);
    if (command.operation !== "list") {
      const updates = new BroadcastChannel(name);
      updates.postMessage("changed");
      updates.close();
    }
    result = { ok: true, ...data };
  } catch (error) {
    result = { ok: false, error: error.message };
  }
  const receipt = await fetch(endpoint, { method: "POST", body: JSON.stringify(result) });
  if (!receipt.ok) {throw new Error("The fixture command receipt could not be delivered.");}
  status.textContent = result.ok ? "Fixture command completed." : result.error;
  if (result.ok && command.open) {
    openFixtureApp(runId, command.view);
  } else {
    const tab = await chrome.tabs.getCurrent();
    if (tab?.id !== undefined) {await chrome.tabs.remove(tab.id);}
  }
}

executeCommand().catch((error) => {status.textContent = error.message;});
