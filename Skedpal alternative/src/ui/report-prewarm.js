import { REPORT_PREWARM_DELAY_MS } from "./constants.js";
import { prewarmReportView } from "./report.js";

let reportPrewarmTimeoutId = null;

function getTimerFns(options = {}) {
  return {
    setTimerFn: options.setTimeoutFn || setTimeout,
    clearTimerFn: options.clearTimeoutFn || clearTimeout
  };
}

function getPrewarmFn(options = {}) {
  return options.prewarmFn || prewarmReportView;
}

function isReportNavButton(button) {
  return button?.dataset?.view === "report";
}

export function clearReportPrewarmTimer(options = {}) {
  if (reportPrewarmTimeoutId === null) {return false;}
  const { clearTimerFn } = getTimerFns(options);
  clearTimerFn(reportPrewarmTimeoutId);
  reportPrewarmTimeoutId = null;
  return true;
}

function runReportPrewarm(options = {}) {
  clearReportPrewarmTimer(options);
  getPrewarmFn(options)();
}

function queueReportPrewarm(options = {}) {
  clearReportPrewarmTimer(options);
  const { setTimerFn } = getTimerFns(options);
  reportPrewarmTimeoutId = setTimerFn(() => {
    runReportPrewarm(options);
  }, REPORT_PREWARM_DELAY_MS);
}

function createReportPrewarmHandlers(options = {}) {
  function handleReportPrewarmEvent(event) {
    if (isReportNavButton(event.currentTarget)) {
      queueReportPrewarm(options);
    }
  }

  function handleReportPrewarmCancelEvent(event) {
    if (!isReportNavButton(event.currentTarget)) {return;}
    if (event.relatedTarget === event.currentTarget) {return;}
    clearReportPrewarmTimer(options);
  }

  function handleReportPrewarmPointerDown(event) {
    if (isReportNavButton(event.currentTarget)) {
      runReportPrewarm(options);
    }
  }

  return {
    handleReportPrewarmEvent,
    handleReportPrewarmCancelEvent,
    handleReportPrewarmPointerDown
  };
}

export function setupReportPrewarm(navButtons = [], options = {}) {
  const reportButtons = [...(navButtons || [])].filter(isReportNavButton);
  if (!reportButtons.length) {return () => {};}
  const handlers = createReportPrewarmHandlers(options);
  const {
    handleReportPrewarmEvent,
    handleReportPrewarmCancelEvent,
    handleReportPrewarmPointerDown
  } = handlers;
  reportButtons.forEach((button) => {
    button.addEventListener("pointerover", handleReportPrewarmEvent);
    button.addEventListener("focusin", handleReportPrewarmEvent);
    button.addEventListener("pointerout", handleReportPrewarmCancelEvent);
    button.addEventListener("focusout", handleReportPrewarmCancelEvent);
    button.addEventListener("pointerdown", handleReportPrewarmPointerDown);
  });
  return () => {
    clearReportPrewarmTimer(options);
    reportButtons.forEach((button) => {
      button.removeEventListener("pointerover", handleReportPrewarmEvent);
      button.removeEventListener("focusin", handleReportPrewarmEvent);
      button.removeEventListener("pointerout", handleReportPrewarmCancelEvent);
      button.removeEventListener("focusout", handleReportPrewarmCancelEvent);
      button.removeEventListener("pointerdown", handleReportPrewarmPointerDown);
    });
  };
}
