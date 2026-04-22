import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

import {
  primeTaskCompletionSound,
  playTaskCompletionSound,
  registerTaskCompletionSoundPriming,
  resetTaskCompletionSoundContext
} from "../src/ui/task-completion-sound.js";
import { state } from "../src/ui/state/page-state.js";
import {
  TASK_COMPLETE_SOUND_IDLE_RESET_MS,
  TASK_COMPLETE_SOUND_NOTES
} from "../src/ui/constants.js";

class FakeAudioParam {
  constructor(log, key) {
    this.log = log;
    this.key = key;
  }

  setValueAtTime(value, time) {
    this.log[this.key].push({ type: "set", value, time });
  }

  exponentialRampToValueAtTime(value, time) {
    this.log[this.key].push({ type: "ramp", value, time });
  }
}

class FakeOscillatorNode {
  constructor(log) {
    this.log = log;
    this.type = "sine";
    this.frequency = new FakeAudioParam(log, "frequencyEvents");
    this.onended = null;
  }

  connect(destination) {
    this.log.connections.push(destination);
  }

  disconnect() {
    if (this.log.throwOnDisconnect) {
      throw new Error("disconnect failed");
    }
    this.log.disconnects += 1;
  }

  start(time) {
    this.log.starts.push(time);
  }

  stop(time) {
    this.log.stops.push(time);
    this.onended?.();
  }
}

class FakeGainNode {
  constructor(log) {
    this.log = log;
    this.gain = new FakeAudioParam(log, "gainEvents");
  }

  connect(destination) {
    this.log.connections.push(destination);
  }

  disconnect() {
    if (this.log.throwOnDisconnect) {
      throw new Error("disconnect failed");
    }
    this.log.disconnects += 1;
  }
}

class FakeAudioContext {
  constructor(log) {
    this.log = log;
    this.state = log.initialState;
    this.currentTime = 10;
    this.destination = { nodeType: "destination" };
  }

  createOscillator() {
    const oscillator = new FakeOscillatorNode(this.log);
    this.log.oscillators.push(oscillator);
    return oscillator;
  }

  createGain() {
    const gainNode = new FakeGainNode(this.log);
    this.log.gains.push(gainNode);
    return gainNode;
  }

  async resume() {
    this.log.resumeCalls += 1;
    this.state = "running";
  }

  close() {
    if (this.log.throwOnClose) {
      throw new Error("close failed");
    }
    this.log.closeCalls += 1;
    return Promise.resolve();
  }
}

function createSoundLog(initialState = "running") {
  return {
    initialState,
    throwOnDisconnect: false,
    throwOnClose: false,
    oscillators: [],
    gains: [],
    starts: [],
    stops: [],
    connections: [],
    disconnects: 0,
    gainEvents: [],
    frequencyEvents: [],
    resumeCalls: 0,
    closeCalls: 0
  };
}

function installAudioContextStub(log) {
  global.window = {
    AudioContext: class {
      constructor() {
        return new FakeAudioContext(log);
      }
    }
  };
}

function installPrimingWindowStub(log, options = {}) {
  const listeners = {};
  global.window = {
    AudioContext: options.includeAudioContext === false
      ? undefined
      : class {
        constructor() {
          return new FakeAudioContext(log);
        }
      },
    _listeners: listeners,
    addEventListener(type, handler) {
      listeners[type] = handler;
    },
    removeEventListener(type) {
      delete listeners[type];
    }
  };
}

