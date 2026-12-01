const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const DB_PATH = path.join(process.env.LOCALAPPDATA || "", "Zed", "db", "0-stable", "db.sqlite");
const WAIT_WORD = new Int32Array(new SharedArrayBuffer(4));
const WORKSPACE_COLUMNS =
  "SELECT workspaces.paths, workspaces.identity_paths, remote_connections.kind, " +
  "remote_connections.host, remote_connections.port, remote_connections.user FROM workspaces ";
const CONNECTION_JOIN = "LEFT JOIN remote_connections ON remote_connections.id = workspaces.remote_connection_id ";

function waitFor(operation, timeout, errorMessage) {
  const deadline = Date.now() + timeout;
  do {
    const value = operation();
    if (value) return value;
    Atomics.wait(WAIT_WORD, 0, 0, 150);
  } while (Date.now() < deadline);
  throw new Error(errorMessage);
}

function activeZedWindow(zed, execFile, allowOnlyWindow = false) {
  try {
    const state = JSON.parse(execFile(zed, ["--debug-state"], {
      encoding: "utf8", windowsHide: true, timeout: 3_000,
    }));
    const active = state.windows?.find((window) => window.active?.platform &&
      (state.active_window_id == null || state.active_window_id === window.id))?.id;
    return active ?? (allowOnlyWindow && state.windows?.length === 1 ? state.windows[0].id : undefined);
  } catch {
    return undefined;
  }
}

function normalizeWindowsPath(value) {
  return path.win32.normalize(value || "").toLowerCase();
}

function matchesZedWorkspace(workspace, target) {
  if (!workspace) return false;
  const paths = [workspace.paths, workspace.identity_paths];
  if (target.remote) {
    return workspace.kind === "ssh" && workspace.host?.toLowerCase() === target.remote.hostname.toLowerCase() &&
      Number(workspace.port || 22) === Number(target.remote.port || 22) &&
      (!workspace.user || !target.remote.username || workspace.user === decodeURIComponent(target.remote.username)) &&
      paths.includes(decodeURIComponent(target.remote.pathname));
  }
  return !workspace.kind && paths.some((entry) => entry && (normalizeWindowsPath(entry) === normalizeWindowsPath(target.cwd) ||
    normalizeWindowsPath(entry) === normalizeWindowsPath(target.identityPath)));
}

function readWindowsDatabase(query, values, dbPath) {
  if (!fs.existsSync(dbPath)) return undefined;
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    return db.prepare(query).all(...values);
  } finally {
    db.close();
  }
}

function selectedZedWorkspace(windowId, dbPath = DB_PATH) {
  return readWindowsDatabase(WORKSPACE_COLUMNS + CONNECTION_JOIN +
    "JOIN scoped_kv_store ON workspaces.workspace_id = json_extract(scoped_kv_store.value, '$.active_workspace_id') " +
    "WHERE scoped_kv_store.namespace = 'multi_workspace_state' AND scoped_kv_store.key = ? " +
    "AND workspaces.window_id = ? AND workspaces.session_id IS NOT NULL", [String(windowId), windowId], dbPath)?.[0];
}

function existingSshUrl(windowId, url, dbPath = DB_PATH) {
  const workspaces = readWindowsDatabase(WORKSPACE_COLUMNS + CONNECTION_JOIN +
    "WHERE workspaces.window_id = ? AND workspaces.session_id IS NOT NULL AND remote_connections.kind = 'ssh'",
  [windowId], dbPath);
  const workspace = workspaces?.find((item) => matchesZedWorkspace(item, { remote: url }));
  if (!workspace) return undefined;
  const target = new URL(url);
  target.username = workspace.user || "";
  target.port = workspace.port || "";
  return target.href;
}

module.exports = { activeZedWindow, existingSshUrl, matchesZedWorkspace, selectedZedWorkspace, waitFor };
