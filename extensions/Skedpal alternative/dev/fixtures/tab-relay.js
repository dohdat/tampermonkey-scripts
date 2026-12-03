import {
  FIXTURE_RELAY_PAGE, FIXTURE_TAB_ADDRESS_PATTERN, openInactiveFixtureTab
} from "./tab-request.js";

const status = document.querySelector("[data-test-skedpal='fixture-relay-status']");
const address = location.hash.slice(1);
const COMMAND_STATUS = 200;

async function keepRelayAvailable() {
  const relay = await chrome.tabs.getCurrent();
  if (relay?.id === undefined) {return;}
  await chrome.tabs.update(relay.id, { autoDiscardable: false });
  const relayUrl = chrome.runtime.getURL(`pages/${FIXTURE_RELAY_PAGE}.html`);
  const tabs = await chrome.tabs.query({ windowId: relay.windowId });
  const staleIds = tabs.filter((tab) => tab.id !== relay.id && tab.url?.startsWith(`${relayUrl}#`)).map((tab) => tab.id);
  if (staleIds.length) {await chrome.tabs.remove(staleIds);}
}

async function respondToTabRequest(endpoint, { id, path }) {
  let errorMessage = "";
  try {
    await openInactiveFixtureTab(chrome, path);
  } catch (error) {
    errorMessage = error.message;
  }
  const receipt = await fetch(`${endpoint}/receipt/${id}`, { method: "POST", body: errorMessage });
  if (!receipt.ok) {throw new Error("The fixture bridge could not receive the tab result.");}
}

async function relayFixtureTabs() {
  await keepRelayAvailable();
  const endpoint = `http://127.0.0.1:${address}`;
  status.textContent = "Connected. Keep this tab open while running SkedPal fixtures.";
  while (status.isConnected) {
    const response = await fetch(`${endpoint}/poll`, { cache: "no-store" });
    if (!response.ok) {throw new Error("The fixture bridge is disconnected.");}
    if (response.status === COMMAND_STATUS) {await respondToTabRequest(endpoint, await response.json());}
  }
}

if (FIXTURE_TAB_ADDRESS_PATTERN.test(address)) {
  relayFixtureTabs().catch(() => {
    status.textContent = "Disconnected. Run npm run dev:fixtures -- connect again.";
  });
} else {
  status.textContent = "Start this bridge with npm run dev:fixtures -- connect.";
}
