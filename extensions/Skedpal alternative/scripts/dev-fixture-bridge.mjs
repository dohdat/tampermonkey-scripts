import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { constants } from "node:http2";

const COMMAND_TIMEOUT_MS = 20_000;
const MAX_RECEIPT_BYTES = 8_388_608;
const TOKEN_BYTES = 32;

async function readReceipt(request) {
  const chunks = [];
  let bytes = 0;
  for await (const part of request) {
    bytes += part.length;
    if (bytes > MAX_RECEIPT_BYTES) {throw new Error("Fixture result exceeded the size limit.");}
    chunks.push(part);
  }
  const result = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (typeof result?.ok !== "boolean") {throw new Error("Invalid fixture command receipt.");}
  return result;
}

function sendJson(response, status, value) {
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  response.end(JSON.stringify(value));
}

function createFixtureHandler(origin, route, command, complete, fail) {
  let served = false;
  let accepted = false;
  return async function handleFixtureRequest(request, response) {
    if (request.url !== route || request.headers.origin !== origin) {
      response.writeHead(constants.HTTP_STATUS_NOT_FOUND).end();
      return;
    }
    response.setHeader("Access-Control-Allow-Origin", origin);
    if (request.method === "OPTIONS") {
      response.writeHead(constants.HTTP_STATUS_NO_CONTENT, {
        "Access-Control-Allow-Methods": "GET, POST",
        "Access-Control-Allow-Private-Network": "true"
      }).end();
      return;
    }
    if (request.method === "GET" && !served) {
      served = true;
      sendJson(response, constants.HTTP_STATUS_OK, command);
      return;
    }
    if (request.method !== "POST" || !served || accepted) {
      response.writeHead(constants.HTTP_STATUS_GONE).end();
      return;
    }
    accepted = true;
    try {
      const result = await readReceipt(request);
      response.writeHead(constants.HTTP_STATUS_NO_CONTENT).end(() => complete(result));
    } catch (error) {
      response.writeHead(constants.HTTP_STATUS_BAD_REQUEST).end(() => fail(error));
    }
  };
}

export async function bridgeFixtureCommand(origin, command, launch) {
  const route = `/${randomBytes(TOKEN_BYTES).toString("hex")}`;
  const { promise, resolve, reject } = Promise.withResolvers();
  const server = createServer(createFixtureHandler(origin, route, command, resolve, reject));
  server.listen(0, "127.0.0.1");
  const timer = setTimeout(() => reject(new Error(
    "No fixture receipt from Chrome. Check the fixture command tab. Use list to check the run before retrying a write."
  )), COMMAND_TIMEOUT_MS);
  try {
    await once(server, "listening");
    await launch(`${server.address().port}${route}`);
    return await promise;
  } finally {
    clearTimeout(timer);
    await new Promise((closed) => {
      server.close(closed);
      server.closeAllConnections();
    });
  }
}
