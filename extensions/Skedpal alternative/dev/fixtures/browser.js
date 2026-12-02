const fixtureRuntime = {
  sendMessage(message, callback) {
    const reply = {
      ok: false,
      error: `Background action "${message?.type || "unknown"}" is disabled in fixture runs.`
    };
    if (typeof callback === "function") {
      queueMicrotask(() => callback(reply));
    }
    return Promise.resolve(reply);
  }
};

export const fixtureChrome = Object.freeze({ runtime: Object.freeze(fixtureRuntime) });
