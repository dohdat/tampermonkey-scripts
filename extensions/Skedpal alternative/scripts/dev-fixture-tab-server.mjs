import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { constants as http } from "node:http2";
import { pathToFileURL } from "node:url";

const POLL_MS = 15_000;
const IDLE_MS = 45_000;
const TAB_TIMEOUT_MS = 8_000;
const BODY_LIMIT = 2_048;

async function readBody(request) {
  let body = "";
  for await (const chunk of request) {
    body += chunk.toString("utf8");
    if (body.length > BODY_LIMIT) {throw new Error("Fixture bridge request is too large.");}
  }
  return body;
}

function finish(response, status, body = "") {
  response.writeHead(status, { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" }).end(body);
}

export async function startFixtureTabServer(origin, token) {
  const pending = new Map();
  let poll;
  let idle;
  let connected = false;

  function dispatch() {
    const job = [...pending.values()].find(({ sent }) => !sent);
    if (!poll || !job) {return;}
    job.sent = true;
    finish(poll, http.HTTP_STATUS_OK, JSON.stringify({ id: job.id, path: job.path }));
    poll = undefined;
  }

  function waitForJob(response) {
    connected = true;
    clearTimeout(idle);
    idle = setTimeout(close, IDLE_MS);
    if (poll) {finish(poll, http.HTTP_STATUS_NO_CONTENT);}
    poll = response;
    const expires = setTimeout(() => finish(response, http.HTTP_STATUS_NO_CONTENT), POLL_MS);
    response.once("close", () => {
      clearTimeout(expires);
      if (poll === response) {
        poll = undefined;
        if (!response.writableEnded) {connected = false;}
      }
    });
    dispatch();
  }

  function requestOpen(path, response) {
    const id = randomUUID();
    const expires = setTimeout(() => {
      finish(response, http.HTTP_STATUS_GATEWAY_TIMEOUT, "Chrome did not acknowledge the fixture tab. Reconnect if the bridge tab is closed.");
    }, TAB_TIMEOUT_MS);
    pending.set(id, { id, path, response, sent: false });
    response.once("close", () => {
      clearTimeout(expires);
      pending.delete(id);
    });
    dispatch();
  }

  async function handleRelay(request, response, route) {
    response.setHeader("Access-Control-Allow-Origin", origin);
    if (request.method === "OPTIONS") {
      response.setHeader("Access-Control-Allow-Methods", "GET, POST");
      response.setHeader("Access-Control-Allow-Private-Network", "true");
      finish(response, http.HTTP_STATUS_NO_CONTENT);
      return;
    }
    if (request.method === "GET" && route === "poll") {waitForJob(response); return;}
    if (request.method === "POST" && route.startsWith("receipt/")) {
      const job = pending.get(route.slice("receipt/".length));
      const error = await readBody(request);
      if (job?.sent && !job.response.writableEnded) {
        finish(job.response, error ? http.HTTP_STATUS_BAD_REQUEST : http.HTTP_STATUS_NO_CONTENT, error);
      }
      finish(response, http.HTTP_STATUS_NO_CONTENT);
      return;
    }
    finish(response, http.HTTP_STATUS_NOT_FOUND);
  }

  async function handleCli(request, response, route) {
    if (request.method === "GET" && route === "ready") {
      finish(response, connected ? http.HTTP_STATUS_NO_CONTENT : http.HTTP_STATUS_SERVICE_UNAVAILABLE);
      return;
    }
    if (request.method === "POST" && route === "open") {requestOpen(await readBody(request), response); return;}
    finish(response, http.HTTP_STATUS_NOT_FOUND);
  }

  async function handleRequest(request, response) {
    const prefix = `/${token}/`;
    if (!request.url?.startsWith(prefix)) {finish(response, http.HTTP_STATUS_NOT_FOUND); return;}
    const route = request.url.slice(prefix.length);
    try {
      if (request.headers.origin === origin) {await handleRelay(request, response, route); return;}
      if (request.headers.origin === undefined) {await handleCli(request, response, route); return;}
      finish(response, http.HTTP_STATUS_NOT_FOUND);
    } catch (error) {
      finish(response, http.HTTP_STATUS_BAD_REQUEST, error.message);
    }
  }

  const server = createServer(handleRequest);
  function close() {
    clearTimeout(idle);
    server.close();
    server.closeAllConnections();
  }

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  idle = setTimeout(close, IDLE_MS);
  return { address: `${server.address().port}/${token}`, close };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , origin, token] = process.argv;
  const server = await startFixtureTabServer(origin, token);
  process.send(server.address, () => process.disconnect());
}
