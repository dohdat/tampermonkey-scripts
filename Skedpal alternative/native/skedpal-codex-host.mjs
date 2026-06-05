import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LENGTH_BYTES = 4;
const BUFFER_START = 0;
const PORT_AUTO = 0;
const FIRST_REQUEST_ID = 1;
const SECOND_MS = 1000;
const READY_STATUS = 200;
const READY_ATTEMPTS = 100;
const READY_DELAY_MS = 150;
const CHAT_TOTAL_TIMEOUT_MS = 120000;
const SESSION_REQUEST_TIMEOUT_MS = 20000;
const TURN_TIMEOUT_MS = 120000;
const STDERR_LIMIT = 8000;
const CHAT_EFFORT = "low";
const DEFAULT_NODE_PATH = "C:\\nvm4w\\nodejs\\node.exe";
const DEFAULT_CODEX_JS_PATH = "C:\\nvm4w\\nodejs\\node_modules\\@openai\\codex\\bin\\codex.js";
const CLIENT_INFO = { name: "skedpal-scheduler", title: "SkedPal Scheduler", version: "0.1.5" };
const HOST_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.dirname(HOST_DIR);
const IMAGE_DATA_URL_PATTERN = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i;
const DEVELOPER_INSTRUCTIONS = [
  "You are embedded in the user's Personal SkedPal Scheduler Chrome extension.",
  "Answer scheduler and productivity questions concisely and practically.",
  "Use task context supplied in the user prompt when it is available.",
  "If the available context is not enough, say exactly what detail is missing.",
  "When the prompt asks for structured SkedPal actions, return only the requested action data for the extension to apply.",
  "Do not modify files or run commands from this chat surface."
].join("\n");

let pendingInput = Buffer.alloc(BUFFER_START);
let appServerHandle = null;
let appServerPromise = null;
let codexSessionPromise = null;
let codexQueue = Promise.resolve();

process.stdin.on("data", handleNativeData);
process.stdin.on("end", handleNativeEnd);
process.once("exit", cleanupNativeHost);
process.once("SIGINT", handleSignalExit);
process.once("SIGTERM", handleSignalExit);

function handleNativeData(chunk) {
  pendingInput = Buffer.concat([pendingInput, chunk]);
  readNativeMessages();
}

function handleNativeEnd() {
  cleanupNativeHost();
  process.exitCode = BUFFER_START;
}

function handleSignalExit() {
  cleanupNativeHost();
  process.exit(BUFFER_START);
}

function readNativeMessages() {
  while (pendingInput.length >= LENGTH_BYTES) {
    const messageLength = pendingInput.readUInt32LE(BUFFER_START);
    const totalLength = LENGTH_BYTES + messageLength;
    if (pendingInput.length < totalLength) {
      return;
    }
    const payload = pendingInput.subarray(LENGTH_BYTES, totalLength).toString("utf8");
    pendingInput = pendingInput.subarray(totalLength);
    handleNativeMessage(payload);
  }
}

function handleNativeMessage(payload) {
  let message;
  try {
    message = JSON.parse(payload);
  } catch (error) {
    sendNativeMessage({ type: "codex-chat-error", error: getErrorMessage(error) });
    return;
  }

  if (message?.type === "warm") {
    warmCodexSession().catch((error) => {
      sendNativeMessage({ type: "codex-chat-error", error: getErrorMessage(error) });
    });
    return;
  }

  const isChatRequest = message?.type === "chat" && typeof message.prompt === "string";
  const isResumeRequest = message?.type === "resume" && (
    typeof message.prompt === "undefined" || typeof message.prompt === "string"
  );
  if (!isChatRequest && !isResumeRequest) {
    sendNativeMessage({
      type: "codex-chat-error",
      requestId: message?.requestId,
      error: "Native host received an invalid Codex chat request."
    });
    return;
  }

  codexQueue = codexQueue.then(() =>
    (message.type === "resume"
      ? runResumeRequest(message.requestId, message.prompt || "", message.attachments)
      : runChatRequest(message.requestId, message.prompt, message.attachments))
  ).catch((error) => {
    sendNativeMessage({
      type: "codex-chat-error",
      requestId: message.requestId,
      error: getErrorMessage(error)
    });
  });
}

function sendNativeMessage(message) {
  const json = JSON.stringify(message);
  const body = Buffer.from(json, "utf8");
  const header = Buffer.alloc(LENGTH_BYTES);
  header.writeUInt32LE(body.length, BUFFER_START);
  process.stdout.write(Buffer.concat([header, body]));
}

