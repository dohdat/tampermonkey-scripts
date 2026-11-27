import assert from "assert";
import { afterEach, describe, it } from "mocha";

const originalChrome = global.chrome;
const originalSetTimeout = global.setTimeout;
const originalClearTimeout = global.clearTimeout;

function createFakePort() {
  const messageListeners = [];
  const disconnectListeners = [];
  return {
    postedMessages: [],
    onMessage: {
      addListener(listener) {
        messageListeners.push(listener);
      }
    },
    onDisconnect: {
      addListener(listener) {
        disconnectListeners.push(listener);
      }
    },
    postMessage(message) {
      this.postedMessages.push(message);
    },
    emitMessage(message) {
      messageListeners.forEach((listener) => listener(message));
    },
    emitDisconnect() {
      disconnectListeners.forEach((listener) => listener());
    }
  };
}

describe("codex chat background", () => {
  afterEach(async () => {
    const module = await import("../src/background/codex-chat.js?cleanup");
    module.resetCodexChatForTests();
    global.chrome = originalChrome;
    global.setTimeout = originalSetTimeout;
    global.clearTimeout = originalClearTimeout;
  });

  it("rejects a missing prompt", async () => {
    const { handleCodexChatMessage } = await import("../src/background/codex-chat.js?missing");
    let response = null;
    const keepAlive = handleCodexChatMessage({ type: "codex-chat" }, (nextResponse) => {
      response = nextResponse;
    });

    assert.strictEqual(keepAlive, false);
    assert.deepStrictEqual(response, { ok: false, error: "Codex chat prompt is missing." });
  });

  it("posts chat prompts to the native Codex host and resolves responses", async () => {
    const port = createFakePort();
    const requestedHosts = [];
    global.chrome = {
      runtime: {
        connectNative(hostName) {
          requestedHosts.push(hostName);
          return port;
        }
      }
    };
    const { handleCodexChatMessage } = await import("../src/background/codex-chat.js?success");
    let response = null;
    const keepAlive = handleCodexChatMessage({ type: "codex-chat", prompt: "hello" }, (nextResponse) => {
      response = nextResponse;
    });

    assert.strictEqual(keepAlive, true);
    assert.deepStrictEqual(requestedHosts, ["com.skedpal_scheduler.codex_chat"]);
    assert.deepStrictEqual(port.postedMessages[0], {
      type: "chat",
      requestId: 1,
      prompt: "hello"
    });

    port.emitMessage({ type: "codex-chat-done", requestId: 1, text: "answer" });
    assert.deepStrictEqual(response, { ok: true, text: "answer" });
  });

  it("forwards native Codex deltas to the matching client request", async () => {
    const port = createFakePort();
    const runtimeMessages = [];
    global.chrome = {
      runtime: {
        connectNative() {
          return port;
        },
        sendMessage(message) {
          runtimeMessages.push(message);
        }
      }
    };
    const { handleCodexChatMessage } = await import("../src/background/codex-chat.js?delta");
    handleCodexChatMessage({ clientRequestId: "client-1", type: "codex-chat", prompt: "hello" }, () => {});

    port.emitMessage({ type: "codex-chat-delta", requestId: 1, delta: "partial" });
    port.emitMessage({ type: "codex-chat-delta", requestId: 9, delta: "wrong" });

    assert.deepStrictEqual(runtimeMessages, [{ type: "codex-chat-delta", clientRequestId: "client-1", delta: "partial" }]);
  });

  it("cancels pending Codex chat requests by client request id", async () => {
    const port = createFakePort();
    global.chrome = {
      runtime: {
        connectNative() {
          return port;
        }
      }
    };
    const { handleCodexChatMessage } = await import("../src/background/codex-chat.js?cancel");
    let chatResponse = null;
    let cancelResponse = null;
    handleCodexChatMessage({ clientRequestId: "client-stop", type: "codex-chat", prompt: "hello" }, (nextResponse) => {
      chatResponse = nextResponse;
    });
    const keepAlive = handleCodexChatMessage({ cancel: true, clientRequestId: "client-stop", type: "codex-chat" }, (nextResponse) => {
      cancelResponse = nextResponse;
    });

    assert.strictEqual(keepAlive, false);
    assert.deepStrictEqual(cancelResponse, { ok: true });
    assert.deepStrictEqual(chatResponse, { ok: false, error: "Codex chat stopped." });

    port.emitMessage({ type: "codex-chat-done", requestId: 1, text: "late" });
    assert.deepStrictEqual(chatResponse, { ok: false, error: "Codex chat stopped." });
  });

  it("passes image attachments to the native Codex host", async () => {
    const port = createFakePort();
    global.chrome = {
      runtime: {
        connectNative() {
          return port;
        }
      }
    };
    const { handleCodexChatMessage } = await import("../src/background/codex-chat.js?attachments");
    handleCodexChatMessage({
      attachments: [{ dataUrl: "data:image/png;base64,aW1hZ2U=", name: "clip.png", type: "image/png" }],
      prompt: "describe this",
      type: "codex-chat"
    }, () => {});

    assert.deepStrictEqual(port.postedMessages[0], {
      attachments: [{ dataUrl: "data:image/png;base64,aW1hZ2U=", name: "clip.png", type: "image/png" }],
      type: "chat",
      requestId: 1,
      prompt: "describe this"
    });
  });

  it("warms the native Codex host without opening a pending request", async () => {
    const port = createFakePort();
    global.chrome = {
      runtime: {
        connectNative() {
          return port;
        }
      }
    };
    const { handleCodexChatMessage } = await import("../src/background/codex-chat.js?warm");
    let response = null;
    const keepAlive = handleCodexChatMessage({ type: "codex-chat", warm: true }, (nextResponse) => {
      response = nextResponse;
    });

    assert.strictEqual(keepAlive, false);
    assert.deepStrictEqual(response, { ok: true });
    assert.deepStrictEqual(port.postedMessages[0], { type: "warm" });
  });

  it("reports warm-up connection and post failures", async () => {
    global.chrome = { runtime: {} };
    const { handleCodexChatMessage } = await import("../src/background/codex-chat.js?warmfail");
    let response = null;
    assert.strictEqual(handleCodexChatMessage({ type: "codex-chat", warm: true }, (nextResponse) => { response = nextResponse; }), false);
    assert.deepStrictEqual(response, { ok: false, error: "Could not connect to Codex chat helper." });

    const port = createFakePort();
    port.postMessage = () => { throw new Error("Cannot warm."); };
    global.chrome = { runtime: { connectNative: () => port } };
    response = null;
    assert.strictEqual(handleCodexChatMessage({ type: "codex-chat", warm: true }, (nextResponse) => { response = nextResponse; }), false);
    assert.deepStrictEqual(response, { ok: false, error: "Cannot warm." });
  });

  it("posts resume requests to the native Codex host without requiring a prompt", async () => {
    const port = createFakePort();
    global.chrome = {
      runtime: {
        connectNative() {
          return port;
        }
      }
    };
    const { handleCodexChatMessage } = await import("../src/background/codex-chat.js?resume");
    let response = null;
    const keepAlive = handleCodexChatMessage({ type: "codex-chat", resume: true }, (nextResponse) => {
      response = nextResponse;
    });

    assert.strictEqual(keepAlive, true);
    assert.deepStrictEqual(port.postedMessages[0], {
      type: "resume",
      requestId: 1,
      prompt: ""
    });

    port.emitMessage({ type: "codex-chat-done", requestId: 1, text: "resumed" });
    assert.deepStrictEqual(response, { ok: true, text: "resumed" });
  });

  it("reports when native messaging is unavailable", async () => {
    global.chrome = { runtime: {} };
    const { handleCodexChatMessage } = await import("../src/background/codex-chat.js?unavailable");
    let response = null;
    const keepAlive = handleCodexChatMessage({ type: "codex-chat", prompt: "hello" }, (nextResponse) => {
      response = nextResponse;
    });

    assert.strictEqual(keepAlive, false);
    assert.deepStrictEqual(response, { ok: false, error: "Could not connect to Codex chat helper." });
  });

  it("returns native post failures to the requester", async () => {
    const port = createFakePort();
    port.postMessage = () => {
      throw new Error("Cannot post to native host.");
    };
    global.chrome = {
      runtime: {
        connectNative() {
          return port;
        }
      }
    };
    const { handleCodexChatMessage } = await import("../src/background/codex-chat.js?postfail");
    let response = null;
    const keepAlive = handleCodexChatMessage({ type: "codex-chat", prompt: "hello" }, (nextResponse) => {
      response = nextResponse;
    });

    assert.strictEqual(keepAlive, true);
    assert.deepStrictEqual(response, { ok: false, error: "Cannot post to native host." });
  });

  it("returns native host error responses", async () => {
    const port = createFakePort();
    global.chrome = {
      runtime: {
        connectNative() {
          return port;
        }
      }
    };
    const { handleCodexChatMessage } = await import("../src/background/codex-chat.js?nativeerror");
    let response = null;
    handleCodexChatMessage({ type: "codex-chat", prompt: "hello" }, (nextResponse) => {
      response = nextResponse;
    });

    port.emitMessage({ type: "codex-chat-error", requestId: 1 });
    assert.deepStrictEqual(response, { ok: false, error: "Codex chat failed." });
  });

  it("times out pending Codex chat requests", async () => {
    const port = createFakePort();
    const timers = [];
    global.setTimeout = (callback) => {
      timers.push(callback);
      return timers.length;
    };
    global.clearTimeout = () => {};
    global.chrome = {
      runtime: {
        connectNative() {
          return port;
        }
      }
    };
    const { handleCodexChatMessage } = await import("../src/background/codex-chat.js?timeout");
    let response = null;
    handleCodexChatMessage({ type: "codex-chat", prompt: "hello" }, (nextResponse) => {
      response = nextResponse;
    });

    timers[0]();
    assert.deepStrictEqual(response, { ok: false, error: "Timed out waiting for Codex chat." });
  });

  it("rejects pending chat requests when the native host disconnects", async () => {
    const port = createFakePort();
    global.chrome = {
      runtime: {
        lastError: { message: "Native host has exited." },
        connectNative() {
          return port;
        }
      }
    };
    const { handleCodexChatMessage } = await import("../src/background/codex-chat.js?disconnect");
    let response = null;
    handleCodexChatMessage({ type: "codex-chat", prompt: "hello" }, (nextResponse) => {
      response = nextResponse;
    });

    port.emitDisconnect();
    assert.deepStrictEqual(response, { ok: false, error: "Native host has exited." });
  });
});