describe("task completion sound", () => {
  const originalWindow = global.window;
  const originalSetTimeout = globalThis.setTimeout;
  const originalClearTimeout = globalThis.clearTimeout;
  const originalTaskCompletionSoundEnabled = state.settingsCache.taskCompletionSoundEnabled;

  beforeEach(() => {
    state.settingsCache = {
      ...state.settingsCache,
      taskCompletionSoundEnabled: true
    };
    resetTaskCompletionSoundContext();
  });

  afterEach(() => {
    resetTaskCompletionSoundContext();
    state.settingsCache = {
      ...state.settingsCache,
      taskCompletionSoundEnabled: originalTaskCompletionSoundEnabled
    };
    global.window = originalWindow;
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
  });

  it("returns false when task completion sound is disabled", async () => {
    const log = createSoundLog("running");
    installAudioContextStub(log);
    state.settingsCache = {
      ...state.settingsCache,
      taskCompletionSoundEnabled: false
    };

    const result = await playTaskCompletionSound();

    assert.strictEqual(result, false);
    assert.strictEqual(log.oscillators.length, 0);
  });

  it("does not prime audio when task completion sound is disabled", async () => {
    const log = createSoundLog("suspended");
    installAudioContextStub(log);
    state.settingsCache = {
      ...state.settingsCache,
      taskCompletionSoundEnabled: false
    };

    const result = await primeTaskCompletionSound();

    assert.strictEqual(result, false);
    assert.strictEqual(log.resumeCalls, 0);
  });

  it("returns false when audio is unavailable", async () => {
    global.window = {};

    const result = await playTaskCompletionSound();

    assert.strictEqual(result, false);
  });

  it("returns false when creating the audio context fails", async () => {
    global.window = {
      AudioContext: class {
        constructor() {
          throw new Error("constructor failed");
        }
      }
    };

    const result = await playTaskCompletionSound();

    assert.strictEqual(result, false);
  });

  it("schedules the full success chime and resumes suspended audio", async () => {
    const log = createSoundLog("suspended");
    installAudioContextStub(log);

    const result = await playTaskCompletionSound();

    assert.strictEqual(result, true);
    assert.strictEqual(log.resumeCalls, 1);
    assert.strictEqual(log.oscillators.length, TASK_COMPLETE_SOUND_NOTES.length);
    assert.strictEqual(log.gains.length, TASK_COMPLETE_SOUND_NOTES.length);
    assert.strictEqual(log.starts.length, TASK_COMPLETE_SOUND_NOTES.length);
    assert.strictEqual(log.stops.length, TASK_COMPLETE_SOUND_NOTES.length);
    assert.strictEqual(log.starts[0], 10);
    assert.ok(log.gainEvents.length >= TASK_COMPLETE_SOUND_NOTES.length * 2);
    assert.ok(log.frequencyEvents.length >= TASK_COMPLETE_SOUND_NOTES.length * 2);
    assert.ok(log.disconnects >= TASK_COMPLETE_SOUND_NOTES.length * 2);
  });

  it("primes suspended audio without scheduling any notes", async () => {
    const log = createSoundLog("suspended");
    installAudioContextStub(log);

    const result = await primeTaskCompletionSound();

    assert.strictEqual(result, true);
    assert.strictEqual(log.resumeCalls, 1);
    assert.strictEqual(log.starts.length, 0);
    assert.strictEqual(log.stops.length, 0);
  });

  it("returns false when suspended audio fails to resume", async () => {
    global.window = {
      AudioContext: class {
        constructor() {
          return {
            state: "suspended",
            resume: async () => {
              throw new Error("resume failed");
            }
          };
        }
      }
    };

    const result = await playTaskCompletionSound();

    assert.strictEqual(result, false);
  });

  it("ignores disconnect errors while the chime nodes finish", async () => {
    const log = createSoundLog("running");
    log.throwOnDisconnect = true;
    installAudioContextStub(log);

    const result = await playTaskCompletionSound();

    assert.strictEqual(result, true);
    assert.strictEqual(log.disconnects, 0);
  });

  it("reuses the same audio context until test cleanup resets it", async () => {
    const log = createSoundLog("running");
    installAudioContextStub(log);

    await playTaskCompletionSound();
    await playTaskCompletionSound();

    assert.strictEqual(log.resumeCalls, 0);
    assert.strictEqual(log.closeCalls, 0);

    resetTaskCompletionSoundContext();

    assert.strictEqual(log.closeCalls, 1);
  });

  it("closes the shared audio context after it sits idle", async () => {
    const log = createSoundLog("running");
    let capturedCallback = null;
    let capturedDelay = null;
    installAudioContextStub(log);
    globalThis.setTimeout = (callback, delay) => {
      capturedCallback = callback;
      capturedDelay = delay;
      return { id: "idle-reset" };
    };
    globalThis.clearTimeout = () => {};

    const result = await playTaskCompletionSound();

    assert.strictEqual(result, true);
    assert.strictEqual(capturedDelay, TASK_COMPLETE_SOUND_IDLE_RESET_MS);
    assert.strictEqual(typeof capturedCallback, "function");
    assert.strictEqual(log.closeCalls, 0);

    capturedCallback();

    assert.strictEqual(log.closeCalls, 1);
  });

  it("clears the pending idle reset before rescheduling it", async () => {
    const log = createSoundLog("running");
    const scheduledTimers = [];
    const clearedTimers = [];
    installAudioContextStub(log);
    globalThis.setTimeout = (callback, delay) => {
      const timer = { id: scheduledTimers.length + 1, callback, delay };
      scheduledTimers.push(timer);
      return timer;
    };
    globalThis.clearTimeout = (timer) => {
      clearedTimers.push(timer);
    };

    await playTaskCompletionSound();
    await playTaskCompletionSound();

    assert.strictEqual(scheduledTimers.length, 2);
    assert.strictEqual(scheduledTimers[0].delay, TASK_COMPLETE_SOUND_IDLE_RESET_MS);
    assert.deepStrictEqual(clearedTimers, [scheduledTimers[0]]);
  });

  it("ignores audio context close errors during reset", async () => {
    const log = createSoundLog("running");
    log.throwOnClose = true;
    installAudioContextStub(log);

    await playTaskCompletionSound();

    assert.doesNotThrow(() => resetTaskCompletionSoundContext());
  });

  it("removes priming listeners after audio is primed", async () => {
    const log = createSoundLog("suspended");
    installPrimingWindowStub(log);

    const cleanup = registerTaskCompletionSoundPriming();

    assert.strictEqual(typeof global.window._listeners.pointerdown, "function");
    assert.strictEqual(typeof global.window._listeners.keydown, "function");

    global.window._listeners.pointerdown();
    await new Promise((resolve) => setTimeout(resolve, 0));

    assert.strictEqual(global.window._listeners.pointerdown, undefined);
    assert.strictEqual(global.window._listeners.keydown, undefined);

    cleanup();
  });

  it("returns a cleanup that removes priming listeners when audio is unavailable", () => {
    installPrimingWindowStub(null, { includeAudioContext: false });

    const cleanup = registerTaskCompletionSoundPriming();

    assert.strictEqual(typeof global.window._listeners.pointerdown, "function");
    assert.strictEqual(typeof global.window._listeners.keydown, "function");

    cleanup();

    assert.strictEqual(global.window._listeners.pointerdown, undefined);
    assert.strictEqual(global.window._listeners.keydown, undefined);
  });
});