async function runChatRequest(requestId, prompt, attachments = []) {
  const requestTimeout = createTimeout(CHAT_TOTAL_TIMEOUT_MS, "Timed out waiting for Codex chat.");
  try {
    const text = await Promise.race([
      runCodexTurn(prompt, attachments, (delta) => sendNativeMessage({ type: "codex-chat-delta", requestId, delta })),
      requestTimeout.promise
    ]);
    sendNativeMessage({ type: "codex-chat-done", requestId, text });
  } catch (error) {
    resetCodexConnection();
    sendNativeMessage({ type: "codex-chat-error", requestId, error: getErrorMessage(error) });
  } finally {
    requestTimeout.cancel();
  }
}

async function runResumeRequest(requestId, prompt = "", attachments = []) {
  const requestTimeout = createTimeout(CHAT_TOTAL_TIMEOUT_MS, "Timed out resuming Codex chat.");
  try {
    resetCodexConnection();
    const session = await resumeLatestCodexSession();
    codexSessionPromise = Promise.resolve(session);
    const text = prompt.trim()
      ? await streamCodexTurn(session, prompt, attachments, (delta) => sendNativeMessage({ type: "codex-chat-delta", requestId, delta }))
      : "Resumed previous Codex chat.";
    sendNativeMessage({ type: "codex-chat-done", requestId, text });
  } catch (error) {
    resetCodexConnection();
    sendNativeMessage({ type: "codex-chat-error", requestId, error: getErrorMessage(error) });
  } finally {
    requestTimeout.cancel();
  }
}

async function runCodexTurn(prompt, attachments = [], onDelta = null) {
  if (typeof WebSocket === "undefined") {
    throw new Error("Node WebSocket support is unavailable. Use Node 22 or newer.");
  }
  const session = await warmCodexSession();
  return await streamCodexTurn(session, prompt, attachments, onDelta);
}

async function warmAppServer() {
  if (!appServerPromise) {
    appServerPromise = startAppServer().then((appServer) => {
      appServerHandle = appServer;
      appServer.childExitPromise.catch(() => {
        if (appServerPromise) {
          appServerPromise = null;
        }
        appServerHandle = null;
        codexSessionPromise = null;
      });
      return appServer;
    }).catch((error) => {
      appServerPromise = null;
      throw error;
    });
  }
  return await appServerPromise;
}

async function warmCodexSession() {
  if (!codexSessionPromise) {
    codexSessionPromise = createCodexSession().catch((error) => {
      codexSessionPromise = null;
      throw error;
    });
  }
  return await codexSessionPromise;
}

async function createCodexSession() {
  const session = await createCodexConnection();
  await startCodexThread(session.ws, session.state);
  return session;
}

async function resumeLatestCodexSession() {
  if (typeof WebSocket === "undefined") {
    throw new Error("Node WebSocket support is unavailable. Use Node 22 or newer.");
  }
  const session = await createCodexConnection();
  const thread = await findLatestResumeThread(session.ws, session.state);
  await resumeCodexThread(session.ws, session.state, thread.id);
  return session;
}

async function createCodexConnection() {
  const appServer = await warmAppServer();
  const ws = await connectWebSocket(`ws://127.0.0.1:${appServer.port}`);
  const state = createCodexState();
  attachCodexRpcListener(ws, state);
  ws.addEventListener("close", resetCodexSession);
  ws.addEventListener("error", resetCodexSession);
  await withTimeout(sendCodexRequest(ws, state, "initialize", {
    capabilities: { experimentalApi: true },
    clientInfo: CLIENT_INFO
  }), SESSION_REQUEST_TIMEOUT_MS, "Timed out initializing Codex app-server session.");
  return { state, ws };
}

function resetCodexSession() {
  codexSessionPromise = null;
}

async function startAppServer() {
  const port = await findFreePort();
  const launch = resolveCodexLaunchCommand();
  const child = spawn(launch.command, [...launch.args, "app-server", "--listen", `ws://127.0.0.1:${port}`], {
    cwd: REPO_ROOT,
    env: { ...process.env, CODEX_SUPPRESS_COMPLETION_NOTIFICATION: "1" },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true
  });
  const appServer = createAppServerHandle(child, port);
  await Promise.race([waitForReady(port, appServer), appServer.childExitPromise]);
  return appServer;
}

