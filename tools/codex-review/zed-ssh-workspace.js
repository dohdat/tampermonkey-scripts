const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { DatabaseSync } = require("node:sqlite");
const { readZedSettings } = require("./zed-review-launcher.js");

const WORKSPACE_WAIT_MS = 30_000;
const POLL_MS = 125;
const WAIT_WORD = new Int32Array(new SharedArrayBuffer(4));

function readZedState(zed) {
  try {
    return JSON.parse(execFileSync(zed, ["--debug-state"], {
      encoding: "utf8", windowsHide: true, timeout: 3_000,
    }));
  } catch {
    return null;
  }
}

function activeWindowId(state) {
  return state?.windows?.find((window) => (
    window.active?.platform && (state.active_window_id == null || state.active_window_id === window.id)
  ))?.id;
}

function readRemoteWorkspaces(db, workspaceUrl) {
  const root = decodeURIComponent(workspaceUrl.pathname);
  return db.prepare(`
    SELECT workspaces.workspace_id, workspaces.window_id, workspaces.identity_paths, workspaces.session_id,
      remote_connections.user, remote_connections.port
    FROM workspaces JOIN remote_connections ON remote_connections.id = workspaces.remote_connection_id
    WHERE remote_connections.kind = 'ssh' AND lower(remote_connections.host) = lower(?)
      AND coalesce(remote_connections.port, 22) = ?
      AND (workspaces.paths = ? OR workspaces.identity_paths = ?)
    ORDER BY workspaces.timestamp DESC
  `).all(workspaceUrl.hostname, Number(workspaceUrl.port || 22), root, root).filter((workspace) => (
    !workspace.user || !workspaceUrl.username || workspace.user === decodeURIComponent(workspaceUrl.username)
  ));
}

function isActiveSshWorkspace(db, state, workspaceUrl) {
  const windowId = activeWindowId(state);
  if (windowId == null) return false;

  const active = readWindowWorkspace(db, windowId);
  if (!active?.session_id) return false;
  return readRemoteWorkspaces(db, workspaceUrl).some((workspace) => (
    workspace.window_id === windowId && workspace.workspace_id === active.workspace_id
  ));
}

function readWindowWorkspace(db, windowId) {
  return db.prepare(`
    SELECT workspaces.workspace_id, workspaces.session_id FROM scoped_kv_store
    JOIN workspaces ON workspaces.workspace_id = json_extract(scoped_kv_store.value, '$.active_workspace_id')
    WHERE scoped_kv_store.namespace = 'multi_workspace_state' AND scoped_kv_store.key = ?
      AND workspaces.window_id = ?
  `).get(String(windowId), windowId);
}

function findLiveSshWorkspace(db, state, workspaceUrl) {
  const liveWindows = new Map(state?.windows?.map(({ id }) => [id, readWindowWorkspace(db, id)?.session_id]));
  if (!liveWindows.size) return null;

  // Zed persists both the requested path and its canonical identity (including symlink aliases).
  const roots = new Set();
  for (const workspace of readRemoteWorkspaces(db, workspaceUrl)) {
    if (workspace.identity_paths) roots.add(workspace.identity_paths);
  }
  roots.add(decodeURIComponent(workspaceUrl.pathname));

  const target = new URL(workspaceUrl);
  for (const root of roots) {
    target.pathname = root;
    const prior = readRemoteWorkspaces(db, target).find((workspace) => (
      workspace.session_id && liveWindows.get(workspace.window_id) === workspace.session_id
    ));
    if (!prior) continue;
    // A saved SSH target and a URL with explicit user/port can be different Zed projects.
    target.username = prior.user || "";
    target.port = prior.port || "";
    return target;
  }
  return null;
}

function resolveSshCheckout(workspaceUrl, commandBase64, execFile = execFileSync) {
  const command = Buffer.from(commandBase64, "base64").toString("utf8");
  const output = execFile("ssh", [
    "-o", "BatchMode=yes", "-o", "ConnectTimeout=8", workspaceUrl.hostname, command,
  ], { encoding: "utf8", windowsHide: true, timeout: 120_000 }).trim().split(/\r?\n/u);
  const root = output.at(-1);
  if (!path.posix.isAbsolute(root) || !path.posix.basename(root)) {
    throw new Error("SSH did not resolve the remote review checkout.");
  }

  const target = new URL(workspaceUrl);
  target.pathname = root;
  if (/^[\w.-]+$/u.test(output.at(-2) || "")) target.username = output.at(-2);
  return target;
}

