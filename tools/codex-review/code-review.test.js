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

  getAttribute(name) {
    return this.attributes[name];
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

test("buildCodexLaunchUrl includes the GitLab repository URL and matching local checkout", () => {
  const originalWindow = global.window;
  global.window = {
    location: {
      origin: "https://cd.splunkdev.com",
    },
  };

  try {
    const launchUrl = GitLabAutoReviewers.buildCodexLaunchUrl(
      "feature/OLLY-123",
      "Review Olly",
      "Review this branch",
      { gitLabProjectPath: "observability/shared/olly" },
    );
    const parsedUrl = new URL(launchUrl);

    assert.equal(
      parsedUrl.searchParams.get("repository"),
      "https://cd.splunkdev.com/observability/shared/olly.git",
    );
    assert.equal(parsedUrl.searchParams.get("cwd"), "C:\\Users\\datd\\Repos\\olly");
  } finally {
    global.window = originalWindow;
  }
});

test("buildCodexLaunchUrl omits a copied remote prompt from the protocol URL", () => {
  const launchUrl = GitLabAutoReviewers.buildCodexLaunchUrl(
    "feature/ITSI-44173",
    "Fix reviewer flow",
    "A review prompt that is already on the clipboard",
    { remote: true, omitPrompt: true },
  );
  const parsedUrl = new URL(launchUrl);

  assert.equal(parsedUrl.searchParams.get("remote"), "1");
  assert.equal(parsedUrl.searchParams.get("prompt"), null);
});

test("buildReviewPrompt uses the merge request target branch for the diff base", () => {
  const prompt = GitLabAutoReviewers.buildReviewPrompt(
    "ITSI-45375",
    "author",
    "release/5.0.x",
  );

  assert.match(
    prompt,
    /git diff --minimal origin\/release\/5\.0\.x\.\.\.origin\/ITSI-45375/u,
  );
  assert.doesNotMatch(prompt, /origin\/develop\.\.\.origin\/ITSI-45375/u);
});

test("buildReviewPrompt falls back to develop when the target branch is unavailable", () => {
  const prompt = GitLabAutoReviewers.buildReviewPrompt("feature/ITSI-44173", "author");

  assert.match(
    prompt,
    /git diff --minimal origin\/develop\.\.\.origin\/feature\/ITSI-44173/u,
  );
});

test("getReviewContext reads source and target branches from the merge request header", () => {
  const originalDocument = global.document;
  const sourceBranch = new FakeElement("a");
  const targetBranch = new FakeElement("a");
  const authorLink = new FakeElement("a");

  sourceBranch.textContent = " ITSI-45375 ";
  targetBranch.textContent = " release/5.0.x ";
  authorLink.setAttribute("data-username", "jessechung");

  global.document = {
    title: "ITSI-45375: Preserve mappings - Merge requests - GitLab",
    querySelector: (selector) => {
      if (selector === "a.ref-container") return sourceBranch;
      if (selector === ".author-link[data-username]") return authorLink;
      return null;
    },
    querySelectorAll: (selector) => (
      selector === "a.ref-container" ? [sourceBranch, targetBranch] : []
    ),
  };

  try {
    const context = GitLabAutoReviewers.getReviewContext();

    assert.equal(context.author, "jessechung");
    assert.equal(context.branchName, "ITSI-45375");
    assert.equal(context.targetBranchName, "release/5.0.x");
    assert.equal(context.mergeRequestTitle, "ITSI-45375: Preserve mappings");
  } finally {
    global.document = originalDocument;
  }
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
