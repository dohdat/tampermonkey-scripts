import {
  MS_PER_SECOND,
  TASK_COMPLETE_SOUND_ATTACK_MS,
  TASK_COMPLETE_SOUND_GAIN,
  TASK_COMPLETE_SOUND_IDLE_RESET_MS,
  TASK_COMPLETE_SOUND_MIN_GAIN,
  TASK_COMPLETE_SOUND_NOTE_MS,
  TASK_COMPLETE_SOUND_NOTES,
  TASK_COMPLETE_SOUND_PITCH_BEND_RATIO,
  TASK_COMPLETE_SOUND_RELEASE_MS,
  TASK_COMPLETE_SOUND_STAGGER_MS,
  TASK_COMPLETE_SOUND_START_DELAY_S
} from "./constants.js";
import { state } from "./state/page-state.js";

let audioContextRef = null;
let audioContextIdleResetTimer = null;

function isTaskCompletionSoundEnabled() {
  return state.settingsCache?.taskCompletionSoundEnabled !== false;
}

function clearAudioContextIdleResetTimer() {
  if (!audioContextIdleResetTimer || typeof globalThis.clearTimeout !== "function") {return;}
  globalThis.clearTimeout(audioContextIdleResetTimer);
  audioContextIdleResetTimer = null;
}

function scheduleAudioContextIdleReset() {
  clearAudioContextIdleResetTimer();
  if (!audioContextRef || typeof globalThis.setTimeout !== "function") {return;}
  audioContextIdleResetTimer = globalThis.setTimeout(() => {
    audioContextIdleResetTimer = null;
    resetTaskCompletionSoundContext();
  }, TASK_COMPLETE_SOUND_IDLE_RESET_MS);
  if (audioContextIdleResetTimer && typeof audioContextIdleResetTimer.unref === "function") {
    audioContextIdleResetTimer.unref();
  }
}

function getAudioContextConstructor() {
  if (typeof window === "undefined") {return null;}
  return window.AudioContext || window.webkitAudioContext || null;
}

function getAudioContext() {
  if (audioContextRef) {return audioContextRef;}
  const AudioContextCtor = getAudioContextConstructor();
  if (!AudioContextCtor) {return null;}
  try {
    audioContextRef = new AudioContextCtor();
  } catch (_error) {
    audioContextRef = null;
  }
  return audioContextRef;
}

async function resumeAudioContext(audioContext) {
  if (!audioContext) {return false;}
  if (audioContext.state !== "suspended" || typeof audioContext.resume !== "function") {
    return true;
  }
  try {
    await audioContext.resume();
    return true;
  } catch (_error) {
    return false;
  }
}

function connectNode(source, destination) {
  if (!source || typeof source.connect !== "function" || !destination) {return;}
  source.connect(destination);
}

function scheduleGainEnvelope(gainNode, startTime, sustainTime) {
  const gainParam = gainNode?.gain;
  if (!gainParam) {return;}
  const attack = TASK_COMPLETE_SOUND_ATTACK_MS / MS_PER_SECOND;
  const release = TASK_COMPLETE_SOUND_RELEASE_MS / MS_PER_SECOND;
  gainParam.setValueAtTime(TASK_COMPLETE_SOUND_MIN_GAIN, startTime);
  gainParam.exponentialRampToValueAtTime(TASK_COMPLETE_SOUND_GAIN, startTime + attack);
  gainParam.exponentialRampToValueAtTime(
    TASK_COMPLETE_SOUND_MIN_GAIN,
    startTime + sustainTime + release
  );
}

function scheduleFrequencyEnvelope(oscillator, frequency, startTime, stopTime) {
  const frequencyParam = oscillator?.frequency;
  if (!frequencyParam) {return;}
  frequencyParam.setValueAtTime(frequency, startTime);
  frequencyParam.exponentialRampToValueAtTime(
    frequency * TASK_COMPLETE_SOUND_PITCH_BEND_RATIO,
    stopTime
  );
}

