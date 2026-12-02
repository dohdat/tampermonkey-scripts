import assert from "node:assert/strict";
import { request } from "node:http";
import { afterEach, beforeEach, describe, it } from "mocha";
import FDBFactoryModule from "fake-indexeddb/build/FDBFactory.js";
import { runFixtureCommand } from "../dev/fixtures/commands.js";
import { getAllTasks, getAllTaskImages, getSettings, saveSettings, saveTask, saveTaskImage } from "../src/data/db.js";
import { fixtureDatabaseName, getDatabaseName } from "../src/data/fixture-scope.js";
import { DB_NAME, DEFAULT_WORK_TIMEMAP } from "../src/constants.js";
import { bridgeFixtureCommand } from "../scripts/dev-fixture-bridge.mjs";

let originalGlobals;

function useRun(runId) {
  globalThis.__SKEDPAL_DEV_FIXTURES__ = true;
  globalThis.location = { search: `?fixtureRun=${runId}` };
}

function command(operation, payload = {}) {
  return runFixtureCommand({ operation, ...payload });
}

describe("developer fixtures", () => {
  beforeEach(() => {
    originalGlobals = {
      indexedDB: globalThis.indexedDB,
      location: globalThis.location,
      __SKEDPAL_DEV_FIXTURES__: globalThis.__SKEDPAL_DEV_FIXTURES__
    };
    globalThis.indexedDB = new FDBFactoryModule.default();
    globalThis.__SKEDPAL_DEV_FIXTURES__ = false;
  });

  afterEach(() => {
    Object.assign(globalThis, originalGlobals);
  });

  it("uses the normal database by default and rejects fixture operations there", async () => {
    globalThis.location = { search: "?fixtureRun=alpha" };
    assert.equal(getDatabaseName(), DB_NAME);
    await assert.rejects(command("clear"), /developer bundle/u);
  });

  it("fails closed on missing and invalid fixture scope", async () => {
    useRun("");
    await assert.rejects(command("list"), /valid lowercase run ID/u);
    useRun("../invalid");
    await assert.rejects(command("create", { task: { title: "Invalid" } }), /valid lowercase run ID/u);
  });

  it("creates and updates records in the selected fixture run", async () => {
    useRun("alpha");
    assert.equal(getDatabaseName(), fixtureDatabaseName("alpha"));
    const { task } = await command("create", { task: { id: "case-1", title: "Example" } });
    assert.equal(task.title, "Example");
    assert.equal(task.durationMin, 30);
    const updated = await command("update", {
      id: "case-1",
      task: { title: "Updated", durationMin: 45 }
    });
    assert.equal(updated.task.createdAt, task.createdAt);
    assert.deepEqual((await command("list")).tasks, [updated.task]);
  });

  it("deletes the test task's descendants and attachments atomically", async () => {
    useRun("alpha");
    await command("seed", {
      fixture: { tasks: [
        { id: "child", title: "Child", subtaskParentId: "parent" },
        { id: "parent", title: "Parent" },
        { id: "other", title: "Other task" }
      ] }
    });
    await saveTaskImage({ id: "child-image", taskId: "child" });
    await saveTaskImage({ id: "other-image", taskId: "other" });
    assert.deepEqual((await command("delete", { id: "parent" })).deletedIds, ["parent", "child"]);
    assert.deepEqual((await command("list")).tasks.map(({ id }) => id), ["other"]);
    assert.deepEqual((await getAllTaskImages()).map(({ id }) => id), ["other-image"]);
    assert.deepEqual((await command("delete", { id: "parent" })).deletedIds, []);
  });

  it("rejects a batch with invalid parent references without partial writes", async () => {
    useRun("alpha");
    await assert.rejects(command("seed", {
      fixture: {
        tasks: [
          { id: "valid", title: "Valid" },
          { id: "invalid", title: "Invalid", subtaskParentId: "missing" }
        ],
        settings: { themeId: "light-sky" }
      }
    }), /missing or cyclic parent/u);
    assert.deepEqual((await command("list")).tasks, []);
    assert.notEqual((await getSettings()).themeId, "light-sky");
  });

  it("clears a run while preserving live tasks, favorites and other fixture runs", async () => {
    await saveTask({ id: "same-id", title: "Live task" });
    await saveSettings({ sections: [{ id: "favorite", name: "Live favorite", favorite: true }] });
    useRun("alpha");
    await command("create", { task: { id: "same-id", title: "First fixture" } });
    useRun("bravo");
    await command("create", { task: { id: "same-id", title: "Second fixture" } });
    useRun("alpha");
    await command("clear");
    assert.deepEqual(await getAllTasks(), []);
    assert.equal((await getSettings()).defaultTimeMapId, DEFAULT_WORK_TIMEMAP.id);
    useRun("bravo");
    assert.equal((await getAllTasks())[0].title, "Second fixture");
    globalThis.__SKEDPAL_DEV_FIXTURES__ = false;
    assert.equal((await getAllTasks())[0].title, "Live task");
    assert.equal((await getSettings()).sections[0].name, "Live favorite");
  });
});

describe("developer fixture bridge", () => {
  function requestFixture(url, origin, method = "GET", body = "") {
    return new Promise((resolve, reject) => {
      const call = request(url, { method, headers: { Origin: origin }, agent: false }, (response) => {
        response.setEncoding("utf8");
        let content = "";
        response.on("data", (chunk) => {content += chunk;});
        response.on("end", () => resolve({ status: response.statusCode, body: content }));
        response.on("error", reject);
      });
      call.on("error", reject);
      call.end(body);
    });
  }

  it("serves a command once to the expected extension and accepts its receipt", async () => {
    const origin = "chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const result = await bridgeFixtureCommand(origin, { operation: "list" }, async (address) => {
      const url = `http://127.0.0.1:${address}`;
      assert.equal((await requestFixture(url, "https://example.test")).status, 404);
      const response = await requestFixture(url, origin);
      assert.deepEqual(JSON.parse(response.body), { operation: "list" });
      assert.equal((await requestFixture(url, origin)).status, 410);
      const receipt = await requestFixture(url, origin, "POST", JSON.stringify({ ok: true, tasks: [] }));
      assert.equal(receipt.status, 204);
    });
    assert.deepEqual(result, { ok: true, tasks: [] });
  });
});
