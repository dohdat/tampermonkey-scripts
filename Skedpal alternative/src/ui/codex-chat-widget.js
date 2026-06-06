import { CODEX_CHATBOT_CONFIRM_APPLY_LABEL, CODEX_CHATBOT_CONFIRM_CANCEL_LABEL, chatBubbleIconSvg, closeIconSvg, sendIconSvg } from "./constants.js";
import { buildIconButton } from "./icon-button.js";

const CHATBOT_ROOT_ID = "codex-chatbot-root";

function setTestId(node, value) { node.setAttribute("data-test-skedpal", value); return node; }

function buildHeader() {
  const header = setTestId(document.createElement("div"), "codex-chatbot-header");
  header.className = "codex-chatbot__header";
  const titleWrap = setTestId(document.createElement("div"), "codex-chatbot-title-wrap");
  titleWrap.className = "codex-chatbot__title-wrap";
  const title = setTestId(document.createElement("h2"), "codex-chatbot-title");
  title.className = "codex-chatbot__title";
  title.textContent = "Codex";
  const subtitle = setTestId(document.createElement("p"), "codex-chatbot-subtitle");
  subtitle.className = "codex-chatbot__subtitle";
  subtitle.textContent = "Ask a quick question";
  titleWrap.appendChild(title);
  titleWrap.appendChild(subtitle);
  const close = buildIconButton({
    label: "Close Codex chat",
    iconSvg: closeIconSvg,
    className: "codex-chatbot__icon-btn",
    testId: "codex-chatbot-close",
    iconTestId: "codex-chatbot-close-icon",
    labelTestId: "codex-chatbot-close-label"
  });
  header.appendChild(titleWrap);
  header.appendChild(close);
  return { close, header };
}

function buildForm() {
  const form = setTestId(document.createElement("form"), "codex-chatbot-form");
  form.className = "codex-chatbot__form";
  const attachments = setTestId(document.createElement("div"), "codex-chatbot-attachments");
  attachments.className = "codex-chatbot__attachments hidden";
  const inputWrap = setTestId(document.createElement("div"), "codex-chatbot-input-wrap");
  inputWrap.className = "codex-chatbot__input-wrap";
  const input = setTestId(document.createElement("textarea"), "codex-chatbot-input");
  input.className = "codex-chatbot__input";
  input.rows = 2;
  input.placeholder = "Ask Codex...";
  input.setAttribute("aria-label", "Ask Codex");
  const skillList = setTestId(document.createElement("div"), "codex-chatbot-skill-list");
  skillList.className = "codex-chatbot__skill-list hidden";
  skillList.hidden = true;
  skillList.setAttribute("role", "listbox");
  skillList.setAttribute("aria-label", "Saved chat skills");
  const send = buildIconButton({ label: "Send message", iconSvg: sendIconSvg, className: "codex-chatbot__send", testId: "codex-chatbot-send", iconTestId: "codex-chatbot-send-icon", labelTestId: "codex-chatbot-send-label", type: "submit" });
  const stop = buildIconButton({ label: "Stop response", iconSvg: closeIconSvg, className: "codex-chatbot__stop hidden", testId: "codex-chatbot-stop", iconTestId: "codex-chatbot-stop-icon", labelTestId: "codex-chatbot-stop-label", type: "button" });
  stop.disabled = true;
  stop.hidden = true;
  form.appendChild(attachments);
  inputWrap.appendChild(input);
  inputWrap.appendChild(skillList);
  form.appendChild(inputWrap);
  form.appendChild(send);
  form.appendChild(stop);
  return { attachments, form, input, inputWrap, send, skillList, stop };
}

function buildConfirmation() {
  const confirmation = setTestId(document.createElement("div"), "codex-chatbot-confirmation");
  confirmation.className = "codex-chatbot__confirmation hidden";
  confirmation.hidden = true;
  const label = setTestId(document.createElement("div"), "codex-chatbot-confirmation-label");
  label.className = "codex-chatbot__confirmation-label";
  label.textContent = "Review the CHANGE lines before applying.";
  const actions = setTestId(document.createElement("div"), "codex-chatbot-confirmation-actions");
  actions.className = "codex-chatbot__confirmation-actions";
  const confirm = setTestId(document.createElement("button"), "codex-chatbot-confirm");
  confirm.type = "button";
  confirm.className = "codex-chatbot__confirmation-btn codex-chatbot__confirmation-btn--confirm";
  confirm.textContent = CODEX_CHATBOT_CONFIRM_APPLY_LABEL;
  confirm.disabled = true;
  const cancel = setTestId(document.createElement("button"), "codex-chatbot-cancel");
  cancel.type = "button";
  cancel.className = "codex-chatbot__confirmation-btn codex-chatbot__confirmation-btn--cancel";
  cancel.textContent = CODEX_CHATBOT_CONFIRM_CANCEL_LABEL;
  cancel.disabled = true;
  actions.appendChild(cancel);
  actions.appendChild(confirm);
  confirmation.appendChild(label);
  confirmation.appendChild(actions);
  return { cancel, confirm, confirmation };
}

export function buildCodexChatWidget() {
  document.getElementById(CHATBOT_ROOT_ID)?.remove?.();
  const root = setTestId(document.createElement("div"), "codex-chatbot-root");
  root.id = CHATBOT_ROOT_ID;
  root.className = "codex-chatbot";
  const toggle = buildIconButton({ label: "Open Codex chat", iconSvg: chatBubbleIconSvg, className: "codex-chatbot__toggle", testId: "codex-chatbot-toggle", iconTestId: "codex-chatbot-toggle-icon", labelTestId: "codex-chatbot-toggle-label" });
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-controls", "codex-chatbot-panel");
  const panel = setTestId(document.createElement("section"), "codex-chatbot-panel");
  panel.id = "codex-chatbot-panel";
  panel.className = "codex-chatbot__panel hidden";
  panel.hidden = true;
  panel.setAttribute("aria-label", "Codex chat");
  panel.setAttribute("aria-hidden", "true");
  panel.setAttribute("data-skedpal-tooltip-ignore", "true");
  const { close, header } = buildHeader();
  const messages = setTestId(document.createElement("div"), "codex-chatbot-messages");
  messages.className = "codex-chatbot__messages";
  const status = setTestId(document.createElement("div"), "codex-chatbot-status");
  status.className = "codex-chatbot__status hidden";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const { cancel, confirm, confirmation } = buildConfirmation();
  const { attachments, form, input, inputWrap, send, skillList, stop } = buildForm();
  panel.appendChild(header);
  panel.appendChild(messages);
  panel.appendChild(status);
  panel.appendChild(confirmation);
  panel.appendChild(form);
  root.appendChild(panel);
  root.appendChild(toggle);
  return { root, toggle, panel, close, messages, status, confirmation, confirm, cancel, attachments, form, input, inputWrap, send, skillList, stop };
}
