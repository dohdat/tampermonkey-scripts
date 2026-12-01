const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { isDeepStrictEqual } = require("node:util");
const { parseZedSettings } = require("./zed-review-launcher.js");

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
  const tokens = [...source.matchAll(/"(?:\\.|[^"\\])*"|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*|[{}\[\]:,]|true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/gu)]
    .filter(([token]) => !token.startsWith("/"));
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

function ensureZedSshProject(target, settingsPath = path.join(process.env.APPDATA, "Zed", "settings.json")) {
  let original;
  try {
    original = fs.readFileSync(settingsPath, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const { source, picker } = planSshProjectRegistration(original ?? "{}\n", target);
  if (source === original) return picker;

  fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
  const temporary = `${settingsPath}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporary, source, { flag: "wx" });
    const unchanged = original === undefined ? !fs.existsSync(settingsPath) : fs.readFileSync(settingsPath, "utf8") === original;
    if (!unchanged) throw new Error("Zed settings changed while saving the review project. Retry the launch.");
    fs.renameSync(temporary, settingsPath);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
  return picker;
}

module.exports = { ensureZedSshProject };