function createAppServerHandle(child, port) {
  let stderrBuffer = "";
  function handleStderr(chunk) {
    stderrBuffer += chunk.toString();
    if (stderrBuffer.length > STDERR_LIMIT) {
      stderrBuffer = stderrBuffer.slice(-STDERR_LIMIT);
    }
  }
  child.stderr?.on("data", handleStderr);
  return {
    child,
    port,
    childExitPromise: createChildExitPromise(child, () => stderrBuffer),
    getStderrBuffer: () => stderrBuffer
  };
}

function createChildExitPromise(child, getStderrBuffer) {
  return new Promise((_, reject) => {
    function handleError(error) {
      reject(new Error(`Failed to launch Codex app-server. ${error.message}`));
    }
    function handleExit(code, signal) {
      reject(new Error(`Codex app-server exited unexpectedly (code=${code}, signal=${signal}). ${getStderrBuffer()}`));
    }
    child.once("error", handleError);
    child.once("exit", handleExit);
  });
}

function stopAppServer(appServer) {
  if (appServer.child.killed) {
    return;
  }
  if (process.platform === "win32") {
    spawn("taskkill.exe", ["/pid", String(appServer.child.pid), "/t", "/f"], {
      stdio: "ignore",
      windowsHide: true
    }).once("error", () => appServer.child.kill());
    return;
  }
  appServer.child.kill();
}

function resetCodexConnection() {
  const currentAppServer = appServerHandle;
  const currentAppServerPromise = appServerPromise;
  codexSessionPromise = null;
  appServerPromise = null;
  appServerHandle = null;
  if (currentAppServer) {
    stopAppServer(currentAppServer);
    return;
  }
  currentAppServerPromise?.then(stopAppServer).catch(() => undefined);
}

function cleanupNativeHost() {
  const currentAppServer = appServerHandle;
  appServerHandle = null;
  appServerPromise = null;
  codexSessionPromise = null;
  if (currentAppServer) {
    stopAppServer(currentAppServer);
  }
}

function resolveCodexLaunchCommand() {
  const nodePath = process.env.CODEX_NODE_PATH || DEFAULT_NODE_PATH;
  const codexJsPath = process.env.CODEX_CLI_JS_PATH || DEFAULT_CODEX_JS_PATH;
  if (fs.existsSync(nodePath) && fs.existsSync(codexJsPath)) {
    return { command: nodePath, args: [codexJsPath] };
  }
  const codexCmdPath = path.join(path.dirname(nodePath), "codex.cmd");
  if (fs.existsSync(codexCmdPath)) {
    return { command: codexCmdPath, args: [] };
  }
  return { command: "codex.cmd", args: [] };
}

async function findFreePort() {
  return await new Promise((resolve, reject) => {
    const server = net.createServer();
    function handleListen() {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        reject(new Error("Could not find a free Codex app-server port."));
        return;
      }
      server.close(() => resolve(address.port));
    }
    server.once("error", reject);
    server.listen(PORT_AUTO, "127.0.0.1", handleListen);
  });
}

async function waitForReady(port, appServer = null) {
  const url = `http://127.0.0.1:${port}/readyz`;
  for (let attempt = BUFFER_START; attempt < READY_ATTEMPTS; attempt += FIRST_REQUEST_ID) {
    if (await isReady(url)) {
      return;
    }
    await delay(READY_DELAY_MS);
  }
  const stderr = appServer?.getStderrBuffer?.().trim();
  throw new Error(`Timed out waiting for Codex app-server to become ready.${stderr ? ` Recent stderr: ${stderr}` : ""}`);
}

async function isReady(url) {
  try {
    const response = await fetch(url);
    return response.status === READY_STATUS;
  } catch {
    return false;
  }
}

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function streamCodexTurn(session, prompt, attachments = [], onDelta = null) {
  const turnTimeout = createTimeout(TURN_TIMEOUT_MS, "Timed out waiting for Codex.");
  const { state, ws } = session;
  const imageAttachments = normalizeImageAttachments(attachments);
  try {
    resetTurnState(state);
    const turnCompletion = createTurnCompletion(ws, state, onDelta);
    await sendCodexRequest(ws, state, "turn/start", {
      approvalPolicy: "never",
      effort: CHAT_EFFORT,
      input: buildTurnInput(prompt, imageAttachments),
      threadId: state.threadId
    });
    return await Promise.race([turnCompletion.promise, turnTimeout.promise]);
  } finally {
    turnTimeout.cancel();
  }
}

