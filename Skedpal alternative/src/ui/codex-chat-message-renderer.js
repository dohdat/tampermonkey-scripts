function appendMessageText(parent, text, setTestId) {
  if (!text) {return;}
  const node = setTestId(document.createElement("span"), "codex-chatbot-message-text");
  node.textContent = text;
  parent.appendChild(node);
}

export function renderCodexChatMessageBody(parent, content = "", setTestId) {
  parent.textContent = "";
  if (!content.includes("**")) {
    parent.textContent = content || "";
    return;
  }
  const parts = String(content).split(/(\*\*[^*]+\*\*)/g);
  parts.forEach((part) => {
    const boldMatch = part.match(/^\*\*([^*]+)\*\*$/);
    if (!boldMatch) {
      appendMessageText(parent, part, setTestId);
      return;
    }
    const strong = setTestId(document.createElement("strong"), "codex-chatbot-message-emphasis");
    strong.className = "codex-chatbot__message-emphasis";
    strong.textContent = boldMatch[1];
    parent.appendChild(strong);
  });
}