function disconnectNode(node) {
  if (!node || typeof node.disconnect !== "function") {return;}
  try {
    node.disconnect();
  } catch (_error) {
    // Ignore disconnect errors from already-disconnected audio nodes.
  }
}

function scheduleNote(audioContext, frequency, index) {
  const oscillator = audioContext.createOscillator();
  const gainNode = audioContext.createGain();
  const startTime =
    audioContext.currentTime +
    TASK_COMPLETE_SOUND_START_DELAY_S +
    index * (TASK_COMPLETE_SOUND_STAGGER_MS / MS_PER_SECOND);
  const sustainTime = TASK_COMPLETE_SOUND_NOTE_MS / MS_PER_SECOND;
  const stopTime = startTime + sustainTime + TASK_COMPLETE_SOUND_RELEASE_MS / MS_PER_SECOND;
  oscillator.type = index === TASK_COMPLETE_SOUND_NOTES.length - 1 ? "triangle" : "sine";
  scheduleFrequencyEnvelope(oscillator, frequency, startTime, stopTime);
  scheduleGainEnvelope(gainNode, startTime, sustainTime);
  connectNode(oscillator, gainNode);
  connectNode(gainNode, audioContext.destination);
  oscillator.onended = () => {
    disconnectNode(oscillator);
    disconnectNode(gainNode);
  };
  oscillator.start(startTime);
  oscillator.stop(stopTime);
}

export async function playTaskCompletionSound() {
  if (!isTaskCompletionSoundEnabled()) {return false;}
  const audioContext = getAudioContext();
  if (!audioContext) {return false;}
  clearAudioContextIdleResetTimer();
  if (!(await resumeAudioContext(audioContext))) {return false;}
  TASK_COMPLETE_SOUND_NOTES.forEach((frequency, index) => {
    scheduleNote(audioContext, frequency, index);
  });
  scheduleAudioContextIdleReset();
  return true;
}

export async function primeTaskCompletionSound() {
  if (!isTaskCompletionSoundEnabled()) {return false;}
  const audioContext = getAudioContext();
  if (!audioContext) {return false;}
  clearAudioContextIdleResetTimer();
  const resumed = await resumeAudioContext(audioContext);
  if (resumed) {
    scheduleAudioContextIdleReset();
  }
  return resumed;
}

export function registerTaskCompletionSoundPriming() {
  if (typeof window === "undefined" || typeof window.addEventListener !== "function") {
    return () => {};
  }
  let active = true;

  function cleanupPrimingListeners() {
    if (!active || typeof window.removeEventListener !== "function") {return;}
    active = false;
    window.removeEventListener("pointerdown", handleTaskCompletionSoundPointerDown);
    window.removeEventListener("keydown", handleTaskCompletionSoundKeydown);
  }

  async function primeAndMaybeCleanup() {
    const primed = await primeTaskCompletionSound();
    if (primed) {
      cleanupPrimingListeners();
    }
  }

  function handleTaskCompletionSoundPointerDown() {
    void primeAndMaybeCleanup();
  }

  function handleTaskCompletionSoundKeydown() {
    void primeAndMaybeCleanup();
  }

  window.addEventListener("pointerdown", handleTaskCompletionSoundPointerDown);
  window.addEventListener("keydown", handleTaskCompletionSoundKeydown);
  return cleanupPrimingListeners;
}

export function resetTaskCompletionSoundContext() {
  clearAudioContextIdleResetTimer();
  if (audioContextRef && typeof audioContextRef.close === "function") {
    try {
      const closeResult = audioContextRef.close();
      if (closeResult && typeof closeResult.catch === "function") {
        closeResult.catch(() => {});
      }
    } catch (_error) {
      // Ignore test cleanup failures from stub audio contexts.
    }
  }
  audioContextRef = null;
}
