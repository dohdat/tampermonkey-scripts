const test = require("node:test");
const assert = require("node:assert/strict");

const GitLabAutoReviewers = require("./code-review.js");

class FakeElement {
  constructor(tagName) {
    this.tagName = tagName;
    this.children = [];
    this.dataset = {};
    this.style = {};
    this.textContent = "";
    this.attributes = {};
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  querySelectorAll(selector, matches = []) {
    this.children.forEach((child) => {
      if (matchesSelector(child, selector)) {
        matches.push(child);
      }
      child.querySelectorAll?.(selector, matches);
    });
    return matches;
  }
}

function matchesSelector(element, selector) {
  const roleMatch = selector.match(/^\[data-auto-reviewers-role="([^"]+)"\]$/);
  return Boolean(roleMatch && element.dataset.autoReviewersRole === roleMatch[1]);
}

test("buildCodexLaunchUrl includes cwd, title, and prompt for the launcher protocol", () => {
  const prompt = GitLabAutoReviewers.buildReviewPrompt("feature/ITSI-44173", "author");
  const launchUrl = GitLabAutoReviewers.buildCodexLaunchUrl(
    "feature/ITSI-44173",
    "Fix reviewer flow",
    prompt,
  );
  const parsedUrl = new URL(launchUrl);

  assert.equal(parsedUrl.protocol, "codex-review:");
  assert.equal(parsedUrl.searchParams.get("cwd"), "C:\\Users\\datd\\Repos\\app-itsi");
  assert.equal(
    parsedUrl.searchParams.get("title"),
    "codex-review | Fix reviewer flow",
  );
  assert.equal(parsedUrl.searchParams.get("prompt"), prompt);
  assert.equal(parsedUrl.searchParams.get("remote"), null);
});

test("buildCodexLaunchUrl requests the remote launcher when remote is set", () => {
  const prompt = GitLabAutoReviewers.buildReviewPrompt("feature/ITSI-44173", "ddo");
  const launchUrl = GitLabAutoReviewers.buildCodexLaunchUrl(
    "feature/ITSI-44173",
    "Fix reviewer flow",
    prompt,
    { remote: true },
  );
  const parsedUrl = new URL(launchUrl);

  assert.equal(parsedUrl.searchParams.get("remote"), "1");
});

test("flow button labels keep local and remote flows separate", () => {
  assert.equal(
    GitLabAutoReviewers.getPowerShellFlowButtonLabel(),
    "Open the PowerShell flow",
  );
  assert.equal(
    GitLabAutoReviewers.getPowerShellFlowButtonTitle(),
    "Open the PowerShell review flow for this merge request",
  );
  assert.equal(
    GitLabAutoReviewers.getRemoteFlowButtonLabel(),
    "Open remote flow",
  );
  assert.equal(
    GitLabAutoReviewers.getRemoteFlowButtonTitle(),
    "Open the remote PowerShell review flow for this merge request",
  );
});

test("addCustomButtons includes the reviewer action", () => {
  const originalDocument = global.document;
  const reviewerBlock = new FakeElement("div");

  global.document = {
    createElement: (tagName) => new FakeElement(tagName),
    querySelector: (selector) => (
      selector === ".block.reviewer" ? reviewerBlock : null
    ),
  };

  try {
    GitLabAutoReviewers.addCustomButtons();
  } finally {
    global.document = originalDocument;
  }

  const actions = reviewerBlock.querySelector('[data-auto-reviewers-role="actions"]');
  const reviewerButton = actions.querySelector('[data-auto-reviewers-role="add-reviewers"]');

  assert.equal(reviewerButton.textContent, "Add reviewers");
  assert.equal(reviewerButton.dataset.variant, "frontend");
  assert.equal(reviewerButton.dataset.testSkedpal, "gitlab-add-reviewers");
});
