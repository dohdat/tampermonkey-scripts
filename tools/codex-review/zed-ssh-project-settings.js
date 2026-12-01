const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { isDeepStrictEqual } = require("node:util");
const SETTINGS_PATH = path.join(process.env.APPDATA || "", "Zed", "settings.json");
const JSONC_TOKENS = /"(?:\\.|[^"\\])*"|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*|[{}\[\]:,]|true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/gu;
const NEW_TERMINAL_THREAD = "agent::NewTerminalThread";

function parseZedSettings(source) {
  return JSON.parse(source.replace(/^\uFEFF/u, "")
    .replace(/"(?:\\.|[^"\\])*"|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/gu, (token) => token.startsWith('"') ? token : "")
    .replace(/"(?:\\.|[^"\\])*"|,(?=\s*[}\]])/gu, (token) => token === "," ? "" : token));
}

function settingsTokens(source) {
  return [...source.matchAll(JSONC_TOKENS)].filter(([token]) => !token.startsWith("/"));
}

function afterJsonValue(tokens, start) {
  if (!["{", "["].includes(tokens[start][0])) return start + 1;
  let depth = 1;
  let index = start + 1;
  while (depth > 0) {
    const token = tokens[index++][0];
    if (token === "{" || token === "[") depth++;
    if (token === "}" || token === "]") depth--;
  }
  return index;
}

function insertSetting(source, location, entry) {
  // Settings are parsed before editing, so these tokens only locate the insertion
  // point. Keeping the original text preserves comments, indentation, and other settings.
  const tokens = settingsTokens(source);
  let index = 0;
  for (const part of location) {
    index++;
    if (typeof part === "number") {
      for (let item = 0; item < part; item++) index = afterJsonValue(tokens, index) + 1;
    } else {
      while (JSON.parse(tokens[index][0]) !== part) index = afterJsonValue(tokens, index + 2) + 1;
      index += 2;
    }
  }

  const start = tokens[index].index;
  const insertAt = start + 1;
  const newline = source.includes("\r\n") ? "\r\n" : "\n";
  const lineStart = source.lastIndexOf("\n", start) + 1;
  const parentIndent = source.slice(lineStart, start).match(/^[\t ]*/u)[0];
  const indent = parentIndent + "  ";
  const content = entry.replace(/\n/gu, newline + indent);
  const comma = ["}", "]"].includes(tokens[index + 1][0]) ? "" : ",";
  const after = source.slice(insertAt);
  const separator = /^[\t ]*\r?\n/u.test(after) ? "" : newline + parentIndent;
  return source.slice(0, insertAt) + newline + indent + content + comma + separator + after;
}

function planSshProjectRegistration(source, target) {
  const settings = parseZedSettings(source);
  const location = settings.windows?.ssh_connections ? ["windows"] : [];
  const scope = location.length ? settings.windows : settings;
  const connections = scope.ssh_connections ?? [];
  const checkout = decodeURIComponent(target.pathname);
  const username = decodeURIComponent(target.username);
  const host = target.hostname;
  const port = Number(target.port || 22);
  const indices = connections.flatMap((connection, index) => (
    connection.host?.toLowerCase() === host.toLowerCase() && Number(connection.port || 22) === port &&
    (!connection.username || connection.username === username) ? [index] : []
  ));
  if (indices.length > 1) throw new Error(`Multiple Zed SSH connections match ${host}.`);

  const project = { paths: [checkout] };
  const projectEntry = JSON.stringify(project, null, 2);
  const connection = connections[indices[0]];
  let updated = source;
  if (!connection) {
    const newConnection = { host, ...(username && { username }), ...(port !== 22 && { port }), projects: [project] };
    if (scope.ssh_connections) {
      scope.ssh_connections.unshift(newConnection);
      updated = insertSetting(source, [...location, "ssh_connections"], JSON.stringify(newConnection, null, 2));
    } else {
      scope.ssh_connections = [newConnection];
      updated = insertSetting(source, location, `"ssh_connections": ${JSON.stringify(scope.ssh_connections, null, 2)}`);
    }
  } else if (!connection.projects) {
    connection.projects = [project];
    updated = insertSetting(source, [...location, "ssh_connections", indices[0]],
      `"projects": ${JSON.stringify(connection.projects, null, 2)}`);
  } else if (!connection.projects.some((item) => isDeepStrictEqual(item.paths, project.paths))) {
    connection.projects.unshift(project);
    updated = insertSetting(source, [...location, "ssh_connections", indices[0], "projects"], projectEntry);
  }

  if (!isDeepStrictEqual(parseZedSettings(updated), settings)) {
    throw new Error("Could not safely update Zed's saved SSH projects.");
  }
  const opensNewWindow = (settings.windows?.default_open_behavior ?? settings.default_open_behavior) === "new_window";
  return {
    source: updated,
    picker: { query: `${connection?.nickname || host} ${checkout}`, confirm: opensNewWindow ? "CtrlEnter" : "Enter" },
  };
}

