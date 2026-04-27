import { setupMinutesFieldControls } from "../duration-stepper.js";
import { parseMinutesInputValue, setMinutesInputValue } from "../duration-utils.js";

function syncTaskMinBlockBound(durationInput, minBlockInput) {
  const durationMin = parseMinutesInputValue(durationInput?.value);
  const minBlockMin = parseMinutesInputValue(minBlockInput?.value);
  if (!Number.isFinite(durationMin) || !Number.isFinite(minBlockMin)) {return;}
  if (minBlockMin <= durationMin) {return;}
  setMinutesInputValue(minBlockInput, durationMin);
}

export function setupTaskDurationControls({
  durationInput,
  durationIncreaseBtn,
  durationDecreaseBtn,
  minBlockInput,
  minBlockIncreaseBtn,
  minBlockDecreaseBtn
} = {}) {
  const cleanupFns = [];
  const syncBounds = () => syncTaskMinBlockBound(durationInput, minBlockInput);
  cleanupFns.push(
    setupMinutesFieldControls({
      input: durationInput,
      increaseBtn: durationIncreaseBtn,
      decreaseBtn: durationDecreaseBtn,
      onChange: syncBounds
    })
  );
  cleanupFns.push(
    setupMinutesFieldControls({
      input: minBlockInput,
      increaseBtn: minBlockIncreaseBtn,
      decreaseBtn: minBlockDecreaseBtn,
      onChange: syncBounds
    })
  );
  return () => {
    cleanupFns.forEach((cleanup) => cleanup());
  };
}

