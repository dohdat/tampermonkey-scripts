import { FIXTURE_RUN_PARAM, validateFixtureRunId } from "../../src/data/fixture-scope.js";

export const FIXTURE_APP_PAGE = "dev-fixture-app";
export const FIXTURE_COMMAND_PAGE = "dev-fixture-command";
export const FIXTURE_RELAY_PAGE = "dev-fixture-relay";
export const FIXTURE_TAB_ADDRESS_PATTERN = /^[0-9]{1,5}\/[a-f0-9]{32}$/u;

export async function openInactiveFixtureTab(browser, path) {
  const match = typeof path === "string" && /^\/pages\/([^/?#]+)\.html\?/u.exec(path);
  if (!match || ![FIXTURE_APP_PAGE, FIXTURE_COMMAND_PAGE].includes(match[1])) {
    throw new Error("The fixture bridge can only open SkedPal fixture pages.");
  }
  const url = new URL(browser.runtime.getURL(path));
  validateFixtureRunId(url.searchParams.get(FIXTURE_RUN_PARAM));
  await browser.tabs.create({ url: url.href, active: false });
}