function readSettingsFile(settingsPath) {
  try {
    return fs.readFileSync(settingsPath, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

function writeSettingsFile(settingsPath, original, source) {
  fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
  const temporary = `${settingsPath}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporary, source, { flag: "wx" });
    if (readSettingsFile(settingsPath) !== original) throw new Error("Zed settings changed during review setup. Retry the launch.");
    fs.renameSync(temporary, settingsPath);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

function ensureZedSshProject(target, settingsPath = SETTINGS_PATH) {
  const original = readSettingsFile(settingsPath);
  const { source, picker } = planSshProjectRegistration(original ?? "{}\n", target);
  if (source !== original) writeSettingsFile(settingsPath, original, source);
  return picker;
}

function findProperty(tokens, objectIndex, key) {
  if (tokens[objectIndex]?.[0] !== "{") return undefined;
  for (let index = objectIndex + 1; tokens[index][0] !== "}";) {
    const after = afterJsonValue(tokens, index + 2);
    if (JSON.parse(tokens[index][0]) === key) return { index, after };
    index = tokens[after][0] === "," ? after + 1 : after;
  }
}

function editProperty(source, location, key, replacement) {
  const tokens = settingsTokens(source);
  let parent = 0;
  for (const part of location) {
    const property = findProperty(tokens, parent, part);
    if (!property) return source;
    parent = property.index + 2;
  }
  const property = findProperty(tokens, parent, key);
  if (!property) return source;
  const { index, after } = property;
  const endToken = tokens[after - 1];
  const end = endToken.index + endToken[0].length;
  if (replacement !== undefined) {
    return source.slice(0, tokens[index + 2].index) + replacement + source.slice(end);
  }
  if (tokens[after][0] === ",") {
    return source.slice(0, tokens[index].index) + source.slice(tokens[after].index + 1);
  }
  const start = tokens[index - 1][0] === "," ? tokens[index - 1].index : tokens[index].index;
  return source.slice(0, start) + source.slice(end);
}

function stageZedStartupCommand(command, settingsPath = SETTINGS_PATH) {
  const original = readSettingsFile(settingsPath);
  const source = original ?? "{}\n";
  const settings = parseZedSettings(source);
  const key = "terminal_init_command";
  const useWindows = Object.hasOwn(settings.windows?.agent ?? {}, key);
  const scope = useWindows ? settings.windows : settings;
  const location = useWindows ? ["windows", "agent"] : ["agent"];
  const previous = scope.agent?.[key];
  const encoded = JSON.stringify(command);
  const hasAgent = Object.hasOwn(scope, "agent");
  let staged;
  if (previous !== undefined) {
    staged = editProperty(source, location, key, encoded);
  } else if (scope.agent) {
    staged = insertSetting(source, location, JSON.stringify(key) + ": " + encoded);
  } else if (hasAgent) {
    staged = editProperty(source, [], "agent", JSON.stringify({ [key]: command }));
  } else {
    staged = insertSetting(source, [], '"agent": ' + JSON.stringify({ [key]: command }));
  }
  writeSettingsFile(settingsPath, original, staged);

  return () => {
    const current = readSettingsFile(settingsPath);
    if (current === staged) {
      if (original === undefined) fs.unlinkSync(settingsPath);
      else writeSettingsFile(settingsPath, current, original);
      return;
    }
    if (current === undefined) return;
    const live = parseZedSettings(current);
    const currentAgent = useWindows ? live.windows?.agent : live.agent;
    if (currentAgent?.[key] !== command) return;
    const updated = !scope.agent && Object.keys(currentAgent).length === 1
      ? editProperty(current, [], "agent", hasAgent ? JSON.stringify(scope.agent) : undefined)
      : editProperty(current, location, key, previous === undefined ? undefined : JSON.stringify(previous));
    writeSettingsFile(settingsPath, current, updated);
  };
}

function ensureZedTerminalBinding(settingsPath = SETTINGS_PATH) {
  const keymapPath = path.join(path.dirname(settingsPath), "keymap.json");
  const original = readSettingsFile(keymapPath);
  const source = original ?? "[]\n";
  const groups = parseZedSettings(source);
  const bindings = groups.flatMap(({ bindings, context }) =>
    Object.entries(bindings ?? {}).map(([sequence, action]) => ({
      keys: sequence.trim().toLowerCase().split(/\s+/u),
      action,
      context,
    })),
  );
  let available;
  for (const key of [24, 23, 22, 21, 20]) {
    const shortcut = "f" + key;
    const matching = bindings.filter(({ keys }) => keys.includes(shortcut));
    if (matching.length === 1 && matching[0].keys.length === 1 &&
        matching[0].action === NEW_TERMINAL_THREAD && !matching[0].context) return key;
    if (!matching.length) available ??= key;
  }
  if (!available) throw new Error("Zed has no available function key for the review Terminal Thread shortcut.");
  const entry = JSON.stringify({ bindings: { ["f" + available]: NEW_TERMINAL_THREAD } }, null, 2);
  writeSettingsFile(keymapPath, original, insertSetting(source, [], entry));
  return available;
}

module.exports = { ensureZedSshProject, ensureZedTerminalBinding, parseZedSettings, stageZedStartupCommand };