function getSshWorkspaceOpenPlan(db, state, workspaceUrl, prepareCommand, execFile, getSettings = readZedSettings) {
  const opened = db && findLiveSshWorkspace(db, state, workspaceUrl);
  // --reuse bypasses workspace matching, so it can replace a live SSH connection
  // and force Zed to reload Codex threads that already have an active writer.
  if (opened) return { target: opened, openFlag: "--existing" };

  const target = resolveSshCheckout(workspaceUrl, prepareCommand, execFile);
  if (state?.windows?.length) {
    // The checkout can already be open under its real path even if Zed never saw the alias.
    const canonicalWorkspace = db && findLiveSshWorkspace(db, state, target);
    if (canonicalWorkspace) return { target: canonicalWorkspace, openFlag: "--existing" };
    const picker = getSavedSshProject(target, getSettings);
    if (picker) return { target, picker };
  }
  return { target, openFlag: "--reuse" };
}

function getSavedSshProject(target, getSettings) {
  let settings;
  try {
    settings = getSettings();
  } catch {
    return null;
  }

  const checkout = decodeURIComponent(target.pathname);
  const username = decodeURIComponent(target.username);
  const connections = settings?.ssh_connections?.filter((connection) => (
    connection.host?.toLowerCase() === target.hostname.toLowerCase() &&
    Number(connection.port || 22) === Number(target.port || 22) &&
    (!connection.username || connection.username === username)
  ));
  const projects = connections?.flatMap((connection) => connection.projects || []);
  if (projects?.filter((project) => project.paths?.length === 1 && project.paths[0] === checkout).length !== 1) {
    return null;
  }
  return {
    query: `${target.hostname} ${checkout}`,
    confirm: (settings.windows?.default_open_behavior ?? settings.default_open_behavior) === "new_window" ? "CtrlEnter" : "Enter",
  };
}

function openRemoteWorkspace(dbPath, zed, workspaceUrl, prepareCommand) {
  let db = fs.existsSync(dbPath) ? new DatabaseSync(dbPath, { readOnly: true }) : null;
  try {
    const state = db && readZedState(zed);
    const { target, openFlag, picker } = getSshWorkspaceOpenPlan(db, state, workspaceUrl, prepareCommand);
    // An SSH URL can create a window when only local projects are open. The picker
    // passes the current window to Zed when it opens a saved SSH project.
    const existingWindows = picker && new Set(state.windows.map(({ id }) => id));
    const processOptions = { windowsHide: true, timeout: 10_000 };
    if (picker) {
      execFileSync("powershell.exe", [
        "-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-File",
        path.join(__dirname, "submit-zed-review.ps1"), "-ZedExecutable", zed,
        "-SavedSshProjectQuery", picker.query, "-ProjectPickerConfirm", picker.confirm,
      ], processOptions);
    } else {
      execFileSync(zed, [openFlag, target.href], processOptions);
    }
    const deadline = Date.now() + WORKSPACE_WAIT_MS;
    do {
      if (!db && fs.existsSync(dbPath)) db = new DatabaseSync(dbPath, { readOnly: true });
      const currentState = readZedState(zed);
      if (db && isActiveSshWorkspace(db, currentState, target) &&
          (!existingWindows || existingWindows.has(activeWindowId(currentState)))) return target.href;
      Atomics.wait(WAIT_WORD, 0, 0, POLL_MS);
    } while (Date.now() < deadline);

    throw new Error("Zed did not activate the requested SSH workspace.");
  } finally {
    db?.close();
  }
}

function main([mode, zed, address, payload]) {
  const workspaceUrl = new URL(address);
  const dbPath = path.join(process.env.LOCALAPPDATA, "Zed", "db", "0-stable", "db.sqlite");
  if (mode === "open") {
    process.stdout.write(openRemoteWorkspace(dbPath, zed, workspaceUrl, payload));
    return;
  }

  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    if (mode === "active") {
      process.stdout.write(isActiveSshWorkspace(db, readZedState(zed), workspaceUrl) ? "active" : "inactive");
    }
  } finally {
    db.close();
  }
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { getSshWorkspaceOpenPlan, isActiveSshWorkspace, resolveSshCheckout };