function buildTurnInput(prompt, imageAttachments = []) {
  return [
    { type: "text", text: prompt, text_elements: [] },
    ...imageAttachments.map((attachment) => ({ type: "image", url: attachment.url }))
  ];
}

function normalizeImageAttachments(attachments = []) {
  const normalized = Array.isArray(attachments) ? attachments : [];
  return normalized.map((attachment) => ({ url: parseImageAttachmentDataUrl(attachment?.dataUrl) }));
}

function parseImageAttachmentDataUrl(dataUrl) {
  const normalized = String(dataUrl || "");
  const match = normalized.match(IMAGE_DATA_URL_PATTERN);
  if (!match) {
    throw new Error("Pasted image attachment was not a valid image data URL.");
  }
  return normalized;
}

function createCodexState() {
  return {
    accumulatedText: "",
    fallbackText: "",
    nextRequestId: FIRST_REQUEST_ID,
    pending: new Map(),
    threadId: "",
    turnCompleted: false
  };
}

function resetTurnState(state) {
  state.accumulatedText = "";
  state.fallbackText = "";
  state.turnCompleted = false;
}

async function startCodexThread(ws, state) {
  const threadParams = {
    ...buildThreadSessionParams(),
    ephemeral: false,
    experimentalRawEvents: true,
    sessionStartSource: "clear"
  };
  const result = await withTimeout(sendCodexRequest(ws, state, "thread/start", threadParams), SESSION_REQUEST_TIMEOUT_MS, "Timed out starting Codex chat thread.");
  state.threadId = result?.thread?.id || "";
  if (!state.threadId) {
    throw new Error("Codex app-server did not return a thread id.");
  }
}

async function findLatestResumeThread(ws, state) {
  const result = await withTimeout(sendCodexRequest(ws, state, "thread/list", {
    archived: false,
    limit: 1,
    sortDirection: "desc",
    sortKey: "updated_at",
    sourceKinds: ["cli", "appServer"]
  }), SESSION_REQUEST_TIMEOUT_MS, "Timed out listing Codex chats.");
  const thread = (Array.isArray(result?.data) ? result.data : []).find((entry) => entry?.id);
  if (!thread) {
    throw new Error("No previous Codex chat was found to resume.");
  }
  return thread;
}

async function resumeCodexThread(ws, state, threadId) {
  const result = await withTimeout(sendCodexRequest(ws, state, "thread/resume", {
    ...buildThreadSessionParams(),
    threadId
  }), SESSION_REQUEST_TIMEOUT_MS, "Timed out resuming Codex chat.");
  state.threadId = result?.thread?.id || threadId || "";
  if (!state.threadId) {
    throw new Error("Codex app-server did not return a resumed thread id.");
  }
}

function buildThreadSessionParams() {
  const params = {
    approvalPolicy: "never",
    cwd: REPO_ROOT,
    developerInstructions: DEVELOPER_INSTRUCTIONS,
    sandbox: "read-only"
  };
  const configuredModel = process.env.CODEX_CHAT_MODEL?.trim();
  if (configuredModel) {
    params.model = configuredModel;
  }
  return params;
}

function connectWebSocket(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    function cleanup() {
      ws.removeEventListener("open", handleOpen);
      ws.removeEventListener("error", handleError);
    }
    function handleOpen() {
      cleanup();
      resolve(ws);
    }
    function handleError() {
      cleanup();
      reject(new Error("Could not connect to Codex app-server websocket."));
    }
    ws.addEventListener("open", handleOpen);
    ws.addEventListener("error", handleError);
  });
}

function attachCodexRpcListener(ws, state) {
  function handleMessage(event) {
    const message = parseCodexMessage(event.data);
    if (message && typeof message.id === "number") {
      resolvePendingRequest(message, state);
    }
  }
  function handleClose() {
    ws.removeEventListener("message", handleMessage);
  }
  ws.addEventListener("message", handleMessage);
  ws.addEventListener("close", handleClose, { once: true });
}

function sendCodexRequest(ws, state, method, params) {
  const id = state.nextRequestId;
  state.nextRequestId += FIRST_REQUEST_ID;
  const payload = { jsonrpc: "2.0", id, method, params };
  const responsePromise = new Promise((resolve, reject) => {
    state.pending.set(id, { resolve, reject });
  });
  ws.send(JSON.stringify(payload));
  return responsePromise;
}

