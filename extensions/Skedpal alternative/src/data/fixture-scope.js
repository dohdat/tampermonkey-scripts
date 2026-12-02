/* global __SKEDPAL_DEV_FIXTURES__ */
import { DB_NAME } from "../constants.js";

export const FIXTURE_RUN_PARAM = "fixtureRun";
const RUN_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/u;

export function validateFixtureRunId(runId) {
  if (typeof runId !== "string" || !RUN_ID_PATTERN.test(runId)) {
    throw new Error("A fixture run must have a valid lowercase run ID.");
  }
  return runId;
}

export function hasFixtureStorage() {
  return typeof __SKEDPAL_DEV_FIXTURES__ !== "undefined" && __SKEDPAL_DEV_FIXTURES__ === true;
}

export function fixtureDatabaseName(runId) {
  return `${DB_NAME}-fixture-${validateFixtureRunId(runId)}`;
}

export function getDatabaseName() {
  if (!hasFixtureStorage()) {return DB_NAME;}
  const query = new URLSearchParams(globalThis.location.search);
  return fixtureDatabaseName(query.get(FIXTURE_RUN_PARAM));
}