function createTurnCompletion(ws, state, onDelta = null) {
  let resolveTurn;
  let rejectTurn;
  const promise = new Promise((resolve, reject) => {
    resolveTurn = resolve;
    rejectTurn = reject;
  });
  function handleMessage(event) {
    const message = parseCodexMessage(event.data);
    if (message) {
      routeCodexMessage(message, state, resolveTurn, rejectTurn, onDelta);
    }
  }
  function handleClose() {
    if (!state.turnCompleted) {
      rejectTurn(new Error("Codex app-server connection closed before chat completed."));
    }
  }
  function handleError() {
    rejectTurn(new Error("Failed to communicate with Codex app-server."));
  }
  ws.addEventListener("message", handleMessage);
  ws.addEventListener("close", handleClose);
  ws.addEventListener("error", handleError);
  promise.then(cleanup, cleanup);
  function cleanup() {
    ws.removeEventListener("message", handleMessage);
    ws.removeEventListener("close", handleClose);
    ws.removeEventListener("error", handleError);
  }
  return { promise };
}

function parseCodexMessage(data) {
  try {
    return JSON.parse(String(data));
  } catch {
    return null;
  }
}

function routeCodexMessage(message, state, resolveTurn, rejectTurn, onDelta = null) {
  if (typeof message.id === "number") {
    resolvePendingRequest(message, state);
    return;
  }
  if (message.method === "item/agentMessage/delta") {
    const delta = message.params?.delta || "";
    state.accumulatedText += delta;
    if (delta) { onDelta?.(delta); }
    return;
  }
  if (message.method === "item/completed") {
    handleCompletedItem(message, state);
    return;
  }
  if (message.method === "rawResponseItem/completed") {
    handleRawCompletedItem(message, state);
    return;
  }
  if (message.method === "turn/completed") {
    handleTurnCompleted(message, state, resolveTurn, rejectTurn);
    return;
  }
  if (message.method === "error") {
    rejectTurn(new Error(getCodexRpcErrorMessage(message)));
  }
}

function getCodexRpcErrorMessage(message) {
  const params = message?.params;
  const messageText = params?.message || params?.error?.message || params?.error || params?.data?.message || params?.data?.error;
  if (typeof messageText === "string" && messageText.trim()) {
    return getReadableErrorMessage(messageText);
  }
  const details = safeJsonStringify(params);
  return details ? `Codex app-server emitted an error: ${details}` : "Codex app-server emitted an error.";
}

function getReadableErrorMessage(messageText) {
  const trimmed = messageText.trim();
  try {
    const parsed = JSON.parse(trimmed);
    const nestedMessage = parsed?.error?.message || parsed?.message;
    if (typeof nestedMessage === "string" && nestedMessage.trim()) {
      return nestedMessage.trim();
    }
  } catch {
    return trimmed;
  }
  return trimmed;
}

function safeJsonStringify(value) {
  try {
    const json = JSON.stringify(value);
    return json && json !== "{}" ? json : "";
  } catch {
    return "";
  }
}

function resolvePendingRequest(message, state) {
  const pending = state.pending.get(message.id);
  if (!pending) {
    return;
  }
  state.pending.delete(message.id);
  if (message.error) {
    pending.reject(new Error(message.error.message || "Codex app-server request failed."));
    return;
  }
  pending.resolve(message.result);
}

function handleCompletedItem(message, state) {
  const item = message.params?.item;
  if (item?.type === "agentMessage" && typeof item.text === "string") {
    state.fallbackText = item.text;
  }
}

function handleRawCompletedItem(message, state) {
  const item = message.params?.item;
  if (item?.type !== "message" || !Array.isArray(item.content)) {
    return;
  }
  const outputText = item.content
    .filter((entry) => entry?.type === "output_text")
    .map((entry) => entry?.text || "")
    .join("");
  if (outputText) {
    state.fallbackText = outputText;
  }
}

function handleTurnCompleted(message, state, resolveTurn, rejectTurn) {
  if (message.params?.threadId !== state.threadId) {
    return;
  }
  state.turnCompleted = true;
  const turn = message.params?.turn;
  if (turn?.status === "failed") {
    rejectTurn(new Error(turn?.error?.message || "Codex turn failed."));
    return;
  }
  resolveTurn(state.accumulatedText || state.fallbackText);
}

function createTimeout(ms, message) {
  let timer;
  const promise = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return {
    promise,
    cancel: () => clearTimeout(timer)
  };
}

async function withTimeout(promise, ms, message) {
  const timeout = createTimeout(ms, message);
  try {
    return await Promise.race([promise, timeout.promise]);
  } finally {
    timeout.cancel();
  }
}

function getErrorMessage(error) {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}
